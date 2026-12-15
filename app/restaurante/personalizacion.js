// Menú "Personalización" del panel del restaurante: presets, nombre, logo, paleta, tipografía, forma y fondo de los widgets,
// con vista previa en vivo de la pantalla de pago. Contrato: src/marca/personalizacion.ts y marca/README.md.
// Todo lo que viene del servidor entra al DOM con textContent o atributos, nunca con HTML armado a mano.
// Nada se guarda hasta "Guardar y publicar"; la vista previa usa un borrador que el servidor valida sin guardar.
import { derivados, fusionar, normalizarHex } from "./personalizacion-color.js";
import { errorTextoMarca } from "../compartido/nombres.js";
import { bloquearAngulares } from "./campo-marca.js";

const MAX_LOGO = 200 * 1024;
const HEX = /^#[0-9a-f]{6}$/i;
const ES_FAMILIA = /^[\p{L}\p{N} -]{1,60}$/u;

const NOMBRE_TOKEN = {
  "fondo": "el fondo", "superficie": "la superficie", "tinta": "la tinta", "tinta-suave": "el texto secundario", "primario": "el color principal",
  "sobre-primario": "el texto sobre el color principal", "sobre-acento": "el texto sobre los acentos", "rosa": "el acento rosa", "mango": "el acento mango",
  "alberca": "el acento alberca", "limon": "el acento limón", "primario-suave": "el color principal suave", "superficie-hundida": "la superficie hundida", "primario-presionado": "el color principal presionado",
  "pendiente": "pendiente", "pagado": "pagado", "faltante": "faltante", "cancelado": "cancelado", "error": "error",
  "pendiente-fondo": "su fondo", "pagado-fondo": "su fondo", "faltante-fondo": "su fondo", "cancelado-fondo": "su fondo", "error-fondo": "su fondo",
};
/** Colores que se editan: [token, etiqueta, pares texto/fondo que se revisan junto a él]. */
const TOKENS = [
  ["fondo", "Fondo de la pantalla", []],
  ["superficie", "Superficie de tarjetas, botones y campos", []],
  ["tinta", "Tinta (texto principal)", [["tinta", "fondo"], ["tinta", "superficie"]]],
  ["tinta-suave", "Texto secundario", [["tinta-suave", "fondo"], ["tinta-suave", "superficie"]]],
  ["primario", "Color principal", [["primario", "fondo"], ["primario", "superficie"]]],
  ["sobre-primario", "Texto sobre el color principal", [["sobre-primario", "primario"]]],
  ["rosa", "Acento rosa", [["sobre-acento", "rosa"]]],
  ["mango", "Acento mango", [["sobre-acento", "mango"]]],
  ["alberca", "Acento alberca", [["sobre-acento", "alberca"]]],
  ["limon", "Acento limón", [["sobre-acento", "limon"]]],
  ["sobre-acento", "Texto sobre los acentos", []],
];
const FORMAS = { recta: ["Rectangulares", "Esquinas rectas", 0], suave: ["Suaves", "Esquinas apenas redondeadas", 8], redondeada: ["Redondeados", "Como Mesa", 16], amplia: ["Muy redondeados", "Esquinas amplias", 28] };
const FONDOS = {
  solido: ["Sólidos", "Superficies opacas, como Mesa."],
  translucido: ["Translúcidos", "Se asoma el fondo de la pantalla."],
  cristal: ["Desenfoque (liquid glass)", "Vidrio esmerilado con brillo suave. Si el navegador no lo soporta, se ve translúcido; con transparencia reducida, sólido."],
  contorno: ["Sin fondo", "Solo el contorno."],
};

const clon = (o) => JSON.parse(JSON.stringify(o));
const canon = (o) => JSON.stringify(o, (_k, v) => (v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v));
const razonTexto = (r) => `${(Math.floor(r * 10) / 10).toFixed(1)}:1`;

async function aBase64(buf) {
  const u = new Uint8Array(buf);
  let s = "";
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return btoa(s);
}

/**
 * ctx: { h, boton, campo, api, aviso, falla, ocupado, icono, Mesa, alPublicar }, las mismas piezas del panel del restaurante.
 * Devuelve la sección ya armada; el estado vive en esta función.
 */
