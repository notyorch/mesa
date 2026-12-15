// App web móvil del comensal (/m/<mesa>). Sin cuentas ni instalación: la identidad es el id que
// devuelve el API al unirse, guardado en localStorage. El GET de la mesa es la verdad; los eventos SSE
// solo avisan que hay que volver a pedirlo. Nada del servidor entra con innerHTML.
import { abrirRecibo, reciboVisto } from "../recibo/recibo.js";
import { qrMatriz, qrTrazo } from "./qr.js";
import {
  PROPINAS_RAPIDAS_BPS, pesos, nombresEnLista, yoDe, miFila, cobrosPorPagar, pantalla, tarjetaPlatillo, tarjetasCubrir, coberturaConfirmada,
  progreso, estadoDeComensal, celularValido, leerPesos, bpsParaPropina, datosDePago, errorParaMostrar, retornoDePago, segundosPara, detalleParte, avisoParaTodaLaMesa,
} from "./estado.js";

const $ = (c) => (window.Mesa ? window.Mesa.dineroDeCentavos(c) : pesos(c));
const mesaId = decodeURIComponent(location.pathname.split("/").filter(Boolean).pop() ?? "");
const claveId = `mesa:comensal:${mesaId}`;
const claveSecreto = `mesa:comensal-secreto:${mesaId}`; // #55: lo que prueba que este celular es ese comensal; viaja solo en X-Comensal-Token
const EVENTOS = ["conectado", "comensal_unido", "reclamo_cambiado", "articulo_cambiado", "propina_cambiada", "listo", "comensal_desbloqueado",
  "cobro_creado", "cobro_pagado", "cobro_expirado", "cobro_cancelado", "cobro_error", "faltante_cubierto", "mesa_cerrada", "mesa_eliminada"];

const st = { yoId: leerId(), secreto: leerSecreto(), datos: null, vista: null, ui: { retorno: retornoDePago(location.search), paso: "eligiendo", red: "ok", otra: null, otraError: null, cuentaCambio: false, celular: "", celularError: null }, errorMesa: null, errores: {}, ocupado: new Set(), pantallaPrev: null, listoPrev: false, pidiendo: false, repetir: false };
let limpiezas = [];
let despues = []; // se ejecuta al terminar de pintar, ya con los nodos en el documento

function leerId() { try { return localStorage.getItem(claveId); } catch { return null; } }
function leerSecreto() { try { return localStorage.getItem(claveSecreto); } catch { return null; } }
function guardarSecreto(t) { try { t ? localStorage.setItem(claveSecreto, t) : localStorage.removeItem(claveSecreto); } catch { /* sin almacenamiento: se pierde al recargar */ } }
function guardarId(id) { try { id ? localStorage.setItem(claveId, id) : localStorage.removeItem(claveId); } catch { /* sin almacenamiento: se pierde al recargar */ } }

// ---------- DOM ----------
function h(tag, props = {}, ...hijos) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k === "clase" ? "class" : k, v === true ? "" : String(v));
  }
  const poner = (x) => { if (Array.isArray(x)) x.forEach(poner); else if (x !== null && x !== undefined && x !== false) el.append(x instanceof Node ? x : document.createTextNode(String(x))); };
  hijos.forEach(poner);
  return el;
}
const icono = (n) => h("span", { "data-icono": n, "aria-hidden": "true" });
const avatar = (c, clase = "") => h("span", { clase: `m-avatar ${clase}`.trim(), "data-color": window.Mesa ? window.Mesa.colorAvatar(c.orden) : c.orden }, window.Mesa ? window.Mesa.iniciales(c.nombre) : c.nombre[0]);
const monto = (c, extra = "") => h("span", { clase: `m-monto ${extra}`.trim() }, $(c));
const boton = (texto, props = {}, ...mas) => h("button", { type: "button", ...props, clase: props.clase ?? "m-boton m-boton--secundario" }, ...mas, texto);

// ---------- Red ----------
async function api(metodo, ruta, cuerpo) {
  let r;
  try {
    r = await fetch(`/api/mesas/${encodeURIComponent(mesaId)}${ruta}`, { method: metodo, headers: { ...(cuerpo ? { "content-type": "application/json" } : {}), ...(st.secreto ? { "x-comensal-token": st.secreto } : {}) }, body: cuerpo ? JSON.stringify(cuerpo) : undefined });
  } catch {
    st.ui.red = "sin"; pintarRed();
    throw { sinConexion: true };
  }
  if (st.ui.red === "sin") { st.ui.red = "ok"; pintarRed(); }
  let json = null;
  try { json = await r.json(); } catch { /* cuerpo vacío */ }
  if (!r.ok) throw { status: r.status, ...(json ?? {}) };
  return json;
}

async function refrescar() {
  if (st.pidiendo) { st.repetir = true; return; }
  st.pidiendo = true;
  try {
    do {
      st.repetir = false;
      try {
        const datos = await api("GET", "");
        let vista = null;
        if (st.yoId && yoDe(datos, st.yoId)) {
          try { vista = await api("GET", `/comensales/${encodeURIComponent(st.yoId)}`); }
          catch (e) {
            // Este celular ya no es ese comensal (lugar de antes de la v12 o secreto que no corresponde): se vuelve a pedir el nombre.
            if (e?.status === 403 && (e.codigo === "comensal_sin_token" || e.codigo === "token_comensal_invalido")) { st.yoId = null; st.secreto = null; guardarId(null); guardarSecreto(null); }
            else throw e;
          }
        } else if (st.yoId) { st.yoId = null; st.secreto = null; guardarId(null); guardarSecreto(null); }
        st.errorMesa = null;
        alCambiar(datos, vista);
      } catch (e) {
        if (e?.status === 404) st.errorMesa = errorParaMostrar(e);
        else if (!e?.sinConexion) st.errorMesa = st.datos ? null : errorParaMostrar(e);
      }
      pintar();
    } while (st.repetir);
  } finally { st.pidiendo = false; }
}

/** Compara con lo anterior para avisar (tu cobro se canceló, alguien pagó) y guarda lo nuevo. */
function alCambiar(datos, vista) {
  const yo = yoDe(datos, st.yoId);
  if (st.datos && yo) {
    if (st.listoPrev && !yo.listo && !st.ui.yoDesbloqueo) {
      st.ui.paso = "revisar";
      aviso("La cuenta cambió y tu cobro se canceló. No se te cobró nada. Revisa tu total y toca Listo otra vez.", "atencion", true);
    }
    for (const c of datos.cobros) {
      const antes = st.datos.cobros.find((x) => x.id === c.id);
      if (c.estado === "pagado" && antes && antes.estado !== "pagado" && c.comensalId !== st.yoId && !c.cubreCobroId) aviso(`${yoDe(datos, c.comensalId)?.nombre ?? "Alguien"} pagó su parte.`, "exito");
    }
    if (datos.cerrada && !st.datos.cerrada) anunciar("¡La mesa quedó pagada! Gracias.");
  }
  st.ui.yoDesbloqueo = false;
  st.listoPrev = Boolean(yo?.listo);
  st.datos = datos; st.vista = vista;
}

