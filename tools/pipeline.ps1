<#
.SYNOPSIS
    SunBuggy dashboards — one-command pipeline:
      brand -> build -> validate -> desktop (open + Refresh + Save) -> capture -> redact -> kpis

.DESCRIPTION
    Glues together the individual tools in tools\ and adds verification gates, so a
    full rebuild after data / design changes is one command instead of a hand-driven
    loop of PowerShell clicks.  Each stage is independent — run a subset with -Stages.

    Stages:
      brand     node build-brand-assets.mjs   (theme JSON, logo PNG, 16 page backgrounds;
                                              installs `sharp` into tools\ on first run)
      build     build-sunbuggy-pbip.ps1 -> build-all-report.mjs -> sunbuggy.pbip points at
                sunbuggy-all.Report          (WARNING: wipes + regenerates sunbuggy.SemanticModel
                                              and the 6 topic .Report folders -> cache is lost,
                                              refresh needed; ids are regenerated -> git diff)
      validate  node validate-pbir-bindings.mjs  (fails unless "bad json: 0" & "missing: 0")
      kpis      node verify-kpis.mjs             (recomputes the headline KPIs from the CSVs)
      desktop   launch PBIDesktop with sunbuggy.pbip, wait, click ribbon Refresh ->
                "Schema and data" (mouse clicks on UIA rects), wait for the banners to
                clear, click Save and wait for .pbi\cache.abf to be rewritten.
                Needs no other Power BI Desktop window open unless -CloseDesktop is given.
      capture   select all 16 pages via UI Automation, screenshot, auto-detect the canvas
                rectangle (detect-canvas.mjs, 16:9 => width from height) and crop into
                docs\screenshots\NN-slug.png   (override with -Crop 'x,y,w,h')
      redact    redact-screenshots.ps1 (mosaic employee names — rectangles measured for the
                1072x604 crop; re-measure them if the screen / zoom changes the crop)

    Prerequisites: Node + npm (`sharp` installed into tools\ on first brand run), git on
    PATH not needed here, Power BI Desktop 2.161 at the standard path, the page panes
    layout must be the one the crop was measured for (or let detect-canvas find it).

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File tools\pipeline.ps1
.EXAMPLE
    powershell -ExecutionPolicy Bypass -File tools\pipeline.ps1 -Stages validate,kpis
.EXAMPLE
    powershell -ExecutionPolicy Bypass -File tools\pipeline.ps1 -CloseDesktop -Stages desktop,capture,redact
#>
param(
    [string[]]$Stages = @('brand', 'build', 'validate', 'desktop', 'capture', 'redact', 'kpis'),
    [switch]$CloseDesktop,        # allow closing running Power BI Desktop windows
    [string]$Crop = '',           # 'x,y,w,h' override for the canvas crop
    [string]$ShotDir = ''         # default: <repo>\docs\screenshots
)
$ErrorActionPreference = 'Stop'
# `powershell -File ... -Stages validate,kpis` passes one string -> split on commas
$flat = @(); foreach ($s in $Stages) { foreach ($p in ($s -split ',')) { if ($p.Trim()) { $flat += $p.Trim() } } }
$Stages = $flat
$Tools = $PSScriptRoot
$Root = Split-Path $Tools -Parent
if (-not $ShotDir) { $ShotDir = Join-Path $Root 'docs\screenshots' }
$PbiExe = 'C:\Program Files\Microsoft Power BI Desktop\bin\PBIDesktop.exe'
$env:Path = 'C:\Program Files\nodejs;' + [System.Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [System.Environment]::GetEnvironmentVariable('Path', 'User')

Add-Type @'
using System;
using System.Runtime.InteropServices;
public static class PipeWin32 {
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int X, int Y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint flags, uint dx, uint dy, uint data, IntPtr extra);
  [DllImport("user32.dll")] public static extern int GetSystemMetrics(int index);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);
}
'@

