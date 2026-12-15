// Panel del restaurante (#36). Contrato: docs/api.md (v1.10) y docs/restaurante.md. Diseño: diseno/README.md.
// Todo lo que viene del servidor entra al DOM con textContent o atributos, nunca con HTML armado a mano.
// El token vive solo en sessionStorage y en la cabecera X-Restaurante-Token. La API key de Pey no pasa por esta interfaz.
import {
  ES_CODI, NOMBRES_MEDIO, anchosDesglose, barrasPorDia, cifra, diaCorto, duracion, pesos, pesosACentavos, porcentaje, rangoPreset, textoTendencia,
} from "./vista.js";

const Mesa = window.Mesa;
const raiz = document.getElementById("raiz");
const zonaAvisos = document.getElementById("avisos");
const regionAnuncios = document.getElementById("anuncios");
const SVG = "http://www.w3.org/2000/svg";

const logo = (color) => h("img", { class: `marca-img marca-img--${color}`, src: `/diseno/logo/horizontal-${color}.svg`, alt: "Mesa", width: "116", height: "28" });

function guardado(valor) {
  try {
    if (valor === undefined) return sessionStorage.getItem("mesa.restaurante.token") ?? "";
    if (valor === null) sessionStorage.removeItem("mesa.restaurante.token");
    else sessionStorage.setItem("mesa.restaurante.token", valor);
  } catch {
    // Sin sessionStorage: funciona, pero pide el token al recargar.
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
  const el = h("div", { class: `m-aviso m-aviso--${tipo}`, role: tipo === "error" ? "alert" : "status" }, texto);
  zonaAvisos.append(el);
  regionAnuncios.textContent = texto;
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
  const form = h("form", { class: "formulario", novalidate: true }, f.el,
    h("p", { class: "m-ayuda" }, "Se guarda solo en esta pestaña y se borra al cerrarla. Es distinto del token del mesero."), error, entrar);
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
    guardado(token);
    principal();
  });
  raiz.replaceChildren(h("section", { class: "tarjeta" }, h("h1", { class: "mesero-titulo" }, "Panel del restaurante"), form));
  f.input.focus();
}

// ---------- estructura ----------

const PESTANAS = [["adopcion", "Adopción"], ["platillos", "Platillos"], ["menu", "Menú"], ["conexiones", "Conexiones"]];
let pestana = "adopcion";
let preset = "7";

