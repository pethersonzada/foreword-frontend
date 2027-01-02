#!/usr/bin/env bash
# Public CI only. No permanent certificate or production sessions.
set -euo pipefail
test "${GITHUB_ACTIONS:-}" = true
mkdir -p native-upgrade-evidence
evidence="$PWD/native-upgrade-evidence"
tools="$ANDROID_HOME/build-tools/35.0.0"
baseline=9cfb1dbc064450ee1bf2e580ef4d51d849a5c781a9073a116e245724f8877db5
baseline_code=38
test "$(cat native-release/revision.txt)" = "$GITHUB_SHA"
(cd native-release; sha256sum -c SHA256SUMS)
code="$(sed -n 's/^[[:space:]]*versionCode = \([0-9][0-9]*\)$/\1/p' apps/android/app/build.gradle.kts)"
[[ "$code" =~ ^[0-9]+$ && "$code" -gt "$baseline_code" ]]
tmp="$(mktemp -d)"
pid=
cleanup() {
  if [[ -n "$pid" ]]; then
    timeout 10 adb logcat -d -s AndroidRuntime:E > "$evidence/crash.log" || true
    timeout 10 adb emu kill || true
    kill "$pid" 2>/dev/null || true
  fi
  rm -rf "$tmp"
}
trap cleanup EXIT
curl --fail --silent --show-error --max-time 60 "https://137-131-243-114.sslip.io/android-updates/apk/$baseline.apk" -o "$tmp/old.apk"
printf '%s  %s\n' "$baseline" "$tmp/old.apk" | sha256sum -c
"$tools/apksigner" verify --print-certs "$tmp/old.apk" | grep -F 'certificate SHA-256 digest: 4d19237bb263147a7d252cb0d8e64e0c28dd621d1f899e29b2315726901016a2'
keytool -genkeypair -alias fixture -keyalg RSA -keysize 2048 -validity 1 -keystore "$tmp/fixture.p12" -storetype PKCS12 -storepass test-only -keypass test-only -dname CN=Disposable-Foreword-Upgrade >/dev/null 2>&1
for n in old new; do
  src="$tmp/old.apk"
  if [[ "$n" = new ]]; then src="$PWD/native-release/ai-video-creator-unsigned.apk"; fi
  "$tools/zipalign" -p -f 4 "$src" "$tmp/$n-aligned.apk"
  "$tools/apksigner" sign --ks "$tmp/fixture.p12" --ks-key-alias fixture --ks-pass pass:test-only --key-pass pass:test-only --out "$tmp/$n-test.apk" "$tmp/$n-aligned.apk"
  "$tools/apksigner" verify "$tmp/$n-test.apk"
done
"$tools/aapt" dump badging "$tmp/old-test.apk" | grep -F "package: name='com.petherson.avc' versionCode='$baseline_code'"
"$tools/aapt" dump badging "$tmp/new-test.apk" | grep -F "package: name='com.petherson.avc' versionCode='$code'"
echo no | avdmanager create avd -n foreword-upgrade -k "system-images;android-35;google_apis;x86_64" -d pixel_2 --force
emulator -avd foreword-upgrade -no-window -no-audio -no-boot-anim -no-snapshot -gpu swiftshader_indirect -accel on -memory 2048 -cores 2 > "$evidence/emulator.log" 2>&1 &
pid=$!
timeout 180 adb wait-for-device
for i in $(seq 1 120); do
  kill -0 "$pid"
  [[ "$(timeout 5 adb shell getprop sys.boot_completed | tr -d '\r')" = 1 ]] && break
  sleep 1
done
test "$(adb shell getprop sys.boot_completed | tr -d '\r')" = 1
adb shell input keyevent 82
app=$(find native-apks -name app-debug.apk -type f)
tests=$(find native-apks -name app-debug-androidTest.apk -type f)
test -f "$app" && test -f "$tests"
adb install "$app"
adb install "$tests"
adb shell am instrument -w -e class 'com.petherson.avc.GoogleProtocolTest,com.petherson.avc.NativeUpdateTest' com.petherson.avc.nativepreview.test/androidx.test.runner.AndroidJUnitRunner | tee "$evidence/instrumentation.txt"
grep -E 'OK \([0-9]+ tests?\)' "$evidence/instrumentation.txt"
! grep -E 'FAILURES!!!|INSTRUMENTATION_FAILED' "$evidence/instrumentation.txt"
adb install "$tmp/old-test.apk"
adb shell dumpsys package com.petherson.avc > "$evidence/before.txt"
adb shell am start -W -n com.petherson.avc/.MainActivity | tee "$evidence/start-baseline.txt"
grep -F 'Status: ok' "$evidence/start-baseline.txt"
adb install -r "$tmp/new-test.apk" | tee "$evidence/upgrade.txt"
grep -Fx Success "$evidence/upgrade.txt"
adb shell dumpsys package com.petherson.avc > "$evidence/after.txt"
grep -F "versionCode=$baseline_code" "$evidence/before.txt"
grep -F "versionCode=$code" "$evidence/after.txt"
before="$(grep -m1 'firstInstallTime=' "$evidence/before.txt" | sed 's/^[[:space:]]*//')"
after="$(grep -m1 'firstInstallTime=' "$evidence/after.txt" | sed 's/^[[:space:]]*//')"
test -n "$before" && test "$before" = "$after"
adb logcat -c
adb shell am start -W -n com.petherson.avc/.MainActivity | tee "$evidence/start-new.txt"
grep -F 'Status: ok' "$evidence/start-new.txt"
sleep 5
adb shell pidof com.petherson.avc
adb logcat -d -s AndroidRuntime:E > "$evidence/assert-crash.log"
! grep -F 'Process: com.petherson.avc,' "$evidence/assert-crash.log"
printf '%s\n' "PASS: upgrade $baseline_code -> $code without uninstall, firstInstallTime preserved; disposable certificate only." | tee "$evidence/result.txt"
