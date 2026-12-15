// Límites de uso en memoria (docs/seguridad.md §5): tope por IP a /api y /webhooks, y bloqueo de IP tras varios tokens equivocados.
// shortcut: los contadores viven en un proceso; con varias instancias hay que moverlos a un almacén compartido o al proxy.
import type { FastifyInstance } from "fastify";
import { ErrorApi } from "../api/errores.ts";

/** Ventana fija por clave. */
export class Ventana {
  #cuentas = new Map<string, { desde: number; n: number }>();
  readonly ventanaMs: number;
  readonly ahora: () => number;
  constructor(ventanaMs: number, ahora: () => number) {
    this.ventanaMs = ventanaMs;
    this.ahora = ahora;
  }
  /** Suma uno y devuelve el total dentro de la ventana. */
  golpe(clave: string): number {
    const t = this.ahora();
    if (this.#cuentas.size > 10_000) for (const [k, v] of this.#cuentas) if (t - v.desde >= this.ventanaMs) this.#cuentas.delete(k);
    const c = this.#cuentas.get(clave);
    if (!c || t - c.desde >= this.ventanaMs) { this.#cuentas.set(clave, { desde: t, n: 1 }); return 1; }
    return ++c.n;
  }
  cuenta(clave: string): number {
    const c = this.#cuentas.get(clave);
    return c && this.ahora() - c.desde < this.ventanaMs ? c.n : 0;
  }
}

export type OpcionesLimites = {
  /** Peticiones por minuto y por IP a /api y /webhooks (los archivos estáticos no cuentan). 1200 por omisión. */
  apiPorMinuto?: number;
  /** Respuestas 401 por IP en 5 minutos antes de bloquear a esa IP las peticiones con credenciales. 10 por omisión. */
  maxFallosAuth?: number;
  ahora: () => number;
};

const CABECERAS_CREDENCIAL = ["x-panel-token", "x-restaurante-token", "authorization", "pos-firma", "webhook-signature"] as const;
const protegida = (url: string) => url.startsWith("/api/") || url.startsWith("/webhooks/");

export function registrarLimites(app: FastifyInstance, o: OpcionesLimites): void {
  const api = new Ventana(60_000, o.ahora);
  const fallos = new Ventana(5 * 60_000, o.ahora);
  const maxApi = o.apiPorMinuto ?? 1200;
  const maxFallos = o.maxFallosAuth ?? 10;

  app.addHook("onRequest", async (req, res) => {
    if (!protegida(req.url)) return;
    if (api.golpe(req.ip) > maxApi) {
      res.header("Retry-After", "60");
      throw new ErrorApi(429, "demasiadas_peticiones", "Demasiadas peticiones. Espera un minuto e intenta de nuevo.");
    }
    // Con la IP ya bloqueada ni se compara el token: la fuerza bruta no recibe ni siquiera la respuesta 401.
    if (fallos.cuenta(req.ip) >= maxFallos && CABECERAS_CREDENCIAL.some((h) => req.headers[h] !== undefined)) {
      res.header("Retry-After", "300");
      throw new ErrorApi(429, "demasiados_intentos", "Demasiados intentos con credenciales incorrectas. Espera unos minutos.");
    }
  });
  app.addHook("onSend", async (req, res, carga) => {
    if (res.statusCode === 401 && protegida(req.url)) fallos.golpe(req.ip);
    return carga;
  });
}
