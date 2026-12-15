// Solo pruebas. Desde #55 las rutas de un comensal exigen `X-Comensal-Token`; las pruebas viejas hablan "como el navegador del comensal", así que
// este envoltorio recuerda el token que devuelve cada `POST …/comensales` y lo manda solo en las peticiones de ESE comensal
// (`…/comensales/<id>/…` o `comensalId` en el cuerpo). Las pruebas de seguridad (src/seguridad/) usan `crearApp` de ../app.ts, sin envoltorio.
import { crearApp as crearAppBase, type OpcionesApp } from "./app.ts";
import type { DatabaseSync } from "node:sqlite";

export type { OpcionesApp };

export function crearApp(db: DatabaseSync, opciones: OpcionesApp = {}) {
  const app = crearAppBase(db, opciones);
  const tokens = new Map<string, string>();
  const original = app.inject.bind(app) as (o: unknown) => Promise<{ body: string; statusCode: number; json: () => unknown }>;
  (app as unknown as { inject: unknown }).inject = async (o: unknown) => {
    if (o === null || typeof o !== "object") return original(o);
    const op = o as { method?: string; url?: string; payload?: unknown; headers?: Record<string, string> };
    const url = op.url ?? "";
    const enUrl = /\/comensales\/([^/?]+)/.exec(url)?.[1];
    const enCuerpo = op.payload !== null && typeof op.payload === "object" ? (op.payload as { comensalId?: unknown }).comensalId : undefined;
    const id = enUrl ?? (typeof enCuerpo === "string" ? enCuerpo : undefined);
    const token = id ? tokens.get(id) : undefined;
    const r = await original(token && !op.headers?.["x-comensal-token"] ? { ...op, headers: { ...op.headers, "x-comensal-token": token } } : op);
    if (op.method === "POST" && /\/comensales$/.test(url.split("?")[0]!) && r.statusCode === 201) {
      const j = r.json() as { comensal: { id: string }; token: string };
      tokens.set(j.comensal.id, j.token);
    }
    return r;
  };
  return app;
}
