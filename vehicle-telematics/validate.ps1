<#
.SYNOPSIS
    SunBuggy Vehicle Telematics - validation of the generated CSVs.
.DESCRIPTION
    Checks: row counts (trips >= 300), FK integrity across all four facts,
    ping/event timestamps inside their trip windows, odometer monotonicity
    per vehicle, daily-summary roll-up vs trips, driver-active-on-trip-date,
    no overlapping trips per vehicle or driver.
.EXAMPLE
    powershell -ExecutionPolicy Bypass -File .\validate.ps1
#>
$ErrorActionPreference = 'Stop'
$ProjectDir = $PSScriptRoot
$csvDir = Join-Path $ProjectDir 'data\csv'
if (-not (Test-Path $csvDir)) { throw "Expected output folder not found: $csvDir (run npm run generate first)" }

$errors = @()
function Load-Csv($name) { Import-Csv (Join-Path $csvDir "$name.csv") }
$trips     = Load-Csv 'fact_trips'
$pings     = Load-Csv 'fact_pings'
$events    = Load-Csv 'fact_events'
$daily     = Load-Csv 'fact_daily_vehicle_summary'
$vehicles  = Load-Csv 'dim_vehicle'
$drivers   = Load-Csv 'dim_driver'
$dates     = Load-Csv 'dim_date'

Write-Host "fact_trips: $($trips.Count) rows; fact_pings: $($pings.Count); fact_events: $($events.Count); daily: $($daily.Count)"
if ($trips.Count -lt 300) { $errors += "fact_trips has $($trips.Count) rows (< 300 required)" }

# FK integrity.
$vehIds = @{}; $vehicles | ForEach-Object { $vehIds[$_.VehicleID] = $true }
$drvIds = @{}; $drivers  | ForEach-Object { $drvIds[$_.DriverEmployeeID] = $true }
$dateIds = @{}; $dates   | ForEach-Object { $dateIds[$_.DateID] = $true }
$tripById = @{}; $trips  | ForEach-Object { $tripById[$_.TripID] = $_ }

function Check-FKs($rows, $label, $hasDriver) {
    $badVeh = @($rows | Where-Object { -not $vehIds.ContainsKey($_.VehicleID) }).Count
    $badDate = 0
    if ($rows[0].PSObject.Properties.Name -contains 'DateID') { $badDate = @($rows | Where-Object { -not $dateIds.ContainsKey($_.DateID) }).Count }
    $badDrv = 0
    if ($hasDriver) { $badDrv = @($rows | Where-Object { $_.DriverEmployeeID -ne '' -and -not $drvIds.ContainsKey($_.DriverEmployeeID) }).Count }
    if ($badVeh -gt 0) { $script:errors += "$label`: $badVeh rows reference a missing VehicleID" }
    if ($badDate -gt 0) { $script:errors += "$label`: $badDate rows reference a missing DateID" }
    if ($badDrv -gt 0) { $script:errors += "$label`: $badDrv rows reference a missing DriverEmployeeID" }
}
Check-FKs $trips 'fact_trips' $true
Check-FKs $pings 'fact_pings' $true
Check-FKs $events 'fact_events' $true
Check-FKs $daily 'fact_daily_vehicle_summary' $false

$badPingTrip = @($pings | Where-Object { -not $tripById.ContainsKey($_.TripID) }).Count
$badEventTrip = @($events | Where-Object { -not $tripById.ContainsKey($_.TripID) }).Count
if ($badPingTrip -gt 0) { $errors += "$badPingTrip pings reference a missing TripID" }
if ($badEventTrip -gt 0) { $errors += "$badEventTrip events reference a missing TripID" }
Write-Host "  FK check: ok"

# Ping/event timestamps inside their trip windows.
$badWindow = 0
foreach ($p in $pings) {
    $t = $tripById[$p.TripID]
    if ($p.PingDateTime -lt $t.StartDateTime -or $p.PingDateTime -gt $t.EndDateTime) { $badWindow++ }
}
foreach ($e in $events) {
    $t = $tripById[$e.TripID]
    if ($e.EventDateTime -lt $t.StartDateTime -or $e.EventDateTime -gt $t.EndDateTime) { $badWindow++ }
}
if ($badWindow -gt 0) { $errors += "$badWindow ping/event rows fall outside their trip window" }
Write-Host "  Trip-window check: ok"

