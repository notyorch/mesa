// Instalación del panel del mesero como app (#52). El service worker solo se registra aquí, en /panel.
// Chrome y Edge avisan con `beforeinstallprompt`; iOS no, así que ahí se muestra una indicación corta.

/** iPhone o iPad (los iPad nuevos se presentan como Mac con pantalla táctil). */
export function esIOS(ua, plataforma, puntosTactiles) {
  return /iphone|ipad|ipod/i.test(ua) || (plataforma === "MacIntel" && puntosTactiles > 1);
}

export function yaInstalada() {
  return window.matchMedia?.("(display-mode: standalone)").matches || navigator.standalone === true;
}

let oferta = null;
const oyentes = new Set();

export function registrarServiceWorker() {
  if (!("serviceWorker" in navigator) || location.pathname !== "/panel") return;
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    oferta = e;
    for (const f of oyentes) f();
  });
  window.addEventListener("appinstalled", () => {
    oferta = null;
    for (const f of oyentes) f();
  });
  navigator.serviceWorker.register("/panel-sw.js", { scope: "/panel" }).catch(() => {
    // Sin service worker (modo privado, navegador viejo): el panel funciona igual, solo no se abre sin red.
  });
}

/** Bloque "Instalar app": botón cuando el navegador lo permite, texto en iOS, nada si ya está instalada. `crear(etiqueta, props, ...hijos)` es el `h` del panel. */
export function bloqueInstalar(crear, boton) {
  const el = crear("div", { class: "instalar" });
  const pintar = () => {
    el.replaceChildren();
    if (yaInstalada()) return;
    if (oferta) {
      el.append(boton("Instalar app", async () => {
        const o = oferta;
        oferta = null;
        pintar();
        await o.prompt();
      }));
    } else if (esIOS(navigator.userAgent, navigator.platform, navigator.maxTouchPoints)) {
      el.append(crear("p", { class: "m-ayuda" }, "Para instalar: toca Compartir y luego Agregar a inicio."));
    }
  };
  oyentes.add(pintar);
  pintar();
  return el;
}
