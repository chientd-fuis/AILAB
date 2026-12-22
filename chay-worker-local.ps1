# Thử máy chạy AI tại nhà ngay trên máy này với AILAB đang chạy local (không tạo tác vụ tự chạy).
# 1. Chạy AILAB bằng: powershell -ExecutionPolicy Bypass -File .\chay-local.ps1 -RealAI
# 2. Trong AILAB: Cài đặt → Kết nối → Máy chạy AI tại nhà → Cài máy tại nhà → copy token
# 3. Mở PowerShell thứ hai trong thư mục này:
#      powershell -ExecutionPolicy Bypass -File .\chay-worker-local.ps1 -Token ailabw_...
# 4. Quay lại AILAB bấm "Gửi việc thử", rồi chuyển "AI đang chạy bằng" sang "Máy tại nhà".
param([Parameter(Mandatory = $true)][string]$Token, [int]$Port = 3000)
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Set-Location $PSScriptRoot
$claude = (Get-Command claude -ErrorAction SilentlyContinue).Source
# Vừa cài xong thì PowerShell cũ chưa nhận PATH mới: tìm ở các chỗ bộ cài hay đặt
if (-not $claude) {
  foreach ($p in @("$env:USERPROFILE\.local\bin\claude.exe", "$env:LOCALAPPDATA\Programs\claude\claude.exe", "$env:APPDATA\npm\claude.cmd")) {
    if (Test-Path $p) { $claude = $p; break }
  }
}
if (-not $claude) {
  Write-Host "Chưa có Claude Code." -ForegroundColor Red
  Write-Host "  1. Cài:       irm https://claude.ai/install.ps1 | iex"
  Write-Host "  2. Đăng nhập: mở PowerShell MỚI, gõ  claude  → chọn tài khoản Claude (Pro/Max) → đăng nhập trên trình duyệt → gõ /exit"
  Write-Host "  3. Chạy lại script này."
  exit 1
}
Write-Host "Claude Code: $claude ($(& $claude --version))"
$env:CLAUDE_PATH = $claude
$env:AILAB_URL = "http://localhost:$Port"
$env:AILAB_WORKER_TOKEN = $Token
$env:AILAB_POLL_MS = "3000"
Write-Host "Worker đang chạy, nối tới $env:AILAB_URL. Bấm Ctrl+C để dừng." -ForegroundColor Cyan
& node .\worker\ailab-worker.mjs --config "$PSScriptRoot\.data\worker-local.json"
