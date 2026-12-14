# Web del comensal

Pantalla 1 del flujo del comensal (issue #12): abrir la mesa desde el QR, unirse con un nombre y ver la cuenta. HTML, CSS y JavaScript sin dependencias. Carga `diseno/` sin copiarlo.

## Probar en local

Desde la raíz del repositorio:

```
python -m http.server 8080 --bind 127.0.0.1
```

Abre `http://127.0.0.1:8080/comensal/index.html?mesa=7` (también sirve `/comensal/?mesa=7`).

| Mesa | Qué muestra |
|---|---|
| `?mesa=7` | Caso de Ana, Beto y Carla: Beto y Carla ya están, tú eres Ana |
| `?mesa=8` | Mesa abierta sin platillos: "La cuenta viene en camino" |
| `?mesa=9` | Mesa cerrada: "Esta mesa ya no está abierta" |
| `?mesa=99` | Mesa que no existe: mismo mensaje |

## Archivos

- `index.html`: carga el sistema de diseño y la app.
- `comensal.js`: pantallas. Todo el acceso a datos está en el objeto `api` (dos funciones). Al llegar el backend (#6) solo se reemplaza ese objeto.
- `datos-prueba.js`: mesas de prueba, en centavos.

## Pendiente

- Reclamar platillos (#13), propina y total (#14), pago (#15).
- Ruta final `/m/<mesa>`: hoy se lee `?mesa=` o el último tramo de `/m/<mesa>`.
- Componentes de terceros: ninguno; solo las fuentes del sistema de diseño.
