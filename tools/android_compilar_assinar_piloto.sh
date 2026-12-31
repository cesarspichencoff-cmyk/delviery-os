#!/usr/bin/env bash
# Monta, assina e confere uma versão do aplicativo do motoboy (variante pilot).
#
# Sai uma pasta pronta para <dados>/app/ na loja: o APK e o versao.json tirado
# dele. A chave vem de quem chama, pelo ambiente: existe num arquivo temporário
# enquanto assina, e nem ela nem a senha aparecem na tela.
#
#   KS (chave em base64)  KSP (senha do arquivo)  KA (nome da chave)  KP (senha dela)
#   BASE e PLAT  endereços HTTPS da loja e da plataforma
#   VERSION_CODE número que só sobe: o Android recusa instalar um menor
#   VERSION_NAME nome mostrado, ex.: 1.0.0-20261231-r55
set -euo pipefail
umask 077
root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
output="${1:?passe o caminho absoluto da pasta de saída}"
[[ "$output" == /* && ! -e "$output" ]] || { echo 'APK_OUTPUT_INVALID'; exit 1; }
for name in KS KSP KA KP BASE PLAT VERSION_CODE VERSION_NAME; do
  [[ -n "${!name:-}" ]] || { echo "APK_INPUT_MISSING_$name"; exit 1; }
done
# A chave que está nos celulares. Com qualquer outra, eles recusam a versão nova.
signer="${SIGNER_SHA256:-253639ebeab1a3f01bfda3a8309c4dfba33c34506ba1f2d59d1c2a27e4939460}"

work="$(mktemp -d)"
trap 'rm -rf -- "$work"' EXIT
printf '%s' "$KS" | base64 --decode > "$work/chave"
unset KS
sdk="${ANDROID_HOME:?SDK Android indisponível}"
apksigner="$(find "$sdk/build-tools" -name apksigner -type f | sort -V | tail -n 1)"
[[ -x "$apksigner" ]] || { echo 'ANDROID_APKSIGNER_NOT_FOUND'; exit 1; }
build_tools="$(dirname -- "$apksigner")"

cd "$root/android"
# O Gradle recebe apenas endereços e versão. O subprocesso do build não precisa da chave.
env -u KSP -u KA -u KP bash ./gradlew --no-daemon --console=plain :app:assemblePilot \
  "-Pentregas.baseUrl=$BASE" "-Pentregas.platformUrl=$PLAT" \
  "-Pentregas.versionCode=$VERSION_CODE" "-Pentregas.versionName=$VERSION_NAME"
shopt -s nullglob
unsigned=(app/build/outputs/apk/pilot/*.apk)
[[ "${#unsigned[@]}" -eq 1 ]] || { echo 'APK_PILOT_BUILD_OUTPUT_UNEXPECTED'; exit 1; }
"$build_tools/zipalign" -P 16 -f 4 "${unsigned[0]}" "$work/alinhado.apk"
mkdir "$work/app"
apk="$work/app/tata-entregas-$VERSION_NAME.apk"
"$apksigner" sign --ks "$work/chave" --ks-key-alias "$KA" \
  --ks-pass env:KSP --key-pass env:KP --out "$apk" "$work/alinhado.apk"
rm -f -- "$apk.idsig"
"$build_tools/zipalign" -c -P 16 4 "$apk"
python3 "$root/tools/entregas_android_pilot_proof.py" \
  --apk "$apk" --tools "$build_tools" --signer-sha256 "$signer"
mkdir -p -- "$(dirname -- "$output")"
mv -- "$work/app" "$output"
