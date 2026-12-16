// Panel del restaurante (#36). Contrato: docs/api.md (v1.10) y docs/restaurante.md. Diseño: diseno/README.md.
// Todo lo que viene del servidor entra al DOM con textContent o atributos, nunca con HTML armado a mano.
// El token vive en sessionStorage (se borra al cerrar la pestaña) o, si la persona marca "Mantener la sesión", en localStorage de este dispositivo; viaja en la cabecera X-Restaurante-Token. La API key de Pey no pasa por esta interfaz.
import {
  ES_CODI, MONEDAS, NOMBRES_MEDIO, NOMBRES_MONEDA, anchosDesglose, barrasPorDia, cifra, diaCorto, duracion, huellaCorta, pesos, porcentaje, rangoPreset, textoPrecio, textoTendencia, validarPrecio,
} from "./vista.js";
import { vistaPersonalizacion } from "./personalizacion.js";
import { vistaMeseros } from "./meseros.js";

const Mesa = window.Mesa;
const raiz = document.getElementById("raiz");
const zonaAvisos = document.getElementById("avisos");
const regionAnuncios = document.getElementById("anuncios");
const SVG = "http://www.w3.org/2000/svg";

const logo = (color) => h("img", { class: `marca-img marca-img--${color}`, src: `/diseno/logo/horizontal-${color}.svg`, alt: "Mesa", width: "116", height: "28" });

const CLAVE_TOKEN = "mesa.restaurante.token";
/** Sin argumentos lee; con `null` borra de los dos almacenes; con un valor lo guarda (en localStorage si `persistente`). */
function guardado(valor, persistente = false) {
  try {
    if (valor === undefined) return sessionStorage.getItem(CLAVE_TOKEN) ?? localStorage.getItem(CLAVE_TOKEN) ?? "";
    sessionStorage.removeItem(CLAVE_TOKEN);
    localStorage.removeItem(CLAVE_TOKEN);
    if (valor !== null) (persistente ? localStorage : sessionStorage).setItem(CLAVE_TOKEN, valor);
  } catch {
    // Sin almacenamiento del navegador: funciona, pero pide el token al recargar.
  }
  return "";
}
let token = guardado();

function h(etiqueta, props = {}, ...hijos) {
  const el = document.createElement(etiqueta);
  for (const [k, v] of Object.entries(props)) {
    if (v === null || v === undefined || v === false) continue;
    if (k === "class") el.className = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? "" : String(v));
  }
  for (const hijo of hijos.flat()) if (hijo !== null && hijo !== undefined && hijo !== false) el.append(hijo);
  return el;
}
function s(etiqueta, props = {}, ...hijos) {
  const el = document.createElementNS(SVG, etiqueta);
  for (const [k, v] of Object.entries(props)) el.setAttribute(k, String(v));
  for (const hijo of hijos) el.append(hijo);
  return el;
}
const icono = (nombre) => h("span", { "data-icono": nombre });
function boton(texto, { variante = "secundario", nombreIcono, onclick, type = "button", ...resto } = {}) {
  const b = h("button", { class: `m-boton m-boton--${variante} m-boton--mesero`, type, onclick, ...resto }, nombreIcono ? icono(nombreIcono) : null, texto);
  Mesa.pintarIconos(b);
  return b;
}
function campo({ id, etiqueta, texto = true, prefijo, sufijo, ayuda, clase = "", ...entrada }) {
  const ayudaId = ayuda ? `${id}-ayuda` : null;
  const input = h("input", { class: `m-campo__entrada${texto ? " m-campo__entrada--texto" : ""}`, id, "aria-describedby": ayudaId, ...entrada });
  const error = h("span", { class: "m-ayuda m-ayuda--error", role: "alert", hidden: true });
  const el = h("label", { class: `m-campo ${clase}`.trim(), for: id }, h("span", { class: "m-campo__etiqueta" }, etiqueta),
    h("span", { class: "m-campo__caja" }, prefijo ? h("span", { class: "m-campo__prefijo", "aria-hidden": "true" }, prefijo) : null, input, sufijo ? h("span", { class: "m-campo__sufijo", "aria-hidden": "true" }, sufijo) : null),
    ayuda ? h("span", { class: "m-ayuda", id: ayudaId }, ayuda) : null, error);
  return { el, input, error: (m) => { error.textContent = m ?? ""; error.hidden = !m; } };
}
function aviso(texto, tipo = "exito") {
  // Un solo anuncio al lector: los errores salen como alert y lo demás por la región #anuncios (el aviso visual se oculta al lector).
  const el = h("div", { class: `m-aviso m-aviso--${tipo}`, role: tipo === "error" ? "alert" : null, "aria-hidden": tipo === "error" ? null : "true" }, texto);
  zonaAvisos.append(el);
  if (tipo !== "error") { regionAnuncios.textContent = ""; setTimeout(() => { regionAnuncios.textContent = texto; }, 50); }
  setTimeout(() => el.remove(), 5000);
}
async function ocupado(btn, accion) {
  btn.setAttribute("aria-busy", "true");
  try {
    return await accion();
  } finally {
    btn.removeAttribute("aria-busy");
  }
}

class ErrorRest extends Error {
  constructor(status, codigo, mensaje, datos = {}) {
    super(mensaje);
    this.status = status;
    this.codigo = codigo;
    this.datos = datos;
  }
}
async function api(metodo, ruta, cuerpo) {
  const cabeceras = { "X-Restaurante-Token": token };
  if (cuerpo !== undefined) cabeceras["Content-Type"] = "application/json";
  let res;
  try {
    res = await fetch(`/api${ruta}`, { method: metodo, headers: cabeceras, body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo) });
  } catch {
    throw new ErrorRest(0, "sin_conexion", "Sin conexión. Revisa tu internet e intenta otra vez.");
  }
  const datos = await res.json().catch(() => ({}));
  if (res.ok) return datos;
  if (res.status === 401) throw new ErrorRest(401, "token_invalido", "El token no es correcto. Revísalo e intenta otra vez.");
  if (res.status === 503) throw new ErrorRest(503, "restaurante_sin_configurar", "El panel del restaurante no está configurado en el servidor. Avisa a quien lo administra.");
  throw new ErrorRest(res.status, datos.codigo ?? "error", datos.error ?? "No se pudo completar. Intenta otra vez.", datos);
}
function falla(e, prefijo) {
  if (e.codigo === "token_invalido") return cerrarSesion("Tu sesión ya no es válida. Escribe el token otra vez.");
  aviso(prefijo ? `${prefijo} ${e.message}` : e.message, "error");
}

