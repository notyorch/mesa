import { test } from "node:test";
import assert from "node:assert/strict";
import {
  pantalla, tarjetaPlatillo, progreso, tarjetasCubrir, estadoDeComensal, leerPesos, bpsParaPropina, datosDePago, retornoDePago,
  errorParaMostrar, celularValido, nombresEnLista, cobrosPorPagar, detalleParte, segundosPara, pesos, avisoParaTodaLaMesa,
} from "./estado.js";
import { qrMatriz, qrTrazo } from "./qr.js";

// Mesa del caso AGENTS.md §3.4 tal como la devuelve GET /api/mesas/:mesa (centavos).
const com = (id, nombre, orden, listo = false) => ({ id, nombre, orden, listo, propinaBps: 1000 });
const parte = (articuloId, nombre, montoCentavos, origen, entre) => ({ articuloId, nombre, montoCentavos, origen, entre });
function mesaBase(extra = {}) {
  return {
    mesa: { id: "m1", nombre: "Mesa 4", estado: "abierta" },
    articulos: [
      { id: "tacos", nombre: "Tacos", montoCentavos: 12000, paraTodaLaMesa: false }, { id: "nachos", nombre: "Nachos", montoCentavos: 9000, paraTodaLaMesa: false },
      { id: "postre", nombre: "Postre", montoCentavos: 6000, paraTodaLaMesa: false },
    ],
    comensales: [com("ana", "Ana", 1), com("beto", "Beto", 2), com("carla", "Carla", 3)],
    reclamos: [{ comensalId: "ana", articuloId: "tacos" }, { comensalId: "ana", articuloId: "nachos" }, { comensalId: "beto", articuloId: "nachos" }],
    cuenta: { comensales: [{ comensalId: "ana", consumoCentavos: 18500, propinaBps: 1000, propinaCentavos: 1850, totalCentavos: 20350,
      partes: [parte("tacos", "Tacos", 12000, "reclamado", 1), parte("nachos", "Nachos", 4500, "reclamado", 2), parte("postre", "Postre", 2000, "sin_reclamar", 3)] }] },
    cobros: [], faltantes: [], pagadoCentavos: 0, faltaCentavos: 58300, cerrada: false, ...extra,
  };
}
const cobro = (o) => ({ id: "k1", comensalId: "ana", montoCentavos: 20350, consumoCentavos: 18500, propinaCentavos: 1850, estado: "pendiente", cubreCobroId: null, requiereReembolso: false, expiraEn: "2026-12-12T18:10:00.000Z", creadoEn: "2026-12-12T18:00:00.000Z", pagadoEn: null, ...o });

test("pantalla: unirse, eligiendo, revisar y cerrada", () => {
  const d = mesaBase();
  assert.equal(pantalla(d, null, null), "unirse");
  assert.equal(pantalla(d, null, "zzz"), "unirse");
  assert.equal(pantalla(d, null, "ana"), "eligiendo");
  assert.equal(pantalla(d, null, "ana", { paso: "revisar" }), "revisar");
  assert.equal(pantalla(mesaBase({ cerrada: true }), null, "ana"), "cerrada");
});

test("pantalla tras Listo: pagar, pagado, vencido, cubierto y sin cobro", () => {
  const listo = (extra) => mesaBase({ comensales: [com("ana", "Ana", 1, true), com("beto", "Beto", 2), com("carla", "Carla", 3)], ...extra });
  const pend = cobro({});
  assert.equal(pantalla(listo({ cobros: [pend] }), { cobro: pend, cobros: [pend] }, "ana"), "pagar");
  const pag = cobro({ estado: "pagado" });
  assert.equal(pantalla(listo({ cobros: [pag] }), { cobro: pag, cobros: [pag] }, "ana"), "pagado");
  const exp = cobro({ estado: "expirado" });
  const f = { cobroId: "k1", comensalId: "ana", montoCentavos: 20350, cobertura: null };
  assert.equal(pantalla(listo({ cobros: [exp], faltantes: [f] }), { cobro: exp, cobros: [exp] }, "ana"), "vencido");
  const cub = { ...f, cobertura: { tipo: "comensal", comensalId: "beto", cobroId: "k2" } };
  assert.equal(pantalla(listo({ cobros: [exp], faltantes: [cub] }), { cobro: exp, cobros: [exp] }, "ana"), "cubriendo");
  assert.equal(pantalla(listo(), { cobro: null, cobros: [] }, "ana"), "sin_cobro");
  // un cobro de cobertura pendiente tiene prioridad aunque el propio ya esté pagado
  const cob = cobro({ id: "k9", cubreCobroId: "k3" });
  assert.deepEqual(cobrosPorPagar({ cobro: pag, cobros: [cob] }).map((c) => c.id), ["k9"]);
  assert.equal(pantalla(listo({ cobros: [pag, cob] }), { cobro: pag, cobros: [cob] }, "ana"), "pagar");
});

