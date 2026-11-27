# Zalo Personal Account Bot (Dự án Bot Zalo Tài Khoản Cá Nhân)

Dự án Zalo Bot chạy trực tiếp trên tài khoản Zalo cá nhân (Userbot) được xây dựng bằng Node.js và thư viện zca-js. Dự án hỗ trợ đăng nhập qua mã QR, tự động lưu session, phân nhánh lệnh dạng module, tìm và gửi nhạc từ SoundCloud/Spotify kèm ảnh bìa, và tích hợp AI (Google Gemini).

---

## Lưu ý về an toàn tài khoản

- Zalo chưa hỗ trợ API mở cho tài khoản cá nhân. Thư viện hoạt động bằng cách mô phỏng giao thức Zalo Web.
- Khuyến nghị sử dụng tài khoản phụ (nick test) để chạy thử nghiệm.
- Không dùng bot để gửi tin nhắn spam hoặc gửi tin với tần suất quá cao để tránh bị khóa tài khoản.
- File session.json chứa thông tin cookie đăng nhập, tuyệt đối không chia sẻ hoặc commit file này lên GitHub.

---

## Cấu trúc thư mục

```text
zalo bot/
├── src/
│   ├── commands/              # Thư mục chứa các lệnh
│   │   ├── ai.js              # Lệnh !ai (tích hợp Gemini AI, !ai xem, !ai xoa)
│   │   ├── chon.js            # Lệnh !chon (chọn ngẫu nhiên, quay số, tung đồng xu)
│   │   ├── dich.js            # Lệnh !dich (dịch đa ngôn ngữ, hỗ trợ reply tin nhắn)
│   │   ├── echo.js            # Lệnh !echo (lặp lại tin nhắn)
│   │   ├── help.js            # Lệnh !help (danh sách lệnh)
│   │   ├── info.js            # Lệnh !info (thông tin người gửi/nhóm)
│   │   ├── music.js           # Lệnh !music / !nhac (tìm và gửi nhạc kèm ảnh bìa)
│   │   ├── ping.js            # Lệnh !ping (kiểm tra độ trễ, uptime)
│   │   ├── qr.js              # Lệnh !qr (tạo ảnh mã QR gửi vào chat)
│   │   ├── stik.js            # Lệnh !stik (tải video TikTok không logo)
│   │   ├── thoitiet.js        # Lệnh !thoitiet (dự báo thời tiết theo thành phố)
│   │   ├── tomtat.js          # Lệnh !tomtat (tóm tắt hội thoại gần đây bằng AI)
│   │   └── index.js           # Bộ nạp lệnh tự động
│   ├── utils/
│   │   ├── chatHistory.js     # Quản lý bộ nhớ đệm lịch sử chat
│   │   ├── logger.js          # Ghi log console có màu và timestamp
│   │   ├── messageHelper.js   # Gửi tin nhắn an toàn có fallback
│   │   ├── musicHelper.js     # Tìm và tải nhạc từ SoundCloud / Spotify
│   │   ├── patchZca.js        # Bản vá sửa lỗi treo upload multi-chunk của zca-js
│   │   ├── qrHelper.js        # Hiển thị QR trên terminal và lưu file qr.png
│   │   ├── styleHelper.js     # Tự động định dạng chữ màu, đậm, nghiêng & khung cho toàn bộ tin nhắn bot
│   │   └── tiktokHelper.js    # Trích xuất và tải video TikTok không logo
│   ├── auth.js                # Xử lý đăng nhập (session hoặc QR code)
│   ├── bot.js                 # Lắng nghe tin nhắn, chống spam/loop và điều hướng lệnh
│   ├── config.js              # Cấu hình dự án từ file .env
│   └── index.js               # Entry point chính + HTTP Health Check Dashboard
├── .env                       # File cấu hình biến môi trường
├── .env.example               # Mẫu file cấu hình
├── .gitignore
├── package.json
└── README.md
```

---

## Hướng dẫn khởi chạy

### Bước 1: Khởi động bot
Chạy lệnh sau tại thư mục dự án:

```bash
npm start
```

