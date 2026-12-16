// Punto de entrada de la imagen todo en uno: prepara secretos y Caddyfile, lanza Mesa y Caddy, reenvía señales y
// sale con error si uno de los dos muere (Docker lo reinicia con --restart). Sin supervisord.
import { spawn, type ChildProcess } from "node:child_process";
import { accessSync, constants, mkdirSync, writeFileSync } from "node:fs";
import { SECRETA, caddyfile, configuracion, resolverSecretos, type Config } from "./secretos.ts";

const DATOS = process.env.MESA_DATOS || "/datos";
const PUERTO = Number(process.env.PORT) || 3000;
const log = (m: string) => console.log(`[arranque] ${m}`);

function principal() {
  try { accessSync(DATOS, constants.W_OK); } catch {
    console.error(`[arranque] No puedo escribir en ${DATOS}. Monta un volumen con nombre (-v mesa-datos:/datos) o una carpeta que pertenezca al usuario 1000 (node).`);
    process.exit(1);
  }
  let cfg: Config;
  try { cfg = configuracion(process.env); } catch (e) { console.error(`[arranque] ${(e as Error).message}`); process.exit(1); }

  const { valores, nuevos } = resolverSecretos(process.env, `${DATOS}/secretos.env`);
  const env: NodeJS.ProcessEnv = {
    ...process.env, ...valores,
    DB_PATH: process.env.DB_PATH || `${DATOS}/mesa.db`,
    TRUST_PROXY: process.env.TRUST_PROXY || (cfg.proxy ? "1" : "0"),
  };
  if (cfg.urlPublica) env.MESA_URL_PUBLICA = cfg.urlPublica;
  if (cfg.proxy) env.HOST = "127.0.0.1"; // solo Caddy llega a Mesa

  const urlBase = cfg.urlPublica || "http://<ip-o-nombre-del-servidor>";
  if (nuevos.length) {
    log(`Primera vez: se generaron ${nuevos.join(", ")} y se guardaron en ${DATOS}/secretos.env (permiso 600).`);
    for (const c of nuevos) if (c !== SECRETA) log(`  ${c}=${valores[c]}`);
    log("  Esta es la única vez que se imprimen aquí. Para verlos otra vez: docker exec mesa mesa-tokens");
    if (nuevos.includes(SECRETA)) log("  MESA_LLAVE_MAESTRA no se imprime: respalda /datos/secretos.env aparte. Sin ella no se pueden descifrar los secretos de la base.");
  }
  if (cfg.proxy && !cfg.dominio) log("AVISO: sin MESA_DOMINIO Mesa sirve solo HTTP en el puerto 80, sin TLS. Es solo para pruebas: Pey exige https para el webhook.");
  if (!cfg.proxy) log(`Proxy interno apagado (MESA_PROXY_INTERNO=0): Mesa escucha en el puerto ${PUERTO} y el TLS lo pones tú.`);
  log(`Panel del mesero:      ${urlBase}/panel`);
  log(`Panel del restaurante: ${urlBase}/restaurante`);
  log(`Webhook para Pey:      ${urlBase}/webhooks/pey`);

  const hijos: { nombre: string; p: ChildProcess }[] = [];
  let cerrando = false;
  const cerrar = (codigo: number) => {
    if (cerrando) return;
    cerrando = true;
    for (const h of hijos) if (h.p.exitCode === null && h.p.signalCode === null) h.p.kill("SIGTERM");
    setTimeout(() => { for (const h of hijos) h.p.kill("SIGKILL"); }, 8000).unref();
    setInterval(() => { if (hijos.every((h) => h.p.exitCode !== null || h.p.signalCode !== null)) process.exit(codigo); }, 100);
  };
  const lanzar = (nombre: string, cmd: string, args: string[], e: NodeJS.ProcessEnv, vital = true) => {
    const p = spawn(cmd, args, { env: e, stdio: "inherit" });
    hijos.push({ nombre, p });
    p.on("error", (err) => { console.error(`[arranque] No pude lanzar ${nombre}: ${err.message}`); cerrar(1); });
    p.on("exit", (code, sig) => {
      if (cerrando) return;
      if (!vital) { log(`${nombre} terminó (${sig ?? code}).`); return; }
      console.error(`[arranque] ${nombre} terminó (${sig ?? code}); salgo con error para que Docker reinicie el contenedor.`);
      cerrar(1);
    });
  };
  for (const s of ["SIGTERM", "SIGINT"] as const) process.on(s, () => { log(`Recibí ${s}; cierro Mesa y Caddy.`); cerrar(0); });

  lanzar("Mesa", process.execPath, ["src/servidor.ts"], env);
  if (cfg.proxy) {
    const dir = "/tmp/caddy";
    mkdirSync(dir, { recursive: true });
    writeFileSync(`${dir}/Caddyfile`, caddyfile(cfg, PUERTO));
    // Certificados y cuentas de Caddy en el mismo volumen (/datos/caddy/caddy); su configuración temporal en /tmp.
    lanzar("Caddy", "caddy", ["run", "--config", `${dir}/Caddyfile`, "--adapter", "caddyfile"],
      { ...env, XDG_DATA_HOME: `${DATOS}/caddy`, XDG_CONFIG_HOME: `${dir}/config` });
    const horas = Number(process.env.MESA_TLS_CADA_HORAS) || 0;
    if (horas > 0 && cfg.dominio) lanzar("verificación TLS", process.execPath, ["docker/herramientas.ts", "verificar-tls"], { ...env, MESA_TLS_CADA_HORAS: String(horas) }, false);
  }
}

principal();
