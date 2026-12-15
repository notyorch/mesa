# Brandbook de Mesa

> *Una cuenta, y cada quien paga lo suyo.*

Esta es la guía de marca e interfaz de Mesa. Con ella cualquier persona del equipo, o su agente de IA, puede construir pantallas que se vean y se lean como Mesa: la web del comensal (Bella), el panel del mesero (David), el video y el pitch (Isa).

- **Versión:** 1.0 (8 de diciembre de 2026), tomada del sistema de diseño "Mesa — Sistema de diseño" (última edición: 8 de diciembre, 23:40 UTC).
- **Fuente de verdad de los valores:** [`tokens.json`](tokens.json). [`tokens.css`](tokens.css) se genera desde ahí: no edites las variables a mano.
- **Sin framework.** Todo es HTML, clases CSS y variables CSS, más un JavaScript sin dependencias. Sirve con lo que elijamos de stack.

## Qué hay en esta carpeta

| Archivo | Qué es |
|---|---|
| [`tokens.css`](tokens.css) | Variables CSS (`--primario`, `--espacio-4`…), los temas Día y Noche y las clases de tipografía (`.movil-titulo`…) |
| [`tokens.json`](tokens.json) | Los mismos valores en JSON: la fuente de verdad |
| [`bundle.css`](bundle.css) | Las clases `m-*` de los 15 componentes, con sus estados. Importa las fuentes de Google Fonts |
| [`marca.css`](marca.css) | `@font-face` de Poppins Bold y las clases del logotipo y del pie de pago |
| [`logo/`](logo/) | Logotipo v2 en SVG sin fondo y los originales |
| [`bundle.js`](bundle.js) | `window.Mesa`: iconos, formato de dinero, iniciales, color de avatar, cuenta regresiva y tema |
| [`index.d.ts`](index.d.ts) | Tipos de `window.Mesa` (documentación; no se compila) |
| [`contenido.md`](contenido.md) | **Todos los textos** de la interfaz, estado por estado, y las reglas de dinero y tono |
| [`accesibilidad.md`](accesibilidad.md) | Contraste verificado, ARIA, toque, teclado y movimiento |
| [`componentes/`](componentes/) | Una ficha por componente: partes, estados y qué datos recibe |
| [`ejemplos/`](ejemplos/) | El HTML de cada componente en todos sus estados. Ábrelo en el navegador y copia el marcado |

Empieza por [`ejemplos/FlujoComensal.html`](ejemplos/FlujoComensal.html) (Bella) o [`ejemplos/PanelMesero.html`](ejemplos/PanelMesero.html) (David): son las pantallas completas con los datos de Ana, Beto y Carla.

---

## 1. La marca

### Personalidad: "Sobremesa con confeti"

Mesa es juguetona: colores saturados, formas redondas y gorditas, contornos negros de 2px y **sombras duras** que se "hunden" al tocar, como teclas. Se siente como la parte divertida de comer en grupo, no como la app del banco que el comensal abre justo después para pagar.

**Juguetón en lo que celebra, claro en lo que cobra.** La fiesta va en unirse, elegir y "¡Listo, pagaste tu parte!". Los montos, la cuenta regresiva y los errores se quedan sobrios: grandes, exactos y sin adornos.

### Principios

1. **Funcional antes que vistoso.** Si un detalle retrasa el flujo de punta a punta, se queda fuera.
2. **Un toque, una idea.** Cada pantalla del comensal tiene una sola acción principal.
3. **El dinero siempre se ve igual.** Cifras tabulares, siempre `$1,234.50`, nunca redondeado en pantalla.
4. **El estado se lee sin color.** Cada estado de pago lleva icono y palabra; el color solo refuerza.
5. **La mesa se cierra al 100%.** Todo lleva hacia "Falta $X" hasta llegar a $0.00.

### Logotipo

El logotipo de Mesa es el diseño **v2** de Jorge: un símbolo (una mesa ovalada vista desde arriba, repartida en tres porciones de igual área con divisiones diagonales) y la palabra **Mesa** en **Poppins Bold**, ya convertidos a formas vectoriales (sin fuentes ni scripts). Esta regla reemplaza la anterior de Bricolage Grotesque **solo para el logotipo**; el resto de la tipografía de la interfaz no cambia.

