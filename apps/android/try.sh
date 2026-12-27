#!/usr/bin/env bash
# Runs the app's tests on the phone or emulator that adb finds, against a server started here, once for each look
# that is asked for: light, dark or wide. The pictures end up in shots/.
set -euo pipefail

here=$(cd "$(dirname "$0")" && pwd)
root=$(cd "$here/../.." && pwd)
outputs="$here/app/build/outputs/connected_android_test_additional_output"
data=$(mktemp -d)

DATA_DIR="$data" PORT=3000 node "$root/apps/backend/src/server.ts" > "$data/server.log" 2>&1 &
server=$!

clean_up() {
  adb shell wm size reset || true
  adb shell wm density reset || true
  adb shell cmd uimode night auto > /dev/null || true
  kill "$server" || true
  cat "$data/server.log"
  rm -rf "$data"
}
trap clean_up EXIT

curl --silent --show-error --fail --retry 20 --retry-connrefused --retry-delay 1 http://localhost:3000/api/health

run() {
  local look=$1 language=$2 night=$3 result=0
  rm -rf "$outputs"
  (cd "$here" && ./gradlew :app:connectedDevelopAndroidTest \
    -Pandroid.testInstrumentationRunnerArguments.language="$language" \
    -Pandroid.testInstrumentationRunnerArguments.night="$night") || result=$?
  find "$outputs" -name '*.png' | while read -r picture; do
    mkdir -p "$root/shots"
    cp "$picture" "$root/shots/$(basename "$picture" .png)-android-$look.png"
  done
  return "$result"
}

export JAVA_HOME="${JAVA_HOME_21_X64:-${JAVA_HOME:-}}"

for look in "${@:-light}"; do
  case "$look" in
    light) run light en-GB no ;;
    dark) run dark sv-SE yes ;;
    wide)
      adb shell wm size 2560x1600
      adb shell wm density 320
      run wide sv-SE no
      ;;
    *) echo "There is no look called $look" >&2 && exit 1 ;;
  esac
done
