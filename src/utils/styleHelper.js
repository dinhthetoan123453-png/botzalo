let ZcaTextStyle = null;
try {
  ZcaTextStyle = require('zca-js').TextStyle;
} catch (_) {}

/**
 * Bảng mã định dạng văn bản gốc của Zalo (zca-js v2.2.0+)
 */
const TextStyle = ZcaTextStyle || {
  Bold: 'b',
  Italic: 'i',
  Underline: 'u',
  StrikeThrough: 's',
  Red: 'c_db342e',
  Orange: 'c_f27806',
  Yellow: 'c_f7b503',
  Green: 'c_15a85f',
  Small: 'f_13',
  Big: 'f_18',
  UnorderedList: 'lst_1',
  OrderedList: 'lst_2',
  Indent: 'ind_$',
};

const RAINBOW_COLORS = [
  TextStyle.Red,
  TextStyle.Orange,
  TextStyle.Yellow,
  TextStyle.Green,
];

/**
 * Builder tạo tin nhắn Zalo có định dạng màu sắc / đậm / nghiêng / cỡ chữ
 * Tự động tính chính xác vị trí start & len (UTF-16) để không bao giờ bị lệch style.
 */
class StyledMessage {
  constructor() {
    this.text = '';
    this.styles = [];
  }

  /**
   * Thêm đoạn văn bản kèm danh sách style (VD: [TextStyle.Bold, TextStyle.Red])
   */
  add(str, styleList = []) {
    if (str === undefined || str === null) return this;
    const content = String(str);
    if (!content.length) return this;

    const start = this.text.length;
    this.text += content;

    const list = Array.isArray(styleList) ? styleList : [styleList];
    for (const st of list) {
      if (!st) continue;
      this.styles.push({
        start,
        len: content.length,
        st,
      });
    }
    return this;
  }

  /**
   * Thêm đoạn văn bản rồi xuống dòng
   */
  line(str = '', styleList = []) {
    if (str) this.add(str, styleList);
    this.text += '\n';
    return this;
  }

  /**
   * Thêm ký tự xuống dòng
   */
  nl(count = 1) {
    this.text += '\n'.repeat(count);
    return this;
  }

  /**
   * Thêm dòng dạng "▸ Nhãn: Giá trị" có style riêng cho nhãn và giá trị
   */
  field(label, value, { bullet = '▸ ', labelStyles = [TextStyle.Bold], valueStyles = [] } = {}) {
    if (bullet) this.add(bullet);
    this.add(label, labelStyles);
    this.add(value, valueStyles);
    this.nl();
    return this;
  }

  /**
   * Thêm văn bản đổi màu cầu vồng (Đỏ -> Cam -> Vàng -> Xanh lá)
   * Tự động tô theo từng ký tự nếu chuỗi ngắn (<= 45 ký tự), hoặc theo từng từ nếu chuỗi dài để gọn payload Zalo.
   */
  rainbow(str, extraStyles = []) {
    const content = String(str || '');
    if (!content) return this;
    const extras = Array.isArray(extraStyles) ? extraStyles : [extraStyles];

    const perChar = Array.from(content).length <= 45;
    let colorIdx = 0;

    if (perChar) {
      for (const ch of Array.from(content)) {
        if (/\s/.test(ch)) {
          this.add(ch);
        } else {
          const color = RAINBOW_COLORS[colorIdx % RAINBOW_COLORS.length];
          colorIdx++;
          this.add(ch, [color, ...extras]);
        }
      }
    } else {
      const parts = content.split(/(\s+)/);
      for (const part of parts) {
        if (!part) continue;
        if (/^\s+$/.test(part)) {
          this.add(part);
        } else {
          const color = RAINBOW_COLORS[colorIdx % RAINBOW_COLORS.length];
          colorIdx++;
          this.add(part, [color, ...extras]);
        }
      }
    }
    return this;
  }

  /**
   * Xuất ra object { msg, styles } dùng trực tiếp cho api.sendMessage
   */
  build() {
    const msg = this.text.replace(/\n+$/, '');
    const validStyles = this.styles.filter(s => s.start < msg.length && s.len > 0).map(s => ({
      ...s,
      len: Math.min(s.len, msg.length - s.start),
    }));

    return validStyles.length > 0
      ? { msg, styles: validStyles }
      : { msg };
  }
}

function createStyledMessage() {
  return new StyledMessage();
}

/**
 * Bảng chuyển đổi chữ cái Latin/số sang font Unicode kí tự đặc biệt
 * (Ký tự tiếng Việt có dấu được giữ nguyên để đảm bảo luôn dễ đọc)
 */
