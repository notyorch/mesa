// Lógica del API de Mesa (docs/api.md). Cada operación es una transacción síncrona sobre SQLite; las llamadas
// al puerto de cobros (red) van fuera de la transacción. Los eventos SSE y las cancelaciones en el puerto se
// emiten solo después de confirmar la transacción.
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { leerMesa, transaccion, type CobroFila, type MesaCompleta } from "../db.ts";
import { calcularCuenta, type Cuenta, type CuentaComensal } from "../reglas/cuenta.ts";
import { cobroVigente, ErrorRegla, estadoCierre, esFaltanteConCobertura, faltantes as calcularFaltantes, planRegeneracion, reasignarFaltante, type CoberturaRegla, type FaltanteRegla } from "../reglas/pagos.ts";
import type { Articulo, Cobertura, Cobro, CobroPropio, ComensalApi, EstadoCobro, Faltante, Mesa, Reclamo } from "../tipos.ts";
import { ErrorApi, noEncontrado } from "./errores.ts";
import { BusEventos } from "./eventos.ts";
import { ErrorCobro, type PuertoCobros } from "./puertos.ts";

export const PLAZO_COBRO_MS_POR_OMISION = 10 * 60 * 1000; // R7
export const MAX_ARTICULOS = 200;
export const MAX_COMENSALES = 30;

export type OpcionesServicio = {
  puerto: PuertoCobros;
  bus?: BusEventos;
  reloj?: () => Date;
  plazoCobroMs?: number;
  /** Se llama (sin esperar, sin que un fallo afecte al cierre) cuando una mesa se cierra, ya confirmada la transacción. Lo usa el webhook saliente al POS (#36). */
  alCerrarMesa?: (mesaId: string) => void;
};

/** Datos del pago que Pey reporta (todos opcionales). Se guardan solo si vienen; nunca la CLABE. */
export type DatosPago = { transaccionId?: string | null; rastreo?: string | null; banco?: string | null; pagadoEnSeg?: number | null; metodo?: string | null };

/** Artículo nuevo. Con `menuId` el nombre y el precio salen del platillo del menú (#36); si no, captura libre. */
export type ArticuloNuevo = { nombre?: string; montoCentavos?: number; menuId?: string };

export type ResultadoWebhook = {
  resultado: "aplicado" | "repetido" | "duplicado" | "no_encontrado" | "monto_distinto" | "sin_cambio";
  mesaCerrada: boolean;
};

type Salidas = {
  eventos: { mesaId: string; nombre: string; datos: Record<string, unknown> }[];
  cancelar: { cobroId: string; peyId: string | null }[];
};

const nuevoId = () => randomBytes(6).toString("base64url");

const cuentaVacia: Cuenta = { comensales: [], consumoCentavos: 0, propinaCentavos: 0, totalCentavos: 0 };

