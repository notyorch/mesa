# Web del comensal

Pantallas 1 a 5 del flujo del comensal: abrir la mesa desde el QR y unirse con un nombre (#12), reclamar platillos (#13), revisar el total con propina y botón "Listo" (#14), y pagar con CoDi y ver el pago confirmado (#15, con cobro simulado). HTML, CSS y JavaScript sin dependencias. Carga `diseno/` sin copiarlo.

## Probar en el emulador de Android (sin instalar nada)

Desde la raíz del repositorio, con Node.js:

```
node comensal/servidor-local.js
```

Con el servidor en marcha, **todos los celulares (o pestañas) que entren a la misma mesa se ven entre sí**: lo que reclama uno aparece en los demás en unos 2 a 3 segundos. Para probar con varias personas usa la mesa 10, que empieza vacía: `http://10.0.2.2:8080/comensal/index.html?mesa=10`. Cada pestaña o emulador cuenta como una persona distinta. Al detener el servidor, las mesas empiezan de nuevo.

En el Chrome del emulador de Android Studio abre `http://10.0.2.2:8080/comensal/index.html?mesa=7`. La dirección `10.0.2.2` es la forma en que el emulador llega a esta computadora. El servidor solo escucha en `127.0.0.1`.

## Probar en local

Desde la raíz del repositorio:

```
python -m http.server 8080 --bind 127.0.0.1
```

Abre `http://127.0.0.1:8080/comensal/index.html?mesa=7` (también sirve `/comensal/?mesa=7`).

| Mesa | Qué muestra |
|---|---|
| `?mesa=7` | Caso de Ana, Beto y Carla: Beto y Carla ya están, tú eres Ana |
| `?mesa=10` | Mesa vacía para probar con varios celulares a la vez |
| `?mesa=8` | Mesa abierta sin platillos: "La cuenta viene en camino" |
| `?mesa=9` | Mesa cerrada: "Esta mesa ya no está abierta" |
| `?mesa=99` | Mesa que no existe: mismo mensaje |

## Archivos

- `index.html`: carga el sistema de diseño y la app.
- `comensal.js`: pantallas. Todo el acceso a datos está en el objeto `api` (dos funciones). Al llegar el backend (#6) solo se reemplaza ese objeto.
- `datos-prueba.js`: mesas de prueba, en centavos.
- `backend-simulado.js`: hace el reparto R1 a R3, la propina (R4) y el cobro con bloqueo (R5, R9) que hará el backend real (#7). La pantalla no calcula partes; solo las muestra. Se borra al conectar el backend.

## Pendiente

- **Pago real con Pey (#8, #9, #3).** Hoy el cobro es simulado y no trae enlace de pago ni QR. La pantalla ya muestra "Pagar con mi banco" y "Copiar enlace de pago" cuando el cobro trae un `enlace` https. El QR para otro celular falta hasta saber qué devuelve Pey. No se usa `Mesa.maquetaQR()`, porque no se puede escanear.
- El avance de la mesa y el estado de cada persona se leen de `GET /api/mesas/:mesa/panel` (rutas del panel del mesero). El backend real debería dar al comensal solo lo que necesita.
- Para ver las pantallas de pago sin Pey, abre la página con `&dev=1`: aparecen "Simular pago" y "Vencer cobro". Solo para pruebas.
- Para ver el error al generar el cobro, abre la página con `?fallo=cobro`.
- "Para toda la mesa" (R2) muestra artículos con `paraToda: true`, pero sigue sin definirse quién mueve un platillo a esa sección.
- Ruta final `/m/<mesa>`: hoy se lee `?mesa=` o el último tramo de `/m/<mesa>`.
- Componentes de terceros: ninguno; solo las fuentes del sistema de diseño.
