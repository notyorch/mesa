# Aviso

Mensaje breve que aparece abajo (comensal) o arriba a la derecha (mesero) para confirmar algo que pasó, sin interrumpir.

**Variantes:** `m-aviso--exito`, `--info`, `--atencion`, `--error`, o sin modificador (neutro). Cada uno con su icono; el texto dice lo que pasó en pasado.

**Comportamiento:** se apilan en `m-avisos`; los de éxito, info y neutros se van solos a los 4 segundos; los de error se quedan hasta que la persona actúa o los cierra. Usa `role="status"` (o `role="alert"` para errores).

**Qué pone quien lo usa:** el texto (de Reglas de contenido) y, como mucho, una acción fantasma ("Reintentar").

**Opcional para el MVP:** si no da tiempo, los mismos mensajes pueden ir en línea, junto a lo que cambió. Nunca uses un aviso para un error que bloquea el pago: eso va en la pantalla de Cobro.
