// Vista imprimible del recibo simbólico de Mesa (API v1.9), compartida por la app del comensal y el panel.
// Recibe lo que devuelve el backend (no calcula partes ni totales) y arma el DOM con textContent; nunca HTML armado a mano.
// Imprimir o guardar como PDF lo resuelve el navegador (`window.print()` + `@media print` en recibo.css).

export const TEXTO_NO_FISCAL = "Recibo de Mesa. No es un comprobante fiscal.";
export const TEXTO_CEP = "El comprobante oficial de tu transferencia es el CEP de Banxico: consúltalo en https://www.banxico.org.mx/cep/ con la clave de rastreo.";
export const TEXTO_SIN_RASTREO = "El comprobante de tu transferencia está en la app de tu banco.";
export const TEXTO_SIN_RASTREO_TARJETA = "Tu banco emite el comprobante de tu pago con tarjeta.";

const ZONA = "America/Mexico_City";
const dinero = (c) => (window.Mesa ? window.Mesa.dineroDeCentavos(c) : `$${(c / 100).toFixed(2)}`);
const dineroMxn = (c) => (window.Mesa ? window.Mesa.dineroDeCentavos(c, { moneda: true }) : `$${(c / 100).toFixed(2)} MXN`);

/** Fecha y hora de la CDMX, p. ej. "15 dic 2026, 1:05 p.m.". */
export function fechaCdmx(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("es-MX", { timeZone: ZONA, day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }).format(d);
}

const MEDIOS = { codi_push: "Solicitud de pago CoDi", codi_qr: "QR CoDi", enlace: "Enlace de pago", efectivo: "Efectivo", tarjeta: "Tarjeta" };
const medioTexto = (m) => MEDIOS[m] ?? "Otro medio";

function h(tag, props = {}, ...hijos) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === null || v === undefined || v === false) continue;
    if (k === "clase") el.className = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? "" : String(v));
  }
  for (const x of hijos.flat()) if (x !== null && x !== undefined && x !== false) el.append(x instanceof Node ? x : document.createTextNode(String(x)));
  return el;
}
const monto = (c, mxn = false) => h("span", { clase: "m-monto" }, mxn ? dineroMxn(c) : dinero(c));
const fila = (etiqueta, valor, clase = "") => h("div", { clase: `recibo__fila ${clase}`.trim() }, h("dt", {}, etiqueta), h("dd", {}, valor));

/** Medio con el que se pagó un cobro de Pey, sin afirmar CoDi cuando fue un enlace (puede ser tarjeta). */
function medioPey(p) {
  if (p.medio === "enlace") return p.metodoPago === "CODI" ? "Enlace de pago, pagado con CoDi" : p.metodoPago === "CARD" ? "Enlace de pago, pagado con tarjeta" : "Enlace de pago";
  return medioTexto(p.medio);
}

/** Líneas "Cómo se pagó" de un pago de Pey. Los datos que Pey no mandó no se muestran. */
function lineasPey(p) {
  return [
    fila("Medio", medioPey(p)),
    p.pagadoEn ? fila("Fecha del pago (CDMX)", fechaCdmx(p.pagadoEn)) : null,
    p.claveRastreo ? fila("Clave de rastreo", h("span", { clase: "recibo__codigo" }, p.claveRastreo)) : null,
    p.bancoPagador ? fila("Clave del banco del pagador", h("span", { clase: "recibo__codigo" }, p.bancoPagador)) : null,
    p.transaccionPey ? fila("Id de transacción de Pey", h("span", { clase: "recibo__codigo" }, p.transaccionPey)) : null,
  ];
}

/** Resumen de una línea para la tabla de la mesa. */
function pagoCorto(r) {
  const p = r.pago;
  if (p.tipo === "pey") return medioPey(p);
  if (p.tipo === "cubierto_por_comensal") return `Cubierto por ${p.cubiertoPor.nombre} (${medioPey(p.pago)})`;
  if (p.tipo === "tradicional") return `Cobrado por el mesero (${medioTexto(p.metodo).toLowerCase()})`;
  return "Sin cobro";
}