// ---------- acceso ----------

function cerrarSesion(mensaje) {
  token = "";
  guardado(null);
  pantallaAcceso(mensaje);
}

function pantallaAcceso(mensaje) {
  const f = campo({ id: "token", etiqueta: "Token del restaurante", type: "password", autocomplete: "off", spellcheck: "false", required: true });
  const error = h("p", { class: "m-ayuda m-ayuda--error", role: "alert", hidden: !mensaje }, mensaje ?? "");
  const entrar = boton("Entrar", { variante: "primario", type: "submit" });
  const mantener = h("input", { type: "checkbox", id: "mantener-sesion", checked: true });
  const form = h("form", { class: "formulario", novalidate: true }, f.el,
    h("label", { class: "m-chip", for: "mantener-sesion" }, mantener, " Mantener la sesión en este dispositivo"),
    h("p", { class: "m-ayuda" }, "Con la casilla marcada no tendrás que escribir el token otra vez; desmárcala en un equipo compartido. Salir siempre la borra. Es distinto del token del mesero."), error, entrar);
  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const valor = f.input.value.trim();
    error.hidden = true;
    f.error(null);
    if (!valor) return f.error("Escribe el token del restaurante.");
    if (/[^\x20-\x7e]/.test(valor)) return f.error("El token tiene caracteres que no son válidos.");
    token = valor;
    try {
      await ocupado(entrar, () => api("GET", "/restaurante/sesion"));
    } catch (e) {
      token = "";
      f.input.value = "";
      error.textContent = e.message;
      error.hidden = false;
      return;
    }
    guardado(token, mantener.checked);
    principal();
  });
  raiz.replaceChildren(h("section", { class: "tarjeta" }, h("h1", { class: "mesero-titulo" }, "Panel del restaurante"), form));
  f.input.focus();
}

// ---------- estructura ----------

const PESTANAS = [["meseros", "Meseros"], ["adopcion", "Adopción"], ["platillos", "Platillos"], ["menu", "Menú"], ["conexiones", "Conexiones"], ["personalizacion", "Personalización"]];
let pestana = "adopcion";
let preset = "7";

/** Encabezado con la marca publicada (nombre y logo del restaurante); sin marca propia, el logo de Mesa. */
const cabeceraMarca = h("div", { class: "panel__logo" }, logo("blanco"), logo("negro"));
async function pintarMarca() {
  try {
    const m = await (await fetch("/marca.json", { cache: "no-store" })).json();
    document.querySelector('link[href^="/marca.css"]')?.setAttribute("href", `/marca.css?v=${Date.now()}`);
    document.title = `${m.nombre} · Panel del restaurante`;
    if (!m.logo && m.nombre === "Mesa") return cabeceraMarca.replaceChildren(logo("blanco"), logo("negro"));
    cabeceraMarca.replaceChildren(h("div", { class: "m-marca" }, m.logo ? h("img", { class: "m-marca__logo", src: m.logo, alt: "", height: "32" }) : null, h("span", { class: "m-marca__nombre" }, m.nombre)));
  } catch {
    // Sin conexión con /marca.json: se queda el logo de Mesa.
  }
}

function principal() {
  const cuerpo = h("div", { class: "rest__cuerpo" });
  const nav = h("div", { class: "rest__pestanas", role: "group", "aria-label": "Secciones" });
  const pintarNav = () => {
    nav.replaceChildren(...PESTANAS.map(([clave, texto]) =>
    h("button", { class: `m-chip`, type: "button", "aria-pressed": String(pestana === clave), onclick: () => { pestana = clave; pintarNav(); mostrar(); } }, texto)));
    nav.querySelector('[aria-pressed="true"]')?.scrollIntoView({ inline: "nearest", block: "nearest" }); // en el celular las pestañas se desplazan de lado
  };
  // Salir y el tema van como iconos (con nombre accesible) para que la barra quepa en una fila en el celular.
  const salir = boton("", { variante: "fantasma", nombreIcono: "cerrar", onclick: () => cerrarSesion(), "aria-label": "Salir", title: "Salir" });
  salir.classList.add("rest__icono");
  const btnTema = boton("", { variante: "secundario", nombreIcono: window.MesaTema.actual() === "noche" ? "sol" : "luna", "aria-label": "Cambiar entre Día y Noche", title: "Cambiar entre Día y Noche" });
  btnTema.classList.add("rest__icono");
  btnTema.addEventListener("click", () => {
    const t = window.MesaTema.alternar();
    btnTema.replaceChildren(icono(t === "noche" ? "sol" : "luna"));
    Mesa.pintarIconos(btnTema);
  });
  async function mostrar() {
    cuerpo.replaceChildren(h("p", { class: "m-ayuda" }, "Cargando…"));
    try {
      const vista = await { meseros: () => vistaMeseros({ h, boton, campo, api, aviso, falla, ocupado, icono, Mesa }), adopcion: vistaAdopcion, platillos: vistaPlatillos, menu: vistaMenu, conexiones: vistaConexiones, personalizacion: () => vistaPersonalizacion({ h, boton, campo, api, aviso, falla, ocupado, icono, Mesa, alPublicar: pintarMarca }) }[pestana]();
      cuerpo.replaceChildren(vista);
    } catch (e) {
      cuerpo.replaceChildren(h("p", { class: "m-ayuda m-ayuda--error", role: "alert" }, e.message));
      if (e.codigo === "token_invalido") falla(e);
    }
  }
  pintarNav();
  raiz.replaceChildren(
    h("header", { class: "panel__barra rest__fija" }, cabeceraMarca, h("h1", { class: "m-oculto" }, "Panel del restaurante"), nav, btnTema, salir),
    h("div", { class: "rest" }, cuerpo),
  );
  // La barra queda fija arriba: su alto (varía al partirse en celular) se publica para que la vista previa se fije justo debajo.
  const barra = raiz.querySelector(".rest__fija");
  new ResizeObserver(() => { raiz.style.setProperty("--rest-barra", `${barra.offsetHeight}px`); window.dispatchEvent(new Event("resize")); }).observe(barra);
  mostrar();
  pintarMarca();
}

