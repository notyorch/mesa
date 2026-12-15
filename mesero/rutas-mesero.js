/*
 * RUTAS DEL MESERO (backend simulado). Solo existe mientras no haya backend real
 * (#6, #7, #9, #10). Extiende el manejador de comensal/backend-simulado.js SIN
 * modificarlo: atiende primero sus rutas y, si no son suyas, delega en el de Bella.
 *
 * Lo que agrega (todo en centavos enteros):
 *
 *   GET    /api/mesas                              lista de mesas (resumen)
 *   POST   /api/mesas                { numero? }   abre una mesa vacia
 *   POST   /api/mesas/:mesa/articulos   { nombre, montoCentavos }   captura un platillo
 *   DELETE /api/mesas/:mesa/articulos/:id          quita un platillo
 *   GET    /api/mesas/:mesa/panel                  todo lo que muestra el panel
 *   POST   /api/mesas/:mesa/entrada     { abierta } abre o cierra la entrada de comensales
 *   POST   /api/mesas/:mesa/cobros/:yo/tradicional { medio }  cobro en efectivo o tarjeta (R7, #10)
 *   POST   /api/mesas/:mesa/cerrar                 cierra la mesa solo al 100% (R6)
 *
 * Solo para desarrollo (opciones.simular = true; la interfaz los muestra con ?dev=1):
 *   POST   /api/mesas/:mesa/cobros/:yo/simular-pago   hace de cuenta que llego el webhook
 *   POST   /api/mesas/:mesa/cobros/:yo/vencer         hace de cuenta que pasaron 10 minutos
 *
 * "Pagado" real depende del webhook de Pey (#9); aqui solo se simula para poder
 * construir y probar el panel. Nada de esto debe presentarse como pago real.
 *
 * Estados de un comensal en el panel:
 *   eligiendo  no ha generado su cobro
 *   pendiente  tiene cobro y aun no vence
 *   vencido    paso su plazo sin pagar (falta)
 *   pagado     pago por CoDi (webhook) o el mesero lo cobro de forma tradicional
 */