### Bước 2: Quét mã QR đăng nhập
1. Khi chạy lần đầu tiên, bot sẽ tạo ra mã QR:
   - Hiển thị trên cửa sổ Terminal.
   - Lưu thành file ảnh qr.png trong thư mục dự án (có thể mở ảnh để quét).
2. Mở ứng dụng Zalo trên điện thoại > Chọn Quét mã QR > Quét mã vừa hiển thị.
3. Nhấn Xác nhận đăng nhập trên điện thoại.
4. Sau khi đăng nhập thành công, bot tự động lưu session.json. Các lần khởi động sau bot sẽ tự động đăng nhập ngay mà không cần quét lại mã.

---

## Danh sách các lệnh

| Lệnh | Cú pháp | Mô tả |
| :--- | :--- | :--- |
| `ping` | `!ping` (hoặc `/ping`) | Kiểm tra độ trễ mạng và thời gian bot hoạt động. |
| `help` | `!help` (hoặc `/help`) | Xem toàn bộ danh sách lệnh. |
| `info` | `!info` (hoặc `/info`) | Xem UID Zalo, tên và thông tin hội thoại. |
| `echo` | `!echo <nội dung>` | Lặp lại tin nhắn vừa nhập. |
| `music` / `nhac` | `!music` / `!nhac <tên hoặc link>` | Tìm nhạc từ SoundCloud/Spotify, gửi ảnh bìa và file audio mp3 vào chat. |
| `stik` / `tik` / `tiktok` | `!stik <link>` / `!tik <link>` / `!tiktok <link>` | Tải video TikTok không logo (no watermark) kèm thông tin chi tiết (tác giả, tim, view, nhạc, link tải trực tiếp). |
| `ai` | `!ai [câu hỏi \| xem \| xoa]` | Hỏi đáp với AI Google Gemini (nhớ 8 tin nhắn gần nhất, hỗ trợ `!ai xem` và `!ai xoa`). |
| `tomtat` / `sum` | `!tomtat [số tin nhắn]` | Dùng AI Gemini tóm tắt nhanh các tin nhắn gần nhất trong hội thoại/nhóm chat. |
| `thoitiet` / `weather` | `!thoitiet <thành phố>` | Xem dự báo thời tiết hiện tại và hôm nay (hỗ trợ viết tắt `hn`, `sg`, `dn`, `dl`...). |
| `dich` / `trans` | `!dich [mã ngôn ngữ] <văn bản>` | Dịch đa ngôn ngữ thông minh (tự động Việt ↔ Anh, hỗ trợ reply tin nhắn rồi gõ `!dich`). |
| `chon` / `pick` / `roll` | `!chon <A, B, C>` / `!chon 1-100` / `!chon xu` | Chọn ngẫu nhiên phương án, quay số hoặc tung đồng xu cho nhóm chat. |
| `qr` / `qrcode` | `!qr <nội dung hoặc link>` | Tạo ảnh mã QR chất lượng cao và gửi trực tiếp vào đoạn chat Zalo. |

---

## Chức năng tải video TikTok không logo (`!stik` / `!tik` / `!tiktok`)

- **Cú pháp**:
  - `!stik https://vt.tiktok.com/...`
  - `/stik https://vt.tiktok.com/...`
  - `!tik https://www.tiktok.com/@user/video/...`
  - `!tiktok https://www.tiktok.com/@user/video/...`
  - **Tự động tải**: Trong chat 1-1 riêng với bot, bạn chỉ cần gửi trực tiếp đường link TikTok mà không cần gõ lệnh.
- **Bot sẽ**:
  1. Gửi ảnh bìa kèm thông tin chi tiết: Tác giả (Tên & ID), Tiêu đề/Caption, Thời lượng, Âm nhạc nền, Lượt thích, Bình luận, Lượt xem, kèm đường dẫn tải trực tiếp không logo chất lượng cao.
  2. Tải dạng stream (có giới hạn dung lượng chống tràn RAM) và gửi trực tiếp tệp video `.mp4` không dán logo (no watermark) vào tin nhắn Zalo.
  3. Tự động xóa file tạm sau khi gửi để bảo toàn dung lượng đĩa.

---

## Chức năng tìm và gửi nhạc (`!music` / `!nhac`)

