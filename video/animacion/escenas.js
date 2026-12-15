// Escenas animadas del video de Mesa (#19). Cada escena es una función pura del tiempo local:
// update(t) deja todo en el estado que corresponde al segundo t, así se puede saltar y avanzar a voluntad.
import * as THREE from 'three';

// Duraciones del guion (docs/video/guion.md): 8 + 17 + 15 + 95 + 20 + 15 = 170 s = 2:50.
export const ESCENAS = [
  { n: 1, nombre: 'Gancho', dur: 8, tipo: 'animacion' },
  { n: 2, nombre: 'Problema', dur: 17, tipo: 'animacion' },
  { n: 3, nombre: 'Solución', dur: 15, tipo: 'animacion' },
  { n: 4, nombre: 'Demo real (se graba aparte)', dur: 95, tipo: 'real' },
  { n: 5, nombre: 'Por qué importa', dur: 20, tipo: 'animacion' },
  { n: 6, nombre: 'Cierre', dur: 15, tipo: 'animacion' },
];
export const DURACION_TOTAL = ESCENAS.reduce((s, e) => s + e.dur, 0);

// Dirección que se muestra en el cierre. Confirmar antes de grabar (guion, escena 6).
export const URL_DEMO = 'mesa.ichkin.com';

const W = 1920, H = 1080;
const css = getComputedStyle(document.documentElement);
const tok = (n, f) => (css.getPropertyValue(n).trim() || f);
const C = {
  tinta: tok('--tinta', '#1c1233'), tintaSuave: tok('--tinta-suave', '#564c6e'),
  uva: tok('--primario', '#6a2bd8'), uvaSuave: tok('--primario-suave', '#ebdfff'),
  rosa: tok('--rosa', '#ff4f96'), mango: tok('--mango', '#ffc233'),
  alberca: tok('--alberca', '#3d7bff'), limon: tok('--limon', '#22d883'),
  fondo: tok('--fondo', '#f6f1ff'), blanco: tok('--superficie', '#ffffff'),
  hundida: tok('--superficie-hundida', '#ece4fa'), linea: tok('--linea', '#ddd3ee'),
  av: [1, 2, 3, 4, 5].map((i) => tok('--avatar-' + i, ['#ff8dba', '#ffc233', '#8eb1ff', '#4fe39e', '#c4a6ff'][i - 1])),
};
const col = (h) => new THREE.Color(h);
const mezcla = (a, b, k) => '#' + col(a).lerp(col(b), k).getHexString();
const money = (n) => '$' + n.toFixed(2);

// ---- Easing y utilidades de tiempo ----
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const prog = (t, ini, d) => clamp((t - ini) / d);
let reducido = false;
export const setReducido = (v) => { reducido = v; };
const salida = (x) => 1 - Math.pow(1 - x, 3);
const rebote = (x) => { // equivale a --curva-rebote; sin rebote si hay movimiento reducido
  if (reducido) return salida(x);
  const c1 = 1.70158, c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
};
const entrada = (x) => x * x * x;
const lerp = (a, b, k) => a + (b - a) * k;

// ---- Formas: contorno oscuro, sombra dura desplazada, sin degradados ----
function formaRedondeada(w, h, r) {
  const s = new THREE.Shape(), x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.absarc(x + w - r, y + r, r, -Math.PI / 2, 0);
  s.lineTo(x + w, y + h - r); s.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2);
  s.lineTo(x + r, y + h); s.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI);
  s.lineTo(x, y + r); s.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5);
  return new THREE.ShapeGeometry(s, 10);
}
const basic = (c) => new THREE.MeshBasicMaterial({ color: col(c) });

// kind: 'rect' | 'circ'. Devuelve un Group con .relleno (material) para recolorear.
function forma(kind, w, h, r, fill, { sombra = 8, borde = 5 } = {}) {
  const g = new THREE.Group();
  const geo = (extra) => kind === 'circ' ? new THREE.CircleGeometry((w + extra) / 2, 56) : formaRedondeada(w + extra, h + extra, r + extra / 2);
  if (sombra) { const s = new THREE.Mesh(geo(borde * 2), basic(C.tinta)); s.position.set(sombra, -sombra, -0.2); g.add(s); }
  const o = new THREE.Mesh(geo(borde * 2), basic(C.tinta)); o.position.z = -0.1; g.add(o);
  const f = new THREE.Mesh(geo(0), basic(fill)); g.add(f);
  g.relleno = f.material;
  return g;
}
const rect = (w, h, c, r = 0) => new THREE.Mesh(r ? formaRedondeada(w, h, r) : new THREE.PlaneGeometry(w, h), basic(c));

