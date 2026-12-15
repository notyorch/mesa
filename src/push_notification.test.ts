// Renombre del medio `pn` → `push_notification` (#48): alias de PEY_MEDIO, migración v8 → v9, respuesta del API y que no queden `pn` propios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { abrirDb } from "./db.ts";
import { configurarPey } from "./pey/config.ts";
import { leerMedioPey } from "./pey/cliente.ts";
import { crearPuertoDoble } from "./pey/doble.ts";

test("PEY_MEDIO=pn se acepta como alias obsoleto de push_notification y avisa; el valor nuevo no avisa", () => {
  assert.equal(leerMedioPey("pn"), "push_notification");
  assert.equal(leerMedioPey(" PN "), "push_notification");
  assert.equal(leerMedioPey("push_notification"), "push_notification");
  const base = { PEY_API_KEY: "KEY-FALSA-NO-ES-REAL", PEY_WEBHOOK_SECRET: "whsec_falso" };
  const viejo = configurarPey({ ...base, PEY_MEDIO: "pn" });
  assert.equal(viejo.medio, "push_notification");
  assert.ok(viejo.advertencias.some((a) => /pn.*obsoleto/.test(a)));
  assert.deepEqual(configurarPey({ ...base, PEY_MEDIO: "push_notification" }).advertencias, []);
  assert.ok(configurarPey({ PEY_MODO: "doble", PEY_MEDIO: "pn" }).advertencias.some((a) => /obsoleto/.test(a)));
});

test("el doble responde siempre push_notification", async () => {
  const r = await crearPuertoDoble(() => {}, "push_notification").crearCobro({ cobroId: "c1", montoCentavos: 100, concepto: "x", celular: "5500000000" } as never);
  assert.equal(r.medio, "push_notification");
});

test("migración v8 → v9 sobre una copia con datos: 'pn' pasa a 'push_notification' sin perder nada", () => {
  const dir = mkdtempSync(join(process.env.KIROCREW_SCRATCH ?? tmpdir(), "mesa-v9-"));
  const origen = join(dir, "v8.db");
  // Base v8: el esquema nuevo con el CHECK viejo ('pn'), como la dejó la v8.
  const nueva = abrirDb(":memory:");
  const ddl = (nueva.prepare("SELECT sql FROM sqlite_master WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%' AND name NOT LIKE 'marca_guardada%' ORDER BY rowid").all() as { sql: string }[])
    .map((x) => x.sql.replace("'qr','push_notification'", "'qr','pn'")).join(";\n");
  nueva.close();
  const v8 = new DatabaseSync(origen);
  v8.exec("PRAGMA foreign_keys = ON;");
  v8.exec(ddl);
  v8.exec(`INSERT INTO mesas (id, nombre, estado, creada_en) VALUES ('m1', 'Vieja', 'abierta', '2026-12-01T00:00:00.000Z');
    INSERT INTO comensales (id, mesa_id, nombre, orden, creado_en) VALUES ('c1', 'm1', 'Ana', 1, 'x');
    PRAGMA user_version = 8;`);
  const cols = (v8.prepare("PRAGMA table_info(cobros)").all() as { name: string; notnull: number; dflt_value: unknown }[]);
  assert.ok(cols.length > 5);
  v8.close();
  // Se agregan los cobros con la API de la base para no depender de las columnas exactas.
  const w = new DatabaseSync(origen);
  const info = w.prepare("PRAGMA table_info(cobros)").all() as { name: string; notnull: number; dflt_value: unknown }[];
  const obligatorias = info.filter((c) => c.notnull && c.dflt_value === null).map((c) => c.name);
  const valores: Record<string, unknown> = { id: "k1", mesa_id: "m1", comensal_id: "c1", monto_centavos: 100, consumo_centavos: 90, propina_centavos: 10, partes_json: "[]", estado: "pendiente", creado_en: "x" };
  for (const n of obligatorias) assert.ok(n in valores, `columna obligatoria sin valor de prueba: ${n}`);
  const ins = (id: string, medio: string | null) => w.prepare(`INSERT INTO cobros (${[...Object.keys(valores), "medio"].join(",")}) VALUES (${[...Object.keys(valores), "medio"].map(() => "?").join(",")})`)
    .run(...Object.values({ ...valores, id }), medio);
  ins("k1", "pn"); ins("k2", "qr"); ins("k3", null);
  assert.throws(() => ins("k4", "push_notification"), /CHECK/); // la base v8 no lo admite todavía
  w.close();
  const copia = join(dir, "copia.db");
  copyFileSync(origen, copia);
  const db = abrirDb(copia);
  assert.equal((db.prepare("PRAGMA user_version").get() as { user_version: number }).user_version, 11);
  assert.deepEqual(db.prepare("SELECT id, medio FROM cobros ORDER BY id").all().map((x) => ({ ...x })), [{ id: "k1", medio: "push_notification" }, { id: "k2", medio: "qr" }, { id: "k3", medio: null }]);
  assert.equal((db.prepare("SELECT COUNT(*) AS n FROM mesas").get() as { n: number }).n, 1);
  db.prepare("UPDATE cobros SET medio = 'push_notification' WHERE id = 'k2'").run(); // el CHECK nuevo lo admite
  assert.throws(() => db.prepare("UPDATE cobros SET medio = 'pn' WHERE id = 'k2'").run(), /CHECK/);
  assert.equal((db.prepare("PRAGMA foreign_key_check").all()).length, 0);
  db.close();
  assert.equal((abrirDb(copia).prepare("PRAGMA user_version").get() as { user_version: number }).user_version, 11); // reabrir no migra otra vez
  assert.equal((new DatabaseSync(origen).prepare("PRAGMA user_version").get() as { user_version: number }).user_version, 8); // el original quedó igual
});

test("el repositorio no usa `pn` salvo en lo de Pey y en las compatibilidades declaradas", () => {
  const raiz = join(import.meta.dirname, "..");
  const salida = execFileSync("git", ["grep", "-n", "-I", "-w", "pn", "--", ".", ":!docs/pey-openapi.json", ":!*.woff2", ":!*.woff", ":!src/push_notification.test.ts"], { cwd: raiz, encoding: "utf8" }).split("\n").filter(Boolean);
  const propios = salida.filter((l) => {
    const resto = l.replace(/\/codi\/pn/g, "").replace(/codi\.pn\./g, "").replace(/codi\/pn\//g, "").replace(/D:pn-wh/g, "").replace(/`pn`\s*\|\s*\|/g, "");
    return /\bpn\b/.test(resto);
  });
  // Compatibilidad declarada: el alias, la migración y su documentación.
  const permitido = /^(src\/db\.ts|src\/pey\/cliente\.ts|src\/pey\/config\.ts|scripts\/configurar-env\.sh|\.env\.example|README\.md|docs\/api\.md|src\/pey\/push\.test\.ts):/;
  assert.deepEqual(propios.filter((l) => !permitido.test(l)), []);
  for (const l of propios) assert.match(l, /alias|obsoleto|migraci|hist|PEY_MEDIO|pn\)|'pn'|"pn"|`pn`/i, l);
});
