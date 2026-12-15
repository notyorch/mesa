/*
 * BACKEND SIMULADO. Solo existe mientras no haya backend real (#6, #7, #8).
 *
 * Es una API pequeña en memoria con las reglas R1 a R5 y R9 (AGENTS.md §3.2),
 * para que la pantalla del comensal NO calcule partes: solo muestra lo que
 * devuelve. Se usa de dos formas con el mismo código:
 *
 *   1. En el servidor local (comensal/servidor-local.js): el estado vive en la
 *      memoria del servidor y lo comparten todos los celulares que entren.
 *   2. En el navegador, si no hay servidor: el estado vive en sessionStorage
 *      de esa pestaña (sirve para abrir index.html solo, sin otros celulares).
 *
 *   R1  Un artículo reclamado por k comensales se divide en partes iguales entre esos k.
 *   R2  Lo marcado `paraToda` entra a todos los comensales.
 *   R3  Lo que nadie reclama se reparte en partes iguales entre todos los comensales.
 *   R4  Propina: 10% por omisión, editable, nunca negativa.
 *   R5  Un cobro por comensal, con monto fijo.
 *   R8  (propuesto) El centavo sobrante lo absorbe el primero que reclamó.
 *   R9  (propuesto) Al generar el cobro, la selección de esa persona se bloquea.
 *
 * Rutas (las mismas que tendría el backend real, por decidir en #6):
 *   GET    /api/mesas/:mesa
 *   POST   /api/mesas/:mesa/comensales      { id, nombre }
 *   GET    /api/mesas/:mesa/cuenta?yo=ID
 *   POST   /api/mesas/:mesa/reclamos        { yo, articulo }
 *   POST   /api/mesas/:mesa/total           { yo, propina }
 *   POST   /api/mesas/:mesa/cobros          { yo, propina }
 *   GET    /api/mesas/:mesa/cobros/:yo
 *   DELETE /api/mesas/:mesa/cobros/:yo
 *
 * Todo en centavos enteros. Se borra al conectar el backend real.
 */
