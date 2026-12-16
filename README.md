<p align="center">
  <img src="diseno/readme/banner.svg" alt="Mesa: One bill, everyone pays their own." width="100%">
</p>

<p align="center">
  <a href="https://github.com/notyorch/mesa/releases/latest"><img alt="Versión" src="https://img.shields.io/github/v/release/notyorch/mesa?style=flat-square&color=6a2bd8&label=versi%C3%B3n"></a>
  <a href="https://github.com/notyorch/mesa/actions/workflows/ci.yml"><img alt="CI" src="https://img.shields.io/github/actions/workflow/status/notyorch/mesa/ci.yml?branch=main&style=flat-square&label=CI"></a>
  <a href="LICENSE"><img alt="Licencia AGPL-3.0" src="https://img.shields.io/badge/licencia-AGPL--3.0-6a2bd8?style=flat-square"></a>
  <a href="https://github.com/notyorch/mesa/pkgs/container/mesa"><img alt="Imagen Docker" src="https://img.shields.io/badge/docker-ghcr.io%2Fnotyorch%2Fmesa-2496ED?style=flat-square&logo=docker&logoColor=white"></a>
  <img alt="Node 24" src="https://img.shields.io/badge/node-24-5FA04E?style=flat-square&logo=nodedotjs&logoColor=white">
</p>
<p align="center">
  <img alt="Pagos con CoDi" src="https://img.shields.io/badge/pagos-CoDi-00A19A?style=flat-square">
  <img alt="Integrado con el API de pey" src="https://img.shields.io/badge/API-pey-1F1B2E?style=flat-square">
  <img alt="0% de comisión por cobro" src="https://img.shields.io/badge/comisi%C3%B3n%20por%20cobro-0%25-22A06B?style=flat-square">
  <img alt="Hackatón México 2026" src="https://img.shields.io/badge/Hackat%C3%B3n%20M%C3%A9xico-2026-E8590C?style=flat-square">
</p>

<p align="center">
  <a href="https://mesa.ichkin.com">Demo</a> ·
  <a href="#despliegue-rápido">Despliegue rápido</a> ·
  <a href="#instalación-desde-el-repositorio">Instalación</a> ·
  <a href="docs/api.md">API</a> ·
  <a href="docs/seguridad.md">Seguridad</a>
</p>

<!-- VIDEO DE DEMOSTRACIÓN: reemplaza este bloque cuando el video esté listo.
<p align="center">
  <a href="URL_DEL_VIDEO"><img src="diseno/readme/video.png" alt="Ver el video de demostración" width="80%"></a>
</p>
-->

---

## Qué es Mesa

Mesa es una aplicación web para que un grupo en un restaurante pague la cuenta sin pasar la terminal cinco veces, sin que nadie adelante el dinero y sin el "luego te paso".

1. El mesero abre la mesa y captura la cuenta.
2. Cada comensal escanea el QR de la mesa, sin instalar nada ni crear cuenta, y marca lo que consumió.
3. Mesa calcula su parte exacta: lo suyo, su porción de lo compartido y una propina editable del 10%.
4. Cada quien paga su parte con **CoDi** desde la app de su banco. Mesa genera el cobro con el **API de pey**.
5. El mesero ve en una sola pantalla quién ya pagó y cuánto falta. La mesa se cierra solo al 100%.

| | |
|---|---|
| **Para el comensal** | Sin app ni cuenta. Paga solo lo suyo, con su banco, y recibe su recibo con la clave de rastreo. |
| **Para el mesero** | Una cuenta por mesa, estado en tiempo real y panel instalable en celular o tablet. |
| **Para el restaurante** | Sin comisión por cobro con CoDi, mesas que se cierran más rápido y sin cambiar su caja ni su punto de venta. |

Contexto, reglas de cobro y plan del proyecto en [`AGENTS.md`](AGENTS.md). Sistema de diseño en [`diseno/README.md`](diseno/README.md).

## Funciones

- **Cobro CoDi por comensal** con el API de pey: solicitud de pago al celular (por omisión), QR CoDi o enlace de pago.
- **Confirmación** por webhook firmado (Standard Webhooks) y, de respaldo, consulta a pey cada 15 segundos. Cada pago se aplica una sola vez.
- **Regla de la mesa:** lo compartido se divide entre quienes lo reclamaron y lo que nadie reclama, entre todos. Si un cobro vence a los 10 minutos, otro comensal puede cubrirlo o el mesero lo cobra como siempre.
- **Panel del mesero** con turnos que bloquean el cobro al vencer, instalable como app.
- **Panel del restaurante:** meseros, menú con 11 monedas, platillos más pedidos con gráficas y tendencia estimada, marca propia con vista previa y aviso firmado al punto de venta.
- **Lista para internet:** HTTPS automático, cabeceras de seguridad, límites por IP y tokens fuertes en producción ([`docs/seguridad.md`](docs/seguridad.md)).

