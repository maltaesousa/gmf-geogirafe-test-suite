#!/usr/bin/env bash
# Installs the GeoMapFish + GeoGirafe geoportal used by the test suite, without any question (Linux version
# of install.ps1).
#
# 1. Downloads install.sh from https://github.com/geomapfish/getting_started and runs it,
#    the answers to its questions are read from .env (the defaults of install.sh are used otherwise).
# 2. Configures the project: https://app.localhost:5757, BASICAUTH=True, QGIS Server with
#    data/gmf_project.qgs and gmf_project_bis.qgs, MapServer layers of setup/mapserver (only in EPSG:2056,
#    like in production),
#    demo data and GeoMapFish admin configuration from data/gmf_data.sql,
#    pgAdmin on the database at https://app.localhost:5757/pg_admin,
#    pytree with a point cloud downloaded from sitn.ne.ch (kept in .cache, 1.1 GB),
#    HTTPS certificate signed by a local CA, added to the NSS databases of the current user (Chrome, Chromium,
#    Firefox) when certutil is installed.
#
# Requirements: those of getting_started (git, docker with compose, python3 with yaml, ss, sed, wget, user in
# the docker group), curl.
#
# Usage: ./install.sh [--force]
#   --force: remove an existing installation of the project first (containers and database included).

set -euo pipefail

suite_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
install_url='https://raw.githubusercontent.com/geomapfish/getting_started/main/install.sh'

green=$'\e[1;32m'
yellow=$'\e[1;33m'
red=$'\e[1;31m'
cyan=$'\e[1;36m'
reset=$'\e[0m'

ok() { echo "${green}$*${reset}"; }
nok() { echo "${red}$*${reset}"; }
fail() {
  nok "$*"
  exit 1
}

# Progress bar, call it at the beginning of each step
step_count=8
step_index=0
step() {
  local done=$((step_index * 40 / step_count)) bar
  bar="$(printf '%*s' "$done" '' | tr ' ' '#')$(printf '%*s' $((40 - done)) '' | tr ' ' '-')"
  echo
  echo "${cyan}[$bar] $((step_index * 100 / step_count))% $*${reset}"
  step_index=$((step_index + 1))
}

force=false
for arg in "$@"; do
  case "$arg" in
    -f | --force | -Force) force=true ;;
    -h | --help)
      sed -n '2,/^$/s/^# \{0,1\}//p' "$0"
      exit 0
      ;;
    *) fail "Unknown argument: $arg" ;;
  esac
done

# Configuration
###############

# .env is parsed, not sourced: NAME=value lines, optionally quoted
declare -A config=()
env_file="$suite_dir/.env"
if [ -f "$env_file" ]; then
  while IFS= read -r line || [ -n "$line" ]; do
    line="${line%$'\r'}"
    if [[ $line =~ ^[[:space:]]*([A-Za-z_][A-Za-z0-9_]*)[[:space:]]*=[[:space:]]*(.*[^[:space:]])?[[:space:]]*$ ]]; then
      value="${BASH_REMATCH[2]:-}"
      value="${value#\"}"
      value="${value%\"}"
      value="${value#\'}"
      value="${value%\'}"
      config["${BASH_REMATCH[1]}"]="$value"
    fi
  done < "$env_file"
fi

# get_config <name> [default]
get_config() {
  local value="${config[$1]:-}"
  if [ -n "$value" ]; then echo "$value"; else echo "${2:-}"; fi
}

projname="$(get_config projname my-super-gmf-app)"
gmf_host="$(get_config gmf_host app.localhost)"
gmf_port="$(get_config gmf_port 5757)"
gmfver="$(get_config gmfver)"
frontend="$(get_config frontend)"
srid="$(get_config srid 2056)"
extent="$(get_config extent)"
auto_db="$(get_config autoDb y)"
gitmail="$(get_config gitmail "$(git config --global user.email || true)")"
gitname="$(get_config gitname "$(git config --global user.name || true)")"
[ -n "$gitmail" ] || gitmail='geoportal@localhost'
[ -n "$gitname" ] || gitname='GeoMapFish test suite'

if [[ ! $auto_db =~ ^[YyNn]$ ]]; then fail "autoDb must be y or n in .env (got '$auto_db')."; fi
if [[ $auto_db =~ ^[Nn]$ ]]; then
  echo "${yellow}autoDb=n: the install.sh of getting_started doesn't ask the database values, it uses"
  echo "db:5432, database mydb, user www (the db* values of .env are ignored on Linux).${reset}"
fi

project_dir="$suite_dir/$projname"
if [ -e "$project_dir" ]; then
  if [ "$force" != true ]; then
    fail "The project '$project_dir' already exists, use --force to reinstall it."
  fi
  echo "Removing the existing project '$project_dir'..."
  if [ -f "$project_dir/docker-compose.yaml" ]; then
    (cd "$project_dir" && docker compose --profile setup down --remove-orphans) || true
  fi
  # The database files (postgres_data) belong to the user of the postgres container
  if ! rm -rf "$project_dir" 2> /dev/null; then
    docker run --rm -v "$suite_dir:/suite" alpine rm -rf "/suite/$projname"
  fi
