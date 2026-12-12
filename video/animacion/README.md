# Animación del video (#19, parte animada)

Escenas explicativas del video de 3 minutos, hechas con three.js. La escena 4 (demo real) **no** se anima: queda un cuadro negro de 95 s para insertar la grabación de la app. No lleva audio; la voz en off se agrega después.

## Escenas y tiempos (guion: `docs/video/guion.md`)

| Tecla | Escena | Duración | Contenido |
|---|---|---|---|
| 1 | Gancho | 8 s | Cinco tarjetas se amontonan: "La cuenta. Cinco tarjetas. Un lío." |
| 2 | Problema | 17 s | Mesa con cinco avatares, tarjeta que pasa de mano en mano, cuenta tachada, reloj |
| 3 | Solución | 15 s | "Mesa", el lema y los tres pasos |
| 4 | Demo real | 95 s | Cuadro negro (placeholder) |
| 5 | Por qué importa | 20 s | Platillos de $530.00 repartidos entre Ana, Beto y Carla (caso de `AGENTS.md` §3.4) y tres razones |
| 6 | Cierre | 15 s | La cuenta se cubre al 100 % (limón al pagar), "Mesa", lema y dirección |

Total: 8 + 17 + 15 + 95 + 20 + 15 = 170 s = 2:50. Las duraciones están en `escenas.js` (`ESCENAS`).

## Cómo abrirla

Necesita un servidor local, porque los módulos de JavaScript no cargan desde `file://`. Desde la **raíz del repositorio** (para que resuelva `../../diseno/tokens.css`):

```
python3 -m http.server 8080 --bind 127.0.0.1
```

Abre `http://127.0.0.1:8080/video/animacion/index.html`.

- Teclas **1 a 6** o los botones: saltan a la escena y la reproducen.
- **Espacio**: pausa o reproduce. **← →**: ±1 s. **Todo seguido**: encadena las escenas.
- Con `prefers-reduced-motion` la vista normal no arranca sola, usa un cuadro fijo y quita el rebote. El modo grabar siempre usa el movimiento completo.

## Cómo grabarla como video

1. Abre `index.html?grabar=1&escena=1` (o pulsa **G**). El modo grabar oculta los controles y escala el lienzo de 1920×1080 (16:9) con barras negras si hace falta. Con **G** también pasa a pantalla completa.
2. Pon la ventana o la pantalla en 1920×1080 para que no se reescale.
3. Inicia la grabación (OBS con una fuente "Captura de ventana/pantalla" a 1920×1080 y 30 o 60 fps, o la grabación de pantalla del sistema).
4. Pulsa **Espacio** o **Enter** para arrancar. La escena se detiene en su último cuadro; corta ahí.
5. Una escena por toma: cambia `escena=N`, o pulsa 1 a 6 mientras grabas. `&todo=1` encadena todas, incluido el cuadro negro de la escena 4 (95 s). En grabar el rótulo del placeholder se oculta; con `&rotulo=1` se muestra.
6. Al montar: escenas 1 a 3, luego la grabación real de la app (escena 4), luego 5 y 6.

Otros parámetros: `t=<segundos>` empieza en ese instante, `quieto=1` no reproduce, `auto=1` arranca solo en grabar.

## Pendientes y notas

- **Tipografías**: Figtree y Bricolage Grotesque no están en `diseno/` (solo se cargan desde Google Fonts en `bundle.css`), así que la animación usa las del sistema vía `--font-display` y `--font-ui`. Si se agregan localmente, se verán sin cambiar código.
- **Dirección del cierre**: `URL_DEMO` en `escenas.js` dice `mesa.ichkin.com`. Confírmala antes de grabar.
- La toma real opcional del cierre (guion, escena 6) no está incluida.
- three.js 0.187.0 va local en `vendor/` (`three.module.js` y `three.core.js`, MIT; ver `docs/terceros.md`). Sin CDN.
