// Reloj de expiración (R7, #10). Pey no avisa cuando un cobro vence (docs/pey.md §5), así que Mesa lleva su plazo:
// `servicio.expirarVencidos()` pasa a `expirado` todo cobro pendiente con `expira_en` vencido y avisa a los clientes.
// Se ejecuta al arrancar (recupera los vencidos mientras el servidor estuvo apagado) y luego cada `cadaMs`.
// Un pago tardío sigue entrando por el webhook: `registrarPago` lo concilia o lo marca `requiereReembolso`.

import type { Servicio } from "../api/servicio.ts";

export function iniciarRelojExpiracion(servicio: Pick<Servicio, "expirarVencidos">, cadaMs = 30_000): { detener: () => void; tick: () => number } {
  const tick = () => {
    try {
      const n = servicio.expirarVencidos();
      if (n > 0) console.log(`Reloj de expiración: ${n} cobro(s) vencido(s).`);
      return n;
    } catch (e) {
      console.error("Reloj de expiración falló:", e instanceof Error ? e.message : e);
      return 0;
    }
  };
  tick();
  const t = setInterval(tick, cadaMs);
  t.unref();
  return { detener: () => clearInterval(t), tick };
}
