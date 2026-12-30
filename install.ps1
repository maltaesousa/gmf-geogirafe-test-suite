#Requires -Version 5.1
# Installs the GeoMapFish + GeoGirafe geoportal used by the test suite, without any question.
#
# 1. Downloads install.ps1 from https://github.com/geomapfish/getting_started and runs it,
#    the answers to its questions are read from .env (the defaults of install.ps1 are used otherwise).
# 2. Configures the project: https://app.localhost:5757, BASICAUTH=True, QGIS Server with
#    data/gmf_project.qgs and gmf_project_bis.qgs, MapServer layers of setup/mapserver (only in EPSG:2056,
#    like in production),
#    demo data and GeoMapFish admin configuration from data/gmf_data.sql,
#    pgAdmin on the database at https://app.localhost:5757/pg_admin,
#    pytree with a point cloud downloaded from sitn.ne.ch (kept in .cache, 1.1 GB),
#    HTTPS certificate signed by a local CA added to the trusted root certificates of the current user
#    (Windows asks for a confirmation the first time).
#
# Usage: powershell -ExecutionPolicy Bypass -File .\install.ps1 [-Force]
#   -Force: remove an existing installation of the project first (containers and database included).

param(
  [switch]$Force
)

$ErrorActionPreference = 'Stop'
$suiteDir = $PSScriptRoot
$installUrl = 'https://raw.githubusercontent.com/geomapfish/getting_started/main/install.ps1'
$utf8NoBom = New-Object System.Text.UTF8Encoding $false

function Ok($msg) { Write-Host $msg -ForegroundColor Green }
function Nok($msg) { Write-Host $msg -ForegroundColor Red }
function Fail($msg)
{
  Nok $msg
  exit 1
}
function Assert-Native($what)
{
  if ($LASTEXITCODE -ne 0) { Fail "$what failed (exit code $LASTEXITCODE)." }
}

# Progress bar, call it at the beginning of each step
$stepCount = 8
$script:stepIndex = 0
function Step($msg)
{
  $done = [int][Math]::Floor($script:stepIndex * 40 / $stepCount)
  $percent = [int][Math]::Floor($script:stepIndex * 100 / $stepCount)
  Write-Host ""
  Write-Host "[$('#' * $done)$('-' * (40 - $done))] $percent% $msg" -ForegroundColor Cyan
  $script:stepIndex++
}

# Configuration
###############

$config = @{}
$envFile = Join-Path $suiteDir '.env'
if (Test-Path $envFile)
{
  foreach ($line in [IO.File]::ReadAllLines($envFile))
  {
    if ($line -match '^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$')
    {
      $config[$Matches[1]] = $Matches[2].Trim('"').Trim("'")
    }
  }
}

function Get-Config($name, $default = '')
{
  if ($config.ContainsKey($name) -and $config[$name] -ne '') { return $config[$name] }
  return $default
}

function Get-GitConfig($name)
{
  $value = git config --global $name 2>$null
  if ($LASTEXITCODE -ne 0) { return $null }
  return $value
}

$projname = Get-Config 'projname' 'my-super-gmf-app'
$gmf_host = Get-Config 'gmf_host' 'app.localhost'
$gmf_port = Get-Config 'gmf_port' '5757'
$autoDb = Get-Config 'autoDb' 'y'
$gitmail = Get-Config 'gitmail' (Get-GitConfig 'user.email')
$gitname = Get-Config 'gitname' (Get-GitConfig 'user.name')
if (-not $gitmail) { $gitmail = 'geoportal@localhost' }
if (-not $gitname) { $gitname = 'GeoMapFish test suite' }

