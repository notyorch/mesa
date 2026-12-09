# AlertaFaltante

Aviso fijo en el panel cuando el cobro de un comensal vence sin pagarse (R7), con la salida al cobro tradicional para que el restaurante nunca quede peor que hoy.

**Partes:** icono `alerta`, quién y cuánto ("Faltante: Carla · $143.00"), cuánto hace que venció y la acción "Cobrar de forma tradicional".

**Flujo de la acción**
1. "Cobrar de forma tradicional" (secundario, para que no se toque por error).
2. Confirmación en la misma alerta: elegir **Efectivo** o **Tarjeta** y "Ya cobré $143.00". "Confírmalo solo cuando ya tengas el dinero."
3. Registrando → Resuelto ("Faltante cobrado en efectivo · $143.00") o Error con "Reintentar".

**Estados:** normal (`role="alert"`); presionado; confirmar; registrando (`aria-busy`); resuelto (`data-estado="resuelto"`, en `pagado`); error (`data-estado="error"`).

**Ubicación:** encima de la lista de comensales y debajo de "Falta $X". Una alerta por faltante. Si se usa CubrirParte y otro comensal lo cubre, la alerta pasa sola a resuelto ("Lo cubrió Beto").

**Pendiente:** cómo registra el backend el cobro tradicional para que cuente en el cierre al 100% (R6).
