import crypto from 'node:crypto';
import { config } from '../config/env.js';

/**
 * Generates an unpredictable, high-entropy pass identifier.
 */
export function generatePassCode() {
  return `NB-PASS-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
}

/**
 * Generates an unpredictable, high-entropy ticket identifier.
 */
export function generateTicketCode() {
  return `NB-TKT-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
}

/**
 * Generates a 128-bit random nonce stored in the database to prevent pass cloning/replay.
 */
export function generateNonce() {
  return crypto.randomBytes(16).toString('hex');
}

function computeSignature(payload) {
  return crypto
    .createHmac('sha256', config.security.qrHmacSecret)
    .update(payload)
    .digest('hex')
    .slice(0, 24)
    .toUpperCase();
}

/**
 * Signs a QR token containing ONLY the type, backend code, and nonce.
 * Passenger details and validity are NEVER embedded or trusted from QR text.
 */
export function signQrToken({ type, code, nonce }) {
  const normalizedType = String(type || '').toUpperCase();
  if (normalizedType !== 'PASS' && normalizedType !== 'TICKET') {
    throw new Error('QR token type must be PASS or TICKET');
  }
  const core = `NXB1:${normalizedType}:${code}:${nonce}`;
  const sig = computeSignature(core);
  return `${core}:${sig}`;
}

/**
 * Parses and cryptographically verifies a QR token's HMAC signature.
 * Backend DB lookup is still required to confirm active status, expiry, and non-revoked nonce.
 */
export function verifyQrToken(token) {
  if (!token || typeof token !== 'string') {
    return { valid: false, reason: 'Empty or non-string QR token' };
  }
  const trimmed = token.trim();
  const parts = trimmed.split(':');
  if (parts.length !== 5 || parts[0] !== 'NXB1') {
    return { valid: false, reason: 'Unrecognized QR token format' };
  }

  const [version, type, code, nonce, sig] = parts;
  if ((type !== 'PASS' && type !== 'TICKET') || !code || !nonce || !sig) {
    return { valid: false, reason: 'Malformed QR token fields' };
  }

  const core = `${version}:${type}:${code}:${nonce}`;
  const expectedSig = computeSignature(core);

  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return { valid: false, reason: 'QR signature verification failed (possible tampering)' };
  }

  return { valid: true, type, code, nonce };
}

/* ============================================================================
 * Pure-JS ISO/IEC 18004 QR Code Generator (Byte Mode, ECC Level L, Versions 1-8)
 * Produces genuine, scannable QR SVGs with zero external dependencies.
 * ============================================================================ */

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
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
})();

