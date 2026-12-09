// Pantalla de ejemplo: "Tu total" (componente ResumenTotal) con los datos de prueba.
// Los montos vienen calculados del backend; aquí solo se formatean (diseno/README.md §8).
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const fraccion = { 2: "½", 3: "⅓", 4: "¼" };

function detalle(p) {
  if (p.entre === 1) return p.nombre;
  const f = fraccion[p.entre] ?? `1/${p.entre}`;
  return p.origen === "sin_reclamar" ? `${p.nombre} · ${f} sin reclamar` : p.origen === "mesa" ? `${p.nombre} · ${f} con la mesa` : `${p.nombre} · ${f} compartido`;
}

async function iniciar() {
  const pantalla = document.getElementById("pantalla");
  const mesaId = location.pathname.split("/").pop();
  const quien = new URLSearchParams(location.search).get("c") ?? "ana";
  const res = await fetch(`/api/mesas/${encodeURIComponent(mesaId)}`);
  if (!res.ok) {
    pantalla.innerHTML = `<p class="m-ayuda m-ayuda--error" role="alert">No encontramos esta mesa.</p>`;
    return;
  }
  const datos = await res.json();
  const yo = datos.cuenta.comensales.find((c) => c.comensalId === quien) ?? datos.cuenta.comensales[0];
  const persona = datos.comensales.find((c) => c.id === yo.comensalId);
  const $ = (c) => Mesa.dineroDeCentavos(c);
  pantalla.innerHTML = `
    <h1 class="movil-titulo">Tu total, ${esc(persona.nombre)}</h1>
    <p class="movil-cuerpo">Tu parte incluye lo que reclamaste y lo que se reparte entre todos.</p>
    <section class="m-resumen" aria-label="Tu total">
      <details open><summary>Ver desglose</summary>
        ${yo.partes.map((p) => `<div class="m-resumen__fila m-resumen__fila--suave"><span>${esc(detalle(p))}</span><span class="m-monto">${$(p.montoCentavos)}</span></div>`).join("")}
      </details>
      <div class="m-resumen__fila"><span>Consumo</span><span class="m-monto">${$(yo.consumoCentavos)}</span></div>
      <div class="m-resumen__fila"><span>Propina · ${yo.propinaBps / 100}%</span><span class="m-monto">${$(yo.propinaCentavos)}</span></div>
      <div class="m-resumen__total"><span class="m-resumen__total-etiqueta">Total a pagar</span><span class="m-resumen__total-monto m-monto">${$(yo.totalCentavos)}</span></div>
    </section>`;
  document.title = `Mesa · Tu total en ${datos.mesa.nombre}`;
}

iniciar();
