# Lista técnica para Blender (video de Mesa)

Apoya a `guion-blender.md` (la descripción de cada escena está ahí; aquí va lo técnico). Las escenas 3D las hace Jorge con ayuda de Claude. La voz es de Bella y las grabaciones reales van intercaladas en la edición.

## Escenas de Blender

| Escena | Duración | Frames (30 fps) | Rango en el video |
|---|---|---|---|
| 1. Gancho | 5 s | 150 | 0:00–0:05 |
| 2. Problema | 10 s | 300 | 0:05–0:15 |
| 3. Idea | 12 s | 360 | 0:15–0:27 |
| 4.7-T. Transición de marca (opcional) | 1 s | 30 | dentro de 4.7 (2:13–2:20) |
| 4.8. Se repinta (white label) | 7 s | 210 | 2:20–2:27 |
| 4.9. Una fila de restaurantes (white label) | 5 s | 150 | 2:27–2:32 |
| 5. Por qué importa | 13 s | 390 | 2:32–2:45 |
| 6. Cierre | 9 s | 270 | 2:45–2:54 |

Nota: la escena 4.7 (marca de ejemplo, grabación real de 7 s) va antes de la 4.8. Si hay duda con las horas, manda la tabla de `guion-blender.md`. El total del video es 174 s (2:54 = 5220 frames). Total en Blender: 61 s = 1830 frames (sin la transición opcional, que cabe dentro de los 7 s de 4.7). Escenas de white label: 12 s = 360 frames.

## Paleta (hex del brandbook, `diseno/tokens.css`)

| Uso | Color | Hex |
|---|---|---|
| Protagonista | uva | `#6a2bd8` |
| Formas y fondo | rosa | `#ff4f96` |
| Formas y fondo | alberca | `#3d7bff` |
| Fondo / resalte | mango | `#ffc233` |
| **Solo cuando alguien paga** | limón | `#22d883` |
| Contornos y texto | tinta | `#1c1233` |
| Texto secundario | tinta suave | `#564c6e` |
| Fondo claro | fondo | `#f6f1ff` |
| Superficies | blanco | `#ffffff` |
| Escena 2 apagada | línea / hundida | `#ddd3ee`, `#ece4fa` |

Sin degradados. Sin colores ni logos de CoDi, Pey o Banxico.

## Paleta de ejemplo: La Cigarra Zurda (restaurante ficticio)

Salen tal cual de `marca/ejemplos/cigarra-zurda/marca.json` (rama `issue-35-white-label`, carpeta `wt/issue-35`). No inventes otros. Combinación tipográfica: **`bistro`** = títulos **DM Serif Display** + texto **Work Sans** (SIL OFL; anótalas en `docs/terceros.md`). Contraste AA verificado: tinta sobre fondo 15.19:1, primario sobre fondo 5.42:1, blanco sobre primario 5.97:1.

| Uso | Tema Día (comensal) | Tema Noche (panel) |
|---|---|---|
| Fondo | `#fbf3e6` | `#1f130d` |
| Superficie | `#ffffff` | `#2c1c14` |
| Superficie hundida | `#f1e4cd` | `#160d08` |
| Línea | `#e2d0b0` | `#4a3326` |
| Tinta (texto) | `#2a1a12` | `#fbf3e6` |
| Tinta suave | `#5e4a3d` | `#d7c3ad` |
| Primario (terracota) | `#b23a1e` | `#f08a63` |
| Primario presionado | `#8f2d15` | `#f6a483` |
| Sobre primario | `#ffffff` | `#2a1a12` |
| Primario suave | `#fbdccf` | `#4a2418` |
| Sobre acento | `#140a05` | `#2a1a12` |
| Sombra dura | `3px 3px 0 #2a1a12` | `3px 3px 0 #b23a1e` |