function conectarEventos() {
  const es = new EventSource(`/api/mesas/${encodeURIComponent(mesaId)}/eventos`);
  es.addEventListener("open", () => { st.ui.red = "ok"; pintarRed(); refrescar(); });
  es.addEventListener("error", () => { st.ui.red = navigator.onLine ? "reconectando" : "sin"; pintarRed(); });
  for (const n of EVENTOS) es.addEventListener(n, () => refrescar());
}
window.addEventListener("online", () => { st.ui.red = "reconectando"; pintarRed(); refrescar(); });
window.addEventListener("offline", () => { st.ui.red = "sin"; pintarRed(); });

// ---------- Recibo simbólico ----------
/** Botón "Ver mi recibo": pide el recibo al API y abre la vista imprimible. Solo existe cuando la parte está pagada o cubierta. */
function botonRecibo() {
  const ver = () => hacer("recibo", async () => {
    const datos = await api("GET", yoRuta("/recibo"));
    abrirRecibo(datos, "comensal", () => document.querySelector('[data-k="ver-recibo"]')?.focus());
  });
  return h("div", { clase: "fila-recibo" },
    boton(ocupado("recibo") ? "Abriendo tu recibo…" : "Ver mi recibo", { "data-k": "ver-recibo", "aria-busy": ocupado("recibo") || null, onclick: ver }, icono("copiar")),
    hayError("recibo") ? errorEnLinea(hayError("recibo")) : null);
}

/** Al confirmarse el pago: palomita y recibo saliendo de la ranura, una sola vez por pago (sessionStorage). */
const reciboAutoPedido = new Set();
async function reciboAlPagar(folio) {
  if (!folio || reciboAutoPedido.has(folio) || reciboVisto(folio)) return;
  reciboAutoPedido.add(folio);
  try {
    const datos = await api("GET", yoRuta("/recibo"));
    abrirRecibo(datos, "comensal", () => document.querySelector('[data-k="ver-recibo"]')?.focus(), { animar: true });
  } catch { /* el botón "Ver mi recibo" sigue disponible */ }
}

// ---------- Avisos y red ----------
function anunciar(texto) { const a = document.getElementById("anuncio"); a.textContent = ""; setTimeout(() => { a.textContent = texto; }, 50); }
function aviso(texto, tipo = "info", fijo = false) {
  const cont = document.getElementById("avisos");
  const ic = { exito: "check", info: "reloj", atencion: "alerta", error: "error" }[tipo] ?? "check";
  const el = h("div", { clase: `m-aviso m-aviso--${tipo}`, role: tipo === "error" || tipo === "atencion" ? "alert" : "status" }, icono(ic), h("p", { clase: "m-aviso__texto" }, texto),
    boton("", { clase: "m-boton m-boton--fantasma", "aria-label": "Cerrar aviso", onclick: () => el.remove() }, icono("cerrar")));
  cont.append(el);
  window.Mesa?.pintarIconos(el);
  if (!fijo && tipo !== "error") setTimeout(() => el.remove(), 4000);
}
function pintarRed() {
  const c = document.getElementById("barra-red");
  c.replaceChildren();
  if (st.ui.red === "sin") c.append(h("div", { clase: "m-barra-red", role: "alert" }, icono("sin-red"), h("span", {}, h("strong", {}, "Sin conexión."), " Revisa tu internet. Si ya pagaste en tu banco, tu pago no se pierde: lo verás al reconectar.")));
  else if (st.ui.red === "reconectando") c.append(h("div", { clase: "m-barra-red m-barra-red--reconectando", role: "status" }, h("span", { clase: "m-giro", "aria-hidden": "true" }), "Reconectando…"));
  window.Mesa?.pintarIconos(c);
}

// ---------- Acciones ----------
/** Ejecuta una acción con candado (aria-busy) y, si falla, guarda el error de esa clave y repinta. */
async function hacer(clave, fn) {
  if (st.ocupado.has(clave)) return;
  st.ocupado.add(clave); delete st.errores[clave]; pintar();
  try { await fn(); } catch (e) { st.errores[clave] = e; } finally { st.ocupado.delete(clave); }
  await refrescar();
}
const ocupado = (k) => st.ocupado.has(k);
const hayError = (k) => st.errores[k];
const yoRuta = (r = "") => `/comensales/${encodeURIComponent(st.yoId)}${r}`;

function unirse(nombre) {
  return hacer("unirse", async () => {
    const r = await api("POST", "/comensales", { nombre });
    st.yoId = r.comensal.id; st.secreto = r.token; guardarId(st.yoId); guardarSecreto(st.secreto); st.ui.paso = "eligiendo";
  });
}
const alternarPlatillo = (t) => hacer(`p-${t.id}`, () => api(t.variante.startsWith("mio") ? "DELETE" : "PUT", yoRuta(`/reclamos/${encodeURIComponent(t.id)}`)));
const alternarMesa = async (a, valor) => {
  const antes = st.datos, k = `m-${a.id}`;
  await hacer(k, () => api("PUT", `/articulos/${encodeURIComponent(a.id)}/para-toda-la-mesa`, { comensalId: st.yoId, valor }));
  if (hayError(k)) return; // el error se ve en línea, con su texto
  const texto = avisoParaTodaLaMesa(antes, st.datos, a.id, valor, st.yoId, $);
  if (texto) { aviso(texto, "exito"); anunciar(texto); }
};
// Si se toca otra propina mientras se guarda la anterior, se guarda la última al terminar.
let propinaSiguiente = null;
const ponerPropina = (bps) => {
  if (ocupado("propina")) { propinaSiguiente = bps; return; }
  return hacer("propina", async () => {
    await api("PUT", yoRuta("/propina"), { propinaBps: bps });
    while (propinaSiguiente !== null) { const b = propinaSiguiente; propinaSiguiente = null; await api("PUT", yoRuta("/propina"), { propinaBps: b }); }
  });
};
// El celular vive solo en la memoria de esta pestaña (no en localStorage ni en la URL) y viaja una vez al API, que lo reenvía a Pey.
function celularDeUi() {
  const c = celularValido(st.ui.celular);
  st.ui.celularError = c ? null : "Escribe los 10 dígitos de tu celular, sin el +52.";
  if (!c) pintar();
  return c;
}
const hacerListo = () => {
  const cuerpo = st.datos?.requiereCelular ? { celular: celularDeUi() } : undefined;
  if (cuerpo && !cuerpo.celular) return;
  return hacer("listo", () => api("POST", yoRuta("/listo"), cuerpo));
};
const editarDeNuevo = () => hacer("editar", async () => { st.ui.yoDesbloqueo = true; st.ui.paso = "revisar"; await api("POST", yoRuta("/desbloquear")); });
const regenerar = () => {
  if (!st.datos?.requiereCelular) return hacer("regenerar", async () => { st.ui.yoDesbloqueo = true; await api("POST", yoRuta("/desbloquear")); await api("POST", yoRuta("/listo")); });
  // Con push CoDi: "Reenviar la solicitud". El API solo la crea si la anterior venció o falló (nunca dos vivas a la vez).
  const celular = celularDeUi();
  if (!celular) return;
  return hacer("regenerar", async () => { st.ui.yoDesbloqueo = true; st.ui.paso = "revisar"; await api("POST", yoRuta("/reenviar"), { celular }); });
};
const cubrir = (cobroId) => {
  const celular = st.datos?.requiereCelular ? celularDeUi() : undefined;
  if (st.datos?.requiereCelular && !celular) return;
  return hacer(`c-${cobroId}`, () => api("POST", `/cobros/${encodeURIComponent(cobroId)}/cubrir`, { comensalId: st.yoId, ...(celular ? { celular } : {}) }));
};

