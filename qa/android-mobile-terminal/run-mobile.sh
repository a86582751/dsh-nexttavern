#!/usr/bin/env bash
# One runner-owned product/Harness, then one non-debug x64 app in the required KVM VM.
set -Eeuo pipefail
umask 077 # Raw runner diagnostics are never public artifacts.
repo="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.." && pwd)"
work="${MOBILE_QA_WORK:?}/mobile"
sdk="${MOBILE_QA_SDK:?}"
mkdir -p "$work"
phase=INITIALIZE
fixture_pid=
mode="${1:-}"
export NEXTTAVERN_UI_PHASE="${NEXTTAVERN_UI_PHASE:-create}"
cleanup() {
  local result=$?
  trap - EXIT
  if [[ -n "$fixture_pid" ]] && kill -0 "$fixture_pid" 2>/dev/null; then
    kill "$fixture_pid"
    if wait "$fixture_pid" 2>/dev/null; then :; fi
  fi
  if ((result!=0)); then
    printf 'MOBILE_FAILED_PHASE=%s EXIT=%s\n' "$phase" "$result"
    # Preparation has only fixed public inputs, no running Host/authentication.
    if [[ "$mode" == prepare* && -f "$work/build.log" ]]; then tail -n 20 "$work/build.log"; fi
    if [[ "$mode" == prepare* && -f "$work/prepare-host.log" ]]; then tail -n 20 "$work/prepare-host.log"; fi
  fi
  exit "$result"
}
trap cleanup EXIT
export npm_config_cache="$work/npm-cache" GRADLE_USER_HOME="$work/gradle"
export ANDROID_HOME="$sdk" ANDROID_SDK_ROOT="$sdk" ANDROID_NDK_HOME="$sdk/ndk/28.2.13676358"
apk="$work/mobile-x64-release.apk"
upgrade_from_apk="$work/mobile-x64-upgrade-fixture.apk"
upgrade_from_code="${NEXTTAVERN_UPGRADE_FROM_VERSION_CODE:-}"
[[ -z "$upgrade_from_code" || "$upgrade_from_code" =~ ^[1-9][0-9]{0,8}$ ]]
probe_apk="$work/probe-x64-kvm.apk"
hierarchy_apk="$work/hierarchy.apk"
if [[ "${1:-}" == prepare || "${1:-}" == prepare-arm64 ]]; then
  abi=x64; runtime_cache=runtime-inputs-x64
  if [[ "$1" == prepare-arm64 ]]; then abi=arm64; runtime_cache=runtime-inputs; fi
  phase=PINNED_BUILD_TOOLS
  node --version
  [[ "$(node --version)" == v24.24.0 ]]
  curl -fsSL --connect-timeout 30 --max-time 300 \
    https://dl.google.com/android/repository/android-ndk-r28c-linux.zip -o "$work/ndk.zip" > "$work/build.log" 2>&1
  printf '%s  %s\n' a7b54a5de87fecd125a17d54f73c446199e72a64 "$work/ndk.zip" | sha1sum -c - >> "$work/build.log"
  mkdir -p "$sdk/ndk"
  unzip -q "$work/ndk.zip" -d "$sdk/ndk"
  mv "$sdk/ndk/android-ndk-r28c" "$ANDROID_NDK_HOME"
  rm "$work/ndk.zip"
  python3 -m venv "$work/tools"
  wheel=patchelf-0.19.1.0-py3-none-manylinux1_x86_64.manylinux_2_5_x86_64.musllinux_1_1_x86_64.whl
  curl -fsSL --connect-timeout 30 --max-time 120 \
    "https://files.pythonhosted.org/packages/e7/03/afd9bdd2ba5f96997196109f25dadbe5141bc6e70dffd85f3f84cc85d69c/$wheel" \
    -o "$work/$wheel" >> "$work/build.log" 2>&1
  printf '%s  %s\n' a8f6331ccf40c345507279f755f4a38c2cb00b9efda746fd43c17713cce0aba4 "$work/$wheel" | sha256sum -c - >> "$work/build.log"
  "$work/tools/bin/pip" install --no-index --no-deps "$work/$wheel" >> "$work/build.log" 2>&1
  export PATH="$work/tools/bin:$PATH"
  patchelf --version
  cd "$repo"
  phase=LOCKED_PUBLIC_MODULE_BUILD
  npm ci --prefix build-tools --no-audit --no-fund >> "$work/build.log" 2>&1
  npm ci --prefix integrations/auth-webserver --no-audit --no-fund >> "$work/build.log" 2>&1
  node tools/build-modules.mjs --write >> "$work/build.log" 2>&1
  # All present and future Android mirrors are owned by the build map. Reject
  # both stale tracked outputs and missing committed outputs repaired above.
  node --input-type=commonjs <<'NODE' >> "$work/build.log" 2>&1