**Logo (`logo.svg`, 42 × 40):** disco terracota `#b23a1e` (centro 20,20, radio 18) con una «c» o espiral crema `#fbf3e6` (trazo redondeado de 3.2, la cigarra), un ojo crema (círculo de radio 2 en 15,15) y dos antenas tinta `#2a1a12` (trazos de 2.2) que salen arriba a la derecha. **Cómo usarlo:** `File > Import > Scalable Vector Graphics (.svg)` y elegir `marca/ejemplos/cigarra-zurda/logo.svg` (en la rama `issue-35-white-label`; puedes sacarlo con `git show issue-35-white-label:marca/ejemplos/cigarra-zurda/logo.svg > logo.svg`). Los trazos quedan como curvas; conviértelas a malla (Object > Convert > Mesh) y extruye 0.4 cm. Si el import falla, modélalo con un cilindro bajo y curvas Bézier con las medidas de arriba.

### Restaurantes ficticios de la fila (escena 4.9)

Inventados para este video. Los nombres no existen ni se parecen a marcas conocidas (revísalos en la edición; si alguno te suena a uno real, cámbialo). Paletas con contraste AA calculado con la fórmula WCAG 2. Rotular siempre «Ejemplo: restaurante ficticio».

| Restaurante | `combinacion` | Fondo | Tinta | Primario | Sobre primario | Contrastes |
|---|---|---|---|---|---|---|
| La Cigarra Zurda | `bistro` | `#fbf3e6` | `#2a1a12` | `#b23a1e` | `#ffffff` | 15.19 / 5.42 / 5.97 |
| Café Jacaranda Torcida | `cafe` (Fraunces + Lora) | `#f2f7ee` | `#14261c` | `#1f6b43` | `#ffffff` | 14.59 / 5.96 / 6.48 |
| Taquería El Nopal Distraído | `taqueria` (Oswald + Poppins), tema noche | `#1b2a4a` | `#f4f0e4` | `#ffc857` | `#1b2a4a` | 12.48 / 9.24 / 9.24 |
| Mariscos La Ola Chueca | `fresca` (Josefin Sans + Work Sans) | `#eaf7f6` | `#0d2b33` | `#0b6e7a` | `#ffffff` | 13.57 / 5.43 / 5.96 |

Los tres últimos **no son marcas de `marca/ejemplos/`**: solo existen en este video, como losetas 3D (no hay servidor con esas marcas). El logo de cada uno es una forma simple: hoja de jacaranda (Café), nopal de dos palas (Taquería) y ola de dos crestas (Mariscos), en el color primario sobre disco de fondo.

## Objetos a modelar (se reutilizan entre escenas)

- **Mesa redonda:** disco de 2 m de diámetro y 5 cm de grosor, blanco, con contorno tinta.
- **Avatares (5):** cápsula + esfera de cabeza, sin cara realista (dos puntos y una línea). Colores uva, rosa, alberca, mango y blanco.
- **Tarjetas de pago (5):** losetas redondeadas de 8.5 × 5.4 cm. Sin logos ni números.
- **Celulares (3):** losetas verticales con bisel redondo y pantalla de color. No imitar un modelo ni logotipo real.
- **Platillos (5):** formas simples y reconocibles (tacos, hamburguesa, ensalada, nachos, postre) hechas de primitivas, sin texturas. Solo si hacen falta en 2 o 3.
- **Ticket:** tira blanca de 8 × 20 cm con renglones grises en bloques (sin cifras reales), borde dentado.
- **QR de adorno:** cuadro blanco con cubos negros. **No debe ser un QR real** ni apuntar a nada.
- **Palomita:** extrusión redonda en limón `#22d883` con contorno tinta.
- **Texto 3D:** «Mesa» y los lemas en Bricolage Grotesque 800; textos de apoyo en Figtree.

## Estilo y render