function selectorRango(alCambiar) {
  const opciones = [["hoy", "Hoy"], ["7", "7 días"], ["30", "30 días"]];
  const grupo = h("div", { class: "rest__rangos", role: "group", "aria-label": "Periodo" });
  const pintar = () => grupo.replaceChildren(...opciones.map(([clave, texto]) =>
    h("button", { class: "m-chip", type: "button", "aria-pressed": String(preset === clave), onclick: () => { preset = clave; pintar(); alCambiar(); } }, texto)));
  pintar();
  return grupo;
}
const consultaRango = () => { const r = rangoPreset(preset, Date.now()); return `desde=${r.desde}&hasta=${r.hasta}`; };
const tarjetaCifra = (titulo, valor, nota, grande = false) =>
  h("div", { class: `cifra${grande ? " cifra--grande" : ""}` }, h("span", { class: "m-ayuda" }, titulo), h("span", { class: "cifra__valor" }, valor), nota ? h("span", { class: "cifra__nota" }, nota) : null);

// ---------- adopción ----------

async function vistaAdopcion() {
  const sec = h("section", { class: "rest", "aria-labelledby": "t-adopcion" });
  const cuerpo = h("div", { class: "rest" });
  async function cargar() {
    const r = await api("GET", `/restaurante/resumen?${consultaRango()}`);
    cuerpo.replaceChildren(...pintarResumen(r));
  }
  sec.append(h("h2", { id: "t-adopcion" }, "Adopción de CoDi"), selectorRango(() => cargar().catch((e) => falla(e))), cuerpo);
  await cargar();
  return sec;
}

function pintarResumen(r) {
  if (r.sinDatos) return [h("p", { class: "cifra" }, h("span", { class: "cifra__valor" }, "Sin datos"), h("span", { class: "cifra__nota" }, "Todavía no hay mesas en este periodo. Cuando abras una, aquí verás cuánto se cobra y cómo."))];
  const codiPct = r.adopcionCodiBps;
  const cifras = h("div", { class: "rest__cifras" },
    tarjetaCifra("Cobrado por CoDi", porcentaje(codiPct), `${cifra(r.codiCentavos, pesos)} de ${cifra(r.cobradoCentavos, pesos)} cobrados`, true),
    tarjetaCifra("Mesas", `${r.mesas.total}`, `${r.mesas.cerradas} cerradas · ${r.mesas.abiertas} abiertas`),
    tarjetaCifra("Comensales", `${r.comensales}`),
    tarjetaCifra("Total cobrado", pesos(r.cobradoCentavos), `Tradicional: ${pesos(r.tradicionalCentavos)}`),
    tarjetaCifra("Ticket promedio", cifra(r.ticketPromedioCentavos, pesos), "Por mesa cerrada"),
    tarjetaCifra("Propina promedio", cifra(r.propinaPromedioCentavos, pesos), `${porcentaje(r.propinaPromedioBps)} del consumo, por mesa cerrada`),
    tarjetaCifra("Tiempo de apertura a cierre", duracion(r.tiempoPromedioCierreSeg), "Promedio de mesas cerradas"),
    tarjetaCifra("Cobros vencidos", `${r.cobrosVencidos}`, "Pasaron de 10 minutos sin pago"),
    tarjetaCifra("Reembolsos pendientes", `${r.reembolsosPendientes.cobros}`, r.reembolsosPendientes.cobros ? `${pesos(r.reembolsosPendientes.montoCentavos)} por devolver` : "Nada por devolver"),
  );
  return [cifras, graficaDias(r.porDia), graficaDesglose(r.desglose)];
}

function graficaDias(porDia) {
  const W = 640, H = 180;
  const barras = barrasPorDia(porDia, W, H);
  const svg = s("svg", { viewBox: `0 0 ${W} ${H + 22}`, role: "img", "aria-labelledby": "t-dias d-dias" },
    s("title", { id: "t-dias" }, "Cobrado por día"),
    s("desc", { id: "d-dias" }, porDia.map((d) => `${diaCorto(d.dia)}: CoDi ${pesos(d.codiCentavos)}, tradicional ${pesos(d.tradicionalCentavos)}`).join(". ")));
  for (const b of barras) {
    if (b.codi.h) svg.append(s("rect", { class: "barra-codi", x: b.x, y: b.codi.y, width: b.w, height: b.codi.h }));
    if (b.tradicional.h) svg.append(s("rect", { class: "barra-trad", x: b.x, y: b.tradicional.y, width: b.w, height: b.tradicional.h }));
  }
  svg.append(s("line", { class: "eje", x1: 0, x2: W, y1: H, y2: H }));
  const cada = Math.ceil(porDia.length / 8);
  porDia.forEach((d, i) => { if (barras[i] && i % cada === 0) { const t = s("text", { x: barras[i].x, y: H + 16 }); t.textContent = diaCorto(d.dia); svg.append(t); } });
  const tabla = h("details", {}, h("summary", {}, "Ver en tabla"),
    h("div", { class: "tabla-scroll" }, h("table", { class: "tabla" },
      h("thead", {}, h("tr", {}, h("th", {}, "Día"), h("th", { class: "num" }, "Mesas"), h("th", { class: "num" }, "CoDi"), h("th", { class: "num" }, "Tradicional"))),
      h("tbody", {}, porDia.map((d) => h("tr", {}, h("td", {}, diaCorto(d.dia)), h("td", { class: "num" }, String(d.mesas)), h("td", { class: "num" }, pesos(d.codiCentavos)), h("td", { class: "num" }, pesos(d.tradicionalCentavos))))))));
  return h("section", { class: "grafica", "aria-label": "Cobrado por día" }, h("h3", {}, "Cobrado por día"),
    barras.length ? svg : h("p", { class: "m-ayuda" }, "Todavía no hay cobros en este periodo."),
    h("div", { class: "leyenda" }, h("span", {}, h("i", { class: "barra-codi" }), "CoDi"), h("span", {}, h("i", { class: "barra-trad" }), "Tradicional (efectivo o tarjeta)")), tabla);
}

