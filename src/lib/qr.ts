// Pure TypeScript ISO/IEC 18004 QR Code Generator (Byte mode, Error Correction Level M, Versions 1-10)
// Zero external dependencies — safe for offline rendering, thermal printers, and private invoice URLs.

interface VersionSpec {
  version: number;
  ecPerBlock: number;
  g1Blocks: number;
  g1Data: number;
  g2Blocks: number;
  g2Data: number;
  align: number[];
  remainder: number;
}

const VERSION_SPECS: VersionSpec[] = [
  { version: 1, ecPerBlock: 10, g1Blocks: 1, g1Data: 16, g2Blocks: 0, g2Data: 0, align: [], remainder: 0 },
  { version: 2, ecPerBlock: 16, g1Blocks: 1, g1Data: 28, g2Blocks: 0, g2Data: 0, align: [6, 18], remainder: 7 },
  { version: 3, ecPerBlock: 26, g1Blocks: 1, g1Data: 44, g2Blocks: 0, g2Data: 0, align: [6, 22], remainder: 7 },
  { version: 4, ecPerBlock: 18, g1Blocks: 2, g1Data: 32, g2Blocks: 0, g2Data: 0, align: [6, 26], remainder: 7 },
  { version: 5, ecPerBlock: 24, g1Blocks: 2, g1Data: 43, g2Blocks: 0, g2Data: 0, align: [6, 30], remainder: 7 },
  { version: 6, ecPerBlock: 16, g1Blocks: 4, g1Data: 27, g2Blocks: 0, g2Data: 0, align: [6, 34], remainder: 7 },
  { version: 7, ecPerBlock: 18, g1Blocks: 4, g1Data: 31, g2Blocks: 0, g2Data: 0, align: [6, 22, 38], remainder: 0 },
  { version: 8, ecPerBlock: 22, g1Blocks: 2, g1Data: 38, g2Blocks: 2, g2Data: 39, align: [6, 24, 42], remainder: 0 },
  { version: 9, ecPerBlock: 22, g1Blocks: 3, g1Data: 36, g2Blocks: 2, g2Data: 37, align: [6, 26, 46], remainder: 0 },
  { version: 10, ecPerBlock: 26, g1Blocks: 4, g1Data: 43, g2Blocks: 1, g2Data: 44, align: [6, 28, 50], remainder: 0 },
];

