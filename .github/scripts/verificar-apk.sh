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
set -euo pipefail

apk="${1:?Falta la ruta del APK}"
identificador_esperado="${2:?Falta el identificador esperado}"
version_esperada="${3:?Falta la versión esperada}"
: "${BUILD_TOOLS:?Define BUILD_TOOLS con la carpeta de build-tools del SDK}"

fallar() {
    echo "::error::$1" >&2
    exit 1
}

aapt2="$BUILD_TOOLS/aapt2"
apksigner="$BUILD_TOOLS/apksigner"
# En Windows (pruebas locales) las herramientas tienen extensión.
[[ -x "$aapt2" ]] || aapt2="$BUILD_TOOLS/aapt2.exe"
[[ -x "$apksigner" ]] || apksigner="$BUILD_TOOLS/apksigner.bat"

[[ -f "$apk" ]] || fallar "No existe el APK: $apk"

if [[ ! "$version_esperada" =~ ^([0-9]+)\.([0-9]+)\.([0-9]+)$ ]]; then
    fallar "La versión '$version_esperada' no tiene el formato mayor.menor.parche"
fi
version_code_esperado=$(( BASH_REMATCH[1] * 1000000 + BASH_REMATCH[2] * 1000 + BASH_REMATCH[3] ))

# --- Identificador y versión ---
linea_paquete="$("$aapt2" dump badging "$apk" | tr -d '\r' | grep -m1 '^package:')" \
    || fallar "aapt2 no pudo leer el APK"
identificador="$(sed -n "s/.* name='\([^']*\)'.*/\1/p" <<< "$linea_paquete")"
version_name="$(sed -n "s/.* versionName='\([^']*\)'.*/\1/p" <<< "$linea_paquete")"
version_code="$(sed -n "s/.* versionCode='\([^']*\)'.*/\1/p" <<< "$linea_paquete")"

[[ "$identificador" == "$identificador_esperado" ]] \
    || fallar "Identificador incorrecto: '$identificador' (se esperaba '$identificador_esperado')"
[[ "$version_name" == "$version_esperada" ]] \
    || fallar "versionName incorrecto: '$version_name' (se esperaba '$version_esperada')"
[[ "$version_code" == "$version_code_esperado" ]] \
    || fallar "versionCode incorrecto: '$version_code' (se esperaba '$version_code_esperado')"

# --- Firma ---
salida_firma="$("$apksigner" verify --verbose --print-certs "$apk" 2>&1 | tr -d '\r')" \
    || fallar "El APK no está firmado o la firma no es válida"
grep -Eq 'Verified using v(2|3|3\.1|4) scheme \(APK Signature Scheme v(2|3|3\.1|4)\): true' <<< "$salida_firma" \
    || fallar "El APK no tiene una firma v2 o superior"
if grep -q 'CN=Android Debug' <<< "$salida_firma"; then
    fallar "El APK está firmado con la clave de depuración, no con el keystore de producción"
fi
certificado="$(grep -m1 'certificate SHA-256 digest:' <<< "$salida_firma" | awk '{print $NF}')"
[[ -n "$certificado" ]] || fallar "No se pudo leer la huella del certificado"

echo "version_code=$version_code"
echo "certificado_sha256=$certificado"