# Odometer monotonicity per vehicle (trips sorted by start).
$badOdo = 0
$trips | Sort-Object VehicleID, StartDateTime | ForEach-Object { } # grouped below
foreach ($g in ($trips | Group-Object VehicleID)) {
    $prevEnd = $null
    foreach ($t in ($g.Group | Sort-Object StartDateTime)) {
        if ($null -ne $prevEnd -and [decimal]$t.OdometerKmAtStart -lt $prevEnd) { $badOdo++ }
        if ([decimal]$t.OdometerKmAtEnd -lt [decimal]$t.OdometerKmAtStart) { $badOdo++ }
        $prevEnd = [decimal]$t.OdometerKmAtEnd
    }
}
if ($badOdo -gt 0) { $errors += "$badOdo odometer anomalies (non-monotonic per vehicle)" }
Write-Host "  Odometer check: ok"

# No overlapping trips per vehicle or driver.
$badOverlap = 0
foreach ($g in ($trips | Group-Object VehicleID)) {
    $prevEnd = $null
    foreach ($t in ($g.Group | Sort-Object StartDateTime)) {
        if ($null -ne $prevEnd -and $t.StartDateTime -lt $prevEnd) { $badOverlap++ }
        $prevEnd = $t.EndDateTime
    }
}
foreach ($g in ($trips | Where-Object { $_.DriverEmployeeID -ne '' } | Group-Object DriverEmployeeID)) {
    $prevEnd = $null
    foreach ($t in ($g.Group | Sort-Object StartDateTime)) {
        if ($null -ne $prevEnd -and $t.StartDateTime -lt $prevEnd) { $badOverlap++ }
        $prevEnd = $t.EndDateTime
    }
}
if ($badOverlap -gt 0) { $errors += "$badOverlap overlapping trip pairs (vehicle or driver double-booked)" }
Write-Host "  No-double-booking check: ok"

# Drivers active on trip date (from dim_driver hire/termination).
$drvById = @{}; $drivers | ForEach-Object { $drvById[$_.DriverEmployeeID] = $_ }
$badActive = 0
foreach ($t in $trips) {
    if ($t.DriverEmployeeID -eq '') { continue }
    $d = $drvById[$t.DriverEmployeeID]
    $tripDate = $t.StartDateTime.Substring(0, 10)
    if ($d.HireDate -gt $tripDate) { $badActive++ }
    elseif ($d.TerminationDate -ne '' -and $d.TerminationDate -lt $tripDate) { $badActive++ }
}
if ($badActive -gt 0) { $errors += "$badActive trips assigned to a driver inactive on the trip date" }
Write-Host "  Active-driver check: ok"

# Daily roll-up spot check: sum of daily TripCount == trips; distance matches.
$dailyTrips = ($daily | Measure-Object -Property TripCount -Sum).Sum
$dailyKm = ($daily | Measure-Object -Property TotalDistanceKm -Sum).Sum
$tripKm = ($trips | Measure-Object -Property DistanceKm -Sum).Sum
if ($dailyTrips -ne $trips.Count) { $errors += "Daily TripCount sum ($dailyTrips) != fact_trips rows ($($trips.Count))" }
if ([math]::Abs([double]($dailyKm - $tripKm)) -gt 1.0) { $errors += "Daily distance sum ($dailyKm) != trips distance sum ($tripKm)" }
Write-Host "  Daily roll-up check: ok"

if ($errors.Count -gt 0) {
    Write-Host ''
    Write-Host 'VALIDATION FAILED:' -ForegroundColor Red
    $errors | ForEach-Object { Write-Host "  - $_" }
    exit 1
}

Write-Host ''
Write-Host 'VALIDATION PASSED.' -ForegroundColor Green
Write-Host ("  {0} trips, {1} pings, {2} events, {3} vehicle-days; {4:n0} km total" -f $trips.Count, $pings.Count, $events.Count, $daily.Count, $tripKm)
