/**
 * ISO/IEC 18004 二维码矩阵生成器（Byte 模式，ECC Level L，支持 Version 1–20）。
 */

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);

(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
})();

const gfMul = (a: number, b: number) => {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
};

const rsGeneratorPoly = (ecLen: number): number[] => {
  let poly = [1];
  for (let i = 0; i < ecLen; i++) {
    const next = new Array<number>(poly.length + 1).fill(0);
    const factor = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
};

const rsRemainder = (data: number[], ecLen: number): number[] => {
  const gen = rsGeneratorPoly(ecLen);
  const res = new Array<number>(ecLen).fill(0);
  for (const b of data) {
    const factor = b ^ res[0];
    res.shift();
    res.push(0);
    for (let j = 0; j < ecLen; j++) {
      res[j] ^= gfMul(gen[j + 1], factor);
    }
  }
  return res;
};

interface VersionSpec {
  version: number;
  totalCodewords: number;
  ecPerBlock: number;
  blocks: [number, number][]; // [blockCount, dataCodewordsPerBlock]
  alignments: number[];
}

// ISO/IEC 18004 Table 9 & Annex E: ECC Level L specs for Version 1..20
const VERSION_SPECS: VersionSpec[] = [
  { version: 1, totalCodewords: 26, ecPerBlock: 7, blocks: [[1, 19]], alignments: [] },
  { version: 2, totalCodewords: 44, ecPerBlock: 10, blocks: [[1, 34]], alignments: [6, 18] },
  { version: 3, totalCodewords: 70, ecPerBlock: 15, blocks: [[1, 55]], alignments: [6, 22] },
  { version: 4, totalCodewords: 100, ecPerBlock: 20, blocks: [[1, 80]], alignments: [6, 26] },
  { version: 5, totalCodewords: 134, ecPerBlock: 26, blocks: [[1, 108]], alignments: [6, 30] },
  { version: 6, totalCodewords: 172, ecPerBlock: 18, blocks: [[2, 68]], alignments: [6, 34] },
  { version: 7, totalCodewords: 196, ecPerBlock: 20, blocks: [[2, 78]], alignments: [6, 22, 38] },
  { version: 8, totalCodewords: 242, ecPerBlock: 24, blocks: [[2, 97]], alignments: [6, 24, 42] },
  { version: 9, totalCodewords: 292, ecPerBlock: 30, blocks: [[2, 116]], alignments: [6, 26, 46] },
  {
    version: 10,
    totalCodewords: 346,
    ecPerBlock: 18,
    blocks: [
      [2, 68],
      [2, 69],
    ],
    alignments: [6, 28, 50],
  },
  { version: 11, totalCodewords: 404, ecPerBlock: 20, blocks: [[4, 81]], alignments: [6, 30, 54] },
  {
    version: 12,
    totalCodewords: 466,
    ecPerBlock: 24,
    blocks: [
      [2, 92],
      [2, 93],
    ],
    alignments: [6, 32, 58],
  },
  { version: 13, totalCodewords: 532, ecPerBlock: 26, blocks: [[4, 107]], alignments: [6, 34, 62] },
  {
    version: 14,
    totalCodewords: 581,
    ecPerBlock: 30,
    blocks: [
      [3, 115],
      [1, 116],
    ],
    alignments: [6, 26, 46, 66],
  },
  {
    version: 15,
    totalCodewords: 655,
    ecPerBlock: 22,
    blocks: [
      [5, 87],
      [1, 88],
    ],
    alignments: [6, 26, 48, 70],
  },
  {
    version: 16,
    totalCodewords: 733,
    ecPerBlock: 24,
    blocks: [
      [5, 98],
      [1, 99],
    ],
    alignments: [6, 26, 50, 74],
  },
  {
    version: 17,
    totalCodewords: 815,
    ecPerBlock: 28,
    blocks: [
      [1, 107],
      [5, 108],
    ],
    alignments: [6, 30, 54, 78],
  },
  {
    version: 18,
    totalCodewords: 901,
    ecPerBlock: 30,
    blocks: [
      [5, 120],
      [1, 121],
    ],
    alignments: [6, 30, 56, 82],
  },
  {
    version: 19,
    totalCodewords: 991,
    ecPerBlock: 28,
    blocks: [
      [3, 113],
      [4, 114],
    ],
    alignments: [6, 30, 58, 86],
  },
  {
    version: 20,
    totalCodewords: 1085,
    ecPerBlock: 28,
    blocks: [
      [3, 107],
      [5, 108],
    ],
    alignments: [6, 34, 62, 90],
  },
];

const totalDataBytes = (spec: VersionSpec) =>
  spec.blocks.reduce((sum, [count, dataLen]) => sum + count * dataLen, 0);

const encodeDataCodewords = (bytes: Uint8Array, spec: VersionSpec): number[] => {
  const capacity = totalDataBytes(spec);
  const countBits = spec.version <= 9 ? 8 : 16;
  const bits: number[] = [];
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
  };

  pushBits(0b0100, 4); // Byte mode
  pushBits(bytes.length, countBits);
  for (const byte of bytes) pushBits(byte, 8);

  const maxBits = capacity * 8;
  const terminator = Math.min(4, maxBits - bits.length);
  for (let i = 0; i < terminator; i++) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);

  const codewords: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    let cw = 0;
    for (let j = 0; j < 8; j++) cw = (cw << 1) | bits[i + j];
    codewords.push(cw);
  }

  let padToggle = true;
  while (codewords.length < capacity) {
    codewords.push(padToggle ? 0xec : 0x11);
    padToggle = !padToggle;
  }
  return codewords;
};

