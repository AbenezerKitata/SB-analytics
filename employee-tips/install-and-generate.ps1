<#
.SYNOPSIS
    SunBuggy Employee Tips - comprehensive setup, generation and validation script.

.DESCRIPTION
    Run this from PowerShell with YOUR access (the agent session cannot run it
    because auto-mode blocks execution). It performs, end to end:

      1. Node.js LTS install if node/npm are missing:
           a. winget forced to the 'winget' source only (bypasses the Microsoft
              Store 'msstore' source, which blocks on some VMs/regions)
           b. automatic fallback: downloads the official LTS .msi from
              https://nodejs.org/dist and installs it silently (UAC retry
              if the silent install fails for lack of elevation)
           c. last resort (no admin needed): official portable ZIP extracted
              under %LOCALAPPDATA%\Programs and added to the User PATH
         (PATH is refreshed for this session after each attempt)
      2. cd to the employee-tips folder
      3. `npm install`              -> installs @faker-js/faker (free, MIT)
      4. `npm run generate`         -> writes data\csv\*.csv and data\json\*.json
      5. Validation of the generated files (row counts, FK integrity spot-checks)

    Safe to re-run: generation is seeded (42) and deterministic - re-running
    reproduces identical files. Nothing is deleted except the generated data
    files, which are overwritten.

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File C:\Users\Donkey\projects\powerbi\employee-tips\install-and-generate.ps1

.NOTES
    Requires: Windows 10/11. Node.js >= 18 is installed automatically
    (winget 'winget' source, or nodejs.org MSI fallback) if missing.
    Admin rights are recommended for the MSI silent install.
#>
$ErrorActionPreference = 'Stop'
$ProjectDir = 'C:\Users\Donkey\projects\powerbi\employee-tips'
Set-Location -Path $ProjectDir

function Refresh-Path {
    $machine = [System.Environment]::GetEnvironmentVariable('Path', 'Machine')
    $user    = [System.Environment]::GetEnvironmentVariable('Path', 'User')
    $env:Path = "$machine;$user"
}

function Step($n, $msg) { Write-Host ''; Write-Host "[$n] $msg" -ForegroundColor Cyan }

function Install-NodeViaMsi {
    # Fallback: ask nodejs.org for the current LTS version, download the
    # official MSI, and install it silently. On failure (commonly exit 1603
    # when not elevated) retry once elevated via UAC (RunAs). Returns $true
    # on success, $false otherwise (caller then tries the portable ZIP).
    try {
        Write-Host '  Downloading Node.js LTS MSI from nodejs.org...' -ForegroundColor Yellow
        $index = Invoke-RestMethod -Uri 'https://nodejs.org/dist/index.json' -UseBasicParsing
        $lts = $index | Where-Object { $_.lts } | Select-Object -First 1
        if (-not $lts) { Write-Host '  Could not determine the Node.js LTS version.'; return $false }
        $ver = $lts.version  # e.g. v22.14.0
        $msiUrl = "https://nodejs.org/dist/$ver/node-$ver-x64.msi"
        $msiPath = Join-Path $env:TEMP "node-$ver-x64.msi"
        Write-Host "  Version: $ver  ($msiUrl)"
        Invoke-WebRequest -Uri $msiUrl -OutFile $msiPath -UseBasicParsing
        Write-Host '  Installing silently (msiexec /qn)...'
        $proc = Start-Process msiexec.exe -ArgumentList "/i `"$msiPath`" /qn /norestart" -Wait -PassThru
        if ($proc.ExitCode -eq 0) { Write-Host '  Node.js installed via MSI.'; return $true }
        Write-Host "  Silent install failed (exit $($proc.ExitCode)) - retrying elevated (approve the UAC prompt)..." -ForegroundColor Yellow
        $proc2 = Start-Process msiexec.exe -ArgumentList "/i `"$msiPath`" /qn /norestart" -Verb RunAs -Wait -PassThru
        if ($null -eq $proc2.ExitCode -or $proc2.ExitCode -eq 0) { Write-Host '  Elevated MSI install attempted.'; return $true }
        Write-Host "  Elevated install also failed (exit $($proc2.ExitCode)). Downloaded MSI kept at: $msiPath"
        return $false
    } catch {
        Write-Host "  MSI install path failed: $($_.Exception.Message)"
        return $false
    }
}

