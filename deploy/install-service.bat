@echo off
setlocal EnableExtensions EnableDelayedExpansion
rem ===========================================================================
rem  QuickBill POS - register the backend as a Windows service (NSSM).
rem
rem  RUN THIS FILE AS ADMINISTRATOR: right-click -> Run as administrator.
rem  (Registering a Windows service requires Administrator rights.)
rem
rem  What it does:
rem    1.  Deletes the leftover "POS PM2 Auto Start" scheduled task.
rem    2.  Downloads NSSM into "C:\Program Files\QuickBillPOS\nssm" if missing.
rem    3.  Registers a service "QuickBillPOS Backend" that:
rem          - auto-starts when Windows starts (before login),
rem          - runs hidden (no terminal window),
rem          - restarts automatically if the backend crashes,
rem          - appends logs to  logs\backend.log  (written by the app) and
rem            logs\backend-console.log  (NSSM console capture).
rem    4.    Starts the service and verifies http://localhost:5000/api/health.
rem ===========================================================================

title QuickBill POS - Install Service

set "APP=C:\Users\NewGen\ranmuthufancy"
set "NSSM_DIR=C:\Program Files\QuickBillPOS\nssm"
set "NSSM=%NSSM_DIR%\nssm.exe"
set "NODE=C:\Program Files\nodejs\node.exe"

if not exist "%APP%\logs" mkdir "%APP%\logs"

rem ---------- 0. remove the leftover PM2 autostart task ----------
schtasks /delete /tn "POS PM2 Auto Start" /f >nul 2>nul

rem ---------- 1. make sure nssm.exe is available ----------
if not exist "%NSSM%" (
  echo   NSSM not found - downloading...
  if not exist "%NSSM_DIR%" mkdir "%NSSM_DIR%"
  powershell -NoProfile -ExecutionPolicy Bypass -Command ^
    "$ErrorActionPreference='Stop'; $z=\"%TEMP%\nssm-2.24.zip\"; $x=\"%TEMP%\nssm-x\"; [Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12; Invoke-WebRequest -Uri 'https://nssm.cc/release/nssm-2.24.zip' -OutFile $z; if (Test-Path $x) { Remove-Item $x -Recurse -Force }; Expand-Archive -Path $z -DestinationPath $x -Force; Copy-Item \"$x\nssm-2.24\win64\nssm.exe\" '%NSSM%' -Force"
  if errorlevel 1 (
    echo [ERROR] Failed to download nssm.exe. Check internet access and re-run.
    pause
    exit /b 1
  )
)
if not exist "%NSSM%" (
  echo [ERROR] nssm.exe was not created. Re-run as Administrator.
  pause
  exit /b 1
)

rem ---------- 2. (re)create the service ----------
echo   Registering service "QuickBillPOS Backend"...
"%NSSM%" stop "QuickBillPOS Backend" >nul 2>nul
"%NSSM%" remove "QuickBillPOS Backend" confirm >nul 2>nul
"%NSSM%" install "QuickBillPOS Backend" "%NODE%" "%APP%\server\dist\index.js"
if errorlevel 1 (
  echo [ERROR] Failed to install the service. Run this script as Administrator.
  pause
  exit /b 1
)

"%NSSM%" set "QuickBillPOS Backend" AppDirectory "%APP%\server"
"%NSSM%" set "QuickBillPOS Backend" AppEnvironmentExtra NODE_ENV=production
"%NSSM%" set "QuickBillPOS Backend" DisplayName "QuickBill POS Backend"
"%NSSM%" set "QuickBillPOS Backend" Description "QuickBill POS Node.js backend (Express + Prisma). Serves the API and the production frontend on port 5000."
"%NSSM%" set "QuickBillPOS Backend" Start SERVICE_AUTO_START
"%NSSM%" set "QuickBillPOS Backend" AppExit Default Restart
"%NSSM%" set "QuickBillPOS Backend" AppRestartDelay 3000
"%NSSM%" set "QuickBillPOS Backend" AppStdout "%APP%\logs\backend-console.log"
"%NSSM%" set "QuickBillPOS Backend" AppStderr "%APP%\logs\backend-console-error.log"
"%NSSM%" set "QuickBillPOS Backend" AppStdoutCreationDisposition 4
"%NSSM%" set "QuickBillPOS Backend" AppStderrCreationDisposition 4
"%NSSM%" set "QuickBillPOS Backend" AppRotateFiles 1
"%NSSM%" set "QuickBillPOS Backend" AppRotateBytes 2097152

rem ---------- 3. start the service ----------
echo   Starting the service...
"%NSSM%" start "QuickBillPOS Backend"
if errorlevel 1 (
  echo [ERROR] The service did not start. Check "%APP%\logs\backend-error.log".
  pause
  exit /b 1
)

rem ---------- 4. verify ----------
echo   Verifying http://localhost:5000/api/health ...
powershell -NoProfile -Command "Start-Sleep -Seconds 4; try { $r=Invoke-WebRequest -UseBasicParsing 'http://localhost:5000/api/health' -TimeoutSec 8; if ($r.StatusCode -eq 200) { 'Backend health: OK' } else { 'Backend health: UNEXPECTED ('+$r.StatusCode+')' } } catch { 'Backend health: FAILED - '+$_.Exception.Message }"

echo.
echo ============================================================
echo   Done.
echo   Service name : QuickBillPOS Backend
echo   Check status : sc query "QuickBillPOS Backend"
echo   Logs         : %APP%\logs\backend.logecho   POS URL      : http://localhost:5000
echo ============================================================
echo.
pause
exit /b 0
