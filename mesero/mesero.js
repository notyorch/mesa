/*
 * Panel del mesero.
 *   #16  Abrir la mesa, capturar la cuenta y mostrar el QR.
 *   #17  Estado de la mesa en tiempo real, faltante y cierre.
 *
 * Datos: hoy vienen de la API simulada del servidor local (comensal/servidor-local.js
 * + mesero/rutas-mesero.js). Todo el contacto con los datos pasa por `llamar`; con el
 * backend real (#6) solo cambian las rutas. Las pantallas no calculan nada de dinero:
 * muestran lo que devuelve el backend, en centavos, con Mesa.dineroDeCentavos.
 * Textos: copiados de diseno/contenido.md (seccion "Panel del mesero").
 *
 * Con ?dev=1 aparecen botones para simular el pago y el vencimiento de un cobro.
 * Sirven para probar el panel mientras no llegue el webhook de Pey (#9): NO son pagos reales.
 */
(function () {
  "use strict";

  var params = new URLSearchParams(window.location.search);
  var idMesa = params.get("mesa");
  var DEV = params.get("dev") === "1";
  var INTERVALO_MS = 2000;

  var vista = document.getElementById("vista");
  var red = document.getElementById("red");
  var avisos = document.getElementById("avisos");
  var anuncios = document.getElementById("anuncios");

  /* ---------- Acceso a datos ---------- */
  function llamar(metodo, ruta, cuerpo) {
    return fetch(ruta, {
      method: metodo, cache: "no-store",
      headers: cuerpo ? { "Content-Type": "application/json" } : {},
      body: cuerpo ? JSON.stringify(cuerpo) : undefined
    }).then(function (r) {
      return r.json().then(function (j) { return { status: r.status, cuerpo: j }; });
    }).then(function (r) {
      red.classList.add("oculto");
      if (r.status >= 400) return Promise.reject({ tipo: (r.cuerpo && r.cuerpo.error) || "error", status: r.status, cuerpo: r.cuerpo });
      return r.cuerpo;
    }, function () {
      red.classList.remove("oculto");
      return Promise.reject({ tipo: "red" });
    });
  }

  function rutaMesa(id) { return "/api/mesas/" + encodeURIComponent(id); }

  var api = {
    listarMesas: function () { return llamar("GET", "/api/mesas"); },
    abrirMesa: function (numero) { return llamar("POST", "/api/mesas", { numero: numero }); },
    panel: function (id) { return llamar("GET", rutaMesa(id) + "/panel"); },
    agregarArticulo: function (id, nombre, montoCentavos) { return llamar("POST", rutaMesa(id) + "/articulos", { nombre: nombre, montoCentavos: montoCentavos }); },
    quitarArticulo: function (id, idArticulo) { return llamar("DELETE", rutaMesa(id) + "/articulos/" + encodeURIComponent(idArticulo)); },
    entrada: function (id, abierta) { return llamar("POST", rutaMesa(id) + "/entrada", { abierta: abierta }); },
    cobroTradicional: function (id, idComensal, medio) { return llamar("POST", rutaMesa(id) + "/cobros/" + encodeURIComponent(idComensal) + "/tradicional", { medio: medio }); },
    cerrar: function (id) { return llamar("POST", rutaMesa(id) + "/cerrar"); },
    /* Solo desarrollo (?dev=1) */
    simularPago: function (id, idComensal) { return llamar("POST", rutaMesa(id) + "/cobros/" + encodeURIComponent(idComensal) + "/simular-pago"); },
    vencerCobro: function (id, idComensal) { return llamar("POST", rutaMesa(id) + "/cobros/" + encodeURIComponent(idComensal) + "/vencer"); }
  };

  /* ---------- Utilidades ---------- */
  function el(etiqueta, clase, texto) {
    var nodo = document.createElement(etiqueta);
    if (clase) nodo.className = clase;
    if (texto !== undefined) nodo.textContent = texto;
    return nodo;
  }
  function icono(nombre) { var s = el("span"); s.setAttribute("data-icono", nombre); return s; }
  function conIcono(nodo, nombre) { nodo.insertBefore(icono(nombre), nodo.firstChild); return nodo; }
  function pintar(raiz) { Mesa.pintarIconos(raiz); }
  function dinero(c) { return Mesa.dineroDeCentavos(c); }

  function avatar(nombre, orden, chico) {
    var a = el("span", "m-avatar" + (chico ? " m-avatar--chico" : ""), Mesa.iniciales(nombre));
    a.setAttribute("data-color", String(Mesa.colorAvatar(orden)));
    a.setAttribute("aria-hidden", "true");
    return a;
  }

  /* 9:34 p. m. (formato de 12 horas de Mexico, tal como pide contenido.md) */
  function hora12(ms) {
    var d = new Date(ms), h = d.getHours(), m = d.getMinutes();
    return (h % 12 || 12) + ":" + (m < 10 ? "0" : "") + m + " " + (h >= 12 ? "p. m." : "a. m.");
  }
  function relativo(ms) {
    var s = Math.max(0, Math.floor((Date.now() - ms) / 1000));
    if (s < 60) return "hace unos segundos";
    var min = Math.floor(s / 60);
    return min < 60 ? "hace " + min + " min" : "hace " + Math.floor(min / 60) + " h";
  }
  function mmss(ms) {
    var s = Math.max(0, Math.ceil(ms / 1000));
    return Math.floor(s / 60) + ":" + (s % 60 < 10 ? "0" : "") + (s % 60);
  }
  function comensalesTexto(n) { return n === 0 ? "Sin comensales" : (n === 1 ? "1 comensal" : n + " comensales"); }
  function fraccion(n) { return ({ 2: "½", 3: "⅓", 4: "¼", 5: "⅕", 6: "⅙" })[n] || "1/" + n; }

  function parsearMonto(texto) {
    var s = String(texto).trim().replace(/^\$/, "").replace(/,/g, "");
    if (!/^\d{1,7}(\.\d{1,2})?$/.test(s)) return null;
    var p = s.split(".");
    var c = parseInt(p[0], 10) * 100 + (p[1] ? parseInt((p[1] + "0").slice(0, 2), 10) : 0);
    return c >= 1 ? c : null;
  }

  function anunciar(texto) { anuncios.textContent = ""; setTimeout(function () { anuncios.textContent = texto; }, 50); }

  function aviso(tipo, nombreIcono, texto) {
    var a = el("div", "m-aviso" + (tipo ? " m-aviso--" + tipo : ""));
    a.setAttribute("role", tipo === "error" ? "alert" : "status");
    a.appendChild(icono(nombreIcono));
    a.appendChild(el("p", "m-aviso__texto", texto));
    avisos.appendChild(a);
    pintar(a);
    if (tipo !== "error") setTimeout(function () { if (a.parentNode) a.parentNode.removeChild(a); }, 4000);
    return a;
  }

  /* ---------- Tema ---------- */
  var TEMA_COLOR = { dia: "#f6f1ff", noche: "#130b24" };
  function botonTema() {
    var b = el("button", "m-boton m-boton--secundario m-boton--mesero boton-icono");
    b.setAttribute("aria-label", "Cambiar tema");
    function pintarBoton() {
      var oscuro = document.documentElement.getAttribute("data-theme") === "noche";
      b.textContent = "";
      b.appendChild(icono(oscuro ? "sol" : "luna"));
      pintar(b);
    }
    b.addEventListener("click", function () {
      var siguiente = document.documentElement.getAttribute("data-theme") === "noche" ? "dia" : "noche";
      Mesa.tema(siguiente);
      document.querySelector('meta[name="theme-color"]').setAttribute("content", TEMA_COLOR[siguiente]);
      pintarBoton();
    });
    pintarBoton();
    return b;
  }

  function limpiarVista() { vista.textContent = ""; vista.removeAttribute("aria-busy"); }

  /* =====================================================================
   * Pantalla: lista de mesas y abrir una mesa
   * ===================================================================== */
  function pantallaInicio() {
    limpiarVista();
    var cont = el("main", "inicio");
    var cab = el("div", "panel__barra");
    cab.style.cssText = "border:0;background:none;padding:0";
    cab.appendChild(el("h1", "mesero-titulo", "Mesas"));
    cab.lastChild.style.marginRight = "auto";
    cab.appendChild(botonTema());
    cont.appendChild(cab);
    cont.appendChild(el("p", "mesero-cuerpo", "Abre una mesa para capturar la cuenta y compartir su QR."));

    var form = el("form", "abrir");
    form.setAttribute("novalidate", "");
    var campo = el("label", "m-campo");
    campo.appendChild(el("span", "m-campo__etiqueta", "Número o nombre de la mesa"));
    var caja = el("span", "m-campo__caja");
    var entrada = el("input", "m-campo__entrada m-campo__entrada--texto");
    entrada.type = "text"; entrada.maxLength = 20; entrada.autocomplete = "off";
    entrada.setAttribute("aria-describedby", "err-mesa");
    caja.appendChild(entrada);
    campo.appendChild(caja);
    var err = el("span", "m-ayuda m-ayuda--error oculto");
    err.id = "err-mesa";
    campo.appendChild(err);
    form.appendChild(campo);
    var boton = el("button", "m-boton m-boton--primario m-boton--mesero", "Abrir mesa");
    boton.type = "submit";
    form.appendChild(boton);
    cont.appendChild(form);

    var lista = el("div", "mesas");
    lista.setAttribute("aria-label", "Mesas");
    cont.appendChild(lista);
    vista.appendChild(cont);
    pintar(cont);

    function mostrarError(texto) {
      err.textContent = "";
      err.appendChild(icono("error"));
      err.appendChild(document.createTextNode(texto));
      err.classList.remove("oculto");
      entrada.setAttribute("aria-invalid", "true");
      pintar(err);
    }

    form.addEventListener("submit", function (ev) {
      ev.preventDefault();
      var numero = entrada.value.trim();
      err.classList.add("oculto"); entrada.removeAttribute("aria-invalid");
      if (!numero) { mostrarError("Escribe el número de la mesa."); entrada.focus(); return; }
      if (!/^[\w-]{1,20}$/.test(numero)) { mostrarError("Usa solo letras, números y guion."); entrada.focus(); return; }
      boton.setAttribute("aria-busy", "true"); boton.disabled = true;
      api.abrirMesa(numero).then(function (r) { irAMesa(r.id); }, function (e) {
        if (e.tipo === "mesa-existe") { irAMesa(e.cuerpo.id); return; }
        boton.removeAttribute("aria-busy"); boton.disabled = false;
        mostrarError("No se guardó. Revisa tu conexión e intenta otra vez.");
      });
    });

    function tarjeta(m) {
      var art = el("article", "m-mesa");
      art.setAttribute("data-estado", m.estado === "abierta" ? "abierta" : "cerrada");
      var cabeza = el("div", "m-mesa__cabeza");
      cabeza.appendChild(el("h2", "m-mesa__nombre", "Mesa " + m.numero));
      var chip;
      if (m.estado !== "abierta") chip = conIcono(el("span", "m-estado m-estado--grande m-estado--neutro", "Cerrada"), "check");
      else if (m.faltantes > 0) chip = conIcono(el("span", "m-estado m-estado--grande m-estado--faltante", m.faltantes === 1 ? "1 faltante" : m.faltantes + " faltantes"), "alerta");
      else chip = conIcono(el("span", "m-estado m-estado--grande m-estado--neutro", "Abierta"), "mesa");
      cabeza.appendChild(chip);
      art.appendChild(cabeza);
      art.appendChild(el("p", "m-mesa__meta m-monto", comensalesTexto(m.comensales) + " · cuenta " + dinero(m.consumoCentavos)));
      var pie = el("div", "m-mesa__pie");
      pie.appendChild(el("span"));
      var a = el("a", "m-boton m-boton--secundario m-boton--mesero", "Ver mesa");
      a.href = "index.html?mesa=" + encodeURIComponent(m.id) + (DEV ? "&dev=1" : "");
      pie.appendChild(a);
      art.appendChild(pie);
      return art;
    }

    function cargar() {
      return api.listarMesas().then(function (mesas) {
        lista.textContent = "";
        if (!mesas.length) lista.appendChild(el("p", "m-nota", "Todavía no hay mesas abiertas."));
        mesas.forEach(function (m) { lista.appendChild(tarjeta(m)); });
        pintar(lista);
      }, function () {});
    }
    cargar();
    setInterval(function () { if (!document.hidden) cargar(); }, 5000);
    entrada.focus();
  }

  function irAMesa(id) {
    window.location.href = "index.html?mesa=" + encodeURIComponent(id) + (DEV ? "&dev=1" : "");
  }

  /* =====================================================================
   * Pantalla: panel de una mesa
   * ===================================================================== */
  var estado = {
    ultimo: null, firmas: {}, previos: null,
    alertas: {}, qrVisible: params.get("qr") === "1", cerrando: false, errorCierre: false, enCurso: false
  };
  var R = {}; /* regiones del panel */

  function region(clave, datos, fn) {
    var f = JSON.stringify(datos);
    if (estado.firmas[clave] === f) return;
    estado.firmas[clave] = f;
    fn();
  }
  function forzar(clave) { delete estado.firmas[clave]; if (estado.ultimo) dibujar(estado.ultimo); }

  function urlDeLaMesa() {
    return window.location.origin + "/comensal/index.html?mesa=" + encodeURIComponent(idMesa);
  }

  function pantallaMesa() {
    limpiarVista();
    vista.setAttribute("aria-busy", "true");
    var panel = el("div", "panel");
    R.barra = el("header", "panel__barra");
    var cuerpo = el("main", "panel__cuerpo");
    var izq = el("div", "panel__col");
    var der = el("div", "panel__col");
    R.progreso = el("div");
    R.alertas = el("div"); R.alertas.style.cssText = "display:grid;gap:var(--espacio-3)";
    var cabLista = el("div"); cabLista.style.cssText = "display:flex;align-items:center;gap:var(--espacio-4);flex-wrap:wrap";
    cabLista.appendChild(el("p", "titulo-lista", "Comensales"));
    cabLista.firstChild.style.marginRight = "auto";
    R.entrada = el("div"); R.entrada.style.cssText = "display:flex;align-items:center;gap:var(--espacio-3);flex-wrap:wrap";
    cabLista.appendChild(R.entrada);
    R.ayudaEntrada = el("p", "m-ayuda oculto");
    R.lista = el("ul", "m-lista");
    R.lista.setAttribute("aria-label", "Comensales de la mesa " + idMesa);
    R.vacio = el("div");
    izq.appendChild(R.progreso); izq.appendChild(R.alertas); izq.appendChild(cabLista);
    izq.appendChild(R.ayudaEntrada); izq.appendChild(R.lista); izq.appendChild(R.vacio);
    R.qr = el("section", "cuenta oculto"); R.qr.setAttribute("aria-label", "QR de la mesa");
    R.cuenta = el("section", "cuenta"); R.cuenta.setAttribute("aria-label", "La cuenta");
    /* La cuenta se redibuja con cada cambio; el formulario de captura vive aparte para no perder el foco al escribir. */
    R.cuentaDatos = el("div"); R.cuentaDatos.style.cssText = "display:grid;gap:var(--espacio-3)";
    R.cuenta.appendChild(R.cuentaDatos);
    der.appendChild(R.qr); der.appendChild(R.cuenta);
    cuerpo.appendChild(izq); cuerpo.appendChild(der);
    panel.appendChild(R.barra); panel.appendChild(cuerpo);
    vista.appendChild(panel);
    construirCaptura();
    refrescar().then(function () { vista.removeAttribute("aria-busy"); }, function () {});
    setInterval(function () { if (!document.hidden) refrescar(); }, INTERVALO_MS);
    setInterval(tic, 1000);
  }

  function refrescar() {
    if (estado.enCurso) return Promise.resolve();
    estado.enCurso = true;
    return api.panel(idMesa).then(function (p) {
      estado.enCurso = false;
      dibujar(p);
    }, function (e) {
      estado.enCurso = false;
      if (e.tipo === "mesa-no-encontrada") pantallaNoExiste();
    });
  }

  function pantallaNoExiste() {
    limpiarVista();
    var d = el("div", "m-pantalla-estado"); d.setAttribute("role", "alert");
    var ic = el("span", "m-pantalla-estado__icono"); ic.style.cssText = "background:var(--error-fondo);color:var(--error)";
    ic.appendChild(icono("error")); d.appendChild(ic);
    d.appendChild(el("p", "m-pantalla-estado__titulo", "Esa mesa no existe"));
    d.appendChild(el("p", "m-pantalla-estado__texto", "Revisa el número o abre una mesa nueva."));
    var a = el("a", "m-boton m-boton--primario m-boton--mesero", "Ver las mesas"); a.href = "index.html";
    d.appendChild(a);
    vista.appendChild(d); pintar(d);
  }

  /* Avisos cuando algo cambia entre una revision y la siguiente */
  function detectarCambios(p) {
    var ahora = {};
    p.comensales.forEach(function (c) { ahora[c.id] = c; });
    if (estado.previos) {
      p.comensales.forEach(function (c) {
        var antes = estado.previos[c.id];
        if (!antes) { aviso("info", "persona", c.nombre + " entró a la mesa."); anunciar(c.nombre + " entró a la mesa."); return; }
        if (antes.estado !== "pagado" && c.estado === "pagado" && !c.medio) {
          aviso("exito", "pagado", c.nombre + " pagó su parte."); anunciar(c.nombre + " pagó su parte.");
        } else if (antes.estado !== "vencido" && c.estado === "vencido") {
          var t = "El cobro de " + c.nombre + " venció. Falta " + dinero(c.montoCentavos) + " para cerrar la mesa.";
          aviso("atencion", "alerta", t); anunciar(t);
        }
      });
    }
    estado.previos = ahora;
  }

  function dibujar(p) {
    var primera = !estado.ultimo;
    detectarCambios(p);
    estado.ultimo = p;
    var abierta = p.estado === "abierta";

    region("barra", { n: p.numero, c: p.comensales.length, a: p.abiertaEn, f: p.faltantes, e: p.estado }, function () { renderBarra(p); });
    region("entrada", { e: p.entradaCerrada, a: abierta }, function () { renderEntrada(p); });
    region("progreso", { m: p.metaCentavos, p: p.pagadoCentavos, w: p.enEsperaCentavos, f: p.faltaCentavos, c: p.comensales.length }, function () { renderProgreso(p); });
    region("alertas", { l: p.comensales.filter(function (c) { return c.estado === "vencido"; }).map(function (c) { return [c.id, c.nombre, c.montoCentavos, c.venceEn]; }), a: estado.alertas }, function () { renderAlertas(p); });
    region("lista", p.comensales.map(function (c) { return [c.id, c.estado, c.montoCentavos, c.pagadoEn, c.venceEn, c.medio, c.platillos]; }), function () { renderLista(p); });
    region("cuenta", { a: p.articulos, r: p.articulos.map(function (x) { return x.reclamadoPor.length; }), c: p.comensales.map(function (c) { return [c.id, c.nombre, c.orden]; }),
      m: p.metaCentavos, o: p.consumoCentavos, t: p.propinasCentavos, f: p.faltaCentavos, k: p.puedeCerrar, s: p.estado, x: p.cerradaEn, h: p.hayCobros, d: p.desajuste, z: estado.cerrando, e: estado.errorCierre, g: p.pagadoCentavos }, function () { renderCuenta(p); });
    actualizarCaptura(p);
    if (primera && p.articulos.length === 0 && R.campoNombre) R.campoNombre.focus();
  }

  /* ---------- Barra superior ---------- */
  function renderBarra(p) {
    var b = R.barra;
    b.textContent = "";
    var atras = el("a", "m-boton m-boton--fantasma m-boton--mesero", "Mesas");
    atras.href = "index.html" + (DEV ? "?dev=1" : "");
    conIcono(atras, "atras");
    b.appendChild(atras);
    b.appendChild(el("h1", "mesero-titulo", "Mesa " + p.numero));
    b.appendChild(el("p", "m-mesa__meta", comensalesTexto(p.comensales.length) + " · abierta " + hora12(p.abiertaEn)));
    b.lastChild.style.marginRight = "auto";
    if (p.estado !== "abierta") b.appendChild(conIcono(el("span", "m-estado m-estado--grande m-estado--neutro", "Cerrada"), "check"));
    else if (p.faltantes > 0) b.appendChild(conIcono(el("span", "m-estado m-estado--grande m-estado--faltante", p.faltantes === 1 ? "1 faltante" : p.faltantes + " faltantes"), "alerta"));
    if (p.estado === "abierta") {
      var qr = el("button", "m-boton m-boton--secundario m-boton--mesero", "QR de la mesa");
      conIcono(qr, "qr");
      qr.addEventListener("click", function () { estado.qrVisible = !estado.qrVisible; renderQR(); });
      b.appendChild(qr);
    }
    b.appendChild(botonTema());
    pintar(b);
    renderQR();
  }

  /* ---------- Entrada de comensales ---------- */
  function renderEntrada(p) {
    R.entrada.textContent = "";
    R.ayudaEntrada.classList.add("oculto");
    if (p.estado !== "abierta") return;
    if (p.entradaCerrada) R.entrada.appendChild(conIcono(el("span", "m-estado m-estado--grande m-estado--neutro", "Entrada cerrada"), "candado"));
    var btn = el("button", "m-boton m-boton--secundario m-boton--mesero", p.entradaCerrada ? "Abrir la entrada" : "Cerrar la entrada");
    conIcono(btn, p.entradaCerrada ? "persona" : "candado");
    btn.addEventListener("click", function () {
      btn.setAttribute("aria-busy", "true"); btn.disabled = true;
      api.entrada(idMesa, p.entradaCerrada).then(function () {
        var t = p.entradaCerrada ? "Entrada abierta." : "Entrada cerrada.";
        aviso("", "check", t); anunciar(t);
        return refrescar();
      }, function () { btn.removeAttribute("aria-busy"); btn.disabled = false; });
    });
    R.entrada.appendChild(btn);
    if (!p.entradaCerrada) {
      R.ayudaEntrada.textContent = "";
      R.ayudaEntrada.appendChild(icono("candado"));
      R.ayudaEntrada.appendChild(document.createTextNode("Nadie más podrá unirse a la mesa. Hazlo cuando ya estén todos, antes de que generen su cobro."));
      R.ayudaEntrada.classList.remove("oculto");
    }
    pintar(R.entrada); pintar(R.ayudaEntrada);
  }

  /* ---------- Avance de pago ---------- */
  function renderProgreso(p) {
    var cont = R.progreso;
    cont.textContent = "";
    if (p.metaCentavos === 0) {
      var vacio = el("div", "m-pantalla-estado");
      var ic = el("span", "m-pantalla-estado__icono"); ic.appendChild(icono("mesa")); vacio.appendChild(ic);
      vacio.appendChild(el("p", "m-pantalla-estado__titulo", "La cuenta está vacía"));
      vacio.appendChild(el("p", "m-pantalla-estado__texto", "Captura los platillos para que los comensales puedan reclamarlos."));
      cont.appendChild(vacio); pintar(cont);
      return;
    }
    var meta = p.metaCentavos;
    var pct = Math.round(p.pagadoCentavos * 100 / meta);
    var wPag = (p.pagadoCentavos * 100 / meta).toFixed(2), wEsp = (p.enEsperaCentavos * 100 / meta).toFixed(2);
    var barra = el("div", "m-progreso m-progreso--mesero");
    if (p.faltaCentavos === 0) barra.setAttribute("data-estado", "completo");
    var cab = el("div", "m-progreso__cabeza");
    cab.appendChild(el("p", "m-progreso__falta m-monto", "Falta " + dinero(p.faltaCentavos)));
    cab.appendChild(el("span", "m-nota m-monto", "Pagado " + dinero(p.pagadoCentavos) + " de " + dinero(meta) + " · " + pct + "%"));
    barra.appendChild(cab);
    var pista = el("div", "m-progreso__pista");
    pista.setAttribute("role", "progressbar"); pista.setAttribute("aria-label", "Pago de la mesa");
    pista.setAttribute("aria-valuemin", "0"); pista.setAttribute("aria-valuemax", String(meta)); pista.setAttribute("aria-valuenow", String(p.pagadoCentavos));
    pista.setAttribute("aria-valuetext", "Pagado " + dinero(p.pagadoCentavos) + " de " + dinero(meta) + ". Falta " + dinero(p.faltaCentavos) + ".");
    var sp = el("span", "m-progreso__pagado"); sp.style.width = wPag + "%";
    var se = el("span", "m-progreso__espera"); se.style.width = wEsp + "%";
    pista.appendChild(sp); pista.appendChild(se);
    barra.appendChild(pista);
    var ley = el("ul", "m-progreso__leyenda");
    [["pagado", "Pagado ", p.pagadoCentavos], ["espera", "En espera ", p.enEsperaCentavos], ["falta", "Sin cobro ", p.sinCobroCentavos]].forEach(function (x) {
      var li = el("li");
      li.appendChild(el("span", "m-muestra m-muestra--" + x[0]));
      li.appendChild(document.createTextNode(x[1] + dinero(x[2])));
      ley.appendChild(li);
    });
    barra.appendChild(ley);
    cont.appendChild(barra);
  }

  /* ---------- Faltantes: cobro de forma tradicional ---------- */
  function alertaDe(id) {
    if (!estado.alertas[id]) estado.alertas[id] = { fase: "normal", medio: "efectivo" };
    return estado.alertas[id];
  }

  function cobrarTradicional(c) {
    var a = alertaDe(c.id);
    a.fase = "registrando"; forzar("alertas");
    api.cobroTradicional(idMesa, c.id, a.medio).then(function () {
      delete estado.alertas[c.id];
      var t = "Faltante de " + c.nombre + " cobrado " + (a.medio === "efectivo" ? "en efectivo" : "con tarjeta") + ".";
      aviso("exito", "pagado", t); anunciar(t);
      return refrescar();
    }, function () { a.fase = "error"; forzar("alertas"); });
  }

  function renderAlertas(p) {
    var cont = R.alertas;
    cont.textContent = "";
    p.comensales.filter(function (c) { return c.estado === "vencido"; }).forEach(function (c) {
      var a = alertaDe(c.id);
      var s = el("section", "m-alerta");
      s.setAttribute("role", "alert");
      var acciones = el("div", "m-alerta__acciones");
      if (a.fase === "error") {
        s.setAttribute("data-estado", "error");
        s.appendChild(icono("error"));
        s.appendChild(el("p", "m-alerta__titulo", "No se registró el cobro"));
        s.appendChild(el("p", "m-alerta__texto", "Revisa tu conexión e intenta otra vez. La mesa sigue abierta."));
        var re = el("button", "m-boton m-boton--primario m-boton--mesero", "Reintentar");
        re.addEventListener("click", function () { cobrarTradicional(c); });
        acciones.appendChild(re);
      } else if (a.fase === "confirmar" || a.fase === "registrando") {
        s.appendChild(icono("alerta"));
        s.appendChild(el("p", "m-alerta__titulo", "¿Cómo cobraste los " + dinero(c.montoCentavos) + " de " + c.nombre + "?"));
        s.appendChild(el("p", "m-alerta__texto", "Confírmalo solo cuando ya tengas el dinero."));
        var grupo = el("div", "m-chips"); grupo.setAttribute("role", "radiogroup"); grupo.setAttribute("aria-label", "Cómo lo cobraste"); grupo.style.width = "100%";
        [["efectivo", "Efectivo"], ["tarjeta", "Tarjeta"]].forEach(function (op) {
          var chip = el("button", "m-chip"); chip.type = "button";
          chip.setAttribute("role", "radio"); chip.setAttribute("aria-checked", a.medio === op[0] ? "true" : "false");
          var marca = el("span", "m-chip__marca"); marca.appendChild(icono("check"));
          chip.appendChild(marca); chip.appendChild(icono(op[0])); chip.appendChild(document.createTextNode(op[1]));
          chip.disabled = a.fase === "registrando";
          chip.addEventListener("click", function () { a.medio = op[0]; forzar("alertas"); });
          grupo.appendChild(chip);
        });
        acciones.appendChild(grupo);
        var ok = el("button", "m-boton m-boton--primario m-boton--mesero");
        if (a.fase === "registrando") {
          ok.setAttribute("aria-busy", "true"); ok.disabled = true;
          var g = el("span", "m-giro"); g.setAttribute("aria-hidden", "true"); ok.appendChild(g);
          ok.appendChild(document.createTextNode("Registrando…"));
        } else {
          ok.textContent = "Ya cobré " + dinero(c.montoCentavos);
          ok.addEventListener("click", function () { cobrarTradicional(c); });
        }
        acciones.appendChild(ok);
        if (a.fase !== "registrando") {
          var cancelar = el("button", "m-boton m-boton--fantasma m-boton--mesero", "Cancelar");
          cancelar.addEventListener("click", function () { a.fase = "normal"; forzar("alertas"); });
          acciones.appendChild(cancelar);
        }
      } else {
        s.appendChild(icono("alerta"));
        s.appendChild(el("p", "m-alerta__titulo", "Faltante: " + c.nombre + " · " + dinero(c.montoCentavos)));
        var texto = el("p", "m-alerta__texto");
        texto.appendChild(document.createTextNode("Su cobro venció "));
        var cuando = el("span", null, relativo(c.venceEn)); cuando.setAttribute("data-vencio", String(c.venceEn));
        texto.appendChild(cuando);
        texto.appendChild(document.createTextNode(". Puedes cobrarlo en efectivo o tarjeta."));
        s.appendChild(texto);
        var tr = conIcono(el("button", "m-boton m-boton--secundario m-boton--mesero", "Cobrar de forma tradicional"), "efectivo");
        tr.addEventListener("click", function () { a.fase = "confirmar"; forzar("alertas"); });
        acciones.appendChild(tr);
      }
      s.appendChild(acciones);
      cont.appendChild(s);
    });
    pintar(cont);
  }

  /* ---------- Lista de comensales ---------- */
  var ORDEN_ESTADO = { vencido: 0, pendiente: 1, eligiendo: 2, pagado: 3 };

  function platillosTexto(c) {
    return c.platillos.map(function (x) { return (x.entre > 1 ? fraccion(x.entre) + " " : "") + x.nombre; }).join(", ");
  }

  function renderLista(p) {
    var ul = R.lista;
    ul.textContent = "";
    R.vacio.textContent = "";
    if (!p.comensales.length) {
      var v = el("div", "m-pantalla-estado");
      var ic = el("span", "m-pantalla-estado__icono"); ic.appendChild(icono("grupo")); v.appendChild(ic);
      v.appendChild(el("p", "m-pantalla-estado__titulo", "Esperando comensales"));
      v.appendChild(el("p", "m-pantalla-estado__texto", "Muestra el QR de la mesa para que se unan."));
      R.vacio.appendChild(v); pintar(R.vacio);
      return;
    }
    var orden = p.comensales.slice().sort(function (a, b) { return (ORDEN_ESTADO[a.estado] - ORDEN_ESTADO[b.estado]) || (a.orden - b.orden); });
    orden.forEach(function (c) {
      var li = el("li", "m-fila");
      if (c.estado === "vencido") li.setAttribute("data-estado", "faltante");
      else if (c.estado === "pagado") li.setAttribute("data-estado", "pagado");
      else if (c.estado === "pendiente") li.setAttribute("data-estado", "pendiente");
      li.appendChild(avatar(c.nombre, c.orden));
      var centro = el("div");
      centro.appendChild(el("p", "m-fila__nombre", c.nombre));
      var det = el("p", "m-fila__detalle");
      var plat = platillosTexto(c);
      function sep() { if (plat) det.appendChild(document.createTextNode(plat + " · ")); }
      if (c.estado === "eligiendo") { sep(); det.appendChild(document.createTextNode(plat ? "aún no genera su cobro" : "Aún no genera su cobro")); }
      else if (c.estado === "pendiente") { sep(); det.appendChild(document.createTextNode(plat ? "vence en " : "Vence en ")); var sv = el("span", null, mmss(c.venceEn - Date.now())); sv.setAttribute("data-vence", String(c.venceEn)); det.appendChild(sv); }
      else if (c.estado === "pagado") { sep(); det.appendChild(document.createTextNode(c.medio ? (plat ? "cobrado " : "Cobrado ") + (c.medio === "efectivo" ? "en efectivo" : "con tarjeta") : "pagó " + hora12(c.pagadoEn))); }
      else { sep(); det.appendChild(document.createTextNode(plat ? "su cobro venció " : "Su cobro venció ")); var sc = el("span", null, relativo(c.venceEn)); sc.setAttribute("data-vencio", String(c.venceEn)); det.appendChild(sc); }
      centro.appendChild(det);
      if (DEV && (c.estado === "pendiente" || c.estado === "vencido")) {
        var dev = el("div"); dev.style.cssText = "display:flex;gap:var(--espacio-2);margin-top:var(--espacio-2)";
        var bp = el("button", "m-boton m-boton--fantasma", "Simular pago (solo desarrollo)");
        bp.addEventListener("click", function () { api.simularPago(idMesa, c.id).then(refrescar); });
        dev.appendChild(bp);
        if (c.estado === "pendiente") {
          var bv = el("button", "m-boton m-boton--fantasma", "Vencer cobro (solo desarrollo)");
          bv.addEventListener("click", function () { api.vencerCobro(idMesa, c.id).then(refrescar); });
          dev.appendChild(bv);
        }
        centro.appendChild(dev);
      }
      li.appendChild(centro);
      var chip;
      if (c.estado === "pagado") chip = conIcono(el("span", "m-estado m-estado--grande m-estado--pagado", "Pagado"), "pagado");
      else if (c.estado === "pendiente") chip = conIcono(el("span", "m-estado m-estado--grande m-estado--pendiente", "Esperando pago"), "reloj");
      else if (c.estado === "vencido") chip = conIcono(el("span", "m-estado m-estado--grande m-estado--faltante", "Vencido · falta"), "alerta");
      else chip = conIcono(el("span", "m-estado m-estado--grande m-estado--neutro", "Eligiendo"), "persona");
      li.appendChild(chip);
      li.appendChild(el("span", "m-fila__monto m-monto", c.montoCentavos === null ? "—" : dinero(c.montoCentavos)));
      ul.appendChild(li);
    });
    pintar(ul);
  }

  /* ---------- La cuenta y el cierre ---------- */
  function renderCuenta(p) {
    var s = R.cuentaDatos;
    s.textContent = "";
    s.appendChild(el("h2", null, "La cuenta"));
    var editable = p.estado === "abierta" && !p.hayCobros;
    var porId = {};
    p.comensales.forEach(function (c) { porId[c.id] = c; });
    p.articulos.forEach(function (a) {
      var f = el("div", "cuenta__fila");
      f.appendChild(el("span", null, a.nombre));
      var quien = el("span");
      var duenos = a.reclamadoPor.map(function (id) { return porId[id]; }).filter(Boolean);
      if (!a.paraToda && duenos.length) {
        var grupo = el("span", "m-avatares");
        duenos.forEach(function (c) { grupo.appendChild(avatar(c.nombre, c.orden, true)); });
        quien.appendChild(grupo);
      } else quien.appendChild(el("span", "m-nota", p.comensales.length ? "Entre los " + p.comensales.length : "Sin reclamar"));
      f.appendChild(quien);
      f.appendChild(el("span", "m-monto", dinero(a.montoCentavos)));
      if (editable) {
        var q = el("button", "m-boton m-boton--fantasma cuenta__quitar");
        q.setAttribute("aria-label", "Quitar " + a.nombre + " de la cuenta");
        q.appendChild(icono("cerrar"));
        q.addEventListener("click", function () { q.disabled = true; api.quitarArticulo(idMesa, a.id).then(refrescar, function () { q.disabled = false; }); });
        f.appendChild(q);
      } else f.appendChild(el("span"));
      s.appendChild(f);
    });
    if (!p.articulos.length) s.appendChild(el("p", "m-nota", "Todavía no hay platillos."));

    var suma = el("div", "cuenta__suma");
    [["Consumo", p.consumoCentavos, false], ["Propinas confirmadas", p.propinasCentavos, false], ["Total", p.metaCentavos, true]].forEach(function (x) {
      var f = el("div", "cuenta__fila");
      f.appendChild(el("span", null, x[0])); f.appendChild(el("span"));
      f.appendChild(el("span", "m-monto", Mesa.dineroDeCentavos(x[1], { moneda: x[2] })));
      f.appendChild(el("span"));
      suma.appendChild(f);
    });
    s.appendChild(suma);

    if (p.desajuste) {
      var av = el("div", "m-aviso m-aviso--atencion"); av.setAttribute("role", "status");
      av.appendChild(icono("alerta"));
      av.appendChild(el("p", "m-aviso__texto", "Los cobros no suman la cuenta. Alguien se unió después de que otros generaron su cobro."));
      s.appendChild(av);
    }

    if (p.estado !== "abierta") {
      s.appendChild(el("p", "m-ayuda", "Mesa cerrada · " + dinero(p.pagadoCentavos) + " pagados · " + hora12(p.cerradaEn)));
      var otra = el("a", "m-boton m-boton--secundario m-boton--mesero", "Abrir otra mesa"); otra.href = "index.html" + (DEV ? "?dev=1" : "");
      otra.style.textAlign = "center";
      s.appendChild(otra);
    } else {
      var ayuda = el("p", "m-ayuda"); ayuda.id = "ayuda-cierre";
      var boton = el("button", "m-boton m-boton--primario m-boton--mesero", "Cerrar mesa");
      boton.style.width = "100%"; boton.setAttribute("aria-describedby", "ayuda-cierre");
      if (estado.errorCierre) {
        ayuda.className = "m-ayuda m-ayuda--error"; ayuda.setAttribute("role", "alert");
        ayuda.appendChild(icono("error")); ayuda.appendChild(document.createTextNode("No se pudo cerrar la mesa. Revisa tu conexión."));
        boton.textContent = "Reintentar";
      } else if (p.puedeCerrar) {
        ayuda.appendChild(icono("pagado")); ayuda.appendChild(document.createTextNode("¡Todo pagado! Ya puedes cerrar la mesa."));
      } else if (p.metaCentavos === 0) {
        ayuda.textContent = "Captura la cuenta para poder cerrar la mesa.";
      } else {
        ayuda.textContent = "Se cierra al llegar al 100%. Falta " + dinero(p.faltaCentavos) + ".";
      }
      if (estado.cerrando) {
        boton.textContent = ""; boton.setAttribute("aria-busy", "true"); boton.disabled = true;
        var g = el("span", "m-giro"); g.setAttribute("aria-hidden", "true"); boton.appendChild(g); boton.appendChild(document.createTextNode("Cerrando…"));
      } else if (!p.puedeCerrar && !estado.errorCierre) boton.disabled = true;
      boton.addEventListener("click", cerrarMesa);
      s.appendChild(ayuda); s.appendChild(boton);
    }
    pintar(s);
  }

  function cerrarMesa() {
    estado.cerrando = true; estado.errorCierre = false; forzar("cuenta");
    api.cerrar(idMesa).then(function () {
      estado.cerrando = false; anunciar("Mesa cerrada."); return refrescar();
    }, function () { estado.cerrando = false; estado.errorCierre = true; forzar("cuenta"); });
  }

  /* ---------- Capturar la cuenta ---------- */
  function construirCaptura() {
    var f = el("form", "captura");
    f.setAttribute("novalidate", "");
    f.appendChild(el("h3", null, "Agregar a la cuenta"));

    var cN = el("label", "m-campo");
    cN.appendChild(el("span", "m-campo__etiqueta", "Platillo"));
    var bN = el("span", "m-campo__caja");
    var iN = el("input", "m-campo__entrada m-campo__entrada--texto");
    iN.type = "text"; iN.maxLength = 40; iN.placeholder = "Tacos"; iN.autocomplete = "off";
    bN.appendChild(iN); cN.appendChild(bN);
    var eN = el("span", "m-ayuda m-ayuda--error oculto"); eN.id = "err-nombre"; cN.appendChild(eN);
    iN.setAttribute("aria-describedby", "err-nombre");

    var cM = el("label", "m-campo");
    cM.appendChild(el("span", "m-campo__etiqueta", "Monto"));
    var bM = el("span", "m-campo__caja");
    bM.appendChild(el("span", "m-campo__prefijo", "$"));
    var iM = el("input", "m-campo__entrada");
    iM.type = "text"; iM.setAttribute("inputmode", "decimal"); iM.placeholder = "0.00"; iM.autocomplete = "off"; iM.maxLength = 12;
    bM.appendChild(iM); bM.appendChild(el("span", "m-campo__sufijo", "MXN")); cM.appendChild(bM);
    var eM = el("span", "m-ayuda m-ayuda--error oculto"); eM.id = "err-monto"; cM.appendChild(eM);
    iM.setAttribute("aria-describedby", "err-monto");

    var boton = el("button", "m-boton m-boton--secundario m-boton--mesero", "Agregar a la cuenta");
    boton.type = "submit"; conIcono(boton, "mas");
    var nota = el("p", "m-ayuda oculto");
    nota.appendChild(icono("candado"));
    nota.appendChild(document.createTextNode("La cuenta ya no se puede cambiar: hay cobros generados."));
    var errGen = el("p", "m-ayuda m-ayuda--error oculto"); errGen.setAttribute("role", "alert");

    f.appendChild(cN); f.appendChild(cM); f.appendChild(boton); f.appendChild(errGen); f.appendChild(nota);
    R.captura = f; R.campoNombre = iN; R.campoMonto = iM; R.botonCaptura = boton; R.notaCaptura = nota;

    function error(campo, ayuda, texto) {
      ayuda.textContent = ""; ayuda.appendChild(icono("error")); ayuda.appendChild(document.createTextNode(texto));
      ayuda.classList.remove("oculto"); campo.setAttribute("aria-invalid", "true"); pintar(ayuda);
    }
    function limpiar() {
      [[iN, eN], [iM, eM]].forEach(function (x) { x[0].removeAttribute("aria-invalid"); x[1].classList.add("oculto"); });
      errGen.classList.add("oculto");
    }

    f.addEventListener("submit", function (ev) {
      ev.preventDefault();
      limpiar();
      var nombre = iN.value.trim().replace(/\s+/g, " ");
      var monto = parsearMonto(iM.value);
      var mal = false;
      if (!nombre) { error(iN, eN, "Escribe el nombre del platillo."); mal = true; }
      if (monto === null) { error(iM, eM, "Escribe un monto válido, por ejemplo 25.50."); mal = true; }
      if (mal) { (!nombre ? iN : iM).focus(); return; }
      boton.setAttribute("aria-busy", "true"); boton.disabled = true;
      api.agregarArticulo(idMesa, nombre, monto).then(function () {
        iN.value = ""; iM.value = ""; iN.focus();
        boton.removeAttribute("aria-busy"); boton.disabled = false;
        return refrescar();
      }, function (e) {
        boton.removeAttribute("aria-busy"); boton.disabled = false;
        errGen.textContent = ""; errGen.appendChild(icono("error"));
        errGen.appendChild(document.createTextNode(e.tipo === "hay-cobros" ? "La cuenta ya no se puede cambiar: hay cobros generados." : "No se guardó. Revisa tu conexión e intenta otra vez."));
        errGen.classList.remove("oculto"); pintar(errGen);
      });
    });
    R.cuenta.appendChild(f);
    pintar(f);
  }

  function actualizarCaptura(p) {
    var cerrada = p.estado !== "abierta";
    R.captura.classList.toggle("oculto", cerrada);
    var bloqueada = !cerrada && p.hayCobros;
    R.campoNombre.disabled = bloqueada; R.campoMonto.disabled = bloqueada;
    if (!R.botonCaptura.getAttribute("aria-busy")) R.botonCaptura.disabled = bloqueada;
    R.notaCaptura.classList.toggle("oculto", !bloqueada);
    R.campoNombre.closest("label").setAttribute("data-estado", bloqueada ? "deshabilitado" : "");
    R.campoMonto.closest("label").setAttribute("data-estado", bloqueada ? "deshabilitado" : "");
  }

  /* ---------- QR de la mesa ---------- */
  function dibujarQR(texto) {
    var NS = "http://www.w3.org/2000/svg";
    var q = qrcode(0, "M");
    q.addData(texto);
    q.make();
    var n = q.getModuleCount();
    var svg = document.createElementNS(NS, "svg");
    svg.setAttribute("viewBox", "0 0 " + n + " " + n);
    svg.setAttribute("shape-rendering", "crispEdges");
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", "QR de la mesa " + idMesa);
    var d = "";
    for (var r = 0; r < n; r++) for (var c = 0; c < n; c++) if (q.isDark(r, c)) d += "M" + c + " " + r + "h1v1h-1z";
    var path = document.createElementNS(NS, "path");
    path.setAttribute("d", d);
    path.setAttribute("style", "fill:var(--qr-tinta)");
    svg.appendChild(path);
    return svg;
  }

  function renderQR() {
    var s = R.qr;
    s.classList.toggle("oculto", !estado.qrVisible);
    if (!estado.qrVisible) { s.textContent = ""; return; }
    s.textContent = "";
    s.appendChild(el("h2", null, "QR de la mesa"));
    s.appendChild(el("p", "mesero-cuerpo", "Pide a los comensales que lo escaneen para unirse."));
    var url = urlDeLaMesa();
    var caja = el("div", "m-qr");
    try { caja.appendChild(dibujarQR(url)); } catch (e) { caja.appendChild(el("span", null, "No se pudo dibujar el QR.")); }
    s.appendChild(caja);
    s.appendChild(el("p", "qr-url", url));
    var host = window.location.hostname;
    if (host === "127.0.0.1" || host === "localhost") {
      s.appendChild(el("p", "m-ayuda", "Este enlace solo abre en esta computadora. Para que lo abran los celulares, el panel debe estar en una dirección pública."));
    }
    var fila = el("div"); fila.style.cssText = "display:flex;gap:var(--espacio-3);flex-wrap:wrap";
    var copiar = conIcono(el("button", "m-boton m-boton--secundario m-boton--mesero", "Copiar enlace"), "copiar");
    copiar.addEventListener("click", function () {
      var listo = function () { aviso("", "check", "Enlace copiado."); anunciar("Enlace copiado."); };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(listo, function () {});
    });
    var ocultar = el("button", "m-boton m-boton--fantasma m-boton--mesero", "Ocultar QR");
    ocultar.addEventListener("click", function () { estado.qrVisible = false; renderQR(); });
    fila.appendChild(copiar); fila.appendChild(ocultar);
    s.appendChild(fila);
    pintar(s);
  }

  /* ---------- Reloj de 1 segundo: cuentas regresivas y "hace N min" ---------- */
  function tic() {
    var vencio = false;
    document.querySelectorAll("[data-vence]").forEach(function (n) {
      var resto = parseInt(n.getAttribute("data-vence"), 10) - Date.now();
      n.textContent = mmss(resto);
      if (resto <= 0) vencio = true;
    });
    document.querySelectorAll("[data-vencio]").forEach(function (n) {
      n.textContent = relativo(parseInt(n.getAttribute("data-vencio"), 10));
    });
    if (vencio) refrescar();
  }

  /* ---------- Arranque ---------- */
  function iniciar() {
    Mesa.tema("noche");
    if (idMesa) pantallaMesa(); else pantallaInicio();
  }
  if (window.Mesa) iniciar(); else window.addEventListener("load", iniciar);
})();
