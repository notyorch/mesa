# Panel del restaurante

Tercer panel de Mesa, aparte de la app del comensal (`/m/:mesa`) y del panel del mesero (`/panel`). Es para el dueño o el gerente del restaurante. Vive en `app/restaurante/` (ruta `/restaurante`) y su backend en `src/restaurante/`. El contrato de las rutas está en [`api.md`](api.md) (sección "Panel del restaurante y API para POS", v1.9).

**Alcance.** Esto **no** entra a la demo del hackatón: es la base de un producto para restaurantes (AGENTS.md §4.2 deja fuera integración con cajas y reportes). Mesa sigue sin ser un POS.

## 1. Acceso

`RESTAURANTE_TOKEN` (variable de entorno, sin valor en el repo). Es distinto de `PANEL_TOKEN`: el del mesero no abre nada del restaurante y al revés.

| Situación | Respuesta |
|---|---|
| El servidor no tiene `RESTAURANTE_TOKEN` | `503 restaurante_sin_configurar` |
| Falta la cabecera o no coincide | `401 token_invalido` |

Se manda en `X-Restaurante-Token: <valor>` o en `Authorization: Bearer <valor>` (cómodo para un POS). La comparación es en tiempo constante (hash SHA-256 y `timingSafeEqual`), igual que `PANEL_TOKEN`. La vista lo guarda solo en `sessionStorage`.

shortcut: no hay límite de intentos ni rotación de token; con un restaurante real conviene agregar ambos.

## 2. Analíticas de adopción

`GET /api/restaurante/resumen?desde=AAAA-MM-DD&hasta=AAAA-MM-DD` (sin parámetros: hoy). La vista ofrece Hoy, 7 días y 30 días.

- **Qué mesas entran:** las abiertas (creadas) dentro del rango. El día de calendario es el de CDMX y Yucatán (UTC-6).
- **De dónde salen las cifras:** solo de la base (`mesas`, `comensales`, `cobros`, `coberturas`). Nada se estima.
- **Qué cuenta como cobrado** (igual que la regla R6): cobros `pagado` sin reembolso pendiente más los faltantes cobrados de forma tradicional por el mesero.
- **Desglose por medio:** CoDi push, CoDi enlace, CoDi QR, cubierto por otro comensal (R7), efectivo y tarjeta. Un cobro viejo sin `medio` se clasifica como enlace si tiene `enlace`, y si no como QR.
- **Adopción de CoDi** = (lo cobrado por CoDi, incluido lo cubierto por otro comensal) / (todo lo cobrado), en puntos base (`adopcionCodiBps`: 9160 = 91.6 %). El enlace de pago de Pey puede ofrecer tarjeta (docs/pey.md §3.3); Mesa lo cuenta como CoDi porque el cobro pasó por Pey, así que la cifra es "cobrado por Pey" y no se afirma que todo haya sido CoDi estricto.
- **Ticket promedio, propina promedio y tiempo de apertura a cierre:** solo de mesas **cerradas** en el rango. Propina promedio es por mesa y también como % del consumo.
- **Cobros vencidos:** cobros en estado `expirado` (R7). **Reembolsos pendientes:** pagos tardíos con `requiereReembolso` que el mesero aún no marcó como devueltos.
- **Sin datos:** si no hay mesas en el rango, `sinDatos: true` y cada cifra va en `null`; la vista muestra "Sin datos", no cero. Con mesas pero sin cobros, las razones (adopción, ticket) también son `null`.
- **Datos de desarrollo:** la mesa `demo` que siembra `SEMBRAR_PRUEBA` cuenta como una mesa más. En producción se usa `SEMBRAR_PRUEBA=0`.

Gráficas: barras apiladas por día (CoDi y tradicional) y barras por medio, en SVG propio, sin librerías ni CDN. Cada una tiene su tabla o lista con los números (no depende solo del color).

shortcut: el resumen lee cada mesa del rango (7 consultas por mesa). Sirve para cientos de mesas por rango; con miles hay que agregar en SQL.

## 3. Menú predefinido

Tabla `menu` (migración 6): platillo, `precio_centavos`, categoría, `activo` e `id_externo`. Los artículos de la mesa guardan `menu_id` (opcional, `null` en la captura libre) para las analíticas.

Tres maneras de alimentarlo:

