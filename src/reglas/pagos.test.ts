import { test } from "node:test";
import assert from "node:assert/strict";
import { calcularCuenta } from "./cuenta.ts";
import { ErrorRegla, estadoCierre, faltantes, planRegeneracion, reasignarFaltante, type CobroRegla, type CoberturaRegla } from "./pagos.ts";
import { articulosPrueba, comensalesPrueba, reclamosPrueba } from "../datos/prueba.ts";

const cuenta = calcularCuenta({ articulos: articulosPrueba, comensales: comensalesPrueba, reclamos: reclamosPrueba });
const listos = new Set(["ana", "beto", "carla"]);
const ids = ["ana", "beto", "carla"];
const cobro = (id: string, comensalId: string, montoCentavos: number, estado: CobroRegla["estado"], extra: Partial<CobroRegla> = {}): CobroRegla =>
  ({ id, comensalId, montoCentavos, estado, cubreCobroId: null, requiereReembolso: false, ...extra });
const base = [cobro("a", "ana", 20350, "pagado"), cobro("b", "beto", 23650, "pagado"), cobro("c", "carla", 14300, "pendiente")];
const trad: CoberturaRegla = { cobroOrigenId: "c", tipo: "tradicional", cobroId: null, comensalId: null, metodo: "efectivo", activa: true };

test("R6: cierra solo con el 100 % (20350 + 23650 + 14300 = 58300)", () => {
  const abierto = estadoCierre({ cuenta, listos, cobros: base, coberturas: [] });
  assert.equal(abierto.cerrada, false);
  assert.equal(abierto.cubiertoCentavos, 44000);
  assert.equal(abierto.faltaCentavos, 14300);
  const cerrado = estadoCierre({ cuenta, listos, cobros: [...base.slice(0, 2), cobro("c", "carla", 14300, "pagado")], coberturas: [] });
  assert.equal(cerrado.cerrada, true);
  assert.equal(cerrado.cubiertoCentavos, 58300);
});

test("R6: no cierra si alguien no está Listo, aunque lo pagado sume", () => {
  const todos = base.map((c) => ({ ...c, estado: "pagado" as const }));
  assert.equal(estadoCierre({ cuenta, listos: new Set(["ana", "beto"]), cobros: todos, coberturas: [] }).cerrada, false);
});

test("R6: un pago con requiereReembolso o de otro monto no cuenta", () => {
  const raros = [base[0]!, base[1]!, cobro("c", "carla", 14300, "pagado", { requiereReembolso: true })];
  assert.equal(estadoCierre({ cuenta, listos, cobros: raros, coberturas: [] }).cerrada, false);
  const otroMonto = [base[0]!, base[1]!, cobro("c", "carla", 14000, "pagado")];
  assert.equal(estadoCierre({ cuenta, listos, cobros: otroMonto, coberturas: [] }).partes.carla, "sin_cobro");
});

test("R7: faltante cubierto por otro comensal cierra la mesa cuando el cobro de cobertura se paga", () => {
  const vencido = [base[0]!, base[1]!, cobro("c", "carla", 14300, "expirado")];
  const lista = faltantes(ids, listos, vencido, []);
  assert.deepEqual(lista.map((f) => [f.cobroId, f.comensalId, f.montoCentavos]), [["c", "carla", 14300]]);
  const nuevo = reasignarFaltante(lista, "c", "ana");
  assert.deepEqual(nuevo, { comensalId: "ana", montoCentavos: 14300, cubreCobroId: "c" });

  const cobertura: CoberturaRegla = { cobroOrigenId: "c", tipo: "comensal", cobroId: "d", comensalId: "ana", metodo: null, activa: true };
  const pendiente = [...vencido, cobro("d", "ana", 14300, "pendiente", { cubreCobroId: "c" })];
  assert.equal(estadoCierre({ cuenta, listos, cobros: pendiente, coberturas: [cobertura] }).cerrada, false);
  const pagado = [...vencido, cobro("d", "ana", 14300, "pagado", { cubreCobroId: "c" })];
  const cierre = estadoCierre({ cuenta, listos, cobros: pagado, coberturas: [cobertura] });
  assert.equal(cierre.cerrada, true);
  assert.equal(cierre.partes.carla, "cubierto");
  // El cobro de cobertura de Ana no es su cobro vigente propio: su parte sigue pagada.
  assert.equal(cierre.partes.ana, "pagado");
});