function rastreoDe(r) {
  const p = r.pago;
  return p.tipo === "pey" ? p.claveRastreo : p.tipo === "cubierto_por_comensal" ? p.pago.claveRastreo : null;
}

const ALERTAS = {
  duplicado: (a) => `Pago repetido de ${dinero(a.montoCentavos)}`,
  monto_distinto: (a) => `Pago de ${dinero(a.montoCentavos)} distinto al cobro`,
  pago_tardio: (a) => `Pago tardío de ${dinero(a.montoCentavos)}`,
};
function bloqueAlertas(alertas) {
  if (!alertas.length) return null;
  return h("section", { clase: "recibo__bloque", "aria-label": "Devoluciones" },
    h("h2", { clase: "movil-subtitulo" }, "Devoluciones"),
    h("ul", { clase: "recibo__lista" }, alertas.map((a) =>
      h("li", {}, `${a.comensal ? `${a.comensal}: ` : ""}${(ALERTAS[a.tipo] ?? ALERTAS.duplicado)(a)}. ${a.resuelta ? "Ya se devolvió." : "El mesero lo devuelve."}`))));
}

function notaCep(hayRastreo, hayPeyTarjeta) {
  return h("p", { clase: "m-nota recibo__nota" }, hayRastreo ? TEXTO_CEP : hayPeyTarjeta ? TEXTO_SIN_RASTREO_TARJETA : TEXTO_SIN_RASTREO);
}

function parteTexto(p) {
  if (p.origen === "mesa") return "Para toda la mesa";
  if (p.origen === "sin_reclamar") return `Sin reclamar, entre ${p.entre}`;
  return p.compartido ? `Compartido entre ${p.entre}` : "Solo tuyo";
}

function hojaComensal(r) {
  const p = r.pago;
  const pey = p.tipo === "pey" ? p : p.tipo === "cubierto_por_comensal" ? p.pago : null;
  const fecha = pey?.pagadoEn ?? r.mesa.cerradaEn ?? r.generadoEn;
  return [
    h("p", { clase: "m-nota recibo__nota recibo__aviso" }, TEXTO_NO_FISCAL),
    h("dl", { clase: "recibo__datos" },
      fila("Mesa", r.mesa.nombre), fila("Comensal", r.comensal.nombre), fila("Fecha y hora (CDMX)", fechaCdmx(fecha)), fila("Folio de Mesa", h("span", { clase: "recibo__codigo" }, r.folio ?? "Sin cobro"))),
    h("section", { clase: "recibo__bloque", "aria-label": "Lo que consumiste" },
      h("h2", { clase: "movil-subtitulo" }, "Lo que consumiste"),
      r.partes.length ? h("ul", { clase: "recibo__lista" }, r.partes.map((x) =>
        h("li", { clase: "recibo__parte" }, h("span", {}, x.nombre, h("span", { clase: "m-nota" }, ` · ${parteTexto(x)}`)), monto(x.montoCentavos)))) : h("p", { clase: "m-nota" }, "No consumiste nada.")),
    h("dl", { clase: "recibo__totales" },
      fila("Consumo", monto(r.consumoCentavos)), fila("Propina", monto(r.propinaCentavos)), fila("Total", monto(r.totalCentavos, true), "recibo__total")),
    h("section", { clase: "recibo__bloque", "aria-label": "Cómo se pagó" },
      h("h2", { clase: "movil-subtitulo" }, "Cómo se pagó"),
      p.tipo === "pey" ? h("dl", { clase: "recibo__datos" }, lineasPey(p))
        : p.tipo === "cubierto_por_comensal" ? [h("p", { clase: "movil-cuerpo" }, `${p.cubiertoPor.nombre} cubrió tu parte.`), h("dl", { clase: "recibo__datos" }, lineasPey(p.pago))]
        : p.tipo === "tradicional" ? h("p", { clase: "movil-cuerpo" }, `El mesero cobró tu parte en ${p.metodo === "tarjeta" ? "tarjeta" : "efectivo"}.`)
        : h("p", { clase: "movil-cuerpo" }, "Tu parte fue de $0.00. No hubo cobro."),
      r.cubrio.length ? h("div", { clase: "recibo__cubrio" }, r.cubrio.map((c) =>
        h("div", {}, h("p", { clase: "movil-cuerpo" }, `También cubriste la parte de ${c.nombre}: `, monto(c.montoCentavos), "."), h("dl", { clase: "recibo__datos" }, lineasPey(c.pago))))) : null),
    bloqueAlertas(r.alertas),
    p.tipo === "tradicional" || p.tipo === "sin_cobro" ? null : notaCep(Boolean(rastreoDe(r) || r.cubrio.some((c) => c.pago.claveRastreo)), pey?.metodoPago === "CARD"),
  ];
}