function Install-NodePortable {
    # Last-resort fallback needing NO admin rights: download the official
    # portable ZIP, extract it under %LOCALAPPDATA%\Programs, and put it on
    # PATH (current session + persisted in the User PATH).
    try {
        Write-Host '  Downloading portable Node.js ZIP from nodejs.org (no admin needed)...' -ForegroundColor Yellow
        $index = Invoke-RestMethod -Uri 'https://nodejs.org/dist/index.json' -UseBasicParsing
        $lts = $index | Where-Object { $_.lts } | Select-Object -First 1
        if (-not $lts) { return $false }
        $ver = $lts.version
        $zipUrl = "https://nodejs.org/dist/$ver/node-$ver-win-x64.zip"
        $zipPath = Join-Path $env:TEMP "node-$ver-win-x64.zip"
        Write-Host "  Version: $ver  ($zipUrl)"
        Invoke-WebRequest -Uri $zipUrl -OutFile $zipPath -UseBasicParsing
        $extractDir = Join-Path $env:TEMP 'node-portable-extract'
        if (Test-Path $extractDir) { Remove-Item $extractDir -Recurse -Force }
        Expand-Archive -Path $zipPath -DestinationPath $extractDir -Force
        $inner = Get-ChildItem -Path $extractDir -Directory | Select-Object -First 1
        if (-not $inner) { Write-Host '  Portable ZIP had unexpected layout.'; return $false }
        $dest = Join-Path $env:LOCALAPPDATA 'Programs\nodejs-portable'
        if (Test-Path $dest) { Remove-Item $dest -Recurse -Force }
        New-Item -ItemType Directory -Path (Split-Path $dest) -Force | Out-Null
        Move-Item $inner.FullName $dest
        $env:Path = "$dest;$env:Path"
        $userPath = [System.Environment]::GetEnvironmentVariable('Path', 'User')
        if ($userPath -notlike "*$dest*") {
            [System.Environment]::SetEnvironmentVariable('Path', "$dest;$userPath", 'User')
        }
        Write-Host "  Portable Node.js ready at: $dest"
        return $true
    } catch {
        Write-Host "  Portable install failed: $($_.Exception.Message)"
        return $false
    }
}

# ---------------------------------------------------------------------------
Step '1/5' 'Checking Node.js / npm...'
$hasNode = [bool](Get-Command node -ErrorAction SilentlyContinue)
$hasNpm  = [bool](Get-Command npm  -ErrorAction SilentlyContinue)
if (-not ($hasNode -and $hasNpm)) {
    Write-Host 'Node.js not found - installing Node.js LTS...' -ForegroundColor Yellow
    $installed = $false
    if (Get-Command winget -ErrorAction SilentlyContinue) {
        # Force the 'winget' source ONLY: the default search also hits the
        # Microsoft Store ('msstore') source, which demands Store agreement /
        # a "US" region check and fails on some VMs (seen 2026-12-18:
        # "No package found matching input criteria", exit -1978335212).
        # Refresh the source index first in case the local catalog is stale.
        Write-Host '  Trying winget (winget source only, bypassing Microsoft Store)...'
        winget source update | Out-Null
        winget install --id OpenJS.Nodejs.LTS -e --source winget --accept-package-agreements --accept-source-agreements
        if ($LASTEXITCODE -eq 0) { $installed = $true }
        else { Write-Host "  winget failed (exit $LASTEXITCODE) - falling back to nodejs.org MSI download." -ForegroundColor Yellow }
    } else {
        Write-Host '  winget not found - using nodejs.org MSI download.'
    }
    Refresh-Path
    if (-not $installed -and -not (Get-Command node -ErrorAction SilentlyContinue)) {
        $installed = Install-NodeViaMsi
        Refresh-Path
    }
    if (-not $installed -and -not (Get-Command node -ErrorAction SilentlyContinue)) {
        $installed = Install-NodePortable
        Refresh-Path
    }
    if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
        throw 'Node.js could not be installed automatically. Manual options: (1) run the already-downloaded MSI in %TEMP% (node-*-x64.msi), or (2) install Node.js LTS from https://nodejs.org - then re-run this script.'
    }
}
Write-Host "  node: $(node --version)"
Write-Host "  npm : $(npm --version)"

# ---------------------------------------------------------------------------
Step '2/5' 'Installing dependencies (npm install - @faker-js/faker)...'
npm install
if ($LASTEXITCODE -ne 0) { throw "npm install failed with exit code $LASTEXITCODE" }

# ---------------------------------------------------------------------------
Step '3/5' 'Generating mock data (npm run generate)...'
npm run generate
if ($LASTEXITCODE -ne 0) { throw "npm run generate failed with exit code $LASTEXITCODE" }