const {execFileSync}=require('node:child_process')
const map=require('./tools/build-map.json')
const outputs=[...new Set(map.modules.filter(row=>row.source.startsWith('android/')).flatMap(row=>row.outputs))]
if(!outputs.length)throw Error('No mapped Android generated outputs')
const changes=execFileSync('git',['status','--porcelain','--untracked-files=all','--',...outputs],{encoding:'utf8'})
if(changes.trim())throw Error('Stale or uncommitted Android generated outputs:\n'+changes)
NODE
  printf 'PUBLIC_MODULE_BUILD_COMPLETE\n'
  phase=ANDROID_INTERRUPTION_AND_LIFECYCLE_REGRESSIONS
  # Reuse this job's locked dependencies and JDK before preparing the sole Host.
  # The public projected registry predates these fixtures; this Android workflow
  # owns their explicit execution, without borrowing or changing Tavern checks.
  node --test android/host/android-host.test.mts android/host/host-launch.test.mts \
    android/host/protocol-fixture.test.mts android/tools/pack-host.test.mts >> "$work/build.log" 2>&1
  bash android/mobile/tools/test-core.sh >> "$work/build.log" 2>&1
  printf 'ANDROID_PUBLICATION_RECOVERY_AND_SERVICE_REGRESSIONS_PASSED\n'
  phase=TARGET_RUNTIME_AND_ADDONS
  node android/tools/prepare-runtime.mts --abi "$abi" >> "$work/build.log" 2>&1
  node android/tools/build-flock.mts --abi "$abi" >> "$work/build.log" 2>&1
  node android/tools/build-require-builtin.mjs "$repo/android/artifacts/$runtime_cache" >> "$work/build.log" 2>&1
  printf '%s_BIONIC_RUNTIME_AND_REAL_ADDONS_BUILT\n' "${abi^^}"
  phase=PUBLIC_PRODUCT_AND_OFFICIAL_PROFILE
  node qa/android-mobile-terminal/prepare-host.mts "$repo" "$work" "$abi" >> "$work/build.log" 2>&1
  printf 'PUBLIC_PRODUCT_PROFILE_AND_PACK_COMPLETE\n'
  phase=NONDEBUG_X64_APK_BUILD
  cat > "$work/runner-build.gradle" <<'GRADLE'