function hojaMesa(r) {
  const hayRastreo = r.comensales.some((c) => rastreoDe(c));
  const hayPey = r.comensales.some((c) => c.pago.tipo === "pey" || c.pago.tipo === "cubierto_por_comensal");
  return [
    h("p", { clase: "m-nota recibo__nota recibo__aviso" }, TEXTO_NO_FISCAL),
    h("dl", { clase: "recibo__datos" },
      fila("Mesa", r.mesa.nombre), fila("Abierta (CDMX)", fechaCdmx(r.mesa.creadaEn)), fila("Cerrada (CDMX)", fechaCdmx(r.mesa.cerradaEn)), fila("Comensales", String(r.comensales.length))),
    h("section", { clase: "recibo__bloque", "aria-label": "Comensales" },
      h("h2", { clase: "movil-subtitulo" }, "Comensales"),
      h("table", { clase: "recibo__tabla" },
        h("thead", {}, h("tr", {}, ["Comensal", "Consumo", "Propina", "Total", "Cómo pagó"].map((t, i) => h("th", { scope: "col", clase: i > 0 && i < 4 ? "recibo__num" : "" }, t)))),
        h("tbody", {}, r.comensales.map((c) => h("tr", {},
          h("th", { scope: "row" }, c.comensal.nombre, h("span", { clase: "m-nota recibo__bloquefila" }, `Folio ${c.folio ?? "sin cobro"}`)),
          h("td", { clase: "recibo__num" }, monto(c.consumoCentavos)), h("td", { clase: "recibo__num" }, monto(c.propinaCentavos)), h("td", { clase: "recibo__num" }, monto(c.totalCentavos)),
          h("td", {}, pagoCorto(c),
            rastreoDe(c) ? h("span", { clase: "m-nota recibo__bloquefila" }, `Clave de rastreo ${rastreoDe(c)}`) : null,
            c.pago.tipo === "pey" && c.pago.transaccionPey ? h("span", { clase: "m-nota recibo__bloquefila" }, `Transacción de Pey ${c.pago.transaccionPey}`) : null)))))),
    h("dl", { clase: "recibo__totales" },
      fila("Consumo", monto(r.consumoCentavos)), fila("Propina", monto(r.propinaCentavos)), fila("Total de la cuenta", monto(r.totalCentavos, true), "recibo__total"), fila("Total cobrado", monto(r.cobradoCentavos, true), "recibo__total")),
    r.porMedio.length ? h("section", { clase: "recibo__bloque", "aria-label": "Cobrado por medio" },
      h("h2", { clase: "movil-subtitulo" }, "Cobrado por medio"),
      h("ul", { clase: "recibo__lista" }, r.porMedio.map((m) => h("li", { clase: "recibo__parte" }, h("span", {}, medioTexto(m.medio), h("span", { clase: "m-nota" }, ` · ${m.comensales} ${m.comensales === 1 ? "comensal" : "comensales"}`)), monto(m.montoCentavos))))) : null,
    bloqueAlertas(r.alertas),
    hayPey ? notaCep(hayRastreo, false) : null,
  ];
}

const NS = "http://www.w3.org/2000/svg";
/** Palomita que se dibuja (solo CSS: trazo con stroke-dashoffset). Decorativa: el aviso para lectores ya lo da la app. */
function palomita() {
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("class", "recibo__palomita-svg");
  const trazo = document.createElementNS(NS, "path");
  trazo.setAttribute("d", "M5.5 12.5l4.2 4.2L18.5 7.5");
  trazo.setAttribute("pathLength", "100");
  svg.append(trazo);
  return h("div", { clase: "recibo__palomita", "aria-hidden": "true" }, svg);
}