// GF(256) with primitive polynomial x^8 + x^4 + x^3 + x^2 + 1 (0x11d)
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i += 1) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i += 1) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(degree: number): Uint8Array {
  let poly = new Uint8Array([1]);
  for (let i = 0; i < degree; i += 1) {
    const next = new Uint8Array(poly.length + 1);
    const factor = GF_EXP[i];
    for (let j = 0; j < poly.length; j += 1) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function rsComputeEcc(data: Uint8Array, ecCount: number): Uint8Array {
  const gen = rsGeneratorPoly(ecCount);
  const res = new Uint8Array(ecCount);
  for (let i = 0; i < data.length; i += 1) {
    const factor = data[i] ^ res[0];
    res.copyWithin(0, 1);
    res[ecCount - 1] = 0;
    if (factor !== 0) {
      for (let j = 0; j < ecCount; j += 1) {
        res[j] ^= gfMul(gen[j + 1], factor);
      }
    }
  }
  return res;
}

function bchFormatInfo(ecLevelBits: number, mask: number): number {
  const data = (ecLevelBits << 3) | mask;
  let d = data << 10;
  const poly = 0x537;
  for (let i = 4; i >= 0; i -= 1) {
    if ((d >> (i + 10)) & 1) {
      d ^= poly << i;
    }
  }
  return ((data << 10) | d) ^ 0x5412;
}

function bchVersionInfo(version: number): number {
  let d = version << 12;
  const poly = 0x1f25;
  for (let i = 5; i >= 0; i -= 1) {
    if ((d >> (i + 12)) & 1) {
      d ^= poly << i;
    }
  }
  return (version << 12) | d;
}

function pickVersion(byteLength: number): VersionSpec {
  for (const spec of VERSION_SPECS) {
    const countBits = spec.version <= 9 ? 8 : 16;
    const totalDataCw = spec.g1Blocks * spec.g1Data + spec.g2Blocks * spec.g2Data;
    const capacityBytes = Math.floor((totalDataCw * 8 - 4 - countBits) / 8);
    if (byteLength <= capacityBytes) {
      return spec;
    }
  }
  throw new Error('Texto demasiado largo para código QR (máximo ~213 bytes).');
}

function encodeCodewords(bytes: Uint8Array, spec: VersionSpec): Uint8Array {
  const totalDataCw = spec.g1Blocks * spec.g1Data + spec.g2Blocks * spec.g2Data;
  const bits: number[] = [];
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i -= 1) {
      bits.push((val >> i) & 1);
    }
  };

  // Byte mode indicator = 0100
  pushBits(0b0100, 4);
  pushBits(bytes.length, spec.version <= 9 ? 8 : 16);
  for (let i = 0; i < bytes.length; i += 1) {
    pushBits(bytes[i], 8);
  }

  // Terminator (up to 4 zero bits)
  const maxBits = totalDataCw * 8;
  const terminator = Math.min(4, maxBits - bits.length);
  for (let i = 0; i < terminator; i += 1) bits.push(0);

  // Align to byte boundary
  while (bits.length % 8 !== 0) bits.push(0);

  const dataBytes: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    let b = 0;
    for (let j = 0; j < 8; j += 1) {
      b = (b << 1) | bits[i + j];
    }
    dataBytes.push(b);
  }

  // Pad bytes 0xEC, 0x11 alternating
  let padIdx = 0;
  while (dataBytes.length < totalDataCw) {
    dataBytes.push(padIdx % 2 === 0 ? 0xec : 0x11);
    padIdx += 1;
  }

  // Split into RS blocks
  const dataBlocks: Uint8Array[] = [];
  const ecBlocks: Uint8Array[] = [];
  let offset = 0;
  for (let i = 0; i < spec.g1Blocks; i += 1) {
    const blk = Uint8Array.from(dataBytes.slice(offset, offset + spec.g1Data));
    offset += spec.g1Data;
    dataBlocks.push(blk);
    ecBlocks.push(rsComputeEcc(blk, spec.ecPerBlock));
  }
  for (let i = 0; i < spec.g2Blocks; i += 1) {
    const blk = Uint8Array.from(dataBytes.slice(offset, offset + spec.g2Data));
    offset += spec.g2Data;
    dataBlocks.push(blk);
    ecBlocks.push(rsComputeEcc(blk, spec.ecPerBlock));
  }

  // Interleave data then EC codewords
  const out: number[] = [];
  const maxDataLen = Math.max(spec.g1Data, spec.g2Data);
  for (let i = 0; i < maxDataLen; i += 1) {
    for (const blk of dataBlocks) {
      if (i < blk.length) out.push(blk[i]);
    }
  }
  for (let i = 0; i < spec.ecPerBlock; i += 1) {
    for (const ec of ecBlocks) {
      out.push(ec[i]);
    }
  }
  return Uint8Array.from(out);
}

