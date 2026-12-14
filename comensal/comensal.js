/*
 * Web del comensal, pantalla 1 (issue #12): abrir la mesa desde el QR,
 * unirse con un nombre y ver la cuenta y quién se ha unido.
 *
 * Datos: hoy vienen de datos-prueba.js. Cuando exista el backend (#6),
 * solo hay que reemplazar el objeto `api` de abajo. Las pantallas no cambian.
 * Montos: siempre centavos enteros; solo se formatean al mostrar.
 * Textos: copiados de diseno/contenido.md.
 */
(function () {
  "use strict";

  /* ---------- Acceso a datos (lo único que cambia con el backend real) ---------- */
  var api = {
    obtenerMesa: function (idMesa) {
      return new Promise(function (resolver, rechazar) {
        setTimeout(function () {
          var mesa = window.MESA_DATOS_PRUEBA && window.MESA_DATOS_PRUEBA.mesas[idMesa];
          if (!mesa) { rechazar({ tipo: "no-encontrada" }); return; }
          resolver(JSON.parse(JSON.stringify(mesa)));
        }, 400);
      });
    },
    unirse: function (idMesa, nombre) {
      return api.obtenerMesa(idMesa).then(function (mesa) {
        var orden = mesa.comensales.length + 2;
        return { id: "yo", nombre: nombre, orden: orden };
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
      var icono = el("span", "m-pantalla-estado__icono");
      if (opciones.error) {
        icono.style.background = "var(--error-fondo)";
        icono.style.color = "var(--error)";
      }
      var i = el("span");
      i.setAttribute("data-icono", opciones.icono);
      icono.appendChild(i);
      caja.appendChild(icono);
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
        pantallaCuenta(idMesa, mesa, yo);
      }, function () { pantallaMesaCerrada(); });
    });
    entrada.focus();
  }

  function pantallaCuenta(idMesa, mesa, yo) {
    app.setAttribute("aria-busy", "false");
    limpiar();

    var cab = el("div", "app__cab");
    cab.appendChild(el("h1", "movil-titulo", "La cuenta de la Mesa " + mesa.numero));
    cab.appendChild(avatar(yo.nombre, yo.orden, false));
    vista.appendChild(cab);

    var quienes = mesa.comensales.concat([yo]);
    var bloque = el("div");
    bloque.appendChild(el("p", "m-nota", "En la mesa"));
    var quien = el("div", "quien");
    quien.setAttribute("role", "list");
    quienes.forEach(function (c) {
      var p = persona(c);
      if (c === yo) p.appendChild(document.createTextNode(" (tú)"));
      p.setAttribute("role", "listitem");
      quien.appendChild(p);
    });
    bloque.appendChild(quien);
    vista.appendChild(bloque);

    if (!mesa.articulos.length) {
      vista.appendChild(el("p", "m-pantalla-estado__titulo", "La cuenta viene en camino"));
      vista.appendChild(el("p", "app__texto", "El mesero está capturando los platillos. Aparecen aquí en un momento."));
      return;
    }

    var lista = el("ul", "m-lista");
    var total = 0;
    mesa.articulos.forEach(function (a) {
      total += a.montoCentavos;
      var fila = el("li", "cuenta__fila");
      fila.appendChild(el("span", "", a.nombre));
      fila.appendChild(el("span", "m-monto", Mesa.dineroDeCentavos(a.montoCentavos)));
      lista.appendChild(fila);
    });
    vista.appendChild(lista);

    var pie = el("div", "cuenta__total");
    pie.appendChild(el("span", "", "Total de la cuenta"));
    pie.appendChild(el("span", "m-monto", Mesa.dineroDeCentavos(total)));
    vista.appendChild(pie);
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
    if (guardado && guardado.nombre) pantallaCuenta(idMesa, mesa, guardado);
    else pantallaUnirse(idMesa, mesa);
  }, function () { pantallaMesaCerrada(); });
})();
