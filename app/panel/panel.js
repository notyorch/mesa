// Panel del mesero (#16, #17). Contrato: docs/api.md. Diseño: diseno/README.md y diseno/componentes/PanelMesero.md.
// Todo lo que viene del servidor entra al DOM con textContent o atributos, nunca con HTML armado a mano.
// El token del mesero vive solo en sessionStorage y en la cabecera X-Panel-Token; no se imprime ni va en la URL.
import { abrirRecibo } from "../recibo/recibo.js";
import { contadores } from "../compartido/turno.js";
import { bloqueInstalar, registrarServiceWorker } from "./instalar.js";
import { estadoTurno, textoRestante } from "./turno.js";
import {
  EVENTOS, alertasFaltante, anuncios, estadoFila, filaMesaReciente, hora, instantanea, pesos, pesosACentavos, reembolsos, resumen, alertasPago,
} from "./vista.js";

const Mesa = window.Mesa;
const raiz = document.getElementById("panel");
const regionAnuncios = document.getElementById("anuncios");
const zonaAvisos = document.getElementById("avisos");

// ---------- utilidades ----------

function guardado(clave, valor) {
  try {
    if (valor === undefined) return sessionStorage.getItem(clave) ?? "";
    if (valor === null) sessionStorage.removeItem(clave);
    else sessionStorage.setItem(clave, valor);
  } catch {
    // Sin sessionStorage (modo privado estricto): el panel funciona, pero pide el token al recargar.
  }
  return "";
}
const CLAVE_TOKEN = "mesa.panel.token";
// Acceso de mesero (#52): el link del encargado trae la clave en el fragmento (#t=...), que no viaja al servidor ni queda en sus registros.
// Se guarda en localStorage (para que la app instalada siga con sesión) y se limpia la URL.
const CLAVE_MESERO = "mesa.mesero.acceso";
const almacenLocal = (valor) => {
  try {
    if (valor === undefined) return localStorage.getItem(CLAVE_MESERO) ?? "";
    if (valor === null) localStorage.removeItem(CLAVE_MESERO);
    else localStorage.setItem(CLAVE_MESERO, valor);
  } catch {
    // Sin localStorage: queda en sessionStorage.
  }
  return "";
};
const delLink = (() => {
  const m = /^#t=([A-Za-z0-9_-]{20,100})$/.exec(location.hash);
  if (!m) return "";
  history.replaceState(null, "", location.pathname + location.search);
  return m[1];
})();
if (delLink) {
  almacenLocal(delLink);
  guardado(CLAVE_TOKEN, delLink);
}
let token = delLink || guardado(CLAVE_TOKEN) || almacenLocal();

const ID_VALIDO = /^[A-Za-z0-9_-]{1,32}$/;
let mesaId = (() => {
  const q = new URLSearchParams(location.search).get("mesa") ?? "";
  return ID_VALIDO.test(q) ? q : "";
})();

/** Crea un elemento. Props: class, on<evento>, true = atributo vacío, null/false = omitido. Hijos: nodos o texto. */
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
const icono = (nombre) => h("span", { "data-icono": nombre });
const pintarIconos = (el) => Mesa.pintarIconos(el);
const setTexto = (el, t) => { if (el.textContent !== t) el.textContent = t; };

function boton(texto, { variante = "secundario", nombreIcono, onclick, type = "button", id, ...resto } = {}) {
  const b = h("button", { class: `m-boton m-boton--${variante} m-boton--mesero`, type, id, onclick, ...resto }, nombreIcono ? icono(nombreIcono) : null, texto);
  pintarIconos(b);
  return b;
}

/** Diálogo modal de confirmación. `hijos(cerrar)` arma el contenido; se quita del documento al cerrarse. */
function dialogoConfirmar(titulo, hijos) {
  const d = h("dialog", { class: "dialogo-qr", "aria-labelledby": "titulo-dialogo" });
  const cerrar = () => d.close();
  d.append(h("h2", { class: "mesero-titulo", id: "titulo-dialogo" }, titulo), ...hijos(cerrar));
  d.addEventListener("close", () => d.remove());
  d.addEventListener("click", (ev) => { if (ev.target === d) cerrar(); });
  document.body.append(d);
  pintarIconos(d);
  d.showModal();
  return d;
}

/** Elimina una mesa tras confirmar. `alEliminar` corre cuando el servidor ya la borró. */
function confirmarEliminar(id, nombre, alEliminar) {
  dialogoConfirmar("¿Eliminar esta mesa?", (cerrar) => {
    const error = h("p", { class: "m-ayuda m-ayuda--error", role: "alert", hidden: true });
    const si = boton("Sí, eliminar mesa", { variante: "primario", onclick: async () => {
      try {
        await ocupado(si, () => api("DELETE", `/mesas/${encodeURIComponent(id)}`));
        cerrar();
        aviso(`Eliminaste ${nombre}.`);
        alEliminar();
      } catch (e) {
        if (e.codigo === "token_invalido") { cerrar(); return falloAccion(e); }
        setTexto(error, e.message);
        error.hidden = false;
      }
    } });
    return [
      h("p", { class: "mesero-cuerpo" }, `Se borra ${nombre} con sus platillos, comensales y cobros. No se puede deshacer.`),
      error,
      h("div", { class: "fila-botones" }, si, boton("Cancelar", { variante: "fantasma", onclick: cerrar })),
    ];
  });
}

/** Marca la mesa como pagada de forma tradicional tras confirmar monto y método. */
function confirmarPagada(id, falta, alExito) {
  dialogoConfirmar("Marcar mesa como pagada", (cerrar) => {
    let metodo = null;
    const error = h("p", { class: "m-ayuda m-ayuda--error", role: "alert", hidden: true });
    const grupo = h("div", { role: "radiogroup", "aria-label": "Cómo cobraste", class: "grupo-chips" });
    const opciones = [["efectivo", "Efectivo"], ["tarjeta", "Tarjeta"]];
    const chips = opciones.map(([valor, texto], i) => {
      const b = h("button", { class: "m-chip", type: "button", role: "radio", "aria-checked": "false", tabindex: i === 0 ? "0" : "-1" },
        h("span", { class: "m-chip__marca", "data-icono": "check" }), icono(valor), texto);
      b.addEventListener("click", () => elegir(valor));
      b.addEventListener("keydown", (ev) => {
        const paso = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[ev.key];
        if (!paso) return;
        ev.preventDefault();
        elegir(opciones[(i + paso + opciones.length) % opciones.length][0], true);
      });
      return b;
    });
    function elegir(valor, enfocar) {
      metodo = valor;
      chips.forEach((b, i) => { const on = opciones[i][0] === valor; b.setAttribute("aria-checked", String(on)); b.tabIndex = on ? 0 : -1; if (on && enfocar) b.focus(); });
      confirmar.disabled = false;
    }
    grupo.append(...chips);
    const confirmar = boton(`Ya cobré ${pesos(falta)}`, { variante: "primario", disabled: true, onclick: async () => {
      try {
        await ocupado(confirmar, () => api("POST", `/mesas/${encodeURIComponent(id)}/pagada-tradicional`, { metodo }));
        cerrar();
        aviso("La mesa quedó pagada.");
        alExito();
      } catch (e) {
        if (e.codigo === "token_invalido") { cerrar(); return falloAccion(e); }
        setTexto(error, e.message);
        error.hidden = false;
      }
    } });
    return [
      h("p", { class: "mesero-cuerpo" }, `Se registran ${pesos(falta)} como cobrados de forma tradicional.`),
      h("p", { class: "m-ayuda" }, "Ese dinero no pasa por CoDi. Confírmalo solo cuando ya lo tengas."),
      grupo, error,
      h("div", { class: "fila-botones" }, confirmar, boton("Cancelar", { variante: "fantasma", onclick: cerrar })),
    ];
  });
}

