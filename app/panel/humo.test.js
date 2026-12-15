// Humo del panel contra el API real del repo (sin Pey: puerto por omisión). Levanta el servidor en un puerto libre,
// abre una mesa por HTTP, une a Ana/Beto/Carla, genera cobros, los paga por el servicio y espera `mesa_cerrada` en el SSE.
// El token es falso y solo vive en esta prueba.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { abrirDb } from "../../src/db.ts";
import { rastrearSecretos } from "../../src/pruebas-fetch.ts";
import { crearApp } from "../../src/app.ts";

const TOKEN = "token-falso-solo-para-pruebas";
const app = crearApp(abrirDb(":memory:"), { panelToken: TOKEN });
await app.listen({ port: 0, host: "127.0.0.1" });
const base = `http://127.0.0.1:${app.server.address().port}`;
after(() => app.close());

const secretos = rastrearSecretos();
const llamar = async (metodo, ruta, cuerpo, token = TOKEN) => {
  const r = await fetch(base + ruta, {
    method: metodo,
    headers: { ...(token ? { "X-Panel-Token": token } : {}), ...(cuerpo ? { "Content-Type": "application/json" } : {}), ...secretos.cabecera(ruta, cuerpo) },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
  });
  const json = await r.json().catch(() => null);
  secretos.recordar(metodo, ruta, json);
  return { status: r.status, json };
};

test("el panel y sus archivos se sirven, y el diseño no se copia", async () => {
  for (const ruta of ["/panel", "/app/panel/panel.js", "/app/panel/vista.js", "/app/panel/panel.css", "/app/panel/vendor/qrcode.js", "/diseno/tokens.css", "/diseno/bundle.css", "/diseno/bundle.js"]) {
    assert.equal((await fetch(base + ruta)).status, 200, ruta);
  }
  const aqui = dirname(fileURLToPath(import.meta.url));
  assert.deepEqual(readdirSync(aqui).filter((f) => /^(tokens|bundle)\./.test(f)), []);
  const html = readFileSync(join(aqui, "index.html"), "utf8");
  for (const f of ["/diseno/tokens.css", "/diseno/bundle.css", "/diseno/bundle.js"]) assert.ok(html.includes(f), f);
});

