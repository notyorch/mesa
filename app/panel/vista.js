// Lógica pura del panel del mesero: de los datos del API a lo que se pinta. Sin DOM, para probarla con node:test.
// No calcula partes ni totales de la cuenta: solo lee lo que manda el backend (docs/api.md).

/** Eventos SSE de docs/api.md. Ante cualquiera se vuelve a pedir GET /api/mesas/:mesa. */
export const EVENTOS = [
  "conectado", "comensal_unido", "reclamo_cambiado", "articulo_cambiado", "propina_cambiada", "listo",
  "comensal_desbloqueado", "cobro_creado", "cobro_pagado", "cobro_expirado", "cobro_cancelado", "cobro_error",
  "faltante_cubierto", "reembolso_resuelto", "pago_duplicado", "pago_monto_distinto", "alerta_pago_resuelta", "mesa_cerrada", "mesa_eliminada",
];

const MAX_MONTO_CENTAVOS = 10_000_000; // el mismo tope que el API

const FORMATO = new Intl.NumberFormat("es-MX", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** 20350 → "$203.50". En el navegador usa Mesa.dineroDeCentavos del brandbook; fuera de él, el mismo formato. */
export function pesos(centavos) {
  const mesa = globalThis.Mesa;
  if (mesa && typeof mesa.dineroDeCentavos === "function") return mesa.dineroDeCentavos(centavos);
  return "$" + FORMATO.format(Math.round(centavos) / 100);
}

/** "25.50" → 2550. Acepta "$", coma de miles y hasta dos decimales. Devuelve null si no es un monto válido. */
export function pesosACentavos(texto) {
  let t = String(texto ?? "").trim().replace(/^\$/, "");
  if (/^\d+,\d{1,2}$/.test(t)) t = t.replace(",", "."); // coma decimal: "90,25" (con tres cifras tras la coma es de miles)
  if (!/^(\d+|\d{1,3}(,\d{3})+)(\.\d{1,2})?$/.test(t)) return null;
  const [entero, dec = ""] = t.replace(/,/g, "").split(".");
  const centavos = Number(entero) * 100 + Number(dec.padEnd(2, "0"));
  return Number.isSafeInteger(centavos) && centavos <= MAX_MONTO_CENTAVOS ? centavos : null;
}

/** "9:42 p. m." (formato de México). `zona` solo para pruebas. */
export function hora(iso, zona) {
  const f = new Date(iso).toLocaleTimeString("es-MX", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: zona });
  return f.replace(/[\u202f\u00a0]/g, " ").replace(/([ap])\.?\s?m\.?/i, (_, x) => `${x.toLowerCase()}. m.`);
}