/** Campo del celular (solo con push CoDi). Se usa donde se crea una solicitud: Listo, reenviar y cubrir. */
function campoCelular(id) {
  if (!st.datos?.requiereCelular) return null;
  const err = st.ui.celularError;
  const entrada = h("input", { clase: "m-campo__entrada", id, "data-k": id, type: "tel", inputmode: "tel", autocomplete: "tel-national", maxlength: "14", placeholder: "10 dígitos", value: st.ui.celular ?? "",
    "aria-invalid": err ? "true" : null, "aria-describedby": `${id}-ayuda` });
  entrada.addEventListener("input", () => { st.ui.celular = entrada.value; });
  return h("label", { clase: "m-campo", for: id }, h("span", { clase: "m-campo__etiqueta" }, "Tu celular (10 dígitos)"), h("span", { clase: "m-campo__caja" }, entrada),
    h("span", { clase: "m-ayuda", id: `${id}-ayuda` }, "Te llegará una solicitud de pago CoDi en la app de tu banco. Solo se usa para enviarte este cobro."),
    err ? h("span", { clase: "m-ayuda m-ayuda--error", role: "alert" }, err) : null);
}

// ---------- Piezas ----------
function progresoVista(datos) {
  const p = progreso(datos);
  const texto = `Pagado ${$(p.pagado)} de ${$(p.total)}. Falta ${$(p.falta)}.`;
  return h("section", { clase: "m-progreso", "aria-label": "Avance de la mesa" },
    h("div", { clase: "m-progreso__cabeza" }, h("p", { clase: "m-progreso__falta m-monto" }, p.falta > 0 ? `Falta ${$(p.falta)}` : "Cubierta al 100%"), h("span", { clase: "m-nota m-monto" }, `Pagado ${$(p.pagado)} de ${$(p.total)} · ${p.pctRedondeado}%`)),
    h("div", { clase: "m-progreso__pista", role: "progressbar", "aria-label": "Pago de la mesa", "aria-valuemin": 0, "aria-valuemax": p.total, "aria-valuenow": p.pagado, "aria-valuetext": texto },
      h("span", { clase: "m-progreso__pagado", style: `width:${p.pctPagado}%` }), h("span", { clase: "m-progreso__espera", style: `width:${p.pctEspera}%` })),
    h("ul", { clase: "m-progreso__leyenda" },
      h("li", {}, h("span", { clase: "m-muestra m-muestra--pagado" }), `Pagado ${$(p.pagado)}`),
      h("li", {}, h("span", { clase: "m-muestra m-muestra--espera" }), `En espera ${$(p.espera)}`),
      h("li", {}, h("span", { clase: "m-muestra m-muestra--falta" }), `Sin cobro ${$(p.sinCobro)}`)));
}

function quienLista(datos) {
  return h("ul", { clase: "quien", "aria-label": "Quién ya pagó" }, datos.comensales.map((c) => {
    const e = estadoDeComensal(datos, c);
    return h("li", {}, avatar(c, "m-avatar--chico"), h("span", { clase: "quien__nombre" }, c.id === st.yoId ? `${c.nombre} (tú)` : c.nombre, e.detalle ? h("span", { clase: "m-nota" }, e.detalle) : null),
      h("span", { clase: `m-estado m-estado--${e.clase}` }, icono(e.icono), e.texto));
  }));
}

function tarjetasDeCubrir(datos) {
  return tarjetasCubrir(datos, st.yoId).map((t) => {
    const dueno = { orden: t.orden, nombre: t.nombre };
    if (t.estado === "cubierto") return h("section", { clase: "m-cubrir", "data-estado": "cubierto", "aria-live": "polite" }, h("div", { clase: "m-cubrir__cabeza" }, icono("pagado"), avatar(dueno),
      h("p", { clase: "m-cubrir__titulo" }, t.quien ? `${t.quien} cubrió la parte de ${t.nombre}` : `El mesero cobró la parte de ${t.nombre}`)));
    const clave = `c-${t.cobroId}`, err = hayError(clave);
    const enCurso = t.estado === "en_curso";
    return h("section", { clase: "m-cubrir", "aria-live": "polite" },
      h("div", { clase: "m-cubrir__cabeza" }, icono("alerta"), avatar(dueno), h("p", { clase: "m-cubrir__titulo" }, `A ${t.nombre} se le venció su cobro`)),
      h("p", { clase: "m-nota m-cubrir__texto" }, "Faltan ", h("strong", { clase: "m-monto" }, $(t.montoCentavos)), " para cerrar la mesa. Si nadie la cubre, el mesero la cobra en efectivo o tarjeta."),
      enCurso ? null : campoCelular(`celular-${t.cobroId}`),
      boton(ocupado(clave) ? "Generando tu cobro…" : err ? "Reintentar" : `Cubrir esta parte · ${$(t.montoCentavos)}`,
        { clase: "m-boton m-boton--primario m-boton--grande", disabled: enCurso, "aria-busy": ocupado(clave) || null, "data-k": clave, onclick: () => cubrir(t.cobroId) }, ocupado(clave) ? h("span", { clase: "m-giro", "aria-hidden": "true" }) : null),
      enCurso ? h("p", { clase: "m-nota m-cubrir__texto" }, t.quienId === st.yoId ? "Estás cubriendo esta parte. Paga tu cobro arriba." : `${t.quien} está cubriendo esta parte.`) : null,
      err ? errorEnLinea(err) : null);
  });
}