| Archivo en [`logo/`](logo/) | Qué es | Dónde va |
|---|---|---|
| `simbolo-blanco.svg`, `simbolo-negro.svg` | Solo el símbolo | Favicon de las dos apps (negro con sistema claro, blanco con sistema oscuro) |
| `horizontal-blanco.svg`, `horizontal-negro.svg` | Símbolo y palabra, en línea | Encabezado del panel del mesero y del panel del restaurante |
| `logotipo-blanco.svg`, `logotipo-negro.svg` | Solo la palabra "Mesa" | Pie "Con tecnologías de Mesa" de la pantalla de pago del comensal |

- **Sin fondo.** Los SVG de `logo/` son transparentes. Los originales de Jorge, con fondo negro o blanco, están en [`logo/originales/`](logo/originales/).
- **Color según el fondo.** Fondo claro u oscuro neutro: Día usa **negro**, Noche usa **blanco**. Sobre `--primario` se usa el que contrasta con `--sobre-primario`: **blanco** en Día (`#6a2bd8`) y **negro** en Noche (`#b18bff`). Se ponen las dos imágenes y [`marca.css`](marca.css) muestra la que toca según `data-theme`. No se recolorea ni se cambian las formas.
- **"Con tecnologías de Mesa"** aparece **solo** en el pie de la pantalla de pago del comensal: el texto en Poppins Bold (servida local desde [`fuentes/`](fuentes/), SIL OFL, sin CDN) y el logotipo como `<img alt="Mesa">`. En ningún otro lado.
- **Texto alternativo:** `alt="Mesa"`. Área de respeto: 12 unidades por lado, ya incluida en el dibujo.
- **No:** estirarlo, ponerle sombra o degradado, ni reescribir la palabra con una fuente.
- **Lema:** "Una cuenta, y *cada quien paga lo suyo*." en Figtree 700. La segunda mitad va resaltada con fondo `--mango`, texto `--sobre-acento` y esquinas de 6px.
- **Portada e ilustración:** composición de formas de la marca (losa uva, disco rosa, bloque alberca rayado, pastilla mango como la mesa, con tres avatares encima, y una sola pastilla limón con palomita). Ver [`ejemplos/Portada.html`](ejemplos/Portada.html).
- **No:** estirarlo, ponerle sombra difusa o degradado, ni escribirlo en otra fuente o en mayúsculas.

### Identidad propia, no la de CoDi

El reglamento del hackatón prohíbe sugerir que Mesa es un producto oficial de Pey o de Banco de México. Por eso:

- No usamos logos, paleta, tipografía ni formas de CoDi, Pey o Banxico.
- "CoDi" aparece **solo como texto** que describe el método de pago: "Paga con CoDi desde la app de tu banco".

---

## 2. Color

Usa siempre la variable, nunca el valor. Los valores vienen de [`tokens.css`](tokens.css).

### Marca y acentos

| Token | Día | Noche | Para qué |
|---|---|---|---|
| `--primario` (uva) | `#6a2bd8` | `#b18bff` | La marca y **la** acción principal de la pantalla |
| `--primario-presionado` | `#5420b3` | `#c9aeff` | Botón primario presionado |
| `--sobre-primario` | `#ffffff` | `#1c1233` | Texto sobre primario (en Noche es oscuro: nunca fijes blanco) |
| `--primario-suave` | `#ebdfff` | `#33235a` | Fondo de lo que elegiste |
| `--mango` | `#ffc233` | `#ffcb4d` | Seleccionado y "Para toda la mesa" |
| `--limon` | `#22d883` | `#3ee495` | Solo la celebración del pago |
| `--rosa` | `#ff4f96` | `#ff6fa8` | Ilustración y decoración |
| `--alberca` | `#3d7bff` | `#6f9bff` | Ilustración y anillo de foco (`--foco`) |
| `--sobre-acento` | `#1c1233` | `#1c1233` | Texto sobre cualquier acento o avatar |

Un acento nunca sustituye a un color de estado. Sobre acentos, el texto siempre va en `--sobre-acento`, nunca en blanco.

### Base

