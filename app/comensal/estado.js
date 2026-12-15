// Lógica pura de la app del comensal: decide qué pantalla toca y qué muestra cada pieza.
// No toca el DOM ni la red, así se prueba con node:test. NO calcula partes de la cuenta:
// todo monto sale de `cuenta`, `cobros` y `faltantes` tal como los manda el backend (docs/api.md).

export const PROPINA_POR_OMISION_BPS = 1000;
export const PROPINAS_RAPIDAS_BPS = [0, 1000, 1500];

const fmtPesos = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" });
/** Formato `$1,234.50`. En el navegador se usa `Mesa.dineroDeCentavos`; esto es el respaldo para pruebas. */
export const pesos = (centavos) => fmtPesos.format(centavos / 100);

export function nombresEnLista(nombres) {
  if (nombres.length <= 1) return nombres[0] ?? "";
  return `${nombres.slice(0, -1).join(", ")} y ${nombres[nombres.length - 1]}`;
}

export const yoDe = (datos, yoId) => datos?.comensales.find((c) => c.id === yoId) ?? null;
export const miFila = (datos, yoId) => datos?.cuenta.comensales.find((c) => c.comensalId === yoId) ?? null;
const nombreDe = (datos, id) => datos.comensales.find((c) => c.id === id)?.nombre ?? "alguien";

/** Cobros pendientes que yo pago: el mío y los de cobertura (R7), el más reciente al final. */
export function cobrosPorPagar(vista) {
  if (!vista) return [];
  const todos = [vista.cobro, ...(vista.cobros ?? [])].filter(Boolean);
  const vistos = new Set();
  return todos.filter((c) => c.estado === "pendiente" && !vistos.has(c.id) && vistos.add(c.id));
}

/** R7: la cobertura cuenta solo si la cobró el mesero o su cobro de cobertura ya está pagado (sin reembolso pendiente). */
export function coberturaConfirmada(datos, cob) {
  if (cob.tipo === "tradicional") return true;
  const pago = datos.cobros.find((c) => c.id === cob.cobroId);
  return pago?.estado === "pagado" && !pago.requiereReembolso;
}

/**
 * Pantalla que toca: unirse | eligiendo | revisar | pagar | pagado | vencido | cubriendo | cubierto | sin_cobro | cerrada.
 * `ui.paso` es 'revisar' cuando la persona tocó "Revisar mi total".
 */
export function pantalla(datos, vista, yoId, ui = {}) {
  const yo = yoDe(datos, yoId);
  if (!yo) return "unirse";
  if (datos.cerrada) return "cerrada";
  if (!yo.listo) return ui.paso === "revisar" ? "revisar" : "eligiendo";
  if (cobrosPorPagar(vista).length) return "pagar";
  const c = vista?.cobro ?? null;
  if (!c) return miFila(datos, yoId)?.totalCentavos === 0 ? "pagado" : "sin_cobro";
  if (c.estado === "pagado") return "pagado";
  if (c.estado === "expirado" || c.estado === "error") {
    const f = datos.faltantes.find((x) => x.cobroId === c.id);
    return !f?.cobertura ? "vencido" : coberturaConfirmada(datos, f.cobertura) ? "cubierto" : "cubriendo";
  }
  return "sin_cobro";
}

/** Una tarjeta de platillo (TarjetaPlatillo): variante, quiénes la reclamaron y la parte que calculó el backend. */
export function tarjetaPlatillo(datos, yoId, articulo) {
  const fila = miFila(datos, yoId);
  const parte = fila?.partes.find((p) => p.articuloId === articulo.id) ?? null;
  const reclamantes = datos.reclamos.filter((r) => r.articuloId === articulo.id).map((r) => datos.comensales.find((c) => c.id === r.comensalId)).filter(Boolean);
  const mios = reclamantes.some((c) => c.id === yoId);
  const otros = reclamantes.filter((c) => c.id !== yoId);
  const base = { id: articulo.id, nombre: articulo.nombre, montoCentavos: articulo.montoCentavos, reclamantes, parteCentavos: parte?.montoCentavos ?? null };
  if (articulo.paraTodaLaMesa) return { ...base, variante: "mesa", detalle: `Para toda la mesa · se divide entre ${datos.comensales.length}` };
  if (!reclamantes.length) {
    const entre = parte?.entre ?? datos.comensales.length;
    return { ...base, variante: "sin_reclamar", detalle: `Nadie lo ha reclamado · se reparte entre ${entre === 1 ? "ti" : `los ${entre}`}` };
  }
  if (mios) return { ...base, variante: otros.length ? "mio_compartido" : "mio_solo", detalle: otros.length ? `Tú${otros.length === 1 ? " y " : ", "}${nombresEnLista(otros.map((c) => c.nombre))}` : "Solo tú" };
  return { ...base, variante: "otra", detalle: nombresEnLista(otros.map((c) => c.nombre)) };
}

