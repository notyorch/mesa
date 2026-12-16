# API de Mesa · contrato congelado v1 (con cambios aditivos hasta v1.15)

Contrato entre el backend (`src/api/`), las dos interfaces (`app/comensal/`, `app/panel/`) y el cliente de Pey (`src/pey/`). Reglas de negocio: `AGENTS.md` §3. Los cambios se anotan en el [registro de cambios](#registro-de-cambios) del final; no se cambia nada sin anotarlo.

## Convenciones

- Entorno: `PANEL_TOKEN` (token del mesero, sin valor en el repo), `DB_PATH` (archivo SQLite; por omisión `data/mesa.db`; `:memory:` solo en pruebas), `PLAZO_COBRO_MS` no es variable: el plazo es 10 min fijos (`crearApp({ plazoCobroMs })` solo para pruebas).

- Todo bajo `/api`, JSON UTF-8. Dinero **siempre en centavos enteros** (`montoCentavos`, nunca decimales). La propina va en puntos base (`propinaBps`: 1000 = 10 %, 0 = sin propina, máximo 10000).
- Fechas en ISO 8601 UTC (`2026-12-12T18:30:00.000Z`).
- El navegador **no calcula partes**: pide la cuenta al backend (`cuenta` en las respuestas).
- Errores: código HTTP y cuerpo `{ "error": "texto para mostrar, en español", "codigo": "snake_case" }`. Los demás campos del cuerpo (por ejemplo `faltaCentavos`) dependen del código y se listan abajo.
- IDs: cadenas opacas de 8 caracteres (`[A-Za-z0-9_-]`). La mesa demo usa ids legibles (`demo`, `ana`, `beto`, `carla`).
- **Rutas del mesero** (🔒): exigen la cabecera `X-Panel-Token: <valor de PANEL_TOKEN>`. Sin cabecera o con valor distinto: `401 token_invalido`. Si el servidor no tiene `PANEL_TOKEN` configurado: `503 panel_sin_configurar` (nunca queda abierto). Las rutas del comensal no llevan token.
- Escrituras repetidas son idempotentes cuando se indica (`PUT`/`DELETE` de reclamos, `listo`, `cerrar`).

### Códigos de error comunes

| HTTP | `codigo` | Cuándo |
|---|---|---|
| 400 | `peticion_invalida` | Cuerpo o parámetro con forma o rango incorrecto (centavos no enteros, nombre vacío, `propinaBps` fuera de 0 a 10000…) |
| 401 | `token_invalido` | Ruta 🔒 sin token o con token incorrecto |
| 403 | `turno_inactivo` | Con el acceso de un mesero (v1.15): sin turno vigente, turno vencido o mesa fuera de su turno, en una ruta que cobra o cambia una cuenta |
| 404 | `no_encontrado` | Mesa, artículo, comensal o cobro inexistente (o de otra mesa) |
| 409 | `mesa_cerrada` | La mesa ya cerró (R6); solo se puede leer |
| 409 | `mesa_duplicada` | `POST /api/mesas` con el nombre de otra mesa abierta (sin importar mayúsculas ni espacios en los bordes); trae `mesaId` de la que ya existe. Las mesas cerradas no cuentan (QA F-05) |
| 409 | `seleccion_bloqueada` | El comensal ya tocó "Listo" (R9); debe `desbloquear` antes de editar |
| 409 | `cobro_pagado_bloquea` | El cambio alteraría el monto de un comensal cuyo cobro ya está pagado o cubierto |
| 409 | `articulo_para_la_mesa` | Se intentó reclamar un artículo marcado "para toda la mesa" |
| 409 | `limite_alcanzado` | Máximo 200 artículos y 30 comensales por mesa |
| 409 | `cuenta_cambio` | La cuenta cambió mientras se generaba el cobro; el cobro se canceló, toca "Listo" otra vez |
| 409 | `mesa_no_cubierta` | `cerrar` sin cumplir R6 (trae `faltaCentavos`) |
| 409 | `mesa_sin_comensales` | `pagada-tradicional` en una mesa sin comensales (v1.6) |
| 409 | `mesa_con_pagos_reales` | `DELETE /api/mesas/:mesa` con un cobro `pagado` que pasó por Pey (v1.6) |
| 409 | `faltante_invalido` | `cubrir`/`tradicional` sobre un cobro que no es faltante o ya está cubierto |
| 409 | `reembolso_invalido` | `reembolsado` sobre un cobro que no tiene `requiereReembolso` (v1.3) |
| 429 | `demasiadas_peticiones` | Más de 30 peticiones por minuto (por mesa, IP y ruta) a `listo`, `desbloquear` o `cubrir`, que llaman a Pey (v1.4). Configurable con `LIMITE_PETICIONES_POR_MINUTO` |
| 429 | `demasiadas_peticiones` | También: más de 1200 peticiones por minuto y por IP a `/api` y `/webhooks` (`LIMITE_API_POR_MINUTO`), con `Retry-After: 60` (v1.16) |
| 429 | `demasiados_intentos` | 10 respuestas 401 desde la misma IP en 5 minutos: durante ese tiempo toda petición con credenciales de esa IP recibe 429, aunque el token sea correcto (v1.16) |
| 429 | `demasiadas_conexiones` | Más de 40 conexiones SSE abiertas desde la misma IP (v1.16) |
| 400 | `celular_requerido` | Con push CoDi (`requiereCelular`), `listo`, `reenviar` o `cubrir` sin `celular` (v1.8) |
| 409 | `cobro_vigente` | `reenviar` con la solicitud anterior todavía vigente (v1.8) |
| 422 | `celular_rechazado` | Pey no pudo enviar el push a ese número; el cobro queda `error` y el comensal queda sin bloquear para probar otro (v1.8) |
| 502 | `pey_no_disponible` | El puerto de cobros falló al crear el cobro; el cobro queda `error` y el comensal vuelve a no estar "Listo" |

## Modelo

**Mesa.estado**: `abierta` (se captura y se elige) → `pagando` (al menos un comensal está "Listo") → `cerrada` (R6). `pagando` vuelve a `abierta` si todos desbloquean. `cerrada` es final.

**Cobro.estado** (un Mensaje de Cobro CoDi con monto fijo, R5):

| De | A | Cuándo |
|---|---|---|
| (nuevo) | `pendiente` | "Listo" o "cubrir": se crea el cobro y se pide al puerto |
| `pendiente` | `pagado` | `registrarPago` (webhook) |
| `pendiente` | `expirado` | Pasan 10 min sin pago (R7, lo hace Mesa) o el webhook avisa que expiró |
| `pendiente` | `cancelado` | El comensal desbloquea o cambia la cuenta (R9) |
| `pendiente` | `error` | El puerto o Pey lo rechazan |
| `expirado`, `cancelado`, `error` | `pagado` | Pago tardío (llegó el webhook después). Si ese dinero ya no hace falta queda `requiereReembolso: true` y **no cuenta** para R6; el faltante conserva su cobertura (tradicional o de otro comensal), que es lo que cuenta, y `pagadoCentavos + faltaCentavos` siempre suma la cuenta con propinas |

Un comensal tiene a lo sumo **un cobro vigente propio** (el último que no esté `cancelado` y no sea de cobertura). Los cobros de cobertura (`cubreCobroId` distinto de `null`) los paga quien cubre, por la parte de otro.

**Cobertura de un faltante (R7)**: un cobro vigente `expirado` o `error` es un *faltante*. Se cubre de dos maneras: (a) otro comensal (o el mismo) llama `cubrir` y se crea un cobro nuevo con `cubreCobroId`; (b) el mesero lo cobra a la manera tradicional (`tradicional`: `efectivo` o `tarjeta`). Un faltante tiene como mucho una cobertura activa. Si el cobro de cobertura expira, falla o se cancela, la cobertura se anula y el faltante vuelve a quedar libre.

**R6 (cierre)**: la mesa cierra sola cuando **todos** los comensales están "Listo" y la parte de cada uno quedó satisfecha: su cobro vigente `pagado` (y no `requiereReembolso`), o su faltante cubierto (cobro de cobertura `pagado` o cobro tradicional registrado). Equivale a que lo cubierto sume el total de la cuenta más propinas. Un comensal sin consumo y con propina 0 (total 0) no genera cobro y cuenta como satisfecho al tocar "Listo".

**Snapshot (R9)**: al tocar "Listo" se guardan consumo, propina y total del comensal (`snapshot*` en el cobro). Cualquier cambio que altere ese total (reclamos o propina de otros, artículos, comensales nuevos, "para toda la mesa") **cancela el cobro pendiente y desbloquea** al comensal para que vuelva a tocar "Listo" (SSE: `cobro_cancelado` y `comensal_desbloqueado`). Si el cambio alteraría el monto de alguien que ya pagó o está cubierto, se rechaza con `409 cobro_pagado_bloquea` y no se cambia nada.

**Expiración (R7)**: cada cobro vence 10 min (10 min fijos) después de crearse. Mesa lo marca `expirado` y lo cancela en el puerto. El estado se actualiza al leer la mesa y cada 30 s en el servidor.

## Objetos

```jsonc
// Cobro (público: sin enlace ni QR ni id de Pey)
{ "id": "k3J9xQ2a", "comensalId": "ana", "montoCentavos": 20350,
  "consumoCentavos": 18500, "propinaCentavos": 1850,
  "estado": "pendiente",            // pendiente | pagado | expirado | cancelado | error
  "cubreCobroId": null,             // id del cobro expirado que este cobro cubre
  "requiereReembolso": false,
  "comisionCentavos": null,         // v1.8: comisión que Pey sumó al pagador en un enlace (amountBreakdown.fee); no cuenta para R6
  "reembolsadoEn": null,            // v1.3: cuándo el mesero devolvió un pago tardío
  "expiraEn": "2026-12-12T18:40:00.000Z", "creadoEn": "…", "pagadoEn": null }
// AlertaPago (v1.4): un pago que Mesa no aplicó sola
{ "eventoId": "wh_…", "cobroId": "k3J9xQ2a", "comensalId": "ana",
  "tipo": "duplicado",              // duplicado: otro pago (otro webhook-id) a un cobro ya pagado | monto_distinto
  "montoCentavos": 20350,           // lo que Pey dice que se cobró
  "esperadoCentavos": 20350,        // el monto del cobro
  "recibidoEn": "…", "resueltaEn": null }
// CobroPropio (solo en la vista del comensal): lo anterior más
{ "enlace": "https://…" , "qr": "…",   // ambos pueden ser null (puerto por omisión). Con PEY_MEDIO=link: enlace de pago y qr null; con qr: al revés (v1.7)
  "medio": "push_notification",                        // v1.8: "push_notification" | "link" | "qr" | null (cobros anteriores a la v1.8 o sin Pey)
  "celularFinal": "1234" }              // v1.8: solo con push_notification, últimos 4 dígitos ("Enviado al ****1234"); el número completo no se guarda

// Faltante
{ "cobroId": "k3J9xQ2a", "comensalId": "beto", "montoCentavos": 23650,
  "cobertura": null }               // o { "tipo": "comensal", "comensalId": "carla", "cobroId": "…" }
                                    // o { "tipo": "tradicional", "metodo": "efectivo" }
```

`cuenta` es la salida de `calcularCuenta` (`src/reglas/cuenta.ts`): `{ comensales: [{ comensalId, consumoCentavos, propinaBps, propinaCentavos, totalCentavos, partes: [{ articuloId, nombre, montoCentavos, origen, entre }] }], consumoCentavos, propinaCentavos, totalCentavos }`. `origen`: `reclamado` (R1), `mesa` ("para toda la mesa", R2) o `sin_reclamar` (se reparte entre todos, R3). Sin comensales, `comensales` va vacío y los totales en 0.

## Rutas del mesero 🔒

### `POST /api/mesas` · abrir mesa
Petición: `{ "nombre": "Mesa 4", "comensalesEsperados": 3, "articulos": [{ "nombre": "Tacos", "montoCentavos": 12000 }] }` (`articulos` y `comensalesEsperados` opcionales). Con `comensalesEsperados`, la mesa no cierra sola hasta que se hayan unido tantos comensales (evita que el primero en pagar cierre una mesa a la que aún no llegan los demás); `POST …/cerrar` del mesero lo ignora.
`201`: `{ "mesa": {id, nombre, estado, creadaEn, cerradaEn}, "articulos": [...], "rutaComensal": "/m/<id>" }`. El QR de la mesa apunta a `rutaComensal`.

### `POST /api/mesas/:mesa/articulos` · capturar artículo
Petición: `{ "nombre": "Nachos", "montoCentavos": 9000 }` (monto entero ≥ 0, ≤ 10 000 000). `201`: `{ "articulo": {id, nombre, montoCentavos, paraTodaLaMesa} }`. Errores: `mesa_cerrada`, `cobro_pagado_bloquea`, `limite_alcanzado`.

### `PATCH /api/mesas/:mesa/articulos/:articulo` · corregir artículo
Petición: `{ "nombre"?: "…", "montoCentavos"?: 9500 }`. `200`: `{ "articulo": {…} }`. Mismos errores.

### `DELETE /api/mesas/:mesa/articulos/:articulo`
`200`: `{ "ok": true }`. Borra también sus reclamos. Mismos errores.

### `POST /api/mesas/:mesa/cobros/:cobro/tradicional` · faltante cobrado a la manera tradicional (R7)
Petición: `{ "metodo": "efectivo" | "tarjeta" }`. `:cobro` debe ser un faltante vigente (`expirado` o `error`) sin cobertura activa. `200`: `{ "faltante": {…}, "mesaCerrada": false }`. Errores: `faltante_invalido` (409: el cobro no es un faltante o ya está cubierto), `mesa_cerrada`. Evento SSE `faltante_cubierto` y, si completa el 100 %, `mesa_cerrada`.

### `POST /api/mesas/:mesa/pagada-tradicional` · el mesero cobró todo lo que falta (v1.6)
Petición: `{ "metodo": "efectivo" | "tarjeta" }` (otro valor: `400`). Para cada comensal cuya parte no está pagada ni cubierta (sin "Listo", cobro pendiente, vencido o con error) calcula su total (consumo más propina), lo bloquea ("Listo"), vence su cobro vivo si lo hay y registra su parte como cubierta de forma tradicional. Las partes ya `pagado` por CoDi no se tocan. Cada parte sin cobro vivo recibe un cobro `expirado` sin `peyId` (no hay dinero de Pey), con una cobertura `tradicional`; así `pagadoCentavos + faltaCentavos` sigue sumando la cuenta con propinas (R6), y después se corre el cierre R6 sin esperar `comensalesEsperados`. Pey no cancela cobros: si alguien paga después el QR vencido, queda como pago tardío con `requiereReembolso` y no cambia las cifras. `200`: `{ "mesaCerrada": true, "metodo", "registradoCentavos": 37950, "comensales": [{ "comensalId", "montoCentavos" }] }`. Errores: `mesa_cerrada` (409; repetirla no cambia nada), `mesa_sin_comensales` (409). Eventos SSE: `cobro_expirado` por cada cobro vencido, `faltante_cubierto` por comensal y `mesa_cerrada`.

### `DELETE /api/mesas/:mesa` · eliminar mesa (v1.6)
Sin cuerpo. Borra en una transacción la mesa con sus artículos, comensales, reclamos, cobros, coberturas, alertas y eventos de webhook. **Se conserva** (`409 mesa_con_pagos_reales`, "Esta mesa tiene pagos reales de Pey y se conserva como registro.") si algún cobro está `pagado` con `peyId`; una mesa cerrada de prueba, sembrada (`demo`) o pagada de forma tradicional sí se elimina. Los cobros pendientes se piden cancelar al puerto. `200`: `{ "ok": true }`; mesa inexistente: `404`. Evento SSE `mesa_eliminada` (los clientes que tenían la mesa abierta reciben `404` en su siguiente lectura; la app del comensal muestra "Esta mesa ya no existe"). Un webhook de Pey para un cobro borrado se registra como `no_encontrado`.

### `GET /api/panel/sesion` · validar el token (v1.3)
Sin cuerpo. `200`: `{ "ok": true }` con `PANEL_TOKEN`; con el acceso de un mesero (v1.15) devuelve `{ ok, rol: "mesero", mesero: { nombre }, turno }`, con `turno` = `{ activo, inicio, fin, mesas, restanteSeg, servidorMs }` (hora del servidor, para sincronizar el reloj); `401 token_invalido` o `503 panel_sin_configurar` como el resto de rutas 🔒. El panel lo usa al entrar, en lugar de adivinar con una escritura.

### `GET /api/mesas` · mesas recientes (v1.3)
Query opcional `?limite=` (entero 1 a 100; por omisión 20; otro valor: `400 peticion_invalida`). `200`: `{ "mesas": [{ "id", "nombre", "estado", "creadaEn", "comensales": 3, "pagadoCentavos", "faltaCentavos" }] }`, la más reciente primero. `pagadoCentavos` y `faltaCentavos` son los mismos de `GET /api/mesas/:mesa` (R6); una mesa sin comensales va en 0 y 0.

### `POST /api/mesas/:mesa/cobros/:cobro/reembolsado` · marcar un pago tardío como devuelto (v1.3)
Sin cuerpo. Solo para un cobro con `requiereReembolso: true`; si no: `409 reembolso_invalido`; cobro inexistente o de otra mesa: `404`. Pone `reembolsadoEn` (ISO) y responde `200`: `{ "cobro": Cobro }`. Idempotente: repetirlo devuelve el mismo `reembolsadoEn` y no emite otro evento. Funciona también con la mesa cerrada. No cambia R6 (el pago tardío nunca contó). Evento SSE `reembolso_resuelto`.

### `GET /api/mesas/:mesa/recibo` · recibo simbólico de la mesa 🔒 (v1.9)
Solo con la mesa cerrada; si no: `409 recibo_no_disponible`. `200`: `{ mesa: {id, nombre, creadaEn, cerradaEn}, comensales: Recibo[], consumoCentavos, propinaCentavos, totalCentavos, cobradoCentavos, porMedio: [{medio, montoCentavos, comensales}], alertas, generadoEn }`. `porMedio.medio` ∈ `codi_push`, `codi_qr`, `enlace`, `efectivo`, `tarjeta` (una parte cubierta por otro cuenta con el medio del cobro de quien la cubrió); la suma de `porMedio` es el total con propinas. Aquí cada `Recibo` lleva completos los datos de pago (incluida la clave de rastreo de quien cubrió). **No es un comprobante fiscal.**

### `POST /api/mesas/:mesa/cerrar` · cierre R6
Sin cuerpo. Cierra solo si R6 se cumple (idempotente: si ya está cerrada responde `200`). `200`: `{ "mesa": {…}, "cerrada": true }`. Si no: `409 mesa_no_cubierta` con `faltaCentavos`. El cierre también ocurre solo cuando `registrarPago` o `tradicional` completan el 100 %.

## Rutas del comensal (v1.17: token por comensal)

La vista de la mesa (`GET /api/mesas/:mesa`), `POST …/comensales` (unirse) y el SSE siguen abiertos a quien tenga el QR. Todo lo demás de esta sección actúa sobre **un** comensal y exige `X-Comensal-Token: <token que devolvió unirse>` de ESE comensal: `GET …/comensales/:comensal` y `…/recibo`, `PUT`/`DELETE …/reclamos/:articulo`, `PUT …/propina`, `POST …/listo`, `…/reenviar`, `…/desbloquear`, `PUT …/articulos/:articulo/para-toda-la-mesa` y `POST …/cobros/:cobro/cubrir` (aquí el comensal es el `comensalId` del cuerpo: quien cubre es quien paga). Alternativa: `X-Panel-Token` (PANEL_TOKEN, o acceso de mesero con turno vigente y la mesa en su turno), que puede leer y operar todo de sus mesas. Errores `403`: `token_comensal_invalido` (token ausente, de otro comensal o de otra mesa, o comensal que no existe: misma respuesta para no revelar qué ids hay) y `comensal_sin_token` (comensal anterior a la v12; ver Transición).

### `POST /api/mesas/:mesa/alertas/:evento/resuelta` · marcar una alerta de pago como resuelta 🔒 (v1.4)
Sin cuerpo. `:evento` es el `eventoId` de la alerta. Pone `resueltaEn` y responde `200`: `{ "alerta": AlertaPago }`. Idempotente. Alerta inexistente o de otra mesa: `404`. En el panel es "Marcar reembolsado" (duplicado) o "Marcar resuelto" (monto distinto). No cambia R6. Evento SSE `alerta_pago_resuelta`.

### `GET /api/mesas/:mesa` · estado de la mesa (público)
`200`:
```jsonc
{ "mesa": { "id", "nombre", "estado", "creadaEn", "cerradaEn" },
  "articulos":  [{ "id", "nombre", "montoCentavos", "paraTodaLaMesa" }],
  "comensales": [{ "id", "nombre", "orden", "listo", "propinaBps" }],
  "reclamos":   [{ "comensalId", "articuloId" }],     // en orden de reclamo (R8)
  "cuenta": { … },                                    // ver Objetos
  "cobros":     [ Cobro ],                            // todos, también cancelados
  "alertasPago": [ AlertaPago ],                      // v1.4: pagos duplicados o de monto distinto; las resueltas traen resueltaEn
  "faltantes":  [ Faltante ],
  "pagadoCentavos": 0, "faltaCentavos": 58300, "cerrada": false,
  "requiereCelular": true }                           // v1.8: true con push CoDi; la app pide el celular al tocar Listo
```
`404 no_encontrado`. Compatible con la versión anterior (mismos campos, más los nuevos).

### `POST /api/mesas/:mesa/comensales` · unirse
Petición: `{ "nombre": "Ana" }`. `201`: `{ "comensal": { id, nombre, orden, listo: false, propinaBps: 1000 }, "token": "<43 caracteres base64url, 256 bits>" }`. El `id` ya no basta: el `token` es la identidad del comensal en ese celular y **solo se entrega aquí** (en la base queda su SHA-256). La app guarda `id` y `token` por mesa en `localStorage` (`mesa:comensal:<mesa>` y `mesa:comensal-secreto:<mesa>`), así que recargar la página conserva la identidad; abrir el QR en otro celular crea otro comensal. Si el token se pierde, se vuelve a entrar con el nombre (otro comensal). Un comensal nuevo reparte lo no reclamado y lo "para toda la mesa" (R2, R3), así que puede cancelar cobros pendientes de otros (R9) o rechazarse con `cobro_pagado_bloquea`.

### `GET /api/mesas/:mesa/comensales/:comensal` · vista propia
`200`: `{ "comensal": {…}, "cuenta": CuentaComensal, "cobro": CobroPropio | null, "cobros": [CobroPropio], "mesa": { "id", "estado", "cerrada" } }`. `cobro` es el vigente; `cobros` incluye los de cobertura que este comensal pagó. Aquí (y solo aquí) van `enlace` y `qr`.

### `GET /api/mesas/:mesa/comensales/:comensal/recibo` · recibo simbólico del comensal (v1.9)
Con `X-Comensal-Token` (v1.17). Solo existe cuando su parte está pagada o cubierta (o es de $0); si no: `409 recibo_no_disponible` ("Tu recibo estará listo cuando tu parte esté pagada o cubierta."). `200` (`Recibo`):
```
{ folio,                       // id del cobro de Mesa (null si no hubo cobro)
  mesa: {id, nombre, creadaEn, cerradaEn}, comensal: {id, nombre},
  partes: [{nombre, montoCentavos, origen: "reclamado"|"mesa"|"sin_reclamar", entre, compartido}],
  consumoCentavos, propinaCentavos, totalCentavos,
  pago: { tipo: "pey", medio: "codi_push"|"codi_qr"|"enlace", metodoPago, pagadoEn, claveRastreo, bancoPagador, transaccionPey, montoCentavos }
      | { tipo: "cubierto_por_comensal", cubiertoPor: {comensalId, nombre}, pago: {…como pey…} }
      | { tipo: "tradicional", metodo: "efectivo"|"tarjeta" } | { tipo: "sin_cobro" },
  cubrio: [{comensalId, nombre, montoCentavos, pago}],   // partes de otros que este comensal pagó
  alertas: [{tipo: "duplicado"|"monto_distinto"|"pago_tardio", montoCentavos, resuelta}],   // devoluciones
  generadoEn }
```
Fechas en ISO UTC; las interfaces las muestran en hora de CDMX. `claveRastreo`, `bancoPagador`, `transaccionPey`, `metodoPago` y `pagadoEn` valen `null` si Pey no los mandó. `pagadoEn` es el `datePaid` de Pey cuando existe (si no, cuándo Mesa registró el pago). En `cubierto_por_comensal` esta ruta pública deja en `null` la clave de rastreo, el banco y la transacción de quien cubrió (son de otra persona). `medio: "enlace"` puede ser tarjeta: usa `metodoPago`, no lo des por CoDi. Nunca se guarda la CLABE ni el celular completo. **No es un comprobante fiscal.**

### `PUT /api/mesas/:mesa/comensales/:comensal/reclamos/:articulo` · reclamar
Sin cuerpo; idempotente. `200`: `{ "reclamos": [{ comensalId, articuloId }] }` (los de la mesa). Errores: `seleccion_bloqueada`, `articulo_para_la_mesa`, `cobro_pagado_bloquea`, `mesa_cerrada`.

### `DELETE /api/mesas/:mesa/comensales/:comensal/reclamos/:articulo` · soltar
Idempotente. Misma respuesta y errores (salvo `articulo_para_la_mesa`).

### `PUT /api/mesas/:mesa/articulos/:articulo/para-toda-la-mesa` · marcar R2
Petición: `{ "comensalId": "ana", "valor": true }` (`comensalId`: quien lo hace, debe existir). Marcar quita los reclamos del artículo; el monto se reparte entre todos. `200`: `{ "articulo": {…} }`. Errores: `cobro_pagado_bloquea`, `mesa_cerrada`.

### `PUT /api/mesas/:mesa/comensales/:comensal/propina` · propina (R4)
Petición: **exactamente uno** de `{ "propinaBps": 1500 }` o `{ "propinaCentavos": 1234 }` (v1.3; entero de 0 a 10 000 000). Con `propinaCentavos` se guarda el monto exacto, sin redondeo a puntos base, y manda hasta que el comensal vuelva a mandar `propinaBps`; el consumo puede cambiar y el monto no. `comensal.propinaFijaCentavos` trae ese monto (o `null`), y `cuenta.propinaBps` queda como el porcentaje equivalente redondeado, solo informativo. Ambos o ninguno: `400`. `200`: `{ "comensal": {…}, "cuenta": CuentaComensal }`. Error `seleccion_bloqueada` si ya está "Listo".

### `POST /api/mesas/:mesa/comensales/:comensal/listo` · "Listo" (R5, R9)
Cuerpo (v1.8): `{ "celular": "5512345678" }`, obligatorio si `requiereCelular` (acepta espacios, guiones y paréntesis; 10 dígitos, sin +52; si no, `400 peticion_invalida`; si falta, `400 celular_requerido`). Con otro medio se ignora. Calcula la cuenta, guarda el snapshot, bloquea la selección y pide el cobro al puerto. Idempotente: si ya estaba "Listo" responde `200` con el cobro vigente. `201` (nuevo) o `200`: `{ "comensal": {…}, "cuenta": CuentaComensal, "cobro": CobroPropio | null }` (`cobro` es `null` solo si el total es 0). Errores: `celular_requerido` (400), `celular_rechazado` (422), `pey_no_disponible` (502), `mesa_cerrada`.

### `POST /api/mesas/:mesa/comensales/:comensal/reenviar` · reenviar la solicitud de pago (v1.8)
Petición: `{ "celular": "5512345678" }`. Solo si el cobro vigente venció o falló: cancela lo local (como `desbloquear`) y vuelve a tocar "Listo" con el celular. Con un cobro `pendiente` responde `409 cobro_vigente` y no llama a Pey, así nunca hay dos solicitudes vivas del mismo comensal. Misma respuesta y errores que `listo`, más `cobro_pagado_bloquea` (409) si su parte ya está pagada o cubierta.

### `POST /api/mesas/:mesa/comensales/:comensal/desbloquear` · editar de nuevo / regenerar (R9)
Sin cuerpo. Cancela el cobro `pendiente` (también en el puerto) y quita el bloqueo; luego vuelve a tocar "Listo" para generar un cobro nuevo. `200`: `{ "comensal": {…}, "cobroCancelado": "<id>" | null }`. Errores: `cobro_pagado_bloquea` (409: su cobro ya está pagado o cubierto), `mesa_cerrada`. Si su cobro está `expirado` o `error` sin cubrir, desbloquear también es válido.

### `POST /api/mesas/:mesa/cobros/:cobro/cubrir` · cubrir un faltante (R7)
Petición: `{ "comensalId": "carla", "celular": "…" }` (`celular` solo con `requiereCelular`, v1.8; quien paga; puede ser el mismo del faltante). `:cobro` es un faltante vigente sin cobertura. Crea un cobro nuevo por el mismo monto, `cubreCobroId = :cobro`. `201`: `{ "cobro": CobroPropio, "faltante": {…} }`. Errores: `faltante_invalido` (409), `pey_no_disponible` (502), `mesa_cerrada`. Nota de producto: cubrir a otro genera una deuda privada entre ellos (AGENTS.md §3.3, pendiente).

## Tiempo real · `GET /api/mesas/:mesa/eventos`

Server-Sent Events (`text/event-stream`), sin token. Cada mensaje: `id: <n>`, `event: <nombre>`, `data: <json>`. Envía un comentario `: ping` cada 25 s. Al conectar emite `event: conectado`. Si se cae la conexión, `EventSource` reconecta solo; **al reconectar y al recibir cualquier evento, vuelve a pedir `GET /api/mesas/:mesa`** (los eventos son avisos, la fuente de verdad es el GET). No hay repetición de eventos perdidos.

`data` siempre trae `{ "mesaId", "en": "<ISO>" }` más:

| Evento | Campos extra |
|---|---|
| `conectado` | — |
| `comensal_unido` | `comensalId`, `nombre` |
| `reclamo_cambiado` | `comensalId`, `articuloId`, `reclamado` (bool) |
| `articulo_cambiado` | `articuloId`, `accion` (`creado`/`editado`/`borrado`/`para_toda_la_mesa`/`sin_para_toda_la_mesa`) |
| `propina_cambiada` | `comensalId`, `propinaBps`, `propinaCentavos` (v1.3) |
| `listo` | `comensalId`, `cobroId` (o `null`) |
| `comensal_desbloqueado` | `comensalId` |
| `cobro_creado` | `cobroId`, `comensalId`, `montoCentavos`, `cubreCobroId` |
| `cobro_pagado` | `cobroId`, `comensalId`, `requiereReembolso` |
| `cobro_expirado` | `cobroId`, `comensalId` |
| `cobro_cancelado` | `cobroId`, `comensalId`, `motivo` (`desbloqueo`/`cuenta_cambio`/`pey`) |
| `cobro_error` | `cobroId`, `comensalId` |
| `faltante_cubierto` | `cobroId` (el faltante), `tipo` (`comensal`/`tradicional`), `comensalId?`, `cobroCoberturaId?`, `metodo?` |
| `reembolso_resuelto` | `cobroId`, `comensalId` (v1.3) |
| `pago_duplicado` | `cobroId`, `comensalId`, `eventoId`, `montoCentavos`, `esperadoCentavos` (v1.4) |
| `pago_monto_distinto` | igual que `pago_duplicado` (v1.4) |
| `alerta_pago_resuelta` | `eventoId`, `cobroId`, `comensalId` (v1.4) |
| `mesa_cerrada` | — |
| `mesa_eliminada` | — (v1.6) |

Los ocho primeros acordados son `comensal_unido`, `reclamo_cambiado`, `listo`, `cobro_creado`, `cobro_pagado`, `cobro_expirado`, `faltante_cubierto` y `mesa_cerrada`; el resto son avisos adicionales.

## Puerto de cobros y webhook (para `src/pey/`)

Definidos en `src/api/puertos.ts` y `src/api/servicio.ts`.

```ts
interface PuertoCobros {
  crearCobro(p: { cobroId: string; mesaId: string; comensalId: string; comensalNombre: string;
                  montoCentavos: number; concepto: string; expiraEn: string }): Promise<CobroCreado>;
  cancelarCobro(p: { cobroId: string; peyId: string | null }): Promise<void>;
}
type CobroCreado = { peyId: string | null; enlace: string | null; qr: string | null; medio?: "push_notification" | "link" | "qr"; codiId?: string | null };  // v1.8
// PeticionCobro suma `celular?` (solo push); PuertoCobros suma `requiereCelular?: boolean`. ErrorCobro(mensaje, "celular_rechazado") → 422.
```

- `crearCobro` debe lanzar si Pey rechaza; Mesa deja el cobro en `error` (502 al comensal). `cobroId` es la referencia de Mesa (úsala como idempotencia/referencia en Pey). `cancelarCobro` es de mejor esfuerzo: si lanza, Mesa lo registra y sigue; un pago posterior queda como `requiereReembolso`.
- La implementación por omisión (`puertoSinPey`) deja el cobro `pendiente` sin referencia, enlace ni QR. **No es una integración con Pey** y no debe usarse en la demo.
- Hook del webhook (idempotente, con el cierre R6 dentro):
  `servicio.registrarPago(cobroId, eventoId, { montoCentavos?, comisionCentavos? })` → `{ resultado: "aplicado" | "repetido" | "duplicado" | "no_encontrado" | "monto_distinto", mesaCerrada: boolean }`. `eventoId` es la llave de idempotencia del pago: `tx:<transactionId>` de Pey (la misma para el webhook y para la conciliación por consulta) o, si el evento no trae `transactionId`, el `webhook-id`; se guarda en `eventos_webhook` y un `eventoId` repetido devuelve `repetido` sin tocar nada. Si `montoCentavos` no coincide con el cobro, no se marca pagado (`monto_distinto`) y queda una `AlertaPago`. Un pago con otro `eventoId` sobre un cobro ya `pagado` (el QR de Pey admite varios pagos hasta que expira) es `duplicado`: queda una `AlertaPago` para devolverlo y no cuenta para R6. Pago sobre un cobro `expirado`/`cancelado`/`error` ver Modelo.
  `servicio.registrarFallo(cobroId, eventoId, "expirado" | "error" | "cancelado")` para avisos de Pey del mismo tipo.
- Se obtiene el servicio por `crearApp(db, { puerto, panelToken, extensiones: [(app, servicio) => …] })`; las extensiones se registran encapsuladas (ahí va la ruta del webhook, con su propio parser de cuerpo crudo para verificar `webhook-signature`).

## Ejemplo: mesa de AGENTS.md §3.4

```text
POST   /api/mesas  (🔒)  {"nombre":"Mesa 4","articulos":[{"nombre":"Tacos","montoCentavos":12000},{"nombre":"Hamburguesa","montoCentavos":15000},
                          {"nombre":"Ensalada","montoCentavos":11000},{"nombre":"Nachos","montoCentavos":9000},{"nombre":"Postre","montoCentavos":6000}]}
POST   /api/mesas/:m/comensales  {"nombre":"Ana"} / "Beto" / "Carla"
PUT    …/comensales/ana/reclamos/tacos        PUT …/beto/reclamos/hamburguesa     PUT …/carla/reclamos/ensalada
PUT    …/comensales/ana/reclamos/nachos       PUT …/beto/reclamos/nachos          (el postre queda sin reclamar: R3)
POST   …/comensales/ana/listo   → 201 cobro 20350 (consumo 18500 + propina 1850)
POST   …/comensales/beto/listo  → 201 cobro 23650 (21500 + 2150)
POST   …/comensales/carla/listo → 201 cobro 14300 (13000 + 1300)
(webhooks) registrarPago ×3 → R6: 20350 + 23650 + 14300 = 58300 → evento mesa_cerrada, mesa.estado = "cerrada"
```

Si el cobro de Carla vence a los 10 min: `cobro_expirado`; Ana llama `POST …/cobros/<cobroCarla>/cubrir {"comensalId":"ana"}` (cobro de 14300 con `cubreCobroId`); al pagarse, la mesa cierra. Si nadie cubre, el mesero cobra y llama `POST …/cobros/<cobroCarla>/tradicional {"metodo":"efectivo"}`.

## Panel del restaurante y API para POS (v1.10)

Rutas bajo `/api` para el dueño o gerente (`app/restaurante/`, `/restaurante`). Explicación y límites en [`restaurante.md`](restaurante.md). Todas exigen `X-Restaurante-Token: <RESTAURANTE_TOKEN>` (o `Authorization: Bearer …`): `503 restaurante_sin_configurar` si el servidor no lo tiene, `401 token_invalido` si falta o no coincide. El token del mesero no sirve aquí ni al revés. Errores como siempre: `{ "error", "codigo" }`.

Rangos: `desde` y `hasta` son `AAAA-MM-DD` (día de CDMX, `hasta` inclusivo) o un instante ISO 8601 con zona. Máximo 366 días. Inválido: `400 peticion_invalida`.

| Ruta | Qué hace |
|---|---|
| `GET /api/restaurante/sesion` | `{ ok: true }` si el token vale |
| `GET /api/restaurante/resumen?desde&hasta` | Analíticas de adopción (sin parámetros: hoy). `sinDatos: true` y cifras `null` si no hay mesas. Campos: `rango`, `mesas {total, abiertas, cerradas}`, `comensales`, `cobradoCentavos`, `codiCentavos`, `tradicionalCentavos`, `adopcionCodiBps`, `desglose[{medio, cobros, montoCentavos}]`, `ticketPromedioCentavos`, `propinaPromedioCentavos`, `propinaPromedioBps`, `tiempoPromedioCierreSeg`, `cobrosVencidos`, `reembolsosPendientes {cobros, montoCentavos}`, `porDia[{dia, mesas, codiCentavos, tradicionalCentavos}]` |
| `GET /api/restaurante/platillos?desde&hasta` | Ranking de platillos del menú: `platillos[{menuId, nombre, veces, ingresoCentavos, vecesAnterior, ingresoAnteriorCentavos, variacionBps, tendencia}]`, `anterior` (el periodo de comparación) `sinDatos`, `dias` (los días CDMX del rango) y, por platillo, `porDia` (pedidos de cada día, alineado con `dias`; suma = `veces`) y `archivado` |
| `GET /api/restaurante/platillos/:id/estimacion` | Historial de 28 días completos más hoy (`historial[{dia, pedidos, parcial}]`; hoy es `parcial: true` y no entra al cálculo) y **estimación** de los próximos 7 días: `proyeccion[{dia, estimado, min, max}]` (pedidos por día; `min`/`max` = ± una desviación estándar, `min` nunca baja de 0). `metodo` lo describe en una línea: promedio por día de la semana de los últimos 28 días completos. **No es IA ni aprendizaje automático.** Si hay menos de `minimos.diasConPedidos` (7) días con pedidos o menos de `minimos.pedidos` (10) pedidos en la ventana, `suficiente: false` y `proyeccion: null`, con lo que se lleva en `llevas`. Se calcula en cada petición, así que refleja los pedidos nuevos. Sirve también para platillos archivados. `404` si el platillo no existe |
| `GET /api/restaurante/menu` | Todos los platillos `{id, nombre, precioCentavos, moneda, categoria, activo, idExterno, creadoEn, usos, archivadoEn}` (solo los vigentes; `usos` = artículos de mesas que lo usan), `archivados` (los archivados, mismos campos), más `monedas` (las aceptadas) y `porMoneda` (cuántos platillos hay en cada una; no se suman precios de monedas distintas) |
| `POST /api/restaurante/menu` | Crea (`201 { platillo }`). Cuerpo: `nombre`, `precioCentavos` (> 0), `moneda?` (ISO 4217, por omisión `MXN`), `categoria?`, `activo?`. Moneda fuera de la lista o precio con centésimas en `JPY`: `400`. Nombre ya usado (sin distinguir mayúsculas): `409 platillo_duplicado` |
| `PATCH /api/restaurante/menu/:id` | Cambia uno o más de esos campos (incluida `moneda`), con las mismas validaciones; `404` si no existe |
| `DELETE /api/restaurante/menu/:id` | `{ ok, archivado }`: si el platillo **nunca se usó** en una mesa se borra de verdad (`archivado: false`); si ya hay artículos que lo usan se **archiva** (`archivado: true`: `archivadoEn` con la fecha, queda inactivo, no se ofrece en ningún menú y conserva historial, ranking y gráficas) |
| `POST /api/restaurante/menu/:id/restaurar` | Saca un platillo de archivados y lo deja activo: `{ platillo }`. `409 platillo_no_archivado` si no lo estaba |
| `POST /api/restaurante/menu/importar` | Cuerpo `{ csv, confirmar? }`. Sin `confirmar: true` solo valida y devuelve la vista previa. Respuesta `{ filas[{fila, accion: "crear"\|"actualizar"\|null, platillo, error}], validas, errores, guardado, creados, actualizados }`. Con errores y `confirmar: true`: `422 csv_con_errores` y no se guarda nada |
| `GET /api/restaurante/pey` | Estado de Pey: `configurado`, `modo`, `medio`, `apiKey` (sí/no), `secretoWebhook` (sí/no), `urlWebhook`, `webhookPos {configurado, host}`. Nunca devuelve secretos |
| `GET /api/pos/v1/mesas?desde&hasta&estado&limite&pagina` | Mesas para un POS. `estado`: `abierta`, `pagando` o `cerrada`. `{ version: "v1", pagina, limite, total, hayMas, mesas[] }` |
| `GET /api/pos/v1/mesas/:id` | `{ version: "v1", mesa }` |
| `POST /api/pos/v1/menu` | Cuerpo `{ platillos: [{ idExterno?, nombre, precio, categoria?, activo? }] }` (`precio` en pesos con punto decimal; máximo 1000). Sincroniza sin duplicar; un platillo archivado con el mismo `idExterno` o nombre se restaura. `422 menu_con_errores` con el detalle por fila si alguna falla (no se guarda nada) |

**Mesa para POS** (`mesa`): `folio`, `id`, `nombre`, `estado`, `creadaEn`, `cerradaEn`, `articulos[{id, nombre, montoCentavos, paraTodaLaMesa, menuId, reclamadoPor[]}]`, `comensales[{id, nombre, consumoCentavos, propinaCentavos, totalCentavos, pagos[{cobroId, medio, montoCentavos, pagadoPorComensalId, pagadoEn}]}]`, `totales {consumoCentavos, propinaCentavos, totalCentavos, cobradoCentavos, codiCentavos, tradicionalCentavos, pendienteCentavos}`. `medio`: `codi_push`, `codi_enlace`, `codi_qr`, `cubierto_por_comensal`, `efectivo`, `tarjeta`. En un cobro tradicional `cobroId` y `pagadoEn` son `null`.

**Menú en el panel del mesero 🔒:** `GET /api/menu` (con `X-Panel-Token`) devuelve los platillos activos **en MXN** `{id, nombre, precioCentavos, categoria}` y `omitidos` (cuántos activos quedaron fuera por estar en otra moneda). `POST /api/mesas` (en cada artículo) y `POST /api/mesas/:mesa/articulos` aceptan `{ "menuId": "<id>" }` en lugar de `nombre` y `montoCentavos`: el nombre y el precio salen del menú (`404` si el platillo no existe o está inactivo; `400 moneda_no_cobrable` si está en otra moneda que no sea MXN). La captura libre no cambia.

**Monedas (v1.11):** `moneda` es un código ISO 4217 de esta lista: `MXN` (por omisión), `USD`, `EUR`, `JPY`, `GBP`, `CNY`, `AUD`, `CAD`, `CHF`, `HKD`, `SGD`. `precioCentavos` siempre va en centésimas de la unidad; en `JPY` (sin decimales) debe ser múltiplo de 100 (¥1,200 = `120000`). CoDi y Pey cobran **solo en pesos mexicanos** (`docs/pey.md`: `amount` es "Monto en MXN") y Mesa **no tiene tipo de cambio ni convierte**: un platillo en otra moneda se guarda, se importa, se exporta al POS y se ve en el panel del restaurante, pero no se puede agregar a una mesa. El CSV y `POST /api/pos/v1/menu` aceptan una columna o campo `moneda` opcional (por omisión `MXN`; se acepta en minúsculas).

**Conexión con el POS (v1.12)** 🔐 token del restaurante. Contrato del aviso: [`contrato-pos.md`](contrato-pos.md) (`mesa.pos.v1`).

| Ruta | Qué hace |
|---|---|
| `GET /api/restaurante/pos` | `{ version: "mesa.pos.v1", origen: "panel"\|"entorno"\|"ninguno", activo, url, host, apiKey {configurada, ultimos4}, hmac {configurado}, identificadorMesa: "numero"\|"nombre", incluirPropinas, incluirNombres, restauranteNombre, llavePos {publicaPem, huella}, llaveMesa {algoritmo: "ML-DSA-65", huella, publicaPem} \| null, secretos {puedeGuardar, motivo}, transito {grupos, tlsMinimo} }`. Nunca devuelve una API key ni una llave privada. `host` solo si el aviso está encendido |
| `PUT /api/restaurante/pos` | Cambia solo lo que mandes: `activo`, `url` (https, sin usuario ni contraseña, sin IP interna; `""` la borra), `apiKey` (8 a 512 caracteres visibles; `null` la borra), `hmacSecreto` (igual; compatibilidad opcional), `identificadorMesa`, `incluirPropinas`, `incluirNombres`, `restauranteNombre`, `llavePosPublica` (PEM SPKI ML-DSA-65; `null` la borra). Devuelve lo mismo que el GET. `400` si un valor no vale o si activas sin URL; `409 sin_llave_maestra` si mandas un secreto o activas el aviso sin `MESA_LLAVE_MAESTRA` en el servidor |
| `POST /api/restaurante/pos/prueba` | Un intento, sin reintentos, con un evento de ejemplo (`prueba: true`) aunque el aviso esté apagado: `{ eventoId, ok, status, ms, tls {protocolo, grupo} \| null, error, host, firmaMesa }`. `400` sin URL; `409 sin_llave_maestra` sin llave maestra |

**Aviso al cerrar una mesa:** `POST` a la URL guardada con el evento `mesa.cerrada`, la API key en `Authorization: Bearer`, y las cabeceras `Mesa-Evento-Id`, `Mesa-Timestamp`, `Mesa-Firma` (ML-DSA-65 de `"<id>.<timestamp>.<cuerpo>"`), `Mesa-Llave` y `Mesa-Algoritmo`; `X-Mesa-Firma` (HMAC-SHA256) solo si hay secreto HMAC. TLS 1.3 mínimo con X25519MLKEM768 preferido. Sin configuración guardada vale el respaldo `POS_WEBHOOK_URL`/`POS_WEBHOOK_SECRETO` (y `POS_WEBHOOK_API_KEY` opcional). **Cambio de forma:** el aviso ya no es `{ version: "v1", evento: "mesa_cerrada", eventoId, mesa }` sino el evento de `contrato-pos.md`; `GET /api/pos/v1/mesas[/:id]` no cambia.

**Entrada firmada del POS:** `GET /api/pos/v1/mesas[/:id]` y `POST /api/pos/v1/menu` aceptan, además del token, `Pos-Timestamp` + `Pos-Firma` (ML-DSA-65 con la llave registrada en `llavePosPublica`; `401 firma_invalida` si no vale, es vieja o se repite). Ver `contrato-pos.md` §4.

## Registro de cambios

| Versión | Fecha | Cambio |
|---|---|---|
| v1 | 2026-12-12 | Contrato inicial congelado (issues #6 y #7). |
| v1.1 | 2026-12-12 | Aclaraciones antes de que nadie construya encima, sin romper v1: `comensalesEsperados` opcional al abrir mesa (la mesa no cierra sola con menos comensales unidos); códigos `cuenta_cambio`, `mesa_no_cubierta` y `faltante_invalido` en la tabla; motivo `pey` en `cobro_cancelado`; `PANEL_TOKEN` y `DB_PATH`. `Mesa` trae `comensalesEsperados`. Los ids de artículo son los de la respuesta de `POST /api/mesas`, no el nombre. |
| v1.2 | 2026-12-12 | Sin cambios al contrato: `src/pey/` implementa el puerto (QR CoDi, `expiration` 600 s, `cancelarCobro` solo local) y registra `POST /webhooks/pey` (firma Standard Webhooks; 401 si falla, 503 sin secreto, 400 con cuerpo no JSON; 200 en lo demás, también `repetido`). Con `PEY_MODO=doble` existe además `POST /dev/pey/pagar/:cobroId` (nunca en producción). |
| v1.3 | 2026-12-12 | Aditivo, sin romper v1. **Corrección R6:** un pago tardío (`requiereReembolso`) sobre un faltante ya cubierto (cobro tradicional o cobro de otro comensal) ya no borra la cobertura: antes la mesa cerraba con `faltaCentavos` y `pagadoCentavos` incoherentes (por ejemplo falta $110 y pagado $0). Rutas nuevas 🔒: `GET /api/panel/sesion`, `GET /api/mesas`, `POST …/cobros/:cobro/reembolsado` (campo `reembolsadoEn` en `Cobro`, código `reembolso_invalido`, evento `reembolso_resuelto`). `PUT …/propina` acepta también `propinaCentavos` (uno de los dos); `comensal.propinaFijaCentavos`; el evento `propina_cambiada` suma `propinaCentavos`. Esquema SQLite a user_version 2 (migración automática de bases v1). |
| v1.4 | 2026-12-12 | Aditivo, sin romper v1. **Pago duplicado:** otro pago (otro `webhook-id`) sobre un cobro ya pagado ya no se ignora: se guarda como `AlertaPago` `duplicado`, no cuenta para R6 y se avisa. **Monto distinto:** también deja `AlertaPago` (`monto_distinto`); el cobro sigue sin pagarse. Campo `alertasPago` en `GET /api/mesas/:mesa`; ruta 🔒 `POST …/alertas/:evento/resuelta`; eventos `pago_duplicado`, `pago_monto_distinto` y `alerta_pago_resuelta`. Código `429 demasiadas_peticiones` en `listo`, `desbloquear` y `cubrir`. Esquema SQLite a user_version 3 (tabla `alertas_pago`, migración automática). |
| v1.5 | 2026-12-15 | Sin cambios de rutas ni objetos. **Llave de pago:** el webhook de Pey ahora usa `tx:<transactionId>` como `eventoId` de `registrarPago` (antes el `webhook-id`; sin `transactionId` sigue el `webhook-id`). **Conciliación por consulta:** `servicio.cobrosAConciliar()` y `src/pey/conciliacion.ts` consultan `GET /transaction/codi/qr/{id}` cada `PEY_CONSULTA_CADA_SEG` s (15 por omisión, 0 la apaga, solo modo real) y aplican los pagos `PAID` con la misma llave, así el mismo pago por webhook y por consulta no genera `AlertaPago` `duplicado`. Panel del mesero (solo UI): muestra el Total, sin propinas. |
| v1.6 | 2026-12-15 | Rutas nuevas 🔒: `POST /api/mesas/:mesa/pagada-tradicional` (el mesero cobró todo lo que falta, con `metodo`) y `DELETE /api/mesas/:mesa` (solo sin pagos reales de Pey). Errores nuevos: `mesa_sin_comensales`, `mesa_con_pagos_reales`. Evento SSE `mesa_eliminada`. Sin cambios de esquema (sigue `user_version` 3). Panel: botones "Marcar mesa como pagada" y "Eliminar mesa"; app del comensal: "Esta mesa ya no existe". |
| v1.7 | 2026-12-15 | Cobro por link de pago de Pey (`POST /payment-link/create`) como medio por omisión (`PEY_MEDIO=link\|qr`, `MESA_URL_PUBLICA`). `CobroPropio.enlace` trae la URL https de pago y `qr` es null; un cobro usa un solo medio. El webhook `payment_link.status_updated` con `status: PAID` llama a `registrarPago` con `tx:<transactionId>` (PROCESSING y PARTIAL se ignoran); la conciliación consulta `GET /payment-link/{id}` para cobros con `enlace`. Nuevo: error `502 pey_no_disponible` con el mensaje "Falta configurar la URL pública de Mesa…" si falta `MESA_URL_PUBLICA`. El link no expira ni se cancela en Pey: R7 sigue por el reloj de Mesa y el pago posterior es pago tardío. Sin cambios de esquema (sigue `user_version` 3). |
| v1.8 | 2026-12-15 | Cobro por push CoDi de Pey (`POST /codi/pn`) como medio por omisión (`PEY_MEDIO=push_notification\|link\|qr`; `MESA_URL_PUBLICA` ya no es obligatoria con `push_notification`). Nuevo: `celular` en `listo`, `cubrir` y la ruta `reenviar`; `GET /api/mesas/:mesa` trae `requiereCelular`; `CobroPropio.medio` y `celularFinal` (solo últimos 4 dígitos; el número completo no se guarda ni se registra); `Cobro.comisionCentavos` (comisión de Pey en enlaces, solo informativa). Errores nuevos: `celular_requerido` (400), `celular_rechazado` (422), `cobro_vigente` (409). El webhook `codi.pn.payment_received` ubica el cobro por `metadata.externalMetadata.cobroId` o por `transactionId` = `pey_id`; la conciliación consulta `GET /transaction/{id}`. Esquema: `user_version` 4 (aditiva: `medio`, `codi_id`, `celular_final`, `comision_centavos`; conserva los datos y los cobros por enlace existentes se siguen conciliando). |
| v1.9 | 2026-12-15 | Recibos simbólicos (no fiscales). Rutas: `GET …/comensales/:comensal/recibo` (sin token) y `GET /api/mesas/:mesa/recibo` 🔒; error `409 recibo_no_disponible`. **Datos de Pey que se guardan al registrar un pago** (webhook o consulta; null si no vienen): `metadata.trackingKey` (clave de rastreo), `metadata.bankCode` (banco del pagador), `transactionId`, `datePaid` (segundos Unix → ISO) y `paymentMethod`. Esquema: `user_version` 5 (aditiva: `rastreo`, `banco_pagador`, `pey_transaccion_id`, `metodo_pago`, `pagado_pey_en`; conserva los datos). Esos campos no salen en `GET /api/mesas/:mesa` ni en la vista del comensal. **Solo se confirma con un pago real:** que `trackingKey` llegue en el webhook de cada medio (el OpenAPI de Pey lo documenta en `GET /transaction/{id}` y `GET /transaction/codi/qr/{id}`, y `docs/pey.md` §6 en el webhook; no en `GET /payment-link/{id}`, donde se lee solo si viene) y que un pago por enlace traiga `paymentMethod`. Interfaces: la app del comensal muestra la palomita y el recibo saliendo de la ranura una sola vez por pago (`sessionStorage`; sin animación con `prefers-reduced-motion`) y el botón "Ver mi recibo"; el panel, "Recibo de la mesa" y uno por comensal en una mesa cerrada. Vista compartida: `app/recibo/` (imprime con `window.print()` y `@media print`). |
| v1.10 | 2026-12-15 | Aditivo, sin romper v1. Panel del restaurante (`/restaurante`) con su `RESTAURANTE_TOKEN`: `GET /api/restaurante/{sesion,resumen,platillos,menu,pey}`, CRUD de menú, `POST /api/restaurante/menu/importar` (CSV), API de lectura para POS `GET /api/pos/v1/mesas[/:id]`, `POST /api/pos/v1/menu` y webhook saliente `mesa_cerrada`. Panel del mesero: `GET /api/menu` y `menuId` en artículos. Esquema: `user_version` 6 (aditiva: tabla `menu`, `articulos.menu_id`). |
| v1.11 | 2026-12-15 | Aditivo. Moneda por platillo del menú (`moneda`, ISO 4217, por omisión `MXN`) en el CRUD, el CSV y `POST /api/pos/v1/menu`; `GET /api/restaurante/menu` agrega `monedas` y `porMoneda`; precio > 0 y `409 platillo_duplicado` por nombre; `GET /api/menu` solo trae platillos en MXN (con `omitidos`) y agregar uno en otra moneda da `400 moneda_no_cobrable`. Esquema: `user_version` 7 (aditiva: `menu.moneda`, `MXN` en los existentes). |
| v1.12 | 2026-12-15 | Conexión con el POS desde el panel (#44): `GET/PUT /api/restaurante/pos` y `POST /api/restaurante/pos/prueba`. El aviso al cerrar una mesa pasa al contrato normalizado `mesa.pos.v1` (`docs/contrato-pos.md`, JSON Schema en `docs/contrato-pos.schema.json`): propinas aparte, mesa por número o nombre, sin datos personales, API key en `Authorization: Bearer`, firma ML-DSA-65, HMAC-SHA256 solo opcional, TLS 1.3 con X25519MLKEM768 preferido. Secretos cifrados con AES-256-GCM (`MESA_LLAVE_MAESTRA`). El POS puede entrar con firma ML-DSA-65. Esquema: `user_version` 8 (aditiva: tablas `pos_config` y `llaves_mesa`). |
| v1.13 | 2026-12-15 | El medio de cobro `pn` se llama `push_notification` (`CobroPropio.medio`, `CobroCreado.medio`, columna `cobros.medio`, `PEY_MEDIO`). La API siempre responde `push_notification`. `PEY_MEDIO=pn` sigue aceptado como alias obsoleto (el servidor avisa al arrancar). Lo de Pey no cambia: `POST /codi/pn` y el evento `codi.pn.payment_received`. El contrato `mesa.pos.v1` no se ve afectado (sus pagos usan `codi`, `efectivo` y `tarjeta`). Esquema: `user_version` 9 (aditiva: convierte `cobros.medio = 'pn'` en `'push_notification'` sin perder datos). |
| v1.14 | 2026-12-15 | Aditivo. Personalización: campo opcional `sucursal` (texto, hasta 40 caracteres) junto al `nombre` en `PUT /api/restaurante/marca` y `POST …/marca/vista-previa` (la vista previa lo devuelve), en `GET /api/restaurante/marca` (`config.sucursal`, `""` si no hay), en `marca.json`/`MESA_MARCA` y en `GET /marca.json` (solo si no está vacía). Nombre y sucursal se validan con el mismo módulo que el panel: sin `<` ni `>`, máx. 40 y sin parecer Pey, CoDi, Banxico ni Banco de México (con variantes: homóglifos, leetspeak, ancho completo, separadores). Si no cumplen: `400 peticion_invalida` con mensaje fijo (`nombre: No puede parecer Pey, CoDi o Banxico.`); `sucursal` no es texto también da 400. En `marca.json` un valor inválido se ignora con aviso. Sin cambios de esquema: la sucursal viaja en el JSON de `marca_guardada` (sigue `user_version` 10). |
| v1.15 | 2026-12-15 | Aditivo. Meseros y turnos (#52). **Restaurante** (`X-Restaurante-Token`): `GET /api/restaurante/meseros` (lista con su turno vigente y los límites del selector), `POST …/meseros` `{ nombre (1-40, sin < ni >), mesas: [texto 1-30, hasta 40] }` → `201 { mesero, token }`, `PATCH …/meseros/:id`, `DELETE …/meseros/:id` (baja: revoca el acceso y termina el turno), `POST …/meseros/:id/token` (nueva clave; la anterior deja de valer), `DELETE …/meseros/:id/token` (revocar), `POST …/meseros/:id/turno` `{ minutos?, mesas? }` (múltiplos de 30 entre 30 y 960; 480 por omisión; las mesas por omisión son las que atiende; `409 turno_activo` si ya hay uno), `POST …/turno/extender` `{ minutos }` (tope total 16 h), `DELETE …/turno` (terminar ahora). **Acceso del mesero**: clave aleatoria de 32 bytes (base64url) que se muestra una sola vez; en la base solo queda su SHA-256. Se manda en `X-Panel-Token` como el `PANEL_TOKEN` y solo abre las rutas del panel del mesero y `GET /api/menu`; nunca `/api/restaurante` ni `/api/pos`. El link es `/panel#t=<clave>` (en el fragmento, que no llega al servidor). **`PANEL_TOKEN` sigue siendo el acceso general** (sin turno ni restricción de mesas) para la demo. **Bloqueo en el servidor**: con la clave de un mesero, abrir mesa, capturar, corregir o borrar artículos, `tradicional`, `pagada-tradicional`, `reembolsado`, `alertas/…/resuelta`, `cerrar` y eliminar responden `403 turno_inactivo` sin turno vigente o si la mesa (por nombre; "Mesa 7" = "7") no está en las mesas de su turno; `GET /api/mesas` solo lista las de su turno. Los cobros ya creados siguen su curso (webhook, conciliación y R7 no dependen del turno). Los cobros que genera el comensal (`listo`, `reenviar`, `cubrir`) no llevan token y no se bloquean por turno; quedan marcados con el mesero de la mesa. `GET /api/panel/sesion` con clave de mesero trae su nombre y turno. App instalable: `GET /panel.webmanifest` (`application/manifest+json`) y `GET /panel-sw.js` (alcance `/panel`; solo guarda el cascarón estático, nunca `/api` ni los eventos en vivo). Esquema: `user_version` 11 (aditiva: tablas `meseros` y `turnos`, columna `mesero_id` en `mesas` y `cobros`). |
| v1.16 | 2026-12-15 | Seguridad (#54, docs/seguridad.md). `GET /api/mesas/:mesa/recibo` 🔒 con acceso de mesero ahora exige turno vigente y que la mesa sea de su turno (403 `turno_inactivo`); `PANEL_TOKEN` no cambia. Nuevos 429: `demasiados_intentos`, `demasiadas_conexiones` y el tope general por IP. Cuerpos de más de 1 MiB: 413. Todas las respuestas llevan cabeceras de seguridad y `/api` responde `Cache-Control: no-store`. |
| v1.17 | 2026-12-15 | Seguridad (#55, hallazgo 13). **Token por comensal.** `POST …/comensales` responde además `token` (una sola vez). Las rutas de un comensal concreto exigen `X-Comensal-Token` de ese comensal o `X-Panel-Token` (ver "Rutas del comensal"); `403 token_comensal_invalido` / `comensal_sin_token`. Un comensal que no existe en la mesa responde `403` y no `404` en esas rutas. **Transición (migración v12, columna `comensales.token_hash`):** los comensales creados antes quedan sin token y reciben `comensal_sin_token` con cualquier token; el panel sigue operándolos y la app del comensal los vuelve a pedir el nombre (nuevo comensal). Despliega la v1.17 entre servicios o con las mesas abiertas vacías: un comensal que ya había tocado "Listo" y no pagó queda huérfano y su parte se resuelve como faltante o con el mesero. |
| v1.18 | 2026-12-15 | Aditivo (QA de MVP, #56). `POST /api/mesas` responde `409 mesa_duplicada` con `mesaId` si ya hay una mesa abierta con ese nombre (comparación sin mayúsculas ni espacios en los bordes; las cerradas no cuentan). |
| v1.19 | 2026-12-15 | Sin cambios al contrato ni al servidor (#57, `Refs #26`). **Aclaración R7:** mientras el cobro de cobertura (`cubreCobroId`) siga `pendiente`, `faltantes[].cobertura.tipo = "comensal"` NO significa que la parte esté pagada: el cliente debe leer el estado de `cobros[cobertura.cobroId]` (`pagado` y sin `requiereReembolso` = cubierta; `pendiente` = en curso). Si ese cobro vence o falla, `cobertura` pasa a `null` y la parte vuelve a ser faltante que otro comensal puede cubrir. La mesa solo cierra (R6) cuando la cobertura está pagada (ya era así; prueba nueva). La app del comensal y el panel muestran el estado intermedio "Cubriéndose" ("X va a cubrir tu parte") y "Pagado" solo al confirmarse. |
| v1.20 | 2026-12-16 | Aditivo (#36, `Refs #36`). **Gráficas y estimación de platillos:** `GET /api/restaurante/platillos` agrega `dias`, `porDia` y `archivado`; nuevo `GET /api/restaurante/platillos/:id/estimacion` (historial de 28 días y estimación de 7 días por promedio de cada día de la semana, banda de ± una desviación estándar, sin proyección con menos de 7 días con pedidos o 10 pedidos). **Archivar:** `DELETE /api/restaurante/menu/:id` archiva (en vez de solo desactivar) un platillo ya usado y borra de verdad uno nunca usado; `POST /api/restaurante/menu/:id/restaurar`; `GET /api/restaurante/menu` agrega `usos`, `archivadoEn` y `archivados`; `PATCH` de un archivado responde `409 platillo_archivado`, igual que crear a mano un nombre archivado; la importación (CSV y `POST /api/pos/v1/menu`) restaura un archivado con el mismo nombre o `idExterno` (`accion: "restaurar"`, contador `restaurados`). Los archivados no salen en `GET /api/menu` ni se pueden agregar a una mesa (`404`). Esquema: `user_version` 13 (aditiva: `menu.archivado_en`, null en los existentes). |
