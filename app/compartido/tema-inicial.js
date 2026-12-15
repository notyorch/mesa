// Tema Día/Noche del panel del mesero y del panel del restaurante. Va como script clásico en el <head> (sin defer) para pintar el tema
// correcto antes del primer cuadro. Sin elección guardada sigue a prefers-color-scheme; al elegir, se recuerda en este navegador.
(function () {
  var CLAVE = "mesa.tema";
  var COLOR = { dia: "#f6f1ff", noche: "#130b24" };
  function guardada() {
    try { var v = localStorage.getItem(CLAVE); return v === "dia" || v === "noche" ? v : null; } catch (e) { return null; }
  }
  function delSistema() {
    return window.matchMedia && matchMedia("(prefers-color-scheme: dark)").matches ? "noche" : "dia";
  }
  function poner(t) {
    document.documentElement.setAttribute("data-theme", t);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", COLOR[t]);
    return t;
  }
  function actual() { return guardada() || delSistema(); }
  poner(actual());
  if (window.matchMedia) {
    var mq = matchMedia("(prefers-color-scheme: dark)");
    var alCambiar = function () { if (!guardada()) poner(delSistema()); };
    if (mq.addEventListener) mq.addEventListener("change", alCambiar);
  }
  window.MesaTema = {
    actual: function () { return document.documentElement.getAttribute("data-theme") === "noche" ? "noche" : "dia"; },
    alternar: function () {
      var t = window.MesaTema.actual() === "noche" ? "dia" : "noche";
      try { localStorage.setItem(CLAVE, t); } catch (e) { /* sin almacenamiento: vale solo en esta visita */ }
      return poner(t);
    },
  };
})();