const interleaveBlocks = (data: number[], spec: VersionSpec): number[] => {
  const dataBlocks: number[][] = [];
  const ecBlocks: number[][] = [];
  let offset = 0;
  for (const [count, dataLen] of spec.blocks) {
    for (let i = 0; i < count; i++) {
      const slice = data.slice(offset, offset + dataLen);
      offset += dataLen;
      dataBlocks.push(slice);
      ecBlocks.push(rsRemainder(slice, spec.ecPerBlock));
    }
  }

  const out: number[] = [];
  const maxDataLen = Math.max(...dataBlocks.map(b => b.length));
  for (let i = 0; i < maxDataLen; i++) {
    for (const block of dataBlocks) {
      if (i < block.length) out.push(block[i]);
    }
  }
  for (let i = 0; i < spec.ecPerBlock; i++) {
    for (const block of ecBlocks) out.push(block[i]);
  }
  return out;
};

const buildMatrix = (spec: VersionSpec, codewords: number[]): boolean[][] => {
  const size = spec.version * 4 + 17;
  const grid: (boolean | null)[][] = Array.from({ length: size }, () =>
    new Array<boolean | null>(size).fill(null)
  );
  const fixed: boolean[][] = Array.from({ length: size }, () =>
    new Array<boolean>(size).fill(false)
  );

  const setFixed = (r: number, c: number, val: boolean) => {
    if (r < 0 || r >= size || c < 0 || c >= size) return;
    grid[r][c] = val;
    fixed[r][c] = true;
  };

  const drawFinder = (r0: number, c0: number) => {
    for (let r = -1; r <= 7; r++) {
      for (let c = -1; c <= 7; c++) {
        const rr = r0 + r;
        const cc = c0 + c;
        if (rr < 0 || rr >= size || cc < 0 || cc >= size) continue;
        const inBox = r >= 0 && r <= 6 && c >= 0 && c <= 6;
        const isDark =
          inBox &&
          (r === 0 || r === 6 || c === 0 || c === 6 || (r >= 2 && r <= 4 && c >= 2 && c <= 4));
        setFixed(rr, cc, isDark);
      }
    }
  };

  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  // Alignment patterns
  if (spec.alignments.length > 0) {
    const coords = spec.alignments;
    for (const r0 of coords) {
      for (const c0 of coords) {
        if (fixed[r0][c0]) continue;
        for (let r = -2; r <= 2; r++) {
          for (let c = -2; c <= 2; c++) {
            const isDark = Math.max(Math.abs(r), Math.abs(c)) !== 1;
            setFixed(r0 + r, c0 + c, isDark);
          }
        }
      }
    }
  }

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    if (!fixed[6][i]) setFixed(6, i, i % 2 === 0);
    if (!fixed[i][6]) setFixed(i, 6, i % 2 === 0);
  }

  // Dark module & reserve format info
  setFixed(4 * spec.version + 9, 8, true);
  for (let i = 0; i < 9; i++) {
    if (!fixed[8][i]) setFixed(8, i, false);
    if (!fixed[i][8]) setFixed(i, 8, false);
  }
  for (let i = 0; i < 8; i++) {
    if (!fixed[8][size - 1 - i]) setFixed(8, size - 1 - i, false);
    if (!fixed[size - 1 - i][8]) setFixed(size - 1 - i, 8, false);
  }

  // Version info for >= 7
  if (spec.version >= 7) {
    let rem = spec.version;
    for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
    const vBits = (spec.version << 12) | rem;
    for (let i = 0; i < 18; i++) {
      const bit = ((vBits >>> i) & 1) === 1;
      const r = Math.floor(i / 3);
      const c = size - 11 + (i % 3);
      setFixed(r, c, bit);
      setFixed(c, r, bit);
    }
  }

  // Place data bits
  const allBits: number[] = [];
  for (const cw of codewords) {
    for (let i = 7; i >= 0; i--) allBits.push((cw >>> i) & 1);
  }

  let bitIdx = 0;
  let upward = true;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let step = 0; step < size; step++) {
      const r = upward ? size - 1 - step : step;
      for (const c of [right, right - 1]) {
        if (!fixed[r][c]) {
          grid[r][c] = bitIdx < allBits.length ? allBits[bitIdx++] === 1 : false;
        }
      }
    }
    upward = !upward;
  }

  const maskFn = (mask: number, r: number, c: number): boolean => {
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
      default:
        return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
    }
  };

  const applyFormat = (mGrid: boolean[][], mask: number) => {
    const data = (0b01 << 3) | mask; // ECC L = 01
    let rem = data;
    for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
    const fmt = ((data << 10) | rem) ^ 0x5412;

    // ISO/IEC 18004 Figure 25：第一份副本位于左上角定位符周围
    for (let i = 0; i <= 5; i++) mGrid[i][8] = ((fmt >>> i) & 1) === 1;
    mGrid[7][8] = ((fmt >>> 6) & 1) === 1;
    mGrid[8][8] = ((fmt >>> 7) & 1) === 1;
    mGrid[8][7] = ((fmt >>> 8) & 1) === 1;
    for (let i = 9; i < 15; i++) mGrid[8][14 - i] = ((fmt >>> i) & 1) === 1;

    // 第二份副本位于右上与左下；固定暗模块 (size - 8, 8) 已设为 true，此处不得覆写
    for (let i = 0; i < 8; i++) mGrid[8][size - 1 - i] = ((fmt >>> i) & 1) === 1;
    for (let i = 8; i < 15; i++) mGrid[size - 15 + i][8] = ((fmt >>> i) & 1) === 1;
  };

  const hasFinderLike = (line: boolean[], start: number) => {
    const forward =
      line[start] &&
      !line[start + 1] &&
      line[start + 2] &&
      line[start + 3] &&
      line[start + 4] &&
      !line[start + 5] &&
      line[start + 6] &&
      !line[start + 7] &&
      !line[start + 8] &&
      !line[start + 9] &&
      !line[start + 10];
    const backward =
      !line[start] &&
      !line[start + 1] &&
      !line[start + 2] &&
      !line[start + 3] &&
      line[start + 4] &&
      !line[start + 5] &&
      line[start + 6] &&
      line[start + 7] &&
      line[start + 8] &&
      !line[start + 9] &&
      line[start + 10];
    return forward || backward;
  };

  const penalty = (mGrid: boolean[][]): number => {
    let score = 0;
    for (let r = 0; r < size; r++) {
      let run = 1;
      for (let c = 1; c < size; c++) {
        if (mGrid[r][c] === mGrid[r][c - 1]) {
          run++;
          if (run === 5) score += 3;
          else if (run > 5) score += 1;
        } else run = 1;
      }
      for (let c = 0; c <= size - 11; c++) {
        if (hasFinderLike(mGrid[r], c)) score += 40;
      }
    }
    const colBuf = new Array<boolean>(size);
    for (let c = 0; c < size; c++) {
      let run = 1;
      colBuf[0] = mGrid[0][c];
      for (let r = 1; r < size; r++) {
        colBuf[r] = mGrid[r][c];
        if (mGrid[r][c] === mGrid[r - 1][c]) {
          run++;
          if (run === 5) score += 3;
          else if (run > 5) score += 1;
        } else run = 1;
      }
      for (let r = 0; r <= size - 11; r++) {
        if (hasFinderLike(colBuf, r)) score += 40;
      }
    }
    for (let r = 0; r < size - 1; r++) {
      for (let c = 0; c < size - 1; c++) {
        const v = mGrid[r][c];
        if (v === mGrid[r][c + 1] && v === mGrid[r + 1][c] && v === mGrid[r + 1][c + 1]) {
          score += 3;
        }
      }
    }
    let darkCount = 0;
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (mGrid[r][c]) darkCount++;
      }
    }
    const total = size * size;
    score += Math.floor(Math.abs(darkCount * 20 - total * 10) / total) * 10;
    return score;
  };

  let bestGrid: boolean[][] = [];
  let bestScore = Infinity;
  for (let mask = 0; mask < 8; mask++) {
    const candidate = grid.map((row, r) =>
      row.map((val, c) => {
        const b = Boolean(val);
        return fixed[r][c] ? b : b !== maskFn(mask, r, c);
      })
    );
    applyFormat(candidate, mask);
    const s = penalty(candidate);
    if (s < bestScore) {
      bestScore = s;
      bestGrid = candidate;
    }
  }
  return bestGrid;
};

export const generateQrMatrix = (text: string): boolean[][] | undefined => {
  if (!text) return undefined;
  const bytes = new TextEncoder().encode(text);
  const spec = VERSION_SPECS.find(candidate => {
    const countBytesOverhead = candidate.version <= 9 ? 2 : 3;
    return bytes.length + countBytesOverhead <= totalDataBytes(candidate);
  });
  if (!spec) return undefined;
  const data = encodeDataCodewords(bytes, spec);
  const interleaved = interleaveBlocks(data, spec);
  return buildMatrix(spec, interleaved);
};
