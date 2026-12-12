# Instrucciones de prueba (Portal, máximo 1000 palabras)

Se pega solo el texto entre `INICIO` y `FIN` (reglamento 10.1). Describe las pantallas que existen en `app/panel/` y `app/comensal/`.

**Pendientes para Jorge antes de pegar:**
- `[PENDIENTE: https://mesa.ichkin.com, confirmar que esté en producción]`: URL de la demo.
- `[CREDENCIAL DE PRUEBA: la pone Jorge]`: el token del panel (`PANEL_TOKEN`). Nadie más lo inventa ni lo escribe en el repo.
- `[PENDIENTE DE PRUEBA REAL]`: se quita cuando #21 confirme un cobro real de punta a punta.
- Verificar al cierre que la demo y el video funcionen (reglamento 10.3).

<!-- INICIO -->
# Cómo probar Mesa

Mesa es una web para pagar entre todos en una comida en grupo. Cada comensal paga su parte con un cobro CoDi propio, y el mesero cierra una sola cuenta.

**Demo pública:** [PENDIENTE: https://mesa.ichkin.com, confirmar que esté en producción]

## Aviso: los cobros son reales

La demo funciona en producción y usa el API de Pey. Los cobros CoDi son **reales** y mueven dinero. Usa montos mínimos: un artículo de **$1 o $2** (Pey sugiere pruebas desde $0.01) y paga solo una vez. Para ver una mesa completa necesitas dos comensales (dos navegadores o celulares) y una app de banco con CoDi. [PENDIENTE DE PRUEBA REAL: Jorge confirma cuenta, montos y devoluciones.]

## Qué necesitas

- Una computadora o tableta para el panel del mesero.
- Un dispositivo por comensal. El QR del cobro se escanea con la app del banco desde **otro celular**.
- Una app de banco con CoDi.
- El token del mesero: **[CREDENCIAL DE PRUEBA: la pone Jorge]**

## Paso 1. El mesero abre la mesa

1. Entra a `/panel` de la demo y escribe el token del mesero. Se guarda solo en esa pestaña.
2. Elige abrir una mesa. Escribe su nombre o número y cuántos comensales esperas (por ejemplo 2). La mesa no se cierra sola hasta que se unan tantos.
3. Agrega los artículos con nombre y monto, por ejemplo "Tacos $1.00" y "Nachos $2.00". Puedes corregir o borrar uno mientras nadie haya pagado.
4. El panel muestra el **QR de la mesa** y un botón para copiar el enlace.

## Paso 2. Los comensales se unen

1. Cada comensal escanea el QR (o abre el enlace) en su celular. No instala nada ni crea cuenta.
2. Escribe su nombre y toca "Entrar a la mesa". El panel lo muestra en cuanto entra.

## Paso 3. Reclamar, compartir y propina

1. Toca los platillos que consumió. Si un platillo es de varias personas, cada una lo toca y el monto se divide en partes iguales entre quienes lo reclamaron.
2. Un platillo de toda la mesa se marca con "Para toda la mesa": se reparte entre todos. Lo que nadie reclama también se reparte entre todos.
3. Toca "Revisar mi total". Verás tu consumo, la propina sugerida de 10 % y tu total. La propina se puede cambiar, incluso a $0. El cálculo lo hace el servidor.

## Paso 4. "Listo" y pago

1. Toca "Listo, generar mi cobro". Tu selección se bloquea y Mesa genera tu cobro CoDi con monto fijo y vigencia de 10 minutos. Aparece la cuenta regresiva.
2. Escanea el QR de tu cobro con la app de tu banco, desde otro celular, y paga con CoDi.
3. Cuando Pey confirma el pago (webhook), tu pantalla cambia a "¡Listo, pagaste tu parte!" sin recargar.
4. Si algo cambia en la cuenta antes de pagar (por ejemplo, otra persona reclama un platillo que compartes), tu cobro se cancela y se te pide tocar "Listo" otra vez para generar uno nuevo con el monto correcto. Puedes hacerlo tú mismo con "Cancelar mi cobro y editar".

## Paso 5. El cierre

En el panel, cada comensal aparece con su estado: eligiendo, esperando pago, pagado o vencido. Se ve también cuánto se ha pagado y cuánto falta. Cuando todos pagaron, la mesa muestra "Cubierta al 100%" y se cierra. También puedes tocar "Cerrar mesa", que solo funciona si la cuenta está cubierta.

## Probar el faltante

1. Con dos comensales, uno toca "Listo" y **no paga**. A los 10 minutos su cobro vence y aparece como faltante: "Vencido · falta".
2. Otro comensal ve el aviso y puede tocar "Cubrir esta parte", que genera un cobro CoDi nuevo por ese monto. Cuando se paga, el faltante queda cubierto.
3. Si nadie lo cubre, en el panel el mesero toca "Cobrar de forma tradicional", elige efectivo o tarjeta y confirma solo cuando ya tenga el dinero. La mesa cierra al registrarlo.
4. Si el comensal de un cobro vencido paga tarde, Mesa lo concilia o lo marca como pago que requiere reembolso. Ese dinero no cuenta para cerrar la mesa, y el reembolso se hace aparte.

## Qué esperar y problemas comunes

- **Token incorrecto:** el panel avisa que no es correcto. Revísalo.
- **Cobro vencido:** "No se te cobró nada. Genera uno nuevo para pagar tu parte."
- **El pago no aparece:** espera unos segundos. Mesa depende del aviso de Pey.

## Repositorio

Código en https://github.com/notyorch/mesa (público). El caso de Ana, Beto y Carla ($583.00 con propina) está en `npm test`.
<!-- FIN -->

## Verificación

```bash
sed -n '/<!-- INICIO -->/,/<!-- FIN -->/p' docs/entrega/instrucciones-de-prueba.md | sed '1d;$d' | wc -w
```

Resultado: **849** palabras (límite 1000).

## Notas para Jorge (no se pegan)

- Los textos de botones salen de `app/panel/panel.js` y `app/comensal/comensal.js` en `integracion`. Si David o Bella los cambian, hay que ajustar este archivo.
- Confirma en la demo real que el QR del cobro aparezca en pantalla (con Pey el cobro trae `qrString` y no enlace; el botón "Pagar con mi banco" solo sale si hay enlace).
- Quitar `SEMBRAR_PRUEBA` en producción (`0`) para que la mesa `demo` no aparezca.
