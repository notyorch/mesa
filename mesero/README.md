# Panel del mesero

Panel web para tablet (horizontal, desde 1024 px) con el que el mesero abre la mesa, captura la cuenta, comparte el QR y ve en tiempo real quién ya pagó y cuánto falta, hasta cerrar la mesa al 100% (#16, #17). HTML, CSS y JavaScript sin dependencias de framework. Carga `diseno/` sin copiarlo y sigue el patrón [`diseno/componentes/PanelMesero.md`](../diseno/componentes/PanelMesero.md).

## Probar en local

Desde la raíz del repositorio, con Node.js:

```
node comensal/servidor-local.js
```

Es el mismo servidor de la web del comensal: el panel y los celulares comparten las mismas mesas en memoria.

| Dirección | Qué muestra |
|---|---|
| `http://127.0.0.1:8080/mesero/index.html` | Lista de mesas y "Abrir mesa" |
| `http://127.0.0.1:8080/mesero/index.html?mesa=7` | Mesa 7, el caso de Ana, Beto y Carla |
| `http://127.0.0.1:8080/mesero/index.html?mesa=10&dev=1` | Mesa vacía, con los botones de desarrollo |

Para ver el flujo completo, abre en otra pestaña `http://127.0.0.1:8080/comensal/index.html?mesa=10`, únete con un nombre, reclama platillos y toca "Listo". El panel muestra el cambio en unos 2 segundos.

### Botones de desarrollo (`?dev=1`)

Mientras no exista el webhook de Pey (#9), un cobro nunca pasa a "Pagado" por sí solo. Con `?dev=1`, cada comensal con cobro muestra **"Simular pago"** y **"Vencer cobro"**. Solo existen en el servidor local y **no son pagos reales**: no deben aparecer en la demo ni en el video.

## Pruebas

```
node mesero/pruebas-rutas.js
```

Siete pruebas sin dependencias. Reproducen el ejemplo de AGENTS.md §3.4: pagado $203.50, en espera $236.50, sin cobro $143.00, falta $379.50 de $583.00.

## Archivos

- `index.html`: carga el sistema de diseño, la librería del QR y el panel.
- `mesero.js`: pantallas. Todo el acceso a datos está en el objeto `api`; con el backend real (#6) solo cambian las rutas. La pantalla no calcula dinero: muestra lo que devuelve el backend, en centavos.
- `rutas-mesero.js`: rutas simuladas del mesero. Se montan **encima** de `comensal/backend-simulado.js` sin modificarlo: lo que no es del mesero pasa al manejador del comensal. Se borra al conectar el backend real.
- `pruebas-rutas.js`: pruebas de esas rutas.
- `vendor/qrcode-generator.js`: librería de terceros para dibujar el QR (ver abajo).

## Rutas que agrega (simuladas, en centavos)

| Método y ruta | Para qué |
|---|---|
| `GET /api/mesas` | Lista de mesas con su resumen |
| `POST /api/mesas` `{ numero? }` | Abre una mesa vacía |
| `POST /api/mesas/:mesa/articulos` `{ nombre, montoCentavos }` | Captura un platillo |
| `DELETE /api/mesas/:mesa/articulos/:id` | Quita un platillo |
| `GET /api/mesas/:mesa/panel` | Todo lo que muestra el panel |
| `POST /api/mesas/:mesa/entrada` `{ abierta }` | Abre o cierra la entrada de comensales |
| `POST /api/mesas/:mesa/cobros/:comensal/tradicional` `{ medio }` | Registra un faltante cobrado en efectivo o tarjeta (R7) |
| `POST /api/mesas/:mesa/cerrar` | Cierra la mesa, solo al 100% (R6) |

Reglas que aplican: la cuenta no se puede cambiar una vez que hay cobros; el cobro tradicional solo se registra sobre un cobro vencido; la mesa solo se cierra cuando todos pagaron y no falta nada.

**Cambio que afecta a la web del comensal:** si el mesero cierra la entrada, `POST /api/mesas/:mesa/comensales` responde `409 { "error": "entrada-cerrada" }` a quien no estaba ya en la mesa.

## Decisiones

- **Cerrar la entrada.** Lo que nadie reclama se reparte entre quienes ya están en la mesa (R3). Si alguien se une después de que otros generaron su cobro, los cobros dejan de sumar la cuenta. El mesero puede cerrar la entrada cuando ya están todos, y si aun así pasa, el panel muestra "Los cobros no suman la cuenta".
- **"Otro comensal puede cubrirlo"** no aparece en la alerta de faltante mientras no se decida #11.
- **QR.** Codifica el enlace del comensal (`/comensal/index.html?mesa=<mesa>`) con la dirección del panel. En `127.0.0.1` solo abre en esa computadora; para los celulares hace falta la dirección pública (#5).

## Pendiente

- Conectar `api` al backend real (#6) y el estado "Pagado" al webhook de Pey (#9).
- Cómo registra el backend real el cobro tradicional para el cierre (R6, #10).
- Revisar en una tablet real.
- Ruta final del enlace del QR (`/m/<mesa>`), cuando se decida.

## Componentes de terceros

- **qrcode-generator** 2.0.4, de Kazuhiko Arase. Licencia MIT. Copia sin cambios de `dist/qrcode.js` del paquete npm, con su aviso en `vendor/AVISO-qrcode-generator.txt`. Va en la declaración del hackatón (#24).
- Tipografías del sistema de diseño (Figtree y Bricolage Grotesque, SIL OFL 1.1).