function graficaDesglose(desglose) {
  const W = 360, anchos = anchosDesglose(desglose, W);
  const filas = desglose.map((f, i) => h("div", {},
    h("div", { class: "cuenta__fila" }, h("span", {}, NOMBRES_MEDIO[f.medio]), h("span", {}, `${f.cobros} · ${pesos(f.montoCentavos)}`), h("span", {}, ES_CODI[f.medio] ? "CoDi" : "Tradicional")),
    (() => {
      const svg = s("svg", { viewBox: `0 0 ${W} 10`, "aria-hidden": "true", style: "height:10px" }, s("rect", { class: ES_CODI[f.medio] ? "barra-codi" : "barra-trad", x: 0, y: 0, width: anchos[i], height: 10, rx: 3 }));
      return svg;
    })()));
  return h("section", { class: "grafica", "aria-label": "Cómo se cobró" }, h("h3", {}, "Cómo se cobró"), ...filas);
}

// ---------- platillos ----------

async function vistaPlatillos() {
  const sec = h("section", { class: "rest", "aria-labelledby": "t-plat" });
  const cuerpo = h("div", { class: "rest" });
  async function cargar() {
    const r = await api("GET", `/restaurante/platillos?${consultaRango()}`);
    if (r.sinDatos) return cuerpo.replaceChildren(h("p", { class: "cifra" }, h("span", { class: "cifra__valor" }, "Sin datos"),
      h("span", { class: "cifra__nota" }, "Aún no hay artículos agregados desde el menú en este periodo. Los de captura libre no cuentan aquí.")));
    cuerpo.replaceChildren(h("div", { class: "grafica" }, h("div", { class: "tabla-scroll" }, h("table", { class: "tabla" },
      h("caption", { class: "m-oculto" }, "Platillos más pedidos"),
      h("thead", {}, h("tr", {}, h("th", {}, "#"), h("th", {}, "Platillo"), h("th", { class: "num" }, "Veces"), h("th", { class: "num" }, "Ingreso"), h("th", {}, "Contra el periodo anterior"))),
      h("tbody", {}, r.platillos.map((p, i) => h("tr", {}, h("td", {}, String(i + 1)), h("td", {}, p.nombre), h("td", { class: "num" }, String(p.veces)),
        h("td", { class: "num" }, pesos(p.ingresoCentavos)), h("td", {}, `${textoTendencia(p)} (${p.vecesAnterior} antes)`))))))));
  }
  sec.append(h("h2", { id: "t-plat" }, "Platillos más pedidos"), selectorRango(() => cargar().catch((e) => falla(e))), cuerpo,
    h("p", { class: "m-ayuda" }, "Es un conteo de los platillos del menú agregados a las mesas, comparado con el periodo anterior de la misma duración. No es una predicción."));
  await cargar();
  return sec;
}

// ---------- menú ----------

const COLUMNAS_HOJA = ["nombre", "precio", "moneda", "categoria"];

/**
 * El menú como hoja de cálculo: una tabla real con una fila por platillo y una fila vacía al final para agregar.
 * Cada celda es un campo (input/select/checkbox con aria-label): clic o Tab para entrar, Enter guarda y pasa a la celda siguiente, Esc cancela la celda.
 * Cada fila se guarda sola al salir de una celda (PATCH, o POST la primera vez) y muestra "Guardando…", "Guardado" o "Error".
 */
