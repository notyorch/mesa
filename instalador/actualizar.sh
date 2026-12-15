#!/usr/bin/env bash
# Actualiza Mesa: respalda la base, baja la imagen nueva y reinicia.
# Uso: ./actualizar.sh            (a la última versión publicada, :latest)
#      ./actualizar.sh 0.1.1      (a una versión concreta)
set -euo pipefail
cd "$(dirname "$0")"
# shellcheck source=comun.sh
. ./comun.sh
verificar_docker
[ -f "$ARCHIVO_ENV" ] || { echo "No hay .env: ejecuta primero ./instalar.sh." >&2; exit 1; }

VERSION="${1:-latest}"
case "$VERSION" in latest|[0-9]*.[0-9]*.[0-9]*) ;; *) echo "Versión no válida: $VERSION (usa latest o algo como 0.1.1)." >&2; exit 1 ;; esac

echo "1/3 Respaldando la base antes de actualizar..."
if [ -n "$(docker compose ps -q mesa 2>/dev/null)" ]; then ./respaldar.sh
else echo "  Mesa no está corriendo; se omite el respaldo."; fi

guardar MESA_VERSION "$VERSION"
echo "2/3 Bajando la imagen ghcr.io/notyorch/mesa:$VERSION ..."
docker compose pull
echo "3/3 Reiniciando..."
docker compose up -d
if esperar_salud; then echo "Listo: Mesa $VERSION está sana."; else echo "Mesa no pasó el healthcheck: revisa 'docker compose logs mesa'. Tu respaldo está en ./respaldos/." >&2; exit 1; fi
