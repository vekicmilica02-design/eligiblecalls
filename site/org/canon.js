// Canonical comparison of profile values (Remediation 12; findings A-02, A-03, N-01, IA-06, IA-11).
// One implementation, used by the browser form, the profile save, the member confirmations, the version writer, the
// status migration and the migration dry run. Plain ES module, no dependencies.
//
// Every value of a field is in one of three states:
//   empty      null, missing, a string that is empty after canonicalisation, a list without a non-empty item
//   malformed  a JSON type the field's kind cannot hold (an object, a number in a text field, the string "true" in a
//              yes/no field, a list item that is not a string, an unparseable web address)
//   value      anything else; its canonical form is `c`
// A value can be structurally a value and still be invalid for the field today (`valid: false`, `error`): a number
// out of range, an option that is not, or no longer, in the option list (taxonomy drift). Validity is checked only for
// a value an operation changes; an unchanged stored value is never refused or dropped because of it (IA-06).
//
// Canonical form per kind:
//   text, long  Unicode NFC; zero-width space, non-joiner, joiner, BOM and soft hyphen removed; every run of white
//               space (including no-break and narrow no-break space) one space; trimmed. Case is kept.
//   enum        as text
//   country     as text, upper case
//   url         "https://" added when no scheme; parsed; scheme and host lower case, default port removed (URL
//               parser); trailing "/" removed when there is no query or fragment
//   int, year   decimal integer, from an integer number, an integral real or a digit-only string
//   bool        true or false (the strings "true" and "false" are malformed)
//   multi, countries  the set of canonical items (countries upper case): duplicates and empty items removed, sorted
// Lists are sets: no profile list field is ordered (activityAreas, targetGroups, partnerCountries).

const ZW = /[​‌‍﻿­]/g;
export const canonText = (s) => String(s).normalize("NFC").replace(ZW, "").replace(/\s+/gu, " ").trim();

export const LIST_KINDS = new Set(["multi", "countries"]);
export const ORDERED_LIST_FIELDS = new Set();   // none: every profile list is a set (N-01)

function optionSet(f, ctx) {
  if (f.kind === "countries" || f.kind === "country") return ctx && ctx.countries ? ctx.countries : null;
  if (f.source === "sectors") return ctx && ctx.sectors ? ctx.sectors : null;
  return Array.isArray(f.options) ? new Set(f.options.map((o) => o.id)) : null;
}

// f: the field definition (site/org/schema.js FIELD[id]); ctx: {countries, sectors, year} or null (options not known)
export function canon(f, v, ctx = null) {
  const bad = (error) => ({ state: "malformed", c: "MALFORMED:" + JSON.stringify(v === undefined ? null : v), valid: false, error });
  const empty = { state: "empty", c: "", valid: true };
  if (v === undefined || v === null) return empty;
  switch (f.kind) {
    case "text": case "long": case "enum": case "country": case "url": {
      if (typeof v !== "string") return bad(f.kind === "url" ? "url" : f.kind === "enum" ? "enum" : f.kind === "country" ? "country" : "text");
      let s = canonText(v);
      if (!s) return empty;
      if (f.kind === "country") s = s.toUpperCase();
      if (f.kind === "url") {
        const t = /^[a-z][a-z0-9+.-]*:/i.test(s) ? s : "https://" + s;
        let u; try { u = new URL(t); } catch { return bad("url"); }
        if (!/^https?:$/.test(u.protocol) || !u.hostname.includes(".")) return { state: "value", c: u.href, valid: false, error: "url" };
        s = u.search || u.hash ? u.href : u.href.replace(/\/+$/, "");
        return { state: "value", c: s, valid: true };
      }
      if (f.kind === "text" || f.kind === "long") return { state: "value", c: s, valid: true };
      const opts = optionSet(f, ctx);
      const ok = !opts || opts.has(s);
      return { state: "value", c: s, valid: ok, ...(ok ? {} : { error: f.kind }), ...(opts ? {} : { unchecked: true }) };
    }
    case "int": case "year": {
      let n;
      if (typeof v === "number") n = v;
      else if (typeof v === "string") { const s = canonText(v); if (!s) return empty; if (!/^-?\d+$/.test(s)) return bad(f.kind); n = parseInt(s, 10); }
      else return bad(f.kind);
      if (!Number.isFinite(n) || !Number.isInteger(n)) return bad(f.kind);
      const lo = f.kind === "year" ? 1800 : 0, hi = f.kind === "year" ? ((ctx && ctx.year) || 2100) : (f.max || 1e9);
      const ok = n >= lo && n <= hi;
      return { state: "value", c: String(n), valid: ok, ...(ok ? {} : { error: f.kind }) };
    }
    case "bool": return typeof v === "boolean" ? { state: "value", c: String(v), valid: true } : bad("bool");
    case "multi": case "countries": {
      if (!Array.isArray(v) || v.some((x) => typeof x !== "string")) return bad("list");
      const items = [...new Set(v.map((x) => (f.kind === "countries" ? canonText(x).toUpperCase() : canonText(x))).filter(Boolean))].sort();
      if (!items.length) return empty;
      const opts = optionSet(f, ctx);
      const ok = !opts || items.every((x) => opts.has(x));
      return { state: "value", c: JSON.stringify(items), valid: ok && items.length <= 60, ...(ok ? (items.length <= 60 ? {} : { error: "list" }) : { error: "option" }), ...(opts ? {} : { unchecked: true }) };
    }
  }
  return bad("kind");
}

