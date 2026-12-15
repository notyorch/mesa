// Doble de Pey: SIMULA el cobro. Solo para desarrollo y pruebas (PEY_MODO=doble). No es una integración
// y no debe usarse en la demo; en producción el servidor se niega a arrancar con él (ver config.ts).

import type { FastifyInstance } from "fastify";
import { randomBytes } from "node:crypto";
import type { PeticionCobro, PuertoCobros } from "../api/puertos.ts";
import type { Servicio } from "../api/servicio.ts";

export type PuertoDoble = PuertoCobros & {
  /** Cobros que Mesa pidió, por `cobroId`. */
  creados: Map<string, PeticionCobro & { peyId: string }>;
  cancelados: string[];
};

export function crearPuertoDoble(log: (m: string) => void = (m) => console.warn(m), medio: "push_notification" | "link" | "qr" = "qr"): PuertoDoble {
  const creados: PuertoDoble["creados"] = new Map();
  const cancelados: string[] = [];
  return {
    requiereCelular: medio === "push_notification",
    creados,
    cancelados,
    async crearCobro(p) {
      const peyId = `DOBLE${randomBytes(4).toString("hex").toUpperCase()}`;
      const { celular: _celular, ...sinCelular } = p; // el doble tampoco conserva el número completo
      creados.set(p.cobroId, { ...sinCelular, peyId });
      log(`[PEY DOBLE] SIMULADO: cobro ${p.cobroId} por ${p.montoCentavos} centavos. No se llamó a Pey; no hay dinero real.`);
      if (medio === "push_notification") return { peyId, enlace: null, qr: null, medio, codiId: "00000000000000000000" };
      if (medio === "link") return { peyId, enlace: `https://pey-doble.invalid/pagar/${peyId}`, qr: null };
      return { peyId, enlace: null, qr: `DOBLE-NO-ES-UN-QR-REAL:${peyId}` };
    },
    async cancelarCobro(p) {
      cancelados.push(p.cobroId);
      log(`[PEY DOBLE] SIMULADO: cobro ${p.cobroId} cancelado localmente.`);
    },
  };
}

/** Solo con el doble: `POST /dev/pey/pagar/:cobroId` simula el webhook de pago (sin firma, por eso nunca en producción). */
export function rutaPagoDoble(puerto: PuertoDoble) {
  return (app: FastifyInstance, servicio: Servicio) => {
    app.post("/dev/pey/pagar/:cobroId", async (req, res) => {
      const { cobroId } = req.params as { cobroId: string };
      const c = puerto.creados.get(cobroId);
      if (!c) return res.code(404).send({ error: "El doble no conoce este cobro.", codigo: "no_encontrado" });
      console.warn(`[PEY DOBLE] SIMULADO: pago del cobro ${cobroId}.`);
      return servicio.registrarPago(cobroId, `doble_${randomBytes(6).toString("hex")}`, { montoCentavos: c.montoCentavos });
    });
  };
}
