# Mesa

*Una cuenta, y cada quien paga lo suyo.* Contexto, reglas y plan en [`AGENTS.md`](AGENTS.md). Diseño en [`diseno/README.md`](diseno/README.md).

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
| `PEY_MEDIO` | `link` (por omisión) o `qr`. Un cobro usa un solo medio. Con `link` el comensal paga desde su propio celular; un QR no se puede escanear desde la misma pantalla |
| `MESA_URL_PUBLICA` | Base HTTPS pública de Mesa, sin barra final (por ejemplo `https://mesa.ichkin.com`). No es secreto. Con `PEY_MEDIO=link` Pey la exige para `successUrl` y `backUrl`. Si falta, el servidor arranca con una advertencia y solo falla al crear un cobro por link (502 "Falta configurar la URL pública de Mesa") |
| `PEY_CONSULTA_CADA_SEG` | Cada cuántos segundos la conciliación por consulta pregunta a Pey por los cobros pendientes. Vacío = 15; `0` la apaga. Solo en modo `real` y con `PEY_API_KEY` |

**Cobro por link de pago (medio por omisión).** Al tocar "Listo", Mesa llama `POST /payment-link/create` con `amount` en pesos, `successUrl` = `<MESA_URL_PUBLICA>/m/<mesa>?pago=ok`, `backUrl` = `…?pago=cancelado`, `clientReferenceId` = id del cobro, `metadata` {cobroId, mesaId, comensalId}, `hasTip: false` e `isMultiplePayments: false`. Pey devuelve `{id, url}` y la app muestra el botón "Pagar con mi banco" (misma pestaña; el comensal vuelve por `successUrl`). El webhook `payment_link.status_updated` solo registra el pago con `status: PAID` (PROCESSING y PARTIAL se ignoran): cada elemento de `transactions[]` se aplica con la llave `tx:<transactionId>`, ubicando el cobro por `metadata.externalMetadata.cobroId`, por `paymentLinkId` (= `cobros.pey_id`) o por `clientReferenceId`. El monto se compara con `amountBreakdown.base` (si viene; si no, con `amount`), porque Pey puede sumar una comisión al `amount`. La conciliación consulta `GET /payment-link/{id}` para estos cobros (el medio se reconoce porque el cobro guarda `enlace`). **Límite:** el link de pago no tiene expiración ni cancelación en Pey (`docs/pey.md` §3.3 y §5). Mesa vence el cobro con su reloj de 10 min (R7) y el link sigue pudiendo pagarse; un pago posterior queda como pago tardío (se aplica si sigue siendo el faltante vigente, si no queda `requiereReembolso`). La app no promete que el link caduque. El link puede ofrecer tarjeta además de CoDi (`paymentMethods`, `paymentMethod: CARD` en el ejemplo de la documentación), así que no se afirma que el pago sea solo CoDi.

**Cobro por QR (`PEY_MEDIO=qr`).** Al tocar "Listo", Mesa llama `POST /codi/qr` con el monto fijo del comensal, `expiration` de 600 s (R7; el mínimo de Pey es 360) y `metadata.cobroId`. El comensal recibe el `qrString`. Pey no permite cancelar: Mesa vence el cobro con su propio reloj (al arrancar y cada 30 s) y un pago tardío se concilia o queda `requiereReembolso`. Pey avisa a `POST /webhooks/pey`; Mesa verifica la firma Standard Webhooks (`webhook-id`, `webhook-timestamp`, `webhook-signature`, tolerancia de 5 min) sobre el cuerpo crudo, convierte el monto a centavos y llama a `registrarPago`, idempotente por `webhook-id`. Se registra el webhook en el portal de Pey con la URL pública `https://<tu-dominio>/webhooks/pey` (una API key solo puede tener un webhook).

