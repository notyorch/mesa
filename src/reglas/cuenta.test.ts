import { test } from "node:test";
import assert from "node:assert/strict";
import { calcularCuenta, faltanteCentavos, mesaCerrada, propinaDeConsumo } from "./cuenta.ts";
import { articulosPrueba, comensalesPrueba, reclamosPrueba } from "../datos/prueba.ts";

const trio = comensalesPrueba;
const porId = (c: ReturnType<typeof calcularCuenta>, id: string) => c.comensales.find((x) => x.comensalId === id)!;

test("caso §3.4: Ana $203.50, Beto $236.50, Carla $143.00, mesa $583.00", () => {
  const c = calcularCuenta({ articulos: articulosPrueba, comensales: trio, reclamos: reclamosPrueba });
  assert.equal(porId(c, "ana").consumoCentavos, 18500);
  assert.equal(porId(c, "ana").propinaCentavos, 1850);
  assert.equal(porId(c, "ana").totalCentavos, 20350);
  assert.equal(porId(c, "beto").consumoCentavos, 21500);
  assert.equal(porId(c, "beto").totalCentavos, 23650);
  assert.equal(porId(c, "carla").consumoCentavos, 13000);
  assert.equal(porId(c, "carla").totalCentavos, 14300);
  assert.equal(c.consumoCentavos, 53000);
  assert.equal(c.propinaCentavos, 5300);
  assert.equal(c.totalCentavos, 58300);
});

test("R1: nachos de dos en partes iguales; R3: postre sin reclamar entre los tres", () => {
  const c = calcularCuenta({ articulos: articulosPrueba, comensales: trio, reclamos: reclamosPrueba });
  const ana = porId(c, "ana").partes;
  assert.equal(ana.find((p) => p.articuloId === "nachos")!.montoCentavos, 4500);
  assert.equal(ana.find((p) => p.articuloId === "nachos")!.entre, 2);
  const postre = ana.find((p) => p.articuloId === "postre")!;
  assert.equal(postre.montoCentavos, 2000);
  assert.equal(postre.origen, "sin_reclamar");
});

test("R2: un artículo reclamado por toda la mesa se reparte entre todos", () => {
  const reclamos = trio.map((x) => ({ comensalId: x.id, articuloId: "postre" }));
  const c = calcularCuenta({ articulos: [articulosPrueba[4]!], comensales: trio, reclamos });
  assert.deepEqual(c.comensales.map((x) => x.consumoCentavos), [2000, 2000, 2000]);
  assert.equal(c.comensales[0]!.partes[0]!.origen, "mesa");
});

test("R8: el centavo sobrante lo absorbe el primero que reclamó", () => {
  const articulos = [{ id: "a", nombre: "Agua", montoCentavos: 1000 }];
  // $10.00 entre 3 = 333, 333, 333 y sobra 1: se lo queda quien reclamó primero (Beto aquí).
  const reclamos = [
    { comensalId: "beto", articuloId: "a" },
    { comensalId: "ana", articuloId: "a" },
    { comensalId: "carla", articuloId: "a" },
  ];
  const c = calcularCuenta({ articulos, comensales: trio, reclamos });
  assert.equal(porId(c, "beto").consumoCentavos, 334);
  assert.equal(porId(c, "ana").consumoCentavos, 333);
  assert.equal(porId(c, "carla").consumoCentavos, 333);
  assert.equal(c.consumoCentavos, 1000);
});

test("R8: si nadie reclama, el sobrante lo absorbe el primero por orden de llegada", () => {
  const articulos = [{ id: "a", nombre: "Agua", montoCentavos: 1000 }];
  const c = calcularCuenta({ articulos, comensales: [...trio].reverse(), reclamos: [] });
  assert.equal(porId(c, "ana").consumoCentavos, 334);
  assert.equal(c.consumoCentavos, 1000);
});

test("el consumo siempre suma la cuenta, sin perder ni inventar centavos", () => {
  const articulos = [
    { id: "a", nombre: "A", montoCentavos: 9999 },
    { id: "b", nombre: "B", montoCentavos: 1 },
    { id: "c", nombre: "C", montoCentavos: 7 },
  ];
  const reclamos = [{ comensalId: "ana", articuloId: "a" }, { comensalId: "carla", articuloId: "a" }];
  const c = calcularCuenta({ articulos, comensales: trio, reclamos });
  assert.equal(c.consumoCentavos, 10007);
});

