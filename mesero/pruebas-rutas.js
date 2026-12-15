/*
 * Pruebas de las rutas del mesero. Sin dependencias:  node mesero/pruebas-rutas.js
 * Usa el caso de Ana, Beto y Carla de AGENTS.md 3.4 (cuenta $530.00, propinas $53.00, total $583.00).
 */
"use strict";
const assert = require("assert");
const datos = require("../comensal/datos-prueba.js");
const simulado = require("../comensal/backend-simulado.js");
const rutas = require("./rutas-mesero.js");

let reloj = 1000000;
function nuevo(opciones) {
  const memoria = new Map();
  const almacen = {
    leer: (id) => (memoria.has(id) ? JSON.parse(memoria.get(id)) : null),
    guardar: (id, e) => memoria.set(id, JSON.stringify(e)),
    ids: () => Array.from(memoria.keys())
  };
  const base = simulado.crearManejador(almacen, datos);
  const h = rutas.crearManejador(almacen, datos, base, Object.assign({ simular: true, ahora: () => reloj }, opciones));
  return (metodo, ruta, cuerpo, consulta) => h.manejar(metodo, ruta, consulta || {}, cuerpo || {});
}

let n = 0;
function prueba(nombre, fn) { fn(); n += 1; console.log("ok  " + nombre); }
const P10 = { tipo: "porcentaje", valor: 10 };

prueba("caso Ana, Beto y Carla: cifras del panel igual que en el diseno", () => {
  const api = nuevo();
  api("POST", "/api/mesas/7/comensales", { id: "c1", nombre: "Ana" });
  api("POST", "/api/mesas/7/reclamos", { yo: "c1", articulo: "a1" });
  api("POST", "/api/mesas/7/reclamos", { yo: "c1", articulo: "a4" });
  ["c1", "c2", "c3"].forEach((id) => assert.strictEqual(api("POST", "/api/mesas/7/cobros", { yo: id, propina: P10 }).status, 201));
  let p = api("GET", "/api/mesas/7/panel").cuerpo;
  assert.strictEqual(p.consumoCentavos, 53000);
  assert.strictEqual(p.propinasCentavos, 5300);
  assert.strictEqual(p.metaCentavos, 58300);
  assert.strictEqual(p.faltaCentavos, 58300);
  assert.strictEqual(p.desajuste, false);
  assert.strictEqual(api("POST", "/api/mesas/7/cobros/c1/simular-pago").status, 200);
  assert.strictEqual(api("POST", "/api/mesas/7/cobros/c3/vencer").status, 200);
  p = api("GET", "/api/mesas/7/panel").cuerpo;
  assert.strictEqual(p.pagadoCentavos, 20350);
  assert.strictEqual(p.enEsperaCentavos, 23650);
  assert.strictEqual(p.sinCobroCentavos, 14300);
  assert.strictEqual(p.faltaCentavos, 37950);
  assert.strictEqual(p.faltantes, 1);
  assert.strictEqual(p.puedeCerrar, false);
  const por = {};
  p.comensales.forEach((c) => { por[c.nombre] = c; });
  assert.strictEqual(por.Ana.estado, "pagado");
  assert.strictEqual(por.Ana.montoCentavos, 20350);
  assert.strictEqual(por.Beto.estado, "pendiente");
  assert.strictEqual(por.Beto.montoCentavos, 23650);
  assert.strictEqual(por.Carla.estado, "vencido");
  assert.strictEqual(por.Carla.montoCentavos, 14300);
});

