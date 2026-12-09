import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import Fastify from "fastify";
import fastifyStatic from "@fastify/static";
import type { DatabaseSync } from "node:sqlite";
import { leerMesa } from "./db.ts";
import { calcularCuenta, faltanteCentavos } from "./reglas/cuenta.ts";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const html = (ruta: string) => readFileSync(join(raiz, ruta), "utf8");

export function crearApp(db: DatabaseSync) {
  const app = Fastify({ logger: false });

  // La carpeta diseno/ se sirve tal cual, sin copiarla (AGENTS.md §5).
  app.register(fastifyStatic, { root: join(raiz, "diseno"), prefix: "/diseno/" });
  // JS y CSS propios de cada app, junto a su HTML.
  app.register(fastifyStatic, { root: join(raiz, "app"), prefix: "/app/", decorateReply: false });

  app.get("/m/:mesa", async (_req, res) => res.type("text/html").send(html("app/comensal/index.html")));
  app.get("/panel", async (_req, res) => res.type("text/html").send(html("app/panel/index.html")));
  app.get("/salud", async () => ({ ok: true }));

  // Datos de la mesa con la cuenta ya calculada: el navegador no calcula partes.
  app.get<{ Params: { mesa: string } }>("/api/mesas/:mesa", async (req, res) => {
    const datos = leerMesa(db, req.params.mesa);
    if (!datos) return res.code(404).send({ error: "No encontramos esta mesa." });
    const cuenta = calcularCuenta(datos);
    const pagados = datos.cobros.filter((c) => c.estado === "pagado").map((c) => c.montoCentavos);
    return { ...datos, cuenta, pagadoCentavos: pagados.reduce((s, m) => s + m, 0), faltaCentavos: faltanteCentavos(cuenta, pagados) };
  });

  return app;
}