gradle.beforeProject { project ->
    project.layout.buildDirectory.set(new File(System.getenv('MOBILE_QA_WORK'), 'mobile/gradle-build/' + project.name))

}
GRADLE
  if [[ "$abi" == arm64 ]]; then
    phase=NONDEBUG_ARM64_UNSIGNED_APK_BUILD
    (cd android && ./gradlew --no-daemon --init-script "$work/runner-build.gradle" :mobile:assembleArm64Release) >> "$work/build.log" 2>&1
    candidate="$work/gradle-build/mobile/outputs/apk/arm64/release/mobile-arm64-release-unsigned.apk"
    "$sdk/build-tools/36.0.0/zipalign" -c -P 16 -v 4 "$candidate" >> "$work/build.log" 2>&1
    install -m 600 -- "$candidate" "${MOBILE_QA_ARM64_UNSIGNED:?}"
    printf 'NONDEBUG_ARM64_UNSIGNED_APK_BUILT_NOT_RUNTIME_QUALIFICATION\n'
    exit 0
  fi
  (cd android && ./gradlew --no-daemon --init-script "$work/runner-build.gradle" :mobile:assembleX86DiagnosticRelease) >> "$work/build.log" 2>&1
  "$JAVA_HOME/bin/keytool" -genkeypair -noprompt -keystore "$work/preview.p12" -storetype PKCS12 \
    -storepass android -keypass android -alias preview -keyalg RSA -keysize 2048 -validity 30 \
    -dname 'CN=Ephemeral Android CI Preview,O=QA only,C=ZZ' >> "$work/build.log" 2>&1
  tools="$sdk/build-tools/36.0.0"
  "$tools/apksigner" sign --min-sdk-version 24 --v2-signing-enabled true --v3-signing-enabled true --ks "$work/preview.p12" --ks-pass pass:android --key-pass pass:android \
    --out "$apk" "$work/gradle-build/mobile/outputs/apk/x86Diagnostic/release/mobile-x86Diagnostic-release-unsigned.apk" >> "$work/build.log" 2>&1
  "$tools/apksigner" verify "$apk" >> "$work/build.log" 2>&1
  printf 'NONDEBUG_X64_PREVIEW_APK_BUILT_NOT_ARM64_QUALIFICATION\n'
  if [[ -n "$upgrade_from_code" ]]; then
    phase=X64_HISTORICAL_RC2_BUILD
    baseline_commit=92149cb7fd450104effe1fa171fa664552b63225
    baseline_src="${NEXTTAVERN_RC2_SOURCE_DIR:?}"
    baseline_node="${NEXTTAVERN_RC2_NODE_BIN:?}"
    [[ "$upgrade_from_code" == 4 && "$(git -C "$baseline_src" rev-parse HEAD)" == "$baseline_commit" ]]
    [[ "$("$baseline_node/node" --version)" == v24.22.1 ]]
    # The immutable RC2 checkout runs its own locked build and NDK. Share
    # only previously verified SDK platform/build-tools, not its code payload.
    baseline_work="$work/rc2-build"
    baseline_sdk="$baseline_work/sdk"
    mkdir -p "$baseline_sdk"
    ln -s "$sdk/platforms" "$baseline_sdk/platforms"
    ln -s "$sdk/build-tools" "$baseline_sdk/build-tools"
    # Rolling package repositories removed the original OpenSSL and
    # resolv-conf URLs. The archival mirror supplies the exact locked bytes;
    # preseed only these files, with full SHA-256 (old launcher rechecks).
    python3 - "$baseline_src" <<'PYBASE'
import hashlib, json, pathlib, subprocess, sys
from urllib.parse import urlparse
base = pathlib.Path(sys.argv[1]) / "android"
cache = base / "artifacts/runtime-inputs-x64"
cache.mkdir(parents=True, exist_ok=True)
for row in json.loads((base / "runtime-inputs.x64.lock.json").read_text()):
    if row["name"] not in ("openssl", "resolv-conf"):
        continue
    url = "https://mirror.nyist.edu.cn/termux/apt/termux-main" + row["url"].split("termux-main", 1)[1]
    target = cache / pathlib.PurePosixPath(urlparse(row["url"]).path).name
    subprocess.run(["curl", "-fsSL", "--retry", "2", "--connect-timeout", "20", "--max-time", "180", url, "-o", str(target)], check=True)
    if hashlib.sha256(target.read_bytes()).hexdigest() != row["sha256"]:
        raise RuntimeError("Historical RC2 runtime digest differs: " + row["name"])
PYBASE
    env -u NEXTTAVERN_UPGRADE_FROM_VERSION_CODE -u NEXTTAVERN_STANDARD_TOOL_QA \
      PATH="$baseline_node:$PATH" MOBILE_QA_WORK="$baseline_work" MOBILE_QA_SDK="$baseline_sdk" \
      bash "$baseline_src/qa/android-mobile-terminal/run-mobile.sh" prepare
    baseline_unsigned="$baseline_work/mobile/gradle-build/mobile/outputs/apk/x86Diagnostic/release/mobile-x86Diagnostic-release-unsigned.apk"
    "$tools/apksigner" sign --min-sdk-version 24 --v2-signing-enabled true --v3-signing-enabled true --ks "$work/preview.p12" --ks-pass pass:android --key-pass pass:android \
      --out "$upgrade_from_apk" "$baseline_unsigned" >> "$work/build.log" 2>&1
    "$tools/apksigner" verify "$upgrade_from_apk" >> "$work/build.log" 2>&1
    # Check both rebuilt Host provenance receipts, rather than trusting
    # version labels alone. Both package signatures must cover APK v2.
    node --input-type=module - "$baseline_work/mobile/packed-host/host-pack.json" "$work/packed-host/host-pack.json" <<'NODE'
