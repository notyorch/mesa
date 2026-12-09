# Accesibilidad

Meta: WCAG 2.2 nivel AA en las dos superficies y en los dos temas. Además, el texto principal y los montos superan 7:1 (AAA) porque Mesa se usa al sol, en terrazas, y con poca luz, dentro del restaurante.

## Contraste verificado

Calculado con la fórmula de luminancia relativa de WCAG 2 sobre los valores exactos de `tokens.json`. Mínimos: 4.5:1 para texto normal; 3:1 para bordes de controles, anillo de foco, iconos con significado y tramos de la barra de progreso. Los colores expresivos (rosa, mango, alberca, limón y los avatares) nunca llevan texto blanco: siempre `sobre-acento`. El par más justo es el anillo de foco `alberca` sobre `fondo` en Día (3.46:1, mínimo 3:1); por eso el anillo mide 3px y va separado 2px.

| Par | Mínimo | Día | Noche |
|---|---|---|---|
| `tinta` sobre `fondo` | 4.5:1 | 16.00:1 | 17.35:1 |
| `tinta` sobre `superficie` | 4.5:1 | 17.74:1 | 15.80:1 |
| `tinta` sobre `superficie-hundida` | 4.5:1 | 14.40:1 | 18.11:1 |
| `tinta` sobre `primario-suave` | 4.5:1 | 13.97:1 | 12.49:1 |
| `tinta-suave` sobre `fondo` | 4.5:1 | 7.14:1 | 10.51:1 |
| `tinta-suave` sobre `superficie` | 4.5:1 | 7.91:1 | 9.58:1 |
| `tinta-suave` sobre `superficie-hundida` | 4.5:1 | 6.42:1 | 10.97:1 |
| `primario` sobre `fondo` | 4.5:1 | 6.42:1 | 7.27:1 |
| `primario` sobre `superficie` | 4.5:1 | 7.12:1 | 6.62:1 |
| `sobre-primario` sobre `primario` | 4.5:1 | 7.12:1 | 6.76:1 |
| `sobre-primario` sobre `primario-presionado` | 4.5:1 | 9.40:1 | 9.28:1 |
| `linea-control` sobre `fondo` | 3:1 | 16.00:1 | 17.35:1 |
| `linea-control` sobre `superficie` | 3:1 | 17.74:1 | 15.80:1 |
| `foco` sobre `fondo` | 3:1 | 3.46:1 | 7.09:1 |
| `foco` sobre `superficie` | 3:1 | 3.84:1 | 6.46:1 |
| `sobre-acento` sobre `rosa` | 4.5:1 | 5.75:1 | 6.84:1 |
| `sobre-acento` sobre `mango` | 4.5:1 | 11.00:1 | 11.74:1 |
| `sobre-acento` sobre `alberca` | 4.5:1 | 4.63:1 | 6.60:1 |
| `sobre-acento` sobre `limon` | 4.5:1 | 9.48:1 | 10.76:1 |
| `pendiente` sobre `pendiente-fondo` | 4.5:1 | 5.69:1 | 7.36:1 |
| `pendiente` sobre `superficie` | 4.5:1 | 7.63:1 | 8.73:1 |
| `pagado` sobre `pagado-fondo` | 4.5:1 | 4.97:1 | 8.56:1 |
| `pagado` sobre `superficie` | 4.5:1 | 6.20:1 | 10.75:1 |
| `faltante` sobre `faltante-fondo` | 4.5:1 | 5.35:1 | 8.96:1 |
| `faltante` sobre `superficie` | 4.5:1 | 6.80:1 | 11.23:1 |
| `cancelado` sobre `cancelado-fondo` | 4.5:1 | 6.10:1 | 8.33:1 |
| `cancelado` sobre `superficie` | 4.5:1 | 7.91:1 | 9.58:1 |
| `error` sobre `error-fondo` | 4.5:1 | 5.15:1 | 6.95:1 |
| `error` sobre `superficie` | 4.5:1 | 7.08:1 | 8.05:1 |
| `pagado` sobre `superficie-hundida` | 3:1 | 5.03:1 | 12.31:1 |
| `sobre-acento` sobre `avatar-1` | 4.5:1 | 8.25:1 | 8.25:1 |
| `sobre-acento` sobre `avatar-2` | 4.5:1 | 11.00:1 | 11.00:1 |
| `sobre-acento` sobre `avatar-3` | 4.5:1 | 8.35:1 | 8.35:1 |
| `sobre-acento` sobre `avatar-4` | 4.5:1 | 10.83:1 | 10.83:1 |
| `sobre-acento` sobre `avatar-5` | 4.5:1 | 8.66:1 | 8.66:1 |
| `sobre-acento` sobre `avatar-6` | 4.5:1 | 8.47:1 | 8.47:1 |