test("el código del panel no usa innerHTML, CDN ni consola, y no trae el token", () => {
  const aqui = dirname(fileURLToPath(import.meta.url));
  for (const f of ["panel.js", "vista.js", "index.html", "panel.css"]) {
    const t = readFileSync(join(aqui, f), "utf8");
    assert.ok(!/innerHTML|outerHTML|insertAdjacentHTML|document\.write/.test(t), `${f}: HTML dinámico`);
    assert.ok(!/console\./.test(t), `${f}: consola`);
    assert.ok(!/https?:\/\/(?!www\.w3\.org)/.test(t), `${f}: URL externa`);
    if (f === "panel.js") assert.ok(!/propina/i.test(t.replace(/"propina_cambiada"/g, "")), "el panel del mesero no muestra propina");
    assert.ok(!/#[0-9a-fA-F]{3,8}\b/.test(t.replace(/<meta[^>]*theme-color[^>]*>/, "")), `${f}: color literal`);
  }
});

test("rutas del mesero: 401 sin token o con token malo", async () => {
  assert.equal((await llamar("POST", "/api/mesas", { nombre: "X" }, "")).status, 401);
  assert.equal((await llamar("POST", "/api/mesas", { nombre: "X" }, "otro")).status, 401);
  // La ruta con la que el panel valida el token al entrar, y la lista de mesas recientes.
  assert.deepEqual((await llamar("GET", "/api/panel/sesion")).json, { ok: true });
  assert.equal((await llamar("GET", "/api/panel/sesion", undefined, "malo")).status, 401);
  assert.equal((await llamar("GET", "/api/panel/sesion", undefined, "")).status, 401);
  assert.equal((await llamar("GET", "/api/mesas", undefined, "")).status, 401);
  assert.ok(Array.isArray((await llamar("GET", "/api/mesas?limite=5")).json.mesas));
});

test("mesa de Ana, Beto y Carla hasta mesa_cerrada visto en el SSE", async () => {
  const lista = [["Tacos", 12000], ["Hamburguesa", 15000], ["Ensalada", 11000], ["Nachos", 9000], ["Postre", 6000]];
  const abierta = await llamar("POST", "/api/mesas", { nombre: "Mesa 4", comensalesEsperados: 3 });
  assert.equal(abierta.status, 201);
  const mesa = abierta.json.mesa.id;
  assert.equal(abierta.json.rutaComensal, `/m/${mesa}`);
  const art = {};
  for (const [nombre, montoCentavos] of lista) art[nombre] = (await llamar("POST", `/api/mesas/${mesa}/articulos`, { nombre, montoCentavos })).json.articulo.id;
  const corregido = await llamar("PATCH", `/api/mesas/${mesa}/articulos/${art.Postre}`, { montoCentavos: 6000 });
  assert.equal(corregido.status, 200);
  const extra = (await llamar("POST", `/api/mesas/${mesa}/articulos`, { nombre: "Agua", montoCentavos: 100 })).json.articulo.id;
  assert.equal((await llamar("DELETE", `/api/mesas/${mesa}/articulos/${extra}`)).status, 200);

  // SSE
  const ctl = new AbortController();
  const res = await fetch(`${base}/api/mesas/${mesa}/eventos`, { signal: ctl.signal });
  const vistos = [];
  let cerrada;
  const hecho = new Promise((r) => (cerrada = r));
  (async () => {
    const dec = new TextDecoder();
    let buf = "";
    try {
      for await (const trozo of res.body) {
        buf += dec.decode(trozo, { stream: true });
        for (const m of buf.matchAll(/^event: (\S+)$/gm)) if (!vistos.includes(m[1])) vistos.push(m[1]);
        if (vistos.includes("mesa_cerrada")) return cerrada();
      }
    } catch { /* abortado */ }
  })();

  const com = {};
  for (const n of ["Ana", "Beto", "Carla"]) com[n] = (await llamar("POST", `/api/mesas/${mesa}/comensales`, { nombre: n }, "")).json.comensal.id;
  const reclamar = (q, p) => llamar("PUT", `/api/mesas/${mesa}/comensales/${com[q]}/reclamos/${art[p]}`, undefined, "");
  for (const [q, p] of [["Ana", "Tacos"], ["Beto", "Hamburguesa"], ["Carla", "Ensalada"], ["Ana", "Nachos"], ["Beto", "Nachos"]]) assert.equal((await reclamar(q, p)).status, 200);
  const montos = {};
  for (const n of ["Ana", "Beto", "Carla"]) {
    const r = await llamar("POST", `/api/mesas/${mesa}/comensales/${com[n]}/listo`, undefined, "");
    assert.equal(r.status, 201);
    montos[n] = r.json.cobro.montoCentavos;
  }
  assert.deepEqual(montos, { Ana: 20350, Beto: 23650, Carla: 14300 });

  let d = (await llamar("GET", `/api/mesas/${mesa}`, undefined, "")).json;
  assert.equal(d.faltaCentavos, 58300);
  const pagar = (n, i) => app.servicio.registrarPago(d.cobros.find((c) => c.comensalId === com[n]).id, `evt-${i}`, {});
  assert.equal(pagar("Ana", 1).resultado, "aplicado");
  d = (await llamar("GET", `/api/mesas/${mesa}`, undefined, "")).json;
  assert.equal(d.faltaCentavos, 37950);
  assert.equal(d.cerrada, false);
  pagar("Beto", 2);
  assert.equal(pagar("Carla", 3).mesaCerrada, true);

  await Promise.race([hecho, new Promise((_, no) => setTimeout(() => no(new Error(`sin mesa_cerrada; vistos: ${vistos}`)), 5000))]);
  ctl.abort();
  for (const e of ["comensal_unido", "listo", "cobro_creado", "cobro_pagado", "mesa_cerrada"]) assert.ok(vistos.includes(e), e);
  d = (await llamar("GET", `/api/mesas/${mesa}`, undefined, "")).json;
  assert.equal(d.cerrada, true);
  assert.equal(d.faltaCentavos, 0);
  assert.equal(d.pagadoCentavos, 58300);
});

test("faltante cobrado de forma tradicional cierra la mesa (R7)", async () => {
  const mesa = (await llamar("POST", "/api/mesas", { nombre: "Mesa 5", articulos: [{ nombre: "Tacos", montoCentavos: 10000 }] })).json.mesa.id;
  const ana = (await llamar("POST", `/api/mesas/${mesa}/comensales`, { nombre: "Ana" }, "")).json.comensal.id;
  const art = (await llamar("GET", `/api/mesas/${mesa}`, undefined, "")).json.articulos[0].id;
  await llamar("PUT", `/api/mesas/${mesa}/comensales/${ana}/reclamos/${art}`, undefined, "");
  await llamar("POST", `/api/mesas/${mesa}/comensales/${ana}/listo`, undefined, "");
  const cobro = (await llamar("GET", `/api/mesas/${mesa}`, undefined, "")).json.cobros[0];
  app.servicio.registrarFallo(cobro.id, "evt-exp", "expirado");
  let d = (await llamar("GET", `/api/mesas/${mesa}`, undefined, "")).json;
  assert.equal(d.faltantes.length, 1);
  assert.equal((await llamar("POST", `/api/mesas/${mesa}/cobros/${cobro.id}/tradicional`, { metodo: "efectivo" })).json.mesaCerrada, true);
  d = (await llamar("GET", `/api/mesas/${mesa}`, undefined, "")).json;
  assert.equal(d.cerrada, true);
});

test("pago tardío sobre un faltante cobrado a la manera tradicional: la mesa sigue cerrada y coherente; el reembolso se marca", async () => {
  const mesa = (await llamar("POST", "/api/mesas", { nombre: "Mesa 6", articulos: [{ nombre: "Tacos", montoCentavos: 11000 }] })).json.mesa.id;
  const ana = (await llamar("POST", `/api/mesas/${mesa}/comensales`, { nombre: "Ana" }, "")).json.comensal.id;
  const art = (await llamar("GET", `/api/mesas/${mesa}`, undefined, "")).json.articulos[0].id;
  await llamar("PUT", `/api/mesas/${mesa}/comensales/${ana}/reclamos/${art}`, undefined, "");
  await llamar("PUT", `/api/mesas/${mesa}/comensales/${ana}/propina`, { propinaCentavos: 0 }, "");
  await llamar("POST", `/api/mesas/${mesa}/comensales/${ana}/listo`, undefined, "");
  const cobro = (await llamar("GET", `/api/mesas/${mesa}`, undefined, "")).json.cobros[0];
  assert.equal(cobro.montoCentavos, 11000);
  app.servicio.registrarFallo(cobro.id, "evt-exp-2", "expirado");
  assert.equal((await llamar("POST", `/api/mesas/${mesa}/cobros/${cobro.id}/tradicional`, { metodo: "tarjeta" })).json.mesaCerrada, true);
  app.servicio.registrarPago(cobro.id, "evt-tarde-2", {});
  let d = (await llamar("GET", `/api/mesas/${mesa}`, undefined, "")).json;
  assert.deepEqual([d.cerrada, d.pagadoCentavos, d.faltaCentavos], [true, 11000, 0]);
  assert.equal(d.cobros[0].requiereReembolso, true);
  const r = await llamar("POST", `/api/mesas/${mesa}/cobros/${cobro.id}/reembolsado`);
  assert.equal(r.status, 200);
  d = (await llamar("GET", `/api/mesas/${mesa}`, undefined, "")).json;
  assert.ok(d.cobros[0].reembolsadoEn);
});

test("el panel usa las rutas de 'pagada' y 'eliminar', y el servidor las atiende", async () => {
  const aqui = dirname(fileURLToPath(import.meta.url));
  const js = readFileSync(join(aqui, "panel.js"), "utf8");
  assert.ok(js.includes("/pagada-tradicional") && js.includes('"DELETE", `/mesas/${encodeURIComponent(id)}`'));
  assert.ok(js.includes("Marcar mesa como pagada") && js.includes("Eliminar mesa"));
  assert.ok(!/nadie adelanta|sin reembolsos/i.test(js));
  const mesa = (await llamar("POST", "/api/mesas", { nombre: "Mesa humo" })).json.mesa.id;
  const comensal = (await llamar("POST", `/api/mesas/${mesa}/comensales`, { nombre: "Ana" }, "")).json.comensal.id;
  await llamar("POST", `/api/mesas/${mesa}/articulos`, { nombre: "Tacos", montoCentavos: 10000 });
  const pagada = await llamar("POST", `/api/mesas/${mesa}/pagada-tradicional`, { metodo: "efectivo" });
  assert.equal(pagada.status, 200);
  assert.equal(pagada.json.mesaCerrada, true);
  assert.ok(comensal);
  assert.equal((await llamar("DELETE", `/api/mesas/${mesa}`)).status, 200);
  assert.equal((await llamar("GET", `/api/mesas/${mesa}`, undefined, "")).status, 404);
});