(function (raiz) {
  "use strict";

  function clonar(x) { return JSON.parse(JSON.stringify(x)); }

  function repartir(montoCentavos, ids) {
    var base = Math.floor(montoCentavos / ids.length);
    var sobrante = montoCentavos - base * ids.length;
    var partes = {};
    ids.forEach(function (id, i) { partes[id] = base + (i === 0 ? sobrante : 0); });
    return partes;
  }

  function calcularPropina(consumoCentavos, propina) {
    if (propina && propina.tipo === "porcentaje" && Number.isInteger(propina.valor) &&
        propina.valor >= 0 && propina.valor <= 100) {
      return Math.round(consumoCentavos * propina.valor / 100);
    }
    if (propina && propina.tipo === "monto" && Number.isInteger(propina.centavos) &&
        propina.centavos >= 0 && propina.centavos <= 10000000) {
      return propina.centavos;
    }
    return null;
  }

  /*
   * almacen: { leer(idMesa) -> estado | null, guardar(idMesa, estado) }
   * datos:   { mesas: { "7": {...} } }  (datos-prueba.js)
   */
  function crearManejador(almacen, datos) {

    function estadoDe(idMesa) {
      var e = almacen.leer(idMesa);
      if (e) return e;
      var base = datos.mesas[idMesa];
      if (!base) return null;
      e = { mesa: clonar(base), reclamos: clonar(base.reclamos || {}), unidos: [], cobros: {} };
      almacen.guardar(idMesa, e);
      return e;
    }

    function comensalesDe(e) { return e.mesa.comensales.concat(e.unidos); }

    function buscarYo(e, idYo) {
      var todos = comensalesDe(e);
      for (var i = 0; i < todos.length; i++) if (todos[i].id === idYo) return todos[i];
      return null;
    }

    /* Cuenta de la mesa vista por el comensal `yo`, con las partes ya calculadas. */
    function cuenta(e, yo) {
      var comensales = comensalesDe(e);
      var todos = comensales.map(function (c) { return c.id; });
      var miSubtotal = 0;
      var articulos = e.mesa.articulos.map(function (a) {
        var quienes = e.reclamos[a.id] || [];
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
        numero: e.mesa.numero, estado: e.mesa.estado,
        comensales: comensales, articulos: articulos,
        miSubtotalCentavos: miSubtotal,
        bloqueado: !!e.cobros[yo.id]
      };
    }

    function total(e, yo, propina) {
      var c = cuenta(e, yo);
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
      if (propinaCentavos === null) return null;
      return { lineas: lineas, consumoCentavos: consumo, propinaCentavos: propinaCentavos,
               totalCentavos: consumo + propinaCentavos };
    }

    function r(status, cuerpo) { return { status: status, cuerpo: cuerpo }; }
    function error(status, clave) { return r(status, { error: clave }); }

    /* Punto de entrada: igual que un servidor HTTP, sin red. */
    function manejar(metodo, ruta, consulta, cuerpo) {
      var m = /^\/api\/mesas\/([^/]+)(?:\/([a-z]+))?(?:\/([^/]+))?$/.exec(ruta);
      if (!m) return error(404, "ruta-desconocida");
      var idMesa = decodeURIComponent(m[1]), recurso = m[2] || "", sub = m[3] ? decodeURIComponent(m[3]) : "";
      var e = estadoDe(idMesa);
      if (!e) return error(404, "mesa-no-encontrada");
      cuerpo = cuerpo || {};
      consulta = consulta || {};

      if (metodo === "GET" && !recurso) {
        return r(200, { numero: e.mesa.numero, estado: e.mesa.estado, comensales: comensalesDe(e) });
      }
      if (e.mesa.estado !== "abierta") return error(409, "mesa-cerrada");

      if (metodo === "POST" && recurso === "comensales") {
        var id = String(cuerpo.id || ""), nombre = String(cuerpo.nombre || "").trim().replace(/\s+/g, " ");
        if (!/^[\w-]{1,40}$/.test(id) || nombre.length < 1 || nombre.length > 30) return error(400, "datos-invalidos");
        var ya = buscarYo(e, id);
        if (ya) return r(200, ya);
        var mayor = comensalesDe(e).reduce(function (n, c) { return Math.max(n, c.orden); }, 0);
        var nuevo = { id: id, nombre: nombre, orden: mayor + 1 };
        e.unidos.push(nuevo);
        almacen.guardar(idMesa, e);
        return r(201, nuevo);
      }

      if (recurso === "cuenta" && metodo === "GET") {
        var yoC = buscarYo(e, consulta.yo);
        return yoC ? r(200, cuenta(e, yoC)) : error(404, "no-unido");
      }

      if (recurso === "reclamos" && metodo === "POST") {
        var yoR = buscarYo(e, cuerpo.yo);
        if (!yoR) return error(404, "no-unido");
        if (e.cobros[yoR.id]) return error(409, "seleccion-bloqueada");
        var art = e.mesa.articulos.filter(function (a) { return a.id === cuerpo.articulo; })[0];
        if (!art || art.paraToda) return error(400, "articulo-invalido");
        var lista = e.reclamos[art.id] || [];
        var i = lista.indexOf(yoR.id);
        if (i >= 0) lista.splice(i, 1); else lista.push(yoR.id);
        e.reclamos[art.id] = lista;
        almacen.guardar(idMesa, e);
        return r(200, cuenta(e, yoR));
      }

      if (recurso === "total" && metodo === "POST") {
        var yoT = buscarYo(e, cuerpo.yo);
        if (!yoT) return error(404, "no-unido");
        var t = total(e, yoT, cuerpo.propina);
        return t ? r(200, t) : error(400, "propina-invalida");
      }

      if (recurso === "cobros") {
        if (metodo === "POST") {
          var yoG = buscarYo(e, cuerpo.yo);
          if (!yoG) return error(404, "no-unido");
          if (cuerpo.fallo) return error(502, "cobro-no-generado"); /* solo para probar el error */
          var tg = total(e, yoG, cuerpo.propina);
          if (!tg) return error(400, "propina-invalida");
          if (tg.consumoCentavos <= 0) return error(400, "sin-consumo");
          var ahora = Date.now();
          var cobro = {
            id: "cobro-simulado-" + ahora + "-" + yoG.id, consumoCentavos: tg.consumoCentavos,
            propinaCentavos: tg.propinaCentavos, totalCentavos: tg.totalCentavos,
            propina: cuerpo.propina, creadoEn: ahora, venceEn: ahora + 10 * 60 * 1000,
            /* El enlace de pago real lo devolverá Pey (#3, #8). Mientras tanto no hay enlace ni QR. */
            enlace: null, simulado: true
          };
          e.cobros[yoG.id] = cobro;
          almacen.guardar(idMesa, e);
          return r(201, cobro);
        }
        if (metodo === "GET") {
          return e.cobros[sub] ? r(200, e.cobros[sub]) : error(404, "sin-cobro");
        }
        if (metodo === "DELETE") {
          delete e.cobros[sub];
          almacen.guardar(idMesa, e);
          return r(200, { ok: true });
        }
      }
      return error(404, "ruta-desconocida");
    }

    return { manejar: manejar };
  }

  var api = { crearManejador: crearManejador };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else raiz.MESA_BACKEND_SIMULADO = api;
})(typeof window !== "undefined" ? window : globalThis);
