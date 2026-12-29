/**
 * Pure-functional, zero-dependency synchronous SHA-256 and canonical JSON serialization.
 * Identical output across Node, browsers, Web Workers, and edge runtimes.
 */

const K: readonly number[] = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];

const INITIAL_H: readonly number[] = [
  0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
];

const rotr = (x: number, n: number): number => ((x >>> n) | (x << (32 - n))) >>> 0;
const add32 = (...nums: readonly number[]): number => nums.reduce((acc, n) => (acc + n) >>> 0, 0);

function utf8Bytes(str: string): readonly number[] {
  return Array.from(str).reduce<readonly number[]>((acc, ch) => {
    const code = ch.codePointAt(0) ?? 0;
    if (code < 0x80) return [...acc, code];
    if (code < 0x800) return [...acc, 0xc0 | (code >> 6), 0x80 | (code & 0x3f)];
    if (code < 0x10000) {
      return [...acc, 0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f)];
    }
    return [
      ...acc,
      0xf0 | (code >> 18),
      0x80 | ((code >> 12) & 0x3f),
      0x80 | ((code >> 6) & 0x3f),
      0x80 | (code & 0x3f),
    ];
  }, []);
}

function padMessage(bytes: readonly number[]): readonly number[] {
  const bitLen = bytes.length * 8;
  const zeroPadLen = (55 - (bytes.length % 64) + 64) % 64;
  const hiBits = Math.floor(bitLen / 0x100000000);
  const loBits = bitLen >>> 0;
  const lenBytes: readonly number[] = [
    (hiBits >>> 24) & 0xff,
    (hiBits >>> 16) & 0xff,
    (hiBits >>> 8) & 0xff,
    hiBits & 0xff,
    (loBits >>> 24) & 0xff,
    (loBits >>> 16) & 0xff,
    (loBits >>> 8) & 0xff,
    loBits & 0xff,
  ];
  return [...bytes, 0x80, ...Array.from<number>({ length: zeroPadLen }).fill(0), ...lenBytes];
}

function expandSchedule(blockWords: readonly number[]): readonly number[] {
  return Array.from({ length: 48 }, (_, idx) => idx + 16).reduce<readonly number[]>((w, i) => {
    const w15 = w[i - 15];
    const w2 = w[i - 2];
    const w16 = w[i - 16];
    const w7 = w[i - 7];
    const s0 = (rotr(w15, 7) ^ rotr(w15, 18) ^ (w15 >>> 3)) >>> 0;
    const s1 = (rotr(w2, 17) ^ rotr(w2, 19) ^ (w2 >>> 10)) >>> 0;
    return [...w, add32(w16, s0, w7, s1)];
  }, blockWords);
}

function compressBlock(hash: readonly number[], blockBytes: readonly number[]): readonly number[] {
  const initialWords = Array.from({ length: 16 }, (_, i) => {
    const b0 = blockBytes[i * 4];
    const b1 = blockBytes[i * 4 + 1];
    const b2 = blockBytes[i * 4 + 2];
    const b3 = blockBytes[i * 4 + 3];
    return ((b0 << 24) | (b1 << 16) | (b2 << 8) | b3) >>> 0;
  });
  const w = expandSchedule(initialWords);

  const finalReg = K.reduce<readonly number[]>((reg, ki, i) => {
    const a = reg[0];
    const b = reg[1];
    const c = reg[2];
    const d = reg[3];
    const e = reg[4];
    const f = reg[5];
    const g = reg[6];
    const h = reg[7];
    const s1 = (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) >>> 0;
    const ch = ((e & f) ^ (~e & g)) >>> 0;
    const temp1 = add32(h, s1, ch, ki, w[i]);
    const s0 = (rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) >>> 0;
    const maj = ((a & b) ^ (a & c) ^ (b & c)) >>> 0;
    const temp2 = add32(s0, maj);
    return [add32(temp1, temp2), a, b, c, add32(d, temp1), e, f, g];
  }, hash);

  return hash.map((hv, idx) => add32(hv, finalReg[idx]));
}

export function sha256Hex(input: string): string {
  const padded = padMessage(utf8Bytes(input));
  const blockCount = padded.length / 64;
  const blocks = Array.from({ length: blockCount }, (_, b) => padded.slice(b * 64, (b + 1) * 64));
  const digest = blocks.reduce<readonly number[]>(compressBlock, INITIAL_H);
  return digest.map((word) => word.toString(16).padStart(8, '0')).join('');
}

/** Deterministic canonical JSON stringifier with sorted keys at every depth. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJson(item)).join(',')}]`;
  }
  const entries = Object.entries(value)
    .filter(([, v]) => v !== undefined)
    .toSorted(([a], [b]) => a.localeCompare(b));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(',')}}`;
}
