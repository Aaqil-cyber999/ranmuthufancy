# QuickBill POS - startup browser launcher

$url = 'http://localhost:5000'
$health = "$url/api/health"
$logFile = "$env:USERPROFILE\QuickBillPOS-browser-startup.log"

$startTime = Get-Date
"[$startTime] POS browser launcher started." | Out-File $logFile -Append

$ready = $false

# Wait up to 5 minutes for the backend.
for ($i = 0; $i -lt 300; $i++) {

    try {
        # First check that something is listening on port 5000.
        $tcp = Test-NetConnection -ComputerName 127.0.0.1 -Port 5000 -InformationLevel Quiet

        if ($tcp) {
            # Then verify that the backend itself is healthy.
            $response = Invoke-WebRequest `
                -UseBasicParsing `
                -Uri $health `
                -TimeoutSec 3

            if ($response.StatusCode -eq 200) {
                $ready = $true
                $elapsed = ((Get-Date) - $startTime).TotalSeconds

                "[$(Get-Date)] Backend ready after $([math]::Round($elapsed,2)) seconds." |
                    Out-File $logFile -Append

                break
            }
        }
    }
    catch {
        # Backend is not ready yet.
    }

    Start-Sleep -Seconds 1
}

if (-not $ready) {
    "[$(Get-Date)] Backend did not become ready within 300 seconds. POS will not open." |
        Out-File $logFile -Append

    exit 1
}

# Find Edge or Chrome.
$candidates = @(
    "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe",
    "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe",
    "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
    "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe"
)

$browser = $null

foreach ($c in $candidates) {
    if (Test-Path -LiteralPath $c) {
        $browser = $c
        break
    }
}

try {
    if ($browser) {
        Start-Process -FilePath $browser -ArgumentList "--app=$url"

        "[$(Get-Date)] POS browser opened." |
            Out-File $logFile -Append
    }
    else {
        Start-Process $url

        "[$(Get-Date)] Default browser opened." |
            Out-File $logFile -Append
    }
}
catch {
    "[$(Get-Date)] Browser launch failed: $($_.Exception.Message)" |
        Out-File $logFile -Append
}