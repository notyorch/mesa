// Cabeceras de seguridad de cada respuesta (docs/seguridad.md §4). Hook propio: Mesa no necesita @fastify/helmet para esto.
// Las apps no usan scripts en línea ni `eval`, así que `script-src 'self'` basta. `style-src` lleva 'unsafe-inline' porque las apps ponen
// `style="width:NN%"` en las barras y la vista previa de Personalización escribe un <style>. La vista previa es un iframe del MISMO origen:
// `diseno/bundle.css` importa las tipografías de la marca de Mesa desde Google Fonts: solo esos dos hosts (hoja de estilos y archivos de fuente) se permiten.
// shortcut: cuando las tipografías de Mesa se sirvan desde /marca/fuentes, quitar los dos hosts de style-src y font-src.
// La vista previa es un iframe del MISMO origen:
// por eso `frame-ancestors 'self'` y `X-Frame-Options: SAMEORIGIN`, no DENY.
import type { FastifyInstance } from "fastify";

export const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "img-src 'self' data:",
  "font-src 'self' https://fonts.gstatic.com",
  "connect-src 'self'",
  "manifest-src 'self'",
  "worker-src 'self'",
  "frame-src 'self'",
  "frame-ancestors 'self'",
  "base-uri 'none'",
  "form-action 'self'",
  "object-src 'none'",
].join("; ");

export type OpcionesCabeceras = {
  /** HSTS. `true` o un número de segundos lo manda siempre; `false` nunca; sin valor, solo en peticiones https (directas o por proxy de confianza). */
  hsts?: boolean | number;
};

const HSTS_POR_OMISION_SEG = 15_552_000; // 180 días: se sube a 1 año cuando el despliegue ya está estable.

export function registrarCabeceras(app: FastifyInstance, o: OpcionesCabeceras = {}): void {
  app.addHook("onSend", async (req, res, carga) => {
    const poner = (k: string, v: string) => { if (!res.hasHeader(k)) res.header(k, v); }; // lo que una ruta fijó antes (p. ej. el CSP del logo) manda
    poner("Content-Security-Policy", CSP);
    poner("X-Content-Type-Options", "nosniff");
    poner("X-Frame-Options", "SAMEORIGIN");
    poner("Referrer-Policy", "no-referrer"); // la URL de la mesa (/m/<id>) es una credencial: no sale en Referer
    poner("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()");
    poner("Cross-Origin-Opener-Policy", "same-origin");
    poner("Cross-Origin-Resource-Policy", "same-origin");
    if (req.url.startsWith("/api/") || req.url.startsWith("/webhooks/")) poner("Cache-Control", "no-store");
    if (o.hsts !== false && (o.hsts !== undefined || req.protocol === "https")) poner("Strict-Transport-Security", `max-age=${typeof o.hsts === "number" ? o.hsts : HSTS_POR_OMISION_SEG}`);
    return carga;
  });
}
