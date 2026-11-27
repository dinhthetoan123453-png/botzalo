const path = require('path');
require('dotenv').config();

module.exports = {
  prefix: process.env.BOT_PREFIX || '!',
  autoReplyAi: process.env.AUTO_REPLY_AI === 'true',
  geminiApiKey: process.env.GEMINI_API_KEY || '',
  geminiModel: process.env.GEMINI_MODEL || 'gemini-2.5-flash',
  safeDelayMin: parseInt(process.env.SAFE_DELAY_MIN, 10) || 1000,
  safeDelayMax: parseInt(process.env.SAFE_DELAY_MAX, 10) || 2500,
  commandCooldownMs: parseInt(process.env.COMMAND_COOLDOWN_MS, 10) || 3000,
  heavyCooldownMs: parseInt(process.env.HEAVY_COOLDOWN_MS, 10) || 8000,
  maxMediaSizeMb: parseInt(process.env.MAX_MEDIA_SIZE_MB, 10) || 40,
  aiHistoryLimit: parseInt(process.env.AI_HISTORY_LIMIT, 10) || 8,
  uploadQrTemp: process.env.UPLOAD_QR_TEMP === 'true',
  sessionPath: path.resolve(__dirname, '../session.json'),
  qrPath: path.resolve(__dirname, '../qr.png'),
};