function principal() {
  const cuerpo = h("div", { class: "rest__cuerpo" });
  const nav = h("div", { class: "rest__pestanas", role: "group", "aria-label": "Secciones" });
  const pintarNav = () => nav.replaceChildren(...PESTANAS.map(([clave, texto]) =>
    h("button", { class: `m-chip`, type: "button", "aria-pressed": String(pestana === clave), onclick: () => { pestana = clave; pintarNav(); mostrar(); } }, texto)));
  const salir = boton("Salir", { variante: "fantasma", onclick: () => cerrarSesion() });
  async function mostrar() {
    cuerpo.replaceChildren(h("p", { class: "m-ayuda" }, "Cargando…"));
    try {
      const vista = await { adopcion: vistaAdopcion, platillos: vistaPlatillos, menu: vistaMenu, conexiones: vistaConexiones }[pestana]();
      cuerpo.replaceChildren(vista);
    } catch (e) {
      cuerpo.replaceChildren(h("p", { class: "m-ayuda m-ayuda--error", role: "alert" }, e.message));
      if (e.codigo === "token_invalido") falla(e);
    }
  }
  pintarNav();
  raiz.replaceChildren(
    h("header", { class: "panel__barra" }, h("div", { class: "panel__logo" }, logo("blanco"), logo("negro")), h("h1", { class: "mesero-titulo" }, "Panel del restaurante"), h("span", { class: "m-mesa__meta" }, "Mesa · restaurante"), salir),
    h("div", { class: "rest" }, nav, cuerpo),
  );
  mostrar();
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

async function vistaMenu() {
  const sec = h("section", { class: "rest", "aria-labelledby": "t-menu" });
  const lista = h("div", { class: "grafica" });
  let editando = null;
  const fNombre = campo({ id: "m-nombre", etiqueta: "Platillo", maxlength: "80", autocomplete: "off", clase: "rest__nombre" });
  const fPrecio = campo({ id: "m-precio", etiqueta: "Precio", texto: false, prefijo: "$", sufijo: "MXN", inputmode: "decimal", placeholder: "0.00", ayuda: "Ejemplo: 85.50", autocomplete: "off" });
  const fCat = campo({ id: "m-cat", etiqueta: "Categoría", maxlength: "40", autocomplete: "off", list: "m-cat-lista" });
  const sugerencias = h("datalist", { id: "m-cat-lista" });
  const titulo = h("h3", {}, "Agregar platillo");
  const guardar = boton("Agregar platillo", { variante: "primario", type: "submit", nombreIcono: "mas" });
  const cancelar = boton("Cancelar", { variante: "fantasma", hidden: true, onclick: () => terminar() });
  const form = h("form", { class: "grafica formulario rest__form", novalidate: true }, titulo, fNombre.el, fPrecio.el, fCat.el, sugerencias, h("div", { class: "fila-botones rest__acciones" }, guardar, cancelar));
  function terminar() {
    editando = null;
    for (const f of [fNombre, fPrecio, fCat]) { f.input.value = ""; f.error(null); }
    titulo.textContent = "Agregar platillo";
    guardar.lastChild.textContent = "Agregar platillo";
    cancelar.hidden = true;
  }
  async function cargar() {
    const { platillos } = await api("GET", "/restaurante/menu");
    sugerencias.replaceChildren(...[...new Set(platillos.map((p) => p.categoria).filter(Boolean))].sort((a, b) => a.localeCompare(b, "es")).map((c) => h("option", { value: c })));
    lista.replaceChildren(h("h3", {}, "Menú"), platillos.length === 0 ? h("p", { class: "m-ayuda" }, "Aún no hay platillos. Agrega uno, importa un CSV o sincroniza desde tu POS.") :
      h("div", { class: "tabla-scroll" }, h("table", { class: "tabla" },
        h("thead", {}, h("tr", {}, h("th", {}, "Platillo"), h("th", {}, "Categoría"), h("th", { class: "num" }, "Precio"), h("th", {}, "Estado"), h("th", {}, "Acciones"))),
        h("tbody", {}, platillos.map((p) => h("tr", {}, h("td", {}, p.nombre), h("td", {}, p.categoria || "—"), h("td", { class: "num" }, pesos(p.precioCentavos)),
          h("td", {}, h("span", { class: `estado-fila estado-fila--${p.activo ? "si" : "no"}` }, p.activo ? "Activo" : "Inactivo")),
          h("td", {}, h("div", { class: "cuenta__acciones rest__celda-acciones" },
            boton("Editar", { onclick: () => { editando = p.id; fNombre.input.value = p.nombre; fPrecio.input.value = (p.precioCentavos / 100).toFixed(2); fCat.input.value = p.categoria;
              titulo.textContent = `Corregir ${p.nombre}`; guardar.lastChild.textContent = "Guardar cambios"; cancelar.hidden = false; fNombre.input.focus(); } }),
            boton(p.activo ? "Desactivar" : "Activar", { onclick: async (ev) => { try { await ocupado(ev.currentTarget, () => api("PATCH", `/restaurante/menu/${encodeURIComponent(p.id)}`, { activo: !p.activo })); cargar(); } catch (e) { falla(e); } } }),
            boton("Borrar", { onclick: async (ev) => { try { const r = await ocupado(ev.currentTarget, () => api("DELETE", `/restaurante/menu/${encodeURIComponent(p.id)}`));
              aviso(r.archivado ? `${p.nombre} ya se usó en mesas: quedó inactivo.` : `Borraste ${p.nombre}.`); cargar(); } catch (e) { falla(e); } } })))))))));
  }
  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    for (const f of [fNombre, fPrecio]) f.error(null);
    const nombre = fNombre.input.value.trim();
    const precioCentavos = pesosACentavos(fPrecio.input.value);
    if (!nombre) return fNombre.error("Escribe el nombre del platillo.");
    if (precioCentavos === null) return fPrecio.error("Escribe un precio válido, por ejemplo 85.50.");
    const cuerpo = { nombre, precioCentavos, categoria: fCat.input.value.trim() };
    try {
      await ocupado(guardar, () => (editando ? api("PATCH", `/restaurante/menu/${encodeURIComponent(editando)}`, cuerpo) : api("POST", "/restaurante/menu", cuerpo)));
      aviso(editando ? `${nombre} quedó en ${pesos(precioCentavos)}.` : `Agregaste ${nombre}.`);
      terminar();
      cargar();
    } catch (e) {
      falla(e, "No se guardó.");
    }
  });
  sec.append(h("h2", { id: "t-menu" }, "Menú del restaurante"), form, importador(cargar), lista);
  await cargar();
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
    h("p", { class: "m-ayuda" }, "Columnas: nombre, precio (en pesos, con punto decimal), categoria y activo (sí/no). Con o sin encabezado, UTF-8, hasta 1000 filas. Si el nombre ya existe, se actualiza en vez de duplicarse."),
    h("div", { class: "fila-botones" }, archivo, elegir, nombreArchivo,
      h("a", { class: "m-boton m-boton--fantasma", href: "/app/restaurante/menu-ejemplo.csv", download: "menu-ejemplo.csv" }, "Descargar menu-ejemplo.csv")),
    h("p", { class: "m-ayuda" }, "También puedes arrastrar el archivo sobre el cuadro de texto o pegar el contenido."), area, h("div", { class: "fila-botones" }, previa, guardar), resultado);
}