function errorEnLinea(err) {
  const e = errorParaMostrar(err);
  return h("p", { clase: "m-ayuda m-ayuda--error", role: "alert" }, icono("error"), h("span", {}, h("strong", {}, e.titulo), " ", e.texto));
}

function resultado(tipo, icon, titulo, ...texto) {
  return h("section", { clase: `m-resultado m-resultado--${tipo}`, role: tipo === "pagado" || tipo === "espera" ? "status" : "alert" },
    h("span", { clase: "m-resultado__icono" }, icono(icon)), h("h2", { clase: "m-resultado__titulo", tabindex: "-1" }, titulo), h("p", { clase: "m-resultado__texto" }, ...texto));
}

// ---------- Pantallas ----------
const nombreMesa = (d) => d.mesa.nombre;
const titulo = (t) => h("h1", { clase: "movil-titulo", tabindex: "-1" }, t);

function pUnirse(d) {
  const err = hayError("unirse");
  const entrada = h("input", { clase: "m-campo__entrada m-campo__entrada--texto", id: "nombre", "data-k": "nombre", autocomplete: "given-name", maxlength: 40, required: true, "aria-describedby": "nombre-ayuda", "aria-invalid": err ? "true" : null });
  const enviar = () => { const n = entrada.value.trim(); if (n) unirse(n); else entrada.focus(); };
  entrada.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); enviar(); } });
  const prefijo = /^mesa\b/i.test(nombreMesa(d)) ? "la " : "";
  return {
    cuerpo: [
      h("div", { clase: "tel__cab" }, titulo(`¡Hola! Estás en ${prefijo}${nombreMesa(d)}`)),
      h("p", { clase: "movil-cuerpo" }, "Cada quien paga lo suyo. La mesa se cierra cuando se cubre toda la cuenta."),
      d.comensales.length ? h("div", { clase: "d-caso" }, h("p", { clase: "movil-etiqueta" }, "Ya están en la mesa"), h("div", { clase: "personas" }, d.comensales.map((c) => h("span", { clase: "persona" }, avatar(c), c.nombre)))) : null,
      h("label", { clase: "m-campo", for: "nombre" }, h("span", { clase: "m-campo__etiqueta" }, "¿Cómo te llamas?"), h("span", { clase: "m-campo__caja" }, entrada),
        h("span", { clase: "m-ayuda", id: "nombre-ayuda" }, "Solo para que el mesero sepa quién pagó. No necesitas cuenta ni app.")),
      err ? errorEnLinea(err) : null,
    ],
    accion: [boton(ocupado("unirse") ? "Entrando…" : "Entrar a la mesa", { clase: "m-boton m-boton--primario m-boton--grande", "aria-busy": ocupado("unirse") || null, onclick: enviar })],
  };
}

function pEligiendo(d) {
  const fila = miFila(d, st.yoId);
  const todos = d.articulos.map((a) => ({ a, t: tarjetaPlatillo(d, st.yoId, a) }));
  const normales = todos.filter((x) => x.t.variante !== "mesa");
  const deMesa = todos.filter((x) => x.t.variante === "mesa");
  const puede = fila?.partes.some((p) => p.origen === "reclamado" || p.origen === "mesa");
  const cuerpo = [
    h("div", { clase: "tel__cab" }, titulo("¿Qué te comiste?"),
      h("span", { clase: "m-avatares", role: "img", "aria-label": nombresEnLista(d.comensales.map((c) => c.nombre)) }, d.comensales.map((c) => avatar(c, "m-avatar--chico")))),
    h("p", { clase: "m-nota" }, "Toca tus platillos. Si compartiste algo, tócalo también: se divide entre quienes lo toquen."),
  ];
  if (!d.articulos.length) {
    cuerpo.push(h("div", { clase: "m-pantalla-estado" }, h("span", { clase: "m-pantalla-estado__icono" }, icono("mesa")), h("p", { clase: "m-pantalla-estado__titulo" }, "La cuenta viene en camino"),
      h("p", { clase: "m-pantalla-estado__texto" }, "El mesero está capturando los platillos. Aparecen aquí en un momento.")));
  }
  cuerpo.push(h("div", { clase: "m-seccion" }, normales.map(({ t }) => {
    const k = `p-${t.id}`, err = hayError(k), mio = t.variante.startsWith("mio");
    return h("button", { type: "button", clase: "m-platillo", "aria-pressed": mio ? "true" : "false", "aria-busy": ocupado(k) || null, "data-estado": err ? "error" : null, "data-k": k, onclick: () => alternarPlatillo(t) },
      h("span", { clase: "m-platillo__nombre" }, h("span", { clase: "m-platillo__marca" }, icono("check")), t.nombre), h("span", { clase: "m-platillo__precio m-monto" }, $(t.montoCentavos)),
      h("span", { clase: "m-platillo__detalle" }, t.reclamantes.length ? h("span", { clase: "m-avatares" }, t.reclamantes.map((c) => avatar(c, "m-avatar--chico"))) : null,
        err ? "No se guardó. Toca para intentar de nuevo." : t.detalle,
        t.parteCentavos !== null && t.variante !== "otra" ? h("span", { clase: "m-platillo__parte m-monto" }, t.variante === "sin_reclamar" ? `${$(t.parteCentavos)} c/u` : `Tu parte ${$(t.parteCentavos)}`) : null));
  })));
  const candidatos = normales;
  cuerpo.push(h("div", { clase: "m-seccion" }, h("p", { clase: "m-seccion__titulo" }, icono("grupo"), "Para toda la mesa"),
    deMesa.length ? null : h("p", { clase: "vacio" }, d.comensales.length === 1 ? "Nada por ahora. Eres el único en la mesa: todo es para ti." : `Nada por ahora. Lo que compartieron todos se divide entre los ${d.comensales.length}.`),
    deMesa.map(({ a, t }) => h("div", { clase: "m-platillo m-platillo--todos" },
      h("span", { clase: "m-platillo__nombre" }, icono("grupo"), t.nombre), h("span", { clase: "m-platillo__precio m-monto" }, $(t.montoCentavos)),
      h("span", { clase: "m-platillo__detalle" }, d.comensales.length === 1 ? "Lo compartieron todos · todo es para ti" : `Lo compartieron todos · se divide entre los ${d.comensales.length}`, t.parteCentavos !== null ? h("span", { clase: "m-platillo__parte m-monto" }, `Tu parte ${$(t.parteCentavos)}`) : null),
      boton("Quitar de toda la mesa", { clase: "m-boton m-boton--fantasma", "aria-busy": ocupado(`m-${a.id}`) || null, "data-k": `m-${a.id}`, onclick: () => alternarMesa(a, false) }))),
    candidatos.length ? h("details", { clase: "m-mas" }, h("summary", {}, "¿Lo compartieron todos?"),
      h("p", { clase: "m-nota" }, "Elige un platillo que compartió toda la mesa. Se reparte entre todos y nadie tiene que tocarlo."),
      candidatos.map(({ a, t }) => boton(`${t.nombre} · ${$(t.montoCentavos)}`, { clase: "m-boton m-boton--secundario", "aria-busy": ocupado(`m-${a.id}`) || null, "data-k": `m-${a.id}`, onclick: () => alternarMesa(a, true) }))) : null,
    ...candidatos.map(({ a }) => hayError(`m-${a.id}`) ? errorEnLinea(hayError(`m-${a.id}`)) : null), ...deMesa.map(({ a }) => hayError(`m-${a.id}`) ? errorEnLinea(hayError(`m-${a.id}`)) : null)));
  return {
    cuerpo,
    accion: [
      h("div", { clase: "m-barra-accion__fila" }, h("span", {}, "Tu parte hasta ahora"), h("strong", { clase: "m-monto" }, $(fila?.consumoCentavos ?? 0))),
      puede ? null : h("p", { clase: "m-nota" }, "Elige al menos un platillo para ver tu total."),
      boton("Revisar mi total", { clase: "m-boton m-boton--primario m-boton--grande", disabled: !puede, onclick: () => { st.ui.paso = "revisar"; pintar(); } }),
    ],
  };
}

