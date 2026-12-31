#!/usr/bin/env bash
# Celular simulado e descartável, só no CI: o aplicativo se atualiza sozinho.
#
# Três versões da variante que vai para a rua, com a mesma chave. A primeira é
# instalada à mão; as outras quem oferece é a loja — aqui, um servidor HTTPS
# desta máquina. Tem de acontecer, sem nenhum toque na tela:
#   1. sem "Permitir desta fonte": nada se instala, e fica um aviso;
#   2. com ela e o aplicativo fechado: a versão troca sozinha;
#   3. o aparelho continua o mesmo para a loja, e o aplicativo volta a abrir.
set -euo pipefail
umask 077
[[ "${GITHUB_ACTIONS:-}" == true ]] || { echo UPDATE_LAB_ONLY_IN_CI; exit 1; }
root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.." && pwd)"
package=br.com.tata.entregas.pilot
api="${1:?informe a API esperada}"
mapfile -t devices < <(adb devices | tr -d '\r' | awk 'NR > 1 && NF {print $1, $2}')
if [[ "${#devices[@]}" -ne 1 || ! "${devices[0]}" =~ ^emulator-[0-9]+\ device$ ]]; then
  echo UPDATE_LAB_REQUIRES_ONE_EMULATOR
  exit 1
fi
export ANDROID_SERIAL="${devices[0]%% *}"
[[ "$(adb shell getprop ro.build.version.sdk | tr -d '\r')" == "$api" ]] || { echo UPDATE_LAB_WRONG_API; exit 1; }
# Ler o banco do aplicativo exige root, que a imagem google_apis dá.
adb root >/dev/null
adb wait-for-device

wait_for() { # <segundos> <comando...>
  local deadline=$((SECONDS + $1)); shift
  until "$@"; do
    if ((SECONDS >= deadline)); then return 1; fi
    sleep 5
  done
}

lab_sources="$root/android/app/src/pilot"
[[ ! -e "$lab_sources" ]] || { echo UPDATE_LAB_WORKSPACE_NOT_CLEAN; exit 1; }
work="$(mktemp -d)"
store_pid=""
cleanup() {
  if [[ -n "$store_pid" ]]; then kill "$store_pid" 2>/dev/null || true; fi
  adb uninstall "$package" >/dev/null 2>&1 || true
  adb shell umount /system/etc/hosts >/dev/null 2>&1 || true
  rm -rf -- "$work" "$lab_sources"
}
trap cleanup EXIT
fail() {
  echo "$1"
  echo "--- a loja recebeu:"; grep -o '"GET [^"]*" [0-9]*' "$work/loja.log" 2>/dev/null | sort | uniq -c | tail -n 12 || true
  echo "--- instalação e tarefas:"
  adb logcat -d -v brief PackageInstaller:* PackageManager:W WM-WorkerWrapper:* AndroidRuntime:E '*:S' 2>/dev/null |
    grep -i -E "entregas|install|session|Worker result" | cut -c1-220 | tail -n 25 || true
  exit 1
}

# A variante pilot recusa 10.0.2.2 na compilação: precisa de um nome que, visto
# do celular simulado, leve a esta máquina. Quem o conhece é só ele.
store=loja.entregas.test
adb shell "printf '127.0.0.1 localhost\n10.0.2.2 $store\n' > /data/local/tmp/hosts &&
  chmod 644 /data/local/tmp/hosts && chcon u:object_r:system_file:s0 /data/local/tmp/hosts &&
  mount -o bind /data/local/tmp/hosts /system/etc/hosts"
sees_store() { adb shell ping -c 1 -W 5 "$store" 2>&1 | grep -F '(10.0.2.2)' >/dev/null; }
wait_for 60 sees_store || fail UPDATE_LAB_STORE_NAME_NOT_RESOLVED
base="https://$store:5193"
echo "UPDATE_LAB_STORE=$store"

openssl req -x509 -newkey rsa:2048 -sha256 -nodes -days 2 -keyout "$work/ca.key" -out "$work/ca.crt" \
  -subj '/CN=DeliveryOS CI Disposable CA' -addext 'basicConstraints=critical,CA:TRUE' >/dev/null 2>&1