(function (raiz) {
  "use strict";

  var MAX_ARTICULOS = 60;
  var MAX_CENTAVOS = 100000000; /* $1,000,000.00 */

  function clonar(x) { return JSON.parse(JSON.stringify(x)); }
  function r(status, cuerpo) { return { status: status, cuerpo: cuerpo }; }
  function error(status, clave) { return r(status, { error: clave }); }

  /*
   * almacen:  { leer(id), guardar(id, estado), ids?() }  (el mismo que usa el manejador base)
   * datos:    datos-prueba.js
   * base:     manejador de backend-simulado.js
   * opciones: { simular: boolean, ahora: () => ms }
   */
  function crearManejador(almacen, datos, base, opciones) {
    opciones = opciones || {};
    var ahora = opciones.ahora || function () { return Date.now(); };

    /* Lee la mesa y, si es la primera vez, la guarda de inmediato con su hora de apertura. */
    function estadoDe(idMesa) {
      var e = almacen.leer(idMesa);
      var cambio = false;
      if (!e) {
        var b = datos.mesas[idMesa];
        if (!b) return null;
        e = { mesa: clonar(b), reclamos: clonar(b.reclamos || {}), unidos: [], cobros: {} };
        cambio = true;
      }
      if (!e.meta) { e.meta = { abiertaEn: ahora(), entradaCerrada: false, cerradaEn: null }; cambio = true; }
      if (cambio) almacen.guardar(idMesa, e);
      return e;
    }

    function comensalesDe(e) { return e.mesa.comensales.concat(e.unidos); }
    function hayCobros(e) { return Object.keys(e.cobros).length > 0; }

    function estadoCobro(c, t) {
      if (!c) return "eligiendo";
      if (c.pagadoEn || c.tradicional) return "pagado";
      return c.venceEn <= t ? "vencido" : "pendiente";
    }

    function idsDeMesas() {
      var ids = Object.keys(datos.mesas);
      if (almacen.ids) almacen.ids().forEach(function (id) { if (ids.indexOf(id) < 0) ids.push(id); });
      return ids;
    }

    /* Cuenta de un comensal, calculada por el manejador de Bella (no se repite el reparto aqui). */
    function cuentaDe(idMesa, idComensal) {
      var res = base.manejar("GET", "/api/mesas/" + encodeURIComponent(idMesa) + "/cuenta", { yo: idComensal }, {});
      return res.status === 200 ? res.cuerpo : null;
    }

    function panel(idMesa, e) {
      var t = ahora();
      var comensales = comensalesDe(e).slice().sort(function (a, b) { return a.orden - b.orden; });
      var consumoCuenta = e.mesa.articulos.reduce(function (n, a) { return n + a.montoCentavos; }, 0);
      var propinas = 0, pagado = 0, enEspera = 0, sumaConsumoCobros = 0, conCobro = 0, faltantes = 0;

      var filas = comensales.map(function (c) {
        var cobro = e.cobros[c.id] || null;
        var estado = estadoCobro(cobro, t);
        var cuenta = cuentaDe(idMesa, c.id);
        var platillos = [];
        if (cuenta) {
          cuenta.articulos.forEach(function (a) {
            var parte = a.partes[c.id];
            if (parte) platillos.push({ nombre: a.nombre, entre: Object.keys(a.partes).length, montoCentavos: parte });
          });
        }
        if (cobro) {
          conCobro += 1;
          propinas += cobro.propinaCentavos;
          sumaConsumoCobros += cobro.consumoCentavos;
          if (estado === "pagado") pagado += cobro.totalCentavos;
          else if (estado === "pendiente") enEspera += cobro.totalCentavos;
          else faltantes += 1;
        }
        return {
          id: c.id, nombre: c.nombre, orden: c.orden, estado: estado,
          platillos: platillos,
          consumoCentavos: cuenta ? cuenta.miSubtotalCentavos : 0,
          montoCentavos: cobro ? cobro.totalCentavos : null,
          venceEn: cobro ? cobro.venceEn : null,
          pagadoEn: cobro ? (cobro.pagadoEn || null) : null,
          medio: cobro && cobro.tradicional ? cobro.tradicional : null
        };
      });

      var meta = consumoCuenta + propinas;
      var falta = Math.max(0, meta - pagado);
      var sinCobro = Math.max(0, meta - pagado - enEspera);
      var todosCobrados = comensales.length > 0 && conCobro === comensales.length;
      var desajuste = todosCobrados && sumaConsumoCobros !== consumoCuenta;
      var todosPagados = comensales.length > 0 && filas.every(function (f) { return f.estado === "pagado"; });
      var cerrada = e.mesa.estado !== "abierta";

      return {
        numero: e.mesa.numero, estado: e.mesa.estado,
        abiertaEn: e.meta.abiertaEn, cerradaEn: e.meta.cerradaEn,
        entradaCerrada: !!e.meta.entradaCerrada,
        hayCobros: hayCobros(e),
        articulos: e.mesa.articulos.map(function (a) {
          return { id: a.id, nombre: a.nombre, montoCentavos: a.montoCentavos, paraToda: !!a.paraToda,
                   reclamadoPor: (e.reclamos[a.id] || []).slice() };
        }),
        comensales: filas,
        consumoCentavos: consumoCuenta,
        propinasCentavos: propinas,
        metaCentavos: meta,
        pagadoCentavos: pagado,
        enEsperaCentavos: enEspera,
        sinCobroCentavos: sinCobro,
        faltaCentavos: falta,
        faltantes: faltantes,
        desajuste: desajuste,
        puedeCerrar: !cerrada && todosPagados && falta === 0 && meta > 0
      };
    }

    function validarNombre(texto) {
      var s = String(texto || "").trim().replace(/\s+/g, " ");
      return s.length >= 1 && s.length <= 40 ? s : null;
    }

    function siguienteNumero() {
      var mayor = 10;
      idsDeMesas().forEach(function (id) { if (/^\d+$/.test(id)) mayor = Math.max(mayor, parseInt(id, 10)); });
      return mayor + 1;
    }

    function manejar(metodo, ruta, consulta, cuerpo) {
      cuerpo = cuerpo || {};

      /* ---- /api/mesas (lista y alta) ---- */
      if (ruta === "/api/mesas") {
        if (metodo === "GET") {
          var lista = idsDeMesas().map(function (id) {
            var e = estadoDe(id);
            if (!e) return null;
            var p = panel(id, e);
            return { id: id, numero: p.numero, estado: p.estado, comensales: p.comensales.length,
                     articulos: p.articulos.length, consumoCentavos: p.consumoCentavos, metaCentavos: p.metaCentavos,
                     pagadoCentavos: p.pagadoCentavos, faltaCentavos: p.faltaCentavos, faltantes: p.faltantes };
          }).filter(Boolean).sort(function (a, b) { return a.numero - b.numero; });
          return r(200, lista);
        }
        if (metodo === "POST") {
          var nombre = cuerpo.numero === undefined || cuerpo.numero === "" ? String(siguienteNumero()) : String(cuerpo.numero).trim();
          if (!/^[\w-]{1,20}$/.test(nombre)) return error(400, "datos-invalidos");
          if (idsDeMesas().indexOf(nombre) >= 0) return r(409, { error: "mesa-existe", id: nombre });
          var nueva = { mesa: { numero: /^\d+$/.test(nombre) ? parseInt(nombre, 10) : nombre, estado: "abierta",
                                articulos: [], comensales: [], reclamos: {} },
                        reclamos: {}, unidos: [], cobros: {},
                        meta: { abiertaEn: ahora(), entradaCerrada: false, cerradaEn: null } };
          almacen.guardar(nombre, nueva);
          return r(201, { id: nombre, numero: nueva.mesa.numero });
        }
        return error(405, "metodo-no-permitido");
      }

      var m = /^\/api\/mesas\/([^/]+)\/([a-z-]+)(?:\/([^/]+))?(?:\/([a-z-]+))?$/.exec(ruta);
      if (!m) return base.manejar(metodo, ruta, consulta, cuerpo);
      var idMesa = decodeURIComponent(m[1]), recurso = m[2], sub = m[3] ? decodeURIComponent(m[3]) : "", accion = m[4] || "";

      var propia = ["articulos", "panel", "entrada", "cerrar"].indexOf(recurso) >= 0 ||
                   (recurso === "cobros" && accion) ||
                   (recurso === "comensales" && metodo === "POST");
      if (!propia) return base.manejar(metodo, ruta, consulta, cuerpo);

      var e = estadoDe(idMesa);
      if (!e) return error(404, "mesa-no-encontrada");
      var t = ahora();

      /* Un comensal nuevo no puede entrar si el mesero cerro la entrada. Los que ya estaban, si. */
      if (recurso === "comensales") {
        var yaEsta = comensalesDe(e).some(function (c) { return c.id === String(cuerpo.id || ""); });
        if (e.meta.entradaCerrada && !yaEsta && e.mesa.estado === "abierta") return error(409, "entrada-cerrada");
        return base.manejar(metodo, ruta, consulta, cuerpo);
      }

      if (recurso === "panel" && metodo === "GET") return r(200, panel(idMesa, e));

      if (e.mesa.estado !== "abierta") return error(409, "mesa-cerrada");

      if (recurso === "articulos") {
        if (metodo === "POST") {
          if (hayCobros(e)) return error(409, "hay-cobros");
          var nom = validarNombre(cuerpo.nombre);
          var monto = cuerpo.montoCentavos;
          if (!nom || !Number.isInteger(monto) || monto < 1 || monto > MAX_CENTAVOS) return error(400, "datos-invalidos");
          if (e.mesa.articulos.length >= MAX_ARTICULOS) return error(409, "demasiados-articulos");
          var mayor = e.mesa.articulos.reduce(function (n, a) { var k = parseInt(String(a.id).replace(/\D/g, ""), 10) || 0; return Math.max(n, k); }, 0);
          var art = { id: "a" + (mayor + 1), nombre: nom, montoCentavos: monto };
          e.mesa.articulos.push(art);
          almacen.guardar(idMesa, e);
          return r(201, art);
        }
        if (metodo === "DELETE") {
          if (hayCobros(e)) return error(409, "hay-cobros");
          var antes = e.mesa.articulos.length;
          e.mesa.articulos = e.mesa.articulos.filter(function (a) { return a.id !== sub; });
          if (e.mesa.articulos.length === antes) return error(404, "articulo-no-encontrado");
          delete e.reclamos[sub];
          almacen.guardar(idMesa, e);
          return r(200, { ok: true });
        }
        return error(405, "metodo-no-permitido");
      }

      if (recurso === "entrada" && metodo === "POST") {
        if (typeof cuerpo.abierta !== "boolean") return error(400, "datos-invalidos");
        e.meta.entradaCerrada = !cuerpo.abierta;
        almacen.guardar(idMesa, e);
        return r(200, { entradaCerrada: e.meta.entradaCerrada });
      }

      if (recurso === "cobros" && metodo === "POST") {
        var cobro = e.cobros[sub];
        if (!cobro) return error(404, "sin-cobro");
        if (accion === "tradicional") {
          if (cuerpo.medio !== "efectivo" && cuerpo.medio !== "tarjeta") return error(400, "datos-invalidos");
          if (cobro.tradicional) return r(200, cobro);
          if (estadoCobro(cobro, t) !== "vencido") return error(409, "cobro-no-vencido");
          cobro.tradicional = cuerpo.medio;
          cobro.pagadoEn = t;
          almacen.guardar(idMesa, e);
          return r(200, cobro);
        }
        if (accion === "simular-pago" || accion === "vencer") {
          if (!opciones.simular) return error(404, "ruta-desconocida");
          if (estadoCobro(cobro, t) === "pagado") return r(200, cobro);
          if (accion === "simular-pago") { cobro.pagadoEn = t; cobro.simulado = true; }
          else cobro.venceEn = t - 1000;
          almacen.guardar(idMesa, e);
          return r(200, cobro);
        }
        return error(404, "ruta-desconocida");
      }

      if (recurso === "cerrar" && metodo === "POST") {
        var p = panel(idMesa, e);
        if (!p.puedeCerrar) return r(409, { error: "mesa-no-cubierta", faltaCentavos: p.faltaCentavos });
        e.mesa.estado = "cerrada";
        e.meta.cerradaEn = t;
        almacen.guardar(idMesa, e);
        return r(200, { ok: true, cerradaEn: t });
      }

      return base.manejar(metodo, ruta, consulta, cuerpo);
    }

    return { manejar: manejar };
  }

  var api = { crearManejador: crearManejador };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else raiz.MESA_RUTAS_MESERO = api;
})(typeof window !== "undefined" ? window : globalThis);
