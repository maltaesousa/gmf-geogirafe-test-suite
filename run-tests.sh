#!/usr/bin/env bash
# Runs the Playwright tests in a few parts, and merges the reports (Linux version of run-tests.ps1).
# A part interrupted without report (e.g. node stopped by the system) is run again.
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
for spec in "$@"; do
  file="tests/${spec%.spec.ts}.spec.ts"
  if [ ! -f "$file" ]; then
    echo "${red}$file not found${reset}"
    exit 1
  fi
  files+=("$file")
done
parts=4
[ $# -gt 0 ] && parts=1

rm -rf "$blob_dir"
mkdir -p "$blob_dir"

interrupted=()
for ((part = 1; part <= parts; part++)); do
  blob="$blob_dir/$part.zip"
  for ((attempt = 1; attempt <= max_attempts; attempt++)); do
    [ -f "$blob" ] && break
    echo "${cyan}=== Part $part/$parts (attempt $attempt)${reset}"
    PLAYWRIGHT_BLOB_OUTPUT_FILE="$blob" npx playwright test "${files[@]}" --shard="$part/$parts" --reporter=line,blob --output="test-results/$part"
  done
  [ -f "$blob" ] || interrupted+=("$part")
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
  echo "${red}Parts interrupted without report: ${list// /, }${reset}"
fi
echo "Report: npx playwright show-report"
