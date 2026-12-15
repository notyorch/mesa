// Funciones puras del panel del restaurante (#36): formato y geometría de las gráficas. Sin DOM, para probarlas con node:test.
export { pesos, pesosACentavos } from "../panel/vista.js";

export const SIN_DATOS = "Sin datos";

export const NOMBRES_MEDIO = {
  codi_push: "CoDi · notificación push",
  codi_enlace: "CoDi · enlace de pago",
  codi_qr: "CoDi · QR",
  cubierto_por_comensal: "Cubierto por otro comensal",
  efectivo: "Efectivo",
  tarjeta: "Tarjeta",
};
export const ES_CODI = { codi_push: true, codi_enlace: true, codi_qr: true, cubierto_por_comensal: true, efectivo: false, tarjeta: false };

const OFFSET_MS = -6 * 3_600_000;
const DIA_MS = 86_400_000;
const diaDe = (ms) => new Date(ms + OFFSET_MS).toISOString().slice(0, 10);

/** Rangos rápidos en días de calendario de CDMX/Yucatán: "hoy", "7" y "30" (incluye hoy). */
export function rangoPreset(clave, ahoraMs) {
  const dias = clave === "hoy" ? 1 : Number(clave);
  return { desde: diaDe(ahoraMs - (dias - 1) * DIA_MS), hasta: diaDe(ahoraMs) };
}

/** Puntos base → "91.6 %". null → "Sin datos". */
export function porcentaje(bps) {
  if (bps === null || bps === undefined) return SIN_DATOS;
  return `${(Math.round(bps / 10) / 10).toFixed(1)} %`;
}

export function duracion(seg) {
  if (seg === null || seg === undefined) return SIN_DATOS;
  const min = Math.round(seg / 60);
  if (min < 1) return "Menos de 1 min";
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${min % 60} min`;
}

/** Cifra o "Sin datos": nunca muestra 0 donde no hay mesas. */
export const cifra = (v, formato = String) => (v === null || v === undefined ? SIN_DATOS : formato(v));

/** Cambio contra el periodo anterior, con palabra además del signo (no se confía solo en el color). */
export function textoTendencia(p) {
  if (p.tendencia === "nuevo") return "Nuevo en este periodo";
  const pct = porcentaje(Math.abs(p.variacionBps));
  return p.tendencia === "sube" ? `Sube ${pct}` : p.tendencia === "baja" ? `Baja ${pct}` : "Igual que antes";
}

/** Barras apiladas por día (CoDi abajo, tradicional arriba) dentro de un lienzo `ancho` × `alto`. Si no hay montos devuelve []. */
export function barrasPorDia(porDia, ancho, alto, margen = 4) {
  const max = Math.max(0, ...porDia.map((d) => d.codiCentavos + d.tradicionalCentavos));
  if (max === 0) return [];
  const paso = ancho / porDia.length;
  const w = Math.max(2, paso - margen);
  return porDia.map((d, i) => {
    const hc = Math.round((d.codiCentavos / max) * alto);
    const ht = Math.round((d.tradicionalCentavos / max) * alto);
    return { dia: d.dia, x: Math.round(i * paso + margen / 2), w: Math.round(w), codi: { y: alto - hc, h: hc }, tradicional: { y: alto - hc - ht, h: ht } };
  });
}

/** Ancho (0 a `ancho`) de cada fila del desglose, proporcional al mayor monto. */
export function anchosDesglose(desglose, ancho) {
  const max = Math.max(0, ...desglose.map((f) => f.montoCentavos));
  return desglose.map((f) => (max === 0 ? 0 : Math.round((f.montoCentavos / max) * ancho)));
}

/** "2026-12-14" → "14 dic". */
export function diaCorto(dia) {
  const meses = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  const [, m, d] = dia.split("-");
  return `${Number(d)} ${meses[Number(m) - 1]}`;
}