prueba("no se cierra antes del 100%, y si despues de cobrar el faltante", () => {
  const api = nuevo();
  api("POST", "/api/mesas/7/comensales", { id: "c1", nombre: "Ana" });
  api("POST", "/api/mesas/7/reclamos", { yo: "c1", articulo: "a1" });
  api("POST", "/api/mesas/7/reclamos", { yo: "c1", articulo: "a4" });
  ["c1", "c2", "c3"].forEach((id) => api("POST", "/api/mesas/7/cobros", { yo: id, propina: P10 }));
  assert.strictEqual(api("POST", "/api/mesas/7/cerrar").status, 409);
  api("POST", "/api/mesas/7/cobros/c1/simular-pago");
  api("POST", "/api/mesas/7/cobros/c2/simular-pago");
  assert.strictEqual(api("POST", "/api/mesas/7/cobros/c3/tradicional", { medio: "efectivo" }).status, 409, "no esta vencido");
  api("POST", "/api/mesas/7/cobros/c3/vencer");
  assert.strictEqual(api("POST", "/api/mesas/7/cobros/c3/tradicional", { medio: "bitcoin" }).status, 400);
  const t = api("POST", "/api/mesas/7/cobros/c3/tradicional", { medio: "efectivo" });
  assert.strictEqual(t.status, 200);
  const p = api("GET", "/api/mesas/7/panel").cuerpo;
  assert.strictEqual(p.faltaCentavos, 0);
  assert.strictEqual(p.comensales.find((c) => c.id === "c3").medio, "efectivo");
  assert.strictEqual(p.puedeCerrar, true);
  assert.strictEqual(api("POST", "/api/mesas/7/cerrar").status, 200);
  assert.strictEqual(api("GET", "/api/mesas/7/panel").cuerpo.estado, "cerrada");
  assert.strictEqual(api("POST", "/api/mesas/7/cerrar").status, 409, "ya cerrada");
  assert.strictEqual(api("POST", "/api/mesas/7/articulos", { nombre: "Cafe", montoCentavos: 5000 }).status, 409);
});

prueba("abrir mesa, capturar y quitar platillos; con cobros ya no se puede cambiar", () => {
  const api = nuevo();
  const alta = api("POST", "/api/mesas", {});
  assert.strictEqual(alta.status, 201);
  assert.strictEqual(alta.cuerpo.id, "11");
  assert.strictEqual(api("POST", "/api/mesas", { numero: "11" }).status, 409);
  assert.strictEqual(api("POST", "/api/mesas", { numero: "../x" }).status, 400);
  const a = api("POST", "/api/mesas/11/articulos", { nombre: "  Tacos   al pastor ", montoCentavos: 12000 });
  assert.strictEqual(a.status, 201);
  assert.strictEqual(a.cuerpo.nombre, "Tacos al pastor");
  assert.strictEqual(api("POST", "/api/mesas/11/articulos", { nombre: "", montoCentavos: 100 }).status, 400);
  assert.strictEqual(api("POST", "/api/mesas/11/articulos", { nombre: "Cafe", montoCentavos: 12.5 }).status, 400);
  assert.strictEqual(api("POST", "/api/mesas/11/articulos", { nombre: "Cafe", montoCentavos: 0 }).status, 400);
  const b = api("POST", "/api/mesas/11/articulos", { nombre: "Refresco", montoCentavos: 4500 });
  assert.notStrictEqual(a.cuerpo.id, b.cuerpo.id);
  assert.strictEqual(api("DELETE", "/api/mesas/11/articulos/" + a.cuerpo.id).status, 200);
  assert.strictEqual(api("DELETE", "/api/mesas/11/articulos/nope").status, 404);
  assert.strictEqual(api("GET", "/api/mesas/11/panel").cuerpo.consumoCentavos, 4500);
  api("POST", "/api/mesas/11/comensales", { id: "u1", nombre: "Luz" });
  api("POST", "/api/mesas/11/cobros", { yo: "u1", propina: P10 });
  assert.strictEqual(api("POST", "/api/mesas/11/articulos", { nombre: "Cafe", montoCentavos: 3000 }).status, 409);
  assert.strictEqual(api("DELETE", "/api/mesas/11/articulos/" + b.cuerpo.id).status, 409);
  assert.strictEqual(api("GET", "/api/mesas/99/panel").status, 404);
  assert.ok(api("GET", "/api/mesas").cuerpo.some((m) => m.id === "11"));
});

