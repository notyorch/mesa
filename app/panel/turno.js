// Reloj de turno del panel del mesero (#52): franja con las horas como contador principal y los minutos como segundo contador.
// El servidor manda el fin del turno y su hora; aquí solo se muestra. El bloqueo real lo hace el servidor (403 turno_inactivo).
import { contadores, restanteSeg } from "../compartido/turno.js";

/** Texto accesible del tiempo restante: "5 horas 23 minutos". */
export function textoRestante(seg) {
  const c = contadores(seg);
  if (c.menosDeUnMinuto) return "menos de 1 minuto";
  const h = c.horas ? `${c.horas} ${c.horas === 1 ? "hora" : "horas"}` : "";
  const m = `${c.minutos} ${c.minutos === 1 ? "minuto" : "minutos"}`;
  return h && c.minutos ? `${h} ${m}` : h || m;
}

/** Estado de la franja: "inactivo" (sin turno o vencido), "poco" (menos de 15 min) o "activo". */
export function estadoTurno(turno, desfaseMs, ahoraLocalMs) {
  if (!turno?.activo) return { estado: "inactivo", seg: 0 };
  const seg = restanteSeg(turno.fin, desfaseMs, ahoraLocalMs);
  if (seg <= 0) return { estado: "inactivo", seg: 0 };
  return { estado: seg < 15 * 60 ? "poco" : "activo", seg };
}
