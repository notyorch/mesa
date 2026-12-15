// Vista previa de la pantalla de pago del comensal, con datos de ejemplo. Vive dentro de un <iframe> del mismo origen en
// Personalización. Recibe la marca en borrador por postMessage ({ css, tema, nombre, sucursal, logo, pie }): no crea mesas ni cobros,
// no llama a Pey y no lee ni escribe nada en la base. El CSS lo genera el servidor con el mismo código que /marca.css.
// Usa las mismas clases del brandbook que la pantalla real (app/comensal/comensal.js, pPagar y pieMarca).

function h(etiqueta, props = {}, ...hijos) {
  const el = document.createElement(etiqueta);
  for (const [k, v] of Object.entries(props)) if (v !== null && v !== undefined && v !== false) el.setAttribute(k, v === true ? "" : String(v));
  for (const hijo of hijos.flat()) if (hijo !== null && hijo !== undefined && hijo !== false) el.append(hijo);
  return el;
}
const icono = (n) => h("span", { "data-icono": n, "aria-hidden": "true" });

const estilo = document.getElementById("borrador");
const cabecera = document.getElementById("cabecera");
const pantalla = document.getElementById("pantalla");

function cabeceraMarca(nombre, logo, sucursal) {
  const n = h("span", { class: "m-marca__nombre" }, nombre);
  return h("header", { class: "m-marca" }, logo ? h("img", { class: "m-marca__logo", src: logo, alt: "", height: "40" }) : null,
    sucursal ? h("span", { class: "m-marca__texto" }, n, h("span", { class: "m-marca__sucursal" }, sucursal)) : n);
}

/** Datos de ejemplo: la mesa de Ana, Beto y Carla de AGENTS.md §3.4 (Ana paga $203.50). */
function pie(mostrar) {
  if (!mostrar) return null;
  const logo = (color) => h("img", { class: `marca-img marca-img--${color}`, src: `/diseno/logo/logotipo-${color}.svg`, alt: "Mesa", width: "65", height: "22" });
  return h("footer", { class: "pie-marca" }, h("span", {}, "Con tecnologías de"), logo("blanco"), logo("negro"));
}

function pintar(m) {
  estilo.textContent = String(m.css ?? "");
  document.documentElement.dataset.theme = m.tema === "noche" ? "noche" : "dia";
  cabecera.replaceChildren(cabeceraMarca(String(m.nombre ?? "Mesa"), typeof m.logo === "string" ? m.logo : null, typeof m.sucursal === "string" ? m.sucursal : ""));
  const fila = (nombre, orden, clase, ic, texto) => h("li", {}, h("span", { class: "m-avatar m-avatar--chico", "data-color": String(orden) }, nombre[0]),
    h("span", { class: "quien__nombre" }, nombre), h("span", { class: `m-estado m-estado--${clase}` }, icono(ic), texto));
  pantalla.replaceChildren(
    h("div", { class: "tel__cab" }, h("h1", { class: "movil-titulo" }, "Paga tu parte")),
    h("section", { class: "m-cobro m-resumen", "aria-label": "Tu cobro" },
      h("p", { class: "m-nota" }, "Tu cobro · Mesa de ejemplo"),
      h("p", { class: "m-cobro__monto m-monto" }, "$203.50 ", h("span", { class: "movil-etiqueta" }, "MXN")),
      h("p", { class: "m-nota" }, "Consumo $185.00 + propina $18.50"),
      h("div", { class: "m-cuenta" }, h("div", { class: "m-cuenta__fila" }, icono("reloj"), "Esperando tu pago"), h("div", { class: "m-cuenta__fila" }, h("span", { class: "m-cuenta__vence" }, "Vence en"), h("span", { class: "m-cuenta__tiempo" }, "09:42"))),
      h("div", { class: "m-cobro__acciones" },
        h("button", { type: "button", class: "m-boton m-boton--primario m-boton--grande" }, icono("banco"), "Pagar con mi banco"),
        h("button", { type: "button", class: "m-boton m-boton--secundario" }, icono("copiar"), "Copiar enlace de pago"))),
    h("section", { class: "m-resumen", "aria-label": "Quién ya pagó" },
      h("p", { class: "m-progreso__falta m-monto" }, "Falta $236.50"),
      h("ul", { class: "quien" }, fila("Ana", 1, "pendiente", "reloj", "Pagando"), fila("Beto", 2, "pagado", "pagado", "Pagó"), fila("Carla", 3, "faltante", "alerta", "Falta"))),
    pie(m.pie !== false),
  );
  window.Mesa?.pintarIconos(document.body);
}

window.addEventListener("message", (ev) => {
  // Solo el panel que nos abrió, desde este mismo origen.
  if (ev.origin !== location.origin || ev.source !== window.parent) return;
  const m = ev.data;
  if (m && typeof m === "object" && m.tipo === "mesa-vista-previa") pintar(m);
});
window.parent.postMessage({ tipo: "mesa-vista-previa-lista" }, location.origin);
