@echo off
setlocal DisableDelayedExpansion
title AIMAX - Create desktop shortcut
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoLogo -NoProfile -NonInteractive -Command ^
  "$ErrorActionPreference = 'Stop';" ^
  "$repo = Join-Path $env:LOCALAPPDATA 'AIMAX';" ^
  "$bin = Join-Path $env:LOCALAPPDATA 'vite-plus\bin';" ^
  "$desktop = [Environment]::GetFolderPath('DesktopDirectory');" ^
  "if (-not $desktop -or -not (Test-Path -LiteralPath $desktop -PathType Container)) { throw 'Windows could not locate your Desktop folder.' };" ^
  "if (-not (Test-Path -LiteralPath (Join-Path $repo 'scripts\dev-runner.ts') -PathType Leaf)) { throw ('AIMAX was not found in ' + $repo) };" ^
  "if (-not (Test-Path -LiteralPath (Join-Path $bin 'vp.exe') -PathType Leaf)) { throw ('Vite+ was not found in ' + $bin) };" ^
  "$path = Join-Path $desktop 'AIMAX.lnk';" ^
  "$shell = New-Object -ComObject WScript.Shell;" ^
  "$ps = Join-Path $PSHOME 'powershell.exe';" ^
  "$launch = '$p = $env:LOCALAPPDATA; $bin = $p + ''\vite-plus\bin''; $env:Path = $bin + '';'' + $env:Path; ';" ^
  "$launch += '& ($bin + ''\vp.exe'') run dev:desktop --home-dir ($p + ''\AIMAX-Data''); ';" ^
  "$launch += 'if ($LASTEXITCODE) { Read-Host ''Press Enter to close'' }';" ^
  "$arguments = '-NoLogo -NoProfile -Command ' + [char]34 + $launch + [char]34;" ^
  "$link = $shell.CreateShortcut($path);" ^
  "if (Test-Path -LiteralPath $path) {" ^
  "  if ($link.TargetPath -ne $ps -or $link.WorkingDirectory -ne $repo -or $link.Arguments -cne $arguments) {" ^
  "    throw ('A different shortcut already exists. Rename it first to keep both. ' + $path)" ^
  "  }" ^
  "};" ^
  "$link.TargetPath = $ps;" ^
  "$link.WorkingDirectory = $repo;" ^
  "$link.Arguments = $arguments;" ^
  "$link.Description = 'Open AIMAX Desktop';" ^
  "$link.WindowStyle = 7;" ^
  "$icon = Join-Path $repo 'apps\desktop\resources\aimax.ico';" ^
  "if (-not (Test-Path -LiteralPath $icon -PathType Leaf)) { $icon = Join-Path $repo 'apps\web\public\favicon.ico' };" ^
  "if (Test-Path -LiteralPath $icon -PathType Leaf) { $link.IconLocation = $icon + ',0' };" ^
  "$link.Save();" ^
  "$check = $shell.CreateShortcut($path);" ^
  "if (-not (Test-Path -LiteralPath $path -PathType Leaf) -or $check.TargetPath -ne $ps -or $check.WorkingDirectory -ne $repo -or $check.Arguments -cne $arguments) { throw 'Could not verify the shortcut. Check the Desktop folder.' };" ^
  "Write-Host ('Created ' + $path) -ForegroundColor Green; Write-Host 'Double-click AIMAX to start it. Keep the minimized terminal open while you use the app.'"
if errorlevel 1 (
    echo The shortcut could not be created. Review the message above.
    pause
    exit /b 1
)
pause
exit /b 0
