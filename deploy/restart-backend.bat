@echo off
rem ===========================================================================
rem  QuickBill POS - restart the backend service so code changes take effect.
rem  Double-click this file. It will ask for Administrator approval (UAC).
rem ===========================================================================
net session >nul 2>&1
if %errorlevel% neq 0 (
  powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
  exit /b
)

echo   Restarting "QuickBillPOS Backend"...
"C:\Program Files\QuickBillPOS\nssm\nssm.exe" restart "QuickBillPOS Backend"

echo   Waiting for startup...
timeout /t 6 /nobreak >nul

powershell -NoProfile -Command "try { $r = Invoke-WebRequest -UseBasicParsing 'http://localhost:5000/api/health' -TimeoutSec 10; if ($r.StatusCode -eq 200) { 'Backend health: OK' } else { 'Backend health: UNEXPECTED (' + $r.StatusCode + ')' } } catch { 'Backend health: FAILED - ' + $_.Exception.Message }"

echo.
echo   Done. Refresh the POS page in your browser (Ctrl + F5).
pause
