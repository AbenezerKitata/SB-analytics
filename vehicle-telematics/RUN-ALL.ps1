<#
.SYNOPSIS
    SunBuggy Vehicle Telematics - comprehensive generate + validate script.
.DESCRIPTION
    Run this from PowerShell with YOUR access (the agent session is currently
    blocked by the flaky auto-mode classifier). Refreshes PATH (in case this
    terminal predates the Node.js install), generates the mock data, then
    runs validate.ps1. Safe to re-run: generation is seeded (7404) and
    deterministic.
.EXAMPLE
    powershell -ExecutionPolicy Bypass -File .\RUN-ALL.ps1
#>
$ErrorActionPreference = 'Stop'
Set-Location -Path $PSScriptRoot

$machine = [System.Environment]::GetEnvironmentVariable('Path', 'Machine')
$user    = [System.Environment]::GetEnvironmentVariable('Path', 'User')
$env:Path = "$machine;$user"

Write-Host "node: $(node --version)  npm: $(npm --version)" -ForegroundColor Cyan

Write-Host ''
Write-Host 'Generating telematics data (npm run generate)...' -ForegroundColor Cyan
npm run generate
if ($LASTEXITCODE -ne 0) { throw "npm run generate failed with exit code $LASTEXITCODE" }

Write-Host ''
Write-Host 'Validating output (.\validate.ps1)...' -ForegroundColor Cyan
& .\validate.ps1
if ($LASTEXITCODE -ne 0) { throw "validation failed with exit code $LASTEXITCODE" }

Write-Host ''
Write-Host 'Done. Import the CSVs in data\csv\ into Power BI Desktop (see README.md).'