function Say($msg) { Write-Host ("[{0:HH:mm:ss}] {1}" -f (Get-Date), $msg) }
function Invoke-Native([string]$exe, [string[]]$arguments) {
    & $exe @arguments 2>&1 | ForEach-Object { Write-Host "    $_" }
    if ($LASTEXITCODE -ne 0) { throw "$(Split-Path $exe -Leaf) failed (exit $LASTEXITCODE)" }
}
function Ensure-PbiForeground {
    # mouse_event clicks / CopyFromScreen capture whatever is on top at those screen
    # coordinates -> re-assert Power BI Desktop as the foreground window first.
    # (A terminal/other app can steal focus between steps; a Save click once landed
    # on the terminal when this was missing.)
    $w = Get-PbiWindow
    if (-not $w) { return }
    $fg = [PipeWin32]::GetForegroundWindow(); $fgPid = 0
    [void][PipeWin32]::GetWindowThreadProcessId($fg, [ref]$fgPid)
    if ($fgPid -ne $w.Id) {
        [void][PipeWin32]::SetForegroundWindow($w.MainWindowHandle)
        Start-Sleep -Milliseconds 600
    }
}
function Click-Rect($rect, [string]$label) {
    Ensure-PbiForeground
    $cx = [int]($rect.X + $rect.Width / 2); $cy = [int]($rect.Y + $rect.Height / 2)
    [void][PipeWin32]::SetCursorPos($cx, $cy); Start-Sleep -Milliseconds 250
    [PipeWin32]::mouse_event(0x0002, 0, 0, 0, [IntPtr]::Zero); Start-Sleep -Milliseconds 70
    [PipeWin32]::mouse_event(0x0004, 0, 0, 0, [IntPtr]::Zero)
    Say "clicked $label at ($cx,$cy)"
}
function Find-VisibleControls($type, [string]$name) {
    $out = @()
    foreach ($e in Get-PbiAll) {
        $c = $e.Current
        if ($c.ControlType -eq $type -and $c.Name -eq $name -and -not $c.IsOffscreen) { $out += $e }
    }
    return $out
}
function Test-VisibleText([string]$pattern) {
    foreach ($e in Get-PbiAll) {
        $c = $e.Current
        if (-not $c.IsOffscreen -and $c.Name -and $c.Name -match $pattern) { return $true }
    }
    return $false
}

# ---------------------------------------------------------------------------
function Stage-Brand {
    Say 'brand: theme + logo + page backgrounds'
    if (-not (Test-Path (Join-Path $Tools 'node_modules\sharp'))) {
        Say '  sharp missing -> npm install in tools\'
        Push-Location $Tools; try { & npm install --no-audit --no-fund 2>&1 | Out-Null } finally { Pop-Location }
    }
    Invoke-Native 'node' @((Join-Path $Tools 'build-brand-assets.mjs'))
}

function Stage-Build {
    Say 'build: semantic model + topic reports + combined report'
    Invoke-Native 'powershell' @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', (Join-Path $Tools 'build-sunbuggy-pbip.ps1'))
    Invoke-Native 'node' @((Join-Path $Tools 'build-all-report.mjs'))
    # build-sunbuggy-pbip.ps1 writes sunbuggy.pbip with 6 artifacts; Desktop only opens the
    # first. Point the main entry at the combined 16-page report instead.
    $pbip = @'
{
  "version": "1.0",
  "artifacts": [
    {
      "report": {
        "path": "sunbuggy-all.Report"
      }
    }
  ],
  "settings": {
    "enableAutoRecovery": true
  }
}
'@
    [System.IO.File]::WriteAllText((Join-Path $Root 'sunbuggy.pbip'), $pbip, (New-Object System.Text.UTF8Encoding $false))
    Say '  sunbuggy.pbip -> sunbuggy-all.Report'
}

function Stage-Validate {
    Say 'validate: PBIR bindings / JSON'
    $out = (& node (Join-Path $Tools 'validate-pbir-bindings.mjs') 2>&1 | Out-String)
    Write-Host $out.TrimEnd()
    if ($LASTEXITCODE -ne 0) { throw 'validate-pbir-bindings.mjs exited non-zero' }
    if ($out -notmatch 'bad json:\s*0') { throw 'validation: JSON parse errors found' }
    if ($out -notmatch 'missing:\s*0') { throw 'validation: missing/invalid field references found' }
    Say '  ok (bad json: 0, missing: 0)'
}