// ---- Etiquetas HTML sobre el lienzo (texto en HTML/CSS, no tipografía 3D) ----
export function crearContexto(capa) {
  const etiquetas = [];
  const T = (html, { tam = 40, peso = 800, color = C.tinta, display = true, cls = '', ancho } = {}) => {
    const el = document.createElement('div');
    el.className = 'et ' + cls;
    el.innerHTML = html;
    el.style.fontSize = tam + 'px';
    el.style.fontWeight = peso;
    el.style.color = color;
    el.style.fontFamily = display ? 'var(--font-display)' : 'var(--font-ui)';
    if (ancho) el.style.width = ancho + 'px';
    capa.appendChild(el); etiquetas.push(el);
    return el;
  };
  const poner = (el, x, y, esc = 1, rot = 0, op = 1) => {
    const ok = esc > 0.001 && op > 0.001;
    el.style.display = ok ? '' : 'none';
    if (!ok) return;
    el.style.transform = `translate(${W / 2 + x}px,${H / 2 - y}px) translate(-50%,-50%) rotate(${-rot}rad) scale(${esc})`;
    el.style.opacity = op;
  };
  const pegar = (obj, el, dx = 0, dy = 0, op = 1) =>
    poner(el, obj.position.x + dx, obj.position.y + dy, obj.visible ? obj.scale.x : 0, obj.rotation.z, op);
  const limpiar = () => { etiquetas.splice(0).forEach((e) => e.remove()); };
  return { T, poner, pegar, limpiar };
}

// Aparece con rebote: devuelve escala 0..1 según progreso desde ini.
const aparece = (t, ini, d = 0.6) => { const p = prog(t, ini, d); return p <= 0 ? 0 : rebote(p); };
const pop = (obj, e) => { obj.visible = e > 0.001; obj.scale.setScalar(Math.max(e, 0.0001)); };

function avatar(color, d = 110) {
  const g = forma('circ', d, d, 0, color, { sombra: 5, borde: 4 });
  const ojo = (x) => { const e = new THREE.Mesh(new THREE.CircleGeometry(d * 0.06, 16), basic(C.tinta)); e.position.set(x, d * 0.08, 0.1); g.add(e); };
  ojo(-d * 0.18); ojo(d * 0.18);
  const b = new THREE.Mesh(new THREE.TorusGeometry(d * 0.2, d * 0.03, 8, 24, Math.PI), basic(C.tinta));
  b.rotation.z = Math.PI; b.position.set(0, -d * 0.02, 0.1); g.add(b);
  return g;
}

function palomita(tam = 60) { // insignia limón con palomita: solo cuando alguien paga
  const g = forma('circ', tam, tam, 0, C.limon, { sombra: 4, borde: 4 });
  const trazo = (w, x, y, rot) => { const m = rect(w, tam * 0.14, C.tinta, tam * 0.07); m.position.set(x, y, 0.1); m.rotation.z = rot; g.add(m); };
  trazo(tam * 0.3, -tam * 0.12, -tam * 0.04, -Math.PI / 4);
  trazo(tam * 0.55, tam * 0.1, tam * 0.04, Math.PI / 4);
  return g;
}