async function vistaMenu() {
  const sec = h("section", { class: "rest", "aria-labelledby": "t-menu" });
  const filas = new Set();
  const sugerencias = h("datalist", { id: "m-cat-lista" });
  const cuerpo = h("tbody");
  const resumenMonedas = h("p", { class: "m-ayuda" });
  const avisoMoneda = h("p", { class: "m-ayuda", role: "note", hidden: true });
  let contador = 0;

  function actualizarResumen() {
    const guardadas = [...filas].filter((f) => f.id);
    const porMoneda = new Map();
    for (const f of guardadas) porMoneda.set(f.ultimo.moneda, (porMoneda.get(f.ultimo.moneda) ?? 0) + 1);
    resumenMonedas.textContent = porMoneda.size ? `Platillos por moneda (no se convierten): ${[...porMoneda].map(([m, n]) => `${m} ${n}`).join(" · ")}.` : "";
    const otras = guardadas.filter((f) => f.ultimo.moneda !== "MXN" && f.ultimo.activo).length;
    avisoMoneda.hidden = otras === 0;
    avisoMoneda.textContent = otras ? `${otras} ${otras === 1 ? "platillo activo está" : "platillos activos están"} en otra moneda. CoDi cobra solo en pesos (MXN): se guardan y se exportan al POS, pero el mesero no puede agregarlos a una mesa.` : "";
    const cats = new Set(guardadas.map((f) => f.ultimo.categoria).filter(Boolean));
    sugerencias.replaceChildren(...[...cats].sort((a, b) => a.localeCompare(b, "es")).map((c) => h("option", { value: c })));
  }

  function crearFila(p) {
    const n = ++contador;
    const f = {
      id: p?.id ?? null, enCurso: false, repetir: false,
      ultimo: p ? { nombre: p.nombre, precio: textoPrecio(p.precioCentavos, p.moneda ?? "MXN"), moneda: p.moneda ?? "MXN", categoria: p.categoria, activo: p.activo } : { nombre: "", precio: "", moneda: "MXN", categoria: "", activo: true },
    };
    const idEstado = `hoja-estado-${n}`;
    const inNombre = h("input", { class: "hoja__entrada", type: "text", maxlength: "80", autocomplete: "off", "data-col": "nombre", "aria-describedby": idEstado });
    const inPrecio = h("input", { class: "hoja__entrada hoja__entrada--num", type: "text", inputmode: "decimal", autocomplete: "off", "data-col": "precio", "aria-describedby": idEstado });
    const inMoneda = h("select", { class: "hoja__entrada", "data-col": "moneda" }, MONEDAS.map((m) => h("option", { value: m, title: NOMBRES_MONEDA[m] }, m)));
    const inCategoria = h("input", { class: "hoja__entrada", type: "text", maxlength: "40", autocomplete: "off", list: "m-cat-lista", "data-col": "categoria", "aria-describedby": idEstado });
    const inActivo = h("input", { class: "hoja__casilla", type: "checkbox", "data-col": "activo" });
    const estado = h("span", { class: "hoja__estado", id: idEstado, "aria-live": "polite" });
    const celdaAcciones = h("td", { "data-label": "Acciones" });
    const campos = { nombre: inNombre, precio: inPrecio, moneda: inMoneda, categoria: inCategoria };
    const tr = h("tr", {},
      h("td", { "data-label": "Platillo" }, inNombre), h("td", { "data-label": "Precio", class: "num" }, inPrecio), h("td", { "data-label": "Moneda" }, inMoneda),
      h("td", { "data-label": "Categoría" }, inCategoria), h("td", { "data-label": "Activo" }, inActivo), celdaAcciones);
    f.tr = tr;

    const nombreActual = () => f.ultimo.nombre || "nuevo platillo";
    function etiquetar() {
      const x = nombreActual();
      inNombre.setAttribute("aria-label", f.id ? `Platillo ${f.ultimo.nombre}` : "Platillo nuevo");
      inPrecio.setAttribute("aria-label", `Precio de ${x}`);
      inMoneda.setAttribute("aria-label", `Moneda de ${x}`);
      inMoneda.title = NOMBRES_MONEDA[inMoneda.value] ?? "";
      inCategoria.setAttribute("aria-label", `Categoría de ${x}`);
      inActivo.setAttribute("aria-label", `Activo: ${x}`);
      if (f.borrar) f.borrar.setAttribute("aria-label", `Borrar ${x}`);
    }
    function ponerValores() {
      inNombre.value = f.ultimo.nombre; inPrecio.value = f.ultimo.precio; inMoneda.value = f.ultimo.moneda; inCategoria.value = f.ultimo.categoria; inActivo.checked = f.ultimo.activo;
      etiquetar();
    }
    const leer = () => ({ nombre: inNombre.value.trim(), precio: inPrecio.value.trim(), moneda: inMoneda.value, categoria: inCategoria.value.trim(), activo: inActivo.checked });
    function limpiarInvalidos() { for (const c of [inNombre, inPrecio, inCategoria]) c.removeAttribute("aria-invalid"); }
    function marcar(tipo, texto) {
      if (!tipo) return estado.replaceChildren();
      const icono_ = { pendiente: "reloj", pagado: "pagado", error: "error", neutro: "reloj" }[tipo];
      const el = h("span", { class: `m-estado m-estado--${tipo}` }, icono(icono_), texto);
      Mesa.pintarIconos(el);
      estado.replaceChildren(el);
    }
    function error(campo, mensaje) {
      campo?.setAttribute("aria-invalid", "true");
      marcar("error", `Error: ${mensaje}`);
    }
    function duplicado(nombre) {
      const k = nombre.toLowerCase();
      return [...filas].some((o) => o !== f && o.id && o.ultimo.nombre.toLowerCase() === k);
    }

    async function guardar() {
      if (f.enCurso) { f.repetir = true; return; }
      const v = leer();
      const nueva = !f.id;
      limpiarInvalidos();
      if (nueva) {
        if (!v.nombre && !v.precio && !v.categoria) return marcar(null);
        if (!v.nombre) return marcar("neutro", "Falta el nombre");
        if (!v.precio) return marcar("neutro", "Falta el precio");
      } else if (v.nombre === f.ultimo.nombre && v.precio === f.ultimo.precio && v.moneda === f.ultimo.moneda && v.categoria === f.ultimo.categoria && v.activo === f.ultimo.activo) {
        return;
      }
      if (!v.nombre) return error(inNombre, "Escribe el nombre del platillo.");
      if (duplicado(v.nombre)) return error(inNombre, "Ya hay un platillo con ese nombre.");
      const precio = validarPrecio(v.precio, v.moneda);
      if ("error" in precio) return error(inPrecio, precio.error);
      const cuerpoPeticion = { nombre: v.nombre, precioCentavos: precio.centavos, moneda: v.moneda, categoria: v.categoria, activo: v.activo };
      f.enCurso = true;
      marcar("pendiente", "Guardando…");
      try {
        const r = await api(nueva ? "POST" : "PATCH", nueva ? "/restaurante/menu" : `/restaurante/menu/${encodeURIComponent(f.id)}`, cuerpoPeticion);
        const p = r.platillo;
        f.id = p.id;
        f.ultimo = { nombre: p.nombre, precio: textoPrecio(p.precioCentavos, p.moneda ?? "MXN"), moneda: p.moneda ?? "MXN", categoria: p.categoria, activo: p.activo };
        // No se pisa lo que la persona ya está escribiendo en otra celda mientras se guardaba.
        for (const [col, c] of Object.entries(campos)) if (c !== document.activeElement) c.value = f.ultimo[col];
        etiquetar();
        marcar("pagado", "Guardado");
        regionAnuncios.textContent = `${p.nombre} guardado.`;
        if (nueva) { ponerBorrar(); agregarBorrador(); }
        actualizarResumen();
      } catch (e) {
        if (e.codigo === "token_invalido") return falla(e);
        error(e.status === 409 ? inNombre : e.status === 400 ? inPrecio : null, e.message);
      } finally {
        f.enCurso = false;
        if (f.repetir) { f.repetir = false; guardar(); }
      }
    }

    function ponerBorrar() {
      f.borrar = boton("Borrar", { onclick: (ev) => borrar(ev.currentTarget) });
      f.borrar.classList.remove("m-boton--mesero");
      celdaAcciones.append(f.borrar);
      etiquetar();
    }
    async function borrar(btn) {
      try {
        const r = await ocupado(btn, () => api("DELETE", `/restaurante/menu/${encodeURIComponent(f.id)}`));
        const nombre = f.ultimo.nombre;
        const siguiente = tr.nextElementSibling?.querySelector("[data-col=nombre]");
        aviso(r.archivado ? `${nombre} ya se usó en mesas: quedó inactivo.` : `Borraste ${nombre}.`);
        if (r.archivado) await recargar(); // el platillo sigue en la hoja, ahora inactivo
        else { filas.delete(f); tr.remove(); actualizarResumen(); }
        (siguiente?.isConnected ? siguiente : cuerpo.querySelector("[data-col=nombre]"))?.focus();
      } catch (e) {
        falla(e, "No se borró.");
      }
    }

    // Eventos: guardar al salir de la celda o con Enter; Esc cancela la celda.
    for (const c of [inNombre, inPrecio, inMoneda, inCategoria, inActivo]) c.addEventListener("change", guardar);
    for (const c of [inNombre, inPrecio, inCategoria]) {
      c.addEventListener("keydown", async (ev) => {
        if (ev.key === "Escape") {
          const col = c.dataset.col;
          c.value = f.ultimo[col];
          c.removeAttribute("aria-invalid");
          marcar(null);
          ev.preventDefault();
        } else if (ev.key === "Enter") {
          ev.preventDefault();
          const col = COLUMNAS_HOJA.indexOf(c.dataset.col);
          await guardar();
          // Enter pasa a la celda siguiente de la fila; al final de la fila, al nombre de la fila de abajo.
          const destino = col < COLUMNAS_HOJA.length - 1 ? campos[COLUMNAS_HOJA[col + 1]] : tr.nextElementSibling?.querySelector("[data-col=nombre]");
          destino?.focus();
        }
      });
    }

    ponerValores();
    if (f.id) ponerBorrar();
    else marcar("neutro", "Fila nueva");
    celdaAcciones.prepend(estado);
    filas.add(f);
    return f;
  }

  function agregarBorrador() {
    const f = crearFila(null);
    cuerpo.append(f.tr);
    return f;
  }

  async function recargar() {
    const { platillos } = await api("GET", "/restaurante/menu");
    filas.clear();
    cuerpo.replaceChildren(...platillos.map((p) => crearFila(p).tr));
    agregarBorrador();
    actualizarResumen();
  }

  const encabezado = (texto, clase) => h("th", { scope: "col", class: clase }, texto);
  const tabla = h("table", { class: "tabla hoja" },
    h("caption", { class: "m-oculto" }, "Menú del restaurante: una fila por platillo; la última fila agrega uno nuevo"),
    h("thead", {}, h("tr", {}, encabezado("Platillo"), encabezado("Precio", "num"), encabezado("Moneda"), encabezado("Categoría"), encabezado("Activo"), encabezado("Acciones"))),
    cuerpo);
  sec.append(
    h("h2", { id: "t-menu" }, "Menú del restaurante"),
    h("section", { class: "grafica", "aria-labelledby": "t-hoja" },
      h("h3", { id: "t-hoja" }, "Platillos"),
      h("p", { class: "m-ayuda" }, "Escribe en cualquier celda: cada fila se guarda sola al salir de la celda. Enter guarda y pasa a la siguiente, Esc cancela la celda. Para agregar un platillo, llena la fila vacía del final."),
      h("div", { class: "tabla-scroll" }, tabla), sugerencias, resumenMonedas, avisoMoneda),
    importador(recargar));
  await recargar();
  return sec;
}

