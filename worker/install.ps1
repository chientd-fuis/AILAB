# Cài AILAB Worker (máy chạy AI tại nhà) trên Windows.
# Cách chạy (PowerShell, KHÔNG cần quyền Administrator):
#   powershell -ExecutionPolicy Bypass -File .\install.ps1 -Url https://ten-du-an.vercel.app -Token ailabw_xxx
#
# Tuỳ chọn:
#   -AtStartup  Chạy ngay khi máy khởi động, kể cả khi chưa ai đăng nhập Windows.
#               Cần mở PowerShell bằng "Run as administrator" và nhập mật khẩu Windows một lần
#               (tài khoản Microsoft: mật khẩu tài khoản Microsoft, không phải mã PIN).
#   -KeepAwake  Không cho máy ngủ / ngủ đông khi đang cắm điện.
param(
  [Parameter(Mandatory = $true)][string]$Url,
  [Parameter(Mandatory = $true)][string]$Token,
  [int]$Concurrency = 2,
  [switch]$AtStartup,
  [switch]$KeepAwake,
  [switch]$NoTask
)
$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

function Fail($msg) { Write-Host "`n[X] $msg" -ForegroundColor Red; exit 1 }
function Ok($msg) { Write-Host "[OK] $msg" -ForegroundColor Green }

Write-Host "== Cài AILAB Worker ==" -ForegroundColor Cyan

$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if ($AtStartup -and -not $isAdmin) {
  Fail "Tuỳ chọn -AtStartup cần quyền Administrator. Bấm chuột phải vào PowerShell → 'Run as administrator', cd tới thư mục AILAB rồi chạy lại lệnh."
}

# 1. Node.js
$node = (Get-Command node -ErrorAction SilentlyContinue).Source
if (-not $node) { Fail "Chưa có Node.js. Cài bằng lệnh: winget install OpenJS.NodeJS.LTS  rồi mở PowerShell mới và chạy lại." }
$nodeMajor = [int]((& node -v).TrimStart("v").Split(".")[0])
if ($nodeMajor -lt 18) { Fail "Node.js quá cũ ($(& node -v)). Cần bản 18 trở lên: winget upgrade OpenJS.NodeJS.LTS" }
Ok "Node.js $(& node -v)"

# 2. Claude Code
$claude = (Get-Command claude -ErrorAction SilentlyContinue).Source
# Vừa cài xong thì PowerShell cũ chưa nhận PATH mới: tìm ở các chỗ bộ cài hay đặt
if (-not $claude) {
  foreach ($p in @("$env:USERPROFILE\.local\bin\claude.exe", "$env:LOCALAPPDATA\Programs\claude\claude.exe", "$env:APPDATA\npm\claude.cmd")) {
    if (Test-Path $p) { $claude = $p; break }
  }
}
if (-not $claude) { Fail "Chưa có Claude Code. Cài bằng lệnh: irm https://claude.ai/install.ps1 | iex  rồi chạy 'claude' một lần để đăng nhập bằng gói Pro/Max." }
Ok "Claude Code: $claude ($(& $claude --version))"
if ($env:ANTHROPIC_API_KEY) { Write-Host "[!] Máy có biến ANTHROPIC_API_KEY. Worker sẽ bỏ qua nó để luôn dùng gói subscription." -ForegroundColor Yellow }

# 3. Kiểm tra token với AILAB
$Url = $Url.TrimEnd("/")
try {
  $r = Invoke-RestMethod -Uri "$Url/api/worker/signal" -Headers @{ Authorization = "Bearer $Token" } -Method Get
  Ok "Kết nối AILAB được ($Url)"
} catch { Fail "Không kết nối được AILAB hoặc token sai: $($_.Exception.Message)" }

# 4. Chép file và ghi cấu hình
$dir = Join-Path $env:LOCALAPPDATA "AILAB-Worker"
New-Item -ItemType Directory -Force -Path $dir | Out-Null
Copy-Item -Force (Join-Path $PSScriptRoot "ailab-worker.mjs") (Join-Path $dir "ailab-worker.mjs")
$cfg = @{ url = $Url; token = $Token; concurrency = $Concurrency; claudePath = $claude } | ConvertTo-Json
[System.IO.File]::WriteAllText((Join-Path $dir "config.json"), $cfg, (New-Object System.Text.UTF8Encoding $false))
# Chỉ tài khoản Windows của bạn đọc được file cấu hình (có chứa token)
icacls (Join-Path $dir "config.json") /inheritance:r /grant:r "$($env:USERNAME):(R,W)" | Out-Null
Ok "Đã cài vào $dir"

