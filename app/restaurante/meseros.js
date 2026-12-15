// Pestaña Meseros del panel del restaurante (#52): alta, mesas que atiende, acceso por QR y link, y turno con reloj.
// Todo lo que viene del servidor entra al DOM con textContent o atributos. La clave del mesero solo se ve al crearla o regenerarla.
import { MAX_MINUTOS, MIN_MINUTOS, PASO_MINUTOS, POR_OMISION_MINUTOS, ajustarMinutos, contadores, formatoHHMM, partesDeMinutos, restanteSeg } from "../compartido/turno.js";
import { MAX_NOMBRE_MESERO, errorNombreMesero, linkMesero, parsearMesas } from "./meseros-vista.js";

const hora = (iso) => new Date(Date.parse(iso)).toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit" });

export async function vistaMeseros({ h, boton, campo, api, aviso, falla, ocupado, icono, Mesa }) {
  const sec = h("section", { class: "rest", "aria-labelledby": "t-meseros" });
  const lista = h("div", { class: "meseros__lista" });
  let desfaseMs = 0;
  let datos = { meseros: [] };
  const relojes = new Set();

  async function cargar() {
    datos = await api("GET", "/restaurante/meseros");
    desfaseMs = datos.servidorMs - Date.now();
    pintar();
  }
  const recargar = () => cargar().catch((e) => falla(e));

  // ---------- alta ----------
  const fNombre = campo({ id: "mesero-nombre", etiqueta: "Nombre", maxlength: String(MAX_NOMBRE_MESERO), autocomplete: "off", placeholder: "Ana" });
  const fMesas = campo({ id: "mesero-mesas", etiqueta: "Mesas que atiende", autocomplete: "off", placeholder: "1, 2, 3, Terraza 1", ayuda: "Números o nombres de mesa, separados por comas." });
  const alta = boton("Agregar mesero", { variante: "primario", type: "submit", nombreIcono: "mas" });
  const form = h("form", { class: "formulario", novalidate: true }, fNombre.el, fMesas.el, h("div", { class: "fila-botones" }, alta));
  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const eN = errorNombreMesero(fNombre.input.value);
    const m = parsearMesas(fMesas.input.value);
    fNombre.error(eN);
    fMesas.error(m.error);
    if (eN || m.error) return;
    try {
      const r = await ocupado(alta, () => api("POST", "/restaurante/meseros", { nombre: fNombre.input.value.trim(), mesas: m.mesas }));
      fNombre.input.value = "";
      fMesas.input.value = "";
      aviso(`${r.mesero.nombre} ya está en tu equipo.`);
      await recargar();
      mostrarAcceso(r.mesero, r.token);
    } catch (e) {
      falla(e, "No se agregó.");
    }
  });

  // ---------- acceso: QR, link directo y compartir ----------
  const dialogo = h("dialog", { class: "dialogo-qr", "aria-labelledby": "t-acceso" });
  function mostrarAcceso(mesero, clave) {
    const url = linkMesero(location.origin, clave);
    const qr = window.qrcode(0, "M");
    qr.addData(url);
    qr.make();
    const svg = document.importNode(new DOMParser().parseFromString(qr.createSvgTag({ cellSize: 4, margin: 0, scalable: true }), "image/svg+xml").documentElement, true);
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", `Código QR de acceso de ${mesero.nombre}`);
    const cerrar = () => { dialogo.close(); dialogo.replaceChildren(); }; // la clave sale de la página al cerrar
    const copiar = async () => {
      try {
        await navigator.clipboard.writeText(url);
        aviso("Link copiado.");
      } catch {
        aviso("No se pudo copiar. Selecciona el link y cópialo a mano.", "error");
      }
    };
    const compartir = async () => {
      if (!navigator.share) return copiar();
      try {
        await navigator.share({ title: "Mesa · Mesero", text: `Acceso de ${mesero.nombre} al panel del mesero`, url });
      } catch (e) {
        if (e?.name !== "AbortError") await copiar();
      }
    };
    dialogo.replaceChildren(
      h("h2", { id: "t-acceso" }, `Acceso de ${mesero.nombre}`),
      h("p", { class: "m-ayuda" }, "Que lo escanee con su celular o tablet. Esta clave solo se muestra ahora; si la pierdes, genera un link nuevo."),
      h("div", { class: "m-qr" }, svg),
      h("p", { class: "enlace-mesa", "data-prueba": "link-mesero" }, url),
      h("div", { class: "fila-botones" }, boton("Copiar", { nombreIcono: "copiar", onclick: copiar }), boton("Compartir", { nombreIcono: "enlace", onclick: compartir }), boton("Cerrar", { variante: "fantasma", onclick: cerrar })));
    Mesa.pintarIconos(dialogo);
    if (!dialogo.open) dialogo.showModal();
  }

  // ---------- tarjeta de cada mesero ----------
  function confirmarDosClics(texto, textoConfirmar, accion, variante = "fantasma") {
    const b = boton(texto, { variante });
    let armado = null;
    b.addEventListener("click", async () => {
      if (!armado) {
        b.lastChild.textContent = textoConfirmar;
        armado = setTimeout(() => { armado = null; b.lastChild.textContent = texto; }, 5000);
        return;
      }
      clearTimeout(armado);
      armado = null;
      b.lastChild.textContent = texto;
      await ocupado(b, accion);
    });
    return b;
  }

  function tarjeta(m) {
    const t = m.turno;
    // Sin role="status": el contador cambia cada minuto y el lector lo repetiría sin parar.
    const estado = h("p", { class: "mesero-cuerpo" });
    const pintarEstado = () => {
      if (!t) return void (estado.textContent = "Sin turno.");
      const c = contadores(restanteSeg(t.fin, desfaseMs, Date.now()));
      estado.textContent = `Turno activo: quedan ${c.horas} h ${c.minutos} min (hasta las ${hora(t.fin)}). Mesas: ${t.mesas.join(", ")}.`;
    };
    pintarEstado();
    if (t) relojes.add({ sec: estado, pintar: pintarEstado });

    const panelTurno = h("div", { class: "turno-selector", hidden: true });
    const acciones = h("div", { class: "fila-botones" });
    const accion = (promesa, ok, prefijo) => promesa.then(() => { aviso(ok); return recargar(); }).catch((e) => falla(e, prefijo));

    if (t) {
      acciones.append(
        boton("Extender 30 min", { nombreIcono: "mas", onclick: (ev) => ocupado(ev.currentTarget, () => accion(api("POST", `/restaurante/meseros/${m.id}/turno/extender`, { minutos: PASO_MINUTOS }), "Turno extendido 30 minutos.", "No se extendió.")) }),
        confirmarDosClics("Terminar turno ahora", "Confirmar: terminar turno", () => accion(api("DELETE", `/restaurante/meseros/${m.id}/turno`), `Turno de ${m.nombre} terminado.`, "No se terminó.")),
      );
    } else {
      acciones.append(boton("Activar turno", { variante: "primario", onclick: () => { panelTurno.hidden = !panelTurno.hidden; } }));
      panelTurno.append(selectorTurno(m, async (minutos, mesas, btn) => {
        await ocupado(btn, () => accion(api("POST", `/restaurante/meseros/${m.id}/turno`, { minutos, mesas }), `Turno de ${m.nombre} activo hasta las ${hora(new Date(Date.now() + minutos * 60000).toISOString())}.`, "No se activó."));
      }));
    }
    acciones.append(
      boton("Link y QR nuevos", { nombreIcono: "qr", onclick: (ev) => ocupado(ev.currentTarget, async () => {
        try {
          const r = await api("POST", `/restaurante/meseros/${m.id}/token`);
          await recargar();
          mostrarAcceso(m, r.token);
        } catch (e) { falla(e, "No se generó."); }
      }) }),
    );
    if (m.tieneAcceso) acciones.append(confirmarDosClics("Revocar acceso", "Confirmar: revocar acceso", () => accion(api("DELETE", `/restaurante/meseros/${m.id}/token`), `Acceso de ${m.nombre} revocado.`, "No se revocó.")));
    const edicion = h("div", { hidden: true });
    acciones.append(boton("Editar", { variante: "fantasma", onclick: () => { edicion.hidden = !edicion.hidden; } }));
    acciones.append(confirmarDosClics("Dar de baja", "Confirmar: dar de baja", () => accion(api("DELETE", `/restaurante/meseros/${m.id}`), `${m.nombre} ya no está en tu equipo.`, "No se dio de baja.")));
    edicion.append(formEdicion(m, async (cambios, btn) => { await ocupado(btn, () => accion(api("PATCH", `/restaurante/meseros/${m.id}`, cambios), "Cambios guardados.", "No se guardó.")); }));

    return h("article", { class: "mesero-tarjeta", "aria-label": m.nombre },
      h("h3", {}, m.nombre),
      h("p", { class: "m-ayuda" }, `Atiende: ${m.mesas.join(", ")}.`),
      h("p", { class: "m-ayuda" }, m.tieneAcceso ? "Acceso por link activo." : "Sin acceso: genera un link nuevo."),
      estado, panelTurno, acciones, edicion);
  }

  function formEdicion(m, guardar) {
    const n = campo({ id: `ed-n-${m.id}`, etiqueta: "Nombre", maxlength: String(MAX_NOMBRE_MESERO), value: m.nombre, autocomplete: "off" });
    const ms = campo({ id: `ed-m-${m.id}`, etiqueta: "Mesas que atiende", value: m.mesas.join(", "), autocomplete: "off" });
    const b = boton("Guardar cambios", { variante: "primario", type: "submit" });
    const f = h("form", { class: "formulario", novalidate: true }, n.el, ms.el, b);
    f.addEventListener("submit", (ev) => {
      ev.preventDefault();
      const eN = errorNombreMesero(n.input.value);
      const p = parsearMesas(ms.input.value);
      n.error(eN);
      ms.error(p.error);
      if (!eN && !p.error) guardar({ nombre: n.input.value.trim(), mesas: p.mesas }, b);
    });
    return f;
  }

  /** Duración con dos contadores (horas y minutos, de 30 en 30; 8:00 por omisión, de 0:30 a 16:00) y casillas con las mesas del turno. */
  function selectorTurno(m, activar) {
    let total = POR_OMISION_MINUTOS;
    const id = `turno-${m.id}`;
    const hh = h("output", { class: "paso__valor", id: `${id}-h`, "aria-live": "polite" });
    const mm = h("output", { class: "paso__valor", id: `${id}-m`, "aria-live": "polite" });
    const resumen = h("p", { class: "m-ayuda" });
    const paso = (etiqueta, salida, delta, unidad) => {
      const menos = h("button", { class: "m-boton m-boton--secundario m-boton--mesero boton-icono", type: "button", "aria-label": `Bajar ${etiqueta}`, onclick: () => { total = ajustarMinutos(total, -delta); pintar(); } }, "−");
      const mas = h("button", { class: "m-boton m-boton--secundario m-boton--mesero boton-icono", type: "button", "aria-label": `Subir ${etiqueta}`, onclick: () => { total = ajustarMinutos(total, delta); pintar(); } }, "+");
      return { menos, mas, el: h("div", { class: "paso", role: "group", "aria-label": etiqueta }, menos, h("span", { class: "paso__cifra" }, salida, h("span", { class: "paso__unidad" }, unidad)), mas) };
    };
    const horas = paso("horas", hh, 60, "h");
    const minutos = paso("minutos", mm, PASO_MINUTOS, "min");
    const cajas = m.mesas.map((mesa, i) => h("label", { class: "m-chip turno-mesa", for: `${id}-mesa-${i}` }, h("input", { type: "checkbox", id: `${id}-mesa-${i}`, value: mesa, checked: true }), ` ${mesa}`));
    const error = h("p", { class: "m-ayuda m-ayuda--error", role: "alert", hidden: true });
    const ir = boton("Empezar el turno", { variante: "primario" });
    function pintar() {
      const p = partesDeMinutos(total);
      hh.textContent = String(p.horas);
      mm.textContent = String(p.minutos).padStart(2, "0");
      horas.menos.disabled = ajustarMinutos(total, -60) === total;
      horas.mas.disabled = ajustarMinutos(total, 60) === total;
      minutos.menos.disabled = total <= MIN_MINUTOS;
      minutos.mas.disabled = total >= MAX_MINUTOS;
      resumen.textContent = `Duración: ${formatoHHMM(total)} (de ${formatoHHMM(MIN_MINUTOS)} a ${formatoHHMM(MAX_MINUTOS)}).`;
    }
    for (const c of cajas) c.querySelector("input").addEventListener("change", () => { if (cajas.some((x) => x.querySelector("input").checked)) error.hidden = true; });
    ir.addEventListener("click", () => {
      const mesas = cajas.map((c) => c.querySelector("input")).filter((i) => i.checked).map((i) => i.value);
      error.hidden = mesas.length > 0;
      error.textContent = "Marca al menos una mesa.";
      if (mesas.length) activar(total, mesas, ir);
    });
    pintar();
    return h("div", { class: "formulario" },
      h("div", { class: "pasos" }, horas.el, minutos.el), resumen,
      h("fieldset", { class: "turno-mesas" }, h("legend", { class: "m-campo__etiqueta" }, "Mesas que cubre en este turno"), h("div", { class: "grupo-chips" }, ...cajas)),
      error, ir);
  }

  function pintar() {
    relojes.clear();
    lista.replaceChildren(...(datos.meseros.length ? datos.meseros.map(tarjeta) : [h("p", { class: "m-ayuda" }, "Aún no hay meseros. Agrega el primero arriba.")]));
  }
  const latido = setInterval(() => {
    if (!sec.isConnected) return clearInterval(latido);
    for (const r of relojes) r.pintar();
    if (datos.meseros.some((x) => x.turno && Date.parse(x.turno.fin) <= Date.now() + desfaseMs)) recargar(); // un turno venció: se vuelve a leer
  }, 30_000);

  sec.append(
    h("h2", { id: "t-meseros" }, "Meseros"),
    h("p", { class: "m-ayuda" }, "Da de alta a tu equipo, dale su link o QR y activa su turno: solo puede cobrar mientras corre su reloj."),
    h("section", { class: "tarjeta-sec", "aria-label": "Agregar mesero" }, form),
    lista, dialogo);
  await cargar();
  return sec;
}
