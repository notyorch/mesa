# Marca del restaurante (white label)

Mesa puede mostrarse con el **nombre, los colores, la tipografía y el logo de cada restaurante** sin tocar código. La marca es un archivo JSON:

- `marca/marca.json` (este repo): la marca de Mesa por omisión, idéntica a `diseno/tokens.css`. No la edites para un restaurante.
- `MESA_MARCA=<ruta>`: otro `marca.json`, por ejemplo fuera del repo. Logo y fuentes propias se buscan **en la carpeta de ese archivo**.

Lo que el archivo omita queda como en Mesa. Al arrancar, el servidor valida todo y escribe en consola `Marca: ...`: lo inválido se ignora con una advertencia, y si el archivo no existe o no es JSON arranca con la marca de Mesa. **El servidor nunca se cae por la marca.**

## Esquema

| Campo | Tipo | Qué hace |
|---|---|---|
| `nombre` | texto, 1 a 40 caracteres, sin `<` `>` | Nombre comercial: encabezado del comensal y del panel, y el título de la pestaña. No puede parecer "Pey", "CoDi", "Banxico" ni "Banco de México" (reglamento: nada que parezca oficial); ver *Nombres que no se aceptan* |
| `sucursal` | texto opcional, hasta 40 caracteres, mismas reglas que `nombre` | Sucursal: se muestra debajo del nombre en texto secundario (encabezado del comensal, del panel, vista previa y recibo). Vacío o ausente: no se muestra nada. Si no es válido se ignora y se avisa |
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
| `GET /marca.json` | `{ nombre, sucursal?, logo, mostrarFuncionaConMesa }` (público; `sucursal` solo si hay) |
| `GET /marca/logo` | El logo, como imagen con CSP |
| `GET /marca/fuentes/<archivo>.woff2` | Fuentes del catálogo y las propias de la marca |
| `GET /marca/muestras` | Página para elegir combinación |

Los valores se validan contra listas cerradas y, además, se filtran al escribir el CSS (no pasan `;` `{` `}` `<` `"`), así que un valor como `red}</style>` no puede romper la hoja.

## Personalización desde el panel (`/restaurante`, menú "Personalización")

Además del archivo, la marca se puede editar en el panel del restaurante: temas listos (Mesa, La Cigarra Zurda, Tulum, Medianoche, Tinta, Cristal), nombre, logo (archivo o favicon de tu página), colores de Día y Noche con aviso de contraste AA en vivo, una de las 8 combinaciones de letra, forma y fondo de los widgets, y una vista previa en vivo de la pantalla de pago. **Guardar y publicar** aplica la marca a toda la app sin reiniciar. Lo publicado vive en la base (tabla `marca_guardada`, migración v10) y **manda sobre `MESA_MARCA` y `marca.json`**, que quedan como respaldo inicial. Se guarda la versión anterior para **Deshacer última publicación**. `marca.json` acepta también `"forma"` y `"fondo"`.

| Campo | Valores |
|---|---|
| `forma` | `recta` (esquinas 0), `suave` (4/8/12), `redondeada` (como hoy), `amplia` (16/24/32); se aplica con `--radio-s/m/l/pildora` |
| `fondo` | `solido` (como hoy), `translucido` (superficie al 72 %), `cristal` (55 % + `backdrop-filter: blur(14px)` + brillo; sin soporte cae a translúcido; con `prefers-reduced-transparency: reduce`, a sólido), `contorno` (sin fondo) |

El contraste se calcula con la superficie mezclada con el fondo de pantalla según el estilo. Los 6 presets cumplen 4.5:1 en Día y Noche con los cuatro fondos (lo comprueba una prueba; `node scripts/revisar-presets.ts` lo imprime).

### API (con `RESTAURANTE_TOKEN`)

