// npm run importar:odoo — copia el menú de un Odoo Community (productos disponibles en el POS) a Mesa. Variables: ver docs/restaurante.md.
import { enviarAMesa, leerMenuOdoo } from "../src/restaurante/odoo.ts";

try {
  const platillos = await leerMenuOdoo(process.env);
  console.log(`Odoo: ${platillos.length} productos disponibles en el POS.`);
  const r = await enviarAMesa(process.env, platillos);
  console.log(`Mesa: ${r.creados} nuevos y ${r.actualizados} actualizados.`);
} catch (e) {
  console.error(`No se importó: ${e instanceof Error ? e.message : e}`);
  process.exitCode = 1;
}
