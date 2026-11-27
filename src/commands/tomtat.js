const { GoogleGenAI } = require('@google/genai');
const config = require('../config');
const logger = require('../utils/logger');
const chatHistory = require('../utils/chatHistory');
const { safeSendMessage } = require('../utils/messageHelper');
const { TextStyle, createStyledMessage } = require('../utils/styleHelper');

let aiClient = null;
if (config.geminiApiKey) {
  aiClient = new GoogleGenAI({ apiKey: config.geminiApiKey });
}

module.exports = {
  name: 'tomtat',
  aliases: ['sum', 'summary'],
  heavy: true,
  description: 'Tóm tắt nhanh các tin nhắn gần nhất trong cuộc trò chuyện bằng AI Gemini',
  usage: '!tomtat [số tin nhắn, mặc định 15, tối đa 30]',
  async execute({ api, message, args, threadId, threadType }) {
    if (!config.geminiApiKey) {
      await safeSendMessage(
        api,
        {
          msg: 'Tính năng tóm tắt AI chưa được cấu hình (thiếu GEMINI_API_KEY trong file .env).',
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

    let limit = 15;
    if (args && args.length > 0) {
      const parsed = parseInt(args[0], 10);
      if (!isNaN(parsed) && parsed > 0) {
        limit = Math.min(Math.max(parsed, 3), 30);
      }
    }

    const messages = chatHistory.getHistory(threadId, limit);
    if (messages.length < 2) {
      await safeSendMessage(
        api,
        {
          msg: '❖ Chưa đủ tin nhắn gần đây trong bộ nhớ để tóm tắt (cần ít nhất 2 tin nhắn).',
          quote: message.data,
        },
        threadId,
        threadType
      );
      return;
    }

    try {
      const historyText = chatHistory.formatForPrompt(messages);
      const response = await aiClient.models.generateContent({
        model: config.geminiModel,
        contents:
          `[DANH SÁCH ${messages.length} TIN NHẮN GẦN NHẤT TRONG HỘI THOẠI ZALO]:\n${historyText}\n\n` +
          `[YÊU CẦU]:\nHãy tóm tắt ngắn gọn, rõ ràng cuộc trò chuyện trên thành 3-5 gạch đầu dòng bằng tiếng Việt: chủ đề chính, các ý kiến/quyết định quan trọng và việc cần làm (nếu có). Không thêm lời mở đầu dài dòng.`,
        config: {
          systemInstruction:
            'Bạn là trợ lý tóm tắt hội thoại Zalo cực kỳ súc tích, chính xác, trình bày bằng gạch đầu dòng tiếng Việt dễ đọc trên màn hình điện thoại.',
        },
      });

      const summaryText = response.text?.trim() || 'Không thể tạo bản tóm tắt lúc này.';
      const m = createStyledMessage();
      m.line(`╭━━━✦ TÓM TẮT ${messages.length} TIN NHẮN GẦN NHẤT ✦━━━╮`, [TextStyle.Bold, TextStyle.Orange]);
      m.nl();
      m.line(summaryText, [TextStyle.Italic]);
      m.nl();
      m.line('╰━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━╯', [TextStyle.Bold, TextStyle.Orange]);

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
      logger.error('Lỗi khi tóm tắt hội thoại bằng Gemini:', err.message || err);
      await safeSendMessage(
        api,
        {
          msg: `✕ Lỗi khi tóm tắt bằng AI: ${err.message || 'Không thể kết nối đến máy chủ AI.'}`,
          quote: message.data,
        },
        threadId,
        threadType
      );
    }
  },
};
