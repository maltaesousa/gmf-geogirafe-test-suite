#Requires -Version 5.1
# Runs the Playwright tests one spec file (= one epic) after the other, and merges the reports.
#
# - Before each file, the global setup restarts qgisserver: the connection leak of the GeoMapFish QGIS Server
#   plugin exhausts its database pool after a few minutes of tests.
# - A file whose run is interrupted without report (e.g. node.exe stopped by the antivirus) is run again.
#
# Usage: powershell -ExecutionPolicy Bypass -File .\run-tests.ps1 [spec file names, e.g. editing filters]
# Reports: playwright-report\index.html and test-results.json

param(
  [Parameter(ValueFromRemainingArguments = $true)]
  [string[]]$Specs
)

$suiteDir = $PSScriptRoot
$blobDir = Join-Path $suiteDir 'blob-report'
$maxAttempts = 3
Set-Location $suiteDir

if ($Specs)
{
  $files = $Specs | ForEach-Object { Get-Item (Join-Path 'tests' ($_ -replace '(\.spec\.ts)?$', '.spec.ts')) }
}
else
{
  $files = Get-ChildItem 'tests\*.spec.ts' | Sort-Object Name
}

if (Test-Path $blobDir) { Remove-Item -Recurse -Force $blobDir }
New-Item -ItemType Directory $blobDir | Out-Null

$interrupted = @()
foreach ($file in $files)
{
  $name = $file.Name -replace '\.spec\.ts$', ''
  $blob = Join-Path $blobDir "$name.zip"
  for ($attempt = 1; $attempt -le $maxAttempts -and -not (Test-Path $blob); $attempt++)
  {
    Write-Host "=== $name (attempt $attempt)" -ForegroundColor Cyan
    $env:PLAYWRIGHT_BLOB_OUTPUT_FILE = $blob
    npx playwright test "tests/$($file.Name)" --reporter=line,blob --output="test-results/$name"
  }
  if (-not (Test-Path $blob)) { $interrupted += $name }
}
Remove-Item Env:\PLAYWRIGHT_BLOB_OUTPUT_FILE

Write-Host "=== Merging the reports" -ForegroundColor Cyan
$env:PLAYWRIGHT_JSON_OUTPUT_NAME = Join-Path $suiteDir 'test-results.json'
npx playwright merge-reports --reporter=html,json $blobDir
Remove-Item Env:\PLAYWRIGHT_JSON_OUTPUT_NAME

$stats = (Get-Content -Raw -Encoding UTF8 'test-results.json' | ConvertFrom-Json).stats
Write-Host ""
Write-Host "Passed: $($stats.expected)  Failed: $($stats.unexpected)  Flaky: $($stats.flaky)  Skipped: $($stats.skipped)"
if ($interrupted) { Write-Host "Interrupted without report: $($interrupted -join ', ')" -ForegroundColor Red }
Write-Host "Report: npx playwright show-report"
