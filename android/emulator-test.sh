#!/usr/bin/env bash
# B59: APK'ni emulyatorda ochib ko'rish (diagnostika). Natija: android/test-out/
set -x
out=android/test-out; mkdir -p "$out"
adb logcat -c
for id in diler kuryer; do
  pkg=$(node -e "const a=require('./android/apps.json');console.log(a.apps.find(x=>x.id==='$id').packageId)")
  adb install -r "apk/barff-$id.apk"
  adb shell pm get-app-links "$pkg" || true
  adb shell am start -W -n "$pkg/.LauncherActivity"
  sleep 30
  adb shell dumpsys activity activities | grep -E "ResumedActivity|topResumedActivity" | head -5
  adb exec-out screencap -p > "$out/$id.png"
done
adb logcat -d > "$out/logcat.txt"
grep -iE "AndroidRuntime|FATAL|browserhelper|TwaLauncher|TrustedWebActivity|Digital Asset|asset|barff|customtabs" "$out/logcat.txt" | tail -150
exit 0
