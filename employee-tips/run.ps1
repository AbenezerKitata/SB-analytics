<#
.SYNOPSIS
    SunBuggy Employee Tips - one-click runner (no installs required).
.DESCRIPTION
    Finds Python on this machine (py > python > python3), runs generate.py
    to produce CSV + JSON mock data, and prints a short summary of the output.
    If Python is not found, it tells you exactly what to install.
.EXAMPLE
    powershell -ExecutionPolicy Bypass -File .\run.ps1
#>
$ErrorActionPreference = 'Stop'
Set-Location -Path $PSScriptRoot

function Find-Python {
    foreach ($name in @('py', 'python', 'python3')) {
        $cmd = Get-Command $name -ErrorAction SilentlyContinue
        if ($cmd) { return $name }
    }
    return $null
}

$python = Find-Python
if (-not $python) {
    Write-Host ''
    Write-Host 'Python was not found on this machine.' -ForegroundColor Yellow
    Write-Host 'Install it from https://www.python.org/downloads/ (tick "Add python.exe to PATH" during setup),'
    Write-Host 'then run this script again. No extra packages are needed - the generator uses only the standard library.'
    exit 1
}

Write-Host "Using Python via: $python"
& $python generate.py
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host ''
Write-Host 'Generated files:' -ForegroundColor Cyan
Get-ChildItem -Path 'data\csv' -Filter '*.csv' | Sort-Object Name | ForEach-Object {
    $lines = (Get-Content -Path $_.FullName).Count - 1  # minus header
    Write-Host ("  {0,-24} {1,6} data rows" -f $_.Name, $lines)
}
Write-Host ''
Write-Host 'Next step: import the CSVs in data\csv\ into Power BI Desktop (see README.md).'