| Token | Día | Noche | Para qué |
|---|---|---|---|
| `--fondo` | `#f6f1ff` | `#130b24` | Fondo de página |
| `--superficie` | `#ffffff` | `#1e1436` | Tarjetas |
| `--superficie-hundida` | `#ece4fa` | `#0c0618` | Pistas, deshabilitado, bloqueado |
| `--tinta` | `#1c1233` | `#f7f2ff` | Texto principal y montos |
| `--tinta-suave` | `#564c6e` | `#c6bbdf` | Notas y desgloses |
| `--tinta-deshabilitada` | `#a79fb9` | `#5e5379` | Solo en controles deshabilitados |
| `--linea-control` | = `--tinta` | = `--tinta` | Contorno de 2px de todo objeto |
| `--linea` | `#ddd3ee` | `#3a2c5c` | Solo divisores suaves |
| `--qr-tinta` / `--qr-fondo` | `#000` / `#fff` | `#000` / `#fff` | El QR, siempre negro sobre blanco |

### Estados de pago

Usa siempre el componente [Chip](componentes/Chip.md) (`m-estado`). **Ningún estado aparece solo como color.**

| Estado | Texto / fondo | Icono | Comensal | Mesero |
|---|---|---|---|---|
| Eligiendo | `--tinta-suave` / `--superficie-hundida` | `persona` | — | "Eligiendo" |
| Pendiente | `--pendiente` / `--pendiente-fondo` | `reloj` | "Esperando tu pago" | "Esperando pago · 6:12" |
| Pagado | `--pagado` / `--pagado-fondo` | `pagado` | "Pagaste tu parte" | "Pagado" |
| Vencido / faltante | `--faltante` / `--faltante-fondo` | `alerta` | "Tu cobro venció" | "Vencido · falta" |
| Cancelado | `--cancelado` / `--cancelado-fondo` | `cancelado` | "Cobro cancelado" | "Cancelado" |
| Error | `--error` / `--error-fondo` | `error` | "Tu banco rechazó el pago" | "Rechazado" |

El verde de pagado y el carmín de error tienen luminosidad parecida: para alguien con daltonismo solo los separan el icono y la palabra. No quites ninguno.

### Temas

- **Día** (`data-theme="dia"`): lila muy claro, para el comensal a pleno sol.
- **Noche** (`data-theme="noche"`): uva casi negra, para el panel en un salón con poca luz. En Noche, las sombras duras son uva.
- El comensal sigue al sistema: `Mesa.tema('auto')`. El panel arranca en Noche, `Mesa.tema('noche')`, con un botón para cambiar.
- `<meta name="theme-color">` debe llevar el `--fondo` del tema activo: `#f6f1ff` en Día y `#130b24` en Noche.

---

## 3. Tipografía

Dos familias gratuitas de Google Fonts, con licencia SIL Open Font License. Ya las importa `bundle.css`.

- **Figtree** (`--font-ui`), pesos 500, 700 y 800: todo lo funcional (textos, botones, montos chicos).
- **Bricolage Grotesque** (`--font-display`), peso 800: títulos, montos grandes, avatares y la pantalla de pago confirmado.

| Comensal (móvil) | Tamaño / interlínea | Mesero (panel) | Tamaño / interlínea |
|---|---|---|---|
| `.movil-monto-grande` | 48 / 52, display 800 | `.mesero-monto-grande` | 60 / 64, display 800 |
| `.movil-contador` | 36 / 40, display 800 | `.mesero-titulo` | 36 / 40, display 800 |
| `.movil-titulo` | 30 / 32, display 800 | `.mesero-monto` | 26 / 32, UI 800 |
| `.movil-subtitulo` | 18 / 24, UI 800 | `.mesero-fila` | 22 / 28, UI 800 |
| `.movil-cuerpo` / `-fuerte` | 16 / 24, UI 500 / 700 | `.mesero-cuerpo` | 18 / 26, UI 500 |
| `.movil-etiqueta` / `.movil-nota` | 14 / 20, UI 700 / 500 | `.mesero-etiqueta` | 16 / 22, UI 700 |

- No mezcles escalas: `movil-*` en el comensal y `mesero-*` en el panel.
- Todo monto lleva la clase `m-monto` (cifras tabulares).
- Mínimo 14px. En campos de texto, 16px o más, para evitar el zoom automático de iOS. El cuerpo nunca va en un peso menor a 500.
- La cifra más importante de la pantalla es la más grande: lo que pagas (comensal) y lo que falta (mesero).

