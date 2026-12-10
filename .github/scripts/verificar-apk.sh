#!/usr/bin/env bash
# Verifica un APK de release antes de entregarlo (usado por .github/workflows/compilar-android.yml).
#
# Uso: verificar-apk.sh <apk> <identificador> <version>
#   BUILD_TOOLS: carpeta de build-tools del SDK de Android (aapt2 y apksigner).
#
# Comprueba:
#   - identificador (package) y versionName iguales a los esperados;
#   - versionCode = mayor*1000000 + menor*1000 + parche (la misma fórmula que usa Tauri);
#   - firma válida (esquema v2 o superior) y que no sea la clave de depuración de Android.
# Si todo está bien, escribe en stdout líneas clave=valor (version_code, certificado_sha256).
#
# La salida de aapt2 y apksigner se guarda completa en una variable y se analiza después, sin
# tuberías hacia comandos que terminan antes de leerlo todo (como `grep -m1`). Con `pipefail`, el
# SIGPIPE/EPIPE que reciben los escritores de esas tuberías hacía fallar la verificación aunque el
# APK fuera válido (`tr: write error: Broken pipe` en GitHub Actions, donde SIGPIPE está ignorado).
set -euo pipefail

apk="${1:?Falta la ruta del APK}"
identificador_esperado="${2:?Falta el identificador esperado}"
version_esperada="${3:?Falta la versión esperada}"
: "${BUILD_TOOLS:?Define BUILD_TOOLS con la carpeta de build-tools del SDK}"

fallar() {
    echo "::error::$1" >&2
    exit 1
}

# Herramientas del SDK (build-tools). En Windows, para pruebas locales, tienen extensión.
aapt2="$BUILD_TOOLS/aapt2"
apksigner="$BUILD_TOOLS/apksigner"
[[ -x "$aapt2" ]] || aapt2="$BUILD_TOOLS/aapt2.exe"
[[ -x "$apksigner" ]] || apksigner="$BUILD_TOOLS/apksigner.bat"
[[ -f "$aapt2" ]] || fallar "No se encontró aapt2 en $BUILD_TOOLS"
[[ -f "$apksigner" ]] || fallar "No se encontró apksigner en $BUILD_TOOLS"

[[ -f "$apk" ]] || fallar "No existe el APK: $apk"

if [[ ! "$version_esperada" =~ ^([0-9]+)\.([0-9]+)\.([0-9]+)$ ]]; then
    fallar "La versión '$version_esperada' no tiene el formato mayor.menor.parche"
fi
version_code_esperado=$(( BASH_REMATCH[1] * 1000000 + BASH_REMATCH[2] * 1000 + BASH_REMATCH[3] ))

# --- Identificador y versión ---
if ! salida_aapt2="$("$aapt2" dump badging "$apk" 2>&1)"; then
    echo "$salida_aapt2" >&2
    fallar "aapt2 no pudo leer el APK ($aapt2)"
fi
salida_aapt2="${salida_aapt2//$'\r'/}"

linea_paquete=""
while IFS= read -r linea; do
    if [[ "$linea" == package:* ]]; then
        linea_paquete="$linea"
        break
    fi
done <<< "$salida_aapt2"
[[ -n "$linea_paquete" ]] || fallar "aapt2 no devolvió la línea 'package:' del APK"

# Atributos de la línea package: name='...' versionCode='...' versionName='...'
leer_atributo() {
    local patron=" $1='([^']*)'"
    [[ "$linea_paquete" =~ $patron ]] && echo "${BASH_REMATCH[1]}"
    return 0
}
identificador="$(leer_atributo name)"
version_name="$(leer_atributo versionName)"
version_code="$(leer_atributo versionCode)"

[[ "$identificador" == "$identificador_esperado" ]] \
    || fallar "Identificador incorrecto: '$identificador' (se esperaba '$identificador_esperado')"
[[ "$version_name" == "$version_esperada" ]] \
    || fallar "versionName incorrecto: '$version_name' (se esperaba '$version_esperada')"
[[ "$version_code" == "$version_code_esperado" ]] \
    || fallar "versionCode incorrecto: '$version_code' (se esperaba '$version_code_esperado')"

# --- Firma de producción ---
if ! salida_firma="$("$apksigner" verify --verbose --print-certs "$apk" 2>&1)"; then
    echo "$salida_firma" >&2
    fallar "El APK no está firmado o la firma no es válida"
fi
salida_firma="${salida_firma//$'\r'/}"

patron_v2='Verified using v(2|3|3\.1|4) scheme \(APK Signature Scheme v(2|3|3\.1|4)\): true'
[[ "$salida_firma" =~ $patron_v2 ]] || fallar "El APK no tiene una firma v2 o superior"
[[ "$salida_firma" != *"CN=Android Debug"* ]] \
    || fallar "El APK está firmado con la clave de depuración, no con el keystore de producción"

patron_certificado='certificate SHA-256 digest: ([0-9a-f]{64})'
[[ "$salida_firma" =~ $patron_certificado ]] || fallar "No se pudo leer la huella del certificado"
certificado="${BASH_REMATCH[1]}"

echo "version_code=$version_code"
echo "certificado_sha256=$certificado"
