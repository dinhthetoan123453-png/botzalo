const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { safeSendMessage } = require('../utils/messageHelper');
const { TextStyle, createStyledMessage } = require('../utils/styleHelper');
const logger = require('../utils/logger');

const TEMP_DIR = path.resolve(__dirname, '../../temp');
if (!fs.existsSync(TEMP_DIR)) {
  fs.mkdirSync(TEMP_DIR, { recursive: true });
}

module.exports = {
  name: 'qr',
  aliases: ['qrcode'],
  heavy: true,
  description: 'Tạo ảnh mã QR từ đường link hoặc văn bản bất kỳ và gửi thẳng vào Zalo',
  usage: '!qr <nội dung hoặc đường link>',
  async execute({ api, message, args, threadId, threadType }) {
    let text = args && args.length > 0 ? args.join(' ').trim() : '';

    // Nếu không nhập nội dung, thử lấy từ tin nhắn đang reply
    if (!text && message.data?.quote?.msg) {
      text = String(message.data.quote.msg).trim();
    }

    if (!text) {
      await safeSendMessage(
        api,
        {
          msg: '❖ Vui lòng nhập nội dung hoặc link muốn tạo mã QR.\nVí dụ:\n▸ !qr https://github.com\n▸ !qr Wi-Fi nha: 12345678',
          quote: message.data,
        },
        threadId,
        threadType
      );
      return;
    }

    if (text.length > 800) {
      await safeSendMessage(
        api,
        {
          msg: '〔!〕 Nội dung quá dài để tạo mã QR rõ nét (tối đa 800 ký tự).',
          quote: message.data,
        },
        threadId,
        threadType
      );
      return;
    }

    const uniqueId = `${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    const qrFilePath = path.join(TEMP_DIR, `gen_qr_${uniqueId}.png`);

    try {
      const apiUrl = `https://api.qrserver.com/v1/create-qr-code/?size=400x400&margin=12&format=png&data=${encodeURIComponent(text)}`;
      const res = await fetch(apiUrl, { signal: AbortSignal.timeout(12000) });
      if (!res.ok) {
        throw new Error(`Không thể tạo ảnh QR (HTTP ${res.status})`);
      }

      const buf = Buffer.from(await res.arrayBuffer());
      fs.writeFileSync(qrFilePath, buf);

      const preview = text.length > 80 ? text.slice(0, 80) + '...' : text;
      const m = createStyledMessage();
      m.line('✦ MÃ QR CỦA BẠN ✦', [TextStyle.Bold, TextStyle.Green])
        .add(`▸ ${preview}`, [TextStyle.Italic]);

      await safeSendMessage(
        api,
        {
          ...m.build(),
          attachments: [qrFilePath],
          quote: message.data,
        },
        threadId,
        threadType
      );
    } catch (err) {
      logger.error('Lỗi khi tạo mã QR:', err.message || err);
      await safeSendMessage(
        api,
        {
          msg: `✕ Không thể tạo mã QR lúc này: ${err.message || 'Lỗi kết nối'}`,
          quote: message.data,
        },
        threadId,
        threadType
      );
    } finally {
      try {
        if (fs.existsSync(qrFilePath)) fs.unlinkSync(qrFilePath);
      } catch (_) {}
    }
  },
};
