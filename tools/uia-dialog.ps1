<#
.SYNOPSIS
    UIA helpers for the Power BI Desktop report dialog.
.DESCRIPTION
    The report host renders its dialog in WebView2 and exposes it to Windows UI
    Automation (mat-mdc-dialog-*). Driving it with InvokePattern is far more
    reliable than screen coordinates (DPI/window-frame offsets broke the
    fractional click helper).
    Usage:  . .\uia-dialog.ps1 ; Get-PbiDialogText ; Invoke-PbiButton 'See details'
#>
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes, System.Windows.Forms, System.Drawing
Add-Type @'
using System;
using System.Runtime.InteropServices;
public static class UiaWin32 {
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT rect);
  public struct RECT { public int Left; public int Top; public int Right; public int Bottom; }
}
'@

function Get-PbiWindow {
    Get-Process PBIDesktop -ErrorAction SilentlyContinue |
        Where-Object { $_.MainWindowHandle -ne 0 } |
        Sort-Object StartTime -Descending | Select-Object -First 1
}
function Get-PbiRoot {
    $p = Get-PbiWindow
    if (-not $p) { throw 'No PBIDesktop window' }
    [System.Windows.Automation.AutomationElement]::FromHandle($p.MainWindowHandle)
}
function Get-PbiAll {
    $root = Get-PbiRoot
    $root.FindAll([System.Windows.Automation.TreeScope]::Descendants,
                   [System.Windows.Automation.Condition]::TrueCondition)
}
function Get-PbiDialogText {
    # Every Text element inside the mat-mdc dialog group
    foreach ($e in Get-PbiAll) {
        $c = $e.Current
        if ($c.ControlType -eq [System.Windows.Automation.ControlType]::Text -or
            $c.ControlType -eq [System.Windows.Automation.ControlType]::Document) {
            $r = $c.BoundingRectangle
            if ($c.Name -and -not $c.IsOffscreen -and $r.Top -gt 200 -and $r.Width -gt 0) {
                Write-Output ("[{0},{1} {2}x{3}] {4}" -f [int]$r.X, [int]$r.Y, [int]$r.Width, [int]$r.Height, $c.Name)
            }
        }
    }
}
function Invoke-PbiButton {
    param([string]$Name, [int]$Index = 0, [switch]$VisibleOnly)
    $hits = @()
    foreach ($e in Get-PbiAll) {
        $c = $e.Current
        if ($c.ControlType -eq [System.Windows.Automation.ControlType]::Button -and
            $c.Name -like "$Name*" -and -not $c.IsOffscreen -and $c.IsEnabled) {
            $hits += $e
        }
    }
    Write-Output "buttons matching '$Name*': $($hits.Count)"
    if ($hits.Count -le $Index) { throw "button '$Name' index $Index not found" }
    $b = $hits[$Index]
    $r = $b.Current.BoundingRectangle
    Write-Output ("invoking '{0}' at {1},{2} {3}x{4}" -f $b.Current.Name, [int]$r.X, [int]$r.Y, [int]$r.Width, [int]$r.Height)
    $b.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
}
function Save-PbiShot {
    param([string]$Path)
    $p = Get-PbiWindow
    $rect = New-Object UiaWin32+RECT
    [void][UiaWin32]::GetWindowRect($p.MainWindowHandle, [ref]$rect)
    $w = $rect.Right - $rect.Left; $h = $rect.Bottom - $rect.Top
    $bmp = New-Object System.Drawing.Bitmap $w, $h
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.CopyFromScreen((New-Object System.Drawing.Point $rect.Left, $rect.Top),
                      [System.Drawing.Point]::Empty,
                      (New-Object System.Drawing.Size $w, $h))
    $bmp.Save($Path, [System.Drawing.Imaging.ImageFormat]::Png)
    $g.Dispose(); $bmp.Dispose()
    Write-Output "saved $Path (${w}x${h} at $($rect.Left),$($rect.Top))"
}
function Focus-PbiWindow {
    $p = Get-PbiWindow
    [void][UiaWin32]::ShowWindow($p.MainWindowHandle, 3)
    [void][UiaWin32]::SetForegroundWindow($p.MainWindowHandle)
    Start-Sleep -Seconds 1
}
