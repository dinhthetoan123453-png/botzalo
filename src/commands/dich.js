const { safeSendMessage } = require('../utils/messageHelper');
const { TextStyle, createStyledMessage } = require('../utils/styleHelper');
const logger = require('../utils/logger');

const SUPPORTED_LANGS = {
  vi: 'Tiếng Việt',
  en: 'Tiếng Anh',
  ja: 'Tiếng Nhật',
  ko: 'Tiếng Hàn',
  zh: 'Tiếng Trung',
  'zh-cn': 'Tiếng Trung (Giản thể)',
  'zh-tw': 'Tiếng Trung (Phồn thể)',
  fr: 'Tiếng Pháp',
  de: 'Tiếng Đức',
  es: 'Tiếng Tây Ban Nha',
  th: 'Tiếng Thái',
  ru: 'Tiếng Nga',
  id: 'Tiếng Indonesia',
};

async function googleTranslate(text, targetLang) {
  const url =
    `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${encodeURIComponent(targetLang)}&dt=t&q=${encodeURIComponent(text)}`;
  const res = await fetch(url, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
    },
    signal: AbortSignal.timeout(10000),
  });

  if (!res.ok) {
    throw new Error(`Máy chủ dịch trả về mã lỗi HTTP ${res.status}`);
  }

  const data = await res.json();
  const translated = Array.isArray(data?.[0])
    ? data[0].map(part => part?.[0] || '').join('')
    : '';
  const detectedLang = typeof data?.[2] === 'string' ? data[2].toLowerCase() : 'auto';
  return { translated: translated.trim(), detectedLang };
}

module.exports = {
  name: 'dich',
  aliases: ['trans', 'translate'],
  description: 'Dịch nhanh đa ngôn ngữ (tự động Việt ⇄ Anh, hỗ trợ reply tin nhắn)',
  usage: '!dich [mã ngôn ngữ] <văn bản> (VD: !dich Hello, !dich ja Chào bạn)',
  async execute({ api, message, args, threadId, threadType }) {
    let targetLang = null;
    const tokens = Array.isArray(args) ? [...args] : [];

    // Kiểm tra xem tham số đầu tiên có phải mã ngôn ngữ đích không (en, vi, ja, ko, zh, fr...)
    if (tokens.length > 0 && SUPPORTED_LANGS[tokens[0].toLowerCase()]) {
      targetLang = tokens.shift().toLowerCase();
      if (targetLang === 'zh') targetLang = 'zh-CN';
    }

    let textToTranslate = tokens.join(' ').trim();

    // Nếu không gõ nội dung, thử lấy nội dung tin nhắn đang reply (quote)
    if (!textToTranslate && message.data?.quote?.msg) {
      textToTranslate = String(message.data.quote.msg).trim();
    }

    if (!textToTranslate) {
      await safeSendMessage(
        api,
        {
          msg:
            '❖ Vui lòng nhập văn bản cần dịch hoặc reply (trả lời) một tin nhắn rồi gõ !dich.\n\n' +
            'Ví dụ:\n' +
            '▸ !dich Good morning (tự dịch sang Tiếng Việt)\n' +
            '▸ !dich Hôm nay trời đẹp quá (tự dịch sang Tiếng Anh)\n' +
            '▸ !dich ja Chúc ngủ ngon (dịch sang Tiếng Nhật)\n' +
            'Mã hỗ trợ: vi, en, ja, ko, zh, fr, de, es, th, ru, id',
          quote: message.data,
        },
        threadId,
        threadType
      );
      return;
    }

    if (textToTranslate.length > 1500) {
      textToTranslate = textToTranslate.slice(0, 1500);
    }

    try {
      let finalTarget = targetLang || 'vi';
      let result = await googleTranslate(textToTranslate, finalTarget);

      // Nếu không chỉ định ngôn ngữ đích và văn bản gốc đã là Tiếng Việt -> tự động dịch sang Tiếng Anh
      if (!targetLang && result.detectedLang === 'vi') {
        finalTarget = 'en';
        result = await googleTranslate(textToTranslate, finalTarget);
      }

      if (!result.translated) {
        throw new Error('Không nhận được kết quả dịch.');
      }

      const srcLabel = SUPPORTED_LANGS[result.detectedLang] || result.detectedLang.toUpperCase();
      const dstLabel = SUPPORTED_LANGS[finalTarget.toLowerCase()] || finalTarget.toUpperCase();

      const m = createStyledMessage();
      m.line(`╭━━━✦ DỊCH THUẬT (${srcLabel} → ${dstLabel}) ✦━━━╮`, [TextStyle.Bold, TextStyle.Green]);
      m.nl();
      m.line(result.translated, [TextStyle.Bold, TextStyle.Italic]);
      m.nl();
      m.line('╰━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━╯', [TextStyle.Bold, TextStyle.Green]);

      await safeSendMessage(
        api,
        {
          ...m.build(),
          quote: message.data,
        },
        threadId,
        threadType
      );
    } catch (err) {
      logger.error('Lỗi khi dịch văn bản:', err.message || err);
      await safeSendMessage(
        api,
        {
          msg: `✕ Không thể dịch lúc này: ${err.message || 'Lỗi kết nối'}`,
          quote: message.data,
        },
        threadId,
        threadType
      );
    }
  },
};
