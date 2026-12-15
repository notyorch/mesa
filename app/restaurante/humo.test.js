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