/**
 * Qué le pasó a MI parte cuando alguien marcó (o quitó) un platillo "para toda la mesa". Compara dos GET de la mesa.
 * Aviso honesto: si nadie había reclamado el platillo, lo no reclamado ya se reparte entre todos (R3) y el monto no cambia.
 */
export function avisoParaTodaLaMesa(antes, despues, articuloId, valor, yoId, fmt = pesos) {
  const art = despues?.articulos.find((a) => a.id === articuloId);
  if (!art) return null;
  const n = despues.comensales.length;
  const entre = n === 1 ? "queda solo para ti (eres el único en la mesa)" : `se divide entre los ${n}`;
  const a = miFila(antes, yoId)?.consumoCentavos, d = miFila(despues, yoId)?.consumoCentavos;
  const cambio = a === undefined || d === undefined ? "" : a === d
    ? ` Tu parte no cambia: ${valor ? "nadie lo había reclamado y lo que nadie reclama ya se repartía igual" : "sigue repartiéndose igual hasta que alguien lo reclame"}.`
    : ` Tu parte pasó de ${fmt(a)} a ${fmt(d)}.`;
  return valor ? `${art.nombre} ${entre}.${cambio}` : `${art.nombre} ya no es para toda la mesa.${cambio}`;
}

const FRACCION = { 2: "½", 3: "⅓", 4: "¼" };
/** Renglón del desglose de "Tu total" a partir de una parte que calculó el backend. */
export function detalleParte(p) {
  if (p.entre === 1) return p.nombre;
  const f = FRACCION[p.entre] ?? `1/${p.entre}`;
  return `${p.nombre} · ${f} ${p.origen === "sin_reclamar" ? "sin reclamar" : p.origen === "mesa" ? "con la mesa" : "compartido"}`;
}

/** Tarjetas "cubrir esta parte" (R7) de los faltantes de otros: libre, en curso o cubierto. */
export function tarjetasCubrir(datos, yoId) {
  if (!datos) return [];
  return datos.faltantes.filter((f) => f.comensalId !== yoId).map((f) => {
    const dueno = datos.comensales.find((c) => c.id === f.comensalId);
    const base = { cobroId: f.cobroId, nombre: dueno?.nombre ?? "alguien", orden: dueno?.orden ?? 1, montoCentavos: f.montoCentavos };
    if (!f.cobertura) return { ...base, estado: "libre" };
    if (f.cobertura.tipo === "tradicional") return { ...base, estado: "cubierto", quien: null, metodo: f.cobertura.metodo };
    const cobro = datos.cobros.find((c) => c.id === f.cobertura.cobroId);
    const quien = nombreDe(datos, f.cobertura.comensalId);
    return { ...base, estado: cobro?.estado === "pagado" && !cobro.requiereReembolso ? "cubierto" : "en_curso", quien, quienId: f.cobertura.comensalId };
  });
}

/** Avance de la mesa para BarraProgreso. `espera` = cobros pendientes; `sinCobro` = el resto. */
export function progreso(datos) {
  const pagado = datos.pagadoCentavos;
  const falta = datos.faltaCentavos;
  const total = pagado + falta;
  const vigentes = datos.cobros.filter((c) => c.estado === "pendiente").reduce((s, c) => s + c.montoCentavos, 0);
  const espera = Math.min(vigentes, falta);
  const pct = (n) => (total > 0 ? (100 * n) / total : 0);
  return { pagado, falta, total, espera, sinCobro: falta - espera, pctPagado: pct(pagado), pctEspera: pct(espera), pctRedondeado: Math.round(pct(pagado)) };
}

