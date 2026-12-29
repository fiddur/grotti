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

export ADDRESS="http://10.0.2.2:3000" BYGGVIR="http://localhost:3001"
people=$(node "$root/tryouts/seed.ts" "$data")
cookie=$(sed -n 's/^elin *//p' <<< "$people")
olle=$(sed -n 's/^olle *//p' <<< "$people")
gun=$(sed -n 's/^gun *//p' <<< "$people")

DATA_DIR="$data" APK_FILE="$data/grotti.apk" APK_ID=io.github.fiddur.grotti.develop PORT=3000 node "$root/tryouts/with-made-up-ica.ts" > "$data/server.log" 2>&1 &
server=$!
node "$root/tryouts/made-up-byggvir.ts" &
byggvir=$!

clean_up() {
  adb shell wm size reset || true
  adb shell wm density reset || true
  adb shell cmd uimode night auto > /dev/null || true
  kill "$server" "$byggvir" || true
  cat "$data/server.log"
  rm -rf "$data"
}
trap clean_up EXIT

curl --silent --show-error --fail --retry 20 --retry-connrefused --retry-delay 1 http://localhost:3000/api/health

what_failed() {
  find "$1" -name 'TEST-*.xml' -exec grep --no-filename -B 1 -A 12 '<failure' {} + || true
}

run() {
  local look=$1 module=$2 result=0
  local outputs="$here/$module/build/outputs/connected_android_test_additional_output"
  shift 2
  rm -rf "$outputs"
  (cd "$here" && ./gradlew ":$module:connectedDevelopAndroidTest" \
    -Pandroid.testInstrumentationRunnerArguments.cookie="$cookie" \
    -Pandroid.testInstrumentationRunnerArguments.olle="$olle" \
    -Pandroid.testInstrumentationRunnerArguments.gun="$gun" "$@") || result=$?
  find "$outputs" -name '*.png' | while read -r picture; do
    mkdir -p "$root/shots"
    cp "$picture" "$root/shots/$(basename "$picture" .png)-android-$look.png"
  done
  if [ "$result" != 0 ]; then
    what_failed "$here/$module/build/outputs/androidTest-results"
    adb logcat -d | grep -E 'io\.github\.fiddur\.grotti|AndroidRuntime' | tail -n 200 || true
  fi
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
    dark) look_around dark en-GB yes ;;
    wide)
      adb shell wm size 2560x1600
      adb shell wm density 320
      look_around wide en-GB yes
      ;;
    update)
      adb shell wm size reset
      adb shell wm density reset
      adb shell cmd uimode night no || true
      run light updating -PgrottiVersion="$older" \
        -Pandroid.testInstrumentationRunnerArguments.oldVersion="$older" \
        -Pandroid.testInstrumentationRunnerArguments.newVersion="$GROTTI_VERSION"
      ;;
    *) echo "There is no look called $look" >&2 && exit 1 ;;
  esac
done
