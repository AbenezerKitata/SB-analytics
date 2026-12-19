<#
.SYNOPSIS
    Select pages in the open branded report via UI Automation, optionally save
    full-window screenshots (tools\_pg-<n>.png) for design review.
.EXAMPLE
    powershell -File tools\tour-brand.ps1 -Pages 'Tips · Overview','Parts · Overview'
#>
param([string[]]$Pages = @(), [switch]$All, [string]$OutPrefix = 'C:\Users\Donkey\projects\powerbi\tools\_pg')
. 'C:\Users\Donkey\projects\powerbi\tools\uia-dialog.ps1'
$dot = [string][char]0xB7
$order = @(
  'Business at a Glance',
  "Tips $dot Overview", "Tips $dot Tours & Revenue", "Tips $dot Payment & Pooling",
  "Repair $dot Overview", "Repair $dot Reliability", "Repair $dot Operations & Cost",
  "Parts $dot Overview", "Parts $dot Suppliers", "Parts $dot Work-Order Linkage",
  "Telematics $dot Overview", "Telematics $dot Safety", "Telematics $dot Fleet & Zones",
  "Scheduling $dot Overview", "Scheduling $dot Overtime & Cost", "Scheduling $dot Absence & Coverage"
)
foreach ($name in $Pages) {
    $hit = $null
    foreach ($e in Get-PbiAll) { $c = $e.Current; if ($c.ControlType -eq [System.Windows.Automation.ControlType]::TabItem -and $c.Name -eq $name) { $hit = $e; break } }
    if (-not $hit) { Write-Output "NOT FOUND: $name"; continue }
    $sp = $null
    if ($hit.TryGetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern, [ref]$sp)) { $sp.Select() }
    Start-Sleep -Milliseconds 2200
    $idx = [array]::IndexOf($order, $name) + 1
    $file = '{0}{1:D2}.png' -f $OutPrefix, $idx
    Save-PbiShot $file | Out-Null
    Write-Output ("{0,-34} -> {1}" -f $name, [System.IO.Path]::GetFileName($file))
}
