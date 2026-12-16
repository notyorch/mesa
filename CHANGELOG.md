# Cambios

Formato: una sección por versión, de la más nueva a la más vieja.

## 0.3.0 (16 de diciembre de 2026)

Gráficas y estimación de platillos, archivo de platillos usados y casilla Activo. Refs #36

- **Gráficas en "Platillos más pedidos":** pedidos por día del periodo elegido (los 5 primeros juntos; al tocar un platillo, su serie), con tabla alternativa y descripción para el lector de pantalla. SVG propio, sin dependencias.
- **Estimación de los próximos 7 días por platillo** (`GET /api/restaurante/platillos/:id/estimacion`, v1.20): promedio por día de la semana de los últimos 28 días completos, con banda de ± una desviación estándar. Se rotula "Estimación", se dibuja punteada y no se muestra con menos de 7 días con pedidos o 10 pedidos ("Aún no hay suficientes pedidos para estimar (llevas X de Y)"). No es IA. La pestaña se actualiza sola cada 30 segundos.
- **Borrar platillo:** causa de "se quedan ahí": un platillo ya usado en mesas solo se desactivaba (seguía en la hoja con la casilla vacía). Ahora, si nunca se usó se borra; si ya se usó se **archiva** (columna `menu.archivado_en`, migración v13), con botón "Archivar", segundo toque y aviso claro. Sección plegable "Archivados (N)" con "Restaurar". Los archivados no salen en el menú del mesero ni se pueden agregar a mesas, pero conservan historial, ranking y gráficas. La importación (CSV y POS) restaura un archivado con el mismo nombre o `idExterno`. Los platillos que quedaron inactivos con el comportamiento anterior no se archivan solos.
- **Casilla Activo:** los platillos de la captura estaban realmente inactivos (no era solo un fallo visual), pero la casilla nativa casi no se distinguía en modo noche. Ahora es una casilla propia con borde de contraste, palomita al marcarla y la palabra "Activo" o "Inactivo" al lado.
- Esquema: `user_version` 13 (aditiva). API: v1.20 en `docs/api.md`.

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