prueba("cerrar la entrada: los nuevos no entran, los que ya estaban si", () => {
  const api = nuevo();
  api("POST", "/api/mesas/10/comensales", { id: "u1", nombre: "Ana" });
  assert.strictEqual(api("POST", "/api/mesas/10/entrada", { abierta: false }).status, 200);
  assert.strictEqual(api("POST", "/api/mesas/10/comensales", { id: "u2", nombre: "Beto" }).cuerpo.error, "entrada-cerrada");
  assert.strictEqual(api("POST", "/api/mesas/10/comensales", { id: "u1", nombre: "Ana" }).status, 200);
  assert.strictEqual(api("GET", "/api/mesas/10/panel").cuerpo.entradaCerrada, true);
  api("POST", "/api/mesas/10/entrada", { abierta: true });
  assert.strictEqual(api("POST", "/api/mesas/10/comensales", { id: "u2", nombre: "Beto" }).status, 201);
  assert.strictEqual(api("POST", "/api/mesas/10/entrada", { abierta: "si" }).status, 400);
});

prueba("alguien que entra tarde descuadra los cobros: el panel lo avisa", () => {
  const api = nuevo();
  api("POST", "/api/mesas/10/comensales", { id: "u1", nombre: "Ana" });
  api("POST", "/api/mesas/10/comensales", { id: "u2", nombre: "Beto" });
  api("POST", "/api/mesas/10/reclamos", { yo: "u1", articulo: "a1" });
  api("POST", "/api/mesas/10/reclamos", { yo: "u2", articulo: "a2" });
  api("POST", "/api/mesas/10/cobros", { yo: "u1", propina: P10 });
  api("POST", "/api/mesas/10/cobros", { yo: "u2", propina: P10 });
  assert.strictEqual(api("GET", "/api/mesas/10/panel").cuerpo.desajuste, false);
  api("POST", "/api/mesas/10/comensales", { id: "u3", nombre: "Carla" });
  api("POST", "/api/mesas/10/reclamos", { yo: "u3", articulo: "a3" });
  api("POST", "/api/mesas/10/cobros", { yo: "u3", propina: P10 });
  assert.strictEqual(api("GET", "/api/mesas/10/panel").cuerpo.desajuste, true);
});

prueba("el reloj decide pendiente o vencido; las rutas de desarrollo se apagan", () => {
  /* El backend de Bella fija el vencimiento con el reloj real: aqui el reloj de prueba es el real mas un desfase. */
  let desfase = 0;
  const api = nuevo({ simular: false, ahora: () => Date.now() + desfase });
  api("POST", "/api/mesas/10/comensales", { id: "u1", nombre: "Ana" });
  api("POST", "/api/mesas/10/reclamos", { yo: "u1", articulo: "a1" });
  api("POST", "/api/mesas/10/cobros", { yo: "u1", propina: P10 });
  assert.strictEqual(api("GET", "/api/mesas/10/panel").cuerpo.comensales[0].estado, "pendiente");
  desfase = 10 * 60 * 1000 + 5000;
  assert.strictEqual(api("GET", "/api/mesas/10/panel").cuerpo.comensales[0].estado, "vencido");
  assert.strictEqual(api("POST", "/api/mesas/10/cobros/u1/simular-pago").status, 404);
  assert.strictEqual(api("POST", "/api/mesas/10/cobros/u1/vencer").status, 404);
  assert.strictEqual(api("POST", "/api/mesas/10/cobros/u1/tradicional", { medio: "tarjeta" }).status, 200);
});

prueba("las rutas de Bella siguen funcionando igual", () => {
  const api = nuevo();
  assert.strictEqual(api("GET", "/api/mesas/7").cuerpo.numero, 7);
  assert.strictEqual(api("GET", "/api/mesas/9").cuerpo.estado, "cerrada");
  assert.strictEqual(api("GET", "/api/mesas/nada").status, 404);
  assert.strictEqual(api("POST", "/api/mesas/9/comensales", { id: "x", nombre: "X" }).status, 409);
});

console.log("\n" + n + " pruebas pasaron");
