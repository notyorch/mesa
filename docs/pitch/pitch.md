# Pitch de Mesa (#20)

Contenido del deck diapositiva por diapositiva, con notas del orador. La versión visual es [`index.html`](index.html) (una diapositiva por pantalla; flechas o espacio para avanzar; **Imprimir → Guardar como PDF** para exportarlo, una diapositiva por página).

- **Duración sugerida:** 5 minutos para la entrega, hasta 20 con preguntas si el Jurado pide demo (reglas §11.6).
- **Fuentes:** `AGENTS.md` §1, §2, §3.4, §8; `docs/pey.md`; `diseno/README.md`.
- **Marca [PENDIENTE DE DEMO REAL]:** lo que depende de que el cobro CoDi real funcione (prueba interna #21). Hoy no se puede afirmar como hecho.
- **No se dice** (a propósito): que CoDi cueste menos que la tarjeta (hipótesis por validar), "nadie adelanta" ni "sin reembolsos" (decisión #11 abierta). No hay métricas, usuarios ni testimonios porque no los tenemos.

---

## 1. Portada

**En pantalla:** "Mesa". *Una cuenta, y cada quien paga lo suyo.* Subtítulo: "Pagar entre todos en una comida en grupo, con un cobro CoDi por comensal." Hackatón México 2026.

**Notas:** Presenta el nombre y el lema. Una frase: "Mesa es una web para que cada comensal pague su parte con CoDi y el mesero cierre una sola cuenta."

## 2. El problema

**En pantalla:** "La cuenta de un grupo se complica."
- Se pasan cinco tarjetas.
- Alguien adelanta y el resto dice "luego te pago".
- Las entradas y las propinas se reparten a ojo.
- El mesero tarda en dividir y la mesa tarda en cerrar.

**Notas:** Es un problema cotidiano; no traemos cifras porque no las medimos. Describe el hoy, sin prometer todavía nada.

## 3. La idea

**En pantalla:** "Una cuenta, y cada quien paga lo suyo."
1. Escaneas el QR de la mesa.
2. Tocas lo que te comiste.
3. Pagas tu parte con CoDi.

Sin instalar app y sin crear cuenta. Para el restaurante, sin cambiar su caja.

**Notas:** Mesa no es un punto de venta ni reemplaza a ninguna caja. Es un complemento.

## 4. Cómo funciona

**En pantalla:** dos columnas, comensal y mesero.
- **Mesero:** abre la mesa, captura la cuenta, muestra el QR, ve en una pantalla quién pagó y cuánto falta.
- **Comensal:** escanea, reclama sus platillos (uno puede ser de varios o de toda la mesa), revisa su total con propina de 10 % editable, paga.
- La mesa se cierra cuando se cubre el 100 %.

**Notas:** Un toque, una idea por pantalla. La cifra más grande del panel es lo que falta.

## 5. Uso de CoDi y del API de Pey

**En pantalla:** flujo en cuatro pasos.
1. **Cobro:** Mesa genera un Mensaje de Cobro CoDi (QR) por comensal, con monto fijo (`POST /codi/qr`).
2. **Pago:** el comensal paga desde la app de su banco.
3. **Webhook:** Pey avisa a Mesa (`codi.qr.payment_received`, firma Standard Webhooks, deduplicado por `webhook-id`).
4. **Cierre:** Mesa actualiza la cuenta y el panel del mesero muestra la mesa pagada.

Nota en pantalla: "[PENDIENTE DE DEMO REAL] El flujo completo en producción se confirma en la prueba interna."

**Notas:** Este es el criterio de mayor peso (30 %). Fuentes: `docs/pey.md`, documentación de Pey (docs.pey.mx). Hoy Pey solo tiene ambiente de producción, por eso probamos con montos mínimos. Decir con claridad qué ya está construido y qué falta confirmar con un cobro real. Mesa usa a Pey y CoDi; no es un producto de ellos.

## 6. La regla de la mesa

**En pantalla:** "La cuenta se cierra al 100 %."
- Lo que reclamas tú es tuyo; si lo reclaman *k* personas, se divide entre esas *k*.
- "Para toda la mesa" entra a todos. Lo que nadie reclama se reparte entre todos.
- Propina de 10 % del consumo, editable, en el mismo cobro.
- Un cobro CoDi por comensal. La mesa cierra cuando lo confirmado suma la cuenta más las propinas.

Ejemplo (montos inventados, caso de prueba): cuenta de $530.00. Ana paga $203.50, Beto $236.50, Carla $143.00. Total de la mesa: $583.00 con propinas.

**Notas:** Cálculo de Ana: tacos $120 + mitad de nachos $45 + un tercio del postre $20 = $185.00; propina $18.50; total $203.50. La regla evita que Mesa se vuelva un sistema de crédito.

## 7. Si alguien no paga: el faltante

**En pantalla:**
1. El cobro vence a los 10 minutos (se fija al crearlo; Pey no permite cancelarlo después, `docs/pey.md` §5).
2. Cualquier comensal puede cubrir esa parte con un toque.
3. Si nadie la cubre, el mesero cobra solo ese faltante como siempre (efectivo o tarjeta).

"El restaurante nunca queda peor que hoy."

**Notas:** Sé franco: qué pasa exactamente al vencer un cobro y si llega un pago tardío no está documentado por Pey; lo validamos con una prueba real. [PENDIENTE DE DEMO REAL]. Si preguntan por cubrir a otro: es una decisión abierta del equipo (#11); no la presentes como resuelta.

## 8. Demo

**En pantalla:** "Una mesa de 3 o 4 personas pagando de verdad." Montos pequeños de $1 o $2, que luego se devuelven. Enlace de la demo: [PENDIENTE DE DEMO REAL: URL pública].

**Notas:** Es la parte que más importa si el Jurado pide demo. Todo lo que se muestre debe ser real, no simulado. Si la demo no funciona al momento, decirlo; una entrega con demo rota cuenta como no entregada (reglas 10.3). Guion de apoyo: `docs/video/guion.md`.

## 9. Por qué es distinto

**En pantalla:**
- Ya existe: dividir por artículo con QR (Toast, Square, SpotOn, Qlub), apps entre amigos (Splitwise, BBVA Grupo de gastos) y software para terminales (Pacto).
- Lo nuestro: **un cobro CoDi por comensal**, **sin depender de un POS** y **la regla de cierre al 100 %** con faltante.
- En nuestra revisión rápida del 8 de dic. no encontramos otra solución que cobre a cada comensal con CoDi. No es un estudio de mercado.

**Notas:** Honestidad primero. No afirmes que CoDi sea más barato que la tarjeta: es una hipótesis por validar. Tampoco digas "nadie adelanta".

## 10. Alcance y próximos pasos

**En pantalla:**
- **Hoy (hackatón):** panel del mesero, web móvil del comensal, un cobro CoDi por comensal con webhooks, cierre de mesa y faltante.
- **Después:** integrar con cajas (POS), facturación y reportes, decidir la regla de cubrir a otro, y validar con restaurantes el costo frente a la tarjeta.
- Fuera de alcance por ahora: app nativa, cuentas de usuario, escaneo de ticket con IA.

**Notas:** Lo de "después" es dirección, no compromiso. Mesa no se ofrece para giros prohibidos por el reglamento.

## 11. Equipo

**En pantalla:** Jorge (integración con Pey, backend), Bella (web móvil del comensal), David (panel del mesero), Isa (video y pitch).

**Notas:** Solo nombres de pila. Equipo a distancia. Cierra con el lema y la URL de la demo [PENDIENTE DE DEMO REAL].

## 12. Cierre

**En pantalla:** "Mesa" y *Una cuenta, y cada quien paga lo suyo.* "Gracias." URL de la demo [PENDIENTE DE DEMO REAL].

**Notas:** Abre a preguntas. Preguntas probables: ¿qué pasa si Pey falla? (el mesero cobra como hoy); ¿costo? (no lo afirmamos); ¿POS? (no hace falta integrarlo).

---

## Componentes de terceros del deck

Ninguno nuevo. Usa `diseno/tokens.css` y `diseno/bundle.css` del repo. `bundle.css` importa Bricolage Grotesque y Figtree (SIL OFL) desde Google Fonts: sin conexión, el deck cae a la fuente del sistema. El deck no agrega CDN, fuentes ni scripts remotos propios.