// ---------- conexiones ----------

async function vistaConexiones() {
  const p = await api("GET", "/restaurante/pey");
  const si = (v, texto) => h("span", { class: `estado-fila estado-fila--${v ? "si" : "no"}` }, v ? `Sí · ${texto}` : `No · ${texto}`);
  const fila = (k, v) => h("tr", {}, h("th", { scope: "row" }, k), h("td", {}, v));
  return h("section", { class: "rest", "aria-labelledby": "t-con" },
    h("h2", { id: "t-con" }, "Conexiones"),
    h("div", { class: "grafica" }, h("h3", {}, "Pey (cobros CoDi)"),
      h("table", { class: "tabla" }, h("tbody", {},
        fila("Configurado", si(p.configurado, p.configurado ? "listo para cobrar" : "falta algo")),
        fila("Modo", p.modo ?? "—"), fila("Medio de cobro", p.medio ?? "—"),
        fila("API key de Pey", si(p.apiKey, p.apiKey ? "definida" : "falta")),
        fila("Secreto del webhook", si(p.secretoWebhook, p.secretoWebhook ? "definido" : "falta")),
        fila("URL del webhook a registrar en Pey", p.urlWebhook ? h("code", {}, p.urlWebhook) : "Falta MESA_URL_PUBLICA en el servidor"))),
      h("p", { class: "m-ayuda" }, "Los secretos no se capturan ni se ven aquí. Quien administra el servidor los guarda en su terminal con ", h("code", {}, p.comoConfigurar), ".")),
    h("div", { class: "grafica" }, h("h3", {}, "Tu POS"),
      h("p", { class: "mesero-cuerpo" }, "Aviso al cerrar una mesa (webhook saliente): ", si(p.webhookPos.configurado, p.webhookPos.configurado ? `envía a ${p.webhookPos.host}` : "apagado")),
      h("p", { class: "m-ayuda" }, "API de lectura y sincronización de menú (genérica, versión v1): GET /api/pos/v1/mesas y POST /api/pos/v1/menu, con el token del restaurante. Detalles en docs/restaurante.md.")));
}

if (token) {
  api("GET", "/restaurante/sesion").then(() => principal(), (e) => pantallaAcceso(e.codigo === "token_invalido" ? undefined : e.message));
} else pantallaAcceso();
