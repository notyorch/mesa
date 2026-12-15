import { test } from "node:test";
import assert from "node:assert/strict";
import { alertasPago, alertasFaltante, anuncios, estadoFila, filaMesaReciente, hora, instantanea, pesos, pesosACentavos, reembolsos, resumen } from "./vista.js";

const AHORA = Date.parse("2026-12-12T18:30:00.000Z");
const min = (n) => new Date(AHORA + n * 60000).toISOString();

// Mesa de AGENTS.md §3.4: Ana $203.50, Beto $236.50, Carla $143.00 (total $583.00).
const partes = {
  ana: [{ nombre: "Tacos", entre: 1 }, { nombre: "Nachos", entre: 2 }, { nombre: "Postre", entre: 3 }],
  beto: [{ nombre: "Hamburguesa", entre: 1 }, { nombre: "Nachos", entre: 2 }, { nombre: "Postre", entre: 3 }],
  carla: [{ nombre: "Ensalada", entre: 1 }, { nombre: "Postre", entre: 3 }],
};
const cobro = (id, comensalId, montoCentavos, estado, extra = {}) => ({
  id, comensalId, montoCentavos, estado, cubreCobroId: null, requiereReembolso: false,
  expiraEn: min(5), creadoEn: min(-5), pagadoEn: null, ...extra,
});
function mesa(cobros, extra = {}) {
  return {
    mesa: { id: "m1", nombre: "Mesa 7", estado: "pagando" },
    comensales: [
      { id: "ana", nombre: "Ana", orden: 1, listo: true }, { id: "beto", nombre: "Beto", orden: 2, listo: true },
      { id: "carla", nombre: "Carla", orden: 3, listo: true },
    ],
    cuenta: { totalCentavos: 58300, comensales: Object.entries(partes).map(([comensalId, p]) => ({ comensalId, partes: p })) },
    cobros, faltantes: [], pagadoCentavos: 0, faltaCentavos: 58300, cerrada: false, ...extra,
  };
}
const fila = (d, id) => estadoFila(d, d.comensales.find((c) => c.id === id), AHORA);

test("pesosACentavos: montos válidos e inválidos", () => {
  assert.equal(pesosACentavos("25.50"), 2550);
  assert.equal(pesosACentavos("$1,200.5"), 120050);
  assert.equal(pesosACentavos("120"), 12000);
  assert.equal(pesosACentavos("0.07"), 7);
  assert.equal(pesosACentavos("90,25"), 9025);
  assert.equal(pesosACentavos("90,5"), 9050);
  assert.equal(pesosACentavos("1,200"), 120000);
  for (const malo of ["", "abc", "25,5,0", "-3", "1.234", "25.", ".5", "100000.01"]) assert.equal(pesosACentavos(malo), null, malo);
});

test("pesos y hora usan el formato de México", () => {
  assert.equal(pesos(20350), "$203.50");
  assert.equal(pesos(123450), "$1,234.50");
  assert.equal(hora("2026-12-13T03:42:00.000Z", "America/Mexico_City"), "9:42 p. m.");
});

test("estado de cada fila: eligiendo, pendiente, pagado y faltante", () => {
  const d = mesa([
    cobro("c1", "ana", 20350, "pagado", { pagadoEn: "2026-12-12T18:20:00.000Z" }),
    cobro("c2", "beto", 23650, "pendiente", { expiraEn: min(6) }),
    cobro("c3", "carla", 14300, "expirado", { expiraEn: min(-2) }),
  ]);
  d.faltantes = [{ cobroId: "c3", comensalId: "carla", montoCentavos: 14300, cobertura: null }];
  assert.deepEqual([fila(d, "ana").clave, fila(d, "beto").clave, fila(d, "carla").clave], ["pagado", "pendiente", "faltante"]);
  assert.equal(fila(d, "beto").detalle, "Vence en 6:00");
  assert.equal(fila(d, "carla").detalle, "Su cobro venció hace 2 min");
  assert.equal(fila(d, "carla").estado, "faltante");
  assert.equal(fila(d, "ana").platillos, "Tacos, ½ Nachos, ⅓ Postre");
  const sinCobro = mesa([]);
  sinCobro.comensales[0].listo = false;
  assert.equal(fila(sinCobro, "ana").texto, "Eligiendo");
  assert.equal(fila(sinCobro, "ana").estado, null);
});