1. **A mano:** en la pestaña Menú el menú es una **tabla editable** (como una hoja de cálculo): columnas Platillo, Precio, Moneda, Categoría, Activo y Borrar, con una fila vacía al final para agregar. Cada celda es un campo con su etiqueta para el lector de pantalla; Tab pasa de celda en celda, Enter guarda y pasa a la siguiente, Esc deshace la celda. Cada fila se guarda sola al salir de una celda (`POST` o `PATCH /api/restaurante/menu`) y muestra "Guardando…", "Guardado" o "Error: …" con icono y palabra. Validación en línea: nombre obligatorio y sin repetir, precio mayor que 0 con hasta 2 decimales (enteros en JPY). En celular (≤ 560 px) cada fila se muestra como una tarjeta editable. **Borrar o archivar:** si el platillo nunca se usó en una mesa, "Borrar" lo elimina de verdad; si ya se usó, el botón dice "Archivar" y el platillo se archiva (`archivado_en`): sale de la hoja, no se ofrece al mesero ni se puede agregar a una mesa, y su historial, el ranking y las gráficas se conservan. Los dos casos piden un segundo toque ("¿Archivar? Toca otra vez") y avisan lo que pasó. Debajo de la tabla, la sección plegable "Archivados (N)" lista los archivados con "Restaurar" (vuelve activo). "Inactivo" es otra cosa: el platillo sigue en la hoja pero no se ofrece. La casilla Activo muestra la marca y la palabra "Activo" o "Inactivo".
2. **CSV:** en la pestaña Menú, con el botón "Elegir archivo CSV", arrastrando el archivo sobre el cuadro de texto o pegando el contenido. Columnas `nombre,precio,categoria,activo` (con encabezado se puede agregar `moneda`; por omisión MXN) (precio en pesos con punto decimal, hasta 2 decimales; `activo` sí/no, 1/0 o true/false; UTF-8; con o sin encabezado). Descarga la plantilla `menu-ejemplo.csv` (`/app/restaurante/menu-ejemplo.csv`). Primero se hace una **vista previa** con la validación fila por fila ("Se agrega", "Se actualiza" o el error de esa fila) y solo se guarda si no hay errores. Un nombre que ya existe (sin distinguir mayúsculas) se **actualiza**, no se duplica; si el nombre (o el `idExterno`) es de un platillo **archivado**, se **restaura** con los datos de la fila (la vista previa dice "Se restaura"). Límites: 256 KB y 1000 filas. El parser es propio (comillas dobles, `""` escapadas, comas y saltos de línea dentro de comillas); sin dependencias nuevas.
3. **Desde tu POS:** `POST /api/pos/v1/menu` (token del restaurante) con el mismo esquema y un `idExterno` opcional. Empareja primero por `idExterno` y luego por nombre, así que se puede repetir la sincronización sin duplicar. Si una fila trae error no se guarda nada (422 con el detalle por fila).

En el panel del **mesero**, al capturar artículos aparece "Del menú" (solo si hay platillos activos): al elegir uno se agrega el artículo con el nombre y el precio del menú. El servidor toma el precio del menú aunque el cliente mande otro. La captura libre sigue igual. Los artículos ya capturados no cambian si después se edita el platillo.

### Moneda por platillo

Cada platillo guarda su moneda como código ISO 4217 (migración 7): MXN (por omisión), USD, EUR, JPY, GBP, CNY, AUD, CAD, CHF, HKD y SGD. El precio se muestra con `Intl.NumberFormat('es-MX', { style: 'currency', currency })` y los decimales de cada moneda (JPY sin decimales).

**Límite honesto:** CoDi y Pey cobran solo en pesos mexicanos (`docs/pey.md`: el `amount` de los cobros es "Monto en MXN") y Mesa no tiene tipo de cambio. Por eso un platillo en otra moneda se puede guardar, importar, exportar al POS y ver en este panel, pero **no se puede cobrar**: el selector "Del menú" del panel del mesero solo ofrece platillos en MXN y muestra la nota "Solo se pueden cobrar platillos en pesos (CoDi cobra en MXN).", y el API rechaza agregarlo a una mesa (`400 moneda_no_cobrable`). Mesa no convierte ni inventa tipos de cambio. Las analíticas no mezclan monedas: los cobros y el ranking de platillos son de artículos ya cobrados, que siempre están en MXN, y el menú cuenta los platillos por moneda sin sumar precios de monedas distintas.

### Adaptador opcional para Odoo Community

Odoo Community es un POS de código abierto que se puede autohospedar. `npm run importar:odoo` lee el menú de Odoo y lo manda a `POST /api/pos/v1/menu`.

Variables de entorno (sin valores en el repo):

