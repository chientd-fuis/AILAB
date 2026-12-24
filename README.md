# AILAB – Hướng dẫn cài đặt môi trường

Hướng dẫn này giúp bạn chuẩn bị mọi key, tài khoản và biến môi trường **trước khi** chạy code AILAB.
Làm theo thứ tự từ trên xuống. Mỗi mục ghi rõ: lấy ở đâu, chạy lệnh gì, điền vào biến nào.

> Danh sách đầy đủ các biến nằm trong file `.env.example`.
> Các đường dẫn và tên menu dưới đây là theo hiểu biết đến giữa năm 2026; giao diện các dịch vụ có thể đã đổi chỗ, hãy đối chiếu khi làm.

---


## 0. Chạy thử trên máy Windows (không cần tài khoản nào)

Để xem và bấm thử mọi tính năng trước khi đăng ký Neon, Vercel, Google, Facebook...:

```powershell
cd $HOME\AILAB
powershell -ExecutionPolicy Bypass -File .\chay-local.ps1
```

Script sẽ:
1. Kiểm tra Node.js.
2. Cài thư viện (lần đầu mất vài phút).
3. Tạo `.env.local`:
   - database **PGlite** lưu ngay trong thư mục `.data`;
   - **giả lập** AI, Google Drive, GitHub/Vercel và Facebook/TikTok;
   - khoá bảo mật ngẫu nhiên.
4. Tạo bảng trong database, build rồi chạy ở `http://localhost:3000`.
5. Tự mở trang đăng nhập khi server đã chạy. Bấm **Vào thẳng**, không cần mật khẩu (chỉ có ở localhost).

Tuỳ chọn:
- `-Reset` xoá dữ liệu thử để làm lại từ đầu.
- `-Dev` chạy chế độ phát triển (sửa code thấy ngay).
- `-RealAI` dùng Claude thật, qua API key (điền vào `.env.local`) hoặc qua máy tại nhà (`chay-worker-local.ps1`, xem mục 14).

Dữ liệu thử chỉ nằm trong `.data`. Xoá thư mục đó (hoặc chạy với `-Reset`) là sạch.

## Mục lục