test("tarjetaPlatillo: variantes y partes del backend (Ana ve Tacos $120, Nachos ½ $45, Postre ⅓ $20)", () => {
  const d = mesaBase();
  const [tacos, nachos, postre] = d.articulos.map((a) => tarjetaPlatillo(d, "ana", a));
  assert.equal(tacos.variante, "mio_solo"); assert.equal(tacos.detalle, "Solo tú"); assert.equal(tacos.parteCentavos, 12000);
  assert.equal(nachos.variante, "mio_compartido"); assert.equal(nachos.detalle, "Tú y Beto"); assert.equal(nachos.parteCentavos, 4500);
  assert.equal(postre.variante, "sin_reclamar"); assert.equal(postre.detalle, "Nadie lo ha reclamado · se reparte entre los 3"); assert.equal(postre.parteCentavos, 2000);
  assert.equal(tarjetaPlatillo(d, "carla", d.articulos[0]).variante, "otra");
  assert.equal(tarjetaPlatillo(d, "carla", d.articulos[0]).detalle, "Ana");
  const mesa = tarjetaPlatillo(d, "ana", { id: "x", nombre: "Entrada", montoCentavos: 5000, paraTodaLaMesa: true });
  assert.equal(mesa.variante, "mesa");
  assert.equal(d.cuenta.comensales[0].consumoCentavos, 18500);
});

test("detalleParte y nombresEnLista", () => {
  assert.equal(detalleParte(parte("n", "Nachos", 4500, "reclamado", 2)), "Nachos · ½ compartido");
  assert.equal(detalleParte(parte("p", "Postre", 2000, "sin_reclamar", 3)), "Postre · ⅓ sin reclamar");
  assert.equal(detalleParte(parte("t", "Tacos", 12000, "reclamado", 1)), "Tacos");
  assert.equal(nombresEnLista(["Ana", "Beto", "Carla"]), "Ana, Beto y Carla");
  assert.equal(nombresEnLista(["Beto"]), "Beto");
});

test("progreso: pagado, en espera y sin cobro suman el total", () => {
  const d = mesaBase({ pagadoCentavos: 20350, faltaCentavos: 37950, cobros: [cobro({ estado: "pagado" }), cobro({ id: "k2", comensalId: "beto", montoCentavos: 23650 })] });
  const p = progreso(d);
  assert.deepEqual([p.pagado, p.espera, p.sinCobro, p.total], [20350, 23650, 14300, 58300]);
  assert.equal(p.pctRedondeado, 35);
  assert.equal(progreso(mesaBase({ pagadoCentavos: 0, faltaCentavos: 0 })).pctPagado, 0);
});

test("tarjetasCubrir y estadoDeComensal (R7)", () => {
  const exp = cobro({ id: "kc", comensalId: "carla", estado: "expirado", montoCentavos: 14300 });
  const d = mesaBase({ cobros: [exp], faltantes: [{ cobroId: "kc", comensalId: "carla", montoCentavos: 14300, cobertura: null }] });
  d.comensales[2].listo = true;
  assert.deepEqual(tarjetasCubrir(d, "ana").map((t) => [t.nombre, t.estado, t.montoCentavos]), [["Carla", "libre", 14300]]);
  assert.deepEqual(tarjetasCubrir(d, "carla"), []);
  assert.equal(estadoDeComensal(d, d.comensales[2]).clave, "vencido");
  assert.equal(estadoDeComensal(d, d.comensales[0]).clave, "eligiendo");
  const cob = cobro({ id: "kx", comensalId: "beto", cubreCobroId: "kc", estado: "pendiente" });
  d.faltantes[0].cobertura = { tipo: "comensal", comensalId: "beto", cobroId: "kx" }; d.cobros.push(cob);
  assert.deepEqual(tarjetasCubrir(d, "ana").map((t) => [t.estado, t.quien]), [["en_curso", "Beto"]]);
  cob.estado = "pagado";
  assert.equal(tarjetasCubrir(d, "ana")[0].estado, "cubierto");
  assert.equal(estadoDeComensal(d, d.comensales[2]).detalle, "Lo cubrió Beto");
  d.faltantes[0].cobertura = { tipo: "tradicional", metodo: "efectivo" };
  assert.equal(estadoDeComensal(d, d.comensales[2]).detalle, "Cobrado en efectivo");
});