/** Estado de un comensal para la lista "quién ya pagó": clave, texto, icono, clase de Chip y detalle. */
export function estadoDeComensal(datos, c) {
  const propios = datos.cobros.filter((x) => x.comensalId === c.id && x.cubreCobroId === null && x.estado !== "cancelado");
  const cobro = propios[propios.length - 1] ?? null;
  const e = (clave, texto, icono, detalle = "") => ({ clave, texto, icono, clase: clave === "pagado" || clave === "cubierto" ? "pagado" : clave === "pendiente" || clave === "cubriendo" ? "pendiente" : clave === "vencido" ? "faltante" : clave === "error" ? "error" : "neutro", detalle });
  if (!c.listo || !cobro) return e("eligiendo", "Eligiendo", "persona");
  if (cobro.estado === "pagado") return cobro.requiereReembolso ? e("error", "Pagó de más", "alerta", "El mesero te lo devuelve") : e("pagado", "Pagado", "pagado");
  if (cobro.estado === "pendiente") return e("pendiente", "Esperando pago", "reloj");
  const f = datos.faltantes.find((x) => x.cobroId === cobro.id);
  if (f?.cobertura?.tipo === "comensal") {
    const quien = nombreDe(datos, f.cobertura.comensalId);
    return coberturaConfirmada(datos, f.cobertura) ? e("cubierto", "Pagado", "pagado", `Lo cubrió ${quien}`) : e("cubriendo", "Cubriéndose", "reloj", `${quien} va a cubrir su parte`);
  }
  if (f?.cobertura?.tipo === "tradicional") return e("cubierto", "Pagado", "pagado", `Cobrado en ${f.cobertura.metodo === "tarjeta" ? "tarjeta" : "efectivo"}`);
  return cobro.estado === "error" ? e("error", "Rechazado", "error") : e("vencido", "Vencido · falta", "alerta");
}

/** "Otra" propina: texto en pesos → centavos. Acepta coma o punto; sin negativos. */
export function leerPesos(texto) {
  const t = String(texto ?? "").trim().replace(",", ".");
  if (t === "") return { centavos: 0 };
  if (/^-/.test(t)) return { error: "negativo" };
  if (!/^\d+(\.\d{0,2})?$/.test(t)) return { error: "invalido" };
  const [e, d = ""] = t.split(".");
  return { centavos: Number(e) * 100 + Number(d.padEnd(2, "0")) };
}

/**
 * El API recibe la propina en puntos base, no en pesos. Traduce lo que escribió la persona al `propinaBps`
 * cuyo monto (según el redondeo del backend) cae en esos centavos, o el más cercano. Es traducir la
 * entrada, no calcular la cuenta: lo que se muestra y se cobra sale siempre de `cuenta`.
 * shortcut: si el API aceptara `propinaCentavos` esto sobraría (ver reporte).
 */
export function bpsParaPropina(consumoCentavos, propinaCentavos) {
  if (consumoCentavos <= 0) return propinaCentavos === 0 ? 0 : null;
  const aprox = Math.round((propinaCentavos * 10000) / consumoCentavos);
  if (aprox > 10000) return null; // el API admite hasta 100 % del consumo
  let mejor = Math.min(10000, aprox), dist = Infinity;
  for (let b = Math.max(0, aprox - 60); b <= Math.min(10000, aprox + 60); b++) {
    const d = Math.abs(Math.floor((consumoCentavos * b + 5000) / 10000) - propinaCentavos);
    if (d < dist || (d === dist && Math.abs(b - aprox) < Math.abs(mejor - aprox))) { mejor = b; dist = d; }
  }
  return mejor;
}

