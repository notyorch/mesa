// Rangos de fechas del panel del restaurante. Un día de calendario es el de la Ciudad de México y Yucatán (UTC-6 todo el año desde 2022).
const OFFSET_MS = -6 * 3_600_000;
const DIA_MS = 86_400_000;
export const MAX_DIAS = 366;

export type Rango = { desdeMs: number; hastaMs: number }; // [desde, hasta)

export class ErrorRango extends Error {}

const SOLO_FECHA = /^\d{4}-\d{2}-\d{2}$/;

/** `2026-12-15` → inicio de ese día (o, si `fin`, el inicio del siguiente). Con hora debe traer zona (`Z` o `-06:00`); `fin` con hora es inclusivo. */
export function parsearInstante(v: string, campo: string, fin: boolean): number {
  const fecha = SOLO_FECHA.test(v);
  const ms = fecha ? Date.parse(`${v}T00:00:00-06:00`) : /(Z|[+-]\d{2}:\d{2})$/.test(v) ? Date.parse(v) : NaN;
  if (!Number.isFinite(ms) || (fecha && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) !== v)) {
    throw new ErrorRango(`"${campo}" debe ser una fecha AAAA-MM-DD o un instante ISO 8601 con zona.`);
  }
  return fin ? (fecha ? ms + DIA_MS : ms + 1) : ms;
}

export const diaDe = (ms: number) => new Date(ms + OFFSET_MS).toISOString().slice(0, 10);

/** Rango del resumen: sin parámetros es "hoy". */
export function leerRango(desde: string | undefined, hasta: string | undefined, ahoraMs: number): Rango {
  const hoy = diaDe(ahoraMs);
  const r = { desdeMs: parsearInstante(desde ?? hasta ?? hoy, "desde", false), hastaMs: parsearInstante(hasta ?? hoy, "hasta", true) };
  if (r.hastaMs <= r.desdeMs) throw new ErrorRango('"hasta" debe ser igual o posterior a "desde".');
  if (r.hastaMs - r.desdeMs > MAX_DIAS * DIA_MS) throw new ErrorRango(`El rango máximo es de ${MAX_DIAS} días.`);
  return r;
}

/** Días de calendario (CDMX) que toca el rango. */
export function diasDe(r: Rango): string[] {
  const dias: string[] = [];
  for (let t = r.desdeMs; t < r.hastaMs; t += DIA_MS) if (!dias.includes(diaDe(t))) dias.push(diaDe(t));
  const ultimo = diaDe(r.hastaMs - 1);
  if (!dias.includes(ultimo)) dias.push(ultimo);
  return dias;
}

export const iso = (ms: number) => new Date(ms).toISOString();
