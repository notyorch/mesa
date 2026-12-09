/* @ds-bundle: {"format":4,"namespace":"Mesa","components":[]} */
/* Mesa — utilidades sin dependencias (JavaScript plano). Expone window.Mesa.
   Úsalas desde HTML plano o desde cualquier framework: no tocan el estado de tu app. */
(function () {
  var P = {
    reloj: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    pagado: '<circle cx="12" cy="12" r="9"/><path d="M8 12.5l3 3 5-6"/>',
    alerta: '<path d="M12 3.5L2.5 20h19L12 3.5z"/><path d="M12 10v4.5"/><path d="M12 17.5h.01"/>',
    cancelado: '<circle cx="12" cy="12" r="9"/><path d="M5.6 5.6l12.8 12.8"/>',
    error: '<circle cx="12" cy="12" r="9"/><path d="M9 9l6 6M15 9l-6 6"/>',
    'sin-red': '<path d="M2 9a15 15 0 0 1 6-3.4"/><path d="M22 9a15 15 0 0 0-9.5-4"/><path d="M5 12.5a10 10 0 0 1 4-2.3"/><path d="M19 12.5a10 10 0 0 0-2.4-1.7"/><path d="M8.5 16a5 5 0 0 1 7 0"/><path d="M12 19.5h.01"/><path d="M3 3l18 18"/>',
    candado: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
    grupo: '<circle cx="9" cy="8" r="3"/><path d="M3 19a6 6 0 0 1 12 0"/><circle cx="17" cy="9" r="2.5"/><path d="M15.5 14.2A5 5 0 0 1 21 19"/>',
    persona: '<circle cx="12" cy="8" r="3.5"/><path d="M5 20a7 7 0 0 1 14 0"/>',
    copiar: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M15 9V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1h4"/>',
    enlace: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
    qr: '<rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><path d="M14 14h2v2h-2zM18 18h2v2h-2zM14 18v2M18 14h2"/>',
    banco: '<path d="M3 9.5L12 4l9 5.5"/><path d="M5 10v8M9.5 10v8M14.5 10v8M19 10v8"/><path d="M3 20h18"/>',
    efectivo: '<rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6.5 9.5h.01M17.5 14.5h.01"/>',
    tarjeta: '<rect x="3" y="5.5" width="18" height="13" rx="2"/><path d="M3 10h18M7 15h4"/>',
    mas: '<path d="M12 5v14M5 12h14"/>',
    atras: '<path d="M15 5l-7 7 7 7"/>',
    cerrar: '<path d="M6 6l12 12M18 6L6 18"/>',
    mesa: '<path d="M3 9h18"/><path d="M6 9v10M18 9v10"/><path d="M8 5h8"/>',
    sol: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>',
    luna: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>'
  };

  /* Un icono como texto SVG. Con etiqueta: role="img" y aria-label; sin ella: decorativo (aria-hidden). */
  function icono(nombre, etiqueta) {
    var p = P[nombre];
    if (!p) return '';
    var a11y = etiqueta ? 'role="img" aria-label="' + String(etiqueta).replace(/"/g, '&quot;') + '"' : 'aria-hidden="true" focusable="false"';
    return '<svg class="m-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" ' + a11y + '>' + p + '</svg>';
  }

  /* Rellena cada <span data-icono="nombre"></span> vacío con su SVG. */
  function pintarIconos(raiz) {
    var els = (raiz || document).querySelectorAll('[data-icono]');
    for (var i = 0; i < els.length; i++) {
      if (!els[i].firstElementChild) els[i].innerHTML = icono(els[i].getAttribute('data-icono'), els[i].getAttribute('data-icono-etiqueta'));
    }
  }

  var FMT = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN', currencyDisplay: 'narrowSymbol', minimumFractionDigits: 2, maximumFractionDigits: 2 });
  /* dinero(1234.5) → "$1,234.50" · dinero(1234.5, {moneda: true}) → "$1,234.50 MXN" */
  function dinero(pesos, opciones) {
    var s = FMT.format(Number(pesos) || 0);
    return opciones && opciones.moneda ? s + ' MXN' : s;
  }
  /* Guarda y calcula en centavos enteros; formatea al final. dineroDeCentavos(20350) → "$203.50" */
  function dineroDeCentavos(centavos, opciones) { return dinero(Math.round(centavos) / 100, opciones); }

  /* iniciales("Ana") → "A" · iniciales("Ana Sofía") → "AS" */
  function iniciales(nombre) {
    var partes = String(nombre || '').trim().split(/\s+/).filter(Boolean);
    if (!partes.length) return '?';
    return (partes[0][0] + (partes[1] ? partes[1][0] : '')).toUpperCase();
  }
  /* Color de avatar por orden de llegada a la mesa (1, 2, 3…) → 1..6 */
  function colorAvatar(orden) { return ((Math.max(1, orden | 0) - 1) % 6) + 1; }

  /* Cuenta regresiva hacia un instante absoluto (ms desde época) que da el servidor.
     el: elemento donde va "m:ss". Opciones: total (ms, para la barra), barra (elemento), contenedor (recibe data-urgente),
     urgenteDesde (ms, por omisión 120000), alVencer(). Devuelve una función para detenerla. */
  function cuentaRegresiva(el, venceEn, opciones) {
    opciones = opciones || {};
    var urgente = opciones.urgenteDesde == null ? 120000 : opciones.urgenteDesde;
    var ultimoMinuto = null, id;
    function pintar() {
      var resta = Math.max(0, venceEn - Date.now());
      var s = Math.ceil(resta / 1000), m = Math.floor(s / 60), ss = s % 60;
      el.textContent = m + ':' + (ss < 10 ? '0' : '') + ss;
      if (m !== ultimoMinuto) { ultimoMinuto = m; el.setAttribute('aria-label', resta > 0 ? 'Vence en ' + (m + 1) + (m === 0 ? ' minuto' : ' minutos') : 'Vencido'); }
      if (opciones.barra && opciones.total) opciones.barra.style.width = (100 * resta / opciones.total) + '%';
      if (opciones.contenedor) opciones.contenedor.setAttribute('data-urgente', resta <= urgente ? 'true' : 'false');
      if (resta <= 0) { clearInterval(id); if (opciones.alVencer) opciones.alVencer(); }
    }
    pintar();
    id = setInterval(pintar, 1000);
    return function detener() { clearInterval(id); };
  }

  /* tema('dia' | 'noche' | 'auto'). Comensal: 'auto' (sigue al sistema). Mesero: 'noche' por omisión. */
  function tema(nombre) {
    var t = nombre === 'auto' ? (window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches ? 'noche' : 'dia') : nombre;
    document.documentElement.setAttribute('data-theme', t);
    return t;
  }

  /* SOLO PARA MAQUETAS: dibuja un patrón con aspecto de QR. No es un QR válido ni se puede escanear.
     El QR real del cobro sale de lo que devuelva el API de Pey (pendiente de confirmar el formato). */
  function maquetaQR(semilla, tam) {
    tam = tam || 25;
    var h = 2166136261, i, x, y, out = '';
    var txt = String(semilla || 'mesa');
    for (i = 0; i < txt.length; i++) { h ^= txt.charCodeAt(i); h = Math.imul(h, 16777619); }
    function rnd() { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; return (h >>> 0) / 4294967296; }
    function enOjo(a, b) { return (a < 8 && b < 8) || (a >= tam - 8 && b < 8) || (a < 8 && b >= tam - 8); }
    for (y = 0; y < tam; y++) for (x = 0; x < tam; x++) if (!enOjo(x, y) && rnd() > 0.52) out += 'M' + x + ' ' + y + 'h1v1h-1z';
    function ojo(a, b) { return 'M' + a + ' ' + b + 'h7v7h-7zM' + (a + 1) + ' ' + (b + 1) + 'v5h5v-5zM' + (a + 2) + ' ' + (b + 2) + 'h3v3h-3z'; }
    out += ojo(0, 0) + ojo(tam - 7, 0) + ojo(0, tam - 7);
    return '<svg viewBox="0 0 ' + tam + ' ' + tam + '" shape-rendering="crispEdges" role="img" aria-label="Código QR de ejemplo"><path fill="currentColor" fill-rule="evenodd" d="' + out + '"/></svg>';
  }

  var api = { icono: icono, iconos: Object.keys(P), pintarIconos: pintarIconos, dinero: dinero, dineroDeCentavos: dineroDeCentavos,
    iniciales: iniciales, colorAvatar: colorAvatar, cuentaRegresiva: cuentaRegresiva, tema: tema, maquetaQR: maquetaQR };
  window.Mesa = window.Mesa || {};
  for (var k in api) window.Mesa[k] = api[k];
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { pintarIconos(); });
  else pintarIconos();
})();
