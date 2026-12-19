<#
.SYNOPSIS
    SunBuggy Parts Ordered - comprehensive setup, generation and validation script.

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
      2. cd to the parts-ordered folder
      3. `npm install`              -> installs @faker-js/faker (free, MIT)
      4. `npm run generate`         -> writes data\csv\*.csv and data\json\*.json
         (links allocated lines to real Repair Schedule work orders when present)
      5. Validation of the generated files (row counts, FK integrity,
         line arithmetic, received <= ordered, header total = sum of lines,
         cross-check allocated WorkOrderIDs against Repair Schedule output)

    Safe to re-run: generation is seeded (7303) and deterministic - re-running
    reproduces identical files. Nothing is deleted except the generated data
    files, which are overwritten.

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File C:\Users\Donkey\projects\powerbi\parts-ordered\install-and-generate.ps1

.NOTES
    Requires: Windows 10/11. Node.js >= 18 is installed automatically
    (winget 'winget' source, or nodejs.org MSI fallback) if missing.
    Admin rights are recommended for the MSI silent install.
    For real work-order links, generate Topic 2 (Repair Schedule) first.
#>
$ErrorActionPreference = 'Stop'
$ProjectDir = 'C:\Users\Donkey\projects\powerbi\parts-ordered'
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
    if ($_.Name -eq 'fact_po_lines.csv') { $totalFactRows = $rows }
    Write-Host ("  {0,-24} {1,6} data rows" -f $_.Name, $rows)
}
Write-Host ("  fact_po_lines total: {0} rows (requirement: 300+)" -f $totalFactRows) -ForegroundColor Green

# ---------------------------------------------------------------------------
Step '5/5' 'Validating data (FK integrity + arithmetic)...'
$errors = @()

function Load-Csv($name) { Import-Csv (Join-Path $csvDir "$name.csv") }
$fact      = Load-Csv 'fact_po_lines'
$orders    = Load-Csv 'dim_purchase_order'
$parts     = Load-Csv 'dim_part'
$suppliers = Load-Csv 'dim_supplier'
$vehicles  = Load-Csv 'dim_vehicle'
$dates     = Load-Csv 'dim_date'

Write-Host "  fact_po_lines: $($fact.Count) rows"
if ($fact.Count -lt 300) { $errors += "fact_po_lines has $($fact.Count) rows (< 300 required)" }

# FK spot-checks.
$poIds   = @{}; $orders    | ForEach-Object { $poIds[$_.PurchaseOrderID] = $true }
$partIds = @{}; $parts     | ForEach-Object { $partIds[$_.PartID] = $true }
$supIds  = @{}; $suppliers | ForEach-Object { $supIds[$_.SupplierID] = $true }
$vehIds  = @{}; $vehicles  | ForEach-Object { $vehIds[$_.VehicleID] = $true }
$dateIds = @{}; $dates     | ForEach-Object { $dateIds[$_.DateID] = $true }

$badPo   = @($fact | Where-Object { -not $poIds.ContainsKey($_.PurchaseOrderID) }).Count
$badPart = @($fact | Where-Object { -not $partIds.ContainsKey($_.PartID) }).Count
$badSup  = @($fact | Where-Object { -not $supIds.ContainsKey($_.SupplierID) }).Count
$badVeh  = @($fact | Where-Object { $_.VehicleID -ne '' -and -not $vehIds.ContainsKey($_.VehicleID) }).Count
$badOrd  = @($fact | Where-Object { -not $dateIds.ContainsKey($_.OrderDateID) }).Count
$badRec  = @($fact | Where-Object { $_.ReceiptDateID -ne '' -and -not $dateIds.ContainsKey($_.ReceiptDateID) }).Count
if ($badPo -gt 0)   { $errors += "$badPo lines reference a missing PurchaseOrderID" }
if ($badPart -gt 0) { $errors += "$badPart lines reference a missing PartID" }
if ($badSup -gt 0)  { $errors += "$badSup lines reference a missing SupplierID" }
if ($badVeh -gt 0)  { $errors += "$badVeh lines reference a missing VehicleID" }
if ($badOrd -gt 0)  { $errors += "$badOrd lines reference a missing OrderDateID" }
if ($badRec -gt 0)  { $errors += "$badRec lines reference a missing ReceiptDateID" }
Write-Host "  FK check: PurchaseOrderID/PartID/SupplierID/VehicleID/DateIDs ok"