## Despliegue rápido

Un solo contenedor trae Mesa y Caddy, con HTTPS automático de Let's Encrypt. Funciona en servidores amd64 y arm64.

**Requisitos:** Linux con Docker y 1 GB de RAM, un registro DNS **A** de tu dominio hacia la IP del servidor y los puertos **80 y 443** abiertos.

1. Crea el archivo de configuración `mesa.env` (permiso 600):

   ```bash
   umask 077
   cat > mesa.env <<'EOF'
   MESA_DOMINIO=mesa.turestaurante.com
   MESA_CORREO=tu@correo.com
   PEY_API_KEY=
   PEY_WEBHOOK_SECRET=
   EOF
   ```

2. Arranca Mesa:

   ```bash
   docker run -d --name mesa --restart unless-stopped \
     -p 80:80 -p 443:443 -v mesa-datos:/datos \
     --env-file mesa.env \
     ghcr.io/notyorch/mesa:latest
   ```

3. Revisa el log con `docker logs mesa`. La primera vez Mesa genera `PANEL_TOKEN`, `RESTAURANTE_TOKEN` y la llave maestra, y muestra los dos tokens y las URLs:
   - `https://<dominio>/restaurante`: panel del restaurante.
   - `https://<dominio>/panel`: panel del mesero.
   - `https://<dominio>/webhooks/pey`: URL del webhook para el portal de pey.

4. Registra el webhook en pey, pega su secreto en `PEY_WEBHOOK_SECRET` y vuelve a crear el contenedor.

`mesa.turestaurante.com` es solo un ejemplo: Mesa no trae ningún dominio preconfigurado. Lo que pongas en `mesa.env` (por ejemplo, un `RESTAURANTE_TOKEN` propio de 24 caracteres o más) tiene prioridad sobre lo generado.

<details>
<summary><b>Operar el contenedor</b></summary>

| Tarea | Comando |
|---|---|
| Ver los tokens otra vez | `docker exec mesa mesa-tokens` |
| Respaldar la base | `docker exec mesa mesa-respaldar` (copia en `/datos/respaldos/`) |
| Verificar el certificado TLS | `docker exec mesa mesa-verificar-tls` |
| Verificar TLS cada 12 horas | agrega `-e MESA_TLS_CADA_HORAS=12` al `docker run` |
| Actualizar | `docker pull ghcr.io/notyorch/mesa:latest`, `docker rm -f mesa` y el mismo `docker run` |

- **Datos:** la base, los certificados, los secretos y los respaldos viven en el volumen `mesa-datos`. `docker rm -f mesa` no lo borra; `docker volume rm mesa-datos` sí. Respalda aparte `/datos/secretos.env`, porque trae la llave maestra.
- **Sin `MESA_DOMINIO`:** solo HTTP en el puerto 80, para pruebas. pey exige https para el webhook.
- **Proxy propio:** `MESA_PROXY_INTERNO=0` apaga Caddy y deja a Mesa en el puerto 3000.
- **Pruebas sin pey:** `-e PEY_MODO=doble -e NODE_ENV=development` simula los cobros.
- **Puertos:** Caddy escucha en 80 y 443 como usuario sin privilegios (`setcap cap_net_bind_service`). Si tu entorno no lo permite, agrega `--cap-add NET_BIND_SERVICE`.
- **Instalador guiado:** cada release publica `mesa-instalador-<versión>.tar.gz`, con un asistente y respaldos sobre `docker compose` ([`instalador/README.md`](instalador/README.md)).

</details>

## Instalación desde el repositorio

Requiere **Node 24**: usa `node:sqlite` y ejecuta TypeScript sin compilar.

```bash
git clone https://github.com/notyorch/mesa.git
cd mesa
npm install
npm run configurar   # pide la API key de pey sin mostrarla y escribe .env (permiso 600)
npm run dev
```

Para desarrollar sin pey, los cobros se simulan:

```bash
PANEL_TOKEN=cualquier-valor PEY_MODO=doble SEMBRAR_PRUEBA=1 npm run dev
```

| Pantalla | URL local |
|---|---|
| Comensal (mesa de prueba) | <http://127.0.0.1:3000/m/demo> |
| Mesero | <http://127.0.0.1:3000/panel> |
| Restaurante | <http://127.0.0.1:3000/restaurante> |

