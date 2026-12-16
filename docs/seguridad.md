# Seguridad de Mesa

Auditoría de caja blanca del 15 de diciembre de 2026 (issue #26, rama `issue-54-seguridad`), hecha solo contra servidores propios (el código en pruebas, un servidor local con `PEY_MODO=doble` y la imagen de Docker en loopback). Pruebas: `src/seguridad/*.test.ts`. Antes de exponer Mesa a internet, recorre la lista de la sección 6.

## 1. Modelo de amenazas

| Quién | Qué puede hacer por diseño | Qué no debe poder |
|---|---|---|
| **Cualquier persona en internet** | Abrir `/panel`, `/restaurante`, `/m/:id` (HTML y estáticos públicos) y pedir `/salud`. | Llamar a una ruta con datos o acciones sin su token o sin conocer el id de la mesa. |
| **Comensal** (tiene el QR, es decir el id de la mesa) | Ver el estado público de la mesa, unirse y, con el token que recibe al unirse, reclamar, poner propina, pagar y cubrir faltantes en su nombre. | Ver otra mesa, leer o cambiar la cuenta, el enlace de pago o el recibo de otro comensal, entrar al panel, leer menú, analíticas o recibos de mesa. |
| **Mesero** (acceso propio, #52) | Cobrar y cerrar las mesas de su turno. | Operar fuera de turno o en mesas que no son de su turno; abrir `/api/restaurante`. |
| **PANEL_TOKEN** | Acceso general del mesero, sin turno. | Abrir `/api/restaurante`. |
| **Restaurante** (`RESTAURANTE_TOKEN`) | Menú, meseros, marca, aviso al POS, analíticas. | Ver secretos: la API key de Pey no pasa por la interfaz y la del POS se guarda cifrada. |
| **Pey** | Avisar pagos por webhook firmado. | Registrar un pago sin firma válida, con firma vieja o por segunda vez. |
| **Atacante en internet** | Adivinar ids y tokens, mandar cuerpos grandes, abrir miles de conexiones, mandar HTML/SVG/CSV hostiles por las rutas con token robado. | Leer secretos, ejecutar scripts en el navegador de otro, hacer que Mesa pida URLs internas (SSRF). |

Activos: dinero de los cobros (los montos salen del servidor, nunca del navegador), tokens, API key de Pey, llave maestra, base SQLite.

## 2. Secretos y arranque

- Con `NODE_ENV=production` (lo fija el Dockerfile) Mesa **no arranca** si `PANEL_TOKEN` o `RESTAURANTE_TOKEN` faltan, tienen menos de 24 caracteres, son valores típicos, o son iguales entre sí; tampoco con `SEMBRAR_PRUEBA=1` ni con `PEY_MODO=doble`. Genera cada token con `openssl rand -base64 32` o con `npm run configurar`. Fuera de producción solo avisa. El mensaje de error nunca imprime el valor.
- Avisos fuertes en producción: falta `PEY_WEBHOOK_SECRET`, `MESA_LLAVE_MAESTRA` o `TRUST_PROXY`.
- Comparación de tokens: SHA-256 de ambos lados y `timingSafeEqual` (tiempo constante, sin filtrar la longitud). Los tokens de mesero son de 256 bits; en la base solo queda su SHA-256; regenerar o revocar corta el acceso al instante (consulta por hash en cada petición).
- Token del comensal (#55): 32 bytes aleatorios al unirse, devueltos una sola vez; en la base solo su SHA-256 (`comensales.token_hash`), comparado en tiempo constante. Un comensal inexistente, ajeno o sin token recibe el mismo 403, así no se pueden enumerar ids. Se guarda en `localStorage` del celular por mesa: quien tenga acceso al celular desbloqueado es ese comensal.
- Cifrado en reposo: AES-256-GCM, IV aleatorio de 12 bytes por cifrado, etiqueta de 16 bytes, AAD con versión de llave e id del dato. La llave maestra (`MESA_LLAVE_MAESTRA`, 32 bytes en base64) vive solo en el entorno. Respáldala por separado de la base: sin ella los secretos guardados no se recuperan. Rotación: no implementada (ver `shortcut` en `src/seguridad/cifrado.ts`).
- `.env.example` no trae valores. `.env`, `*.pem`, `*.key`, `*.swp` y `..env*` están en `.gitignore` y en `.dockerignore`.
- Los errores 5xx responden `Error interno.` sin traza; la traza solo va al log del servidor, que no registra cuerpos, cabeceras ni tokens.

## 3. SSRF

- **Favicon** (`src/marca/favicon.ts`): solo https al 443, resuelve el nombre y rechaza si alguna dirección es interna, conecta a la IP ya validada (sin DNS rebinding), revisa cada redirección. Sin cambios.
- **Aviso al POS** (`src/restaurante/webhook.ts`), corregido en esta auditoría: antes solo se bloqueaban IP literales internas y un nombre que resolviera a una IP interna pasaba. Ahora la URL se valida al guardarla (IP literal con la misma lista del favicon, nombres `localhost`, `.internal`, `.local`) y la conexión resuelve el nombre, rechaza si **alguna** dirección es interna (incluido el servicio de metadatos de la nube, link-local) y usa la dirección validada. No se siguen redirecciones y la respuesta no se lee ni se devuelve. Recomendado además: en el grupo de seguridad del servidor, salida solo a 443 y, si usas EC2, IMDSv2 con `HttpPutResponseHopLimit=1` (así un contenedor no alcanza los metadatos).
- **Excepción de desarrollo** `POS_PERMITIR_RED_LOCAL=1`: apaga las reglas anteriores solo para receptores en loopback o red privada (10/8, 172.16/12, 192.168/16), para poder probar el aviso `mesa.pos.v1` contra un receptor local. El servidor la ignora si `NODE_ENV=production` y escribe un aviso al arrancar (`redLocalDeEntorno` en `src/restaurante/webhook.ts`, con prueba en `pos.test.ts`). En la lista de verificación de despliegue: no definirla.
- La conexión a Pey va a `PEY_BASE_URL` (variable de entorno, no del usuario).

## 4. Cabeceras, CORS y navegador

Todas las respuestas llevan (`src/seguridad/cabeceras.ts`): `Content-Security-Policy` (`script-src 'self'`, sin scripts en línea ni `eval`; `object-src 'none'`; `base-uri 'none'`; `frame-ancestors 'self'`), `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy: no-referrer` (la URL `/m/:id` es una credencial), `Permissions-Policy` sin cámara, micrófono ni ubicación, y `Cross-Origin-Opener-Policy`/`Cross-Origin-Resource-Policy: same-origin`. `/api` y `/webhooks` responden `Cache-Control: no-store`. `/marca/logo` conserva su CSP propio con `sandbox`.

- La vista previa de Personalización es un iframe del mismo origen: por eso `SAMEORIGIN` y no `DENY`.
- `style-src` lleva `'unsafe-inline'` (las barras usan `style="width:NN%"` y la vista previa escribe un `<style>`); riesgo aceptado: no hay scripts en línea.
- `diseno/bundle.css` importa las tipografías de Mesa desde Google Fonts; el CSP permite solo `fonts.googleapis.com` y `fonts.gstatic.com`. Verificado con Chromium sin violaciones al cargar `/panel`, `/restaurante`, la vista previa, `/m/demo` y `/marca/muestras`.
- **HSTS**: se envía solo si la petición llegó por https a través de un proxy de confianza (`TRUST_PROXY`), 180 días. `MESA_HSTS=<segundos>` lo fuerza, `MESA_HSTS=0` lo apaga. Sube a 1 año (`31536000`) cuando el despliegue esté estable; no pongas `includeSubDomains`/preload sin decidirlo.
- **CORS**: no hay `@fastify/cors`; no se manda ninguna cabecera `Access-Control-*` y el preflight falla. Los tokens van en cabeceras propias (no cookies) y los POST exigen `application/json`, así que un formulario de otro sitio no puede disparar acciones con credenciales. No hay cookies.
- **XSS**: ninguna app inserta datos del servidor con `innerHTML` (los nombres de mesa, platillos, meseros, marca, sucursal y recibos se escriben con `textContent`/`append`); `innerHTML` solo se usa para iconos fijos. El HTML de marca escapa `& < > " '`; el CSS de marca solo acepta colores de una lista cerrada (`color.ts`) y fuentes del catálogo. `postMessage` de la vista previa verifica origen y `source` en ambos sentidos y manda a `location.origin`.
- **Logo SVG**: se rechazan `<script>`, `on*=`, `javascript:`, elementos activos, enlaces externos, `@import`, y (nuevo) referencias numéricas `&#…;`, DOCTYPE con definiciones y animaciones `set/animate*`. Además se sirve como imagen con CSP `sandbox`.
- **Service worker** (`/panel-sw.js`, alcance `/panel`): solo guarda HTML, JS, CSS e iconos; nunca `/api` ni `/webhooks`. El token del mesero viaja en el fragmento `#t=` (no llega al servidor ni a logs) y se limpia de la URL. El token queda en `localStorage` (app instalada) o `sessionStorage`: no hay XSS conocido, pero quien tenga acceso al dispositivo lo puede leer; revoca el acceso desde `/restaurante` si se pierde un celular.

## 5. Límites

| Límite | Valor | Dónde |
|---|---|---|
| Cuerpo de petición | 1 MiB (413 si se pasa); webhook de Pey 256 KiB | `bodyLimit` en `src/app.ts` |
| Logo / CSV | 200 KB / dentro del cuerpo de 1 MiB, máx. filas del menú | `marca.ts`, `menu.ts` |
| Tiempos | petición completa 30 s, conexión 60 s, keep-alive 5 s | `src/app.ts` |
| Peticiones a `/api` y `/webhooks` | 1200/min por IP (`LIMITE_API_POR_MINUTO`), 429 + `Retry-After` | `src/seguridad/limites.ts` |
| Rutas que llaman a Pey (`listo`, `reenviar`, `desbloquear`, `cubrir`) | 30/min por IP, mesa y ruta (`LIMITE_PETICIONES_POR_MINUTO`) | `src/api/rutas.ts` |
| Tokens equivocados | 10 respuestas 401 en 5 min bloquean a esa IP las peticiones con credenciales (429 `demasiados_intentos`) | `limites.ts` |
| Conexiones SSE | 40 abiertas por IP | `src/api/rutas.ts` |
| Comensales por mesa | 30 | `servicio.ts` |

- **IP real**: por omisión Mesa ignora `X-Forwarded-For` (`TRUST_PROXY=0`), así que nadie puede falsificar su IP. Detrás de un proxy con un salto (Caddy, nginx, ALB) pon `TRUST_PROXY=1`: se usa la IP que el proxy añadió al final de la cabecera. El proxy debe **añadir** (o reemplazar) `X-Forwarded-For` y `X-Forwarded-Proto`, y el puerto de Mesa no debe ser alcanzable sin pasar por él. Con dos proxies en cadena (CDN + ALB), `TRUST_PROXY=2`.
- Compromiso del bloqueo por tokens: quien comparte red con el mesero (el wifi del restaurante) puede bloquearle las peticiones con credenciales durante 5 minutos mandando 10 tokens malos. Con tokens de 24+ caracteres aleatorios la fuerza bruta no es viable de todos modos; si este bloqueo molesta en la práctica, sube el umbral (`maxFallosAuth` en `crearApp`).
- Los contadores viven en memoria de un proceso: con más de una instancia hay que moverlos al proxy o a un almacén compartido.

## 6. Lista de verificación de despliegue

**Atajo (0.2.0): la imagen todo en uno y el paquete instalable.** La imagen `ghcr.io/notyorch/mesa` lleva Mesa y Caddy (TLS automático) y se arranca con un `docker run` (README, "Instalar en un minuto"): sin `MESA_DOMINIO` solo sirve HTTP y avisa que es para pruebas; la primera vez genera `PANEL_TOKEN`, `RESTAURANTE_TOKEN` y `MESA_LLAVE_MAESTRA` aleatorios en `/datos/secretos.env` (600) y no imprime la llave maestra ni las claves de Pey. Con `docker exec mesa mesa-tokens` se vuelven a ver los tokens. El paquete `instalador/` usa la misma imagen: `instalador/` (se descarga del release como `mesa-instalador-<versión>.tar.gz`) cumple casi toda esta lista sin pasos manuales: `instalar.sh` genera `PANEL_TOKEN`, `RESTAURANTE_TOKEN` y `MESA_LLAVE_MAESTRA` con `openssl rand`, pide las claves de Pey sin eco, escribe `.env` con permiso 600, levanta Mesa sin publicar el 3000, detrás del Caddy de la imagen (TLS automático, 80 y 443) y avisa si el DNS no apunta al servidor. Quedan por tu cuenta: el firewall (solo 80 y 443; SSH restringido), IMDSv2 en EC2, `respaldar.sh` programado y copiado fuera del servidor, y el respaldo aparte de la llave maestra. La verificación opcional del certificado (`docker exec mesa mesa-verificar-tls`) revisa cadena, nombre, fechas, TLS 1.2+ y 1.3, HSTS y que el certificado servido sea el mismo que Caddy guardó (detecta un certificado cambiado por un intermediario). Detalles en [`instalador/README.md`](../instalador/README.md).

**Variables (en `.env` del servidor, nunca en git)**
- [ ] `PANEL_TOKEN` y `RESTAURANTE_TOKEN`: distintos, de 24+ caracteres, generados (`openssl rand -base64 32`).
- [ ] `PEY_API_KEY`, `PEY_WEBHOOK_SECRET` (el servidor avisa si faltan), `PEY_MODO=real` (o vacío).
- [ ] `MESA_LLAVE_MAESTRA` generada con `npm run configurar` y respaldada aparte de la base.
- [ ] `MESA_URL_PUBLICA=https://mesa.turestaurante.com` si usas enlace de pago.
- [ ] `POS_PERMITIR_RED_LOCAL` sin definir (solo desarrollo).
- [ ] `TRUST_PROXY=1` (ya lo fija `docker-compose.yml`); `SEMBRAR_PRUEBA=0`.
- [ ] El `.env` con permisos `600` y fuera del contexto de build (`.dockerignore` ya lo excluye).

**TLS y red**
- [ ] Proxy TLS (Caddy o nginx; en AWS, ALB o Caddy en la instancia) con certificado válido en `mesa.turestaurante.com`, redirección de 80 a 443, TLS 1.2 como mínimo.
- [ ] El proxy envía `X-Forwarded-For` y `X-Forwarded-Proto`, y reenvía `/webhooks/pey` sin tocar el cuerpo (la firma se calcula sobre los bytes exactos).
- [ ] Firewall/grupo de seguridad: **entrada solo 443** (y 80 si el proxy lo usa para el certificado; SSH 22 solo desde tu IP o por SSM). El 3000 no se publica: `docker-compose.yml` lo liga a `127.0.0.1`.
- [ ] Salida: solo 443 (Pey y el POS). EC2: IMDSv2 obligatorio con `HttpPutResponseHopLimit=1`.
- [ ] Después del primer despliegue, comprueba: `curl -sI https://mesa.turestaurante.com/panel` trae `strict-transport-security` y `content-security-policy`; `curl -s -o /dev/null -w '%{http_code}' https://mesa.turestaurante.com/api/mesas` da 401; `curl http://<ip-publica>:3000` no conecta.

**Contenedor**
- [ ] `docker compose up -d --build`; `docker compose ps` muestra `healthy` (HEALTHCHECK a `/salud`).
- [ ] Corre como `node` (no root), sin capacidades, sistema de archivos de solo lectura y `no-new-privileges` (ya en `docker-compose.yml`). La imagen no lleva `.env`, `data/`, `.git`, pruebas, `docs/` ni `wt/`.
- [ ] La base vive en el volumen `mesa-datos` (`/datos/mesa.db`), no en la imagen.

**Respaldos**
- [ ] Respaldo diario del volumen con la base: `docker compose exec mesa node -e "const {DatabaseSync}=require('node:sqlite');new DatabaseSync('/datos/mesa.db').exec(\"VACUUM INTO '/datos/respaldo.db'\")"` y copia `respaldo.db` fuera de la instancia (S3 con cifrado, snapshot de EBS). No copies solo `mesa.db` mientras corre: usa `VACUUM INTO` o detén el contenedor (el WAL tiene datos recientes).
- [ ] Respaldo de `MESA_LLAVE_MAESTRA` en un gestor de secretos, separado del respaldo de la base.
- [ ] Prueba una restauración antes de la demo.

**Mantenimiento**
- [ ] `npm audit` (incluye dev) sin vulnerabilidades al desplegar; actualiza la imagen base `node:24-slim` al reconstruir.
- [ ] Acciones de GitHub fijadas por SHA (`.github/workflows/ci.yml` y `release.yml`). El release solo usa `GITHUB_TOKEN` (sin secretos de Pey) y se dispara con tags `v*`: protege los tags en GitHub para que solo los cree quien administra. El CI corre en un runner propio y solo para el repo o colaboradores; no lo abras a forks.
- [ ] Rota `PANEL_TOKEN` y `RESTAURANTE_TOKEN` si alguien que los conocía sale del equipo; los de mesero se regeneran desde `/restaurante`.

## 7. Hallazgos de la auditoría

| # | Hallazgo | Severidad | Estado |
|---|---|---|---|
| 1 | SSRF en el aviso al POS: un nombre que resolvía a una IP interna (metadatos de la nube, red de la VPC) no se detectaba y la lista de IP literales era incompleta (p. ej. NAT64, 6to4, multicast, 198.18/15). | Crítica en EC2 | Corregido con prueba (`seguridad.test.ts`) |
| 2 | Producción arrancaba con tokens vacíos o triviales (`123`); en producción un `PANEL_TOKEN` débil da control total de cobros. | Alta | Corregido con prueba (`arranque.test.ts`, `pey.test.ts`) |
| 3 | Sin límite a intentos de token ni tope general por IP. | Alta | Corregido con prueba |
| 4 | Sin `trustProxy` explícito: detrás de un proxy toda IP es la del proxy, y con `trustProxy: true` sería falsificable. Ahora saltos configurables (`TRUST_PROXY`), 0 por omisión. | Alta | Corregido con prueba |
| 5 | Sin cabeceras de seguridad (CSP, nosniff, framing, Referer con la URL de la mesa, HSTS). | Media | Corregido con prueba; CSP verificado en Chromium |
| 6 | Un mesero con acceso propio podía leer `GET /api/mesas/:mesa/recibo` de mesas fuera de su turno. | Media | Corregido con prueba |
| 7 | SSE sin tope de conexiones por IP. | Media | Corregido con prueba |
| 8 | Docker: sin HEALTHCHECK, `.dockerignore` sin `data/`, `*.swp`, `..env*`, `docs/`, `wt/`; `docker-compose` publicaba el 3000 en todas las interfaces; contenedor con capacidades y escritura en disco. | Media | Corregido (imagen construida y probada: usuario `node`, `healthy`, sin `.env`/`data`) |
| 9 | Timeouts y límites implícitos (`requestTimeout` sin límite en Fastify). | Media | Corregido (explícitos; 413 verificado) |
| 10 | Acción de GitHub `actions/checkout@v4` sin fijar. | Baja | Corregido (SHA de v4.2.2) |
| 11 | SVG del logo: referencias numéricas (`&#106;avascript:`), DOCTYPE con definiciones y animaciones podían esconder cargas. Seguía sin ejecutarse (se sirve como `<img>` y con CSP `sandbox`). | Baja | Corregido con prueba |
| 12 | `scripts/configurar-env.sh` no generaba `RESTAURANTE_TOKEN`. | Baja | Corregido |
| 13 | Dentro de una mesa, quien tenía el QR veía los ids de los demás comensales y con ellos podía leer el cobro propio de otro (con su enlace de pago) y su recibo (banco y clave de rastreo), o actuar por él (reclamos, propina, Listo). No cruzaba a otras mesas. | Media | Corregido con prueba (#55, `comensal.test.ts`): token por comensal de 256 bits (`X-Comensal-Token`, solo su hash en la base); el panel y el mesero de su turno siguen viendo todo. Comensales anteriores a la v12: ver `docs/api.md` v1.17 |
| 14 | Ids de mesa y cobro de 48 bits (`randomBytes(6)`). Adivinar uno exige ~2^47 intentos a 1200/min por IP. | Baja | Aceptado; con el tope por IP no es viable |
| 15 | El token del mesero queda en `localStorage` de la app instalada. | Baja | Aceptado (sin XSS conocido; revocable desde `/restaurante`) |
| 16 | El bloqueo por tokens equivocados permite a alguien en el mismo wifi bloquear al personal 5 min. | Baja | Aceptado (ver sección 5) |
| 17 | `diseno/bundle.css` carga tipografías de Google Fonts: cada comensal le revela su IP a un tercero y el CSP debe permitirlo. | Baja | Documentado; propuesta: servirlas desde `/marca/fuentes` |
| 18 | Los contadores de límites viven en memoria de un proceso. | Baja | Aceptado (una sola instancia; `shortcut` documentado) |
| 19 | Rotación de llave maestra no implementada. | Baja | Documentado |
| — | Sin hallazgo, verificado: dependencias (`npm audit`, incluyendo dev: 0 vulnerabilidades; lockfile presente), SQL (todas las consultas parametrizadas; lo interpolado son constantes), traversal en estáticos (403/404), webhook de Pey (firma HMAC sobre cuerpo crudo, tolerancia 5 min, idempotencia por `transactionId`, 503 sin secreto, 401 sin firma), comparación de tokens, cifrado AES-256-GCM, errores genéricos en producción, CORS cerrado, service worker. | — | OK |

Qué no se revisó: la infraestructura real (EC2/Lightsail, proxy, grupos de seguridad), el POS de un restaurante, pruebas de carga, y los flujos del navegador más allá de la carga inicial de cada pantalla (la CSP no se probó interactuando con cada botón).