// =============== Escena 1. Gancho (8 s) ===============
function escena1(S, cx) {
  const g = new THREE.Group(); S.add(g);
  const colores = [C.uva, C.rosa, C.alberca, C.blanco, C.av[4]];
  const tarjetas = colores.map((c, i) => {
    const t = forma('rect', 300, 190, 26, c);
    const banda = rect(300, 40, C.tinta); banda.position.set(0, 40, 0.1); t.add(banda);
    const chip = rect(54, 40, C.mango, 8); chip.position.set(-90, -35, 0.1); t.add(chip);
    t.position.z = i * 0.5; g.add(t);
    const a = (i / 5) * Math.PI * 2 + 0.6;
    t.userData = { ini: [Math.cos(a) * 1500, Math.sin(a) * 900], fin: [(i - 2) * 85, -230 + (i % 2) * 36 - 10], rot: (i - 2) * 0.22 };
    return t;
  });
  const lineas = [['La cuenta.', 2.0], ['Cinco tarjetas.', 3.1], ['Un lío.', 4.2]].map(([txt], i) => cx.T(txt, { tam: 128 }));
  return {
    fondo: C.mango,
    update(t) {
      tarjetas.forEach((c, i) => {
        const p = salida(prog(t, 0.15 + i * 0.28, 1.1)), u = c.userData;
        c.position.x = lerp(u.ini[0], u.fin[0], p); c.position.y = lerp(u.ini[1], u.fin[1], p);
        const vibra = reducido ? 0 : Math.sin(t * 7 + i * 1.7) * 0.025 * prog(t, 2, 0.5);
        c.rotation.z = lerp(i * 3, u.rot, p) + vibra;
      });
      [2.0, 3.1, 4.2].forEach((ini, i) => {
        const e = aparece(t, ini, 0.55);
        cx.poner(lineas[i], 0, 400 - i * 150, e, i === 2 ? -0.03 : 0, e > 0 ? 1 : 0);
      });
    },
  };
}

// =============== Escena 2. Problema (17 s) ===============
function escena2(S, cx) {
  const g = new THREE.Group(); S.add(g);
  const gris = mezcla(C.tintaSuave, C.hundida, 0.35), mesa = mezcla(C.tintaSuave, C.hundida, 0.62);
  const centro = [-390, 0];
  const mesaObj = forma('circ', 640, 640, 0, mesa, { sombra: 10 }); mesaObj.position.set(centro[0], centro[1], 0); g.add(mesaObj);
  const grises = [gris, mezcla(C.tintaSuave, C.uva, 0.3), C.hundida, mezcla(C.tintaSuave, C.linea, 0.5), mezcla(C.uva, C.linea, 0.5)];
  const pos = grises.map((c, i) => {
    const a = Math.PI / 2 + (i / 5) * Math.PI * 2, p = [centro[0] + Math.cos(a) * 395, Math.sin(a) * 395];
    const av = avatar(c, 118); av.position.set(p[0], p[1], 1); g.add(av); return p;
  });
  const tarjeta = forma('rect', 130, 82, 14, C.uva, { sombra: 5, borde: 4 });
  const bandaT = rect(130, 16, C.tinta); bandaT.position.set(0, 16, 0.1); tarjeta.add(bandaT); tarjeta.position.z = 3; g.add(tarjeta);
  const ruta = [0, 1, 2, 1, 3, 4, 3, 2, 0, 4, 1, 3, 0];
  // Papelito con la cuenta
  const papel = forma('rect', 400, 500, 14, C.blanco); papel.position.set(540, -60, 0); g.add(papel);
  const filas = [['Tacos', '$120.00'], ['Hamburguesa', '$150.00'], ['Ensalada', '$110.00'], ['Nachos', '$90.00'], ['Postre', '$60.00']];
  const filasEl = filas.map(([a, b]) => cx.T(`<span>${a}</span><span>${b}</span>`, { tam: 26, peso: 600, display: false, cls: 'fila', ancho: 340 }));
  const totalEl = cx.T('<span>Total</span><span>$530.00</span>', { tam: 32, peso: 800, cls: 'fila', ancho: 340 });
  const tachon = rect(340, 8, C.rosa, 4); tachon.position.set(540, -232, 5); tachon.rotation.z = 0.04; g.add(tachon);
  const dudaEl = cx.T('¿÷ cuánto?', { tam: 44, color: C.rosa });
  // Reloj
  const reloj = forma('circ', 150, 150, 0, C.blanco, { sombra: 6 }); reloj.position.set(700, -420, 0); g.add(reloj);
  const manecilla = rect(8, 56, C.tinta, 4); manecilla.geometry.translate(0, 28, 0); manecilla.position.set(700, -420, 2); g.add(manecilla);
  const pt = new THREE.Mesh(new THREE.CircleGeometry(9, 16), basic(C.tinta)); pt.position.set(700, -420, 3); g.add(pt);
  const frases = [[1.0, 'Uno adelanta.'], [4.6, '“Luego te pago.”'], [8.2, 'Las entradas se reparten a ojo.'], [11.8, 'El mesero tarda en cobrar.'], [14.6, 'Y la mesa, en irse.']];
  const capEl = frases.map(([, s]) => cx.T(s, { tam: 54, color: C.blanco, ancho: 760, cls: 'cap' }));
  return {
    fondo: mezcla(C.tintaSuave, C.tinta, 0.45),
    update(t) {
      const seg = 1.45, k = t / seg, i = Math.floor(k) % (ruta.length - 1), f = salida(k - Math.floor(k));
      const a = pos[ruta[i]], b = pos[ruta[i + 1]];
      const lift = Math.sin(f * Math.PI) * 0.3;
      tarjeta.position.x = lerp(a[0], b[0], f) + (centro[0] - lerp(a[0], b[0], f)) * lift;
      tarjeta.position.y = lerp(a[1], b[1], f) + (centro[1] - lerp(a[1], b[1], f)) * lift;
      tarjeta.rotation.z = Math.sin(k * 2) * 0.3;
      const ep = aparece(t, 0.4, 0.6); pop(papel, ep);
      papel.rotation.z = reducido ? 0 : Math.sin(t * 1.3) * 0.02;
      filasEl.forEach((e, j) => cx.poner(e, 540, 120 - j * 62, ep, papel.rotation.z, ep));
      cx.poner(totalEl, 540, -230, ep, papel.rotation.z, ep);
      const tp = prog(t, 6.0, 0.5); tachon.visible = tp > 0; tachon.scale.x = Math.max(tp, 0.001);
      cx.poner(dudaEl, 420, -350, aparece(t, 6.6, 0.5), -0.05, 1);
      manecilla.rotation.z = -t * (Math.PI / 2.2);
      pop(reloj, aparece(t, 9.5, 0.6)); manecilla.visible = pt.visible = t > 9.5;
      frases.forEach(([ini], j) => {
        const fin = frases[j + 1] ? frases[j + 1][0] : 99;
        const vis = t >= ini && t < fin ? aparece(t, ini, 0.5) : 0;
        cx.poner(capEl[j], 540, 330, vis, 0, vis > 0 ? clamp((fin - t) / 0.3) : 0);
      });
    },
  };
}

