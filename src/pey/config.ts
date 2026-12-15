// Selección del procesador de cobros según el entorno.

import type { FastifyInstance } from "fastify";
import type { PuertoCobros } from "../api/puertos.ts";
import type { Servicio } from "../api/servicio.ts";
import { ALIAS_OBSOLETO_PUSH, crearPuertoPey, leerMedioPey, normalizarUrlPublica } from "./cliente.ts";
import { crearPuertoDoble, rutaPagoDoble } from "./doble.ts";
import { rutaWebhookPey } from "./webhook.ts";
import type { ClientePey } from "./cliente.ts";
import { leerConsultaCadaSeg } from "./conciliacion.ts";

export type Entorno = Record<string, string | undefined>;

/** `real` por omisión. El doble es un error de arranque con NODE_ENV=production o con credenciales de Pey definidas. */
export function resolverModoPey(env: Entorno): "real" | "doble" {
  const modo = env.PEY_MODO || "real";
  if (modo !== "real" && modo !== "doble") throw new Error(`PEY_MODO inválido: "${modo}". Usa "real" o "doble".`);
  if (modo !== "real" && env.NODE_ENV === "production") {
    throw new Error("PEY_MODO debe ser real en producción: el doble simula cobros y no cumple el reglamento del hackatón.");
  }
  if (modo === "doble" && (env.PEY_API_KEY || env.PEY_WEBHOOK_SECRET)) {
    throw new Error("PEY_MODO=doble con PEY_API_KEY o PEY_WEBHOOK_SECRET definidos: un doble con credenciales reales es un error de despliegue. Quita las credenciales o usa PEY_MODO=real.");
  }
  return modo;
}

export type ConfigPey = {
  modo: "real" | "doble";
  medio: "push_notification" | "link" | "qr";
  puerto: PuertoCobros;
  extensiones: ((app: FastifyInstance, servicio: Servicio) => void | Promise<void>)[];
  advertencias: string[];
  /** Conciliación por consulta (solo modo real). `cadaSeg` 0 = apagada. */
  conciliacion: { cliente: ClientePey; cadaSeg: number } | null;
};

export function configurarPey(env: Entorno, opciones: { buscarPorPeyId?: (peyId: string) => string | null } = {}): ConfigPey {
  const modo = resolverModoPey(env);
  const advertencias: string[] = [];
  if ((env.PEY_MEDIO ?? "").trim().toLowerCase() === ALIAS_OBSOLETO_PUSH) advertencias.push('PEY_MEDIO=pn está obsoleto: se usa como "push_notification". Cambia el valor en tu .env.');
  const secreto = env.PEY_WEBHOOK_SECRET;
  const webhook = rutaWebhookPey({ secreto, buscarPorPeyId: opciones.buscarPorPeyId });
  if (!secreto) advertencias.push("PEY_WEBHOOK_SECRET no está definido: POST /webhooks/pey responderá 503.");
  if (modo === "doble") {
    advertencias.push("PEY_MODO=doble: los cobros son SIMULADOS. No uses esto en la demo ni en producción.");
    const puerto = crearPuertoDoble(undefined, leerMedioPey(env.PEY_MEDIO));
    return { modo, medio: leerMedioPey(env.PEY_MEDIO), puerto, extensiones: [webhook, rutaPagoDoble(puerto)], advertencias, conciliacion: null };
  }
  if (!env.PEY_API_KEY) advertencias.push("PEY_API_KEY no está definido: crear cobros fallará (502 al comensal).");
  const medio = leerMedioPey(env.PEY_MEDIO);
  // `push_notification` no necesita MESA_URL_PUBLICA: no hay URLs de retorno.
  if (medio === "link") {
    advertencias.push("PEY_MEDIO=link: Pey puede sumarle una comisión al pagador en el enlace (en una prueba, un cobro de $0.05 mostró $2.55). Para cobrar el monto exacto usa PEY_MEDIO=push_notification.");
    // No tumba el arranque: sin URL pública válida solo falla crear cobros (502 con mensaje claro).
    if (!env.MESA_URL_PUBLICA?.trim()) advertencias.push("MESA_URL_PUBLICA no está definido: con PEY_MEDIO=link crear un cobro fallará (502). Pon la URL https pública de Mesa.");
    else if (!normalizarUrlPublica(env.MESA_URL_PUBLICA)) advertencias.push("MESA_URL_PUBLICA debe ser una URL https sin parámetros: crear un cobro por link fallará (502).");
  }
  const puerto = crearPuertoPey({ apiKey: env.PEY_API_KEY, baseUrl: env.PEY_BASE_URL || undefined, medio, urlPublica: env.MESA_URL_PUBLICA });
  const cadaSeg = leerConsultaCadaSeg(env.PEY_CONSULTA_CADA_SEG);
  if (cadaSeg === 0) advertencias.push("PEY_CONSULTA_CADA_SEG=0: la conciliación por consulta está apagada; solo el webhook registra pagos.");
  return { modo, medio, puerto, extensiones: [webhook], advertencias, conciliacion: env.PEY_API_KEY && cadaSeg > 0 ? { cliente: puerto.cliente, cadaSeg } : null };
}