/** Importar CSV: elige o pega el archivo, revisa fila por fila y guarda solo si todo está bien. */
function importador(alGuardar) {
  const area = h("textarea", { id: "csv", "aria-label": "Contenido del CSV", placeholder: "nombre,precio,categoria,activo\nTacos al pastor,85.50,Platos fuertes,sí", spellcheck: "false" });
  // El input nativo queda fuera de vista pero enfocable (m-oculto); su etiqueta es el botón secundario.
  const archivo = h("input", { type: "file", accept: ".csv,text/csv", id: "archivo-csv", class: "m-oculto rest__archivo", "aria-describedby": "nombre-archivo" });
  const nombreArchivo = h("span", { id: "nombre-archivo", class: "m-ayuda", role: "status" }, "Ningún archivo elegido");
  const elegir = h("label", { class: "m-boton m-boton--secundario", for: "archivo-csv" }, "Elegir archivo CSV");
  const resultado = h("div", { "aria-live": "polite" });
  const guardar = boton("Guardar el menú", { variante: "primario", hidden: true });
  const previa = boton("Revisar antes de guardar", { onclick: () => revisar(false) });
  async function leer(f) {
    if (!f) return;
    if (f.size > 256 * 1024) return aviso("El archivo pesa más de 256 KB.", "error");
    nombreArchivo.textContent = f.name;
    area.value = await f.text();
    revisar(false);
  }
  archivo.addEventListener("change", () => leer(archivo.files?.[0]));
  // Arrastrar y soltar el archivo sobre la zona de texto
  for (const ev of ["dragenter", "dragover"]) area.addEventListener(ev, (e) => { e.preventDefault(); area.classList.add("rest__soltar"); });
  for (const ev of ["dragleave", "drop"]) area.addEventListener(ev, () => area.classList.remove("rest__soltar"));
  area.addEventListener("drop", (e) => { e.preventDefault(); leer(e.dataTransfer?.files?.[0]); });
  async function revisar(confirmar) {
    guardar.hidden = true;
    if (!area.value.trim()) return aviso("Elige un archivo o pega el contenido.", "error");
    try {
      const r = await ocupado(confirmar ? guardar : previa, () => api("POST", "/restaurante/menu/importar", { csv: area.value, confirmar }).catch((e) => { if (e.codigo === "csv_con_errores") return e.datos; throw e; }));
      resultado.replaceChildren(
        h("p", { class: "mesero-cuerpo" }, r.guardado ? `Listo: ${r.creados} nuevos y ${r.actualizados} actualizados.` : `${r.validas} filas válidas y ${r.errores} con error.${r.errores ? " Corrige el archivo y vuelve a revisarlo; no se guarda nada con errores." : ""}`),
        h("div", { class: "tabla-scroll" }, h("table", { class: "tabla" },
          h("thead", {}, h("tr", {}, h("th", {}, "Fila"), h("th", {}, "Qué pasa"), h("th", {}, "Platillo"), h("th", { class: "num" }, "Precio"))),
          h("tbody", {}, r.filas.map((f) => h("tr", { class: f.error ? "fila-error" : null }, h("td", {}, String(f.fila)),
            h("td", {}, f.error ? `Error: ${f.error}` : f.accion === "crear" ? "Se agrega" : "Se actualiza"), h("td", {}, f.platillo?.nombre ?? "—"), h("td", { class: "num" }, f.platillo ? pesos(f.platillo.precioCentavos) : "—")))))));
      if (r.guardado) { aviso("Menú guardado."); area.value = ""; archivo.value = ""; nombreArchivo.textContent = "Ningún archivo elegido"; alGuardar(); }
      else guardar.hidden = r.errores > 0 || r.validas === 0;
    } catch (e) {
      falla(e, "No se pudo revisar.");
    }
  }
  guardar.addEventListener("click", () => revisar(true));
  return h("section", { class: "grafica formulario", "aria-labelledby": "t-csv" },
    h("h3", { id: "t-csv" }, "Importar desde un CSV"),
    h("p", { class: "m-ayuda" }, "Columnas: nombre, precio (con punto decimal), categoria y activo (sí/no); con encabezado puedes agregar moneda (MXN por omisión: USD, EUR, JPY…). UTF-8, hasta 1000 filas. Si el nombre ya existe, se actualiza en vez de duplicarse."),
    h("div", { class: "fila-botones" }, archivo, elegir, nombreArchivo,
      h("a", { class: "m-boton m-boton--fantasma", href: "/app/restaurante/menu-ejemplo.csv", download: "menu-ejemplo.csv" }, "Descargar menu-ejemplo.csv")),
    h("p", { class: "m-ayuda" }, "También puedes arrastrar el archivo sobre el cuadro de texto o pegar el contenido."), area, h("div", { class: "fila-botones" }, previa, guardar), resultado);
}

