# Chạy thử AILAB trên máy Windows: không cần Neon, Vercel, Google, Facebook hay API key.
# - Database: PGlite (Postgres nhúng, lưu trong .data\db)
# - AI, Google Drive, GitHub/Vercel, Facebook/TikTok: chạy giả lập
#
# Cách chạy: mở PowerShell trong thư mục này rồi gõ
#   powershell -ExecutionPolicy Bypass -File .\chay-local.ps1
#
# Tuỳ chọn:
#   -Reset     Xoá dữ liệu thử (database, file giả lập) và tạo lại cấu hình từ đầu
#   -Dev       Chạy chế độ phát triển (next dev, sửa code thấy ngay) thay vì bản build
#   -RealAI    Không giả lập AI: dùng ANTHROPIC_API_KEY trong .env.local, hoặc máy tại nhà (chay-worker-local.ps1)
param([switch]$Reset, [switch]$Dev, [switch]$RealAI, [int]$Port = 3000)
$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Set-Location $PSScriptRoot
function Fail($m) { Write-Host "`n[X] $m" -ForegroundColor Red; exit 1 }
function Ok($m) { Write-Host "[OK] $m" -ForegroundColor Green }
function Rand([int]$n) { $b = New-Object byte[] $n; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); return $b }

Write-Host "== AILAB chạy thử trên máy ==" -ForegroundColor Cyan

# 1. Node.js
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { Fail "Chưa có Node.js. Cài: winget install OpenJS.NodeJS.LTS  rồi mở PowerShell mới." }
$major = [int]((& node -v).TrimStart("v").Split(".")[0])
if ($major -lt 18) { Fail "Node.js $(& node -v) quá cũ, cần 18 trở lên: winget upgrade OpenJS.NodeJS.LTS" }
Ok "Node.js $(& node -v)"

# 2. Cổng còn trống?
if (Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue) { Fail "Cổng $Port đang bị chương trình khác dùng. Tắt nó, hoặc chạy với -Port 3001." }

# 3. Cài thư viện
if (-not (Test-Path "node_modules")) {
  Write-Host "Đang cài thư viện (lần đầu mất vài phút)..."
  & npm install --no-audit --no-fund
  if ($LASTEXITCODE -ne 0) { Fail "npm install lỗi. Nếu máy công ty chặn mạng, thử mạng khác hoặc cấu hình proxy cho npm (npm config set proxy ...)." }
  Ok "Đã cài thư viện"
}

# 4. Cấu hình .env.local
if ($Reset) {
  Remove-Item -Recurse -Force ".data" -ErrorAction SilentlyContinue
  Remove-Item -Force ".env.local" -ErrorAction SilentlyContinue
  Remove-Item -Recurse -Force ".next\cache" -ErrorAction SilentlyContinue
  Ok "Đã xoá dữ liệu thử cũ"
}
if (-not (Test-Path ".env.local")) {
  $enc = [Convert]::ToBase64String((Rand 32))
  $cron = -join ((Rand 16) | ForEach-Object { $_.ToString("x2") })
  $aiMock = if ($RealAI) { "# AI_MOCK=1" } else { "AI_MOCK=1" }
  $envText = @"
# Tạo bởi chay-local.ps1. Chỉ để chạy thử trên máy, KHÔNG đưa lên Vercel.
APP_URL=http://localhost:$Port
APP_TIMEZONE=Asia/Tokyo
ENCRYPTION_KEY=$enc
OWNER_EMAIL=owner@ailab.local
DATABASE_URL=pglite:./.data/db
CRON_SECRET=$cron
# Đăng nhập thẳng không cần mật khẩu/2FA (chỉ chạy được ở localhost, tự tắt trên Vercel).
# Muốn thử màn hình đăng nhập thật: xoá dòng này, thêm OWNER_PASSWORD=<ít nhất 12 ký tự> rồi chạy lại script.
LOCAL_NO_PASSKEY=1

# Giả lập (xoá dòng nào thì phần đó dùng dịch vụ thật, cần điền key tương ứng)
$aiMock
DRIVE_MOCK=1
CODE_MOCK=1
PUBLISH_MOCK=1

# Dùng Claude thật qua API (tuỳ chọn): bỏ AI_MOCK ở trên và điền key
# ANTHROPIC_API_KEY=sk-ant-api03-...
# Telegram thật (tuỳ chọn)
# TELEGRAM_BOT_TOKEN=
# TELEGRAM_GROUP_CHAT_ID=
# TELEGRAM_OWNER_CHAT_ID=
"@
  [System.IO.File]::WriteAllText((Join-Path $PSScriptRoot ".env.local"), $envText, (New-Object System.Text.UTF8Encoding $false))
  Ok "Đã tạo .env.local"
}
$envMap = @{}
Get-Content ".env.local" | Where-Object { $_ -match '^\s*([A-Z0-9_]+)=(.*)$' } | ForEach-Object { $null = $_ -match '^\s*([A-Z0-9_]+)=(.*)$'; $envMap[$Matches[1]] = $Matches[2] }

# 5. Tạo bảng trong database
& npm run --silent db:migrate
if ($LASTEXITCODE -ne 0) { Fail "Tạo database lỗi (xem thông báo ở trên)." }
Ok "Database sẵn sàng (.data\db)"

# 6. Chạy
$url = "http://localhost:$Port"
$setup = "$url/login"
Write-Host ""
if ($envMap['LOCAL_NO_PASSKEY'] -eq '1') {
  Write-Host "Mở $setup và bấm 'Vào thẳng' (không cần mật khẩu, chỉ khi chạy local)." -ForegroundColor Yellow
} else {
  Write-Host "Mở $setup, đăng nhập bằng OWNER_EMAIL và OWNER_PASSWORD trong .env.local." -ForegroundColor Yellow
  Write-Host "  Lần đầu: quét mã 2FA bằng app Authenticator trên điện thoại."
}
Write-Host "Dừng: bấm Ctrl+C trong cửa sổ này."
Write-Host ""
# Mở trình duyệt khi server đã lên
Start-Process powershell -WindowStyle Hidden -ArgumentList "-NoProfile", "-Command", "for(`$i=0;`$i -lt 120;`$i++){ try { Invoke-WebRequest -UseBasicParsing '$url/login' -TimeoutSec 2 | Out-Null; Start-Process '$setup'; break } catch { Start-Sleep 2 } }"
$env:PORT = "$Port"
if ($Dev) {
  & npx next dev -p $Port
} else {
  Write-Host "Đang build (khoảng 1–2 phút)..."
  & npm run build
  if ($LASTEXITCODE -ne 0) { Fail "Build lỗi (xem thông báo ở trên)." }
  & npx next start -p $Port
}