function pRevisar(d) {
  const fila = miFila(d, st.yoId), yo = yoDe(d, st.yoId);
  const enRapidas = PROPINAS_RAPIDAS_BPS.includes(yo.propinaBps);
  const otra = st.ui.otra !== null ? true : !enRapidas;
  const chip = (etiqueta, activo, onclick, extra = {}) => h("button", { type: "button", clase: "m-chip", role: "radio", "aria-checked": activo ? "true" : "false", onclick, ...extra }, h("span", { clase: "m-chip__marca" }, icono("check")), etiqueta);
  const errOtra = st.ui.otraError;
  const campo = h("input", { clase: "m-campo__entrada", id: "otra", "data-k": "otra", inputmode: "decimal", autocomplete: "off", placeholder: "0.00", value: st.ui.otra ?? (fila.propinaCentavos / 100).toFixed(2),
    "aria-invalid": errOtra ? "true" : null, "aria-describedby": errOtra ? "otra-error" : null });
  let temporizador;
  const aplicar = () => {
    st.ui.otra = campo.value;
    const r = leerPesos(campo.value);
    if (r.error) { st.ui.otraError = r.error === "negativo" ? "La propina no puede ser menor a $0.00." : "Escribe un monto válido, por ejemplo 25.50."; return pintar(); }
    const bps = bpsParaPropina(fila.consumoCentavos, r.centavos);
    if (bps === null) { st.ui.otraError = "Esa propina es más que tu consumo. Escribe un monto menor."; return pintar(); }
    st.ui.otraError = null; ponerPropina(bps);
  };
  campo.addEventListener("input", () => { st.ui.otra = campo.value; clearTimeout(temporizador); temporizador = setTimeout(aplicar, 700); });
  campo.addEventListener("change", () => { clearTimeout(temporizador); aplicar(); });
  const err = hayError("listo") ?? hayError("propina");
  return {
    cuerpo: [
      h("div", { clase: "tel__cab" }, boton("", { clase: "m-boton m-boton--fantasma", "aria-label": "Volver a los platillos", onclick: () => { st.ui.paso = "eligiendo"; pintar(); } }, icono("atras")), titulo("Tu total")),
      h("p", { clase: "m-nota" }, "Tu parte incluye lo que reclamaste y lo que se reparte entre todos."),
      h("section", { clase: "m-resumen", "aria-label": "Tu total" },
        h("details", { open: true }, h("summary", {}, "Ver desglose"), fila.partes.map((p) => h("div", { clase: "m-resumen__fila m-resumen__fila--suave" }, h("span", {}, detalleParte(p)), monto(p.montoCentavos)))),
        h("div", { clase: "m-resumen__fila" }, h("span", {}, "Consumo"), monto(fila.consumoCentavos)),
        h("div", { clase: "m-resumen__fila" }, h("span", {}, `Propina · ${fila.propinaBps / 100}%`), monto(fila.propinaCentavos)),
        h("div", { clase: "m-resumen__total" }, h("span", { clase: "m-resumen__total-etiqueta" }, "Total a pagar"), monto(fila.totalCentavos, "m-resumen__total-monto"))),
      h("div", { clase: "m-propina" },
        h("div", { clase: "m-propina__cabeza" }, h("p", { clase: "m-propina__titulo", id: "prop-t" }, "Propina"), h("span", { clase: "m-propina__monto m-monto", "aria-live": "polite" }, $(fila.propinaCentavos))),
        h("div", { clase: "m-chips", role: "radiogroup", "aria-labelledby": "prop-t" },
          PROPINAS_RAPIDAS_BPS.map((b) => chip(`${b / 100}%`, !otra && yo.propinaBps === b, () => { st.ui.otra = null; st.ui.otraError = null; ponerPropina(b); }, { "data-k": `bps-${b}`, disabled: ocupado("propina") || null })),
          chip("Otra", otra, () => { st.ui.otra = st.ui.otra ?? (fila.propinaCentavos / 100).toFixed(2); pintar(); document.getElementById("otra")?.focus(); }, { "data-k": "bps-otra" })),
        otra ? h("label", { clase: "m-campo", for: "otra" }, h("span", { clase: "m-campo__etiqueta" }, "Otra propina en pesos"), h("span", { clase: "m-campo__caja" }, campo, h("span", { clase: "m-campo__sufijo" }, "MXN")),
          errOtra ? h("span", { clase: "m-ayuda m-ayuda--error", id: "otra-error", role: "alert" }, errOtra) : null) : null,
        h("p", { clase: "m-nota" }, "Sugerimos 10% de propina. Puedes cambiarla o dejarla en $0.")),
      campoCelular("celular"),
      err ? errorEnLinea(err) : null,
    ],
    accion: [
      h("p", { clase: "m-bloqueo" }, icono("candado"), "Al tocar Listo, tu selección se bloquea."),
      boton(ocupado("listo") ? "Generando tu cobro…" : "Listo, generar mi cobro", { clase: "m-boton m-boton--primario m-boton--grande", "aria-busy": ocupado("listo") || null, onclick: hacerListo }, ocupado("listo") ? h("span", { clase: "m-giro", "aria-hidden": "true" }) : null),
    ],
  };
}

