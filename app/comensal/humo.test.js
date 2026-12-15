// Humo: levanta el servidor real (SQLite en memoria, HTTP de verdad) y recorre por HTTP el flujo del
// comensal con Ana, Beto y Carla hasta cerrar la mesa. Es la misma secuencia de llamadas que hace
// app/comensal/comensal.js. El pago lo simula el servicio (`registrarPago`), como haría el webhook.
// No llama a Pey: el puerto es un doble de prueba que devuelve enlace y QR falsos.
import { test } from "node:test";
import assert from "node:assert/strict";
import { abrirDb } from "../../src/db.ts";
import { rastrearSecretos } from "../../src/pruebas-fetch.ts";
import { crearApp } from "../../src/app.ts";

const TOKEN = "token-de-prueba";

async function levantar(puerto) {
  const reloj = { t: Date.parse("2026-12-12T18:00:00.000Z") };
  const app = crearApp(abrirDb(":memory:"), { panelToken: TOKEN, reloj: () => new Date(reloj.t), puerto });
  await app.listen({ port: 0, host: "127.0.0.1" });
  const base = `http://127.0.0.1:${app.server.address().port}`;
  const secretos = rastrearSecretos();
  const http = async (metodo, ruta, cuerpo, cab = {}) => {
    const r = await fetch(base + ruta, { method: metodo, headers: { ...(cuerpo ? { "content-type": "application/json" } : {}), ...secretos.cabecera(ruta, cuerpo), ...cab }, body: cuerpo ? JSON.stringify(cuerpo) : undefined });
    const json = await r.json().catch(() => null);
    secretos.recordar(metodo, ruta, json);
    return { status: r.status, json };
  };
  return { app, base, reloj, http };
}

const puertoDoble = {
  async crearCobro(p) { return { peyId: `doble-${p.cobroId}`, enlace: `https://pago.invalido/${p.cobroId}`, qr: `qr-doble-${p.cobroId}` }; },
  async cancelarCobro() {},
};

