// Catálogo de tipografías locales para la marca. Los .woff2 (subconjunto latin: acentos, ñ, ¿¡) se copian
// de los paquetes de Fontsource a marca/fuentes/ con `node scripts/copiar-fuentes.ts`; Mesa los sirve
// desde ahí y nunca pide fuentes a un CDN. Todas tienen licencia SIL OFL 1.1 (ver docs/terceros.md).

export type FamiliaCatalogo = {
  familia: string;
  /** Paquete de npm del que sale el archivo. */
  paquete: string;
  /** Un archivo por rango de pesos: variable ("100 900") o estático ("400"). */
  archivos: { archivo: string; pesos: string; /** Ruta desde la raíz del repo si el archivo ya vive fuera de marca/fuentes/ (no se duplica). */ ruta?: string }[];
  /** Respaldo si la fuente aún no carga. */
  respaldo: "serif" | "sans-serif";
};

const variable = (familia: string, slug: string, pesos: string, respaldo: "serif" | "sans-serif" = "sans-serif"): FamiliaCatalogo =>
  ({ familia, paquete: `@fontsource-variable/${slug}`, archivos: [{ archivo: `${slug}-latin-wght-normal.woff2`, pesos }], respaldo });

export const FAMILIAS: Record<string, FamiliaCatalogo> = {
  "Bricolage Grotesque": variable("Bricolage Grotesque", "bricolage-grotesque", "200 800"),
  "Figtree": variable("Figtree", "figtree", "300 900"),
  "Playfair Display": variable("Playfair Display", "playfair-display", "400 900", "serif"),
  "Source Sans 3": variable("Source Sans 3", "source-sans-3", "200 900"),
  "Montserrat": variable("Montserrat", "montserrat", "100 900"),
  "Inter": variable("Inter", "inter", "100 900"),
  "DM Serif Display": { familia: "DM Serif Display", paquete: "@fontsource/dm-serif-display", archivos: [{ archivo: "dm-serif-display-latin-400-normal.woff2", pesos: "400" }], respaldo: "serif" },
  "Work Sans": variable("Work Sans", "work-sans", "100 900"),
  "Oswald": variable("Oswald", "oswald", "200 700"),
  "Poppins": { familia: "Poppins", paquete: "@fontsource/poppins", archivos: [{ archivo: "poppins-latin-500-normal.woff2", pesos: "500" }, { archivo: "poppins-latin-700-normal.woff2", pesos: "700", ruta: "diseno/fuentes/poppins-latin-700.woff2" }], respaldo: "sans-serif" },
  "Fraunces": variable("Fraunces", "fraunces", "100 900", "serif"),
  "Lora": variable("Lora", "lora", "400 700", "serif"),
  "Merriweather": variable("Merriweather", "merriweather", "300 900", "serif"),
  "Nunito": variable("Nunito", "nunito", "200 1000"),
  "Josefin Sans": variable("Josefin Sans", "josefin-sans", "100 700"),
};

export type Combinacion = { nombre: string; titulos: string; texto: string; para: string };

/** Combinaciones con nombre que el restaurante elige en `tipografia.combinacion`. */
export const COMBINACIONES: Record<string, Combinacion> = {
  mesa: { nombre: "Mesa", titulos: "Bricolage Grotesque", texto: "Figtree", para: "La de Mesa: juguetona y redonda" },
  clasica: { nombre: "Clásica", titulos: "Playfair Display", texto: "Source Sans 3", para: "Restaurante de mantel largo" },
  moderna: { nombre: "Moderna", titulos: "Montserrat", texto: "Inter", para: "Cocina de autor, barra, rooftop" },
  bistro: { nombre: "Bistró", titulos: "DM Serif Display", texto: "Work Sans", para: "Bistró, vinos, brunch" },
  taqueria: { nombre: "Taquería", titulos: "Oswald", texto: "Poppins", para: "Taquería, torta, antojitos" },
  cafe: { nombre: "Café", titulos: "Fraunces", texto: "Lora", para: "Cafetería, panadería, desayunos" },
  fonda: { nombre: "Fonda", titulos: "Merriweather", texto: "Nunito", para: "Comida casera, cocina económica" },
  fresca: { nombre: "Fresca", titulos: "Josefin Sans", texto: "Work Sans", para: "Mariscos, jugos, ensaladas" },
};

/** Tope del peso total de marca/fuentes/*.woff2 (lo revisa una prueba). */
export const TOPE_FUENTES_BYTES = 800 * 1024;
