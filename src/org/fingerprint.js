// Keyed fingerprints of document text (security remediation 5, F6; revised in remediation 6, 5 December 2026).
//
// The profile assistant may use a passage of a document only when the server recorded that text when it read the
// document (src/org/extract.js extractFromText) and the document's identity was checked (src/org/doctrust.js). The text
// itself is not stored: the server keeps, per part of a document, a tag of every run of five consecutive folded words.
//
// Construction:
//   - master key: the server secret ORG_FINGERPRINT_KEY, base64url of 32 random bytes (decodeKey below). It is read only
//     here, never sent to the page, never logged and never stored. Without a valid key no fingerprint is made or checked:
//     document passages are refused (fail closed). There is no fallback key and no fallback to an unkeyed hash.
//   - run key: HMAC-SHA-256(master, "eligiblecalls|org-doc-fingerprint|v3|" + organisation + "|" + document key + "|" + run).
//     Tags made for one organisation, document or run are therefore unrelated to tags of any other.
//   - tag of a word run: HMAC-SHA-256(run key, "w|" + the five folded words), first 96 bits, base64url (16 characters).
//   - part seal: HMAC-SHA-256(run key, "p|" + part + "|" + part count + "|" + characters read + "|" + SHA-256 of the tags);
//     boundary seal: HMAC-SHA-256(run key, "b|" + part before the boundary + "|" + part count + "|" + SHA-256 of its tags).
//     Tags are used only with a valid seal and a matching digest, so they cannot be moved to another part, count or run.
//   - key check: HMAC-SHA-256(run key, "k|key-check"), stored with the run, so the page state reflects a changed key.
// Folding (matchKey: Latin script, lower case, no diacritics, compatibility forms; personal data removed as in scrub) is
// the same when tags are made and when they are checked (passageWords below).
//
// HMAC-SHA-256 is computed in plain JavaScript (src/org/hmac.js) with the key's inner and outer states computed once per
// run, because a passage is checked word run by word run and one asynchronous WebCrypto call per run would cost more CPU
// time than the free plan allows; the digests of whole tag strings use WebCrypto when it is available.

import { matchKey, scrub } from "./extract.js";   // used at call time only (the two modules import each other)
import { Hmac, sha256, b64url, hex } from "./hmac.js";
export { Hmac, sha256 };

export const FP_VERSION = 3;
export const SHINGLE = 5;
export const TAG_CHARS = 16;
const EDGE = SHINGLE;   // words kept at each end of a part, for the runs that cross into the next part (one more for a word cut in two)

// ---------- keys (remediation 6, A5-8) ----------
// ORG_FINGERPRINT_KEY is base64url (RFC 4648 section 5, no padding) of exactly 32 bytes from a cryptographically secure
// random generator: 43 characters of A-Z a-z 0-9 - _, the last one canonical. Generate it with
//   openssl rand 32 | base64 | tr '+/' '-_' | tr -d '='
// Anything else is refused (null: nothing is fingerprinted or accepted, fail closed), with no fallback and no derived
// key: a missing value, another type, another length or alphabet, padding, a non-canonical last character, or decoded
// bytes that cannot come from such a generator (fewer than 16 distinct byte values; 32 random bytes have fewer with a
// probability far below one in a billion). The format check cannot prove randomness: a value made from a password or a
// repeated pattern with enough distinct bytes passes, so the deployment note requires the command above.
const B64I = Object.fromEntries([..."ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_"].map((c, i) => [c, i]));
export function decodeKey(v) {
  if (typeof v !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(v)) return null;
  const out = new Uint8Array(32);
  let acc = 0, bits = 0, o = 0;
  for (const ch of v) {
    acc = (acc << 6) | B64I[ch]; bits += 6;
    if (bits >= 8) { bits -= 8; if (o < 32) out[o++] = (acc >>> bits) & 255; acc &= (1 << bits) - 1; }
  }
  if (o !== 32 || acc !== 0) return null;   // 43 characters carry 258 bits: the last 2 must be zero (canonical)
  if (new Set(out).size < 16) return null;
  return out;
}
export function masterKey(env) {
  const k = decodeKey(env && env.ORG_FINGERPRINT_KEY);
  return k ? new Hmac(k) : null;
}
export function runHmac(master, { org, key, run }) {
  if (!master || !org || !key || !run) return null;
  return new Hmac(master.mac(`eligiblecalls|org-doc-fingerprint|v${FP_VERSION}|${org}|${key}|${run}`));
}
// A check value of the run key, stored with the run: it tells the page, without reading any tag, whether the run's
// fingerprints were made under the key the server has now (src/org/doctrust.js documentStates).
export const keyCheck = (rh) => hex(rh.mac("k|key-check"));

