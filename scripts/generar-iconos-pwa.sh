#!/usr/bin/env bash
# Genera los iconos de la app del mesero (app/panel/iconos/) desde diseno/logo/simbolo-blanco.svg sobre el fondo Noche (#130b24).
# Usa ImageMagick (`convert`). Los PNG generados se versionan; solo hay que correrlo si cambia el logo.
set -euo pipefail
cd "$(dirname "$0")/.."
FONDO="#130b24"; SIMBOLO="diseno/logo/simbolo-blanco.svg"; SALIDA="app/panel/iconos"
mkdir -p "$SALIDA"
# icono TAM RELLENO_PORCENTAJE ARCHIVO: símbolo centrado ocupando RELLENO% del lado.
icono() { local lado=$1 pct=$2 archivo=$3; local s=$(( lado * pct / 100 ))
  convert -background none -density 600 "$SIMBOLO" -resize "${s}x${s}" -gravity center -background "$FONDO" -extent "${lado}x${lado}" -alpha remove -alpha off -depth 8 "$SALIDA/$archivo"; }
icono 192 66 icono-192.png
icono 512 66 icono-512.png
icono 512 52 icono-maskable-512.png   # zona segura de iconos maskable: círculo del 80% central
icono 180 66 apple-touch-icon.png