| Variable | Qué es |
|---|---|
| `ODOO_URL` | URL base de Odoo (`https://…`; `http` solo para `localhost`) |
| `ODOO_DB` | Nombre de la base de datos de Odoo |
| `ODOO_USUARIO` | Usuario de Odoo (se recomienda uno de solo lectura) |
| `ODOO_CLAVE` | Contraseña o API key de ese usuario |
| `MESA_URL` | URL de Mesa (por omisión `http://127.0.0.1:3000`) |
| `RESTAURANTE_TOKEN` | El mismo token del restaurante |

Qué hace: autentica en `/xmlrpc/2/common`, consulta `/xmlrpc/2/object` (`execute_kw`) en el modelo `product.product` con `available_in_pos = True` y los campos `name`, `list_price` y la categoría. Si el modelo tiene `pos_categ_ids` lo lee junto con `pos.category`; si no, usa `pos_categ_id`. Cada producto va con `idExterno` = `odoo:<id>`. Solo lee de Odoo. XML-RPC está implementado a mano en `src/restaurante/xmlrpc.ts` (unas 100 líneas, sin dependencias).

**Estado de la prueba: solo contra un servidor XML-RPC FALSO** (`src/restaurante/odoo.test.ts`, que imita las dos formas de categoría). **Falta probarlo contra un Odoo real.** Para eso:

```bash
# Odoo Community con Docker (imagen oficial). Cambia las contraseñas.
docker network create odoo-red
docker run -d --name odoo-pg --network odoo-red -e POSTGRES_USER=odoo -e POSTGRES_PASSWORD=cambiame -e POSTGRES_DB=postgres postgres:16
docker run -d --name odoo --network odoo-red -p 127.0.0.1:8069:8069 -e HOST=odoo-pg -e USER=odoo -e PASSWORD=cambiame odoo:18
```

Abre `http://127.0.0.1:8069`, crea una base, instala la app "Punto de venta", marca algunos productos como "Disponible en PdV" y exporta `ODOO_URL=http://127.0.0.1:8069` con los demás valores. Pendiente verificar contra esa instalación: los nombres de campo de cada versión, la autenticación con API key y el tamaño de las respuestas.

## 4. Platillos más pedidos

`GET /api/restaurante/platillos?desde&hasta`: por cada platillo **del menú** (los artículos de captura libre no cuentan), cuántas veces se agregó a una mesa del rango, su ingreso (suma de los precios de los artículos, sin propina) y el cambio contra el **periodo anterior de la misma duración** (`sube`, `baja`, `igual` o `nuevo`, con `variacionBps`). Orden: veces, luego ingreso.

Esto es un conteo y una comparación. **No es machine learning**, y la interfaz no lo llama así.

En la pestaña Platillos, debajo de la tabla, hay una gráfica de barras de pedidos por día del periodo elegido (los 5 primeros juntos; al tocar un platillo, su serie). Cada gráfica es un SVG propio con título y descripción con los valores, y una tabla alternativa ("Ver en tabla"). Los datos salen de `porDia` y `dias` del mismo endpoint.

### Estimación de los próximos 7 días (v1.20)

`GET /api/restaurante/platillos/:id/estimacion`, calculada en el servidor en cada petición (la pestaña se actualiza sola cada 30 segundos). Se rotula **"Estimación"** y el método va en una línea en la pantalla:

- **Método:** para cada día de la semana, el promedio de pedidos de ese día en los últimos 28 días completos. Banda: ± una desviación estándar de lo observado alrededor de esos promedios (si cada día de la semana tiene una sola muestra, la desviación de la serie completa); el mínimo no baja de 0.
- **El día en curso no entra al cálculo** hasta que termina, porque está incompleto: se dibuja como barra punteada ("Hoy"). Por eso la estimación cambia cuando termina un día, y la tabla y las barras cambian con cada pedido. Antes de que el platillo existiera (o de su primer pedido) los días no cuentan como "cero pedidos".
- **Mínimo para estimar:** al menos 7 días con pedidos **y** 10 pedidos en la ventana. Con menos no se dibuja proyección y se lee "Aún no hay suficientes pedidos para estimar (llevas X de 7 días con pedidos y Y de 10 pedidos)".
- **Se dibuja punteada**, con la banda de rango y con icono, palabra y tabla además del color.
- **Límite:** no sigue un crecimiento sostenido (promedia el mes) y no sabe de festivos, clima ni promociones. Es una cuenta explicable, no inteligencia artificial.