test("R7: faltante cobrado a la manera tradicional cierra la mesa", () => {
  const vencido = [base[0]!, base[1]!, cobro("c", "carla", 14300, "expirado")];
  assert.equal(estadoCierre({ cuenta, listos, cobros: vencido, coberturas: [] }).partes.carla, "faltante");
  assert.equal(estadoCierre({ cuenta, listos, cobros: vencido, coberturas: [trad] }).cerrada, true);
});

test("R7: no se reasigna un faltante ya cubierto, uno que no existe ni uno anulado se ignora", () => {
  const vencido = [cobro("c", "carla", 14300, "expirado")];
  const cubierto = faltantes(ids, listos, vencido, [trad]);
  assert.throws(() => reasignarFaltante(cubierto, "c", "ana"), (e) => e instanceof ErrorRegla && e.codigo === "faltante_invalido");
  assert.throws(() => reasignarFaltante([], "zzz", "ana"), ErrorRegla);
  const anulada = faltantes(ids, listos, vencido, [{ ...trad, activa: false }]);
  assert.equal(anulada[0]!.cobertura, null);
  assert.equal(reasignarFaltante(anulada, "c", "carla").comensalId, "carla");
});

test("R7: un cobro con error de un comensal desbloqueado no es faltante", () => {
  const roto = [cobro("c", "carla", 14300, "error")];
  assert.equal(faltantes(ids, new Set(["ana"]), roto, []).length, 0);
  assert.equal(faltantes(ids, listos, roto, []).length, 1);
});

test("R9: un cambio que altera el total cancela el cobro pendiente y desbloquea", () => {
  // Beto suelta la hamburguesa: queda sin reclamar y se reparte, así que cambian todos.
  const nueva = calcularCuenta({
    articulos: articulosPrueba,
    comensales: comensalesPrueba,
    reclamos: reclamosPrueba.filter((r) => r.articuloId !== "hamburguesa"),
  });
  const comensales = [
    { id: "ana", listo: true, snapshotCentavos: 20350 },
    { id: "beto", listo: true, snapshotCentavos: 23650 },
    { id: "carla", listo: true, snapshotCentavos: 14300 },
  ];
  const cobros = [cobro("a", "ana", 20350, "pendiente"), cobro("b", "beto", 23650, "pendiente"), cobro("c", "carla", 14300, "pendiente")];
  const plan = planRegeneracion({ cuentaNueva: nueva, comensales, cobros, coberturas: [] });
  assert.deepEqual(plan.cancelar.sort(), ["a", "b", "c"]);
  assert.deepEqual(plan.desbloquear.sort(), ["ana", "beto", "carla"]);
  assert.deepEqual(plan.conflictos, []);
});

test("R9: si el comensal afectado ya pagó o está cubierto, es conflicto y no se toca", () => {
  const nueva = calcularCuenta({ articulos: articulosPrueba, comensales: comensalesPrueba, reclamos: reclamosPrueba.filter((r) => r.articuloId !== "tacos") });
  const comensales = [{ id: "ana", listo: true, snapshotCentavos: 20350 }, { id: "carla", listo: true, snapshotCentavos: 14300 }];
  const cobros = [cobro("a", "ana", 20350, "pagado"), cobro("c", "carla", 14300, "expirado")];
  const plan = planRegeneracion({ cuentaNueva: nueva, comensales, cobros, coberturas: [trad] });
  assert.deepEqual(plan.conflictos.sort(), ["ana", "carla"]);
  assert.deepEqual(plan.cancelar, []);
});

test("R9: sin cambio de total no se cancela nada; quien no es Listo no cuenta", () => {
  const comensales = [
    { id: "ana", listo: true, snapshotCentavos: 20350 },
    { id: "beto", listo: false, snapshotCentavos: null },
  ];
  const plan = planRegeneracion({ cuentaNueva: cuenta, comensales, cobros: [cobro("a", "ana", 20350, "pendiente")], coberturas: [] });
  assert.deepEqual(plan, { cancelar: [], desbloquear: [], conflictos: [] });
});
