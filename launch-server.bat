@echo off
:: Optional PWA launcher - serves the app over http://localhost:8000
:: so the service worker, install prompt, offline cache and share
:: links work. The main launchers (Launch App.vbs / launch.bat)
:: stay file:// and need nothing installed.
setlocal
where python >nul 2>&1
if errorlevel 1 (
    echo Python was not found, opening the app directly in file mode.
    echo Note: in file mode the PWA features (install, offline, updates) do not work.
    start "" "%~dp0index.html"
    exit /b 0
)
echo Serving Loan Calculator at http://localhost:8000
echo Close the server window to stop it.
start "Loan Calculator server" python -m http.server 8000 --directory "%~dp0"
timeout /t 2 /nobreak >nul
start "" "http://localhost:8000/index.html"
endlocal