// ---------- word runs ----------
export const passageWords = (t) => matchKey(scrub(String(t || ""))).split(/[^a-z0-9]+/).filter(Boolean);
function tagsOfWords(rh, w, out) {
  for (let i = 0; i + SHINGLE <= w.length; i++) out.add(rh.tag("w|" + w[i] + " " + w[i + 1] + " " + w[i + 2] + " " + w[i + 3] + " " + w[i + 4]));
  return out;
}
// Tags of every run of five words of a text (a Set of 16-character strings). A text of fewer than five words has none.
export const tagsOf = (rh, text) => tagsOfWords(rh, passageWords(text), new Set());
// Tags of a passage in order, one at a time, so a check can stop at the first run that was not recorded.
export function* passageTagIter(rh, words) {
  for (let i = 0; i + SHINGLE <= words.length; i++) yield rh.tag("w|" + words[i] + " " + words[i + 1] + " " + words[i + 2] + " " + words[i + 3] + " " + words[i + 4]);
}
export const passageTags = (rh, text) => [...passageTagIter(rh, passageWords(text))];
export const packTags = (set) => [...set].sort().join("");
export function unpackTags(s, into = new Set()) {
  const t = typeof s === "string" ? s : "";
  for (let i = 0; i + TAG_CHARS <= t.length; i += TAG_CHARS) into.add(t.slice(i, i + TAG_CHARS));
  return into;
}
// Membership in a packed, sorted tag string, by binary search (no Set is built).
export function hasTag(packed, tag) {
  let lo = 0, hi = packed.length / TAG_CHARS - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1, x = packed.substr(mid * TAG_CHARS, TAG_CHARS);
    if (x === tag) return true;
    if (x < tag) lo = mid + 1; else hi = mid - 1;
  }
  return false;
}

// ---------- part and boundary records (version 3) ----------
// A part: {t: packed tags, h: SHA-256 of t (hex), chars, m: seal}; m = HMAC(run key, "p|part|count|chars|h").
// A boundary between parts n and n+1: {t, h, m}; m = HMAC(run key, "b|n|count|h"), holding the runs of five words that
// start in the last four words of part n and end in part n+1 (remediation 6, A5-12). The seal covers h, so checking a
// seal reads only h and m; t is checked against h (SHA-256) before it is used.
const constEq = (a, b) => { if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };
export const partSeal = (rh, { part, of, chars, h }) => hex(rh.mac(`p|${part}|${of}|${chars}|${h}`));
export const boundarySeal = (rh, { after, of, h }) => hex(rh.mac(`b|${after}|${of}|${h}`));
// The same record, with the digest of the tag string computed by WebCrypto when it is there (native SHA-256; the
// extraction request uses this one).
const digestHex = async (t) => {
  const subtle = globalThis.crypto && globalThis.crypto.subtle;
  return subtle ? hex(new Uint8Array(await subtle.digest("SHA-256", new TextEncoder().encode(t)))) : hex(sha256(t));
};
export async function partRecordAsync(rh, { part, of, text }) {
  const w = passageWords(text);
  const t = packTags(tagsOfWords(rh, w, new Set()));
  const chars = String(text).length, h = await digestHex(t);
  return { rec: { t, h, chars, m: partSeal(rh, { part, of, chars, h }) }, edge: { head: w.slice(0, EDGE), tail: w.slice(-EDGE) } };
}
export function partRecord(rh, { part, of, text }) {
  const w = passageWords(text);
  const t = packTags(tagsOfWords(rh, w, new Set()));
  const chars = String(text).length, h = hex(sha256(t));
  return { rec: { t, h, chars, m: partSeal(rh, { part, of, chars, h }) }, edge: { head: w.slice(0, EDGE), tail: w.slice(-EDGE) } };
}
export function boundaryRecord(rh, { after, of, tail, head, joined = false }) {
  const t0 = (tail || []).slice(-EDGE), h0 = (head || []).slice(0, EDGE);
  if (!t0.length || !h0.length) return null;
  // A part cut inside a word (the last character of one part and the first of the next are letters or digits): the two
  // pieces are one word of the text, and a passage across the boundary contains the whole word.
  const w = joined ? [...t0.slice(0, -1), t0[t0.length - 1] + h0[0], ...h0.slice(1)] : [...t0, ...h0];
  const split = joined ? t0.length - 1 : t0.length;   // the first index of the next part (the joined word: in both)
  const out = new Set();
  for (let i = 0; i + SHINGLE <= w.length; i++) {
    const crosses = joined ? i <= split && i + SHINGLE > split : i < split && i + SHINGLE > split;
    if (crosses) out.add(rh.tag("w|" + w.slice(i, i + SHINGLE).join(" ")));
  }
  if (!out.size) return null;
  const t = packTags(out), h = hex(sha256(t));
  return { t, h, m: boundarySeal(rh, { after, of, h }) };
}
// ---------- own-sentence records (remediation 8, A7-4) ----------
// The sentences of a part that belong to the organisation (src/org/subject.js attributeSentences: status "subject"), as
// tags of their whole folded wording: HMAC(run key, "s|" + the sentence's words), first 96 bits, the same tag format as
// the word runs. Per part a record {t, h, m}, m = HMAC(run key, "o|part|count|h"); per boundary between two parts the
// sentences that run across it, {t, h, m}, m = HMAC(run key, "ob|n|count|h"). The assistant releases a sentence of a
// passage only when its tag is in the record of a released part or boundary (src/org/doctrust.js ownSegments): a sentence
// that names another organisation, names both, or whose organisation is unclear is never released as the organisation's
// own, and neither is a fragment of a sentence.
export const sentenceTag = (rh, words) => rh.tag("s|" + words.join(" "));
export const ownSeal = (rh, { part, of, h }) => hex(rh.mac(`o|${part}|${of}|${h}`));
export const ownBoundarySeal = (rh, { after, of, h }) => hex(rh.mac(`ob|${after}|${of}|${h}`));
export function ownRecord(rh, { part, of, tags }) {
  const t = packTags(tags), h = hex(sha256(t));
  return { t, h, m: ownSeal(rh, { part, of, h }) };
}
export function ownBoundaryRecord(rh, { after, of, tags }) {
  if (!tags || !tags.size) return null;
  const t = packTags(tags), h = hex(sha256(t));
  return { t, h, m: ownBoundarySeal(rh, { after, of, h }) };
}
export const ownSealOk = (rh, { part, of, rec }) => !!(rh && rec && typeof rec.h === "string" && constEq(ownSeal(rh, { part, of, h: rec.h }), rec.m));
export const ownBoundarySealOk = (rh, { after, of, rec }) => !!(rh && rec && typeof rec.h === "string" && constEq(ownBoundarySeal(rh, { after, of, h: rec.h }), rec.m));