// ---------- conexiones ----------

const textoModoPey = (m) => (m === "real" ? "Real" : m === "doble" ? "Simulado (no cobra)" : "—");
const textoMedioPey = (m) => ({ push_notification: "Solicitud de pago al celular (CoDi)", link: "Enlace de pago", qr: "QR CoDi" })[m] ?? "—";
async function vistaConexiones() {
  const p = await api("GET", "/restaurante/pey");
  const si = (v, texto) => h("span", { class: `estado-fila estado-fila--${v ? "si" : "no"}` }, v ? `Sí · ${texto}` : `No · ${texto}`);
  const fila = (k, v) => h("tr", {}, h("th", { scope: "row" }, k), h("td", {}, v));
  return h("section", { class: "rest", "aria-labelledby": "t-con" },
    h("h2", { id: "t-con" }, "Conexiones"),
    h("div", { class: "grafica" }, h("h3", {}, "Pey (cobros CoDi)"),
      h("table", { class: "tabla" }, h("tbody", {},
        fila("Configurado", si(p.configurado, p.configurado ? "listo para cobrar" : "falta algo")),
        fila("Modo", textoModoPey(p.modo)), fila("Medio de cobro", textoMedioPey(p.medio)),
        fila("API key de Pey", si(p.apiKey, p.apiKey ? "definida" : "falta")),
        fila("Secreto del webhook", si(p.secretoWebhook, p.secretoWebhook ? "definido" : "falta")),
        fila("URL del webhook a registrar en Pey", p.urlWebhook ? h("code", {}, p.urlWebhook) : "Falta MESA_URL_PUBLICA en el servidor"))),
      h("p", { class: "m-ayuda" }, "Los secretos no se capturan ni se ven aquí. Quien administra el servidor los guarda en su terminal con ", h("code", {}, p.comoConfigurar), ".")),
    await seccionPos());
}

/** "Conexión con tu POS" (#44): aviso al cerrar una mesa con el contrato mesa.pos.v1. Las API keys se escriben aquí pero nunca se vuelven a mostrar. */
/**
 * Llave pública de Mesa: oculta por omisión (solo la huella corta, para identificarla). "Mostrar" la inserta en el DOM y "Ocultar" la quita
 * (no se esconde con CSS). "Copiar llave pública" la copia sin mostrarla. El PEM vive solo en este cierre, no en ningún atributo del DOM.
 */
function llavePublica(llave) {
  if (!llave) return h("p", { class: "m-ayuda" }, "Se genera cuando el servidor tenga la llave maestra.");
  const zona = h("div", { id: "pos-llave-zona" });
  const ver = boton("Mostrar", { nombreIcono: "candado", "aria-expanded": "false", "aria-controls": "pos-llave-zona" });
  ver.addEventListener("click", () => {
    const abrir = ver.getAttribute("aria-expanded") !== "true";
    ver.setAttribute("aria-expanded", String(abrir));
    ver.lastChild.textContent = abrir ? "Ocultar" : "Mostrar";
    if (abrir) zona.replaceChildren(h("textarea", { class: "pos__llave", readonly: true, "aria-label": "Llave pública de Mesa", rows: "6", spellcheck: "false" }, llave.publicaPem));
    else zona.replaceChildren();
  });
  const copiar = boton("Copiar llave pública", { nombreIcono: "copiar", onclick: async () => {
    try { await navigator.clipboard.writeText(llave.publicaPem); aviso("Llave pública copiada."); } catch { aviso("No se pudo copiar la llave.", "error"); }
  } });
  return h("div", {},
    h("p", { class: "m-ayuda pos__huella" }, `Cópiala a tu POS para verificar la cabecera Mesa-Firma de cada aviso. Huella: ${huellaCorta(llave.huella)}…`),
    h("div", { class: "fila-botones" }, ver, copiar), zona);
}

