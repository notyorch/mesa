# Mesa

*Una cuenta, y cada quien paga lo suyo.* Contexto, reglas y plan en [`AGENTS.md`](AGENTS.md). Diseño en [`diseno/README.md`](diseno/README.md).

## Instalar en un minuto

Un solo contenedor trae Mesa y Caddy (HTTPS automático con Let's Encrypt):

```bash
docker run -d --name mesa --restart unless-stopped \
  -p 80:80 -p 443:443 -v mesa-datos:/datos \
  -e MESA_DOMINIO=mesa.turestaurante.com -e MESA_CORREO=tu@correo.com \
  -e PEY_API_KEY=... -e PEY_WEBHOOK_SECRET=... \
  ghcr.io/notyorch/mesa:0.2.0
```

Cambia `mesa.turestaurante.com` por tu dominio (es solo un ejemplo: Mesa no trae ningún dominio preconfigurado). En vez de varios `-e` puedes usar `--env-file mesa.env`; lo que pases con `-e` gana sobre el archivo.

**Requisitos:** un servidor Linux (amd64 o arm64) con Docker y 1 GB de RAM; un registro DNS **A** de tu dominio hacia la IP del servidor; puertos **80 y 443** abiertos a internet (Let's Encrypt los usa).

- **Puertos 80 y 443:** el binario de Caddy lleva `setcap cap_net_bind_service`, así que escucha directo en 80 y 443 dentro del contenedor como usuario sin privilegios (`node`) y no hace falta mapear otros puertos. Si tu entorno no permite esa capacidad, publica `-p 80:80 -p 443:443` con `--cap-add NET_BIND_SERVICE` o `--sysctl net.ipv4.ip_unprivileged_port_start=0`.
- **Sin `MESA_DOMINIO`:** solo HTTP en el puerto 80, sin certificado. El log lo avisa: es para pruebas, porque Pey exige https para el webhook.
- **Tokens y llave maestra:** la primera vez Mesa genera `PANEL_TOKEN`, `RESTAURANTE_TOKEN` y `MESA_LLAVE_MAESTRA` aleatorios (distintos), los guarda en `/datos/secretos.env` (permiso 600) y **imprime los dos tokens una sola vez** en el log (`docker logs mesa`). La llave maestra nunca se imprime. Mesa nunca imprime `PEY_API_KEY` ni `PEY_WEBHOOK_SECRET`. Si pasas esas variables con `-e`, se usan tal cual.
- **URLs:** el log muestra `/panel`, `/restaurante` y la URL del webhook para el portal de Pey (`https://<dominio>/webhooks/pey`). `MESA_URL_PUBLICA` sale de `MESA_DOMINIO` si no la das.
- **Datos:** la base, los certificados de Caddy, los secretos y los respaldos viven en el volumen `/datos`.

**Ver los tokens otra vez:** `docker exec mesa mesa-tokens`.

**Respaldar:** `docker exec mesa mesa-respaldar` deja una copia consistente en `/datos/respaldos/` (se copia fuera con `docker cp mesa:/datos/respaldos/<archivo> .`). Respalda aparte `/datos/secretos.env` (trae la llave maestra).

**Actualizar:** el volumen conserva todo.

```bash
docker pull ghcr.io/notyorch/mesa:0.2.1
docker rm -f mesa
# y el mismo docker run de arriba, con la versión nueva
```

**Verificar TLS (opcional):** `docker exec mesa mesa-verificar-tls`. Para que corra solo cada 12 horas dentro del mismo contenedor, agrega `-e MESA_TLS_CADA_HORAS=12`; el resultado sale en `docker logs mesa`.

Otras variables: `MESA_TLS_INTERNO=1` (certificado interno de Caddy, para pruebas con un dominio `.localhost`), `MESA_PROXY_INTERNO=0` (apaga Caddy y deja a Mesa en el puerto 3000; úsalo si ya tienes tu propio proxy) y las de Pey de la sección siguiente. `PEY_MODO=real` es el modo por omisión; para probar sin Pey agrega `-e PEY_MODO=doble -e NODE_ENV=development`. El paquete `instalador/` hace lo mismo con `docker compose` y un asistente.

## Levantar en local

Requiere **Node 24** (usa `node:sqlite` y ejecuta TypeScript sin compilar).

```bash
npm install
PANEL_TOKEN=cualquier-valor PEY_MODO=doble npm run dev
```

- `PANEL_TOKEN` es obligatorio para usar el panel: sin él, las rutas del mesero responden 503. Es el valor que escribes al abrir `/panel`.
- `PEY_MODO=doble` simula los cobros (no llama a Pey). Sin él, el modo es `real` y "Listo" da 502 si no hay `PEY_API_KEY`. El doble rechaza arrancar si también defines `PEY_API_KEY` o `PEY_WEBHOOK_SECRET`. Para simular un pago: `POST /dev/pey/pagar/:cobroId`.
- `npm run dev` carga `.env` si existe (copia `.env.example`); lo que exportes en la terminal tiene prioridad sobre el archivo.

Abre:

- Comensal: <http://127.0.0.1:3000/m/demo> (por omisión muestra a Ana; prueba `?c=beto` o `?c=carla`)
- Mesero: <http://127.0.0.1:3000/panel>
- Restaurante: <http://127.0.0.1:3000/restaurante> (necesita `RESTAURANTE_TOKEN`; ver [`docs/restaurante.md`](docs/restaurante.md))
- Datos de la mesa con la cuenta calculada: <http://127.0.0.1:3000/api/mesas/demo>

Un solo servicio sirve todo. El diseño se carga desde `diseno/` en la ruta `/diseno/` sin copiarse. La mesa `demo` (Ana, Beto y Carla, caso de AGENTS.md §3.4) se siembra al arrancar en el archivo SQLite de `DB_PATH` (por omisión `data/mesa.db`). El contrato del API está en [`docs/api.md`](docs/api.md).

Variables (copia `.env.example` a `.env`; `npm run dev` lo carga solo; con `npm start` expórtalas o usa `node --env-file=.env src/servidor.ts`): `PORT`, `HOST`, `DB_PATH`, `PANEL_TOKEN`, `SEMBRAR_PRUEBA` y las de Pey (sección siguiente).

## Pey

`src/pey/` implementa el puerto de cobros sobre el API de Pey ([`docs/pey.md`](docs/pey.md)) y recibe sus webhooks.

| Variable | Qué es |
|---|---|
| `PEY_MODO` | `real` (por omisión) o `doble`. El doble **simula** los cobros y solo sirve para desarrollar; con `NODE_ENV=production` y `PEY_MODO` distinto de `real`, el servidor no arranca |
| `PEY_API_KEY` | API key de Pey (Bearer). Solo en el entorno del servidor; nunca en el repo ni en logs |
| `PEY_BASE_URL` | Opcional. Por omisión `https://api.pey.mx` (único ambiente documentado) |
| `PEY_WEBHOOK_SECRET` | Secreto de firma del webhook (se ve al crear el webhook en el portal). Sin él, `POST /webhooks/pey` responde 503 |
| `PEY_MEDIO` | `push_notification` (por omisión: push CoDi), `link` o `qr`. Un cobro usa un solo medio. Con `push_notification` el comensal da su celular al pagar y acepta la solicitud en la app de su banco. **`link`: Pey puede sumar una comisión al pagador** (en una prueba, un cobro de $0.05 mostró $2.55); úsalo solo si lo aceptas. Un QR no se puede escanear desde la misma pantalla |
| `MESA_URL_PUBLICA` | Base HTTPS pública de Mesa, sin barra final (por ejemplo `https://mesa.turestaurante.com`). No es secreto. Solo la exige `PEY_MEDIO=link`; con `push_notification` no hace falta. Con `link` Pey la exige para `successUrl` y `backUrl`. Si falta, el servidor arranca con una advertencia y solo falla al crear un cobro por link (502 "Falta configurar la URL pública de Mesa") |
| `PEY_CONSULTA_CADA_SEG` | Cada cuántos segundos la conciliación por consulta pregunta a Pey por los cobros pendientes. Vacío = 15; `0` la apaga. Solo en modo `real` y con `PEY_API_KEY` |

**Cobro por push CoDi (`PEY_MEDIO=push_notification`, medio por omisión).** Al tocar "Listo", el comensal escribe su celular de 10 dígitos ("Te llegará una solicitud de pago CoDi en la app de tu banco. Solo se usa para enviarte este cobro."). Mesa llama `POST /codi/pn` con `amount` en pesos, `phoneNumber`, `concept` (máx. 40), `expiration` 600 (R7) y `metadata` {cobroId, mesaId, comensalId}; Pey responde `{transactionId, codiId}`. `transactionId` se guarda como `pey_id` y `codiId` en `codi_id` (migración `user_version` 4, que conserva los datos). **Privacidad:** el número completo solo viaja a Pey en ese `POST`; no se guarda en la base, no sale en logs, errores ni respuestas del API, y la app lo guarda solo en la memoria de la pestaña. De la base solo queda `celular_final` (últimos 4 dígitos) para mostrar "Enviado al ****1234". Si Pey rechaza el número (400 de parámetros) el comensal ve "No pudimos enviar la solicitud…" (422 `celular_rechazado`), su selección queda sin bloquear y puede reintentar con otro número. La pantalla de espera dice "Abre la app de tu banco y acepta la solicitud de $X" con el monto exacto. "Reenviar la solicitud" (`POST …/reenviar`) solo crea otro push si el anterior venció o falló (409 `cobro_vigente` si sigue vivo), para no cobrar doble. El webhook `codi.pn.payment_received` (campos: `amount`, `apiKeyId`, `bankAccountId`, `concept`, `datePaid`, `metadata` con `externalMetadata`, `numRef`, `transactionId`, `type`; sin `codiQrId` ni `codiId`) ubica el cobro por `metadata.externalMetadata.cobroId` o por `transactionId` = `pey_id`, y aplica el pago con la llave `tx:<transactionId>`. La conciliación consulta `GET /transaction/{id}` (`PENDING` o `PAID`, `amountBreakdown.base`). Pey no cancela un push: Mesa lo vence con su reloj de 10 min y un pago tardío queda como pago tardío (`requiereReembolso` si ya no hacía falta).

**Cobro por link de pago (`PEY_MEDIO=link`).** *Advertencia: Pey puede sumar una comisión al pagador (`amountBreakdown.fee`); la app no puede evitarlo. Si el webhook o la consulta la traen, Mesa la anota (`comision_centavos`) sin tratarla como `monto_distinto` y el panel la muestra como nota.* Al tocar "Listo", Mesa llama `POST /payment-link/create` con `amount` en pesos, `successUrl` = `<MESA_URL_PUBLICA>/m/<mesa>?pago=ok`, `backUrl` = `…?pago=cancelado`, `clientReferenceId` = id del cobro, `metadata` {cobroId, mesaId, comensalId}, `hasTip: false` e `isMultiplePayments: false`. Pey devuelve `{id, url}` y la app muestra el botón "Pagar con mi banco" (misma pestaña; el comensal vuelve por `successUrl`). El webhook `payment_link.status_updated` solo registra el pago con `status: PAID` (PROCESSING y PARTIAL se ignoran): cada elemento de `transactions[]` se aplica con la llave `tx:<transactionId>`, ubicando el cobro por `metadata.externalMetadata.cobroId`, por `paymentLinkId` (= `cobros.pey_id`) o por `clientReferenceId`. El monto se compara con `amountBreakdown.base` (si viene; si no, con `amount`), porque Pey puede sumar una comisión al `amount`. La conciliación consulta `GET /payment-link/{id}` para estos cobros (el medio lo guarda el cobro; en cobros anteriores a la v4 se reconoce porque guardaron `enlace`). **Límite:** el link de pago no tiene expiración ni cancelación en Pey (`docs/pey.md` §3.3 y §5). Mesa vence el cobro con su reloj de 10 min (R7) y el link sigue pudiendo pagarse; un pago posterior queda como pago tardío (se aplica si sigue siendo el faltante vigente, si no queda `requiereReembolso`). La app no promete que el link caduque. El link puede ofrecer tarjeta además de CoDi (`paymentMethods`, `paymentMethod: CARD` en el ejemplo de la documentación), así que no se afirma que el pago sea solo CoDi.

**Cobro por QR (`PEY_MEDIO=qr`).** Al tocar "Listo", Mesa llama `POST /codi/qr` con el monto fijo del comensal, `expiration` de 600 s (R7; el mínimo de Pey es 360) y `metadata.cobroId`. El comensal recibe el `qrString`. Pey no permite cancelar: Mesa vence el cobro con su propio reloj (al arrancar y cada 30 s) y un pago tardío se concilia o queda `requiereReembolso`. Pey avisa a `POST /webhooks/pey`; Mesa verifica la firma Standard Webhooks (`webhook-id`, `webhook-timestamp`, `webhook-signature`, tolerancia de 5 min) sobre el cuerpo crudo, convierte el monto a centavos y llama a `registrarPago`, idempotente por `webhook-id`. Se registra el webhook en el portal de Pey con la URL pública `https://<tu-dominio>/webhooks/pey` (una API key solo puede tener un webhook).

**Conciliación por consulta (respaldo del webhook).** Sin URL pública el webhook no llega, así que `src/pey/conciliacion.ts` consulta cada `PEY_CONSULTA_CADA_SEG` s (`GET /transaction/codi/qr/{id}`, `consultarQr`) los cobros con `pey_id` que estén `pendiente`, o `expirado` hace menos de 1 hora (pago tardío), de mesas abiertas. Si hay una transacción `PAID`, llama a `registrarPago` con la llave `tx:<transactionId>`; el webhook usa la misma llave, así que el mismo pago por las dos vías se aplica una sola vez y no genera alerta de `pago duplicado`. Otro pago distinto (otro `transactionId`) al mismo QR sigue siendo `duplicado`. Hace como máximo 10 consultas por ciclo (reparte las demás en los siguientes), no consulta cobros pagados, ni de mesas cerradas, ni vencidos hace más de 1 hora, y ante un `429` se pausa con retroceso exponencial (tope 5 min). Con `PEY_MODO=doble` no hace nada. Los logs no incluyen respuestas completas ni la key. **Por confirmar con un pago real:** qué devuelve exactamente Pey para un QR sin pagos (se trata como lista vacía), la paginación (solo se lee la primera página de 20, más recientes primero), el límite real de llamadas y si `amount` de la transacción coincide con el del webhook (se compara con el monto del cobro; si no coincide queda una alerta `monto_distinto`).

**Cargar la API key sin escribirla en ningún archivo a mano.** `npm run configurar` pide `PEY_API_KEY` y `PEY_WEBHOOK_SECRET` en la terminal sin mostrarlos y los guarda en `.env` con permiso 600 (Enter conserva el valor actual). Si faltan, también genera un `PANEL_TOKEN` y deja `PEY_MODO=real`. `.env` está en `.gitignore`. Luego `npm run dev` lo carga solo. En el servidor, exporta las mismas variables en el entorno.

**Desarrollo sin Pey.** `PEY_MODO=doble npm run dev` genera cobros simulados (los logs dicen `[PEY DOBLE] SIMULADO`) y habilita `POST /dev/pey/pagar/:cobroId` para marcar un cobro como pagado.

**Prueba real de $0.01 (la hace quien tenga la key; esto solo la describe).**

1. Exporta `PEY_API_KEY` y `PEY_WEBHOOK_SECRET` en el entorno del servidor, con `PEY_MODO=real`, y registra en el portal la URL del webhook.
2. Abre una mesa con un artículo de $0.01 y un comensal; toca "Listo" y escribe tu celular. Con `PEY_MEDIO=push_notification` debe llegar la solicitud a tu banco por el monto exacto (sin comisión); con `PEY_MEDIO=link` y `MESA_URL_PUBLICA` aparece el botón "Pagar con mi banco".
3. Acepta la solicitud en tu banco (o paga el link). Con `push_notification` busca `codi.pn.payment_received`. En los logs debe verse `Webhook de Pey …: payment_link.status_updated cobro … → aplicado` (o `Conciliación: pago … → aplicado`) y la mesa pasa a `cerrada`. Con `PEY_MEDIO=qr`: paga el QR desde otro dispositivo y busca `codi.qr.payment_received`.
4. Verifica también (medio `push_notification`): si Pey cobra comisión en el push (compara `amount` y `amountBreakdown.fee` en `GET /transaction/{id}`), qué responde `POST /codi/pn` con un número sin CoDi, cuánto tarda en llegar la solicitud, qué ve el comensal en su banco (monto y concepto), si `codi.pn.payment_received` trae `metadata.externalMetadata.cobroId` y si llega un webhook por un pago tardío. Verifica también (link): que el webhook `payment_link.status_updated` traiga `status: PAID` con `transactions[]`, `metadata.externalMetadata` y `amountBreakdown.base` como en la documentación; si `amount` incluye comisión; qué métodos ofrece (`paymentMethods`); que Pey redirija a `successUrl`/`backUrl`; si manda PROCESSING antes de PAID; y qué pasa al pagar un link ya vencido en Mesa. Verifica también (QR): qué pasa al escanear un QR vencido, si un QR de monto fijo acepta un segundo pago, si llega webhook por un pago tardío y los encabezados de firma reales (lista completa en `docs/pey.md` §9).

## Meseros y turnos

En `/restaurante`, pestaña **Meseros**: da de alta a cada mesero (nombre y mesas que atiende), genera su link y QR de acceso (con botones Copiar y Compartir) y **activa su turno** (de 0:30 a 16:00 en pasos de 30 min, 8:00 por omisión). Con el link, el mesero abre `/panel` en su celular o tablet, ve su reloj de turno y solo puede abrir mesas y cobrar mientras corre; el servidor responde `403 turno_inactivo` fuera de turno. El panel se puede instalar como app (manifest y service worker en `/panel`; en iPhone: Compartir → Agregar a inicio, y ahí hay que volver a abrir el link porque el almacenamiento de la app es aparte). `PANEL_TOKEN` sigue siendo el acceso general sin turno. Los iconos salen de `scripts/generar-iconos-pwa.sh` (ImageMagick, solo para regenerarlos). Contrato en `docs/api.md` (v1.15).

## Comandos

| Comando | Qué hace |
|---|---|
| `npm test` | Pruebas del motor de reglas y de las rutas |
| `npm run tipos` | Revisión de tipos con `tsc` |

## Estructura

| Carpeta | Qué hay |
|---|---|
| `src/reglas/` | Motor de reglas de cobro (R1 a R6 y R8), función pura en centavos enteros |
| `src/datos/prueba.ts` | Datos de prueba compartidos (caso §3.4) |
| `src/tipos.ts` | Entidades: mesa, artículo, comensal, reclamo, cobro |
| `src/db.ts`, `src/app.ts`, `src/servidor.ts` | SQLite, rutas Fastify y arranque |
| `src/pey/` | Cliente real de Pey, doble de desarrollo, webhook firmado y reloj de expiración |
| `app/comensal/` | Web móvil del comensal (Bella) |
| `app/panel/` | Panel del mesero (David) |
| `app/restaurante/` | Panel del restaurante (`/restaurante`, fuera de la demo) |
| `diseno/` | Sistema de diseño compartido |
| `docs/terceros.md` | Lista de componentes de terceros |

## Para Bella y David

Trabajen solo dentro de `app/comensal/` o `app/panel/`. Pidan los montos al backend (`/api/mesas/:mesa`): no calculen partes en el navegador. Las pantallas actuales son un ejemplo con un componente real; reemplácenlas.

## Reglas de cobro (R8 es propuesta)

`calcularCuenta()` en `src/reglas/cuenta.ts` recibe artículos, comensales y reclamos, y regresa consumo, propina y total por comensal. R8 (Propuesto): el centavo sobrante lo absorbe el primero que reclamó el artículo, y si nadie lo reclamó, el primer comensal por orden de llegada. La propina se redondea al centavo más cercano.

## Docker

Desde la 0.2.0 la imagen `ghcr.io/notyorch/mesa:<versión>` (amd64 y arm64) es todo en uno: Mesa y Caddy con TLS automático (ver "Instalar en un minuto"). Cada release también publica el paquete `mesa-instalador-<versión>.tar.gz` con un instalador interactivo y respaldos (mismo contenedor, con `docker compose`). El código del arranque está en `docker/` (`secretos.ts` y `arranque.ts`; pruebas en `src/imagen-todo-en-uno.test.ts`). Guía: [`instalador/README.md`](instalador/README.md). `Dockerfile` y `docker-compose.yml` (en la raíz) sirven para construir y probar la imagen desde el código; ese compose apaga el Caddy interno (`MESA_PROXY_INTERNO=0`) porque espera un proxy TLS delante. La verificación TLS opcional vive en `scripts/verificar-tls.ts` (pruebas en `src/verificar-tls.test.ts`).

## Licencia

Mesa es software libre bajo **AGPL-3.0-only** (texto en [`LICENSE`](LICENSE)). © 2026 el equipo de Mesa (Jorge Vargas, Isabella Cuevas, David Martín e Isabella Morales). Quien ofrezca Mesa, modificado, como servicio en red debe publicar su código fuente a los usuarios de ese servicio (AGPL §13). Los titulares también ofrecen licencias comerciales: escríbeles por el repositorio. Para contribuir, ver [`CONTRIBUTING.md`](CONTRIBUTING.md).