---

## 4. Forma, espacio y movimiento

| Qué | Tokens |
|---|---|
| Espaciado (escala de 4px) | `--espacio-1` 4 · `-2` 8 · `-3` 12 · `-4` 16 · `-5` 24 · `-6` 32 · `-7` 48 |
| Radios | `--radio-s` 10 (campos, QR) · `--radio-m` 16 (botones, platillos) · `--radio-l` 24 (tarjetas grandes) · `--radio-pildora` (chips, avatares, barras) |
| Sombras duras | `--sombra-1` 3px (botones, lo seleccionado) · `--sombra-2` 6px (tarjetas importantes) · `--sombra-flotante` difusa, solo en avisos |
| Toque | `--tactil-minimo` 48 · `--tactil-principal` 56 (botón principal, platillos) · `--tactil-mesero` 64 (panel) |
| Contenedores | `--ancho-comensal` 430px, centrado · `--ancho-mesero` 1280px |
| Duraciones | `--duracion-rapida` 120ms (toque) · `--duracion-base` 220ms (cambio de estado) · `--duracion-lenta` 420ms (celebración del pago) |
| Curvas | `--curva-rebote` para lo que aparece · `--curva-salida` para lo demás |

- **El sello de la marca:** todo objeto (botón, tarjeta, chip, campo, avatar, barra) lleva un contorno de 2px en `--linea-control`. Si está levantado, lleva sombra dura. Al presionarlo, baja hacia su sombra y la sombra desaparece.
- Comensal: margen lateral de `--espacio-4` y separación entre secciones de `--espacio-5`. La acción principal va abajo, en la barra fija `m-barra-accion`, al alcance del pulgar.
- Con `prefers-reduced-motion`, todo es instantáneo. `bundle.css` ya lo resuelve.

---

## 5. Iconos e ilustración

- 22 iconos propios de trazo (24×24, trazo de 2.5px, puntas redondeadas) dentro de `bundle.js`. Ver [`ejemplos/Iconos.html`](ejemplos/Iconos.html).
- Nombres: `reloj` `check` `pagado` `alerta` `cancelado` `error` `sin-red` `candado` `grupo` `persona` `copiar` `enlace` `qr` `banco` `efectivo` `tarjeta` `mas` `atras` `cerrar` `mesa` `sol` `luna`.
- **Iconos reservados para estados** (no los uses para otra cosa): `reloj` (pendiente), `pagado`, `alerta` (vencido), `cancelado`, `error`, `sin-red` y `candado` (selección bloqueada).
- Uso: `<span data-icono="reloj"></span>` y luego `Mesa.pintarIconos()`, o `Mesa.icono('reloj')` para obtener el SVG como texto. Toman el color del texto (`currentColor`).
- Un icono solo, sin texto al lado, lleva `aria-label`.
- **Sin emojis, sin fotos y sin librerías de iconos externas.** La ilustración se hace con las formas de la marca: círculos, pastillas y losetas con contorno y sombra dura.

---

## 6. Voz y textos

Amistosa, directa y con chispa. Español de México, tuteo, frases cortas. **Copia los textos de [`contenido.md`](contenido.md); no los reescribas.** Si falta uno, agrégalo ahí primero.

| Momento | Tono | Ejemplo |
|---|---|---|
| Unirse, elegir | Amistoso, con preguntas | "¡Hola! Estás en la Mesa 7" · "¿Qué te comiste?" |
| Montos y cobro | Sobrio y exacto, sin exclamaciones | "Total a pagar $203.50" |
| Pago confirmado | Festivo | "¡Listo, pagaste tu parte!" |
| Errores | Calmado: qué pasó, si se cobró y qué hacer | "Tu banco rechazó el pago. No se te cobró nada." |

| Decimos | No decimos |
|---|---|
| tu parte, tu cobro, la cuenta, la mesa | transacción, orden, ticket |
| pagar, pagaste | liquidar, abonar |
| reclamar, "es mío", "lo compartimos" | asignar, adjudicar |
| falta $X | saldo pendiente, deuda, adeudo |
| vencido | expirado, caducado |
| sin conexión | error de red, offline |
| comensal (en el panel), tú (al comensal) | usuario, cliente |

