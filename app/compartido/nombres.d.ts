export const MAX_TEXTO_MARCA: number;
export const MENSAJE_PROHIBIDO: string;
export const MENSAJE_ANGULARES: string;
export function normalizar(texto: string): string;
export function pareceOficial(texto: string): boolean;
export function quitarAngulares(valor: string, cursor?: number): { valor: string; quitados: number; cursor: number };
export function errorTextoMarca(valor: unknown, opciones: { obligatorio: boolean; etiqueta: string }): string | null;
