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

pedir_visible() { # pedir_visible CLAVE "texto": dato NO secreto, se muestra lo que escribes
  local clave="$1" texto="$2" valor actual
  actual="$(grep -E "^${clave}=" "$ARCHIVO" | head -1 | cut -d= -f2- || true)"
  read -r -p "$texto${actual:+ [actual: $actual]} (Enter = no cambiar): " valor </dev/tty
  valor="${valor%/}"
  if [ -n "$valor" ]; then
    case "$valor" in https://*) guardar "$clave" "$valor"; echo "  $clave guardado." ;; *) echo "  $clave debe empezar con https://; sin cambios." ;; esac
  else echo "  $clave sin cambios."; fi
}

pedir_medio() { # PEY_MEDIO no es secreto: se muestra. Enter conserva el actual (vacío = pn).
  local actual valor
  actual="$(grep -E "^PEY_MEDIO=" "$ARCHIVO" | head -1 | cut -d= -f2- || true)"
  read -r -p "Medio de cobro de Pey: pn (push CoDi), link o qr [actual: ${actual:-pn}] (Enter = no cambiar): " valor </dev/tty
  valor="$(printf '%s' "$valor" | tr '[:upper:]' '[:lower:]' | tr -d ' ')"
  case "$valor" in
    "") echo "  PEY_MEDIO sin cambios." ;;
    pn|qr) guardar PEY_MEDIO "$valor"; echo "  PEY_MEDIO=$valor." ;;
    link) guardar PEY_MEDIO link; echo "  PEY_MEDIO=link. Aviso: Pey puede sumar una comisión al pagador en el enlace; necesitas MESA_URL_PUBLICA." ;;
    *) echo "  Valor no válido (usa pn, link o qr); sin cambios." ;;
  esac
}

echo "Configurando $ARCHIVO (no se muestra lo que escribes)."
pedir PEY_API_KEY "API key de Pey"
pedir PEY_WEBHOOK_SECRET "Secreto del webhook de Pey (whsec_...)"
pedir_medio
pedir_visible MESA_URL_PUBLICA "URL pública https de Mesa, sin barra final; solo la usa PEY_MEDIO=link (ej. https://mesa.ichkin.com; no es secreto)"

if ! grep -qE '^PANEL_TOKEN=.+' "$ARCHIVO"; then
  guardar PANEL_TOKEN "$(head -c 24 /dev/urandom | base64 | tr -d '/+=\n')"
  echo "  PANEL_TOKEN generado (léelo en $ARCHIVO; es la clave del panel del mesero)."
fi
# Llave maestra de los secretos en reposo (AES-256-GCM, #44): 32 bytes aleatorios en base64. Se genera una sola vez y no se muestra.
# Si se pierde o cambia, la API key del POS y la llave ML-DSA-65 de Mesa guardadas ya no se pueden descifrar (hay que capturarlas de nuevo).
if ! grep -qE '^MESA_LLAVE_MAESTRA=.+' "$ARCHIVO"; then
  guardar MESA_LLAVE_MAESTRA "$(head -c 32 /dev/urandom | base64 | tr -d '\n')"
  echo "  MESA_LLAVE_MAESTRA generada (no se muestra; respáldala junto con la base de datos)."
fi
if ! grep -qE '^PEY_MODO=.+' "$ARCHIVO"; then guardar PEY_MODO real; echo "  PEY_MODO=real."; fi

echo "Listo. $ARCHIVO está en .gitignore y no se sube al repo."
