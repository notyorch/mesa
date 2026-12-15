// Capturas del menú Personalización: el menú a 390, 768 y 1366 px, y la vista previa del pago con cada fondo de widgets en Día y Noche.
// No es parte de `npm test`. Uso:  PLAYWRIGHT_DIR=/ruta/a/node_modules/.. node app/restaurante/capturas-personalizacion.mjs [carpeta]
// Levanta la app en un puerto libre con base en memoria y token falso: no usa .env, Pey, internet ni el servidor real.
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { abrirDb } from "../../src/db.ts";
import { crearApp } from "../../src/app.ts";

const require = createRequire((process.env.PLAYWRIGHT_DIR ?? process.cwd()) + "/");
const { chromium } = require("playwright");
const salida = process.argv[2] ?? "capturas-personalizacion";
mkdirSync(salida, { recursive: true });
const REST = "restaurante-falso-solo-para-pruebas";
const app = crearApp(abrirDb(":memory:"), { restaurante: { token: REST } });
await app.listen({ port: 0, host: "127.0.0.1" });
const base = `http://127.0.0.1:${app.server.address().port}`;

const nav = await chromium.launch();
let fallos = 0;
const ok = (c, m) => { if (!c) { fallos++; console.log("FALLA:", m); } };
try {
  const ctx = await nav.newContext({ viewport: { width: 1366, height: 900 }, locale: "es-MX", timezoneId: "America/Mexico_City" });
  const p = await ctx.newPage();
  const errores = [];
  p.on("pageerror", (e) => errores.push(e.message));
  p.on("console", (m) => { if (m.type() === "error") errores.push(m.text()); });
  await p.goto(`${base}/restaurante`);
  await p.fill("#token", REST);
  await p.click("button[type=submit]");
  await p.getByRole("button", { name: "Personalización" }).click();
  await p.waitForSelector(".pers__marco");
  const marco = p.frameLocator(".pers__marco");
  await marco.locator(".pie-marca").waitFor();
  await p.waitForTimeout(500);

  // Escritorio 1328x820: barra fija, celular entero a la vista y fijo al bajar; Opciones avanzadas cerrado.
  await p.setViewportSize({ width: 1328, height: 820 });
  await p.waitForTimeout(500);
  await p.screenshot({ path: join(salida, "escritorio-1328x820-arriba.png") });
  const cel = () => p.locator(".pers__telefono").boundingBox();
  await p.mouse.wheel(0, 300);
  await p.waitForTimeout(300);
  const antes = await cel();
  ok(antes.y >= 0 && antes.y + antes.height <= 820, `el celular no cabe en 820 px: y ${antes.y}, alto ${antes.height}`);
  await p.mouse.wheel(0, 700);
  await p.waitForTimeout(300);
  const despues = await cel();
  ok(Math.abs(despues.y - antes.y) < 2, `el celular no se queda fijo: ${antes.y} -> ${despues.y}`);
  await p.screenshot({ path: join(salida, "escritorio-1328x820-abajo.png") });
  await p.mouse.wheel(0, -2000);
  await p.waitForTimeout(200);
  ok((await p.locator(".rest__fija").boundingBox()).y === 0, "la barra de pestañas no queda fija arriba");
  ok(!(await p.locator("#pers-avanzadas").evaluate((d) => d.open)), "Opciones avanzadas debe estar cerrado por omisión");

  for (const ancho of [390, 768, 1366]) {
    await p.setViewportSize({ width: ancho, height: 900 });
    await p.waitForTimeout(400);
    const sobra = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    ok(sobra <= 0, `scroll horizontal de ${sobra}px a ${ancho}px`);
    await p.screenshot({ path: join(salida, `menu-${ancho}.png`), fullPage: true });
  }

  // Preset Cristal y los cuatro fondos, en Día y Noche: se captura solo el marco del celular.
  await p.setViewportSize({ width: 1366, height: 1000 });
  await p.getByRole("button", { name: /^Cristal/ }).click();
  for (const [tema, nombreTema] of [["dia", "Día"], ["noche", "Noche"]]) {
    await p.getByRole("group", { name: "Tema de la vista previa" }).getByRole("button", { name: nombreTema }).click();
    for (const [clave, nombre] of [["solido", /^Sólidos/], ["translucido", /^Translúcidos/], ["cristal", /^Desenfoque/], ["contorno", /^Sin fondo/]]) {
      await p.getByRole("group", { name: "Fondo de los widgets" }).getByRole("button", { name: nombre }).click();
      await p.waitForTimeout(600);
      const dentro = await marco.locator("html").evaluate((h) => h.dataset.theme);
      ok(dentro === tema, `el marco debería estar en ${tema} y está en ${dentro}`);
      await p.locator(".pers__telefono").screenshot({ path: join(salida, `previa-${clave}-${tema}.png`) });
    }
  }

  // Un color con poco contraste se avisa en vivo, sin bloquear.
  await p.getByRole("button", { name: /^Mesa/ }).first().click();
  await p.locator("#pers-avanzadas > summary").click();
  await p.screenshot({ path: join(salida, "escritorio-avanzadas-abiertas.png"), fullPage: true });
  await p.getByRole("group", { name: "Tema de la vista previa" }).getByRole("button", { name: "Día" }).click();
  await p.locator('input[aria-label^="Código hexadecimal: Tinta"]').fill("#e0e0e0");
  await p.waitForTimeout(700);
  const aviso = await p.locator(".pers__pares").first().innerText();
  ok(/No cumple AA/.test(aviso) || (await p.locator(".pers__paleta").innerText()).includes("No cumple AA"), "debe aparecer 'No cumple AA' junto al par");
  await p.locator(".pers__paleta").screenshot({ path: join(salida, "paleta-aviso.png") });
  ok(await p.getByRole("button", { name: "Descartar cambios" }).isEnabled(), "Descartar debería estar activo con cambios");
  await p.getByRole("button", { name: "Descartar cambios" }).click();
  await p.waitForTimeout(300);
  ok(await p.getByRole("button", { name: "Descartar cambios" }).isDisabled(), "Descartar debería desactivarse al volver a lo guardado");

  // Publicar: la marca queda en la app sin reiniciar.
  await p.getByRole("button", { name: /^La Cigarra Zurda/ }).click();
  await p.fill("#pers-nombre", "La Cigarra Zurda");
  await p.getByRole("button", { name: "Guardar y publicar" }).click();
  await p.waitForTimeout(1200);
  const m = await (await fetch(`${base}/marca.json`)).json();
  ok(m.nombre === "La Cigarra Zurda", "la marca publicada debe verse en /marca.json");
  await p.screenshot({ path: join(salida, "menu-publicado-1366.png"), fullPage: true });

  ok(errores.length === 0, `errores de consola: ${errores.join(" | ")}`);
} finally {
  await nav.close();
  await app.close();
}
console.log(fallos ? `${fallos} fallas` : "Sin fallas. Capturas en " + salida);
process.exit(fallos ? 1 : 0);