Limitaciones: cada artículo cuenta como una unidad (Mesa no guarda cantidades); el ingreso es lo capturado, no lo cobrado.

### Trabajo futuro: qué haría falta para una predicción real

Nada de esto existe hoy.

- **Volumen mínimo.** Para estimar demanda por platillo y día hace falta historial de al menos 8 a 12 semanas por restaurante (para ver al menos dos ciclos de la semana completos) y varias decenas de pedidos por platillo en ese tiempo. Con menos, el ruido supera a la señal y es más honesto mostrar el conteo.
- **Datos que hoy faltan.** Cantidad por artículo (hoy es 1 por fila), hora del pedido (hoy solo la de la mesa), tamaño del grupo (sí existe: comensales), disponibilidad real del platillo (agotados), precios históricos, y que el menú esté bien capturado: una parte del consumo entra por captura libre y no se puede atribuir a un platillo.
- **Variables.** Día de la semana, hora, quincena o fecha de pago, festivos, clima y eventos locales (cualquiera de los últimos dos requiere una fuente externa), promociones y precio.
- **Modelo simple propuesto.** Empezar con una línea base: promedio móvil por platillo y día de la semana, con intervalo de error medido en datos reservados (validación con el último periodo). Solo si esa base se mide y deja margen, probar una regresión de Poisson con las variables anteriores. Un modelo más complejo no se justifica con los volúmenes de un restaurante.
- **Cómo medirlo.** Comparar contra la base ingenua ("lo mismo que la semana pasada") con error absoluto medio, y publicar el error junto con la predicción.
- **Privacidad.** Los datos son del restaurante; no mezclar restaurantes sin su consentimiento.

## 5. API de salida para un POS (lectura)

Genérica y versionada (`/api/pos/v1`). **No es una integración con ningún POS en particular.** En particular, **no hay integración con Soft Restaurant**: hacerla requiere su documentación o licencia de integración, que no tenemos (por verificar con el proveedor). Lo que hay es un contrato JSON estable que un POS, o un adaptador que alguien escriba, puede consumir.

- `GET /api/pos/v1/mesas?desde&hasta&estado&limite&pagina`: mesas con paginación (`limite` 1 a 100, 50 por omisión; `pagina` desde 1), orden estable por creación e id. Trae `total` y `hayMas`.
- `GET /api/pos/v1/mesas/:id`: una mesa.
- Cada mesa trae `folio` (hoy es el mismo `id` de la mesa; Mesa no tiene numeración consecutiva y no se inventa una), artículos (con `menuId` y quién los reclamó), comensales con su consumo, propina, total y sus **pagos** (medio, monto, quién pagó, cuándo) y `totales`. Los medios son `codi_push`, `codi_enlace`, `codi_qr`, `cubierto_por_comensal`, `efectivo` y `tarjeta`.
- El campo `pagadoEn` de un cobro tradicional es `null`: Mesa no guarda en qué momento lo registró el mesero.
- Los campos nuevos se agregarán sin quitar ni renombrar los existentes; un cambio incompatible sería `/api/pos/v2`.
- `POST /api/pos/v1/menu`: ver la sección 3.

### Aviso al cerrar una mesa (configurable desde el panel)

Se configura en la pestaña Conexiones, sección "Conexión con tu POS": activar o apagar, URL https del POS, API key del POS (se escribe una vez; después solo se ve "configurada · ---- últimos 4" y un botón "Reemplazar"), cómo identificar la mesa (número por omisión, o nombre), incluir propinas, "Enviar aviso de prueba" (muestra código HTTP, tiempo y grupo TLS) y la llave pública ML-DSA-65 de Mesa para copiarla al POS.

El formato, las cabeceras, cómo verificar la firma, el TLS y el mapeo a Odoo están en [`contrato-pos.md`](contrato-pos.md). Lo esencial:

- Evento `mesa.cerrada` del contrato `mesa.pos.v1`, con propinas aparte y sin datos personales.
- La API key del POS va en `Authorization: Bearer`, nunca en el cuerpo.
- Firma ML-DSA-65 en `Mesa-Firma`; HMAC-SHA256 en `X-Mesa-Firma` solo como compatibilidad opcional.
- Secretos cifrados con AES-256-GCM y `MESA_LLAVE_MAESTRA`. Sin ella, el servidor arranca, cobra normal y el aviso queda apagado; el panel dice "Falta configurar la llave maestra: corre npm run configurar.".
- **No bloquea el cierre:** se envía después de confirmar la transacción y sin esperarla. Reintentos tras 1 s, 5 s y 30 s con el mismo `id`; sin seguir redirecciones; 10 s por intento.
- `POS_WEBHOOK_URL` y `POS_WEBHOOK_SECRETO` siguen sirviendo como respaldo mientras no se guarde nada desde el panel.
- shortcut: los reintentos viven en memoria. Si el servidor se reinicia a medias, el aviso se pierde; el POS puede ponerse al día con `GET /api/pos/v1/mesas?estado=cerrada&desde=…`. Cuando haga falta entrega garantizada, hay que guardar una cola en la base.

