// Bloqueo al escribir en los campos de nombre y sucursal: < y > no entran (ni tecleados, ni pegados, ni arrastrados).
// Usa `quitarAngulares` de app/compartido/nombres.js, la misma lógica que valida el servidor. No toca nada más de lo que escribió la persona.
import { MENSAJE_ANGULARES, quitarAngulares } from "../compartido/nombres.js";

/**
 * `entrada`: el <input>. `avisar(texto)`: escribe en una región aria-live. `alCambiar()`: se llama tras quitar caracteres,
 * porque el navegador ya no dispara otro `input`. El cursor queda donde estaba, descontando solo lo quitado antes de él.
 */
export function bloquearAngulares(entrada, avisar, alCambiar = () => {}) {
  const limpiar = () => {
    const r = quitarAngulares(entrada.value, entrada.selectionStart ?? entrada.value.length);
    if (!r.quitados) return false;
    entrada.value = r.valor;
    entrada.setSelectionRange?.(r.cursor, r.cursor);
    avisar(MENSAJE_ANGULARES);
    return true;
  };
  // Teclear < o >: se descarta antes de que entre, así el texto y el cursor ni se mueven.
  entrada.addEventListener("beforeinput", (ev) => {
    if (typeof ev.data === "string" && /^[<>]+$/.test(ev.data)) { ev.preventDefault(); avisar(MENSAJE_ANGULARES); }
  });
  // Pegar, arrastrar, autocompletar, IME: se limpia lo que haya entrado.
  entrada.addEventListener("input", () => { if (limpiar()) alCambiar(); });
}
