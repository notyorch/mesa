// Pantalla de ejemplo: lista de comensales (componente FilaComensal) con los datos de prueba.
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const ESTADOS = {
  pagado: { clase: "pagado", icono: "pagado", texto: "Pagado" },
  pendiente: { clase: "pendiente", icono: "reloj", texto: "Esperando pago" },
  expirado: { clase: "faltante", icono: "alerta", texto: "Vencido · falta" },
  faltante: { clase: "faltante", icono: "alerta", texto: "Vencido · falta" },
  cancelado: { clase: "cancelado", icono: "cancelado", texto: "Cancelado" },
  error: { clase: "error", icono: "error", texto: "Rechazado" },
};

async function iniciar() {
  const panel = document.getElementById("panel");
  const mesaId = new URLSearchParams(location.search).get("mesa") ?? "demo";
  const res = await fetch(`/api/mesas/${encodeURIComponent(mesaId)}`);
  if (!res.ok) {
    panel.innerHTML = `<p class="m-ayuda m-ayuda--error" role="alert">No encontramos esta mesa.</p>`;
    return;
  }
  const d = await res.json();
  const $ = (c) => Mesa.dineroDeCentavos(c);
  const filas = d.comensales.map((c) => {
    const cuenta = d.cuenta.comensales.find((x) => x.comensalId === c.id);
    const cobro = d.cobros.find((x) => x.comensalId === c.id);
    const platillos = cuenta.partes.map((p) => p.nombre).join(", ");
    const e = cobro ? ESTADOS[cobro.estado] : null;
    const insignia = e
      ? `<span class="m-estado m-estado--grande m-estado--${e.clase}"><span data-icono="${e.icono}"></span>${e.texto}</span>`
      : `<span class="m-estado m-estado--grande m-estado--neutro"><span data-icono="persona"></span>Eligiendo</span>`;
    return `<li class="m-fila"${cobro ? ` data-estado="${esc(cobro.estado)}"` : ""}>
      <span class="m-avatar" data-color="${c.orden}">${esc(Mesa.iniciales(c.nombre))}</span>
      <div><p class="m-fila__nombre">${esc(c.nombre)}</p><p class="m-fila__detalle">${esc(platillos)}</p></div>
      ${insignia}
      <span class="m-fila__monto m-monto">${cobro ? $(cobro.montoCentavos) : "—"}</span></li>`;
  });
  panel.innerHTML = `
    <h1 class="mesero-titulo">${esc(d.mesa.nombre)}</h1>
    <p class="mesero-monto-grande">Falta ${$(d.faltaCentavos)}</p>
    <p class="mesero-fila">Pagado ${$(d.pagadoCentavos)} de ${$(d.cuenta.totalCentavos)} MXN</p>
    <ul class="m-lista" aria-label="Comensales de ${esc(d.mesa.nombre)}">${filas.join("")}</ul>`;
  Mesa.pintarIconos(panel);
}

iniciar();