# Answers to the questions of install.ps1, matched on the question text, '' => default of install.ps1
$global:GmfInstallAnswers = @(
  @{ Pattern = 'continue with this configuration'; Value = 'y' }
  @{ Pattern = 'version do you want to install'; Value = (Get-Config 'gmfver') }
  @{ Pattern = 'frontend do you want'; Value = (Get-Config 'frontend') }
  @{ Pattern = 'name of your project'; Value = $projname }
  @{ Pattern = 'coordinate system'; Value = (Get-Config 'srid' '2056') }
  @{ Pattern = 'extent do you want'; Value = (Get-Config 'extent') }
  @{ Pattern = 'email do you want to use for git'; Value = $gitmail }
  @{ Pattern = 'name do you want to use for git'; Value = $gitname }
  @{ Pattern = 'start the installation'; Value = 'y' }
  @{ Pattern = 'configure a database automatically'; Value = $autoDb }
  @{ Pattern = '^Database Host'; Value = (Get-Config 'dbhost') }
  @{ Pattern = '^Database Port'; Value = (Get-Config 'dbport') }
  @{ Pattern = '^Database Name'; Value = (Get-Config 'dbname') }
  @{ Pattern = '^Database User'; Value = (Get-Config 'dbuser') }
  @{ Pattern = '^Database Password'; Value = (Get-Config 'dbpass') }
  @{ Pattern = '^Do you want to continue\?'; Value = 'y' }
)

# Replaces Read-Host for install.ps1 (functions have precedence over cmdlets)
function global:Read-Host
{
  param([Parameter(Position = 0)][string]$Prompt)
  foreach ($answer in $global:GmfInstallAnswers)
  {
    if ($Prompt -match $answer.Pattern)
    {
      Write-Host "$Prompt`: $($answer.Value)" -ForegroundColor Cyan
      return $answer.Value
    }
  }
  throw "Unexpected question from install.ps1: $Prompt"
}

$projectDir = Join-Path $suiteDir $projname
if (Test-Path $projectDir)
{
  if (-not $Force)
  {
    Fail "The project '$projectDir' already exists, use -Force to reinstall it."
  }
  Write-Host "Removing the existing project '$projectDir'..."
  if (Test-Path (Join-Path $projectDir 'docker-compose.yaml'))
  {
    Push-Location $projectDir
    docker compose --profile setup down --remove-orphans
    Pop-Location
  }
  Remove-Item -Recurse -Force $projectDir
}

# GeoMapFish installation
#########################

Step 'Installing GeoMapFish...'
$cacheDir = Join-Path $suiteDir '.cache'
New-Item -ItemType Directory -Force $cacheDir | Out-Null
$installScript = Join-Path $cacheDir 'install.ps1'
Write-Host "Downloading $installUrl..."
Invoke-WebRequest -UseBasicParsing -Uri $installUrl -OutFile $installScript

Push-Location $suiteDir
try
{
  $ErrorActionPreference = 'Continue'
  & $installScript
  $installExitCode = $LASTEXITCODE
}
finally
{
  $ErrorActionPreference = 'Stop'
  Remove-Item Function:\Read-Host -ErrorAction SilentlyContinue
  Remove-Variable -Scope Global GmfInstallAnswers -ErrorAction SilentlyContinue
  Pop-Location
}
if (-not (Test-Path (Join-Path $projectDir '.env')) -or ($installExitCode -ge 91 -and $installExitCode -le 99))
{
  Fail "The GeoMapFish installation failed (exit code $installExitCode), see install.log."
}

# Test suite configuration
##########################

Step 'Configuring the project for the test suite...'
Set-Location $projectDir

function Set-EnvValue($file, $name, $value)
{
  $path = (Resolve-Path $file).Path
  $content = [IO.File]::ReadAllText($path)
  $content = [regex]::Replace($content, "(?m)^$name=.*$", "$name=$value")
  [IO.File]::WriteAllText($path, $content, $utf8NoBom)
}

Set-EnvValue 'env.default' 'VISIBLE_WEB_HOST' "${gmf_host}:${gmf_port}"
Set-EnvValue 'env.default' 'DOCKER_PORT' $gmf_port
Set-EnvValue 'env.default' 'BASICAUTH' 'True'

