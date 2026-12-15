#!/usr/bin/env bash
# Instalador de Mesa (plug & connect): pregunta lo mínimo, genera los tokens, escribe .env (permiso 600) y levanta Mesa con TLS automático.
# Uso: ./instalar.sh             instalación normal (pide dominio, correo, medio de cobro y las claves de Pey)
#      ./instalar.sh --local     prueba en esta máquina: Pey simulado, https://mesa.localhost:8443 con certificado interno de Caddy. No es para producción.
# Se puede volver a ejecutar: si ya hay .env no lo pisa salvo que lo confirmes (y entonces conserva tokens y llave maestra).
set -euo pipefail
cd "$(dirname "$0")"
# shellcheck source=comun.sh
. ./comun.sh

LOCAL=0
case "${1:-}" in "") ;; --local) LOCAL=1 ;; *) echo "Uso: ./instalar.sh [--local]" >&2; exit 1 ;; esac

preguntar() { # preguntar "texto" [por_omision] -> imprime la respuesta
  local r; read -r -p "$1" r || r=""; printf '%s' "${r:-${2:-}}"
}
secreto() { # secreto CLAVE "texto": sin eco, sin historial, nunca impreso. Enter conserva el valor actual.
  local r; read -r -s -p "$2 (Enter = no cambiar): " r || r=""; echo >&2
  if [ -n "$r" ]; then guardar "$1" "$r"; echo "  $1 guardado."; else echo "  $1 sin cambios."; fi
}
aleatorio() { openssl rand -base64 "$1" | tr -d '/+=\n'; }

command -v openssl >/dev/null 2>&1 || { echo "Falta openssl (para generar los tokens)." >&2; exit 1; }
verificar_docker
echo "Instalador de Mesa. Requisitos: 1 GB de RAM, 10 GB de disco, puertos 80 y 443 abiertos y un registro DNS A hacia este servidor."

CONFIGURAR=1
if [ -f "$ARCHIVO_ENV" ]; then
  chmod 600 "$ARCHIVO_ENV"
  if [ "$LOCAL" = 1 ]; then CONFIGURAR=1
  elif [ "$(preguntar "Ya existe $ARCHIVO_ENV. ¿Reconfigurar? Se guarda una copia y se conservan tokens y llave maestra [s/N]: " n)" = "s" ]; then :
  else CONFIGURAR=0; echo "Se conserva el .env actual."; fi
  if [ "$CONFIGURAR" = 1 ]; then cp -p "$ARCHIVO_ENV" ".env.anterior-$(date +%Y%m%d-%H%M%S)"; fi
else
  (umask 077; : > "$ARCHIVO_ENV")
fi
chmod 600 "$ARCHIVO_ENV"

if [ "$CONFIGURAR" = 1 ]; then
  if [ "$LOCAL" = 1 ]; then
    DOMINIO="mesa.localhost"
    guardar MESA_DOMINIO "$DOMINIO"; guardar MESA_SITIO "$DOMINIO"; guardar MESA_CADDY_TLS "tls internal"; guardar MESA_CADDY_GLOBAL ""
    guardar MESA_BIND 127.0.0.1; guardar MESA_HTTP_PUERTO 8080; guardar MESA_HTTPS_PUERTO 8443
    guardar MESA_NODE_ENV development; guardar PEY_MODO doble; guardar PEY_MEDIO push_notification
    # Para verificar-tls dentro de la red de Docker, con la CA interna de Caddy.
    guardar MESA_TLS_DESTINO caddy; guardar MESA_TLS_PUERTO 443; guardar MESA_TLS_CA /caddy/caddy/pki/authorities/local/root.crt
    echo "Modo local: Pey SIMULADO, certificado interno de Caddy, https://$DOMINIO:8443"
  else
    echo
    DOMINIO="$(preguntar "Dominio público de Mesa (ej. mesa.ichkin.com; Enter = sin dominio, solo HTTP por IP, sin TLS): " "$(valor MESA_DOMINIO)")"
    if [ -n "$DOMINIO" ]; then
      [[ "$DOMINIO" =~ ^[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?\.[A-Za-z]{2,}$ ]] || { echo "Dominio no válido: $DOMINIO" >&2; exit 1; }
      CORREO="$(preguntar "Correo para Let's Encrypt (avisos de vencimiento) [$(valor MESA_CORREO)]: " "$(valor MESA_CORREO)")"
      [[ "$CORREO" =~ ^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$ ]] || { echo "Correo no válido." >&2; exit 1; }
      guardar MESA_DOMINIO "$DOMINIO"; guardar MESA_CORREO "$CORREO"; guardar MESA_SITIO "$DOMINIO"; guardar MESA_CADDY_GLOBAL "email $CORREO"
      guardar MESA_URL_PUBLICA "https://$DOMINIO"
    else
      echo "  Sin dominio no hay TLS ni URL https para el webhook de Pey: úsalo solo para probar."
      guardar MESA_DOMINIO ""; guardar MESA_SITIO ":80"; guardar MESA_CADDY_GLOBAL ""; guardar MESA_URL_PUBLICA ""
    fi
    guardar MESA_CADDY_TLS ""; guardar MESA_BIND 0.0.0.0; guardar MESA_HTTP_PUERTO 80; guardar MESA_HTTPS_PUERTO 443
    guardar MESA_NODE_ENV production; guardar PEY_MODO real

    echo
    echo "Cómo paga el comensal:"
    echo "  1) Enlace de pago de Pey: el comensal paga en la página de Pey (Pey puede sumar una comisión al pagador)"
    echo "  2) Solicitud de pago al celular: le llega a la app de su banco"
    echo "  3) Código QR: se escanea desde otro dispositivo"
    case "$(preguntar "Elige 1, 2 o 3 (Enter = 1): " 1)" in
      1) guardar PEY_MEDIO link; [ -n "$DOMINIO" ] || echo "  Aviso: el enlace de pago necesita la URL pública https de Mesa; sin dominio fallará. Elige 2 o configura un dominio." ;;
      2) guardar PEY_MEDIO push_notification ;;
      3) guardar PEY_MEDIO qr ;;
      *) echo "Opción no válida." >&2; exit 1 ;;
    esac

    echo
    echo "Claves de Pey (no se muestran lo que escribes ni se guardan en el historial):"
    secreto PEY_API_KEY "API key de Pey"
    secreto PEY_WEBHOOK_SECRET "Secreto del webhook de Pey (whsec_...)"
  fi
  [ -n "$(valor PANEL_TOKEN)" ] || { guardar PANEL_TOKEN "$(aleatorio 32)"; echo "  PANEL_TOKEN generado."; }
  [ -n "$(valor RESTAURANTE_TOKEN)" ] || { guardar RESTAURANTE_TOKEN "$(aleatorio 32)"; echo "  RESTAURANTE_TOKEN generado."; }
  # Llave maestra de los secretos en reposo (AES-256-GCM). Si se pierde, los secretos guardados en la base no se pueden descifrar.
  [ -n "$(valor MESA_LLAVE_MAESTRA)" ] || { guardar MESA_LLAVE_MAESTRA "$(openssl rand -base64 32 | tr -d '\n')"; echo "  MESA_LLAVE_MAESTRA generada (no se muestra)."; }
  [ -n "$(valor MESA_VERSION)" ] || guardar MESA_VERSION "$(cat VERSION 2>/dev/null || echo 0.1.0)"
