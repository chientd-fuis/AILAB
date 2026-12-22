# Gỡ AILAB Worker khỏi máy này.
#   powershell -ExecutionPolicy Bypass -File .\uninstall.ps1
$ErrorActionPreference = "SilentlyContinue"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Stop-ScheduledTask -TaskName "AILAB Worker"
Unregister-ScheduledTask -TaskName "AILAB Worker" -Confirm:$false
Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" | Where-Object { $_.CommandLine -like "*ailab-worker.mjs*" } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
Remove-Item -Recurse -Force (Join-Path $env:LOCALAPPDATA "AILAB-Worker")
Write-Host "Đã gỡ AILAB Worker. Nhớ thu hồi token trong AILAB (Cài đặt → Kết nối → Máy chạy AI tại nhà)." -ForegroundColor Green
