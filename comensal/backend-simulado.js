/*
 * BACKEND SIMULADO. Solo existe mientras no haya backend real (#6, #7).
 *
 * Hace lo que hará el backend con las reglas R1 a R3 (AGENTS.md §3.2) para que
 * la pantalla del comensal NO calcule partes: la pantalla solo muestra lo que
 * devuelve este módulo, igual que lo hará con el API verdadero.
 *
 *   R1  Un artículo reclamado por k comensales se divide en partes iguales entre esos k.
 *   R2  Lo marcado `paraToda` entra a todos los comensales.
 *   R3  Lo que nadie reclama se reparte en partes iguales entre todos los comensales.
 *   R8  (propuesto) El centavo sobrante lo absorbe el primero que reclamó.
 *
 * Todo en centavos enteros. Se borra al conectar el backend real.
 */
(function () {
  "use strict";

  function repartir(montoCentavos, ids) {
    var base = Math.floor(montoCentavos / ids.length);
    var sobrante = montoCentavos - base * ids.length;
    var partes = {};
    ids.forEach(function (id, i) { partes[id] = base + (i === 0 ? sobrante : 0); });
    return partes;
  }

  function clave(idMesa) { return "mesa-" + idMesa + "-reclamos"; }

  function leerReclamos(idMesa, mesa) {
    try {
      var guardado = JSON.parse(sessionStorage.getItem(clave(idMesa)));
      if (guardado) return guardado;
    } catch (e) { /* sin estado previo */ }
    return JSON.parse(JSON.stringify(mesa.reclamos || {}));
  }

  function guardarReclamos(idMesa, reclamos) {
    sessionStorage.setItem(clave(idMesa), JSON.stringify(reclamos));
  }

  /* Devuelve la cuenta tal como la mostraría el API para el comensal `yo`. */
  function cuenta(idMesa, mesa, yo) {
    var reclamos = leerReclamos(idMesa, mesa);
    var comensales = mesa.comensales.concat([yo]);
    var todos = comensales.map(function (c) { return c.id; });
    var miSubtotal = 0;

    var articulos = mesa.articulos.map(function (a) {
      var quienes = reclamos[a.id] || [];
      var sinReclamar = !a.paraToda && quienes.length === 0;
      var reparto = (a.paraToda || sinReclamar) ? todos : quienes;
      var partes = repartir(a.montoCentavos, reparto);
      if (partes[yo.id]) miSubtotal += partes[yo.id];
      return {
        id: a.id, nombre: a.nombre, montoCentavos: a.montoCentavos,
        paraToda: !!a.paraToda, sinReclamar: sinReclamar,
        reclamadoPor: quienes.slice(), partes: partes
      };
    });

    return {
      numero: mesa.numero, estado: mesa.estado,
      comensales: comensales, articulos: articulos,
      miSubtotalCentavos: miSubtotal
    };
  }

  /* Alterna: si el comensal ya lo reclamó lo suelta; si no, lo reclama. */
  function alternar(idMesa, mesa, yo, idArticulo) {
    var reclamos = leerReclamos(idMesa, mesa);
    var lista = reclamos[idArticulo] || [];
    var i = lista.indexOf(yo.id);
    if (i >= 0) lista.splice(i, 1); else lista.push(yo.id);
    reclamos[idArticulo] = lista;
    guardarReclamos(idMesa, reclamos);
  }

  window.MESA_BACKEND_SIMULADO = { cuenta: cuenta, alternar: alternar };
})();