function bloqueQR(pago, cobro, solo) {
  let nodo = null;
  if (pago.qrImagen) nodo = h("img", { src: pago.qrImagen, alt: `Código QR de tu cobro por ${$(cobro.montoCentavos)}`, width: 200, height: 200 });
  else if (pago.qrTexto) {
    try {
      const m = qrMatriz(pago.qrTexto), n = m.length;
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("viewBox", `0 0 ${n} ${n}`); svg.setAttribute("shape-rendering", "crispEdges"); svg.setAttribute("role", "img");
      svg.setAttribute("aria-label", `Código QR de tu cobro por ${$(cobro.montoCentavos)}`);
      const p = document.createElementNS("http://www.w3.org/2000/svg", "path");
      p.setAttribute("d", qrTrazo(m)); p.setAttribute("fill", "currentColor"); svg.append(p); nodo = svg;
    } catch { nodo = null; }
  }
  if (!nodo) return null;
  return h("div", { clase: "m-bloque-qr" }, h("div", { clase: "m-qr", "data-k": "qr" }, nodo), h("p", { clase: "m-nota" }, "Escanéalo desde la app de tu banco en otro celular."));
}

function tarjetaCobro(d, cobro) {
  const propio = !cobro.cubreCobroId;
  const faltante = propio ? null : d.cobros.find((c) => c.id === cobro.cubreCobroId);
  const por = propio ? "Tu cobro" : `La parte de ${yoDe(d, faltante?.comensalId)?.nombre ?? "otra persona"}`;
  const pago = datosDePago(cobro);
  const total = Math.max(1000, Date.parse(cobro.expiraEn) - Date.parse(cobro.creadoEn));
  const tiempo = h("span", { clase: "m-cuenta__tiempo", role: "timer" }, "");
  const barra = h("div", { clase: "m-cuenta__avance" });
  const cont = h("div", { clase: "m-cuenta" });
  const menos2 = h("p", { clase: "m-nota m-cuenta__aviso", hidden: true }, "Quedan menos de 2 minutos.");
  cont.append(h("div", { clase: "m-cuenta__fila" }, icono("reloj"), "Esperando tu pago"), h("div", { clase: "m-cuenta__fila" }, h("span", { clase: "m-cuenta__vence" }, "Vence en"), tiempo), h("div", { clase: "m-cuenta__pista" }, barra), menos2);
  despues.push(() => {
    const detener = window.Mesa.cuentaRegresiva(tiempo, Date.parse(cobro.expiraEn), { total, barra, contenedor: cont, alVencer: () => setTimeout(refrescar, 1500) });
    const vigila = setInterval(() => { menos2.hidden = segundosPara(cobro.expiraEn) > 120 || segundosPara(cobro.expiraEn) === 0; }, 1000);
    limpiezas.push(detener, () => clearInterval(vigila));
  });
  // Push CoDi: no hay enlace ni QR; el comensal acepta la solicitud en la app de su banco. Reenviar solo cuando la anterior venció o falló.
  if (cobro.medio === "push_notification") {
    return h("section", { clase: "m-cobro", "data-medio": "push_notification" },
      h("p", { clase: "m-nota" }, `${por} · ${nombreMesa(d)}`),
      h("h2", { clase: "m-cobro__titulo", tabindex: "-1" }, "Abre la app de tu banco y acepta la solicitud de ", h("span", { clase: "m-monto" }, $(cobro.montoCentavos))),
      cobro.celularFinal ? h("p", { clase: "m-nota" }, `Enviado al ****${cobro.celularFinal}`) : null,
      h("p", { clase: "m-nota" }, propio ? `Consumo ${$(cobro.consumoCentavos)} + propina ${$(cobro.propinaCentavos)}` : "Es la parte de quien no alcanzó a pagar a tiempo."),
      cont,
      h("div", { clase: "m-cobro__acciones" }, boton("Reenviar la solicitud", { clase: "m-boton m-boton--secundario", disabled: true })),
      h("p", { clase: "m-nota" }, "¿No te llegó? Cuando se venza podrás reenviarla. Si no la aceptas a tiempo, no se te cobra nada."));
  }
  // Con enlace: botón grande en la misma pestaña (el comensal vuelve por successUrl). El QR, si hay, va plegado.
  const acciones = [];
  let qr = null;
  if (pago.enlace) {
    acciones.push(h("a", { clase: "m-boton m-boton--primario m-boton--grande", href: pago.enlace, rel: "noopener", onclick: () => { st.ui.retorno = null; } }, icono("banco"), "Pagar con mi banco"));
    acciones.push(boton("Copiar enlace de pago", { clase: "m-boton m-boton--secundario", onclick: () => copiar(pago.enlace) }, icono("copiar")));
    const otro = bloqueQR(pago, cobro);
    if (otro) qr = h("details", { clase: "m-detalle" }, h("summary", {}, "Pagar desde otro dispositivo"), otro);
  } else qr = bloqueQR(pago, cobro);
  return h("section", { clase: "m-cobro" },
    h("p", { clase: "m-nota" }, `${por} · ${nombreMesa(d)}`),
    h("p", { clase: "m-cobro__monto m-monto" }, $(cobro.montoCentavos), " ", h("span", { clase: "movil-etiqueta" }, "MXN")),
    h("p", { clase: "m-nota" }, propio ? `Consumo ${$(cobro.consumoCentavos)} + propina ${$(cobro.propinaCentavos)}` : "Es la parte de quien no alcanzó a pagar a tiempo."),
    cont, qr, acciones.length ? h("div", { clase: "m-cobro__acciones" }, acciones) : null,
    pago.hayAlgo && (pago.enlace || qr) ? null : h("p", { clase: "m-ayuda m-ayuda--error", role: "alert" }, icono("alerta"),
      "Este cobro no trae enlace ni QR de pago, así que no se puede pagar desde aquí. Esta mesa está en modo de prueba, sin conexión con el banco. No se te cobró nada."),
    h("p", { clase: "m-nota" }, pago.enlace
      ? "Paga antes de que se acabe el tiempo. Si pagas después, avísale al mesero."
      : "Paga con CoDi desde la app de tu banco. Si no pagas a tiempo, no se te cobra nada."));
}

