import { test } from "node:test";
import assert from "node:assert/strict";
import { revisarSecretos } from "./arranque.ts";

const BUENOS = { PANEL_TOKEN: "k3J9xQ2mZp7LwV4tR8nB5cYd", RESTAURANTE_TOKEN: "Hs6Fa1Ge0Uo8Ni3Xj9Tr2Wb7", TRUST_PROXY: "1" };

test("producción con tokens fuertes: sin errores", () => {
  assert.deepEqual(revisarSecretos({ NODE_ENV: "production", ...BUENOS }).errores, []);
});
test("producción sin tokens, cortos, típicos o iguales: se niega a arrancar", () => {
  assert.equal(revisarSecretos({ NODE_ENV: "production" }).errores.length, 2);
  assert.equal(revisarSecretos({ NODE_ENV: "production", ...BUENOS, PANEL_TOKEN: "corto" }).errores.length, 1);
  assert.equal(revisarSecretos({ NODE_ENV: "production", ...BUENOS, PANEL_TOKEN: "a".repeat(40) }).errores.length, 1);
  assert.equal(revisarSecretos({ NODE_ENV: "production", ...BUENOS, RESTAURANTE_TOKEN: BUENOS.PANEL_TOKEN }).errores.length, 1);
  assert.equal(revisarSecretos({ NODE_ENV: "production", ...BUENOS, SEMBRAR_PRUEBA: "1" }).errores.length, 1);
});
test("fuera de producción solo avisa, y el aviso no trae el valor del secreto", () => {
  const r = revisarSecretos({ PANEL_TOKEN: "secreto-corto" });
  assert.deepEqual(r.errores, []);
  assert.ok(r.avisos.length >= 1);
  assert.ok(!r.avisos.join(" ").includes("secreto-corto"));
});
