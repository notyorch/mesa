// Revisión de secretos al arrancar (docs/seguridad.md §2). En producción (NODE_ENV=production) un secreto ausente o débil impide arrancar;
// fuera de producción solo avisa. Nunca devuelve ni imprime el valor de un secreto.
const MIN_TOKEN = 24;
const DEBILES = new Set(["token", "password", "secret", "changeme", "cambiame", "admin", "mesa", "panel", "restaurante", "123456", "token-mesero", "token-restaurante"]);

export type RevisionArranque = { errores: string[]; avisos: string[] };

function debil(v: string): string | null {
  if (v.length < MIN_TOKEN) return `tiene menos de ${MIN_TOKEN} caracteres`;
  if (DEBILES.has(v.toLowerCase()) || /^(.)\1+$/.test(v)) return "es un valor típico o repetido";
  if (new Set(v).size < 8) return "tiene muy poca variedad de caracteres";
  return null;
}

export function revisarSecretos(env: Record<string, string | undefined>): RevisionArranque {
  const produccion = env.NODE_ENV === "production";
  const errores: string[] = [];
  const avisos: string[] = [];
  const grave = (m: string) => (produccion ? errores : avisos).push(m);
  for (const nombre of ["PANEL_TOKEN", "RESTAURANTE_TOKEN"] as const) {
    const v = env[nombre];
    if (!v) { grave(`${nombre} no está definido.`); continue; }
    const m = debil(v);
    if (m) grave(`${nombre} ${m}. Genera uno con: openssl rand -base64 32`);
  }
  if (env.PANEL_TOKEN && env.PANEL_TOKEN === env.RESTAURANTE_TOKEN) grave("PANEL_TOKEN y RESTAURANTE_TOKEN son iguales: deben ser distintos.");
  if (produccion) {
    if (!env.PEY_WEBHOOK_SECRET) avisos.push("PEY_WEBHOOK_SECRET no está definido: POST /webhooks/pey responde 503 y los pagos solo se registran por conciliación.");
    if (!env.MESA_LLAVE_MAESTRA) avisos.push("MESA_LLAVE_MAESTRA no está definida: el panel no podrá guardar secretos del POS.");
    if (!env.TRUST_PROXY) avisos.push("TRUST_PROXY no está definido: detrás de un proxy TLS todas las IP se verán como la del proxy y los límites por IP se compartirán. Pon TRUST_PROXY=1.");
    if (env.SEMBRAR_PRUEBA === "1") grave("SEMBRAR_PRUEBA=1: no cargues la mesa de prueba en producción.");
  }
  return { errores, avisos };
}
