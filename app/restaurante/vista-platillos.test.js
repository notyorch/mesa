import { test } from "node:test";
import assert from "node:assert/strict";
import { barrasPedidos, geometriaEstimacion, pedidosTexto, textoInsuficiente } from "./vista-platillos.js";

test("gráficas de platillos: barras, estimación y mensaje de pocos datos", () => {
  assert.deepEqual(barrasPedidos([0, 0], 100, 50), { max: 0, barras: [] });
  const b = barrasPedidos([1, 3, 2.2], 90, 30, 0);
  assert.equal(b.max, 3);
  assert.deepEqual(b.barras.map((x) => [x.x, x.h, x.y]), [[0, 10, 20], [30, 30, 0], [60, 22, 8]]);
  assert.equal(pedidosTexto(2.46), "2.5");
  assert.equal(pedidosTexto(3), "3");
  const hist = [{ dia: "a", pedidos: 2, parcial: false }, { dia: "b", pedidos: 4, parcial: true }];
  const g = geometriaEstimacion(hist, [{ dia: "c", estimado: 2, min: 1, max: 5 }, { dia: "d", estimado: 3, min: 2, max: 6 }], 40, 60, 0);
  assert.equal(g.max, 6); // la banda alta manda en la escala
  assert.equal(g.xProyeccion, 20);
  assert.equal(g.barras[1].parcial, true);
  assert.equal(g.linea, "M25 40 L35 30");
  assert.equal(g.banda, "M25 10 L35 0 L35 40 L25 50 Z");
  assert.equal(geometriaEstimacion(hist, null, 40, 60).linea, "");
  assert.equal(textoInsuficiente({ llevas: { diasConPedidos: 5, pedidos: 12 }, minimos: { diasConPedidos: 7, pedidos: 10 } }),
    "Aún no hay suficientes pedidos para estimar (llevas 5 de 7 días con pedidos y 12 de 10 pedidos).");
});