/** Segundos que faltan para `venceEn`, o null si ya venció. Formato m:ss en `cuentaRegresiva`. */
export function restanteMs(venceEn, ahora) {
  const ms = Date.parse(venceEn) - ahora;
  return Number.isFinite(ms) && ms > 0 ? ms : null;
}
export function cuentaRegresiva(ms) {
  const s = Math.ceil(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
/** "Vence en 6:12", o "Venciendo…" si ya pasó la hora. */
export function vence(venceEn, ahora) {
  const ms = restanteMs(venceEn, ahora);
  return ms === null ? "Venciendo…" : `Vence en ${cuentaRegresiva(ms)}`;
}
/** "hace 2 min" desde `desde` hasta `ahora`. */
export function hace(desde, ahora) {
  const min = Math.floor((ahora - Date.parse(desde)) / 60000);
  return min < 1 ? "hace menos de 1 min" : `hace ${min} min`;
}

const FRACCIONES = { 2: "½", 3: "⅓", 4: "¼", 5: "⅕", 6: "⅙" };
/** "Tacos, ½ Nachos, ⅓ Postre" desde las partes que calculó el backend. */
export function resumenPartes(partes = []) {
  return partes.map((p) => (p.entre > 1 ? `${FRACCIONES[p.entre] ?? `1/${p.entre}`} ${p.nombre}` : p.nombre)).join(", ");
}

/** El cobro propio vigente de un comensal: el último que no está cancelado y no es de cobertura. */
export function cobroVigente(cobros, comensalId) {
  const propios = cobros.filter((c) => c.comensalId === comensalId && !c.cubreCobroId && c.estado !== "cancelado");
  return propios.length ? propios.reduce((a, b) => (Date.parse(b.creadoEn) >= Date.parse(a.creadoEn) ? b : a)) : null;
}

const METODO = { efectivo: "en efectivo", tarjeta: "con tarjeta" };

/**
 * Estado de una fila (FilaComensal). `clave` es estable para detectar cambios; `estado` es el data-estado del brandbook
 * (null en "Eligiendo"); `clase` es el sufijo de m-estado--*.
 */
export function estadoFila(d, comensal, ahora) {
  const nombreDe = (id) => d.comensales.find((c) => c.id === id)?.nombre ?? "otro comensal";
  const cuenta = d.cuenta.comensales.find((c) => c.comensalId === comensal.id);
  const platillos = resumenPartes(cuenta?.partes);
  const v = cobroVigente(d.cobros, comensal.id);
  const base = { platillos, montoCentavos: v ? v.montoCentavos : null };
  const f = (clave, estado, clase, icono, texto, detalle, extra = {}) => ({ ...base, clave, estado, clase, icono, texto, detalle, ...extra });

  if (!v) {
    const huboCancelado = d.cobros.some((c) => c.comensalId === comensal.id && !c.cubreCobroId && c.estado === "cancelado");
    if (huboCancelado && !comensal.listo) return f("cancelado", "cancelado", "cancelado", "cancelado", "Cancelado", "Cambió su selección; generará otro cobro");
    return f("eligiendo", null, "neutro", "persona", "Eligiendo", "Aún no genera su cobro");
  }
  if (v.estado === "pendiente") return f("pendiente", "pendiente", "pendiente", "reloj", "Esperando pago", vence(v.expiraEn, ahora));
  if (v.estado === "pagado") {
    if (v.requiereReembolso) {
      return f("reembolso", "faltante", "faltante", "alerta", "Por reembolsar", `Pagó después de que venció su cobro; hay que devolverle ${pesos(v.montoCentavos)}`);
    }
    // Si Pey sumó una comisión al pagador en el enlace de pago, el mesero lo ve como nota (no cambia el monto cobrado).
    const nota = v.comisionCentavos > 0 ? `Pey cobró ${pesos(v.comisionCentavos)} de comisión al pagador` : "";
    return f("pagado", "pagado", "pagado", "pagado", "Pagado", [v.pagadoEn ? hora(v.pagadoEn) : "", nota].filter(Boolean).join(" · "));
  }
  // expirado o error: ¿lo cubrió alguien (R7)?
  const falt = d.faltantes.find((x) => x.cobroId === v.id);
  const cob = falt?.cobertura;
  if (cob?.tipo === "tradicional") return f("tradicional", "pagado", "pagado", "pagado", "Pagado", `Cobrado ${METODO[cob.metodo] ?? cob.metodo}`);
  if (cob?.tipo === "comensal") {
    const pago = d.cobros.find((c) => c.id === cob.cobroId);
    if (pago?.estado === "pagado" && !pago.requiereReembolso) return f("cubierto", "pagado", "pagado", "pagado", "Pagado", `Lo cubrió ${nombreDe(cob.comensalId)}`);
    return f("cubriendo", "pendiente", "pendiente", "reloj", "Cubriéndose", `Lo cubre ${nombreDe(cob.comensalId)}${pago ? " · " + vence(pago.expiraEn, ahora).toLowerCase() : ""}`);
  }
  if (v.estado === "error") return f("error", "error", "error", "error", "Rechazado", "Su banco rechazó el pago; puede intentar otra vez");
  return f("faltante", "faltante", "faltante", "alerta", "Vencido · falta", `Su cobro venció ${hace(v.expiraEn, ahora)}`);
}

/** Cifras de la barra de progreso (BarraProgreso). Todo en centavos. */
export function resumen(d) {
  const total = d.cuenta.totalCentavos;
  const pagado = Math.min(d.pagadoCentavos, total);
  const falta = d.faltaCentavos;
  const espera = Math.min(
    d.comensales.reduce((s, c) => s + (cobroVigente(d.cobros, c.id)?.estado === "pendiente" ? cobroVigente(d.cobros, c.id).montoCentavos : 0), 0)
      + d.cobros.filter((c) => c.cubreCobroId && c.estado === "pendiente").reduce((s, c) => s + c.montoCentavos, 0),
    falta,
  );
  const ancho = (x) => (total > 0 ? Math.round((x / total) * 10000) / 100 : 0);
  const completo = d.comensales.length > 0 && total > 0 && falta === 0;
  return {
    total, pagado, falta, espera, sinCobro: falta - espera,
    pct: total > 0 ? Math.min(100, Math.floor((pagado * 100) / total)) : 0,
    anchoPagado: ancho(pagado), anchoEspera: ancho(espera),
    completo, cerrada: d.cerrada === true,
    puedeCerrar: d.cerrada !== true && completo,
  };
}

/** Faltantes sin cobertura: piden acción del mesero (AlertaFaltante). */
export function alertasFaltante(d, ahora) {
  return d.faltantes
    .filter((x) => x.cobertura === null)
    .map((x) => {
      const cobro = d.cobros.find((c) => c.id === x.cobroId);
      return {
        cobroId: x.cobroId,
        nombre: d.comensales.find((c) => c.id === x.comensalId)?.nombre ?? "Un comensal",
        montoCentavos: x.montoCentavos,
        texto:
          cobro?.estado === "error"
            ? "Su cobro no se pudo pagar. Puedes cobrarlo en efectivo o tarjeta."
            : `Su cobro venció ${cobro ? hace(cobro.expiraEn, ahora) : ""}. Puedes cobrarlo en efectivo o tarjeta.`.replace("  ", " "),
      };
    });
}

/** Pagos tardíos que no cuentan para la mesa: el mesero debe devolverlos. */
export function reembolsos(d) {
  return d.cobros
    .filter((c) => c.requiereReembolso && !c.reembolsadoEn)
    .map((c) => ({ cobroId: c.id, nombre: d.comensales.find((x) => x.id === c.comensalId)?.nombre ?? "Un comensal", montoCentavos: c.montoCentavos }));
}

/** Pagos que Mesa no aplicó sola y esperan al mesero: otro pago al mismo QR (duplicado) o un monto distinto (v1.4). */
export function alertasPago(d) {
  return (d.alertasPago ?? [])
    .filter((a) => !a.resueltaEn)
    .map((a) => ({
      eventoId: a.eventoId,
      tipo: a.tipo,
      nombre: d.comensales.find((x) => x.id === a.comensalId)?.nombre ?? "Un comensal",
      montoCentavos: a.montoCentavos,
      esperadoCentavos: a.esperadoCentavos,
    }));
}

const ESTADO_MESA = {
  abierta: { insignia: "Abierta", clase: "neutro", icono: "mesa" },
  pagando: { insignia: "Pagando", clase: "pendiente", icono: "reloj" },
  cerrada: { insignia: "Cerrada", clase: "pagado", icono: "pagado" },
};

/** Fila de "Mesas recientes" desde un elemento de `GET /api/mesas`. */
export function filaMesaReciente(m) {
  const e = ESTADO_MESA[m.estado] ?? ESTADO_MESA.abierta;
  const n = m.comensales;
  const partes = [`${n} ${n === 1 ? "comensal" : "comensales"}`, `Pagado ${pesos(m.pagadoCentavos)}`];
  if (m.estado !== "cerrada" && n > 0) partes.push(`Falta ${pesos(m.faltaCentavos)}`);
  return { id: m.id, nombre: m.nombre, ...e, detalle: partes.join(" · ") };
}

/** Textos para la región role="status" cuando algo cambia entre dos lecturas. `previo` es null en la primera. */
export function anuncios(previo, d, ahora) {
  if (!previo) return [];
  const antes = new Map(previo.comensales.map((c) => [c.id, c.clave]));
  const out = [];
  for (const c of d.comensales) {
    const ahoraClave = estadoFila(d, c, ahora).clave;
    const antesClave = antes.get(c.id);
    if (antesClave === undefined) out.push(`${c.nombre} se unió a la mesa.`);
    else if (antesClave !== ahoraClave) {
      if (ahoraClave === "pagado" || ahoraClave === "cubierto") out.push(`${c.nombre} pagó su parte.`);
      else if (ahoraClave === "tradicional") out.push(`La parte de ${c.nombre} se cobró de forma tradicional.`);
      else if (ahoraClave === "faltante") out.push(antesClave === "cubriendo" ? `La cobertura de la parte de ${c.nombre} venció; vuelve a faltar.` : `A ${c.nombre} se le venció su cobro.`);
      else if (ahoraClave === "cubriendo") out.push(`Otro comensal va a cubrir la parte de ${c.nombre}; sigue pendiente.`);
      else if (ahoraClave === "cancelado") out.push(`${c.nombre} cambió su selección.`);
      else if (ahoraClave === "reembolso") out.push(`${c.nombre} pagó tarde; hay que reembolsarle.`);
    }
  }
  if (!previo.cerrada && d.cerrada) out.push("La mesa quedó pagada y cerrada.");
  return out;
}

/** Lo mínimo que guardamos de una lectura para compararla con la siguiente. */
export function instantanea(d, ahora) {
  return { cerrada: d.cerrada === true, comensales: d.comensales.map((c) => ({ id: c.id, clave: estadoFila(d, c, ahora).clave })) };
}
