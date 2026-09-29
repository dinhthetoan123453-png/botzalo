const fs = require('fs');
const path = require('path');
const play = require('play-dl');
const spotifyUrlInfo = require('spotify-url-info')(fetch);
const logger = require('./logger');

const TEMP_DIR = path.resolve(__dirname, '../../temp');
if (!fs.existsSync(TEMP_DIR)) {
  fs.mkdirSync(TEMP_DIR, { recursive: true });
}

let soundCloudInitialized = false;

async function ensureSoundCloud() {
  if (!soundCloudInitialized) {
    try {
      const clientID = await play.getFreeClientID();
      await play.setToken({ soundcloud: { client_id: clientID } });
      soundCloudInitialized = true;
    } catch (err) {
      logger.error('Lỗi khởi tạo SoundCloud client ID:', err.message);
    }
  }
}

const MAX_DURATION_SEC = 180; // Giới hạn dưới 3 phút theo yêu cầu người dùng để tránh lỗi gửi tệp lớn trên Zalo

function formatDuration(seconds) {
  if (!seconds || isNaN(seconds)) return 'Không rõ';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

/**
 * Tìm kiếm bài hát từ Spotify hoặc SoundCloud và tải về file tạm (chỉ chọn bài dưới 3 phút)
 * @param {string} query - Từ khóa tìm kiếm hoặc link Spotify / SoundCloud
 */
async function searchAndDownloadMusic(query) {
  await ensureSoundCloud();

  let trackTitle = '';
  let trackArtist = '';
  let coverUrl = '';
  let source = 'SoundCloud';
  let trackObj = null;

  // 1. Kiểm tra xem có phải link Spotify không
  const isSpotify = /open\.spotify\.com\/track\/|spotify:track:/i.test(query);

  if (isSpotify) {
    try {
      source = 'Spotify';
      const preview = await spotifyUrlInfo.getPreview(query);
      trackTitle = preview.title || preview.track || 'Unknown';
      trackArtist = preview.artist || 'Unknown';
      coverUrl = preview.image || '';

      // Tìm bản audio tương ứng trên SoundCloud (lấy top 20 để lọc bản dưới 3 phút)
      const scSearch = await play.search(`${trackArtist} - ${trackTitle}`, {
        source: { soundcloud: 'tracks' },
        limit: 20,
      });

      if (scSearch && scSearch.length > 0) {
        trackObj = scSearch.find(t => t.durationInSec && t.durationInSec <= MAX_DURATION_SEC && t.durationInSec >= 15);
      }

      // Nếu tìm theo "Ca sĩ - Tên bài" không thấy bản <= 3 phút, tìm thử theo tên bài hát đơn thuần
      if (!trackObj) {
        const scFallback = await play.search(trackTitle, {
          source: { soundcloud: 'tracks' },
          limit: 20,
        });
        if (scFallback && scFallback.length > 0) {
          trackObj = scFallback.find(t => t.durationInSec && t.durationInSec <= MAX_DURATION_SEC && t.durationInSec >= 15);
        }
      }
    } catch (spErr) {
      logger.warn('Lỗi khi đọc thông tin Spotify:', spErr.message);
    }
  }

  // 2. Nếu không phải Spotify hoặc là tìm kiếm SoundCloud thông thường
  if (!trackObj) {
    try {
      const searchResults = await play.search(query, {
        source: { soundcloud: 'tracks' },
        limit: 20,
      });

      if (searchResults && searchResults.length > 0) {
        // Lọc bài hát có thời lượng <= 180s (3 phút) và >= 15s
        trackObj = searchResults.find(t => t.durationInSec && t.durationInSec <= MAX_DURATION_SEC && t.durationInSec >= 15);

        // Nếu tất cả các kết quả tìm thấy đều vượt quá 3 phút, ném lỗi thông báo rõ ràng cho người dùng
        if (!trackObj) {
          const shortest = searchResults.reduce((min, t) => (!min || (t.durationInSec && t.durationInSec < min.durationInSec) ? t : min), null);
          const shortestInfo = shortest && shortest.durationInSec ? ` (bản ngắn nhất tìm thấy là ${formatDuration(shortest.durationInSec)})` : '';
          throw new Error(`Tất cả các bản nhạc tìm thấy đều dài hơn 3 phút${shortestInfo}.\nZalo đang giới hạn gửi tệp âm thanh lớn, bạn vui lòng tìm kiếm bản rút gọn, speed up hoặc bài hát khác dưới 3 phút nhé!`);
        }

        trackTitle = trackObj.name || query;
        trackArtist = trackObj.user?.name || 'Nghệ sĩ';
        if (!coverUrl && trackObj.thumbnail) {
          coverUrl = trackObj.thumbnail.replace('-large.jpg', '-t500x500.jpg');
        }
      }
    } catch (scErr) {
      if (scErr.message && scErr.message.includes('dài hơn 3 phút')) {
        throw scErr;
      }
      logger.error('Lỗi khi tìm kiếm trên SoundCloud:', scErr.message);
    }
  }

  if (!trackObj) {
    return null;
  }

  // Kiểm tra an toàn lần cuối
  if (trackObj.durationInSec && trackObj.durationInSec > MAX_DURATION_SEC) {
    throw new Error(`Bài hát "${trackObj.name || trackTitle}" dài ${formatDuration(trackObj.durationInSec)} (vượt quá giới hạn 3 phút). Vui lòng chọn bài hát khác dưới 3 phút để gửi qua Zalo.`);
  }

  const timestamp = Date.now();
  const imagePath = path.join(TEMP_DIR, `cover_${timestamp}.jpg`);
  const audioPath = path.join(TEMP_DIR, `audio_${timestamp}.mp3`);

  // Tải ảnh bìa
  let hasImage = false;
  if (coverUrl) {
    try {
      const imgRes = await fetch(coverUrl);
      if (imgRes.ok) {
        const buffer = Buffer.from(await imgRes.arrayBuffer());
        fs.writeFileSync(imagePath, buffer);
        hasImage = true;
      }
    } catch (imgErr) {
      logger.warn('Không thể tải ảnh bìa bài hát:', imgErr.message);
    }
  }

  // Tải audio stream
  const streamInfo = await play.stream_from_info(trackObj);
  await new Promise((resolve, reject) => {
    const writeStream = fs.createWriteStream(audioPath);
    streamInfo.stream.on('error', (err) => {
      writeStream.destroy();
      reject(err);
    });
    writeStream.on('error', (err) => {
      if (typeof streamInfo.stream.destroy === 'function') {
        streamInfo.stream.destroy();
      }
      reject(err);
    });
    writeStream.on('finish', resolve);
    streamInfo.stream.pipe(writeStream);
  });

  return {
    title: trackTitle,
    artist: trackArtist,
    source,
    duration: formatDuration(trackObj.durationInSec),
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