import {readFileSync} from 'node:fs';
const [old,next]=process.argv.slice(2).map(path=>JSON.parse(readFileSync(path,'utf8')));
if(old.hostVersion!=='0.2.2-rc.5'||old.productVersion!=='0.3.0-rc.2'||old.abi!=='x64'
  ||next.hostVersion!=='0.4.0-rc.2'||next.productVersion!=='0.3.0-rc.3'||next.abi!=='x64')throw Error('Historical upgrade Host receipts differ');
console.log('X64_HISTORICAL_RC2_HOST_AND_PRODUCT_RECEIPTS_VERIFIED');
NODE
    phase=X64_HISTORICAL_RC2_SIGNATURE_CHECK
    # Min SDK 30 verification can select only v3 and report v2 false even
    # when v2 is present. Verify explicitly at 24 as well; do not infer
    # install compatibility from a text flag or accept an empty signer.
    for package in "$upgrade_from_apk" "$apk"; do
      "$tools/apksigner" verify "$package"
      "$tools/apksigner" verify --min-sdk-version 24 --verbose --print-certs "$package" > "$package.cert.txt"
      grep -Fxq 'Verified using v2 scheme (APK Signature Scheme v2): true' "$package.cert.txt"
    done
    signer_digest() {
      local digest
      digest="$(sed -n 's/^Signer #1 certificate SHA-256 digest: //p' "$1")"
      [[ "$digest" =~ ^[0-9a-fA-F]{64}$ ]] || return 1
      printf '%s' "${digest,,}"
    }
    old_signer="$(signer_digest "$upgrade_from_apk.cert.txt")"
    next_signer="$(signer_digest "$apk.cert.txt")"
    [[ "$old_signer" == "$next_signer" ]]
    printf 'X64_HISTORICAL_RC2_SAME_SIGNER_AND_V2_VERIFIED\n'
    phase=X64_HISTORICAL_RC2_MANIFEST_CHECK
    base_badging="$("$tools/aapt2" dump badging "$upgrade_from_apk")"
    next_badging="$("$tools/aapt2" dump badging "$apk")"
    base_header="${base_badging%%$'\n'*}"; next_header="${next_badging%%$'\n'*}"
    prefix="package: name='app.nexttavern.android.x86diagnostic' versionCode='"
    [[ "$base_header" == "$prefix$upgrade_from_code'"* && "$next_header" == "$prefix"* ]]
    next_code="${next_header#"$prefix"}"; next_code="${next_code%%\'*}"
    [[ "$next_code" == 5 ]]
    printf 'X64_HISTORICAL_RC2_ID_AND_VERSION_TRANSITION_VERIFIED\n'
    phase=X64_HISTORICAL_RC2_SESSION_FORMAT_CHECK
    node --input-type=module - "$baseline_src/development/session/src/types.ts" "$repo/development/session/src/types.ts" <<'NODE'
import {readFileSync} from 'node:fs';
// Exact RC2 and candidate NextTavern native Session providers, not the
// upstream Harness version label, determine the format written by this test.
for(const source of process.argv.slice(2)) {
  const rows=[...readFileSync(source,'utf8').matchAll(/^export const SESSION_FORMAT_VERSION = (\d+)\s*$/gm)];
  if(rows.length!==1||rows[0][1]!=='4')throw Error('Expected both pinned Android Session providers to write V4');
}
console.log('X64_HISTORICAL_RC2_AND_RC3_NATIVE_SESSION_FORMAT_V4_VERIFIED');
NODE
    phase=X64_HISTORICAL_RC2_DISTINCT_HOST_SLOT_CHECK
    base_version="$(unzip -p "$upgrade_from_apk" assets/host-version.txt)"
    next_version="$(unzip -p "$apk" assets/host-version.txt)"
    [[ "$base_version" =~ ^[a-f0-9]{64}$ && "$next_version" =~ ^[a-f0-9]{64}$ && "$base_version" != "$next_version" ]]
    printf 'X64_HISTORICAL_RC2_UPGRADE_FIXTURE_BUILT FROM=%s TO=%s DISTINCT_HOST_SLOT=true SOURCE=%s\n' "$upgrade_from_code" "$next_code" "$baseline_commit"
    rm -rf -- "$baseline_work"
  fi
  phase=SEPARATE_NONDEBUG_X64_KVM_PROBE_BUILD
  # Reuse the already prepared JNI/locked CA and preview key. This is a new
  # runner-local APK, not a frozen probe replacement or the legacy TCG variant.
  (cd android && ./gradlew --no-daemon --init-script "$work/runner-build.gradle" \
    -PnexttavernProbeAbi=x86_64 :app:assembleRelease) >> "$work/build.log" 2>&1
  "$tools/apksigner" sign --ks "$work/preview.p12" --ks-pass pass:android --key-pass pass:android \
    --out "$probe_apk" "$work/gradle-build/app/outputs/apk/release/app-release-unsigned.apk" >> "$work/build.log" 2>&1
  "$tools/apksigner" verify "$probe_apk" >> "$work/build.log" 2>&1
  printf 'SEPARATE_NONDEBUG_X64_KVM_PROBE_BUILT_DEFAULT_BUDGET_NOT_ARM64_OR_FULL_G0\n'
  phase=PUBLIC_ACCESSIBILITY_HELPER_BUILD
  bash "$repo/qa/android-mobile-terminal/build-hierarchy.sh" "$work" "$sdk" "$work/preview.p12" "$hierarchy_apk"
  printf 'SELF_TARGET_ACCESSIBILITY_SNAPSHOT_FOCUS_HELPER_BUILT\n'
  exit 0