openssl req -newkey rsa:2048 -sha256 -nodes -keyout "$work/leaf.key" -out "$work/leaf.csr" \
  -subj "/CN=$store" >/dev/null 2>&1
printf '%s\n' "subjectAltName=DNS:$store" 'extendedKeyUsage=serverAuth' 'basicConstraints=critical,CA:FALSE' \
  'keyUsage=critical,digitalSignature,keyEncipherment' > "$work/leaf.ext"
openssl x509 -req -sha256 -days 2 -in "$work/leaf.csr" -CA "$work/ca.crt" -CAkey "$work/ca.key" \
  -CAcreateserial -extfile "$work/leaf.ext" -out "$work/leaf.crt" >/dev/null 2>&1
# Só nesta cópia de trabalho o pilot confia nesta autoridade; o de verdade só
# aceita as do sistema, e `entregas_android_pilot_proof.py` confere isso.
mkdir -p "$lab_sources/res/raw" "$lab_sources/res/xml"
cp "$work/ca.crt" "$lab_sources/res/raw/entregas_lab_ca.crt"
cat > "$lab_sources/res/xml/network_security_config.xml" <<'XML'
<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
  <base-config cleartextTrafficPermitted="false">
    <trust-anchors><certificates src="@raw/entregas_lab_ca"/></trust-anchors>
  </base-config>
</network-security-config>
XML

LAB_KEY_PASS="$(openssl rand -hex 24)"
export LAB_KEY_PASS
keytool -genkeypair -keystore "$work/lab.p12" -storetype PKCS12 -alias lab -keyalg RSA -keysize 2048 -validity 2 \
  -storepass:env LAB_KEY_PASS -dname 'CN=DeliveryOS Disposable Update Lab' >/dev/null 2>&1
