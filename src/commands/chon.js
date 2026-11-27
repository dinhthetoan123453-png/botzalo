const crypto = require('crypto');
const { safeSendMessage } = require('../utils/messageHelper');
const { TextStyle, createStyledMessage } = require('../utils/styleHelper');

function randomIntInclusive(min, max) {
  return crypto.randomInt(min, max + 1);
}

module.exports = {
  name: 'chon',
  aliases: ['pick', 'roll', 'random'],
  description: 'Chọn ngẫu nhiên từ danh sách, quay số hoặc tung đồng xu cho nhóm chat',
  usage: '!chon <A, B, C> | !chon 1-100 | !chon xu',
  async execute({ api, message, args, threadId, threadType }) {
    if (!args || args.length === 0) {
      await safeSendMessage(
        api,
        {
          msg:
            '❖ Cách dùng lệnh chọn ngẫu nhiên:\n' +
            '▸ Chọn phương án: !chon phở, bún bò, cơm tấm\n' +
            '▸ Quay số: !chon 1-100 hoặc !roll 50\n' +
            '▸ Tung đồng xu: !chon xu',
          quote: message.data,
        },
        threadId,
        threadType
      );
      return;
    }

    const input = args.join(' ').trim();
    const lower = input.toLowerCase();

    // 1. Tung đồng xu
    if (lower === 'xu' || lower === 'coin' || lower === 'đồng xu' || lower === 'dong xu') {
      const side = randomIntInclusive(0, 1) === 0 ? 'SẤP' : 'NGỬA';
      const m = createStyledMessage();
      m.add('✦ Kết quả tung đồng xu: ', [TextStyle.Bold])
        .add(`★ ${side} ★`, [TextStyle.Bold, TextStyle.Big, side === 'SẤP' ? TextStyle.Orange : TextStyle.Green]);
      await safeSendMessage(
        api,
        {
          ...m.build(),
          quote: message.data,
        },
        threadId,
        threadType
      );
      return;
    }

    // 2. Quay số dạng "min-max" hoặc một số nguyên dương "max"
    const rangeMatch = input.match(/^(-?\d+)\s*[-~]\s*(-?\d+)$/);
    if (rangeMatch) {
      let a = parseInt(rangeMatch[1], 10);
      let b = parseInt(rangeMatch[2], 10);
      if (a > b) [a, b] = [b, a];
      if (b - a > 1_000_000_000) {
        await safeSendMessage(
          api,
          { msg: '〔!〕 Khoảng số quá lớn, vui lòng nhập khoảng nhỏ hơn 1 tỷ.', quote: message.data },
          threadId,
          threadType
        );
        return;
      }
      const picked = randomIntInclusive(a, b);
      const m = createStyledMessage();
      m.add(`✦ Quay số ngẫu nhiên (${a} → ${b}): `, [TextStyle.Bold])
        .add(String(picked), [TextStyle.Bold, TextStyle.Big, TextStyle.Red]);
      await safeSendMessage(
        api,
        {
          ...m.build(),
          quote: message.data,
        },
        threadId,
        threadType
      );
      return;
    }

    if (/^\d+$/.test(input)) {
      const max = parseInt(input, 10);
      if (max < 1 || max > 1_000_000_000) {
        await safeSendMessage(
          api,
          { msg: '〔!〕 Vui lòng nhập số nguyên từ 1 đến 1.000.000.000.', quote: message.data },
          threadId,
          threadType
        );
        return;
      }
      const picked = randomIntInclusive(1, max);
      const m = createStyledMessage();
      m.add(`✦ Quay số ngẫu nhiên (1 → ${max}): `, [TextStyle.Bold])
        .add(String(picked), [TextStyle.Bold, TextStyle.Big, TextStyle.Red]);
      await safeSendMessage(
        api,
        {
          ...m.build(),
          quote: message.data,
        },
        threadId,
        threadType
      );
      return;
    }

    // 3. Chọn ngẫu nhiên từ danh sách ngăn cách bằng dấu phẩy, gạch đứng hoặc chấm phẩy
    let items = input
      .split(/[,|;\n]+/)
      .map(s => s.trim())
      .filter(Boolean);

    // Nếu không có dấu phẩy/gạch đứng mà có nhiều từ cách nhau bởi dấu cách -> tách theo từ
    if (items.length < 2 && args.length >= 2) {
      items = args.map(s => s.trim()).filter(Boolean);
    }

    if (items.length < 2) {
      await safeSendMessage(
        api,
        {
          msg: '❖ Vui lòng nhập ít nhất 2 lựa chọn ngăn cách bằng dấu phẩy.\nVí dụ: !chon phở, bún bò, mì cay',
          quote: message.data,
        },
        threadId,
        threadType
      );
      return;
    }

    const chosen = items[randomIntInclusive(0, items.length - 1)];
    const m = createStyledMessage();
    m.add('✦ Vũ trụ chọn: ', [TextStyle.Bold])
      .line(`★ ${chosen} ★`, [TextStyle.Bold, TextStyle.Big, TextStyle.Orange])
      .add(`(Trong ${items.length} lựa chọn)`, [TextStyle.Italic, TextStyle.Small]);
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
