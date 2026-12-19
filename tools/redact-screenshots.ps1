<#
.SYNOPSIS
    Pixelate employee names in the dashboard screenshots used by README.md.
.DESCRIPTION
    Employee full names appear on four pages (Repair Operations & Cost,
    Telematics Safety, Scheduling Overtime & Cost, Scheduling Absence &
    Coverage). The Power BI reports themselves are untouched; only the PNG
    captures in docs\screenshots get the name regions mosaic-redacted.
    Re-run this after tools\capture-screenshots.ps1.
#>
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$dir = 'C:\Users\Donkey\projects\powerbi\docs\screenshots'

# file -> list of rectangles covering the name labels only
# (hashtables, not nested arrays Ã¢â‚¬â€ PowerShell flattens nested arrays)
$targets = [ordered]@{
  '07-repair-operations-cost.png'      = @(@{x=24;y=212;w=86;h=104})   # pivot row labels: FullName (5 technicians)
  '12-telematics-safety.png'           = @(@{x=20;y=212;w=88;h=322})  # pivot row labels: FullName (driver roster)
  '15-scheduling-overtime-cost.png'    = @(@{x=40;y=111;w=72;h=178})   # bar chart category labels: FullName (below the "by FullName" subtitle)
  '16-scheduling-absence-coverage.png' = @(@{x=24;y=106;w=86;h=190})   # pivot row labels: FullName
}
$block = 8   # mosaic cell size in pixels

foreach ($name in $targets.Keys) {
    $path = Join-Path $dir $name
    $bytes = [System.IO.File]::ReadAllBytes($path)
    $ms = New-Object System.IO.MemoryStream (, $bytes)
    $src = [System.Drawing.Image]::FromStream($ms)
    $bmp = New-Object System.Drawing.Bitmap ($src.Width), ($src.Height)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.DrawImage($src, 0, 0, $src.Width, $src.Height)
    $g.Dispose(); $src.Dispose(); $ms.Dispose()

    $g = [System.Drawing.Graphics]::FromImage($bmp)
    foreach ($r in $targets[$name]) {
        $x = [int]$r.x; $y = [int]$r.y; $w = [int]$r.w; $h = [int]$r.h
        $bw = [int][math]::Ceiling($w / $block)
        $bh = [int][math]::Ceiling($h / $block)
        $small = New-Object System.Drawing.Bitmap $bw, $bh
        $sg = [System.Drawing.Graphics]::FromImage($small)
        $sg.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBilinear
        $sg.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::Half
        $rectSmall = [System.Drawing.Rectangle]::new(0, 0, $bw, $bh)
        $rectSrc   = [System.Drawing.Rectangle]::new($x, $y, $w, $h)
        $sg.DrawImage($bmp, $rectSmall, $rectSrc, [System.Drawing.GraphicsUnit]::Pixel)
        $sg.Dispose()
        $rectDst   = [System.Drawing.Rectangle]::new($x, $y, ($bw * $block), ($bh * $block))
        $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::NearestNeighbor
        $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::Half
        $g.DrawImage($small, $rectDst, $rectSmall, [System.Drawing.GraphicsUnit]::Pixel)
        $small.Dispose()
    }
    $g.Dispose()
    $tmp = $path + '.tmp'
    $bmp.Save($tmp, [System.Drawing.Imaging.ImageFormat]::Png)
    $bmp.Dispose()
    Move-Item -Force $tmp $path
    Write-Output "redacted $name ($($targets[$name].Count) region(s))"
}
Write-Output 'redaction done'