1. [Chuẩn bị máy](#1-chuẩn-bị-máy)
2. [Tạo các khoá bí mật nội bộ](#2-tạo-các-khoá-bí-mật-nội-bộ)
3. [Claude API key](#3-claude-api-key)
4. [Database](#4-database)
   - [4A. Postgres trên Neon (mặc định)](#4a-postgres-trên-neon-mặc-định)
   - [4B. MongoDB Atlas (phương án thay thế)](#4b-mongodb-atlas-phương-án-thay-thế)
5. [Telegram bot](#5-telegram-bot)
6. [Email (Resend)](#6-email-resend)
7. [Google Drive](#7-google-drive)
8. [GitHub và Vercel (mảng Code)](#8-github-và-vercel-mảng-code)
9. [Upstash QStash (hẹn giờ đăng bài)](#9-upstash-qstash-hẹn-giờ-đăng-bài)
10. [Đưa biến lên Vercel](#10-đưa-biến-lên-vercel)
11. [Chạy lần đầu](#11-chạy-lần-đầu)
12. [Bảng tổng hợp biến môi trường](#12-bảng-tổng-hợp-biến-môi-trường)

---

## 1. Chuẩn bị máy

Cần cài:

| Công cụ | Dùng để | Kiểm tra |
| --- | --- | --- |
| Node.js 20 trở lên | Chạy app | `node -v` |
| Git | Quản lý code | `git --version` |
| Vercel CLI | Deploy, đặt biến môi trường | `vercel --version` |
| OpenSSL | Tạo khoá bí mật | `openssl version` |
| GitHub CLI (tuỳ chọn) | Tạo repo nhanh | `gh --version` |

```bash
# Cài Vercel CLI và đăng nhập
npm i -g vercel
vercel login

# (Tuỳ chọn) GitHub CLI
# macOS:  brew install gh
# Windows: winget install GitHub.cli
gh auth login
```

Tạo file biến môi trường trên máy:

```bash
cp .env.example .env.local
```

---

## 2. Tạo các khoá bí mật nội bộ

Đây là các khoá AILAB tự dùng, không lấy từ dịch vụ nào. Chạy từng lệnh, dán kết quả vào `.env.local`:

```bash
openssl rand -base64 32   # → ENCRYPTION_KEY
openssl rand -hex 24      # → CRON_SECRET
```

Windows không có OpenSSL thì dùng Node:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

Điền thêm:

```env
APP_URL=http://localhost:3000
APP_TIMEZONE=Asia/Tokyo        # múi giờ tính "hôm nay"/"tháng này" cho ngân sách
OWNER_EMAIL=email-cua-ban@gmail.com
```

> **Lưu ý:** `ENCRYPTION_KEY` dùng để mã hoá token Google, mạng xã hội và mã 2FA trong database. **Mất khoá này là mất toàn bộ dữ liệu đã mã hoá.** Hãy lưu một bản vào trình quản lý mật khẩu.

---

## 3. Claude API key

**Không có lệnh CLI nào tạo API key.** Key được tạo trên web Claude Console.

1. Vào **Claude Console**: <https://console.anthropic.com> (có thể tự chuyển sang `platform.claude.com`).
2. Đăng nhập, vào **Settings → Billing**, nạp credit. API tính tiền riêng, **gói Claude Pro/Max không dùng được cho API**.
3. Vào **Settings → API Keys → Create Key**, đặt tên `ailab-prod`.
4. Copy key ngay (dạng `sk-ant-api03-...`). Key chỉ hiện **một lần**.
5. Vào **Settings → Limits**, đặt giới hạn chi tiêu theo tháng (spend limit) để chặn chi phí bất ngờ.

Dán vào `.env.local`:

```env
ANTHROPIC_API_KEY=sk-ant-api03-...
```

Kiểm tra key chạy được:

```bash
curl https://api.anthropic.com/v1/messages \
  -H "x-api-key: $ANTHROPIC_API_KEY" \
  -H "anthropic-version: 2023-06-01" \
  -H "content-type: application/json" \
  -d '{"model":"claude-haiku-5-5","max_tokens":20,"messages":[{"role":"user","content":"ping"}]}'
```

Có JSON trả về chứa `"type":"message"` là key dùng được.

> **Đừng dùng** `claude setup-token` của Claude Code: lệnh đó tạo token cho gói thuê bao cá nhân, không phải API key cho app.

---

## 4. Database

Tài liệu dự án chọn **Postgres (Neon)**. Mục 4B dành cho trường hợp bạn muốn đổi sang MongoDB. **Chỉ làm một trong hai.**

### 4A. Postgres trên Neon (mặc định)

**Cách 1 – qua Vercel (dễ nhất, tự điền biến):**

1. Vào Vercel Dashboard → project AILAB → **Storage → Create Database → Neon (Postgres)**.
2. Chọn gói **Free**, region gần nhất (ví dụ Singapore), đặt tên `ailab`.
3. Bấm **Connect** vào project. Vercel tự thêm `DATABASE_URL` và các biến liên quan.
4. Mở biến `DATABASE_URL_UNPOOLED` trong **Settings → Environment Variables** (hoặc trên Neon), copy giá trị để chạy migration bên dưới.

   > Đừng chạy `vercel env pull .env.local`: lệnh này ghi đè cấu hình chạy thử trên máy.

**Cách 2 – tạo trực tiếp trên Neon:**

1. Đăng ký tại <https://neon.tech>, tạo project `ailab`, chọn region gần nhất.
2. Vào **Dashboard → Connect**, copy 2 chuỗi:
   - Bật **Connection pooling** → copy vào `DATABASE_URL` (host có chữ `-pooler`).
   - Tắt pooling → copy vào `DATABASE_URL_UNPOOLED` (dùng cho migration).

   Hoặc dùng Neon CLI:

   ```bash
   npx neonctl auth
   npx neonctl projects create --name ailab
   npx neonctl connection-string --pooled     # → DATABASE_URL
   npx neonctl connection-string              # → DATABASE_URL_UNPOOLED
   ```

**Tạo bảng, dữ liệu mặc định và tài khoản chủ** (PowerShell, chạy một lần):

```powershell
npm install
$env:DATABASE_URL_UNPOOLED = "postgresql://..."      # chuỗi trực tiếp từ Neon
$env:OWNER_EMAIL = "email-cua-ban@gmail.com"
$env:OWNER_PASSWORD = "mật khẩu ít nhất 12 ký tự"
npm run db:migrate
Remove-Item Env:DATABASE_URL_UNPOOLED, Env:OWNER_EMAIL, Env:OWNER_PASSWORD
```

Phải thấy dòng `✔ Đã tạo tài khoản chủ: <email của bạn>`. Chạy lại lệnh này không đổi mật khẩu đang có.

**Kiểm tra kết nối:**

```bash
psql "$DATABASE_URL_UNPOOLED" -c "select now();"
```

> Đặt region của Vercel Functions cùng khu vực với database (Project Settings → Functions → Region) để truy vấn nhanh hơn.

### 4B. MongoDB Atlas (phương án thay thế)

Chỉ làm mục này nếu quyết định dùng MongoDB thay Postgres. Khi đó code sẽ dùng Mongoose thay cho Drizzle.

1. Đăng ký tại <https://www.mongodb.com/atlas>, tạo cluster **M0 (Free)**, chọn AWS, region gần nhất.
2. **Database Access → Add New Database User**: tạo user `ailab`, mật khẩu dài, quyền `readWrite` cho database `ailab`.
3. **Network Access → Add IP Address → `0.0.0.0/0`**.
   Vercel không có IP cố định nên phải mở cho mọi IP. Vì vậy mật khẩu user phải thật mạnh.
4. **Database → Connect → Drivers**, copy chuỗi `mongodb+srv://...`, thay `<password>`.
5. Điền vào `.env.local`:

   ```env
   MONGODB_URI=mongodb+srv://ailab:MAT_KHAU@cluster0.xxxxx.mongodb.net/?retryWrites=true&w=majority
   MONGODB_DB=ailab
   ```

   Xoá hoặc để trống `DATABASE_URL` và `DATABASE_URL_UNPOOLED`.

Hoặc dùng Atlas CLI:

```bash
# macOS:  brew install mongodb-atlas-cli
# Windows: winget install MongoDB.MongoDBAtlasCLI
atlas auth login
atlas setup          # làm theo hướng dẫn: chọn M0, tạo user, mở IP
```

Kiểm tra kết nối:

```bash
npx mongosh "$MONGODB_URI" --eval "db.runCommand({ ping: 1 })"
```

**So sánh nhanh để quyết định:**

| Tiêu chí | Postgres (Neon) | MongoDB Atlas |
| --- | --- | --- |
| Gói miễn phí | Có | Có (M0, 512 MB) |
| Tích hợp Vercel | Có sẵn trong Storage, tự điền biến | Có qua Marketplace |
| Hợp với dữ liệu AILAB | Tốt: nhiều quan hệ (user – vai trò – bài – duyệt – lịch) | Được, nhưng phải tự giữ quan hệ giữa các collection |
| Mẫu với form động (JSON) | Dùng cột `jsonb` | Tự nhiên |
| Mở IP | Không cần | Phải mở `0.0.0.0/0` |

---

## 5. Telegram bot

1. Mở Telegram, chat với **@BotFather**, gõ `/newbot`, đặt tên (ví dụ `AILAB Notify`) và username (kết thúc bằng `bot`).
2. BotFather trả về token dạng `123456789:AA...` → điền `TELEGRAM_BOT_TOKEN`.
3. **Lấy ID nhóm chung:**
   - Tạo nhóm Telegram, thêm bot vào nhóm, gửi một tin bất kỳ trong nhóm.
   - Chạy:

     ```bash
     curl "https://api.telegram.org/bot$TELEGRAM_BOT_TOKEN/getUpdates"
     ```

   - Tìm `"chat":{"id":-100...,"type":"supergroup"}` → điền `TELEGRAM_GROUP_CHAT_ID`.
4. **Lấy ID chat riêng của bạn:** nhắn riêng cho bot một tin, chạy lại lệnh trên, tìm `"type":"private"` → điền `TELEGRAM_OWNER_CHAT_ID`.
5. Thử gửi tin:

   ```bash
   curl -X POST "https://api.telegram.org/bot$TELEGRAM_BOT_TOKEN/sendMessage" \
     -d chat_id="$TELEGRAM_GROUP_CHAT_ID" -d text="AILAB đã kết nối"
   ```

> Nếu `getUpdates` trả về rỗng: gửi thêm một tin trong nhóm rồi chạy lại. Nếu bot đã đặt webhook thì `getUpdates` không trả về gì; xoá webhook bằng `curl "https://api.telegram.org/bot$TELEGRAM_BOT_TOKEN/deleteWebhook"`.

---

## 6. Email (Resend)

Email chỉ dùng cho lời mời và khôi phục tài khoản.

1. Đăng ký tại <https://resend.com>, vào **API Keys → Create API Key** → điền `RESEND_API_KEY`.
2. Giữ `EMAIL_FROM=AILAB <onboarding@resend.dev>`.

> **Giới hạn quan trọng:** AILAB dùng tên miền mặc định `*.vercel.app`, nên không xác minh được tên miền gửi thư. Khi chưa có tên miền riêng, Resend chỉ cho gửi tới **chính email đăng ký Resend**. Vì vậy lời mời thành viên sẽ là **link copy được**, bạn gửi qua Telegram hoặc tin nhắn. Khi nào có tên miền riêng thì xác minh trong Resend để gửi email cho mọi người.

---

## 7. Google Drive

AILAB lưu ảnh và video vào Drive cá nhân của bạn, chỉ truy cập những file do chính nó tạo (scope `drive.file`).

1. Vào <https://console.cloud.google.com>, tạo project `ailab`.
2. **APIs & Services → Library**, bật **Google Drive API**.
3. **APIs & Services → OAuth consent screen**:
   - User type: **External**.
   - Điền tên app `AILAB`, email hỗ trợ là email của bạn.
   - Scopes: thêm `.../auth/drive.file`.
   - Test users: thêm email Google của bạn.
4. **APIs & Services → Credentials → Create Credentials → OAuth client ID**:
   - Loại: **Web application**.
   - Authorized redirect URIs, thêm cả hai:
     - `http://localhost:3000/api/settings/drive/callback`
     - `https://<ten-du-an>.vercel.app/api/settings/drive/callback`
   - Copy **Client ID** → `GOOGLE_CLIENT_ID`, **Client secret** → `GOOGLE_CLIENT_SECRET`.
5. **Chuyển app sang Production:** OAuth consent screen → **Publish app**.

> **Vì sao phải Publish:** khi app ở chế độ *Testing*, Google thu hồi quyền truy cập sau **7 ngày**, khiến AILAB mất kết nối Drive mỗi tuần. Scope `drive.file` thường không bắt buộc Google duyệt; nếu Google yêu cầu xác minh, app vẫn dùng được cho chính bạn kèm cảnh báo "chưa xác minh" khi đăng nhập.

Sau khi chạy app, vào **Cài đặt chung → Kết nối → Google Drive → Kết nối Google Drive** để đăng nhập Google một lần (cần nhập 2FA trước). AILAB tạo thư mục `AILAB` trên Drive của bạn; refresh token được mã hoá và lưu trong database.

**Giới hạn file:** ảnh JPG/PNG/WebP tối đa 25 MB, video MP4/MOV/WebM tối đa 1 GB. File đi thẳng từ trình duyệt lên Drive (không qua Vercel), nên không bị giới hạn 4,5 MB của Vercel.

**Thử khi chưa có Google:** đặt `DRIVE_MOCK=1` (và tuỳ chọn `DRIVE_MOCK_DIR`, mặc định `.data/drive-mock`), file sẽ lưu trên máy. Chỉ dùng khi chạy thử trên máy, **không đặt trên Vercel**.

---

## 8. GitHub và Vercel (mảng Code)

### GitHub token

1. GitHub → **Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token**.
2. Đặt tên `ailab`, thời hạn tối đa cho phép (nhớ gia hạn khi hết).
3. **Repository access → Only select repositories**: chọn các repo AILAB được sửa.
4. **Permissions → Repository permissions:**

   | Quyền | Mức | Để làm gì |
   | --- | --- | --- |
   | Contents | Read and write | Đọc file, commit |
   | Actions | Read and write | Xem và chạy workflow |
   | Workflows | Read and write | Chỉ cần nếu muốn AILAB sửa file trong `.github/workflows` |
   | Metadata | Read-only | Bắt buộc, tự bật |

5. Copy token (`github_pat_...`) → `GITHUB_TOKEN`.

Kiểm tra:

```bash
curl -H "Authorization: Bearer $GITHUB_TOKEN" https://api.github.com/user/repos?per_page=5
```

> Không dùng `gh auth token`: token của GitHub CLI có quyền rộng trên mọi repo.

### Vercel token

1. Vercel → **Account Settings → Tokens → Create Token**, đặt tên `ailab`, scope là tài khoản hoặc team chứa các project.
2. Copy → `VERCEL_TOKEN`.
3. Nếu project nằm trong một team, lấy team ID:

   ```bash
   vercel teams ls
   ```

   Hoặc xem ở **Team Settings → General → Team ID** → điền `VERCEL_TEAM_ID`.

Kiểm tra:

```bash
curl -H "Authorization: Bearer $VERCEL_TOKEN" "https://api.vercel.com/v9/projects?limit=5"
```

### Dùng mảng Code

1. **Code → + Thêm repo**, chọn repo trong danh sách token được cấp. AILAB tự nhận nhánh mặc định và tự nối project Vercel nếu project đó liên kết với repo trên GitHub. Nếu không tự nối được, vào tab **Deploy** để chọn project.
2. Tab **Chat với Claude** (mở sẵn khi vào repo): gõ yêu cầu như đang chat, không cần chọn file. Claude tự đọc các file cần thiết rồi sửa, một lần có thể sửa hoặc thêm nhiều file. Gõ `@` để chỉ đích danh một file. Mỗi file sửa hiện diff ngay trong chat, bấm **Bỏ** nếu không muốn giữ. Bấm **Commit … file** để đưa tất cả lên trong một commit.
   - Tab **Sửa từng file** vẫn còn: chọn file, bấm **Nhờ Claude sửa** hoặc **Sửa tay**.
3. **Commit…**: gõ tên repo để xác nhận. Nếu lần nhập 2FA gần nhất đã quá 10 phút, AILAB hỏi lại mã. Commit đi thẳng vào `main`/`master`, không tạo nhánh hay Pull Request.
4. Tab **Lịch sử AILAB** → **Hoàn tác**: tạo một commit mới đưa file về như trước. Không viết lại lịch sử git. Nếu file đã bị sửa tiếp sau commit đó, AILAB hỏi lại trước khi ghi đè.

Giới hạn hiện tại:

- Chỉ sửa được file văn bản, mỗi file tối đa 200 KB. Không mở được file nhị phân.
- Trong chat, Claude sửa và thêm file được, nhưng không xoá, đổi tên file hay chạy lệnh/kiểm thử được. Xem kỹ diff trước khi commit.
- Nếu ai đó sửa file trên GitHub sau khi bạn mở, commit sẽ bị chặn để không ghi đè. Khi đó mở lại file và sửa lại.
- Nhánh có bật bảo vệ (branch protection) thì không commit thẳng được. AILAB sẽ cảnh báo.
- File dài cần nhiều token. Mức trần đặt ở **Cài đặt → Chi phí AI → Token tối đa khi sửa code** (mặc định 32.000).
- Chạy tay workflow chỉ áp dụng cho workflow có `workflow_dispatch`.

**Thử khi chưa có token:** đặt `CODE_MOCK=1` (và tuỳ chọn `CODE_MOCK_DIR`, mặc định `.data/code-mock`), AILAB sẽ dùng 3 repo mẫu và 1 project Vercel mẫu trên máy. Chế độ này tự tắt trên Vercel.

---

## 9. Upstash QStash (hẹn giờ đăng bài)

Chỉ cần từ giai đoạn đăng bài (giai đoạn 4).

1. Đăng ký tại <https://console.upstash.com>, vào **QStash**.
2. Copy `QSTASH_TOKEN`, `QSTASH_CURRENT_SIGNING_KEY`, `QSTASH_NEXT_SIGNING_KEY`.

Hoặc cài qua Vercel: Dashboard → **Integrations / Marketplace → Upstash → QStash**, kết nối vào project để tự điền biến.

> QStash cần gọi được về app qua internet, nên chỉ thử được trên bản đã deploy (hoặc dùng tunnel như `ngrok` khi chạy trên máy).

---

## 10. Đưa biến lên Vercel

Trên Vercel, đổi `APP_URL` theo tên miền thật:

```env
APP_URL=https://<ten-du-an>.vercel.app
```

Không đặt `OWNER_PASSWORD` trên Vercel: app không cần, chỉ `db:migrate` dùng.

> **Migration tự chạy khi deploy:** Vercel dùng script `vercel-build` (`npm run db:migrate && next build`), nên mỗi lần deploy database trên Vercel được cập nhật bảng mới trước khi build. Script này chạy lại nhiều lần vẫn an toàn. Nếu đã đặt Build Command riêng trong Settings, xoá đi để Vercel dùng `vercel-build`.

Thêm từng biến (CLI hỏi giá trị, dán vào):

```bash
vercel env add ANTHROPIC_API_KEY production
vercel env add ENCRYPTION_KEY production
# ... lặp lại cho các biến còn lại trong bảng mục 12
```

Hoặc vào Dashboard → project → **Settings → Environment Variables**, dán nhiều biến một lúc.

Xem lại danh sách:

```bash
vercel env ls
```

Deploy lại để biến mới có hiệu lực:

```bash
vercel --prod
```

> **Đổi tên miền** thì nên sửa `APP_URL` rồi deploy lại để link mời và chuyển hướng dùng đúng tên miền. Đăng nhập và thao tác ghi vẫn chạy trên tên miền đang mở (kể cả link preview).

---

## 11. Chạy lần đầu

```bash
npm install
npm run db:migrate
npm run dev
```

> **Chạy thử trên máy không cần Neon:** đặt `DATABASE_URL=pglite:./.data/dev` trong `.env.local`. App dùng Postgres nhúng (PGlite), lưu dữ liệu trong thư mục `.data/`. Chỉ dùng để thử, không dùng cho Vercel.

1. Tài khoản chủ được `db:migrate` tạo sẵn từ `OWNER_EMAIL` và `OWNER_PASSWORD` (mục 4A).
2. Mở `/login`, đăng nhập bằng email và mật khẩu đó.
3. Lần đầu, quét mã QR 2FA bằng Google Authenticator hoặc 1Password. Chủ workspace bắt buộc có 2FA.
4. **Lưu 10 mã khôi phục** ở nơi an toàn.
5. Xoá `OWNER_PASSWORD` khỏi `.env.local` nếu có đặt ở đó.
6. Vào **Cài đặt chung** để đặt giới hạn chi phí, kết nối Google Drive và kiểm tra Telegram.

**Quên mật khẩu:**
- Chủ: ở trang đăng nhập bấm **Quên mật khẩu? Dùng mã khôi phục**, nhập 2FA, rồi đổi ở **Cài đặt → Bảo mật**. Mất cả mã khôi phục thì chạy lại lệnh ở mục 4A kèm `$env:OWNER_PASSWORD_RESET = "1"` (nhớ xoá biến này sau đó). 2FA vẫn giữ nguyên.
- Thành viên: chủ vào **Cài đặt → Thành viên → Cấp mật khẩu**.

---

## 12. Bảng tổng hợp biến môi trường

| Biến | Cần từ giai đoạn | Lấy ở đâu |
| --- | --- | --- |
| `APP_URL` | 1 | Tự đặt (localhost hoặc tên miền Vercel) |
| `APP_TIMEZONE` | 1 | Tự đặt, mặc định `Asia/Tokyo` |
| `ENCRYPTION_KEY` | 1 | `openssl rand -base64 32` |
| `OWNER_EMAIL` | 1 | Email của bạn |
| `OWNER_PASSWORD` | 1 (chỉ khi chạy `db:migrate`) | Tự đặt, ít nhất 12 ký tự |
| `DATABASE_URL`, `DATABASE_URL_UNPOOLED` | 1 | Neon (mục 4A) |
| `MONGODB_URI`, `MONGODB_DB` | 1 (chỉ khi chọn MongoDB) | MongoDB Atlas (mục 4B) |
| `ANTHROPIC_API_KEY` | 1 | Claude Console (mục 3) |
| `TELEGRAM_BOT_TOKEN` | 1 | @BotFather (mục 5) |
| `TELEGRAM_GROUP_CHAT_ID`, `TELEGRAM_OWNER_CHAT_ID` | 1 | `getUpdates` (mục 5) |
| `TELEGRAM_WEBHOOK_SECRET` | 1 | `openssl rand -hex 16` |
| `RESEND_API_KEY`, `EMAIL_FROM` | 1 | Resend (mục 6) |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | 2 | Google Cloud Console (mục 7) |
| `GOOGLE_DRIVE_FOLDER_NAME` | 2 | Tự đặt, mặc định `AILAB` |
| `GITHUB_TOKEN` | 3 | GitHub fine-grained token (mục 8) |
| `VERCEL_TOKEN`, `VERCEL_TEAM_ID` | 3 | Vercel (mục 8) |
| `QSTASH_TOKEN`, `QSTASH_CURRENT_SIGNING_KEY`, `QSTASH_NEXT_SIGNING_KEY` | 4 | Upstash (mục 9) |
| `CRON_SECRET` | 4 | `openssl rand -hex 24` (mục 13) |
| `META_APP_ID`, `META_APP_SECRET` | 4 | Meta for Developers (mục 13) |
| `FB_GRAPH_VERSION` | 4 (tuỳ chọn) | Mặc định `v23.0` |
| `TIKTOK_CLIENT_KEY`, `TIKTOK_CLIENT_SECRET` | 4 | TikTok for Developers (mục 13) |

---

## 13. Đăng bài lên Facebook Fanpage và TikTok

### Cách AILAB đăng

| Nơi đăng | Cách đăng | Ghi chú |
| --- | --- | --- |
| Facebook Fanpage | **Tự đăng** chữ, 1 ảnh, nhiều ảnh (tối đa 10) hoặc 1 video | Bài hẹn giờ được gửi sang Facebook ngay lúc lên lịch, và Facebook tự đăng đúng giờ. Giờ hẹn phải cách hiện tại 10 phút đến 29 ngày. Hẹn dưới 10 phút thì AILAB tự đăng khi đến giờ. |
| TikTok, đã kết nối | **Gửi video vào hộp thư TikTok** làm bản nháp | Đến giờ, AILAB gửi video lên TikTok và báo vào nhóm Telegram kèm caption. Bạn mở app TikTok, dán caption rồi bấm đăng. |
| TikTok, chưa kết nối | **Nhắc đăng tay** | Đến giờ, AILAB báo Telegram và hiện mục "Cần đăng tay". Bạn tải video, copy caption, đăng xong bấm "Đã đăng". |

Vì sao TikTok chưa tự đăng thẳng: đăng công khai qua API (Direct Post) cần TikTok duyệt app. Khi chưa được duyệt, bài chỉ ở chế độ riêng tư. Gửi vào hộp thư rồi bấm đăng trong app là cách chắc chắn nhất cho dùng cá nhân.

### Tạo app Facebook (Meta)

Giao diện Meta thay đổi thường xuyên. Nếu tên nút khác với dưới đây, hãy tìm mục có ý nghĩa tương tự.

1. Vào <https://developers.facebook.com/apps> → **Create App**. Chọn use case liên quan tới quản lý Page (ví dụ "Manage everything on your Page"). Nếu được hỏi loại app, chọn **Business**.
2. Trong app, thêm sản phẩm **Facebook Login** (hoặc **Facebook Login for Business**) → **Settings** → **Valid OAuth Redirect URIs**:
   - `https://<ten-du-an>.vercel.app/api/platforms/facebook/callback`
3. Ở mục **Permissions**, đảm bảo có `pages_show_list`, `pages_manage_posts` và `pages_read_engagement`.
4. **App settings → Basic**: copy **App ID** → `META_APP_ID`, **App Secret** → `META_APP_SECRET`.
5. Để app ở chế độ **Development**: tài khoản admin của app vẫn dùng được các quyền trên với Page của chính mình, không cần gửi Meta duyệt.
6. Trong AILAB: **Cài đặt → Kết nối → Nền tảng đăng bài → Kết nối Facebook**, rồi chọn các Fanpage cho phép. Mỗi Page hiện thành một dòng, tắt được những Page không dùng.

Token Page không tự hết hạn. Nếu bạn đổi mật khẩu Facebook hoặc gỡ quyền của app, AILAB đánh dấu "mất kết nối" và báo Telegram; khi đó bấm **Kết nối lại**.

### Tạo app TikTok (tuỳ chọn)

Không có app TikTok vẫn dùng được chế độ nhắc đăng tay.

1. Vào <https://developers.tiktok.com> → **Manage apps → Connect an app**.
2. Thêm sản phẩm **Login Kit** và **Content Posting API**. Bật scope `user.info.basic` và `video.upload`.
3. Redirect URI: `https://<ten-du-an>.vercel.app/api/platforms/tiktok/callback`.
4. Copy **Client key** → `TIKTOK_CLIENT_KEY`, **Client secret** → `TIKTOK_CLIENT_SECRET`.
5. Nếu app chưa được TikTok duyệt, thử chế độ **Sandbox** và thêm tài khoản TikTok của bạn vào danh sách người dùng thử. Quy định này TikTok thay đổi theo thời gian; nếu không kết nối được, hãy dùng chế độ nhắc đăng tay.

Giới hạn: video gửi qua AILAB tối đa 250 MB (do thời gian chạy của Vercel). TikTok không nhận caption qua hộp thư, nên caption được gửi vào Telegram để copy.

### Đúng giờ: QStash và cron dự phòng

- **Facebook** không cần gì thêm, vì Facebook tự đăng đúng giờ.
- **TikTok** (gửi hộp thư hoặc nhắc tay) cần AILAB chạy đúng giờ:
  - **QStash** (mục 9): AILAB hẹn QStash gọi lại đúng giờ. Nên dùng.
  - **Cron dự phòng**: file `vercel.json` cho Vercel gọi `/api/publish/tick` mỗi ngày lúc 0h giờ Tokyo (gói Hobby chỉ cho cron mỗi ngày một lần). Đặt `CRON_SECRET` là một chuỗi ngẫu nhiên, Vercel sẽ tự gửi kèm khi gọi.
  - Ngoài ra, mỗi khi có người mở lịch hoặc trang bài viết, AILAB cũng kiểm tra bài đến hạn (tối đa mỗi phút một lần).

### Lên lịch

1. Bài phải ở trạng thái **Đã duyệt**. Sau khi duyệt vẫn tải video/ảnh thêm được, ví dụ duyệt kịch bản xong mới quay video.
2. Trong trang bài: **Đăng bài → + Lên lịch / Đăng** → chọn Fanpage / TikTok → sửa caption (AILAB tự lấy từ bản đã duyệt) → chọn ảnh/video → **Đăng ngay** hoặc **Hẹn giờ**.
3. Theo dõi ở **AI Creator → Lịch đăng**. Bài lỗi có nút **Thử lại**; bài đang hẹn có **Đổi giờ** và **Huỷ** (huỷ sẽ xoá luôn bài hẹn trên Facebook).
4. Thành viên chỉ lập lịch được khi chủ bật quyền "Lập lịch" trong **Cài đặt → Thành viên**.

**Thử khi chưa có app:** đặt `PUBLISH_MOCK=1` (và tuỳ chọn `PUBLISH_MOCK_DIR`): AILAB giả lập 2 Fanpage và 1 tài khoản TikTok. Chế độ này tự tắt trên Vercel.

---

## 14. Chạy AI bằng gói Claude Pro/Max (máy tại nhà, Windows)

Không muốn trả tiền API? AILAB có thể chạy mọi việc AI bằng **Claude Code trên máy Windows của bạn**, đăng nhập bằng gói Pro/Max.

```
AILAB (Vercel) ──xếp việc──▶ hàng đợi ◀──hỏi "có việc không?"── AILAB Worker (máy Windows)
                                                                  │ chạy: claude -p (gói Pro/Max)
AILAB nhận kết quả ◀──────────────────── gửi kết quả ─────────────┘
```

### Vì sao không dán token gói Claude vào AILAB

Gói subscription chỉ được dùng trong app Claude và Claude Code. Đem token của gói (ví dụ từ `claude setup-token`) vào ứng dụng khác là trái điều khoản, và Anthropic có chặn. Cách ở đây là chính Claude Code chạy trên máy bạn, cho việc của bạn. Thành viên khác **không** dùng gói của bạn (xem bên dưới).

### Cài đặt (khoảng 10 phút)

1. **Cài Node.js** (nếu chưa có): mở PowerShell, chạy `winget install OpenJS.NodeJS.LTS`, rồi mở cửa sổ PowerShell mới.
2. **Cài Claude Code** và đăng nhập:
   ```powershell
   irm https://claude.ai/install.ps1 | iex
   claude            # chạy một lần, chọn đăng nhập bằng tài khoản Claude (Pro/Max)
   ```
   Thử nhanh: `powershell -ExecutionPolicy Bypass -File .\worker\test-claude.ps1` phải trả về JSON có `"result":"OK"`.
3. Trong AILAB: **Cài đặt → Kết nối → Máy chạy AI tại nhà → Cài máy tại nhà**. Xác nhận 2FA, AILAB hiện **token** (chỉ hiện một lần) và một lệnh cài sẵn.
4. Trên máy Windows, dán lệnh AILAB đưa. Có hai cách:

   **Nên dùng: chạy cả khi chưa đăng nhập.** Máy vừa khởi động (ví dụ sau Windows Update hay mất điện) là worker chạy luôn, không cần ai đăng nhập. Gọi từ điện thoại lúc nào cũng được.
   - Bấm chuột phải vào PowerShell → **Run as administrator**, `cd` tới thư mục mã nguồn AILAB, rồi chạy:
     ```powershell
     powershell -ExecutionPolicy Bypass -File .\worker\install.ps1 -Url https://<ten-du-an>.vercel.app -Token ailabw_... -AtStartup -KeepAwake
     ```
   - Script hỏi **mật khẩu Windows** một lần, để Task Scheduler chạy worker dưới tài khoản của bạn (Claude Code dùng đăng nhập gói Pro/Max của tài khoản đó). Mật khẩu do Windows lưu, AILAB không lưu. Nếu bạn đăng nhập Windows bằng tài khoản Microsoft, nhập **mật khẩu tài khoản Microsoft**, không phải mã PIN.
   - `-KeepAwake` tắt chế độ ngủ và ngủ đông khi cắm điện. Màn hình vẫn tắt bình thường.

   **Đơn giản: chỉ chạy khi đã đăng nhập.** Dùng PowerShell thường, không cần mật khẩu:
   ```powershell
   powershell -ExecutionPolicy Bypass -File .\worker\install.ps1 -Url https://<ten-du-an>.vercel.app -Token ailabw_...
   ```

   Cả hai cách đều:
   - kiểm tra Node và Claude Code;
   - chép worker vào `%LOCALAPPDATA%\AILAB-Worker`;
   - ghi file cấu hình (chỉ tài khoản Windows của bạn đọc được);
   - tạo tác vụ **"AILAB Worker"** trong Task Scheduler.

   Cài lại (đổi token, đổi cách chạy) cứ chạy lại lệnh, script tự thay tác vụ cũ.
5. Quay lại AILAB, bấm **Gửi việc thử**. Thấy "Máy tại nhà trả lời …" là xong. Sau đó chuyển **AI đang chạy bằng** sang **Máy tại nhà**.

### Dùng hằng ngày

- **Dùng từ điện thoại:** mở AILAB trên trình duyệt điện thoại như bình thường. Điện thoại không kết nối thẳng vào máy ở nhà, nên không cần mở cổng router. Mẹo: Safari → Chia sẻ → **Thêm vào Màn hình chính** (Android: Chrome → ⋮ → **Thêm vào màn hình chính**) để mở AILAB như một app, có thanh tab ở dưới.
- **Máy phải bật và có mạng.** AILAB không đánh thức được máy từ xa. Khi máy tắt, AILAB báo "Máy chạy AI tại nhà không phản hồi" sau khoảng 1 phút, không treo.
- Để máy luôn sẵn sàng:
  - cài với `-AtStartup -KeepAwake`;
  - đặt **Active hours** trong Windows Update;
  - nếu BIOS có mục "Restore on AC power loss" thì đặt **Power On**, để máy tự bật lại sau khi mất điện.
- **Lượt dùng tính vào gói Claude.** Hết lượt thì việc AI báo lỗi "có thể đã hết lượt của gói Claude"; chờ gói hồi lượt rồi thử lại, hoặc tạm chuyển về API key.
- **Không tốn tiền API:** chi phí ghi 0 USD, số token vẫn được ghi để bạn theo dõi.
- **Chat AI** trả lời cả câu một lần thay vì hiện từng chữ.
- **Ảnh đính kèm chưa gửi được cho Claude** ở chế độ này (AILAB ghi chú cho Claude biết là có ảnh).
- Model phải có trong gói của bạn (ví dụ gói Pro có thể không có Opus trong Claude Code). Nếu không có, việc báo lỗi; chọn Sonnet.
- Xem log trên máy: `Get-Content "$env:LOCALAPPDATA\AILAB-Worker\worker.log" -Tail 30 -Wait`
- Gỡ: `powershell -ExecutionPolicy Bypass -File .\worker\uninstall.ps1`, rồi bấm **Thu hồi** trong AILAB.

### Thành viên

Gói Claude là của riêng bạn, nên ở chế độ máy tại nhà:
- Nếu **có** `ANTHROPIC_API_KEY`: thành viên được bật "Sửa bằng AI" vẫn dùng, nhưng qua API key (tính tiền như cũ).
- Nếu **không có** API key: thành viên không dùng được AI. Mọi việc AI của bạn (chủ) chạy qua máy tại nhà.

### An toàn

- Worker chỉ gọi ra ngoài tới AILAB (không mở cổng nào trên máy). Token máy tại nhà chỉ dùng được để nhận việc AI và trả kết quả. Thu hồi trong AILAB là máy cũ bị chặn ngay.
- Worker chạy `claude -p` trong một thư mục tạm trống, chặn hết công cụ (đọc/ghi file, chạy lệnh, web) và bỏ qua `ANTHROPIC_API_KEY` trên máy để luôn dùng gói subscription.
- Database được nghỉ khi rảnh: worker hỏi "có việc không?" qua bộ nhớ đệm của Next (6 giây một lần), không chạm database; chỉ báo "còn sống" mỗi 30 phút.

---

## Xử lý sự cố thường gặp

| Hiện tượng | Nguyên nhân thường gặp | Cách xử lý |
| --- | --- | --- |
| Đăng nhập báo "Origin không hợp lệ" | `APP_URL` không khớp địa chỉ đang mở | Sửa `APP_URL` rồi deploy lại |
| Đúng mật khẩu vẫn báo sai | Chưa tạo tài khoản chủ trên đúng database | Chạy lại `db:migrate` (mục 4A), xem email được in ra |
| Claude trả lỗi 401 | Key sai hoặc đã bị xoá | Tạo key mới trong Console |
| Claude trả lỗi 400 về credit | Hết credit | Nạp thêm trong Console → Billing |
| Mất kết nối Drive sau 7 ngày | OAuth app còn ở chế độ Testing | Publish app (mục 7, bước 5) |
| Không kết nối được MongoDB | Chưa mở Network Access | Thêm `0.0.0.0/0` (mục 4B) |
| Commit bị GitHub từ chối | Token thiếu quyền Contents hoặc repo chưa được chọn | Sửa token (mục 8) |
| Biến mới không có tác dụng trên Vercel | Chưa deploy lại | `vercel --prod` |

---

## Phụ lục: cấu trúc code (giai đoạn 1–4 + máy tại nhà)

```
app/
  (app)/            Các trang trong workspace (cần đăng nhập): Tổng quan, AI Creator, Chat, Code, Cài đặt
  login/ setup/ invite/   Trang đăng nhập, bật 2FA, nhận lời mời
  api/auth/*        Mật khẩu, 2FA, mã khôi phục, phiên đăng nhập
  api/invites, api/members      Lời mời và phân quyền thành viên
  api/chat, api/conversations   Chat với Claude (stream, ghi token)
  api/settings/*, api/usage     Giới hạn chi phí, bảng giá, thống kê, kết nối Drive
  (app)/creator/    Thư viện (kanban), tạo yêu cầu, chi tiết bài, Mẫu, AI Skill
  api/creator/contents/*        Yêu cầu, tạo bằng AI, sửa tay, sửa bằng AI, gửi duyệt, duyệt, bình luận
  api/creator/uploads, assets   Tải ảnh/video lên Drive, xem lại qua proxy
  api/creator/templates/*       Quản lý mẫu, chạy thử
  api/creator/skills/*          Skill: sửa hướng dẫn, rút bài học, giữ/bỏ, quay lại phiên bản
  (app)/code/       Danh sách repo, trang repo (sửa code, tổng quan, deploy, lịch sử), dán code
  api/code/repos/*  Repo, cây file, đọc file, sửa bằng AI (tạo bản nháp), chat, Actions, deploy
  api/code/chats/*  Chat sửa cả repo: tin nhắn, đổi model, xoá
  api/code/edits/*  Bản nháp: sửa tay, bỏ, commit một hoặc nhiều file (2FA + gõ tên repo)
  api/status        Số liệu cho thanh trạng thái cuối trang
  api/code/commits/[id]/undo    Hoàn tác bằng commit mới
  api/code/vercel/* Project, redeploy, log build
  (app)/creator/calendar        Lịch đăng theo tháng
  api/platforms/*   Kết nối Facebook Fanpage / TikTok (OAuth), bật/tắt, gỡ
  api/creator/contents/[id]/publications   Lên lịch / đăng ngay
  api/publications/*            Huỷ, đổi giờ, thử lại, đánh dấu đã đăng; lịch
  api/publish/tick  Chạy bài đến giờ (QStash, Vercel Cron)
  api/publish/media/[token]     Link có chữ ký để Facebook/TikTok tải file từ Drive
  api/worker/*      Máy tại nhà: signal (có việc không), claim, jobs/[id] (trả kết quả), heartbeat, kick
  api/settings/worker           Tạo/thu hồi token, đổi chế độ API ↔ máy tại nhà, gửi việc thử
worker/             ailab-worker.mjs (chạy trên Windows), install.ps1, uninstall.ps1, test-claude.ps1
lib/
  auth/             session.ts (phiên, step-up), totp.ts, ratelimit.ts, challenge.ts (trạng thái OAuth)
  ai/               claude.ts (gọi Claude + ghi chi phí), budget.ts (giới hạn, cảnh báo), worker.ts (hàng đợi máy tại nhà)
  db/               schema.ts (bảng), index.ts (kết nối Neon hoặc PGlite)
  password.ts       Băm mật khẩu (scrypt)
  crypto.ts         Mã hoá AES-256-GCM, băm token
  telegram.ts       Gửi thông báo
  drive.ts          Google Drive (OAuth, upload thẳng, proxy, chế độ giả lập)
  github.ts, vercel.ts   Gọi GitHub/Vercel REST (không dùng thư viện)
  code/             ai.ts (Claude viết lại 1 file), chat.ts (chat sửa cả repo), repo.ts, mock.ts (giả lập GitHub + Vercel)
  publish/          facebook.ts, tiktok.ts, qstash.ts, runner.ts (đến giờ thì làm gì), caption.ts, media.ts, mock.ts
  creator/          ai.ts (ghép skill + bài học + ví dụ, rút bài học), access.ts (quyền, hạn mức), seed.ts (skill/mẫu mặc định)
drizzle/            File migration SQL
scripts/migrate.ts  Chạy migration + nạp dữ liệu mặc định + tạo tài khoản chủ
tests/e2e.mjs           Kiểm thử GĐ1: đăng nhập, bảo mật, chi phí
tests/e2e-creator.mjs   Kiểm thử GĐ2: luồng AI Creator, bài học, mẫu, quyền
tests/e2e-code.mjs      Kiểm thử GĐ3: repo, sửa, commit, chống ghi đè, hoàn tác, deploy
tests/e2e-publish.mjs   Kiểm thử GĐ4: kết nối, hẹn giờ, đăng ngay, TikTok, huỷ, đổi giờ, lỗi
tests/e2e-worker.mjs    Kiểm thử máy tại nhà: chạy worker thật với lệnh claude giả lập (tests/fake-claude.mjs)
tests/harness.mjs       Hàm dùng chung (đăng nhập, tạo thành viên)
```

**Chạy kiểm thử:**

```bash
# Cửa sổ 1: dựng app với database thử
export DATABASE_URL=pglite:/tmp/ailab-test APP_URL=http://localhost:3000 \
  ENCRYPTION_KEY=$(openssl rand -base64 32) OWNER_EMAIL=owner@example.com OWNER_PASSWORD=mat-khau-chu-test-1 \
  AI_MOCK=1 DRIVE_MOCK=1 DRIVE_MOCK_DIR=/tmp/ailab-drive CODE_MOCK=1 CODE_MOCK_DIR=/tmp/ailab-code \
  PUBLISH_MOCK=1 PUBLISH_MOCK_DIR=/tmp/ailab-publish CRON_SECRET=test-cron
npm run db:migrate && npm run build && npm start

# Cửa sổ 2: cùng các biến trên
node tests/e2e.mjs            # hoặc tests/e2e-creator.mjs, e2e-code.mjs, e2e-publish.mjs, e2e-worker.mjs (thêm WORKER_CLAIM_TIMEOUT_MS=5000)
```

Mỗi bộ kiểm thử cần database mới (xoá `/tmp/ailab-test`, `/tmp/ailab-code`, `/tmp/ailab-publish`, chạy lại `npm run db:migrate`). `AI_MOCK=1` trả lời giả thay vì gọi Claude, không tốn tiền.
"# AILAB" 
