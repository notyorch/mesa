// Generador de códigos QR (modo byte, corrección de errores M, versiones 1 a 20).
// Hecho para Mesa durante el hackatón, sin librerías. Sigue ISO/IEC 18004; la estructura
// (relleno, bloques, Reed-Solomon, máscaras) se verificó decodificando sus salidas con OpenCV.
// shortcut: solo modo byte y nivel M; sube la tabla `BLOQUES_M` si hace falta pasar de ~666 bytes.

// Por versión (1 a 20): palabras de corrección por bloque y número de bloques, nivel M.
const ECC_POR_BLOQUE_M = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26];
const BLOQUES_M = [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16];
const VERSION_MAX = 20;

function modulosCrudos(v) {
  let r = (16 * v + 128) * v + 64;
  if (v >= 2) {
    const n = Math.floor(v / 7) + 2;
    r -= (25 * n - 10) * n - 55;
    if (v >= 7) r -= 36;
  }
  return r;
}
const palabrasDatos = (v) => Math.floor(modulosCrudos(v) / 8) - ECC_POR_BLOQUE_M[v] * BLOQUES_M[v];

function mulGF(x, y) {
  let z = 0;
  for (let i = 7; i >= 0; i--) {
    z = (z << 1) ^ ((z >>> 7) * 0x11d);
    z ^= ((y >>> i) & 1) * x;
  }
  return z;
}
function divisorRS(grado) {
  const r = new Array(grado).fill(0);
  r[grado - 1] = 1;
  let raiz = 1;
  for (let i = 0; i < grado; i++) {
    for (let j = 0; j < r.length; j++) {
      r[j] = mulGF(r[j], raiz);
      if (j + 1 < r.length) r[j] ^= r[j + 1];
    }
    raiz = mulGF(raiz, 2);
  }
  return r;
}
function restoRS(datos, divisor) {
  const r = divisor.map(() => 0);
  for (const b of datos) {
    const f = b ^ r.shift();
    r.push(0);
    divisor.forEach((c, i) => { r[i] ^= mulGF(c, f); });
  }
  return r;
}

const bit = (n, i) => ((n >>> i) & 1) !== 0;

