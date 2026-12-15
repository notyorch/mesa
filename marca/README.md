# Marca del restaurante (white label)

Mesa puede mostrarse con el **nombre, los colores, la tipografía y el logo de cada restaurante** sin tocar código. La marca es un archivo JSON:

- `marca/marca.json` (este repo): la marca de Mesa por omisión, idéntica a `diseno/tokens.css`. No la edites para un restaurante.
- `MESA_MARCA=<ruta>`: otro `marca.json`, por ejemplo fuera del repo. Logo y fuentes propias se buscan **en la carpeta de ese archivo**.

Lo que el archivo omita queda como en Mesa. Al arrancar, el servidor valida todo y escribe en consola `Marca: ...`: lo inválido se ignora con una advertencia, y si el archivo no existe o no es JSON arranca con la marca de Mesa. **El servidor nunca se cae por la marca.**

## Esquema

| Campo | Tipo | Qué hace |
|---|---|---|
| `nombre` | texto, 1 a 40 caracteres, sin `<` `>` | Nombre comercial: encabezado del comensal y del panel, y el título de la pestaña. No puede contener "Pey", "CoDi", "Banxico" ni "Banco de México" (reglamento: nada que parezca oficial) |
| `mostrarFuncionaConMesa` | `true` / `false` (por omisión `true`) | Muestra el pie "Con tecnologías de" + logotipo de Mesa. Aparece **solo** al pie de la pantalla de pago del comensal (regla del logo de Mesa); `false` lo quita |
| `logo` | ruta relativa a un `.svg` o `.png` | Máx. 200 KB. El PNG debe ser PNG de verdad. El SVG se **rechaza** si trae `<script>`, atributos `on*=`, `javascript:`, `<foreignObject>`/`<iframe>`, entidades, `@import` o enlaces a recursos externos. Se sirve en `/marca/logo` como imagen (`<img>`), nunca inline, con `Content-Security-Policy: default-src 'none'; sandbox` |
| `colores.todos` / `colores.dia` / `colores.noche` | `{ "token": "color" }` | Solo los tokens de color de `diseno/tokens.css` (`fondo`, `superficie`, `tinta`, `primario`, `sobre-primario`, estados, avatares…, más `sombra-1` y `sombra-2` como `"3px 3px 0 <color>"`). Colores: `#rgb`, `#rrggbb`, `#rrggbbaa`, `rgb()`, `rgba()`, `hsl()`, `hsla()` o `var(--token)`. `todos` aplica a los dos temas; `dia` y `noche` lo afinan. El panel usa el tema Noche y el comensal el Día |
| `tipografia.combinacion` | una clave de la tabla de abajo | Títulos + texto predefinidos, con fuentes locales |
| `tipografia.titulos` / `tipografia.texto` | `{ "familia": "...", "archivos": [{ "archivo": "f.woff2", "peso": 700 }] }` | Avanzado: reemplaza una parte. Una familia del catálogo se toma de `marca/fuentes/`; una propia necesita sus `.woff2` (máx. 1 MB c/u, hasta 6) en la carpeta de la marca; sin archivos se usa como fuente del sistema |

Sin `tipografia`, las apps se quedan como hoy (Bricolage Grotesque y Figtree de `diseno/bundle.css`).

### Combinaciones de tipografía

Ábrelas en `/marca/muestras` (título, monto `$203.50` y botón por combinación, con los colores de la marca activa).

| `combinacion` | Títulos | Texto | Para |
|---|---|---|---|
| `mesa` | Bricolage Grotesque | Figtree | La de Mesa |
| `clasica` | Playfair Display | Source Sans 3 | Mantel largo |
| `moderna` | Montserrat | Inter | Cocina de autor, barra |
| `bistro` | DM Serif Display | Work Sans | Bistró, vinos, brunch |
| `taqueria` | Oswald | Poppins | Taquería, antojitos |
| `cafe` | Fraunces | Lora | Cafetería, panadería |
| `fonda` | Merriweather | Nunito | Comida casera |
| `fresca` | Josefin Sans | Work Sans | Mariscos, jugos |

Las 15 familias son SIL OFL 1.1, vienen de los paquetes npm de Fontsource (subconjunto latin: acentos, ñ, ¿¡) y viven en `marca/fuentes/` (560 KB en total; una prueba falla si pasan de 800 KB). `/marca.css` solo declara los `@font-face` de la combinación elegida, así que el comensal descarga 1 a 3 archivos. Nada se pide a un CDN. Para cambiar el catálogo: edita `src/marca/fuentes.ts`, instala el paquete y corre `node scripts/copiar-fuentes.ts`.

## Dónde se ve la marca y el logo de Mesa

