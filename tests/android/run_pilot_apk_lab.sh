#!/usr/bin/env bash
# Celular simulado e descartável, só no CI: a versão montada como a de verdade
# instala, abre, e a loja aceita entregá-la.
#
# Usa o mesmo roteiro da versão que vai para a rua, com uma chave que nasce e
# morre aqui. A ficha (versao.json) é lida pelo código que a loja roda.
set -euo pipefail
umask 077
root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.." && pwd)"
package=br.com.tata.entregas.pilot
api="${1:?informe a API esperada}"
mapfile -t devices < <(adb devices | tr -d '\r' | awk 'NR > 1 && NF {print $1, $2}')
if [[ "${#devices[@]}" -ne 1 || ! "${devices[0]}" =~ ^emulator-[0-9]+\ device$ ]]; then
  echo APK_LAB_REQUIRES_ONE_EMULATOR
  exit 1
fi
export ANDROID_SERIAL="${devices[0]%% *}"
[[ "$(adb shell getprop ro.build.version.sdk | tr -d '\r')" == "$api" ]] || { echo APK_LAB_WRONG_API; exit 1; }
[[ -z "$(adb shell pm path "$package" | tr -d '\r')" ]] || { echo 'APK_LAB_ALREADY_INSTALLED'; exit 1; }

work="$(mktemp -d)"
installed=false
cleanup() {
  if "$installed"; then adb uninstall "$package" >/dev/null || true; fi
  rm -rf -- "$work"
}
trap cleanup EXIT
KSP="$(openssl rand -hex 24)"
export KSP KP="$KSP" KA=entregas-apk-lab
export BASE=https://entregas-piloto.invalid PLAT=https://entregas-piloto.invalid
export VERSION_CODE=1001 VERSION_NAME=1.0.0-lab1001
keytool -genkeypair -keystore "$work/lab.p12" -storetype PKCS12 -alias "$KA" -keyalg RSA -keysize 2048 \
  -validity 2 -storepass:env KSP -dname 'CN=DeliveryOS Disposable APK Lab' >/dev/null 2>&1
SIGNER_SHA256="$(keytool -exportcert -keystore "$work/lab.p12" -storetype PKCS12 -alias "$KA" -storepass:env KSP \
  2>/dev/null | sha256sum | cut -d ' ' -f 1)"
KS="$(base64 -w0 "$work/lab.p12")"
export SIGNER_SHA256 KS
bash "$root/tools/android_compilar_assinar_piloto.sh" "$work/dados/app"
unset KS KSP KP KA

# Lida com o código da loja: o que ela não entregaria, não serve.
cp "$root/src/entregas/pilot/app-release.ts" "$work/app-release.mts"
cat > "$work/conferir.mjs" <<'JS'
import { createHash } from "node:crypto";
const [module, data] = process.argv.slice(2);
const { readAppRelease } = await import(module);
const release = JSON.parse(readAppRelease(data, "versao.json")?.body.toString("utf8") ?? "null");
const apk = release && readAppRelease(data, release.apk);
if (!apk || createHash("sha256").update(apk.body).digest("hex") !== release.sha256) {
  console.error("APK_LAB_STORE_WOULD_NOT_SERVE_IT");
  process.exit(1);
}
console.log(`APK_LAB_STORE_SERVES version_code=${release.version_code} bytes=${apk.body.length}`);
JS
node --experimental-strip-types --no-warnings "$work/conferir.mjs" "$work/app-release.mts" "$work/dados"

apk="$work/dados/app/tata-entregas-$VERSION_NAME.apk"
adb install "$apk"
installed=true
adb shell pm path "$package" | grep '^package:'
startup="$(adb shell am start -W -a android.intent.action.MAIN -c android.intent.category.LAUNCHER \
  -n "$package/br.com.tata.entregas.ui.MainActivity" 2>&1 | tr -d '\r')"
printf '%s\n' "$startup"
if ! grep -Eq '^[[:space:]]*Status: ok[[:space:]]*$' <<< "$startup"; then
  echo 'APK_LAB_LAUNCH_FAILED'
  exit 1
fi
sleep 3
if [[ -z "$(adb shell pidof "$package" | tr -d '\r')" ]]; then
  adb logcat -b crash -d -v brief | tail -n 30 || true
  echo 'APK_LAB_PROCESS_NOT_RUNNING'
  exit 1
fi

{
  printf 'commit=%s\nandroid_api=%s\n' "${GITHUB_SHA:-local}" "$api"
  echo 'variant=pilot install=success cold_launch=success signing=disposable field_ready=false'
  printf 'apk_sha256=%s\n' "$(sha256sum "$apk" | cut -d ' ' -f 1)"
} | tee "$root/android-pilot-package-proof.txt"