/** Deshabilita un botón (aria-busy) mientras corre la acción. */
async function ocupado(btn, accion) {
  btn.setAttribute("aria-busy", "true");
  try {
    return await accion();
  } finally {
    btn.removeAttribute("aria-busy");
  }
}

/** CampoMonto / campo de texto del brandbook, con error en línea. */
function campo({ id, etiqueta, prefijo, sufijo, texto = false, ...entrada }) {
  const input = h("input", { class: `m-campo__entrada${texto ? " m-campo__entrada--texto" : ""}`, id, ...entrada });
  const ayuda = h("span", { class: "m-ayuda m-ayuda--error", id: `${id}-error`, hidden: true });
  const el = h("label", { class: "m-campo", for: id },
    h("span", { class: "m-campo__etiqueta" }, etiqueta),
    h("span", { class: "m-campo__caja" },
      prefijo ? h("span", { class: "m-campo__prefijo" }, prefijo) : null, input, sufijo ? h("span", { class: "m-campo__sufijo" }, sufijo) : null),
    ayuda);
  return {
    el, input,
    error(mensaje) {
      ayuda.replaceChildren();
      if (!mensaje) {
        ayuda.hidden = true;
        input.removeAttribute("aria-invalid");
        input.removeAttribute("aria-describedby");
        el.removeAttribute("data-estado");
        return;
      }
      ayuda.append(icono("error"), mensaje);
      pintarIconos(ayuda);
      ayuda.hidden = false;
      input.setAttribute("aria-invalid", "true");
      input.setAttribute("aria-describedby", ayuda.id);
      el.setAttribute("data-estado", "error");
    },
  };
}

/** Aviso (toast): los de error se quedan hasta cerrarlos; los demás se van a los 4 s. */
function aviso(texto, tipo = "exito") {
  const nombreIcono = { exito: "pagado", info: "reloj", atencion: "alerta", error: "error" }[tipo];
  const a = h("div", { class: `m-aviso m-aviso--${tipo}`, role: tipo === "error" ? "alert" : "status" },
    icono(nombreIcono), h("p", { class: "m-aviso__texto" }, texto));
  if (tipo === "error") a.append(h("button", { class: "m-boton m-boton--fantasma", type: "button", onclick: () => a.remove() }, "Cerrar"));
  pintarIconos(a);
  zonaAvisos.append(a);
  if (tipo !== "error") setTimeout(() => a.remove(), 4000);
}

// ---------- API ----------

class ErrorPanel extends Error {
  constructor(status, codigo, mensaje, mesaId) {
    super(mensaje);
    this.status = status;
    this.codigo = codigo;
    this.mesaId = mesaId; // solo con `mesa_duplicada`: la mesa abierta que ya tiene ese nombre
  }
}

async function api(metodo, ruta, cuerpo, conToken = true) {
  const cabeceras = {};
  if (conToken) cabeceras["X-Panel-Token"] = token;
  if (cuerpo !== undefined) cabeceras["Content-Type"] = "application/json";
  let res;
  try {
    res = await fetch(`/api${ruta}`, { method: metodo, headers: cabeceras, body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo) });
  } catch {
    throw new ErrorPanel(0, "sin_conexion", "Sin conexión. Revisa tu internet e intenta otra vez.");
  }
  const datos = await res.json().catch(() => ({}));
  if (res.ok) return datos;
  if (res.status === 403 && datos.codigo === "turno_inactivo") void sincronizarSesion(); // el servidor manda: se vuelve a leer el turno
  if (conToken && res.status === 401) throw new ErrorPanel(401, "token_invalido", "El token no es correcto. Revísalo e intenta otra vez.");
  if (conToken && res.status === 503) throw new ErrorPanel(503, "panel_sin_configurar", "El panel no está configurado en el servidor. Avisa a quien lo administra.");
  throw new ErrorPanel(res.status, datos.codigo ?? "error", datos.error ?? "No se pudo completar. Intenta otra vez.", datos.mesaId);
}

/** Si el token deja de valer, vuelve al acceso; si no, muestra el aviso de error. Devuelve el mensaje. */
function falloAccion(e, prefijo) {
  if (e.codigo === "token_invalido") {
    cerrarSesion("Tu sesión ya no es válida. Escribe el token otra vez.");
    return;
  }
  aviso(prefijo ? `${prefijo} ${e.message}` : e.message, "error");
}

// ---------- tiempo real ----------

let es = null;
let reintento = null;
let reloj = null;
let generacion = 0;
let ultimo = null;
let vista = null;

function detener() {
  generacion++;
  if (es) es.close();
  es = null;
  clearTimeout(reintento);
  clearInterval(reloj);
  ultimo = null;
  vista = null;
}

let enVuelo = false;
let sucio = false;
/** El GET es la verdad: se pide ante cualquier evento y al reconectar. Junta avisos seguidos en una sola lectura. */
async function refrescar() {
  if (!vista) return;
  if (enVuelo) {
    sucio = true;
    return;
  }
  enVuelo = true;
  const gen = generacion;
  try {
    do {
      sucio = false;
      const d = await api("GET", `/mesas/${encodeURIComponent(mesaId)}`, undefined, false);
      if (gen !== generacion) return;
      ultimo = d;
      vista.pintar(d);
      vista.conexion(true);
    } while (sucio);
  } catch (e) {
    if (gen !== generacion) return;
    if (e.status === 404) pantallaNoEncontrada();
    else vista.conexion(false);
  } finally {
    enVuelo = false;
  }
}

function conectarEventos() {
  const gen = generacion;
  es = new EventSource(`/api/mesas/${encodeURIComponent(mesaId)}/eventos`);
  es.addEventListener("open", () => refrescar()); // también al reconectar: se pierden eventos, no el GET
  es.addEventListener("error", () => {
    if (gen !== generacion) return;
    vista?.conexion(false);
    if (es.readyState === EventSource.CLOSED) reintento = setTimeout(() => gen === generacion && conectarEventos(), 3000);
  });
  for (const nombre of EVENTOS) es.addEventListener(nombre, () => refrescar());
}

// ---------- pantallas ----------

function mostrar(...nodos) {
  raiz.replaceChildren(...nodos);
  raiz.focus({ preventScroll: true });
}

function tarjeta(titulo, ...contenido) {
  return h("section", { class: "tarjeta", "aria-labelledby": "titulo-pantalla" },
    h("h1", { class: "mesero-titulo", id: "titulo-pantalla" }, titulo), ...contenido);
}

function cerrarSesion(mensaje) {
  token = "";
  guardado(CLAVE_TOKEN, null);
  almacenLocal(null);
  sesion = { rol: "general", nombre: "", turno: null, desfaseMs: 0 };
  sesionLista = false;
  pantallaAcceso(mensaje);
}

// ---------- turno del mesero (#52) ----------
// El servidor decide: aquí solo se muestra el reloj y se deshabilitan los botones. Si el servidor responde 403 `turno_inactivo`, se vuelve a leer el turno.

let sesion = { rol: "general", nombre: "", turno: null, desfaseMs: 0 };
let sesionLista = false;

/** Valida el token con `GET /api/panel/sesion`: 200 si es bueno; 401 o 503 (o sin conexión) lanzan el error de `api`. Guarda el rol y el turno. */
async function verificarToken() {
  const r = await api("GET", "/panel/sesion");
  sesionLista = true;
  sesion = r.rol === "mesero"
    ? { rol: "mesero", nombre: r.mesero.nombre, turno: r.turno, desfaseMs: r.turno.servidorMs - Date.now() }
    : { rol: "general", nombre: "", turno: null, desfaseMs: 0 };
}

