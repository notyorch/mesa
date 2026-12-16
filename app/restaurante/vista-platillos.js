// Funciones puras de las gráficas de platillos (v1.20): geometría y textos. Sin DOM, para probarlas con node:test.

/** Pedidos con un decimal como máximo ("3", "2.5"); sin ceros de relleno. */
export const pedidosTexto = (v) => String(Math.round(v * 10) / 10);

/** Barras de pedidos por día en un lienzo `ancho` × `alto`; la escala sube a un entero para que el eje diga un número limpio. Si todo es 0 devuelve `max: 0` y sin barras. */
export function barrasPedidos(valores, ancho, alto, margen = 4) {
  const max = Math.ceil(Math.max(0, ...valores));
  if (max === 0) return { max: 0, barras: [] };
  const paso = ancho / valores.length;
  const w = Math.max(2, paso - margen);
  return { max, barras: valores.map((v, i) => { const h = Math.round((v / max) * alto); return { x: Math.round(i * paso + margen / 2), w: Math.round(w), y: alto - h, h, valor: v }; }) };
}

/**
 * Historial (barras) seguido de la estimación (línea punteada y banda min–max) en una misma escala.
 * `historial`: [{dia, pedidos, parcial}], `proyeccion`: [{dia, estimado, min, max}] o null.
 */
export function geometriaEstimacion(historial, proyeccion, ancho, alto, margen = 2) {
  const futuros = proyeccion ?? [];
  const n = historial.length + futuros.length;
  const max = Math.max(1, Math.ceil(Math.max(0, ...historial.map((h) => h.pedidos), ...futuros.map((p) => p.max))));
  const paso = ancho / n;
  const w = Math.max(2, paso - margen);
  const y = (v) => Math.round((alto - (v / max) * alto) * 10) / 10;
  const barras = historial.map((h, i) => { const alt = Math.round((h.pedidos / max) * alto); return { dia: h.dia, parcial: Boolean(h.parcial), x: Math.round(i * paso + margen / 2), w: Math.round(w), y: alto - alt, h: alt }; });
  const cx = (i) => Math.round(((historial.length + i) * paso + paso / 2) * 10) / 10;
  const linea = futuros.map((p, i) => `${i === 0 ? "M" : "L"}${cx(i)} ${y(p.estimado)}`).join(" ");
  const banda = futuros.length
    ? `${futuros.map((p, i) => `${i === 0 ? "M" : "L"}${cx(i)} ${y(p.max)}`).join(" ")} ${[...futuros].reverse().map((p, i) => `L${cx(futuros.length - 1 - i)} ${y(p.min)}`).join(" ")} Z`
    : "";
  return { max, paso, barras, linea, banda, xProyeccion: Math.round(historial.length * paso * 10) / 10 };
}

/** "Aún no hay suficientes pedidos para estimar (llevas 5 de 7 días con pedidos y 12 de 10 pedidos)". */
export const textoInsuficiente = (e) =>
  `Aún no hay suficientes pedidos para estimar (llevas ${e.llevas.diasConPedidos} de ${e.minimos.diasConPedidos} días con pedidos y ${e.llevas.pedidos} de ${e.minimos.pedidos} pedidos).`;