- **Motor:** EEVEE (rápido). Materiales planos (Emission o Principled con Roughness 1 y sin especular) para respetar el hex exacto.
- **Contorno:** Freestyle (grosor 2 px en 1080p) o un duplicado invertido con Solidify, color tinta `#1c1233`.
- **Sombra dura desplazada:** un duplicado plano aplastado de cada objeto, en tinta al 100 %, desplazado 6 a 8 cm abajo y a la derecha, **sin desenfoque**.
- **Color:** Color Management → View Transform **Standard** (no Filmic ni AgX), Look None. Así el hex del brandbook sale tal cual.
- **Movimiento:** rebote corto. En el Graph Editor usa interpolación Back o Bounce con un sobrepaso de 8 % y 6 frames para asentar. Los cortes entre cuadros clave de rebote son secos, sin ease lento.
- **Fuentes:** Bricolage Grotesque y Figtree (SIL OFL). Cárgalas como Text object con el TTF. Anótalo en `docs/terceros.md`.
- **Sin blur de movimiento exagerado.** Motion blur apagado, o 0.3 como máximo.

## Cómo exportar

- **Resolución:** 1920 × 1080, 100 %. **Frame rate:** 30 fps. **Duración:** exacta, la de la tabla.
- **Formato recomendado:** secuencia PNG (`escena-01_####.png`) para no perder calidad; luego se convierte con FFmpeg: `ffmpeg -framerate 30 -i escena-01_%04d.png -c:v libx264 -pix_fmt yuv420p -crf 14 escena-01.mp4`.
- **Alternativa rápida:** salida directa FFmpeg Video, contenedor MPEG-4, códec H.264, calidad alta, sin audio.
- **No renderices audio.** La voz de Bella y la música se mezclan en la edición.
- **Nombres:** `escena-01-gancho`, `escena-02-problema`, `escena-03-idea`, `escena-04-7-transicion`, `escena-04-8-repinta`, `escena-04-9-fila`, `escena-05-importa`, `escena-06-cierre`.
- **En la edición:** timeline de 1920 × 1080 a 30 fps (graba el celular a 30 o conviértelo). Los rótulos con montos reales de la grabación se dejan como salen; los de las escenas 3D no llevan cifras reales.
- **Escenas de white label (4.7-T, 4.8, 4.9):** si se componen sobre la grabación real, render con **fondo transparente**: Render Properties > Film > Transparent, Output Properties > Color RGBA, formato PNG (secuencia `escena-04-8_####.png`). Convertir con `ffmpeg -framerate 30 -i escena-04-8_%04d.png -c:v prores_ks -profile:v 4444 -pix_fmt yuva444p10le escena-04-8.mov` (ProRes 4444 conserva el alfa; H.264 no). Si la 4.9 va sobre fondo propio, se renderiza opaca como las demás.
- Lo que se renderiza con texto editable (por ejemplo la URL de la demo en la escena 6) se deja **sin la URL** y se añade en el editor de video.

## Prompts sugeridos para pedirle a Claude los scripts (bpy)

Sirven para cada escena. No incluyen el script completo; pide uno por escena y pégalo en el editor de Scripting de Blender. Pega siempre antes la paleta y las reglas de estilo de arriba.