/** Aviso al volver del banco (?pago=ok / ?pago=cancelado). Mientras llega el webhook o la consulta, la app sigue preguntando. */
function avisoRetorno() {
  if (st.ui.retorno === "ok") return h("div", { clase: "m-aviso m-aviso--info", role: "status" }, icono("reloj"), h("p", { clase: "m-aviso__texto" }, h("strong", {}, "Estamos confirmando tu pago."), "Puede tardar unos segundos. No lo pagues otra vez."));
  if (st.ui.retorno === "cancelado") return h("div", { clase: "m-aviso m-aviso--atencion", role: "status" }, icono("alerta"), h("p", { clase: "m-aviso__texto" }, h("strong", {}, "Cancelaste el pago."), "Puedes intentarlo otra vez."));
  return null;
}

function pPagar(d, v) {
  const cobros = cobrosPorPagar(v);
  const propio = cobros.find((c) => !c.cubreCobroId);
  const err = hayError("editar");
  return {
    cuerpo: [
      h("div", { clase: "tel__cab" }, titulo("Paga tu parte")),
      avisoRetorno(),
      cobros.map((c) => tarjetaCobro(d, c)),
      propio ? h("div", { clase: "bloqueada" }, h("p", { clase: "m-bloqueo" }, icono("candado"), h("span", {}, h("strong", {}, "Tu selección está bloqueada. "), "Si necesitas cambiar algo, cancela tu cobro y genera otro.")),
        boton(ocupado("editar") ? "Cancelando…" : "Cancelar mi cobro y editar", { clase: "m-boton m-boton--fantasma", "aria-busy": ocupado("editar") || null, onclick: editarDeNuevo })) : null,
      err ? errorEnLinea(err) : null,
      progresoVista(d), quienLista(d), ...tarjetasDeCubrir(d),
      pieMarca(),
    ],
  };
}

/** Pie "Con tecnologías de Mesa": solo en la pantalla de pago. El logotipo va como imagen; el tema elige blanco (Día) o negro (Noche). */
function pieMarca() {
  // mostrarFuncionaConMesa=false (marca.json) apaga este pie.
  if (document.documentElement.dataset.marcaPie === "0") return null;
  const logo = (color) => h("img", { clase: `marca-img marca-img--${color}`, src: `/diseno/logo/logotipo-${color}.svg`, alt: "Mesa", width: "65", height: "22" });
  return h("footer", { clase: "pie-marca" }, h("span", {}, "Con tecnologías de"), logo("blanco"), logo("negro"));
}

function pPagado(d, v) {
  const c = v.cobro, falta = d.faltaCentavos;
  const fila = miFila(d, st.yoId);
  const reembolso = c?.requiereReembolso;
  const principal = reembolso
    ? resultado("vencido", "alerta", "Tu pago llegó tarde", `Pagaste ${$(c.montoCentavos)} cuando tu cobro ya no estaba vigente. Avísale al mesero para que te lo devuelva.`)
    : c ? resultado("pagado", "check", "¡Listo, pagaste tu parte!", `Pagaste `, h("strong", { clase: "m-monto" }, $(c.montoCentavos)), falta > 0 ? `. A la mesa le faltan ${$(falta)} para cerrarse.` : ".")
      : resultado("pagado", "check", "Tu parte es $0.00", "No tienes nada que pagar. La mesa se cierra cuando todos terminen.");
  void fila;
  return { cuerpo: [principal, reembolso ? null : botonRecibo(), progresoVista(d), quienLista(d), ...tarjetasDeCubrir(d), h("p", { clase: "m-nota" }, "Ya puedes guardar tu celular. La mesa se cierra cuando todos paguen.")] };
}

function pVencido(d, v) {
  const rechazado = v.cobro?.estado === "error";
  const err = hayError("regenerar");
  return {
    cuerpo: [
      rechazado ? resultado("error", "error", "Tu banco rechazó el pago", "No se te cobró nada. Revisa tu saldo o intenta con otra cuenta.")
        : v.cobro?.medio === "push_notification" ? resultado("vencido", "alerta", "Tu solicitud venció", "No se te cobró nada. Reenvíala para pagar tu parte.")
        : resultado("vencido", "alerta", "Tu cobro venció", "No se te cobró nada. Genera uno nuevo para pagar tu parte."),
      v.cobro?.enlace ? h("p", { clase: "m-nota" }, "Si ya pagaste con el enlace, avísale al mesero: tu pago puede tardar en verse.") : null,
      campoCelular("celular"),
      boton(ocupado("regenerar") ? (st.datos?.requiereCelular ? "Enviando la solicitud…" : "Generando tu cobro…") : st.datos?.requiereCelular ? "Reenviar la solicitud" : rechazado ? "Intentar de nuevo" : "Generar un cobro nuevo", { clase: "m-boton m-boton--primario m-boton--grande", "aria-busy": ocupado("regenerar") || null, onclick: regenerar }),
      err ? errorEnLinea(err) : null,
      h("p", { clase: "m-nota" }, "Si no lo generas, cualquiera de la mesa puede cubrir tu parte o el mesero la cobra en efectivo o tarjeta."),
      progresoVista(d), quienLista(d), ...tarjetasDeCubrir(d),
    ],
  };
}

/** El recibo de quien fue cubierto existe cuando la cobertura ya se pagó (o la cobró el mesero); con la de otro comensal aún pendiente el API responde 409. */
function coberturaPagada(d, v) {
  const c = d.faltantes.find((x) => x.cobroId === v.cobro.id)?.cobertura;
  return !!c && coberturaConfirmada(d, c);
}

/** R7: otro comensal ya pidió cubrir tu parte pero su cobro sigue pendiente; aún no está pagada. */
function pCubriendo(d, v) {
  const cob = d.faltantes.find((x) => x.cobroId === v.cobro.id).cobertura;
  const quien = yoDe(d, cob.comensalId)?.nombre ?? "Alguien";
  return { cuerpo: [resultado("espera", "reloj", `${quien} va a cubrir tu parte`, "Tu parte sigue pendiente hasta que ", quien, " pague. Si no paga a tiempo, tu parte vuelve a faltar y avisamos aquí."), progresoVista(d), quienLista(d), ...tarjetasDeCubrir(d)] };
}