export async function vistaPersonalizacion(ctx) {
  const { h, boton, campo, api, aviso, falla, ocupado, icono, Mesa } = ctx;
  let est = await api("GET", "/restaurante/marca");
  let borr, logoBorr, guardadoCanon;
  let tema = "dia";
  let prev = null;
  let encabezadoPrevia = null;
  let seq = 0, reloj = null, deshacerArmado = false;

  const iniciar = () => { borr = clon(est.config); borr.colores ??= { dia: {}, noche: {} }; borr.colores.dia ??= {}; borr.colores.noche ??= {}; logoBorr = "conservar"; guardadoCanon = canon(borr); };
  iniciar();

  const completa = (t, b = borr) => fusionar(est.base[t], b.colores[t]);
  const sucio = () => canon(borr) !== guardadoCanon || logoBorr !== "conservar";
  const logoUrl = () => (logoBorr === "conservar" ? est.logo?.url ?? null : logoBorr ? `data:${logoBorr.tipo === "svg" ? "image/svg+xml" : "image/png"};base64,${logoBorr.datos}` : null);
  const carga = (conLogo) => ({ ...borr, logo: !conLogo || logoBorr === "conservar" ? undefined : logoBorr === null ? null : { datos: logoBorr.datos } });
  const presetActual = () => est.presets.find((p) => p.id === borr.preset) ?? null;
  const colorSeguro = (el, prop, valor) => { if (HEX.test(valor)) el.style.setProperty(prop, valor); };

  // ---------- vista previa ----------
  const marco = h("iframe", { class: "pers__marco", src: "/restaurante/vista-previa", title: "Vista previa de la pantalla de pago del comensal, con datos de ejemplo", width: "390", height: "844", loading: "eager" });
  const telefono = h("div", { class: "pers__telefono" }, marco);
  const caja = h("div", { class: "pers__caja" }, telefono);
  function ajustar() {
    const ancho = caja.parentElement?.clientWidth || 410;
    const angosto = window.matchMedia("(max-width: 899px)").matches;
    // En escritorio el celular entero cabe en la altura de la ventana: se resta la barra fija y el encabezado de la vista previa.
    const barra = parseFloat(getComputedStyle(document.getElementById("raiz")).getPropertyValue("--rest-barra")) || 0;
    const alto = angosto ? Infinity : (window.innerHeight - barra - (encabezadoPrevia?.offsetHeight ?? 0) - 48) / 868;
    const escala = Math.max(0.3, Math.min(angosto ? 0.62 : 1, ancho / 414, alto));
    telefono.style.transform = `scale(${escala})`;
    caja.style.width = `${Math.round(414 * escala)}px`;
    caja.style.height = `${Math.round(868 * escala)}px`;
  }
  function enviarAlMarco() {
    if (!prev || !marco.contentWindow) return;
    marco.contentWindow.postMessage({ tipo: "mesa-vista-previa", css: prev.css, tema, nombre: prev.nombre, sucursal: prev.sucursal, logo: logoUrl(), pie: prev.mostrarPie }, location.origin);
  }
  const alMensaje = (ev) => { if (ev.origin === location.origin && ev.source === marco.contentWindow && ev.data?.tipo === "mesa-vista-previa-lista") enviarAlMarco(); };
  window.addEventListener("message", alMensaje);
  const alRedimensionar = () => (caja.isConnected ? ajustar() : window.removeEventListener("resize", alRedimensionar));
  window.addEventListener("resize", alRedimensionar);
  marco.addEventListener("load", enviarAlMarco);

  const errorBorrador = h("p", { class: "m-ayuda m-ayuda--error", role: "alert", hidden: true });
  function pedirPrevia() {
    clearTimeout(reloj);
    // Con un nombre o sucursal inválido el campo ya lo dice; no se pide la vista previa para no repetir el error del servidor ("nombre: …").
    if (validarTextos()) { seq++; errorBorrador.hidden = true; return; }
    reloj = setTimeout(async () => {
      const n = ++seq;
      try {
        const r = await api("POST", "/restaurante/marca/vista-previa", carga(false));
        if (n !== seq) return;
        prev = r;
        errorBorrador.hidden = true;
        pintarContrastes();
        enviarAlMarco();
      } catch (e) {
        if (n !== seq) return;
        if (e.codigo === "token_invalido") return falla(e);
        errorBorrador.textContent = e.message;
        errorBorrador.hidden = false;
      }
    }, 150);
  }

  // ---------- presets ----------
  const botonesPreset = new Map();
  const tarjetasPreset = h("div", { class: "pers__opciones", role: "group", "aria-label": "Temas" }, est.presets.map((p) => {
    const muestras = h("span", { class: "pers__muestras", "aria-hidden": "true" }, ["fondo", "superficie", "primario", "tinta"].map((t) => h("i", { "data-token": t })));
    const b = h("button", { type: "button", class: "pers__opcion", "aria-pressed": "false", onclick: () => elegirPreset(p) },
      muestras, h("span", { class: "pers__nombre" }, p.nombre), h("span", { class: "m-ayuda" }, p.descripcion),
      h("span", { class: `m-estado ${p.contraste.dia >= 4.5 && p.contraste.noche >= 4.5 ? "m-estado--pagado" : "m-estado--faltante"}` }, icono(p.contraste.dia >= 4.5 && p.contraste.noche >= 4.5 ? "check" : "cerrar"),
        `Contraste AA · Día ${razonTexto(p.contraste.dia)} · Noche ${razonTexto(p.contraste.noche)}`));
    botonesPreset.set(p.id, { b, muestras });
    return b;
  }));
  function elegirPreset(p) {
    Object.assign(borr, { preset: p.id, combinacion: p.combinacion, forma: p.forma, fondo: p.fondo, colores: clon(p.colores) });
    cambio();
  }

  // ---------- nombre y sucursal ----------
  // Las reglas (largo, < >, nombres que sugieren Pey/CoDi/Banxico) son las del servidor: app/compartido/nombres.js.
  const fNombre = campo({ id: "pers-nombre", etiqueta: "Nombre del restaurante", maxlength: "40", autocomplete: "off", ayuda: "De 1 a 40 caracteres, sin < ni >. No puede parecer Pey, CoDi o Banxico." });
  const fSucursal = campo({ id: "pers-sucursal", etiqueta: "Sucursal (opcional)", maxlength: "40", autocomplete: "off", ayuda: "Se muestra debajo del nombre. Mismas reglas que el nombre." });
  const anuncioTexto = h("p", { class: "m-ayuda", role: "status", "aria-live": "polite" });
  const errorNombre = (v) => errorTextoMarca(v, { obligatorio: true, etiqueta: "el nombre" });
  const errorSucursal = (v) => errorTextoMarca(v, { obligatorio: false, etiqueta: "la sucursal" });
  /** Marca los campos inválidos y apaga Guardar y publicar mientras alguno lo esté. Nunca borra lo escrito. */
  function validarTextos() {
    const en = errorNombre(borr.nombre ?? ""), es = errorSucursal(borr.sucursal ?? "");
    fNombre.error(en); fSucursal.error(es);
    fNombre.input.setAttribute("aria-invalid", String(Boolean(en)));
    fSucursal.input.setAttribute("aria-invalid", String(Boolean(es)));
    publicar.disabled = Boolean(en || es);
    return en ?? es;
  }
  for (const [f, clave] of [[fNombre, "nombre"], [fSucursal, "sucursal"]]) {
    bloquearAngulares(f.input, (t) => { anuncioTexto.textContent = ""; setTimeout(() => { anuncioTexto.textContent = t; }, 30); });
    f.input.addEventListener("input", () => { borr[clave] = f.input.value; validarTextos(); cambio(); });
  }

  // ---------- logo ----------
  const miniatura = h("img", { class: "pers__logo", alt: "", width: "64", height: "64", hidden: true });
  const estadoLogo = h("p", { class: "m-ayuda", role: "status" });
  const errorLogo = h("p", { class: "m-ayuda m-ayuda--error", role: "alert", hidden: true });
  const archivo = h("input", { type: "file", accept: "image/png,image/svg+xml,.png,.svg", id: "pers-archivo", class: "m-oculto rest__archivo", "aria-describedby": "pers-logo-estado" });
  estadoLogo.id = "pers-logo-estado";
  const elegir = h("label", { class: "m-boton m-boton--secundario", for: "pers-archivo" }, "Subir PNG o SVG");
  const quitar = boton("Quitar logo", { variante: "fantasma", onclick: () => { logoBorr = null; errorLogo.hidden = true; cambio(); } });
  const fSitio = campo({ id: "pers-sitio", etiqueta: "Dirección de tu página web", inputmode: "url", autocomplete: "off", spellcheck: "false", placeholder: "https://turestaurante.com", ayuda: "Mesa busca el icono de tu página (favicon) y lo usa como logo. Solo direcciones https://." });
  const buscar = boton("Usar el favicon de mi página", { onclick: () => ocupado(buscar, async () => {
    errorLogo.hidden = true;
    fSitio.error(null);
    try {
      const r = await api("POST", "/restaurante/marca/logo-desde-sitio", { url: fSitio.input.value });
      logoBorr = r.logo;
      aviso(`Usamos el icono de ${r.desde}.`);
      cambio();
    } catch (e) {
      if (e.codigo === "token_invalido") return falla(e);
      fSitio.error(e.message);
    }
  }) });
  archivo.addEventListener("change", async () => {
    const f = archivo.files?.[0];
    errorLogo.hidden = true;
    if (!f) return;
    if (f.size > MAX_LOGO) { errorLogo.textContent = `El archivo pesa ${Math.ceil(f.size / 1024)} KB y el máximo es 200 KB.`; errorLogo.hidden = false; archivo.value = ""; return; }
    try {
      const r = await api("POST", "/restaurante/marca/logo", { datos: await aBase64(await f.arrayBuffer()) });
      logoBorr = r.logo;
      cambio();
    } catch (e) {
      if (e.codigo === "token_invalido") return falla(e);
      errorLogo.textContent = e.message;
      errorLogo.hidden = false;
    }
    archivo.value = "";
  });

  // ---------- paleta ----------
  const refs = new Map(); // token -> { color, texto, error }
  const insignias = []; // { nodo, tema?, texto, fondo }
  const resumen = h("p", { class: "m-ayuda", role: "status", "aria-live": "polite" });
  const filasPaleta = TOKENS.map(([token, etiqueta, pares]) => {
    const color = h("input", { type: "color", class: "pers__selector", "aria-label": `Selector de color: ${etiqueta}` });
    const texto = h("input", { type: "text", class: "m-campo__entrada m-campo__entrada--texto pers__hex", "aria-label": `Código hexadecimal: ${etiqueta}`, maxlength: "7", spellcheck: "false", autocomplete: "off" });
    const error = h("span", { class: "m-ayuda m-ayuda--error", role: "alert", hidden: true });
    color.addEventListener("input", () => ponerColor(token, color.value));
    texto.addEventListener("input", () => {
      const hex = normalizarHex(texto.value);
      error.hidden = Boolean(hex) || texto.value.trim() === "";
      error.textContent = hex ? "" : "Escribe un color como #6a2bd8.";
      if (hex) ponerColor(token, hex);
    });
    texto.addEventListener("blur", () => { error.hidden = true; sincronizar(); });
    refs.set(token, { color, texto });
    const lista = h("ul", { class: "pers__pares" }, pares.map(([t, f]) => {
      const nodo = h("li", {});
      insignias.push({ nodo, texto: t, fondo: f });
      return nodo;
    }));
    return h("div", { class: "pers__color" }, h("span", { class: "m-campo__etiqueta" }, etiqueta), h("div", { class: "pers__entradas" }, color, texto), error, lista);
  });
  function ponerColor(token, hex) {
    const antes = completa(tema);
    borr.colores[tema][token] = hex;
    if (["fondo", "tinta", "primario"].includes(token)) Object.assign(borr.colores[tema], derivados(tema, antes, completa(tema)));
    cambio();
  }
  const botonTema = new Map(), botonTema2 = new Map();
  const grupoTema = h("div", { class: "rest__rangos", role: "group", "aria-label": "Tema que editas y ves en la vista previa" }, [["dia", "Día", "sol"], ["noche", "Noche", "luna"]].map(([clave, texto, ic]) => {
    const b = h("button", { class: "m-chip", type: "button", "aria-pressed": "false", onclick: () => { tema = clave; sincronizar(); enviarAlMarco(); } }, icono(ic), texto);
    botonTema.set(clave, b);
    return b;
  }));
  Mesa.pintarIconos(grupoTema);
  const reiniciarPaleta = boton("Restablecer al preset", { onclick: () => {
    const p = presetActual();
    if (!p) return;
    borr.colores = clon(p.colores);
    cambio();
  } });
  function pintarContrastes() {
    if (!prev) return;
    for (const { nodo, texto, fondo } of insignias) {
      const c = prev.contrastes.find((x) => x.tema === tema && x.texto === texto && x.fondo === fondo);
      if (!c) { nodo.replaceChildren(); continue; }
      nodo.replaceChildren(h("span", { class: `m-estado ${c.ok ? "m-estado--pagado" : "m-estado--error"}` }, icono(c.ok ? "check" : "cerrar"),
        `${c.ok ? "Cumple AA" : "No cumple AA"} · ${razonTexto(c.razon)}`), ` ${NOMBRE_TOKEN[texto] ?? texto} sobre ${NOMBRE_TOKEN[fondo] ?? fondo}`);
      Mesa.pintarIconos(nodo);
    }
    const malos = (t) => prev.contrastes.filter((c) => c.tema === t && !c.ok).length;
    const txt = (t, n) => (n === 0 ? `${t}: todo cumple AA.` : `${t}: ${n} ${n === 1 ? "combinación no cumple" : "combinaciones no cumplen"} AA (4.5:1). Puedes guardar, pero ese texto será difícil de leer.`);
    resumen.textContent = `${txt("Día", malos("dia"))} ${txt("Noche", malos("noche"))}`;
  }

  // ---------- tipografía, forma y fondo ----------
  const cargadas = new Set();
  for (const c of est.combinaciones) for (const f of Object.values(c.fuentes)) if (ES_FAMILIA.test(f.familia) && !cargadas.has(f.familia)) {
    cargadas.add(f.familia);
    for (const a of f.archivos) { const ff = new FontFace(f.familia, `url(/marca/fuentes/${encodeURIComponent(a.id)})`, { weight: a.pesos }); document.fonts.add(ff); ff.load().catch(() => {}); }
  }
  const botonesCombo = new Map();
  const tarjetasCombo = h("div", { class: "pers__opciones", role: "group", "aria-label": "Combinaciones de tipografía" }, est.combinaciones.map((c) => {
    const titulo = h("span", { class: "pers__muestra-titulo" }, "¿Qué pidió la mesa? $203.50");
    const texto = h("span", { class: "pers__muestra-texto" }, "Añade piña, jalapeño y ñame.");
    if (ES_FAMILIA.test(c.fuentes.titulos.familia)) titulo.style.fontFamily = `"${c.fuentes.titulos.familia}", serif`;
    if (ES_FAMILIA.test(c.fuentes.texto.familia)) texto.style.fontFamily = `"${c.fuentes.texto.familia}", sans-serif`;
    const b = h("button", { type: "button", class: "pers__opcion", "aria-pressed": "false", onclick: () => { borr.combinacion = c.clave; cambio(); } },
      h("span", { class: "pers__nombre" }, c.nombre), titulo, texto, h("span", { class: "m-ayuda" }, `${c.titulos} y ${c.texto}. ${c.para}.`));
    botonesCombo.set(c.clave, b);
    return b;
  }));
  const botonesForma = new Map();
  const grupoForma = h("div", { class: "pers__opciones pers__opciones--chicas", role: "group", "aria-label": "Forma de los widgets" }, est.formas.map((clave) => {
    const [nombre, desc, px] = FORMAS[clave];
    const ej = h("span", { class: "pers__esquina", "aria-hidden": "true" });
    ej.style.borderTopLeftRadius = `${px}px`;
    const b = h("button", { type: "button", class: "pers__opcion", "aria-pressed": "false", onclick: () => { borr.forma = clave; cambio(); } }, ej, h("span", { class: "pers__nombre" }, nombre), h("span", { class: "m-ayuda" }, desc));
    botonesForma.set(clave, b);
    return b;
  }));
  const botonesFondo = new Map();
  const grupoFondo = h("div", { class: "pers__opciones pers__opciones--chicas", role: "group", "aria-label": "Fondo de los widgets" }, est.fondos.map((clave) => {
    const [nombre, desc] = FONDOS[clave];
    const b = h("button", { type: "button", class: "pers__opcion", "aria-pressed": "false", onclick: () => { borr.fondo = clave; cambio(); } }, h("span", { class: "pers__nombre" }, nombre), h("span", { class: "m-ayuda" }, desc));
    botonesFondo.set(clave, b);
    return b;
  }));

  // ---------- acciones ----------
  const estadoGuardado = h("p", { class: "m-ayuda", role: "status" });
  const publicar = boton("Guardar y publicar", { variante: "primario", onclick: () => ocupado(publicar, async () => {
    if (validarTextos()) return;
    try {
      est = await api("PUT", "/restaurante/marca", carga(true));
      iniciar();
      aviso("Publicamos tu personalización. Ya se ve en toda la app.");
      await ctx.alPublicar();
      sincronizar();
      pedirPrevia();
    } catch (err) { falla(err, "No se publicó."); }
  }) });
  const descartar = boton("Descartar cambios", { onclick: () => { iniciar(); errorLogo.hidden = true; cambio(); } });
  const deshacer = boton("Deshacer última publicación", { variante: "fantasma", onclick: () => {
    if (!deshacerArmado) {
      deshacerArmado = true;
      deshacer.lastChild.textContent = "Confirmar: volver a la versión anterior";
      setTimeout(() => { deshacerArmado = false; deshacer.lastChild.textContent = "Deshacer última publicación"; }, 6000);
      return;
    }
    deshacerArmado = false;
    deshacer.lastChild.textContent = "Deshacer última publicación";
    return ocupado(deshacer, async () => {
      try {
        est = await api("POST", "/restaurante/marca/deshacer", {});
        iniciar();
        aviso(est.origen === "respaldo" ? "Quitamos tu personalización: se usa la marca original del servidor." : "Volvimos a la versión anterior.");
        await ctx.alPublicar();
        sincronizar();
        pedirPrevia();
      } catch (err) { falla(err, "No se pudo deshacer."); }
    });
  } });

  // ---------- sincronizar la interfaz con el borrador, sin reconstruirla ----------
  function sincronizar() {
    const marcar = (mapa, clave) => { for (const [k, b] of mapa) b.setAttribute("aria-pressed", String(k === clave)); };
    for (const [id, { b, muestras }] of botonesPreset) {
      b.setAttribute("aria-pressed", String(borr.preset === id));
      const p = est.presets.find((x) => x.id === id);
      const pal = fusionar(est.base[tema], p.colores[tema]);
      for (const i of muestras.children) colorSeguro(i, "background-color", pal[i.dataset.token]);
    }
    marcar(botonesCombo, borr.combinacion);
    marcar(botonesForma, borr.forma);
    marcar(botonesFondo, borr.fondo);
    marcar(botonTema, tema);
    marcar(botonTema2, tema);
    if (document.activeElement !== fNombre.input) fNombre.input.value = borr.nombre ?? "";
    if (document.activeElement !== fSucursal.input) fSucursal.input.value = borr.sucursal ?? "";
    validarTextos();
    const pal = completa(tema);
    for (const [token, { color, texto }] of refs) {
      const v = pal[token];
      if (HEX.test(v)) color.value = v.toLowerCase();
      if (document.activeElement !== texto) texto.value = v;
    }
    const logo = logoUrl();
    miniatura.hidden = !logo;
    if (logo) miniatura.src = logo; else miniatura.removeAttribute("src");
    estadoLogo.textContent = logo ? (logoBorr === "conservar" ? "Logo actual." : "Logo nuevo, todavía sin publicar.") : "Sin logo: se muestra solo el nombre.";
    quitar.hidden = !logo;
    const p = presetActual();
    reiniciarPaleta.disabled = !p;
    reiniciarPaleta.setAttribute("aria-disabled", String(!p));
    const hayCambios = sucio();
    descartar.disabled = !hayCambios;
    descartar.setAttribute("aria-disabled", String(!hayCambios));
    deshacer.disabled = !est.puedeDeshacer;
    deshacer.setAttribute("aria-disabled", String(!est.puedeDeshacer));
    estadoGuardado.textContent = hayCambios ? "Tienes cambios sin publicar. La vista previa los muestra, pero tus clientes todavía no los ven."
      : est.origen === "personalizada" ? "Lo que ves está publicado." : "Todavía no publicas una personalización: se usa la marca del archivo del servidor.";
    pintarContrastes();
  }
  function cambio() { sincronizar(); pedirPrevia(); enviarAlMarco(); }

  // ---------- armado ----------
  const seccion = (id, titulo, ayuda, ...hijos) => h("section", { class: "pers__seccion", "aria-labelledby": id }, h("h3", { id }, titulo), ayuda ? h("p", { class: "m-ayuda" }, ayuda) : null, ...hijos);
  const abierta = { v: true };
  const cuerpoPrevia = h("div", { class: "pers__previa-cuerpo" }, caja);
  const alternar = boton("Ocultar vista previa", { variante: "secundario", "aria-expanded": "true", "aria-controls": "pers-previa-cuerpo", onclick: () => {
    abierta.v = !abierta.v;
    cuerpoPrevia.hidden = !abierta.v;
    alternar.setAttribute("aria-expanded", String(abierta.v));
    alternar.lastChild.textContent = abierta.v ? "Ocultar vista previa" : "Mostrar vista previa";
  } });
  cuerpoPrevia.id = "pers-previa-cuerpo";
  // Interruptor Día/Noche de la vista previa: es el mismo tema que se edita en «Colores» (un solo estado, dos controles).
  const interruptorPrevia = h("div", { class: "rest__rangos", role: "group", "aria-label": "Tema de la vista previa" }, [["dia", "Día", "sol"], ["noche", "Noche", "luna"]].map(([clave, texto, ic]) => {
    const b = h("button", { class: "m-chip", type: "button", "aria-pressed": "false", onclick: () => { tema = clave; sincronizar(); enviarAlMarco(); } }, icono(ic), texto);
    botonTema2.set(clave, b);
    return b;
  }));
  Mesa.pintarIconos(interruptorPrevia);
  encabezadoPrevia = h("div", { class: "pers__previa-cabeza" },
    h("h3", { id: "t-pers-previa" }, "Vista previa del pago"),
    h("p", { class: "m-ayuda" }, "Así verá tu cliente la pantalla de pago, con datos de ejemplo. No crea cobros ni llama al banco."),
    h("div", { class: "pers__previa-controles" }, interruptorPrevia, alternar));
  const previa = h("aside", { class: "pers__previa", "aria-labelledby": "t-pers-previa" }, encabezadoPrevia, cuerpoPrevia, errorBorrador);
  // Ocultar/mostrar cambia la altura del encabezado y el espacio: se reajusta el celular.
  new ResizeObserver(ajustar).observe(encabezadoPrevia);

  const colores = seccion("t-pers-colores", "Colores", "Cada color de texto se revisa contra su fondo con el contraste WCAG AA (4.5:1). El aviso no bloquea: puedes guardar igual.",
    grupoTema, resumen, h("div", { class: "pers__paleta" }, filasPaleta), reiniciarPaleta);
  const tipografia = seccion("t-pers-tipografia", "Tipografía", "Elige una de las 8 combinaciones: títulos y texto.", tarjetasCombo);
  // Cerrado por omisión: <details> no pinta su contenido ni le da espacio hasta que se abre.
  const avanzadas = h("details", { class: "pers__avanzadas", id: "pers-avanzadas" },
    h("summary", { class: "pers__avanzadas-titulo" }, "Opciones avanzadas: colores y tipografía"), colores, tipografia);

  const controles = h("div", { class: "pers__controles" },
    seccion("t-pers-temas", "Temas", "Elige un tema completo de un toque. Después puedes ajustar todo lo demás. Un tema no cambia tu nombre ni tu logo.", tarjetasPreset),
    seccion("t-pers-nombre", "Nombre", null, fNombre.el, fSucursal.el, anuncioTexto),
    seccion("t-pers-logo", "Logo", "PNG o SVG de hasta 200 KB. Lo guardamos en Mesa; no hace falta que lo alojes en ningún lado.",
      h("div", { class: "pers__logo-fila" }, miniatura, h("div", { class: "pers__logo-acciones" }, archivo, elegir, quitar)), estadoLogo, errorLogo,
      fSitio.el, buscar),
    seccion("t-pers-forma", "Forma de los widgets", "Esquinas de tarjetas, botones y campos.", grupoForma),
    seccion("t-pers-fondo", "Fondo de los widgets", "Cómo se ven las tarjetas, los botones y los campos. El contraste se revisa con cada estilo.", grupoFondo),
    avanzadas,
    h("div", { class: "pers__acciones" }, estadoGuardado, h("div", { class: "rest__rangos" }, publicar, descartar, deshacer)));

  const sec = h("section", { class: "rest pers", "aria-labelledby": "t-personalizacion" },
    h("div", { class: "pers__titulo" },
      h("h2", { id: "t-personalizacion" }, "Personalización"),
      h("p", { class: "mesero-cuerpo" }, "Pon tu marca en la pantalla de pago de tus clientes: nombre, logo, colores, letras y forma. Lo que publiques se ve en toda la app sin reiniciar nada.")),
    h("div", { class: "pers__cuadricula" }, previa, controles));

  sincronizar();
  Mesa.pintarIconos(sec);
  new ResizeObserver(ajustar).observe(sec);
  ajustar();
  pedirPrevia();
  return sec;
}
