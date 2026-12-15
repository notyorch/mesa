# Instrucciones de prueba (Portal, máximo 1000 palabras)

Se pega solo el texto entre `INICIO` y `FIN` (reglamento 10.1). Describe las pantallas que existen en `app/panel/`, `app/comensal/` y `app/recibo/` (flujo push CoDi).

**Pendientes para Jorge antes de pegar:**
- `[PENDIENTE: https://mesa.ichkin.com, confirmar que esté en producción]`: URL de la demo.
- `[CREDENCIAL DE PRUEBA: la pone Jorge]`: el token del panel (`PANEL_TOKEN`). Nadie más lo inventa ni lo escribe en el repo.
- `[PENDIENTE DE PRUEBA REAL]`: se quita cuando #21 confirme un cobro real de punta a punta.
- Verificar al cierre que la demo y el video funcionen (reglamento 10.3).

<!-- INICIO -->
# Cómo probar Mesa

Mesa es una web para pagar entre todos en una comida en grupo. Cada comensal paga su parte con un cobro push CoDi propio, y el mesero cierra una sola cuenta.

**Demo pública:** [PENDIENTE: https://mesa.ichkin.com, confirmar que esté en producción]

## Aviso: los cobros son reales

La demo funciona en producción y usa el API de Pey. Los cobros CoDi son **reales** y mueven dinero. Usa montos mínimos: un artículo de **$1 o $2** (Pey sugiere pruebas desde $0.01) y paga solo una vez. No hay ambiente de pruebas. Para ver una mesa completa basta un comensal; con dos ves el reparto. [PENDIENTE DE PRUEBA REAL: Jorge confirma cuenta, montos y devoluciones.]

## Qué necesitas

- Una computadora o tableta para el panel del mesero.
- Un celular para el comensal (puede ser el mismo en el que abres el banco).
- **Un celular de 10 dígitos con CoDi activo** en tu banco. Mesa envía ahí la solicitud de pago; no necesitas escanear nada.
- El token del mesero: **[CREDENCIAL DE PRUEBA: la pone Jorge]**

## Paso 1. El mesero abre la mesa

1. Entra a `/panel` de la demo y escribe el token del mesero. Se guarda solo en esa pestaña.
2. Abre una mesa. Escribe su nombre o número y cuántos comensales esperas (por ejemplo 1 o 2). La mesa no se cierra sola hasta que se unan tantos.
3. Agrega artículos con nombre y monto, por ejemplo "Tacos $1.00" y "Nachos $2.00". Puedes corregir o borrar uno mientras nadie haya pagado.
4. El panel muestra el **QR de la mesa** y un botón para copiar el enlace.

## Paso 2. Los comensales se unen

1. Cada comensal escanea el QR (o abre el enlace) en su celular. No instala nada ni crea cuenta.
2. Escribe su nombre y toca "Entrar a la mesa". El panel lo muestra en cuanto entra.

## Paso 3. Reclamar, compartir y propina

1. Toca los platillos que consumió. Si un platillo es de varias personas, cada una lo toca y el monto se divide en partes iguales entre quienes lo reclamaron.
2. Un platillo de toda la mesa se marca con "Para toda la mesa". Lo que nadie reclama también se reparte entre todos.
3. Toca "Revisar mi total". Verás tu consumo, la propina sugerida de 10 % y tu total. La propina se puede cambiar, incluso a $0. El cálculo lo hace el servidor.

## Paso 4. "Listo", solicitud de pago y pago

1. Toca "Listo, generar mi cobro". Tu selección se bloquea.
2. Escribe tu celular de 10 dígitos (sin +52), el que tiene CoDi activo. Mesa lo usa solo para enviarte este cobro y guarda únicamente los últimos 4 dígitos.
3. Mesa crea tu cobro push CoDi con monto fijo y vigencia de 10 minutos. Verás "Abre la app de tu banco y acepta la solicitud de $X" y la cuenta regresiva.
4. Abre la app de tu banco, busca la solicitud de pago CoDi y acéptala.
5. Cuando Pey confirma el pago (por webhook, o por la consulta de respaldo que Mesa hace cada 15 segundos), tu pantalla cambia a "¡Listo, pagaste tu parte!" sin recargar.
6. Si el banco rechaza el número, Mesa muestra "No pudimos enviar la solicitud…" y puedes probar con otro. Si la solicitud vence o falla, toca "Reenviar la solicitud".
7. Si algo cambia en la cuenta antes de pagar (por ejemplo, otra persona reclama un platillo que compartes), tu cobro se cancela y tocas "Listo" otra vez para generar uno nuevo con el monto correcto. También puedes usar "Cancelar mi cobro y editar".

## Paso 5. El cierre y el recibo

1. En el panel, cada comensal aparece con su estado: eligiendo, esperando pago, pagado o vencido. El mesero ve el Total y cuánto se ha pagado y falta.
2. Cuando los pagos confirmados cubren el 100 %, la mesa muestra "Cubierta al 100%". El mesero toca "Cerrar mesa", que solo funciona con la cuenta cubierta. En tu celular verás que la mesa quedó pagada.
3. Toca "Ver mi recibo". Es un recibo **simbólico, no fiscal**. Muestra tu parte y los datos del pago que manda Pey. Si llega la clave de rastreo, con ella puedes consultar el CEP de Banxico. Para guardarlo, imprime y elige "Guardar como PDF".
4. En el panel, una mesa cerrada tiene "Recibo de la mesa".

## Otras acciones del mesero

- **Marcar mesa como pagada:** si el mesero cobró lo que falta de forma tradicional, confirma la acción y la mesa se cierra.
- **Eliminar mesa:** solo funciona en mesas sin pagos reales de Pey. Úsala para limpiar pruebas sin cobros.

## Probar el faltante

1. Con dos comensales, uno toca "Listo" y **no acepta** la solicitud. A los 10 minutos Mesa la marca vencida: "Vencido · falta". Pey no permite cancelar un cobro, así que Mesa lleva ese plazo.
2. El otro comensal puede tocar "Cubrir esta parte", escribir su celular y aceptar un cobro nuevo por ese monto.
3. Si nadie lo cubre, el mesero toca "Cobrar de forma tradicional", elige efectivo o tarjeta y confirma solo cuando ya tenga el dinero.
4. Si el comensal del cobro vencido acepta tarde, Mesa lo concilia o lo marca como pago que requiere reembolso. Ese dinero no cuenta para cerrar la mesa y el reembolso se hace aparte.

## Qué esperar y problemas comunes

- **Token incorrecto:** el panel avisa que no es correcto.
- **No llega la solicitud:** revisa que el celular tenga CoDi activo en tu banco o prueba con otro número. Si pasan 10 minutos, "Reenviar la solicitud".
- **El pago no aparece:** espera unos segundos (hasta 15).
- **Cobro vencido:** "No se te cobró nada. Genera uno nuevo para pagar tu parte."

## Repositorio

Código en https://github.com/notyorch/mesa (público). El caso de Ana, Beto y Carla ($583.00 con propina) está en `npm test`.
<!-- FIN -->

## Verificación

```bash
sed -n '/^<!-- INICIO -->$/,/^<!-- FIN -->$/p' docs/entrega/instrucciones-de-prueba.md | sed '1d;$d' | wc -w
```

Resultado: **984** palabras (límite 1000).

## Notas para Jorge (no se pegan)

- Los textos de botones salen de `app/panel/panel.js` y `app/comensal/comensal.js` en `integracion`. Si David o Bella los cambian, hay que ajustar este archivo.
- Confirma en producción que `PEY_MEDIO` esté vacío o en `push_notification` (push CoDi). Con `link` Pey puede sumar comisión al pagador; con `qr` el comensal no puede escanear su propia pantalla. Confirma también que el webhook `codi.pn.payment_received` esté registrado en el portal de Pey.
- Lo marcado `[PENDIENTE DE PRUEBA REAL]` y el recibo en PDF dependen de una prueba con dinero real; revisa que "Ver mi recibo" funcione en el celular que use el Jurado.
- Quitar `SEMBRAR_PRUEBA` en producción (`0`) para que la mesa `demo` no aparezca.