# 5. Tự chạy bằng Task Scheduler
if (-not $NoTask) {
  $name = "AILAB Worker"
  $user = "$env:USERDOMAIN\$env:USERNAME"
  $settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable `
    -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) -ExecutionTimeLimit ([TimeSpan]::Zero) -MultipleInstances IgnoreNew

  # Gỡ tác vụ cũ (nếu cài lại) và dừng worker đang chạy
  Stop-ScheduledTask -TaskName $name -ErrorAction SilentlyContinue
  Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" -ErrorAction SilentlyContinue | Where-Object { $_.CommandLine -like "*ailab-worker.mjs*" } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }

  if ($AtStartup) {
    # Chạy dù chưa đăng nhập: chạy thẳng node (không có cửa sổ), dưới tài khoản của bạn để dùng được đăng nhập Claude Code.
    $action = New-ScheduledTaskAction -Execute $node -Argument "`"$dir\ailab-worker.mjs`"" -WorkingDirectory $dir
    $triggers = @((New-ScheduledTaskTrigger -AtStartup), (New-ScheduledTaskTrigger -AtLogOn -User $user))
    # Đợi mạng sẵn sàng sau khi khởi động
    $triggers[0].Delay = "PT1M"
    Write-Host "Nhập mật khẩu Windows của $user (chỉ Task Scheduler lưu, AILAB không lưu):" -ForegroundColor Yellow
    $cred = Get-Credential -UserName $user -Message "Mật khẩu Windows để AILAB Worker chạy khi chưa đăng nhập"
    if (-not $cred) { Fail "Chưa nhập mật khẩu." }
    try {
      Register-ScheduledTask -TaskName $name -Action $action -Trigger $triggers -Settings $settings -RunLevel Limited `
        -User $user -Password $cred.GetNetworkCredential().Password `
        -Description "AILAB: chạy AI bằng Claude Code trên máy này (chạy cả khi chưa đăng nhập)" -Force | Out-Null
    } catch {
      Fail "Không tạo được tác vụ: $($_.Exception.Message). Kiểm tra lại mật khẩu (tài khoản Microsoft dùng mật khẩu Microsoft, không phải PIN)."
    }
    Ok "Đã tạo tác vụ '$name': tự chạy 1 phút sau khi máy khởi động, kể cả khi chưa đăng nhập."
  } else {
    $arg = "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -Command `"& '$node' '$dir\ailab-worker.mjs'`""
    $action = New-ScheduledTaskAction -Execute "powershell.exe" -Argument $arg -WorkingDirectory $dir
    $trigger = New-ScheduledTaskTrigger -AtLogOn -User $user
    Register-ScheduledTask -TaskName $name -Action $action -Trigger $trigger -Settings $settings -Description "AILAB: chạy AI bằng Claude Code trên máy này" -Force | Out-Null
    Ok "Đã tạo tác vụ '$name' (tự chạy mỗi lần đăng nhập Windows). Muốn chạy cả khi chưa đăng nhập: cài lại với -AtStartup."
  }
  Start-ScheduledTask -TaskName $name
  Start-Sleep -Seconds 3
  $info = Get-ScheduledTaskInfo -TaskName $name
  if ($info.LastTaskResult -ne 0 -and $info.LastTaskResult -ne 267009) {
    Write-Host "[!] Tác vụ báo mã $($info.LastTaskResult). Xem log: $dir\worker.log" -ForegroundColor Yellow
  } else { Ok "Worker đang chạy." }
}

# 6. Không cho máy ngủ khi cắm điện
if ($KeepAwake) {
  powercfg /change standby-timeout-ac 0 | Out-Null
  powercfg /change hibernate-timeout-ac 0 | Out-Null
  Ok "Đã tắt ngủ / ngủ đông khi cắm điện (màn hình vẫn tắt bình thường)."
}

Write-Host ""
Write-Host "Xong. Vào AILAB → Cài đặt → Kết nối → Máy chạy AI tại nhà → bấm 'Gửi việc thử'." -ForegroundColor Cyan
Write-Host "Xem log: Get-Content `"$dir\worker.log`" -Tail 30 -Wait"
if (-not $KeepAwake) { Write-Host "Lưu ý: máy ngủ (sleep) thì worker dừng. Cài lại với -KeepAwake, hoặc vào Settings → System → Power để tắt ngủ khi cắm điện." }
Write-Host "Mẹo: đặt Active hours trong Windows Update để máy không tự khởi động lại lúc bạn cần."