Ningún par queda por debajo de su mínimo. Si cambias un color en `tokens.json`, vuelve a medir estos pares en los dos temas antes de publicar.

## El estado nunca depende solo del color

- Cada estado de pago es **icono + palabra** (ver la tabla de estados en el README). En el panel del mesero, la palabra va siempre visible, no en un *tooltip*.
- `pagado` (verde) y `error` (carmín) tienen luminosidad parecida: para alguien con daltonismo rojo-verde solo los separan el icono y la palabra. No quites ninguno de los dos.
- La barra de progreso distingue "pagado" (sólido) de "en espera" (rayado), además del color, y lleva leyenda con montos.
- Las tarjetas de platillo reclamadas cambian fondo y sombra **y** muestran una casilla con palomita; las de "para todos" usan fondo mango, icono `grupo` y el texto "Para toda la mesa".
- Los acentos (rosa, mango, alberca, limón) son decoración o refuerzo: nunca son la única señal de un estado.

## Luz baja y sol

- **Día** (lila muy claro, no blanco puro) para el comensal a pleno sol: menos deslumbre y la tinta a 16:1.
- **Noche** (uva casi negra, no negro puro) para el panel en un salón con poca luz: no encandila al mesero ni a la mesa y evita el halo del texto claro sobre negro puro.
- El QR siempre es negro sobre blanco, en ambos temas: los lectores de los bancos fallan con QR invertidos o de bajo contraste.
- Montos grandes y gruesos (44–48px en peso 800 en el comensal, 60px "Falta $X" en el mesero) para leerlos de un vistazo y a distancia.
- Los contornos de 2px en `tinta` separan cada objeto del fondo aunque la pantalla esté al sol o con el brillo bajo.
- Figtree y Bricolage Grotesque tienen cifras abiertas y bien diferenciadas; los montos usan cifras tabulares para no "bailar" al cambiar.

## Toque y teclado

- Todo lo que se toca mide 48×48px o más (`tactil-minimo`); el botón principal, 56px; las filas del mesero, 64px.
- Separa los objetivos táctiles por al menos `espacio-2` (8px).
- Foco visible en todo lo interactivo: anillo de 3px en `foco` con 2px de separación. No lo quites con `outline: none`.
- Usa elementos nativos: `<button>` para acciones (incluidas las tarjetas de platillo, con `aria-pressed`), `<a>` para el enlace de pago, `<input inputmode="decimal">` para montos.

## Lectores de pantalla

- `<html lang="es-MX">`.
- Los cambios de estado de pago se anuncian en una región `role="status"` (educada). Los errores de pago y la pérdida de conexión, en `role="alert"`.
- La cuenta regresiva no se anuncia cada segundo: `Mesa.cuentaRegresiva` actualiza su `aria-label` una vez por minuto.
- La barra de progreso es `role="progressbar"` con `aria-valuemin="0"`, `aria-valuemax` (total en centavos), `aria-valuenow` (pagado en centavos) y `aria-valuetext="Pagado $203.50 de $583.00. Falta $379.50."`.
- Un botón en estado de carga lleva `aria-busy="true"` y conserva su texto ("Generando tu cobro…").
- Un campo inválido lleva `aria-invalid="true"` y `aria-describedby` hacia su mensaje de error.

## Movimiento reducido y zoom

- Con `prefers-reduced-motion: reduce`, las transiciones y rebotes son instantáneos, los botones no se desplazan al tocar y el indicador de carga gira más lento. Ya viene en `bundle.css`.
- La interfaz funciona al 200% de zoom y con texto grande del sistema: nada de alturas fijas en textos ni montos que se corten.
