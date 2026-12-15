import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync, mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import https from "node:https";
import type { AddressInfo } from "node:net";
import { verificar, formatear, hayFallos, type Comprobacion } from "../scripts/verificar-tls.ts";

const ssl = (cwd: string, ...a: string[]) => execFileSync("openssl", a, { cwd, stdio: "pipe" });

/** CA propia y un certificado de hoja con el SAN y los días pedidos. */
function emitir(dir: string, nombre: string, san: string, dias: number) {
  if (!readFileSyncSafe(join(dir, "ca.crt"))) {
    ssl(dir, "req", "-x509", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1", "-nodes", "-days", "30", "-subj", "/CN=CA de prueba/O=Prueba", "-addext", "basicConstraints=critical,CA:TRUE", "-keyout", "ca.key", "-out", "ca.crt");
  }
  writeFileSync(join(dir, `${nombre}.ext`), `subjectAltName=${san}\nbasicConstraints=CA:FALSE\n`);
  ssl(dir, "req", "-new", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1", "-nodes", "-subj", `/CN=${nombre}`, "-keyout", `${nombre}.key`, "-out", `${nombre}.csr`);
  ssl(dir, "x509", "-req", "-in", `${nombre}.csr`, "-CA", "ca.crt", "-CAkey", "ca.key", "-CAcreateserial", "-days", String(dias), "-extfile", `${nombre}.ext`, "-out", `${nombre}.crt`);
  return { cert: readFileSync(join(dir, `${nombre}.crt`)), key: readFileSync(join(dir, `${nombre}.key`)) };
}
function readFileSyncSafe(p: string) { try { return readFileSync(p); } catch { return null; } }

async function servir(c: { cert: Buffer; key: Buffer }, hsts = true) {
  const srv = https.createServer({ ...c, minVersion: "TLSv1.2" }, (_q, r) => { if (hsts) r.setHeader("Strict-Transport-Security", "max-age=15552000"); r.end("ok"); });
  await new Promise<void>((ok) => srv.listen(0, "127.0.0.1", ok));
  return { puerto: (srv.address() as AddressInfo).port, cerrar: () => new Promise<void>((ok) => srv.close(() => ok())) };
}

const estado = (r: Comprobacion[], id: string) => r.find((c) => c.id === id)?.estado;

test("verificar-tls: certificado válido, nombre incorrecto, por vencer, vencido y huella distinta", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "mesa-tls-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  emitir(dir, "base", "DNS:base.test", 30); // crea la CA
  const ca = readFileSync(join(dir, "ca.crt"), "utf8");
  const dominio = "mesa.prueba.test";
  const bueno = emitir(dir, "bueno", `DNS:${dominio}`, 30);
  const base = { dominio, destino: "127.0.0.1", ca };

  // Carpeta de Caddy simulada con el certificado bueno guardado.
  const caddy = join(dir, "caddy");
  mkdirSync(join(caddy, "certificates", "acme", dominio), { recursive: true });
  writeFileSync(join(caddy, "certificates", "acme", dominio, `${dominio}.crt`), bueno.cert);

  const s1 = await servir(bueno);
  try {
    const r = await verificar({ ...base, puerto: s1.puerto, dirCaddy: caddy });
    assert.equal(hayFallos(r), false, formatear(r, dominio));
    for (const id of ["cadena", "nombre", "fechas", "protocolo", "tls13", "huella", "hsts"]) assert.equal(estado(r, id), "ok", id);
    assert.equal(estado(r, "ocsp"), "omitido");
    assert.match(formatear(r, dominio), /Resultado: correcto/);

    // Vence en menos de 15 días: aviso, no fallo. Reloj adelantado 20 días con un certificado de 30; y vencido con el reloj a +60 días.
    const por = await verificar({ ...base, puerto: s1.puerto, ahora: new Date(Date.now() + 20 * 86_400_000) });
    assert.equal(estado(por, "fechas"), "aviso");
    assert.equal(hayFallos(por), false);
    const vencido = await verificar({ ...base, puerto: s1.puerto, ahora: new Date(Date.now() + 60 * 86_400_000) });
    assert.equal(estado(vencido, "fechas"), "fallo");
    assert.equal(hayFallos(vencido), true);

    // Sin la CA de prueba la cadena no es de confianza.
    const sinCa = await verificar({ dominio, destino: "127.0.0.1", puerto: s1.puerto });
    assert.equal(estado(sinCa, "cadena"), "fallo");
    assert.equal(estado(sinCa, "huella"), "omitido");
  } finally { await s1.cerrar(); }

  // Nombre incorrecto: el certificado es de otro dominio.
  const otro = emitir(dir, "otro", "DNS:otro.prueba.test", 30);
  const s2 = await servir(otro);
  try {
    const r = await verificar({ ...base, puerto: s2.puerto });
    assert.equal(estado(r, "nombre"), "fallo");
    assert.equal(estado(r, "cadena"), "ok");
    assert.equal(hayFallos(r), true);
  } finally { await s2.cerrar(); }

  // Huella distinta: el certificado servido es válido para el dominio, pero no es el que Caddy guardó.
  const cambiado = emitir(dir, "cambiado", `DNS:${dominio}`, 30);
  const s3 = await servir(cambiado, false);
  try {
    const r = await verificar({ ...base, puerto: s3.puerto, dirCaddy: caddy });
    assert.equal(estado(r, "cadena"), "ok");
    assert.equal(estado(r, "nombre"), "ok");
    assert.equal(estado(r, "huella"), "fallo");
    assert.equal(estado(r, "hsts"), "fallo");
    assert.match(formatear(r, dominio), /FALLÓ/);
  } finally { await s3.cerrar(); }
});

test("verificar-tls: sin servidor escuchando falla en la conexión y no lanza", async () => {
  const r = await verificar({ dominio: "mesa.prueba.test", destino: "127.0.0.1", puerto: 1, tiempoMs: 2000 });
  assert.equal(r.length, 1);
  assert.equal(r[0]!.estado, "fallo");
});
