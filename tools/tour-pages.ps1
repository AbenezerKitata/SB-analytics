<#
.SYNOPSIS
    Select every page of the open SunBuggy report via UI Automation, confirm
    the status bar advances ("Page N of 16"), and screenshot selected pages.
#>
$ErrorActionPreference = 'Stop'
. 'C:\Users\Donkey\projects\powerbi\tools\uia-dialog.ps1'
Add-Type @'
using System;
using System.Text;
using System.Collections.Generic;
using System.Runtime.InteropServices;
public static class TourWin {
  public delegate bool EnumProc(IntPtr hWnd, IntPtr lParam);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr lParam);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern int GetWindowText(IntPtr hWnd, StringBuilder sb, int max);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
  public static List<long> Find(string titlePart) {
    var res = new List<long>();
    EnumWindows((h, l) => { if (IsWindowVisible(h)) { var sb = new StringBuilder(256); GetWindowText(h, sb, 256); if (sb.ToString().Contains(titlePart)) res.Add(h.ToInt64()); } return true; }, IntPtr.Zero);
    return res;
  }
}
'@
$root = 'C:\Users\Donkey\projects\powerbi'
# PowerShell 5.1 reads BOM-less .ps1 as ANSI, so build the middle dot from a char code
$dot = [string][char]0xB7
$names = @(
  'Business at a Glance',"Tips $dot Overview","Tips $dot Tours & Revenue","Tips $dot Payment & Pooling",
  "Repair $dot Overview","Repair $dot Reliability","Repair $dot Operations & Cost",
  "Parts $dot Overview","Parts $dot Suppliers","Parts $dot Work-Order Linkage",
  "Telematics $dot Overview","Telematics $dot Safety","Telematics $dot Fleet & Zones",
  "Scheduling $dot Overview","Scheduling $dot Overtime & Cost","Scheduling $dot Absence & Coverage"
)
$shots = @{ 'Business at a Glance'='pbip-all-p01.png'; "Telematics $dot Safety"='pbip-all-p12.png'; "Scheduling $dot Absence & Coverage"='pbip-all-p16.png' }

$expHwnds = [TourWin]::Find('File Explorer')
foreach ($h in $expHwnds) { [void][TourWin]::ShowWindow([IntPtr]$h, 6) }
Start-Sleep -Milliseconds 600

foreach ($n in $names) {
    $hit = $null
    foreach ($e in Get-PbiAll) {
        $c = $e.Current
        if ($c.ControlType -eq [System.Windows.Automation.ControlType]::TabItem -and $c.Name -eq $n) { $hit = $e; break }
    }
    if (-not $hit) { Write-Output "NOT FOUND: $n"; continue }
    $sp = $null
    if ($hit.TryGetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern, [ref]$sp)) { $sp.Select() }
    else { Write-Output "NO SelectionItemPattern: $n"; continue }
    Start-Sleep -Milliseconds 1500
    $status = ''
    foreach ($e in Get-PbiAll) { $c = $e.Current; if ($c.Name -match '^Page \d+ of 16$') { $status = $c.Name; break } }
    Write-Output ("{0,-34} -> {1}" -f $n, $status)
    if ($shots.ContainsKey($n)) { Save-PbiShot (Join-Path $root $shots[$n]) | Out-Null }
}

foreach ($h in $expHwnds) { [void][TourWin]::ShowWindow([IntPtr]$h, 9) }
Write-Output 'tour done'
