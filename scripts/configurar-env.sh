#!/usr/bin/env bash
# Pide en la terminal, sin mostrarlos, los secretos de Mesa y los guarda en .env (permiso 600).
# Uso: npm run configurar          (o: bash scripts/configurar-env.sh [ruta/.env])
# Enter en blanco conserva el valor actual. Nunca imprime ni registra los valores.
set -euo pipefail

ARCHIVO="${1:-.env}"
[ -f "$ARCHIVO" ] || { [ -f .env.example ] && cp .env.example "$ARCHIVO" || : > "$ARCHIVO"; }
chmod 600 "$ARCHIVO"

# Reemplaza o agrega CLAVE=valor sin pasar el valor por la línea de comandos (no sale en `ps`).
guardar() {
  local clave="$1" valor="$2" tmp
  tmp="$(mktemp "${ARCHIVO}.XXXXXX")"
  CLAVE="$clave" VALOR="$valor" awk '
    BEGIN { c = ENVIRON["CLAVE"]; v = ENVIRON["VALOR"]; hecho = 0 }
    index($0, c "=") == 1 { if (!hecho) { print c "=" v; hecho = 1 }; next }
    { print }
    END { if (!hecho) print c "=" v }
  ' "$ARCHIVO" > "$tmp"
  chmod 600 "$tmp"
  mv "$tmp" "$ARCHIVO"
}

pedir() { # pedir CLAVE "texto"
  local clave="$1" texto="$2" valor
  read -r -s -p "$texto (Enter = no cambiar): " valor </dev/tty
  echo >/dev/tty
  if [ -n "$valor" ]; then guardar "$clave" "$valor"; echo "  $clave guardado."; else echo "  $clave sin cambios."; fi
}

echo "Configurando $ARCHIVO (no se muestra lo que escribes)."
pedir PEY_API_KEY "API key de Pey"
pedir PEY_WEBHOOK_SECRET "Secreto del webhook de Pey (whsec_...)"

if ! grep -qE '^PANEL_TOKEN=.+' "$ARCHIVO"; then
  guardar PANEL_TOKEN "$(head -c 24 /dev/urandom | base64 | tr -d '/+=\n')"
  echo "  PANEL_TOKEN generado (léelo en $ARCHIVO; es la clave del panel del mesero)."
fi
if ! grep -qE '^PEY_MODO=.+' "$ARCHIVO"; then guardar PEY_MODO real; echo "  PEY_MODO=real."; fi

echo "Listo. $ARCHIVO está en .gitignore y no se sube al repo."
