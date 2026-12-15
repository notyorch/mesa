// Solo pruebas (#55): lo mismo que pruebas-comensal.ts, para las pruebas que hablan con el servidor por `fetch`.
// `cabecera(ruta, cuerpo)` da el `X-Comensal-Token` que toca; `recordar(metodo, ruta, json)` guarda el que devuelve `POST …/comensales`.
export function rastrearSecretos() {
  const tokens = new Map<string, string>();
  return {
    cabecera(ruta: string, cuerpo?: unknown): Record<string, string> {
      const id = /\/comensales\/([^/?]+)/.exec(ruta)?.[1] ?? (cuerpo !== null && typeof cuerpo === "object" ? (cuerpo as { comensalId?: string }).comensalId : undefined);
      const t = id ? tokens.get(id) : undefined;
      return t ? { "x-comensal-token": t } : {};
    },
    recordar(metodo: string, ruta: string, json: unknown): void {
      const j = json as { comensal?: { id?: string }; token?: string } | null;
      if (metodo === "POST" && /\/comensales$/.test(ruta.split("?")[0]!) && j?.comensal?.id && j.token) tokens.set(j.comensal.id, j.token);
    },
  };
}
