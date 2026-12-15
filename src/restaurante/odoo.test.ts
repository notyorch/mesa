import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { abrirDb } from "../db.ts";
import { crearApp } from "../app.ts";
import { enviarAMesa, leerMenuOdoo } from "./odoo.ts";
import { codificarLlamada, codificarValor, decodificarRespuesta, FaultXmlRpc } from "./xmlrpc.ts";

const respuesta = (v: unknown) => `<?xml version='1.0'?>\n<methodResponse>\n<params>\n<param>\n${codificarValor(v)}\n</param>\n</params>\n</methodResponse>\n`;

test("XML-RPC: codifica y decodifica estructuras, escapes, nil y fault", () => {
  assert.equal(codificarLlamada("m", [1, "a<b", true, null, [1.5], { k: "v" }]),
    '<?xml version="1.0"?><methodCall><methodName>m</methodName><params><param><value><int>1</int></value></param><param><value><string>a&lt;b</string></value></param><param><value><boolean>1</boolean></value></param><param><value><nil/></value></param><param><value><array><data><value><double>1.5</double></value></data></array></value></param><param><value><struct><member><name>k</name><value><string>v</string></value></member></struct></value></param></params></methodCall>');
  const v = { id: 3, name: "Café & más <3", list_price: 85.5, ok: true, cat: [7, "Platos"], nada: false, vacia: [], texto: "x" };
  assert.deepEqual(decodificarRespuesta(respuesta([v])), [v]);
  assert.equal(decodificarRespuesta("<methodResponse><params><param><value>cadena</value></param></params></methodResponse>"), "cadena");
  assert.throws(() => decodificarRespuesta("<methodResponse><fault><value><struct><member><name>faultString</name><value><string>mala clave</string></value></member></struct></value></fault></methodResponse>"), FaultXmlRpc);
  assert.throws(() => decodificarRespuesta("<html>"), /inválido/);
});

type Version = "nueva" | "vieja";
/** Servidor XML-RPC FALSO que imita /xmlrpc/2/common y /xmlrpc/2/object de Odoo. No es Odoo. */
async function odooFalso(version: Version) {
  const llamadas: string[] = [];
  const srv = createServer((req, res) => {
    let cuerpo = "";
    req.on("data", (c) => (cuerpo += c));
    req.on("end", () => {
      llamadas.push(`${req.url} ${/<methodName>(.*?)</.exec(cuerpo)?.[1]}`);
      const responder = (v: unknown) => res.writeHead(200, { "content-type": "text/xml" }).end(respuesta(v));
      if (req.url === "/xmlrpc/2/common") return responder(/clave-buena/.test(cuerpo) ? 2 : false);
      const modelo = /<string>(product\.product|pos\.category)<\/string>/.exec(cuerpo)?.[1];
      const metodo = /<string>(fields_get|search_read|read)<\/string>/.exec(cuerpo)?.[1];
      if (modelo === "product.product" && metodo === "fields_get") return responder(version === "nueva" ? { name: { type: "char" }, pos_categ_ids: { type: "many2many" } } : { name: { type: "char" }, pos_categ_id: { type: "many2one" } });
      if (modelo === "product.product") {
        return responder(version === "nueva"
          ? [{ id: 10, name: "Hamburguesa", list_price: 150, pos_categ_ids: [1] }, { id: 11, name: "Refresco", list_price: 30.5, pos_categ_ids: [] }]
          : [{ id: 10, name: "Hamburguesa", list_price: 150, pos_categ_id: [1, "Platos"] }, { id: 11, name: "Refresco", list_price: 30.5, pos_categ_id: false }]);
      }
      return responder([{ id: 1, name: "Platos" }]);
    });
  });
  await new Promise<void>((ok) => srv.listen(0, "127.0.0.1", ok));
  const { port } = srv.address() as { port: number };
  return { llamadas, url: `http://127.0.0.1:${port}`, cerrar: () => new Promise<void>((ok) => srv.close(() => ok())) };
}
const entorno = (url: string, extra = {}) => ({ ODOO_URL: url, ODOO_DB: "bd", ODOO_USUARIO: "u", ODOO_CLAVE: "clave-buena", ...extra });

for (const version of ["nueva", "vieja"] as const) {
  test(`Odoo falso (${version}): lee los productos del POS con su categoría`, async () => {
    const odoo = await odooFalso(version);
    try {
      const m = await leerMenuOdoo(entorno(odoo.url));
      assert.deepEqual(m, [
        { idExterno: "odoo:10", nombre: "Hamburguesa", precio: "150.00", categoria: "Platos", activo: true },
        { idExterno: "odoo:11", nombre: "Refresco", precio: "30.50", categoria: "", activo: true },
      ]);
      assert.equal(odoo.llamadas[0], "/xmlrpc/2/common authenticate");
      assert.ok(odoo.llamadas.every((l) => l.startsWith("/xmlrpc/2/")));
    } finally {
      await odoo.cerrar();
    }
  });
}

test("Odoo falso: clave mala, entorno incompleto y URL no https fallan con mensaje claro", async () => {
  const odoo = await odooFalso("nueva");
  try {
    await assert.rejects(leerMenuOdoo(entorno(odoo.url, { ODOO_CLAVE: "mala" })), /rechazó/);
  } finally {
    await odoo.cerrar();
  }
  await assert.rejects(leerMenuOdoo({ ODOO_URL: "https://odoo.example.com" }), /ODOO_DB/);
  await assert.rejects(leerMenuOdoo(entorno("http://odoo.example.com")), /https/);
  await assert.rejects(leerMenuOdoo(entorno("nada")), /ODOO_URL/);
});

test("de Odoo falso a Mesa: crea y en la segunda pasada actualiza sin duplicar", async () => {
  const odoo = await odooFalso("nueva");
  const db = abrirDb(":memory:");
  const app = crearApp(db, { restaurante: { token: "tok-rest" } });
  await app.listen({ port: 0, host: "127.0.0.1" });
  const puerto = (app.server.address() as { port: number }).port;
  try {
    const env = entorno(odoo.url, { MESA_URL: `http://127.0.0.1:${puerto}`, RESTAURANTE_TOKEN: "tok-rest" });
    assert.deepEqual(await enviarAMesa(env, await leerMenuOdoo(env)), { creados: 2, actualizados: 0 });
    assert.deepEqual(await enviarAMesa(env, await leerMenuOdoo(env)), { creados: 0, actualizados: 2 });
    const filas = db.prepare("SELECT nombre, precio_centavos AS p, categoria, id_externo AS e FROM menu ORDER BY nombre").all().map((x) => ({ ...x }));
    assert.deepEqual(filas, [{ nombre: "Hamburguesa", p: 15000, categoria: "Platos", e: "odoo:10" }, { nombre: "Refresco", p: 3050, categoria: "", e: "odoo:11" }]);
    await assert.rejects(enviarAMesa({ ...env, RESTAURANTE_TOKEN: "otro" }, await leerMenuOdoo(env)), /401/);
  } finally {
    await app.close();
    await odoo.cerrar();
  }
});