**Base (pégalo al principio de cada conversación):**
«Eres experto en Blender 4.x y su API Python (bpy). Genera un script que construya una escena de 1920×1080, 30 fps, EEVEE, View Transform Standard, con materiales planos, contorno oscuro (#1c1233) y sombra dura desplazada sin desenfoque. Usa solo estos colores: uva #6a2bd8, rosa #ff4f96, alberca #3d7bff, mango #ffc233, tinta #1c1233, fondo #f6f1ff, blanco #ffffff, y limón #22d883 solo donde yo lo pida. Convierte hex a lineal con la fórmula sRGB. Crea funciones (crear_mesa, crear_avatar, crear_tarjeta…) y comentarios en español. Animación con cuadros clave y rebote corto (sobrepaso de 8 %, asentamiento en 6 frames). No uses logos ni marcas reales.»

1. **Gancho (150 frames):** «Escena cenital con fondo mango. Cinco tarjetas de pago (losetas redondeadas de 8.5×5.4 cm, colores uva, rosa, alberca, blanco y tinta) entran volando desde los bordes hacia el centro con rebote, se amontonan y tiemblan. Texto 3D "La cuenta. Cinco tarjetas. Un lío." en Bricolage Grotesque 800 que entra con rebote en el frame 60. Cámara cenital de 50 mm con un empuje lento de 5 %.»
2. **Problema (300 frames):** «Mesa redonda blanca vista desde arriba con cinco avatares (cápsula + esfera) en una paleta apagada (#ddd3ee, #564c6e, #ece4fa y un toque de uva). Una tarjeta pasa de mano en mano, un avatar encoge los hombros, un papelito de cuenta se tacha y se reescribe (texto que se borra y reaparece con símbolos, no montos reales) y un reloj gira rápido. Sin el color limón. Cámara cenital con deriva circular de 10°.»
3. **Idea (360 frames):** «Fondo #f6f1ff. Mesa blanca, tres celulares con pantalla uva y franjas rosa, alberca y mango, un QR decorativo hecho de cubos (no real) y tres avatares. Cae el texto "Mesa" con rebote, aparece el lema "Una cuenta, y cada quien paga lo suyo." con la segunda mitad en mango, y tres losetas de pasos entran con rebote: "Escanea el QR", "Toca lo tuyo", "Paga con CoDi". Celulares que flotan 4 cm en bucle. Sin limón.»
4. **Transición de marca (30 frames, opcional, 4.7-T):** «Cuatro losetas redondeadas con los colores de Mesa que giran 90° sobre su eje vertical en cascada y, al terminar el giro, muestran otra paleta (una paleta distinta que te doy en hex) y un rectángulo con el nombre de un restaurante ficticio. Fondo transparente (RGBA) para componerlo sobre la grabación real.» Paleta de la derecha: la de La Cigarra Zurda (#b23a1e, #fbf3e6, #2a1a12, #f1e4cd) y el nombre «La Cigarra Zurda».
4b. **Se repinta (210 frames, escena 4.8):** «Celular vertical de 7×15 cm y un ticket de recibo (tira de 8×20 cm con borde dentado) frente a la cámara, 50 mm, empuje de 4 %. Fase A (0–60): paleta de Mesa: fondo #f6f1ff, encabezado y botón #6a2bd8 con texto #ffffff, barras #ff4f96, #3d7bff y #ffc233, contorno y sombra dura #1c1233, texto "Mesa" en Bricolage Grotesque 800. Fase B (90–210): paleta de La Cigarra Zurda: fondo #fbf3e6, superficie #ffffff, superficie hundida #f1e4cd, línea #e2d0b0, tinta #2a1a12, tinta suave #5e4a3d, primario #b23a1e con texto #ffffff, sombra 3px 3px 0 #2a1a12; nombre "La Cigarra Zurda" en DM Serif Display y texto en Work Sans. Entre los frames 60 y 90 un plano barre de arriba abajo y los materiales cambian de una paleta a la otra; las letras de "Mesa" caen y se arma "La Cigarra Zurda"; el logo se importa del SVG logo.svg (ruta que te doy) y cae con rebote. Rótulo "Ejemplo: restaurante ficticio" abajo. Render con fondo transparente (Film > Transparent, PNG RGBA). Sin limón. Sin logos reales.»
4c. **Fila de restaurantes (150 frames, escena 4.9):** «Cuatro celulares verticales en fila de izquierda a derecha, lente 85 mm, paneo de 10°. Cada uno con encabezado de nombre, logo en disco, tres barras de platillo y botón. Paletas (fondo / tinta / primario / texto sobre primario): La Cigarra Zurda #fbf3e6 / #2a1a12 / #b23a1e / #ffffff; Café Jacaranda Torcida #f2f7ee / #14261c / #1f6b43 / #ffffff; Taquería El Nopal Distraído #1b2a4a / #f4f0e4 / #ffc857 / #1b2a4a; Mariscos La Ola Chueca #eaf7f6 / #0d2b33 / #0b6e7a / #ffffff. Contorno y sombra dura de cada celular en #1c1233. El primero está en su sitio en el frame 0; los otros tres entran desde abajo con rebote en los frames 20, 40 y 60 y se repintan en 10 frames desde la paleta de Mesa (#6a2bd8, #ff4f96, #3d7bff, #ffc233). Títulos "Cada marca, el mismo flujo" en Bricolage Grotesque 800 (#1c1233) y rótulo "Ejemplo: restaurante ficticio" en Figtree 700. Fondo #f6f1ff, o transparente en RGBA si lo pido. Sin limón.»
5. **Por qué importa (390 frames):** «Fondo mango con franja uva abajo. Tres losetas grandes redondeadas, blancas, con contorno tinta y sombra dura. Entran desde abajo con rebote en los frames 50, 160 y 290. Textos: "Un cobro CoDi por comensal.", "Sin app, sin cuenta, sin integrar tu caja.", "Una sola cuenta para el mesero.". Cámara frontal de 85 mm con paneo de 8°. Sin limón.»
6. **Cierre (270 frames):** «Parte de la misma mesa cenital del gancho, con una sola cuenta (un ticket blanco sin cifras legibles) y cinco avatares. Sobre cada cabeza aparece, una tras otra con rebote, una palomita limón #22d883. El ticket se imprime hacia arriba. La cámara baja a 30° frontal y termina en el texto "Mesa" y el lema. Los últimos 60 frames quedan fijos.»

## Escenas de white label (nuevas)

Las dos escenas siguen a la 4.7 [REAL] (la misma pantalla, grabada con la marca de ejemplo). Muestran qué cambia al ponerle marca a Mesa. **Todo lo que se vea lleva el rótulo «Ejemplo: restaurante ficticio»** (texto 3D o rótulo de edición, Figtree 700, tinta suave, abajo a la izquierda). No dicen ni sugieren que haya restaurantes usándolo. Sin logos, colores ni letras de CoDi, Pey o Banxico (la combinación «Paga con CoDi» solo va como texto si hace falta).

### Escena 4.8. Se repinta · 7 s · 210 frames (30 fps) · 2:20–2:27

- **Objetos:** (1) un celular del comensal vertical (loseta con bisel redondo, 7 × 15 cm) con una pantalla de «tu total»: encabezado con el nombre, tres renglones de platillos como barras (sin cifras legibles; solo el rótulo de monto `$203.50` del ejemplo de `AGENTS.md` §3.4, que es de ejemplo) y un botón. (2) A su derecha, el ticket de recibo (tira blanca 8 × 20 cm, borde dentado, renglones en bloques). (3) El rótulo «Ejemplo: restaurante ficticio».
- **Estado A (frames 0–60), marca de Mesa:** fondo `#f6f1ff`; celular y ticket con la paleta de Mesa: encabezado y botón uva `#6a2bd8` con texto blanco `#ffffff`, barras rosa `#ff4f96`, alberca `#3d7bff` y mango `#ffc233`, contorno y sombra dura tinta `#1c1233`; texto «Mesa» en **Bricolage Grotesque 800** y renglones en **Figtree**; logo de Mesa = el texto «Mesa» (sin imagen). **Sin limón.**
- **Estado B (frames 90–210), La Cigarra Zurda (Día):** fondo `#fbf3e6`, superficie del celular `#ffffff`, barras de platillos `#f1e4cd` con línea `#e2d0b0`, encabezado y botón primario `#b23a1e` con texto `#ffffff`, tinta `#2a1a12`, tinta suave `#5e4a3d`, sombra dura `3px 3px 0 #2a1a12` (en la escena, 6 cm abajo y a la derecha). Nombre «La Cigarra Zurda» en **DM Serif Display**, renglones y botón en **Work Sans** (combinación `bistro`). Logo importado del SVG (ver «Paleta de ejemplo») en el encabezado del celular y en la cabecera del ticket.
- **Cámara:** plano medio frontal, lente 50 mm, ligera elevación de 8°; empuje lento de 4 % en toda la escena. Fija durante el repintado (la acción está en los objetos, no en la cámara).
- **Qué se anima:** frames 0–60: celular y ticket entran con rebote corto (sobrepaso 8 %, asiento en 6 frames) con la marca de Mesa. Frames 60–90: un barrido vertical («cortina» de un plano con el color nuevo, 30 frames, interpolación seca) pasa de arriba abajo sobre celular y ticket, y detrás de él los materiales cambian de los colores de Mesa a los de la Cigarra; el texto «Mesa» se desarma en letras que caen y se arma «La Cigarra Zurda» (cada letra con rebote, 1 frame de desfase), y el logo de Mesa cede su lugar al logo de la cigarra, que cae con rebote. Frames 90–150: ambos objetos giran 8° y regresan; la fuente del botón cambia al repintarse. Frames 150–210: reposo con flotación de 2 cm. **Colores sólo cambian en los frames 60–90.** Sin limón: el limón es solo de pago.
- **Composición:** fondo transparente (RGBA) si va sobre la grabación; si va sola, fondo `#f6f1ff` → `#fbf3e6` con el barrido.

### Escena 4.9. Una fila de restaurantes · 5 s · 150 frames (30 fps) · 2:27–2:32

- **Objetos:** cuatro celulares verticales en fila (7 × 15 cm, separados 3 cm), cada uno con su marca (tabla «Restaurantes ficticios»: La Cigarra Zurda, Café Jacaranda Torcida, Taquería El Nopal Distraído, Mariscos La Ola Chueca): encabezado con el nombre, logo simple en disco, tres barras de platillo y botón primario con el texto «Listo, generar mi cobro» (texto de la interfaz real de «Tu total»; ver `diseno/contenido.md`). Cada celular con su combinación tipográfica y sus HEX de la tabla. El rótulo «Ejemplo: restaurante ficticio» (Figtree 700) bajo la fila, y sobre ella «Cada marca, el mismo flujo» (Bricolage Grotesque 800, tinta `#1c1233`, resalte mango `#ffc233`).
- **Fondo:** `#f6f1ff` liso (o transparente si se compone). Contorno tinta `#1c1233` en los celulares y sombra dura de 6 cm, siempre tinta (es la forma de Mesa). **Sin limón.**
- **Cámara:** plano frontal casi ortogonal, lente 85 mm, paneo horizontal lento de la izquierda (La Cigarra Zurda) a la derecha, 10° en 5 s; termina en plano general de los cuatro.
- **Qué se anima:** frames 0–20: el celular de La Cigarra Zurda queda en el centro con su marca (continuidad con 4.8). Frames 20–110: los otros tres entran desde abajo con rebote, uno cada 20 frames (frames 20, 40, 60), y la fila se acomoda; cada celular, al entrar, hace el mismo repintado corto de 10 frames (barrido) desde la paleta de Mesa. Frames 110–150: los cuatro se mecen 2° en bucle y aparece el rótulo.

## Qué NO hacer en Blender

- No usar plantillas, modelos o texturas con licencia que no se pueda declarar. Lo que se descargue se anota en `docs/terceros.md`.
- No usar el color limón fuera del pago y del cierre (el limón es el clímax).
- No modelar nada que parezca un logo de banco, de CoDi, de Pey o de Banxico.
- No mostrar montos inventados que parezcan reales. Las cifras reales salen de las grabaciones.
