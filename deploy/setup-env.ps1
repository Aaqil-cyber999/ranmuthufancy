param(
  [Parameter(Mandatory = $true)][string]$InstallDir,
  [string]$DatabaseUrl
)

<#
  Creates server\.env directly on the client PC with:
   - the Supabase connection string (typed or passed in, never echoed),
   - two fresh crypto-random JWT secrets,
   - production runtime settings and explicit CORS origins.

  No secret values are printed to the terminal or written anywhere except the
  resulting server\.env file.
#>

$ErrorActionPreference = 'Stop'

$envPath = Join-Path $InstallDir 'server\.env'

if (-not $DatabaseUrl) {
  Write-Host 'Supabase DATABASE_URL (full postgresql://... connection string) - input is masked:'
  $secure = Read-Host -AsSecureString '  DATABASE_URL: '
  $bstr = [System.Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
  try {
    $DatabaseUrl = [System.Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr)
  } finally {
    [System.Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
  }
}

$DatabaseUrl = $DatabaseUrl.Trim().Trim('"')
if (-not $DatabaseUrl) {
  throw 'DATABASE_URL is required. Re-run install.bat and provide the Supabase connection string.'
}

$chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'
function New-Secret([int]$Length = 64) {
  $bytes = New-Object byte[] $Length
  [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
  -join ($bytes | ForEach-Object { $chars[$_ % $chars.Length] })
}

$jwtSecret = New-Secret
$jwtRefreshSecret = New-Secret

# Explicit CORS origins: localhost plus this machine's LAN IP and hostname, so
# the POS is reachable from the store's other PCs. No wildcard is used.
$origins = @('http://localhost:5000')
try {
  $lan = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction Stop |
    Where-Object { $_.IPAddress -notmatch '^127\.' -and $_.IPAddress -notmatch '^169\.254\.' } |
    Select-Object -First 1 -ExpandProperty IPAddress
  if ($lan) { $origins += "http://${lan}:5000" }
} catch {}
if ($env:COMPUTERNAME) { $origins += "http://${env:COMPUTERNAME}:5000" }
$originsJoined = ($origins -join ',')

$content = @"
DATABASE_URL="$DatabaseUrl"
JWT_SECRET="$jwtSecret"
JWT_REFRESH_SECRET="$jwtRefreshSecret"
JWT_EXPIRES_IN="12h"
JWT_REFRESH_EXPIRES_IN="30d"
PORT=5000
NODE_ENV=production
CORS_ORIGINS=$originsJoined
"@

[System.IO.File]::WriteAllText(
  $envPath,
  $content,
  (New-Object System.Text.UTF8Encoding($false))
)

Write-Host ''
Write-Host 'server\.env created (secret values are not displayed).'
Write-Host "Allowed CORS origins: $originsJoined"
Write-Host 'To add more origins, edit CORS_ORIGINS in the file and restart: pm2 restart pos-backend'
