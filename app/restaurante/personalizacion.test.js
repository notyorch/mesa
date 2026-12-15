import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { derivados, fusionar, mezcla, normalizarHex } from "./personalizacion-color.js";

const leer = (f) => readFileSync(new URL(f, import.meta.url), "utf8");

test("normalizarHex acepta #rgb y #rrggbb, con o sin #, y rechaza lo demás", () => {
  assert.equal(normalizarHex("#ABC"), "#aabbcc");
  assert.equal(normalizarHex("6a2bd8"), "#6a2bd8");
  assert.equal(normalizarHex(" #6A2BD8 "), "#6a2bd8");
  for (const malo of ["", "#12", "#12345", "#gggggg", "rgb(1,2,3)", "red", null, undefined]) assert.equal(normalizarHex(malo), null, String(malo));
});

test("mezcla y fusionar", () => {
  assert.equal(mezcla("#000000", "#ffffff", 0.5), "#808080");
  assert.equal(mezcla("#102030", "#ffffff", 0), "#102030");
  assert.equal(mezcla("var(--x)", "#ffffff", 0.5), "var(--x)");
  assert.deepEqual(fusionar({ a: 1, b: 2 }, { b: 3 }), { a: 1, b: 3 });
});

test("derivados: al cambiar el primario se recalculan el presionado y el suave; las sombras duras siguen al color solo si lo llevaban", () => {
  const antes = { fondo: "#ffffff", tinta: "#111111", primario: "#6a2bd8", "sombra-1": "3px 3px 0 #111111", "sombra-2": "6px 6px 0 rgba(0,0,0,0.2)" };
  const despues = { ...antes, tinta: "#222222" };
  const d = derivados("dia", antes, despues);
  assert.equal(d["sombra-1"], "3px 3px 0 #222222");
  assert.equal("sombra-2" in d, false); // una sombra personalizada no se pisa
  assert.match(d["primario-presionado"], /^#[0-9a-f]{6}$/);
  assert.match(d["primario-suave"], /^#[0-9a-f]{6}$/);
  const n = derivados("noche", { ...antes, "sombra-1": "3px 3px 0 #6a2bd8" }, { ...antes, primario: "#b18bff", "sombra-1": "3px 3px 0 #6a2bd8" });
  assert.equal(n["sombra-1"], "3px 3px 0 #b18bff");
});

test("la interfaz de Personalización no arma HTML con datos, no usa CDN y la vista previa solo acepta mensajes de su origen", () => {
  for (const f of ["personalizacion.js", "vista-previa.js", "personalizacion-color.js"]) {
    const js = leer(f);
    assert.doesNotMatch(js, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(/, f);
    assert.doesNotMatch(js, /cdn|unpkg|jsdelivr|googleapis|fetch\(\s*["'`]https?:/i, `${f} no debe llamar a hosts externos`);
  }
  const previa = leer("vista-previa.js");
  assert.match(previa, /ev\.origin !== location\.origin/);
  assert.match(previa, /ev\.source !== window\.parent/);
  assert.doesNotMatch(previa, /fetch\(/); // no llama al API: no crea mesas, cobros ni llama a Pey
  const pers = leer("personalizacion.js");
  assert.match(pers, /postMessage\(\{[\s\S]*?\}, location\.origin\)/);
  assert.match(pers, /ev\.origin === location\.origin/);
  assert.doesNotMatch(leer("vista-previa.html"), /https?:\/\//);
});

test("el menú Personalización está en la navegación del panel", () => {
  assert.match(leer("restaurante.js"), /\["personalizacion", "Personalización"\]/);
});
