const { downloadTikTokVideo, extractTikTokUrl } = require('../utils/tiktokHelper');
const { safeSendMessage } = require('../utils/messageHelper');
const { TextStyle, createStyledMessage } = require('../utils/styleHelper');
const logger = require('../utils/logger');

module.exports = {
  name: 'stik',
  aliases: ['tik', 'tiktok', 'tt'],
  description: 'Tải video TikTok không logo kèm thông tin chi tiết',
  usage: '!stik <link video tiktok>',
  async execute({ api, message, args, threadId, threadType }) {
    if (!args || args.length === 0) {
      await safeSendMessage(
        api,
        {
          msg: '❖ Vui lòng nhập liên kết video TikTok cần tải.\n\nVí dụ:\n▸ !stik https://vt.tiktok.com/ZSqUturPA/\n▸ !stik https://www.tiktok.com/@tiktok/video/7106594312292453675',
          quote: message.data,
        },
        threadId,
        threadType
      );
      return;
    }

    const input = args.join(' ');
    const tiktokUrl = extractTikTokUrl(input);

    if (!tiktokUrl) {
      await safeSendMessage(
        api,
        {
          msg: '✕ Không tìm thấy liên kết TikTok hợp lệ trong tin nhắn của bạn. Vui lòng kiểm tra lại liên kết.',
          quote: message.data,
        },
        threadId,
        threadType
      );
      return;
    }

    let result = null;
    try {
      // Gửi thông báo bắt đầu xử lý
      await safeSendMessage(
        api,
        {
          msg: '◈ Đang tải và xử lý video TikTok không logo, vui lòng đợi trong giây lát...',
          quote: message.data,
        },
        threadId,
        threadType
      );

      result = await downloadTikTokVideo(tiktokUrl);

      if (!result) {
        await safeSendMessage(
          api,
          {
            msg: '✕ Không thể xử lý video TikTok này. Vui lòng thử lại sau.',
            quote: message.data,
          },
          threadId,
          threadType
        );
        return;
      }

      logger.info(`Đã xử lý xong thông tin video TikTok: "${result.title}" của [${result.author}]`);

      // 1. Gửi thông tin chi tiết của video (kèm ảnh bìa và link tải trực tiếp không logo)
      const m = createStyledMessage();
      m.line('╭━━━✦ VIDEO TIKTOK KHÔNG LOGO ✦━━━╮', [TextStyle.Bold, TextStyle.Red]);
      m.field('Tác giả: ', result.author, { valueStyles: [TextStyle.Bold, TextStyle.Green] });
      m.field('Tiêu đề: ', result.title, { valueStyles: [TextStyle.Italic] });
      m.field('Thời lượng: ', result.duration, { valueStyles: [TextStyle.Italic] });
      m.field('Âm nhạc: ', result.music, { valueStyles: [TextStyle.Italic] });
      m.field('Tương tác: ', `Thích ${result.likes} · Bình luận ${result.comments} · Xem ${result.views}`, { valueStyles: [TextStyle.Bold, TextStyle.Orange] });
      m.add('▸ Link tải trực tiếp: ', [TextStyle.Bold]).line(result.downloadUrl, [TextStyle.Small]);
      m.line('╰━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━╯', [TextStyle.Bold, TextStyle.Red]);
      const styledInfo = m.build();

      let infoSent = false;
      if (result.coverPath) {
        try {
          await safeSendMessage(
            api,
            {
              ...styledInfo,
              attachments: [result.coverPath],
              quote: message.data,
            },
            threadId,
            threadType
          );
          infoSent = true;
        } catch (coverErr) {
          logger.warn('Không thể gửi kèm ảnh bìa, chuyển sang gửi dạng text:', coverErr.message || coverErr);
        }
      }

      if (!infoSent) {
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

      // 2. Gửi tệp video MP4 không dán logo lên thẳng đoạn chat Zalo
      if (result.videoPath) {
        try {
          logger.info(`Đang tải tệp video TikTok lên đoạn chat Zalo: ${result.videoPath}`);
          const caption = `▸ Video: ${result.title.slice(0, 100)}`;
          await safeSendMessage(
            api,
            {
              msg: caption,
              attachments: [result.videoPath],
            },
            threadId,
            threadType
          );
          logger.success('Đã gửi tệp video TikTok lên Zalo thành công!');
        } catch (uploadErr) {
          logger.warn('Không thể gửi trực tiếp tệp video qua Zalo:', uploadErr.message || uploadErr);
          await safeSendMessage(
            api,
            {
              msg: `〔!〕 Không thể tải tệp video trực tiếp lên chat Zalo (${uploadErr.message || 'vượt quá giới hạn hoặc nghẽn mạng'}).\n↳ Bạn hãy bấm vào liên kết ở tin nhắn thông tin bên trên để xem hoặc tải video về máy nhé!`,
            },
            threadId,
            threadType
          );
        }
      } else if (result.videoTooLarge) {
        await safeSendMessage(
          api,
          {
            msg: '〔!〕 Video này có dung lượng lớn hơn giới hạn gửi trực tiếp qua Zalo.\n↳ Bạn hãy bấm vào liên kết ở tin nhắn thông tin bên trên để xem hoặc tải video về máy nhé!',
          },
          threadId,
          threadType
        );
      }
    } catch (err) {
      logger.error('Lỗi khi xử lý lệnh tải TikTok:', err.message || err);
      await safeSendMessage(
        api,
        {
          msg: `✕ Có lỗi xảy ra khi xử lý video TikTok: ${err.message || 'Lỗi không xác định'}\nVui lòng kiểm tra lại liên kết video.`,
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