// ---------- member-confirmable sentences and member confirmations (remediation 9, A7-4) ----------
// The sentences of a part whose organisation the server could not establish ("ambiguous": no positive evidence), as
// tags (the same sentenceTag): per part a record {t, h, m}, m = HMAC(run key, "q|part|count|h"). Only a sentence in
// this record can be confirmed by a member (src/org/api.js); a sentence of another organisation, a mixed sentence, a
// fragment or a sentence the server did not read never can.
// Remediation 12 final (audit F-09): a website reading's page record (n, the attestable sentences s and the own sentences
// o) is sealed with the reading's run key like a document's records, so a page record changed in the database is no record.
// Remediation 12 final (independent audit): the seal also covers the page address (u), which the assistant names in the
// model input; a page record whose address was changed in the row is skipped like one whose sentences were changed.
export const pageSeal = (rh, { n, u, s, o }) => hex(rh.mac(`pg|${n}|` + hex(sha256(JSON.stringify([typeof u === "string" ? u : null, s, o])))));
export const pageSealOk = (rh, pg) => !!(rh && pg && Number.isInteger(pg.n) && Array.isArray(pg.s) && Array.isArray(pg.o) && typeof pg.m === "string" && constEq(pageSeal(rh, pg), pg.m));
export const candSeal = (rh, { part, of, h }) => hex(rh.mac(`q|${part}|${of}|${h}`));
export function candRecord(rh, { part, of, tags }) {
  const t = packTags(tags), h = hex(sha256(t));
  return { t, h, m: candSeal(rh, { part, of, h }) };
}
export const candSealOk = (rh, { part, of, rec }) => !!(rh && rec && typeof rec.h === "string" && constEq(candSeal(rh, { part, of, h: rec.h }), rec.m));
// A member's confirmation that one sentence of one part of one reading is about the organisation:
// {part, tag, rev, anchors, by, at, n, m}. m = HMAC(run key, "mc|" + the other values): the run key binds the
// organisation, the source key and the reading (src/org/fingerprint.js runHmac); part and tag bind the exact sentence
// (its whole folded wording); rev and anchors bind the profile's identity revision and anchors at the moment of the
// confirmation (a changed identity voids it); by and at name the member and the time; n is a random nonce. Made only
// by the server after an authenticated member's request (src/org/api.js); never read from a request.
// nm: a digest of the organisation's names the attribution used (src/org/doctrust.js namesDigest): any change of a
// name, trusted or not, voids the confirmation too.
const mcText = (r) => ["mc", r.part, r.tag, r.rev, r.anchors, r.nm, r.by, r.at, r.n].join("|");
export function memberConfirmation(rh, { part, tag, rev, anchors, nm, by, at, n }) {
  const r = { part, tag, rev, anchors, nm, by, at, n };
  return { ...r, m: hex(rh.mac(mcText(r))) };
}
export const memberConfirmationOk = (rh, r) => !!(rh && r && Number.isInteger(r.part) && typeof r.tag === "string" && r.tag.length === TAG_CHARS && Number.isInteger(r.rev)
  && typeof r.anchors === "string" && typeof r.nm === "string" && typeof r.by === "string" && Number.isFinite(r.at) && typeof r.n === "string" && typeof r.m === "string" && constEq(hex(rh.mac(mcText(r))), r.m));

