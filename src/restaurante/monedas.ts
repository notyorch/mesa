// Monedas del menú (v1.11): peso mexicano y las 10 principales, por código ISO 4217. Mesa NO convierte entre monedas:
// CoDi y Pey cobran solo en MXN (docs/pey.md), así que un platillo en otra moneda se guarda y se exporta, pero no se puede cobrar.
export const MONEDAS = ["MXN", "USD", "EUR", "JPY", "GBP", "CNY", "AUD", "CAD", "CHF", "HKD", "SGD"] as const;
export type Moneda = (typeof MONEDAS)[number];
export const MONEDA_COBRABLE: Moneda = "MXN";

export const esMoneda = (v: unknown): v is Moneda => typeof v === "string" && (MONEDAS as readonly string[]).includes(v);

/** Decimales de la moneda según ICU (JPY: 0; el resto de la lista: 2). */
export const decimalesMoneda = (m: Moneda): number => new Intl.NumberFormat("es-MX", { style: "currency", currency: m }).resolvedOptions().maximumFractionDigits ?? 2;

/**
 * Los precios se guardan siempre en centésimas de la unidad (como los centavos de MXN). Si la moneda no usa decimales (JPY), solo valen
 * unidades enteras: 1200 yenes = 120000. shortcut: el tope de 10 000 000 centésimas es el mismo para todas las monedas (100 000 unidades); subirlo si hace falta.
 */
export function errorDePrecio(moneda: Moneda, precioCentavos: number): string | null {
  if (decimalesMoneda(moneda) === 0 && precioCentavos % 100 !== 0) return `El ${moneda} no usa decimales: escribe un precio entero.`;
  return null;
}