test("propina: leerPesos y bpsParaPropina reproducen el redondeo del backend", () => {
  assert.deepEqual(leerPesos("25,50"), { centavos: 2550 });
  assert.deepEqual(leerPesos("25.5"), { centavos: 2550 });
  assert.deepEqual(leerPesos(""), { centavos: 0 });
  assert.equal(leerPesos("-3").error, "negativo");
  assert.equal(leerPesos("abc").error, "invalido");
  assert.equal(leerPesos("1.234").error, "invalido");
  assert.equal(bpsParaPropina(18500, 1850), 1000);
  assert.equal(bpsParaPropina(18500, 0), 0);
  for (const c of [1850, 2000, 18500]) {
    const b = bpsParaPropina(18500, c);
    assert.equal(Math.floor((18500 * b + 5000) / 10000), c, `propina ${c}`);
  }
  // con $185.00 un punto base vale 1.85 centavos: algunos montos solo se alcanzan con 1 centavo de diferencia
  assert.ok(Math.abs(Math.floor((18500 * bpsParaPropina(18500, 2550) + 5000) / 10000) - 2550) <= 1);
  assert.equal(bpsParaPropina(18500, 20000), null);
  assert.equal(bpsParaPropina(0, 100), null);
});

test("datosDePago: solo enlaces http(s); QR como imagen o como texto", () => {
  assert.equal(datosDePago({ enlace: "javascript:alert(1)", qr: null }).enlace, null);
  assert.equal(datosDePago({ enlace: "https://pago.test/x", qr: null }).enlace, "https://pago.test/x");
  assert.equal(datosDePago({ enlace: null, qr: null }).hayAlgo, false);
  assert.equal(datosDePago({ enlace: null, qr: "00020101021226…" }).qrTexto, "00020101021226…");
  assert.match(datosDePago({ qr: "iVBORw0KGgoAAAANSUhEUg==" }).qrImagen, /^data:image\/png;base64,/);
  assert.equal(datosDePago({ qr: "data:image/svg+xml;base64,AAAA" }).qrImagen, null);
});

test("errorParaMostrar y segundosPara", () => {
  assert.equal(errorParaMostrar({ codigo: "pey_no_disponible" }).titulo, "No pudimos generar tu cobro");
  assert.equal(errorParaMostrar({ sinConexion: true }).titulo, "Sin conexión");
  assert.doesNotMatch(JSON.stringify(errorParaMostrar({ codigo: "algo_raro" })), /algo_raro/);
  assert.equal(segundosPara("2026-12-12T18:10:00.000Z", Date.parse("2026-12-12T18:00:00.000Z")), 600);
  assert.equal(segundosPara("2026-12-12T18:10:00.000Z", Date.parse("2026-12-12T19:00:00.000Z")), 0);
  assert.equal(pesos(20350), "$203.50");
});

test("qrMatriz: tamaño por versión, buscadores y módulos oscuros deterministas", () => {
  const m = qrMatriz("https://pago.test/abc");
  assert.equal(m.length, 25); // versión 2 (21 bytes)
  assert.equal(m[0].slice(0, 7).every(Boolean), true); // borde superior del buscador
  assert.equal(m[3][3], true); // centro del buscador
  assert.equal(m[m.length - 8][8], true); // módulo oscuro fijo
  assert.deepEqual(qrMatriz("hola"), qrMatriz("hola"));
  assert.equal(qrMatriz("a".repeat(300)).length, 4 * 13 + 17); // versión 13
  assert.throws(() => qrMatriz("a".repeat(900)));
  assert.match(qrTrazo(m), /^M\d+ \d+h1v1h-1z/);
});