## 6. Estado de Pey

La pestaña Conexiones (`GET /api/restaurante/pey`) muestra: si Pey está configurado, el modo (`real` o `doble`), el medio (`push_notification`, `link` o `qr`), si hay API key (sí/no), si hay secreto del webhook (sí/no) y la URL del webhook a registrar en Pey (`<MESA_URL_PUBLICA>/webhooks/pey`).

**La API key de Pey no se captura ni se ve desde la interfaz.** Los secretos se quedan en variables de entorno del servidor: quien lo administra corre `npm run configurar`, que los pide en la terminal sin mostrarlos y los guarda en `.env` con permiso 600. Las credenciales de Pey son de un integrante mayor de edad y no se comparten (AGENTS.md §2.3).

## 7. Datos y migración

Migración **6** (aditiva): crea `menu` y agrega `articulos.menu_id` (nullable). Conserva todos los datos. `src/restaurante/restaurante.test.ts` la prueba sobre una copia de una base v5 con datos. Migración **7** (aditiva): agrega `menu.moneda` con `MXN` en todos los platillos existentes; `src/restaurante/monedas.test.ts` la prueba sobre una copia de una base v6 con datos. Migración **8** (aditiva): crea `pos_config` (conexión con el POS, secretos cifrados) y `llaves_mesa` (llave ML-DSA-65 de Mesa, privada cifrada); `src/restaurante/pos.test.ts` la prueba sobre una copia de una base v7 con datos. Migración **13** (aditiva): agrega `menu.archivado_en` (null en todos los platillos existentes); `src/restaurante/estimacion.test.ts` la prueba sobre una copia de una base v12 con datos. Los platillos que antes se "borraron" estando usados quedaron **inactivos pero no archivados** (así funcionaba antes de la v13): se archivan con el botón "Archivar". Las bases nuevas ya traen el esquema final.

## 8. Variables de entorno nuevas

| Variable | Para qué |
|---|---|
| `RESTAURANTE_TOKEN` | Acceso al panel del restaurante y a `/api/pos/v1` |
| `MESA_LLAVE_MAESTRA` | 32 bytes en base64 para cifrar los secretos guardados (AES-256-GCM). La genera `npm run configurar`. Sin ella el aviso al POS queda apagado |
| `POS_WEBHOOK_URL` | Opcional, respaldo si el panel no guardó nada. URL https que recibe `mesa.cerrada` |
| `POS_WEBHOOK_SECRETO` | Opcional, respaldo. Secreto del HMAC de compatibilidad; sin él el respaldo queda apagado |
| `POS_WEBHOOK_API_KEY` | Opcional, respaldo. API key del POS para `Authorization: Bearer` |
| `POS_PERMITIR_RED_LOCAL` | Solo desarrollo. Con `1`, el aviso al POS acepta receptores en `localhost`, loopback (127.x) y red privada (10/8, 172.16/12, 192.168/16), con http o https, para probar contra un receptor propio. Nunca abre el servicio de metadatos (169.254/16). Con `NODE_ENV=production` se ignora y el arranque lo avisa |
| `ODOO_URL`, `ODOO_DB`, `ODOO_USUARIO`, `ODOO_CLAVE`, `MESA_URL` | Solo para `npm run importar:odoo` |

## 9. Qué no hay

- Cuentas de usuario ni roles dentro del restaurante: hay un solo token.
- Varios restaurantes o sucursales: hoy una base es un restaurante.
- Integración con Soft Restaurant o con cualquier POS específico.
- Facturación, reportes exportables y cantidades por artículo.
- Predicción (ver el trabajo futuro de la sección 4).

## Componentes de terceros

Ninguno nuevo. XML-RPC, CSV, HMAC (`node:crypto`) y las gráficas SVG son código propio. Odoo (opcional, autohospedado) es un servicio externo que el restaurante instala por su cuenta.
