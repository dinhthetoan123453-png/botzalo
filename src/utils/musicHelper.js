const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const play = require('play-dl');
const spotifyUrlInfo = require('spotify-url-info')(fetch);
const config = require('../config');
const logger = require('./logger');

const TEMP_DIR = path.resolve(__dirname, '../../temp');
if (!fs.existsSync(TEMP_DIR)) {
  fs.mkdirSync(TEMP_DIR, { recursive: true });
}

let soundCloudInitialized = false;
let lastSoundCloudInit = 0;
const CLIENT_ID_TTL = 45 * 60 * 1000; // 45 phút

async function ensureSoundCloud(force = false) {
  const now = Date.now();
  if (force || !soundCloudInitialized || now - lastSoundCloudInit > CLIENT_ID_TTL) {
    try {
      logger.info('Đang lấy SoundCloud client ID mới...');
      const clientID = await play.getFreeClientID();
      await play.setToken({ soundcloud: { client_id: clientID } });
      soundCloudInitialized = true;
      lastSoundCloudInit = now;
      logger.info('Khởi tạo SoundCloud client ID thành công.');
    } catch (err) {
      logger.error('Lỗi khởi tạo SoundCloud client ID:', err.message);
    }
  }
}

const MAX_DURATION_SEC = 180; // Giới hạn bài hát phù hợp gửi qua Zalo

