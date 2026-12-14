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

  /* ---------- #14: propina, total y cobro (R4, R5, R9) ---------- */

  /*
   * propina: { tipo: "porcentaje", valor: 10 }  o  { tipo: "monto", centavos: 2500 }.
   * R4: 10% del consumo por omisión, editable, incluso en cero. Nunca negativa.
   */
  function calcularPropina(consumoCentavos, propina) {
    if (propina && propina.tipo === "porcentaje" && Number.isInteger(propina.valor) &&
        propina.valor >= 0 && propina.valor <= 100) {
      return Math.round(consumoCentavos * propina.valor / 100);
    }
    if (propina && propina.tipo === "monto" && Number.isInteger(propina.centavos) && propina.centavos >= 0) {
      return propina.centavos;
    }
    throw { tipo: "propina-invalida" };
  }

  /* Total del comensal: líneas de su desglose, consumo, propina y total. */
  function total(idMesa, mesa, yo, propina) {
    var c = cuenta(idMesa, mesa, yo);
    var nombres = {};
    c.comensales.forEach(function (x) { nombres[x.id] = x.nombre; });
    var lineas = [];
    c.articulos.forEach(function (a) {
      var mio = a.partes[yo.id];
      if (!mio) return;
      var entre = Object.keys(a.partes).length;
      var tipo = a.paraToda ? "para-toda" : (a.sinReclamar ? "sin-reclamar" : "reclamado");
      var con = Object.keys(a.partes).filter(function (id) { return id !== yo.id; })
        .map(function (id) { return nombres[id]; });
      lineas.push({ id: a.id, nombre: a.nombre, montoCentavos: mio, tipo: tipo, entre: entre, con: con });
    });
    var consumo = c.miSubtotalCentavos;
    var propinaCentavos = calcularPropina(consumo, propina);
    return {
      lineas: lineas, consumoCentavos: consumo, propinaCentavos: propinaCentavos,
      totalCentavos: consumo + propinaCentavos
    };
  }

  function claveCobro(idMesa) { return "mesa-" + idMesa + "-cobro"; }

  function cobroActual(idMesa) {
    try { return JSON.parse(sessionStorage.getItem(claveCobro(idMesa))); } catch (e) { return null; }
  }

  /*
   * R5 y R9: al tocar "Listo" se genera un cobro con monto fijo y la selección
   * queda bloqueada. Aquí solo se simula; el cobro CoDi real lo hace el backend con Pey.
   * Para probar el error, abre la página con ?fallo=cobro.
   */
  function generarCobro(idMesa, mesa, yo, propina) {
    if (new URLSearchParams(window.location.search).get("fallo") === "cobro") {
      throw { tipo: "cobro-no-generado" };
    }
    var t = total(idMesa, mesa, yo, propina);
    if (t.consumoCentavos <= 0) throw { tipo: "sin-consumo" };
    var ahora = Date.now();
    var cobro = {
      id: "cobro-simulado-" + ahora, consumoCentavos: t.consumoCentavos,
      propinaCentavos: t.propinaCentavos, totalCentavos: t.totalCentavos,
      propina: propina, creadoEn: ahora, venceEn: ahora + 10 * 60 * 1000
    };
    sessionStorage.setItem(claveCobro(idMesa), JSON.stringify(cobro));
    return cobro;
  }

  function cancelarCobro(idMesa) { sessionStorage.removeItem(claveCobro(idMesa)); }

  window.MESA_BACKEND_SIMULADO = {
    cuenta: cuenta, alternar: alternar, total: total,
    cobroActual: cobroActual, generarCobro: generarCobro, cancelarCobro: cancelarCobro
  };
})();
