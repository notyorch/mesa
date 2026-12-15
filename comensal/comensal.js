/*
 * Web del comensal.
 *   #12  Abrir la mesa desde el QR y unirse con un nombre.
 *   #13  Reclamar platillos (R1 a R3): tocar lo que consumiste, ver quién más lo
 *        reclamó, la sección "Para toda la mesa" y tu parte hasta ahora.
 *
 * Datos: hoy vienen de datos-prueba.js y backend-simulado.js. Cuando exista el
 * backend (#6), solo hay que reemplazar el objeto `api` de abajo. Las pantallas
 * no cambian.
 *
 * Montos: siempre centavos enteros, tal como los devuelve el backend. La pantalla
 * NO calcula partes; solo las muestra y las formatea con Mesa.dineroDeCentavos.
 * Textos: copiados de diseno/contenido.md.
 */
(function () {
  "use strict";

  /* ---------- Acceso a datos (lo único que cambia con el backend real) ---------- */
  /*
   * Todo el contacto con los datos pasa por `llamar`. Hay dos transportes con las
   * mismas rutas (ver backend-simulado.js):
   *   - remoto: la API del servidor (hoy comensal/servidor-local.js). Todos los
   *     celulares comparten la mesa.
   *   - local: el mismo código dentro del navegador, si se abre index.html solo.
   * Con el backend real (#6) se reemplaza solo este bloque.
   */
  var transporte = null;

  function crearTransporteLocal() {
    var manejador = window.MESA_BACKEND_SIMULADO.crearManejador({
      leer: function (id) {
        try { return JSON.parse(sessionStorage.getItem("mesa-" + id + "-estado")); } catch (e) { return null; }
      },
      guardar: function (id, estado) { sessionStorage.setItem("mesa-" + id + "-estado", JSON.stringify(estado)); }
    }, window.MESA_DATOS_PRUEBA);
    return function (metodo, ruta, cuerpo) {
      return new Promise(function (resolver) {
        setTimeout(function () {
          var u = new URL(ruta, "http://local");
          var consulta = {};
          u.searchParams.forEach(function (v, k) { consulta[k] = v; });
          resolver(manejador.manejar(metodo, decodeURIComponent(u.pathname), consulta, cuerpo));
        }, 120);
      });
    };
  }

  function crearTransporteRemoto() {
    return function (metodo, ruta, cuerpo) {
      return fetch(ruta, {
        method: metodo, cache: "no-store",
        headers: cuerpo ? { "Content-Type": "application/json" } : {},
        body: cuerpo ? JSON.stringify(cuerpo) : undefined
      }).then(function (r) {
        return r.json().then(function (j) { return { status: r.status, cuerpo: j }; });
      });
    };
  }

  function detectarTransporte() {
    if (window.location.protocol === "file:") return Promise.resolve(crearTransporteLocal());
    return fetch("/api/salud", { cache: "no-store" }).then(function (r) {
      return r.ok ? crearTransporteRemoto() : crearTransporteLocal();
    }, function () { return crearTransporteLocal(); });
  }

  function llamar(metodo, ruta, cuerpo) {
    return transporte(metodo, ruta, cuerpo).then(function (r) {
      if (navigator.onLine) red.classList.add("oculto");
      if (r.status >= 400) return Promise.reject({ tipo: (r.cuerpo && r.cuerpo.error) || "error", status: r.status });
      return r.cuerpo;
    }, function () {
      red.classList.remove("oculto");
      return Promise.reject({ tipo: "red" });
    });
  }

  function nuevoId() {
    return "c" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  function rutaMesa(idMesa) { return "/api/mesas/" + encodeURIComponent(idMesa); }

  var api = {
    obtenerMesa: function (idMesa) { return llamar("GET", rutaMesa(idMesa)); },
    /* Registra a esta persona en la mesa. Si ya estaba (mismo id), no la duplica. */
    unirse: function (idMesa, nombre, id) {
      return llamar("POST", rutaMesa(idMesa) + "/comensales", { id: id || nuevoId(), nombre: nombre });
    },
    /* Cuenta de la mesa con las partes calculadas por el backend. */
    obtenerCuenta: function (idMesa, yo) {
      var pedir = function () { return llamar("GET", rutaMesa(idMesa) + "/cuenta?yo=" + encodeURIComponent(yo.id)); };
      return pedir().catch(function (e) {
        /* El servidor se reinició y ya no te conoce: te vuelve a registrar y reintenta. */
        if (e.tipo !== "no-unido") return Promise.reject(e);
        return api.unirse(idMesa, yo.nombre, yo.id).then(pedir);
      });
    },
    /* Reclama o suelta un artículo y devuelve la cuenta actualizada. */
    alternarReclamo: function (idMesa, yo, idArticulo) {
      return llamar("POST", rutaMesa(idMesa) + "/reclamos", { yo: yo.id, articulo: idArticulo });
    },
    /* Desglose, consumo, propina y total calculados por el backend (R4). */
    obtenerTotal: function (idMesa, yo, propina) {
      return llamar("POST", rutaMesa(idMesa) + "/total", { yo: yo.id, propina: propina });
    },
    /* "Listo": pide el cobro y bloquea la selección (R5, R9). */
    generarCobro: function (idMesa, yo, propina) {
      var fallo = new URLSearchParams(window.location.search).get("fallo") === "cobro";
      return llamar("POST", rutaMesa(idMesa) + "/cobros", { yo: yo.id, propina: propina, fallo: fallo });
    },
    cancelarCobro: function (idMesa, yo) {
      return llamar("DELETE", rutaMesa(idMesa) + "/cobros/" + encodeURIComponent(yo.id));
    },
    /* Avance de la mesa: cuánto está pagado, en espera y sin cobro, y el estado de cada persona. */
    obtenerPanel: function (idMesa) { return llamar("GET", rutaMesa(idMesa) + "/panel"); },
    /* Solo pruebas (?dev=1): hace de cuenta que llegó el pago o que pasaron 10 minutos. */
    simular: function (idMesa, yo, accion) {
      return llamar("POST", rutaMesa(idMesa) + "/cobros/" + encodeURIComponent(yo.id) + "/" + accion, {});
    },
    obtenerCobro: function (idMesa, yo) {
      return llamar("GET", rutaMesa(idMesa) + "/cobros/" + encodeURIComponent(yo.id)).catch(function (e) {
        return e.tipo === "sin-cobro" ? null : Promise.reject(e);
      });
    }
  };

  /* Revisión periódica para ver lo que hacen los demás celulares. */
  var temporizador = null;
  var INTERVALO_MS = 2500;

  function detenerRevision() {
    if (temporizador) { clearInterval(temporizador); temporizador = null; }
  }

  function iniciarRevision(fn) {
    detenerRevision();
    temporizador = setInterval(function () { if (!document.hidden) fn(); }, INTERVALO_MS);
  }

  /* ---------- Utilidades ---------- */
  var vista = document.getElementById("vista");
  var accion = document.getElementById("accion");
  var app = document.getElementById("app");
  var red = document.getElementById("red");

  function idMesaDeLaUrl() {
    var params = new URLSearchParams(window.location.search);
    if (params.get("mesa")) return params.get("mesa");
    var partes = window.location.pathname.split("/").filter(Boolean);
    var i = partes.lastIndexOf("m");
    return i >= 0 && partes[i + 1] ? decodeURIComponent(partes[i + 1]) : "7";
  }

  function el(etiqueta, clase, texto) {
    var nodo = document.createElement(etiqueta);
    if (clase) nodo.className = clase;
    if (texto !== undefined) nodo.textContent = texto;
    return nodo;
  }

  function icono(nombre) {
    var s = el("span");
    s.setAttribute("data-icono", nombre);
    return s;
  }

  function avatar(nombre, orden, chico) {
    var a = el("span", "m-avatar" + (chico ? " m-avatar--chico" : ""), Mesa.iniciales(nombre));
    a.setAttribute("data-color", String(Mesa.colorAvatar(orden)));
    a.setAttribute("aria-hidden", "true");
    return a;
  }

  function persona(c) {
    var p = el("span", "persona");
    p.appendChild(avatar(c.nombre, c.orden, false));
    p.appendChild(document.createTextNode(c.nombre));
    return p;
  }

  var detenerCuenta = null;

  function limpiar() {
    detenerRevision();
    if (detenerCuenta) { detenerCuenta(); detenerCuenta = null; }
    vista.textContent = "";
    accion.textContent = "";
    accion.classList.add("oculto");
  }

  function pantallaEstado(opciones) {
    limpiar();
    var caja = el("div", "m-pantalla-estado");
    if (opciones.alerta) caja.setAttribute("role", "alert");
    if (opciones.carga) {
      caja.setAttribute("role", "status");
      var giro = el("span", "m-giro");
      giro.style.width = "32px";
      giro.style.height = "32px";
      giro.style.color = "var(--primario)";
      giro.setAttribute("aria-hidden", "true");
      caja.appendChild(giro);
    } else {
      var contenedor = el("span", "m-pantalla-estado__icono");
      if (opciones.error) {
        contenedor.style.background = "var(--error-fondo)";
        contenedor.style.color = "var(--error)";
      }
      contenedor.appendChild(icono(opciones.icono));
      caja.appendChild(contenedor);
    }
    caja.appendChild(el("p", "m-pantalla-estado__titulo", opciones.titulo));
    if (opciones.texto) caja.appendChild(el("p", "m-pantalla-estado__texto", opciones.texto));
    vista.appendChild(caja);
    Mesa.pintarIconos(vista);
  }

  /* ---------- Pantallas ---------- */
  function pantallaCarga() {
    app.setAttribute("aria-busy", "true");
    pantallaEstado({ carga: true, titulo: "Poniendo la mesa…" });
  }

  /* El mesero cerró la entrada (panel del mesero): los que ya estaban siguen, los nuevos no entran. */
  function pantallaEntradaCerrada() {
    app.setAttribute("aria-busy", "false");
    pantallaEstado({
      alerta: true, icono: "mesa",
      titulo: "La mesa ya no recibe más personas",
      texto: "El mesero cerró la entrada. Pídele que la abra si te falta unirte."
    });
  }

  function pantallaMesaCerrada() {
    app.setAttribute("aria-busy", "false");
    pantallaEstado({
      error: true, alerta: true, icono: "error",
      titulo: "Esta mesa ya no está abierta",
      texto: "Pídele al mesero el QR de tu mesa."
    });
  }

  function pantallaUnirse(idMesa, mesa) {
    app.setAttribute("aria-busy", "false");
    limpiar();

    var cab = el("div", "app__cab");
    cab.appendChild(el("h1", "movil-titulo", "¡Hola! Estás en la Mesa " + mesa.numero));
    vista.appendChild(cab);
    vista.appendChild(el("p", "app__texto", "Cada quien paga lo suyo. La mesa se cierra cuando se cubre toda la cuenta."));

    if (mesa.comensales.length) {
      var bloque = el("div");
      bloque.appendChild(el("p", "m-nota", "Ya están en la mesa"));
      var quien = el("div", "quien");
      quien.setAttribute("role", "list");
      mesa.comensales.forEach(function (c) {
        var p = persona(c);
        p.setAttribute("role", "listitem");
        quien.appendChild(p);
      });
      bloque.appendChild(quien);
      vista.appendChild(bloque);
    }

    var campo = el("label", "m-campo");
    campo.appendChild(el("span", "m-campo__etiqueta", "¿Cómo te llamas?"));
    var caja = el("span", "m-campo__caja");
    var entrada = el("input", "m-campo__entrada m-campo__entrada--texto");
    entrada.type = "text";
    entrada.maxLength = 30;
    entrada.autocomplete = "given-name";
    entrada.setAttribute("aria-describedby", "ayuda-nombre");
    caja.appendChild(entrada);
    campo.appendChild(caja);
    var ayuda = el("span", "m-ayuda", "Solo para que el mesero sepa quién pagó. No necesitas cuenta ni app.");
    ayuda.id = "ayuda-nombre";
    campo.appendChild(ayuda);
    vista.appendChild(campo);

    var boton = el("button", "m-boton m-boton--primario m-boton--grande", "Entrar a la mesa");
    boton.type = "button";
    boton.disabled = true;
    accion.appendChild(boton);
    accion.classList.remove("oculto");

    function nombreLimpio() { return entrada.value.trim().replace(/\s+/g, " "); }
    entrada.addEventListener("input", function () { boton.disabled = nombreLimpio() === ""; });
    entrada.addEventListener("keydown", function (e) {
      if (e.key === "Enter" && !boton.disabled) boton.click();
    });
    boton.addEventListener("click", function () {
      var nombre = nombreLimpio();
      if (!nombre) return;
      boton.setAttribute("aria-busy", "true");
      boton.disabled = true;
      api.unirse(idMesa, nombre).then(function (yo) {
        sessionStorage.setItem("mesa-" + idMesa + "-yo", JSON.stringify(yo));
        pantallaReclamar(idMesa, yo);
      }, function (e) {
        if (e.tipo === "red") { boton.removeAttribute("aria-busy"); boton.disabled = false; return; }
        if (e.tipo === "entrada-cerrada") { pantallaEntradaCerrada(); return; }
        pantallaMesaCerrada();
      });
    });
    entrada.focus();
  }

  /* ---------- #13: reclamar platillos ---------- */
  function nombresDe(cuenta, ids, yo) {
    var porId = {};
    cuenta.comensales.forEach(function (c) { porId[c.id] = c; });
    var nombres = [];
    if (ids.indexOf(yo.id) >= 0) nombres.push("Tú");
    ids.forEach(function (id) { if (id !== yo.id && porId[id]) nombres.push(porId[id].nombre); });
    return nombres;
  }

  function unir(nombres) {
    if (nombres.length <= 1) return nombres[0] || "";
    return nombres.slice(0, -1).join(", ") + " y " + nombres[nombres.length - 1];
  }

  function avataresDe(cuenta, ids) {
    var grupo = el("span", "m-avatares");
    grupo.setAttribute("aria-hidden", "true");
    cuenta.comensales.forEach(function (c) {
      if (ids.indexOf(c.id) >= 0) grupo.appendChild(avatar(c.nombre, c.orden, true));
    });
    return grupo;
  }

  function parteMonto(texto, centavos) {
    return el("span", "m-platillo__parte m-monto", texto + Mesa.dineroDeCentavos(centavos));
  }

  function tarjetaPlatillo(cuenta, a, yo) {
    var todos = cuenta.comensales.length;

    /* R2: "Para toda la mesa" no se toca. */
    if (a.paraToda) {
      var d = el("div", "m-platillo m-platillo--todos");
      d.appendChild(el("span", "m-platillo__nombre", a.nombre));
      d.appendChild(el("span", "m-platillo__precio m-monto", Mesa.dineroDeCentavos(a.montoCentavos)));
      var det = el("span", "m-platillo__detalle");
      det.appendChild(icono("grupo"));
      det.appendChild(document.createTextNode("Para toda la mesa · entre los " + todos));
      det.appendChild(el("span", "m-platillo__parte m-monto", Mesa.dineroDeCentavos(a.partes[yo.id]) + " c/u"));
      d.appendChild(det);
      return d;
    }

    var mio = a.reclamadoPor.indexOf(yo.id) >= 0;
    var b = el("button", "m-platillo");
    b.type = "button";
    b.setAttribute("aria-pressed", mio ? "true" : "false");
    b.setAttribute("data-articulo", a.id);

    var nombre = el("span", "m-platillo__nombre");
    var marca = el("span", "m-platillo__marca");
    marca.appendChild(icono("check"));
    nombre.appendChild(marca);
    nombre.appendChild(document.createTextNode(a.nombre));
    b.appendChild(nombre);
    b.appendChild(el("span", "m-platillo__precio m-monto", Mesa.dineroDeCentavos(a.montoCentavos)));

    var detalle = el("span", "m-platillo__detalle");
    if (a.sinReclamar) {
      detalle.appendChild(document.createTextNode("Nadie lo ha reclamado · se reparte entre los " + todos));
      detalle.appendChild(el("span", "m-platillo__parte m-monto", Mesa.dineroDeCentavos(a.partes[yo.id]) + " c/u"));
    } else {
      detalle.appendChild(avataresDe(cuenta, a.reclamadoPor));
      var nombres = nombresDe(cuenta, a.reclamadoPor, yo);
      detalle.appendChild(document.createTextNode(mio && nombres.length === 1 ? "Solo tú" : unir(nombres)));
      if (mio) detalle.appendChild(parteMonto("Tu parte ", a.partes[yo.id]));
    }
    b.appendChild(detalle);
    return b;
  }

  function pantallaReclamar(idMesa, yo) {
    app.setAttribute("aria-busy", "true");
    limpiar();
    var puesto = el("p", "m-nota", "Poniendo la mesa…");
    puesto.setAttribute("role", "status");
    vista.appendChild(puesto);

    api.obtenerCuenta(idMesa, yo).then(function (cuenta) {
      app.setAttribute("aria-busy", "false");
      limpiar();

      var cab = el("div", "app__cab");
      cab.appendChild(el("h1", "movil-titulo", "¿Qué te comiste?"));
      var grupo = el("span", "m-avatares");
      grupo.setAttribute("role", "img");
      grupo.setAttribute("aria-label", unir(cuenta.comensales.map(function (c) { return c.nombre; })));
      cuenta.comensales.forEach(function (c) { grupo.appendChild(avatar(c.nombre, c.orden, true)); });
      cab.appendChild(grupo);
      vista.appendChild(cab);

      if (!cuenta.articulos.length) {
        vista.appendChild(el("p", "m-pantalla-estado__titulo", "La cuenta viene en camino"));
        vista.appendChild(el("p", "app__texto", "El mesero está capturando los platillos. Aparecen aquí en un momento."));
        /* El mesero captura los platillos desde su panel: cuando lleguen, se muestran solos. */
        iniciarRevision(function () {
          api.obtenerCuenta(idMesa, yo).then(function (c) {
            if (c.articulos.length) pantallaReclamar(idMesa, yo);
          }, function () { /* se reintenta en la siguiente revisión */ });
        });
        return;
      }

      vista.appendChild(el("p", "m-nota", "Toca tus platillos. Si compartiste algo, tócalo también: se divide entre quienes lo toquen."));

      var seccion = el("div", "m-seccion");
      seccion.id = "platillos";
      vista.appendChild(seccion);

      var todosSec = el("div", "m-seccion");
      var titulo = el("p", "m-seccion__titulo");
      titulo.appendChild(icono("grupo"));
      titulo.appendChild(document.createTextNode("Para toda la mesa"));
      todosSec.appendChild(titulo);
      todosSec.id = "para-toda";
      vista.appendChild(todosSec);

      var fila = el("div", "m-barra-accion__fila");
      fila.appendChild(el("span", "", "Tu parte hasta ahora"));
      var subtotal = el("strong", "m-monto");
      subtotal.setAttribute("aria-live", "polite");
      fila.appendChild(subtotal);
      var siguiente = el("button", "m-boton m-boton--primario m-boton--grande", "Revisar mi total");
      siguiente.type = "button";
      var aviso = el("p", "m-nota", "Elige al menos un platillo para ver tu total.");
      accion.appendChild(fila);
      accion.appendChild(aviso);
      accion.appendChild(siguiente);
      accion.classList.remove("oculto");

      function pintar(c, idEnfocado) {
        seccion.textContent = "";
        var enTodos = [];
        c.articulos.forEach(function (a) {
          if (a.paraToda) enTodos.push(a); else seccion.appendChild(tarjetaPlatillo(c, a, yo));
        });

        var viejo = todosSec.querySelectorAll(".m-platillo, .vacio");
        viejo.forEach(function (n) { n.remove(); });
        if (enTodos.length) {
          enTodos.forEach(function (a) { todosSec.appendChild(tarjetaPlatillo(c, a, yo)); });
        } else {
          var vacio = el("p", "m-nota vacio", "Nada por ahora. Lo que compartieron todos se divide entre los " + c.comensales.length + ".");
          todosSec.appendChild(vacio);
        }

        subtotal.textContent = Mesa.dineroDeCentavos(c.miSubtotalCentavos);
        var reclamoAlgo = c.articulos.some(function (a) { return a.reclamadoPor.indexOf(yo.id) >= 0; });
        siguiente.disabled = !reclamoAlgo;
        aviso.classList.toggle("oculto", reclamoAlgo);
        Mesa.pintarIconos(vista);
        if (idEnfocado) {
          var nuevo = seccion.querySelector('[data-articulo="' + idEnfocado + '"]');
          if (nuevo) nuevo.focus();
        }
      }

      seccion.addEventListener("click", function (e) {
        var boton = e.target.closest("button[data-articulo]");
        if (!boton || boton.getAttribute("aria-busy") === "true") return;
        var id = boton.getAttribute("data-articulo");
        boton.setAttribute("aria-busy", "true");
        boton.removeAttribute("data-estado");
        api.alternarReclamo(idMesa, yo, id).then(function (c) {
          ultima = JSON.stringify(c);
          pintar(c, id);
        }, function () {
          boton.removeAttribute("aria-busy");
          boton.setAttribute("data-estado", "error");
          var det = boton.querySelector(".m-platillo__detalle");
          det.textContent = "";
          det.appendChild(icono("error"));
          det.appendChild(document.createTextNode("No se guardó. Toca para intentar de nuevo."));
          Mesa.pintarIconos(boton);
        });
      });

      siguiente.addEventListener("click", function () { pantallaTotal(idMesa, yo, null); });

      pintar(cuenta);

      /* Varios celulares: cada pocos segundos se revisa lo que reclamaron los demás. */
      var ultima = JSON.stringify(cuenta);
      var revisando = false;
      iniciarRevision(function () {
        if (revisando || seccion.querySelector('[aria-busy="true"]')) return;
        revisando = true;
        api.obtenerCuenta(idMesa, yo).then(function (c) {
          revisando = false;
          var firma = JSON.stringify(c);
          if (firma === ultima) return;
          ultima = firma;
          var enfocado = document.activeElement && document.activeElement.getAttribute
            ? document.activeElement.getAttribute("data-articulo") : null;
          pintar(c, enfocado);
        }, function () { revisando = false; });
      });
    }, function (e) {
      if (e.tipo === "red") { setTimeout(function () { pantallaReclamar(idMesa, yo); }, 3000); return; }
      pantallaMesaCerrada();
    });
  }

  /* ---------- #14: revisar total, propina y "Listo" ---------- */
  var FRACCIONES = { 2: "½", 3: "⅓", 4: "¼", 5: "⅕", 6: "⅙" };

  function fraccion(n) { return FRACCIONES[n] || "1/" + n; }

  function etiquetaLinea(l) {
    if (l.tipo === "reclamado") {
      return l.entre > 1 ? l.nombre + " · " + fraccion(l.entre) + " con " + unir(l.con) : l.nombre;
    }
    if (l.tipo === "sin-reclamar") return l.nombre + " · " + fraccion(l.entre) + " sin reclamar";
    return l.nombre + " · " + fraccion(l.entre) + " para toda la mesa";
  }

  /* Convierte lo que escribió la persona ("25.50") en centavos enteros. */
  function pesosACentavos(texto) {
    var t = texto.trim();
    if (t === "") return { centavos: 0 };
    if (t.charAt(0) === "-") return { error: "negativa" };
    var m = /^\$?(\d{1,7})(?:\.(\d{1,2}))?$/.exec(t);
    if (!m) return { error: "invalida" };
    return { centavos: parseInt(m[1], 10) * 100 + parseInt(((m[2] || "") + "00").slice(0, 2), 10) };
  }

  function propinaAChip(propina) {
    if (propina && propina.tipo === "porcentaje" && [0, 10, 15].indexOf(propina.valor) >= 0) return String(propina.valor);
    return "otra";
  }

  function fila(clase, izq, der) {
    var f = el("div", clase);
    f.appendChild(el("span", "", izq));
    f.appendChild(el("span", "m-monto", der));
    return f;
  }

  function pantallaTotal(idMesa, yo, cobroExistente) {
    app.setAttribute("aria-busy", "false");
    limpiar();
    var bloqueado = !!cobroExistente;

    var propina = cobroExistente ? cobroExistente.propina : { tipo: "porcentaje", valor: 10 };
    var chipActivo = propinaAChip(propina);
    var textoOtra = (propina.tipo === "monto") ? (propina.centavos / 100).toFixed(2) : "";
    var secuencia = 0;
    var desgloseAbierto = true;

    /* Cabecera */
    var cab = el("div", "app__cab");
    if (!bloqueado) {
      var atras = el("button", "m-boton m-boton--fantasma");
      atras.type = "button";
      atras.setAttribute("aria-label", "Volver a los platillos");
      atras.style.padding = "0";
      atras.appendChild(icono("atras"));
      atras.addEventListener("click", function () { pantallaReclamar(idMesa, yo); });
      cab.appendChild(atras);
    }
    var h = el("h1", "movil-titulo", "Tu total");
    h.style.marginRight = "auto";
    cab.appendChild(h);
    vista.appendChild(cab);

    /* Resumen (se vuelve a pintar con cada cambio de propina) */
    var resumen = el("section", "m-resumen");
    resumen.setAttribute("aria-label", "Tu total");
    if (bloqueado) resumen.setAttribute("data-estado", "bloqueado");
    vista.appendChild(resumen);
    vista.appendChild(el("p", "m-nota", "Tu parte incluye lo que reclamaste y lo que se reparte entre todos."));
    /* Avisa si otro celular cambió algo que mueve tu total. */
    var avisoCambio = el("p", "m-ayuda oculto");
    avisoCambio.setAttribute("role", "status");
    vista.appendChild(avisoCambio);
    var ultimoConsumo = null;
    var desfase = false;

    /* Propina */
    var bloquePropina = el("div", "m-propina");
    var cabP = el("div", "m-propina__cabeza");
    var tituloP = el("p", "m-propina__titulo", "Propina");
    tituloP.id = "propina-titulo";
    var montoP = el("span", "m-propina__monto m-monto");
    montoP.setAttribute("aria-live", "polite");
    cabP.appendChild(tituloP);
    cabP.appendChild(montoP);
    bloquePropina.appendChild(cabP);

    var chips = el("div", "m-chips");
    chips.setAttribute("role", "radiogroup");
    chips.setAttribute("aria-labelledby", "propina-titulo");
    [["0", "0%"], ["10", "10%"], ["15", "15%"], ["otra", "Otra"]].forEach(function (par) {
      var chip = el("button", "m-chip");
      chip.type = "button";
      chip.setAttribute("role", "radio");
      chip.setAttribute("data-v", par[0]);
      var marca = el("span", "m-chip__marca");
      marca.appendChild(icono("check"));
      chip.appendChild(marca);
      chip.appendChild(document.createTextNode(par[1]));
      chip.disabled = bloqueado;
      chips.appendChild(chip);
    });
    bloquePropina.appendChild(chips);

    var campoOtra = el("label", "m-campo");
    campoOtra.appendChild(el("span", "m-campo__etiqueta", "Propina en pesos"));
    var cajaOtra = el("span", "m-campo__caja");
    cajaOtra.appendChild(el("span", "m-campo__prefijo", "$"));
    var entradaOtra = el("input", "m-campo__entrada");
    entradaOtra.setAttribute("inputmode", "decimal");
    entradaOtra.placeholder = "0.00";
    entradaOtra.value = textoOtra;
    entradaOtra.disabled = bloqueado;
    entradaOtra.setAttribute("aria-describedby", "error-propina");
    cajaOtra.appendChild(entradaOtra);
    cajaOtra.appendChild(el("span", "m-campo__sufijo", "MXN"));
    campoOtra.appendChild(cajaOtra);
    var errorOtra = el("span", "m-ayuda m-ayuda--error oculto");
    errorOtra.id = "error-propina";
    errorOtra.setAttribute("role", "alert");
    campoOtra.appendChild(errorOtra);
    bloquePropina.appendChild(campoOtra);
    bloquePropina.appendChild(el("p", "m-nota", "Sugerimos 10% de propina. Puedes cambiarla o dejarla en $0."));
    vista.appendChild(bloquePropina);

    /* Barra de acción */
    var nota = el("p", "m-nota");
    var errorCobro = el("p", "m-ayuda m-ayuda--error oculto");
    errorCobro.setAttribute("role", "alert");
    errorCobro.style.margin = "0";
    var boton = el("button", "m-boton m-boton--grande");
    boton.type = "button";
    accion.appendChild(nota);
    accion.appendChild(errorCobro);
    accion.appendChild(boton);
    accion.classList.remove("oculto");

    function textoBoton(t, cargando) {
      boton.textContent = "";
      if (cargando) { var g = el("span", "m-giro"); g.setAttribute("aria-hidden", "true"); boton.appendChild(g); }
      boton.appendChild(document.createTextNode(t));
    }

    function mostrarError(el0, texto) {
      el0.textContent = "";
      el0.appendChild(icono("error"));
      el0.appendChild(document.createTextNode(texto));
      el0.classList.remove("oculto");
      Mesa.pintarIconos(el0);
    }

    function pintarChips() {
      chips.querySelectorAll("[role=radio]").forEach(function (c) {
        c.setAttribute("aria-checked", c.getAttribute("data-v") === chipActivo ? "true" : "false");
      });
      campoOtra.classList.toggle("oculto", chipActivo !== "otra");
    }

    function pintarResumen(t) {
      var abierto = resumen.querySelector("details");
      if (abierto) desgloseAbierto = abierto.open;
      resumen.textContent = "";
      var det = el("details");
      det.open = desgloseAbierto;
      det.appendChild(el("summary", "", "Ver desglose"));
      t.lineas.forEach(function (l) {
        det.appendChild(fila("m-resumen__fila m-resumen__fila--suave", etiquetaLinea(l), Mesa.dineroDeCentavos(l.montoCentavos)));
      });
      resumen.appendChild(det);
      resumen.appendChild(fila("m-resumen__fila", "Consumo", Mesa.dineroDeCentavos(t.consumoCentavos)));
      var etiquetaP = propina && propina.tipo === "porcentaje" ? "Propina · " + propina.valor + "%" : "Propina";
      resumen.appendChild(fila("m-resumen__fila", etiquetaP, Mesa.dineroDeCentavos(t.propinaCentavos)));
      var totalBanda = el("div", "m-resumen__total");
      totalBanda.appendChild(el("span", "m-resumen__total-etiqueta", "Total a pagar"));
      totalBanda.appendChild(el("span", "m-resumen__total-monto m-monto", Mesa.dineroDeCentavos(t.totalCentavos)));
      resumen.appendChild(totalBanda);
      if (bloqueado) {
        var b = el("p", "m-bloqueo");
        b.appendChild(icono("candado"));
        b.appendChild(document.createTextNode(desfase
          ? "Tu parte cambió porque la mesa cambió. Cancela tu cobro y genera uno nuevo."
          : "Tu selección está bloqueada: ya generaste tu cobro."));
        resumen.appendChild(b);
      }
      Mesa.pintarIconos(resumen);
    }

    function actualizar(desdeRevision) {
      var mia = ++secuencia;
      if (!propina) {
        montoP.textContent = "—";
        boton.disabled = true;
        return;
      }
      if (!desdeRevision) resumen.setAttribute("aria-busy", "true");
      api.obtenerTotal(idMesa, yo, propina).then(function (t) {
        if (mia !== secuencia) return;
        resumen.removeAttribute("aria-busy");
        var cambio = desdeRevision && ultimoConsumo !== null && t.consumoCentavos !== ultimoConsumo;
        ultimoConsumo = t.consumoCentavos;
        montoP.textContent = Mesa.dineroDeCentavos(t.propinaCentavos);
        if (bloqueado) {
          /* R9: si la mesa cambió después de "Listo", el cobro ya no coincide. */
          desfase = t.totalCentavos !== cobroExistente.totalCentavos;
          nota.textContent = desfase
            ? "Tu parte cambió porque la mesa cambió. Cancela tu cobro y genera uno nuevo."
            : "Ya generaste tu cobro. Si necesitas cambiar algo, cancela tu cobro y genera otro.";
        } else if (cambio) {
          avisoCambio.textContent = "";
          avisoCambio.appendChild(icono("alerta"));
          avisoCambio.appendChild(document.createTextNode("Tu total cambió porque alguien más cambió su selección."));
          avisoCambio.classList.remove("oculto");
          Mesa.pintarIconos(avisoCambio);
        }
        pintarResumen(t);
        if (!bloqueado) boton.disabled = t.consumoCentavos <= 0;
      }, function () {
        if (mia !== secuencia) return;
        resumen.removeAttribute("aria-busy");
        if (!desdeRevision) { montoP.textContent = "—"; boton.disabled = true; }
      });
    }

    function leerOtra() {
      var r = pesosACentavos(entradaOtra.value);
      campoOtra.removeAttribute("data-estado");
      entradaOtra.removeAttribute("aria-invalid");
      errorOtra.classList.add("oculto");
      if (r.error) {
        campoOtra.setAttribute("data-estado", "error");
        entradaOtra.setAttribute("aria-invalid", "true");
        mostrarError(errorOtra, r.error === "negativa" ? "La propina no puede ser menor a $0.00." : "Escribe un monto válido, por ejemplo 25.50.");
        propina = null;
      } else {
        propina = { tipo: "monto", centavos: r.centavos };
      }
      actualizar();
    }

    chips.addEventListener("click", function (e) {
      var c = e.target.closest("[role=radio]");
      if (!c || bloqueado) return;
      chipActivo = c.getAttribute("data-v");
      pintarChips();
      if (chipActivo === "otra") { leerOtra(); entradaOtra.focus(); return; }
      campoOtra.removeAttribute("data-estado");
      errorOtra.classList.add("oculto");
      propina = { tipo: "porcentaje", valor: parseInt(chipActivo, 10) };
      actualizar();
    });
    entradaOtra.addEventListener("input", leerOtra);

    if (bloqueado) {
      nota.textContent = "Ya generaste tu cobro. Si necesitas cambiar algo, cancela tu cobro y genera otro.";
      textoBoton("Cancelar mi cobro y editar", false);
      boton.className = "m-boton m-boton--secundario m-boton--grande";
      boton.addEventListener("click", function () {
        boton.setAttribute("aria-busy", "true");
        boton.disabled = true;
        api.cancelarCobro(idMesa, yo).then(function () { pantallaReclamar(idMesa, yo); }, function () {
          boton.removeAttribute("aria-busy");
          boton.disabled = false;
        });
      });
    } else {
      nota.className = "m-bloqueo";
      nota.appendChild(icono("candado"));
      nota.appendChild(document.createTextNode("Al tocar Listo, tu selección se bloquea."));
      boton.className = "m-boton m-boton--primario m-boton--grande";
      textoBoton("Listo, generar mi cobro", false);
      boton.addEventListener("click", function () {
        if (!propina) return;
        errorCobro.classList.add("oculto");
        boton.setAttribute("aria-busy", "true");
        boton.disabled = true;
        textoBoton("Generando tu cobro…", true);
        api.generarCobro(idMesa, yo, propina).then(function (cobro) {
          pantallaPago(idMesa, yo, cobro);
        }, function () {
          boton.removeAttribute("aria-busy");
          boton.disabled = false;
          textoBoton("Reintentar", false);
          mostrarError(errorCobro, "No pudimos generar tu cobro. No se te cobró nada.");
        });
      });
    }

    pintarChips();
    Mesa.pintarIconos(vista);
    actualizar();
    /* Varios celulares: se vuelve a pedir el total para ver si otros movieron algo compartido. */
    iniciarRevision(function () { if (propina) actualizar(true); });
  }

  /* ---------- #15: pagar con CoDi y confirmación (pantallas 4 y 5) ---------- */
  /* Con ?dev=1 aparecen botones para simular el pago y el vencimiento. Son solo para pruebas. */
  var DEV = new URLSearchParams(window.location.search).get("dev") === "1";

  var CHIP_ESTADO = {
    pagado:    { clase: "m-estado--pagado",    icono: "pagado",    texto: "Pagado" },
    pendiente: { clase: "m-estado--pendiente", icono: "reloj",     texto: "Esperando pago" },
    vencido:   { clase: "m-estado--faltante",  icono: "alerta",    texto: "Vencido" },
    eligiendo: { clase: "m-estado--neutro",    icono: "persona",   texto: "Eligiendo" },
    cancelado: { clase: "m-estado--cancelado", icono: "cancelado", texto: "Cancelado" }
  };

  function chipEstado(estado) {
    var d = CHIP_ESTADO[estado] || CHIP_ESTADO.eligiendo;
    var c = el("span", "m-estado " + d.clase);
    c.appendChild(icono(d.icono));
    c.appendChild(document.createTextNode(d.texto));
    return c;
  }

  /* El enlace de pago lo devuelve Pey. Solo se acepta https para no abrir nada raro. */
  function enlaceSeguro(texto) {
    return typeof texto === "string" && /^https:\/\/[^\s]+$/.test(texto) ? texto : null;
  }

  function pantallaPago(idMesa, yo, cobroInicial) {
    app.setAttribute("aria-busy", "false");
    limpiar();

    var cobro = cobroInicial;
    var panel = null;
    var firmaPintada = "";
    var desfase = false;
    var secuencia = 0;
    var ocupado = false;
    var cuerpo = el("div", "m-seccion");
    vista.appendChild(cuerpo);

    function miFila() {
      if (!panel) return null;
      return panel.comensales.filter(function (c) { return c.id === yo.id; })[0] || null;
    }

    function estadoActual() {
      var f = miFila();
      if (f) return f.estado === "pagado" ? "pagado" : (f.estado === "vencido" ? "vencido" : "esperando");
      return cobro.pagadoEn ? "pagado" : "esperando";
    }

    function boton(clase, texto) {
      var b = el("button", "m-boton " + clase, texto);
      b.type = "button";
      return b;
    }

    function cancelarYEditar() {
      var b = this;
      b.setAttribute("aria-busy", "true");
      b.disabled = true;
      api.cancelarCobro(idMesa, yo).then(function () { pantallaReclamar(idMesa, yo); }, function () {
        b.removeAttribute("aria-busy");
        b.disabled = false;
      });
    }

    /* Pantalla 4: esperando el pago */
    function pintarEsperando() {
      var cab = el("div", "app__cab");
      cab.appendChild(el("h1", "movil-titulo", "Paga tu parte"));
      cuerpo.appendChild(cab);

      var sec = el("section", "m-cobro");
      sec.appendChild(el("p", "m-nota", "Tu cobro" + (panel ? " · Mesa " + panel.numero : "")));
      var monto = el("p", "m-cobro__monto m-monto", Mesa.dineroDeCentavos(cobro.totalCentavos) + " ");
      monto.appendChild(el("span", "movil-etiqueta", "MXN"));
      sec.appendChild(monto);

      var cuenta = el("div", "m-cuenta");
      var f1 = el("div", "m-cuenta__fila");
      f1.appendChild(icono("reloj"));
      f1.appendChild(document.createTextNode("Esperando tu pago"));
      cuenta.appendChild(f1);
      var f2 = el("div", "m-cuenta__fila");
      f2.appendChild(el("span", "m-cuenta__vence", "Vence en"));
      var tiempo = el("span", "m-cuenta__tiempo");
      tiempo.setAttribute("role", "timer");
      f2.appendChild(tiempo);
      cuenta.appendChild(f2);
      var pista = el("div", "m-cuenta__pista");
      var avance = el("div", "m-cuenta__avance");
      pista.appendChild(avance);
      cuenta.appendChild(pista);
      sec.appendChild(cuenta);

      var acciones = el("div", "m-cobro__acciones");
      var enlace = enlaceSeguro(cobro.enlace);
      if (enlace) {
        var pagar = el("a", "m-boton m-boton--primario m-boton--grande");
        pagar.href = enlace;
        pagar.appendChild(icono("banco"));
        pagar.appendChild(document.createTextNode("Pagar con mi banco"));
        acciones.appendChild(pagar);
        var copiar = boton("m-boton--secundario", "Copiar enlace de pago");
        var avisoCopia = el("p", "m-nota oculto");
        avisoCopia.setAttribute("role", "status");
        copiar.addEventListener("click", function () {
          var intento = navigator.clipboard ? navigator.clipboard.writeText(enlace) : Promise.reject();
          intento.then(function () { avisoCopia.textContent = "Enlace copiado."; avisoCopia.classList.remove("oculto"); },
            function () { avisoCopia.textContent = "No se pudo copiar. Mantén presionado el botón de pagar y copia el enlace."; avisoCopia.classList.remove("oculto"); });
        });
        acciones.appendChild(copiar);
        acciones.appendChild(avisoCopia);
      } else {
        /* Sin Pey no hay enlace ni QR: no se inventa ninguno (#3, #8). */
        acciones.appendChild(el("p", "m-nota", "Modo de prueba: todavía no hay enlace de pago real. Llega cuando se conecte con Pey."));
      }
      sec.appendChild(acciones);
      sec.appendChild(el("p", "m-nota", "Paga con CoDi desde la app de tu banco. Si no pagas a tiempo, no se te cobra nada."));
      cuerpo.appendChild(sec);

      if (desfase) {
        var aviso = el("p", "m-ayuda m-ayuda--error");
        aviso.setAttribute("role", "alert");
        aviso.appendChild(icono("error"));
        aviso.appendChild(document.createTextNode("Tu parte cambió porque la mesa cambió. Cancela tu cobro y genera uno nuevo."));
        cuerpo.appendChild(aviso);
      }

      if (DEV) {
        var dev = el("div", "m-seccion");
        dev.appendChild(el("p", "m-nota", "Solo para pruebas"));
        [["Simular pago", "simular-pago"], ["Vencer cobro", "vencer"]].forEach(function (par) {
          var b = boton("m-boton--secundario", par[0]);
          b.addEventListener("click", function () { api.simular(idMesa, yo, par[1]).then(refrescar, function () {}); });
          dev.appendChild(b);
        });
        cuerpo.appendChild(dev);
      }

      var cancelar = boton("m-boton--secundario m-boton--grande", "Cancelar mi cobro y editar");
      cancelar.addEventListener("click", cancelarYEditar);
      accion.appendChild(cancelar);
      accion.classList.remove("oculto");

      detenerCuenta = Mesa.cuentaRegresiva(tiempo, cobro.venceEn, {
        total: Math.max(1, cobro.venceEn - (cobro.creadoEn || cobro.venceEn - 600000)),
        barra: avance, contenedor: cuenta, alVencer: refrescar
      });
    }

    /* El cobro venció sin pago (R7) */
    function pintarVencido() {
      var r = el("section", "m-resultado m-resultado--vencido");
      r.setAttribute("role", "alert");
      var ic = el("span", "m-resultado__icono");
      ic.appendChild(icono("alerta"));
      r.appendChild(ic);
      r.appendChild(el("h2", "m-resultado__titulo", "Tu cobro venció"));
      r.appendChild(el("p", "m-resultado__texto", "No se te cobró nada. Genera uno nuevo para pagar tu parte."));
      cuerpo.appendChild(r);

      var error = el("p", "m-ayuda m-ayuda--error oculto");
      error.setAttribute("role", "alert");
      cuerpo.appendChild(error);

      var nuevo = boton("m-boton--primario m-boton--grande", "Generar un cobro nuevo");
      nuevo.addEventListener("click", function () {
        nuevo.setAttribute("aria-busy", "true");
        nuevo.disabled = true;
        ocupado = true;
        api.cancelarCobro(idMesa, yo).then(function () {
          return api.generarCobro(idMesa, yo, cobro.propina);
        }).then(function (c) {
          ocupado = false;
          pantallaPago(idMesa, yo, c);
        }, function () {
          ocupado = false;
          nuevo.removeAttribute("aria-busy");
          nuevo.disabled = false;
          nuevo.textContent = "Reintentar";
          error.textContent = "";
          error.appendChild(icono("error"));
          error.appendChild(document.createTextNode("No pudimos generar tu cobro. No se te cobró nada."));
          error.classList.remove("oculto");
          Mesa.pintarIconos(error);
        });
      });
      accion.appendChild(nuevo);
      accion.classList.remove("oculto");
    }

    /* Pantalla 5: pagado, con el avance de la mesa */
    function pintarPagado() {
      var falta = panel ? panel.faltaCentavos : null;
      var completa = panel && panel.metaCentavos > 0 && falta === 0;

      var r = el("section", "m-resultado m-resultado--pagado");
      r.setAttribute("role", "status");
      var ic = el("span", "m-resultado__icono");
      ic.appendChild(icono("check"));
      r.appendChild(ic);
      r.appendChild(el("h2", "m-resultado__titulo", "¡Listo, pagaste tu parte!"));
      var texto = el("p", "m-resultado__texto");
      var fuerte = el("strong", "m-monto", Mesa.dineroDeCentavos(cobro.totalCentavos));
      texto.appendChild(document.createTextNode("Pagaste "));
      texto.appendChild(fuerte);
      if (completa) texto.appendChild(document.createTextNode(". ¡La mesa quedó pagada! Gracias."));
      else if (falta !== null) texto.appendChild(document.createTextNode(". A la mesa le faltan " + Mesa.dineroDeCentavos(falta) + " para cerrarse."));
      else texto.appendChild(document.createTextNode("."));
      r.appendChild(texto);
      cuerpo.appendChild(r);
      if (!panel) return;

      var meta = panel.metaCentavos || 1;
      var pctPagado = 100 * panel.pagadoCentavos / meta;
      var pctEspera = 100 * panel.enEsperaCentavos / meta;
      var prog = el("div", "m-progreso");
      if (completa) prog.setAttribute("data-estado", "completo");
      var cabP = el("div", "m-progreso__cabeza");
      cabP.appendChild(el("p", "m-progreso__falta m-monto", "Falta " + Mesa.dineroDeCentavos(falta)));
      cabP.appendChild(el("span", "m-nota m-monto",
        "Pagado " + Mesa.dineroDeCentavos(panel.pagadoCentavos) + " de " + Mesa.dineroDeCentavos(panel.metaCentavos) + " · " + Math.round(pctPagado) + "%"));
      prog.appendChild(cabP);
      var pistaP = el("div", "m-progreso__pista");
      pistaP.setAttribute("role", "progressbar");
      pistaP.setAttribute("aria-label", "Pago de la mesa");
      pistaP.setAttribute("aria-valuemin", "0");
      pistaP.setAttribute("aria-valuemax", String(panel.metaCentavos));
      pistaP.setAttribute("aria-valuenow", String(panel.pagadoCentavos));
      pistaP.setAttribute("aria-valuetext", "Pagado " + Mesa.dineroDeCentavos(panel.pagadoCentavos) + " de " +
        Mesa.dineroDeCentavos(panel.metaCentavos) + ". Falta " + Mesa.dineroDeCentavos(falta) + ".");
      var sPagado = el("span", "m-progreso__pagado");
      sPagado.style.width = pctPagado + "%";
      var sEspera = el("span", "m-progreso__espera");
      sEspera.style.width = pctEspera + "%";
      pistaP.appendChild(sPagado);
      pistaP.appendChild(sEspera);
      prog.appendChild(pistaP);
      var ley = el("ul", "m-progreso__leyenda");
      [["m-muestra--pagado", "Pagado " + Mesa.dineroDeCentavos(panel.pagadoCentavos)],
       ["m-muestra--espera", "En espera " + Mesa.dineroDeCentavos(panel.enEsperaCentavos)],
       ["m-muestra--falta", "Sin cobro " + Mesa.dineroDeCentavos(panel.sinCobroCentavos)]].forEach(function (par) {
        var li = el("li");
        li.appendChild(el("span", "m-muestra " + par[0]));
        li.appendChild(document.createTextNode(par[1]));
        ley.appendChild(li);
      });
      prog.appendChild(ley);
      cuerpo.appendChild(prog);

      var lista = el("ul", "lista-pago");
      lista.setAttribute("aria-label", "Quién ya pagó");
      panel.comensales.forEach(function (c) {
        var li = el("li");
        li.appendChild(avatar(c.nombre, c.orden, true));
        li.appendChild(document.createTextNode(c.nombre + (c.id === yo.id ? " (tú)" : "")));
        li.appendChild(chipEstado(c.estado));
        lista.appendChild(li);
      });
      cuerpo.appendChild(lista);
      if (!completa) cuerpo.appendChild(el("p", "m-nota", "Ya puedes guardar tu celular. La mesa se cierra cuando todos paguen."));
    }

    function pintar() {
      var estado = estadoActual();
      var firma = [estado, desfase, cobro.totalCentavos, cobro.enlace || "",
        panel ? [panel.numero, panel.estado, panel.pagadoCentavos, panel.enEsperaCentavos, panel.faltaCentavos,
          panel.comensales.map(function (c) { return c.id + ":" + c.estado; }).join(",")].join("|") : ""].join("#");
      if (firma === firmaPintada) return;
      firmaPintada = firma;
      if (detenerCuenta) { detenerCuenta(); detenerCuenta = null; }
      cuerpo.textContent = "";
      accion.textContent = "";
      accion.classList.add("oculto");
      if (estado === "pagado") pintarPagado();
      else if (estado === "vencido") pintarVencido();
      else pintarEsperando();
      Mesa.pintarIconos(vista);
    }

    /* R9: si la mesa cambió después de "Listo", el cobro ya no coincide con tu parte. */
    function revisarDesfase() {
      api.obtenerTotal(idMesa, yo, cobro.propina).then(function (t) {
        var d = t.totalCentavos !== cobro.totalCentavos;
        if (d !== desfase) { desfase = d; pintar(); }
      }, function () { /* se reintenta en la siguiente revisión */ });
    }

    function refrescar() {
      if (ocupado) return Promise.resolve();
      var mia = ++secuencia;
      return Promise.all([api.obtenerCobro(idMesa, yo), api.obtenerPanel(idMesa)]).then(function (r) {
        if (mia !== secuencia || ocupado) return;
        if (!r[0]) { pantallaReclamar(idMesa, yo); return; }
        cobro = r[0];
        panel = r[1];
        pintar();
        if (estadoActual() === "esperando") revisarDesfase();
      }, function () { /* sin conexión: la barra de red ya avisa; se reintenta */ });
    }

    pintar();
    refrescar();
    iniciarRevision(refrescar);
  }

  /* ---------- Conexión ---------- */
  window.addEventListener("offline", function () { red.classList.remove("oculto"); });
  window.addEventListener("online", function () { red.classList.add("oculto"); });
  if (!navigator.onLine) red.classList.remove("oculto");

  /* ---------- Arranque ---------- */
  Mesa.tema("auto");
  var idMesa = idMesaDeLaUrl();
  pantallaCarga();

  function arrancar() {
    detectarTransporte().then(function (t) {
      transporte = t;
      return api.obtenerMesa(idMesa);
    }).then(function (mesa) {
      if (mesa.estado !== "abierta") { pantallaMesaCerrada(); return; }
      var guardado = null;
      try { guardado = JSON.parse(sessionStorage.getItem("mesa-" + idMesa + "-yo")); } catch (e) { /* sin sesión previa */ }
      if (!guardado || !guardado.nombre || !guardado.id) { pantallaUnirse(idMesa, mesa); return; }
      /* Quien vuelve a abrir la página sigue donde estaba (con su cobro, si ya lo generó). */
      api.obtenerCobro(idMesa, guardado).then(function (cobro) {
        if (cobro) pantallaPago(idMesa, guardado, cobro);
        else pantallaReclamar(idMesa, guardado);
      }, function () { pantallaReclamar(idMesa, guardado); });
    }).catch(function (e) {
      if (e && e.tipo === "red") { setTimeout(arrancar, 3000); return; }
      pantallaMesaCerrada();
    });
  }
  arrancar();
})();