| Ruta | Qué hace |
|---|---|
| `GET /api/restaurante/marca` | Marca en uso, presets (con su contraste), combinaciones, paleta base y si se puede deshacer |
| `PUT /api/restaurante/marca` | Valida y publica `{ preset, nombre, sucursal?, combinacion, forma, fondo, colores: { dia, noche }, logo? }`. `logo` ausente conserva el actual, `null` lo quita, `{ datos: <base64> }` lo cambia. Un contraste bajo no bloquea: vuelve en `avisos` |
| `POST /api/restaurante/marca/vista-previa` | Mismo cuerpo; devuelve `{ css, contrastes, avisos }` sin guardar nada |
| `POST /api/restaurante/marca/logo` | `{ datos: <base64> }`: valida un PNG (por su firma de bytes, no por la extensión) o SVG (con las reglas de saneo de arriba), máx. 200 KB |
| `POST /api/restaurante/marca/logo-desde-sitio` | `{ url }`: busca el favicon de la página (ver abajo). 10 intentos por minuto |
| `POST /api/restaurante/marca/deshacer` | Vuelve a la versión anterior (o al respaldo si no hay) |

### Cómo se protege la descarga del favicon (SSRF)

`src/marca/favicon.ts`: solo `https:`, sin usuario ni contraseña y solo el puerto 443. El nombre se resuelve en el servidor y se rechaza todo el nombre si **alguna** de sus direcciones es privada, de loopback, link-local, de metadatos de la nube (169.254.x.x), CGNAT/Tailscale (100.64.0.0/10), multicast, reservada o IPv6 equivalente (incluye IPv4 dentro de IPv6, NAT64 y 6to4). La conexión se hace a esa IP ya validada (`lookup` fijo, sin segunda resolución). Cada una de las hasta 3 redirecciones repite todo. Tiempo límite de 5 s por petición, HTML de máx. 1 MB, imagen de máx. 200 KB, sin compresión y el icono debe llegar como `image/*`. Al panel nunca vuelve el contenido de la página ni el texto de un error de red: solo mensajes fijos. Los `.ico` se convierten solo si traen un PNG dentro; uno de mapa de bits antiguo no se lee (sube el logo como archivo). Para las pruebas existe la opción `restaurante.favicon.permitirLocal`, que solo abre loopback y `http:` hacia servidores falsos; el servidor real nunca la usa.

`node app/restaurante/capturas-personalizacion.mjs <carpeta>` toma el menú a 390, 768 y 1366 px y la vista previa con cada fondo en Día y Noche.

## Nombres que no se aceptan

El nombre y la sucursal se validan con un solo módulo, `app/compartido/nombres.js` (el servidor lo reexporta en `src/marca/nombres.ts` y el panel lo carga en el navegador desde `/app/compartido/nombres.js`). Se usa al guardar, en la vista previa, en `marca.json` y mientras se escribe en el panel.

- **Al escribir:** `<` y `>` no entran (tecleados, pegados o arrastrados); el panel avisa con un mensaje accesible y deja el cursor donde estaba. Lo demás que se escribió no se borra.
- **Prohibido:** que parezca Pey, CoDi, Banxico o Banco de México. Texto de error fijo: "No puede parecer Pey, CoDi o Banxico." En el panel el campo se marca inválido y *Guardar y publicar* queda deshabilitado hasta corregirlo; el servidor responde 400.
- **Cómo se compara:** se normaliza (NFKD sin diacríticos; homóglifos cirílicos y griegos como р, е, у, с, о, і, а, х; letras de ancho completo; leetspeak 0→o, 1/!/|→i, 3→e, 4/@→a, 5/$→s, 7→t, 8→b; caracteres invisibles fuera; todo lo que no sea letra pasa a un espacio; "CoDi" o "PeyBar" se separan por sus mayúsculas internas).
- **Regla contra falsos positivos:** `pey` y `codi` se buscan como **palabra** sobre el texto normalizado, permitiendo separadores entre sus letras (`p e y`, `c-o-d-i`, `Co-Di`). Por eso se bloquean "Pey", "P3Y", "p.e.y", "Рey", "CoDi Tacos", "C0D1" y "PeyBar", y **no** se bloquean "Peyote Bar", "Taco di Roma" ni "Codicia". `banxico` y `bancodemexico` (sin separadores) se buscan como **subcadena**: no forman parte de palabras reales. Límite conocido: un nombre que normalice a una palabra suelta como "Cod 1" también se bloquea.
- Las pruebas están en `src/marca/nombres.test.ts` (bloqueados y permitidos).
