@echo off
setlocal
title Hours Left for Keka - installer
set "SRC=%~dp0extension"
set "DST=%LOCALAPPDATA%\HoursLeftForKeka"

echo.
echo  Hours Left for Keka (Unofficial)
echo  --------------------------------
echo.

if not exist "%SRC%\manifest.json" goto notextracted

set "UPDATE="
if exist "%DST%\manifest.json" set "UPDATE=1"

rem Copy the files. The manifest goes last, so Chrome never loads a half-copied version.
if not exist "%DST%" mkdir "%DST%"
echo manifest.json> "%TEMP%\hlk-skip.txt"
xcopy "%SRC%" "%DST%" /E /I /Y /Q /EXCLUDE:%TEMP%\hlk-skip.txt >nul
if errorlevel 1 goto failed
copy /Y "%SRC%\manifest.json" "%DST%\manifest.json" >nul
if errorlevel 1 goto failed
del "%TEMP%\hlk-skip.txt" >nul 2>nul

if defined UPDATE goto updated

echo  The files are ready. Chrome needs you to do the last part,
echo  because it does not let any program add an extension by itself.
echo.
echo  STEP 1
<nul set /p "=chrome://extensions" | clip
start "" chrome 2>nul
echo   - Chrome is opening. The address is already copied for you.
echo   - In Chrome, click the address bar, press Ctrl+V, then Enter.
echo   - Turn on "Developer mode" at the top right.
echo.
echo  Come back here when that is done.
pause
echo.
echo  STEP 2
<nul set /p "=%DST%" | clip
echo   - The folder is now copied for you.
echo   - In Chrome, click "Load unpacked" at the top left.
echo   - Click the "Folder" box, press Ctrl+V, then click "Select Folder".
echo.
echo  STEP 3
echo   - Click the puzzle icon in Chrome and pin "Hours Left for Keka".
echo   - Click its icon, choose "Agree and connect", and sign in to Keka.
echo.
echo  If you need the folder again, it is:
echo  %DST%
echo.
pause
exit /b 0

:updated
echo  Updated. Chrome loads the new version within a minute or so.
echo.
echo  If you removed the extension, or it still shows the old version,
echo  open chrome://extensions and use "Load unpacked" with this folder:
echo  %DST%
<nul set /p "=%DST%" | clip
echo.
echo  (The folder is copied, so you can paste it.)
echo.
pause
exit /b 0

:notextracted
echo  Please extract the zip first.
echo.
echo  Close this window, right-click the zip, choose "Extract All",
echo  then open the extracted folder and double-click Install.bat.
echo.
pause
exit /b 1

:failed
echo  The files could not be copied to:
echo  %DST%
echo.
echo  Close Chrome and try again. If it still fails, ask your IT team.
echo.
pause
exit /b 1
