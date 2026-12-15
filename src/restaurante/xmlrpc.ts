// XML-RPC mínimo (solo lo que usa el adaptador de Odoo): llamada con int, boolean, string, double, array, struct y nil; respuesta con fault.
// shortcut: no valida el XML completo ni soporta dateTime/base64 (Odoo los devuelve como texto en los campos que pedimos); súbelo a una librería si se necesitan.
export class FaultXmlRpc extends Error {}

const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function codificarValor(v: unknown): string {
  if (v === null || v === undefined) return "<value><nil/></value>";
  if (typeof v === "boolean") return `<value><boolean>${v ? 1 : 0}</boolean></value>`;
  if (typeof v === "number") return Number.isInteger(v) ? `<value><int>${v}</int></value>` : `<value><double>${v}</double></value>`;
  if (typeof v === "string") return `<value><string>${esc(v)}</string></value>`;
  if (Array.isArray(v)) return `<value><array><data>${v.map(codificarValor).join("")}</data></array></value>`;
  if (typeof v === "object") {
    return `<value><struct>${Object.entries(v).map(([k, x]) => `<member><name>${esc(k)}</name>${codificarValor(x)}</member>`).join("")}</struct></value>`;
  }
  throw new Error("Valor no soportado en XML-RPC.");
}

export const codificarLlamada = (metodo: string, params: unknown[]) =>
  `<?xml version="1.0"?><methodCall><methodName>${esc(metodo)}</methodName><params>${params.map((p) => `<param>${codificarValor(p)}</param>`).join("")}</params></methodCall>`;

const desescapar = (t: string) => t.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&amp;/g, "&");

type Token = { tipo: "abre" | "cierra" | "vacia" | "texto"; valor: string };

function tokens(xml: string): Token[] {
  const out: Token[] = [];
  const re = /<\?[\s\S]*?\?>|<(\/?)([A-Za-z0-9.]+)[^>]*?(\/?)>|([^<]+)/g;
  for (let m = re.exec(xml); m; m = re.exec(xml)) {
    if (m[4] !== undefined) { if (m[4].trim() !== "") out.push({ tipo: "texto", valor: m[4] }); }
    else if (m[2]) out.push({ tipo: m[1] ? "cierra" : m[3] ? "vacia" : "abre", valor: m[2] });
  }
  return out;
}

/** Decodifica una `methodResponse`. Lanza `FaultXmlRpc` si trae `fault`. */
export function decodificarRespuesta(xml: string): unknown {
  const t = tokens(xml);
  let i = 0;
  const esperar = (tipo: Token["tipo"], valor: string) => {
    const x = t[i++];
    if (!x || x.tipo !== tipo || x.valor !== valor) throw new Error(`XML-RPC inválido: se esperaba <${valor}>.`);
  };
  function valor(): unknown {
    esperar("abre", "value");
    let r: unknown;
    const x = t[i]!;
    if (x.tipo === "texto") { r = desescapar(x.valor); i++; } // <value>texto</value> es una cadena
    else if (x.tipo === "cierra") r = "";
    else if (x.tipo === "vacia") { i++; r = x.valor === "nil" ? null : x.valor === "string" ? "" : (() => { throw new Error("XML-RPC inválido."); })(); }
    else {
      i++;
      switch (x.valor) {
        case "int": case "i4": case "i8": r = Number(texto()); esperar("cierra", x.valor); break;
        case "double": r = Number(texto()); esperar("cierra", x.valor); break;
        case "boolean": r = texto().trim() === "1"; esperar("cierra", x.valor); break;
        case "string": r = texto(); esperar("cierra", x.valor); break;
        case "array": {
          esperar("abre", "data");
          const a: unknown[] = [];
          while (t[i]?.tipo === "abre" && t[i]!.valor === "value") a.push(valor());
          if (t[i]?.tipo === "vacia" && t[i]!.valor === "data") i++; else esperar("cierra", "data");
          esperar("cierra", "array");
          r = a;
          break;
        }
        case "struct": {
          const o: Record<string, unknown> = {};
          while (t[i]?.tipo === "abre" && t[i]!.valor === "member") {
            i++;
            esperar("abre", "name");
            const k = texto();
            esperar("cierra", "name");
            o[k] = valor();
            esperar("cierra", "member");
          }
          esperar("cierra", "struct");
          r = o;
          break;
        }
        default: r = texto(); esperar("cierra", x.valor); // dateTime.iso8601, base64: como texto
      }
    }
    if (t[i]?.tipo === "cierra" && t[i]!.valor === "value") i++; else throw new Error("XML-RPC inválido: falta </value>.");
    return r;
  }
  function texto(): string {
    if (t[i]?.tipo === "texto") return desescapar(t[i++]!.valor);
    return "";
  }
  esperar("abre", "methodResponse");
  const x = t[i++]!;
  if (x.tipo === "abre" && x.valor === "fault") {
    const f = valor() as { faultString?: string };
    throw new FaultXmlRpc(String(f.faultString ?? "Fallo en el servidor XML-RPC."));
  }
  if (x.tipo !== "abre" || x.valor !== "params") throw new Error("XML-RPC inválido.");
  esperar("abre", "param");
  return valor();
}

export async function llamar(f: typeof fetch, url: string, metodo: string, params: unknown[]): Promise<unknown> {
  const r = await f(url, { method: "POST", headers: { "content-type": "text/xml" }, body: codificarLlamada(metodo, params), redirect: "manual", signal: AbortSignal.timeout(30_000) });
  if (!r.ok) throw new Error(`El servidor XML-RPC respondió ${r.status}.`);
  return decodificarRespuesta(await r.text());
}
