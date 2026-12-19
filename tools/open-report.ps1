<#
.SYNOPSIS
    Open one SunBuggy .pbip shim in Power BI Desktop, wait for the report to
    load, report UI state (error text or page tabs), and screenshot.
.EXAMPLE
    powershell -ExecutionPolicy Bypass -File .\tools\open-report.ps1 -Pbip repair-schedule.pbip -Shot pbip-repair-1.png
#>
param(
    [Parameter(Mandatory=$true)][string]$Pbip,
    [Parameter(Mandatory=$true)][string]$Shot,
    [int]$WaitLoad = 45,
    # PID(s) of Power BI Desktop instances launched BY THIS AGENT that may be
    # closed before opening the next report. Never kills by process name.
    [int[]]$ClosePid = @()
)
$ErrorActionPreference = 'Stop'
. 'C:\Users\Donkey\projects\powerbi\tools\uia-dialog.ps1'
$root = 'C:\Users\Donkey\projects\powerbi'
$exe  = 'C:\Program Files\Microsoft Power BI Desktop\bin\PBIDesktop.exe'
$path = Join-Path $root $Pbip
if (-not (Test-Path $path)) { throw "not found: $path" }

foreach ($closeId in $ClosePid) {
    $proc = Get-Process -Id $closeId -ErrorAction SilentlyContinue
    if ($proc -and $proc.ProcessName -eq 'PBIDesktop') {
        Write-Output "closing tracked agent-launched pid=$closeId ($($proc.MainWindowTitle))"
        Stop-Process -Id $closeId -Force -Confirm:$false
    }
}
if ($ClosePid.Count -gt 0) { Start-Sleep -Seconds 6 }
$still = @(Get-Process PBIDesktop -ErrorAction SilentlyContinue)
if ($still.Count -gt 0) {
    throw ("PBIDesktop already running (pid " + (($still | ForEach-Object Id) -join ',') + "); pass -ClosePid with only the agent-launched pid you want closed, or close it yourself.")
}
Start-Process $exe -ArgumentList ('"' + $path + '"')
Write-Output "launched $Pbip; waiting for window..."
$p = $null
for ($i = 0; $i -lt 30; $i++) { Start-Sleep -Seconds 4; $p = Get-PbiWindow; if ($p -and $p.MainWindowTitle -and $p.MainWindowTitle -notmatch 'Untitled') { break } }
if (-not $p) { throw 'no window' }
Write-Output "window: pid=$($p.Id) title=$($p.MainWindowTitle) after ~$($i*4)s"
Start-Sleep -Seconds $WaitLoad
$p = Get-PbiWindow
Write-Output "after load: title=$($p.MainWindowTitle) responding=$($p.Responding)"
Focus-PbiWindow
$err = @(); $tabs = @(); $banners = @()
foreach ($e in Get-PbiAll) {
    $c = $e.Current
    if ($c.Name -and -not $c.IsOffscreen) {
        if ($c.Name -match 'Failed to load|Something went wrong|There.s a problem|WebView2') { $err += $c.Name }
        if ($c.Name -match 'incomplete or no data|relationships have been modified') { $banners += $c.Name }
        if ($c.ControlType -eq [System.Windows.Automation.ControlType]::TabItem -and $c.BoundingRectangle.Y -gt 600 -and $c.BoundingRectangle.X -gt 60 -and $c.BoundingRectangle.X -lt 900) { $tabs += $c.Name }
    }
}
Write-Output ("ERRORS: " + (($err | Select-Object -Unique) -join ' | '))
Write-Output ("BANNERS: " + (($banners | Select-Object -Unique) -join ' | '))
Write-Output ("PAGE TABS: " + (($tabs | Select-Object -Unique) -join ' | '))
Save-PbiShot (Join-Path $root $Shot)