// Two values of one field are equivalent when both are empty, or both are structurally values with equal canonical
// forms. A malformed value is equivalent only to a byte-identical value (fail closed). Symmetric and transitive.
export function equivalent(f, a, b, ctx = null) {
  const x = canon(f, a, ctx), y = canon(f, b, ctx);
  if (x.state === "empty" && y.state === "empty") return true;
  if (x.state === "malformed" || y.state === "malformed") return x.state === y.state && JSON.stringify(a) === JSON.stringify(b);
  return x.state === y.state && x.c === y.c;
}

export const isEmptyValue = (f, v) => canon(f, v).state === "empty";

// SHA-256 of the canonical form, hex (the value hash of claims and confirmations). Synchronous, dependency-free.
export function valueHash(f, v, ctx = null) {
  const c = canon(f, v, ctx);
  return sha256Hex(f.id + "\u0001" + c.state + "\u0001" + c.c);
}

// Fields whose values are not equivalent between two profiles (semantic changes only).
export function changedFieldsCanon(fields, a, b, ctx = null) {
  const out = [];
  for (const f of fields) if (!equivalent(f, (a || {})[f.id], (b || {})[f.id], ctx)) out.push(f.id);
  return out;
}

// --- SHA-256 (FIPS 180-4), UTF-8 input, hex output ---
const K = new Uint32Array([0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
  0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d,
  0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a,
  0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2]);
export function sha256Hex(str) {
  const msg = new TextEncoder().encode(String(str));
  const len = msg.length, bitLen = len * 8;
  const n = (((len + 9 + 63) >> 6) << 6);
  const buf = new Uint8Array(n); buf.set(msg); buf[len] = 0x80;
  const dv = new DataView(buf.buffer);
  dv.setUint32(n - 8, Math.floor(bitLen / 0x100000000)); dv.setUint32(n - 4, bitLen >>> 0);
  const H = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
  const W = new Uint32Array(64);
  const r = (x, k) => (x >>> k) | (x << (32 - k));
  for (let o = 0; o < n; o += 64) {
    for (let i = 0; i < 16; i++) W[i] = dv.getUint32(o + i * 4);
    for (let i = 16; i < 64; i++) { const s0 = r(W[i - 15], 7) ^ r(W[i - 15], 18) ^ (W[i - 15] >>> 3), s1 = r(W[i - 2], 17) ^ r(W[i - 2], 19) ^ (W[i - 2] >>> 10); W[i] = (W[i - 16] + s0 + W[i - 7] + s1) >>> 0; }
    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) {
      const t1 = (h + (r(e, 6) ^ r(e, 11) ^ r(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + W[i]) >>> 0;
      const t2 = ((r(a, 2) ^ r(a, 13) ^ r(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
      h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    H[0] += a; H[1] += b; H[2] += c; H[3] += d; H[4] += e; H[5] += f; H[6] += g; H[7] += h;
  }
  return [...H].map((x) => x.toString(16).padStart(8, "0")).join("");
}
