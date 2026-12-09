# Cobro

La pantalla de pago del comensal: el monto fijo de su cobro CoDi, cómo pagarlo y la cuenta regresiva; después, el resultado (confirmando, pagado, vencido o rechazado).

**Partes**
- Monto en `movil-monto-grande` con "MXN".
- Cuenta regresiva (`m-cuenta`, `role="timer"`): tiempo en `m:ss` y una barra que se vacía. En los últimos 2 minutos cambia a `faltante`, con icono de alerta y "Quedan menos de 2 minutos". Usa `Mesa.cuentaRegresiva()` con el instante de vencimiento **que devuelva el backend**.
- Acciones: "Pagar con mi banco" (primaria: abre el enlace de pago), "Copiar enlace de pago" y "Mostrar QR para otro celular". Un QR no se puede escanear con el mismo celular que lo muestra; por eso va en segundo plano.
- QR siempre negro sobre blanco (`qr-tinta` / `qr-fondo`) en ambos temas, con 16px de margen y 200px o más.

**Estados**
| Estado | Cuándo | Rol ARIA |
|---|---|---|
| Esperando pago | Se generó el cobro | `timer` (el `aria-label` cambia una vez por minuto) |
| Menos de 2 minutos | Resta ≤ 2:00 | igual |
| Confirmando | El comensal volvió de su banco y aún no llega el webhook | `status` |
| Pagado | Llegó el webhook de pago recibido. Es el único momento de fiesta: fondo `limon`, formas `mango` y `rosa`, el icono entra con rebote | `status` |
| Vencido | Pasó el plazo sin pago (R7) | `alert` |
| Rechazado | El banco rechazó el pago | `alert` |

**Qué pone quien lo usa:** monto en centavos, instante de vencimiento, enlace y datos del QR que devuelva el API, y el estado que llegue por el webhook (vía backend).

**Pendiente:** qué canales devuelve el API de Pey y si la notificación push exige el número de celular; si un cobro se puede cancelar o expirar y en cuánto tiempo (la ventana de 10 minutos es propuesta). El QR de esta vista es una maqueta (`Mesa.maquetaQR`) y no se puede escanear.