// ---------- sentences with another verdict (remediation 10, A8-6) ----------
// The wordings of a part that stand there at least once with a verdict other than "subject" (unclear, mixed or another
// organisation's), as sentence tags: per part a record {t, h, m}, m = HMAC(run key, "x|part|count|h"). A sentence tag is
// released (src/org/doctrust.js ownSegments) only when no part of the reading holds the same wording with another
// verdict, except where a member confirmed that very occurrence: the release cannot pick the one verdict that suits a
// passage taken from elsewhere.
export const otherSeal = (rh, { part, of, h }) => hex(rh.mac(`x|${part}|${of}|${h}`));
export function otherRecord(rh, { part, of, tags }) {
  const t = packTags(tags), h = hex(sha256(t));
  return { t, h, m: otherSeal(rh, { part, of, h }) };
}
export const otherSealOk = (rh, { part, of, rec }) => !!(rh && rec && typeof rec.h === "string" && constEq(otherSeal(rh, { part, of, h: rec.h }), rec.m));

// ---------- the attribution of an extracted value (remediation 10, A8-7) ----------
// When the server reads a source it seals, for every extracted value, the verdict on the organisation its quote belongs
// to (own) together with the field, the parts, the value, the quote and the organisation's names the attribution read
// (nm, a digest): om = HMAC(run key, "fo|…"). The run key binds the organisation, the source and the reading. At
// application (src/org/api.js applyRun) a value counts as the organisation's only when its seal holds for the current
// names; a value whose stored verdict, value, quote or parts changed, or one read under other names, is reviewed by a
// member.
export const namesDigestOf = (names) => hex(sha256([...new Set((names || []).filter((x) => typeof x === "string" && x.trim()).map((x) => x.trim()))].sort().join("\u0001"))).slice(0, 32);
// The seal is stored on the value as om, with the names digest it was made under as onm.
const fieldText = (id, e) => ["fo", id, String(e.own), (Array.isArray(e.parts) ? e.parts : []).join(","), hex(sha256(JSON.stringify(e.value === undefined ? null : e.value))), hex(sha256(String(e.evidence || ""))), String(e.onm)].join("|");
export function sealFieldOwn(rh, id, e, nm) {
  if (!rh || !e || typeof e !== "object" || typeof e.own !== "string") { if (e && typeof e === "object") { delete e.om; delete e.onm; } return; }
  e.onm = nm;
  e.om = hex(rh.mac(fieldText(id, e)));
}
export const fieldOwnSealOk = (rh, id, e) => !!(rh && e && typeof e.om === "string" && typeof e.own === "string" && typeof e.onm === "string" && constEq(hex(rh.mac(fieldText(id, e))), e.om));

// Seal checks that read only h and m.
export const partSealOk = (rh, { part, of, rec }) => !!(rh && rec && Number.isInteger(rec.chars) && typeof rec.h === "string" && constEq(partSeal(rh, { part, of, chars: rec.chars, h: rec.h }), rec.m));
export const boundarySealOk = (rh, { after, of, rec }) => !!(rh && rec && typeof rec.h === "string" && constEq(boundarySeal(rh, { after, of, h: rec.h }), rec.m));
// The tags of a sealed record, checked against its digest. WebCrypto's SHA-256 when it is there (Workers, Node), the
// plain implementation otherwise.
export async function tagsMatchDigest(t, h) {
  if (typeof t !== "string" || t.length % TAG_CHARS) return false;
  return constEq(await digestHex(t), h);
}