fi

# GeoMapFish installation
#########################

step "Installing GeoMapFish..."
cache_dir="$suite_dir/.cache"
mkdir -p "$cache_dir"
install_script="$cache_dir/install.sh"
echo "Downloading $install_url..."
curl --fail --silent --show-error --location --output "$install_script" "$install_url"

# install.sh only asks for these values when they are not set: they are passed in the environment
# (its shebang is "bash -a"), the other answers are sent on its standard input, in the order of the questions.
# The yes/no questions read a single character (read -n 1): no line return after their answer.
answers='y' # Do you want to continue with this configuration?
if [ -n "$gmfver" ]; then export gmfver; else answers+=$'\n'; fi
if [ -n "$frontend" ]; then export frontend; else answers+=$'\n'; fi
export gitmail gitname
answers+="$projname"$'\n'"$srid"$'\n'"$extent"$'\n'
answers+='y' # Do you want to start the installation?
answers+="$auto_db"
if [[ $auto_db =~ ^[Nn]$ ]]; then answers+='y'; fi # Do you want to continue?

echo "${cyan}Project: $projname, coordinate system: $srid, version: ${gmfver:-default}," \
  "frontend: ${frontend:-default}, automatic database: $auto_db${reset}"

install_exit_code=0
(cd "$suite_dir" && bash "$install_script" <<< "$answers") || install_exit_code=$?
export -n gitmail gitname
if [ ! -f "$project_dir/.env" ] || { [ "$install_exit_code" -ge 91 ] && [ "$install_exit_code" -le 99 ]; }; then
  fail "The GeoMapFish installation failed (exit code $install_exit_code), see install.log."
fi

# Test suite configuration
##########################

step "Configuring the project for the test suite..."
cd "$project_dir"

# set_env_value <file> <name> <value>
set_env_value() {
  local value="${3//\\/\\\\}"
  value="${value//|/\\|}"
  value="${value//&/\\&}"
  sed -i "s|^$2=.*\$|$2=$value|" "$1"
}

set_env_value env.default VISIBLE_WEB_HOST "${gmf_host}:${gmf_port}"
set_env_value env.default DOCKER_PORT "$gmf_port"
set_env_value env.default BASICAUTH True

# QGIS Server project, the data source uses the PostgreSQL service sitn_internet_master
cp "$suite_dir/data/gmf_project.qgs" qgisserver/project.qgs
# Second project, served by the same QGIS Server through the OGC server 'qgisserver_bis'
cp "$suite_dir/data/gmf_project_bis.qgs" qgisserver/project_bis.qgs
if ! grep -q '^\[sitn_internet_master\]' qgisserver/pg_service.conf.tmpl; then
  cat >> qgisserver/pg_service.conf.tmpl << 'EOF'

# Used by project.qgs
[sitn_internet_master]
host=${PGHOST}
port=${PGPORT}
user=${PGUSER}
password=${PGPASSWORD}
dbname=${PGDATABASE}
EOF
fi