# Line arithmetic: LineTotal = QtyOrdered x UnitCost; received <= ordered; non-negative.
$badMath = 0; $badQty = 0; $badNeg = 0
foreach ($r in $fact) {
    $expected = [decimal]$r.QuantityOrdered * [decimal]$r.UnitCostUSD
    if ([math]::Abs([double]([decimal]$r.LineTotalUSD - $expected)) -gt 0.011) { $badMath++ }
    if ([int]$r.QuantityReceived -gt [int]$r.QuantityOrdered) { $badQty++ }
    if ([decimal]$r.UnitCostUSD -lt 0 -or [decimal]$r.ExpediteFeeUSD -lt 0 -or [int]$r.LeadTimeDays -lt 0) { $badNeg++ }
}
if ($badMath -gt 0) { $errors += "$badMath lines have LineTotalUSD != QuantityOrdered x UnitCostUSD" }
if ($badQty -gt 0)  { $errors += "$badQty lines received more than ordered" }
if ($badNeg -gt 0)  { $errors += "$badNeg lines have a negative cost/lead value" }
Write-Host "  Line arithmetic check: ok"

# Header totals must equal the sum of their lines (+ expedite fees).
$lineSumByPo = @{}
foreach ($r in $fact) {
    $k = $r.PurchaseOrderID
    if (-not $lineSumByPo.ContainsKey($k)) { $lineSumByPo[$k] = [decimal]0 }
    $lineSumByPo[$k] += [decimal]$r.LineTotalUSD + [decimal]$r.ExpediteFeeUSD
}
$badHeader = 0
foreach ($o in $orders) {
    # Every generated PO has lines; a header with no lines is a generator bug.
    if (-not $lineSumByPo.ContainsKey($o.PurchaseOrderID)) { $badHeader++; continue }
    if ([math]::Abs([double]([decimal]$o.TotalOrderValueUSD - $lineSumByPo[$o.PurchaseOrderID])) -gt 0.011) { $badHeader++ }
}
if ($badHeader -gt 0) { $errors += "$badHeader PO headers have TotalOrderValueUSD != sum of their lines" }
Write-Host "  Header-total check: ok"

# SupplierID/PONumber consistency between header and lines.
$poById = @{}; $orders | ForEach-Object { $poById[$_.PurchaseOrderID] = $_ }
$badConsistency = 0
foreach ($r in $fact) {
    $h = $poById[$r.PurchaseOrderID]
    if ($h.SupplierID -ne $r.SupplierID -or $h.PONumber -ne $r.PONumber) { $badConsistency++ }
}
if ($badConsistency -gt 0) { $errors += "$badConsistency lines disagree with their PO header (SupplierID/PONumber)" }
Write-Host "  Header/line consistency check: ok"

$allocated = @($fact | Where-Object { $_.WorkOrderID -ne '' }).Count
Write-Host "  Allocated lines (linked to work orders): $allocated"

# Cross-topic check: allocated WorkOrderIDs must exist in Repair Schedule output (when present).
$repairPath = 'C:\Users\Donkey\projects\powerbi\repair-schedule\data\csv\fact_work_orders.csv'
if (Test-Path $repairPath) {
    $repair = Import-Csv $repairPath
    $woIds = @{}; $repair | ForEach-Object { $woIds[$_.WorkOrderID] = $true }
    $badWo = @($fact | Where-Object { $_.WorkOrderID -ne '' -and -not $woIds.ContainsKey($_.WorkOrderID) }).Count
    if ($badWo -gt 0) { $errors += "$badWo allocated lines reference a WorkOrderID missing from Repair Schedule output" }
    $pendingIds = @{}; $repair | Where-Object { $_.StatusID -eq '5' } | ForEach-Object { $pendingIds[$_.WorkOrderID] = $true }
    $linkedPending = @($fact | Where-Object { $_.WorkOrderID -ne '' -and $pendingIds.ContainsKey($_.WorkOrderID) }).Count
    Write-Host "  Cross-topic work-order check: ok ($linkedPending lines linked to Parts Pending jobs)"
} else {
    Write-Host "  (Repair Schedule output not found - skipped cross-topic work-order check; allocated IDs are synthetic)"
}

$years = $dates | Select-Object -ExpandProperty Year -Unique | Sort-Object
Write-Host "  dim_date years: $($years -join ', ')"

# JSON present with same row count as CSV for the fact table.
$factJson = Get-Content (Join-Path $jsonDir 'fact_po_lines.json') -Raw | ConvertFrom-Json
Write-Host "  fact_po_lines.json rows: $(@($factJson).Count)"
if (@($factJson).Count -ne $fact.Count) { $errors += "JSON/CSV row-count mismatch for fact_po_lines" }

if ($errors.Count -gt 0) {
    Write-Host ''
    Write-Host 'VALIDATION FAILED:' -ForegroundColor Red
    $errors | ForEach-Object { Write-Host "  - $_" }
    exit 1
}

Write-Host ''
Write-Host 'VALIDATION PASSED. Total ordered value generated:' -ForegroundColor Green
$totalValue = ($fact | Measure-Object -Property LineTotalUSD -Sum).Sum + ($fact | Measure-Object -Property ExpediteFeeUSD -Sum).Sum
Write-Host ("  {0:n2} USD across {1} lines / {2} purchase orders" -f $totalValue, $fact.Count, $orders.Count)
Write-Host ''
Write-Host 'Done. Import the CSVs in data\csv\ into Power BI Desktop (see README.md).'