# QGIS Server project, the data source uses the PostgreSQL service sitn_internet_master
Copy-Item (Join-Path $suiteDir 'data\gmf_project.qgs') 'qgisserver\project.qgs'
# Second project, served by the same QGIS Server through the OGC server 'qgisserver_bis'
Copy-Item (Join-Path $suiteDir 'data\gmf_project_bis.qgs') 'qgisserver\project_bis.qgs'
$pgService = (Resolve-Path 'qgisserver\pg_service.conf.tmpl').Path
$content = [IO.File]::ReadAllText($pgService)
if ($content -notmatch '\[sitn_internet_master\]')
{
  $content = $content.TrimEnd() + "`n`n# Used by project.qgs`n[sitn_internet_master]`nhost=`${PGHOST}`nport=`${PGPORT}`nuser=`${PGUSER}`npassword=`${PGPASSWORD}`ndbname=`${PGDATABASE}`n"
  [IO.File]::WriteAllText($pgService, $content, $utf8NoBom)
}

# MapServer layers of the test suite (only in EPSG:2056, like in production), in the OGC server
# 'MapServer' of the admin
Copy-Item (Join-Path $suiteDir 'setup\mapserver\*.tmpl') 'mapserver'
$mapfile = (Resolve-Path 'mapserver\mapserver.map.tmpl').Path
$content = [IO.File]::ReadAllText($mapfile)
if ($content -notmatch 'INCLUDE "test_suite\.map"')
{
  $content = [regex]::Replace($content, '(?m)^([ \t]*)INCLUDE "demo\.map"[ \t]*(?=\r?$)', "`$0`n`$1INCLUDE `"test_suite.map`"")
  if ($content -notmatch 'INCLUDE "test_suite\.map"') { Fail 'INCLUDE "demo.map" not found in mapserver\mapserver.map.tmpl.' }
  [IO.File]::WriteAllText($mapfile, $content, $utf8NoBom)
}

# QGIS Server and data loading services
Copy-Item (Join-Path $suiteDir 'setup\docker-compose.override.yaml') 'docker-compose.override.yaml'
$gitignore = (Resolve-Path '.gitignore').Path
$content = [IO.File]::ReadAllText($gitignore)
$content = [regex]::Replace($content, '(?m)^/docker-compose\.override\.yaml\r?\n', '')
[IO.File]::WriteAllText($gitignore, $content, $utf8NoBom)

# Native commands write on stderr, their exit code is checked instead
$ErrorActionPreference = 'Continue'

# GeoGirafe in EPSG:2056 on the demo theme
# python3 may be the Microsoft Store alias, so verify that it really runs
$python = $null
foreach ($cmd in @('python3', 'python', 'py'))
{
  if (Get-Command $cmd -ErrorAction SilentlyContinue)
  {
    & $cmd --version *> $null
    if ($LASTEXITCODE -eq 0) { $python = $cmd; break }
  }
}
if (-not $python) { Fail 'Python not found.' }
if (Test-Path 'front\public\config.json.tmpl')
{
  & $python (Join-Path $suiteDir 'setup\configure_front.py') 'front\public\config.json.tmpl' $gmf_host
  Assert-Native 'The GeoGirafe configuration'
}
& $python (Join-Path $suiteDir 'setup\configure_headers.py') 'geoportal\vars.yaml'
Assert-Native 'The HTTP headers configuration'
& $python (Join-Path $suiteDir 'setup\configure_locale.py') 'geoportal'
Assert-Native 'The translations configuration'
& $python (Join-Path $suiteDir 'setup\configure_print.py') 'print\print-apps'
Assert-Native 'The print configuration'

# pgAdmin at /pg_admin: the project overrides the HAProxy template of the geomapfish-config image
$gmfConfigVersion = ([IO.File]::ReadAllText((Resolve-Path 'env.default').Path) |
    Select-String '(?m)^GEOMAPFISH_MAIN_MINOR_VERSION=(.*?)\s*$').Matches[0].Groups[1].Value
$gmfConfigImage = "ghcr.io/camptocamp/geomapfish-config:$gmfConfigVersion"
New-Item -ItemType Directory -Force 'haproxy' | Out-Null
$containerId = docker create $gmfConfigImage
Assert-Native "docker create $gmfConfigImage"
docker cp "${containerId}:/etc/haproxy/haproxy.cfg.tmpl" 'haproxy\haproxy.cfg.tmpl'
$cpExitCode = $LASTEXITCODE
docker rm $containerId | Out-Null
if ($cpExitCode -ne 0) { Fail "The copy of the HAProxy configuration template failed (exit code $cpExitCode)." }
& $python (Join-Path $suiteDir 'setup\configure_haproxy.py') 'haproxy\haproxy.cfg.tmpl'
Assert-Native 'The HAProxy configuration'

Step 'Generating the HTTPS certificate...'
# HTTPS certificate of the front, signed by a local CA (kept in .certs, reused by the next installations)
$certsDir = Join-Path $suiteDir '.certs'
New-Item -ItemType Directory -Force $certsDir | Out-Null
# The script is read through tr: a CRLF checkout would break sh
docker run --rm --entrypoint sh -v "${certsDir}:/certs" -v "$(Join-Path $suiteDir 'setup'):/setup:ro" `
  $gmfConfigImage -c "tr -d '\r' < /setup/generate_certs.sh | sh -s -- '$gmf_host'"
Assert-Native 'The certificate generation'

# Trust the CA for the current user, like a certificate of a public CA in production
$caCert = New-Object System.Security.Cryptography.X509Certificates.X509Certificate2 (Join-Path $certsDir 'ca.crt')
$trusted = Get-ChildItem Cert:\CurrentUser\Root, Cert:\LocalMachine\Root | Where-Object Thumbprint -eq $caCert.Thumbprint
if (-not $trusted)
{
  Write-Host "Adding the test suite CA to the trusted root certificates of the current user," -ForegroundColor Yellow
  Write-Host "accept the Windows security warning..." -ForegroundColor Yellow
  try
  {
    Import-Certificate -FilePath (Join-Path $certsDir 'ca.crt') -CertStoreLocation Cert:\CurrentUser\Root -ErrorAction Stop | Out-Null
    Ok "The CA $($caCert.Subject) is trusted."
  }
  catch
  {
    Nok "The CA is not trusted ($($_.Exception.Message)): the browsers will show a certificate warning"
    Nok "and the GeoGirafe service worker (authentication) won't work. Import $certsDir\ca.crt manually."
  }
}

git add --all
git commit --quiet -m "Configure the test suite environment"
Assert-Native 'git commit'
Ok "OK."

Step 'Preparing the point cloud of pytree...'
& $python (Join-Path $suiteDir 'setup\pytree\prepare_pointcloud.py') (Join-Path $cacheDir 'pointcloud')
Assert-Native 'The point cloud preparation'
Ok "OK."

Step 'Loading the demo data...'
docker compose run --rm prepare_data
Assert-Native 'The data loading'
Ok "OK."

Step 'Building GeoMapFish...'
& $python build
Assert-Native 'The build'
Ok "OK."

Step 'Restarting GeoMapFish...'
# Renew the anonymous volumes, otherwise the services keep the files of the previous config image
docker compose up -d --force-recreate --renew-anon-volumes --remove-orphans
Assert-Native 'docker compose up'
Ok "OK."

$url = "https://${gmf_host}:${gmf_port}/"
Step "Waiting for $url..."
$status = ''
for ($i = 0; $i -lt 90 -and $status -ne '200'; $i++)
{
  Start-Sleep -Seconds 2
  # curl resolves *.localhost to the loopback address, contrary to Windows.
  # --ipv4: Docker Desktop's wslrelay can hold ::1 on the port without forwarding TLS.
  $status = curl.exe --ipv4 --insecure --silent --output NUL --write-out '%{http_code}' "${url}themes?interface=desktop"
}
if ($status -ne '200')
{
  Fail "The application doesn't respond (HTTP status: $status), see: docker compose logs"
}

Step 'DONE!'
Write-Host "The application is at $url (user admin, password admin)"
Write-Host "pgAdmin is at ${url}pg_admin"
Write-Host "The project is in $projectDir"
Set-Location $suiteDir