test("cobro tradicional y cobertura por otro comensal cuentan como pagado", () => {
  const d = mesa([cobro("c3", "carla", 14300, "expirado", { expiraEn: min(-2) })]);
  d.faltantes = [{ cobroId: "c3", comensalId: "carla", montoCentavos: 14300, cobertura: { tipo: "tradicional", metodo: "efectivo" } }];
  assert.equal(fila(d, "carla").detalle, "Cobrado en efectivo");
  assert.equal(fila(d, "carla").texto, "Pagado");
  assert.equal(alertasFaltante(d, AHORA).length, 0);
  d.cobros.push(cobro("c4", "ana", 14300, "pendiente", { cubreCobroId: "c3" }));
  d.faltantes[0].cobertura = { tipo: "comensal", comensalId: "ana", cobroId: "c4" };
  assert.equal(fila(d, "carla").clave, "cubriendo");
  assert.equal(fila(d, "carla").texto, "Cubriéndose");
  d.cobros[1].estado = "pagado";
  assert.equal(fila(d, "carla").detalle, "Lo cubrió Ana");
});

test("pago tardío con requiereReembolso se muestra y no cuenta", () => {
  const d = mesa([cobro("c3", "carla", 14300, "pagado", { requiereReembolso: true, pagadoEn: min(-1) })]);
  assert.equal(fila(d, "carla").clave, "reembolso");
  assert.match(fila(d, "carla").detalle, /devolverle \$143\.00/);
  assert.deepEqual(reembolsos(d), [{ cobroId: "c3", nombre: "Carla", montoCentavos: 14300 }]);
});

test("alerta de faltante con monto y tiempo", () => {
  const d = mesa([cobro("c3", "carla", 14300, "expirado", { expiraEn: min(-2) })]);
  d.faltantes = [{ cobroId: "c3", comensalId: "carla", montoCentavos: 14300, cobertura: null }];
  const [a] = alertasFaltante(d, AHORA);
  assert.equal(a.nombre, "Carla");
  assert.match(a.texto, /^Su cobro venció hace 2 min\./);
});

test("resumen: falta, anchos de la barra y cierre (caso de AGENTS.md §3.4)", () => {
  const d = mesa(
    [cobro("c1", "ana", 20350, "pagado"), cobro("c2", "beto", 23650, "pendiente"), cobro("c3", "carla", 14300, "expirado")],
    { pagadoCentavos: 20350, faltaCentavos: 37950 },
  );
  const r = resumen(d);
  assert.deepEqual([r.total, r.pagado, r.falta, r.espera, r.sinCobro, r.pct], [58300, 20350, 37950, 23650, 14300, 34]);
  assert.equal(r.anchoPagado, 34.91);
  assert.equal(r.anchoEspera, 40.57);
  assert.equal(r.puedeCerrar, false);
  const lleno = mesa([], { pagadoCentavos: 58300, faltaCentavos: 0 });
  assert.equal(resumen(lleno).completo, true);
  assert.equal(resumen(lleno).puedeCerrar, true);
  assert.equal(resumen({ ...lleno, cerrada: true }).puedeCerrar, false);
  assert.equal(resumen({ ...lleno, comensales: [], cuenta: { totalCentavos: 0, comensales: [] }, faltaCentavos: 0 }).puedeCerrar, false);
});

