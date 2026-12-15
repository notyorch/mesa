# API de Pey: guía para Mesa

Resuelve la issue #3. Todo lo de este archivo sale de las fuentes públicas listadas abajo, leídas el **12 de diciembre de 2026**. Lo que las fuentes no dicen se escribe como **No documentado**; no se rellenó con suposiciones. No se hizo ninguna llamada al API.

**Fuentes y abreviaturas de cita**

| Cita | Fuente |
|---|---|
| `OA` + ruta | Copia local del OpenAPI, [`docs/pey-openapi.json`](pey-openapi.json), descargado de https://docs.pey.mx/openapi.json (versión `2026-10-20`). Ejemplo: `OA /codi/qr` |
| `D:webhooks` | https://docs.pey.mx/docs/webhooks/introduction/ |
| `D:qr-wh` | https://docs.pey.mx/docs/webhooks/codi/qr/ |
| `D:pn-wh` | https://docs.pey.mx/docs/webhooks/codi/pn/ |
| `D:pl-wh` | https://docs.pey.mx/docs/webhooks/payment-link/status-update/ |
| `D:setup-wh` | https://docs.pey.mx/docs/tutorials/getting-started/set-up-webhooks/ |
| `D:api-key` | https://docs.pey.mx/docs/tutorials/getting-started/create-an-api-key/ |
| `D:qr-demo` | https://docs.pey.mx/docs/tutorials/use-cases/display-codi-qr/ |
| `D:metadata` | https://docs.pey.mx/docs/types/metadata-response/ |
| `D:home` | https://docs.pey.mx/ |
| `D:changelog` | https://docs.pey.mx/docs/changelog/introduction/ |

## 1. Resumen

- Hay tres formas de cobrar: QR CoDi (`POST /codi/qr`), notificación push CoDi (`POST /codi/pn`) y link de pago (`POST /payment-link/create`). (`OA`)
- **No existe endpoint para cancelar ni para expirar un cobro.** El OpenAPI completo tiene 11 rutas y ninguna cancela (sección 5).
- La única forma de que un cobro venza es el campo `expiration` (segundos) que se manda **al crearlo**. Mínimo 360 s en push y en QR (cuando no es 0).
- Los webhooks solo avisan de pagos recibidos (`codi.qr.payment_received`, `codi.pn.payment_received`) y de cambios de estado de links de pago. No hay evento de expiración ni de cancelación.
- No hay ambiente de pruebas: solo producción (`https://api.pey.mx`).

## 2. Ambientes y autenticación

- **Ambientes:** solo producción, `https://api.pey.mx`. El ambiente de pruebas aparece como "próximamente". (`OA` info.description y `servers`; `D:api-key`, sección "Prueba en producción")
- **Sandbox:** No documentado. Pey recomienda probar en producción con montos como $0.01 MXN. (`D:api-key`)
- **Cuenta de pruebas:** `D:api-key` publica una CLABE de pruebas que se activa de inmediato y cuyos pagos "no serán devueltos". Los datos están en esa página; no se copian aquí.
- **Credencial:** API key enviada como token Bearer en la cabecera `Authorization: Bearer <api-key>` (`OA` components.securitySchemes, tipo `http`, esquema `bearer`; ejemplo en `D:qr-demo`). Nunca va en el repo (AGENTS.md §11).
- **Cómo se obtiene:** en https://portal.pey.mx se crea un perfil, una cuenta de pago (`codi` o `stripe`) y luego una API key en la sección Desarrollador. Registrar una cuenta bancaria CoDi tarda hasta 5 días hábiles con Banxico. (`D:api-key`)
- **Cuenta que recibe el pago:** por omisión, la cuenta CoDi ligada a la API key. Con `bankAccountId` se puede elegir otra registrada con `POST /bank-account` y con `codiStatus: ACTIVE`. (`OA /codi/qr`, `OA /bank-account`)
- **Unidades de fecha:** las marcas de tiempo (`dateCreated`, `datePaid`) son Unix en **segundos**. (`OA /transaction/{id}`, `D:qr-wh`)

## 3. Crear un cobro

### 3.1 QR CoDi: `POST /codi/qr` (`OA /codi/qr`)

