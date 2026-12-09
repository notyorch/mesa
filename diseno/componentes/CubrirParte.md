# CubrirParte

Tarjeta que ven los demás comensales cuando el cobro de alguien vence (R7): ofrece cubrir esa parte con un toque, que genera un cobro nuevo a nombre de quien la cubre.

**Estado de la decisión: pendiente.** Cubrir a otro crea una deuda privada entre comensales ("luego me lo pagas"), lo que contradice el diferenciador "nadie adelanta". Hasta que se decida, este componente es **opcional**: si no se usa, el faltante pasa directo al mesero (AlertaFaltante).

**Partes:** icono `alerta`, avatar y nombre de quien tenía el cobro, monto del faltante, la salida ("Si nadie la cubre, el mesero la cobra en efectivo o tarjeta.") y el botón "Cubrir esta parte · $143.00".

**Estados:** normal; presionado; cargando ("Generando tu cobro…", luego lleva a la pantalla de Cobro con ese monto); deshabilitado (alguien más tocó primero: el backend bloquea el faltante para una sola persona); error; cubierto (`data-estado="cubierto"`, "Beto cubrió la parte de Carla").

**Qué pone quien lo usa:** nombre, color y monto del faltante; el estado del bloqueo que devuelve el backend.

**Textos:** nunca culpes a quien no pagó ("Carla no pagó" ✗ → "A Carla se le venció su cobro" ✓).
