# Avatar

Círculo con las iniciales del comensal en la tipografía display, un color de la mesa y contorno de 2px; sin foto, porque nadie crea cuenta.

**Qué pone quien lo usa:** el nombre (para `Mesa.iniciales()`, que da "A" o "AS") y el orden de llegada a la mesa (para `Mesa.colorAvatar()`, que da 1 a 6 y se escribe en `data-color`).

**Tamaños:** `m-avatar--chico` (28px) en tarjetas de platillo, normal (40px) en listas, `m-avatar--grande` (56px) al unirse.

**Grupos:** `m-avatares` los encima 8px; a partir de 4 personas muestra 3 y `m-avatar--mas` con "+N". Dale al grupo `role="img"` y un `aria-label` con los nombres.

**Estados:** no tiene; es solo informativo. El estado de pago va en una insignia (Chip) al lado, nunca como color del avatar.

**Reglas:** el color identifica, no significa nada; por eso no basta para distinguir personas: muestra el nombre junto al avatar siempre que haya espacio. Iniciales siempre en `sobre-acento` (los seis colores pasan AA con él en ambos temas).
