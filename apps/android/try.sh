#!/usr/bin/env bash
# Runs the app's tests on the phone or emulator that adb finds, against a server started here, once for each look
# that is asked for: light, dark or wide. "update" instead updates an older build to the app that the server carries. The
# pictures end up in shots/.
set -euo pipefail

here=$(cd "$(dirname "$0")" && pwd)
root=$(cd "$here/../.." && pwd)
data=$(mktemp -d)
export GROTTI_VERSION="${GROTTI_VERSION:-$(node -p "require('$root/package.json').version")}"
older=0.0.9

export JAVA_HOME="${JAVA_HOME_21_X64:-${JAVA_HOME:-}}"

(cd "$here" && ./gradlew :app:assembleDevelop)
cp "$here/app/build/outputs/apk/develop/app-develop.apk" "$data/grotti.apk"

cookie=$(ADDRESS="http://10.0.2.2:3000" node "$root/tryouts/seed.ts" "$data" | sed -n 's/^elin *//p')

DATA_DIR="$data" APK_FILE="$data/grotti.apk" PORT=3000 node "$root/apps/backend/src/server.ts" > "$data/server.log" 2>&1 &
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
  local look=$1 module=$2 result=0
  local outputs="$here/$module/build/outputs/connected_android_test_additional_output"
  shift 2
  rm -rf "$outputs"
  (cd "$here" && ./gradlew ":$module:connectedDevelopAndroidTest" \
    -Pandroid.testInstrumentationRunnerArguments.cookie="$cookie" "$@") || result=$?
  find "$outputs" -name '*.png' | while read -r picture; do
    mkdir -p "$root/shots"
    cp "$picture" "$root/shots/$(basename "$picture" .png)-android-$look.png"
  done
  return "$result"
}

look_around() {
  run "$1" app \
    -Pandroid.testInstrumentationRunnerArguments.language="$2" \
    -Pandroid.testInstrumentationRunnerArguments.night="$3"
}

for look in "${@:-light}"; do
  case "$look" in
    light) look_around light en-GB no ;;
    dark) look_around dark sv-SE yes ;;
    wide)
      adb shell wm size 2560x1600
      adb shell wm density 320
      look_around wide sv-SE no
      ;;
    update)
      adb shell wm size reset
      adb shell wm density reset
      adb shell cmd uimode night no || true
      image=ghcr.io/fiddur/grotti:sha-8e927faacd9882ee2305b0685796d2194e88794d
      docker cp "$(docker create "$image")":/app/apk/grotti.apk "$data/published.apk"
      (cd "$here" && ./gradlew :updating:assembleDevelop)
      adb uninstall io.github.fiddur.grotti.develop || true
      adb install "$data/published.apk"
      adb shell dumpsys package io.github.fiddur.grotti.develop | grep -E "versionCode|versionName"
      adb install "$here/updating/build/outputs/apk/develop/updating-develop.apk"
      adb shell am instrument -w -e cookie "'$cookie'" -e oldVersion 0.1.0 -e newVersion "$GROTTI_VERSION" \
        io.github.fiddur.grotti.updating/androidx.test.runner.AndroidJUnitRunner | tee "$data/result"
      adb shell dumpsys package io.github.fiddur.grotti.develop | grep -E "versionCode|versionName"
      grep -q "^OK (1 test)" "$data/result"
      ;;
    *) echo "There is no look called $look" >&2 && exit 1 ;;
  esac
done
