import { test } from "node:test";
import assert from "node:assert/strict";
import { abrirDb, sembrarPrueba } from "../db.ts";
import { crearApp } from "../pruebas-comensal.ts";
import type { PeticionCobro, PuertoCobros } from "./puertos.ts";
import type { EventoMesa } from "./eventos.ts";

const TOKEN = "token-de-prueba";
const mesero = { "x-panel-token": TOKEN };

function montar(limitePorMinuto?: number) {
  const creados: PeticionCobro[] = [];
  const cancelados: { cobroId: string; peyId: string | null }[] = [];
  const control = { falla: false };
  const puerto: PuertoCobros = {
    async crearCobro(p) {
      if (control.falla) throw new Error("Pey caído");
      creados.push(p);
      return { peyId: `pey-${p.cobroId}`, enlace: `https://pago.test/${p.cobroId}`, qr: `qr-${p.cobroId}` };
    },
    async cancelarCobro(p) {
      cancelados.push(p);
    },
  };
  const reloj = { t: Date.parse("2026-12-12T18:00:00.000Z") };
  const db = abrirDb(":memory:");
  const app = crearApp(db, { puerto, panelToken: TOKEN, limitePorMinuto, reloj: () => new Date(reloj.t) });
  const eventos: EventoMesa[] = [];
  const nombres = () => eventos.map((e) => e.nombre);
  return { app, db, creados, cancelados, control, reloj, eventos, nombres };
}
type Ctx = ReturnType<typeof montar>;

const llamar = async (c: Ctx, metodo: string, url: string, cuerpo?: unknown, cabeceras: Record<string, string> = {}) => {
  const r = await c.app.inject({ method: metodo as "GET", url, payload: cuerpo as object | undefined, headers: cabeceras });
  return { status: r.statusCode, json: r.body ? r.json() : null };
};

/** Mesa del caso §3.4 con Ana, Beto y Carla y sus reclamos. El postre queda sin reclamar. */
async function mesaTrio(c: Ctx, nombreMesa = "Mesa 4") {
  const lista: [string, number][] = [["tacos", 12000], ["hamburguesa", 15000], ["ensalada", 11000], ["nachos", 9000], ["postre", 6000]];
  const r = await llamar(c, "POST", "/api/mesas", { nombre: nombreMesa, articulos: lista.map(([nombre, montoCentavos]) => ({ nombre, montoCentavos })) }, mesero);
  assert.equal(r.status, 201);
  const mesa: string = r.json.mesa.id;
  c.app.servicio.bus.suscribir(mesa, (e) => c.eventos.push(e));
  const art: Record<string, string> = Object.fromEntries(r.json.articulos.map((a: { id: string; nombre: string }) => [a.nombre.toLowerCase(), a.id]));
  const com: Record<string, string> = {};
  for (const n of ["Ana", "Beto", "Carla"]) com[n] = (await llamar(c, "POST", `/api/mesas/${mesa}/comensales`, { nombre: n })).json.comensal.id;
  const reclamar = (quien: string, plato: string) => llamar(c, "PUT", `/api/mesas/${mesa}/comensales/${com[quien]}/reclamos/${art[plato]}`);
  for (const [q, p] of [["Ana", "tacos"], ["Beto", "hamburguesa"], ["Carla", "ensalada"], ["Ana", "nachos"], ["Beto", "nachos"]] as const) {
    assert.equal((await reclamar(q, p)).status, 200);
  }
  const listo = (quien: string) => llamar(c, "POST", `/api/mesas/${mesa}/comensales/${com[quien]}/listo`);
  const estado = async () => (await llamar(c, "GET", `/api/mesas/${mesa}`)).json;
  const cobroDe = async (n: string) => (await estado()).cobros.find((x: { comensalId: string }) => x.comensalId === com[n]).id as string;
  return { mesa, art, com, reclamar, listo, estado, cobroDe };
}