function buildBaseMatrix(spec: VersionSpec): {
  modules: (boolean | null)[][];
  size: number;
} {
  const size = 17 + 4 * spec.version;
  const modules: (boolean | null)[][] = Array.from({ length: size }, () =>
    Array<boolean | null>(size).fill(null)
  );

  const placeFinder = (top: number, left: number) => {
    for (let r = -1; r <= 7; r += 1) {
      for (let c = -1; c <= 7; c += 1) {
        const rr = top + r;
        const cc = left + c;
        if (rr < 0 || rr >= size || cc < 0 || cc >= size) continue;
        const inOuter = r >= 0 && r <= 6 && c >= 0 && c <= 6;
        if (!inOuter) {
          modules[rr][cc] = false;
        } else {
          const onBorder = r === 0 || r === 6 || c === 0 || c === 6;
          const inCenter = r >= 2 && r <= 4 && c >= 2 && c <= 4;
          modules[rr][cc] = onBorder || inCenter;
        }
      }
    }
  };

  placeFinder(0, 0);
  placeFinder(0, size - 7);
  placeFinder(size - 7, 0);

  // Alignment patterns
  const alignCoords = spec.align;
  for (const r of alignCoords) {
    for (const c of alignCoords) {
      if (modules[r][c] !== null) continue;
      for (let dr = -2; dr <= 2; dr += 1) {
        for (let dc = -2; dc <= 2; dc += 1) {
          const isDark = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
          modules[r + dr][c + dc] = isDark;
        }
      }
    }
  }

  // Timing patterns
  for (let i = 8; i < size - 8; i += 1) {
    if (modules[6][i] === null) modules[6][i] = i % 2 === 0;
    if (modules[i][6] === null) modules[i][6] = i % 2 === 0;
  }

  // Reserve format info cells
  for (let i = 0; i <= 8; i += 1) {
    if (i !== 6) {
      if (modules[8][i] === null) modules[8][i] = false;
      if (modules[i][8] === null) modules[i][8] = false;
    }
  }
  for (let i = 0; i < 8; i += 1) {
    modules[8][size - 1 - i] = false;
    modules[size - 1 - i][8] = false;
  }
  // Dark module
  modules[size - 8][8] = true;

  // Version info for v >= 7
  if (spec.version >= 7) {
    const vBits = bchVersionInfo(spec.version);
    for (let i = 0; i < 18; i += 1) {
      const bit = ((vBits >> i) & 1) === 1;
      const a = Math.floor(i / 3);
      const b = (i % 3) + size - 11;
      modules[a][b] = bit;
      modules[b][a] = bit;
    }
  }

  return { modules, size };
}

function applyMaskCondition(mask: number, r: number, c: number): boolean {
  switch (mask) {
    case 0:
      return (r + c) % 2 === 0;
    case 1:
      return r % 2 === 0;
    case 2:
      return c % 3 === 0;
    case 3:
      return (r + c) % 3 === 0;
    case 4:
      return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
    case 5:
      return ((r * c) % 2) + ((r * c) % 3) === 0;
    case 6:
      return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
    case 7:
      return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
    default:
      return false;
  }
}

function writeFormatBits(grid: boolean[][], size: number, mask: number): void {
  // EC Level M = 0b00
  const bits = bchFormatInfo(0b00, mask);
  const bitAt = (idx: number) => ((bits >> idx) & 1) === 1;

  // Copy 1 (top-left)
  grid[8][0] = bitAt(14);
  grid[8][1] = bitAt(13);
  grid[8][2] = bitAt(12);
  grid[8][3] = bitAt(11);
  grid[8][4] = bitAt(10);
  grid[8][5] = bitAt(9);
  grid[8][7] = bitAt(8);
  grid[8][8] = bitAt(7);
  grid[7][8] = bitAt(6);
  grid[5][8] = bitAt(5);
  grid[4][8] = bitAt(4);
  grid[3][8] = bitAt(3);
  grid[2][8] = bitAt(2);
  grid[1][8] = bitAt(1);
  grid[0][8] = bitAt(0);

  // Copy 2 (bottom-left and top-right)
  grid[size - 1][8] = bitAt(14);
  grid[size - 2][8] = bitAt(13);
  grid[size - 3][8] = bitAt(12);
  grid[size - 4][8] = bitAt(11);
  grid[size - 5][8] = bitAt(10);
  grid[size - 6][8] = bitAt(9);
  grid[size - 7][8] = bitAt(8);
  grid[8][size - 8] = bitAt(7);
  grid[8][size - 7] = bitAt(6);
  grid[8][size - 6] = bitAt(5);
  grid[8][size - 5] = bitAt(4);
  grid[8][size - 4] = bitAt(3);
  grid[8][size - 3] = bitAt(2);
  grid[8][size - 2] = bitAt(1);
  grid[8][size - 1] = bitAt(0);
}

