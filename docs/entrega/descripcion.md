# Descripción del proyecto (Portal, máximo 500 palabras)

Se pega solo el texto entre las marcas `INICIO` y `FIN`. Cumple reglamento 10.1 ("el problema o la idea, qué hace y, de forma explícita, cómo usa el API de pey"). Lo describe `src/pey/` y `docs/pey.md` (flujo push CoDi, el medio por omisión).

**Antes de pegar (Jorge):** la frase marcada `[PENDIENTE DE PRUEBA REAL]` solo se puede dejar como hecho cuando exista la prueba con dinero real (#21). Quita los corchetes o borra la frase según el resultado.

<!-- INICIO -->
**Mesa: una cuenta, y cada quien paga lo suyo.**

**El problema.** En una comida en grupo se pasan varias tarjetas, alguien paga todo y luego le reembolsan, o el mesero tarda en dividir y cobrar.

**Qué hace Mesa.** El mesero abre una mesa, captura la cuenta y muestra un QR. Cada comensal lo escanea, sin app ni cuenta, y toca lo que consumió (solo, compartido o de toda la mesa). Ve su total con propina de 10 % editable y toca "Listo". El mesero ve quién pagó y cuánto falta.

**Cómo usa el API de Pey.**

1. **Un cobro push CoDi por comensal.** Al tocar "Listo", el comensal escribe su celular de 10 dígitos. El servidor llama a `POST /codi/pn` con el monto fijo de esa persona (consumo más propina), el celular, `expiration` de 600 segundos y metadata de Mesa. Pey responde con `transactionId` y al comensal le llega una solicitud de pago CoDi en la app de su banco, donde la acepta.
2. **Webhook de estatus.** Mesa recibe `codi.pn.payment_received` en `POST /webhooks/pey`. Verifica la firma de Standard Webhooks (HMAC-SHA256, tolerancia de 5 minutos) y responde 401 si no cuadra. El pago se registra con la llave `tx:<transactionId>`: un reenvío no cuenta dos veces.
3. **Respaldo por consulta.** Cada 15 segundos Mesa consulta `GET /transaction/{id}` de los cobros pendientes y, si está `PAID`, aplica el pago con la misma llave.
4. **Reacción al resultado.** Mesa marca el cobro como pagado. Cuando los pagos confirmados cubren el 100 % de cuenta y propinas, cierra la mesa. El comensal recibe un recibo simbólico, no fiscal, que puede guardar en PDF, con la clave de rastreo (CEP de Banxico) si Pey la envía.

**Si alguien no paga.** Pey no ofrece cancelar un cobro, así que Mesa lleva su propio plazo de 10 minutos y lo marca vencido. Otro comensal puede cubrirlo con un cobro nuevo; si nadie, el mesero lo cobra en efectivo o con tarjeta. Un pago tardío no cuenta para el cierre.

**Privacidad.** El celular completo solo viaja a Pey; en la base se guardan los últimos 4 dígitos.

**Enlace de pago.** El enlace de Pey (`POST /payment-link/create`) existe como opción, no por omisión: en una prueba sumó comisión al pagador ($0.05 apareció como $2.55).

**Alcance.** Mesa no es un punto de venta. Usa el API real de Pey, sin SDK; el modo simulado es solo para desarrollo. [PENDIENTE DE PRUEBA REAL: cobro de una mesa con dinero real y montos mínimos, #21.]
<!-- FIN -->

## Verificación

Conteo del texto pegable (entre las marcas), con `wc -w`:

```bash
sed -n '/^<!-- INICIO -->$/,/^<!-- FIN -->$/p' docs/entrega/descripcion.md | sed '1d;$d' | wc -w
```

Resultado: **412** palabras (límite 500).

## Revisión contra los criterios (uso de CoDi y API, 30 %)

- Genera un Mensaje de Cobro CoDi real (push, `POST /codi/pn`), uno por comensal, con monto fijo: `src/pey/cliente.ts`.
- Reacciona al resultado con el webhook firmado `codi.pn.payment_received` (`src/pey/webhook.ts`) y, de respaldo, con `GET /transaction/{id}` cada 15 s (`src/pey/conciliacion.ts`); ambos usan la llave `tx:<transactionId>` y no duplican. El pago cierra la mesa.
- Los medios QR (`/codi/qr`) y enlace de pago existen en el código, pero el texto describe el push porque es el de omisión. El enlace se menciona con su comisión observada.
- Dice qué no existe en Pey (cancelar) y cómo lo resuelve Mesa. No afirma que CoDi cueste menos que la tarjeta, ni "nadie adelanta", ni "sin reembolsos" (#11 abierta).
- Lo que depende de dinero real queda marcado como pendiente.