| Campo | Tipo | Obligatorio | Detalle |
|---|---|---|---|
| `amount` | number, mínimo 0 | Sí | Monto en MXN. `0` deja que el pagador escriba el monto. Máximo y decimales permitidos: No documentado |
| `concept` | string | No | Concepto que ve el pagador. Máximo 40 caracteres |
| `expiration` | integer, mínimo 0, default 0 | No | **Segundos.** `0` = no expira. Si se manda, el mínimo es 360 (6 min). "El QR se puede pagar más de una vez hasta que expire" |
| `numRef` | string `^[0-9]{1,7}$`, default `"0"` | No | Referencia numérica de 1 a 7 dígitos |
| `generateImage` | boolean, default false | No | Si es true, la respuesta trae `qrImage` (PNG en base64). Puede hacer más lento el endpoint; recomiendan armar el QR en el cliente con `qrString` |
| `bankAccountId` | string (ULID) | No | Cuenta que recibe el pago |
| `metadata` | objeto | No | Hasta 50 pares; llaves de hasta 40 caracteres; valores escalares de hasta 500. Se guardan y devuelven como string |

Respuesta `201`: `id` (IDC asignado por Banxico), `qrString` (cadena que se codifica en el QR) y `qrImage` (solo con `generateImage`; puede ser `null`). La respuesta **no trae `transactionId`**.

### 3.2 Notificación push CoDi: `POST /codi/pn` (`OA /codi/pn`)

| Campo | Tipo | Obligatorio | Detalle |
|---|---|---|---|
| `amount` | number, máximo 1,000,000 | Sí | Monto en MXN, mayor que 0 |
| `phoneNumber` | string `^[0-9]{10}$` | Sí | Celular de 10 dígitos del pagador |
| `concept` | string | No | Concepto que ve el pagador. Longitud máxima: No documentado |
| `expiration` | integer, mínimo 360, default 360 | No | **Segundos.** Por omisión 360 (6 min) |
| `numRef` | string `^[0-9]{1,7}$`, default `"0"` | No | Referencia numérica |
| `bankAccountId` | string (ULID) | No | Cuenta que recibe el pago |
| `metadata` | objeto | No | Mismas reglas que en QR |

Respuesta `200`: `transactionId` (ULID para seguir el estatus) y `codiId` (folio de Banxico de 20 dígitos).

### 3.3 Link de pago: `POST /payment-link/create` (`OA /payment-link/create`)

| Campo | Tipo | Obligatorio | Detalle |
|---|---|---|---|
| `amount` | number | Sí | MXN, mayor que 0 |
| `successUrl` | uri HTTPS | Sí | Redirección tras el pago |
| `backUrl` | uri HTTPS | Sí | Redirección si el cliente cancela o regresa |
| `hasTip` | boolean, default false | No | Habilita propina en la página de pago |
| `clientReferenceId` | string, máx. 255 | No | Referencia propia |
| `metadata` | objeto | No | Mismas reglas que arriba |
| `isMultiplePayments` | boolean, default false | No | Acepta pagos parciales |

Respuesta `200`: `id` (ULID) y `url`. Notas:

- El link **no tiene campo de expiración** y no hay endpoint para cancelarlo. (`OA /payment-link/create`, `OA /payment-link/update`)
- `POST /payment-link/update` solo cambia `amount` y solo mientras el estatus es `PENDING`; si no, responde `409` (`PAYMENT_LINK_NOT_PENDING`). Redondea a 2 decimales (half-up). (`OA /payment-link/update`)
- El link maneja `paymentMethods` y las transacciones pueden ser `CARD` o `CODI`. Si un link solo ofrece CoDi: No documentado. (`OA /payment-link/{id}`, `OA /transaction/{id}`)

### 3.4 Errores de creación

Cuerpo: `{ "error": { "message", "type", "requestId" } }`. Tipos en `400`: `INVALID_REQUEST`, `INCOMPLETE_PARAMETERS`, `INVALID_PARAMETER`, `INVALID_AMOUNT`, `INVALID_STATE`, `PEY_CONSISTENCY_ERROR` (y otros según el endpoint). Además `429` (`CALL_LIMIT_REACHED`), `503` (`SERVICE_UNAVAILABLE`, `FLAGS_UNAVAILABLE`) y `500` (`INTERNAL_SERVER_ERROR`). Guarda `requestId` en los logs. (`OA` respuestas de cada ruta)

## 4. Consultar estatus (respaldo si falla el webhook)