Reglas: sin emojis, como mucho una exclamación por pantalla, ninguna exclamación junto a un monto que se va a cobrar, y nunca culpar a nadie ("A Carla se le venció su cobro", no "Carla no pagó").

**Dinero:** `$1,234.50`, siempre con dos decimales. Agrega "MXN" solo en el monto del cobro y en el total de la mesa del panel. Calcula en **centavos enteros** y formatea solo al mostrar, con `Mesa.dineroDeCentavos(20350)` → `$203.50`.

---

## 7. Componentes

15 componentes base más dos patrones de pantalla. Los **MVP** son imprescindibles para la demo.

| Componente | Superficie | Prioridad | Ficha | Ejemplo |
|---|---|---|---|---|
| Boton | Ambas | MVP | [ficha](componentes/Boton.md) | [ver](ejemplos/Boton.html) |
| CampoMonto | Ambas | MVP | [ficha](componentes/CampoMonto.md) | [ver](ejemplos/CampoMonto.html) |
| Chip (seleccionable y de estado) | Ambas | MVP | [ficha](componentes/Chip.md) | [ver](ejemplos/Chip.html) |
| Avatar | Ambas | MVP | [ficha](componentes/Avatar.md) | [ver](ejemplos/Avatar.html) |
| EstadoPantalla (carga, sin conexión, vacío, error) | Ambas | MVP (carga y sin conexión) | [ficha](componentes/EstadoPantalla.md) | [ver](ejemplos/EstadoPantalla.html) |
| Aviso (toast) | Ambas | Opcional | [ficha](componentes/Aviso.md) | [ver](ejemplos/Aviso.html) |
| BarraProgreso | Ambas | MVP | [ficha](componentes/BarraProgreso.md) | [ver](ejemplos/BarraProgreso.html) |
| TarjetaPlatillo | Comensal | MVP | [ficha](componentes/TarjetaPlatillo.md) | [ver](ejemplos/TarjetaPlatillo.html) |
| SelectorPropina | Comensal | MVP | [ficha](componentes/SelectorPropina.md) | [ver](ejemplos/SelectorPropina.html) |
| ResumenTotal | Comensal | MVP | [ficha](componentes/ResumenTotal.md) | [ver](ejemplos/ResumenTotal.html) |
| Cobro | Comensal | MVP | [ficha](componentes/Cobro.md) | [ver](ejemplos/Cobro.html) |
| CubrirParte | Comensal | Opcional, **pendiente** de decisión | [ficha](componentes/CubrirParte.md) | [ver](ejemplos/CubrirParte.html) |
| TarjetaMesa | Mesero | MVP | [ficha](componentes/TarjetaMesa.md) | [ver](ejemplos/TarjetaMesa.html) |
| FilaComensal | Mesero | MVP | [ficha](componentes/FilaComensal.md) | [ver](ejemplos/FilaComensal.html) |
| AlertaFaltante | Mesero | MVP | [ficha](componentes/AlertaFaltante.md) | [ver](ejemplos/AlertaFaltante.html) |
| **Patrón:** FlujoComensal (5 pantallas) | Comensal | — | [ficha](componentes/FlujoComensal.md) | [ver](ejemplos/FlujoComensal.html) |
| **Patrón:** PanelMesero | Mesero | — | [ficha](componentes/PanelMesero.md) | [ver](ejemplos/PanelMesero.html) |

Si el tiempo aprieta, el mínimo viable es: TarjetaPlatillo, ResumenTotal, Cobro, FilaComensal y BarraProgreso.

---

## 8. Cómo usarlo en código

### Cargar el sistema

Las dos apps importan **estos mismos archivos** desde `diseno/`. No los copies dentro de cada app: si cambia un token, debe cambiar en un solo lugar.

```html
<html lang="es-MX" data-theme="dia">
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <meta name="theme-color" content="#f6f1ff">
  <link rel="stylesheet" href="/diseno/tokens.css">
  <link rel="stylesheet" href="/diseno/bundle.css">
  <script defer src="/diseno/bundle.js"></script>
</head>
```

### Reglas

