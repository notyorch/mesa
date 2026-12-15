// Reglas sin DOM de la pestaña Meseros y del selector de turno (#52). Nombres ficticios: Ana y Luis.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ajustarMinutos, claveMesa, contadores, formatoHHMM, partesDeMinutos, POR_OMISION_MINUTOS, restanteSeg } from "../compartido/turno.js";
import { errorNombreMesero, linkMesero, parsearMesas } from "./meseros-vista.js";
import { MAX_TURNO_MINUTOS, MIN_TURNO_MINUTOS, PASO_MINUTOS, TURNO_POR_OMISION_MINUTOS } from "../../src/meseros/meseros.ts";
import { estadoTurno, textoRestante } from "../panel/turno.js";
import { esIOS } from "../panel/instalar.js";

test("el selector arranca en 8:00 y sus límites son los del servidor", () => {
  assert.equal(formatoHHMM(POR_OMISION_MINUTOS), "8:00");
  assert.deepEqual([MIN_TURNO_MINUTOS, MAX_TURNO_MINUTOS, PASO_MINUTOS, TURNO_POR_OMISION_MINUTOS], [30, 960, 30, 480]);
});

test("horas ±60 y minutos ±30, siempre entre 0:30 y 16:00", () => {
  assert.equal(ajustarMinutos(480, 60), 540);
  assert.equal(ajustarMinutos(480, 30), 510);
  assert.equal(formatoHHMM(ajustarMinutos(480, -30)), "7:30");
  assert.equal(ajustarMinutos(60, -60), 30); // no baja de 0:30
  assert.equal(formatoHHMM(ajustarMinutos(30, -30)), "0:30");
  assert.equal(formatoHHMM(ajustarMinutos(940, 60)), "16:00"); // no pasa de 16:00
  assert.equal(ajustarMinutos(960, 30), 960);
  let t = POR_OMISION_MINUTOS;
  for (let i = 0; i < 100; i++) t = ajustarMinutos(t, -30);
  assert.equal(t, 30);
  for (let i = 0; i < 100; i++) t = ajustarMinutos(t, 30);
  assert.equal(t, 960);
  assert.deepEqual(partesDeMinutos(510), { horas: 8, minutos: 30 });
});

test("mesas: separa por comas, quita repetidas y rechaza lo inválido", () => {
  assert.deepEqual(parsearMesas("1, 2,  Terraza 3\n4;Mesa 1"), { mesas: ["1", "2", "Terraza 3", "4"], error: null });
  assert.equal(claveMesa("Mesa  7"), claveMesa("7"));
  assert.notEqual(claveMesa("Mesas 7"), claveMesa("7"));
  assert.ok(parsearMesas("  , ").error);
  assert.ok(parsearMesas("1, <b>").error);
  assert.ok(parsearMesas("x".repeat(31)).error);
  assert.ok(parsearMesas(Array.from({ length: 41 }, (_, i) => i + 1).join(",")).error);
  assert.equal(parsearMesas(Array.from({ length: 40 }, (_, i) => i + 1).join(",")).error, null);
});

test("nombre del mesero: de 1 a 40, sin < ni >; no pasa por el filtro de Pey o CoDi", () => {
  assert.equal(errorNombreMesero("Ana"), null);
  assert.equal(errorNombreMesero("Luis Pey"), null); // es una persona, no la marca
  assert.ok(errorNombreMesero(" "));
  assert.ok(errorNombreMesero("A".repeat(41)));
  assert.ok(errorNombreMesero("Ana<"));
});

test("el link lleva la clave en el fragmento, no en la consulta", () => {
  const u = new URL(linkMesero("https://mesa.test", "abc_DEF-123"));
  assert.equal(u.pathname, "/panel");
  assert.equal(u.search, "");
  assert.equal(u.hash, "#t=abc_DEF-123");
});

test("reloj del mesero: horas y minutos como dos contadores, con la hora del servidor", () => {
  assert.deepEqual(contadores(5 * 3600 + 23 * 60 + 40), { horas: 5, minutos: 23, segundos: 40, menosDeUnMinuto: false });
  assert.equal(textoRestante(5 * 3600 + 23 * 60), "5 horas 23 minutos");
  assert.equal(textoRestante(3600), "1 hora");
  assert.equal(textoRestante(59), "menos de 1 minuto");
  const turno = { activo: true, fin: "2026-12-12T20:00:00.000Z" };
  const ahora = Date.parse("2026-12-12T18:00:00.000Z");
  assert.deepEqual(estadoTurno(turno, 0, ahora), { estado: "activo", seg: 7200 });
  assert.equal(restanteSeg(turno.fin, 60_000, ahora), 7140); // el celular va 1 min atrás del servidor
  assert.equal(estadoTurno(turno, 0, ahora + 106 * 60_000).estado, "poco");
  assert.equal(estadoTurno(turno, 0, ahora + 120 * 60_000).estado, "inactivo");
  assert.equal(estadoTurno({ activo: false }, 0, ahora).estado, "inactivo");
  assert.equal(estadoTurno(null, 0, ahora).estado, "inactivo");
});

test("iOS se detecta por agente o por iPad como Mac táctil", () => {
  assert.equal(esIOS("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)", "iPhone", 5), true);
  assert.equal(esIOS("Mozilla/5.0 (Macintosh)", "MacIntel", 5), true);
  assert.equal(esIOS("Mozilla/5.0 (Macintosh)", "MacIntel", 0), false);
  assert.equal(esIOS("Mozilla/5.0 (Linux; Android 14)", "Linux armv8l", 5), false);
});
