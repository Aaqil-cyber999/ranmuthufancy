@echo off
setlocal EnableExtensions EnableDelayedExpansion
rem ===========================================================================
rem  QuickBill POS - Production installer (run on the client's Windows PC).
rem
rem  Usage (from the USB drive):
rem    install.bat                    (prompts for the Supabase DATABASE_URL)
rem    install.bat [INSTALL_DIR]
rem    install.bat [INSTALL_DIR] [DATABASE_URL]
rem
rem  What it does:
rem    1.  Checks Node.js / npm and installs PM2 if missing
rem    2.  Copies the packaged application to INSTALL_DIR
rem    3.  Installs production dependencies (npm install --omit=dev)
rem    4.  Creates server\.env directly on this PC (secrets never touch the USB)
rem    5.  Starts the backend with PM2 as pos-backend
rem    6.  Saves the PM2 process list and registers auto-start on Windows boot
rem    7.  Verifies the backend and the Supabase connection
rem
rem  The USB drive is only a transfer medium - the application runs from
rem  INSTALL_DIR. Nothing sensitive is stored on the USB.
rem ===========================================================================

title QuickBill POS - Production Installer

set "INSTALL_DIR=C:\QuickBillPOS"
if not "%~1"=="" set "INSTALL_DIR=%~1"
set "DB_URL="
if not "%~2"=="" set "DB_URL=%~2"

echo ============================================================
echo   QuickBill POS - Production Installation
echo ============================================================
echo.

rem ---------- 1. Node.js / npm ----------
where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js is not installed on this PC.
  echo   Install the LTS version from https://nodejs.org  and re-run install.bat.
  pause
  exit /b 1
)
for /f "delims=" %%v in ('node --version') do set "NODE_VER=%%v"
echo   Node.js: !NODE_VER!

where npm >nul 2>nul
if errorlevel 1 (
  echo [ERROR] npm was not found. Reinstall Node.js LTS and re-run install.bat.
  pause
  exit /b 1
)

rem ---------- PM2 ----------
where pm2 >nul 2>nul
if errorlevel 1 (
  echo   PM2 not found - installing it globally...
  call npm install -g pm2
  if errorlevel 1 (
    echo [ERROR] Failed to install PM2. Check internet access and re-run.
    pause
    exit /b 1
  )
)

rem ---------- 2. Copy application ----------
echo.
echo   Installing to: !INSTALL_DIR!
if not exist "!INSTALL_DIR!" mkdir "!INSTALL_DIR!"
robocopy "%~dp0server" "!INSTALL_DIR!\server" /E /XD node_modules .git /NFL /NDL /NJH /NJS >nul
if errorlevel 8 ( echo [ERROR] Failed to copy the server package. & pause & exit /b 1 )
robocopy "%~dp0client" "!INSTALL_DIR!\client" /E /NFL /NDL /NJH /NJS >nul
if errorlevel 8 ( echo [ERROR] Failed to copy the client build. & pause & exit /b 1 )
if not exist "!INSTALL_DIR!\server\uploads" mkdir "!INSTALL_DIR!\server\uploads"
if not exist "!INSTALL_DIR!\server\dist\index.js" (
  echo [ERROR] The package does not contain server\dist\index.js.
  pause
  exit /b 1
)

rem ---------- 3. Production dependencies ----------
echo.
echo   Installing production dependencies (this needs internet access)...
pushd "!INSTALL_DIR!\server"
call npm install --omit=dev
if errorlevel 1 (
  echo [ERROR] npm install failed.
  popd
  pause
  exit /b 1
)

rem @prisma/client generates its engine during install; verify, else retry.
if not exist "node_modules\.prisma\client\index.js" (
  echo   Regenerating the Prisma client...
  call npx --yes prisma generate
  if errorlevel 1 ( echo [WARN] prisma generate failed - the backend may fail to start. )
)
popd

rem ---------- 4. server\.env (created on this PC only) ----------
echo.
echo   Creating server\.env on this PC (no secrets are copied from the USB)...
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0setup-env.ps1" -InstallDir "!INSTALL_DIR!" -DatabaseUrl "!DB_URL!"
if errorlevel 1 (
  echo [ERROR] Failed to create server\.env.
  pause
  exit /b 1
)

rem ---------- Port check (only one backend may own port 5000) ----------
echo.
echo   Checking port 5000...
netstat -ano | findstr "LISTENING" | findstr ":5000" >nul 2>nul
if not errorlevel 1 (
  echo [WARNING] Port 5000 is already in use by another process on this PC.
  echo   Close any old QuickBill dev/backend process, then continue.
  set /p CONTINUE="Continue anyway? (y/N): "
  if /i not "!CONTINUE!"=="y" ( echo   Aborted. & pause & exit /b 1 )
)

rem ---------- 5. Start with PM2 ----------
echo.
echo   Starting backend with PM2 (pos-backend)...
pushd "!INSTALL_DIR!\server"
call pm2 delete pos-backend >nul 2>nul
call pm2 start ecosystem.config.js --env production
if errorlevel 1 (
  echo [ERROR] PM2 failed to start pos-backend. See: pm2 logs pos-backend
  popd
  pause
  exit /b 1
)
call pm2 save
popd

rem ---------- 6. Auto-start after Windows boot ----------
set "STARTUP=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup"
if not exist "%STARTUP%" mkdir "%STARTUP%"
> "%STARTUP%\QuickBill-PM2.vbs" echo Set WshShell = CreateObject("WScript.Shell"^)
>> "%STARTUP%\QuickBill-PM2.vbs" echo WshShell.Run "cmd /c pm2 resurrect", 0, False
echo   Auto-start registered: QuickBill-PM2.vbs in the Startup folder.

rem ---------- 7. Verify ----------
echo.
echo   Waiting for the backend to become healthy...
set "HEALTHY="
for /l %%i in (1,1,30) do (
  powershell -NoProfile -Command "try { $r = Invoke-WebRequest -UseBasicParsing 'http://localhost:5000/api/health' -TimeoutSec 3; if ($r.StatusCode -eq 200) { 'OK' } else { 'NO' } } catch { 'NO' }" | findstr /C:"OK" >nul
  if not errorlevel 1 ( set "HEALTHY=1" & goto healthy )
  timeout /t 2 /nobreak >nul
)
:healthy
if not defined HEALTHY (
  echo [ERROR] The backend did not become healthy.
  echo   Run:  pm2 logs pos-backend
  pause
  exit /b 1
)
echo   Backend health check: OK

echo   Verifying the Supabase connection...
pushd "!INSTALL_DIR!\server"
node -e "const{PrismaClient}=require('@prisma/client');const p=new PrismaClient();p.user.count().then(c=>{console.log('DB connection OK ('+c+' users)');return p.$disconnect()}).catch(e=>{console.error('DB connection FAILED: '+e.message);process.exit(1)})"
popd

echo.
echo ============================================================
echo   QuickBill POS is installed and running.
echo
echo   Open a browser on this PC and go to:  http://localhost:5000
echo   Backend process: pos-backend (managed by PM2)
echo   Install directory: !INSTALL_DIR!
echo   Server env file:   !INSTALL_DIR!\server\.env
echo
echo   After you have confirmed the POS works, the USB drive
echo   can be removed and wiped. It contains no secrets.
echo ============================================================
echo.
pause
exit /b 0