**Conciliación por consulta (respaldo del webhook).** Sin URL pública el webhook no llega, así que `src/pey/conciliacion.ts` consulta cada `PEY_CONSULTA_CADA_SEG` s (`GET /transaction/codi/qr/{id}`, `consultarQr`) los cobros con `pey_id` que estén `pendiente`, o `expirado` hace menos de 1 hora (pago tardío), de mesas abiertas. Si hay una transacción `PAID`, llama a `registrarPago` con la llave `tx:<transactionId>`; el webhook usa la misma llave, así que el mismo pago por las dos vías se aplica una sola vez y no genera alerta de `pago duplicado`. Otro pago distinto (otro `transactionId`) al mismo QR sigue siendo `duplicado`. Hace como máximo 10 consultas por ciclo (reparte las demás en los siguientes), no consulta cobros pagados, ni de mesas cerradas, ni vencidos hace más de 1 hora, y ante un `429` se pausa con retroceso exponencial (tope 5 min). Con `PEY_MODO=doble` no hace nada. Los logs no incluyen respuestas completas ni la key. **Por confirmar con un pago real:** qué devuelve exactamente Pey para un QR sin pagos (se trata como lista vacía), la paginación (solo se lee la primera página de 20, más recientes primero), el límite real de llamadas y si `amount` de la transacción coincide con el del webhook (se compara con el monto del cobro; si no coincide queda una alerta `monto_distinto`).

**Cargar la API key sin escribirla en ningún archivo a mano.** `npm run configurar` pide `PEY_API_KEY` y `PEY_WEBHOOK_SECRET` en la terminal sin mostrarlos y los guarda en `.env` con permiso 600 (Enter conserva el valor actual). Si faltan, también genera un `PANEL_TOKEN` y deja `PEY_MODO=real`. `.env` está en `.gitignore`. Luego `npm run dev` lo carga solo. En el servidor, exporta las mismas variables en el entorno.

**Desarrollo sin Pey.** `PEY_MODO=doble npm run dev` genera cobros simulados (los logs dicen `[PEY DOBLE] SIMULADO`) y habilita `POST /dev/pey/pagar/:cobroId` para marcar un cobro como pagado.

**Prueba real de $0.01 (la hace quien tenga la key; esto solo la describe).**

1. Exporta `PEY_API_KEY` y `PEY_WEBHOOK_SECRET` en el entorno del servidor, con `PEY_MODO=real`, y registra en el portal la URL del webhook.
2. Abre una mesa con un artículo de $0.01 y un comensal; toca "Listo". Debe aparecer el botón "Pagar con mi banco" (con `PEY_MEDIO=link` y `MESA_URL_PUBLICA`).
3. Paga el link desde el celular. En los logs debe verse `Webhook de Pey …: payment_link.status_updated cobro … → aplicado` (o `Conciliación: pago … → aplicado`) y la mesa pasa a `cerrada`. Con `PEY_MEDIO=qr`: paga el QR desde otro dispositivo y busca `codi.qr.payment_received`.
4. Verifica también (link): que el webhook `payment_link.status_updated` traiga `status: PAID` con `transactions[]`, `metadata.externalMetadata` y `amountBreakdown.base` como en la documentación; si `amount` incluye comisión; qué métodos ofrece (`paymentMethods`); que Pey redirija a `successUrl`/`backUrl`; si manda PROCESSING antes de PAID; y qué pasa al pagar un link ya vencido en Mesa. Verifica también (QR): qué pasa al escanear un QR vencido, si un QR de monto fijo acepta un segundo pago, si llega webhook por un pago tardío y los encabezados de firma reales (lista completa en `docs/pey.md` §9).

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
| `diseno/` | Sistema de diseño compartido |
| `docs/terceros.md` | Lista de componentes de terceros |

## Para Bella y David

Trabajen solo dentro de `app/comensal/` o `app/panel/`. Pidan los montos al backend (`/api/mesas/:mesa`): no calculen partes en el navegador. Las pantallas actuales son un ejemplo con un componente real; reemplácenlas.

## Reglas de cobro (R8 es propuesta)

`calcularCuenta()` en `src/reglas/cuenta.ts` recibe artículos, comensales y reclamos, y regresa consumo, propina y total por comensal. R8 (Propuesto): el centavo sobrante lo absorbe el primero que reclamó el artículo, y si nadie lo reclamó, el primer comensal por orden de llegada. La propina se redondea al centavo más cercano.

## Docker

`Dockerfile` y `docker-compose.yml` están definidos para más adelante; aún no se han usado en ningún servidor.
