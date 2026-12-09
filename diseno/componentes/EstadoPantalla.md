# EstadoPantalla

Lo que se ve cuando no hay contenido normal que mostrar: cargando, sin conexión, vacío o error de pantalla completa.

**Variantes**
- **Carga:** esqueletos (`m-esqueleto`) con la forma de lo que viene; usa la pantalla completa con `m-giro` solo al abrir la mesa. Marca el contenedor con `aria-busy="true"`.
- **Sin conexión:** `m-barra-red` fija arriba, con `role="alert"`; al volver la red pasa a `m-barra-red--reconectando` (`role="status"`) y desaparece al sincronizar. No bloquees la pantalla: el comensal puede seguir viendo su total.
- **Vacío:** icono en una loseta `mango` inclinada, título en display y una frase que diga qué va a pasar. Opcional para el MVP.
- **Error:** igual que vacío, con la loseta en `error-fondo`, el icono en `error` y `role="alert"`. Textos en Reglas de contenido.

**Qué pone quien lo usa:** el título, el texto y, si aplica, un Boton de acción.

**Regla de oro sin conexión:** nunca digas que algo falló si no lo sabes. Si el comensal ya pagó en su banco, el pago llega a Mesa por el webhook aunque su celular esté desconectado.