test("flujo completo §3.4 hasta el cierre R6, con eventos SSE", async () => {
  const c = montar();
  const { mesa, listo, estado, cobroDe } = await mesaTrio(c);
  const antes = await estado();
  assert.equal(antes.cuenta.totalCentavos, 58300);
  assert.equal(antes.mesa.estado, "abierta");

  for (const [n, esperado] of [["Ana", 20350], ["Beto", 23650], ["Carla", 14300]] as const) {
    const r = await listo(n);
    assert.equal(r.status, 201);
    assert.equal(r.json.cobro.montoCentavos, esperado);
    assert.equal(r.json.cobro.estado, "pendiente");
    assert.match(r.json.cobro.enlace, /^https:\/\/pago\.test\//);
  }
  assert.deepEqual(c.creados.map((p) => p.montoCentavos), [20350, 23650, 14300]);
  assert.equal(c.creados[0]!.concepto, "Mesa 4 · Ana");
  const publico = (await estado()).cobros[0];
  assert.equal(publico.enlace, undefined);
  assert.equal(publico.peyId, undefined);
  assert.equal((await estado()).mesa.estado, "pagando");

  assert.equal(c.app.servicio.registrarPago(await cobroDe("Ana"), "evt-1", { montoCentavos: 20350 }).mesaCerrada, false);
  assert.equal(c.app.servicio.registrarPago(await cobroDe("Beto"), "evt-2").mesaCerrada, false);
  const mitad = await estado();
  assert.equal(mitad.pagadoCentavos, 44000);
  assert.equal(mitad.faltaCentavos, 14300);
  assert.equal(mitad.cerrada, false);
  assert.equal((await llamar(c, "POST", `/api/mesas/${mesa}/cerrar`, {}, mesero)).json.codigo, "mesa_no_cubierta");

  assert.deepEqual(c.app.servicio.registrarPago(await cobroDe("Carla"), "evt-3"), { resultado: "aplicado", mesaCerrada: true });
  const fin = await estado();
  assert.equal(fin.mesa.estado, "cerrada");
  assert.equal(fin.pagadoCentavos, 58300);
  assert.ok(fin.mesa.cerradaEn);
  assert.equal((await llamar(c, "POST", `/api/mesas/${mesa}/comensales`, { nombre: "Dani" })).json.codigo, "mesa_cerrada");
  assert.equal((await llamar(c, "POST", `/api/mesas/${mesa}/cerrar`, {}, mesero)).status, 200);
  for (const n of ["comensal_unido", "reclamo_cambiado", "listo", "cobro_creado", "cobro_pagado", "mesa_cerrada"]) assert.ok(c.nombres().includes(n), n);
  assert.equal(c.nombres().filter((n) => n === "mesa_cerrada").length, 1);
});

test("un pago repetido no se aplica dos veces", async () => {
  const c = montar();
  const { listo, estado } = await mesaTrio(c);
  await listo("Ana");
  const cobroId = (await estado()).cobros[0].id;
  assert.equal(c.app.servicio.registrarPago(cobroId, "evt-1").resultado, "aplicado");
  const pagadoEn = (await estado()).cobros[0].pagadoEn;
  assert.equal(c.app.servicio.registrarPago(cobroId, "evt-1").resultado, "repetido");
  assert.equal(c.app.servicio.registrarPago(cobroId, "evt-otro").resultado, "duplicado");
  assert.equal((await estado()).cobros[0].pagadoEn, pagadoEn);
  assert.equal(c.nombres().filter((n) => n === "cobro_pagado").length, 1);
  assert.equal(c.app.servicio.registrarPago("no-existe", "evt-9").resultado, "no_encontrado");
  const nuevo = (await listo("Beto")).json.cobro.id;
  assert.equal(c.app.servicio.registrarPago(nuevo, "evt-11", { montoCentavos: 1 }).resultado, "monto_distinto");
  assert.equal((await estado()).cobros.find((x: { id: string }) => x.id === nuevo).estado, "pendiente");
});

test("el token del mesero protege las rutas del mesero; el comensal no lo necesita", async () => {
  const c = montar();
  assert.equal((await llamar(c, "POST", "/api/mesas", { nombre: "X" })).json.codigo, "token_invalido");
  assert.equal((await llamar(c, "POST", "/api/mesas", { nombre: "X" }, { "x-panel-token": "otro" })).status, 401);
  const { mesa, art } = await mesaTrio(c);
  const rutas: [string, string, unknown][] = [
    ["POST", `/api/mesas/${mesa}/articulos`, { nombre: "A", montoCentavos: 1 }],
    ["PATCH", `/api/mesas/${mesa}/articulos/${art.tacos}`, { montoCentavos: 1 }],
    ["DELETE", `/api/mesas/${mesa}/articulos/${art.tacos}`, undefined],
    ["POST", `/api/mesas/${mesa}/cerrar`, {}],
    ["POST", `/api/mesas/${mesa}/cobros/x/tradicional`, { metodo: "efectivo" }],
    ["POST", `/api/mesas/${mesa}/pagada-tradicional`, { metodo: "efectivo" }],
    ["DELETE", `/api/mesas/${mesa}`, undefined],
  ];
  for (const [m, u, cuerpo] of rutas) assert.equal((await llamar(c, m, u, cuerpo)).status, 401, `${m} ${u}`);
  assert.equal((await llamar(c, "GET", `/api/mesas/${mesa}`)).status, 200);
  const sin = crearApp(abrirDb(":memory:"));
  const r = await sin.inject({ method: "POST", url: "/api/mesas", payload: { nombre: "X" }, headers: mesero });
  assert.equal(r.statusCode, 503);
  assert.equal(r.json().codigo, "panel_sin_configurar");
});

test("validación: decimales, nombres vacíos y JSON roto dan 400; ids falsos dan 404", async () => {
  const c = montar();
  const { mesa } = await mesaTrio(c);
  const malo = (cuerpo: unknown) => llamar(c, "POST", `/api/mesas/${mesa}/articulos`, cuerpo, mesero);
  assert.equal((await malo({ nombre: "A", montoCentavos: 10.5 })).json.codigo, "peticion_invalida");
  assert.equal((await malo({ nombre: " ", montoCentavos: 10 })).status, 400);
  assert.equal((await malo({ nombre: "A", montoCentavos: -1 })).status, 400);
  const r = await c.app.inject({ method: "POST", url: `/api/mesas/${mesa}/articulos`, payload: "{no", headers: { ...mesero, "content-type": "application/json" } });
  assert.equal(r.statusCode, 400);
  assert.equal((await llamar(c, "PUT", `/api/mesas/${mesa}/comensales/zzz/propina`, { propinaBps: 1000 })).status, 403); // un comensal que no existe responde igual que uno ajeno: no se puede preguntar qué ids hay (#55)
  assert.equal((await llamar(c, "GET", "/api/mesas/nada")).status, 404);
});

test("propina editable (R4) y bloqueo al tocar Listo (R9)", async () => {
  const c = montar();
  const { mesa, com, listo, reclamar } = await mesaTrio(c);
  const url = `/api/mesas/${mesa}/comensales/${com.Ana}/propina`;
  assert.equal((await llamar(c, "PUT", url, { propinaBps: 0 })).json.cuenta.totalCentavos, 18500);
  assert.equal((await llamar(c, "PUT", url, { propinaBps: 20000 })).status, 400);
  await llamar(c, "PUT", url, { propinaBps: 1000 });
  assert.equal((await listo("Ana")).json.cobro.montoCentavos, 20350);
  assert.equal((await listo("Ana")).status, 200);
  assert.equal(c.creados.length, 1);
  assert.equal((await reclamar("Ana", "ensalada")).json.codigo, "seleccion_bloqueada");
  assert.equal((await llamar(c, "PUT", url, { propinaBps: 0 })).json.codigo, "seleccion_bloqueada");
});

test("R9: si cambia la cuenta se cancela el cobro y se regenera; con un pago de por medio se rechaza", async () => {
  const c = montar();
  const { mesa, com, art, listo, reclamar, estado } = await mesaTrio(c);
  const ana = (await listo("Ana")).json.cobro;
  const beto = (await listo("Beto")).json.cobro;

  assert.equal((await reclamar("Carla", "postre")).status, 200); // el postre deja de repartirse entre todos
  const e = await estado();
  assert.deepEqual(e.cobros.map((x: { estado: string }) => x.estado), ["cancelado", "cancelado"]);
  assert.deepEqual(e.comensales.map((x: { listo: boolean }) => x.listo), [false, false, false]);
  assert.deepEqual(c.cancelados.map((x) => x.cobroId).sort(), [ana.id, beto.id].sort());
  assert.ok(c.nombres().includes("cobro_cancelado") && c.nombres().includes("comensal_desbloqueado"));

  const nueva = (await listo("Ana")).json.cobro; // 20350 menos el tercio del postre ($20) y su propina ($2)
  assert.equal(nueva.montoCentavos, 20350 - 2000 - 200);
  assert.notEqual(nueva.id, ana.id);

  c.app.servicio.registrarPago(nueva.id, "evt-a");
  const rechazo = await llamar(c, "PUT", `/api/mesas/${mesa}/articulos/${art.nachos}/para-toda-la-mesa`, { comensalId: com.Carla, valor: true });
  assert.equal(rechazo.status, 409);
  assert.equal(rechazo.json.codigo, "cobro_pagado_bloquea");
  assert.equal((await estado()).articulos.find((a: { id: string }) => a.id === art.nachos).paraTodaLaMesa, false);
  assert.equal((await llamar(c, "POST", `/api/mesas/${mesa}/comensales/${com.Ana}/desbloquear`)).json.codigo, "cobro_pagado_bloquea");
});

test("desbloquear cancela el cobro pendiente y permite regenerarlo", async () => {
  const c = montar();
  const { mesa, com, listo, reclamar, estado } = await mesaTrio(c);
  const a = (await listo("Ana")).json.cobro;
  const d = await llamar(c, "POST", `/api/mesas/${mesa}/comensales/${com.Ana}/desbloquear`);
  assert.equal(d.json.cobroCancelado, a.id);
  assert.deepEqual(c.cancelados.map((x) => x.cobroId), [a.id]);
  assert.equal((await reclamar("Ana", "ensalada")).status, 200);
  assert.equal((await estado()).mesa.estado, "abierta");
  assert.notEqual((await listo("Ana")).json.cobro.id, a.id);
});

test("R2: 'para toda la mesa' reparte entre todos y rechaza reclamos", async () => {
  const c = montar();
  const { mesa, com, art, reclamar, estado } = await mesaTrio(c);
  const r = await llamar(c, "PUT", `/api/mesas/${mesa}/articulos/${art.nachos}/para-toda-la-mesa`, { comensalId: com.Ana, valor: true });
  assert.equal(r.json.articulo.paraTodaLaMesa, true);
  const e = await estado();
  assert.equal(e.reclamos.filter((x: { articuloId: string }) => x.articuloId === art.nachos).length, 0);
  assert.equal(e.cuenta.comensales[0].partes.find((p: { nombre: string }) => p.nombre === "nachos").origen, "mesa");
  assert.equal((await reclamar("Ana", "nachos")).json.codigo, "articulo_para_la_mesa");
});

test("R7: vence a los 10 min; otro lo cubre; el mesero cobra a la antigua; la mesa cierra", async () => {
  const c = montar();
  const { mesa, com, listo, estado, cobroDe } = await mesaTrio(c);
  for (const n of ["Ana", "Beto", "Carla"]) await listo(n);
  const [ana, beto, carla] = [await cobroDe("Ana"), await cobroDe("Beto"), await cobroDe("Carla")];
  c.app.servicio.registrarPago(ana, "e1");

  c.reloj.t += 9 * 60_000;
  assert.equal((await estado()).cobros[2].estado, "pendiente");
  c.reloj.t += 61_000;
  const v = await estado();
  assert.deepEqual(v.cobros.map((x: { estado: string }) => x.estado), ["pagado", "expirado", "expirado"]);
  assert.equal(c.cancelados.length, 2);
  assert.deepEqual(v.faltantes.map((f: { comensalId: string }) => f.comensalId), [com.Beto, com.Carla]);
  assert.equal(v.faltaCentavos, 23650 + 14300);

  const cu = await llamar(c, "POST", `/api/mesas/${mesa}/cobros/${carla}/cubrir`, { comensalId: com.Ana });
  assert.equal(cu.status, 201);
  assert.equal(cu.json.cobro.montoCentavos, 14300);
  assert.equal(cu.json.cobro.cubreCobroId, carla);
  assert.equal(cu.json.faltante.cobertura.tipo, "comensal");
  assert.equal((await llamar(c, "POST", `/api/mesas/${mesa}/cobros/${carla}/cubrir`, { comensalId: com.Beto })).json.codigo, "faltante_invalido");
  assert.equal((await llamar(c, "POST", `/api/mesas/${mesa}/cobros/${carla}/tradicional`, { metodo: "efectivo" }, mesero)).json.codigo, "faltante_invalido");
  assert.equal((await llamar(c, "POST", `/api/mesas/${mesa}/cobros/${ana}/cubrir`, { comensalId: com.Ana })).json.codigo, "faltante_invalido");

  const t = await llamar(c, "POST", `/api/mesas/${mesa}/cobros/${beto}/tradicional`, { metodo: "efectivo" }, mesero);
  assert.equal(t.status, 200);
  assert.equal(t.json.mesaCerrada, false);
  assert.deepEqual(t.json.faltante.cobertura, { tipo: "tradicional", metodo: "efectivo" });
  assert.equal((await estado()).mesa.estado, "pagando");

  assert.equal(c.app.servicio.registrarPago(cu.json.cobro.id, "e2").mesaCerrada, true);
  const fin = await estado();
  assert.equal(fin.mesa.estado, "cerrada");
  assert.equal(fin.pagadoCentavos, 58300);
  assert.ok(["cobro_expirado", "faltante_cubierto", "mesa_cerrada"].every((n) => c.nombres().includes(n)));

  // Beto paga tarde un cobro que el mesero ya cobró en efectivo: no cuenta y requiere reembolso.
  assert.equal(c.app.servicio.registrarPago(beto, "e3").resultado, "aplicado");
  const tarde = (await estado()).cobros.find((x: { id: string }) => x.id === beto);
  assert.equal(tarde.estado, "pagado");
  assert.equal(tarde.requiereReembolso, true);
});

test("R7: si el cobro de cobertura vence, el faltante queda libre; un pago tardío del faltante cuenta", async () => {
  const c = montar();
  const { mesa, com, listo, estado, cobroDe } = await mesaTrio(c);
  for (const n of ["Ana", "Beto", "Carla"]) await listo(n);
  const carla = await cobroDe("Carla");
  c.app.servicio.registrarPago(await cobroDe("Ana"), "e1");
  c.app.servicio.registrarPago(await cobroDe("Beto"), "e2");
  c.reloj.t += 11 * 60_000;
  const cu = await llamar(c, "POST", `/api/mesas/${mesa}/cobros/${carla}/cubrir`, { comensalId: com.Ana });
  assert.equal(cu.status, 201);
  c.reloj.t += 11 * 60_000;
  const v = await estado();
  assert.equal(v.cobros.find((x: { id: string }) => x.id === cu.json.cobro.id).estado, "expirado");
  assert.equal(v.faltantes.find((f: { comensalId: string }) => f.comensalId === com.Carla).cobertura, null);
  assert.deepEqual(c.app.servicio.registrarPago(carla, "e3"), { resultado: "aplicado", mesaCerrada: true });
  assert.equal((await estado()).cobros.find((x: { id: string }) => x.id === carla).requiereReembolso, false);
});

test("R7 (#57): con la cobertura pendiente la parte sigue faltando y la mesa no cierra; vencida, otro puede volver a cubrir", async () => {
  const c = montar();
  const { mesa, com, listo, estado, cobroDe } = await mesaTrio(c);
  for (const n of ["Ana", "Beto", "Carla"]) await listo(n);
  const carla = await cobroDe("Carla");
  c.app.servicio.registrarPago(await cobroDe("Ana"), "e1");
  c.app.servicio.registrarPago(await cobroDe("Beto"), "e2");
  c.reloj.t += 11 * 60_000;
  const cu = await llamar(c, "POST", `/api/mesas/${mesa}/cobros/${carla}/cubrir`, { comensalId: com.Ana });
  const pend = await estado();
  assert.equal(pend.mesa.estado, "pagando");
  assert.equal(pend.faltaCentavos, 14300);
  assert.equal(pend.cobros.find((x: { id: string }) => x.id === cu.json.cobro.id).estado, "pendiente");
  assert.equal(pend.faltantes[0].cobertura.comensalId, com.Ana);
  c.reloj.t += 11 * 60_000;
  const venc = await estado();
  assert.equal(venc.faltantes[0].cobertura, null);
  assert.equal(venc.mesa.estado, "pagando");
  const otra = await llamar(c, "POST", `/api/mesas/${mesa}/cobros/${carla}/cubrir`, { comensalId: com.Beto });
  assert.equal(otra.status, 201);
  assert.equal(c.app.servicio.registrarPago(otra.json.cobro.id, "e4").mesaCerrada, true);
});

test("si el puerto falla: 502, el cobro queda en error y el comensal puede reintentar", async () => {
  const c = montar();
  const { listo, estado } = await mesaTrio(c);
  c.control.falla = true;
  const r = await listo("Ana");
  assert.equal(r.status, 502);
  assert.equal(r.json.codigo, "pey_no_disponible");
  const e = await estado();
  assert.equal(e.cobros[0].estado, "error");
  assert.equal(e.comensales[0].listo, false);
  assert.equal(e.faltantes.length, 0);
  c.control.falla = false;
  assert.equal((await listo("Ana")).status, 201);
});

test("la mesa no cierra sola antes de que se unan los comensales esperados", async () => {
  const c = montar();
  const m = (await llamar(c, "POST", "/api/mesas", { nombre: "M", comensalesEsperados: 2, articulos: [{ nombre: "A", montoCentavos: 1000 }] }, mesero)).json.mesa.id;
  const ana = (await llamar(c, "POST", `/api/mesas/${m}/comensales`, { nombre: "Ana" })).json.comensal.id;
  const cobro = (await llamar(c, "POST", `/api/mesas/${m}/comensales/${ana}/listo`)).json.cobro;
  assert.equal(c.app.servicio.registrarPago(cobro.id, "e1").mesaCerrada, false);
  assert.equal((await llamar(c, "GET", `/api/mesas/${m}`)).json.mesa.estado, "pagando");
  assert.equal((await llamar(c, "POST", `/api/mesas/${m}/cerrar`, {}, mesero)).status, 200);
});

test("un comensal sin consumo y con propina 0 no genera cobro y cuenta como satisfecho", async () => {
  const c = montar();
  const m = (await llamar(c, "POST", "/api/mesas", { nombre: "M", articulos: [{ nombre: "A", montoCentavos: 1000 }] }, mesero)).json.mesa.id;
  const ana = (await llamar(c, "POST", `/api/mesas/${m}/comensales`, { nombre: "Ana" })).json.comensal.id;
  const beto = (await llamar(c, "POST", `/api/mesas/${m}/comensales`, { nombre: "Beto" })).json.comensal.id;
  const art = (await llamar(c, "GET", `/api/mesas/${m}`)).json.articulos[0].id;
  await llamar(c, "PUT", `/api/mesas/${m}/comensales/${ana}/reclamos/${art}`);
  await llamar(c, "PUT", `/api/mesas/${m}/comensales/${beto}/propina`, { propinaBps: 0 });
  // El artículo es solo de Ana; Beto no consume nada.
  const cb = await llamar(c, "POST", `/api/mesas/${m}/comensales/${beto}/listo`);
  assert.equal(cb.status, 201);
  assert.equal(cb.json.cobro, null);
  const ca = (await llamar(c, "POST", `/api/mesas/${m}/comensales/${ana}/listo`)).json.cobro;
  assert.equal(c.app.servicio.registrarPago(ca.id, "e1").mesaCerrada, true);
});

test("la vista propia incluye enlace y QR; la pública no", async () => {
  const c = montar();
  const { mesa, com, listo } = await mesaTrio(c);
  await listo("Ana");
  const mio = (await llamar(c, "GET", `/api/mesas/${mesa}/comensales/${com.Ana}`)).json;
  assert.match(mio.cobro.enlace, /^https:/);
  assert.equal(mio.cuenta.totalCentavos, 20350);
  assert.equal(mio.cobro.peyId, undefined);
});

test("SSE: GET /eventos entrega eventos con nombre", async () => {
  const c = montar();
  const { mesa, com, art } = await mesaTrio(c);
  await c.app.listen({ port: 0, host: "127.0.0.1" });
  const { port } = c.app.server.address() as { port: number };
  const abort = new AbortController();
  const res = await fetch(`http://127.0.0.1:${port}/api/mesas/${mesa}/eventos`, { signal: abort.signal });
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type") ?? "", /text\/event-stream/);
  const lector = res.body!.getReader();
  let texto = "";
  const leerHasta = async (patron: RegExp) => {
    while (!patron.test(texto)) texto += new TextDecoder().decode((await lector.read()).value);
  };
  await leerHasta(/event: conectado/);
  await llamar(c, "DELETE", `/api/mesas/${mesa}/comensales/${com.Ana}/reclamos/${art.tacos}`);
  await leerHasta(/event: reclamo_cambiado\ndata: .*"reclamado":false/);
  abort.abort();
  await c.app.close();
});

// ---------- R6 con pagos tardíos (requiereReembolso) ----------

/** Ana paga; Beto vence (faltante); Carla paga o no según `carlaListo`. Devuelve ayudas. */
async function conFaltanteDeBeto(carlaListo: boolean) {
  const c = montar();
  const m = await mesaTrio(c);
  await m.listo("Ana");
  await m.listo("Beto");
  if (carlaListo) await m.listo("Carla");
  const beto = await m.cobroDe("Beto");
  c.app.servicio.registrarPago(await m.cobroDe("Ana"), "e-ana");
  if (carlaListo) c.app.servicio.registrarPago(await m.cobroDe("Carla"), "e-carla");
  c.reloj.t += 11 * 60_000;
  const coherente = async () => {
    const v = await m.estado();
    assert.equal(v.pagadoCentavos + v.faltaCentavos, v.cuenta.totalCentavos, "pagado + falta debe sumar la cuenta con propinas");
    return v;
  };
  return { c, m, beto, coherente };
}

test("tardío sobre faltante ya cobrado de forma tradicional: la mesa cerrada cuenta el tradicional, no el tardío", async () => {
  const { c, m, beto, coherente } = await conFaltanteDeBeto(true);
  const t = await llamar(c, "POST", `/api/mesas/${m.mesa}/cobros/${beto}/tradicional`, { metodo: "efectivo" }, mesero);
  assert.equal(t.json.mesaCerrada, true);
  const antes = await coherente();
  assert.equal(antes.pagadoCentavos, 58300);

  assert.equal(c.app.servicio.registrarPago(beto, "e-tarde").resultado, "aplicado");
  const v = await coherente();
  assert.equal(v.cerrada, true);
  assert.equal(v.pagadoCentavos, 58300);
  assert.equal(v.faltaCentavos, 0);
  assert.equal(v.cobros.find((x: { id: string }) => x.id === beto).requiereReembolso, true);
  assert.equal(v.faltantes.find((f: { cobroId: string }) => f.cobroId === beto)?.cobertura.tipo, "tradicional");
});

test("tardío sobre faltante cobrado de forma tradicional con la mesa aún abierta: pagado y falta siguen coherentes", async () => {
  const { c, m, beto, coherente } = await conFaltanteDeBeto(false);
  await llamar(c, "POST", `/api/mesas/${m.mesa}/cobros/${beto}/tradicional`, { metodo: "tarjeta" }, mesero);
  const antes = await coherente();
  assert.equal(antes.cerrada, false);
  assert.equal(c.app.servicio.registrarPago(beto, "e-tarde").mesaCerrada, false);
  const v = await coherente();
  assert.equal(v.pagadoCentavos, antes.pagadoCentavos);
  assert.equal(v.faltaCentavos, antes.faltaCentavos);
  assert.equal(v.pagadoCentavos, 20350 + 23650);
  // El tradicional sigue contando y no se puede desbloquear a Beto.
  const d = await llamar(c, "POST", `/api/mesas/${m.mesa}/comensales/${m.com.Beto}/desbloquear`);
  assert.equal(d.json.codigo, "cobro_pagado_bloquea");
});

test("tardío sobre faltante cubierto por otro comensal: cuenta el cobro de cobertura", async () => {
  const { c, m, beto, coherente } = await conFaltanteDeBeto(true);
  const cu = await llamar(c, "POST", `/api/mesas/${m.mesa}/cobros/${beto}/cubrir`, { comensalId: m.com.Ana });
  assert.equal(cu.status, 201);
  // Tardío mientras la cobertura sigue pendiente: no cuenta, el faltante sigue en pie.
  c.app.servicio.registrarPago(beto, "e-tarde");
  const medio = await coherente();
  assert.equal(medio.cerrada, false);
  assert.equal(medio.faltaCentavos, 23650);
  assert.equal(c.app.servicio.registrarPago(cu.json.cobro.id, "e-cob").mesaCerrada, true);
  const v = await coherente();
  assert.equal(v.cerrada, true);
  assert.equal(v.pagadoCentavos, 58300);
  assert.equal(v.faltaCentavos, 0);
});

test("tardío sobre un cobro cancelado: requiere reembolso y no cuenta", async () => {
  const c = montar();
  const m = await mesaTrio(c);
  for (const n of ["Ana", "Beto", "Carla"]) await m.listo(n);
  const beto = await m.cobroDe("Beto");
  await llamar(c, "POST", `/api/mesas/${m.mesa}/comensales/${m.com.Beto}/desbloquear`);
  assert.equal((await m.estado()).cobros.find((x: { id: string }) => x.id === beto).estado, "cancelado");
  c.app.servicio.registrarPago(await m.cobroDe("Ana"), "e1");
  c.app.servicio.registrarPago(await m.cobroDe("Carla"), "e2");
  c.app.servicio.registrarPago(beto, "e3");
  const v = await m.estado();
  assert.equal(v.cobros.find((x: { id: string }) => x.id === beto).requiereReembolso, true);
  assert.equal(v.cerrada, false);
  assert.equal(v.pagadoCentavos, 20350 + 14300);
  assert.equal(v.faltaCentavos, 23650);
});

test("tardío antes del cierre, sobre faltante sin cobertura, sí cuenta (no hace falta reembolso)", async () => {
  const { c, m, beto, coherente } = await conFaltanteDeBeto(true);
  assert.deepEqual(c.app.servicio.registrarPago(beto, "e-tarde"), { resultado: "aplicado", mesaCerrada: true });
  const v = await coherente();
  assert.equal(v.pagadoCentavos, 58300);
  assert.equal(v.cobros.find((x: { id: string }) => x.id === beto).requiereReembolso, false);
  void m;
});

// ---------- rutas aditivas v1.3 ----------

test("GET /api/panel/sesion: 200 con token bueno, 401 sin token o malo, 503 sin PANEL_TOKEN", async () => {
  const c = montar();
  assert.deepEqual((await llamar(c, "GET", "/api/panel/sesion", undefined, mesero)).json, { ok: true });
  assert.equal((await llamar(c, "GET", "/api/panel/sesion")).status, 401);
  assert.equal((await llamar(c, "GET", "/api/panel/sesion", undefined, { "x-panel-token": "otro" })).json.codigo, "token_invalido");
  const sin = crearApp(abrirDb(":memory:"), { puerto: { async crearCobro() { throw new Error("no"); }, async cancelarCobro() {} } });
  assert.equal((await sin.inject({ method: "GET", url: "/api/panel/sesion", headers: mesero })).statusCode, 503);
});

test("POST …/cobros/:cobro/reembolsado: marca el pago tardío, es idempotente y emite un solo evento", async () => {
  const { c, m, beto } = await conFaltanteDeBeto(true);
  const url = `/api/mesas/${m.mesa}/cobros/${beto}/reembolsado`;
  assert.equal((await llamar(c, "POST", url)).status, 401);
  assert.equal((await llamar(c, "POST", url, {}, mesero)).json.codigo, "reembolso_invalido"); // aún no pagó
  await llamar(c, "POST", `/api/mesas/${m.mesa}/cobros/${beto}/tradicional`, { metodo: "efectivo" }, mesero);
  c.app.servicio.registrarPago(beto, "e-tarde");
  const r1 = await llamar(c, "POST", url, {}, mesero);
  assert.equal(r1.status, 200);
  assert.equal(r1.json.cobro.requiereReembolso, true);
  assert.equal(r1.json.cobro.reembolsadoEn, "2026-12-12T18:11:00.000Z");
  c.reloj.t += 60_000;
  const r2 = await llamar(c, "POST", url, {}, mesero);
  assert.equal(r2.json.cobro.reembolsadoEn, r1.json.cobro.reembolsadoEn);
  assert.equal(c.nombres().filter((n) => n === "reembolso_resuelto").length, 1);
  assert.equal((await m.estado()).cobros.find((x: { id: string }) => x.id === beto).reembolsadoEn, r1.json.cobro.reembolsadoEn);
  // Un cobro que sí contó no lo requería; uno inexistente es 404.
  assert.equal((await llamar(c, "POST", `/api/mesas/${m.mesa}/cobros/${await m.cobroDe("Ana")}/reembolsado`, {}, mesero)).status, 409);
  assert.equal((await llamar(c, "POST", `/api/mesas/${m.mesa}/cobros/nada/reembolsado`, {}, mesero)).status, 404);
});

test("GET /api/mesas: lista las más recientes primero con avance, límite y token", async () => {
  const c = montar();
  assert.equal((await llamar(c, "GET", "/api/mesas")).status, 401);
  assert.deepEqual((await llamar(c, "GET", "/api/mesas", undefined, mesero)).json, { mesas: [] });
  const m = await mesaTrio(c);
  await m.listo("Ana");
  c.app.servicio.registrarPago(await m.cobroDe("Ana"), "e1");
  c.reloj.t += 1000;
  const otra = (await llamar(c, "POST", "/api/mesas", { nombre: "Mesa 9" }, mesero)).json.mesa.id;
  const r = await llamar(c, "GET", "/api/mesas", undefined, mesero);
  assert.deepEqual(r.json.mesas.map((x: { id: string }) => x.id), [otra, m.mesa]);
  assert.deepEqual(r.json.mesas[0], { id: otra, nombre: "Mesa 9", estado: "abierta", creadaEn: "2026-12-12T18:00:01.000Z", comensales: 0, pagadoCentavos: 0, faltaCentavos: 0 });
  assert.deepEqual(
    { n: r.json.mesas[1].comensales, p: r.json.mesas[1].pagadoCentavos, f: r.json.mesas[1].faltaCentavos, e: r.json.mesas[1].estado },
    { n: 3, p: 20350, f: 58300 - 20350, e: "pagando" },
  );
  assert.equal((await llamar(c, "GET", "/api/mesas?limite=1", undefined, mesero)).json.mesas.length, 1);
  for (const l of ["0", "101", "x", "-1"]) assert.equal((await llamar(c, "GET", `/api/mesas?limite=${l}`, undefined, mesero)).status, 400);
});

test("propina: acepta propinaBps o propinaCentavos (exactamente uno) y guarda el monto exacto", async () => {
  const c = montar();
  const m = await mesaTrio(c);
  const url = `/api/mesas/${m.mesa}/comensales/${m.com.Ana}/propina`;
  const cero = await llamar(c, "PUT", url, { propinaBps: 0 });
  assert.equal(cero.json.cuenta.propinaCentavos, 0);
  const r = await llamar(c, "PUT", url, { propinaCentavos: 1234 }); // consumo 18500: 12.34 no es un bps entero
  assert.equal(r.status, 200);
  assert.equal(r.json.cuenta.propinaCentavos, 1234);
  assert.equal(r.json.cuenta.totalCentavos, 18500 + 1234);
  assert.equal(r.json.comensal.propinaFijaCentavos, 1234);
  assert.equal((await m.estado()).cuenta.propinaCentavos, 1234 + 2150 + 1300);
  const ok = await m.listo("Ana");
  assert.equal(ok.json.cobro.montoCentavos, 19734);
  assert.equal(ok.json.cobro.propinaCentavos, 1234);
  // Volver a porcentaje suelta el monto exacto.
  await llamar(c, "PUT", `/api/mesas/${m.mesa}/comensales/${m.com.Beto}/propina`, { propinaCentavos: 5 });
  const v = await llamar(c, "PUT", `/api/mesas/${m.mesa}/comensales/${m.com.Beto}/propina`, { propinaBps: 1000 });
  assert.equal(v.json.comensal.propinaFijaCentavos, null);
  assert.equal(v.json.cuenta.propinaCentavos, 2150);
  for (const malo of [{}, { propinaBps: 1000, propinaCentavos: 100 }, { propinaCentavos: -1 }, { propinaCentavos: 1.5 }, { propinaCentavos: "5" }, { propinaCentavos: 10_000_001 }]) {
    assert.equal((await llamar(c, "PUT", `/api/mesas/${m.mesa}/comensales/${m.com.Carla}/propina`, malo)).status, 400, JSON.stringify(malo));
  }
  assert.equal((await llamar(c, "PUT", url, { propinaCentavos: 1 })).json.codigo, "seleccion_bloqueada");
});

test("migración v1 → v7 conserva los datos y agrega las columnas", async () => {
  const { DatabaseSync } = await import("node:sqlite");
  const { mkdtempSync, rmSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const dir = mkdtempSync(join(tmpdir(), "mesa-mig-"));
  try {
    const ruta = join(dir, "v1.db");
    const nueva = abrirDb(ruta);
    // Simula una base v1: quita las columnas nuevas y baja la versión.
    nueva.exec("ALTER TABLE articulos DROP COLUMN menu_id; DROP TABLE menu; DROP TABLE pos_config; DROP TABLE llaves_mesa; DROP TABLE marca_guardada; DROP TABLE alertas_pago; ALTER TABLE cobros DROP COLUMN reembolsado_en; ALTER TABLE cobros DROP COLUMN medio; ALTER TABLE cobros DROP COLUMN codi_id; ALTER TABLE cobros DROP COLUMN celular_final; ALTER TABLE cobros DROP COLUMN comision_centavos; ALTER TABLE cobros DROP COLUMN rastreo; ALTER TABLE cobros DROP COLUMN banco_pagador; ALTER TABLE cobros DROP COLUMN pey_transaccion_id; ALTER TABLE cobros DROP COLUMN metodo_pago; ALTER TABLE cobros DROP COLUMN pagado_pey_en; ALTER TABLE comensales DROP COLUMN propina_fija_centavos; PRAGMA user_version = 1;");
    nueva.prepare("INSERT INTO mesas (id, nombre, estado, creada_en) VALUES ('m1','Vieja','abierta','2026-12-01T00:00:00.000Z')").run();
    nueva.close();
    const db = abrirDb(ruta);
    assert.equal((db.prepare("PRAGMA user_version").get() as { user_version: number }).user_version, 13);
    assert.doesNotThrow(() => db.prepare("SELECT rastreo, banco_pagador, pey_transaccion_id, metodo_pago, pagado_pey_en FROM cobros").all());
    assert.doesNotThrow(() => db.prepare("SELECT medio, codi_id, celular_final, comision_centavos FROM cobros").all());
    assert.doesNotThrow(() => db.prepare("SELECT 1 FROM alertas_pago").all());
    assert.equal((db.prepare("SELECT nombre FROM mesas WHERE id='m1'").get() as { nombre: string }).nombre, "Vieja");
    assert.doesNotThrow(() => db.prepare("SELECT reembolsado_en FROM cobros").all());
    assert.doesNotThrow(() => db.prepare("SELECT propina_fija_centavos FROM comensales").all());
    db.close();
    void DatabaseSync;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("B2: otro pago (otro webhook-id) al mismo cobro pagado es duplicado: alerta, evento SSE, no cuenta para R6 y se marca reembolsado", async () => {
  const c = montar();
  const m = await mesaTrio(c);
  await m.listo("Ana");
  const ana = await m.cobroDe("Ana");
  assert.equal(c.app.servicio.registrarPago(ana, "a1").resultado, "aplicado");
  const antes = await m.estado();
  assert.equal(c.app.servicio.registrarPago(ana, "a2", { montoCentavos: 20350 }).resultado, "duplicado");
  assert.equal(c.app.servicio.registrarPago(ana, "a2", { montoCentavos: 20350 }).resultado, "repetido"); // mismo webhook-id: idempotente
  const d = await m.estado();
  assert.equal(d.alertasPago.length, 1);
  assert.deepEqual({ ...d.alertasPago[0], recibidoEn: "x" }, { eventoId: "a2", cobroId: ana, comensalId: m.com.Ana, tipo: "duplicado", montoCentavos: 20350, esperadoCentavos: 20350, recibidoEn: "x", resueltaEn: null });
  assert.equal(d.pagadoCentavos, antes.pagadoCentavos);
  assert.equal(d.cobros[0].pagadoEn, antes.cobros[0].pagadoEn);
  assert.equal(c.nombres().filter((n) => n === "pago_duplicado").length, 1);
  const url = `/api/mesas/${m.mesa}/alertas/a2/resuelta`;
  assert.equal((await llamar(c, "POST", url)).status, 401);
  const r1 = await llamar(c, "POST", url, {}, mesero);
  assert.ok(r1.json.alerta.resueltaEn);
  assert.equal((await llamar(c, "POST", url, {}, mesero)).json.alerta.resueltaEn, r1.json.alerta.resueltaEn);
  assert.equal(c.nombres().filter((n) => n === "alerta_pago_resuelta").length, 1);
  assert.equal((await llamar(c, "POST", `/api/mesas/${m.mesa}/alertas/nada/resuelta`, {}, mesero)).status, 404);
});

test("I3: monto distinto deja una alerta visible en GET de la mesa y no marca pagado", async () => {
  const c = montar();
  const m = await mesaTrio(c);
  const beto = (await m.listo("Beto")).json.cobro.id;
  assert.equal(c.app.servicio.registrarPago(beto, "m1", { montoCentavos: 1 }).resultado, "monto_distinto");
  const d = await m.estado();
  assert.equal(d.cobros.find((x: { id: string }) => x.id === beto).estado, "pendiente");
  assert.equal(d.alertasPago[0].tipo, "monto_distinto");
  assert.equal(d.alertasPago[0].montoCentavos, 1);
  assert.equal(d.alertasPago[0].esperadoCentavos, 23650);
  assert.equal(c.nombres().filter((n) => n === "pago_monto_distinto").length, 1);
});

test("I2: listo, desbloquear y cubrir tienen límite por minuto (429) que se libera con la ventana", async () => {
  const c = montar(3);
  const m = await mesaTrio(c);
  const url = `/api/mesas/${m.mesa}/comensales/${m.com.Ana}/desbloquear`;
  for (let i = 0; i < 3; i++) assert.notEqual((await llamar(c, "POST", url)).status, 429);
  const r = await llamar(c, "POST", url);
  assert.equal(r.status, 429);
  assert.equal(r.json.codigo, "demasiadas_peticiones");
  assert.equal((await llamar(c, "POST", `/api/mesas/${m.mesa}/comensales/${m.com.Ana}/listo`)).status < 400, true); // otra ruta, su propia cuenta
  c.reloj.t += 61_000;
  assert.notEqual((await llamar(c, "POST", url)).status, 429);
});

test("propinaCentavos: el tope es 10 000 000", async () => {
  const c = montar();
  const m = await mesaTrio(c);
  const url = `/api/mesas/${m.mesa}/comensales/${m.com.Ana}/propina`;
  assert.equal((await llamar(c, "PUT", url, { propinaCentavos: 10_000_001 })).status, 400);
  assert.equal((await llamar(c, "PUT", url, { propinaCentavos: 10_000_000 })).status, 200);
});

test("marcar la mesa como pagada: 1 pagado por CoDi, 1 pendiente y 1 sin Listo; cierra y suma 58300", async () => {
  const c = montar();
  const m = await mesaTrio(c);
  await m.listo("Ana");
  await m.listo("Beto");
  const ana = await m.cobroDe("Ana");
  const beto = await m.cobroDe("Beto");
  assert.equal(c.app.servicio.registrarPago(ana, "e-ana").resultado, "aplicado");
  const url = `/api/mesas/${m.mesa}/pagada-tradicional`;
  assert.equal((await llamar(c, "POST", url, { metodo: "cheque" }, mesero)).status, 400);
  const r = await llamar(c, "POST", url, { metodo: "efectivo" }, mesero);
  assert.equal(r.status, 200);
  assert.equal(r.json.mesaCerrada, true);
  assert.equal(r.json.registradoCentavos, 23650 + 14300);
  assert.deepEqual(r.json.comensales.map((x: { comensalId: string }) => x.comensalId), [m.com.Beto, m.com.Carla]);
  const v = await m.estado();
  assert.equal(v.cerrada, true);
  assert.equal(v.pagadoCentavos, 58300);
  assert.equal(v.faltaCentavos, 0);
  assert.equal(v.cobros.find((x: { id: string }) => x.id === ana).estado, "pagado");
  assert.equal(v.cobros.find((x: { id: string }) => x.id === beto).estado, "expirado");
  assert.deepEqual(c.cancelados.map((x) => x.cobroId), [beto]);
  assert.ok(c.nombres().includes("mesa_cerrada"));
  assert.equal(c.eventos.filter((e) => e.nombre === "faltante_cubierto").length, 2);
  // Repetirlo no cambia nada.
  const otra = await llamar(c, "POST", url, { metodo: "tarjeta" }, mesero);
  assert.equal(otra.status, 409);
  assert.equal(otra.json.codigo, "mesa_cerrada");
  assert.equal((await m.estado()).pagadoCentavos, 58300);
  // Un pago tardío del QR de Beto queda para reembolso y no cambia las cifras.
  assert.equal(c.app.servicio.registrarPago(beto, "e-tarde").resultado, "aplicado");
  const t = await m.estado();
  assert.equal(t.pagadoCentavos, 58300);
  assert.equal(t.cobros.find((x: { id: string }) => x.id === beto).requiereReembolso, true);
});

test("marcar como pagada: sin comensales da 409 y un faltante ya cubierto por otro comensal se sustituye", async () => {
  const c = montar();
  const vacia = (await llamar(c, "POST", "/api/mesas", { nombre: "Vacía" }, mesero)).json.mesa.id;
  const r = await llamar(c, "POST", `/api/mesas/${vacia}/pagada-tradicional`, { metodo: "efectivo" }, mesero);
  assert.deepEqual([r.status, r.json.codigo], [409, "mesa_sin_comensales"]);

  const m = await mesaTrio(c);
  await m.listo("Ana");
  await m.listo("Beto");
  await m.listo("Carla");
  const [ana, beto, carla] = [await m.cobroDe("Ana"), await m.cobroDe("Beto"), await m.cobroDe("Carla")];
  c.app.servicio.registrarPago(ana, "e1");
  c.app.servicio.registrarPago(carla, "e2");
  c.reloj.t += 11 * 60_000;
  assert.equal((await llamar(c, "POST", `/api/mesas/${m.mesa}/cobros/${beto}/cubrir`, { comensalId: m.com.Ana })).status, 201);
  const ok = await llamar(c, "POST", `/api/mesas/${m.mesa}/pagada-tradicional`, { metodo: "tarjeta" }, mesero);
  assert.equal(ok.status, 200);
  assert.equal(ok.json.mesaCerrada, true);
  assert.equal((await m.estado()).pagadoCentavos, 58300);
});

test("eliminar mesa: la sembrada demo (pagado sin pey_id) y una de prueba desaparecen de la lista", async () => {
  const db = abrirDb(":memory:");
  sembrarPrueba(db);
  const c = montar();
  const app = crearApp(db, { puerto: { crearCobro: async () => { throw new Error("no"); }, cancelarCobro: async () => {} }, panelToken: TOKEN });
  const cc = { ...c, app } as Ctx;
  const avisos: string[] = [];
  app.servicio.bus.suscribir("demo", (e) => avisos.push(e.nombre));
  assert.ok((await llamar(cc, "GET", "/api/mesas", undefined, mesero)).json.mesas.some((x: { id: string }) => x.id === "demo"));
  assert.equal((await llamar(cc, "DELETE", "/api/mesas/demo", undefined, { "x-panel-token": "malo" })).status, 401);
  const r = await llamar(cc, "DELETE", "/api/mesas/demo", undefined, mesero);
  assert.equal(r.status, 200);
  assert.deepEqual(avisos, ["mesa_eliminada"]);
  assert.ok(!(await llamar(cc, "GET", "/api/mesas", undefined, mesero)).json.mesas.some((x: { id: string }) => x.id === "demo"));
  assert.equal((await llamar(cc, "GET", "/api/mesas/demo")).status, 404);
  assert.equal((await llamar(cc, "DELETE", "/api/mesas/demo", undefined, mesero)).status, 404);
  assert.equal((db.prepare("SELECT count(*) AS n FROM cobros").get() as { n: number }).n, 0);
});

test("eliminar mesa con un pago real de Pey: 409 mesa_con_pagos_reales; sin pagos reales borra todo", async () => {
  const c = montar();
  const m = await mesaTrio(c);
  await m.listo("Ana");
  await m.listo("Beto");
  const ana = await m.cobroDe("Ana");
  c.app.servicio.registrarPago(ana, "e-ana");
  const r = await llamar(c, "DELETE", `/api/mesas/${m.mesa}`, undefined, mesero);
  assert.deepEqual([r.status, r.json.codigo], [409, "mesa_con_pagos_reales"]);
  assert.match(r.json.error ?? r.json.mensaje ?? JSON.stringify(r.json), /pagos reales de Pey/);
  assert.equal((await m.estado()).cobros.length, 2);

  // Sin dinero de Pey (cobros vencidos y pagada de forma tradicional, con evento de webhook): se puede borrar y no queda nada.
  const n = await mesaTrio(c, "Mesa 5");
  await n.listo("Beto");
  const beto = await n.cobroDe("Beto");
  c.reloj.t += 11 * 60_000;
  await llamar(c, "GET", `/api/mesas/${n.mesa}`);
  assert.equal((await llamar(c, "POST", `/api/mesas/${n.mesa}/pagada-tradicional`, { metodo: "efectivo" }, mesero)).status, 200);
  // Un pago tardío sí es dinero real de Pey: la mesa se conserva.
  c.app.servicio.registrarPago(beto, "e-tarde");
  assert.equal((await llamar(c, "DELETE", `/api/mesas/${n.mesa}`, undefined, mesero)).json.codigo, "mesa_con_pagos_reales");
  c.db.prepare("UPDATE cobros SET pey_id = NULL WHERE id = ?").run(beto);
  assert.equal((await llamar(c, "DELETE", `/api/mesas/${n.mesa}`, undefined, mesero)).status, 200);
  for (const t of ["cobros", "coberturas", "comensales", "articulos", "reclamos", "eventos_webhook"]) {
    assert.equal((c.db.prepare(`SELECT count(*) AS n FROM ${t} WHERE ${t === "eventos_webhook" ? "cobro_id" : "mesa_id"} ${t === "eventos_webhook" ? "= ?" : "= ?"}`).get(t === "eventos_webhook" ? beto : n.mesa) as { n: number }).n, 0, t);
  }
  assert.equal((await llamar(c, "GET", `/api/mesas/${n.mesa}`)).status, 404);
});

test("abrir una mesa con el nombre de otra abierta: 409 mesa_duplicada con la mesa existente; las cerradas no cuentan", async () => {
  const c = montar();
  const a = await llamar(c, "POST", "/api/mesas", { nombre: "Mesa 7" }, mesero);
  assert.equal(a.status, 201);
  const r = await llamar(c, "POST", "/api/mesas", { nombre: "  mesa 7 " }, mesero);
  assert.deepEqual([r.status, r.json.codigo, r.json.mesaId], [409, "mesa_duplicada", a.json.mesa.id]);
  await llamar(c, "DELETE", `/api/mesas/${a.json.mesa.id}`, undefined, mesero);
  assert.equal((await llamar(c, "POST", "/api/mesas", { nombre: "Mesa 7" }, mesero)).status, 201);
});
