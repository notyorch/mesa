# PanelMesero

La vista principal del mesero para una mesa, en tablet horizontal (1180×820), con los datos del ejemplo: Ana pagó $203.50, Beto está esperando pago por $236.50 y a Carla se le venció su cobro de $143.00; falta $379.50 de $583.00.

**Jerarquía (de arriba abajo, de izquierda a derecha)**
1. Barra superior: "Mesa 7", comensales y hora, insignia de faltantes, "QR de la mesa" (para que se unan) y el cambio de tema.
2. **Falta $379.50** en `mesero-monto-grande`, con la barra de progreso de tres tramos. Es lo primero que se lee a distancia.
3. AlertaFaltante de Carla con "Cobrar de forma tradicional".
4. Lista de comensales, ordenada por urgencia: faltante, esperando, pagado.
5. Columna derecha: la cuenta capturada con quién reclamó cada platillo, consumo, propinas confirmadas, total y "Cerrar mesa", deshabilitado hasta el 100%.

**Reglas**
- Tema Noche por omisión (`Mesa.tema('noche')`); el botón de la barra lo alterna.
- Todo lo táctil mide 64px. Nada importante depende de pasar el cursor encima.
- Las actualizaciones en tiempo real cambian atributos (`data-estado`, anchos de la barra) sin reordenar de golpe; anuncia cada cambio en la región `role="status"` oculta ("Beto pagó su parte").
- A 1024px de ancho, la columna derecha baja debajo de la lista.

**Fuera de esta vista:** abrir la mesa y capturar la cuenta (CampoMonto + Boton) y la lista de varias mesas (TarjetaMesa en rejilla). No es un POS: no hay comandas, inventario ni facturación.