| Qué | Endpoint | Resultado |
|---|---|---|
| Un cobro push | `GET /transaction/{id}` con el `transactionId` del push | `status`: `PENDING` o `PAID`; `amount`, `datePaid`, `payableType` (`API_CODI_PN`), `metadata` (`OA /transaction/{id}`) |
| Pagos de un QR | `GET /transaction/codi/qr/{id}` con el `id` (IDC) del QR | Lista (20 por página, más recientes primero, paginada con `nextToken`) de transacciones con `status` `PENDING`/`PAID`. Un QR sin pagos: qué devuelve exactamente, No documentado (`OA /transaction/codi/qr/{id}`) |
| Todo lo recibido por la API key | `GET /transaction/api-key` | 80 por página, `nextToken` (`OA /transaction/api-key`) |
| Pagos de una cuenta | `GET /transaction/bank-account/{id}` | Solo transacciones pagadas, 80 por página (`OA /transaction/bank-account/{id}`) |
| Un link | `GET /payment-link/{id}` | `status`: `PENDING`, `PROCESSING`, `PAID`, `PARTIAL`; `remainingAmount`, `transactions` (`OA /payment-link/{id}`) |

Importante:

- Los estatus de transacción son solo `PENDING` y `PAID`. **No hay estatus `EXPIRED` ni `CANCELLED`.** Un cobro que venció sin pagarse se ve igual que uno pendiente. (`OA /transaction/{id}`)
- No hay endpoint para consultar el QR en sí (si ya expiró o no). **No documentado.**
- Una transacción solo se identifica desde `GET /transaction/*` por su ULID; el QR devuelve `id` (IDC), que no sirve en `GET /transaction/{id}`. (`OA /transaction/{id}`: "A CoDi QR is not a transaction")

## 5. Cancelar o expirar un cobro

**Cancelar: no existe.** Las rutas del OpenAPI son solo: `POST /codi/qr`, `POST /codi/pn`, `POST /bank-account`, `GET /bank-account/{id}`, `POST /payment-link/create`, `POST /payment-link/update`, `GET /payment-link/{id}`, `GET /transaction/{id}`, `GET /transaction/api-key`, `GET /transaction/bank-account/{id}`, `GET /transaction/codi/qr/{id}`. Ninguna cancela ni borra un QR, un push o un link. (`OA paths`, revisado el 12 de diciembre de 2026)

**Expirar: solo al crear.**

| Medio | Expiración | Fuente |
|---|---|---|
| QR | `expiration` en segundos. `0` = nunca. Si se manda, mínimo 360. Default 0 | `OA /codi/qr` |
| Push | `expiration` en segundos. Mínimo y default 360 | `OA /codi/pn` |
| Link de pago | Sin campo de expiración | `OA /payment-link/create` |

Lo que **no está documentado**:

- Qué pasa exactamente al vencer (rechazo en el banco, error al escanear, etc.).
- Si hay un evento o webhook de expiración (los webhooks documentados son solo de pago recibido, ver sección 6).
- Si se puede acortar o modificar `expiration` después de crear el cobro (no hay endpoint de edición para QR ni push).
- Máximo de `expiration`.
- Precisión del vencimiento (si es exacto al segundo).
- Si un pago puede llegar después del vencimiento.
- Reembolsos: no hay endpoint. Los pagos a la cuenta de pruebas "no serán devueltos" (`D:api-key`).

## 6. Webhooks

- **Configuración:** en el portal, sección Desarrollador, se registra una URL por API key. **Una API key solo puede tener un webhook.** El secreto de firma se muestra al crearlo y se puede rotar. (`D:setup-wh`)
- **Eventos documentados** (cada uno con página propia):

| `type` | Cuándo | Fuente |
|---|---|---|
| `codi.qr.payment_received` | Se recibe un pago en un QR creado con la API. Cada pago manda su propio evento con `transactionId` distinto | `D:qr-wh` |
| `codi.pn.payment_received` | Se completa el pago de una push | `D:pn-wh` |
| `payment_link.status_updated` | Cambia el estado de un link (`PROCESSING`, `PARTIAL`, `PAID`) | `D:pl-wh` |
| Evento de cuenta bancaria (`Bank Account Updated`) | La cuenta pasa a `ACTIVE` | enlazado en `OA /bank-account`; página https://docs.pey.mx/docs/webhooks/bank-account/updated/ no se usó aquí |

