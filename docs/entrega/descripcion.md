# Descripción del proyecto (Portal, máximo 500 palabras)

Se pega solo el texto entre las marcas `INICIO` y `FIN`. Cumple reglamento 10.1 ("el problema o la idea, qué hace y, de forma explícita, cómo usa el API de pey"). Lo describe `src/pey/` y `docs/pey.md`.

**Antes de pegar (Jorge):** la frase marcada `[PENDIENTE DE PRUEBA REAL]` solo se puede dejar como hecho cuando exista la prueba con dinero real (#21). Quita los corchetes o borra la frase según el resultado.

<!-- INICIO -->
**Mesa: una cuenta, y cada quien paga lo suyo.**

**El problema.** En una comida en grupo la cuenta se complica: se pasan varias tarjetas, alguien paga todo y luego le reembolsan, o el mesero tarda en dividir y cobrar.

**Qué hace Mesa.** El mesero abre una mesa en su panel, captura la cuenta y muestra un QR. Cada comensal lo escanea, sin instalar app ni crear cuenta, y toca lo que consumió. Un platillo puede ser de varias personas o de toda la mesa; lo no reclamado se reparte en partes iguales. Cada quien ve su total, con propina sugerida de 10 % editable, y toca "Listo": ahí se genera su cobro. El mesero ve quién pagó y cuánto falta.

**Cómo usa el API de Pey.**

1. **Un Mensaje de Cobro CoDi por comensal.** Al tocar "Listo", el servidor llama a `POST /codi/qr` con el monto fijo de esa persona (consumo más propina) y muestra el `qrString` como QR para pagar desde el banco.
2. **Expiración de 10 minutos.** Cada cobro se crea con `expiration` de 600 segundos. Pey no tiene endpoint para cancelar, así que Mesa lleva el mismo plazo y marca el cobro vencido.
3. **Metadata.** Cada cobro lleva los identificadores de Mesa (cobro, mesa, comensal) para ligar el webhook con su persona.
4. **Webhook de estatus.** Mesa recibe `codi.qr.payment_received` en `POST /webhooks/pey`. Verifica la firma de Standard Webhooks (HMAC-SHA256 sobre el cuerpo crudo, tolerancia de 5 minutos) y responde 401 si no cuadra. Cada `webhook-id` se procesa una sola vez, así que un reenvío no cuenta dos veces.
5. **Reacción al resultado.** Con webhook válido, Mesa marca el cobro como pagado y avisa en tiempo real. Cuando los pagos confirmados cubren el 100 % de cuenta y propinas, cierra la mesa. Un pago tardío se concilia o se marca para reembolso, y no cuenta para el cierre.

**Si alguien no paga.** Un cobro sin pagar a los 10 minutos es un faltante. Otro comensal puede cubrirlo con un toque, con un nuevo cobro CoDi por el mismo monto. Si nadie lo cubre, el mesero cobra solo ese faltante en efectivo o con tarjeta.

**Alcance.** Mesa no es un punto de venta. Usa el API real de Pey, sin SDK; el modo simulado es solo para desarrollo. [PENDIENTE DE PRUEBA REAL: cobro de una mesa con dinero real y montos mínimos, #21.]
<!-- FIN -->

## Verificación

Conteo del texto pegable (entre las marcas), con `wc -w`:

```bash
sed -n '/<!-- INICIO -->/,/<!-- FIN -->/p' docs/entrega/descripcion.md | sed '1d;$d' | wc -w
```

Resultado: **491** palabras (límite 500).

## Revisión contra los criterios (uso de CoDi y API, 30 %)

- Genera un Mensaje de Cobro CoDi real (`POST /codi/qr`), uno por comensal, con monto fijo: `src/pey/cliente.ts`.
- Reacciona al resultado con un webhook firmado, sin duplicados, que cierra la mesa: `src/pey/webhook.ts`.
- Dice qué no existe en Pey (cancelar) y cómo lo resuelve Mesa. No afirma que CoDi cueste menos que la tarjeta, ni "nadie adelanta", ni "sin reembolsos" (#11 abierta).
- Lo que depende de dinero real queda marcado como pendiente.