test("avisoParaTodaLaMesa: dice qué pasó, y cuándo la parte no cambia", () => {
  const antes = mesaBase();
  // Postre sin reclamar → para toda la mesa: el monto de Ana no cambia, y el aviso lo explica.
  const igual = mesaBase({ articulos: antes.articulos.map((a) => (a.id === "postre" ? { ...a, paraTodaLaMesa: true } : a)) });
  const t = avisoParaTodaLaMesa(antes, igual, "postre", true, "ana");
  assert.match(t, /^Postre se divide entre los 3\./);
  assert.match(t, /Tu parte no cambia/);
  // Tacos de Ana → para toda la mesa: su parte baja de $185.00 a $140.00.
  const otra = mesaBase({ cuenta: { comensales: [{ ...antes.cuenta.comensales[0], consumoCentavos: 9500 }] } });
  assert.match(avisoParaTodaLaMesa(antes, otra, "tacos", true, "ana"), /Tu parte pasó de \$185\.00 a \$95\.00\./);
  // Un solo comensal: se dice claro.
  const solo = mesaBase({ comensales: [com("ana", "Ana", 1)] });
  assert.match(avisoParaTodaLaMesa(antes, solo, "postre", true, "ana"), /queda solo para ti/);
  assert.match(avisoParaTodaLaMesa(igual, antes, "postre", false, "ana"), /ya no es para toda la mesa/);
  assert.equal(avisoParaTodaLaMesa(antes, antes, "no-existe", true, "ana"), null);
});

test("link de pago: datosDePago da enlace https y sin QR; retornoDePago reconoce ?pago=ok y cancelado", () => {
  const p = datosDePago({ enlace: "https://app.pey.invalid/payment-link/L1", qr: null });
  assert.deepEqual([p.enlace, p.qrImagen, p.qrTexto, p.hayAlgo], ["https://app.pey.invalid/payment-link/L1", null, null, true]);
  assert.equal(retornoDePago("?pago=ok"), "ok");
  assert.equal(retornoDePago("?pago=cancelado"), "cancelado");
  assert.equal(retornoDePago("?pago=otro"), null);
  assert.equal(retornoDePago(""), null);
  assert.equal(retornoDePago(undefined), null);
});

test("celularValido: 10 dígitos con o sin separadores; todo lo demás es null", () => {
  assert.equal(celularValido("5500000000"), "5500000000");
  assert.equal(celularValido(" 55 0000-0000 "), "5500000000");
  assert.equal(celularValido("(55) 0000.0000"), "5500000000");
  for (const malo of ["", "12345", "55000000001", "+525500000000", "55000000ab", null, undefined]) assert.equal(celularValido(malo), null, String(malo));
});

test("errorParaMostrar: celular requerido, rechazado y solicitud vigente", () => {
  assert.equal(errorParaMostrar({ codigo: "celular_requerido" }).titulo, "Falta tu celular");
  assert.match(errorParaMostrar({ codigo: "celular_rechazado" }).texto, /otro número/);
  assert.equal(errorParaMostrar({ codigo: "cobro_vigente" }).titulo, "Tu solicitud sigue vigente");
});

test("R7 (#57): cobertura pendiente = cubriendo; pagada = cubierto; vencida = vencido", () => {
  const exp = cobro({ id: "kc", comensalId: "carla", estado: "expirado" });
  const cob = cobro({ id: "kx", comensalId: "ana", cubreCobroId: "kc", estado: "pendiente" });
  const d = mesaBase({ comensales: [com("ana", "Ana", 1, true), com("beto", "Beto", 2), com("carla", "Carla", 3, true)], cobros: [exp, cob], faltantes: [{ cobroId: "kc", comensalId: "carla", montoCentavos: 14300, cobertura: { tipo: "comensal", comensalId: "ana", cobroId: "kx" } }] });
  const v = { cobro: exp, cobros: [exp] };
  assert.equal(pantalla(d, v, "carla"), "cubriendo");
  const e = estadoDeComensal(d, d.comensales.find((c) => c.id === "carla"));
  assert.deepEqual([e.clave, e.texto, e.clase], ["cubriendo", "Cubriéndose", "pendiente"]);
  cob.estado = "pagado";
  assert.equal(pantalla(d, v, "carla"), "cubierto");
  assert.equal(estadoDeComensal(d, d.comensales.find((c) => c.id === "carla")).texto, "Pagado");
  cob.estado = "expirado"; d.faltantes[0].cobertura = null;
  assert.equal(pantalla(d, v, "carla"), "vencido");
});
