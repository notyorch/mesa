# Contrato con el POS · `mesa.pos.v1`

Cuando una mesa se cierra al 100% (R6), Mesa avisa al POS del restaurante con un `POST` JSON: el evento **`mesa.cerrada`**. Este documento define ese evento, cómo se autentica y cómo se cifra en tránsito, y cómo se lleva a un POS concreto (Odoo). El JSON Schema está en [`contrato-pos.schema.json`](contrato-pos.schema.json).

Se configura desde el panel del restaurante (`/restaurante` → Conexiones → "Conexión con tu POS") o con `GET/PUT /api/restaurante/pos` (ver [`api.md`](api.md)). `POS_WEBHOOK_URL` y `POS_WEBHOOK_SECRETO` en el entorno siguen sirviendo como respaldo mientras no haya nada guardado desde el panel.

> **Estado.** Probado solo contra servidores falsos locales (http y https con certificado autofirmado). **No se ha probado contra un Odoo ni contra ningún POS real.** Mesa no escribe en Odoo: hace falta un adaptador del lado del POS (sección 6).

## 1. Cómo reciben ventas los POS (investigación)

Revisado el 15 de diciembre de 2026.

### Odoo Point of Sale (Community, código abierto)

- **Una venta es un `pos.order`** con sus líneas `pos.order.line` y sus pagos `pos.payment`. Fuente: código de Odoo 18, [`point_of_sale/models/pos_order.py`](https://github.com/odoo/odoo/blob/18.0/addons/point_of_sale/models/pos_order.py) y [`pos_payment.py`](https://github.com/odoo/odoo/blob/18.0/addons/point_of_sale/models/pos_payment.py).
- **Toda orden necesita una sesión de caja abierta.** `pos.order.session_id` es obligatorio y su dominio es `state = 'opened'`. Si la sesión ya está cerrada, Odoo busca otra abierta de la misma caja y, si no hay, falla con "No open session available. Please open a new session to capture the order." (`_get_valid_session` en `pos_order.py`). Un adaptador debe abrir sesión o fallar con un error claro.
- **Línea** (`pos.order.line`): `product_id` (obligatorio, un `product.product`), `qty`, `price_unit`, `discount`, `tax_ids`, `price_subtotal` y `price_subtotal_incl` (obligatorios), `full_product_name`, `customer_note`. Los precios son decimales (`Float`/`Monetary`), no centavos.
- **Pago** (`pos.payment`): `pos_order_id`, `amount` y `payment_method_id` (los tres obligatorios), `payment_date`, `transaction_id` y `payment_ref_no` (referencia del proveedor de pago). La orden se considera pagada cuando la suma de pagos (`amount_paid`) iguala al total redondeado (`_is_pos_order_paid`).
- **Propina.** `pos.order` tiene `tip_amount` e `is_tipped` aparte de las líneas. La configuración de la caja (`pos.config`) tiene `iface_tipproduct` y un `tip_product_id` (por omisión el producto `point_of_sale.product_product_tip`, código `TIPS`): cuando se activa, la propina entra como una línea de ese producto especial, no como un platillo. `pos_restaurant` agrega `set_tip_after_payment` para ajustar la propina después del pago. Fuente: [`point_of_sale/models/pos_config.py`](https://github.com/odoo/odoo/blob/18.0/addons/point_of_sale/models/pos_config.py) y [`pos_restaurant/models/pos_config.py`](https://github.com/odoo/odoo/blob/18.0/addons/pos_restaurant/models/pos_config.py). Por eso Mesa manda la propina **aparte** y el adaptador decide si va a `tip_amount` o a una línea con `tip_product_id`.
- **Mesa y personas** (módulo `pos_restaurant`): `pos.order.table_id` (un `restaurant.table`) y `customer_count` ("Guests"). Fuente: [`pos_restaurant/models/pos_order.py`](https://github.com/odoo/odoo/blob/18.0/addons/pos_restaurant/models/pos_order.py).
- **Idempotencia.** `pos.order`, `pos.order.line` y `pos.payment` tienen un campo `uuid` con restricción única. El adaptador puede guardar ahí un valor derivado del `id` del evento para que un reintento no duplique la venta.
- **API externa.** XML-RPC en `/xmlrpc/2/common` (`authenticate`) y `/xmlrpc/2/object` (`execute_kw`), con usuario y API key de Odoo. Fuente: [Odoo 18, External API](https://www.odoo.com/documentation/18.0/developer/reference/external_api.html). En Odoo 19 hay una API nueva **JSON-2** (`POST /json/2/<modelo>/<método>` con `Authorization: bearer <api key>`), y XML-RPC y JSON-RPC (`/xmlrpc`, `/xmlrpc/2`, `/jsonrpc`) están programados para retirarse en Odoo 22 (otoño 2028) y en Odoo Online 21.1. Además, en Odoo Online el API externo solo está en los planes "Custom", no en "One App Free" ni "Standard". Fuente: [Odoo 19, External JSON-2 API](https://www.odoo.com/documentation/19.0/developer/reference/external_api.html).
- El punto de venta del propio Odoo sincroniza sus órdenes con `pos.order.sync_from_ui(orders)`. Es el método interno del frontend, no una API documentada para terceros; un adaptador externo más estable usa `create` sobre los modelos de arriba.

### Soft Restaurant (National Soft)

- **No encontramos una API pública para registrar ventas.** El servicio que National Soft publica en [api.softrestaurant.com.mx](https://api.softrestaurant.com.mx/) dice que su finalidad es dar **la información del menú** a otras aplicaciones; usa REST con JSON y una cabecera `AuthorizedApp` cuya llave **solo se entrega por solicitud por correo** a National Soft. La página de documentación de ejemplos dice "No disponible". Revisado el 15 de diciembre de 2026.
- Las integraciones que National Soft anuncia en [softrestaurant.com/integraciones](https://softrestaurant.com/integraciones) son con socios (Rappi, Didi Food, Uber Eats, CONTPAQi, WhatsApp, entre otros), con un formulario "Quiero integrar mi sistema"; no publica un formato de importación de ventas.
- Existe un tercero, [WRestaurantAPI](https://docs.wrestaurantapi.com/bienvenido), que instala un agente en el servidor del restaurante y expone por REST lo que hay en la base SQL Server de Soft Restaurant (menú, ventas, mesas, cortes). Es de pago (suscripción con Stripe) y no lo hemos probado; según su portada es para **leer** datos, no encontramos cómo escribir ventas.
- **Conclusión:** para Soft Restaurant no inventamos nada. Integrarlo requiere la llave y la documentación de National Soft (o un acuerdo con un socio). El contrato `mesa.pos.v1` es genérico para que un adaptador pueda escribirse cuando la tengamos.

## 2. El evento `mesa.cerrada`

Reglas:

- **Montos en centavos enteros** y moneda **ISO 4217** (`MXN`). Mesa cobra por CoDi, así que el total y los pagos son MXN.
- **Sin datos personales.** No van celulares, ni nombres de comensales, ni datos bancarios. Los nombres solo van si el restaurante activa `incluirNombres` (apagado por omisión; hoy solo por el API).
- **Las propinas van aparte**, en `propinas`, nunca como una línea de producto. Con `incluirPropinas: false` (se activa en el panel), `propinas.montoCentavos` es 0 y los pagos tampoco las traen, así los pagos siguen sumando el total.
- **Mesa:** `numero` es el primer número del nombre ("Mesa 12" → 12) o `null`; `identificador` es el número (por omisión) o el nombre, según el panel. Si el nombre no tiene número, `identificador` es el nombre.
- **Líneas:** un artículo de Mesa es una unidad; los iguales (mismo platillo, `idExterno`, precio y moneda) se agrupan con `cantidad`. `idExterno` es el id que el POS mandó en `POST /api/pos/v1/menu`; `null` si el mesero capturó el platillo a mano.
- **Pagos:** `medio` es `codi`, `efectivo` o `tarjeta` (lo que otro comensal cubrió por CoDi cuenta como `codi`). `referenciaPey` es el id del cobro en Pey y `claveRastreo` la clave de rastreo CoDi, si Pey las reportó.
- `id` es estable: es el mismo en cada reintento. `folio` es el id de la mesa en Mesa (no hay numeración consecutiva).
- El aviso de prueba del panel lleva `"prueba": true` y datos inventados: el POS debe descartarlo.
- Los campos nuevos se agregarán sin quitar ni renombrar los existentes; un cambio incompatible será `mesa.pos.v2`.

Ejemplo (el caso de Ana, Beto y Carla de AGENTS.md §3.4, sin el postre):

```json
{
  "version": "mesa.pos.v1",
  "evento": "mesa.cerrada",
  "id": "evt_m_7Kq2_1797370800000",
  "fecha": "2026-12-15T18:20:00.000Z",
  "restaurante": { "nombre": "Cocina Demo" },
  "mesa": { "numero": 4, "nombre": "Mesa 4", "identificador": "4" },
  "personas": 3,
  "lineas": [
    { "platillo": "Tacos", "idExterno": "odoo-12", "cantidad": 1, "precioUnitarioCentavos": 12000, "moneda": "MXN", "importeCentavos": 12000 },
    { "platillo": "Hamburguesa", "idExterno": "odoo-31", "cantidad": 1, "precioUnitarioCentavos": 15000, "moneda": "MXN", "importeCentavos": 15000 },
    { "platillo": "Ensalada", "idExterno": null, "cantidad": 1, "precioUnitarioCentavos": 11000, "moneda": "MXN", "importeCentavos": 11000 },
    { "platillo": "Nachos", "idExterno": "odoo-7", "cantidad": 1, "precioUnitarioCentavos": 9000, "moneda": "MXN", "importeCentavos": 9000 }
  ],
  "subtotalCentavos": 47000,
  "propinas": { "incluidas": true, "montoCentavos": 4700 },
  "totalCentavos": 51700,
  "moneda": "MXN",
  "pagos": [
    { "medio": "codi", "montoCentavos": 18150, "referenciaPey": "pey_cobro_abc", "claveRastreo": "CODI123456" },
    { "medio": "codi", "montoCentavos": 21450, "referenciaPey": "pey_cobro_def", "claveRastreo": null },
    { "medio": "efectivo", "montoCentavos": 12100, "referenciaPey": null, "claveRastreo": null }
  ],
  "folio": "m_7Kq2"
}
```

## 3. Cabeceras y autenticación

| Cabecera | Valor |
|---|---|
| `Content-Type` | `application/json` |
| `Authorization` | `Bearer <API key del POS>`, si el restaurante la guardó |
| `Mesa-Evento-Id` | el `id` del evento |
| `Mesa-Timestamp` | segundos Unix del envío |
| `Mesa-Firma` | firma **ML-DSA-65** (FIPS 204) en base64 de `"<Mesa-Evento-Id>.<Mesa-Timestamp>.<cuerpo exacto>"` |
| `Mesa-Llave` | huella de la llave pública de Mesa: SHA-256 en hex del DER SPKI |
| `Mesa-Algoritmo` | `ML-DSA-65` |
| `X-Mesa-Firma` | solo si se guardó un secreto HMAC: `sha256=<HMAC-SHA256 hex de "<Mesa-Timestamp>.<cuerpo>">` |

**La API key del POS no va en el cuerpo.** El cuerpo de una petición se guarda con frecuencia en los registros del POS, de balanceadores y de proxies; la cabecera `Authorization` es el lugar estándar para una credencial ([RFC 6750 §2.1](https://www.rfc-editor.org/rfc/rfc6750#section-2.1)) y la mayoría de los registros la omiten o la enmascaran. Mesa guarda la API key cifrada y no la vuelve a mostrar (en el panel solo se ve "configurada · ---- últimos 4").

**ML-DSA-65 es la autenticación principal.** La llave privada la genera Mesa la primera vez (cuando hay `MESA_LLAVE_MAESTRA`) y la guarda cifrada; la pública se copia del panel al POS. **HMAC-SHA256 es solo compatibilidad** para un POS que no pueda verificar ML-DSA: es un secreto compartido (quien verifica también puede firmar) y por eso no es lo recomendado. Hoy se activa por el API (`hmacSecreto`) o por `POS_WEBHOOK_SECRETO` en el entorno.

### Cómo verifica el POS (Node 24, OpenSSL 3.5+)

```js
import { createPublicKey, verify } from "node:crypto";

const LLAVE_MESA = createPublicKey(process.env.LLAVE_PUBLICA_MESA_PEM); // la copiaste del panel
const vistos = new Map(); // id del evento → segundos; en producción, una tabla con índice único

export function verificarAviso(cabeceras, cuerpoCrudo /* Buffer o string exacto, sin volver a serializar */) {
  const id = cabeceras["mesa-evento-id"];
  const ts = Number(cabeceras["mesa-timestamp"]);
  const ahora = Math.floor(Date.now() / 1000);
  if (!id || !Number.isInteger(ts) || Math.abs(ahora - ts) > 300) return false; // ventana de 5 minutos
  const mensaje = Buffer.from(`${id}.${ts}.${cuerpoCrudo}`);
  if (!verify(null, mensaje, LLAVE_MESA, Buffer.from(cabeceras["mesa-firma"] ?? "", "base64"))) return false;
  if (vistos.has(id)) return "repetido"; // responde 200 sin volver a registrar la venta
  vistos.set(id, ts);
  return true;
}
```

Responde `2xx` en cuanto lo registres. Cualquier otro código (o ninguna respuesta en 10 s) hace que Mesa reintente tras 1 s, 5 s y 30 s con el mismo `id`. Mesa no sigue redirecciones. Un fallo del POS nunca impide cerrar la mesa.

## 4. Del POS hacia Mesa

`GET /api/pos/v1/mesas`, `GET /api/pos/v1/mesas/:id` y `POST /api/pos/v1/menu` aceptan el token del restaurante (`X-Restaurante-Token` o `Authorization: Bearer`). Si el restaurante registró en el panel la **llave pública ML-DSA-65 del POS** (por ahora solo por el API, campo `llavePosPublica`), también aceptan una firma en lugar del token:

- `Pos-Timestamp`: segundos Unix (ventana de 5 minutos).
- `Pos-Firma`: ML-DSA-65 en base64 de `"<Pos-Timestamp>.<MÉTODO>.<ruta con query>.<sha256 hex del cuerpo exacto>"` (cuerpo vacío en un GET).
- `Pos-Llave` (opcional): huella de la llave del POS; si viene, debe coincidir.

Mesa rechaza una firma repetida dentro de la ventana. Las rutas del panel (`/api/restaurante/*`) solo aceptan el token.

## 5. Tránsito: TLS 1.3 con X25519MLKEM768

- **Saliente (Mesa → POS):** cada aviso usa un `https.Agent` con `minVersion: "TLSv1.3"` y `ecdhCurve: "X25519MLKEM768:X25519"`: prefiere el intercambio de llaves híbrido poscuántico X25519MLKEM768 y cae a X25519 si el POS no lo soporta. El aviso de prueba del panel muestra el protocolo y el grupo negociados.
  - **Verificado** con Node v24.21.0 y OpenSSL 3.5.8, contra un servidor `https` local con certificado autofirmado: con `ecdhCurve: "X25519MLKEM768:X25519"` del lado del servidor se negoció **`X25519MLKEM768`** en TLSv1.3; con un servidor que solo ofrece `X25519` se negoció **`X25519`**; un servidor que solo habla TLS 1.2 se rechaza. Prueba: `src/restaurante/pos.test.ts` ("TLS: …").
  - No verificamos qué grupo negocia un POS real: depende de su servidor TLS.
- **Entrante (POS o navegador → Mesa):** el TLS del dominio público de Mesa **no lo termina Node**. Lo termina la capa que publica el servidor (Tailscale o Cloudflare), y el grupo de intercambio de llaves lo decide esa capa. **No lo hemos verificado** y no afirmamos que use X25519MLKEM768.
- shortcut: solo se bloquean URLs con IP literal interna (127/8, 10/8, 172.16/12, 192.168/16, 169.254/16, 100.64/10, ::1, fc00::/7, fe80::/10) o `localhost`. Un nombre de dominio que resuelva a una IP interna no se detecta aquí; cuando el servidor tenga acceso a una red interna, hay que filtrar la salida en la red.

## 6. Secretos en reposo

- La API key del POS, el secreto HMAC y la llave privada ML-DSA-65 de Mesa se guardan con **AES-256-GCM** (`src/seguridad/cifrado.ts`): llave maestra de 32 bytes en `MESA_LLAVE_MAESTRA` (base64), IV aleatorio de 12 bytes en cada cifrado, tag de 16 bytes y AAD `mesa:llave<versión>:<id del dato>` (un valor copiado a otra fila no se descifra). Formato: `<versión>.<iv>.<cifrado>.<tag>` en base64url.
- `npm run configurar` genera `MESA_LLAVE_MAESTRA` si falta, sin mostrarla. **Respáldala junto con la base**: si se pierde, los secretos guardados ya no se pueden descifrar y hay que capturar de nuevo la API key del POS (la llave de Mesa se regenera y hay que copiarla otra vez al POS).
- Sin `MESA_LLAVE_MAESTRA` el servidor arranca y cobra normal; el aviso al POS queda apagado y el panel dice "Falta configurar la llave maestra: corre npm run configurar.". Lo que no es secreto (URL, identificador de mesa, propinas) sí se guarda.
- El API nunca devuelve un secreto descifrado y Mesa no los escribe en los registros.
- shortcut: hay una sola versión de llave maestra. Rotarla requiere volver a cifrar cada secreto.

## 7. Mapeo a Odoo (para un adaptador)

| `mesa.pos.v1` | Odoo 18 | Nota |
|---|---|---|
| `id` | `pos.order.uuid` | Único en Odoo: un reintento no duplica la orden |
| `fecha` | `pos.order.date_order` | |
| `folio` | `pos.order.pos_reference` / `general_note` | |
| (sesión abierta) | `pos.order.session_id` | Obligatorio y abierta (`state = 'opened'`): el adaptador la busca por `config_id` |
| `mesa.identificador` | `pos.order.table_id` | Buscar el `restaurant.table` por número o nombre (`pos_restaurant`) |
| `personas` | `pos.order.customer_count` | `pos_restaurant` |
| `lineas[].idExterno` | `pos.order.line.product_id` | Si es `null`, usar un producto genérico o fallar |
| `lineas[].platillo` | `pos.order.line.full_product_name` | |
| `lineas[].cantidad` | `pos.order.line.qty` | |
| `lineas[].precioUnitarioCentavos` | `pos.order.line.price_unit` | ÷ 100 |
| `lineas[].importeCentavos` | `price_subtotal_incl` | ÷ 100; Mesa no desglosa impuestos (los precios del menú ya los incluyen) |
| `subtotalCentavos` | suma de líneas | |
| `propinas.montoCentavos` | `pos.order.tip_amount` (+ `is_tipped`), o una línea con `pos.config.tip_product_id` | Nunca como un platillo |
| `totalCentavos` | `pos.order.amount_total` | ÷ 100 |
| `pagos[].medio` | `pos.payment.payment_method_id` | El adaptador mapea `codi`, `efectivo` y `tarjeta` a métodos de pago creados en Odoo |
| `pagos[].montoCentavos` | `pos.payment.amount` | ÷ 100 |
| `pagos[].referenciaPey` | `pos.payment.transaction_id` | |
| `pagos[].claveRastreo` | `pos.payment.payment_ref_no` | |
| `moneda` | `pos.order.currency_id` | Relacionado con la caja: debe ser MXN |

Faltan por resolver en un adaptador real: impuestos (`tax_ids`, `amount_tax`), el producto para platillos sin `idExterno` y qué hacer si no hay sesión abierta.

## 8. Qué falta para usarlo con un POS real

1. Escribir el adaptador del lado del POS (para Odoo: un endpoint que verifique la firma y cree `pos.order` con `create` por XML-RPC o JSON-2) y probarlo contra un Odoo real con sesión abierta.
2. Copiar la llave pública de Mesa al POS y que el POS registre la suya (hoy solo por el API).
3. Definir `MESA_LLAVE_MAESTRA` en el servidor (`npm run configurar`) y respaldarla.
4. Para Soft Restaurant: conseguir la llave y la documentación de National Soft.
5. Cola persistente de avisos: hoy los reintentos viven en memoria y un reinicio a medias pierde el aviso (el POS puede ponerse al día con `GET /api/pos/v1/mesas?estado=cerrada`).
