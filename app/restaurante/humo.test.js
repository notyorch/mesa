// Humo del panel del restaurante: lo servido no deja iconos de botón sin tamaño (el "+" gigante de "Agregar platillo")
// y no vuelve el selector de archivo nativo sin estilo. Revisa el CSS y el JS que sirve el servidor real del repo.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { abrirDb } from "../../src/db.ts";
import { crearApp } from "../../src/app.ts";

const app = crearApp(abrirDb(":memory:"), { restaurante: { token: "token-falso-solo-para-pruebas" } });
await app.listen({ port: 0, host: "127.0.0.1" });
const base = `http://127.0.0.1:${app.server.address().port}`;
after(() => app.close());
const texto = async (ruta) => {
  const r = await fetch(base + ruta);
  assert.equal(r.status, 200, ruta);
  return r.text();
};

/** Reglas "selector { cuerpo }" de un CSS sin comentarios (sin anidar @media: basta para estas hojas). */
const reglas = (css) => [...css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ sel: m[1].trim(), cuerpo: m[2] }));

test("los iconos de botón tienen tamaño: el brandbook fija .m-ico y ninguna regla de /restaurante lo pisa", async () => {
  const bundle = reglas(await texto("/diseno/bundle.css"));
  const ico = bundle.find((r) => r.sel === ".m-ico");
  assert.ok(ico && /width:\s*24px/.test(ico.cuerpo) && /height:\s*24px/.test(ico.cuerpo), ".m-ico debe medir 24px");
  const html = await texto("/restaurante");
  for (const hoja of [...html.matchAll(/href="(\/app\/[^"]+\.css)"/g)].map((m) => m[1])) {
    for (const r of reglas(await texto(hoja))) {
      for (const sel of r.sel.split(",").map((s) => s.trim())) {
        // Una regla que da ancho a "svg" en general (p. ej. ".grafica svg { width: 100% }") alcanza a los iconos de los botones dentro de esa caja.
        if (/(^|\s|>)svg(\s|$|:not\()/.test(sel) && /(^|;)\s*(width|height)\s*:/.test(r.cuerpo)) {
          assert.ok(/svg:not\(\.m-ico\)/.test(sel) || /\.m-ico|m-qr/.test(sel), `${hoja}: "${sel}" cambia el tamaño de los iconos (.m-ico) de los botones`);
        }
      }
    }
  }
});

test("restaurante.js: los iconos salen del brandbook (data-icono) y no arma SVG propios dentro de botones", async () => {
  const js = await texto("/app/restaurante/restaurante.js");
  assert.match(js, /data-icono/);
  assert.match(js, /Mesa\.pintarIconos/);
  // Los SVG que arma el panel (s("svg", …)) son gráficas: llevan viewBox y van en secciones .grafica, nunca en un botón.
  for (const m of js.matchAll(/s\("svg",\s*\{([^}]*)\}/g)) assert.match(m[1], /viewBox/);
  assert.doesNotMatch(js, /h\("button"[^;]*s\("svg"/);
  assert.doesNotMatch(js, /innerHTML/);
});

test("el selector de CSV es el botón del brandbook y el input nativo queda accesible, no con display:none", async () => {
  const js = await texto("/app/restaurante/restaurante.js");
  assert.match(js, /type: "file"[^}]*class: "m-oculto/);
  assert.match(js, /h\("label", \{ class: "m-boton m-boton--secundario", for: "archivo-csv" \}, "Elegir archivo CSV"\)/);
  assert.match(js, /addEventListener\("drop"/);
  const css = await texto("/app/restaurante/restaurante.css");
  assert.doesNotMatch(css, /rest__archivo[^{]*\{[^}]*display:\s*none/);
});

test("el menú es una tabla editable con encabezados y campos etiquetados", async () => {
  const js = await texto("/app/restaurante/restaurante.js");
  assert.match(js, /h\("table", \{ class: "tabla hoja" \}/);
  for (const col of ["Platillo", "Precio", "Moneda", "Categoría", "Activo", "Acciones"]) assert.match(js, new RegExp(`encabezado\\("${col}"`));
  for (const campo of ["Precio de", "Moneda de", "Categoría de", "Activo:", "Borrar"]) assert.ok(js.includes(campo), campo);
});

test("la llave pública de Mesa está oculta por omisión: botones Mostrar/Ocultar y Copiar, y el PEM solo entra al DOM al mostrarla", async () => {
  const js = await texto("/app/restaurante/restaurante.js");
  const fn = js.slice(js.indexOf("function llavePublica("), js.indexOf("function llavePublica(") + 2500);
  assert.match(fn, /"aria-expanded": "false"/); // empieza cerrada
  assert.match(fn, /"aria-controls"/);
  assert.ok(fn.includes('"Mostrar"') && fn.includes('"Ocultar"') && fn.includes('"Copiar llave pública"'));
  assert.match(fn, /zona\.replaceChildren\(\);/); // ocultar la quita del DOM
  // El PEM solo aparece dentro del textarea que se crea al mostrar y en la copia; la zona nace vacía y la huella es corta.
  assert.equal([...js.matchAll(/publicaPem/g)].length, 2, "publicaPem: solo el textarea al mostrar y el portapapeles");
  assert.match(fn, /id: "pos-llave-zona"\s*\}\)/);
  assert.match(fn, /huellaCorta\(llave\.huella\)/);
  assert.doesNotMatch(js, /h\("textarea",[^)]*publicaPem[^)]*\)[^;]*\n[^\n]*fila-botones[^\n]*copiar\)/); // ya no hay textarea fijo junto al botón
  // Ningún otro secreto se pinta por omisión: la API key del POS es un campo password y solo muestra los últimos 4.
  assert.match(js, /id: "pos-key", etiqueta: "API key de tu POS", type: "password"/);
  assert.match(js, /Los secretos no se capturan ni se ven aquí/);
});

test("Personalización: barra de pestañas fija, Opciones avanzadas cerrado por omisión y Guardar después de ellas", async () => {
  const css = await texto("/app/restaurante/restaurante.css");
  const fija = reglas(css).find((r) => r.sel === ".rest__fija");
  assert.ok(fija && /position:\s*sticky/.test(fija.cuerpo) && /top:\s*0/.test(fija.cuerpo) && /z-index:\s*\d+/.test(fija.cuerpo) && /background:\s*var\(--superficie\)/.test(fija.cuerpo));
  assert.doesNotMatch(css, /\.pers__acciones\s*\{[^}]*sticky/); // Guardar va al final de la página, no pegado abajo
  const js = await texto("/app/restaurante/restaurante.js");
  assert.match(js, /h\("header", \{ class: "panel__barra rest__fija" \}[^\n]*nav, btnTema, salir/); // las pestañas viven en la barra fija de todas las vistas
  const pers = await texto("/app/restaurante/personalizacion.js");
  const det = pers.match(/h\("details", \{ class: "pers__avanzadas"[^)]*\)/)?.[0] ?? "";
  assert.ok(det && !/\bopen\b/.test(det.split("h(\"summary\"")[0]), "<details> sin atributo open");
  assert.ok(pers.includes('"Opciones avanzadas: colores y tipografía"'));
  const orden = (t) => pers.indexOf(t, pers.indexOf("const controles = h("));
  assert.ok(orden("avanzadas,") > 0 && orden("avanzadas,") < orden('h("div", { class: "pers__acciones" }'));
  assert.ok(orden('h("div", { class: "pers__acciones" }') < orden("publicar, descartar, deshacer"));
  // Colores y tipografía solo existen dentro de las opciones avanzadas.
  const ctl = pers.slice(pers.indexOf("const controles = h("));
  assert.doesNotMatch(ctl, /seccion\("t-pers-(colores|tipografia)"/);
});

test("la pantalla de acceso ofrece mantener la sesión: localStorage solo si se marca la casilla y Salir lo borra", async () => {
  const js = await texto("/app/restaurante/restaurante.js");
  assert.match(js, /id: "mantener-sesion"/);
  assert.match(js, /guardado\(token, mantener\.checked\)/);
  assert.match(js, /\(persistente \? localStorage : sessionStorage\)\.setItem\(CLAVE_TOKEN, valor\)/);
  // Salir (cerrarSesion) borra el token de los dos almacenes.
  assert.match(js, /function cerrarSesion\(mensaje\) \{\s*token = "";\s*guardado\(null\);/);
  assert.match(js, /sessionStorage\.removeItem\(CLAVE_TOKEN\);\s*localStorage\.removeItem\(CLAVE_TOKEN\);/);
});