// =============== Escena 3. Solución (15 s) ===============
function escena3(S, cx) {
  const g = new THREE.Group(); S.add(g);
  const titulo = cx.T('Mesa', { tam: 190, color: C.uva });
  const lema = cx.T('Una cuenta, y <mark>cada quien paga lo suyo</mark>.', { tam: 70 });
  const pasos = [['Escanea el QR', C.blanco], ['Toca lo tuyo', C.blanco], ['Paga con CoDi', C.blanco]];
  const xs = [-580, 0, 580], YT = -190;
  const avs = xs.map((x, i) => { const a = avatar(C.av[i * 2 % 5], 150); a.position.set(x, YT, 0); g.add(a); return a; });
  const tiles = pasos.map(([txt, c], i) => {
    const t = forma('rect', 500, 330, 30, c); t.position.set(xs[i], YT, 1); g.add(t);
    const n = forma('circ', 76, 76, 0, C.uva, { sombra: 4, borde: 4 }); n.position.set(-190, 110, 1); t.add(n);
    const icono = new THREE.Group(); icono.position.set(0, 25, 1); t.add(icono);
    if (i === 0) { // QR dibujado con cuadros
      const m = [[1,1,1,0,1],[1,0,1,1,0],[1,1,1,0,1],[0,1,0,1,1],[1,0,1,1,1]];
      m.forEach((fila, y) => fila.forEach((v, x) => { if (v) { const q = rect(26, 26, C.tinta, 3); q.position.set((x - 2) * 30, (2 - y) * 30, 0); icono.add(q); } }));
    } else if (i === 1) { // platillo con dedo
      const pl = forma('circ', 130, 130, 0, C.mango, { sombra: 5, borde: 4 }); icono.add(pl);
      const dedo = forma('rect', 36, 80, 18, C.rosa, { sombra: 3, borde: 3 }); dedo.position.set(48, -48, 2); dedo.rotation.z = 0.5; icono.add(dedo);
    } else { // moneda
      const mo = forma('circ', 130, 130, 0, C.mango, { sombra: 5, borde: 4 }); icono.add(mo);
      const aro = new THREE.Mesh(new THREE.TorusGeometry(40, 5, 8, 40), basic(C.tinta)); aro.position.z = 0.2; icono.add(aro);
    }
    return t;
  });
  const num = pasos.map((_, i) => cx.T(String(i + 1), { tam: 46, color: C.blanco }));
  const txt = pasos.map(([s]) => cx.T(s, { tam: 52, ancho: 460 }));
  const pie = cx.T('Sin instalar nada. Sin crear cuenta.', { tam: 44, display: false, peso: 700, color: C.tintaSuave });
  const ini = [5.4, 8.2, 11.0];
  return {
    fondo: C.fondo,
    update(t) {
      const e = aparece(t, 0.3, 0.8);
      cx.poner(titulo, 0, 400, e, 0, e > 0 ? 1 : 0);
      const e2 = aparece(t, 1.6, 0.7);
      cx.poner(lema, 0, 250, e2, 0, e2 > 0 ? 1 : 0);
      avs.forEach((a, i) => {
        const e3 = aparece(t, 3.0 + i * 0.25, 0.6) * (1 - salida(prog(t, ini[i] - 0.1, 0.25)));
        pop(a, e3);
        a.position.y = YT + (reducido ? 0 : Math.sin(t * 2.4 + i) * 12);
      });
      tiles.forEach((tl, i) => {
        const e4 = aparece(t, ini[i], 0.7); pop(tl, e4);
        cx.poner(num[i], xs[i] - 190 * e4, YT + 110 * e4, e4, 0, e4 > 0 ? 1 : 0);
        cx.poner(txt[i], xs[i], YT - 100 * e4, e4, 0, e4 > 0 ? 1 : 0);
      });
      const e5 = aparece(t, 12.6, 0.5);
      cx.poner(pie, 0, -440, e5, 0, e5 > 0 ? 1 : 0);
    },
  };
}