/** Qué datos de pago trae el cobro: enlace seguro (solo http/https), imagen o texto de QR. */
export function datosDePago(cobro) {
  const enlace = typeof cobro?.enlace === "string" && /^https?:\/\//i.test(cobro.enlace) ? cobro.enlace : null;
  const qr = typeof cobro?.qr === "string" && cobro.qr.length ? cobro.qr : null;
  let qrImagen = null, qrTexto = null;
  if (qr && /^data:image\/(png|jpeg|gif|webp);base64,[A-Za-z0-9+/=]+$/.test(qr)) qrImagen = qr;
  else if (qr && /^iVBORw0KGgo[A-Za-z0-9+/=]+$/.test(qr)) qrImagen = `data:image/png;base64,${qr}`;
  else if (qr) qrTexto = qr;
  return { enlace, qrImagen, qrTexto, hayAlgo: Boolean(enlace || qr) };
}

/** Celular de 10 dígitos (acepta espacios, guiones, puntos y paréntesis) o null. Es lo único que acepta el API; el +52 no se escribe. */
export function celularValido(texto) {
  const limpio = String(texto ?? "").replace(/[\s\-.()]/g, "");
  return /^[0-9]{10}$/.test(limpio) ? limpio : null;
}

/** Texto de error (qué pasó, si se cobró algo, qué hacer) a partir del código del API. Sin códigos técnicos. */
/** Al volver del link de pago, Pey redirige a `?pago=ok` o `?pago=cancelado` (successUrl / backUrl). Cualquier otra cosa: null. */
export function retornoDePago(search) {
  const v = new URLSearchParams(search ?? "").get("pago");
  return v === "ok" || v === "cancelado" ? v : null;
}

export function errorParaMostrar(err) {
  const cod = err?.codigo;
  const t = (titulo, texto) => ({ titulo, texto });
  if (cod === "seleccion_bloqueada") return t("Tu selección está bloqueada", "Ya generaste tu cobro. Si necesitas cambiar algo, cancela tu cobro y genera otro.");
  if (cod === "pey_no_disponible") return t("No pudimos generar tu cobro", "No se te cobró nada. Intenta de nuevo en unos segundos.");
  if (cod === "celular_requerido") return t("Falta tu celular", "Escribe los 10 dígitos de tu celular para enviarte la solicitud de pago. No se te cobró nada.");
  if (cod === "celular_rechazado") return t("No pudimos enviar la solicitud", "No se te cobró nada. Revisa que sea el celular donde tienes CoDi activo, o prueba con otro número.");
  if (cod === "cobro_vigente") return t("Tu solicitud sigue vigente", "Ábrela en la app de tu banco. Si vence, podrás reenviarla.");
  if (cod === "mesa_cerrada") return t("La mesa está cerrada", "Ya se pagó la cuenta completa. Gracias por comer en grupo.");
  if (cod === "no_encontrado") return t("Esta mesa ya no existe", "Pídele al mesero el QR de tu mesa.");
  if (cod === "cobro_pagado_bloquea") return t("No se pudo cambiar", "Alguien de la mesa ya pagó y ese cambio movería su monto. No se te cobró nada.");
  if (cod === "cuenta_cambio") return t("La cuenta cambió", "No se te cobró nada. Revisa tu total y toca Listo otra vez.");
  if (cod === "faltante_invalido") return t("Esa parte ya se cubrió", "Alguien más la cubrió o el mesero la cobró. No se te cobró nada.");
  if (cod === "limite_alcanzado") return t("La mesa está llena", "Pídele ayuda al mesero.");
  if (cod === "peticion_invalida" && err?.error) return t("Revisa los datos", err.error);
  if (err?.sinConexion) return t("Sin conexión", "Revisa tu internet. Si ya pagaste en tu banco, tu pago no se pierde: lo verás al reconectar.");
  return t("No pudimos hacerlo", "No se te cobró nada. Intenta de nuevo en unos segundos.");
}

/** Segundos que faltan para `expiraEn` (ISO), nunca negativos. */
export const segundosPara = (expiraEn, ahora = Date.now()) => (expiraEn ? Math.max(0, Math.ceil((Date.parse(expiraEn) - ahora) / 1000)) : 0);
