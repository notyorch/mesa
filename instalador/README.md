# Instalar Mesa con Docker

Paquete para tener Mesa funcionando en un servidor propio con HTTPS automático. Desde la 0.2.0 la imagen `ghcr.io/notyorch/mesa` es todo en uno (Mesa y Caddy en el mismo contenedor); este paquete es el mismo contenedor con `docker compose` y un asistente que pregunta lo necesario. Si prefieres un solo comando, usa el `docker run` de la sección "Instalar en un minuto" del [README](../README.md).

## Requisitos

- Un servidor Linux (x86_64 o ARM64, por ejemplo EC2 t4g o Lightsail) con **1 GB de RAM y 10 GB de disco** como mínimo.
- [Docker](https://docs.docker.com/engine/install/) con el plugin `docker compose` v2, y que tu usuario pueda usarlo.
- Puertos **80 y 443 abiertos** hacia internet (Let's Encrypt usa el 80 o el 443 para comprobar el dominio).
- Un dominio con un registro **DNS A** hacia la IP pública del servidor (por ejemplo `mesa.turestaurante.com`). Sin dominio Mesa corre por HTTP, sin TLS: solo sirve para probar.
- Tu API key y el secreto de webhook de Pey (`whsec_...`).

## Instalación en 3 comandos

```bash
curl -fLO https://github.com/notyorch/mesa/releases/download/v0.2.0/mesa-instalador-0.2.0.tar.gz
tar xzf mesa-instalador-0.2.0.tar.gz
cd mesa-instalador-0.2.0 && ./instalar.sh
```

El instalador pregunta el dominio, el correo para Let's Encrypt, cómo paga el comensal (1 = enlace de pago de Pey, 2 = solicitud al celular, 3 = QR) y las claves de Pey (sin mostrar lo que escribes). Genera `PANEL_TOKEN`, `RESTAURANTE_TOKEN` y `MESA_LLAVE_MAESTRA`, escribe `.env` con permiso 600, comprueba que el dominio apunte al servidor, levanta todo y espera a que Mesa esté sana. Al final imprime las URLs de `/panel` y `/restaurante` y la URL del webhook (`https://<dominio>/webhooks/pey`), que debes registrar en el portal de Pey.

Los tokens no se imprimen: están en `.env` (`grep -E '^(PANEL|RESTAURANTE)_TOKEN=' .env`). El `.env` lleva también la **llave maestra**: respáldala por separado; sin ella no se pueden descifrar los secretos guardados en la base.

Puedes volver a ejecutar `./instalar.sh`. Si ya existe `.env`, no lo toca salvo que lo confirmes; entonces guarda una copia (`.env.anterior-<fecha>`) y conserva los tokens y la llave maestra.

**Probar sin dominio ni Pey:** `./instalar.sh --local` usa Pey simulado y un certificado interno de Caddy en `https://mesa.localhost:8443` (solo en tu máquina). No es para producción: tu navegador no confiará en el certificado.

## Actualizar

```bash
./actualizar.sh            # a la última versión (:latest)
./actualizar.sh 0.2.1      # a una versión concreta
```

Hace un respaldo de la base, baja la imagen nueva, reinicia y espera a que Mesa esté sana. Si algo falla, el respaldo queda en `respaldos/`.

## Respaldar

```bash
./respaldar.sh
```

Crea `respaldos/mesa-<fecha>.db`, una copia consistente de la base SQLite hecha con `VACUUM INTO` dentro del contenedor, sin detener Mesa. Cópiala fuera del servidor (S3 cifrado, snapshot de EBS). Programarlo cada día con cron:

```cron
0 4 * * * cd /ruta/a/mesa-instalador-0.2.0 && ./respaldar.sh >> respaldos/respaldar.log 2>&1
```

Para restaurar: `docker compose down`, copia el respaldo al volumen como `mesa.db` (con un contenedor temporal que monte `mesa_mesa-datos`) y `docker compose up -d`. Prueba una restauración antes de depender de ella. El `.env` (con la llave maestra) debe ser el mismo.

## Verificar el certificado TLS (opcional)

Mesa funciona igual sin esto. Con el servidor ya en línea:

```bash
docker compose exec mesa mesa-verificar-tls
```

Revisa el certificado que sirve Caddy: la cadena completa contra las raíces de confianza, que el nombre coincida (SAN), las fechas (aviso si vence en menos de 15 días), TLS 1.2 como mínimo y que se negocie TLS 1.3, que el certificado servido tenga la misma huella SHA-256 que el que Caddy guardó en su volumen (si no coincide, algo en el camino está cambiando el certificado), OCSP si hay respuesta (opcional) y la cabecera HSTS. Termina con código distinto de 0 si algo falla; los avisos no fallan.

Para repetirlo cada 12 horas dentro del mismo contenedor, agrega `MESA_TLS_CADA_HORAS=12` al `.env` y ejecuta `docker compose up -d`; el resultado queda en `docker compose logs mesa`.

Notas: usa las raíces de confianza incluidas en Node, no las del sistema. La prueba se conecta a Caddy dentro del contenedor (`127.0.0.1`); para probar la ruta pública completa, pon `MESA_TLS_DESTINO=<tu dominio>` en `.env`.

## Desinstalar

```bash
docker compose down            # detiene y quita los contenedores; conserva la base y los certificados
docker compose down -v         # además BORRA la base y los certificados (haz antes ./respaldar.sh)
```

Después puedes borrar esta carpeta (incluye `.env` y `respaldos/`; guarda lo que necesites).

## Qué hay en la carpeta

| Archivo | Para qué |
|---|---|
| `docker-compose.yml` | Un solo servicio: la imagen `ghcr.io/notyorch/mesa` (Mesa y Caddy) |
| `instalar.sh`, `actualizar.sh`, `respaldar.sh`, `comun.sh` | Instalación, actualización y respaldo |
| `.env` | Configuración y secretos (lo crea `instalar.sh`; permiso 600; nunca lo subas a un repositorio) |

Seguridad: el puerto 3000 de Mesa no se publica; Mesa escucha en `127.0.0.1` dentro del contenedor y solo Caddy llega a él. Mesa corre sin root, con sistema de archivos de solo lectura y sin más capacidad que enlazar los puertos 80 y 443. Más en [`docs/seguridad.md`](../docs/seguridad.md) del repositorio.

El comando `docker compose` debe ejecutarse dentro de esta carpeta (ahí está el `.env`).
