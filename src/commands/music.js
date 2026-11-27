const { searchAndDownloadMusic } = require('../utils/musicHelper');
const { safeSendMessage } = require('../utils/messageHelper');
const { TextStyle, createStyledMessage } = require('../utils/styleHelper');
const logger = require('../utils/logger');

module.exports = {
  name: 'music',
  aliases: ['nhac', 'song'],
  description: 'Tìm kiếm và gửi nhạc từ SoundCloud hoặc link Spotify kèm ảnh bìa',
  usage: '!music <tên bài hát hoặc link>',
  async execute({ api, message, args, threadId, threadType }) {
    if (!args || args.length === 0) {
      await safeSendMessage(
        api,
        {
          msg: '❖ Vui lòng nhập tên bài hát hoặc link Spotify / SoundCloud.\n\nVí dụ:\n▸ !nhac Chúng ta của tương lai\n▸ !music Nắng có mang em về',
          quote: message.data,
        },
        threadId,
        threadType
      );
      return;
    }

    const query = args.join(' ');

    // Thông báo đang xử lý
    await safeSendMessage(
      api,
      {
        msg: `◈ Đang tìm kiếm và xử lý bài hát: "${query}". Vui lòng đợi trong giây lát...`,
        quote: message.data,
      },
      threadId,
      threadType
    );

    let result = null;
    try {
      result = await searchAndDownloadMusic(query);

      if (!result) {
        await safeSendMessage(
          api,
          {
            msg: `✕ Không tìm thấy bài hát nào với từ khóa: "${query}".\nVui lòng thử lại với từ khóa khác.`,
            quote: message.data,
          },
          threadId,
          threadType
        );
        return;
      }

      logger.info(`Tìm thấy bài hát: ${result.title} - ${result.artist} (${result.duration})`);

      // 1. Gửi ảnh bìa kèm thông tin bài hát có định dạng nổi bật
      const m = createStyledMessage();
      m.line('╭━━━✦ THÔNG TIN BÀI HÁT ✦━━━╮', [TextStyle.Bold, TextStyle.Green]);
      m.field('Tên bài: ', result.title, { valueStyles: [TextStyle.Bold, TextStyle.Orange] });
      m.field('Nghệ sĩ: ', result.artist, { valueStyles: [TextStyle.Italic] });
      m.field('Nguồn: ', result.source, { valueStyles: [TextStyle.Green, TextStyle.Italic] });
      m.field('Thời lượng: ', result.duration, { valueStyles: [TextStyle.Italic] });
      m.line('╰━━━━━━━━━━━━━━━━━━━━━━━━━━╯', [TextStyle.Bold, TextStyle.Green]);
      const styledInfo = m.build();

      if (result.imagePath) {
        await safeSendMessage(
          api,
          {
            ...styledInfo,
            attachments: [result.imagePath],
            quote: message.data,
          },
          threadId,
          threadType
        );
      } else {
        await safeSendMessage(
          api,
          {
            ...styledInfo,
            quote: message.data,
          },
          threadId,
          threadType
        );
      }

      // 2. Gửi file âm thanh (audio mp3)
      if (result.audioPath) {
        logger.info(`Đang tải lên file audio: ${result.audioPath}`);
        await safeSendMessage(
          api,
          {
            msg: `♪ Audio: ${result.title}.mp3`,
            attachments: [result.audioPath],
          },
          threadId,
          threadType
        );
        logger.success(`Đã gửi thành công bài hát "${result.title}" lên Zalo!`);
      }
    } catch (err) {
      const errMsg = err.message || String(err);
      logger.error('Lỗi khi tìm hoặc gửi nhạc:', errMsg);
      await safeSendMessage(
        api,
        {
          msg: `✕ Có lỗi xảy ra khi tải bài hát: ${errMsg}`,
          quote: message.data,
        },
        threadId,
        threadType
      );
    } finally {
      if (result && typeof result.cleanup === 'function') {
        result.cleanup();
      }
    }
  },
};