- Tìm theo tên bài hát bất kỳ trên SoundCloud:
  `!music Chúng ta của tương lai`
  `!nhac Nắng ấm xa dần`
- Gửi link bài hát từ Spotify:
  `!music https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT`
- Gửi link bài hát từ SoundCloud:
  `!music https://soundcloud.com/...`

Bot sẽ:
1. Gửi ảnh bìa của bài hát kèm thông tin chi tiết (Tên bài hát, Nghệ sĩ, Nguồn, Thời lượng).
2. Gửi file âm thanh audio (.mp3) trực tiếp lên đoạn chat để nghe.
3. Tự động dọn dẹp các file âm thanh tạm trên máy sau khi gửi.

---

## Hướng dẫn Host Bot chạy 24/7 (Lưu ý về Vercel)

### Tại sao không nên host bot trên Vercel?
- **Vercel** là nền tảng **Serverless / Edge Functions**: Mỗi tiến trình chỉ chạy khi có request HTTP đến và tự động tắt (sleep/terminate) sau **10 đến 60 giây**.
- **Zalo Userbot (`zca-js`)** hoạt động bằng cách kết nối liên tục **WebSocket 24/7** để đón nhận tin nhắn theo thời gian thực.
- Do đó, nếu deploy lên Vercel, bot sẽ bị ngắt kết nối ngay lập tức sau vài giây và không thể nhận được tin nhắn.

### Nền tảng khuyến nghị thay thế (Miễn phí, chạy 24/7)
Các nền tảng hỗ trợ tiến trình chạy ngầm liên tục (Background Worker / Container):
1. **Render.com** (Khuyên dùng nhất - có gói Free Web Service).
2. **Railway.app** (Triển khai 1-click từ GitHub).
3. **Koyeb** (Hỗ trợ 1 micro-instance miễn phí 24/7).
4. **VPS Linux cá nhân** (Dùng `pm2 start src/index.js` hoặc Docker).

---

### Hướng dẫn deploy lên Render.com (3 bước đơn giản)

#### Bước 1: Lấy thông tin phiên đăng nhập (Session)
1. Chạy bot ở máy tính cục bộ một lần và quét mã QR thành công:
   ```bash
   npm start
   ```
2. Sau khi quét mã QR trên điện thoại thành công, bot sẽ tự động in chuỗi **MÃ PHIÊN ZALO_SESSION MỚI** (chuỗi Base64) ra terminal và lưu vào `session.json`. Sao chép chuỗi mã phiên này.

> [!CAUTION]
> **Lưu ý cực kỳ quan trọng về lỗi `Cannot get session, login failed`:**
> - Máy chủ Render đặt ở nước ngoài (IP Datacenter) nên Zalo sẽ **chặn tính năng quét mã QR trực tiếp trên Render**.
> - Bạn **không thể** mở web Render để quét mã QR! Bắt buộc phải chạy `npm start` trên máy tính cá nhân (mạng Việt Nam) để lấy mã `ZALO_SESSION`, sau đó dán vào Render.

#### Bước 2: Đẩy mã nguồn lên GitHub
```bash
git add .
git commit -m "feat: Sẵn sàng deploy cloud"
git push origin master
```

#### Bước 3: Tạo Web Service trên Render
1. Truy cập [Render Dashboard](https://dashboard.render.com/) > Chọn **New +** > **Web Service**.
2. Kết nối tới kho lưu trữ GitHub của dự án.
3. Cấu hình:
   - **Runtime**: `Node`
   - **Build Command**: `npm install`
   - **Start Command**: `npm start`
4. Vào mục **Environment Variables** (Biến môi trường) và thêm:
   - `ZALO_SESSION`: Dán chuỗi `ZALO_SESSION` đã copy ở Bước 1.
   - `GEMINI_API_KEY`: Điền API key Google Gemini (nếu muốn dùng tính năng AI).
   - `BOT_PREFIX`: `!` (hoặc tiền tố tùy chọn).
   - `AUTO_REPLY_AI`: `false` (hoặc `true`).
5. Bấm **Deploy Web Service**. Bot sẽ tự động đăng nhập thông qua `ZALO_SESSION` và duy trì hoạt động 24/7!