- **Eventos de expiración, cancelación o fallo de cobro:** No documentados.
- **Forma del cuerpo de `codi.qr.payment_received`** (`D:qr-wh`): `amount` (number, MXN), `apiKeyId`, `bankAccountId` (solo si se mandó al crear), `codiQrId` (IDC), `concept`, `datePaid` (segundos Unix), `metadata`, `numRef`, `transactionId` (ULID), `type`.
- **`codi.pn.payment_received`** (`D:pn-wh`): igual, sin `codiQrId`. **El payload de push no trae `codiId`**; solo `transactionId`, que es el mismo que devuelve `POST /codi/pn`.
- **`metadata` del webhook:** trae datos del pagador (`clabe`, `bankCode`, `accountType`, `description`, `trackingKey`) y, si se mandó `metadata` al crear, ese objeto bajo `externalMetadata` (valores como string). (`D:metadata`, ejemplos en `D:qr-wh`)
- **Firma:** se usa [Standard Webhooks](https://www.standardwebhooks.com/). La cabecera es `webhook-signature` (ejemplo `v1,…` en `D:home`). Pey recomienda verificar con los SDK oficiales de Standard Webhooks, inicializados con el secreto del webhook y pasándoles el **cuerpo crudo como string**, no el JSON parseado, junto con las cabeceras. (`D:webhooks`)
- **Idempotencia:** `D:webhooks` indica que la cabecera `webhook-id` es la clave de idempotencia para deduplicar.
- **Otras cabeceras** (`webhook-timestamp`): `D:webhooks` no las nombra; las trae el estándar Standard Webhooks y el SDK las lee de las cabeceras. Verifica contra el SDK.
- **Reintentos, política de reintento, orden de entrega, tiempo máximo de respuesta, códigos de respuesta esperados:** **No documentado.** El único dato es que existe un historial de entregas en el portal (Desarrollador, ícono de engrane de la API key, "Webhook Logs") que muestra intentos, payload y respuesta. (`D:webhooks`)
- **IPs de origen para lista blanca:** No documentado.

## 7. Límites de uso

- Existe el error `429` con `type: CALL_LIMIT_REACHED` ("límite de llamadas del periodo alcanzado"). (`OA` en cada ruta)
- Cuántas llamadas, por qué periodo y si hay cabeceras de límite: **No documentado.**
- Paginación: 80 por página en `/transaction/api-key` y `/transaction/bank-account/{id}`, 20 en `/transaction/codi/qr/{id}`.
- Monto máximo: 1,000,000 MXN en push (`OA /codi/pn`); en QR y links, No documentado.
- Comisión: la portada dice "directo a tu cuenta, sin comisión" (`D:home`). Los objetos de transacción traen `amountBreakdown.fee` y `applicationFee` (`OA /transaction/{id}`); cuándo aplican, No documentado. No se afirma nada sobre costos frente a tarjeta (AGENTS.md §8.2: hipótesis por validar).

## 8. Impacto para Mesa

### (a) ¿Es viable R7 (cancelar a los 10 minutos)?

**No tal cual.** Mesa no puede cancelar un cobro; el API no ofrece cancelación (sección 5). Lo que sí se puede:

1. **Expirar al crear.** Mandar `expiration: 600` (10 min) en QR o push es válido, porque 600 ≥ 360. R7 se cumple como "el cobro vence a los 10 minutos" y no como "Mesa lo cancela".
2. **Pero el vencimiento no se observa.** No hay evento ni estatus `EXPIRED`. Mesa debe llevar su propio reloj (`creado_en` + 600 s) y tratar el cobro como vencido por su cuenta. Por la regla de imprecisión del vencimiento y el posible pago tardío (No documentado), conviene dejar un margen: marcar el faltante a los 10 min pero seguir aceptando un webhook tardío.
3. **R9 (bloqueo y regeneración) choca con la falta de cancelación.** Si el comensal cambia su selección, el cobro viejo sigue siendo pagable hasta que venza. Mesa debe tratarlo como "reemplazado", y si llega su pago, resolverlo (acreditarlo o reembolsarlo fuera del API: no hay endpoint de reembolso). Recomendación: generar el cobro solo con "Listo" (R9) y usar una ventana de expiración corta; evaluar si basta con 6 min (el mínimo, 360 s) para reducir la exposición.
4. **Un QR admite varios pagos** mientras no expire. Para un cobro por comensal, la suma de pagos de un mismo `codiQrId` puede exceder el monto. Es un dato a verificar con una prueba real de $0.01 (si Pey limita a un pago un QR con monto fijo: No documentado). La **push** parece ser un pago único por `transactionId`, pero requiere el celular del comensal, que Mesa (sin cuentas) no tiene hoy; el QR no lo necesita.
5. **Link de pago:** sin expiración y sin cancelación. Solo sirve si Mesa acepta que el link quede abierto, y lo cierra por su lado. No es la mejor opción para R7.

Recomendación: QR con `expiration` de 600 s (o 360 s si se prefiere el mínimo) y un solo pago esperado, más reloj propio en Mesa. Si se quiere dar certeza de "ya no se puede pagar", hay que validarlo con una prueba real y, si Pey no la da, redactar R7 como "el cobro vence a los 10 min; el pago tardío se concilia a mano". Pendiente para Jorge: pedir a Pey (contacto en `OA` info: ramon@pey.mx) confirmación de qué ocurre al vencer y si se puede cancelar.

### (b) Datos que debe guardar la tabla de cobros

Propuesta de columnas, solo con datos que el API entrega o que Mesa necesita:

| Columna | Origen / motivo |
|---|---|
| `id` interno, `mesa_id`, `comensal_id` | Propios de Mesa |
| `medio` (`qr`, `push_notification`, `link`) | Propio |
| `monto_consumo`, `monto_propina`, `monto_total` | Reglas R4 y R5. El monto enviado a Pey es el total (`amount`) |
| `pey_codi_qr_id` (IDC) | `id` de la respuesta de `/codi/qr`; llega como `codiQrId` en el webhook |
| `pey_transaction_id` (ULID) | `transactionId` de `/codi/pn`; en QR se conoce hasta el primer webhook |
| `pey_codi_id` | `codiId` de la respuesta push (folio Banxico de 20 dígitos) |
| `num_ref` | `numRef` enviado (1 a 7 dígitos) |
| `qr_string` | Para volver a mostrar el QR sin crear otro cobro |
| `expiracion_seg`, `creado_en`, `vence_en` | Reloj propio (R7), porque Pey no avisa el vencimiento |
| `estado` (`pendiente`, `pagado`, `vencido`, `reemplazado`) | Propio de Mesa; Pey solo tiene `PENDING` y `PAID` |
| `pagado_en` | `datePaid` del webhook (segundos Unix) |
| `monto_recibido` | `amount` del webhook; se compara con `monto_total` |
| `tracking_key` | `metadata.trackingKey` del webhook (clave de rastreo Banxico), útil para conciliar |
| `request_id` | `requestId` de errores y respuestas, para soporte |

Además, una tabla `webhook_eventos` con `webhook_id` único, `type`, `transaction_id`, cuerpo crudo y fecha de recepción (ver (c)).

Meter `mesaId`, `cobroId` y `comensalId` en el `metadata` al crear el cobro: regresan en `metadata.externalMetadata` del webhook, como string, y permiten conciliar aun si se pierde el vínculo local. (`OA /codi/qr`, `D:metadata`)

### (c) Cómo se verifica y deduplica un webhook

1. **Verificar la firma** con el SDK de Standard Webhooks de tu lenguaje, con el secreto del webhook (variable de entorno, nunca en el repo), sobre el **cuerpo crudo** y las cabeceras `webhook-id`, `webhook-signature` y las que pida el SDK. Si falla, responder error y no tocar la mesa. (`D:webhooks`)
2. **Deduplicar por `webhook-id`** (guardarlo con restricción única). Si ya existe, responder éxito y no reprocesar. (`D:webhooks`)
3. **Deduplicar también por `transactionId`.** Cada pago tiene un `transactionId` único (`D:qr-wh`); una restricción única sobre él evita acreditar dos veces aunque Pey mande el mismo pago con otro `webhook-id`. Si esto ocurre: No documentado.
4. **Conciliar:** ubicar el cobro por `codiQrId` (QR) o `transactionId` (push) y, de respaldo, por `metadata.externalMetadata.cobroId`. Comparar `amount` con `monto_total`; si no coincide (o llega un segundo pago al mismo QR), no cerrar la mesa en automático: marcar para revisión.
5. **Respuesta rápida:** guardar el evento y responder; procesar después. Los códigos HTTP que Pey espera y el tiempo límite: No documentado, así que responder `200` en pocos segundos.
6. **Respaldo si el webhook no llega:** consultar `GET /transaction/{id}` (push) o `GET /transaction/codi/qr/{id}` (QR) y aplicar la misma lógica de deduplicación. Como los reintentos no están documentados, no se debe depender solo del webhook para cerrar la mesa (R6).
7. **Solo hay un webhook por API key** (`D:setup-wh`): todos los eventos de Mesa llegan a la misma URL; despachar por `type`. Y se comparte con cualquier otro uso de esa key, que AGENTS.md §2.3 prohíbe fuera de este proyecto.

## 9. Pendientes para verificar con una prueba real de $0.01 MXN

- Qué ocurre al escanear un QR vencido.
- Si un QR con monto fijo acepta un segundo pago.
- Si llega un webhook cuando un pago entra tarde.
- Si Pey reintenta un webhook que respondió error.
- Cabeceras exactas de firma enviadas (`webhook-id`, `webhook-timestamp`, `webhook-signature`).
- Valor máximo de `expiration` y decimales aceptados en `amount`.
