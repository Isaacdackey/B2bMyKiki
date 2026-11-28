/**
 * Générateur QR Code standard ISO/IEC 18004 (Byte mode, ECC Level L, Versions 1 à 4).
 * Produit une matrice booléenne lisible par jsQR et tout lecteur QR de smartphone.
 */
export function generateRealQrMatrix(text: string): boolean[][] {
  const payload = Array.from(new TextEncoder().encode(text || 'CMD-KIKI'));

  // Capacités ECC Level L (Byte mode) : [version, size, totalDataCodewords, eccCodewords, alignPos]
  const specs: Array<{ ver: number; size: number; dataCw: number; eccCw: number; align: number[] }> = [
    { ver: 1, size: 21, dataCw: 19, eccCw: 7, align: [] },
    { ver: 2, size: 25, dataCw: 34, eccCw: 10, align: [18] },
    { ver: 3, size: 29, dataCw: 55, eccCw: 15, align: [22] },
    { ver: 4, size: 33, dataCw: 80, eccCw: 20, align: [26] }
  ];

  const spec = specs.find(s => payload.length + 2 <= s.dataCw) || specs[specs.length - 1];
  const bytes = payload.slice(0, spec.dataCw - 2);

  // 1. Construction du flux binaire (Mode Byte = 0100 + longueur sur 8 bits + données + terminateur)
  const bits: number[] = [];
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i--) {
      bits.push((val >>> i) & 1);
    }
  };

  pushBits(0b0100, 4);
  pushBits(bytes.length, 8);
  for (const b of bytes) {
    pushBits(b, 8);
  }

  const maxDataBits = spec.dataCw * 8;
  const termLen = Math.min(4, maxDataBits - bits.length);
  pushBits(0, termLen);
  while (bits.length % 8 !== 0) {
    bits.push(0);
  }

  const dataCodewords: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    let b = 0;
    for (let j = 0; j < 8; j++) {
      b = (b << 1) | bits[i + j];
    }
    dataCodewords.push(b);
  }

  let padToggle = true;
  while (dataCodewords.length < spec.dataCw) {
    dataCodewords.push(padToggle ? 0xec : 0x11);
    padToggle = !padToggle;
  }

  // 2. Calcul Reed-Solomon ECC sur GF(256) (polynôme 0x11d)
  const eccCodewords = computeReedSolomon(dataCodewords, spec.eccCw);
  const allCodewords = [...dataCodewords, ...eccCodewords];

  // 3. Initialisation de la grille et des motifs fonctionnels
  const size = spec.size;
  const modules: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));
  const isFunction: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));

  const setFunctionModule = (r: number, c: number, dark: boolean) => {
    if (r >= 0 && r < size && c >= 0 && c < size) {
      modules[r][c] = dark;
      isFunction[r][c] = true;
    }
  };

  const drawFinder = (row: number, col: number) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const r = row + dr;
        const c = col + dc;
        if (r < 0 || r >= size || c < 0 || c >= size) continue;
        const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        const isBorder = dr === 0 || dr === 6 || dc === 0 || dc === 6;
        const isCenter = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
        setFunctionModule(r, c, inOuter && (isBorder || isCenter));
      }
    }
  };

  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  // Motifs de synchronisation (Timing patterns)
  for (let i = 8; i < size - 8; i++) {
    setFunctionModule(6, i, i % 2 === 0);
    setFunctionModule(i, 6, i % 2 === 0);
  }

  // Motif d'alignement (Versions 2..4)
  for (const pos of spec.align) {
    for (let dr = -2; dr <= 2; dr++) {
      for (let dc = -2; dc <= 2; dc++) {
        const dark = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
        setFunctionModule(pos + dr, pos + dc, dark);
      }
    }
  }

  // Module sombre fixe
  setFunctionModule(size - 8, 8, true);

  // Réservation des zones d'information de format
  for (let i = 0; i <= 8; i++) {
    if (i !== 6) {
      if (!isFunction[8][i]) isFunction[8][i] = true;
      if (!isFunction[i][8]) isFunction[i][8] = true;
    }
  }
  for (let i = 0; i < 8; i++) {
    if (!isFunction[8][size - 1 - i]) isFunction[8][size - 1 - i] = true;
    if (!isFunction[size - 1 - i][8]) isFunction[size - 1 - i][8] = true;
  }

  // 4. Placement des bits en zig-zag
  const allBits: number[] = [];
  for (const cw of allCodewords) {
    for (let i = 7; i >= 0; i--) {
      allBits.push((cw >>> i) & 1);
    }
  }

  let bitIdx = 0;
  let upward = true;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) {
      const r = upward ? size - 1 - vert : vert;
      for (let j = 0; j < 2; j++) {
        const c = right - j;
        if (!isFunction[r][c]) {
          const dark = bitIdx < allBits.length ? allBits[bitIdx] === 1 : false;
          bitIdx++;
          // Application du masque 0 : (r + c) % 2 === 0
          const masked = (r + c) % 2 === 0 ? !dark : dark;
          modules[r][c] = masked;
        }
      }
    }
    upward = !upward;
  }

  // 5. Écriture des bits de format pour ECC Level L (01) + Masque 0 (000) -> 0x77C4
  const formatBits = 0x77c4;
  const fBit = (i: number) => ((formatBits >>> i) & 1) === 1;

  // Autour du finder haut-gauche
  for (let i = 0; i <= 5; i++) modules[8][i] = fBit(i);
  modules[8][7] = fBit(6);
  modules[8][8] = fBit(7);
  modules[7][8] = fBit(8);
  for (let i = 9; i < 15; i++) modules[14 - i][8] = fBit(i);

  // Bas-gauche et haut-droite
  for (let i = 0; i < 8; i++) modules[8][size - 1 - i] = fBit(i);
  for (let i = 8; i < 15; i++) modules[size - 15 + i][8] = fBit(i);

  return modules;
}

function computeReedSolomon(data: number[], degree: number): number[] {
  const exp = new Uint8Array(512);
  const log = new Uint8Array(256);
  let x = 1;
  for (let i = 0; i < 255; i++) {
    exp[i] = x;
    log[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) {
    exp[i] = exp[i - 255];
  }
  const mul = (a: number, b: number) => (a === 0 || b === 0 ? 0 : exp[log[a] + log[b]]);

  let gen = [1];
  for (let i = 0; i < degree; i++) {
    const next = new Array(gen.length + 1).fill(0);
    const root = exp[i];
    for (let j = 0; j < gen.length; j++) {
      next[j] ^= gen[j];
      next[j + 1] ^= mul(gen[j], root);
    }
    gen = next;
  }

  const rem = new Array(degree).fill(0);
  for (const b of data) {
    const factor = b ^ rem[0];
    rem.shift();
    rem.push(0);
    for (let i = 0; i < degree; i++) {
      rem[i] ^= mul(gen[i + 1], factor);
    }
  }
  return rem;
}