function penaltyScore(grid: boolean[][], size: number): number {
  let score = 0;

  // Rule 1: Runs of same color
  for (let r = 0; r < size; r += 1) {
    let run = 1;
    for (let c = 1; c < size; c += 1) {
      if (grid[r][c] === grid[r][c - 1]) {
        run += 1;
      } else {
        if (run >= 5) score += 3 + (run - 5);
        run = 1;
      }
    }
    if (run >= 5) score += 3 + (run - 5);
  }
  for (let c = 0; c < size; c += 1) {
    let run = 1;
    for (let r = 1; r < size; r += 1) {
      if (grid[r][c] === grid[r - 1][c]) {
        run += 1;
      } else {
        if (run >= 5) score += 3 + (run - 5);
        run = 1;
      }
    }
    if (run >= 5) score += 3 + (run - 5);
  }

  // Rule 2: 2x2 blocks
  for (let r = 0; r < size - 1; r += 1) {
    for (let c = 0; c < size - 1; c += 1) {
      const v = grid[r][c];
      if (grid[r][c + 1] === v && grid[r + 1][c] === v && grid[r + 1][c + 1] === v) {
        score += 3;
      }
    }
  }

  // Rule 4: Dark balance
  let dark = 0;
  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      if (grid[r][c]) dark += 1;
    }
  }
  const pct = (dark * 100) / (size * size);
  score += Math.floor(Math.abs(pct - 50) / 5) * 10;

  return score;
}

export function generateQrMatrix(text: string): boolean[][] {
  const bytes = new TextEncoder().encode(text);
  const spec = pickVersion(bytes.length);
  const codewords = encodeCodewords(bytes, spec);
  const { modules: base, size } = buildBaseMatrix(spec);

  const isData: boolean[][] = Array.from({ length: size }, (_, r) =>
    Array.from({ length: size }, (_, c) => base[r][c] === null)
  );

  // Place data bits in zigzag column pairs
  let bitIdx = 0;
  const totalBits = codewords.length * 8;
  let upward = true;
  for (let rightCol = size - 1; rightCol > 0; rightCol -= 2) {
    if (rightCol === 6) rightCol -= 1;
    for (let step = 0; step < size; step += 1) {
      const r = upward ? size - 1 - step : step;
      for (const offset of [0, 1]) {
        const c = rightCol - offset;
        if (isData[r][c]) {
          let bit = false;
          if (bitIdx < totalBits) {
            bit = ((codewords[bitIdx >> 3] >> (7 - (bitIdx & 7))) & 1) === 1;
            bitIdx += 1;
          }
          base[r][c] = bit;
        }
      }
    }
    upward = !upward;
  }

  // Evaluate all 8 masks and pick lowest penalty
  let bestGrid: boolean[][] | null = null;
  let bestScore = Infinity;
  for (let mask = 0; mask < 8; mask += 1) {
    const candidate = base.map((row, r) =>
      row.map((cell, c) => {
        const v = Boolean(cell);
        return isData[r][c] && applyMaskCondition(mask, r, c) ? !v : v;
      })
    );
    writeFormatBits(candidate, size, mask);
    const sc = penaltyScore(candidate, size);
    if (sc < bestScore) {
      bestScore = sc;
      bestGrid = candidate;
    }
  }

  return bestGrid || [];
}

export function qrMatrixToSvgPath(matrix: boolean[][]): string {
  const parts: string[] = [];
  for (let r = 0; r < matrix.length; r += 1) {
    for (let c = 0; c < matrix[r].length; c += 1) {
      if (matrix[r][c]) {
        parts.push(`M${c},${r}h1v1h-1z`);
      }
    }
  }
  return parts.join('');
}
