#!/usr/bin/env bash
# Funciones comunes de instalar.sh, actualizar.sh y respaldar.sh. No se ejecuta solo.
# Nunca imprime ni registra secretos; los valores viajan por el entorno, no por la línea de comandos (no salen en `ps`).

ARCHIVO_ENV=".env"

verificar_docker() {
  command -v docker >/dev/null 2>&1 || { echo "Falta Docker. Instálalo desde https://docs.docker.com/engine/install/ y vuelve a ejecutar." >&2; return 1; }
  docker info >/dev/null 2>&1 || { echo "Docker está instalado pero no responde. ¿Está corriendo, y tu usuario puede usarlo (grupo docker o sudo)?" >&2; return 1; }
  docker compose version >/dev/null 2>&1 || { echo "Falta el plugin 'docker compose' (v2). Ver https://docs.docker.com/compose/install/linux/" >&2; return 1; }
}

# valor CLAVE: imprime el valor de CLAVE en .env (vacío si no está).
valor() { grep -E "^$1=" "$ARCHIVO_ENV" 2>/dev/null | head -1 | cut -d= -f2- || true; }

# guardar CLAVE valor: reemplaza o agrega CLAVE=valor en .env, permiso 600.
guardar() {
  local tmp
  tmp="$(umask 077; mktemp "${ARCHIVO_ENV}.XXXXXX")"
  CLAVE="$1" VALOR="$2" awk '
    BEGIN { c = ENVIRON["CLAVE"]; v = ENVIRON["VALOR"]; hecho = 0 }
    index($0, c "=") == 1 { if (!hecho) { print c "=" v; hecho = 1 }; next }
    { print }
    END { if (!hecho) print c "=" v }
  ' "$ARCHIVO_ENV" > "$tmp"
  chmod 600 "$tmp"
  mv "$tmp" "$ARCHIVO_ENV"
}

# Espera hasta que el contenedor de Mesa reporte healthy (HEALTHCHECK a /salud). Devuelve 1 si no llega a tiempo.
esperar_salud() {
  local id estado i
  for i in $(seq 1 60); do
    id="$(docker compose ps -q mesa 2>/dev/null || true)"
    if [ -n "$id" ]; then
      estado="$(docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}sin-healthcheck{{end}}' "$id" 2>/dev/null || true)"
      [ "$estado" = "healthy" ] && return 0
    fi
    sleep 2
  done
  return 1
}
