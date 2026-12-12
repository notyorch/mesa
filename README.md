# Mesa

*Una cuenta, y cada quien paga lo suyo.* Contexto, reglas y plan en [`AGENTS.md`](AGENTS.md). Diseño en [`diseno/README.md`](diseno/README.md).

## Levantar en local

Requiere **Node 24** (usa `node:sqlite` y ejecuta TypeScript sin compilar).

```bash
npm install
npm run dev        # o: npm start
```

Abre:

- Comensal: <http://127.0.0.1:3000/m/demo> (por omisión muestra a Ana; prueba `?c=beto` o `?c=carla`)
- Mesero: <http://127.0.0.1:3000/panel>
- Datos de la mesa con la cuenta calculada: <http://127.0.0.1:3000/api/mesas/demo>

Un solo servicio sirve todo. El diseño se carga desde `diseno/` en la ruta `/diseno/` sin copiarse. La mesa `demo` (Ana, Beto y Carla, caso de AGENTS.md §3.4) se siembra al arrancar en el archivo SQLite de `DB_PATH` (por omisión `data/mesa.db`). El contrato del API está en [`docs/api.md`](docs/api.md).

Variables (copia `.env.example` a `.env`; Node no lo lee solo: usa `node --env-file=.env src/servidor.ts` o expórtalas): `PORT`, `HOST`, `DB_PATH`, `PANEL_TOKEN`, `SEMBRAR_PRUEBA`.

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
