# Thử Claude Code trên máy này có trả lời được không (không cần AILAB).
#   powershell -ExecutionPolicy Bypass -File .\test-claude.ps1
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$claude = (Get-Command claude -ErrorAction SilentlyContinue).Source
# Vừa cài xong thì PowerShell cũ chưa nhận PATH mới: tìm ở các chỗ bộ cài hay đặt
if (-not $claude) {
  foreach ($p in @("$env:USERPROFILE\.local\bin\claude.exe", "$env:LOCALAPPDATA\Programs\claude\claude.exe", "$env:APPDATA\npm\claude.cmd")) {
    if (Test-Path $p) { $claude = $p; break }
  }
}
if (-not $claude) { Write-Host "Chưa có Claude Code. Cài: irm https://claude.ai/install.ps1 | iex" -ForegroundColor Red; exit 1 }
$env:ANTHROPIC_API_KEY = $null
"Trả lời đúng một từ: OK" | & $claude -p --output-format json --max-turns 1