function Stage-Kpis {
    Say 'kpis: recompute headline KPIs from the CSVs'
    Invoke-Native 'node' @((Join-Path $Tools 'verify-kpis.mjs'))
}

function Stage-Desktop {
    Say 'desktop: open sunbuggy.pbip, Refresh (Schema and data), Save'
    . (Join-Path $Tools 'uia-dialog.ps1')
    $procs = @(Get-Process PBIDesktop -ErrorAction SilentlyContinue)
    if ($procs.Count -gt 0) {
        if (-not $CloseDesktop) { throw ("Power BI Desktop is already running (pid " + (($procs | ForEach-Object Id) -join ',') + "). Close it yourself or re-run with -CloseDesktop (the pipeline closes every Power BI Desktop window).") }
        foreach ($pr in $procs) { Stop-Process -Id $pr.Id -Force -Confirm:$false; Say "  closed Power BI Desktop pid $($pr.Id)" }
        Start-Sleep -Seconds 6
    }
    $sw = [System.Diagnostics.Stopwatch]::StartNew()
    Start-Process $PbiExe -ArgumentList ('"' + (Join-Path $Root 'sunbuggy.pbip') + '"')
    $p = $null
    for ($i = 0; $i -lt 40; $i++) {
        Start-Sleep -Seconds 3
        $p = Get-PbiWindow
        if ($p -and $p.MainWindowTitle -like 'sunbuggy*') { break }
    }
    if (-not $p) { throw 'Power BI Desktop window did not appear within 120 s' }
    Say "  window up after $([int]$sw.Elapsed.TotalSeconds)s (pid $($p.Id) '$($p.MainWindowTitle)')"
    Start-Sleep -Seconds 22
    Focus-PbiWindow
    Start-Sleep -Seconds 1
    if (Test-VisibleText 'Failed to load the report|There.s a problem with the definition') { throw 'Power BI reports a load error - fix the PBIP (see powerbi-pbip-builder skill error map)' }

    # --- Refresh -> Schema and data -------------------------------------------------
    $clicked = $false
    for ($attempt = 1; $attempt -le 2 -and -not $clicked; $attempt++) {
        $rb = $null
        foreach ($e in (Find-VisibleControls ([System.Windows.Automation.ControlType]::Button) 'Refresh')) {
            $r = $e.Current.BoundingRectangle
            if ($r.Y -gt 50 -and $r.Y -lt 140 -and $r.Width -ge 25) { $rb = $e; break }
        }
        if (-not $rb) {
            # ribbon may open in a simplified state after a maximize; try restoring the window
            Say '  Refresh button not visible -> restoring window and retrying'
            $p = Get-PbiWindow
            [void][UiaWin32]::ShowWindow($p.MainWindowHandle, 9); Start-Sleep -Milliseconds 800
            [void][UiaWin32]::ShowWindow($p.MainWindowHandle, 3); Start-Sleep -Seconds 3
            continue
        }
        Click-Rect $rb.Current.BoundingRectangle 'ribbon Refresh'
        Start-Sleep -Seconds 2
        $mi = $null
        foreach ($e in (Find-VisibleControls ([System.Windows.Automation.ControlType]::MenuItem) 'Schema and data')) { $mi = $e; break }
        if (-not $mi) { Say '  dropdown item "Schema and data" not found; retrying'; continue }
        Click-Rect $mi.Current.BoundingRectangle 'Schema and data'
        $clicked = $true
    }
    if (-not $clicked) { throw 'could not trigger Refresh -> Schema and data (is the ribbon in simplified/collapsed mode?)' }

    $refreshStart = Get-Date
    $ok = $false
    for ($i = 0; $i -lt 48; $i++) {
        Start-Sleep -Seconds 5
        $loaded = (-not (Test-VisibleText 'Some of the tables have incomplete or no data')) -and (-not (Test-VisibleText 'relationships have been modified'))
        if ($loaded -and $sw.Elapsed.TotalSeconds -gt 30 -and $i -ge 2) { $ok = $true; break }
        if (Test-VisibleText 'There were errors while refreshing|Failed to refresh') { throw 'Power BI reported refresh errors (look at the window)' }
    }
    if (-not $ok) { throw 'refresh did not finish within 4 minutes (banners still showing)' }
    Say "  refresh finished after $([int]($sw.Elapsed.TotalSeconds - 22))s"

    # --- Save (writes .pbi\cache.abf) -----------------------------------------------
    $cache = Join-Path $Root 'sunbuggy.SemanticModel\.pbi\cache.abf'
    $sb = $null
    foreach ($e in (Find-VisibleControls ([System.Windows.Automation.ControlType]::Button) 'Save')) {
        $r = $e.Current.BoundingRectangle
        if ($r.Y -lt 70) { $sb = $e; break }
    }
    if (-not $sb) { throw 'Save button not found' }
    Click-Rect $sb.Current.BoundingRectangle 'Save'
    $saved = $false
    for ($i = 0; $i -lt 24; $i++) {
        Start-Sleep -Seconds 3
        if ((Test-Path $cache) -and ((Get-Item $cache).LastWriteTime -gt $refreshStart)) { $saved = $true; break }
    }
    if (-not $saved) { throw 'cache.abf was not rewritten by Save within 72 s' }
    Say "  saved (cache.abf: $([math]::Round((Get-Item $cache).Length/1MB,2)) MB)"
}

