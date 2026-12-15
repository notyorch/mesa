// Copia los .woff2 del catálogo (src/marca/fuentes.ts) y su licencia desde node_modules/@fontsource*
// a marca/fuentes/. Se corre a mano después de `npm install` cuando cambia el catálogo:
//   node scripts/copiar-fuentes.ts
import { copyFileSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { FAMILIAS, TOPE_FUENTES_BYTES } from "../src/marca/fuentes.ts";

const destino = join(import.meta.dirname, "..", "marca", "fuentes");
mkdirSync(join(destino, "licencias"), { recursive: true });
let total = 0;
const filas: string[] = [];
for (const f of Object.values(FAMILIAS)) {
  const pkg = join(import.meta.dirname, "..", "node_modules", f.paquete);
  const { version, license } = JSON.parse(readFileSync(join(pkg, "package.json"), "utf8"));
  for (const a of f.archivos) {
    if (a.ruta) continue; // ya vive en otra carpeta (Poppins 700 en diseno/fuentes/): no se duplica
    copyFileSync(join(pkg, "files", a.archivo), join(destino, a.archivo));
    total += statSync(join(destino, a.archivo)).size;
  }
  const slug = f.paquete.split("/")[1];
  if (!f.archivos.every((a) => a.ruta) && f.familia !== "Poppins") copyFileSync(join(pkg, "LICENSE"), join(destino, "licencias", `${slug}.txt`)); // la de Poppins está en diseno/fuentes/LICENSE-poppins.txt
  filas.push(`| ${f.familia} | \`${f.paquete}\` ${version} | ${license} | ${f.archivos.map((a) => a.ruta ?? a.archivo).join(", ")} |`);
}
writeFileSync(join(destino, "LEEME.md"), `# Fuentes locales de la marca\n\nGeneradas por \`node scripts/copiar-fuentes.ts\` desde los paquetes de Fontsource (subconjunto latin). No las edites a mano. Las licencias están en \`licencias/\`.\n\n| Familia | Paquete | Licencia | Archivos |\n|---|---|---|---|\n${filas.join("\n")}\n\nTotal: ${Math.round(total / 1024)} KB.\n`);
console.log(`${Object.keys(FAMILIAS).length} familias, ${Math.round(total / 1024)} KB en ${destino}`);
if (total > TOPE_FUENTES_BYTES) { console.error(`Pasa del tope de ${TOPE_FUENTES_BYTES / 1024} KB.`); process.exit(1); }
