// Rutas REST bajo /api (contrato en docs/api.md). Solo valida la forma de la petición; las reglas viven en servicio.ts.
import { createHash, timingSafeEqual } from "node:crypto";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { ErrorApi, noEncontrado, peticionInvalida } from "./errores.ts";
import type { ArticuloNuevo, Servicio } from "./servicio.ts";

type Params = Record<string, string>;
type Cuerpo = Record<string, unknown>;

function objeto(v: unknown): Cuerpo {
  if (v === null || typeof v !== "object" || Array.isArray(v)) throw peticionInvalida("El cuerpo debe ser un objeto JSON.");
  return v as Cuerpo;
}

function texto(v: unknown, campo: string, max = 60): string {
  if (typeof v !== "string") throw peticionInvalida(`"${campo}" debe ser texto.`);
  const t = v.trim();
  if (t.length === 0 || t.length > max) throw peticionInvalida(`"${campo}" debe tener de 1 a ${max} caracteres.`);
  return t;
}

function entero(v: unknown, campo: string, min: number, max: number): number {
  if (typeof v !== "number" || !Number.isSafeInteger(v) || v < min || v > max) {
    throw peticionInvalida(`"${campo}" debe ser un entero entre ${min} y ${max}.`);
  }
  return v;
}

/** Celular de 10 dígitos (acepta espacios, guiones, puntos y paréntesis). Opcional: undefined si no viene. El número no se registra en ningún lado. */
function celular(v: unknown): string | undefined {
  if (v === undefined || v === null || v === "") return undefined;
  const limpio = typeof v === "string" ? v.replace(/[\s\-.()]/g, "") : "";
  if (!/^[0-9]{10}$/.test(limpio)) throw peticionInvalida("Escribe los 10 dígitos de tu celular, sin el +52.");
  return limpio;
}

const MAX_MONTO_CENTAVOS = 10_000_000;
const monto = (v: unknown) => entero(v, "montoCentavos", 0, MAX_MONTO_CENTAVOS);

function articuloNuevo(v: unknown): ArticuloNuevo {
  const o = objeto(v);
  if (o.menuId !== undefined) return { menuId: texto(o.menuId, "menuId", 40) }; // #36: nombre y precio salen del menú
  return { nombre: texto(o.nombre, "nombre", 80), montoCentavos: monto(o.montoCentavos) };
}

export function mismoToken(esperado: string, recibido: unknown): boolean {
  if (typeof recibido !== "string") return false;
  const h = (x: string) => createHash("sha256").update(x).digest();
  return timingSafeEqual(h(esperado), h(recibido));
}

export type LimitePeticiones = { max: number; ventanaMs: number; ahora: () => number };
export const LIMITE_POR_OMISION = { max: 30, ventanaMs: 60_000 };

