// Imprime el contraste mínimo de cada preset con cada fondo de widgets y lo que no llega a 4.5:1. Uso: node scripts/revisar-presets.ts
import { PRESETS } from "../src/marca/presets.ts";
import { FONDOS, listarContrastes } from "../src/marca/marca.ts";

for (const p of PRESETS) for (const f of FONDOS) {
  const todos = listarContrastes(p.colores, f);
  const malos = todos.filter((c) => !c.ok);
  console.log(p.id, f, "mínimo", Math.min(...todos.map((c) => c.razon)).toFixed(2), malos.map((c) => `${c.tema}:${c.texto}/${c.fondo}=${c.razon.toFixed(2)}`).join(" "));
}
