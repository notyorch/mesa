# Lista técnica para Blender (video de Mesa)

Apoya a `guion-blender.md` (la descripción de cada escena está ahí; aquí va lo técnico). Las escenas 3D las hace Jorge con ayuda de Claude. La voz es de Bella y las grabaciones reales van intercaladas en la edición.

## Escenas de Blender

| Escena | Duración | Frames (30 fps) | Rango en el video |
|---|---|---|---|
| 1. Gancho | 6 s | 180 | 0:00–0:06 |
| 2. Problema | 12 s | 360 | 0:06–0:18 |
| 3. Idea | 13 s | 390 | 0:18–0:31 |
| 4.7-T. Transición de marca (opcional) | 1 s | 30 | dentro de 4.7 (2:17–2:29) |
| 5. Por qué importa | 14 s | 420 | 2:29–2:43 |
| 6. Cierre | 10 s | 300 | 2:43–2:53 |

Nota: la escena 4.7 (marca de ejemplo, grabación real) va antes de la 5. Si hay duda con las horas, manda la tabla de `guion-blender.md`. El total del video es 173 s (2:53). Total en Blender: 55 s = 1650 frames (sin la transición opcional, que cabe dentro de los 12 s de 4.7).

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
- **Nombres:** `escena-01-gancho`, `escena-02-problema`, `escena-03-idea`, `escena-04-7-transicion`, `escena-05-importa`, `escena-06-cierre`.
- **En la edición:** timeline de 1920 × 1080 a 30 fps (graba el celular a 30 o conviértelo). Los rótulos con montos reales de la grabación se dejan como salen; los de las escenas 3D no llevan cifras reales.
- Lo que se renderiza con texto editable (por ejemplo la URL de la demo en la escena 6) se deja **sin la URL** y se añade en el editor de video.

## Prompts sugeridos para pedirle a Claude los scripts (bpy)

Sirven para cada escena. No incluyen el script completo; pide uno por escena y pégalo en el editor de Scripting de Blender. Pega siempre antes la paleta y las reglas de estilo de arriba.

**Base (pégalo al principio de cada conversación):**
«Eres experto en Blender 4.x y su API Python (bpy). Genera un script que construya una escena de 1920×1080, 30 fps, EEVEE, View Transform Standard, con materiales planos, contorno oscuro (#1c1233) y sombra dura desplazada sin desenfoque. Usa solo estos colores: uva #6a2bd8, rosa #ff4f96, alberca #3d7bff, mango #ffc233, tinta #1c1233, fondo #f6f1ff, blanco #ffffff, y limón #22d883 solo donde yo lo pida. Convierte hex a lineal con la fórmula sRGB. Crea funciones (crear_mesa, crear_avatar, crear_tarjeta…) y comentarios en español. Animación con cuadros clave y rebote corto (sobrepaso de 8 %, asentamiento en 6 frames). No uses logos ni marcas reales.»

1. **Gancho (180 frames):** «Escena cenital con fondo mango. Cinco tarjetas de pago (losetas redondeadas de 8.5×5.4 cm, colores uva, rosa, alberca, blanco y tinta) entran volando desde los bordes hacia el centro con rebote, se amontonan y tiemblan. Texto 3D "La cuenta. Cinco tarjetas. Un lío." en Bricolage Grotesque 800 que entra con rebote en el frame 60. Cámara cenital de 50 mm con un empuje lento de 5 %.»
2. **Problema (360 frames):** «Mesa redonda blanca vista desde arriba con cinco avatares (cápsula + esfera) en una paleta apagada (#ddd3ee, #564c6e, #ece4fa y un toque de uva). Una tarjeta pasa de mano en mano, un avatar encoge los hombros, un papelito de cuenta se tacha y se reescribe (texto que se borra y reaparece con símbolos, no montos reales) y un reloj gira rápido. Sin el color limón. Cámara cenital con deriva circular de 10°.»
3. **Idea (390 frames):** «Fondo #f6f1ff. Mesa blanca, tres celulares con pantalla uva y franjas rosa, alberca y mango, un QR decorativo hecho de cubos (no real) y tres avatares. Cae el texto "Mesa" con rebote, aparece el lema "Una cuenta, y cada quien paga lo suyo." con la segunda mitad en mango, y tres losetas de pasos entran con rebote: "Escanea el QR", "Toca lo tuyo", "Paga con CoDi". Celulares que flotan 4 cm en bucle. Sin limón.»
4. **Transición de marca (30 frames, opcional):** «Cuatro losetas redondeadas con los colores de Mesa que giran 90° sobre su eje vertical en cascada y, al terminar el giro, muestran otra paleta (una paleta distinta que te doy en hex) y un rectángulo con el nombre de un restaurante ficticio. Fondo transparente (RGBA) para componerlo sobre la grabación real.» (Pide la paleta del restaurante de ejemplo a quien la prepare.)
5. **Por qué importa (420 frames):** «Fondo mango con franja uva abajo. Tres losetas grandes redondeadas, blancas, con contorno tinta y sombra dura. Entran desde abajo con rebote en los frames 50, 160 y 290. Textos: "Un cobro CoDi por comensal.", "Sin app, sin cuenta, sin integrar tu caja.", "Una sola cuenta para el mesero.". Cámara frontal de 85 mm con paneo de 8°. Sin limón.»
6. **Cierre (300 frames):** «Parte de la misma mesa cenital del gancho, con una sola cuenta (un ticket blanco sin cifras legibles) y cinco avatares. Sobre cada cabeza aparece, una tras otra con rebote, una palomita limón #22d883. El ticket se imprime hacia arriba. La cámara baja a 30° frontal y termina en el texto "Mesa" y el lema. Los últimos 60 frames quedan fijos.»

## Qué NO hacer en Blender

- No usar plantillas, modelos o texturas con licencia que no se pueda declarar. Lo que se descargue se anota en `docs/terceros.md`.
- No usar el color limón fuera del pago y del cierre (el limón es el clímax).
- No modelar nada que parezca un logo de banco, de CoDi, de Pey o de Banxico.
- No mostrar montos inventados que parezcan reales. Las cifras reales salen de las grabaciones.
