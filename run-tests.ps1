#Requires -Version 5.1
# Runs the Playwright tests in a few parts, and merges the reports.
# A part interrupted without report (e.g. node.exe stopped by the antivirus) is run again.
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

$files = @($Specs | Where-Object { $_ } | ForEach-Object { "tests/$($_ -replace '(\.spec\.ts)?$', '').spec.ts" })
foreach ($file in $files)
{
  if (-not (Test-Path $file)) { Write-Host "$file not found" -ForegroundColor Red; exit 1 }
}
$parts = if ($files) { 1 } else { 4 }

if (Test-Path $blobDir) { Remove-Item -Recurse -Force $blobDir }
New-Item -ItemType Directory $blobDir | Out-Null

$interrupted = @()
foreach ($part in 1..$parts)
{
  $blob = Join-Path $blobDir "$part.zip"
  for ($attempt = 1; $attempt -le $maxAttempts -and -not (Test-Path $blob); $attempt++)
  {
    Write-Host "=== Part $part/$parts (attempt $attempt)" -ForegroundColor Cyan
    $env:PLAYWRIGHT_BLOB_OUTPUT_FILE = $blob
    npx playwright test @files "--shard=$part/$parts" --reporter=line,blob "--output=test-results/$part"
  }
  if (-not (Test-Path $blob)) { $interrupted += $part }
}
Remove-Item Env:\PLAYWRIGHT_BLOB_OUTPUT_FILE

Write-Host "=== Merging the reports" -ForegroundColor Cyan
$env:PLAYWRIGHT_JSON_OUTPUT_NAME = Join-Path $suiteDir 'test-results.json'
npx playwright merge-reports --reporter=html,json $blobDir
Remove-Item Env:\PLAYWRIGHT_JSON_OUTPUT_NAME

$stats = (Get-Content -Raw -Encoding UTF8 'test-results.json' | ConvertFrom-Json).stats
Write-Host ""
Write-Host "Passed: $($stats.expected)  Failed: $($stats.unexpected)  Flaky: $($stats.flaky)  Skipped: $($stats.skipped)"
if ($interrupted) { Write-Host "Parts interrupted without report: $($interrupted -join ', ')" -ForegroundColor Red }
Write-Host "Report: npx playwright show-report"