$script:PageList = @(
    @('Business at a Glance', '01-business-at-a-glance'),
    @("Tips $([char]0xB7) Overview", '02-tips-overview'),
    @("Tips $([char]0xB7) Tours & Revenue", '03-tips-tours-revenue'),
    @("Tips $([char]0xB7) Payment & Pooling", '04-tips-payment-pooling'),
    @("Repair $([char]0xB7) Overview", '05-repair-overview'),
    @("Repair $([char]0xB7) Reliability", '06-repair-reliability'),
    @("Repair $([char]0xB7) Operations & Cost", '07-repair-operations-cost'),
    @("Parts $([char]0xB7) Overview", '08-parts-overview'),
    @("Parts $([char]0xB7) Suppliers", '09-parts-suppliers'),
    @("Parts $([char]0xB7) Work-Order Linkage", '10-parts-workorder-linkage'),
    @("Telematics $([char]0xB7) Overview", '11-telematics-overview'),
    @("Telematics $([char]0xB7) Safety", '12-telematics-safety'),
    @("Telematics $([char]0xB7) Fleet & Zones", '13-telematics-fleet-zones'),
    @("Scheduling $([char]0xB7) Overview", '14-scheduling-overview'),
    @("Scheduling $([char]0xB7) Overtime & Cost", '15-scheduling-overtime-cost'),
    @("Scheduling $([char]0xB7) Absence & Coverage", '16-scheduling-absence-coverage')
)