const FONT_MAPS = {
  bold: {
    upper: '𝐀𝐁𝐂𝐃𝐄𝐅𝐆𝐇𝐈𝐉𝐊𝐋𝐌𝐍𝐎𝐏𝐐𝐑𝐒𝐓𝐔𝐕𝐖𝐗𝐘𝐙',
    lower: '𝐚𝐛𝐜𝐝𝐞𝐟𝐠𝐡𝐢𝐣𝐤𝐥𝐦𝐧𝐨𝐩𝐪𝐫𝐬𝐭𝐮𝐯𝐰𝐱𝐲𝐳',
    digit: '𝟎𝟏𝟐𝟑𝟒𝟓𝟔𝟕𝟖𝟗',
  },
  italic: {
    upper: '𝐴𝐵𝐶𝐷𝐸𝐹𝐺𝐻𝐼𝐽𝐾𝐿𝑀𝑁𝑂𝑃𝑄𝑅𝑆𝑇𝑈𝑉𝑊𝑋𝑌𝑍',
    lower: '𝑎𝑏𝑐𝑑𝑒𝑓𝑔ℎ𝑖𝑗𝑘𝑙𝑚𝑛𝑜𝑝𝑞𝑟𝑠𝑡𝑢𝑣𝑤𝑥𝑦𝑧',
    digit: '0123456789',
  },
  script: {
    upper: '𝓐𝓑𝓒𝓓𝓔𝓕𝓖𝓗𝓘𝓙𝓚𝓛𝓜𝓝𝓞𝓟𝓠𝓡𝓢𝓣𝓤𝓥𝓦𝓧𝓨𝓩',
    lower: '𝓪𝓫𝓬𝓭𝓮𝓯𝓰𝓱𝓲𝓳𝓴𝓵𝓶𝓷𝓸𝓹𝓺𝓻𝓼𝓽𝓾𝓿𝔀𝔁𝔂𝔃',
    digit: '0123456789',
  },
  fraktur: {
    upper: '𝕬𝕭𝕮𝕯𝕰𝕱𝕲𝕳𝕴𝕵𝕶𝕷𝕸𝕹𝕺𝕻𝕼𝕽𝕾𝕿𝖀𝖁𝖂𝖃𝖄𝖅',
    lower: '𝖆𝖇𝖈𝖉𝖊𝖋𝖌𝖍𝖎𝖏𝖐𝖑𝖒𝖓𝖔𝖕𝖖𝖗𝖘𝖙𝖚𝖛𝖜𝖝𝖞𝖟',
    digit: '0123456789',
  },
  mono: {
    upper: '𝙰𝙱𝙲𝙳𝙴𝙵𝙶𝙷𝙸𝙹𝙺𝙻𝙼𝙽𝙾𝙿𝚀𝚁𝚂𝚃𝚄𝚅𝚆𝚇𝚈𝚉',
    lower: '𝚊𝚋𝚌𝚍𝚎𝚏𝚐𝚑𝚒𝚓𝚔𝚕𝚖𝚗𝚘𝚙𝚚𝚛𝚜𝚝𝚞𝚟𝚠𝚡𝚢𝚣',
    digit: '𝟶𝟷𝟸𝟹𝟺𝟻𝟼𝟽𝟾𝟿',
  },
  bubble: {
    upper: 'ⒶⒷⒸⒹⒺⒻⒼⒽⒾⒿⓀⓁⓂⓃⓄⓅⓆⓇⓈⓉⓊⓋⓌⓍⓎⓏ',
    lower: 'ⓐⓑⓒⓓⓔⓕⓖⓗⓘⓙⓚⓛⓜⓝⓞⓟⓠⓡⓢⓣⓤⓥⓦⓧⓨⓩ',
    digit: '⓪①②③④⑤⑥⑦⑧⑨',
  },
  square: {
    upper: '🄰🄱🄲🄳🄴🄵🄶🄷🄸🄹🄺🄻🄼🄽🄾🄿🅀🅁🅂🅃🅄🅅🅆🅇🅈🅉',
    lower: '🄰🄱🄲🄳🄴🄵🄶🄷🄸🄹🄺🄻🄼🄽🄾🄿🅀🅁🅂🅃🅄🅅🅆🅇🅈🅉',
    digit: '0123456789',
  },
  fullwidth: {
    upper: 'ＡＢＣＤＥＦＧＨＩＪＫＬＭＮＯＰＱＲＳＴＵＶＷＸＹＺ',
    lower: 'ａｂｃｄｅｆｇｈｉｊｋｌｍｎｏｐｑｒｓｔｕｖｗｘｙｚ',
    digit: '０１２３４５６７８９',
  },
};

function toFancyFont(text, fontName = 'script') {
  const map = FONT_MAPS[fontName] || FONT_MAPS.script;
  const upperArr = Array.from(map.upper);
  const lowerArr = Array.from(map.lower);
  const digitArr = Array.from(map.digit);

  let out = '';
  for (const ch of String(text || '')) {
    const code = ch.charCodeAt(0);
    if (code >= 65 && code <= 90) {
      out += upperArr[code - 65] || ch;
    } else if (code >= 97 && code <= 122) {
      out += lowerArr[code - 97] || ch;
    } else if (code >= 48 && code <= 57) {
      out += digitArr[code - 48] || ch;
    } else {
      out += ch;
    }
  }
  return out;
}

/**
 * Tự động áp dụng màu sắc + in nghiêng đặc trưng cho mọi tin nhắn bot chưa có styles riêng
 * (thông báo chờ, lỗi, cảnh báo, hướng dẫn, phản hồi ngắn...)
 */
function applyDefaultBotStyle(rawMsg) {
  if (!rawMsg || typeof rawMsg !== 'string') return null;
  const text = rawMsg.trim();
  if (!text) return null;

  let styles = [TextStyle.Italic];
  if (text.startsWith('✕') || text.startsWith('Lỗi ')) {
    styles = [TextStyle.Red, TextStyle.Italic];
  } else if (text.startsWith('〔!〕') || text.startsWith("Lệnh '")) {
    styles = [TextStyle.Orange, TextStyle.Italic];
  } else if (text.startsWith('◈') || text.startsWith('Đang ')) {
    styles = [TextStyle.Yellow, TextStyle.Italic];
  } else if (text.startsWith('❖') || text.startsWith('Vui lòng') || text.startsWith('Không tìm thấy')) {
    styles = [TextStyle.Green, TextStyle.Italic];
  } else if (text.startsWith('✦') || text.startsWith('♪') || text.startsWith('▸')) {
    styles = [TextStyle.Green, TextStyle.Bold, TextStyle.Italic];
  }

  return styles.map(st => ({
    start: 0,
    len: rawMsg.length,
    st,
  }));
}

module.exports = {
  TextStyle,
  StyledMessage,
  createStyledMessage,
  applyDefaultBotStyle,
  toFancyFont,
  FONT_MAPS,
};
