const net = require('net');
const dns = require('dns');
if (typeof dns.setDefaultResultOrder === 'function') {
  dns.setDefaultResultOrder('ipv4first');
}
if (typeof net.setDefaultAutoSelectFamily === 'function') {
  net.setDefaultAutoSelectFamily(false);
}

const { ThreadType } = require('zca-js');
const config = require('./config');
const logger = require('./utils/logger');
const chatHistory = require('./utils/chatHistory');
const { commands, loadCommands } = require('./commands');
const { applyZcaPatches } = require('./utils/patchZca');
const { extractTikTokUrl } = require('./utils/tiktokHelper');
const { applyDefaultBotStyle } = require('./utils/styleHelper');

/**
 * Hàm tạo khoảng nghỉ ngẫu nhiên để mô phỏng hành vi gõ phím của người thật,
 * tránh bị Zalo đánh dấu là tài khoản spam/bot.
 */
function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function getRandomDelay(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

/**
 * Kiểm tra xem tin nhắn có phải là thông báo hoặc phản hồi hệ thống tự động của bot không,
 * nhằm loại bỏ khỏi chatHistory để tránh làm ô nhiễm ngữ cảnh AI.
 */
function isBotSystemMessage(content) {
  if (!content || typeof content !== 'string') return false;
  const text = content.trim();
  return text.startsWith('Pong!') ||
         text.startsWith('Echo:') ||
         text.startsWith('[THÔNG TIN BÀI HÁT]') ||
         text.startsWith('╭') ||
         text.startsWith('╔') ||
         text.startsWith('✦ ') ||
         text.startsWith('❖ ') ||
         text.startsWith('◈ ') ||
         text.startsWith('✕ ') ||
         text.startsWith('〔!〕') ||
         text.startsWith('♪ ') ||
         text.startsWith('▸ Video:') ||
         text.startsWith('Audio:') ||
         text.startsWith('Video:') ||
         text.startsWith('Đang tìm kiếm') ||
         text.startsWith('Đang tải') ||
         text.startsWith('DANH SÁCH LỆNH') ||
         text.startsWith('THÔNG TIN CUỘC TRÒ CHUYỆN:') ||
         text.startsWith("Lệnh '") ||
         text.startsWith('Lỗi ') ||
         text.startsWith('Tính năng AI') ||
         text.startsWith('Vui lòng nhập') ||
         text.startsWith('Không tìm thấy');
}

/**
 * Khởi động lắng nghe tin nhắn và xử lý lệnh
 * @param {import('zca-js').API} api
 */
function startBot(api) {
  // Áp dụng bản vá sửa lỗi treo uploadAttachment (video & file nhiều chunk) trong thư viện zca-js
  applyZcaPatches(api);

  // Theo dõi các tin nhắn do chính bot vừa gửi để chặn tuyệt đối vòng lặp tự kích hoạt lệnh (khi selfListen=true)
  const sentBotMessageIds = new Map();     // msgId -> expiresAt
  const sentBotFingerprints = new Map();   // `${threadId}::${text}` -> expiresAt
  const BOT_ECHO_TTL_MS = 25000;

  function pruneExpired(map) {
    const now = Date.now();
    for (const [k, exp] of map.entries()) {
      if (exp <= now) map.delete(k);
    }
  }

  function markBotOutgoing(threadId, content) {
    pruneExpired(sentBotFingerprints);
    const text = typeof content === 'string' ? content.trim() : (content?.msg ? String(content.msg).trim() : '');
    if (text) {
      sentBotFingerprints.set(`${threadId}::${text}`, Date.now() + BOT_ECHO_TTL_MS);
    }
  }

  function markBotSentResult(res) {
    pruneExpired(sentBotMessageIds);
    const ids = [
      res?.message?.msgId,
      res?.msgId,
      ...(Array.isArray(res?.attachment) ? res.attachment.map(a => a?.msgId) : []),
    ].filter(Boolean);
    const exp = Date.now() + BOT_ECHO_TTL_MS;
    for (const id of ids) {
      sentBotMessageIds.set(String(id), exp);
    }
  }

  function isEchoOfBotMessage(threadId, msgId, rawContent) {
    const now = Date.now();
    if (msgId && sentBotMessageIds.has(String(msgId))) {
      const exp = sentBotMessageIds.get(String(msgId));
      sentBotMessageIds.delete(String(msgId));
      if (exp > now) return true;
    }
    const fp = `${threadId}::${rawContent}`;
    if (sentBotFingerprints.has(fp)) {
      const exp = sentBotFingerprints.get(fp);
      sentBotFingerprints.delete(fp);
      if (exp > now) return true;
    }
    return false;
  }

  // Bọc api.sendMessage để: (1) tự động áp dụng chữ màu/in nghiêng cho mọi tin nhắn bot, (2) chống self-loop, (3) tự động bỏ quote/styles nếu lỗi
  const originalSendMessage = api.sendMessage.bind(api);
  api._hasQuoteFallback = true;
  api.sendMessage = async function (content, threadId, threadType) {
    let payload = typeof content === 'string' ? { msg: content } : (content ? { ...content } : content);
    if (payload && typeof payload === 'object' && typeof payload.msg === 'string' && payload.msg.trim() && !payload.styles) {
      const autoStyles = applyDefaultBotStyle(payload.msg);
      if (autoStyles && autoStyles.length > 0) {
        payload.styles = autoStyles;
      }
    }

    markBotOutgoing(threadId, payload);
    try {
      const res = await originalSendMessage(payload, threadId, threadType);
      markBotSentResult(res);
      return res;
    } catch (err) {
      if (typeof payload === 'object' && payload && (payload.quote || payload.styles)) {
        const fallbackContent = { ...payload };
        if (fallbackContent.quote) {
          logger.warn(`Không thể gửi tin nhắn dạng trích dẫn (${err.message}). Đang thử gửi lại không kèm quote...`);
          delete fallbackContent.quote;
          try {
            markBotOutgoing(threadId, fallbackContent);
            const res = await originalSendMessage(fallbackContent, threadId, threadType);
            markBotSentResult(res);
            return res;
          } catch (retryErr) {
            if (!fallbackContent.styles) throw retryErr;
            err = retryErr;
          }
        }
        if (fallbackContent.styles) {
          logger.warn(`Không thể gửi tin nhắn kèm định dạng chữ màu (${err.message}). Đang chuyển sang văn bản thường...`);
          delete fallbackContent.styles;
          markBotOutgoing(threadId, fallbackContent);
          const res = await originalSendMessage(fallbackContent, threadId, threadType);
          markBotSentResult(res);
          return res;
        }
      }
      throw err;
    }
  };

  // Bộ chống spam (cooldown theo người dùng) & giới hạn tác vụ nặng chạy song song
  const userCooldowns = new Map();
  let activeMediaTasks = 0;
  const MAX_CONCURRENT_MEDIA = 2;

  function checkCooldown(senderKey, isHeavy) {
    const now = Date.now();
    if (userCooldowns.size > 1000) {
      for (const [k, exp] of userCooldowns.entries()) {
        if (exp <= now) userCooldowns.delete(k);
      }
    }
    const expiresAt = userCooldowns.get(senderKey) || 0;
    if (expiresAt > now) {
      return Math.ceil((expiresAt - now) / 1000);
    }
    const cooldownMs = isHeavy ? config.heavyCooldownMs : config.commandCooldownMs;
    userCooldowns.set(senderKey, now + cooldownMs);
    return 0;
  }

  // 1. Tải toàn bộ danh sách lệnh
  loadCommands();

  // 2. Lắng nghe các sự kiện kết nối của listener
  let reconnectTimer = null;
  let manualReconnectCount = 0;
  const MAX_MANUAL_RECONNECTS = 10;

  api.listener.on('connected', () => {
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    manualReconnectCount = 0;
    logger.success('WebSocket đã kết nối tới máy chủ Zalo!');
    logger.bot(`Bot đang lắng nghe tin nhắn với tiền tố: [ ${config.prefix} ]`);
  });

  // Cho phép listener tự động thử lại khi gặp mã đóng 1006 (Abnormal closure do mạng)
  try {
    const socketSettings = api.listener?.ctx?.settings?.features?.socket;
    if (socketSettings) {
      if (Array.isArray(socketSettings.close_and_retry_codes) && !socketSettings.close_and_retry_codes.includes(1006)) {
        socketSettings.close_and_retry_codes.push(1006);
      }
      if (socketSettings.retries && !socketSettings.retries['1006']) {
        socketSettings.retries['1006'] = {
          max: 10,
          times: [1000, 2000, 3000, 5000],
        };
      }
    }
  } catch (_) {}

  api.listener.on('disconnected', (code, reason) => {
    logger.warn(`Mất kết nối tới máy chủ Zalo (Mã: ${code}, Lý do: ${reason || 'Không rõ'})`);
  });

  api.listener.on('closed', (code, reason) => {
    logger.warn(`WebSocket đã đóng (Mã: ${code}, Lý do: ${reason || 'Không rõ'}). Chú ý: Nếu bạn mở Zalo trên trình duyệt cùng lúc, kết nối bot sẽ tự động ngắt.`);
    if (code === 1006 && !reconnectTimer && manualReconnectCount < MAX_MANUAL_RECONNECTS) {
      manualReconnectCount++;
      const backoffMs = Math.min(3000 * manualReconnectCount, 30000);
      logger.info(`Phát hiện kết nối mạng bị gián đoạn (Mã 1006). Tự động kết nối lại sau ${backoffMs / 1000}s (Lần ${manualReconnectCount}/${MAX_MANUAL_RECONNECTS})...`);
      reconnectTimer = setTimeout(() => {
        reconnectTimer = null;
        try {
          api.listener.start({ retryOnClose: true });
        } catch (err) {
          logger.warn(`Thử kết nối lại WebSocket thất bại: ${err.message}`);
        }
      }, backoffMs);
    }
  });

  api.listener.on('error', (err) => {
    logger.error('Lỗi WebSocket listener:', err.message || err);
  });

  // 3. Xử lý tin nhắn đến
  api.listener.on('message', async (message) => {
    try {
      // Chỉ xử lý tin nhắn dạng văn bản
      if (!message.data || typeof message.data.content !== 'string') return;

      const rawContent = message.data.content.trim();
      if (!rawContent) return;

      const senderName = message.data.dName || 'Ai đó';
      const senderUid = message.data.uidFrom || senderName;
      const threadId = message.threadId;
      const threadType = message.type;
      const isGroup = threadType === ThreadType.Group;
      const isSelf = message.isSelf;

      // Bỏ qua ngay nếu đây là tin nhắn do chính bot vừa tự gửi ra (chống lặp vô hạn khi selfListen=true)
      if (isSelf && isEchoOfBotMessage(threadId, message.data.msgId, rawContent)) {
        return;
      }

      // In log tin nhắn nhận được ra terminal để bạn dễ dàng theo dõi theo thời gian thực
      logger.msg(`[${isGroup ? 'Nhóm' : (isSelf ? 'Chính mình' : 'Riêng')}] ${senderName}: "${rawContent}"`);

      // Kiểm tra xem tin nhắn có bắt đầu bằng tiền tố lệnh không (hỗ trợ cả config.prefix, / và !)
      let prefixUsed = null;
      if (rawContent.startsWith(config.prefix)) {
        prefixUsed = config.prefix;
      } else if (rawContent.startsWith('/')) {
        prefixUsed = '/';
      } else if (rawContent.startsWith('!')) {
        prefixUsed = '!';
      }

      const isCommand = Boolean(prefixUsed);
      if (!isCommand && !isBotSystemMessage(rawContent)) {
        chatHistory.addMessage(threadId, {
          sender: isSelf ? 'Bot (Bạn)' : senderName,
          content: rawContent,
          isSelf,
          timestamp: Number(message.data?.ts) || Date.now(),
        });
      }

      // Kiểm tra xem tin nhắn có bắt đầu bằng tiền tố lệnh không (ví dụ: !stik, /stik, !ping, /ping)
      if (isCommand) {
        const fullCommand = rawContent.slice(prefixUsed.length).trim();
        if (!fullCommand) return; // Bỏ qua nếu người dùng chỉ nhắn mỗi ký tự tiền tố lệnh ! hoặc /

        const args = fullCommand.split(/\s+/);
        const commandName = args.shift().toLowerCase();
        if (!commandName) return;

        const command = commands.get(commandName);
        if (command) {
          const isHeavy = Boolean(command.heavy) || ['music', 'stik', 'ai', 'tomtat', 'qr'].includes(command.name);
          const isMedia = ['music', 'stik'].includes(command.name);

          // Áp dụng chống spam cho người khác (chủ tài khoản test không bị giới hạn)
          if (!isSelf) {
            const waitSec = checkCooldown(`${senderUid}:${command.name}`, isHeavy);
            if (waitSec > 0) {
              logger.warn(`Bỏ qua lệnh '${commandName}' từ [${senderName}] do đang trong thời gian chờ (${waitSec}s)`);
              return;
            }
          }

          if (isMedia && activeMediaTasks >= MAX_CONCURRENT_MEDIA) {
            await api.sendMessage(
              {
                msg: '〔!〕 Bot đang bận xử lý các yêu cầu tải nhạc/video khác. Bạn vui lòng đợi vài giây rồi thử lại nhé!',
                quote: message.data,
              },
              threadId,
              threadType
            );
            return;
          }

          logger.bot(`Thực thi lệnh '${commandName}' từ [${senderName}] (Thread: ${threadId})`);

          // Giả lập độ trễ an toàn trước khi trả lời
          const delay = getRandomDelay(config.safeDelayMin, config.safeDelayMax);
          await sleep(delay);

          if (isMedia) activeMediaTasks++;
          try {
            await command.execute({
              api,
              message,
              args,
              threadId,
              threadType,
            });
          } finally {
            if (isMedia) activeMediaTasks = Math.max(0, activeMediaTasks - 1);
          }
        } else {
          // Chỉ thông báo lệnh không tồn tại trong chat riêng khi dùng đúng tiền tố chính (tránh báo nhầm khi gõ / đường dẫn)
          if (!isGroup && prefixUsed === config.prefix) {
            await api.sendMessage(
              {
                msg: `Lệnh '${prefixUsed}${commandName}' không tồn tại. Gõ '${prefixUsed}help' để xem danh sách lệnh.`,
                quote: message.data,
              },
              threadId,
              threadType
            );
          }
        }
        return;
      }

      // Bỏ qua tin nhắn thường do chính mình gửi (tránh bot tự trả lời AI với chính nó)
      if (isSelf) return;

      // Kiểm tra xem người dùng có gửi liên kết TikTok trực tiếp trong chat riêng không (tiện lợi khi quên gõ lệnh !stik)
      const directTikTokUrl = extractTikTokUrl(rawContent);
      if (directTikTokUrl && !isGroup) {
        const stikCmd = commands.get('stik');
        if (stikCmd) {
          const waitSec = checkCooldown(`${senderUid}:stik`, true);
          if (waitSec > 0 || activeMediaTasks >= MAX_CONCURRENT_MEDIA) return;

          logger.bot(`Tự động kích hoạt tải video TikTok từ liên kết của [${senderName}]`);
          const delay = getRandomDelay(config.safeDelayMin, config.safeDelayMax);
          await sleep(delay);

          activeMediaTasks++;
          try {
            await stikCmd.execute({
              api,
              message,
              args: [directTikTokUrl],
              threadId,
              threadType,
            });
          } finally {
            activeMediaTasks = Math.max(0, activeMediaTasks - 1);
          }
          return;
        }
      }

      // Điều kiện kích hoạt AI tự động:
      // - Trong nhóm: Đã tắt hoàn toàn tự động trả lời khi @bot hoặc trích dẫn bot (chỉ dùng lệnh !ai hoặc /ai)
      // - Trong chat riêng 1-1: tự động phản hồi nếu bật AUTO_REPLY_AI=true và có GEMINI_API_KEY
      const shouldAutoTriggerAI = !isGroup && config.autoReplyAi;

      if (shouldAutoTriggerAI && config.geminiApiKey) {
        const aiCmd = commands.get('ai');
        if (aiCmd) {
          const waitSec = checkCooldown(`${senderUid}:ai_auto`, false);
          if (waitSec > 0) return;

          logger.bot(`Tự động phản hồi AI cho [${senderName}] trong chat riêng 1-1`);
          const delay = getRandomDelay(config.safeDelayMin, config.safeDelayMax);
          await sleep(delay);

          await aiCmd.execute({
            api,
            message,
            args: rawContent ? rawContent.split(/\s+/) : [],
            threadId,
            threadType,
            isAutoReply: true,
          });
        }
      }
    } catch (err) {
      logger.error('Lỗi khi xử lý tin nhắn:', err.message || err);
    }
  });

  // 4. Bắt đầu lắng nghe
  logger.info('Đang kết nối WebSocket listener...');
  api.listener.start({ retryOnClose: true });
}

module.exports = {
  startBot,
};
