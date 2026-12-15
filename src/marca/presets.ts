// Temas completos de un toque para el menú Personalización. Cada preset trae solo lo que cambia respecto a Mesa
// (los demás tokens quedan como en diseno/tokens.css) y NO trae nombre ni logo: eso es del restaurante.
// Una prueba exige contraste AA (4.5:1) en Día y Noche, con el fondo de widgets que cada preset propone y con los otros tres.

import type { Fondo, Forma, Paleta } from "./marca.ts";

export type Preset = {
  id: string;
  nombre: string;
  descripcion: string;
  combinacion: string;
  forma: Forma;
  fondo: Fondo;
  colores: { dia: Paleta; noche: Paleta };
};

/** Sombra dura de un color: `3px 3px 0 <color>`, como en tokens.css. */
const sombras = (color: string, tam: [string, string] = ["3px", "6px"]) => ({ "sombra-1": `${tam[0]} ${tam[0]} 0 ${color}`, "sombra-2": `${tam[1]} ${tam[1]} 0 ${color}` });

export const PRESETS: Preset[] = [
  {
    id: "mesa", nombre: "Mesa", descripcion: "Violeta y mango, el tema de Mesa.",
    combinacion: "mesa", forma: "redondeada", fondo: "solido", colores: { dia: {}, noche: {} },
  },
  {
    id: "el-tejolote", nombre: "El Tejolote", descripcion: "Terracota cálida y letras de bistró.",
    combinacion: "bistro", forma: "redondeada", fondo: "solido",
    colores: {
      dia: {
        "fondo": "#fbf3e6", "superficie": "#ffffff", "superficie-hundida": "#f1e4cd", "linea": "#e2d0b0", "tinta": "#2a1a12", "tinta-suave": "#5e4a3d",
        "primario": "#b23a1e", "primario-presionado": "#8f2d15", "sobre-primario": "#ffffff", "primario-suave": "#fbdccf", "sobre-acento": "#140a05", ...sombras("#2a1a12"),
      },
      noche: {
        "fondo": "#1f130d", "superficie": "#2c1c14", "superficie-hundida": "#160d08", "linea": "#4a3326", "tinta": "#fbf3e6", "tinta-suave": "#d7c3ad",
        "primario": "#f08a63", "primario-presionado": "#f6a483", "sobre-primario": "#2a1a12", "primario-suave": "#4a2418", "sobre-acento": "#2a1a12", ...sombras("#b23a1e"),
      },
    },
  },
  {
    id: "tulum", nombre: "Tulum", descripcion: "Verde mar y esquinas suaves, para mariscos y jugos.",
    combinacion: "fresca", forma: "suave", fondo: "solido",
    colores: {
      dia: {
        "fondo": "#eefaf6", "superficie": "#ffffff", "superficie-hundida": "#dcf1ea", "linea": "#c3e3d8", "tinta": "#0d2b26", "tinta-suave": "#3d5f58",
        "primario": "#0a6f61", "primario-presionado": "#08594e", "sobre-primario": "#ffffff", "primario-suave": "#cdeee6", ...sombras("#0d2b26"),
      },
      noche: {
        "fondo": "#0a1f1c", "superficie": "#11302b", "superficie-hundida": "#07150f", "linea": "#1f4a42", "tinta": "#eafaf5", "tinta-suave": "#a9cfc6",
        "primario": "#4fd1b8", "primario-presionado": "#7ae0cc", "sobre-primario": "#07211d", "primario-suave": "#15463e", ...sombras("#0a6f61"),
      },
    },
  },
  {
    id: "medianoche", nombre: "Medianoche", descripcion: "Azul marino y dorado, esquinas rectas y letra clásica.",
    combinacion: "clasica", forma: "recta", fondo: "solido",
    colores: {
      dia: {
        "fondo": "#f4f1ea", "superficie": "#fffdf8", "superficie-hundida": "#e9e4d8", "linea": "#d8d0bd", "tinta": "#14213d", "tinta-suave": "#4a5470",
        "primario": "#1d3566", "primario-presionado": "#14264a", "sobre-primario": "#ffffff", "primario-suave": "#dfe5f4", ...sombras("#14213d"),
      },
      noche: {
        "fondo": "#0c1424", "superficie": "#141f36", "superficie-hundida": "#080d18", "linea": "#25324f", "tinta": "#f4f1ea", "tinta-suave": "#bcc4d8",
        "primario": "#e3b448", "primario-presionado": "#f0c868", "sobre-primario": "#14213d", "primario-suave": "#2b3550", ...sombras("#e3b448"),
      },
    },
  },
  {
    id: "tinta", nombre: "Tinta", descripcion: "Blanco y negro, solo contorno y esquinas rectas.",
    combinacion: "moderna", forma: "recta", fondo: "contorno",
    colores: {
      dia: {
        "fondo": "#ffffff", "superficie": "#ffffff", "superficie-hundida": "#f0f0f0", "linea": "#d4d4d4", "tinta": "#111111", "tinta-suave": "#4d4d4d",
        "primario": "#111111", "primario-presionado": "#333333", "sobre-primario": "#ffffff", "primario-suave": "#ececec", ...sombras("#111111"),
      },
      noche: {
        "fondo": "#0b0b0b", "superficie": "#141414", "superficie-hundida": "#000000", "linea": "#333333", "tinta": "#f5f5f5", "tinta-suave": "#b8b8b8",
        "primario": "#f5f5f5", "primario-presionado": "#d6d6d6", "sobre-primario": "#0b0b0b", "primario-suave": "#262626", ...sombras("#f5f5f5"),
      },
    },
  },
  {
    id: "cristal", nombre: "Cristal", descripcion: "Azul claro con vidrio esmerilado y esquinas amplias.",
    combinacion: "moderna", forma: "amplia", fondo: "cristal",
    colores: {
      dia: {
        "fondo": "#e8f0ff", "superficie": "#ffffff", "superficie-hundida": "#d8e4fb", "linea": "#bccdee", "tinta": "#0f1f3d", "tinta-suave": "#3d4f73",
        "primario": "#2f5de0", "primario-presionado": "#2347b5", "sobre-primario": "#ffffff", "primario-suave": "#dbe5ff", ...sombras("rgba(15,31,61,0.18)", ["2px", "4px"]),
      },
      noche: {
        "fondo": "#0a1226", "superficie": "#16213f", "superficie-hundida": "#060a16", "linea": "#2a3a63", "tinta": "#eef3ff", "tinta-suave": "#b6c3e3",
        "primario": "#8fb0ff", "primario-presionado": "#b0c8ff", "sobre-primario": "#0a1226", "primario-suave": "#1f2f5c", ...sombras("rgba(143,176,255,0.25)", ["2px", "4px"]),
      },
    },
  },
];

/** Id anterior de "El Tejolote": las marcas guardadas en `marca_guardada` antes del renombre lo traen. Se acepta al leer. */
const ALIAS: Record<string, string> = { "cigarra-zurda": "el-tejolote" };

export const presetPorId = (id: unknown): Preset | undefined => {
  const buscado = typeof id === "string" ? (ALIAS[id] ?? id) : id;
  return PRESETS.find((p) => p.id === buscado);
};