# MapServer layers of the test suite (only in EPSG:2056, like in production), in the OGC server
# 'MapServer' of the admin
cp "$suite_dir"/setup/mapserver/*.tmpl mapserver/
if ! grep -q 'INCLUDE "test_suite\.map"' mapserver/mapserver.map.tmpl; then
  sed -i 's/^\([ \t]*\)INCLUDE "demo\.map"[ \t]*\r\{0,1\}$/&\n\1INCLUDE "test_suite.map"/' mapserver/mapserver.map.tmpl
  grep -q 'INCLUDE "test_suite\.map"' mapserver/mapserver.map.tmpl ||
    fail 'INCLUDE "demo.map" not found in mapserver/mapserver.map.tmpl.'
fi

# QGIS Server and data loading services
cp "$suite_dir/setup/docker-compose.override.yaml" docker-compose.override.yaml
sed -i '\#^/docker-compose\.override\.yaml\r\{0,1\}$#d' .gitignore

# GeoGirafe in EPSG:2056 on the demo theme
command -v python3 > /dev/null || fail 'python3 not found.'
if [ -f front/public/config.json.tmpl ]; then
  python3 "$suite_dir/setup/configure_front.py" front/public/config.json.tmpl "$gmf_host" ||
    fail 'The GeoGirafe configuration failed.'
fi
python3 "$suite_dir/setup/configure_headers.py" geoportal/vars.yaml || fail 'The HTTP headers configuration failed.'
python3 "$suite_dir/setup/configure_locale.py" geoportal || fail 'The translations configuration failed.'
python3 "$suite_dir/setup/configure_print.py" print/print-apps || fail 'The print configuration failed.'

# pgAdmin at /pg_admin: the project overrides the HAProxy template of the geomapfish-config image
gmf_config_version="$(sed -n 's/^GEOMAPFISH_MAIN_MINOR_VERSION=\(.*[^[:space:]]\)[[:space:]]*$/\1/p' env.default)"
[ -n "$gmf_config_version" ] || fail 'GEOMAPFISH_MAIN_MINOR_VERSION not found in env.default.'
gmf_config_image="ghcr.io/camptocamp/geomapfish-config:$gmf_config_version"
mkdir -p haproxy
container_id="$(docker create "$gmf_config_image")" || fail "docker create $gmf_config_image failed."
cp_exit_code=0
docker cp "$container_id:/etc/haproxy/haproxy.cfg.tmpl" haproxy/haproxy.cfg.tmpl || cp_exit_code=$?
docker rm "$container_id" > /dev/null
[ "$cp_exit_code" -eq 0 ] || fail "The copy of the HAProxy configuration template failed (exit code $cp_exit_code)."
python3 "$suite_dir/setup/configure_haproxy.py" haproxy/haproxy.cfg.tmpl || fail 'The HAProxy configuration failed.'

step "Generating the HTTPS certificate..."
# HTTPS certificate of the front, signed by a local CA (kept in .certs, reused by the next installations)
certs_dir="$suite_dir/.certs"
mkdir -p "$certs_dir"
# Run as the current user, so the files are not owned by root
docker run --rm --user "$(id -u):$(id -g)" --entrypoint sh -v "$certs_dir:/certs" -v "$suite_dir/setup:/setup:ro" \
  "$gmf_config_image" -c "tr -d '\r' < /setup/generate_certs.sh | sh -s -- '$gmf_host'" ||
  fail 'The certificate generation failed.'
# HAProxy runs as another user in the front container
chmod 644 "$certs_dir/front.pem"

# Trust the CA for the current user, like a certificate of a public CA in production: the browsers of Linux
# use NSS databases (Chrome / Chromium: ~/.pki/nssdb, Firefox: one per profile), not the system store.
ca_name='GeoMapFish test suite local CA'
if command -v certutil > /dev/null; then
  nss_dbs=("$HOME/.pki/nssdb")
  for profile in "$HOME"/.mozilla/firefox/*/ "$HOME"/snap/firefox/common/.mozilla/firefox/*/; do
    [ -f "$profile/cert9.db" ] && nss_dbs+=("${profile%/}")
  done
  for db in "${nss_dbs[@]}"; do
    if [ ! -f "$db/cert9.db" ]; then
      mkdir -p "$db"
      certutil -d "sql:$db" -N --empty-password
    fi
    # Replace a CA of a previous installation (same name, other key)
    certutil -d "sql:$db" -D -n "$ca_name" > /dev/null 2>&1 || true
    if certutil -d "sql:$db" -A -t 'C,,' -n "$ca_name" -i "$certs_dir/ca.crt"; then
      ok "The CA is trusted in $db."
    else
      nok "The CA could not be added to $db."
    fi
  done
else
  nok "certutil not found (package libnss3-tools or nss-tools): the CA is not trusted by the browsers,"
  nok "they will show a certificate warning and the GeoGirafe service worker (authentication) won't work."
  nok "Install certutil and run install.sh again, or import $certs_dir/ca.crt in the browser."
fi
echo "To trust the CA system-wide (curl, ...), e.g. on Debian / Ubuntu:"
echo "  sudo cp '$certs_dir/ca.crt' /usr/local/share/ca-certificates/gmf-test-suite-ca.crt && sudo update-ca-certificates"

git add --all
git commit --quiet -m "Configure the test suite environment" || fail 'git commit failed.'
ok "OK."

step "Preparing the point cloud of pytree..."
python3 "$suite_dir/setup/pytree/prepare_pointcloud.py" "$cache_dir/pointcloud" || fail 'The point cloud preparation failed.'
ok "OK."

step "Loading the demo data..."
docker compose run --rm prepare_data || fail 'The data loading failed.'
ok "OK."

step "Building GeoMapFish..."
./build || fail 'The build failed.'
ok "OK."

step "Restarting GeoMapFish..."
# Renew the anonymous volumes, otherwise the services keep the files of the previous config image
docker compose up -d --force-recreate --renew-anon-volumes --remove-orphans || fail 'docker compose up failed.'
ok "OK."

url="https://${gmf_host}:${gmf_port}/"
step "Waiting for $url..."
status=''
for _ in $(seq 90); do
  sleep 2
  # curl resolves *.localhost to the loopback address
  status="$(curl --insecure --silent --output /dev/null --write-out '%{http_code}' "${url}themes?interface=desktop" || true)"
  [ "$status" = 200 ] && break
done
[ "$status" = 200 ] || fail "The application doesn't respond (HTTP status: $status), see: docker compose logs"

step "DONE!"
echo "The application is at $url (user admin, password admin)"
echo "pgAdmin is at ${url}pg_admin"
echo "The project is in $project_dir"
cd "$suite_dir"
