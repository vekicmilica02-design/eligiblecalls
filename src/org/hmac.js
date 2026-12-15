// SHA-256 (FIPS 180-4) and HMAC-SHA-256 (RFC 2104) in plain JavaScript, with no imports, for the document fingerprints
// (src/org/fingerprint.js) and the identity anchors (src/org/identity.js anchorsOf). Checked against node:crypto in
// test/org-remediation5.test.js and test/org-remediation6.test.js.

const TAG_BYTES = 12;

// ---------- SHA-256 ----------
const K = new Int32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
  0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
  0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
  0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);
const IV = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
const W = new Int32Array(64);
// One 64-byte block of buf at offset off into state h (Int32Array(8)).
function compress(h, buf, off) {
  for (let i = 0; i < 16; i++, off += 4) W[i] = (buf[off] << 24) | (buf[off + 1] << 16) | (buf[off + 2] << 8) | buf[off + 3];
  for (let i = 16; i < 64; i++) {
    const a = W[i - 15], b = W[i - 2];
    const s0 = ((a >>> 7) | (a << 25)) ^ ((a >>> 18) | (a << 14)) ^ (a >>> 3);
    const s1 = ((b >>> 17) | (b << 15)) ^ ((b >>> 19) | (b << 13)) ^ (b >>> 10);
    W[i] = (W[i - 16] + s0 + W[i - 7] + s1) | 0;
  }
  let a = h[0], b = h[1], c = h[2], d = h[3], e = h[4], f = h[5], g = h[6], k = h[7];
  for (let i = 0; i < 64; i++) {
    const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
    const t1 = (k + S1 + ((e & f) ^ (~e & g)) + K[i] + W[i]) | 0;
    const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
    const t2 = (S0 + ((a & b) ^ (a & c) ^ (b & c))) | 0;
    k = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
  }
  h[0] = (h[0] + a) | 0; h[1] = (h[1] + b) | 0; h[2] = (h[2] + c) | 0; h[3] = (h[3] + d) | 0;
  h[4] = (h[4] + e) | 0; h[5] = (h[5] + f) | 0; h[6] = (h[6] + g) | 0; h[7] = (h[7] + k) | 0;
}
// SHA-256 of msg continued from state h0 after `prefix` bytes were already hashed (prefix: a multiple of 64).
function finish(h0, msg, prefix) {
  const h = new Int32Array(h0);
  const n = msg.length, total = prefix + n;
  const padded = new Uint8Array(((n + 9 + 63) >> 6) << 6);
  padded.set(msg); padded[n] = 0x80;
  const bits = total * 8, end = padded.length;
  padded[end - 4] = (bits >>> 24) & 255; padded[end - 3] = (bits >>> 16) & 255; padded[end - 2] = (bits >>> 8) & 255; padded[end - 1] = bits & 255;
  padded[end - 5] = Math.floor(bits / 4294967296) & 255;
  for (let off = 0; off < end; off += 64) compress(h, padded, off);
  const out = new Uint8Array(32);
  for (let i = 0; i < 8; i++) { out[i * 4] = h[i] >>> 24; out[i * 4 + 1] = (h[i] >>> 16) & 255; out[i * 4 + 2] = (h[i] >>> 8) & 255; out[i * 4 + 3] = h[i] & 255; }
  return out;
}
const enc = new TextEncoder();
const bytes = (x) => (x instanceof Uint8Array ? x : enc.encode(String(x)));
export function sha256(msg) { return finish(new Int32Array(IV), bytes(msg), 0); }

// HMAC-SHA-256 with a fixed key: the inner and outer states are computed once.
export class Hmac {
  constructor(key) {
    let k = bytes(key);
    if (k.length > 64) k = sha256(k);
    const ipad = new Uint8Array(64), opad = new Uint8Array(64);
    for (let i = 0; i < 64; i++) { const b = k[i] || 0; ipad[i] = b ^ 0x36; opad[i] = b ^ 0x5c; }
    this.inner = new Int32Array(IV); compress(this.inner, ipad, 0);
    this.outer = new Int32Array(IV); compress(this.outer, opad, 0);
  }
  mac(msg) { return finish(this.outer, finish(this.inner, bytes(msg), 64), 64); }
  // The first 96 bits of mac(s), base64url, for a string of ASCII characters (folded words are [a-z0-9 |]). Same result as
  // mac(); written for speed: no allocation per call.
  tag(s) {
    const n = s.length;
    if (n > 119) return b64url(this.mac(s), TAG_BYTES);
    const buf = TB, h = TH;
    for (let i = 0; i < n; i++) { const c = s.charCodeAt(i); if (c > 127) return b64url(this.mac(s), TAG_BYTES); buf[i] = c; }
    const blocks = n + 9 <= 64 ? 1 : 2, end = blocks * 64;
    buf[n] = 0x80; buf.fill(0, n + 1, end);
    const bits = (64 + n) * 8;
    buf[end - 2] = (bits >>> 8) & 255; buf[end - 1] = bits & 255;
    h.set(this.inner);
    compress(h, buf, 0); if (blocks === 2) compress(h, buf, 64);
    const o = OB;
    for (let i = 0; i < 8; i++) { o[i * 4] = h[i] >>> 24; o[i * 4 + 1] = (h[i] >>> 16) & 255; o[i * 4 + 2] = (h[i] >>> 8) & 255; o[i * 4 + 3] = h[i] & 255; }
    h.set(this.outer);
    compress(h, o, 0);
    for (let i = 0; i < 3; i++) { TO[i * 4] = h[i] >>> 24; TO[i * 4 + 1] = (h[i] >>> 16) & 255; TO[i * 4 + 2] = (h[i] >>> 8) & 255; TO[i * 4 + 3] = h[i] & 255; }
    return b64url(TO, TAG_BYTES);
  }
}
const TB = new Uint8Array(128), TH = new Int32Array(8), TO = new Uint8Array(12);
// Outer block: 32 bytes of inner digest, then the padding of a 96-byte message (fixed).
const OB = new Uint8Array(64); OB[32] = 0x80; OB[62] = 0x03; OB[63] = 0x00;

// ---------- encoding ----------
const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
export function b64url(b, n) {
  let s = "";
  for (let i = 0; i + 2 < n; i += 3) { const v = (b[i] << 16) | (b[i + 1] << 8) | b[i + 2]; s += B64[v >>> 18] + B64[(v >>> 12) & 63] + B64[(v >>> 6) & 63] + B64[v & 63]; }
  return s;
}
export const hex = (b) => [...b].map((x) => x.toString(16).padStart(2, "0")).join("");