/** Lectura silenciosa del turno (cada minuto, al volver a la app y al vencer). Un acceso revocado devuelve al ingreso. */
async function sincronizarSesion() {
  if (!token || sesion.rol !== "mesero") return;
  try {
    await verificarToken();
    pintarFranjas();
  } catch (e) {
    if (e.codigo === "token_invalido") cerrarSesion("Tu acceso ya no es válido. Pide un link nuevo al encargado.");
  }
}

const franjas = new Set();
let antesActivo = null;

/** Franja con el reloj: horas grandes, minutos como segundo contador y, sin turno, el aviso. `alCambiar(activo)` bloquea o libera los controles. */
function franjaTurno(alCambiar = () => {}) {
  if (sesion.rol !== "mesero") return null;
  const horas = h("span", { class: "turno__num" });
  const minutos = h("span", { class: "turno__num turno__num--min" });
  const reloj = h("div", { class: "turno__reloj", role: "timer" },
    h("span", { class: "turno__cont" }, horas, h("span", { class: "turno__unidad" }, "h")),
    h("span", { class: "turno__cont" }, minutos, h("span", { class: "turno__unidad" }, "min")));
  const fin = h("p", { class: "m-ayuda turno__fin" });
  const aviso = h("p", { class: "turno__aviso", role: "status" });
  const el = h("section", { class: "turno", "aria-label": "Tu turno" }, h("p", { class: "turno__nombre" }, `Turno de ${sesion.nombre}`), reloj, fin, aviso);
  const f = {
    el,
    pintar() {
      const { estado, seg } = estadoTurno(sesion.turno, sesion.desfaseMs, Date.now());
      const activo = estado !== "inactivo";
      el.dataset.estado = estado;
      reloj.hidden = fin.hidden = !activo;
      aviso.hidden = activo;
      if (activo) {
        const c = contadores(seg);
        setTexto(horas, String(c.horas));
        setTexto(minutos, String(c.minutos));
        reloj.setAttribute("aria-label", `Te quedan ${textoRestante(seg)}`);
        setTexto(fin, `Termina a las ${new Date(Date.parse(sesion.turno.fin)).toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit" })}`);
        setTexto(aviso, "");
      } else {
        setTexto(aviso, "Tu turno no está activo, pídelo al encargado.");
      }
      alCambiar(activo);
    },
  };
  franjas.add(f);
  f.pintar();
  return f;
}

function pintarFranjas() {
  for (const f of franjas) if (!f.el.isConnected) franjas.delete(f);
  for (const f of franjas) f.pintar();
  const activo = sesion.rol === "mesero" && estadoTurno(sesion.turno, sesion.desfaseMs, Date.now()).estado !== "inactivo";
  if (antesActivo === true && !activo) void sincronizarSesion(); // el reloj local llegó a cero: confirma con el servidor
  antesActivo = activo;
}
setInterval(pintarFranjas, 1000);
setInterval(sincronizarSesion, 60_000);

const instalarBoton = (texto, onclick) => boton(texto, { variante: "secundario", onclick });

function pantallaAcceso(mensaje) {
  detener();
  const f = campo({ id: "token", etiqueta: "Token del mesero", texto: true, type: "password", autocomplete: "off", spellcheck: "false", required: true });
  const nota = h("p", { class: "m-ayuda" }, "Se guarda solo en esta pestaña y se borra al cerrarla.");
  const error = h("p", { class: "m-ayuda m-ayuda--error", role: "alert", hidden: !mensaje }, mensaje ?? "");
  const entrar = boton("Entrar", { variante: "primario", type: "submit" });
  const form = h("form", { class: "formulario", novalidate: true }, f.el, nota, error, entrar);
  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const valor = f.input.value.trim();
    error.hidden = true;
    f.error(null);
    if (!valor) return f.error("Escribe el token del mesero.");
    if (/[^\x20-\x7e]/.test(valor)) return f.error("El token tiene caracteres que no son válidos.");
    token = valor;
    try {
      await ocupado(entrar, verificarToken);
    } catch (e) {
      token = "";
      f.input.value = "";
      setTexto(error, e.message);
      error.hidden = false;
      f.input.focus();
      return;
    }
    guardado(CLAVE_TOKEN, token);
    iniciar();
  });
  mostrar(tarjeta("Panel del mesero", form, bloqueInstalar(h, instalarBoton)));
  f.input.focus();
}

/** "Mesas recientes": para reabrir una mesa sin tener su enlace. Se llena sola; si falla, ofrece reintentar. */
function listaRecientes() {
  const cuerpo = h("div", { class: "panel__avisos" });
  const el = h("section", { class: "recientes", "aria-labelledby": "titulo-recientes" }, h("h2", { class: "titulo-lista", id: "titulo-recientes" }, "Mesas recientes"), cuerpo);
  async function cargar() {
    cuerpo.replaceChildren(h("p", { class: "mesero-cuerpo", role: "status" }, "Cargando mesas…"));
    try {
      const { mesas } = await api("GET", "/mesas?limite=10");
      if (!el.isConnected) return;
      if (mesas.length === 0) return cuerpo.replaceChildren(h("p", { class: "mesero-cuerpo" }, "Aún no hay mesas. Abre la primera arriba."));
      cuerpo.replaceChildren(...mesas.map((m) => {
        const f = filaMesaReciente(m);
        const insignia = h("span", { class: `m-estado m-estado--${f.clase}` }, icono(f.icono), f.insignia);
        const abrir = boton("Abrir", { variante: "secundario", "aria-label": `Abrir ${f.nombre}`, onclick: () => { mesaId = f.id; iniciar(); } });
        const quitar = boton("Eliminar", { variante: "fantasma", "aria-label": `Eliminar ${f.nombre}`, onclick: () => confirmarEliminar(f.id, f.nombre, cargar) });
        const fila = h("div", { class: "m-alerta reciente" }, h("div", {}, h("p", { class: "m-alerta__titulo" }, f.nombre), h("p", { class: "m-alerta__texto" }, f.detalle)), insignia, abrir, quitar);
        pintarIconos(fila);
        return fila;
      }));
    } catch (e) {
      if (!el.isConnected) return;
      if (e.codigo === "token_invalido") return cerrarSesion("Tu sesión ya no es válida. Escribe el token otra vez.");
      cuerpo.replaceChildren(h("p", { class: "m-ayuda m-ayuda--error", role: "alert" }, "No pudimos cargar las mesas. Revisa tu conexión e intenta otra vez."),
        boton("Reintentar", { variante: "fantasma", onclick: cargar }));
    }
  }
  queueMicrotask(cargar);
  return el;
}

