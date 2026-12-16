// Comandos de ayuda dentro de la imagen (mesa-tokens, mesa-respaldar, mesa-verificar-tls) y el HEALTHCHECK (salud).
import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync } from "node:fs";
import net from "node:net";
import { DatabaseSync } from "node:sqlite";
import { CLAVES, SECRETA, configuracion, resolverSecretos } from "./secretos.ts";

const DATOS = process.env.MESA_DATOS || "/datos";
const comando = process.argv[2];

async function salud(): Promise<boolean> {
  const cfg = configuracion(process.env);
  const get = (url: string) => fetch(url, { signal: AbortSignal.timeout(4000) }).then((r) => r.ok, () => false);
  const mesa = await get(`http://127.0.0.1:${Number(process.env.PORT) || 3000}/salud`);
  if (!mesa || !cfg.proxy) return mesa;
  // Sin dominio se pide /salud a través de Caddy. Con dominio Caddy puede estar esperando su certificado: basta con que escuche en el 80.
  if (!cfg.dominio) return get("http://127.0.0.1:80/salud");
  return new Promise((ok) => {
    const s = net.connect({ host: "127.0.0.1", port: 80, timeout: 4000 });
    s.once("connect", () => { s.destroy(); ok(true); });
    s.once("error", () => ok(false));
    s.once("timeout", () => { s.destroy(); ok(false); });
  });
}

switch (comando) {
  case "salud":
    process.exit((await salud()) ? 0 : 1);
    break;
  case "tokens": {
    const { valores } = resolverSecretos(process.env, `${DATOS}/secretos.env`);
    for (const c of CLAVES) if (c !== SECRETA) console.log(`${c}=${valores[c]}`);
    console.log(`MESA_LLAVE_MAESTRA: no se muestra. Está en ${DATOS}/secretos.env (docker cp mesa:${DATOS}/secretos.env .) o en tu -e / --env-file.`);
    break;
  }
  case "respaldar": {
    const dir = `${DATOS}/respaldos`;
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    chmodSync(dir, 0o700);
    const d = new Date(), p = (n: number) => String(n).padStart(2, "0");
    const destino = `${dir}/mesa-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}.db`;
    const db = new DatabaseSync(process.env.DB_PATH || `${DATOS}/mesa.db`);
    db.exec(`VACUUM INTO '${destino}'`); // destino sale de la fecha y de DATOS: sin datos externos
    db.close();
    chmodSync(destino, 0o600);
    console.log(`Respaldo listo: ${destino}\nCópialo fuera del servidor: docker cp mesa:${destino} .\nGuarda aparte MESA_LLAVE_MAESTRA (la base tiene secretos cifrados con ella).`);
    break;
  }
  case "verificar-tls": {
    const cfg = configuracion(process.env);
    const e = { ...process.env };
    e.MESA_DOMINIO = cfg.dominio;
    e.MESA_TLS_DESTINO ||= "127.0.0.1"; // desde dentro: lo que sirve Caddy aquí; con MESA_TLS_DESTINO=<dominio> se prueba la ruta pública
    e.MESA_TLS_CADDY_DIR ||= `${DATOS}/caddy/caddy`;
    if (cfg.interno) e.MESA_TLS_CA ||= `${DATOS}/caddy/caddy/pki/authorities/local/root.crt`;
    process.exit(spawnSync(process.execPath, ["scripts/verificar-tls.ts"], { env: e, stdio: "inherit" }).status ?? 1);
    break;
  }
  default:
    console.error("Uso: herramientas.ts salud|tokens|respaldar|verificar-tls");
    process.exit(2);
}
