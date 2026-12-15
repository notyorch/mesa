// CSV mínimo (RFC 4180): comas, comillas dobles con "" escapadas y saltos de línea dentro de comillas. UTF-8, con o sin BOM.
export const MAX_CSV_BYTES = 256 * 1024;

export class ErrorCsv extends Error {}

export function parsearCsv(texto: string): string[][] {
  const t = texto.charCodeAt(0) === 0xfeff ? texto.slice(1) : texto;
  const filas: string[][] = [];
  let fila: string[] = [];
  let celda = "";
  let entre = false;
  let hayContenido = false;
  const cerrarFila = () => {
    fila.push(celda);
    if (fila.some((c) => c.trim() !== "")) filas.push(fila);
    fila = [];
    celda = "";
    hayContenido = false;
  };
  for (let i = 0; i < t.length; i++) {
    const c = t[i]!;
    if (entre) {
      if (c === '"') {
        if (t[i + 1] === '"') { celda += '"'; i++; } else entre = false;
      } else celda += c;
    } else if (c === '"' && celda === "") { entre = true; hayContenido = true; }
    else if (c === ",") { fila.push(celda); celda = ""; hayContenido = true; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && t[i + 1] === "\n") i++; cerrarFila(); }
    else { celda += c; hayContenido = true; }
  }
  if (entre) throw new ErrorCsv("Falta cerrar unas comillas en el archivo.");
  if (hayContenido || celda !== "") cerrarFila();
  return filas;
}