- `SEMBRAR_PRUEBA=1` crea la mesa `demo` con Ana, Beto y Carla (el caso de `AGENTS.md` §3.4).
- Con `PEY_MODO=doble`, `POST /dev/pey/pagar/:cobroId` marca un cobro como pagado.
- `npm run dev` carga `.env` si existe (copia `.env.example`). Lo que exportes en la terminal tiene prioridad.
- Para construir la imagen desde el código: `docker build -t mesa .`. El `docker-compose.yml` de la raíz espera un proxy TLS delante.

| Comando | Qué hace |
|---|---|
| `npm test` | Pruebas del motor de reglas, las rutas y las apps |
| `npm run tipos` | Revisión de tipos con `tsc` |
| `npm run configurar` | Asistente de `.env` (pey, tokens, medio de cobro) |
| `npm run importar:odoo` | Importa el menú desde Odoo |

## Pey

`src/pey/` implementa los cobros sobre el API de pey y recibe sus webhooks. El detalle de cada medio de cobro, la conciliación y la prueba real está en [`docs/integracion-pey.md`](docs/integracion-pey.md). La referencia del API de pey está en [`docs/pey.md`](docs/pey.md).

| Variable | Qué es |
|---|---|
| `PEY_MODO` | `real` (por omisión) o `doble` (simula cobros, solo para desarrollar; en producción no arranca) |
| `PEY_API_KEY` | API key de pey. Solo en el entorno del servidor, nunca en el repo ni en logs |
| `PEY_WEBHOOK_SECRET` | Secreto de firma del webhook. Sin él, `POST /webhooks/pey` responde 503 |
| `PEY_MEDIO` | `push_notification` (por omisión), `link` o `qr`. Con `link`, pey puede sumar una comisión al que paga |
| `MESA_URL_PUBLICA` | Base https pública. Solo la exige `PEY_MEDIO=link`; con la imagen sale de `MESA_DOMINIO` |
| `PEY_CONSULTA_CADA_SEG` | Cada cuántos segundos se consulta a pey por cobros pendientes. Por omisión 15; `0` la apaga |

## Estructura

| Carpeta | Qué hay |
|---|---|
| `src/reglas/` | Motor de reglas de cobro en centavos enteros |
| `src/pey/` | Cliente de pey, webhook firmado, conciliación y reloj de vencimiento |
| `src/restaurante/`, `src/meseros/`, `src/marca/` | Panel del restaurante, meseros y turnos, marca propia |
| `src/seguridad/` | Cabeceras, límites, tokens, cifrado y firmas |
| `src/db.ts`, `src/app.ts`, `src/servidor.ts` | SQLite, rutas Fastify y arranque |
| `app/comensal/`, `app/panel/`, `app/restaurante/`, `app/recibo/` | Las apps web |
| `docker/`, `instalador/` | Imagen todo en uno e instalador guiado |
| `diseno/` | Sistema de diseño compartido |
| `docs/` | API, pey, seguridad, restaurante, contrato del POS y terceros |

## Reglas de cobro

`calcularCuenta()` en `src/reglas/cuenta.ts` recibe artículos, comensales y reclamos, y regresa consumo, propina y total por comensal. Un artículo reclamado por *k* personas se divide entre esas *k*, y lo que nadie reclama, entre todos. El centavo sobrante lo absorbe el primero que reclamó el artículo, y la propina se redondea al centavo más cercano. Las reglas completas (R1 a R9) están en [`AGENTS.md`](AGENTS.md) §3.

## Contribuir

Lee [`CONTRIBUTING.md`](CONTRIBUTING.md): una rama por issue, commits en español con `Refs #n` y pull request a `main` con el CI en verde.

## Equipo

| Persona | Rol |
|---|---|
| **Jorge Vargas** ([@notyorch](https://github.com/notyorch)) | Integración con pey, backend y repositorio |
| **Isabella Cuevas** ([@Bellapon](https://github.com/Bellapon)) | Web móvil del comensal y voz del video |
| **David Martín** ([@cr4ck3r-ssh](https://github.com/cr4ck3r-ssh)) | Panel del mesero |

Hecho para [Hackatón México 2026](https://hackatonmexico.com). CoDi® es una marca del Banco de México. Mesa no es un producto oficial de pey ni del Banco de México.

## Licencia

Mesa es software libre bajo **AGPL-3.0-only** (texto en [`LICENSE`](LICENSE)). © 2026 el equipo de Mesa (Jorge Vargas, Isabella Cuevas y David Martín). Quien ofrezca Mesa, modificado, como servicio en red debe publicar su código fuente a los usuarios de ese servicio (AGPL §13). Los titulares también ofrecen licencias comerciales: escríbeles por el repositorio.