const claveVisto = (folio) => `mesa.recibo.visto:${folio}`;
/** ¿Ya se mostró la animación de este pago en esta pestaña? Sin sessionStorage se asume que sí (mejor no repetir). */
export function reciboVisto(folio) {
  try { return sessionStorage.getItem(claveVisto(folio)) !== null; } catch { return true; }
}
function marcarVisto(folio) { try { sessionStorage.setItem(claveVisto(folio), "1"); } catch { /* sin almacenamiento */ } }

/**
 * Abre la vista imprimible encima de la pantalla. `tipo`: "comensal" o "mesa". Devuelve una función que la cierra.
 * `alCerrar` corre al cerrarse (para devolver el foco). Con `animar` (solo comensal, una vez por pago): palomita y recibo saliendo
 * de una ranura; con prefers-reduced-motion el recibo aparece completo de inmediato.
 */
export function abrirRecibo(datos, tipo, alCerrar = () => {}, { animar = false } = {}) {
  document.getElementById("recibo-imprimible")?.remove();
  const esComensal = tipo === "comensal";
  const reducido = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const conAnimacion = animar && esComensal && !reducido;
  if (animar && datos.folio) marcarVisto(datos.folio);
  const tituloPrevio = document.title;
  // El nombre de archivo que sugiere el navegador al guardar en PDF sale de document.title.
  if (esComensal) document.title = `Recibo Mesa ${datos.mesa.nombre} ${datos.comensal.nombre}`.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim();
  const titulo = h("h1", { clase: `${esComensal ? "movil-titulo" : "mesero-titulo"} recibo__titulo`, id: "recibo-titulo", tabindex: "-1" }, tipo === "mesa" ? "Recibo de la mesa" : "Recibo de Mesa");
  let fin = null;
  const cerrar = () => {
    clearTimeout(fin);
    capa.remove();
    document.removeEventListener("keydown", teclas);
    document.body.removeAttribute("data-recibo");
    document.title = tituloPrevio;
    alCerrar();
  };
  const teclas = (ev) => { if (ev.key === "Escape") cerrar(); };
  const imprimir = h("button", { type: "button", clase: "m-boton m-boton--primario", onclick: () => window.print() }, esComensal ? "Guardar en PDF" : "Guardar o imprimir");
  const cerrarBtn = h("button", { type: "button", clase: "m-boton m-boton--secundario", onclick: cerrar }, "Cerrar");
  // Marca del restaurante (white label): el servidor pone .m-marca en la página; sin marca propia no hay nada que copiar.
  const marca = document.querySelector("header.m-marca")?.cloneNode(true) ?? null;
  const hoja = h("article", { clase: `recibo__hoja${esComensal ? " recibo__hoja--ticket" : ""}`, "data-theme": "dia" }, marca, titulo, ...(tipo === "mesa" ? hojaMesa(datos) : hojaComensal(datos)).flat().filter(Boolean));
  const capa = h("div", { id: "recibo-imprimible", clase: "recibo-capa", role: "dialog", "aria-modal": "true", "aria-labelledby": "recibo-titulo", "data-animar": conAnimacion ? "1" : null },
    h("div", { clase: "recibo__acciones no-imprimir" }, imprimir, cerrarBtn),
    esComensal ? h("div", { clase: "recibo__ranura no-imprimir", "aria-hidden": "true" }) : null,
    h("div", { clase: "recibo__salida" }, hoja),
    conAnimacion ? palomita() : null);
  document.body.append(capa);
  document.body.setAttribute("data-recibo", "abierto");
  document.addEventListener("keydown", teclas);
  titulo.focus({ preventScroll: true });
  if (conAnimacion) {
    // Un toque salta la animación; si no, termina sola en menos de 3 s.
    const terminar = () => capa.removeAttribute("data-animar");
    capa.addEventListener("pointerdown", terminar, { once: true });
    fin = setTimeout(terminar, 2800);
  }
  return cerrar;
}