/** Devuelve la matriz de módulos (true = negro) del texto, o lanza si no cabe. */
export function qrMatriz(texto) {
  const bytes = Array.from(new TextEncoder().encode(String(texto)));
  let version = 1;
  const bitsCuenta = (v) => (v < 10 ? 8 : 16);
  while (version <= VERSION_MAX && 4 + bitsCuenta(version) + bytes.length * 8 > palabrasDatos(version) * 8) version++;
  if (version > VERSION_MAX) throw new Error("El texto es demasiado largo para el QR.");

  // Datos: modo byte (0100), cuenta, bytes, terminador y relleno.
  const bits = [];
  const poner = (valor, n) => { for (let i = n - 1; i >= 0; i--) bits.push((valor >>> i) & 1); };
  poner(0b0100, 4);
  poner(bytes.length, bitsCuenta(version));
  bytes.forEach((b) => poner(b, 8));
  const capacidad = palabrasDatos(version) * 8;
  poner(0, Math.min(4, capacidad - bits.length));
  poner(0, (8 - (bits.length % 8)) % 8);
  for (let p = 0xec; bits.length < capacidad; p ^= 0xec ^ 0x11) poner(p, 8);
  const datos = [];
  for (let i = 0; i < bits.length; i += 8) datos.push(parseInt(bits.slice(i, i + 8).join(""), 2));

  // Bloques con Reed-Solomon e intercalado.
  const nBloques = BLOQUES_M[version], eccLen = ECC_POR_BLOQUE_M[version];
  const crudas = Math.floor(modulosCrudos(version) / 8);
  const nCortos = nBloques - (crudas % nBloques), largoCorto = Math.floor(crudas / nBloques);
  const divisor = divisorRS(eccLen);
  const bloques = [];
  for (let i = 0, k = 0; i < nBloques; i++) {
    const dat = datos.slice(k, k + largoCorto - eccLen + (i < nCortos ? 0 : 1));
    k += dat.length;
    const ecc = restoRS(dat, divisor);
    if (i < nCortos) dat.push(0);
    bloques.push(dat.concat(ecc));
  }
  const todas = [];
  for (let i = 0; i < bloques[0].length; i++) {
    bloques.forEach((b, j) => { if (i !== largoCorto - eccLen || j >= nCortos) todas.push(b[i]); });
  }

  // Matriz y patrones de función.
  const n = version * 4 + 17;
  const m = Array.from({ length: n }, () => new Array(n).fill(false));
  const fn = Array.from({ length: n }, () => new Array(n).fill(false));
  const poner2 = (x, y, v) => { m[y][x] = v; fn[y][x] = true; };
  for (let i = 0; i < n; i++) { poner2(6, i, i % 2 === 0); poner2(i, 6, i % 2 === 0); }
  const buscador = (cx, cy) => {
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const d = Math.max(Math.abs(dx), Math.abs(dy)), x = cx + dx, y = cy + dy;
      if (x >= 0 && x < n && y >= 0 && y < n) poner2(x, y, d !== 2 && d !== 4);
    }
  };
  buscador(3, 3); buscador(n - 4, 3); buscador(3, n - 4);
  if (version > 1) {
    const cuantas = Math.floor(version / 7) + 2;
    const paso = Math.ceil((version * 4 + 4) / (cuantas * 2 - 2)) * 2;
    const pos = [6];
    for (let p = n - 7; pos.length < cuantas; p -= paso) pos.splice(1, 0, p);
    pos.forEach((cy, i) => pos.forEach((cx, j) => {
      if ((i === 0 && j === 0) || (i === 0 && j === cuantas - 1) || (i === cuantas - 1 && j === 0)) return;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) poner2(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }));
  }
  const formato = (mascara) => {
    const d = mascara; // nivel M = 00
    let r = d;
    for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537);
    const b = ((d << 10) | r) ^ 0x5412;
    for (let i = 0; i <= 5; i++) poner2(8, i, bit(b, i));
    poner2(8, 7, bit(b, 6)); poner2(8, 8, bit(b, 7)); poner2(7, 8, bit(b, 8));
    for (let i = 9; i < 15; i++) poner2(14 - i, 8, bit(b, i));
    for (let i = 0; i < 8; i++) poner2(n - 1 - i, 8, bit(b, i));
    for (let i = 8; i < 15; i++) poner2(8, n - 15 + i, bit(b, i));
    poner2(8, n - 8, true);
  };
  formato(0); // reserva el sitio; se reescribe con la máscara elegida
  if (version >= 7) {
    let r = version;
    for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1f25);
    const b = (version << 12) | r;
    for (let i = 0; i < 18; i++) {
      const a = n - 11 + (i % 3), c = Math.floor(i / 3);
      poner2(a, c, bit(b, i)); poner2(c, a, bit(b, i));
    }
  }

  // Colocación en zigzag.
  let k = 0;
  for (let derecha = n - 1; derecha >= 1; derecha -= 2) {
    if (derecha === 6) derecha = 5;
    for (let v = 0; v < n; v++) for (let j = 0; j < 2; j++) {
      const x = derecha - j, sube = ((derecha + 1) & 2) === 0, y = sube ? n - 1 - v : v;
      if (!fn[y][x] && k < todas.length * 8) { m[y][x] = bit(todas[k >>> 3], 7 - (k & 7)); k++; }
    }
  }

  // Máscara: la de menor penalización.
  const invierte = [
    (x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, (x) => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
    (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
    (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
  ];
  const aplica = (mm) => { for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!fn[y][x] && invierte[mm](x, y)) m[y][x] = !m[y][x]; };
  const penalidad = () => {
    let p = 0, negros = 0;
    for (let a = 0; a < n; a++) for (const fila of [true, false]) {
      let corrida = 0, previo = null;
      for (let b = 0; b < n; b++) {
        const v = fila ? m[a][b] : m[b][a];
        if (v === previo) { corrida++; if (corrida === 5) p += 3; else if (corrida > 5) p++; } else { corrida = 1; previo = v; }
      }
    }
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      if (m[y][x]) negros++;
      if (x < n - 1 && y < n - 1 && m[y][x] === m[y][x + 1] && m[y][x] === m[y + 1][x] && m[y][x] === m[y + 1][x + 1]) p += 3;
    }
    return p + Math.floor(Math.abs(negros * 20 - n * n * 10) / (n * n)) * 10;
  };
  let mejor = 0, mejorP = Infinity;
  for (let mm = 0; mm < 8; mm++) {
    aplica(mm); formato(mm);
    const p = penalidad();
    if (p < mejorP) { mejor = mm; mejorP = p; }
    aplica(mm); // deshace
  }
  aplica(mejor); formato(mejor);
  return m;
}

/** Trazo SVG (`d` de un <path>) con un cuadrito por módulo negro. Sin datos del servidor dentro. */
export function qrTrazo(matriz) {
  let d = "";
  matriz.forEach((fila, y) => fila.forEach((v, x) => { if (v) d += `M${x} ${y}h1v1h-1z`; }));
  return d;
}