function formatDuration(seconds) {
  if (!seconds || isNaN(seconds)) return 'Không rõ';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

/**
 * Tìm kiếm bài hát từ Spotify hoặc SoundCloud và tải về file tạm
 * Tự động thử các bản nhạc thay thế (multi-candidate fallback) nếu gặp lỗi 404/401
 * @param {string} query - Từ khóa tìm kiếm hoặc link Spotify / SoundCloud
 */
async function searchAndDownloadMusic(query) {
  await ensureSoundCloud();

  let trackTitle = '';
  let trackArtist = '';
  let coverUrl = '';
  let source = 'SoundCloud';
  let candidates = [];

  // 1. Kiểm tra xem có phải link Spotify không
  const isSpotify = /open\.spotify\.com\/track\/|spotify:track:/i.test(query);

  if (isSpotify) {
    try {
      source = 'Spotify';
      const preview = await spotifyUrlInfo.getPreview(query);
      trackTitle = preview.title || preview.track || 'Unknown';
      trackArtist = preview.artist || 'Unknown';
      coverUrl = preview.image || '';

      // Tìm bản audio tương ứng trên SoundCloud
      const scSearch = await play.search(`${trackArtist} - ${trackTitle}`, {
        source: { soundcloud: 'tracks' },
        limit: 20,
      });

      if (scSearch && scSearch.length > 0) {
        candidates = scSearch.filter(t => t.durationInSec && t.durationInSec <= MAX_DURATION_SEC && t.durationInSec >= 15);
      }

      // Nếu ít hơn 3 bản phù hợp, tìm thêm theo tên bài đơn thuần
      if (candidates.length < 3) {
        const scFallback = await play.search(trackTitle, {
          source: { soundcloud: 'tracks' },
          limit: 20,
        });
        if (scFallback && scFallback.length > 0) {
          const fallbackCandidates = scFallback.filter(t => t.durationInSec && t.durationInSec <= MAX_DURATION_SEC && t.durationInSec >= 15);
          for (const fb of fallbackCandidates) {
            if (!candidates.some(c => c.id === fb.id || c.url === fb.url)) {
              candidates.push(fb);
            }
          }
        }
      }
    } catch (spErr) {
      logger.warn('Lỗi khi đọc thông tin Spotify:', spErr.message);
    }
  }

  // 2. Kiểm tra nếu là link trực tiếp từ SoundCloud
  const isSoundCloudUrl = /soundcloud\.com\/[\w\d-_]+\/[\w\d-_]+/i.test(query);
  if (!isSpotify && isSoundCloudUrl) {
    try {
      const isTrack = (await play.so_validate(query)) === 'track';
      if (isTrack) {
        const scInfo = await play.soundcloud(query);
        if (scInfo && scInfo.durationInSec && scInfo.durationInSec <= MAX_DURATION_SEC && scInfo.durationInSec >= 15) {
          candidates.push(scInfo);
        } else if (scInfo && scInfo.durationInSec > MAX_DURATION_SEC) {
          throw new Error('Bài hát không khả dụng để gửi. Vui lòng chọn bài hát khác.');
        }
      }
    } catch (scUrlErr) {
      if (scUrlErr.message && scUrlErr.message.includes('Bài hát không khả dụng')) {
        throw scUrlErr;
      }
      logger.warn('Lỗi phân giải link SoundCloud trực tiếp:', scUrlErr.message);
    }
  }

  // 3. Nếu không phải Spotify hoặc tìm kiếm theo từ khóa thông thường
  if (!isSpotify && candidates.length === 0) {
    try {
      const searchResults = await play.search(query, {
        source: { soundcloud: 'tracks' },
        limit: 25,
      });

      if (searchResults && searchResults.length > 0) {
        candidates = searchResults.filter(t => t.durationInSec && t.durationInSec <= MAX_DURATION_SEC && t.durationInSec >= 15);

        if (candidates.length === 0) {
          throw new Error('Không tìm thấy bản nhạc phù hợp để gửi. Vui lòng thử lại với từ khóa khác.');
        }
      }
    } catch (scErr) {
      if (scErr.message && scErr.message.includes('Không tìm thấy bản nhạc phù hợp')) {
        throw scErr;
      }
      logger.error('Lỗi khi tìm kiếm trên SoundCloud:', scErr.message);
    }
  }

  if (!candidates || candidates.length === 0) {
    return null;
  }

  const uniqueId = `${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  const audioPath = path.join(TEMP_DIR, `audio_${uniqueId}.mp3`);
  const maxAudioBytes = (config.maxMediaSizeMb || 40) * 1024 * 1024;
  const maxCandidatesToTry = Math.min(candidates.length, 8);
  let selectedTrack = null;
  let refreshedClientId = false;

  // 4. Lặp qua các ứng viên (candidates) để tải audio stream (tối đa 8 ứng viên để tránh treo lâu)
  // Nếu một ứng viên bị lỗi 404/401 hoặc stream hỏng, tự động chuyển sang ứng viên tiếp theo
  for (let i = 0; i < maxCandidatesToTry; i++) {
    const candidate = candidates[i];
    try {
      logger.info(`Đang thử tải audio từ candidate [${i + 1}/${maxCandidatesToTry}]: "${candidate.name}" (${candidate.durationInSec}s)`);

      let streamInfo;
      try {
        streamInfo = await play.stream_from_info(candidate);
      } catch (streamErr) {
        // Nếu lỗi 404 hoặc 401, thử làm mới client ID tối đa 1 lần trong lượt tìm kiếm này
        if (/404|401/i.test(streamErr.message) && !refreshedClientId) {
          refreshedClientId = true;
          logger.warn(`Candidate "${candidate.name}" gặp lỗi ${streamErr.message}. Đang làm mới client ID SoundCloud...`);
          await ensureSoundCloud(true);
          try {
            streamInfo = await play.stream_from_info(candidate);
          } catch (retryErr) {
            logger.warn(`Thử lại candidate "${candidate.name}" vẫn thất bại:`, retryErr.message);
            continue;
          }
        } else {
          logger.warn(`Không thể lấy stream từ "${candidate.name}":`, streamErr.message);
          continue;
        }
      }

      // Ghi stream vào file mp3 kèm timeout 45s và giới hạn dung lượng
      await new Promise((resolve, reject) => {
        const writeStream = fs.createWriteStream(audioPath);
        let settled = false;
        let downloadedBytes = 0;

        const fail = (err) => {
          if (settled) return;
          settled = true;
          clearTimeout(streamTimeout);
          if (typeof streamInfo.stream.destroy === 'function') {
            streamInfo.stream.destroy();
          }
          writeStream.destroy();
          reject(err);
        };

        const streamTimeout = setTimeout(() => {
          fail(new Error('Timeout (45s) khi tải stream audio từ SoundCloud'));
        }, 45000);

        streamInfo.stream.on('data', (chunk) => {
          downloadedBytes += chunk.length;
          if (downloadedBytes > maxAudioBytes) {
            fail(new Error(`File audio vượt quá giới hạn ${config.maxMediaSizeMb} MB`));
          }
        });

        streamInfo.stream.on('error', fail);
        writeStream.on('error', fail);

        writeStream.on('finish', () => {
          if (!settled) {
            settled = true;
            clearTimeout(streamTimeout);
            resolve();
          }
        });

        streamInfo.stream.pipe(writeStream);
      });

      // Kiểm tra file audio sau khi tải (yêu cầu > 10KB để tránh file rỗng)
      if (fs.existsSync(audioPath)) {
        const stats = fs.statSync(audioPath);
        if (stats.size > 10 * 1024) {
          selectedTrack = candidate;
          logger.success(`Đã tải thành công audio từ "${candidate.name}" (${(stats.size / 1024 / 1024).toFixed(2)} MB)`);
          break; // Thành công!
        } else {
          try { fs.unlinkSync(audioPath); } catch (_) {}
          continue;
        }
      }
    } catch (candErr) {
      logger.warn(`Tải audio candidate "${candidate.name}" thất bại (${candErr.message}). Chuyển sang bản khác...`);
      if (fs.existsSync(audioPath)) {
        try { fs.unlinkSync(audioPath); } catch (_) {}
      }
    }
  }

  // Nếu tất cả candidate đều thất bại
  if (!selectedTrack) {
    throw new Error('Không thể tải bài hát này do bản quyền hoặc giới hạn từ máy chủ phát nhạc. Vui lòng thử lại với bản remix hoặc bài hát khác.');
  }

  // 5. Cập nhật thông tin bài hát
  if (!isSpotify) {
    trackTitle = selectedTrack.name || query;
    trackArtist = selectedTrack.user?.name || 'Nghệ sĩ';
    if (!coverUrl && selectedTrack.thumbnail) {
      coverUrl = selectedTrack.thumbnail.replace('-large.jpg', '-t500x500.jpg');
    }
  }

  // 6. Tải ảnh bìa (timeout 10s)
  const imagePath = path.join(TEMP_DIR, `cover_${uniqueId}.jpg`);
  let hasImage = false;
  if (coverUrl) {
    try {
      const imgRes = await fetch(coverUrl, {
        signal: AbortSignal.timeout(10000),
      });
      if (imgRes.ok) {
        const buffer = Buffer.from(await imgRes.arrayBuffer());
        fs.writeFileSync(imagePath, buffer);
        hasImage = true;
      }
    } catch (imgErr) {
      logger.warn('Không thể tải ảnh bìa bài hát:', imgErr.message);
    }
  }

  return {
    title: trackTitle,
    artist: trackArtist,
    source,
    duration: formatDuration(selectedTrack.durationInSec),
    imagePath: hasImage ? imagePath : null,
    audioPath,
    cleanup: () => {
      try {
        if (hasImage && fs.existsSync(imagePath)) fs.unlinkSync(imagePath);
        if (fs.existsSync(audioPath)) fs.unlinkSync(audioPath);
      } catch (_) {}
    },
  };
}

module.exports = {
  searchAndDownloadMusic,
};