test("se sirve la app del comensal sin copiar el sistema de diseño", async () => {
  const { app, base } = await levantar(puertoDoble);
  try {
    const html = await (await fetch(`${base}/m/demo`)).text();
    for (const ref of ["/diseno/tokens.css", "/diseno/bundle.css", "/diseno/bundle.js", "/app/comensal/comensal.js", "/app/comensal/comensal.css"]) {
      assert.ok(html.includes(ref), ref);
      const r = await fetch(base + ref);
      assert.equal(r.status, 200, ref);
    }
    for (const mod of ["estado.js", "qr.js"]) assert.equal((await fetch(`${base}/app/comensal/${mod}`)).status, 200, mod);
    // Pantalla de pago con enlace (#32): botón principal, QR plegado y manejo del regreso del banco.
    const js = await (await fetch(`${base}/app/comensal/comensal.js`)).text();
    for (const t of ["Pagar con mi banco", "Pagar desde otro dispositivo", "Estamos confirmando tu pago", "Cancelaste el pago"]) assert.ok(js.includes(t), t);
    // Push CoDi: el celular se pide solo al pagar, con teclado de teléfono, y la espera dice el monto exacto.
    for (const t of ["Tu celular (10 dígitos)", "Te llegará una solicitud de pago CoDi en la app de tu banco. Solo se usa para enviarte este cobro.", "Abre la app de tu banco y acepta la solicitud de", "Enviado al ****", "Reenviar la solicitud", 'inputmode: "tel"']) assert.ok(js.includes(t), t);
    assert.doesNotMatch(js, /localStorage\.setItem\([^)]*celular/, "el celular no se guarda en el navegador");
    assert.doesNotMatch(js, /target:\s*"_blank"/, "el enlace de pago se abre en la misma pestaña");
    assert.doesNotMatch(html, /https?:\/\//, "sin CDN ni recursos remotos en el HTML");
    assert.match(html, /lang="es-MX"/);
  } finally { app.server.closeAllConnections(); await app.close(); }
});

test("flujo completo Ana, Beto y Carla por HTTP: unirse, reclamar, propina, Listo, pago, faltante y cierre", async () => {
  const { app, base, reloj, http } = await levantar(puertoDoble);
  try {
    const mesero = { "x-panel-token": TOKEN };
    const lista = [["Tacos", 12000], ["Hamburguesa", 15000], ["Ensalada", 11000], ["Nachos", 9000], ["Postre", 6000]];
    const abierta = await http("POST", "/api/mesas", { nombre: "Mesa 4", articulos: lista.map(([nombre, montoCentavos]) => ({ nombre, montoCentavos })) }, mesero);
    assert.equal(abierta.status, 201);
    const mesa = abierta.json.mesa.id;
    assert.equal(abierta.json.rutaComensal, `/m/${mesa}`);
    assert.equal((await fetch(base + abierta.json.rutaComensal)).status, 200);
    const art = Object.fromEntries(abierta.json.articulos.map((a) => [a.nombre, a.id]));
    const m = (r = "") => `/api/mesas/${mesa}${r}`;

    // Tiempo real: se lee el flujo text/event-stream real (Node 24 no trae EventSource sin bandera).
    const vistos = [];
    const ctl = new AbortController();
    const flujo = await fetch(base + m("/eventos"), { signal: ctl.signal });
    assert.match(flujo.headers.get("content-type"), /text\/event-stream/);
    const lector = flujo.body.getReader();
    const leyendo = (async () => {
      let buf = "";
      try { for (;;) { const { value, done } = await lector.read(); if (done) break; buf += new TextDecoder().decode(value); for (const mm of buf.matchAll(/^event: (\w+)$/gm)) vistos.push(mm[1]); } } catch { /* abortado */ }
    })();
    await new Promise((ok) => setTimeout(ok, 100));
    assert.ok(vistos.includes("conectado"));

    // #12: unirse con un nombre y ver la cuenta.
    const id = {};
    for (const n of ["Ana", "Beto", "Carla"]) {
      const r = await http("POST", m("/comensales"), { nombre: n });
      assert.equal(r.status, 201); id[n] = r.json.comensal.id;
    }
    const estado = async () => (await http("GET", m())).json;
    let d = await estado();
    assert.deepEqual(d.comensales.map((c) => c.nombre), ["Ana", "Beto", "Carla"]);
    assert.equal(d.articulos.length, 5);

    // #13: reclamar; la parte la calcula el backend (Ana: $185.00 de consumo).
    for (const [q, p] of [["Ana", "Tacos"], ["Beto", "Hamburguesa"], ["Carla", "Ensalada"], ["Ana", "Nachos"], ["Beto", "Nachos"]]) {
      assert.equal((await http("PUT", m(`/comensales/${id[q]}/reclamos/${art[p]}`))).status, 200);
    }
    const vistaAna = (await http("GET", m(`/comensales/${id.Ana}`))).json;
    assert.equal(vistaAna.cuenta.consumoCentavos, 18500);
    assert.deepEqual(vistaAna.cuenta.partes.map((p) => [p.nombre, p.montoCentavos]), [["Tacos", 12000], ["Nachos", 4500], ["Postre", 2000]]);
    // soltar y volver a reclamar es idempotente
    assert.equal((await http("DELETE", m(`/comensales/${id.Ana}/reclamos/${art.Tacos}`))).status, 200);
    assert.equal((await http("PUT", m(`/comensales/${id.Ana}/reclamos/${art.Tacos}`))).status, 200);

    // #14: propina editable y "Listo".
    const prop = await http("PUT", m(`/comensales/${id.Carla}/propina`), { propinaBps: 1500 });
    assert.equal(prop.json.cuenta.propinaCentavos, 1950);
    await http("PUT", m(`/comensales/${id.Carla}/propina`), { propinaBps: 1000 });
    const listo = {};
    for (const n of ["Ana", "Beto", "Carla"]) {
      const r = await http("POST", m(`/comensales/${id[n]}/listo`));
      assert.equal(r.status, 201); listo[n] = r.json.cobro;
    }
    assert.deepEqual([listo.Ana, listo.Beto, listo.Carla].map((c) => c.montoCentavos), [20350, 23650, 14300]);
    // #15: la vista propia trae enlace y QR; la pública no.
    assert.match(listo.Ana.enlace, /^https:\/\//);
    d = await estado();
    assert.ok(d.cobros.every((c) => !("enlace" in c) && !("qr" in c)));
    // seleccion bloqueada tras Listo (R9)
    assert.equal((await http("PUT", m(`/comensales/${id.Ana}/reclamos/${art.Postre}`))).json.codigo, "seleccion_bloqueada");

    // Pagos simulados por el servicio.
    assert.equal(app.servicio.registrarPago(listo.Ana.id, "ev-ana", { montoCentavos: 20350 }).resultado, "aplicado");
    assert.equal(app.servicio.registrarPago(listo.Beto.id, "ev-beto", { montoCentavos: 23650 }).resultado, "aplicado");
    d = await estado();
    assert.equal(d.pagadoCentavos, 44000); assert.equal(d.faltaCentavos, 14300); assert.equal(d.cerrada, false);

    // R7: el cobro de Carla vence; Ana lo cubre y al pagarse la mesa cierra.
    reloj.t += 11 * 60_000;
    d = await estado();
    assert.equal(d.faltantes.length, 1);
    assert.equal(d.faltantes[0].comensalId, id.Carla);
    const cub = await http("POST", m(`/cobros/${listo.Carla.id}/cubrir`), { comensalId: id.Ana });
    assert.equal(cub.status, 201);
    assert.equal(cub.json.cobro.montoCentavos, 14300);
    const mia = (await http("GET", m(`/comensales/${id.Ana}`))).json;
    assert.ok(mia.cobros.some((c) => c.id === cub.json.cobro.id && c.enlace));
    assert.equal(app.servicio.registrarPago(cub.json.cobro.id, "ev-cobertura", { montoCentavos: 14300 }).mesaCerrada, true);
    d = await estado();
    assert.equal(d.cerrada, true); assert.equal(d.mesa.estado, "cerrada"); assert.equal(d.faltaCentavos, 0);

    await new Promise((ok) => setTimeout(ok, 100));
    ctl.abort(); await leyendo;
    for (const n of ["comensal_unido", "reclamo_cambiado", "listo", "cobro_creado", "cobro_pagado", "cobro_expirado", "faltante_cubierto", "mesa_cerrada"]) assert.ok(vistos.includes(n), `evento ${n}`);
    assert.equal((await http("PUT", m(`/comensales/${id.Ana}/reclamos/${art.Postre}`))).json.codigo, "mesa_cerrada");
  } finally { app.server.closeAllConnections(); await app.close(); }
});

test("sin Pey el cobro no trae enlace ni QR (la app muestra un aviso honesto)", async () => {
  const { app, http } = await levantar(undefined);
  try {
    const r = await http("POST", "/api/mesas", { nombre: "Mesa 1", articulos: [{ nombre: "Tacos", montoCentavos: 12000 }] }, { "x-panel-token": TOKEN });
    const mesa = r.json.mesa.id;
    const c = (await http("POST", `/api/mesas/${mesa}/comensales`, { nombre: "Ana" })).json.comensal.id;
    await http("PUT", `/api/mesas/${mesa}/comensales/${c}/reclamos/${r.json.articulos[0].id}`);
    const l = await http("POST", `/api/mesas/${mesa}/comensales/${c}/listo`);
    assert.equal(l.json.cobro.estado, "pendiente");
    assert.equal(l.json.cobro.enlace, null); assert.equal(l.json.cobro.qr, null);
  } finally { app.server.closeAllConnections(); await app.close(); }
});

test("'Para toda la mesa': con 3 comensales el platillo cambia de sección y avisa; un 409 trae código y el panel recibe el evento", async () => {
  const { app, base, http } = await levantar(puertoDoble);
  try {
    const r = await http("POST", "/api/mesas", { nombre: "Mesa 7", articulos: [{ nombre: "Tacos", montoCentavos: 12000 }, { nombre: "Postre", montoCentavos: 6000 }] }, { "x-panel-token": TOKEN });
    const mesa = r.json.mesa.id, art = Object.fromEntries(r.json.articulos.map((a) => [a.nombre, a.id]));
    const m = (x = "") => `/api/mesas/${mesa}${x}`;
    const ids = [];
    for (const n of ["Ana", "Beto", "Carla"]) ids.push((await http("POST", m("/comensales"), { nombre: n })).json.comensal.id);
    const [ana, beto] = ids;
    const ctl = new AbortController();
    const flujo = await fetch(base + m("/eventos"), { signal: ctl.signal });
    let visto = "";
    const leyendo = (async () => { try { for await (const t of flujo.body) visto += new TextDecoder().decode(t); } catch { /* abortado */ } })();
    await http("PUT", m(`/comensales/${ana}/reclamos/${art.Tacos}`));
    const antes = (await http("GET", m())).json;
    const ok = await http("PUT", m(`/articulos/${art.Postre}/para-toda-la-mesa`), { comensalId: ana, valor: true });
    assert.equal(ok.status, 200); assert.equal(ok.json.articulo.paraTodaLaMesa, true);
    const desp = (await http("GET", m())).json;
    // Nadie había reclamado el Postre: el monto de Ana no cambia (R3 ya lo repartía entre los 3).
    assert.equal(desp.cuenta.comensales.find((c) => c.comensalId === ana).consumoCentavos, antes.cuenta.comensales.find((c) => c.comensalId === ana).consumoCentavos);
    assert.ok(desp.cuenta.comensales.find((c) => c.comensalId === ana).partes.some((p) => p.articuloId === art.Postre && p.origen === "mesa" && p.entre === 3));
    // Tacos de Ana a toda la mesa: ahora sí cambia su parte (120 → 40 entre 3).
    await http("PUT", m(`/articulos/${art.Tacos}/para-toda-la-mesa`), { comensalId: beto, valor: true });
    const d3 = (await http("GET", m())).json;
    assert.equal(d3.cuenta.comensales.find((c) => c.comensalId === ana).consumoCentavos, 6000);
    // Si Ana ya pagó y el cambio movería su monto: 409 con código, que la app muestra con texto.
    await http("PUT", m(`/articulos/${art.Tacos}/para-toda-la-mesa`), { comensalId: ana, valor: false });
    await http("PUT", m(`/comensales/${ana}/reclamos/${art.Tacos}`));
    const l = await http("POST", m(`/comensales/${ana}/listo`));
    app.servicio.registrarPago(l.json.cobro.id, "ev-ana-tacos", { montoCentavos: l.json.cobro.montoCentavos });
    const bloqueado = await http("PUT", m(`/articulos/${art.Tacos}/para-toda-la-mesa`), { comensalId: beto, valor: true });
    assert.equal(bloqueado.status, 409); assert.equal(bloqueado.json.codigo, "cobro_pagado_bloquea");
    await new Promise((ok2) => setTimeout(ok2, 100));
    ctl.abort(); await leyendo;
    assert.match(visto, /event: articulo_cambiado/);
  } finally { app.server.closeAllConnections(); await app.close(); }
});
