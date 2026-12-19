<#
.SYNOPSIS
    Capture the 16 dashboard pages of the open sunbuggy.pbip (all-in-one report)
    into docs\screenshots\NN-slug.png for the README.
.DESCRIPTION
    Preconditions (done once by hand / earlier): the report panes (Filters,
    Visualizations, Data) are collapsed so the 1920x1080 canvas fills the
    window, scaled to FitToPage at ~49% inside the 1296x768 window at (-8,-8).
    Each page is selected through UI Automation (SelectionItemPattern) and the
    canvas region (150,170,940,520) is cropped out of the window screenshot.
#>
$ErrorActionPreference = 'Stop'
. 'C:\Users\Donkey\projects\powerbi\tools\uia-dialog.ps1'
Add-Type -AssemblyName System.Drawing
Add-Type @'
using System;
using System.Runtime.InteropServices;
public static class CapWin {
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int X, int Y);
}
'@
$root = 'C:\Users\Donkey\projects\powerbi'
$docs = Join-Path $root 'docs\screenshots'
New-Item -ItemType Directory -Force -Path $docs | Out-Null
$dot = [string][char]0xB7
$pages = @(
  @('Business at a Glance',              '01-business-at-a-glance'),
  @("Tips $dot Overview",                '02-tips-overview'),
  @("Tips $dot Tours & Revenue",         '03-tips-tours-revenue'),
  @("Tips $dot Payment & Pooling",       '04-tips-payment-pooling'),
  @("Repair $dot Overview",              '05-repair-overview'),
  @("Repair $dot Reliability",           '06-repair-reliability'),
  @("Repair $dot Operations & Cost",     '07-repair-operations-cost'),
  @("Parts $dot Overview",               '08-parts-overview'),
  @("Parts $dot Suppliers",              '09-parts-suppliers'),
  @("Parts $dot Work-Order Linkage",     '10-parts-workorder-linkage'),
  @("Telematics $dot Overview",          '11-telematics-overview'),
  @("Telematics $dot Safety",            '12-telematics-safety'),
  @("Telematics $dot Fleet & Zones",     '13-telematics-fleet-zones'),
  @("Scheduling $dot Overview",          '14-scheduling-overview'),
  @("Scheduling $dot Overtime & Cost",   '15-scheduling-overtime-cost'),
  @("Scheduling $dot Absence & Coverage",'16-scheduling-absence-coverage')
)
$raw = Join-Path $docs '_raw.png'
foreach ($pg in $pages) {
    $name = $pg[0]; $slug = $pg[1]
    $hit = $null
    foreach ($e in Get-PbiAll) {
        $c = $e.Current
        if ($c.ControlType -eq [System.Windows.Automation.ControlType]::TabItem -and $c.Name -eq $name) { $hit = $e; break }
    }
    if (-not $hit) { Write-Output "NOT FOUND: $name"; continue }
    $sp = $null
    if ($hit.TryGetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern, [ref]$sp)) { $sp.Select() } else { Write-Output "no SelectionItemPattern: $name"; continue }
    # park the pointer away from the canvas and dismiss the page-tab hover
    # tooltip (it otherwise lingers ~3s and lands in the crop)
    [void][CapWin]::SetCursorPos(1275, 40)
    Focus-PbiWindow
    Add-Type -AssemblyName System.Windows.Forms
    [System.Windows.Forms.SendKeys]::SendWait('{ESC}')
    Start-Sleep -Milliseconds 3800
    Save-PbiShot $raw | Out-Null
    $src = [System.Drawing.Image]::FromFile($raw)
    $rect = New-Object System.Drawing.Rectangle 150, 170, 940, 520
    $dst = Join-Path $docs ($slug + '.png')
    $bmp = New-Object System.Drawing.Bitmap $rect.Width, $rect.Height
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.DrawImage($src, (New-Object System.Drawing.Rectangle 0, 0, $rect.Width, $rect.Height), $rect, [System.Drawing.GraphicsUnit]::Pixel)
    $g.Dispose(); $bmp.Save($dst, [System.Drawing.Imaging.ImageFormat]::Png); $bmp.Dispose(); $src.Dispose()
    Write-Output ("{0,-34} -> {1}.png ({2:n0} KB)" -f $name, $slug, ((Get-Item $dst).Length / 1KB))
}
Remove-Item $raw -Force -ErrorAction SilentlyContinue
Write-Output 'capture done'