fi
[[ "${1:-}" == exercise ]]
phase=ORDINARY_APP_INSTALL
adb="${MOBILE_QA_ADB:?}"; serial="${MOBILE_QA_SERIAL:?}"
phase=ACCESSIBILITY_HELPER_INSTALL
# Self-targeting test helper only; no instrumentation/signature/debug change to either product APK.
"$adb" -s "$serial" install --no-incremental -t "$hierarchy_apk" > "$work/hierarchy-install.log" 2>&1
phase=ORDINARY_APP_INSTALL
# Preserve installation/navigation failures too; the independent same-VM probe
# is still attempted and can never turn a failed product/UI attempt green.
ui_rc=0
ui_phase="${NEXTTAVERN_UI_PHASE:-create}"
[[ "$ui_phase" == create || "$ui_phase" == memory || "$ui_phase" == standard ]] || { echo 'UNKNOWN_UI_PHASE'; exit 2; }
first_apk="$apk"
upgrade_args=()
if [[ "$ui_phase" == create || "$ui_phase" == standard ]]; then
  [[ -z "$upgrade_from_code" ]]
  upgrade_args+=(--qa-provider-seed true)
fi
if [[ -n "$upgrade_from_code" ]]; then
  [[ "$ui_phase" == memory && -f "$upgrade_from_apk" ]]
  first_apk="$upgrade_from_apk"
  upgrade_args=(--upgrade-apk "$apk" --upgrade-from-version-code "$upgrade_from_code")
fi
if [[ "${NEXTTAVERN_STANDARD_TOOL_QA:-}" == 1 ]]; then
  [[ "$ui_phase" == memory ]]
  upgrade_args+=(--verify-standard-tools true)
