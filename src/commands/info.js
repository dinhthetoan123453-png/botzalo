const { ThreadType } = require('zca-js');
const { TextStyle, createStyledMessage } = require('../utils/styleHelper');

module.exports = {
  name: 'info',
  description: 'Hiển thị thông tin người gửi và cuộc trò chuyện',
  usage: '!info',
  async execute({ api, message, threadId, threadType }) {
    const senderName = message.data.dName || 'Không xác định';
    const senderUid = message.data.uidFrom || 'Không rõ';
    const chatType = threadType === ThreadType.Group ? 'Nhóm chat' : 'Tin nhắn riêng (1-1)';

    const m = createStyledMessage();
    m.line('╭━━━✦ THÔNG TIN HỘI THOẠI ✦━━━╮', [TextStyle.Bold, TextStyle.Orange]);
    m.field('Người gửi: ', senderName, { valueStyles: [TextStyle.Bold, TextStyle.Green] });
    m.field('UID Zalo: ', String(senderUid), { valueStyles: [TextStyle.Italic] });
    m.field('Loại hội thoại: ', chatType, { valueStyles: [TextStyle.Orange] });
    m.field('ID Thread: ', String(threadId), { valueStyles: [TextStyle.Italic] });
    m.field('ID Tin nhắn: ', String(message.data.msgId || 'N/A'), { valueStyles: [TextStyle.Small] });
    m.line('╰━━━━━━━━━━━━━━━━━━━━━━━━━━━━╯', [TextStyle.Bold, TextStyle.Orange]);

    await api.sendMessage(
      {
        ...m.build(),
        quote: message.data,
      },
      threadId,
      threadType
    );
  },
};