async function seccionPos() {
  const caja = h("section", { class: "grafica formulario", "aria-labelledby": "t-pos" });
  const pintar = (c) => {
    const estado = (ok, texto) => { const el = h("span", { class: `m-estado m-estado--${ok ? "pagado" : "pendiente"}` }, icono(ok ? "check" : "reloj"), texto); Mesa.pintarIconos(el); return el; };
    const activo = h("input", { class: "hoja__casilla", type: "checkbox", id: "pos-activo", checked: c.activo });
    const url = campo({ id: "pos-url", etiqueta: "URL https de tu POS", type: "url", inputmode: "url", autocomplete: "off", spellcheck: "false", value: c.url, placeholder: "https://mi-pos.example.com/mesa",
      ayuda: "Mesa hace un POST a esta dirección cuando una mesa se cierra. Solo https, con TLS 1.3." });
    const llave = campo({ id: "pos-key", etiqueta: "API key de tu POS", type: "password", autocomplete: "new-password", spellcheck: "false",
      ayuda: "Viaja en la cabecera Authorization: Bearer, nunca dentro del JSON (el cuerpo queda en los registros del POS y de los proxies). Se guarda cifrada y no se vuelve a mostrar." });
    const keyGuardada = c.apiKey.configurada;
    const reemplazar = boton("Reemplazar", { onclick: () => { llave.el.hidden = false; filaKey.hidden = true; llave.input.focus(); } });
    const filaKey = h("p", { class: "mesero-cuerpo", hidden: !keyGuardada }, "API key de tu POS: ", estado(true, `configurada · ---- ${c.apiKey.ultimos4 ?? ""}`), " ", reemplazar);
    llave.el.hidden = keyGuardada;
    const ident = h("select", { class: "hoja__entrada", id: "pos-ident" }, h("option", { value: "numero" }, "Número de la mesa"), h("option", { value: "nombre" }, "Nombre de la mesa"));
    ident.value = c.identificadorMesa;
    const propinas = h("input", { class: "hoja__casilla", type: "checkbox", id: "pos-propinas", checked: c.incluirPropinas });
    const fila = (input, texto, ayuda) => h("div", { class: "fila-botones" }, input, h("label", { for: input.id, class: "mesero-cuerpo" }, texto), ayuda ? h("span", { class: "m-ayuda" }, ayuda) : null);
    const resultado = h("div", { role: "status" });
    const sinLlave = !c.secretos.puedeGuardar;
    const guardar = boton("Guardar", { variante: "primario", type: "submit" });
    const probar = boton("Enviar aviso de prueba", { disabled: !c.url || sinLlave });
    const form = h("form", { class: "formulario", novalidate: true },
      sinLlave ? h("p", { class: "m-ayuda m-ayuda--error", role: "alert" }, c.secretos.motivo) : null,
      fila(activo, "Avisar a mi POS cuando se cierre una mesa"),
      url.el, filaKey, llave.el,
      h("label", { class: "m-campo", for: "pos-ident" }, h("span", { class: "m-campo__etiqueta" }, "Cómo identificar la mesa"), ident),
      fila(propinas, "Incluir propinas", "Van aparte de los platillos, como propina, no como un platillo vendido."),
      h("div", { class: "fila-botones" }, guardar, probar), resultado);
    form.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      url.error(null);
      const cuerpo = { activo: activo.checked, url: url.input.value.trim(), identificadorMesa: ident.value, incluirPropinas: propinas.checked };
      if (cuerpo.url && !/^https:\/\//i.test(cuerpo.url)) return url.error("La URL debe empezar con https://");
      if (cuerpo.activo && !cuerpo.url) return url.error("Escribe la URL de tu POS para activar el aviso.");
      if (llave.input.value) cuerpo.apiKey = llave.input.value;
      try {
        const nuevo = await ocupado(guardar, () => api("PUT", "/restaurante/pos", cuerpo));
        aviso("Conexión con tu POS guardada.");
        pintar(nuevo);
      } catch (e) {
        falla(e, "No se guardó.");
      }
    });
    probar.addEventListener("click", async () => {
      try {
        const r = await ocupado(probar, () => api("POST", "/restaurante/pos/prueba"));
        resultado.replaceChildren(h("p", { class: "mesero-cuerpo" }, estado(r.ok, r.ok ? "Tu POS respondió" : "Tu POS no respondió bien"),
          ` ${r.status !== null ? `HTTP ${r.status}` : r.error ?? "sin respuesta"} · ${r.ms} ms · ${r.tls ? `${r.tls.protocolo}, grupo ${r.tls.grupo ?? "desconocido"}` : "sin TLS"}`));
      } catch (e) {
        falla(e, "No se envió la prueba.");
      }
    });
    caja.replaceChildren(
      h("h3", { id: "t-pos" }, "Conexión con tu POS"),
      h("p", { class: "mesero-cuerpo" }, "Aviso al cerrar una mesa: ", estado(c.activo && Boolean(c.host), c.activo && c.host ? `encendido · envía a ${c.host}` : "apagado"),
        c.origen === "entorno" ? " (configurado en el servidor; lo que guardes aquí lo reemplaza)" : ""),
      form,
      h("h4", {}, "Llave pública de Mesa (ML-DSA-65)"),
      llavePublica(c.llaveMesa),
      h("p", { class: "m-ayuda" }, "Formato del aviso: contrato mesa.pos.v1 (docs/contrato-pos.md). Tu POS también puede leer mesas y mandar su menú en /api/pos/v1 con el token del restaurante."));
  };
  pintar(await api("GET", "/restaurante/pos"));
  return caja;
}

if (token) {
  api("GET", "/restaurante/sesion").then(() => principal(), (e) => pantallaAcceso(e.codigo === "token_invalido" ? undefined : e.message));
} else pantallaAcceso();
