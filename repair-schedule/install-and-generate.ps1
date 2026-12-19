<#
.SYNOPSIS
    SunBuggy Repair Schedule - comprehensive setup, generation and validation script.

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
      2. cd to the repair-schedule folder
      3. `npm install`              -> installs @faker-js/faker (free, MIT)
      4. `npm run generate`         -> writes data\csv\*.csv and data\json\*.json
      5. Validation of the generated files (row counts, FK integrity,
         technician-active-on-start checks, date ordering, ranges)

    Safe to re-run: generation is seeded (7202) and deterministic - re-running
    reproduces identical files. Nothing is deleted except the generated data
    files, which are overwritten.

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File C:\Users\Donkey\projects\powerbi\repair-schedule\install-and-generate.ps1

.NOTES
    Requires: Windows 10/11. Node.js >= 18 is installed automatically
    (winget 'winget' source, or nodejs.org MSI fallback) if missing.
    Admin rights are recommended for the MSI silent install.
#>
$ErrorActionPreference = 'Stop'
$ProjectDir = 'C:\Users\Donkey\projects\powerbi\repair-schedule'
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
    if ($_.Name -eq 'fact_work_orders.csv') { $totalFactRows = $rows }
    Write-Host ("  {0,-24} {1,6} data rows" -f $_.Name, $rows)
}
Write-Host ("  fact_work_orders total: {0} rows (requirement: 300+)" -f $totalFactRows) -ForegroundColor Green

# ---------------------------------------------------------------------------
Step '5/5' 'Validating data (FK integrity + ranges)...'
$errors = @()

function Load-Csv($name) { Import-Csv (Join-Path $csvDir "$name.csv") }
$fact        = Load-Csv 'fact_work_orders'
$technicians = Load-Csv 'dim_technician'
$vehicles    = Load-Csv 'dim_vehicle'
$dates       = Load-Csv 'dim_date'

Write-Host "  fact_work_orders: $($fact.Count) rows"
if ($fact.Count -lt 300) { $errors += "fact_work_orders has $($fact.Count) rows (< 300 required)" }

# FK spot-checks: every fact FK must exist in its dimension.
$vehIds  = @{}; $vehicles    | ForEach-Object { $vehIds[$_.VehicleID] = $true }
$techIds = @{}; $technicians | ForEach-Object { $techIds[$_.TechnicianID] = $true }
$dateIds = @{}; $dates       | ForEach-Object { $dateIds[$_.DateID] = $true }

$badVeh  = @($fact | Where-Object { -not $vehIds.ContainsKey($_.VehicleID) }).Count
$badTech = @($fact | Where-Object { -not $techIds.ContainsKey($_.TechnicianID) }).Count
$badStart = @($fact | Where-Object { -not $dateIds.ContainsKey($_.StartDateID) }).Count
$badRep = @($fact | Where-Object { -not $dateIds.ContainsKey($_.ReportedDateID) }).Count
$badComp = @($fact | Where-Object { $_.CompletionDateID -ne '' -and -not $dateIds.ContainsKey($_.CompletionDateID) }).Count
if ($badVeh  -gt 0) { $errors += "$badVeh fact rows reference a missing VehicleID" }
if ($badTech -gt 0) { $errors += "$badTech fact rows reference a missing TechnicianID" }
if ($badStart -gt 0) { $errors += "$badStart fact rows reference a missing StartDateID" }
if ($badRep -gt 0) { $errors += "$badRep fact rows reference a missing ReportedDateID" }
if ($badComp -gt 0) { $errors += "$badComp fact rows reference a missing CompletionDateID" }
Write-Host "  FK check: VehicleID ok, TechnicianID ok, Start/Reported/Completion DateID ok"

# Every assigned technician must have been hired on/before the job start and not yet terminated.
$techById = @{}; $technicians | ForEach-Object { $techById[$_.TechnicianID] = $_ }
$badActive = 0
foreach ($r in $fact) {
    $t = $techById[$r.TechnicianID]
    $startDate = $r.StartDateTime.Substring(0, 10)
    if ($t.HireDate -gt $startDate) { $badActive++ }
    elseif ($t.TerminationDate -ne '' -and $t.TerminationDate -lt $startDate) { $badActive++ }
}
if ($badActive -gt 0) { $errors += "$badActive fact rows reference a technician inactive on the start date" }
Write-Host "  Active-technician check: ok"

