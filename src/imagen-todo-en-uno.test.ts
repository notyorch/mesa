import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { caddyfile, configuracion, resolverSecretos } from "../docker/secretos.ts";

const dir = () => join(mkdtempSync(join(tmpdir(), "mesa-img-")), "secretos.env");

test("genera tres secretos distintos de al menos 24 caracteres, los guarda con permiso 600 y los reutiliza", () => {
  const ruta = dir();
  const a = resolverSecretos({}, ruta);
  assert.equal(a.nuevos.length, 3);
  const v = Object.values(a.valores);
  assert.equal(new Set(v).size, 3);
  for (const x of v) assert.ok(x.length >= 24);
  assert.equal(Buffer.from(a.valores.MESA_LLAVE_MAESTRA, "base64").length, 32);
  assert.equal(statSync(ruta).mode & 0o777, 0o600);
  const b = resolverSecretos({}, ruta);
  assert.deepEqual(b.valores, a.valores);
  assert.equal(b.nuevos.length, 0);
});

test("las variables de entorno ganan al archivo y solo se guarda lo generado", () => {
  const ruta = dir();
  const r = resolverSecretos({ PANEL_TOKEN: "mio-mio-mio-mio-mio-mio-1" }, ruta);
  assert.equal(r.valores.PANEL_TOKEN, "mio-mio-mio-mio-mio-mio-1");
  assert.deepEqual(r.nuevos, ["RESTAURANTE_TOKEN", "MESA_LLAVE_MAESTRA"]);
  assert.ok(!readFileSync(ruta, "utf8").includes("PANEL_TOKEN"));
  writeFileSync(ruta, "PANEL_TOKEN=del-archivo\n");
  assert.equal(resolverSecretos({ PANEL_TOKEN: "env" }, ruta).valores.PANEL_TOKEN, "env");
});

test("la URL pública sale del dominio y se validan dominio y correo", () => {
  assert.equal(configuracion({ MESA_DOMINIO: "mesa.turestaurante.com" }).urlPublica, "https://mesa.turestaurante.com");
  assert.equal(configuracion({ MESA_DOMINIO: "mesa.turestaurante.com", MESA_URL_PUBLICA: "https://otra.example.com/" }).urlPublica, "https://otra.example.com");
  assert.equal(configuracion({}).urlPublica, "");
  assert.throws(() => configuracion({ MESA_DOMINIO: "x { y" }), /dominio/);
  assert.throws(() => configuracion({ MESA_CORREO: "a b@c.com" }), /correo/);
  assert.equal(configuracion({ MESA_PROXY_INTERNO: "0" }).proxy, false);
});

test("el Caddyfile sin dominio es solo HTTP; con dominio lleva correo y, si se pide, tls internal", () => {
  const sin = caddyfile(configuracion({}), 3000);
  assert.match(sin, /auto_https off/);
  assert.match(sin, /http:\/\/:80 \{/);
  const con = caddyfile(configuracion({ MESA_DOMINIO: "mesa.turestaurante.com", MESA_CORREO: "a@b.com", MESA_TLS_INTERNO: "1" }), 3000);
  assert.match(con, /email a@b\.com/);
  assert.match(con, /tls internal/);
  assert.doesNotMatch(con, /auto_https off/);
});
