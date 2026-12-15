import { test } from "node:test";
import assert from "node:assert/strict";
import { MONEDAS as MONEDAS_SERVIDOR } from "../../src/restaurante/monedas.ts";
import { MONEDAS, dinero, textoPrecio, validarPrecio, anchosDesglose, barrasPorDia, cifra, diaCorto, duracion, huellaCorta, porcentaje, rangoPreset, textoTendencia } from "./vista.js";

test("rangos rápidos en días de CDMX", () => {
  const ahora = Date.parse("2026-12-15T03:00:00Z"); // 14 dic 21:00 en CDMX
  assert.deepEqual(rangoPreset("hoy", ahora), { desde: "2026-12-14", hasta: "2026-12-14" });
  assert.deepEqual(rangoPreset("7", ahora), { desde: "2026-12-08", hasta: "2026-12-14" });
  assert.deepEqual(rangoPreset("30", ahora), { desde: "2026-11-15", hasta: "2026-12-14" });
});

test("sin datos no se muestra como cero", () => {
  assert.equal(porcentaje(null), "Sin datos");
  assert.equal(duracion(null), "Sin datos");
  assert.equal(cifra(null), "Sin datos");
  assert.equal(cifra(0), "0");
  assert.equal(porcentaje(9160), "91.6 %");
  assert.equal(duracion(2700), "45 min");
  assert.equal(duracion(3900), "1 h 5 min");
});

test("tendencia con palabra", () => {
  assert.equal(textoTendencia({ tendencia: "sube", variacionBps: 5000 }), "Sube 50.0 %");
  assert.equal(textoTendencia({ tendencia: "baja", variacionBps: -2500 }), "Baja 25.0 %");
  assert.equal(textoTendencia({ tendencia: "nuevo", variacionBps: null }), "Nuevo en este periodo");
});

test("geometría de las gráficas", () => {
  assert.deepEqual(barrasPorDia([{ dia: "2026-12-14", codiCentavos: 0, tradicionalCentavos: 0 }], 100, 50), []);
  const b = barrasPorDia([{ dia: "a", codiCentavos: 300, tradicionalCentavos: 100 }, { dia: "b", codiCentavos: 200, tradicionalCentavos: 0 }], 100, 40);
  assert.deepEqual(b[0].codi, { y: 10, h: 30 });
  assert.deepEqual(b[0].tradicional, { y: 0, h: 10 });
  assert.deepEqual(b[1].codi, { y: 20, h: 20 });
  assert.deepEqual(anchosDesglose([{ montoCentavos: 200 }, { montoCentavos: 100 }, { montoCentavos: 0 }], 80), [80, 40, 0]);
  assert.deepEqual(anchosDesglose([{ montoCentavos: 0 }], 80), [0]);
  assert.equal(diaCorto("2026-12-04"), "4 dic");
});

test("monedas: las de la interfaz son las del servidor, y cada una respeta sus decimales", () => {
  assert.deepEqual(MONEDAS, [...MONEDAS_SERVIDOR]);
  assert.match(dinero(120000, "JPY"), /1,200$/);
  assert.doesNotMatch(dinero(120000, "JPY"), /\./);
  assert.match(dinero(8550, "USD"), /85\.50$/);
  assert.equal(dinero(8550), "$85.50");
  assert.equal(textoPrecio(120000, "JPY"), "1200");
  assert.equal(textoPrecio(8550, "MXN"), "85.50");
});

test("validarPrecio: mayor que 0, hasta 2 decimales y sin decimales en JPY", () => {
  assert.deepEqual(validarPrecio("85.50", "MXN"), { centavos: 8550 });
  assert.deepEqual(validarPrecio("1200", "JPY"), { centavos: 120000 });
  for (const [t, m] of [["85.5", "JPY"], ["0", "MXN"], ["0.00", "USD"], ["1.234", "MXN"], ["", "MXN"], ["abc", "MXN"], ["-5", "MXN"]]) assert.ok("error" in validarPrecio(t, m), `${t} ${m}`);
});

test("huella corta: 16 caracteres, y vacía si falta", () => {
  assert.equal(huellaCorta("0123456789abcdef0123456789abcdef"), "0123456789abcdef");
  assert.equal(huellaCorta(undefined), "");
});
