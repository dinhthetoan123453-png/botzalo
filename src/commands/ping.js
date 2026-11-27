const { TextStyle, createStyledMessage } = require('../utils/styleHelper');

const startTime = Date.now();

module.exports = {
  name: 'ping',
  description: 'Kiểm tra trạng thái bot và thời gian phản hồi',
  usage: '!ping',
  async execute({ api, message, threadId, threadType }) {
    const latency = Math.abs(Date.now() - (message.data.ts ? parseInt(message.data.ts, 10) : Date.now()));
    const uptimeSec = Math.floor((Date.now() - startTime) / 1000);
    const hours = Math.floor(uptimeSec / 3600);
    const minutes = Math.floor((uptimeSec % 3600) / 60);
    const seconds = uptimeSec % 60;
    const ramMb = Math.round(process.memoryUsage().rss / 1024 / 1024);

    const m = createStyledMessage();
    m.line('╭━━━✦ PONG! ✦━━━╮', [TextStyle.Bold, TextStyle.Big, TextStyle.Green]);
    m.field('Độ trễ: ', `${latency}ms`, { valueStyles: [TextStyle.Bold, latency < 500 ? TextStyle.Green : TextStyle.Orange] });
    m.field('Hoạt động: ', `${hours}h ${minutes}m ${seconds}s`, { valueStyles: [TextStyle.Italic] });
    m.field('Bộ nhớ RAM: ', `${ramMb} MB`, { valueStyles: [TextStyle.Italic] });
    m.field('Trạng thái: ', 'Online 24/7', { valueStyles: [TextStyle.Bold, TextStyle.Green] });
    m.line('╰━━━━━━━━━━━━━━╯', [TextStyle.Bold, TextStyle.Green]);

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
