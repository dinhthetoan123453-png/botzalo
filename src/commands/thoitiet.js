const { safeSendMessage } = require('../utils/messageHelper');
const { TextStyle, createStyledMessage } = require('../utils/styleHelper');
const logger = require('../utils/logger');

const CITY_ALIASES = {
  hn: 'Hanoi',
  hanoi: 'Hanoi',
  'ha noi': 'Hanoi',
  'hà nội': 'Hanoi',
  sg: 'Ho Chi Minh City',
  hcm: 'Ho Chi Minh City',
  tphcm: 'Ho Chi Minh City',
  'sai gon': 'Ho Chi Minh City',
  'sài gòn': 'Ho Chi Minh City',
  dn: 'Da Nang',
  'da nang': 'Da Nang',
  'đà nẵng': 'Da Nang',
  hp: 'Hai Phong',
  'hai phong': 'Hai Phong',
  'hải phòng': 'Hai Phong',
  ct: 'Can Tho',
  'can tho': 'Can Tho',
  'cần thơ': 'Can Tho',
  hue: 'Hue',
  'huế': 'Hue',
  dl: 'Da Lat',
  'da lat': 'Da Lat',
  'đà lạt': 'Da Lat',
  nt: 'Nha Trang',
  'nha trang': 'Nha Trang',
  vt: 'Vung Tau',
  'vung tau': 'Vung Tau',
  'vũng tàu': 'Vung Tau',
};

function describeWeatherCode(code) {
  const map = {
    0: 'Trời quang đãng',
    1: 'Ít mây',
    2: 'Có mây rải rác',
    3: 'Nhiều mây / âm u',
    45: 'Có sương mù',
    48: 'Sương mù dày',
    51: 'Mưa phùn nhẹ',
    53: 'Mưa phùn vừa',
    55: 'Mưa phùn dày',
    61: 'Mưa nhẹ',
    63: 'Mưa vừa',
    65: 'Mưa to',
    66: 'Mưa lạnh nhẹ',
    67: 'Mưa lạnh nặng',
    71: 'Tuyết rơi nhẹ',
    73: 'Tuyết rơi vừa',
    75: 'Tuyết rơi dày',
    80: 'Mưa rào nhẹ',
    81: 'Mưa rào vừa',
    82: 'Mưa rào rất to',
    95: 'Có dông',
    96: 'Dông kèm mưa đá nhẹ',
    99: 'Dông kèm mưa đá lớn',
  };
  return map[code] || 'Chưa xác định';
}

module.exports = {
  name: 'thoitiet',
  aliases: ['weather', 'ttiet'],
  description: 'Xem dự báo thời tiết hiện tại và hôm nay theo tỉnh/thành phố',
  usage: '!thoitiet <tên thành phố> (VD: !thoitiet Hà Nội, !thoitiet sg)',
  async execute({ api, message, args, threadId, threadType }) {
    if (!args || args.length === 0) {
      await safeSendMessage(
        api,
        {
          msg: '❖ Vui lòng nhập tên thành phố cần xem thời tiết.\nVí dụ:\n▸ !thoitiet Hà Nội\n▸ !thoitiet sg\n▸ !thoitiet Đà Nẵng',
          quote: message.data,
        },
        threadId,
        threadType
      );
      return;
    }

    const rawCity = args.join(' ').trim();
    const searchCity = CITY_ALIASES[rawCity.toLowerCase()] || rawCity;

    try {
      // 1. Tìm tọa độ thành phố qua Open-Meteo Geocoding API (miễn phí, không cần API key)
      const geoUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(searchCity)}&count=1&language=vi&format=json`;
      const geoRes = await fetch(geoUrl, { signal: AbortSignal.timeout(10000) });
      if (!geoRes.ok) {
        throw new Error(`Không thể tra cứu địa điểm (HTTP ${geoRes.status})`);
      }

      const geoData = await geoRes.json();
      const place = geoData.results?.[0];
      if (!place) {
        await safeSendMessage(
          api,
          {
            msg: `✕ Không tìm thấy địa điểm "${rawCity}". Bạn thử nhập tên thành phố rõ hơn (ví dụ: Hà Nội, Đà Nẵng, Ho Chi Minh) nhé!`,
            quote: message.data,
          },
          threadId,
          threadType
        );
        return;
      }

      // 2. Lấy dữ liệu thời tiết hiện tại + dự báo trong ngày
      const weatherUrl =
        `https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}` +
        `&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m` +
        `&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max` +
        `&timezone=auto&forecast_days=1`;

      const wRes = await fetch(weatherUrl, { signal: AbortSignal.timeout(10000) });
      if (!wRes.ok) {
        throw new Error(`Không thể tải dữ liệu thời tiết (HTTP ${wRes.status})`);
      }

      const wData = await wRes.json();
      const cur = wData.current;
      const daily = wData.daily;

      const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').replace(/\s+/g, '').toLowerCase();
      const locParts = [place.name];
      if (place.admin1 && norm(place.admin1) !== norm(place.name)) locParts.push(place.admin1);
      if (place.country) locParts.push(place.country);
      const locationLabel = locParts.filter(Boolean).join(', ');
      const condition = describeWeatherCode(cur?.weather_code);
      const minTemp = daily?.temperature_2m_min?.[0];
      const maxTemp = daily?.temperature_2m_max?.[0];
      const rainProb = daily?.precipitation_probability_max?.[0];

      const tempColor = (cur?.temperature_2m ?? 25) >= 34
        ? TextStyle.Red
        : ((cur?.temperature_2m ?? 25) <= 20 ? TextStyle.Green : TextStyle.Orange);

      const m = createStyledMessage();
      m.line(`╭━━━✦ THỜI TIẾT: ${locationLabel} ✦━━━╮`, [TextStyle.Bold, TextStyle.Orange]);
      m.field('Tình trạng: ', condition, { valueStyles: [TextStyle.Bold] });
      m.field('Nhiệt độ: ', `${cur?.temperature_2m ?? '?'}°C (Cảm giác ${cur?.apparent_temperature ?? '?'}°C)`, { valueStyles: [TextStyle.Bold, tempColor] });
      m.field('Độ ẩm: ', `${cur?.relative_humidity_2m ?? '?'}%`, { valueStyles: [TextStyle.Italic] });
      m.field('Tốc độ gió: ', `${cur?.wind_speed_10m ?? '?'} km/h`, { valueStyles: [TextStyle.Italic] });
      m.field(
        'Hôm nay: ',
        `${minTemp ?? '?'}°C - ${maxTemp ?? '?'}°C` + (rainProb !== undefined && rainProb !== null ? ` · Mưa: ${rainProb}%` : ''),
        { valueStyles: [TextStyle.Green] }
      );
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
      logger.error('Lỗi khi tra cứu thời tiết:', err.message || err);
      await safeSendMessage(
        api,
        {
          msg: `✕ Không thể lấy thông tin thời tiết lúc này: ${err.message || 'Lỗi kết nối'}`,
          quote: message.data,
        },
        threadId,
        threadType
      );
    }
  },
};
