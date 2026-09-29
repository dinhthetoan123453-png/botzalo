const { searchAndDownloadMusic } = require('../utils/musicHelper');
const { safeSendMessage } = require('../utils/messageHelper');
const logger = require('../utils/logger');

module.exports = {
  name: 'music',
  aliases: ['nhac', 'song'],
  description: 'Tìm kiếm và gửi nhạc dưới 3 phút từ SoundCloud hoặc link Spotify kèm ảnh bìa',
  usage: '!music <tên bài hát hoặc link> (hoặc !nhac <tên bài>)',
  async execute({ api, message, args, threadId, threadType }) {
    if (!args || args.length === 0) {
      await safeSendMessage(
        api,
        {
          msg: '📌 Vui lòng nhập tên bài hát hoặc link Spotify / SoundCloud (chỉ chọn bài dưới 3 phút để gửi qua Zalo mượt mà).\n\nVí dụ:\n!nhac Chúng ta của tương lai\n!music Nắng có mang em về',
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
        msg: `⏳ Đang tìm kiếm bài hát dưới 3 phút cho "${query}". Vui lòng đợi trong giây lát...`,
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
            msg: `❌ Không tìm thấy bài hát nào dưới 3 phút với từ khóa: "${query}".\nVui lòng thử lại với từ khóa khác hoặc tìm phiên bản rút gọn/speed up.`,
            quote: message.data,
          },
          threadId,
          threadType
        );
        return;
      }

      logger.info(`Tìm thấy bài hát: ${result.title} - ${result.artist} (${result.duration})`);

      // 1. Gửi ảnh bìa kèm thông tin bài hát
      const infoMsg = `🎵 [THÔNG TIN BÀI HÁT]\n` +
        `📝 Tên: ${result.title}\n` +
        `👤 Nghệ sĩ: ${result.artist}\n` +
        `🌐 Nguồn: ${result.source}\n` +
        `⏱️ Thời lượng: ${result.duration}\n` +
        `💡 Đã tự động chọn bản nhạc dưới 3 phút để gửi qua Zalo thành công.`;

      if (result.imagePath) {
        await safeSendMessage(
          api,
          {
            msg: infoMsg,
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
            msg: infoMsg,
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
            msg: `🎶 Audio: ${result.title}.mp3`,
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
      const isDurationNotice = errMsg.includes('3 phút');
      await safeSendMessage(
        api,
        {
          msg: isDurationNotice
            ? `⚠️ ${errMsg}`
            : `❌ Có lỗi xảy ra khi tải bài hát: ${errMsg}`,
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
