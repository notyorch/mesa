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
  function leerMesa(idMesa) {
    var mesa = window.MESA_DATOS_PRUEBA && window.MESA_DATOS_PRUEBA.mesas[idMesa];
    return mesa ? mesa : null;
  }

  var api = {
    obtenerMesa: function (idMesa) {
      return new Promise(function (resolver, rechazar) {
        setTimeout(function () {
          var mesa = leerMesa(idMesa);
          if (!mesa) { rechazar({ tipo: "no-encontrada" }); return; }
          resolver(JSON.parse(JSON.stringify(mesa)));
        }, 400);
      });
    },
    unirse: function (idMesa, nombre) {
      return api.obtenerMesa(idMesa).then(function (mesa) {
        return { id: "yo", nombre: nombre, orden: mesa.comensales.length + 2 };
      });
    },
    /* Cuenta de la mesa con las partes calculadas por el backend. */
    obtenerCuenta: function (idMesa, yo) {
      return new Promise(function (resolver, rechazar) {
        setTimeout(function () {
          var mesa = leerMesa(idMesa);
          if (!mesa) { rechazar({ tipo: "no-encontrada" }); return; }
          resolver(window.MESA_BACKEND_SIMULADO.cuenta(idMesa, mesa, yo));
        }, 150);
      });
    },
    /* Reclama o suelta un artículo y devuelve la cuenta actualizada. */
    alternarReclamo: function (idMesa, yo, idArticulo) {
      return new Promise(function (resolver, rechazar) {
        setTimeout(function () {
          var mesa = leerMesa(idMesa);
          if (!mesa) { rechazar({ tipo: "no-encontrada" }); return; }
          window.MESA_BACKEND_SIMULADO.alternar(idMesa, mesa, yo, idArticulo);
          resolver(window.MESA_BACKEND_SIMULADO.cuenta(idMesa, mesa, yo));
        }, 250);
      });
    }
  };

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

  function limpiar() {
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
      }, function () { pantallaMesaCerrada(); });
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

      /* #14 (propina, total y "Listo") toma el relevo desde este evento. */
      siguiente.addEventListener("click", function () {
        document.dispatchEvent(new CustomEvent("mesa:revisar-total", { detail: { idMesa: idMesa, yo: yo } }));
      });

      pintar(cuenta);
    }, function () { pantallaMesaCerrada(); });
  }

  /* ---------- Conexión ---------- */
  window.addEventListener("offline", function () { red.classList.remove("oculto"); });
  window.addEventListener("online", function () { red.classList.add("oculto"); });
  if (!navigator.onLine) red.classList.remove("oculto");

  /* ---------- Arranque ---------- */
  Mesa.tema("auto");
  var idMesa = idMesaDeLaUrl();
  pantallaCarga();
  api.obtenerMesa(idMesa).then(function (mesa) {
    if (mesa.estado !== "abierta") { pantallaMesaCerrada(); return; }
    var guardado = null;
    try { guardado = JSON.parse(sessionStorage.getItem("mesa-" + idMesa + "-yo")); } catch (e) { /* sin sesión previa */ }
    if (guardado && guardado.nombre) pantallaReclamar(idMesa, guardado);
    else pantallaUnirse(idMesa, mesa);
  }, function () { pantallaMesaCerrada(); });
})();
