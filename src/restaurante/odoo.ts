// Adaptador OPCIONAL para Odoo Community (POS de código abierto, autohospedado): lee el menú por XML-RPC y lo manda a POST /api/pos/v1/menu.
// Solo lectura en Odoo. Probado únicamente contra un servidor XML-RPC falso (docs/restaurante.md); falta probarlo contra un Odoo real.
import { llamar } from "./xmlrpc.ts";

type Entorno = Record<string, string | undefined>;
export type PlatilloOdoo = { idExterno: string; nombre: string; precio: string; categoria: string; activo: boolean };

const HTTPS_O_LOCAL = (u: URL) => u.protocol === "https:" || (u.protocol === "http:" && ["localhost", "127.0.0.1"].includes(u.hostname));

function urlBase(v: string | undefined, nombre: string): URL {
  let u: URL;
  try {
    u = new URL(v ?? "");
  } catch {
    throw new Error(`${nombre} falta o no es una URL.`);
  }
  if (!HTTPS_O_LOCAL(u)) throw new Error(`${nombre} debe ser https (http solo para localhost).`);
  return u;
}

/** Lee de Odoo los productos con `available_in_pos = True`. Categoría: `pos_categ_ids` (Odoo 18) o `pos_categ_id` (versiones anteriores), según lo que exista. */
export async function leerMenuOdoo(env: Entorno, f: typeof fetch = fetch): Promise<PlatilloOdoo[]> {
  const base = urlBase(env.ODOO_URL, "ODOO_URL");
  const { ODOO_DB: bd, ODOO_USUARIO: usuario, ODOO_CLAVE: clave } = env;
  if (!bd || !usuario || !clave) throw new Error("Faltan ODOO_DB, ODOO_USUARIO u ODOO_CLAVE en el entorno.");
  const ruta = (r: string) => new URL(r, base.href.endsWith("/") ? base.href : `${base.href}/`).href;
  const uid = await llamar(f, ruta("xmlrpc/2/common"), "authenticate", [bd, usuario, clave, {}]);
  if (typeof uid !== "number" || uid <= 0) throw new Error("Odoo rechazó el usuario o la clave.");
  const obj = (modelo: string, metodo: string, args: unknown[], kw: Record<string, unknown> = {}) =>
    llamar(f, ruta("xmlrpc/2/object"), "execute_kw", [bd, uid, clave, modelo, metodo, args, kw]);

  const campos = (await obj("product.product", "fields_get", [], { attributes: ["type"] })) as Record<string, unknown>;
  const muchos = "pos_categ_ids" in campos;
  const catCampo = muchos ? "pos_categ_ids" : "pos_categ_id" in campos ? "pos_categ_id" : null;
  const productos = (await obj("product.product", "search_read", [[["available_in_pos", "=", true]]], {
    fields: ["name", "list_price", ...(catCampo ? [catCampo] : [])], order: "id",
  })) as { id: number; name: string; list_price: number; [k: string]: unknown }[];

  const nombresCat = new Map<number, string>();
  if (muchos) {
    const ids = [...new Set(productos.flatMap((p) => (Array.isArray(p.pos_categ_ids) ? (p.pos_categ_ids as number[]) : [])))];
    if (ids.length) for (const c of (await obj("pos.category", "read", [ids], { fields: ["name"] })) as { id: number; name: string }[]) nombresCat.set(c.id, c.name);
  }
  return productos.map((p) => {
    const c = catCampo === null ? null : p[catCampo];
    const categoria = muchos ? (Array.isArray(c) && c.length ? nombresCat.get(c[0] as number) ?? "" : "") : Array.isArray(c) ? String(c[1] ?? "") : "";
    return { idExterno: `odoo:${p.id}`, nombre: String(p.name), precio: Number(p.list_price).toFixed(2), categoria, activo: true };
  });
}

/** Manda el menú a Mesa en lotes de 1000. Devuelve lo que Mesa creó y actualizó. */
export async function enviarAMesa(env: Entorno, platillos: PlatilloOdoo[], f: typeof fetch = fetch): Promise<{ creados: number; actualizados: number }> {
  const base = urlBase(env.MESA_URL ?? "http://127.0.0.1:3000", "MESA_URL");
  if (!env.RESTAURANTE_TOKEN) throw new Error("Falta RESTAURANTE_TOKEN en el entorno.");
  let creados = 0, actualizados = 0;
  for (let i = 0; i < platillos.length; i += 1000) {
    const r = await f(new URL("/api/pos/v1/menu", base), {
      method: "POST", redirect: "manual", signal: AbortSignal.timeout(30_000),
      headers: { "content-type": "application/json", "x-restaurante-token": env.RESTAURANTE_TOKEN },
      body: JSON.stringify({ platillos: platillos.slice(i, i + 1000) }),
    });
    const j = (await r.json().catch(() => ({}))) as { creados?: number; actualizados?: number; error?: string };
    if (!r.ok) throw new Error(`Mesa respondió ${r.status}: ${j.error ?? "sin detalle"}`);
    creados += j.creados ?? 0;
    actualizados += j.actualizados ?? 0;
  }
  return { creados, actualizados };
}
