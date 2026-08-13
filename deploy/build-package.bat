@echo off
setlocal EnableExtensions EnableDelayedExpansion
rem ===========================================================================
rem  QuickBill POS - Build the production package for USB transfer.
rem
rem  Run this on the development machine (from the deploy\ folder or the repo
rem  root). It builds the backend and frontend, then assembles QuickBill-
rem  Production\ containing only what is required at runtime. Server secrets
rem  (server\.env) are intentionally NOT included - the installer creates a
rem  fresh server\.env directly on the client PC.
rem
rem  Afterwards: copy QuickBill-Production\ to a USB drive and run install.bat
rem  on the client's Windows PC.
rem ===========================================================================

for %%I in ("%~dp0..") do set "REPO=%%~fI"
set "OUT=%REPO%\QuickBill-Production"
set "SRC=%~dp0"

echo ============================================================
echo   QuickBill POS - Build production package
echo   Repository: %REPO%
echo ============================================================
echo.

echo [1/4] Building backend (server\dist)...
pushd "%REPO%\server"
call npm run build
if errorlevel 1 ( echo [ERROR] Backend build failed. & popd & exit /b 1 )
rem The Prisma client is generated during npm install. Regenerate only when it
rem is missing (running it while the backend is up can fail on a locked DLL).
if not exist "node_modules\.prisma\client\index.js" (
  call npx prisma generate
  if errorlevel 1 ( echo [WARN] prisma generate failed - verify node_modules\.prisma\client. )
)
popd
echo   Backend build OK.
echo.

echo [2/4] Building frontend (client\dist)...
pushd "%REPO%\client"
call npm run build
if errorlevel 1 ( echo [ERROR] Frontend build failed. & popd & exit /b 1 )
popd
echo   Frontend build OK.
echo.

echo [3/4] Staging package at %OUT%...
if exist "%OUT%" rmdir /s /q "%OUT%"
mkdir "%OUT%" >nul
mkdir "%OUT%\client" >nul
mkdir "%OUT%\server" >nul

robocopy "%REPO%\client\dist" "%OUT%\client\dist" /E /NFL /NDL /NJH /NJS >nul
if errorlevel 8 ( echo [ERROR] Failed to copy client dist. & exit /b 1 )

robocopy "%REPO%\server\dist" "%OUT%\server\dist" /E /NFL /NDL /NJH /NJS >nul
if errorlevel 8 ( echo [ERROR] Failed to copy server dist. & exit /b 1 )

copy /y "%REPO%\server\package.json" "%OUT%\server\package.json" >nul
copy /y "%REPO%\server\package-lock.json" "%OUT%\server\package-lock.json" >nul
copy /y "%REPO%\server\ecosystem.config.js" "%OUT%\server\ecosystem.config.js" >nul
copy /y "%REPO%\server\.env.example" "%OUT%\server\.env.example" >nul

mkdir "%OUT%\server\prisma" >nul
copy /y "%REPO%\server\prisma\schema.prisma" "%OUT%\server\prisma\schema.prisma" >nul

copy /y "%SRC%install.bat" "%OUT%\install.bat" >nul
copy /y "%SRC%setup-env.ps1" "%OUT%\setup-env.ps1" >nul
copy /y "%SRC%INSTALL.md" "%OUT%\INSTALL.md" >nul

echo   Package staged.
echo.

echo [4/4] Verifying package contents...
if not exist "%OUT%\server\dist\index.js" ( echo [ERROR] Missing server\dist\index.js & exit /b 1 )
if not exist "%OUT%\client\dist\index.html" ( echo [ERROR] Missing client\dist\index.html & exit /b 1 )
if not exist "%OUT%\install.bat" ( echo [ERROR] Missing install.bat & exit /b 1 )

echo.
echo ============================================================
echo   Production package is ready:
echo     %OUT%
echo.
echo   Copy this folder to a USB drive, take it to the client PC,
echo   and run install.bat there. server\.env is NOT on the USB;
echo   it is created on the client PC during installation.
echo ============================================================
exit /b 0
