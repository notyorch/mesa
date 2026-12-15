import { test } from "node:test";
import assert from "node:assert/strict";
import { errorTextoMarca, normalizar, pareceOficial, quitarAngulares } from "./nombres.ts";

test("se bloquean Pey, CoDi, Banxico y Banco de México con sus variantes", () => {
  const bloqueados = [
    "Pey", "pey", "PEY", "P3Y", "p.e.y", "p e y", "P-E-Y", "p_e_y", "Рey", "рey", "Ｐｅｙ", "Pe\u200By", "Pey Pay", "PeyBar", "Mi Pey",
    "CoDi Tacos", "CODI", "C0D1", "C0D!", "Co-Di", "c.o.d.i", "Со​Di", "Codi", "TacosCoDi", "Cód1",
    "Banxico", "B4nx1co", "BANXICO Café", "B@nx!c0", "Banxíco", "El Banxico",
    "Banco de México", "Banco de Mexico", "bancodemexico", "BancoDeMéxico", "B4nc0 d3 M3x1c0", "Banco-de-México", "banco_de_mexico",
  ];
  for (const n of bloqueados) assert.equal(pareceOficial(n), true, n);
});

test("nombres legítimos parecidos no se bloquean", () => {
  const permitidos = [
    "Mesa", "La Cigarra Zurda", "Centro", "Roma Norte", "Peyote Bar", "Tacos Peyote", "Codicia", "Codito", "Taco di Roma", "Taquería El Pez",
    "Campeyo", "Espeyo", "Pepe y Pepa", "Pa e y Ma", "Cafe y Pan", "Acodi", "Decodificado", "Banco de Tacos", "Bancos de Madera", "Mexico Lindo", "Ban Xi", "Fonda 1900", "Café 7 Mares", "Tacos 5 de Mayo",
  ];
  for (const n of permitidos) assert.equal(pareceOficial(n), false, n);
});

test("normalizar: diacríticos, homóglifos, ancho completo, leetspeak y separadores", () => {
  assert.equal(normalizar("Ｃáfé"), "cafe");
  assert.equal(normalizar("Рey"), "pey");
  assert.equal(normalizar("C0-D1"), "co di");
  assert.equal(normalizar("CoDi"), "co di");
});

test("quitarAngulares quita < y > y recorre el cursor solo por los quitados antes de él", () => {
  assert.deepEqual(quitarAngulares("ab<c>d", 4), { valor: "abcd", quitados: 2, cursor: 3 });
  assert.deepEqual(quitarAngulares("abc", 1), { valor: "abc", quitados: 0, cursor: 1 });
  assert.deepEqual(quitarAngulares("<<>>"), { valor: "", quitados: 4, cursor: 0 });
});

test("errorTextoMarca: nombre obligatorio, sucursal opcional, largo, < > y prohibidos", () => {
  const n = { obligatorio: true, etiqueta: "el nombre" }, s = { obligatorio: false, etiqueta: "la sucursal" };
  assert.match(errorTextoMarca("  ", n)!, /Escribe el nombre/);
  assert.equal(errorTextoMarca("  ", s), null);
  assert.equal(errorTextoMarca("Centro", s), null);
  assert.match(errorTextoMarca("x".repeat(41), s)!, /40/);
  assert.match(errorTextoMarca("a<b", s)!, /< ni >/);
  assert.equal(errorTextoMarca("Sucursal CoDi", s), "No puede parecer Pey, CoDi o Banxico.");
  assert.equal(errorTextoMarca("La Cigarra Zurda", n), null);
});