function pCubierto(d, v) {
  const f = d.faltantes.find((x) => x.cobroId === v.cobro.id);
  const por = f.cobertura.tipo === "comensal" ? `${yoDe(d, f.cobertura.comensalId)?.nombre ?? "Alguien"} cubrió tu parte.` : `El mesero cobró tu parte en ${f.cobertura.metodo === "tarjeta" ? "tarjeta" : "efectivo"}.`;
  return { cuerpo: [resultado("pagado", "check", "Tu parte está cubierta", por, " No tienes que pagar nada más."), botonRecibo(), progresoVista(d), quienLista(d), ...tarjetasDeCubrir(d)] };
}

function pSinCobro(d) {
  const err = hayError("regenerar");
  return { cuerpo: [resultado("error", "error", "No pudimos generar tu cobro", "No se te cobró nada. Intenta de nuevo en unos segundos."),
    campoCelular("celular"),
    boton(ocupado("regenerar") ? "Generando tu cobro…" : st.datos?.requiereCelular ? "Reenviar la solicitud" : "Reintentar", { clase: "m-boton m-boton--primario m-boton--grande", "aria-busy": ocupado("regenerar") || null, onclick: regenerar }), err ? errorEnLinea(err) : null, progresoVista(d)] };
}

function pCerrada(d) {
  return { cuerpo: [resultado("pagado", "check", "La mesa está cerrada", "Ya se pagó la cuenta completa. Gracias por comer en grupo."), botonRecibo(), progresoVista(d), quienLista(d)] };
}

// ---------- Render ----------
function pantallaError(e) {
  return h("div", { clase: "m-pantalla-estado", role: "alert" }, h("span", { clase: "m-pantalla-estado__icono m-pantalla-estado__icono--error" }, icono("error")), h("h1", { clase: "m-pantalla-estado__titulo", tabindex: "-1" }, e.titulo), h("p", { clase: "m-pantalla-estado__texto" }, e.texto));
}

function pintar() {
  const raiz = document.getElementById("pantalla"), accion = document.getElementById("accion");
  limpiezas.forEach((f) => f()); limpiezas = []; despues = [];
  const activo = document.activeElement, clave = activo?.dataset?.k ?? null;
  const sel = activo && "selectionStart" in activo ? [activo.selectionStart, activo.selectionEnd] : null;
  const scroll = window.scrollY;
  let nombre, partes;
  if (st.errorMesa) { nombre = "error"; partes = { cuerpo: [pantallaError(st.errorMesa)] }; }
  else if (!st.datos) { nombre = "carga"; partes = { cuerpo: [h("div", { clase: "m-pantalla-estado", role: "status" }, h("span", { clase: "m-giro", "aria-hidden": "true" }), h("p", { clase: "m-pantalla-estado__titulo" }, "Poniendo la mesa…"))] }; }
  else {
    nombre = pantalla(st.datos, st.vista, st.yoId, st.ui);
    const d = st.datos, v = st.vista;
    partes = { unirse: () => pUnirse(d), eligiendo: () => pEligiendo(d), revisar: () => pRevisar(d), pagar: () => pPagar(d, v), pagado: () => pPagado(d, v),
      vencido: () => pVencido(d, v), cubriendo: () => pCubriendo(d, v), cubierto: () => pCubierto(d, v), sin_cobro: () => pSinCobro(d), cerrada: () => pCerrada(d) }[nombre]();
    document.title = `${document.documentElement.dataset.marcaNombre || "Mesa"} · ${d.mesa.nombre}`;
  }
  raiz.replaceChildren(...partes.cuerpo.flat().filter(Boolean));
  accion.replaceChildren(...(partes.accion ?? []).filter(Boolean));
  accion.hidden = !partes.accion;
  raiz.setAttribute("aria-busy", nombre === "carga" ? "true" : "false");
  window.Mesa?.pintarIconos(raiz); window.Mesa?.pintarIconos(accion);
  despues.forEach((f) => f());
  if (nombre !== st.pantallaPrev) {
    if (st.pantallaPrev && nombre === "pagado") anunciar("¡Listo, pagaste tu parte!");
    if (st.pantallaPrev && nombre === "cubriendo") anunciar(`${yoDe(st.datos, st.datos.faltantes.find((x) => x.cobroId === st.vista?.cobro?.id)?.cobertura?.comensalId)?.nombre ?? "Alguien"} va a cubrir tu parte. Sigue pendiente hasta que pague.`);
    if (st.pantallaPrev && nombre === "cubierto") anunciar("Tu parte quedó cubierta. No tienes que pagar nada más.");
    // Solo si vimos el cambio en vivo (no al cargar una pantalla que ya estaba pagada) y el pago es real, no un pago tardío por devolver.
    if (!["carga", "error", null].includes(st.pantallaPrev) && (nombre === "pagado" || (nombre === "cubierto" && coberturaPagada(st.datos, st.vista))) && st.vista?.cobro && !st.vista.cobro.requiereReembolso) reciboAlPagar(st.vista.cobro.id);
    if (st.pantallaPrev && nombre === "vencido") anunciar(st.pantallaPrev === "cubriendo" ? "El cobro de quien iba a cubrir tu parte venció. Tu parte vuelve a faltar; otra persona puede cubrirla." : "Tu cobro venció. No se te cobró nada.");
    st.pantallaPrev = nombre; window.scrollTo(0, 0);
    raiz.querySelector("h1, h2")?.focus({ preventScroll: true });
  } else {
    window.scrollTo(0, scroll);
    const el = clave ? document.querySelector(`[data-k="${CSS.escape(clave)}"]`) : null;
    if (el) { el.focus({ preventScroll: true }); if (sel && "setSelectionRange" in el) try { el.setSelectionRange(sel[0], sel[1]); } catch { /* tipo sin selección */ } }
  }
}

async function copiar(texto) {
  try { await navigator.clipboard.writeText(texto); aviso("Enlace copiado.", "exito"); }
  catch { aviso("No pudimos copiarlo. Mantén presionado el enlace del botón para copiarlo.", "atencion"); }
}

// Al volver del banco: se limpia la URL y, si el pago salió bien, se pregunta cada 5 s (hasta 2 min) por si el webhook tarda.
if (st.ui.retorno) {
  try { history.replaceState(null, "", location.pathname); } catch { /* sin history: la URL se queda */ }
  if (st.ui.retorno === "ok") {
    const hasta = Date.now() + 120_000;
    const t = setInterval(() => { if (Date.now() > hasta || !st.ui.retorno) clearInterval(t); else refrescar(); }, 5000);
  }
}
window.Mesa?.tema("auto");
pintar();
refrescar();
conectarEventos();