function pantallaAbrir(mensaje) {
  detener();
  const nombre = campo({ id: "nombre-mesa", etiqueta: "Nombre o número de la mesa", texto: true, placeholder: "Mesa 7", maxlength: "60", autocomplete: "off", required: true });
  const esperados = campo({ id: "esperados", etiqueta: "¿Cuántos comensales esperas?", texto: true, inputmode: "numeric", placeholder: "3", maxlength: "2", autocomplete: "off" });
  const ayuda = h("p", { class: "m-ayuda" }, "Opcional. La mesa no se cierra sola hasta que se hayan unido todos.");
  const error = h("p", { class: "m-ayuda m-ayuda--error", role: "alert", hidden: !mensaje }, mensaje ?? "");
  const irExistente = boton("Ir a la mesa que ya está abierta", { variante: "secundario", nombreIcono: "mesa" });
  irExistente.hidden = true;
  const abrir = boton("Abrir mesa", { variante: "primario", type: "submit", nombreIcono: "mesa" });
  const volver = mesaId ? boton("Volver a la mesa", { variante: "fantasma", onclick: () => iniciar() }) : null;
  const salir = boton("Salir", { variante: "fantasma", onclick: () => cerrarSesion() });
  // Con acceso de mesero: las mesas de su turno como atajos, y sin turno vigente todo lo que abre mesas queda deshabilitado (el servidor también responde 403).
  const atajos = sesion.rol === "mesero" && sesion.turno?.activo
    ? h("div", { class: "grupo-chips", role: "group", "aria-label": "Mesas de tu turno" },
      ...sesion.turno.mesas.map((m) => h("button", { class: "m-chip", type: "button", onclick: () => { nombre.input.value = /^\d+$/.test(m) ? `Mesa ${m}` : m; nombre.input.focus(); } }, m)))
    : null;
  const zona = h("fieldset", { class: "zona-turno" }, nombre.el, atajos, esperados.el, ayuda, error, irExistente, h("div", { class: "fila-botones" }, abrir, volver));
  const form = h("form", { class: "formulario", novalidate: true }, zona, h("div", { class: "fila-botones" }, salir));
  const franja = franjaTurno((activo) => { zona.disabled = !activo; });
  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    nombre.error(null);
    esperados.error(null);
    error.hidden = true;
    irExistente.hidden = true;
    const n = nombre.input.value.trim();
    if (!n) return nombre.error("Escribe el nombre o el número de la mesa.");
    let cuantos = null;
    if (esperados.input.value.trim() !== "") {
      cuantos = Number(esperados.input.value.trim());
      if (!/^\d{1,2}$/.test(esperados.input.value.trim()) || cuantos < 1 || cuantos > 30) return esperados.error("Escribe un número del 1 al 30.");
    }
    try {
      const r = await ocupado(abrir, () => api("POST", "/mesas", { nombre: n, ...(cuantos ? { comensalesEsperados: cuantos } : {}) }));
      mesaId = r.mesa.id;
      history.replaceState(null, "", `/panel?mesa=${encodeURIComponent(mesaId)}`);
      await iniciar({ mostrarQR: true });
    } catch (e) {
      if (e.codigo === "token_invalido") return cerrarSesion("Tu sesión ya no es válida. Escribe el token otra vez.");
      setTexto(error, e.codigo === "mesa_duplicada" ? `${e.message} Entra a esa mesa o usa otro nombre.` : e.message);
      error.hidden = false;
      if (e.codigo === "mesa_duplicada" && e.mesaId) {
        irExistente.onclick = async () => {
          mesaId = e.mesaId;
          history.replaceState(null, "", `/panel?mesa=${encodeURIComponent(mesaId)}`);
          await iniciar();
        };
        irExistente.hidden = false;
      }
    }
  });
  mostrar(...(franja ? [franja.el] : []), tarjeta("Abrir una mesa", form, listaRecientes(), bloqueInstalar(h, instalarBoton)));
  if (!zona.disabled) nombre.input.focus();
}

function pantallaNoEncontrada() {
  detener();
  const abrir = boton("Abrir otra mesa", { variante: "primario", nombreIcono: "mesa", onclick: () => { mesaId = ""; history.replaceState(null, "", "/panel"); pantallaAbrir(); } });
  mostrar(h("section", { class: "tarjeta m-pantalla-estado", role: "alert" },
    h("h1", { class: "mesero-titulo" }, "No encontramos esta mesa"),
    h("p", { class: "mesero-cuerpo" }, "Puede que ya no esté abierta. Abre una nueva para seguir."),
    abrir));
}

// ---------- pantalla de la mesa ----------