test("R4: propina en cero y propina editable", () => {
  const c = calcularCuenta({
    articulos: articulosPrueba,
    comensales: trio,
    reclamos: reclamosPrueba,
    propinasBps: { ana: 0, beto: 1500 },
  });
  assert.equal(porId(c, "ana").propinaCentavos, 0);
  assert.equal(porId(c, "ana").totalCentavos, 18500);
  assert.equal(porId(c, "beto").propinaCentavos, 3225);
  assert.equal(porId(c, "carla").propinaCentavos, 1300); // sin editar: 10%
});

test("R4: la propina se redondea al centavo más cercano", () => {
  assert.equal(propinaDeConsumo(335, 1000), 34); // 33.5 → 34
  assert.equal(propinaDeConsumo(334, 1000), 33); // 33.4 → 33
  assert.equal(propinaDeConsumo(0, 1000), 0);
});

test("sin ningún reclamo: todo se reparte entre todos", () => {
  const c = calcularCuenta({ articulos: articulosPrueba, comensales: trio, reclamos: [] });
  assert.equal(c.consumoCentavos, 53000);
});

test("un comensal que reclama dos veces lo mismo cuenta una sola vez", () => {
  const reclamos = [
    { comensalId: "ana", articuloId: "tacos" },
    { comensalId: "ana", articuloId: "tacos" },
  ];
  const c = calcularCuenta({ articulos: [articulosPrueba[0]!], comensales: trio, reclamos });
  assert.equal(porId(c, "ana").consumoCentavos, 12000);
});

test("R6: la mesa cierra solo con el 100% (cuenta más propinas)", () => {
  const c = calcularCuenta({ articulos: articulosPrueba, comensales: trio, reclamos: reclamosPrueba });
  assert.equal(mesaCerrada(c, [20350, 23650]), false);
  assert.equal(faltanteCentavos(c, [20350, 23650]), 14300);
  assert.equal(mesaCerrada(c, [20350, 23650, 14300]), true);
  assert.equal(faltanteCentavos(c, [20350, 23650, 14300]), 0);
});

test("rechaza montos con decimales, reclamos huérfanos y propinas inválidas", () => {
  const base = { articulos: articulosPrueba, comensales: trio, reclamos: reclamosPrueba };
  assert.throws(() => calcularCuenta({ ...base, articulos: [{ id: "x", nombre: "X", montoCentavos: 10.5 }] }));
  assert.throws(() => calcularCuenta({ ...base, reclamos: [{ comensalId: "zoe", articuloId: "tacos" }] }));
  assert.throws(() => calcularCuenta({ ...base, reclamos: [{ comensalId: "ana", articuloId: "nada" }] }));
  assert.throws(() => calcularCuenta({ ...base, propinasBps: { ana: -1 } }));
  assert.throws(() => calcularCuenta({ ...base, comensales: [] }));
});

test("R2: un artículo marcado para toda la mesa se reparte entre todos, aunque tenga reclamos", () => {
  const art = [{ id: "e", nombre: "Entrada", montoCentavos: 1000, paraTodaLaMesa: true }];
  const c = calcularCuenta({ articulos: art, comensales: trio, reclamos: [{ comensalId: "beto", articuloId: "e" }] });
  assert.deepEqual(c.comensales.map((x) => x.consumoCentavos), [334, 333, 333]); // R8: el sobrante al primero por orden
  assert.equal(c.comensales[0]!.partes[0]!.origen, "mesa");
});

test("propinasCentavos: monto exacto, manda sobre los bps y no se redondea", () => {
  const cuenta = calcularCuenta({
    articulos: [{ id: "a", nombre: "A", montoCentavos: 18500, paraTodaLaMesa: false }],
    comensales: [{ id: "x", nombre: "X", orden: 1 }, { id: "y", nombre: "Y", orden: 2 }],
    reclamos: [{ comensalId: "x", articuloId: "a" }],
    propinasBps: { x: 1000 },
    propinasCentavos: { x: 1234 },
  });
  const x = cuenta.comensales[0]!;
  assert.equal(x.propinaCentavos, 1234);
  assert.equal(x.totalCentavos, 19734);
  assert.equal(x.propinaBps, 667);
  assert.equal(cuenta.comensales[1]!.propinaCentavos, 0);
  assert.throws(() => calcularCuenta({ articulos: [], comensales: [{ id: "x", nombre: "X", orden: 1 }], reclamos: [], propinasCentavos: { x: -1 } }));
});
