#!/usr/bin/env bash
# Copia consistente de la base de Mesa (SQLite, VACUUM INTO dentro del contenedor, sin detener el servicio) a ./respaldos/.
# Uso: ./respaldar.sh
# Tu .env (llave maestra y secretos) NO se copia aquí: respáldalo tú, en otro lugar y por separado.
set -euo pipefail
cd "$(dirname "$0")"
# shellcheck source=comun.sh
. ./comun.sh
verificar_docker

DESTINO="respaldos/mesa-$(date +%Y%m%d-%H%M%S).db"
TMP="/datos/respaldo-$$.db"
mkdir -p respaldos
chmod 700 respaldos

# Se borra del volumen la copia temporal aunque algo falle.
trap 'docker compose exec -T mesa rm -f "$TMP" >/dev/null 2>&1 || true' EXIT
docker compose exec -T -e "TMP_RESPALDO=$TMP" mesa node -e "
const { DatabaseSync } = require('node:sqlite');
const db = new DatabaseSync(process.env.DB_PATH || '/datos/mesa.db');
db.exec(\"VACUUM INTO '\" + process.env.TMP_RESPALDO + \"'\");
db.close();
"
docker compose cp "mesa:$TMP" "$DESTINO"
chmod 600 "$DESTINO"
echo "Respaldo listo: $DESTINO ($(du -h "$DESTINO" | cut -f1))."
echo "Cópialo fuera de este servidor. La base guarda secretos cifrados con MESA_LLAVE_MAESTRA (en .env): respalda esa llave por separado."