// =============== Escena 4. Demo real: solo un cuadro negro (95 s) ===============
function escena4(S, cx, { mostrarRotulo }) {
  const r = cx.T('ESCENA 4 · DEMO REAL · 95 s<br><span style="font-size:36px;font-weight:600">Insertar aquí la grabación del flujo real (guion 4.1 a 4.6)</span>',
    { tam: 56, color: '#ffffff', display: false, cls: 'rotulo' });
  const c = cx.T('', { tam: 90, color: '#ffffff', cls: 'rotulo' });
  return {
    fondo: '#000000',
    update(t) {
      cx.poner(r, 0, 60, mostrarRotulo ? 1 : 0, 0, 1);
      const rest = Math.max(0, 95 - t), m = Math.floor(rest / 60), s = Math.floor(rest % 60);
      c.textContent = `${m}:${String(s).padStart(2, '0')}`;
      cx.poner(c, 0, -120, mostrarRotulo ? 1 : 0, 0, 1);
    },
  };
}

// =============== Escena 5. Por qué importa (20 s) ===============
// Montos de AGENTS.md §3.4 (caso de prueba): Ana $185.00 (+$18.50 = $203.50), Beto $215.00 ($236.50), Carla $130.00 ($143.00).
function escena5(S, cx) {
  const g = new THREE.Group(); S.add(g);
  const fase1 = new THREE.Group(); g.add(fase1);
  const platos = [['Tacos', 120, ['Ana']], ['Hamburguesa', 150, ['Beto']], ['Ensalada', 110, ['Carla']], ['Nachos', 90, ['Ana', 'Beto']], ['Postre', 60, ['Ana', 'Beto', 'Carla']]];
  const nombres = ['Ana', 'Beto', 'Carla'], AX = [-520, 0, 520], AY = -300;
  const slots = [-720, -360, 0, 360, 720], YD = 330;
  const dueno = nombres.map(() => []);
  const piezas = [];
  platos.forEach(([nom, monto, owners], d) => owners.forEach((o, k) => {
    const oi = nombres.indexOf(o), idx = dueno[oi].length; dueno[oi].push(1);
    const color = owners.length === 1 ? C.blanco : (owners.length === 2 ? C.uvaSuave : C.hundida);
    const t = forma('rect', 250, 86, 22, color, { sombra: 6, borde: 4 }); fase1.add(t);
    piezas.push({ t, d, k, n: owners.length, nom, monto: monto / owners.length, total: monto, oi, idx,
      el: cx.T('', { tam: 28, peso: 800, ancho: 240, cls: 'pieza' }) });
  }));
  const AVC = [C.av[0], C.av[2], C.av[4]];
  const avs = nombres.map((n, i) => { const a = avatar(AVC[i], 120); a.position.set(AX[i], AY, 0); fase1.add(a); return a; });
  const nomEl = nombres.map((n) => cx.T(n, { tam: 40 }));
  const consumo = [185, 215, 130].map((v) => cx.T('Consumo ' + money(v), { tam: 30, display: false, peso: 700 }));
  const conProp = [185, 215, 130].map((v) => cx.T('Con propina: <b>' + money(v * 1.1) + '</b>', { tam: 30, display: false, peso: 700 }));
  const titulo = cx.T('Dividir por platillo ya existe.', { tam: 66 });
  const nota = cx.T('Ejemplo: mesa de tres, cuenta de $530.00', { tam: 28, display: false, peso: 700, color: C.tintaSuave });
  // fase 2
  const razones = ['Un cobro CoDi por comensal.', 'Sin app, sin cuenta, sin integrar tu caja.', 'Una sola cuenta para el mesero.'];
  const ini2 = [10.6, 13.8, 17.0], ys = [250, 0, -250];
  const losas = razones.map((r, i) => {
    const t = forma('rect', 1500, 190, 36, i === 1 ? C.uva : C.blanco, { sombra: 10 }); t.position.set(0, ys[i], 0); g.add(t);
    const n = forma('circ', 110, 110, 0, i === 1 ? C.mango : C.uva, { sombra: 5, borde: 4 }); n.position.set(-640, 0, 1); t.add(n);
    return t;
  });
  const numEl = razones.map((_, i) => cx.T(String(i + 1), { tam: 66, color: i === 1 ? C.tinta : C.blanco }));
  const rzEl = razones.map((r, i) => cx.T(r, { tam: 54, color: i === 1 ? C.blanco : C.tinta, ancho: 1200 }));
  return {
    fondo: C.mango,
    update(t) {
      const sale = 1 - salida(prog(t, 9.4, 0.8));
      fase1.visible = sale > 0.001; fase1.scale.setScalar(Math.max(sale, 0.0001));
      const dentro = sale > 0.001 ? 1 : 0;
      const eT = aparece(t, 0.2, 0.7) * sale;
      cx.poner(titulo, 0, 440, eT, 0, dentro);
      cx.poner(nota, 0, 380, aparece(t, 0.8, 0.5) * sale, 0, dentro);
      avs.forEach((a, i) => {
        pop(a, aparece(t, 0.6 + i * 0.15, 0.6)); cx.poner(nomEl[i], AX[i] * sale, (AY - 90) * sale, a.visible ? a.scale.x * sale : 0, 0, dentro);
        const e = aparece(t, 5.6 + i * 0.2, 0.5) * sale, e2 = aparece(t, 7.6 + i * 0.2, 0.5) * sale;
        cx.poner(consumo[i], AX[i] * sale, (AY - 135) * sale, e, 0, dentro);
        cx.poner(conProp[i], AX[i] * sale, (AY - 175) * sale, e2, 0, dentro);
      });
      piezas.forEach((p) => {
        const sx = slots[p.d], sy = YD;
        const entra = aparece(t, 0.9 + p.d * 0.22, 0.6);
        const tx = AX[p.oi], ty = -160 + p.idx * 100;
        const vuela = salida(prog(t, 3.0 + p.oi * 0.35 + p.idx * 0.15, 0.9));
        const rep = t >= 2.6; // a partir de aquí los platos compartidos se parten
        const visible = p.k === 0 || rep;
        p.t.visible = visible && entra > 0.001 && sale > 0.001;
        p.t.scale.setScalar(Math.max(entra, 0.0001));
        const off = rep && p.n > 1 ? salida(prog(t, 2.6, 0.4)) * (p.k - (p.n - 1) / 2) * 30 : 0;
        p.t.position.set(lerp(sx + off, tx, vuela), lerp(sy, ty, vuela), 1 + p.idx * 0.1 + p.k * 0.01);
        p.t.rotation.z = reducido ? 0 : Math.sin(vuela * Math.PI) * 0.08 * (p.oi - 1);
        const m = rep ? p.monto : p.total;
        const frac = p.n === 1 ? '' : ` ${['', '', '½', '⅓'][p.n]}`;
        p.el.innerHTML = `${p.nom}${rep ? frac : ''}<br><span style="font-weight:600">${money(m)}</span>`;
        cx.poner(p.el, p.t.position.x * sale, p.t.position.y * sale, p.t.visible ? p.t.scale.x * sale : 0, p.t.rotation.z, 1);
      });
      losas.forEach((l, i) => {
        const e = aparece(t, ini2[i], 0.7); pop(l, e);
        cx.poner(numEl[i], -640 * e, ys[i], e, 0, e > 0 ? 1 : 0);
        cx.poner(rzEl[i], 80, ys[i], e, 0, e > 0 ? 1 : 0);
      });
    },
  };
}