function gfMul(a, b) {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(ecLen) {
  let poly = [1];
  for (let i = 0; i < ecLen; i++) {
    const next = new Array(poly.length + 1).fill(0);
    const factor = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function rsComputeEcc(data, ecLen) {
  const gen = rsGeneratorPoly(ecLen);
  const res = new Uint8Array(data.length + ecLen);
  res.set(data);
  for (let i = 0; i < data.length; i++) {
    const coef = res[i];
    if (coef !== 0) {
      for (let j = 0; j < gen.length; j++) {
        res[i + j] ^= gfMul(gen[j], coef);
      }
    }
  }
  return Array.from(res.slice(data.length));
}

// Version specs for ECC Level L: [version, dataCodewords, ecPerBlock, blocksG1, dataG1, blocksG2, dataG2, alignmentCenters]
const QR_SPECS_L = [
  null,
  { ver: 1, dataBytes: 19, ecPerBlock: 7, g1Blocks: 1, g1Data: 19, g2Blocks: 0, g2Data: 0, align: [] },
  { ver: 2, dataBytes: 34, ecPerBlock: 10, g1Blocks: 1, g1Data: 34, g2Blocks: 0, g2Data: 0, align: [6, 18] },
  { ver: 3, dataBytes: 55, ecPerBlock: 15, g1Blocks: 1, g1Data: 55, g2Blocks: 0, g2Data: 0, align: [6, 22] },
  { ver: 4, dataBytes: 80, ecPerBlock: 20, g1Blocks: 1, g1Data: 80, g2Blocks: 0, g2Data: 0, align: [6, 26] },
  { ver: 5, dataBytes: 108, ecPerBlock: 26, g1Blocks: 1, g1Data: 108, g2Blocks: 0, g2Data: 0, align: [6, 30] },
  { ver: 6, dataBytes: 136, ecPerBlock: 18, g1Blocks: 2, g1Data: 68, g2Blocks: 0, g2Data: 0, align: [6, 34] },
  { ver: 7, dataBytes: 156, ecPerBlock: 20, g1Blocks: 2, g1Data: 78, g2Blocks: 0, g2Data: 0, align: [6, 22, 38] },
  { ver: 8, dataBytes: 194, ecPerBlock: 24, g1Blocks: 2, g1Data: 97, g2Blocks: 0, g2Data: 0, align: [6, 24, 42] },
];

function encodeQrMatrix(text) {
  const bytes = Array.from(Buffer.from(text, 'utf8'));
  const spec = QR_SPECS_L.find((s) => s && s.dataBytes >= bytes.length + 2);
  if (!spec) {
    throw new Error(`QR payload too long (${bytes.length} bytes)`);
  }

  const bits = [];
  const pushBits = (val, len) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
  };

  // Byte mode indicator (0100) + 8-bit length (versions 1-9)
  pushBits(0b0100, 4);
  pushBits(bytes.length, 8);
  for (const b of bytes) pushBits(b, 8);

  const maxBits = spec.dataBytes * 8;
  for (let i = 0; i < 4 && bits.length < maxBits; i++) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);

  const padBytes = [0xec, 0x11];
  let padIdx = 0;
  while (bits.length < maxBits) {
    pushBits(padBytes[padIdx % 2], 8);
    padIdx++;
  }

  const dataCodewords = [];
  for (let i = 0; i < bits.length; i += 8) {
    let val = 0;
    for (let j = 0; j < 8; j++) val = (val << 1) | bits[i + j];
    dataCodewords.push(val);
  }

  // Split into blocks & compute ECC
  const blocks = [];
  const eccBlocks = [];
  let offset = 0;
  for (let b = 0; b < spec.g1Blocks; b++) {
    const slice = dataCodewords.slice(offset, offset + spec.g1Data);
    offset += spec.g1Data;
    blocks.push(slice);
    eccBlocks.push(rsComputeEcc(slice, spec.ecPerBlock));
  }

  const interleaved = [];
  const maxDataLen = Math.max(...blocks.map((b) => b.length));
  for (let i = 0; i < maxDataLen; i++) {
    for (const blk of blocks) {
      if (i < blk.length) interleaved.push(blk[i]);
    }
  }
  for (let i = 0; i < spec.ecPerBlock; i++) {
    for (const ecc of eccBlocks) {
      interleaved.push(ecc[i]);
    }
  }

  const size = 17 + spec.ver * 4;
  const matrix = Array.from({ length: size }, () => new Int8Array(size).fill(-1));
  const reserved = Array.from({ length: size }, () => new Uint8Array(size));

  const setModule = (r, c, dark, isReserved = true) => {
    if (r < 0 || r >= size || c < 0 || c >= size) return;
    matrix[r][c] = dark ? 1 : 0;
    if (isReserved) reserved[r][c] = 1;
  };

  const placeFinder = (top, left) => {
    for (let r = -1; r <= 7; r++) {
      for (let c = -1; c <= 7; c++) {
        const rr = top + r;
        const cc = left + c;
        if (rr < 0 || rr >= size || cc < 0 || cc >= size) continue;
        const inBorder = r === -1 || r === 7 || c === -1 || c === 7;
        const dark =
          !inBorder &&
          (r === 0 || r === 6 || c === 0 || c === 6 || (r >= 2 && r <= 4 && c >= 2 && c <= 4));
        setModule(rr, cc, dark, true);
      }
    }
  };

  placeFinder(0, 0);
  placeFinder(0, size - 7);
  placeFinder(size - 7, 0);

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    const dark = i % 2 === 0;
    if (!reserved[6][i]) setModule(6, i, dark, true);
    if (!reserved[i][6]) setModule(i, 6, dark, true);
  }

  // Alignment patterns
  for (const r of spec.align) {
    for (const c of spec.align) {
      if (reserved[r][c]) continue;
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const dark = Math.abs(dr) === 2 || Math.abs(dc) === 2 || (dr === 0 && dc === 0);
          setModule(r + dr, c + dc, dark, true);
        }
      }
    }
  }

  // Dark module & reserve format info areas
  setModule(4 * spec.ver + 9, 8, true, true);
  for (let i = 0; i < 9; i++) {
    if (!reserved[8][i]) reserved[8][i] = 1;
    if (!reserved[i][8]) reserved[i][8] = 1;
  }
  for (let i = size - 8; i < size; i++) {
    reserved[8][i] = 1;
    reserved[i][8] = 1;
  }

  // Version info for >= 7
  if (spec.ver >= 7) {
    let rem = spec.ver;
    for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >> 11) * 0x1f25);
    const vBits = (spec.ver << 12) | rem;
    for (let i = 0; i < 18; i++) {
      const dark = ((vBits >> i) & 1) === 1;
      const r = Math.floor(i / 3);
      const c = size - 11 + (i % 3);
      setModule(r, c, dark, true);
      setModule(c, r, dark, true);
    }
  }

  // Place data bits (mask 0: (r + c) % 2 === 0)
  const bitStream = [];
  for (const byte of interleaved) {
    for (let i = 7; i >= 0; i--) bitStream.push((byte >> i) & 1);
  }

  let bitIdx = 0;
  let upward = true;
  for (let col = size - 1; col >= 1; col -= 2) {
    if (col === 6) col--;
    for (let step = 0; step < size; step++) {
      const row = upward ? size - 1 - step : step;
      for (const c of [col, col - 1]) {
        if (!reserved[row][c]) {
          const bit = bitIdx < bitStream.length ? bitStream[bitIdx++] : 0;
          const masked = (row + c) % 2 === 0 ? bit ^ 1 : bit;
          matrix[row][c] = masked;
        }
      }
    }
    upward = !upward;
  }

  // Format info: ECC L (01) + Mask 0 (000) => 01000 => BCH + XOR 0x5412 = 0x77C4
  const formatBits = 0x77c4;
  const fCoords1 = [
    [8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8],
    [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8],
  ];
  const fCoords2 = [
    [size - 1, 8], [size - 2, 8], [size - 3, 8], [size - 4, 8],
    [size - 5, 8], [size - 6, 8], [size - 7, 8],
    [8, size - 8], [8, size - 7], [8, size - 6], [8, size - 5],
    [8, size - 4], [8, size - 3], [8, size - 2], [8, size - 1],
  ];

  for (let i = 0; i < 15; i++) {
    const dark = ((formatBits >> (14 - i)) & 1) === 1;
    const [r1, c1] = fCoords1[i];
    const [r2, c2] = fCoords2[i];
    matrix[r1][c1] = dark ? 1 : 0;
    matrix[r2][c2] = dark ? 1 : 0;
  }

  return matrix;
}

/**
 * Generates a scannable SVG QR code string for any signed QR token.
 */
export function generateQrSvg(text, sizePx = 220) {
  const matrix = encodeQrMatrix(text);
  const n = matrix.length;
  const quiet = 4;
  const total = n + quiet * 2;
  let paths = '';
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (matrix[r][c] === 1) {
        paths += `M${c + quiet},${r + quiet}h1v1h-1z`;
      }
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" width="${sizePx}" height="${sizePx}" shape-rendering="crispEdges"><rect width="${total}" height="${total}" fill="#ffffff"/><path d="${paths}" fill="#0f172a"/></svg>`;
}