1. **Nunca escribas un color, tamaño o radio literal.** Usa `var(--token)`. Si falta un token, pídelo; no inventes uno local.
2. **Los estados se marcan con atributos, no con clases nuevas.** El CSS ya responde a:
   - `aria-pressed="true"` → seleccionado (platillo, chip)
   - `aria-busy="true"` → cargando
   - `disabled` o `aria-disabled="true"` → deshabilitado
   - `aria-invalid="true"` → campo con error
   - `data-estado="…"` → estado de negocio: `pendiente`, `pagado`, `faltante`, `cancelado`, `error`, `bloqueado`, `lista`, `cerrada`, `resuelto`, `cubierto`

   En cualquier framework, solo cambias atributos según tu estado y el diseño se aplica solo.
3. **Dinero:** recibe centavos del backend y muéstralos con `Mesa.dineroDeCentavos()` más la clase `m-monto`. **No calcules partes en el navegador:** muestra lo que devuelve el backend, para que siempre cuadre con el cobro.
4. **Cuenta regresiva:** usa el instante de vencimiento que devuelva el backend, no un 10:00 fijo. `Mesa.cuentaRegresiva(el, venceEn, {total, barra, contenedor, alVencer})`.
5. **QR:** `Mesa.maquetaQR()` es solo para maquetas y no se puede escanear. El QR real se dibuja con lo que devuelva el API de Pey, negro sobre blanco, con 16px de margen y 200px o más.
6. **Tiempo real:** al llegar un webhook, cambia `data-estado` y los anchos de la barra. No rehagas la lista completa, para que no salte.

### `window.Mesa`

| Función | Qué hace |
|---|---|
| `Mesa.dinero(pesos, {moneda})` / `Mesa.dineroDeCentavos(c, {moneda})` | Formatea `$1,234.50` (con `moneda: true`, agrega " MXN") |
| `Mesa.icono(nombre, etiqueta?)` / `Mesa.pintarIconos(raiz?)` | Un icono como SVG en texto, o pinta los `data-icono` |
| `Mesa.iniciales(nombre)` | "Ana Sosa" → "AS" |
| `Mesa.colorAvatar(orden)` | Color 1 a 6 según el orden de llegada (va en `data-color`) |
| `Mesa.cuentaRegresiva(...)` | Cuenta regresiva accesible; regresa una función para detenerla |
| `Mesa.tema('dia' \| 'noche' \| 'auto')` | Cambia el tema |
| `Mesa.maquetaQR()` | QR falso, solo para maquetas |

### Para Bella (web del comensal)

- Componentes: Boton, CampoMonto, Chip, Avatar, EstadoPantalla, TarjetaPlatillo, SelectorPropina, ResumenTotal, Cobro, BarraProgreso y, si se decide, CubrirParte.
- Escala `movil-*`, contenedor de `--ancho-comensal`, `Mesa.tema('auto')`.
- Sigue el [flujo del comensal](componentes/FlujoComensal.md): unirse → reclamar → revisar total → pagar → pagado.
- En la pantalla de pago, el enlace va primero: un QR no se puede escanear con el mismo celular que lo muestra.
- Prueba en un celular real, con el brillo al máximo bajo el sol y al mínimo en interior.

### Para David (panel del mesero)

- Componentes: Boton (`m-boton--mesero`), CampoMonto, Chip (`m-estado--grande`), Avatar, EstadoPantalla, Aviso, TarjetaMesa, FilaComensal, BarraProgreso (`m-progreso--mesero`) y AlertaFaltante.
- Escala `mesero-*`, hasta `--ancho-mesero`, tema Noche por omisión, todo lo táctil de 64px.
- "Falta $X" en `.mesero-monto-grande`, siempre arriba y visible sin desplazarse.
- Sigue el [patrón del panel](componentes/PanelMesero.md). A 1024px, la columna de la cuenta baja debajo de la lista.

### Para Isa (video y pitch)

- **Colores:** usa los valores hex de la sección 2. En three.js, por ejemplo, `new THREE.Color('#6a2bd8')` para uva.
- **Paleta de escena:** uva como protagonista; rosa, alberca y mango para formas y fondo; **limón solo cuando alguien paga**.
- **Tipografía:** las mismas, Bricolage Grotesque 800 para títulos y Figtree para textos. Para three.js hay que convertir la fuente a JSON con `facetype.js` o usar `troika-three-text`; anótalo en la lista de componentes de terceros.
- **Formas:** círculos, pastillas y losetas redondeadas con contorno oscuro y sombra dura desplazada, sin degradados. La [portada](ejemplos/Portada.html) es la referencia.
- **Movimiento:** con rebote corto (`--curva-rebote`) en lo que aparece. La palomita del pago es el clímax.
- **Voz en off:** el mismo tono que la interfaz (sección 6): amistosa, tuteo, sin tecnicismos, y sobria al hablar de dinero.
- **Nada de CoDi, Pey o Banxico** en logos o colores. Se pueden nombrar en la voz o en un texto.