fi

DOMINIO="$(valor MESA_DOMINIO)"
if [ "$LOCAL" = 0 ] && [ -n "$DOMINIO" ]; then
  IP_SERVIDOR="$(curl -fsS --max-time 5 https://api.ipify.org 2>/dev/null || true)"
  IP_DOMINIO="$(getent ahostsv4 "$DOMINIO" 2>/dev/null | awk 'NR==1{print $1}' || true)"
  if [ -z "$IP_DOMINIO" ]; then
    echo "AVISO: $DOMINIO no resuelve todavía. Crea un registro DNS A hacia ${IP_SERVIDOR:-la IP pública de este servidor}; sin él Let's Encrypt no podrá darte el certificado."
  elif [ -n "$IP_SERVIDOR" ] && [ "$IP_DOMINIO" != "$IP_SERVIDOR" ]; then
    echo "AVISO: $DOMINIO apunta a $IP_DOMINIO pero este servidor sale a internet como $IP_SERVIDOR. Corrige el registro A (o ignóralo si hay un balanceador delante)."
  else
    echo "DNS correcto: $DOMINIO → $IP_DOMINIO."
  fi
fi

echo "Levantando Mesa (la primera vez baja las imágenes)..."
docker compose up -d
echo "Esperando a que Mesa responda..."
if ! esperar_salud; then
  echo "Mesa no pasó el healthcheck en 2 minutos. Revisa: docker compose logs mesa" >&2
  exit 1
fi

if [ "$LOCAL" = 1 ]; then BASE="https://$DOMINIO:8443"
elif [ -n "$DOMINIO" ]; then BASE="https://$DOMINIO"
else BASE="http://${IP_SERVIDOR:-$(curl -fsS --max-time 5 https://api.ipify.org 2>/dev/null || echo '<ip-del-servidor>')}"; fi

cat <<EOF

Mesa está corriendo.
  Panel del mesero:      $BASE/panel
  Panel del restaurante: $BASE/restaurante
  Webhook para Pey:      $BASE/webhooks/pey   (regístralo en el portal de Pey)
  Tokens de acceso:      están en $(pwd)/$ARCHIVO_ENV (PANEL_TOKEN y RESTAURANTE_TOKEN). Léelos con: grep -E '^(PANEL|RESTAURANTE)_TOKEN=' $ARCHIVO_ENV
  Respalda aparte MESA_LLAVE_MAESTRA (en el mismo .env) y la base con ./respaldar.sh.
Opcional: verificar el certificado TLS con: docker compose --profile verificar-tls run --rm verificar-tls
EOF
[ "$LOCAL" = 0 ] && [ -z "$DOMINIO" ] && echo "AVISO: sin dominio corres sin TLS y Pey exige una URL https para el webhook."
exit 0
