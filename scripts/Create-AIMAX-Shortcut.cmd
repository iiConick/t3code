@echo off
setlocal DisableDelayedExpansion
set "AIMAX_SCRIPT_DIR=%~dp0"
title AIMAX - Set up desktop shortcut
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoLogo -NoProfile -NonInteractive -Command ^
  "$ErrorActionPreference = 'Stop';" ^
  "$repo = [IO.Path]::GetFullPath((Join-Path $env:AIMAX_SCRIPT_DIR '..'));" ^
  "$bin = Join-Path $env:LOCALAPPDATA 'vite-plus\bin';" ^
  "$desktop = [Environment]::GetFolderPath('DesktopDirectory');" ^
  "$entry = Join-Path $repo 'apps\desktop\scripts\aimax-windows.cjs';" ^
  "$target = Join-Path $repo 'apps\desktop\node_modules\electron\dist\electron.exe';" ^
  "if (-not $desktop -or -not (Test-Path -LiteralPath $desktop -PathType Container)) { throw 'Windows could not locate your Desktop folder.' };" ^
  "if (-not (Test-Path -LiteralPath $entry -PathType Leaf)) { throw ('Update the AIMAX checkout in ' + $repo) };" ^
  "if (-not (Test-Path -LiteralPath (Join-Path $bin 'vp.exe') -PathType Leaf)) { throw ('Vite+ was not found in ' + $bin) };" ^
  "$path = Join-Path $desktop 'AIMAX.lnk';" ^
  "$arguments = '{0}{1}{0}' -f [char]34, $entry;" ^
  "$shell = New-Object -ComObject WScript.Shell;" ^
  "$link = $shell.CreateShortcut($path);" ^
  "if (Test-Path -LiteralPath $path) {" ^
  "  $old = $link.TargetPath -eq (Join-Path $PSHOME 'powershell.exe') -and $link.Description -ceq 'Open AIMAX Desktop' -and $link.Arguments.Contains('run dev:desktop --home-dir') -and $link.Arguments.Contains('AIMAX-Data');" ^
  "  $current = $link.TargetPath -eq $target -and $link.Arguments -eq $arguments;" ^
  "  if ($link.WorkingDirectory -ne $repo -or -not ($old -or $current)) { throw ('Rename the unrelated shortcut first. ' + $path) }" ^
  "};" ^
  "if (-not (Test-Path -LiteralPath $target -PathType Leaf)) {" ^
  "  Set-Location -LiteralPath $repo; $env:Path = $bin + ';' + $env:Path;" ^
  "  & (Join-Path $bin 'vp.exe') run --filter '@t3tools/desktop' ensure:electron;" ^
  "  if ($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath $target -PathType Leaf)) { throw 'Install the AIMAX dependencies with vp i and try again.' }" ^
  "};" ^
  "$link.TargetPath = $target;" ^
  "$link.WorkingDirectory = $repo;" ^
  "$link.Arguments = $arguments;" ^
  "$link.Description = 'Open AIMAX Desktop';" ^
  "$link.WindowStyle = 1;" ^
  "$link.IconLocation = (Join-Path $repo 'apps\desktop\resources\aimax.ico') + ',0';" ^
  "$link.Save();" ^
  "$check = $shell.CreateShortcut($path);" ^
  "if (-not (Test-Path -LiteralPath $path -PathType Leaf) -or $check.TargetPath -ne $target -or $check.WorkingDirectory -ne $repo -or $check.Arguments -ne $arguments) { throw 'Could not verify the shortcut. Check the Desktop folder.' };" ^
  "Write-Host ('Ready. Double-click AIMAX on your desktop. ' + $path) -ForegroundColor Green"
if errorlevel 1 (
    echo The shortcut could not be configured. Review the message above.
    pause
    exit /b 1
)
exit /b 0