function crearVista(opciones = {}) {
  // --- barra ---
  const titulo = h("h1", { class: "mesero-titulo", id: "titulo-pantalla" });
  const meta = h("p", { class: "m-mesa__meta" });
  const chipFaltantes = h("span", { class: "m-estado m-estado--grande m-estado--faltante", hidden: true }, icono("alerta"), h("span"));
  const conexion = h("span", { class: "m-estado m-estado--grande m-estado--pendiente", role: "status", hidden: true }, icono("sin-red"), "Reconectando…");
  const btnQR = boton("QR de la mesa", { nombreIcono: "qr", onclick: () => abrirQR() });
  const btnTema = h("button", { class: "m-boton m-boton--secundario m-boton--mesero boton-icono", type: "button", "aria-label": "Cambiar tema", onclick: cambiarTema }, icono(window.MesaTema.actual() === "noche" ? "sol" : "luna"));
  const btnNueva = boton("Nueva mesa", { variante: "fantasma", onclick: () => pantallaAbrir() });
  const btnSalir = boton("Salir", { variante: "fantasma", onclick: () => cerrarSesion() });
  pintarIconos(btnTema);
  const logo = (color) => h("img", { class: `marca-img marca-img--${color}`, src: `/diseno/logo/horizontal-${color}.svg`, alt: "Mesa", width: "116", height: "28" });
  // Marca propia (white label): el servidor pone header.m-marca en la página y pasa al encabezado; sin marca propia queda el logo de Mesa.
  const marcaPropia = document.querySelector("header.m-marca");
  const barra = h("header", { class: "panel__barra" }, h("div", { class: "panel__logo" }, ...(marcaPropia ? [marcaPropia] : [logo("blanco"), logo("negro")])), titulo, meta, chipFaltantes, conexion, btnQR, btnTema, btnNueva, btnSalir);

  function cambiarTema() {
    const t = window.MesaTema.alternar();
    btnTema.replaceChildren(icono(t === "noche" ? "sol" : "luna"));
    pintarIconos(btnTema);
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", getComputedStyle(document.documentElement).getPropertyValue("--fondo").trim());
  }

  // --- progreso (BarraProgreso, variante mesero): "Falta $X" siempre arriba ---
  const falta = h("p", { class: "m-progreso__falta mesero-monto-grande m-monto" });
  const detalle = h("span", { class: "m-nota m-monto" });
  const completo = h("span", { class: "m-estado m-estado--grande m-estado--pagado", hidden: true }, icono("pagado"), "Cubierta al 100%");
  const barraPagado = h("span", { class: "m-progreso__pagado" });
  const barraEspera = h("span", { class: "m-progreso__espera" });
  const pista = h("div", { class: "m-progreso__pista", role: "progressbar", "aria-label": "Pago de la mesa", "aria-valuemin": "0" }, barraPagado, barraEspera);
  const leyPagado = h("span");
  const leyEspera = h("span");
  const leySin = h("span");
  const progreso = h("div", { class: "m-progreso m-progreso--mesero" },
    h("div", { class: "m-progreso__cabeza" }, falta, detalle),
    pista,
    h("ul", { class: "m-progreso__leyenda" },
      h("li", {}, h("span", { class: "m-muestra m-muestra--pagado" }), leyPagado),
      h("li", {}, h("span", { class: "m-muestra m-muestra--espera" }), leyEspera),
      h("li", {}, h("span", { class: "m-muestra m-muestra--falta" }), leySin)),
    completo);
  const bloqueProgreso = h("div", { class: "panel__progreso" }, progreso);

  // --- avisos fijos de la mesa ---
  const cerradaTexto = h("p", { class: "m-alerta__texto" });
  const cerradaTitulo = h("p", { class: "m-alerta__titulo m-monto" });
  const cerradaBanner = h("section", { class: "m-alerta", "data-estado": "resuelto", role: "status", hidden: true },
    icono("pagado"), cerradaTitulo, cerradaTexto);
  // Recibos simbólicos (v1.9): solo con la mesa cerrada. El de la mesa lleva token; los de cada comensal no.
  const zonaRecibos = h("section", { class: "recibos-mesa", "aria-label": "Recibos", hidden: true });
  let clavesRecibos = "";
  async function verRecibo(ruta, tipo, btn) {
    try {
      const datos = await api("GET", ruta);
      abrirRecibo(datos, tipo, () => btn.focus());
    } catch (e) { falloAccion(e); }
  }
  function pintarRecibos(d, cerrada) {
    zonaRecibos.hidden = !cerrada;
    const clave = cerrada ? d.comensales.map((c) => `${c.id}:${c.nombre}`).join("|") : "";
    if (!cerrada || clave === clavesRecibos) return;
    clavesRecibos = clave;
    const id = encodeURIComponent(d.mesa.id);
    const principal = boton("Recibo de la mesa", { variante: "primario", nombreIcono: "copiar", onclick: () => verRecibo(`/mesas/${id}/recibo`, "mesa", principal) });
    zonaRecibos.replaceChildren(principal, h("p", { class: "m-ayuda" }, "Recibo de Mesa. No es un comprobante fiscal."),
      h("div", { class: "fila-botones" }, d.comensales.map((c) => {
        const b = boton(`Recibo de ${c.nombre}`, { variante: "secundario", "aria-label": `Recibo de ${c.nombre}`, onclick: () => verRecibo(`/mesas/${id}/comensales/${encodeURIComponent(c.id)}/recibo`, "comensal", b) });
        return b;
      })));
  }
  const zonaAlertas = h("div", { class: "panel__avisos" });
  const zonaReembolsos = h("div", { class: "panel__avisos" });

  // --- comensales ---
  const listaComensales = h("ul", { class: "m-lista", "aria-label": "Comensales de la mesa" });
  const sinComensales = h("p", { class: "m-ayuda" }, "Todavía no se une nadie. Enséñales el QR de la mesa.");

  // --- cuenta ---
  const listaArticulos = h("div", { class: "cuenta__lista" });
  const sinArticulos = h("p", { class: "m-ayuda" }, "Aún no hay artículos. Agrega lo que pidió la mesa.");
  const sumTotal = h("span", { class: "m-monto" });
  const fila3 = (et, v) => h("div", { class: "cuenta__fila" }, h("span", {}, et), h("span"), v);
  const sumas = h("div", { class: "cuenta__suma" }, fila3("Total", sumTotal));

  // formulario de artículo (agregar o corregir)
  let editando = null;
  const fNombre = campo({ id: "art-nombre", etiqueta: "Artículo", texto: true, maxlength: "80", placeholder: "Tacos", autocomplete: "off" });
  const fMonto = campo({ id: "art-monto", etiqueta: "Monto", prefijo: "$", sufijo: "MXN", inputmode: "decimal", placeholder: "0.00", autocomplete: "off" });
  const tituloForm = h("h3", { class: "cuenta__subtitulo" }, "Agregar artículo");
  const btnGuardar = boton("Agregar artículo", { type: "submit", nombreIcono: "mas" });
  const btnCancelarEdicion = boton("Cancelar", { variante: "fantasma", hidden: true, onclick: () => terminarEdicion() });
  // "Del menú" (#36): agrega el platillo con el precio del menú del restaurante. La captura libre de abajo sigue igual.
  const selMenu = h("select", { class: "m-campo__entrada m-campo__entrada--texto", id: "art-menu", "aria-describedby": "art-menu-nota" }, h("option", { value: "" }, "Elige un platillo…"));
  const campoMenu = h("label", { class: "m-campo", for: "art-menu", hidden: true },
    h("span", { class: "m-campo__etiqueta" }, "Del menú"), h("span", { class: "m-campo__caja" }, selMenu),
    h("span", { class: "m-ayuda", id: "art-menu-nota", hidden: true }, "Solo se pueden cobrar platillos en pesos (CoDi cobra en MXN)."));
  api("GET", "/menu").then((r) => {
    const porId = new Map(r.platillos.map((x) => [x.id, x]));
    for (const x of r.platillos) selMenu.append(h("option", { value: x.id }, `${x.categoria ? `${x.categoria} · ` : ""}${x.nombre} · ${pesos(x.precioCentavos)}`));
    campoMenu.hidden = r.platillos.length === 0 && !r.omitidos; // `omitidos`: platillos activos en otra moneda, que no se pueden cobrar
    campoMenu.lastChild.hidden = !r.omitidos;
    selMenu.addEventListener("change", async () => {
      const x = porId.get(selMenu.value);
      if (!x) return;
      try {
        await ocupado(selMenu, () => api("POST", `/mesas/${encodeURIComponent(mesaId)}/articulos`, { menuId: x.id }));
        aviso(`Agregaste ${x.nombre} · ${pesos(x.precioCentavos)}.`);
        refrescar();
      } catch (e) {
        falloAccion(e, "No se agregó.");
      }
      selMenu.value = "";
    });
  }).catch(() => {}); // sin menú o sin red, el panel sigue con la captura libre
  const formArticulo = h("form", { class: "formulario", novalidate: true }, tituloForm, campoMenu, fNombre.el, fMonto.el, h("div", { class: "fila-botones" }, btnGuardar, btnCancelarEdicion));

  function terminarEdicion() {
    editando = null;
    fNombre.input.value = "";
    fMonto.input.value = "";
    fNombre.error(null);
    fMonto.error(null);
    setTexto(tituloForm, "Agregar artículo");
    setTexto(btnGuardar.lastChild, "Agregar artículo");
    btnCancelarEdicion.hidden = true;
  }
  function empezarEdicion(art) {
    editando = art.id;
    fNombre.input.value = art.nombre;
    fMonto.input.value = (art.montoCentavos / 100).toFixed(2);
    setTexto(tituloForm, `Corregir ${art.nombre}`);
    setTexto(btnGuardar.lastChild, "Guardar cambios");
    btnCancelarEdicion.hidden = false;
    fNombre.input.focus();
  }

  formArticulo.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    fNombre.error(null);
    fMonto.error(null);
    const nombre = fNombre.input.value.trim();
    const centavos = pesosACentavos(fMonto.input.value);
    if (!nombre) return fNombre.error("Escribe el nombre del artículo.");
    if (centavos === null) return fMonto.error("Escribe un monto válido, por ejemplo 25.50.");
    try {
      await ocupado(btnGuardar, async () => {
        if (editando) await api("PATCH", `/mesas/${encodeURIComponent(mesaId)}/articulos/${encodeURIComponent(editando)}`, { nombre, montoCentavos: centavos });
        else await api("POST", `/mesas/${encodeURIComponent(mesaId)}/articulos`, { nombre, montoCentavos: centavos });
      });
      aviso(editando ? `${nombre} quedó en ${pesos(centavos)}.` : `Agregaste ${nombre} · ${pesos(centavos)}.`);
      terminarEdicion();
      fNombre.input.focus();
      refrescar();
    } catch (e) {
      falloAccion(e, "No se guardó.");
    }
  });

  async function borrar(art, btn) {
    try {
      await ocupado(btn, () => api("DELETE", `/mesas/${encodeURIComponent(mesaId)}/articulos/${encodeURIComponent(art.id)}`));
      if (editando === art.id) terminarEdicion();
      aviso(`Borraste ${art.nombre}.`);
      refrescar();
    } catch (e) {
      falloAccion(e, "No se borró.");
    }
  }

  // cierre
  const ayudaCierre = h("p", { class: "m-ayuda", id: "ayuda-cierre" });
  const btnCerrar = boton("Cerrar mesa", { variante: "primario", "aria-describedby": "ayuda-cierre", onclick: async () => {
    try {
      await ocupado(btnCerrar, () => api("POST", `/mesas/${encodeURIComponent(mesaId)}/cerrar`));
      refrescar();
    } catch (e) {
      falloAccion(e, "No se cerró la mesa.");
    }
  } });
  btnCerrar.classList.add("ancho-total");
  const ayudaPagada = h("p", { class: "m-ayuda", id: "ayuda-pagada" }, "Si ya cobraste lo que falta en efectivo o con tarjeta, regístralo aquí.");
  const btnPagada = boton("Marcar mesa como pagada", { variante: "secundario", "aria-describedby": "ayuda-pagada", onclick: () => {
    if (ultimo) confirmarPagada(mesaId, resumen(ultimo).falta, () => refrescar());
  } });
  btnPagada.classList.add("ancho-total");
  const btnEliminar = boton("Eliminar mesa", { variante: "fantasma", onclick: () => confirmarEliminar(mesaId, ultimo?.mesa.nombre ?? "esta mesa", () => { mesaId = ""; history.replaceState(null, "", "/panel"); pantallaAbrir(); }) });
  btnEliminar.classList.add("ancho-total");

  const cuenta = h("section", { class: "cuenta", "aria-labelledby": "titulo-cuenta" },
    h("h2", { id: "titulo-cuenta" }, "La cuenta"), listaArticulos, sinArticulos, sumas, formArticulo, ayudaCierre, btnCerrar, ayudaPagada, btnPagada, btnEliminar);

  const cuerpo = h("div", { class: "panel__cuerpo" },
    h("div", { class: "panel__col" }, bloqueProgreso, cerradaBanner, zonaRecibos, zonaAlertas, zonaReembolsos,
      h("h2", { class: "titulo-lista" }, "Comensales"), listaComensales, sinComensales),
    h("div", { class: "panel__col" }, cuenta));

  // Con acceso de mesero, sin turno vigente todos los controles de la mesa quedan deshabilitados (fieldset); el servidor igual responde 403.
  const zonaTurno = h("fieldset", { class: "zona-turno" }, cuerpo);
  const franja = franjaTurno((activo) => { zonaTurno.disabled = !activo; });

  // --- QR de la mesa ---
  const qrCaja = h("div", { class: "m-qr" });
  const enlace = h("a", { class: "enlace-mesa", href: "#", target: "_blank", rel: "noopener" });
  const dialogo = h("dialog", { class: "dialogo-qr", "aria-labelledby": "titulo-qr" },
    h("h2", { class: "mesero-titulo", id: "titulo-qr" }, "QR de la mesa"),
    h("p", { class: "mesero-cuerpo" }, "Que cada comensal lo escanee con la cámara de su celular para unirse."),
    qrCaja, enlace,
    h("div", { class: "fila-botones" },
      boton("Copiar enlace", { nombreIcono: "copiar", onclick: async () => {
        try {
          await navigator.clipboard.writeText(enlace.href);
          aviso("Enlace copiado.");
        } catch {
          aviso("No se pudo copiar. Selecciona el enlace y cópialo a mano.", "atencion");
        }
      } }),
      boton("Cerrar", { variante: "primario", nombreIcono: "cerrar", onclick: () => dialogo.close() })));
  dialogo.addEventListener("click", (ev) => { if (ev.target === dialogo) dialogo.close(); });

  function abrirQR() {
    const url = `${location.origin}/m/${encodeURIComponent(mesaId)}`;
    const qr = window.qrcode(0, "M");
    qr.addData(url);
    qr.make();
    const svg = document.importNode(new DOMParser().parseFromString(qr.createSvgTag({ cellSize: 4, margin: 0, scalable: true }), "image/svg+xml").documentElement, true);
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", `Código QR para unirse a ${ultimo?.mesa.nombre ?? "la mesa"}`);
    qrCaja.replaceChildren(svg);
    setTexto(enlace, url);
    enlace.href = url;
    if (!dialogo.open) dialogo.showModal();
  }

  // --- filas y alertas con identidad: se actualizan, no se rehacen ---
  const filas = new Map();
  const alertas = new Map();
  const reembolsosEl = new Map();
  const alertasPagoEl = new Map();
  const articulos = new Map();

  function crearFila(c) {
    const avatar = h("span", { class: "m-avatar" });
    const nombre = h("p", { class: "m-fila__nombre" });
    const det = h("p", { class: "m-fila__detalle" });
    const ico = icono("persona");
    const texto = h("span");
    const chip = h("span", { class: "m-estado m-estado--grande" }, ico, texto);
    const monto = h("span", { class: "m-fila__monto m-monto" });
    const li = h("li", { class: "m-fila" }, avatar, h("div", {}, nombre, det), chip, monto);
    pintarIconos(li);
    return { li, avatar, nombre, det, ico, texto, chip, monto, icono: "persona" };
  }
  function pintarFila(f, c, e) {
    setTexto(f.avatar, Mesa.iniciales(c.nombre));
    f.avatar.setAttribute("data-color", String(Mesa.colorAvatar(c.orden)));
    setTexto(f.nombre, c.nombre);
    setTexto(f.det, [e.platillos, e.detalle].filter(Boolean).join(" · "));
    if (e.estado) f.li.setAttribute("data-estado", e.estado);
    else f.li.removeAttribute("data-estado");
    const clase = `m-estado m-estado--grande m-estado--${e.clase}`;
    if (f.chip.className !== clase) f.chip.className = clase;
    if (f.icono !== e.icono) {
      f.ico.replaceChildren();
      f.ico.setAttribute("data-icono", e.icono);
      pintarIconos(f.chip);
      f.icono = e.icono;
    }
    setTexto(f.texto, e.texto);
    setTexto(f.monto, e.montoCentavos === null ? "—" : pesos(e.montoCentavos));
  }

  function crearAlerta(a) {
    const titulo = h("p", { class: "m-alerta__titulo m-monto" });
    const texto = h("p", { class: "m-alerta__texto" });
    const acciones = h("div", { class: "m-alerta__acciones" });
    const el = h("section", { class: "m-alerta", role: "alert" }, icono("alerta"), titulo, texto, acciones);
    pintarIconos(el);
    const obj = { el, titulo, texto, acciones, a, metodo: null, modo: "inicio", resuelta: false, errorTexto: null };
    obj.dibujar = () => dibujarAcciones(obj);
    dibujarAcciones(obj);
    return obj;
  }
  function dibujarAcciones(o) {
    const { a } = o;
    o.acciones.replaceChildren();
    if (o.resuelta) return;
    if (o.modo === "inicio") {
      o.acciones.append(boton("Cobrar de forma tradicional", { nombreIcono: "efectivo", onclick: () => { o.modo = "confirmar"; o.errorTexto = null; o.metodo = null; dibujarAcciones(o); o.acciones.querySelector('[role="radio"]')?.focus(); } }));
    } else {
      const grupo = h("div", { role: "radiogroup", "aria-label": "Cómo cobraste", class: "grupo-chips" });
      const opciones = [["efectivo", "Efectivo", "efectivo"], ["tarjeta", "Tarjeta", "tarjeta"]];
      const botones = opciones.map(([valor, texto, ic], i) => {
        const b = h("button", { class: "m-chip", type: "button", role: "radio", "aria-checked": String(o.metodo === valor), tabindex: o.metodo === valor || (!o.metodo && i === 0) ? "0" : "-1" },
          h("span", { class: "m-chip__marca", "data-icono": "check" }), icono(ic), texto);
        b.addEventListener("click", () => elegir(valor, true));
        b.addEventListener("keydown", (ev) => {
          const paso = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[ev.key];
          if (!paso) return;
          ev.preventDefault();
          elegir(opciones[(i + paso + opciones.length) % opciones.length][0], true);
        });
        return b;
      });
      const confirmar = boton(`Ya cobré ${pesos(a.montoCentavos)}`, { variante: "primario", disabled: !o.metodo, onclick: async () => {
        try {
          await ocupado(confirmar, () => api("POST", `/mesas/${encodeURIComponent(mesaId)}/cobros/${encodeURIComponent(a.cobroId)}/tradicional`, { metodo: o.metodo }));
          o.resuelta = true;
          o.el.setAttribute("data-estado", "resuelto");
          o.el.setAttribute("role", "status");
          o.el.firstElementChild.replaceChildren();
          o.el.firstElementChild.setAttribute("data-icono", "pagado");
          pintarIconos(o.el);
          setTexto(o.titulo, `Faltante cobrado ${o.metodo === "efectivo" ? "en efectivo" : "con tarjeta"} · ${pesos(a.montoCentavos)}`);
          setTexto(o.texto, `${a.nombre} ya quedó al corriente.`);
          dibujarAcciones(o);
          setTimeout(() => { o.el.remove(); alertas.delete(a.cobroId); }, 6000);
          refrescar();
        } catch (e) {
          if (e.codigo === "token_invalido") return falloAccion(e);
          o.errorTexto = e.codigo === "sin_conexion" || e.status === 0 || e.status >= 500
            ? "No se registró el cobro. Revisa tu conexión e intenta otra vez. La mesa sigue abierta."
            : e.message;
          o.el.setAttribute("data-estado", "error");
          dibujarAcciones(o);
        }
      } });
      if (o.errorTexto) confirmar.lastChild.textContent = "Reintentar";
      o.acciones.append(
        grupo, 
        ...(o.errorTexto ? [h("p", { class: "m-alerta__texto", role: "alert" }, o.errorTexto)] : []),
        h("p", { class: "m-ayuda" }, "Confírmalo solo cuando ya tengas el dinero."),
        confirmar,
        boton("Cancelar", { variante: "fantasma", onclick: () => { o.modo = "inicio"; o.errorTexto = null; o.el.removeAttribute("data-estado"); dibujarAcciones(o); } }));
      grupo.append(...botones);
      pintarIconos(grupo);
      function elegir(valor, enfocar) {
        o.metodo = valor;
        dibujarAcciones(o);
        if (enfocar) o.acciones.querySelector('[aria-checked="true"]')?.focus();
      }
    }
  }
  function pintarAlerta(o, a) {
    o.a = a;
    setTexto(o.titulo, `Faltante: ${a.nombre} · ${pesos(a.montoCentavos)}`);
    if (!o.resuelta) setTexto(o.texto, a.texto);
  }

  function pintarArticulo(art, d, cerrada) {
    let o = articulos.get(art.id);
    if (!o) {
      const nombre = h("span");
      const quien = h("span", { class: "m-avatares" });
      const monto = h("span", { class: "m-monto" });
      const bEditar = boton("Corregir");
      const bBorrar = boton("Borrar", { nombreIcono: "cancelado" });
      const acciones = h("div", { class: "cuenta__acciones" }, bEditar, bBorrar);
      const el = h("div", { class: "cuenta__articulo" }, h("div", { class: "cuenta__fila" }, nombre, quien, monto), acciones);
      o = { el, nombre, quien, monto, acciones, bEditar, bBorrar, art, firma: "" };
      bEditar.addEventListener("click", () => empezarEdicion(o.art));
      bBorrar.addEventListener("click", () => borrar(o.art, bBorrar));
      articulos.set(art.id, o);
    }
    o.art = art;
    setTexto(o.nombre, art.nombre);
    setTexto(o.monto, pesos(art.montoCentavos));
    const duenos = d.reclamos.filter((r) => r.articuloId === art.id).map((r) => d.comensales.find((c) => c.id === r.comensalId)).filter(Boolean);
    const firma = art.paraTodaLaMesa ? "mesa" : duenos.map((c) => `${c.id}:${c.nombre}`).join("|");
    if (firma !== o.firma) {
      o.firma = firma;
      if (art.paraTodaLaMesa) o.quien.replaceChildren(h("span", { class: "m-nota" }, "Para toda la mesa"));
      else if (!duenos.length) o.quien.replaceChildren(h("span", { class: "m-nota" }, "Sin reclamar"));
      else o.quien.replaceChildren(...duenos.map((c) => h("span", { class: "m-avatar m-avatar--chico", "data-color": String(Mesa.colorAvatar(c.orden)), title: c.nombre }, Mesa.iniciales(c.nombre))));
    }
    o.acciones.hidden = cerrada;
    return o.el;
  }

  /** Sincroniza hijos de `contenedor` con `elementos` en orden, sin tocar los que ya están bien puestos. */
  function sincronizar(contenedor, elementos) {
    const actuales = [...contenedor.children];
    if (actuales.length === elementos.length && actuales.every((n, i) => n === elementos[i])) return;
    elementos.forEach((el, i) => { if (contenedor.children[i] !== el) contenedor.insertBefore(el, contenedor.children[i] ?? null); });
    [...contenedor.children].slice(elementos.length).forEach((n) => n.remove());
  }

  let previo = null;
  function pintar(d) {
    const ahora = Date.now();
    const r = resumen(d);
    const dichos = anuncios(previo, d, ahora);
    previo = instantanea(d, ahora);
    if (dichos.length) regionAnuncios.textContent = dichos.join(" ");

    // barra
    setTexto(titulo, d.mesa.nombre);
    const esperados = d.mesa.comensalesEsperados;
    setTexto(meta, `${d.comensales.length}${esperados ? ` de ${esperados}` : ""} ${d.comensales.length === 1 ? "comensal" : "comensales"} · abierta ${hora(d.mesa.creadaEn)}`);
    document.title = `${d.mesa.nombre} · Panel del mesero`;
    const nFaltantes = d.faltantes.filter((x) => x.cobertura === null).length;
    chipFaltantes.hidden = nFaltantes === 0;
    setTexto(chipFaltantes.lastChild, `${nFaltantes} ${nFaltantes === 1 ? "faltante" : "faltantes"}`);

    // progreso
    setTexto(falta, `Falta ${pesos(r.falta)}`);
    setTexto(detalle, `Pagado ${pesos(r.pagado)} de ${pesos(r.total)} MXN · ${r.pct}%`);
    if (r.completo) progreso.setAttribute("data-estado", "completo");
    else progreso.removeAttribute("data-estado");
    completo.hidden = !r.completo;
    barraPagado.style.width = `${r.anchoPagado}%`;
    barraEspera.style.width = `${r.anchoEspera}%`;
    pista.setAttribute("aria-valuemax", String(r.total));
    pista.setAttribute("aria-valuenow", String(r.pagado));
    pista.setAttribute("aria-valuetext", `Pagado ${pesos(r.pagado)} de ${pesos(r.total)}. Falta ${pesos(r.falta)}.`);
    setTexto(leyPagado, `Pagado ${pesos(r.pagado)}`);
    setTexto(leyEspera, `En espera ${pesos(r.espera)}`);
    setTexto(leySin, `Sin cobro ${pesos(r.sinCobro)}`);

    // mesa cerrada
    cerradaBanner.hidden = !r.cerrada;
    if (r.cerrada) setTexto(cerradaTexto, r.falta === 0 ? "¡Todo pagado! La cuenta quedó cubierta al 100%." : "La mesa ya está cerrada.");
    if (r.cerrada) setTexto(cerradaTitulo, `Mesa cerrada · ${pesos(r.pagado)} pagados${d.mesa.cerradaEn ? ` · ${hora(d.mesa.cerradaEn)}` : ""}`);

    pintarRecibos(d, r.cerrada);

    // comensales (orden de llegada, estable)
    const vivos = new Set();
    const elementosFilas = d.comensales.map((c) => {
      vivos.add(c.id);
      let f = filas.get(c.id);
      if (!f) filas.set(c.id, (f = crearFila(c)));
      pintarFila(f, c, estadoFila(d, c, ahora));
      return f.li;
    });
    for (const id of [...filas.keys()]) if (!vivos.has(id)) filas.delete(id);
    sincronizar(listaComensales, elementosFilas);
    sinComensales.hidden = d.comensales.length > 0;

    // faltantes
    const lista = alertasFaltante(d, ahora);
    const idsAlertas = new Set(lista.map((a) => a.cobroId));
    for (const a of lista) {
      let o = alertas.get(a.cobroId);
      if (!o) {
        o = crearAlerta(a);
        alertas.set(a.cobroId, o);
        zonaAlertas.append(o.el);
      }
      pintarAlerta(o, a);
    }
    for (const [id, o] of [...alertas]) if (!idsAlertas.has(id) && !o.resuelta) { o.el.remove(); alertas.delete(id); }

    // pagos tardíos
    const rem = reembolsos(d);
    for (const x of rem) {
      let el = reembolsosEl.get(x.cobroId);
      if (!el) {
        const t = h("p", { class: "m-alerta__titulo m-monto" });
        const p = h("p", { class: "m-alerta__texto" }, "Pagó después de que venció su cobro y ese dinero ya no cuenta para la mesa. Hay que devolvérselo.");
        const marcar = boton("Marcar reembolsado", { variante: "secundario", nombreIcono: "pagado" });
        marcar.addEventListener("click", async () => {
          try {
            await ocupado(marcar, () => api("POST", `/mesas/${encodeURIComponent(mesaId)}/cobros/${encodeURIComponent(x.cobroId)}/reembolsado`));
            aviso("Reembolso marcado como devuelto.");
            refrescar();
          } catch (e) {
            falloAccion(e, "No se pudo marcar el reembolso.");
          }
        });
        el = { t, el: h("section", { class: "m-alerta", "data-estado": "error", role: "alert" }, icono("alerta"), t, p, marcar) };
        pintarIconos(el.el);
        reembolsosEl.set(x.cobroId, el);
        zonaReembolsos.append(el.el);
      }
      setTexto(el.t, `Reembolso pendiente: ${x.nombre} · ${pesos(x.montoCentavos)}`);
    }
    const idsRem = new Set(rem.map((x) => x.cobroId));
    for (const [id, o] of [...reembolsosEl]) if (!idsRem.has(id)) { o.el.remove(); reembolsosEl.delete(id); }

    // pagos duplicados o de monto distinto
    const pend = alertasPago(d);
    for (const x of pend) {
      let el = alertasPagoEl.get(x.eventoId);
      const dup = x.tipo === "duplicado";
      if (!el) {
        const t = h("p", { class: "m-alerta__titulo m-monto" });
        const p = h("p", { class: "m-alerta__texto" }, dup
          ? "Pagó otra vez el mismo cobro. Ese dinero no cuenta para la mesa. Hay que devolvérselo."
          : "Pagó un monto distinto al de su cobro y el cobro sigue pendiente. Decide qué hacer con ese dinero.");
        const marcar = boton(dup ? "Marcar reembolsado" : "Marcar resuelto", { variante: "secundario", nombreIcono: "pagado" });
        marcar.addEventListener("click", async () => {
          try {
            await ocupado(marcar, () => api("POST", `/mesas/${encodeURIComponent(mesaId)}/alertas/${encodeURIComponent(x.eventoId)}/resuelta`));
            aviso(dup ? "Reembolso marcado como devuelto." : "Alerta marcada como resuelta.");
            refrescar();
          } catch (e) {
            falloAccion(e, "No se pudo marcar la alerta.");
          }
        });
        el = { t, el: h("section", { class: "m-alerta", "data-estado": "error", role: "alert" }, icono("alerta"), t, p, marcar) };
        pintarIconos(el.el);
        alertasPagoEl.set(x.eventoId, el);
        zonaReembolsos.append(el.el);
      }
      setTexto(el.t, dup ? `Pago duplicado: ${x.nombre} · ${pesos(x.montoCentavos)}` : `Monto distinto: ${x.nombre} pagó ${pesos(x.montoCentavos)} y su cobro es de ${pesos(x.esperadoCentavos)}`);
    }
    const idsPend = new Set(pend.map((x) => x.eventoId));
    for (const [id, o] of [...alertasPagoEl]) if (!idsPend.has(id)) { o.el.remove(); alertasPagoEl.delete(id); }

    // cuenta
    const vistosArt = d.articulos.map((a) => pintarArticulo(a, d, r.cerrada));
    for (const id of [...articulos.keys()]) if (!d.articulos.some((a) => a.id === id)) articulos.delete(id);
    sincronizar(listaArticulos, vistosArt);
    sinArticulos.hidden = d.articulos.length > 0;
    // La suma de los artículos: `cuenta.totalCentavos` vale 0 mientras no hay comensales.
    setTexto(sumTotal, pesos(d.articulos.reduce((t, a) => t + a.montoCentavos, 0)));
    formArticulo.hidden = r.cerrada;
    btnCerrar.disabled = !r.puedeCerrar;
    btnPagada.hidden = ayudaPagada.hidden = r.cerrada;
    btnPagada.disabled = r.falta <= 0 || d.comensales.length === 0;
    setTexto(btnCerrar.lastChild, r.cerrada ? "Mesa cerrada" : "Cerrar mesa");
    setTexto(ayudaCierre, r.cerrada ? "La cuenta quedó pagada." : r.completo ? "¡Todo pagado! Ya puedes cerrar la mesa." : `Se cierra al llegar al 100%. Falta ${pesos(r.falta)}.`);
  }

  return {
    nodos: [barra, ...(franja ? [franja.el] : []), zonaTurno, dialogo],
    pintar,
    abrirQR,
    conexion(ok) { conexion.hidden = ok; },
    titulo,
  };
}