fi
if "$adb" -s "$serial" install --no-incremental "$first_apk" > "$work/install.log" 2>&1; then
  phase=LOCAL_PROTOCOL_FIXTURE
  node "$repo/android/host/protocol-fixture.mts" 18765 > "$work/protocol-fixture.log" 2>&1 &
  fixture_pid=$!
  # Chat uses the official host alias. Memory correctly rejects non-loopback
  # plaintext HTTP, so its local synthetic fixture uses an explicit ADB reverse.
  # Product URL validation and Host authentication are unchanged.
  if node --input-type=module -e '
    for(let i=0;i<20;i++) {
      try {const r=await fetch("http://127.0.0.1:18765/v1/models",{signal:AbortSignal.timeout(1000)});
        if(r.status===200){console.log("LOCAL_FIXTURE_READY_HTTP_200");process.exit(0)}}catch{}
      await new Promise(resolve=>setTimeout(resolve,250));
    }
    process.exit(1)' &&
    { [[ "$ui_phase" == standard ]] ||
      { "$adb" -s "$serial" shell '{ printf "GET /v1/models HTTP/1.1\r\nHost: fixture\r\nConnection: close\r\n\r\n"; sleep 1; } | toybox nc -w 5 10.0.2.2 18765 | head -n 1' > "$work/fixture-alias-status.log" &&
        grep -q '^HTTP/1.1 200' "$work/fixture-alias-status.log"; }; } &&
    "$adb" -s "$serial" reverse tcp:18766 tcp:18765 &&
    "$adb" -s "$serial" shell '{ printf "GET /v1/models HTTP/1.1\r\nHost: fixture\r\nConnection: close\r\n\r\n"; sleep 1; } | toybox nc -w 5 127.0.0.1 18766 | head -n 1' > "$work/fixture-memory-loopback-status.log" &&
    grep -q '^HTTP/1.1 200' "$work/fixture-memory-loopback-status.log"; then
    if [[ "$ui_phase" == standard ]]; then
      printf 'EMULATOR_STANDARD_LOOPBACK_FIXTURE_HTTP_200_NOT_APP_UID_EVIDENCE\n'
    else
      printf 'EMULATOR_HOST_ALIAS_AND_MEMORY_LOOPBACK_FIXTURE_HTTP_200_NOT_APP_UID_EVIDENCE\n'
    fi
    phase=REAL_MAIN_ACTIVITY_SYNTHETIC_FLOW
    node "$repo/qa/android-mobile-terminal/ui-first-stage.mts" --adb "$adb" --serial "$serial" \
      --package app.nexttavern.android.x86diagnostic --phase "$ui_phase" --work-dir "$work/ui" --fixture-events "$work/protocol-fixture.log" \
      "${upgrade_args[@]}" || ui_rc=$?
  else
    ui_rc=1
    printf 'MOBILE_FIXTURE_READY_ALIAS_OR_MEMORY_LOOPBACK_FAILED_NOT_PASSED\n'
  fi
  # Only records generated by the fixture's closed diagnostic path; no raw
  # app logs, auth data, configured endpoint values or prompts are emitted.
  grep '^{"kind":"local-android-companion-stage",' "$work/protocol-fixture.log" || true
  if kill -0 "$fixture_pid" 2>/dev/null; then
    printf 'LOCAL_FIXTURE_PROCESS_ALIVE_AFTER_UI=true\n'
  else
    fixture_exit=0; wait "$fixture_pid" || fixture_exit=$?
    printf 'LOCAL_FIXTURE_PROCESS_ALIVE_AFTER_UI=false EXIT=%s\n' "$fixture_exit"
  fi

else
  ui_rc=1
  printf 'MOBILE_INSTALL_FAILED_NOT_PASSED\n'
fi
if ((ui_rc==0)); then printf 'ORDINARY_NONDEBUG_APP_UI_PHASE=%s PASSED_NOT_ARM64_OR_G0\n' "$ui_phase"; fi
if [[ "$ui_phase" == memory || "$ui_phase" == standard ]]; then
  printf 'INDEPENDENT_%s_UI_EXIT=%s NATIVE_PROBE=REUSED_PRIOR_UNCHANGED_INPUTS FULL_G0_ACCEPTED=false\n' "${ui_phase^^}" "$ui_rc"
  exit "$ui_rc"
fi
phase=SEPARATE_ORDINARY_APP_KVM_PROBE
probe_rc=0
# A failed UI reader can coincide with a brief transport outage. Wait once
# before the independent first install; never replay an ambiguous installation.
if timeout 15 "$adb" -s "$serial" wait-for-device > "$work/probe-install.log" 2>&1 &&
  "$adb" -s "$serial" install --no-incremental "$probe_apk" >> "$work/probe-install.log" 2>&1; then
  node "$repo/qa/android-mobile-terminal/probe-core.mts" --adb "$adb" --serial "$serial" || probe_rc=$?
else
  probe_rc=$?
  chmod 600 "$work/probe-install.log"
  printf 'PROBE_DEVICE_READY_OR_INSTALL_FAILED_NOT_PASSED EXIT=%s\n' "$probe_rc"
  node "$repo/qa/android-mobile-terminal/safe-diagnostics.mts" --file "$work/probe-install.log" \
    --source probe-install --exit "$probe_rc" || :
fi
printf 'MOBILE_UI_EXIT=%s SEPARATE_ANDROID_PUBLICATION_HTTPS_PROBE_EXIT=%s FULL_G0_ACCEPTED=false\n' "$ui_rc" "$probe_rc"
phase=INDEPENDENT_UI_AND_SCOPED_PROBE_RESULTS
if ((ui_rc!=0)); then exit "$ui_rc"; fi
exit "$probe_rc"
