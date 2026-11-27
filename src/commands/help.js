const config = require('../config');
const { safeSendMessage } = require('../utils/messageHelper');
const { TextStyle, createStyledMessage } = require('../utils/styleHelper');

module.exports = {
  name: 'help',
  description: 'Hiển thị danh sách tất cả các lệnh của bot',
  usage: '!help',
  async execute({ api, message, threadId, threadType }) {
    const { commands } = require('./index');
    const uniqueCommands = Array.from(new Set(commands.values()));

    const m = createStyledMessage();
    m.line('╭━━━✦ DANH SÁCH LỆNH ZALO BOT ✦━━━╮', [TextStyle.Bold, TextStyle.Orange]);
    m.add('❖ Tiền tố chính: ', [TextStyle.Bold])
      .add(`[ ${config.prefix} ]`, [TextStyle.Bold, TextStyle.Green])
      .line(' (hỗ trợ cả ! và /)', [TextStyle.Italic]);
    m.nl();

    for (const cmd of uniqueCommands) {
      const aliasStr = Array.isArray(cmd.aliases) && cmd.aliases.length > 0
        ? ` (${cmd.aliases.map(a => config.prefix + a).join(', ')})`
        : '';
      m.add('▸ ', [TextStyle.Orange])
        .add(cmd.usage || config.prefix + cmd.name, [TextStyle.Bold, TextStyle.Green])
        .line(aliasStr, [TextStyle.Yellow]);
      m.line(`  ↳ ${cmd.description || 'Không có mô tả'}`, [TextStyle.Italic]);
    }

    m.nl();
    m.line('╰━━━✦ Dùng ! hoặc / ở đầu mỗi lệnh ✦━━━╯', [TextStyle.Bold, TextStyle.Orange]);

    await safeSendMessage(
      api,
      {
        ...m.build(),
        quote: message.data,
      },
      threadId,
      threadType
    );
  },
};