---

## 9. Accesibilidad (resumen)

Meta: WCAG 2.2 AA en ambos temas. Detalle y tabla de contraste en [`accesibilidad.md`](accesibilidad.md).

- `<html lang="es-MX">`. Usa elementos nativos: `<button>` para acciones (incluidas las tarjetas de platillo, con `aria-pressed`), `<a>` para el enlace de pago e `<input inputmode="decimal">` para montos.
- El foco siempre visible: anillo de 3px en `--foco`. Nunca `outline: none`.
- Los cambios de estado de pago se anuncian en `role="status"`. Los errores y la pérdida de conexión, en `role="alert"`.
- La barra de progreso es `role="progressbar"` con valores en centavos y un `aria-valuetext` legible.
- Funciona al 200% de zoom: nada de alturas fijas en textos ni montos.
- Si cambias un color en `tokens.json`, vuelve a medir el contraste en los dos temas.

---

## 10. Antes de abrir un PR de interfaz

- [ ] Solo `var(--token)`: ningún color ni medida literal.
- [ ] Cada estado de pago con icono y palabra.
- [ ] Todo lo táctil de 48px o más (64px en el panel).
- [ ] Una sola acción primaria por pantalla.
- [ ] Foco visible con teclado.
- [ ] Montos con `m-monto` y `Mesa.dinero*`, tal como los manda el backend.
- [ ] Probado en Día y Noche, y en un celular real (comensal) o una tablet (panel).
- [ ] Textos copiados de [`contenido.md`](contenido.md).
- [ ] Nada que sugiera un producto oficial de Pey, CoDi o Banxico.
- [ ] Fuentes y librerías anotadas en la lista de componentes de terceros.

---

## 11. Pendientes que afectan el diseño

No están decididos. Los componentes los marcan con la insignia "Pendiente".

- **Regla "desde el inicio"** ([#11](https://github.com/notyorch/mesa/issues/11)): si cada platillo tiene dueño desde que se pide, TarjetaPlatillo pasaría de "reclamar" a "confirmar".
- **Cubrir a otro vs. "nadie adelanta"** ([#11](https://github.com/notyorch/mesa/issues/11)): CubrirParte es opcional hasta decidirlo.
- **Ventana de 10 minutos y cancelación del cobro (R7)** ([#3](https://github.com/notyorch/mesa/issues/3)): la cuenta regresiva usa el vencimiento que diga el servidor.
- **Canal de pago:** QR, push o enlace, según lo que devuelva el API de Pey ([#3](https://github.com/notyorch/mesa/issues/3)).
- **Redondeo de centavos (R8) y bloqueo al confirmar (R9):** propuestos; el diseño ya muestra "Tu selección queda bloqueada".
- **Cómo cuenta el cobro tradicional para el cierre (R6):** el mesero lo confirma en AlertaFaltante; falta definir cómo lo registra el backend ([#10](https://github.com/notyorch/mesa/issues/10)).

---

## Componentes de terceros de este sistema

Para la declaración obligatoria del hackatón:

- **Figtree** y **Bricolage Grotesque**: tipografías con licencia SIL Open Font License 1.1, servidas por Google Fonts.
- Iconos, tokens, CSS y JavaScript: hechos por el equipo durante el hackatón (8 de diciembre de 2026), sin librerías externas.

## Cómo cambiar el sistema

1. El cambio se hace en el sistema de diseño original (lo administra Jorge) y se vuelven a copiar aquí `tokens.css`, `tokens.json`, `bundle.css` y `bundle.js`.
2. Si es un texto, se cambia primero en [`contenido.md`](contenido.md).
3. Sube la versión de este archivo y anota qué cambió.

| Versión | Fecha | Qué cambió |
|---|---|---|
| 1.0 | 2026-12-08 | Primera versión, tomada del sistema de diseño "Mesa — Sistema de diseño" |