// =============== Escena 6. Cierre (15 s) ===============
function escena6(S, cx) {
  const g = new THREE.Group(); S.add(g);
  const mesaG = new THREE.Group(); g.add(mesaG);
  const mesa = forma('circ', 560, 560, 0, C.blanco, { sombra: 10 }); mesa.position.set(0, 60, 0); mesaG.add(mesa);
  const cuenta = forma('rect', 190, 120, 16, C.uvaSuave, { sombra: 5, borde: 4 }); cuenta.position.set(0, 60, 1); mesaG.add(cuenta);
  const cuentaEl = cx.T('Una cuenta<br>$583.00', { tam: 28, ancho: 180 });
  const nombres = ['Ana', 'Beto', 'Carla'], pagos = [203.5, 236.5, 143], total = 583;
  const instantes = [3.0, 5.0, 7.0];
  const pos = [[-420, 220], [0, 420], [420, 220]].map(([x, y]) => [x * 0.95, y - 90]);
  const avs = nombres.map((n, i) => { const a = avatar([C.av[0], C.av[2], C.av[4]][i], 130); a.position.set(pos[i][0], pos[i][1], 1); mesaG.add(a); return a; });
  const checks = nombres.map((n, i) => { const p = palomita(64); p.position.set(pos[i][0] + 52, pos[i][1] - 50, 3); mesaG.add(p); return p; });
  const nomEl = nombres.map((n) => cx.T(n, { tam: 40 }));
  const pagoEl = pagos.map((v) => cx.T('+ ' + money(v), { tam: 40, color: C.tinta }));
  // Barra de progreso
  const BW = 1300, BY = -400;
  const pista = forma('rect', BW, 56, 28, C.blanco, { sombra: 6 }); pista.position.set(0, BY, 0); mesaG.add(pista);
  const lleno = rect(BW, 56, C.limon, 28); lleno.position.set(0, BY, 1); mesaG.add(lleno);
  const falta = cx.T('', { tam: 52 });
  const chip = forma('rect', 640, 100, 50, C.limon, { sombra: 6 }); chip.position.set(0, -265, 4); mesaG.add(chip);
  const chipEl = cx.T('Cubierta al 100%', { tam: 54 });
  // Cierre con marca
  const marca = cx.T('Mesa', { tam: 260, color: C.uva });
  const lema = cx.T('Una cuenta, y <mark style="background:#fff">cada quien paga lo suyo</mark>.', { tam: 70 });
  const url = cx.T(URL_DEMO, { tam: 64, color: C.blanco });
  const pildora = forma('rect', 760, 120, 60, C.uva, { sombra: 8 }); pildora.position.set(0, -250, 0); g.add(pildora);
  return {
    fondo: C.mango,
    update(t) {
      const sale = 1 - salida(prog(t, 9.6, 0.7)), en = sale > 0.001;
      mesaG.visible = en; mesaG.scale.setScalar(Math.max(sale, 0.0001));
      const eM = aparece(t, 0.2, 0.7); pop(mesa, eM); pop(cuenta, aparece(t, 0.5, 0.6));
      cx.poner(cuentaEl, 0, 60 * sale, aparece(t, 0.8, 0.5) * sale, 0, en ? 1 : 0);
      let pagado = 0;
      avs.forEach((a, i) => {
        pop(a, aparece(t, 0.7 + i * 0.2, 0.6));
        const ya = t >= instantes[i]; if (ya) pagado += pagos[i];
        pop(checks[i], aparece(t, instantes[i], 0.5));
        cx.poner(nomEl[i], pos[i][0] * sale, (pos[i][1] + 100) * sale, a.visible ? sale : 0, 0, en ? 1 : 0);
        const fl = prog(t, instantes[i] + 0.2, 1.4);
        cx.poner(pagoEl[i], pos[i][0] * sale, (pos[i][1] - 150 + fl * 40) * sale, fl > 0 && fl < 1 ? sale : 0, 0, fl < 0.7 ? 1 : 1 - (fl - 0.7) / 0.3);
      });
      // la barra avanza en el instante de cada pago
      let barra = 0; avs.forEach((a, i) => { barra += pagos[i] * salida(prog(t, instantes[i], 0.7)); });
      const frac = barra / total;
      pista.visible = true; lleno.scale.x = Math.max(frac, 0.0001);
      lleno.position.x = -BW / 2 + (BW * Math.max(frac, 0.0001)) / 2; lleno.visible = frac > 0.002;
      const resto = Math.max(0, total - barra);
      falta.innerHTML = frac >= 0.9999 ? 'Falta $0.00' : `Falta ${money(resto)}`;
      cx.poner(falta, 0, (BY + 80) * sale, (t >= 8.0 ? 0 : aparece(t, 1.8, 0.5) * sale), 0, en ? 1 : 0);
      const ec = aparece(t, 8.0, 0.6); pop(chip, ec);
      cx.poner(chipEl, 0, -265 * sale, ec * sale, 0, en ? 1 : 0);
      // marca y dirección
      const eMarca = aparece(t, 10.2, 0.8);
      cx.poner(marca, 0, 250, eMarca, 0, eMarca > 0 ? 1 : 0);
      cx.poner(lema, 0, 60, aparece(t, 11.0, 0.7), 0, t > 11 ? 1 : 0);
      const eu = aparece(t, 12.2, 0.7); pop(pildora, eu);
      cx.poner(url, 0, -250, eu, 0, eu > 0 ? 1 : 0);
    },
  };
}

const FABRICAS = [escena1, escena2, escena3, escena4, escena5, escena6];

export function crearMotor({ lienzo, capa, mostrarRotulo = false }) {
  const renderer = new THREE.WebGLRenderer({ canvas: lienzo, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1); renderer.setSize(W, H, false);
  const cam = new THREE.OrthographicCamera(-W / 2, W / 2, H / 2, -H / 2, -50, 50);
  const cx = crearContexto(capa);
  let escena = null, actual = -1, scene = null;
  function cargar(i) {
    if (i === actual) return;
    if (scene) scene.traverse((o) => { o.geometry?.dispose(); o.material?.dispose?.(); });
    cx.limpiar();
    scene = new THREE.Scene();
    escena = FABRICAS[i](scene, cx, { mostrarRotulo });
    scene.background = col(escena.fondo);
    actual = i;
  }
  return {
    ESCENAS,
    dibujar(i, t) {
      cargar(i);
      escena.update(clamp(t, 0, ESCENAS[i].dur));
      renderer.render(scene, cam);
    },
  };
}
