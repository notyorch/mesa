# Cambios

Formato: una sección por versión, de la más nueva a la más vieja.

## 0.2.2 (16 de diciembre de 2026)

- El panel del restaurante ofrece "Mantener la sesión en este dispositivo" (marcada por omisión): el token se guarda en el navegador y no se pierde al cerrar la pestaña. Desmarcada, vive solo en la pestaña como antes. Salir lo borra en los dos casos.

## 0.2.1 (16 de diciembre de 2026)

- La raíz del sitio (`/`) lleva al panel del restaurante (`/restaurante`) con una redirección 302. Antes respondía 404.

## 0.2.0 (16 de diciembre de 2026)

Imagen todo en uno y sin dominio preconfigurado. Refs #5

- **Imagen `ghcr.io/notyorch/mesa` todo en uno:** Mesa y Caddy (binario oficial de `caddy:2-alpine`, fijado por digest) en un contenedor sin root. Un solo comando `docker run` con `MESA_DOMINIO` y `MESA_CORREO` da HTTPS automático; sin `MESA_DOMINIO` sirve solo HTTP en el puerto 80 y avisa que es para pruebas. Todo en un volumen `/datos`.
- **Autoconfiguración:** si faltan `PANEL_TOKEN`, `RESTAURANTE_TOKEN` o `MESA_LLAVE_MAESTRA`, los genera aleatorios y distintos, los guarda en `/datos/secretos.env` (600) y muestra los tokens una vez en el log (la llave maestra no se imprime). Las variables `-e` o `--env-file` siempre ganan. `MESA_URL_PUBLICA` se deriva de `MESA_DOMINIO`.
- **Comandos dentro de la imagen:** `mesa-tokens`, `mesa-respaldar` (VACUUM INTO a `/datos/respaldos`) y `mesa-verificar-tls`; `MESA_TLS_CADA_HORAS` repite la verificación en el mismo contenedor. HEALTHCHECK de Mesa y de Caddy. Si Mesa o Caddy mueren, el contenedor sale con error para que Docker lo reinicie.
- **Variables nuevas:** `MESA_DOMINIO`, `MESA_CORREO`, `MESA_TLS_INTERNO` (certificado interno, pruebas) y `MESA_PROXY_INTERNO=0` (apaga Caddy; lo usa el `docker-compose.yml` de la raíz).
- **Paquete instalable simplificado:** el compose de `instalador/` tiene un solo servicio con la nueva imagen; desaparecen `Caddyfile` y los perfiles `verificar-tls` y `vigilar-tls` (ahora `docker compose exec mesa mesa-verificar-tls`). El `.env` de instalaciones de 0.1.0 usa variables distintas (`MESA_SITIO`, `MESA_CADDY_*`): vuelve a ejecutar `./instalar.sh` para regenerarlo (conserva tokens y llave).
- **Sin URL preconfigurada:** los ejemplos de instalador, README, documentación y scripts usan `mesa.turestaurante.com`; ningún archivo distribuido trae un dominio propio del equipo.
- **Licencia: AGPL-3.0-only** (modelo open core). `LICENSE` con el texto oficial, `"license"` en `package.json`, etiqueta OCI `licenses` en la imagen, sección "Licencia" en el README y `CONTRIBUTING.md` con el acuerdo de contribuidor (plantilla por revisar con un abogado). Revisión de compatibilidad de terceros en `docs/terceros.md`.
- Sin cambios en el API (`docs/api.md`).

## 0.1.0 (15 de diciembre de 2026)

Primera versión instalable. Refs #5

- **Imagen Docker multi-arquitectura** (`linux/amd64` y `linux/arm64`) publicada en `ghcr.io/notyorch/mesa:<versión>` y `:latest` por el workflow `.github/workflows/release.yml` al empujar un tag `vX.Y.Z`. Etiquetas OCI de origen, versión y revisión.
- **Paquete instalable plug & connect** (`instalador/`, adjunto al release como `mesa-instalador-<versión>.tar.gz`): `instalar.sh` interactivo (dominio, correo, medio de cobro, claves de Pey sin eco, tokens y llave maestra generados), Caddy con TLS automático de Let's Encrypt, `actualizar.sh`, `respaldar.sh` y una guía en español. Modo `./instalar.sh --local` para probar con Pey simulado y certificado interno.
- **Verificación TLS opcional** (`scripts/verificar-tls.ts`, perfil `verificar-tls` del compose): cadena de confianza, nombre (SAN), fechas (aviso a menos de 15 días), TLS 1.2 como mínimo y TLS 1.3, huella del certificado servido contra el que Caddy guardó, OCSP si existe y HSTS. Modo periódico opcional (perfil `vigilar-tls`). Mesa funciona igual sin ella.
- Documentación: `docs/seguridad.md` apunta al instalador; `docs/terceros.md` suma Caddy, Let's Encrypt, Docker y las acciones del release.
- Sin cambios en el API (`docs/api.md`).

## 0.0.1 (15 de diciembre de 2026)

Integración completa del hackatón: backend con las reglas de cobro (R1 a R9), cobros CoDi con Pey (push, enlace de pago y QR) con webhook y conciliación por consulta, web móvil del comensal, panel del mesero, panel del restaurante con aviso a POS y white label, meseros y turnos, auditoría de seguridad y QA. Refs #26
