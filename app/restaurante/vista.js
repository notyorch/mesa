// Funciones puras del panel del restaurante (#36): formato y geometría de las gráficas. Sin DOM, para probarlas con node:test.
import { pesosACentavos } from "../panel/vista.js";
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

// ---------- monedas del menú (v1.11) ----------
// Mesa no convierte monedas: CoDi y Pey cobran solo en MXN. Los precios se guardan en centésimas de la unidad; el JPY solo admite unidades enteras.
export const MONEDAS = ["MXN", "USD", "EUR", "JPY", "GBP", "CNY", "AUD", "CAD", "CHF", "HKD", "SGD"];
export const NOMBRES_MONEDA = { MXN: "Peso mexicano", USD: "Dólar estadounidense", EUR: "Euro", JPY: "Yen japonés", GBP: "Libra esterlina", CNY: "Yuan chino", AUD: "Dólar australiano", CAD: "Dólar canadiense", CHF: "Franco suizo", HKD: "Dólar de Hong Kong", SGD: "Dólar de Singapur" };

export const decimalesMoneda = (moneda) => new Intl.NumberFormat("es-MX", { style: "currency", currency: moneda }).resolvedOptions().maximumFractionDigits;

/** 120000, "JPY" → "¥1,200" · 8550, "USD" → "USD 85.50" (con el código, para no confundir "$" de pesos con dólares). */
export function dinero(centavos, moneda = "MXN") {
  const d = decimalesMoneda(moneda);
  const f = new Intl.NumberFormat("es-MX", { style: "currency", currency: moneda, currencyDisplay: moneda === "MXN" ? "narrowSymbol" : "code", minimumFractionDigits: d, maximumFractionDigits: d });
  return f.format(Math.round(centavos) / 100).replace(/\u00a0/g, " ");
}

/** Texto para el campo de precio: sin símbolo, con los decimales de la moneda ("85.50", "1200"). */
export const textoPrecio = (centavos, moneda) => (centavos / 100).toFixed(decimalesMoneda(moneda));

/** Valida lo que se escribe en la celda de precio: > 0, hasta 2 decimales (0 en JPY). */
export function validarPrecio(texto, moneda) {
  const c = pesosACentavos(texto);
  if (c === null) return { error: "Escribe un precio válido, con punto y hasta 2 decimales." };
  if (c <= 0) return { error: "El precio debe ser mayor que 0." };
  if (decimalesMoneda(moneda) === 0 && c % 100 !== 0) return { error: `El ${moneda} no usa decimales.` };
  if (c > 10_000_000) return { error: "El precio máximo es 100,000." };
  return { centavos: c };
}

/** Huella corta de la llave pública (primeros 16 caracteres del hash) para identificarla sin mostrar la llave. */
export const huellaCorta = (huella) => String(huella ?? "").slice(0, 16);
