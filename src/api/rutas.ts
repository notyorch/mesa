// Rutas REST bajo /api (contrato en docs/api.md). Solo valida la forma de la petición; las reglas viven en servicio.ts.
import { createHash, timingSafeEqual } from "node:crypto";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { ErrorApi, noEncontrado, peticionInvalida } from "./errores.ts";
import type { ArticuloNuevo, Servicio } from "./servicio.ts";
import { claveMesa, type Meseros, type SesionMesero } from "../meseros/meseros.ts";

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
  meseros?: Meseros,
  seg: { maxSsePorIp?: number } = {},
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

  // Quien entra con un acceso de mesero (#52) y no con PANEL_TOKEN. PANEL_TOKEN es el acceso general: sin turno ni restricción de mesas.
  const sesiones = new WeakMap<FastifyRequest, SesionMesero>();
  const exigirPanel = async (req: FastifyRequest) => {
    const recibido = req.headers["x-panel-token"];
    const mesero = meseros?.porToken(recibido);
    if (mesero) return void sesiones.set(req, mesero);
    if (!panelToken) throw new ErrorApi(503, "panel_sin_configurar", "El panel del mesero no está configurado en el servidor.");
    if (!mismoToken(panelToken, recibido)) throw new ErrorApi(401, "token_invalido", "Falta el token del mesero o es incorrecto.");
  };
  const panel = { preHandler: exigirPanel };
  /** Rutas que cobran o cambian una cuenta: con acceso de mesero exigen turno vigente y que la mesa sea de su turno (403 `turno_inactivo`). */
  const exigirTurnoEnMesa = async (req: FastifyRequest) => {
    await exigirPanel(req);
    const m = sesiones.get(req);
    if (m) meseros!.exigirTurno(m, meseros!.nombreDeMesa((req.params as Params).mesa ?? "") ?? undefined);
  };
  const panelTurno = { preHandler: exigirTurnoEnMesa };

  const p = (req: FastifyRequest) => req.params as Params;
  const b = (req: FastifyRequest) => objeto(req.body ?? {});

  /**
   * Rutas de un comensal concreto (#55): `X-Comensal-Token` debe ser el de ESE comensal (`:comensal` o `comensalId` del cuerpo, que es quien paga o cubre).
   * El panel (PANEL_TOKEN o acceso de mesero, este con turno y mesa suyos) pasa por su propia vía. Sin credencial: 403, no 401, para que el bloqueo por
   * tokens equivocados del panel no cuente a un comensal que perdió su token.
   */
  const exigirComensal = async (req: FastifyRequest) => {
    if (req.headers["x-panel-token"] !== undefined) return exigirTurnoEnMesa(req);
    const cuerpo = req.body !== null && typeof req.body === "object" ? (req.body as Cuerpo) : {};
    const comensalId = p(req).comensal ?? (typeof cuerpo.comensalId === "string" ? cuerpo.comensalId : undefined);
    const r = comensalId ? servicio.autorizarComensal(p(req).mesa!, comensalId, req.headers["x-comensal-token"]) : "invalido";
    if (r === "ok") return;
    if (r === "sin_token") throw new ErrorApi(403, "comensal_sin_token", "Tu lugar en la mesa es de antes de una actualización. Vuelve a entrar a la mesa con tu nombre.");
    throw new ErrorApi(403, "token_comensal_invalido", "No puedes ver ni cambiar la cuenta de otra persona.");
  };
  const propio = { preHandler: exigirComensal };
  const conLimite = { preHandler: [exigirComensal, limitar] }; // primero quién eres, luego cuántas veces

  // ----- mesero -----
  app.post("/mesas", panel, async (req, res) => {
    const o = b(req);
    const mesero = sesiones.get(req);
    if (mesero) meseros!.exigirTurno(mesero, texto(o.nombre, "nombre"));
    const articulos = o.articulos === undefined ? [] : Array.isArray(o.articulos) ? o.articulos.map(articuloNuevo) : (() => { throw peticionInvalida('"articulos" debe ser una lista.'); })();
    const comensalesEsperados = o.comensalesEsperados == null ? null : entero(o.comensalesEsperados, "comensalesEsperados", 1, 30);
    return res.code(201).send(servicio.abrirMesa({ nombre: texto(o.nombre, "nombre"), articulos, comensalesEsperados, meseroId: mesero?.id ?? null }));
  });

  app.post("/mesas/:mesa/articulos", panelTurno, async (req, res) => res.code(201).send(servicio.crearArticulo(p(req).mesa!, articuloNuevo(req.body))));

  app.patch("/mesas/:mesa/articulos/:articulo", panelTurno, async (req) => {
    const o = b(req);
    if (o.nombre === undefined && o.montoCentavos === undefined) throw peticionInvalida("Indica nombre o montoCentavos.");
    return servicio.editarArticulo(p(req).mesa!, p(req).articulo!, {
      nombre: o.nombre === undefined ? undefined : texto(o.nombre, "nombre", 80),
      montoCentavos: o.montoCentavos === undefined ? undefined : monto(o.montoCentavos),
    });
  });

  app.delete("/mesas/:mesa/articulos/:articulo", panelTurno, async (req) => servicio.borrarArticulo(p(req).mesa!, p(req).articulo!));

  app.post("/mesas/:mesa/cobros/:cobro/tradicional", panelTurno, async (req) => {
    const metodo = b(req).metodo;
    if (metodo !== "efectivo" && metodo !== "tarjeta") throw peticionInvalida('"metodo" debe ser "efectivo" o "tarjeta".');
    return servicio.tradicional(p(req).mesa!, p(req).cobro!, metodo);
  });

  /** Sesión del panel. Con acceso de mesero devuelve su nombre y el estado de su turno (hora del servidor); con PANEL_TOKEN solo `ok`. */
  app.get("/panel/sesion", panel, async (req) => {
    const m = sesiones.get(req);
    return m ? { ok: true, rol: "mesero", mesero: { nombre: m.nombre }, turno: meseros!.vistaTurno(m.id) } : { ok: true };
  });

  app.get("/mesas", panel, async (req) => {
    const l = (req.query as Params).limite;
    const limite = l === undefined ? 20 : /^\d+$/.test(l) ? Number(l) : NaN;
    if (!(limite >= 1 && limite <= 100)) throw peticionInvalida('"limite" debe ser un entero entre 1 y 100.');
    const mesero = sesiones.get(req);
    if (!mesero) return servicio.listarMesas(limite);
    // Con acceso de mesero solo se ven las mesas de su turno; sin turno, ninguna.
    const t = meseros!.vistaTurno(mesero.id);
    const claves = new Set(t.mesas.map(claveMesa));
    return servicio.listarMesas(limite, t.activo ? (nombre) => claves.has(claveMesa(nombre)) : () => false);
  });

  app.post("/mesas/:mesa/cobros/:cobro/reembolsado", panelTurno, async (req) => servicio.reembolsado(p(req).mesa!, p(req).cobro!));

  app.post("/mesas/:mesa/alertas/:evento/resuelta", panelTurno, async (req) => servicio.alertaResuelta(p(req).mesa!, p(req).evento!));

  app.post("/mesas/:mesa/pagada-tradicional", panelTurno, async (req) => {
    const metodo = b(req).metodo;
    if (metodo !== "efectivo" && metodo !== "tarjeta") throw peticionInvalida('"metodo" debe ser "efectivo" o "tarjeta".');
    return servicio.pagadaTradicional(p(req).mesa!, metodo);
  });

  app.get("/mesas/:mesa/recibo", panelTurno, async (req) => servicio.reciboMesa(p(req).mesa!));

  app.delete("/mesas/:mesa", panelTurno, async (req) => servicio.eliminar(p(req).mesa!));

  app.post("/mesas/:mesa/cerrar", panelTurno, async (req) => servicio.cerrar(p(req).mesa!));

  // ----- comensal -----
  app.get("/mesas/:mesa", async (req) => servicio.vista(p(req).mesa!));

  app.post("/mesas/:mesa/comensales", async (req, res) => res.code(201).send(servicio.unirse(p(req).mesa!, texto(b(req).nombre, "nombre", 40))));

  app.get("/mesas/:mesa/comensales/:comensal", propio, async (req) => servicio.vistaComensal(p(req).mesa!, p(req).comensal!));

  app.get("/mesas/:mesa/comensales/:comensal/recibo", propio, async (req) => servicio.reciboComensal(p(req).mesa!, p(req).comensal!));

  app.put("/mesas/:mesa/comensales/:comensal/reclamos/:articulo", propio, async (req) => servicio.reclamar(p(req).mesa!, p(req).comensal!, p(req).articulo!, true));
  app.delete("/mesas/:mesa/comensales/:comensal/reclamos/:articulo", propio, async (req) => servicio.reclamar(p(req).mesa!, p(req).comensal!, p(req).articulo!, false));

  app.put("/mesas/:mesa/articulos/:articulo/para-toda-la-mesa", propio, async (req) => {
    const o = b(req);
    if (typeof o.valor !== "boolean") throw peticionInvalida('"valor" debe ser true o false.');
    return servicio.paraTodaLaMesa(p(req).mesa!, p(req).articulo!, texto(o.comensalId, "comensalId", 40), o.valor);
  });

  app.put("/mesas/:mesa/comensales/:comensal/propina", propio, async (req) => {
    const o = b(req);
    if ((o.propinaBps === undefined) === (o.propinaCentavos === undefined)) throw peticionInvalida('Indica exactamente uno: "propinaBps" o "propinaCentavos".');
    const propina = o.propinaBps !== undefined ? { propinaBps: entero(o.propinaBps, "propinaBps", 0, 10000) } : { propinaCentavos: entero(o.propinaCentavos, "propinaCentavos", 0, MAX_MONTO_CENTAVOS) };
    return servicio.propina(p(req).mesa!, p(req).comensal!, propina);
  });

  app.post("/mesas/:mesa/comensales/:comensal/listo", conLimite, async (req, res: FastifyReply) => {
    const { creado, ...resto } = await servicio.listo(p(req).mesa!, p(req).comensal!, celular(b(req).celular));
    return res.code(creado ? 201 : 200).send(resto);
  });

  app.post("/mesas/:mesa/comensales/:comensal/reenviar", conLimite, async (req, res: FastifyReply) => {
    const { creado, ...resto } = await servicio.reenviar(p(req).mesa!, p(req).comensal!, celular(b(req).celular));
    return res.code(creado ? 201 : 200).send(resto);
  });

  app.post("/mesas/:mesa/comensales/:comensal/desbloquear", conLimite, async (req) => servicio.desbloquear(p(req).mesa!, p(req).comensal!));

  app.post("/mesas/:mesa/cobros/:cobro/cubrir", conLimite, async (req, res) =>
    res.code(201).send(await servicio.cubrir(p(req).mesa!, p(req).cobro!, texto(b(req).comensalId, "comensalId", 40), celular(b(req).celular))));

  // ----- tiempo real (SSE) -----
  const abiertos = new Set<() => void>();
  const sseIp = new Map<string, number>(); // conexiones abiertas por IP: cada una retiene un socket y un temporizador
  const maxSse = seg.maxSsePorIp ?? 40;
  app.addHook("onClose", async () => {
    for (const cerrar of [...abiertos]) cerrar();
  });

  app.get("/mesas/:mesa/eventos", async (req, res) => {
    const mesaId = p(req).mesa!;
    if (!servicio.existeMesa(mesaId)) throw noEncontrado("esta mesa");
    const ip = req.ip;
    if ((sseIp.get(ip) ?? 0) >= maxSse) throw new ErrorApi(429, "demasiadas_conexiones", "Demasiadas conexiones abiertas desde tu red. Cierra otras pestañas e intenta de nuevo.");
    sseIp.set(ip, (sseIp.get(ip) ?? 0) + 1);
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
    let liberada = false;
    const limpiar = () => {
      if (!liberada) {
        liberada = true;
        const n = (sseIp.get(ip) ?? 1) - 1;
        if (n <= 0) sseIp.delete(ip); else sseIp.set(ip, n);
      }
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