apksigner="$(find "${ANDROID_HOME:?}/build-tools" -name apksigner -type f | sort -V | tail -n 1)"
build() { # <versão>
  (cd "$root/android" && bash ./gradlew --no-daemon --console=plain -q :app:assemblePilot \
    "-Pentregas.baseUrl=$base" "-Pentregas.platformUrl=$base" \
    "-Pentregas.versionCode=$1" "-Pentregas.versionName=1.0.0-lab$1")
  "$(dirname -- "$apksigner")/zipalign" -P 16 -f 4 "$root"/android/app/build/outputs/apk/pilot/*.apk "$work/alinhado.apk"
  "$apksigner" sign --ks "$work/lab.p12" --ks-key-alias lab --ks-pass env:LAB_KEY_PASS \
    --out "$work/entregas-$1.apk" "$work/alinhado.apk"
  echo "UPDATE_LAB_BUILT=$1"
}
for version in 1001 1002 1003; do build "$version"; done

app_dir="$work/site/rider-mobile/app"
mkdir -p "$app_dir"
echo '<!doctype html><meta charset="utf-8"><title>bancada</title>' > "$work/site/rider-mobile/index.html"
python3 -c '
import functools, http.server, ssl, sys
work = sys.argv[1]
site = functools.partial(http.server.SimpleHTTPRequestHandler, directory=work + "/site")
server = http.server.ThreadingHTTPServer(("127.0.0.1", 5193), site)
tls = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
tls.load_cert_chain(work + "/leaf.crt", work + "/leaf.key")
server.socket = tls.wrap_socket(server.socket, server_side=True)
server.serve_forever()' "$work" 2> "$work/loja.log" &
store_pid="$!"
offer() { # <versão>
  cp "$work/entregas-$1.apk" "$app_dir/"
  python3 - "$app_dir" "$1" "$package" <<'PY'
import hashlib, json, pathlib, sys
folder, version, package = pathlib.Path(sys.argv[1]), int(sys.argv[2]), sys.argv[3]
apk = folder / f"entregas-{version}.apk"
data = apk.read_bytes()
(folder / "novo").write_text(json.dumps({
    "schema": "entregas-app@1", "package": package, "version_code": version,
    "version_name": f"1.0.0-lab{version}-pilot", "sha256": hashlib.sha256(data).hexdigest(),
    "size": len(data), "apk": apk.name, "min_sdk": 26}))
(folder / "novo").rename(folder / "versao.json")
PY
}

installed() { adb shell dumpsys package "$package" | tr -d '\r' | sed -n 's/^ *versionCode=\([0-9]*\).*/\1/p' | head -n 1; }
notice() { adb shell dumpsys notification --noredact | tr -d '\r' | grep -E "pkg=$package .*id=4203 " >/dev/null; }
app_state() { # <chave guardada pelo aplicativo>
  rm -rf "$work/db"; mkdir "$work/db"
  for part in entregas.db entregas.db-wal entregas.db-shm; do
    adb pull "/data/data/$package/databases/$part" "$work/db/" >/dev/null 2>&1 || true
  done
  python3 -c '
import sqlite3, sys
row = sqlite3.connect(sys.argv[1]).execute("SELECT value FROM device_state WHERE key = ?", (sys.argv[2],)).fetchone()
print(row[0] if row else "")' "$work/db/entregas.db" "$1" 2>/dev/null || true
}
open_app() {
  adb shell am start -W -a android.intent.action.MAIN -c android.intent.category.LAUNCHER \
    -n "$package/br.com.tata.entregas.ui.MainActivity" 2>&1 | tr -d '\r' | grep -E '^ *Status: ok *$' >/dev/null
}
close_app() { adb shell input keyevent KEYCODE_HOME; }
is_installed() { [[ "$(installed)" == "$1" ]]; }
has_identity() { [[ -n "$(app_state device_id)" ]]; }

adb logcat -c || true
adb install "$work/entregas-1001.apk" >/dev/null
adb shell pm grant "$package" android.permission.POST_NOTIFICATIONS 2>/dev/null || true
offer 1002
open_app || fail UPDATE_LAB_APP_DID_NOT_OPEN
wait_for 60 has_identity || fail UPDATE_LAB_NO_DEVICE_IDENTITY
identity="$(app_state device_id)"

# 1. Sem a permissão do Android, o aplicativo não se instala: avisa.
close_app
wait_for 480 notice || fail UPDATE_LAB_NO_NOTICE_WITHOUT_PERMISSION
is_installed 1001 || fail UPDATE_LAB_INSTALLED_WITHOUT_PERMISSION
echo UPDATE_LAB_WITHOUT_PERMISSION_ONLY_A_NOTICE

# 2. "Permitir desta fonte" ligado: com o aplicativo fechado, a troca é sozinha.
adb shell appops set "$package" REQUEST_INSTALL_PACKAGES allow
offer 1003
open_app || fail UPDATE_LAB_APP_DID_NOT_REOPEN
sleep 20
is_installed 1001 || fail UPDATE_LAB_UPDATED_WITH_THE_APP_ON_SCREEN
close_app
wait_for 600 is_installed 1003 || fail UPDATE_LAB_DID_NOT_UPDATE_BY_ITSELF
echo UPDATE_LAB_UPDATED_BY_ITSELF

# 3. Mesmo aparelho para a loja, e o aplicativo novo abre.
[[ "$(app_state device_id)" == "$identity" ]] || fail UPDATE_LAB_DEVICE_IDENTITY_CHANGED
adb shell pm list packages -i "$package" | tr -d '\r' | grep -F "installer=$package" >/dev/null || fail UPDATE_LAB_OTHER_INSTALLER
open_app || fail UPDATE_LAB_NEW_VERSION_DID_NOT_OPEN
sleep 5
[[ -n "$(adb shell pidof "$package" | tr -d '\r')" ]] || fail UPDATE_LAB_NEW_VERSION_DIED

{
  printf 'commit=%s\nandroid_api=%s\n' "${GITHUB_SHA:-local}" "$api"
  echo 'variant=pilot from=1001 to=1003 touches=0 permission=granted_by_adb device_identity=kept'
  echo 'without_permission=notice_only signing=disposable field_ready=false'
} | tee "$root/android-app-update-proof.txt"