export function crearServicio(db: DatabaseSync, opciones: OpcionesServicio) {
  const { puerto } = opciones;
  const bus = opciones.bus ?? new BusEventos();
  const reloj = opciones.reloj ?? (() => new Date());
  const plazoMs = opciones.plazoCobroMs ?? PLAZO_COBRO_MS_POR_OMISION;
  const ahora = () => reloj().toISOString();

  // ---------- utilidades ----------

  /** Resuelve el nombre y el precio de un artículo nuevo; con `menuId` los toma del platillo activo del menú. */
  function resolverArticulo(a: ArticuloNuevo): { nombre: string; montoCentavos: number; menuId: string | null } {
    if (a.menuId === undefined) return { nombre: a.nombre!, montoCentavos: a.montoCentavos!, menuId: null };
    const f = db.prepare("SELECT nombre, precio_centavos AS precio, moneda FROM menu WHERE id = ? AND activo = 1 AND archivado_en IS NULL").get(a.menuId) as { nombre: string; precio: number; moneda: string } | undefined;
    if (!f) throw noEncontrado("este platillo del menú");
    // CoDi y Pey cobran solo en MXN y Mesa no convierte monedas: un platillo en otra moneda no se puede agregar a una mesa.
    if (f.moneda !== "MXN") throw new ErrorApi(400, "moneda_no_cobrable", `Este platillo está en ${f.moneda}. Solo se pueden cobrar platillos en pesos (CoDi cobra en MXN).`);
    return { nombre: f.nombre, montoCentavos: f.precio, menuId: a.menuId };
  }

  function volcar(s: Salidas): void {
    const en = ahora();
    for (const e of s.eventos) {
      bus.emitir(e.mesaId, e.nombre, e.datos, en);
      if (e.nombre === "mesa_cerrada" && opciones.alCerrarMesa) {
        try {
          opciones.alCerrarMesa(e.mesaId);
        } catch (err) {
          console.error("alCerrarMesa falló:", err instanceof Error ? err.message : err);
        }
      }
    }
    for (const c of s.cancelar) {
      Promise.resolve()
        .then(() => puerto.cancelarCobro(c))
        .catch((e: unknown) => console.error(`No se pudo cancelar el cobro ${c.cobroId} en el puerto:`, e instanceof Error ? e.message : e));
    }
  }

  function ejecutar<T>(f: (s: Salidas) => T): T {
    const s: Salidas = { eventos: [], cancelar: [] };
    const r = transaccion(db, () => f(s));
    volcar(s);
    return r;
  }

  const emitir = (s: Salidas, mesaId: string, nombre: string, datos: Record<string, unknown> = {}) => s.eventos.push({ mesaId, nombre, datos });

  function cargar(mesaId: string): MesaCompleta {
    const d = leerMesa(db, mesaId);
    if (!d) throw noEncontrado("esta mesa");
    return d;
  }

  const abierta = (d: MesaCompleta) => {
    if (d.mesa.estado === "cerrada") throw new ErrorApi(409, "mesa_cerrada", "Esta mesa ya se cerró.");
  };

  function cuentaDe(d: MesaCompleta): Cuenta {
    if (d.comensales.length === 0) return cuentaVacia;
    return calcularCuenta({
      articulos: d.articulos,
      comensales: d.comensales,
      reclamos: d.reclamos,
      propinasBps: Object.fromEntries(d.comensales.map((c) => [c.id, c.propinaBps])),
      propinasCentavos: Object.fromEntries(d.comensales.filter((c) => c.propinaFijaCentavos !== null).map((c) => [c.id, c.propinaFijaCentavos!])),
    });
  }

  const listosDe = (d: MesaCompleta) => new Set(d.comensales.filter((c) => c.listo).map((c) => c.id));
  const cierreDe = (d: MesaCompleta, cuenta = cuentaDe(d)) => estadoCierre({ cuenta, listos: listosDe(d), cobros: d.cobros, coberturas: d.coberturas });
  const faltantesDe = (d: MesaCompleta) => calcularFaltantes(d.comensales.map((c) => c.id), listosDe(d), d.cobros, d.coberturas);

  function comensalDe(d: MesaCompleta, id: string) {
    const c = d.comensales.find((x) => x.id === id);
    if (!c) throw noEncontrado("a este comensal");
    return c;
  }

  /** Recalcula `pagando`/`abierta` y cierra la mesa si se cumple R6. Devuelve si quedó cerrada. */
  function revisarMesa(mesaId: string, s: Salidas, ignorarEsperados = false): boolean {
    const d = cargar(mesaId);
    if (d.mesa.estado === "cerrada") return true;
    const cierre = cierreDe(d);
    const esperados = d.mesa.comensalesEsperados;
    if (cierre.cerrada && (ignorarEsperados || esperados === null || d.comensales.length >= esperados)) {
      db.prepare("UPDATE mesas SET estado = 'cerrada', cerrada_en = ? WHERE id = ?").run(ahora(), mesaId);
      emitir(s, mesaId, "mesa_cerrada");
      return true;
    }
    const nuevo = listosDe(d).size > 0 ? "pagando" : "abierta";
    if (nuevo !== d.mesa.estado) db.prepare("UPDATE mesas SET estado = ? WHERE id = ?").run(nuevo, mesaId);
    return false;
  }

  /**
   * Aplica un cambio que puede mover la cuenta de todos (reclamos, artículos, comensales) y aplica R9:
   * cancela cobros pendientes y desbloquea a quien cambió de monto; rechaza todo si alguien pagado cambiaría.
   */
  function cambiarCuenta(mesaId: string, s: Salidas, cambio: (d: MesaCompleta) => void): void {
    const d0 = cargar(mesaId);
    abierta(d0);
    cambio(d0);
    const d1 = cargar(mesaId);
    const plan = planRegeneracion({
      cuentaNueva: cuentaDe(d1),
      comensales: d1.comensales.map((c) => ({ id: c.id, listo: c.listo, snapshotCentavos: c.snapshotCentavos })),
      cobros: d1.cobros,
      coberturas: d1.coberturas,
    });
    if (plan.conflictos.length > 0) {
      throw new ErrorApi(409, "cobro_pagado_bloquea", "Este cambio movería el monto de alguien que ya pagó. No se aplicó.");
    }
    for (const cobroId of plan.cancelar) {
      const c = d1.cobros.find((x) => x.id === cobroId)!;
      db.prepare("UPDATE cobros SET estado = 'cancelado' WHERE id = ?").run(cobroId);
      s.cancelar.push({ cobroId, peyId: c.peyId });
      emitir(s, mesaId, "cobro_cancelado", { cobroId, comensalId: c.comensalId, motivo: "cuenta_cambio" });
    }
    for (const id of plan.desbloquear) {
      desbloquearFila(id);
      emitir(s, mesaId, "comensal_desbloqueado", { comensalId: id });
    }
    revisarMesa(mesaId, s);
  }

  const desbloquearFila = (comensalId: string) =>
    db.prepare("UPDATE comensales SET listo = 0, snapshot_total_centavos = NULL, snapshot_consumo_centavos = NULL, snapshot_propina_centavos = NULL WHERE id = ?").run(comensalId);

  const anularCobertura = (cobroDeCoberturaId: string) =>
    db.prepare("UPDATE coberturas SET activa = 0 WHERE cobro_id = ? AND activa = 1").run(cobroDeCoberturaId);

  function insertarCobro(d: MesaCompleta, comensalId: string, montoCentavos: number, consumo: number, propina: number, partes: unknown, cubreCobroId: string | null): string {
    const id = nuevoId();
    const t = reloj().getTime();
    db.prepare(
      `INSERT INTO cobros (id, mesa_id, comensal_id, monto_centavos, consumo_centavos, propina_centavos, partes_json, estado, cubre_cobro_id, expira_en, creado_en, mesero_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'pendiente', ?, ?, ?, (SELECT mesero_id FROM mesas WHERE id = ?))`,
    ).run(id, d.mesa.id, comensalId, montoCentavos, consumo, propina, JSON.stringify(partes), cubreCobroId, new Date(t + plazoMs).toISOString(), new Date(t).toISOString(), d.mesa.id);
    return id;
  }

  const filaCobro = (id: string): CobroFila => {
    const mesaId = (db.prepare("SELECT mesa_id FROM cobros WHERE id = ?").get(id) as { mesa_id: string } | undefined)?.mesa_id;
    if (!mesaId) throw noEncontrado("este cobro");
    return cargar(mesaId).cobros.find((c) => c.id === id)!;
  };

  /** Pide el cobro al puerto. Si falla deja el cobro en `error` y lanza 502. */
  async function pedirAlPuerto(cobroId: string, celular?: string): Promise<CobroFila> {
    const d = cargar(filaCobro(cobroId).mesaId);
    const cobro = d.cobros.find((c) => c.id === cobroId)!;
    const quien = comensalDe(d, cobro.comensalId);
    let r;
    try {
      r = await puerto.crearCobro({
        cobroId,
        mesaId: d.mesa.id,
        comensalId: quien.id,
        comensalNombre: quien.nombre,
        montoCentavos: cobro.montoCentavos,
        concepto: `${d.mesa.nombre} · ${quien.nombre}`,
        expiraEn: cobro.expiraEn ?? ahora(),
        celular,
      });
    } catch (e) {
      ejecutar((s) => {
        const detalle = (e instanceof Error ? e.message : String(e)).slice(0, 300);
        const cambio = db.prepare("UPDATE cobros SET estado = 'error', error_detalle = ? WHERE id = ? AND estado = 'pendiente'").run(detalle, cobroId).changes;
        if (!cambio) return;
        anularCobertura(cobroId);
        if (cobro.cubreCobroId === null) desbloquearFila(cobro.comensalId);
        emitir(s, d.mesa.id, "cobro_error", { cobroId, comensalId: cobro.comensalId });
        revisarMesa(d.mesa.id, s);
      });
      if (e instanceof ErrorCobro && e.codigo === "celular_rechazado") throw new ErrorApi(422, "celular_rechazado", e.message);
      throw new ErrorApi(502, "pey_no_disponible", e instanceof ErrorCobro ? e.message : "No pudimos generar el cobro. Intenta de nuevo.");
    }
    // Del celular solo se guardan los últimos 4 dígitos (para mostrar "Enviado al ****1234"); el número completo no se guarda.
    const cambio = db.prepare("UPDATE cobros SET pey_id = ?, enlace = ?, qr = ?, medio = ?, codi_id = ?, celular_final = ? WHERE id = ? AND estado = 'pendiente'")
      .run(r.peyId, r.enlace, r.qr, r.medio ?? null, r.codiId ?? null, r.medio === "push_notification" && celular ? celular.slice(-4) : null, cobroId).changes;
    if (!cambio) {
      // La cuenta cambió mientras esperábamos al puerto: el cobro ya está cancelado, hay que cancelarlo allá también.
      volcar({ eventos: [], cancelar: [{ cobroId, peyId: r.peyId }] });
      throw new ErrorApi(409, "cuenta_cambio", "La cuenta cambió mientras se generaba tu cobro. Toca Listo otra vez.");
    }
    ejecutar((s) => emitir(s, d.mesa.id, "cobro_creado", { cobroId, comensalId: cobro.comensalId, montoCentavos: cobro.montoCentavos, cubreCobroId: cobro.cubreCobroId }));
    return filaCobro(cobroId);
  }

  // ---------- vistas ----------

  const publico = (c: CobroFila): Cobro => {
    const { mesaId: _m, peyId: _p, errorDetalle: _e, enlace: _en, qr: _q, medio: _me, celularFinal: _c, rastreo: _r, bancoPagador: _b, peyTransaccionId: _t, metodoPago: _mp, pagadoPeyEn: _pp, ...resto } = c;
    return resto;
  };
  const propio = (c: CobroFila): CobroPropio => {
    const { mesaId: _m, peyId: _p, errorDetalle: _e, rastreo: _r, bancoPagador: _b, peyTransaccionId: _t, metodoPago: _mp, pagadoPeyEn: _pp, ...resto } = c;
    return resto;
  };
  const coberturaApi = (c: CoberturaRegla | null): Cobertura | null =>
    !c ? null : c.tipo === "tradicional" ? { tipo: "tradicional", metodo: c.metodo! } : { tipo: "comensal", comensalId: c.comensalId!, cobroId: c.cobroId! };
  const faltanteApi = (f: FaltanteRegla): Faltante => ({ cobroId: f.cobroId, comensalId: f.comensalId, montoCentavos: f.montoCentavos, cobertura: coberturaApi(f.cobertura) });
  const comensalApi = ({ snapshotCentavos: _s, ...c }: MesaCompleta["comensales"][number]): ComensalApi => c;

  function vistaDe(d: MesaCompleta) {
    const cuenta = cuentaDe(d);
    const cierre = cierreDe(d, cuenta);
    return {
      mesa: d.mesa as Mesa,
      articulos: d.articulos as Articulo[],
      comensales: d.comensales.map(comensalApi),
      reclamos: d.reclamos as Reclamo[],
      cuenta,
      cobros: d.cobros.map(publico),
      alertasPago: d.alertas,
      faltantes: faltantesDe(d).map(faltanteApi),
      pagadoCentavos: cierre.cubiertoCentavos,
      faltaCentavos: cierre.faltaCentavos,
      cerrada: d.mesa.estado === "cerrada",
      /** true con push CoDi: la app pide el celular al tocar Listo. */
      requiereCelular: puerto.requiereCelular === true,
    };
  }

  function vistaComensalDe(d: MesaCompleta, comensalId: string) {
    const c = comensalDe(d, comensalId);
    const cuenta = cuentaDe(d);
    const fila: CuentaComensal = cuenta.comensales.find((x) => x.comensalId === comensalId)!;
    const suyos = d.cobros.filter((x) => x.comensalId === comensalId);
    const v = cobroVigente(suyos, comensalId);
    return {
      comensal: comensalApi(c),
      cuenta: fila,
      cobro: v ? propio(suyos.find((x) => x.id === v.id)!) : null,
      cobros: suyos.map(propio),
      mesa: { id: d.mesa.id, estado: d.mesa.estado, cerrada: d.mesa.estado === "cerrada" },
    };
  }

  // ---------- recibos simbólicos (no fiscales) ----------

  const MEDIOS_RECIBO = { push_notification: "codi_push", qr: "codi_qr", link: "enlace" } as const;

  /** Cómo se pagó un cobro de Pey. `medio` null en cobros anteriores a la v4: enlace si guardó `enlace`, si no QR. */
  function pagoPeyDe(c: CobroFila) {
    const medio = c.medio ?? (c.enlace ? "link" : "qr");
    return {
      tipo: "pey" as const,
      medio: MEDIOS_RECIBO[medio],
      metodoPago: c.metodoPago,
      pagadoEn: c.pagadoPeyEn ?? c.pagadoEn,
      claveRastreo: c.rastreo,
      bancoPagador: c.bancoPagador,
      transaccionPey: c.peyTransaccionId,
      montoCentavos: c.montoCentavos,
    };
  }

  /** Recibo de un comensal, o null si su parte no está pagada ni cubierta. */
  function reciboComensalDe(d: MesaCompleta, cuenta: Cuenta, cierre: ReturnType<typeof cierreDe>, comensalId: string) {
    const quien = comensalDe(d, comensalId);
    const fila = cuenta.comensales.find((x) => x.comensalId === comensalId)!;
    const parte = cierre.partes[comensalId];
    if (parte !== "pagado" && parte !== "cubierto") return null;
    const v = cobroVigente(d.cobros, comensalId);
    const propioPagado = v !== null && v.estado === "pagado" && !v.requiereReembolso;
    let pago: ReturnType<typeof pagoPeyDe> | { tipo: "cubierto_por_comensal"; cubiertoPor: { comensalId: string; nombre: string }; pago: ReturnType<typeof pagoPeyDe> } | { tipo: "tradicional"; metodo: "efectivo" | "tarjeta" } | { tipo: "sin_cobro" };
    if (!v || fila.totalCentavos === 0) pago = { tipo: "sin_cobro" };
    else if (propioPagado) pago = pagoPeyDe(d.cobros.find((c) => c.id === v.id)!);
    else {
      const cob = d.coberturas.find((x) => x.cobroOrigenId === v.id && x.activa)!;
      if (cob.tipo === "tradicional") pago = { tipo: "tradicional", metodo: cob.metodo! };
      else {
        const otro = d.cobros.find((c) => c.id === cob.cobroId)!;
        pago = { tipo: "cubierto_por_comensal", cubiertoPor: { comensalId: otro.comensalId, nombre: comensalDe(d, otro.comensalId).nombre }, pago: pagoPeyDe(otro) };
      }
    }
    // Lo que este comensal pagó por otros (cobros de cobertura suyos, pagados y vigentes).
    const cubrio = d.coberturas
      .filter((x) => x.tipo === "comensal" && x.activa)
      .flatMap((x) => {
        const cobroCob = d.cobros.find((c) => c.id === x.cobroId);
        const origen = d.cobros.find((c) => c.id === x.cobroOrigenId);
        if (!cobroCob || !origen || cobroCob.comensalId !== comensalId || cobroCob.estado !== "pagado" || cobroCob.requiereReembolso) return [];
        return [{ comensalId: origen.comensalId, nombre: comensalDe(d, origen.comensalId).nombre, montoCentavos: cobroCob.montoCentavos, pago: pagoPeyDe(cobroCob) }];
      });
    // Reembolsos: pagos de más (alertas) y pagos tardíos que ya no hacían falta, de los cobros de este comensal.
    const suyos = new Set(d.cobros.filter((c) => c.comensalId === comensalId).map((c) => c.id));
    const alertas = [
      ...d.alertas.filter((a) => a.comensalId === comensalId).map((a) => ({ tipo: a.tipo as string, montoCentavos: a.montoCentavos, resuelta: a.resueltaEn !== null })),
      ...d.cobros.filter((c) => suyos.has(c.id) && c.requiereReembolso).map((c) => ({ tipo: "pago_tardio", montoCentavos: c.montoCentavos, resuelta: c.reembolsadoEn !== null })),
    ];
    return {
      folio: v?.id ?? null,
      mesa: { id: d.mesa.id, nombre: d.mesa.nombre, creadaEn: d.mesa.creadaEn, cerradaEn: d.mesa.cerradaEn },
      comensal: { id: quien.id, nombre: quien.nombre },
      partes: fila.partes.map((p) => ({ nombre: p.nombre, montoCentavos: p.montoCentavos, origen: p.origen, entre: p.entre, compartido: p.entre > 1 })),
      consumoCentavos: fila.consumoCentavos,
      propinaCentavos: fila.propinaCentavos,
      totalCentavos: fila.totalCentavos,
      pago,
      cubrio,
      alertas,
      generadoEn: ahora(),
    };
  }

  // ---------- expiración (R7) ----------

  function expirarVencidos(): number {
    return ejecutar((s) => {
      const filas = db
        .prepare("SELECT id, mesa_id, comensal_id, pey_id FROM cobros WHERE estado = 'pendiente' AND expira_en IS NOT NULL AND expira_en <= ?")
        .all(ahora()) as { id: string; mesa_id: string; comensal_id: string; pey_id: string | null }[];
      for (const f of filas) {
        db.prepare("UPDATE cobros SET estado = 'expirado' WHERE id = ?").run(f.id);
        anularCobertura(f.id);
        s.cancelar.push({ cobroId: f.id, peyId: f.pey_id });
        emitir(s, f.mesa_id, "cobro_expirado", { cobroId: f.id, comensalId: f.comensal_id });
      }
      return filas.length;
    });
  }

  /**
   * Cobros que la conciliación por consulta (src/pey/conciliacion.ts) debe preguntarle a Pey: pendientes, y vencidos
   * hace menos de `vencidosMs` (pago tardío). Solo con `pey_id` y de mesas abiertas; `medio` = el que guardó el cobro (link, qr o push_notification); en cobros anteriores a la v4, link si guardó `enlace`, si no qr; los pagados no se consultan.
   */
  function cobrosAConciliar(vencidosMs = 3_600_000): { cobroId: string; peyId: string; estado: EstadoCobro; medio: "link" | "qr" | "push_notification" }[] {
    const corte = new Date(reloj().getTime() - vencidosMs).toISOString();
    return db
      .prepare(
        `SELECT c.id AS cobroId, c.pey_id AS peyId, c.estado AS estado, COALESCE(c.medio, CASE WHEN c.enlace IS NOT NULL THEN 'link' ELSE 'qr' END) AS medio FROM cobros c JOIN mesas m ON m.id = c.mesa_id
         WHERE c.pey_id IS NOT NULL AND m.estado <> 'cerrada' AND (c.estado = 'pendiente' OR (c.estado = 'expirado' AND c.expira_en IS NOT NULL AND c.expira_en > ?))
         ORDER BY c.creado_en`,
      )
      .all(corte) as { cobroId: string; peyId: string; estado: EstadoCobro; medio: "link" | "qr" | "push_notification" }[];
  }

  // ---------- operaciones ----------

  return {
    bus,
    expirarVencidos,
    cobrosAConciliar,

    existeMesa: (id: string) => leerMesa(db, id) !== null,

    /** Recibo simbólico de un comensal (sin token). 409 `recibo_no_disponible` si su parte no está pagada ni cubierta. */
    reciboComensal(mesaId: string, comensalId: string) {
      expirarVencidos();
      const d = cargar(mesaId);
      comensalDe(d, comensalId);
      const cuenta = cuentaDe(d);
      const r = reciboComensalDe(d, cuenta, cierreDe(d, cuenta), comensalId);
      if (!r) throw new ErrorApi(409, "recibo_no_disponible", "Tu recibo estará listo cuando tu parte esté pagada o cubierta.");
      // Sin token: el pago de quien cubrió no muestra su clave de rastreo, su banco ni su transacción (son de otra persona). El recibo de la mesa sí los lleva.
      if (r.pago.tipo === "cubierto_por_comensal") r.pago = { ...r.pago, pago: { ...r.pago.pago, claveRastreo: null, bancoPagador: null, transaccionPey: null } };
      return r;
    },

    /** Recibo simbólico de la mesa (mesero). Solo con la mesa cerrada: resume a todos y el total cobrado por medio. */
    reciboMesa(mesaId: string) {
      const d = cargar(mesaId);
      if (d.mesa.estado !== "cerrada") throw new ErrorApi(409, "recibo_no_disponible", "El recibo de la mesa estará listo cuando la mesa esté cerrada.");
      const cuenta = cuentaDe(d);
      const cierre = cierreDe(d, cuenta);
      const comensales = d.comensales.flatMap((c) => reciboComensalDe(d, cuenta, cierre, c.id) ?? []);
      // Por medio: cada parte cuenta con el medio que la pagó (el del cobro de quien la cubrió, o efectivo/tarjeta).
      const porMedio = new Map<string, { montoCentavos: number; comensales: number }>();
      for (const r of comensales) {
        if (r.totalCentavos === 0) continue;
        const p = r.pago;
        const medio = p.tipo === "pey" ? p.medio : p.tipo === "cubierto_por_comensal" ? p.pago.medio : p.tipo === "tradicional" ? p.metodo : "sin_cobro";
        const x = porMedio.get(medio) ?? { montoCentavos: 0, comensales: 0 };
        x.montoCentavos += r.totalCentavos;
        x.comensales += 1;
        porMedio.set(medio, x);
      }
      return {
        mesa: { id: d.mesa.id, nombre: d.mesa.nombre, creadaEn: d.mesa.creadaEn, cerradaEn: d.mesa.cerradaEn },
        comensales,
        consumoCentavos: cuenta.consumoCentavos,
        propinaCentavos: cuenta.propinaCentavos,
        totalCentavos: cuenta.totalCentavos,
        cobradoCentavos: cierre.cubiertoCentavos,
        porMedio: [...porMedio].map(([medio, x]) => ({ medio, ...x })),
        alertas: comensales.flatMap((c) => c.alertas.map((a) => ({ ...a, comensal: c.comensal.nombre }))),
        generadoEn: ahora(),
      };
    },

    /** Mesas más recientes primero, con su avance de cobro. */
    listarMesas(limite: number, filtro?: (nombre: string) => boolean) {
      expirarVencidos();
      const todas = db.prepare("SELECT id, nombre FROM mesas ORDER BY creada_en DESC, rowid DESC").all() as { id: string; nombre: string }[];
      const ids = (filtro ? todas.filter((m) => filtro(m.nombre)) : todas).slice(0, limite);
      return {
        mesas: ids.map(({ id }) => {
          const d = cargar(id);
          const v = vistaDe(d);
          return { id: d.mesa.id, nombre: d.mesa.nombre, estado: d.mesa.estado, creadaEn: d.mesa.creadaEn, comensales: d.comensales.length, pagadoCentavos: v.pagadoCentavos, faltaCentavos: v.faltaCentavos };
        }),
      };
    },

    /** El mesero devolvió un pago tardío (`requiereReembolso`). Idempotente: repetirlo no cambia la fecha ni emite otro evento. */
    reembolsado(mesaId: string, cobroId: string) {
      return ejecutar((s) => {
        const c = cargar(mesaId).cobros.find((x) => x.id === cobroId);
        if (!c) throw noEncontrado("este cobro");
        if (!c.requiereReembolso) throw new ErrorApi(409, "reembolso_invalido", "Ese cobro no tiene un reembolso pendiente.");
        if (c.reembolsadoEn === null) {
          db.prepare("UPDATE cobros SET reembolsado_en = ? WHERE id = ?").run(ahora(), cobroId);
          emitir(s, mesaId, "reembolso_resuelto", { cobroId, comensalId: c.comensalId });
        }
        return { cobro: publico(cargar(mesaId).cobros.find((x) => x.id === cobroId)!) };
      });
    },

    /** El mesero resolvió una alerta de pago (devolvió el dinero o decidió qué hacer). Idempotente. No cambia R6. */
    alertaResuelta(mesaId: string, eventoId: string) {
      return ejecutar((s) => {
        const a = cargar(mesaId).alertas.find((x) => x.eventoId === eventoId);
        if (!a) throw noEncontrado("esta alerta");
        if (a.resueltaEn === null) {
          db.prepare("UPDATE alertas_pago SET resuelta_en = ? WHERE evento_id = ?").run(ahora(), eventoId);
          emitir(s, mesaId, "alerta_pago_resuelta", { eventoId, cobroId: a.cobroId, comensalId: a.comensalId });
        }
        return { alerta: cargar(mesaId).alertas.find((x) => x.eventoId === eventoId)! };
      });
    },

    abrirMesa(p: { nombre: string; comensalesEsperados?: number | null; articulos?: ArticuloNuevo[]; meseroId?: string | null }) {
      const arts = (p.articulos ?? []).map(resolverArticulo);
      if (arts.length > MAX_ARTICULOS) throw new ErrorApi(409, "limite_alcanzado", `Máximo ${MAX_ARTICULOS} artículos por mesa.`);
      // Dos mesas abiertas con el mismo nombre se confunden en "Mesas recientes" y entre meseros; las cerradas no cuentan.
      const igual = db.prepare("SELECT id FROM mesas WHERE estado != 'cerrada' AND lower(trim(nombre)) = lower(trim(?)) ORDER BY creada_en DESC LIMIT 1").get(p.nombre) as { id: string } | undefined;
      if (igual) throw new ErrorApi(409, "mesa_duplicada", `Ya hay una mesa abierta que se llama "${p.nombre.trim()}".`, { mesaId: igual.id });
      const id = nuevoId();
      ejecutar(() => {
        db.prepare("INSERT INTO mesas (id, nombre, estado, comensales_esperados, creada_en, mesero_id) VALUES (?, ?, 'abierta', ?, ?, ?)").run(id, p.nombre, p.comensalesEsperados ?? null, ahora(), p.meseroId ?? null);
        arts.forEach((a, i) =>
          db.prepare("INSERT INTO articulos (id, mesa_id, nombre, monto_centavos, orden, menu_id) VALUES (?, ?, ?, ?, ?, ?)").run(nuevoId(), id, a.nombre, a.montoCentavos, i + 1, a.menuId));
      });
      const d = cargar(id);
      return { mesa: d.mesa, articulos: d.articulos, rutaComensal: `/m/${id}` };
    },

    vista(mesaId: string) {
      expirarVencidos();
      return vistaDe(cargar(mesaId));
    },

    vistaComensal(mesaId: string, comensalId: string) {
      expirarVencidos();
      return vistaComensalDe(cargar(mesaId), comensalId);
    },

    /**
     * ¿Este token es del comensal? `sin_token`: comensal anterior a la v12 (no tiene). `invalido`: no existe en esa mesa o el token no coincide
     * (mismo resultado para ambos, así no se puede preguntar qué ids existen). Compara hashes de 256 bits en tiempo constante.
     */
    autorizarComensal(mesaId: string, comensalId: string, token: unknown): "ok" | "sin_token" | "invalido" {
      const f = db.prepare("SELECT token_hash AS h FROM comensales WHERE id = ? AND mesa_id = ?").get(comensalId, mesaId) as { h: string | null } | undefined;
      if (!f) return "invalido";
      if (f.h === null) return "sin_token";
      if (typeof token !== "string" || token.length < 20 || token.length > 100) return "invalido";
      const a = Buffer.from(f.h, "hex"), b = createHash("sha256").update(token).digest();
      return a.length === b.length && timingSafeEqual(a, b) ? "ok" : "invalido";
    },

    unirse(mesaId: string, nombre: string) {
      const id = nuevoId();
      const token = randomBytes(32).toString("base64url"); // 256 bits; solo se devuelve aquí, en la base queda su hash
      const hashToken = createHash("sha256").update(token).digest("hex");
      ejecutar((s) => {
        cambiarCuenta(mesaId, s, (d) => {
          if (d.comensales.length >= MAX_COMENSALES) throw new ErrorApi(409, "limite_alcanzado", `Máximo ${MAX_COMENSALES} comensales por mesa.`);
          const orden = Math.max(0, ...d.comensales.map((c) => c.orden)) + 1;
          db.prepare("INSERT INTO comensales (id, mesa_id, nombre, orden, creado_en, token_hash) VALUES (?, ?, ?, ?, ?, ?)").run(id, mesaId, nombre, orden, ahora(), hashToken);
          emitir(s, mesaId, "comensal_unido", { comensalId: id, nombre });
        });
      });
      return { comensal: comensalApi(comensalDe(cargar(mesaId), id)), token };
    },

    crearArticulo(mesaId: string, entrada: ArticuloNuevo) {
      const id = nuevoId();
      const p = resolverArticulo(entrada);
      ejecutar((s) =>
        cambiarCuenta(mesaId, s, (d) => {
          if (d.articulos.length >= MAX_ARTICULOS) throw new ErrorApi(409, "limite_alcanzado", `Máximo ${MAX_ARTICULOS} artículos por mesa.`);
          db.prepare("INSERT INTO articulos (id, mesa_id, nombre, monto_centavos, orden, menu_id) VALUES (?, ?, ?, ?, ?, ?)").run(id, mesaId, p.nombre, p.montoCentavos, d.articulos.length + 1, p.menuId);
          emitir(s, mesaId, "articulo_cambiado", { articuloId: id, accion: "creado" });
        }),
      );
      return { articulo: cargar(mesaId).articulos.find((a) => a.id === id)! };
    },

    editarArticulo(mesaId: string, articuloId: string, p: { nombre?: string; montoCentavos?: number }) {
      ejecutar((s) =>
        cambiarCuenta(mesaId, s, (d) => {
          const a = d.articulos.find((x) => x.id === articuloId);
          if (!a) throw noEncontrado("este artículo");
          db.prepare("UPDATE articulos SET nombre = ?, monto_centavos = ? WHERE id = ?").run(p.nombre ?? a.nombre, p.montoCentavos ?? a.montoCentavos, articuloId);
          emitir(s, mesaId, "articulo_cambiado", { articuloId, accion: "editado" });
        }),
      );
      return { articulo: cargar(mesaId).articulos.find((a) => a.id === articuloId)! };
    },

    borrarArticulo(mesaId: string, articuloId: string) {
      ejecutar((s) =>
        cambiarCuenta(mesaId, s, (d) => {
          if (!d.articulos.some((x) => x.id === articuloId)) throw noEncontrado("este artículo");
          db.prepare("DELETE FROM articulos WHERE id = ?").run(articuloId);
          emitir(s, mesaId, "articulo_cambiado", { articuloId, accion: "borrado" });
        }),
      );
      return { ok: true };
    },

    reclamar(mesaId: string, comensalId: string, articuloId: string, reclamado: boolean) {
      ejecutar((s) =>
        cambiarCuenta(mesaId, s, (d) => {
          const c = comensalDe(d, comensalId);
          const a = d.articulos.find((x) => x.id === articuloId);
          if (!a) throw noEncontrado("este artículo");
          if (c.listo) throw new ErrorApi(409, "seleccion_bloqueada", "Ya tocaste Listo. Toca Editar para cambiar tu selección.");
          if (reclamado && a.paraTodaLaMesa) throw new ErrorApi(409, "articulo_para_la_mesa", "Este platillo es para toda la mesa.");
          const hay = d.reclamos.some((r) => r.comensalId === comensalId && r.articuloId === articuloId);
          if (hay === reclamado) return;
          if (reclamado) db.prepare("INSERT INTO reclamos (mesa_id, comensal_id, articulo_id) VALUES (?, ?, ?)").run(mesaId, comensalId, articuloId);
          else db.prepare("DELETE FROM reclamos WHERE comensal_id = ? AND articulo_id = ?").run(comensalId, articuloId);
          emitir(s, mesaId, "reclamo_cambiado", { comensalId, articuloId, reclamado });
        }),
      );
      return { reclamos: cargar(mesaId).reclamos };
    },

    paraTodaLaMesa(mesaId: string, articuloId: string, comensalId: string, valor: boolean) {
      ejecutar((s) =>
        cambiarCuenta(mesaId, s, (d) => {
          comensalDe(d, comensalId);
          if (!d.articulos.some((x) => x.id === articuloId)) throw noEncontrado("este artículo");
          db.prepare("UPDATE articulos SET para_toda_la_mesa = ? WHERE id = ?").run(valor ? 1 : 0, articuloId);
          if (valor) db.prepare("DELETE FROM reclamos WHERE articulo_id = ?").run(articuloId);
          emitir(s, mesaId, "articulo_cambiado", { articuloId, accion: valor ? "para_toda_la_mesa" : "sin_para_toda_la_mesa" });
        }),
      );
      return { articulo: cargar(mesaId).articulos.find((a) => a.id === articuloId)! };
    },

    propina(mesaId: string, comensalId: string, propina: { propinaBps: number } | { propinaCentavos: number }) {
      ejecutar((s) => {
        const d = cargar(mesaId);
        abierta(d);
        if (comensalDe(d, comensalId).listo) throw new ErrorApi(409, "seleccion_bloqueada", "Ya tocaste Listo. Toca Editar para cambiar tu propina.");
        if ("propinaBps" in propina) db.prepare("UPDATE comensales SET propina_bps = ?, propina_fija_centavos = NULL WHERE id = ?").run(propina.propinaBps, comensalId);
        else db.prepare("UPDATE comensales SET propina_fija_centavos = ? WHERE id = ?").run(propina.propinaCentavos, comensalId);
        const c = cuentaDe(cargar(mesaId)).comensales.find((x) => x.comensalId === comensalId)!;
        emitir(s, mesaId, "propina_cambiada", { comensalId, propinaBps: c.propinaBps, propinaCentavos: c.propinaCentavos });
      });
      const v = vistaComensalDe(cargar(mesaId), comensalId);
      return { comensal: v.comensal, cuenta: v.cuenta };
    },

    /** "Listo": calcula, guarda el snapshot, bloquea y pide el cobro al puerto (R5, R9). Idempotente. */
    async listo(mesaId: string, comensalId: string, celular?: string) {
      const nuevo = ejecutar((s) => {
        const d = cargar(mesaId);
        abierta(d);
        const c = comensalDe(d, comensalId);
        if (c.listo) return null;
        const fila = cuentaDe(d).comensales.find((x) => x.comensalId === comensalId)!;
        db.prepare(
          "UPDATE comensales SET listo = 1, snapshot_total_centavos = ?, snapshot_consumo_centavos = ?, snapshot_propina_centavos = ? WHERE id = ?",
        ).run(fila.totalCentavos, fila.consumoCentavos, fila.propinaCentavos, comensalId);
        if (fila.totalCentavos === 0) {
          revisarMesa(mesaId, s);
          return { cobroId: null };
        }
        if (puerto.requiereCelular && !celular) throw new ErrorApi(400, "celular_requerido", "Escribe tu celular de 10 dígitos para enviarte la solicitud de pago.");
        const cobroId = insertarCobro(d, comensalId, fila.totalCentavos, fila.consumoCentavos, fila.propinaCentavos, fila.partes, null);
        revisarMesa(mesaId, s);
        return { cobroId };
      });
      if (nuevo?.cobroId) await pedirAlPuerto(nuevo.cobroId, celular);
      if (nuevo) ejecutar((s) => emitir(s, mesaId, "listo", { comensalId, cobroId: nuevo.cobroId }));
      return { creado: nuevo !== null, ...vistaComensalDe(cargar(mesaId), comensalId) };
    },

    /**
     * "Reenviar la solicitud": solo si la anterior venció o falló. Con un cobro pendiente responde 409, así nunca hay dos
     * solicitudes vivas para el mismo comensal. Cancela lo local (desbloquear) y vuelve a tocar Listo con el celular.
     */
    async reenviar(mesaId: string, comensalId: string, celular?: string) {
      expirarVencidos();
      const d = cargar(mesaId);
      abierta(d);
      if (puerto.requiereCelular && !celular) throw new ErrorApi(400, "celular_requerido", "Escribe tu celular de 10 dígitos para enviarte la solicitud de pago.");
      const v = cobroVigente(d.cobros, comensalId);
      if (v?.estado === "pendiente") throw new ErrorApi(409, "cobro_vigente", "Tu solicitud sigue vigente. Ábrela en la app de tu banco o espera a que venza para reenviarla.");
      if (v?.estado === "pagado" && !v.requiereReembolso) throw new ErrorApi(409, "cobro_pagado_bloquea", "Tu parte ya está pagada.");
      if (comensalDe(d, comensalId).listo) this.desbloquear(mesaId, comensalId);
      return this.listo(mesaId, comensalId, celular);
    },

    /** Editar de nuevo / regenerar (R9): cancela el cobro pendiente y quita el bloqueo. */
    desbloquear(mesaId: string, comensalId: string) {
      const cancelado = ejecutar((s) => {
        const d = cargar(mesaId);
        abierta(d);
        const c = comensalDe(d, comensalId);
        if (!c.listo) return null;
        const v = cobroVigente(d.cobros, comensalId);
        const bloqueado =
          (v?.estado === "pagado" && !v.requiereReembolso) ||
          esFaltanteConCobertura(v, d.coberturas);
        if (bloqueado) throw new ErrorApi(409, "cobro_pagado_bloquea", "Tu parte ya está pagada o cubierta; no se puede editar.");
        let cobroId: string | null = null;
        if (v?.estado === "pendiente") {
          cobroId = v.id;
          db.prepare("UPDATE cobros SET estado = 'cancelado' WHERE id = ?").run(v.id);
          s.cancelar.push({ cobroId: v.id, peyId: d.cobros.find((x) => x.id === v.id)!.peyId });
          emitir(s, mesaId, "cobro_cancelado", { cobroId: v.id, comensalId, motivo: "desbloqueo" });
        }
        desbloquearFila(comensalId);
        emitir(s, mesaId, "comensal_desbloqueado", { comensalId });
        revisarMesa(mesaId, s);
        return cobroId;
      });
      return { comensal: comensalApi(comensalDe(cargar(mesaId), comensalId)), cobroCancelado: cancelado };
    },

    /** R7: otro comensal (o el mismo) paga un faltante. */
    async cubrir(mesaId: string, cobroOrigenId: string, cubridorId: string, celular?: string) {
      expirarVencidos();
      const nuevoCobro = ejecutar((s) => {
        const d = cargar(mesaId);
        abierta(d);
        comensalDe(d, cubridorId);
        let datos;
        try {
          datos = reasignarFaltante(faltantesDe(d), cobroOrigenId, cubridorId);
        } catch (e) {
          if (e instanceof ErrorRegla) throw new ErrorApi(409, e.codigo, e.message);
          throw e;
        }
        if (puerto.requiereCelular && !celular) throw new ErrorApi(400, "celular_requerido", "Escribe tu celular de 10 dígitos para enviarte la solicitud de pago.");
        const origen = d.cobros.find((c) => c.id === cobroOrigenId)!;
        const id = insertarCobro(d, datos.comensalId, datos.montoCentavos, origen.consumoCentavos, origen.propinaCentavos, [], datos.cubreCobroId);
        db.prepare("INSERT INTO coberturas (mesa_id, cobro_origen_id, tipo, cobro_id, comensal_id, activa, creada_en) VALUES (?, ?, 'comensal', ?, ?, 1, ?)").run(mesaId, cobroOrigenId, id, cubridorId, ahora());
        return id;
      });
      const cobro = await pedirAlPuerto(nuevoCobro, celular);
      const d = cargar(mesaId);
      ejecutar((s) => emitir(s, mesaId, "faltante_cubierto", { cobroId: cobroOrigenId, tipo: "comensal", comensalId: cubridorId, cobroCoberturaId: nuevoCobro }));
      return { cobro: propio(cobro), faltante: faltanteApi(faltantesDe(d).find((f) => f.cobroId === cobroOrigenId)!) };
    },

    /** R7: el mesero cobró el faltante de la forma tradicional. */
    tradicional(mesaId: string, cobroId: string, metodo: "efectivo" | "tarjeta") {
      expirarVencidos();
      return ejecutar((s) => {
        const d = cargar(mesaId);
        abierta(d);
        const f = faltantesDe(d).find((x) => x.cobroId === cobroId);
        if (!f) throw new ErrorApi(409, "faltante_invalido", "Ese cobro no es un faltante.");
        if (f.cobertura) throw new ErrorApi(409, "faltante_invalido", "Ese faltante ya tiene quien lo cubra.");
        db.prepare("INSERT INTO coberturas (mesa_id, cobro_origen_id, tipo, metodo, activa, creada_en) VALUES (?, ?, 'tradicional', ?, 1, ?)").run(mesaId, cobroId, metodo, ahora());
        emitir(s, mesaId, "faltante_cubierto", { cobroId, tipo: "tradicional", metodo });
        const cerrada = revisarMesa(mesaId, s);
        const d2 = cargar(mesaId);
        return { faltante: faltanteApi(faltantesDe(d2).find((x) => x.cobroId === cobroId) ?? { ...f, cobertura: { cobroOrigenId: cobroId, tipo: "tradicional", cobroId: null, comensalId: null, metodo, activa: true } }), mesaCerrada: cerrada };
      });
    },

    /**
     * El mesero cobró de forma tradicional todo lo que no cubrió CoDi. Cada parte sin cubrir queda como un cobro vencido
     * (sin dinero de Pey) con cobertura tradicional, así `pagado + falta` sigue sumando la cuenta con propinas (R6).
     */
    pagadaTradicional(mesaId: string, metodo: "efectivo" | "tarjeta") {
      expirarVencidos();
      return ejecutar((s) => {
        const d = cargar(mesaId);
        abierta(d);
        if (d.comensales.length === 0) throw new ErrorApi(409, "mesa_sin_comensales", "Esta mesa todavía no tiene comensales.");
        const cuenta = cuentaDe(d);
        const cierre = cierreDe(d, cuenta);
        const cubiertos: { comensalId: string; montoCentavos: number }[] = [];
        for (const fila of cuenta.comensales) {
          const parte = cierre.partes[fila.comensalId];
          if (parte === "pagado" || parte === "cubierto") continue;
          const { comensalId: id, totalCentavos: total } = fila;
          db.prepare("UPDATE comensales SET listo = 1, snapshot_total_centavos = ?, snapshot_consumo_centavos = ?, snapshot_propina_centavos = ? WHERE id = ?")
            .run(total, fila.consumoCentavos, fila.propinaCentavos, id);
          if (total === 0) continue;
          // Cobros vivos de este comensal (propio o de quien lo cubría): se cancelan aquí; Pey no cancela, un pago tardío queda como reembolso.
          for (const c of d.cobros) {
            const suyo = c.comensalId === id || d.coberturas.some((x) => x.cobroId === c.id && d.cobros.find((o) => o.id === x.cobroOrigenId)?.comensalId === id);
            if (!suyo || c.estado !== "pendiente") continue;
            db.prepare("UPDATE cobros SET estado = 'expirado' WHERE id = ?").run(c.id);
            s.cancelar.push({ cobroId: c.id, peyId: c.peyId });
            emitir(s, mesaId, "cobro_expirado", { cobroId: c.id, comensalId: c.comensalId });
          }
          const vigente = cobroVigente(d.cobros, id);
          let origenId: string;
          if (vigente && vigente.montoCentavos === total && vigente.estado !== "pagado") origenId = vigente.id;
          else {
            origenId = insertarCobro(d, id, total, fila.consumoCentavos, fila.propinaCentavos, fila.partes, null);
            db.prepare("UPDATE cobros SET estado = 'expirado', expira_en = ? WHERE id = ?").run(ahora(), origenId);
          }
          // Una cobertura de otro comensal que no se pagó se anula; la sustituye la tradicional (su cobro ya quedó vencido arriba).
          db.prepare("UPDATE coberturas SET activa = 0 WHERE cobro_origen_id = ? AND activa = 1").run(origenId);
          db.prepare("INSERT INTO coberturas (mesa_id, cobro_origen_id, tipo, metodo, activa, creada_en) VALUES (?, ?, 'tradicional', ?, 1, ?)").run(mesaId, origenId, metodo, ahora());
          emitir(s, mesaId, "faltante_cubierto", { cobroId: origenId, tipo: "tradicional", metodo });
          cubiertos.push({ comensalId: id, montoCentavos: total });
        }
        const cerrada = revisarMesa(mesaId, s, true);
        return { mesaCerrada: cerrada, metodo, registradoCentavos: cubiertos.reduce((a, c) => a + c.montoCentavos, 0), comensales: cubiertos };
      });
    },

    /** Borra la mesa y todo lo suyo. Se conserva si tiene dinero real de Pey (cobro pagado con `pey_id`). */
    eliminar(mesaId: string) {
      return ejecutar((s) => {
        const d = cargar(mesaId);
        if (d.cobros.some((c) => c.estado === "pagado" && c.peyId !== null)) {
          throw new ErrorApi(409, "mesa_con_pagos_reales", "Esta mesa tiene pagos reales de Pey y se conserva como registro.");
        }
        for (const c of d.cobros) if (c.estado === "pendiente") s.cancelar.push({ cobroId: c.id, peyId: c.peyId });
        const borrar = (sql: string) => db.prepare(sql).run(mesaId);
        borrar("DELETE FROM eventos_webhook WHERE cobro_id IN (SELECT id FROM cobros WHERE mesa_id = ?)");
        borrar("DELETE FROM alertas_pago WHERE mesa_id = ?");
        borrar("DELETE FROM coberturas WHERE mesa_id = ?");
        borrar("UPDATE cobros SET cubre_cobro_id = NULL WHERE mesa_id = ?");
        borrar("DELETE FROM cobros WHERE mesa_id = ?");
        borrar("DELETE FROM reclamos WHERE mesa_id = ?");
        borrar("DELETE FROM comensales WHERE mesa_id = ?");
        borrar("DELETE FROM articulos WHERE mesa_id = ?");
        borrar("DELETE FROM mesas WHERE id = ?");
        emitir(s, mesaId, "mesa_eliminada");
        return { ok: true };
      });
    },

    /** Cierre manual del mesero: solo si R6 se cumple. */
    cerrar(mesaId: string) {
      expirarVencidos();
      return ejecutar((s) => {
        const d = cargar(mesaId);
        if (d.mesa.estado !== "cerrada" && !revisarMesa(mesaId, s, true)) {
          throw new ErrorApi(409, "mesa_no_cubierta", "Todavía falta cubrir la cuenta.", { faltaCentavos: cierreDe(d).faltaCentavos });
        }
        return { mesa: cargar(mesaId).mesa, cerrada: true };
      });
    },

    // ---------- hooks del webhook (src/pey/) ----------

    /** Idempotente por `eventoId`. Aplica el pago y evalúa el cierre R6 en la misma transacción. */
    registrarPago(cobroId: string, eventoId: string, extra: { montoCentavos?: number; comisionCentavos?: number | null; pago?: DatosPago } = {}): ResultadoWebhook {
      return ejecutar((s) => {
        const registrar = (resultado: string) =>
          db.prepare("INSERT INTO eventos_webhook (evento_id, cobro_id, tipo, resultado, recibido_en) VALUES (?, ?, 'pago', ?, ?)").run(eventoId, cobroId, resultado, ahora());
        const fila = db.prepare("SELECT mesa_id, comensal_id, monto_centavos, estado, cubre_cobro_id FROM cobros WHERE id = ?").get(cobroId) as
          | { mesa_id: string; comensal_id: string; monto_centavos: number; estado: EstadoCobro; cubre_cobro_id: string | null }
          | undefined;
        const cerradaDe = (mesaId: string | undefined) => (mesaId ? cargar(mesaId).mesa.estado === "cerrada" : false);
        if (db.prepare("SELECT 1 FROM eventos_webhook WHERE evento_id = ?").get(eventoId)) return { resultado: "repetido", mesaCerrada: cerradaDe(fila?.mesa_id) };
        if (!fila) {
          registrar("no_encontrado");
          return { resultado: "no_encontrado", mesaCerrada: false };
        }
        const recibido = extra.montoCentavos ?? fila.monto_centavos;
        // Comisión de Pey al pagador (link): se anota aparte; no entra en la comparación del monto ni en R6.
        const guardarComision = () => {
          if (extra.comisionCentavos && extra.comisionCentavos > 0) db.prepare("UPDATE cobros SET comision_centavos = ? WHERE id = ?").run(extra.comisionCentavos, cobroId);
        };
        const alerta = (tipo: "duplicado" | "monto_distinto") => {
          db.prepare(
            "INSERT INTO alertas_pago (evento_id, mesa_id, cobro_id, comensal_id, tipo, monto_centavos, esperado_centavos, recibido_en) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
          ).run(eventoId, fila.mesa_id, cobroId, fila.comensal_id, tipo, recibido, fila.monto_centavos, ahora());
          registrar(tipo);
          emitir(s, fila.mesa_id, tipo === "duplicado" ? "pago_duplicado" : "pago_monto_distinto", { cobroId, comensalId: fila.comensal_id, eventoId, montoCentavos: recibido, esperadoCentavos: fila.monto_centavos });
          return { resultado: tipo, mesaCerrada: cerradaDe(fila.mesa_id) };
        };
        // El QR de Pey admite varios pagos hasta que expira: otro pago a un cobro ya pagado es dinero de más y no cuenta para R6.
        guardarComision();
        if (fila.estado === "pagado") return alerta("duplicado");
        if (recibido !== fila.monto_centavos) return alerta("monto_distinto");
        let reembolso = 0;
        if (fila.estado !== "pendiente") {
          // Pago tardío: solo cuenta si sigue siendo el faltante vigente de su dueño y nadie más lo cubrió.
          const d = cargar(fila.mesa_id);
          const v = cobroVigente(d.cobros, fila.comensal_id);
          const sirve =
            fila.cubre_cobro_id === null &&
            (fila.estado === "expirado" || fila.estado === "error") &&
            v?.id === cobroId &&
            !d.coberturas.some((x) => x.cobroOrigenId === cobroId && x.activa) &&
            comensalDe(d, fila.comensal_id).listo;
          reembolso = sirve ? 0 : 1;
        }
        const dp = extra.pago;
        const pagadoPey = typeof dp?.pagadoEnSeg === "number" && Number.isFinite(dp.pagadoEnSeg) && dp.pagadoEnSeg > 0 ? new Date(dp.pagadoEnSeg * 1000).toISOString() : null;
        const t = (v: string | null | undefined, max: number) => (typeof v === "string" && v ? v.slice(0, max) : null);
        db.prepare("UPDATE cobros SET estado = 'pagado', pagado_en = ?, requiere_reembolso = ?, rastreo = ?, banco_pagador = ?, pey_transaccion_id = ?, metodo_pago = ?, pagado_pey_en = ? WHERE id = ?")
          .run(ahora(), reembolso, t(dp?.rastreo, 40), t(dp?.banco, 10), t(dp?.transaccionId, 80), t(dp?.metodo, 20), pagadoPey, cobroId);
        emitir(s, fila.mesa_id, "cobro_pagado", { cobroId, comensalId: fila.comensal_id, requiereReembolso: reembolso === 1 });
        const cerrada = revisarMesa(fila.mesa_id, s);
        registrar("aplicado");
        return { resultado: "aplicado", mesaCerrada: cerrada };
      });
    },

    /** Avisos de Pey de que un cobro venció, falló o se canceló. Idempotente por `eventoId`. */
    registrarFallo(cobroId: string, eventoId: string, estado: "expirado" | "error" | "cancelado"): ResultadoWebhook {
      return ejecutar((s) => {
        const registrar = (resultado: string) =>
          db.prepare("INSERT INTO eventos_webhook (evento_id, cobro_id, tipo, resultado, recibido_en) VALUES (?, ?, ?, ?, ?)").run(eventoId, cobroId, estado, resultado, ahora());
        const fila = db.prepare("SELECT mesa_id, comensal_id, estado, cubre_cobro_id FROM cobros WHERE id = ?").get(cobroId) as
          | { mesa_id: string; comensal_id: string; estado: EstadoCobro; cubre_cobro_id: string | null }
          | undefined;
        const cerradaDe = (mesaId: string | undefined) => (mesaId ? cargar(mesaId).mesa.estado === "cerrada" : false);
        if (db.prepare("SELECT 1 FROM eventos_webhook WHERE evento_id = ?").get(eventoId)) return { resultado: "repetido", mesaCerrada: cerradaDe(fila?.mesa_id) };
        if (!fila) {
          registrar("no_encontrado");
          return { resultado: "no_encontrado", mesaCerrada: false };
        }
        if (fila.estado !== "pendiente") {
          registrar("sin_cambio");
          return { resultado: "sin_cambio", mesaCerrada: cerradaDe(fila.mesa_id) };
        }
        db.prepare("UPDATE cobros SET estado = ? WHERE id = ?").run(estado, cobroId);
        anularCobertura(cobroId);
        const nombre = estado === "expirado" ? "cobro_expirado" : estado === "error" ? "cobro_error" : "cobro_cancelado";
        emitir(s, fila.mesa_id, nombre, { cobroId, comensalId: fila.comensal_id, ...(estado === "cancelado" ? { motivo: "pey" } : {}) });
        // Un cobro propio cancelado por Pey no es faltante: el comensal debe volver a tocar Listo.
        if (estado === "cancelado" && fila.cubre_cobro_id === null) {
          desbloquearFila(fila.comensal_id);
          emitir(s, fila.mesa_id, "comensal_desbloqueado", { comensalId: fila.comensal_id });
        }
        registrar("aplicado");
        return { resultado: "aplicado", mesaCerrada: revisarMesa(fila.mesa_id, s) };
      });
    },
  };
}

export type Servicio = ReturnType<typeof crearServicio>;
