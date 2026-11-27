const { GoogleGenAI } = require('@google/genai');
const config = require('../config');
const logger = require('../utils/logger');
const chatHistory = require('../utils/chatHistory');
const { TextStyle, createStyledMessage } = require('../utils/styleHelper');

let aiClient = null;
if (config.geminiApiKey) {
  aiClient = new GoogleGenAI({ apiKey: config.geminiApiKey });
}

module.exports = {
  name: 'ai',
  description: 'Hỏi đáp với AI Google Gemini (nhớ ngữ cảnh, hỗ trợ !ai xem và !ai xoa)',
  usage: '!ai [câu hỏi | xem | xoa]',
  async execute({ api, message, args, threadId, threadType, isAutoReply = false, isMentioned = false, isQuotingBot = false }) {
    if (!config.geminiApiKey) {
      await api.sendMessage(
        {
          msg: 'Tính năng AI chưa được cấu hình.\nBạn vui lòng mở file .env và điền GEMINI_API_KEY (lấy miễn phí tại https://aistudio.google.com/app/apikey).',
          quote: message.data,
        },
        threadId,
        threadType
      );
      return;
    }

    if (!aiClient) {
      aiClient = new GoogleGenAI({ apiKey: config.geminiApiKey });
    }

    const hasArgs = Boolean(args && args.length > 0);
    const userPrompt = hasArgs ? args.join(' ').trim() : '';
    const senderName = message.data?.dName || 'Người dùng';
    const historyLimit = config.aiHistoryLimit || 8;
    const lowerPrompt = userPrompt.toLowerCase();

    // Tính năng phụ: Gõ "!ai xoa" hoặc "!ai clear" để xóa bộ nhớ ngữ cảnh cuộc trò chuyện
    if (lowerPrompt === 'xoa' || lowerPrompt === 'xóa' || lowerPrompt === 'clear' || lowerPrompt === 'reset') {
      chatHistory.clearThread(threadId);
      await api.sendMessage(
        {
          msg: '✦ Đã xóa sạch bộ nhớ ngữ cảnh AI của cuộc trò chuyện này.',
          quote: message.data,
        },
        threadId,
        threadType
      );
      return;
    }

    // Tính năng phụ: Gõ "!ai xem" hoặc "!ai history" để kiểm tra danh sách tin nhắn ngữ cảnh đang lưu
    if (lowerPrompt === 'xem' || lowerPrompt === 'history') {
      const msgs = chatHistory.getHistory(threadId, historyLimit);
      if (msgs.length === 0) {
        await api.sendMessage(
          {
            msg: 'Hiện chưa có tin nhắn nào được lưu trong bộ nhớ ngữ cảnh của cuộc trò chuyện này.',
            quote: message.data,
          },
          threadId,
          threadType
        );
        return;
      }

      const formatted = chatHistory.formatForPrompt(msgs);
      const m = createStyledMessage();
      m.line(`╭━━━✦ LỊCH SỬ ${msgs.length} TIN NHẮN NGỮ CẢNH ✦━━━╮`, [TextStyle.Bold, TextStyle.Orange]);
      m.nl();
      m.line(formatted, [TextStyle.Italic]);
      m.nl();
      m.line('╰━━━✦ AI tự tham khảo khi bạn gọi !ai ✦━━━╯', [TextStyle.Italic, TextStyle.Green]);

      await api.sendMessage(
        {
          ...m.build(),
          quote: message.data,
        },
        threadId,
        threadType
      );
      return;
    }

    try {
      // 1. Lấy lịch sử các tin nhắn gần nhất trong cuộc hội thoại từ bộ nhớ
      const fullHistory = chatHistory.getHistory(threadId, historyLimit + 5);

      // Lọc bỏ tin nhắn kích hoạt hiện tại để không bị trùng lặp ngữ cảnh
      const rawCurrent = message.data?.content?.trim() || '';
      const previousMessages = fullHistory
        .filter(m => {
          if (!m || !m.content) return false;
          if (m.content === rawCurrent || (userPrompt && m.content === userPrompt)) return false;
          return true;
        })
        .slice(-historyLimit);

      logger.bot(`[AI] Xử lý yêu cầu cho [${senderName}] với ${previousMessages.length} tin nhắn ngữ cảnh gần nhất (Thread: ${threadId})`);

      // Kiểm tra nếu không có câu hỏi VÀ cũng chưa có bất kỳ tin nhắn lịch sử nào
      if (!userPrompt && previousMessages.length === 0) {
        await api.sendMessage(
          {
            msg: 'Vui lòng nhập câu hỏi sau lệnh !ai (Ví dụ: !ai giải thích tại sao bầu trời màu xanh?) hoặc trò chuyện trước để AI nắm bắt ngữ cảnh.',
            quote: message.data,
          },
          threadId,
          threadType
        );
        return;
      }

      // 2. Xây dựng prompt chứa bối cảnh các tin nhắn gần nhất
      let contents = '';
      const historyText = previousMessages.length > 0 ? chatHistory.formatForPrompt(previousMessages) : '';

      if (isAutoReply) {
        const latestMsg = userPrompt || rawCurrent;
        contents = (historyText ? `[BỐI CẢNH ${previousMessages.length} TIN NHẮN TRƯỚC ĐÓ TRONG CUỘC TRÒ CHUYỆN]:\n${historyText}\n\n` : '') +
          `[TIN NHẮN MỚI NHẤT VỪA NHẬN TỪ "${senderName}"]:\n"${latestMsg}"\n\n` +
          `[YÊU CẦU]:\nBạn là chủ tài khoản Zalo đang trò chuyện 1-1 với "${senderName}". Hãy đọc kỹ bối cảnh và phản hồi lại tin nhắn mới nhất trên một cách tự nhiên, thân thiện, ngắn gọn như người thật đang nhắn tin Zalo.`;
      } else if (userPrompt) {
        contents = (historyText ? `[BỐI CẢNH ${previousMessages.length} TIN NHẮN GẦN NHẤT TRONG CUỘC TRÒ CHUYỆN]:\n${historyText}\n\n` : '') +
          `[CÂU HỎI / YÊU CẦU MỚI NHẤT TỪ "${senderName}"]:\n"${userPrompt}"\n\n` +
          `[YÊU CẦU]:\nHãy phân tích kỹ bối cảnh các tin nhắn trên (nếu có) để trả lời câu hỏi mới nhất một cách tối ưu, tự nhiên, chính xác và súc tích nhất cho tin nhắn Zalo.`;
      } else {
        contents = `[BỐI CẢNH ${previousMessages.length} TIN NHẮN GẦN NHẤT TRONG CUỘC TRÒ CHUYỆN]:\n${historyText}\n\n` +
          `[YÊU CẦU]:\nNgười dùng "${senderName}" vừa gọi AI hỗ trợ. Hãy phân tích kỹ các tin nhắn gần nhất trên và đưa ra câu trả lời hoặc phản hồi tối ưu nhất để tiếp nối, giải quyết vấn đề mọi người đang bàn luận trong cuộc trò chuyện.`;
      }

      // 3. Gọi Gemini API với chỉ dẫn hệ thống tối ưu phong cách chat Zalo
      const response = await aiClient.models.generateContent({
        model: config.geminiModel,
        contents,
        config: {
          systemInstruction: `Bạn là trợ lý AI thông minh trên ứng dụng Zalo.
Nhiệm vụ của bạn: Đọc và hiểu sâu bối cảnh tin nhắn gần nhất để tối ưu câu trả lời cho người dùng.

Quy tắc phản hồi tối ưu:
- Hiểu ngữ cảnh: Nhận diện chủ đề đang bàn luận, xưng hô phù hợp, giải mã các đại từ thay thế (ví dụ: "chỗ đó", "nó", "quán đấy", "ai", "bao nhiêu").
- Phong cách nhắn tin Zalo: Trả lời bằng tiếng Việt tự nhiên, thân thiện, ngắn gọn, súc tích, đi thẳng vào trọng tâm (1-3 câu hoặc vài gạch đầu dòng rõ ràng).
- Trực tiếp giải quyết câu hỏi hoặc nhu cầu của người dùng.`,
        },
      });

      const replyText = response.text?.trim() || 'Không nhận được câu trả lời từ AI.';

      // 4. Lưu câu hỏi của người dùng (nếu gọi bằng lệnh trực tiếp !ai) và câu trả lời của AI vào lịch sử
      const isDirectCommand = !isAutoReply && !isMentioned && !isQuotingBot;
      if (userPrompt && isDirectCommand) {
        chatHistory.addMessage(threadId, {
          sender: senderName,
          content: userPrompt,
          isSelf: message.isSelf,
          timestamp: Number(message.data?.ts) || Date.now(),
        });
      }

      chatHistory.addMessage(threadId, {
        sender: 'Bot (Bạn)',
        content: replyText,
        isSelf: true,
        timestamp: Date.now(),
      });

      // 5. Gửi câu trả lời về cho người dùng qua Zalo với phong cách chữ nghiêng + màu nổi bật
      const m = createStyledMessage();
      if (isAutoReply) {
        m.add(replyText, [TextStyle.Italic]);
      } else {
        m.add('✦ AI: ', [TextStyle.Bold, TextStyle.Orange])
          .add(replyText, [TextStyle.Italic]);
      }

      await api.sendMessage(
        {
          ...m.build(),
          quote: message.data,
        },
        threadId,
        threadType
      );
    } catch (err) {
      logger.error('Lỗi khi gọi Gemini API:', err);
      await api.sendMessage(
        {
          msg: `Lỗi xử lý AI: ${err.message || 'Không thể kết nối đến máy chủ AI.'}`,
          quote: message.data,
        },
        threadId,
        threadType
      );
    }
  },
};
