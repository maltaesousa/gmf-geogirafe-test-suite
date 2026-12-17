#!/usr/bin/env bash
# Runs the Playwright tests one spec file (= one epic) after the other, and merges the reports (Linux version
# of run-tests.ps1).
#
# - Before each file, the global setup restarts qgisserver: the connection leak of the GeoMapFish QGIS Server
#   plugin exhausts its database pool after a few minutes of tests.
# - A file whose run is interrupted without report (e.g. node stopped by the system) is run again.
#
# Usage: ./run-tests.sh [spec file names, e.g. editing filters]
# Reports: playwright-report/index.html and test-results.json

set -uo pipefail

suite_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
blob_dir="$suite_dir/blob-report"
max_attempts=3
cd "$suite_dir" || exit 1

cyan=$'\e[1;36m'
red=$'\e[1;31m'
reset=$'\e[0m'

files=()
if [ $# -gt 0 ]; then
  for spec in "$@"; do
    file="tests/${spec%.spec.ts}.spec.ts"
    if [ ! -f "$file" ]; then
      echo "${red}$file not found${reset}"
      exit 1
    fi
    files+=("$file")
  done
else
  while IFS= read -r file; do files+=("$file"); done < <(find tests -maxdepth 1 -name '*.spec.ts' | sort)
fi

rm -rf "$blob_dir"
mkdir -p "$blob_dir"

interrupted=()
for file in "${files[@]}"; do
  name="$(basename "$file" .spec.ts)"
  blob="$blob_dir/$name.zip"
  for ((attempt = 1; attempt <= max_attempts; attempt++)); do
    [ -f "$blob" ] && break
    echo "${cyan}=== $name (attempt $attempt)${reset}"
    PLAYWRIGHT_BLOB_OUTPUT_FILE="$blob" npx playwright test "$file" --reporter=line,blob --output="test-results/$name"
  done
  [ -f "$blob" ] || interrupted+=("$name")
done

echo "${cyan}=== Merging the reports${reset}"
PLAYWRIGHT_JSON_OUTPUT_NAME="$suite_dir/test-results.json" npx playwright merge-reports --reporter=html,json "$blob_dir"

echo
# shellcheck disable=SC2016 # JavaScript template literals
node -e '
  const { stats } = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"));
  console.log(`Passed: ${stats.expected}  Failed: ${stats.unexpected}  Flaky: ${stats.flaky}  Skipped: ${stats.skipped}`);
' "$suite_dir/test-results.json"
if [ ${#interrupted[@]} -gt 0 ]; then
  list="${interrupted[*]}"
  echo "${red}Interrupted without report: ${list// /, }${reset}"
fi
echo "Report: npx playwright show-report"