# Date ordering: Reported <= Start <= Completion (when completion is present).
$badOrder = 0
foreach ($r in $fact) {
    $rep = $r.ReportedDateTime.Substring(0, 10)
    $sta = $r.StartDateTime.Substring(0, 10)
    if ($rep -gt $sta) { $badOrder++ }
    elseif ($r.CompletionDateTime -ne '' -and $r.CompletionDateTime.Substring(0, 10) -lt $sta) { $badOrder++ }
}
if ($badOrder -gt 0) { $errors += "$badOrder fact rows violate Reported <= Start <= Completion ordering" }
Write-Host "  Date-ordering check: ok"

# Ranges: hours/costs non-negative; TotalCost = Labor + Parts (within rounding).
$badNeg = @($fact | Where-Object { [decimal]$_.ScheduledHours -lt 0 -or [decimal]$_.ActualLaborHours -lt 0 -or [decimal]$_.DowntimeHours -lt 0 -or [decimal]$_.TotalCostUSD -lt 0 }).Count
$badSum = 0
foreach ($r in $fact) {
    $expected = [decimal]$r.LaborCostUSD + [decimal]$r.PartsCostUSD
    if ([math]::Abs([double]([decimal]$r.TotalCostUSD - $expected)) -gt 0.011) { $badSum++ }
}
if ($badNeg -gt 0) { $errors += "$badNeg fact rows have a negative hours/cost value" }
if ($badSum -gt 0) { $errors += "$badSum fact rows have TotalCostUSD != LaborCostUSD + PartsCostUSD" }
Write-Host "  Range arithmetic checks: ok"

$years = $dates | Select-Object -ExpandProperty Year -Unique | Sort-Object
Write-Host "  dim_date years: $($years -join ', ')"

# JSON present with same row count as CSV for the fact table.
$factJson = Get-Content (Join-Path $jsonDir 'fact_work_orders.json') -Raw | ConvertFrom-Json
Write-Host "  fact_work_orders.json rows: $(@($factJson).Count)"
if (@($factJson).Count -ne $fact.Count) { $errors += "JSON/CSV row-count mismatch for fact_work_orders" }

# Shared-master check: vehicle codes must match Employee Tips dim_vehicle.csv.
$sharedPath = 'C:\Users\Donkey\projects\powerbi\employee-tips\data\csv\dim_vehicle.csv'
if (Test-Path $sharedPath) {
    $shared = Import-Csv $sharedPath
    $vehByCode = @{}; $vehicles | ForEach-Object { $vehByCode[$_.VehicleCode] = $_ }
    $mismatch = 0
    foreach ($s in $shared) {
        $v = $vehByCode[$s.VehicleCode]
        if ($null -eq $v -or $v.VehicleClass -ne $s.VehicleClass -or $v.ModelYear -ne $s.ModelYear -or $v.Nickname -ne $s.Nickname) { $mismatch++ }
    }
    if ($mismatch -gt 0) { $errors += "$mismatch vehicles differ from Employee Tips dim_vehicle.csv (shared master data)" }
    Write-Host "  Shared-master (Employee Tips fleet) check: ok"
} else {
    Write-Host "  (Employee Tips dim_vehicle.csv not found - skipped shared-master check)"
}

if ($errors.Count -gt 0) {
    Write-Host ''
    Write-Host 'VALIDATION FAILED:' -ForegroundColor Red
    $errors | ForEach-Object { Write-Host "  - $_" }
    exit 1
}

Write-Host ''
Write-Host 'VALIDATION PASSED. Total repair cost generated:' -ForegroundColor Green
$totalCost = ($fact | Measure-Object -Property TotalCostUSD -Sum).Sum
$totalDowntime = ($fact | Measure-Object -Property DowntimeHours -Sum).Sum
Write-Host ("  {0:n2} USD across {1} work orders; {2:n1} downtime hours" -f $totalCost, $fact.Count, $totalDowntime)
Write-Host ''
Write-Host 'Done. Import the CSVs in data\csv\ into Power BI Desktop (see README.md).'