// ---------- arranque ----------

async function iniciar({ mostrarQR = false } = {}) {
  detener();
  if (!token) return pantallaAcceso();
  if (!sesionLista) {
    try {
      await verificarToken();
    } catch (e) {
      if (e.codigo === "token_invalido") return cerrarSesion("Tu acceso ya no es válido. Escribe el token otra vez o pide un link nuevo.");
      // Sin red o servidor sin configurar: se sigue; cada acción vuelve a avisar.
    }
  }
  if (!mesaId) return pantallaAbrir();
  history.replaceState(null, "", `/panel?mesa=${encodeURIComponent(mesaId)}`);
  const v = crearVista();
  vista = v;
  mostrar(...v.nodos);
  pintarIconos(raiz);
  const gen = generacion;
  try {
    const d = await api("GET", `/mesas/${encodeURIComponent(mesaId)}`, undefined, false);
    if (gen !== generacion) return;
    ultimo = d;
    v.pintar(d);
  } catch (e) {
    if (gen !== generacion) return;
    if (e.status === 404) return pantallaNoEncontrada();
    mostrar(h("section", { class: "tarjeta", role: "alert" },
      h("h1", { class: "mesero-titulo" }, "Sin conexión"),
      h("p", { class: "mesero-cuerpo" }, "Revisa tu internet. La mesa sigue abierta."),
      boton("Reintentar", { variante: "primario", onclick: () => iniciar() })));
    return;
  }
  conectarEventos();
  // Cuenta regresiva viva; si algo ya venció pedimos la lectura al servidor (él marca el vencimiento).
  let ultimoVencido = 0;
  reloj = setInterval(() => {
    if (!ultimo || gen !== generacion) return;
    v.pintar(ultimo);
    const venció = ultimo.cobros.some((c) => c.estado === "pendiente" && Date.parse(c.expiraEn) <= Date.now());
    if (venció && Date.now() - ultimoVencido > 5000) {
      ultimoVencido = Date.now();
      refrescar();
    }
  }, 1000);
  if (mostrarQR) v.abrirQR();
}

document.addEventListener("visibilitychange", () => { if (!document.hidden) refrescar(); });
document.addEventListener("visibilitychange", () => { if (!document.hidden) void sincronizarSesion(); });
registrarServiceWorker();
iniciar();