test("anuncios al cambiar entre dos lecturas", () => {
  const antes = mesa([cobro("c1", "ana", 20350, "pendiente"), cobro("c2", "beto", 23650, "pendiente"), cobro("c3", "carla", 14300, "pendiente")]);
  const previo = instantanea(antes, AHORA);
  assert.deepEqual(anuncios(null, antes, AHORA), []);
  const despues = mesa([cobro("c1", "ana", 20350, "pagado"), cobro("c2", "beto", 23650, "pendiente"), cobro("c3", "carla", 14300, "expirado")]);
  despues.faltantes = [{ cobroId: "c3", comensalId: "carla", montoCentavos: 14300, cobertura: null }];
  assert.deepEqual(anuncios(previo, despues, AHORA), ["Ana pagó su parte.", "A Carla se le venció su cobro."]);
  assert.deepEqual(anuncios(instantanea(despues, AHORA), { ...despues, cerrada: true }, AHORA), ["La mesa quedó pagada y cerrada."]);
});

test("reembolsos: un pago tardío ya devuelto deja de pedir reembolso", () => {
  const d = mesa([cobro("c1", "ana", 20350, "pagado", { requiereReembolso: true }), cobro("c2", "beto", 23650, "pagado", { requiereReembolso: true, reembolsadoEn: min(1) })]);
  assert.deepEqual(reembolsos(d).map((x) => x.cobroId), ["c1"]);
});

test("filaMesaReciente: insignia y detalle por estado de la mesa", () => {
  const base = { id: "m1", nombre: "Mesa 4", creadaEn: min(-60), comensales: 3, pagadoCentavos: 20350, faltaCentavos: 37950 };
  assert.deepEqual(filaMesaReciente({ ...base, estado: "pagando" }), {
    id: "m1", nombre: "Mesa 4", insignia: "Pagando", clase: "pendiente", icono: "reloj", detalle: "3 comensales · Pagado $203.50 · Falta $379.50",
  });
  assert.equal(filaMesaReciente({ ...base, estado: "cerrada", pagadoCentavos: 58300, faltaCentavos: 0 }).detalle, "3 comensales · Pagado $583.00");
  const vacia = filaMesaReciente({ ...base, estado: "abierta", comensales: 0, pagadoCentavos: 0, faltaCentavos: 0 });
  assert.equal(vacia.insignia, "Abierta");
  assert.equal(vacia.detalle, "0 comensales · Pagado $0.00");
  assert.equal(filaMesaReciente({ ...base, estado: "abierta", comensales: 1 }).detalle.startsWith("1 comensal · "), true);
});

test("alertasPago: lista las pendientes con el nombre y omite las resueltas", () => {
  const d = mesa([]);
  d.alertasPago = [
    { eventoId: "e1", cobroId: "c1", comensalId: "ana", tipo: "duplicado", montoCentavos: 20350, esperadoCentavos: 20350, resueltaEn: null },
    { eventoId: "e2", cobroId: "c1", comensalId: "ana", tipo: "monto_distinto", montoCentavos: 1, esperadoCentavos: 20350, resueltaEn: min(1) },
  ];
  assert.deepEqual(alertasPago(d), [{ eventoId: "e1", tipo: "duplicado", nombre: "Ana", montoCentavos: 20350, esperadoCentavos: 20350 }]);
  assert.deepEqual(alertasPago(mesa([])), []);
});

test("estadoFila: un pago con comisión de Pey en el enlace muestra la nota", () => {
  const d = {
    comensales: [{ id: "ana", nombre: "Ana", orden: 1, listo: true }], cuenta: { comensales: [{ comensalId: "ana", partes: [] }] }, faltantes: [],
    cobros: [{ id: "c1", comensalId: "ana", estado: "pagado", montoCentavos: 5, pagadoEn: min(0), requiereReembolso: false, comisionCentavos: 250, cubreCobroId: null, creadoEn: min(-3) }],
  };
  assert.match(estadoFila(d, d.comensales[0], AHORA).detalle, /Pey cobró \$2\.50 de comisión al pagador/);
});