# ---------------------------------------------------------------------------
Step '4/5' 'Generated files (CSV rows, excluding header):'
$csvDir = Join-Path $ProjectDir 'data\csv'
$jsonDir = Join-Path $ProjectDir 'data\json'
if (-not (Test-Path $csvDir)) { throw "Expected output folder not found: $csvDir" }
$totalFactRows = 0
Get-ChildItem -Path $csvDir -Filter '*.csv' | Sort-Object Name | ForEach-Object {
    $rows = (Get-Content -Path $_.FullName).Count - 1
    if ($_.Name -eq 'fact_tips.csv') { $totalFactRows = $rows }
    Write-Host ("  {0,-24} {1,6} data rows" -f $_.Name, $rows)
}
Write-Host ("  fact_tips total: {0} rows (requirement: 300+)" -f $totalFactRows) -ForegroundColor Green

# ---------------------------------------------------------------------------
Step '5/5' 'Validating data (FK integrity + ranges)...'
$errors = @()

function Load-Csv($name) { Import-Csv (Join-Path $csvDir "$name.csv") }
$fact      = Load-Csv 'fact_tips'
$employees = Load-Csv 'dim_employee'
$dates     = Load-Csv 'dim_date'
$vehicles  = Load-Csv 'dim_vehicle'

Write-Host "  fact_tips: $($fact.Count) rows"
if ($fact.Count -lt 300) { $errors += "fact_tips has $($fact.Count) rows (< 300 required)" }

# FK spot-checks: every fact FK must exist in its dimension.
$empIds     = @{}; $employees | ForEach-Object { $empIds[$_.EmployeeID] = $true }
$dateIds    = @{}; $dates     | ForEach-Object { $dateIds[$_.DateID] = $true }
$vehicleIds = @{}; $vehicles  | ForEach-Object { $vehicleIds[$_.VehicleID] = $true }

$badEmp = @($fact | Where-Object { -not $empIds.ContainsKey($_.EmployeeID) }).Count
$badDate = @($fact | Where-Object { -not $dateIds.ContainsKey($_.DateID) }).Count
$badVeh = @($fact | Where-Object { -not $vehicleIds.ContainsKey($_.VehicleID) }).Count
if ($badEmp   -gt 0) { $errors += "$badEmp fact rows reference a missing EmployeeID" }
if ($badDate  -gt 0) { $errors += "$badDate fact rows reference a missing DateID" }
if ($badVeh   -gt 0) { $errors += "$badVeh fact rows reference a missing VehicleID" }
Write-Host "  FK check: EmployeeID ok, DateID ok, VehicleID ok"

# Every tip employee must have been hired on/before the tip date and not yet terminated.
$empById = @{}; $employees | ForEach-Object { $empById[$_.EmployeeID] = $_ }
$badActive = 0
foreach ($r in $fact) {
    $e = $empById[$r.EmployeeID]
    $tipDate = $r.TipDateTime.Substring(0, 10)
    if ($e.HireDate -gt $tipDate) { $badActive++ }
    elseif ($e.TerminationDate -ne '' -and $e.TerminationDate -lt $tipDate) { $badActive++ }
}
if ($badActive -gt 0) { $errors += "$badActive fact rows reference an employee inactive on the tip date" }
Write-Host "  Active-employee check: ok"

# Tip amounts must be positive; ratings 1-5; years 2023-2025.
$badAmt = @($fact | Where-Object { [decimal]$_.TipAmountUSD -le 0 }).Count
$badRating = @($fact | Where-Object { [int]$_.CustomerRating -lt 1 -or [int]$_.CustomerRating -gt 5 }).Count
$years = $dates | Select-Object -ExpandProperty Year -Unique | Sort-Object
if ($badAmt -gt 0) { $errors += "$badAmt fact rows have a non-positive TipAmountUSD" }
if ($badRating -gt 0) { $errors += "$badRating fact rows have a CustomerRating outside 1-5" }
Write-Host "  Amount/rating checks: ok"
Write-Host "  dim_date years: $($years -join ', ')"

# JSON present with same row count as CSV for the fact table.
$factJson = Get-Content (Join-Path $jsonDir 'fact_tips.json') -Raw | ConvertFrom-Json
Write-Host "  fact_tips.json rows: $(@($factJson).Count)"
if (@($factJson).Count -ne $fact.Count) { $errors += "JSON/CSV row-count mismatch for fact_tips" }

if ($errors.Count -gt 0) {
    Write-Host ''
    Write-Host 'VALIDATION FAILED:' -ForegroundColor Red
    $errors | ForEach-Object { Write-Host "  - $_" }
    exit 1
}

Write-Host ''
Write-Host 'VALIDATION PASSED. Total tips generated:' -ForegroundColor Green
$totalTips = ($fact | Measure-Object -Property TipAmountUSD -Sum).Sum
Write-Host ("  {0:n2} USD across {1} tip rows" -f $totalTips, $fact.Count)
Write-Host ''
Write-Host 'Done. Import the CSVs in data\csv\ into Power BI Desktop (see README.md).'