- Nombre y logo del **restaurante**: encabezado del comensal, encabezado del panel del mesero (reemplaza el logo de Mesa) y arriba del recibo. Sin marca propia (sin `MESA_MARCA`, o sin logo y con nombre "Mesa") todo queda como antes: el panel con el logo v2 de Mesa y el comensal sin encabezado.
- Logo de **Mesa**: solo en el pie de la pantalla de pago ("Con tecnologías de" + logotipo, `diseno/logo/`), sobre fondo `--primario` de la marca activa. Orden de carga: `tokens.css`, `bundle.css`, `diseno/marca.css` (estático), `/marca.css` (dinámico), CSS de la app.
- Color del logo en el pie: con los primarios de Mesa, Día blanco y Noche negro. Si la marca cambia el `primario` de un tema, el servidor calcula el contraste WCAG del blanco y del negro contra ese primario y escribe en `/marca.css` el de mayor razón. La Cigarra Zurda: Día `#b23a1e` da 5.9:1 con blanco, logo blanco; Noche `#f08a63` da 8.4:1 con negro, logo negro.
- Poppins vive una sola vez: el peso 700 en `diseno/fuentes/`, el 500 en `marca/fuentes/`.

## Accesibilidad

Al arrancar se calcula el contraste WCAG 2 de los pares texto/fondo principales (los de `diseno/accesibilidad.md`: tinta y tinta-suave sobre fondos, primario, sobre-primario, sobre-acento y cada estado sobre su fondo) en los dos temas. Los que no llegan a **4.5:1** salen como advertencia (`Marca: Contraste bajo en tema noche: --primario sobre --fondo da 3.10:1...`). No bloquea el arranque. Los estados siguen llevando icono y palabra, así que nunca dependen solo del color.

## Ejemplo: La Cigarra Zurda (restaurante ficticio)

[`ejemplos/cigarra-zurda/`](ejemplos/cigarra-zurda/) trae `marca.json` (paleta terracota con contraste AA en los dos temas, combinación `bistro`) y `logo.svg` hecho a mano.

```json
{
  "nombre": "La Cigarra Zurda",
  "logo": "logo.svg",
  "tipografia": { "combinacion": "bistro" },
  "colores": {
    "dia":   { "fondo": "#fbf3e6", "tinta": "#2a1a12", "primario": "#b23a1e", "sobre-primario": "#ffffff" },
    "noche": { "fondo": "#1f130d", "tinta": "#fbf3e6", "primario": "#f08a63", "sobre-primario": "#2a1a12" }
  }
}
```

Para tu restaurante: copia la carpeta fuera del repo, cambia nombre, colores y logo, y arranca con `MESA_MARCA=/ruta/a/tu-marca/marca.json`.

### Copia de demostración en el puerto 3070

No toca `data/mesa.db` ni el servidor del puerto 3000: usa una base temporal y el doble de Pey (sin cobros reales). Desde la raíz del repo:

```bash
PORT=3070 PEY_MODO=doble PANEL_TOKEN=demo-marca DB_PATH=/tmp/mesa-marca-demo.db MESA_MARCA=marca/ejemplos/cigarra-zurda/marca.json node src/servidor.ts
```

Abre `http://127.0.0.1:3070/m/demo` (comensal), `http://127.0.0.1:3070/panel` (token `demo-marca`) y `http://127.0.0.1:3070/marca/muestras`. Sin `.env`: si tu shell ya trae `PEY_API_KEY` o `PEY_WEBHOOK_SECRET`, el doble se niega a arrancar (es a propósito); abre una terminal limpia.

### Capturas

`node marca/capturas.mjs <carpeta> [ruta/a/marca.json]` toma comensal (cuenta, total, cobro) y panel con la marca de Mesa y con la de ejemplo a 390x844 y 1180x820, más `/marca/muestras`. Usa un servidor en memoria y Chromium de Playwright (`CHROME_BIN` para elegir otro).

## Rutas

| Ruta | Qué da |
|---|---|
| `GET /marca.css` | (se carga después de `diseno/marca.css`, que trae el pie de pago y el logo v2) `@font-face` de la combinación, `--font-display`/`--font-ui`, los tokens de color cambiados por tema y el estilo del encabezado y el pie. Las apps lo cargan **después** de `diseno/tokens.css` y `bundle.css` |
| `GET /marca.json` | `{ nombre, logo, mostrarFuncionaConMesa }` (público) |
| `GET /marca/logo` | El logo, como imagen con CSP |
| `GET /marca/fuentes/<archivo>.woff2` | Fuentes del catálogo y las propias de la marca |
| `GET /marca/muestras` | Página para elegir combinación |

Los valores se validan contra listas cerradas y, además, se filtran al escribir el CSS (no pasan `;` `{` `}` `<` `"`), así que un valor como `red}</style>` no puede romper la hoja.