function Stage-Capture {
    Say 'capture: 16 page screenshots into docs\screenshots'
    . (Join-Path $Tools 'uia-dialog.ps1')
    Add-Type -AssemblyName System.Drawing
    $p = Get-PbiWindow
    if (-not $p) { throw 'Power BI Desktop is not open (run the desktop stage first)' }
    if (-not (Test-Path $ShotDir)) { New-Item -ItemType Directory -Force -Path $ShotDir | Out-Null }
    Focus-PbiWindow; Start-Sleep -Seconds 2

    $raw = Join-Path $Tools '_window.png'
    if ($Crop) {
        $c = $Crop -split ',' | ForEach-Object { [int]$_ }
        if ($c.Count -ne 4) { throw "-Crop must be 'x,y,w,h'" }
        $rect = New-Object System.Drawing.Rectangle $c[0], $c[1], $c[2], $c[3]
        Say "  crop (manual): $($c -join ',')"
    } else {
        Save-PbiShot $raw | Out-Null
        $det = & node (Join-Path $Tools 'detect-canvas.mjs') $raw 2>&1 | Out-String
        if ($LASTEXITCODE -ne 0 -or $det -notmatch 'CANVAS\s+(\d+),(\d+),(\d+),(\d+)') {
            throw ("canvas auto-detect failed: " + $det.Trim() + "  -> pass -Crop 'x,y,w,h'")
        }
        $rect = New-Object System.Drawing.Rectangle ([int]$Matches[1]), ([int]$Matches[2]), ([int]$Matches[3]), ([int]$Matches[4])
        Say "  crop (auto): $($rect.X),$($rect.Y),$($rect.Width),$($rect.Height)"
    }
    if ($rect.Width -ne 1072 -or $rect.Height -ne 604) {
        Say "  WARNING: crop is $($rect.Width)x$($rect.Height), not 1072x604 -> redact-screenshots.ps1 rectangles were measured for 1072x604, re-measure them!"
    }

    $done = 0
    foreach ($pg in $script:PageList) {
        $name = $pg[0]; $slug = $pg[1]
        $hit = $null
        foreach ($e in Get-PbiAll) {
            $c = $e.Current
            if ($c.ControlType -eq [System.Windows.Automation.ControlType]::TabItem -and $c.Name -eq $name) { $hit = $e; break }
        }
        if (-not $hit) { throw "page tab not found: $name" }
        $sp = $null
        if ($hit.TryGetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern, [ref]$sp)) { $sp.Select() } else { throw "cannot select page: $name" }
        # park the pointer away from the canvas (tab tooltip must not land in the crop)
        [void][PipeWin32]::SetCursorPos([PipeWin32]::GetSystemMetrics(0) - 20, 40)
        Ensure-PbiForeground
        Start-Sleep -Milliseconds 3300
        $rawFile = Join-Path $ShotDir '_raw.png'
        Save-PbiShot $rawFile | Out-Null
        $src = [System.Drawing.Image]::FromFile($rawFile)
        $bmp = New-Object System.Drawing.Bitmap $rect.Width, $rect.Height
        $g = [System.Drawing.Graphics]::FromImage($bmp)
        $g.DrawImage($src, (New-Object System.Drawing.Rectangle 0, 0, $rect.Width, $rect.Height), $rect, [System.Drawing.GraphicsUnit]::Pixel)
        $g.Dispose(); $dst = Join-Path $ShotDir ($slug + '.png')
        $bmp.Save($dst, [System.Drawing.Imaging.ImageFormat]::Png); $bmp.Dispose(); $src.Dispose()
        Remove-Item $rawFile -Force -ErrorAction SilentlyContinue
        $done++
        Say ("  [{0:D2}/16] {1}" -f $done, $slug)
    }
    Remove-Item $raw -Force -ErrorAction SilentlyContinue
    # leave the report on page 1
    foreach ($e in Get-PbiAll) {
        $c = $e.Current
        if ($c.ControlType -eq [System.Windows.Automation.ControlType]::TabItem -and $c.Name -eq 'Business at a Glance') {
            $sp = $null; if ($e.TryGetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern, [ref]$sp)) { $sp.Select() }
            break
        }
    }
    Say "  captured $done pages into $ShotDir"
}

function Stage-Redact {
    Say 'redact: mosaic employee names (4 pages)'
    Invoke-Native 'powershell' @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', (Join-Path $Tools 'redact-screenshots.ps1'))
}

# ---------------------------------------------------------------------------
Say ("pipeline stages: " + ($Stages -join ', '))
foreach ($s in $Stages) {
    switch ($s.ToLower()) {
        'brand'    { Stage-Brand }
        'build'    { Stage-Build }
        'validate' { Stage-Validate }
        'kpis'     { Stage-Kpis }
        'desktop'  { Stage-Desktop }
        'capture'  { Stage-Capture }
        'redact'   { Stage-Redact }
        default    { throw "unknown stage '$s' (use: brand, build, validate, kpis, desktop, capture, redact)" }
    }
}
Say 'pipeline complete.'
Say 'next (manual): review screenshots -> git add -A; git commit; git push -> rebuild email package if needed'