export async function rutasApi(
  app: FastifyInstance,
  servicio: Servicio,
  panelToken: string | undefined,
  limite: LimitePeticiones = { ...LIMITE_POR_OMISION, ahora: Date.now },
): Promise<void> {
  // shortcut: contador en memoria de un solo proceso; con varias instancias hay que moverlo a un almacén compartido.
  const cuentas = new Map<string, { desde: number; n: number }>();
  const limitar = async (req: FastifyRequest) => {
    const t = limite.ahora();
    if (cuentas.size > 5000) for (const [k, v] of cuentas) if (t - v.desde >= limite.ventanaMs) cuentas.delete(k);
    const clave = `${req.ip}|${(req.params as Params).mesa}|${req.routeOptions.url}`;
    const c = cuentas.get(clave);
    if (!c || t - c.desde >= limite.ventanaMs) cuentas.set(clave, { desde: t, n: 1 });
    else if (++c.n > limite.max) throw new ErrorApi(429, "demasiadas_peticiones", "Demasiadas peticiones. Espera un minuto e intenta de nuevo.");
  };
  const limitado = { preHandler: limitar };

  // Los POST sin cuerpo (listo, desbloquear, cerrar) pueden llegar con content-type JSON y 0 bytes.
  app.removeContentTypeParser("application/json");
  app.addContentTypeParser("application/json", { parseAs: "string" }, (_req, cuerpo, hecho) => {
    if (cuerpo === "") return hecho(null, {});
    try {
      hecho(null, JSON.parse(cuerpo as string));
    } catch {
      hecho(peticionInvalida("El cuerpo no es JSON válido."), undefined);
    }
  });

  const exigirPanel = async (req: FastifyRequest) => {
    if (!panelToken) throw new ErrorApi(503, "panel_sin_configurar", "El panel del mesero no está configurado en el servidor.");
    if (!mismoToken(panelToken, req.headers["x-panel-token"])) throw new ErrorApi(401, "token_invalido", "Falta el token del mesero o es incorrecto.");
  };
  const panel = { preHandler: exigirPanel };

  const p = (req: FastifyRequest) => req.params as Params;
  const b = (req: FastifyRequest) => objeto(req.body ?? {});

  // ----- mesero -----
  app.post("/mesas", panel, async (req, res) => {
    const o = b(req);
    const articulos = o.articulos === undefined ? [] : Array.isArray(o.articulos) ? o.articulos.map(articuloNuevo) : (() => { throw peticionInvalida('"articulos" debe ser una lista.'); })();
    const comensalesEsperados = o.comensalesEsperados == null ? null : entero(o.comensalesEsperados, "comensalesEsperados", 1, 30);
    return res.code(201).send(servicio.abrirMesa({ nombre: texto(o.nombre, "nombre"), articulos, comensalesEsperados }));
  });

  app.post("/mesas/:mesa/articulos", panel, async (req, res) => res.code(201).send(servicio.crearArticulo(p(req).mesa!, articuloNuevo(req.body))));

  app.patch("/mesas/:mesa/articulos/:articulo", panel, async (req) => {
    const o = b(req);
    if (o.nombre === undefined && o.montoCentavos === undefined) throw peticionInvalida("Indica nombre o montoCentavos.");
    return servicio.editarArticulo(p(req).mesa!, p(req).articulo!, {
      nombre: o.nombre === undefined ? undefined : texto(o.nombre, "nombre", 80),
      montoCentavos: o.montoCentavos === undefined ? undefined : monto(o.montoCentavos),
    });
  });

  app.delete("/mesas/:mesa/articulos/:articulo", panel, async (req) => servicio.borrarArticulo(p(req).mesa!, p(req).articulo!));

  app.post("/mesas/:mesa/cobros/:cobro/tradicional", panel, async (req) => {
    const metodo = b(req).metodo;
    if (metodo !== "efectivo" && metodo !== "tarjeta") throw peticionInvalida('"metodo" debe ser "efectivo" o "tarjeta".');
    return servicio.tradicional(p(req).mesa!, p(req).cobro!, metodo);
  });

  app.get("/panel/sesion", panel, async () => ({ ok: true }));

  app.get("/mesas", panel, async (req) => {
    const l = (req.query as Params).limite;
    const limite = l === undefined ? 20 : /^\d+$/.test(l) ? Number(l) : NaN;
    if (!(limite >= 1 && limite <= 100)) throw peticionInvalida('"limite" debe ser un entero entre 1 y 100.');
    return servicio.listarMesas(limite);
  });

  app.post("/mesas/:mesa/cobros/:cobro/reembolsado", panel, async (req) => servicio.reembolsado(p(req).mesa!, p(req).cobro!));

  app.post("/mesas/:mesa/alertas/:evento/resuelta", panel, async (req) => servicio.alertaResuelta(p(req).mesa!, p(req).evento!));

  app.post("/mesas/:mesa/pagada-tradicional", panel, async (req) => {
    const metodo = b(req).metodo;
    if (metodo !== "efectivo" && metodo !== "tarjeta") throw peticionInvalida('"metodo" debe ser "efectivo" o "tarjeta".');
    return servicio.pagadaTradicional(p(req).mesa!, metodo);
  });

  app.get("/mesas/:mesa/recibo", panel, async (req) => servicio.reciboMesa(p(req).mesa!));

  app.delete("/mesas/:mesa", panel, async (req) => servicio.eliminar(p(req).mesa!));

  app.post("/mesas/:mesa/cerrar", panel, async (req) => servicio.cerrar(p(req).mesa!));

  // ----- comensal -----
  app.get("/mesas/:mesa", async (req) => servicio.vista(p(req).mesa!));

  app.post("/mesas/:mesa/comensales", async (req, res) => res.code(201).send(servicio.unirse(p(req).mesa!, texto(b(req).nombre, "nombre", 40))));

  app.get("/mesas/:mesa/comensales/:comensal", async (req) => servicio.vistaComensal(p(req).mesa!, p(req).comensal!));

  app.get("/mesas/:mesa/comensales/:comensal/recibo", async (req) => servicio.reciboComensal(p(req).mesa!, p(req).comensal!));

  app.put("/mesas/:mesa/comensales/:comensal/reclamos/:articulo", async (req) => servicio.reclamar(p(req).mesa!, p(req).comensal!, p(req).articulo!, true));
  app.delete("/mesas/:mesa/comensales/:comensal/reclamos/:articulo", async (req) => servicio.reclamar(p(req).mesa!, p(req).comensal!, p(req).articulo!, false));

  app.put("/mesas/:mesa/articulos/:articulo/para-toda-la-mesa", async (req) => {
    const o = b(req);
    if (typeof o.valor !== "boolean") throw peticionInvalida('"valor" debe ser true o false.');
    return servicio.paraTodaLaMesa(p(req).mesa!, p(req).articulo!, texto(o.comensalId, "comensalId", 40), o.valor);
  });

  app.put("/mesas/:mesa/comensales/:comensal/propina", async (req) => {
    const o = b(req);
    if ((o.propinaBps === undefined) === (o.propinaCentavos === undefined)) throw peticionInvalida('Indica exactamente uno: "propinaBps" o "propinaCentavos".');
    const propina = o.propinaBps !== undefined ? { propinaBps: entero(o.propinaBps, "propinaBps", 0, 10000) } : { propinaCentavos: entero(o.propinaCentavos, "propinaCentavos", 0, MAX_MONTO_CENTAVOS) };
    return servicio.propina(p(req).mesa!, p(req).comensal!, propina);
  });

  app.post("/mesas/:mesa/comensales/:comensal/listo", limitado, async (req, res: FastifyReply) => {
    const { creado, ...resto } = await servicio.listo(p(req).mesa!, p(req).comensal!, celular(b(req).celular));
    return res.code(creado ? 201 : 200).send(resto);
  });

  app.post("/mesas/:mesa/comensales/:comensal/reenviar", limitado, async (req, res: FastifyReply) => {
    const { creado, ...resto } = await servicio.reenviar(p(req).mesa!, p(req).comensal!, celular(b(req).celular));
    return res.code(creado ? 201 : 200).send(resto);
  });

  app.post("/mesas/:mesa/comensales/:comensal/desbloquear", limitado, async (req) => servicio.desbloquear(p(req).mesa!, p(req).comensal!));

  app.post("/mesas/:mesa/cobros/:cobro/cubrir", limitado, async (req, res) =>
    res.code(201).send(await servicio.cubrir(p(req).mesa!, p(req).cobro!, texto(b(req).comensalId, "comensalId", 40), celular(b(req).celular))));

  // ----- tiempo real (SSE) -----
  const abiertos = new Set<() => void>();
  app.addHook("onClose", async () => {
    for (const cerrar of [...abiertos]) cerrar();
  });

  app.get("/mesas/:mesa/eventos", async (req, res) => {
    const mesaId = p(req).mesa!;
    if (!servicio.existeMesa(mesaId)) throw noEncontrado("esta mesa");
    res.hijack();
    const raw = res.raw;
    raw.writeHead(200, {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    });
    const enviar = (nombre: string, datos: unknown, id?: number) => raw.write(`${id ? `id: ${id}\n` : ""}event: ${nombre}\ndata: ${JSON.stringify(datos)}\n\n`);
    raw.write("retry: 3000\n\n");
    enviar("conectado", { mesaId, en: new Date().toISOString() });
    const baja = servicio.bus.suscribir(mesaId, (e) => enviar(e.nombre, e.datos, e.id));
    const latido = setInterval(() => raw.write(": ping\n\n"), 25_000);
    const limpiar = () => {
      clearInterval(latido);
      baja();
      abiertos.delete(cerrar);
    };
    const cerrar = () => {
      limpiar();
      raw.end();
    };
    abiertos.add(cerrar);
    req.raw.on("close", limpiar);
  });
}
