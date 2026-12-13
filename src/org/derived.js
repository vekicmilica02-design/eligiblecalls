// Remediation 12 (review F-08): whether a text is derived from a generated text. Authorship is never inferred from a
// text difference: a one-character, spacing, punctuation, capitalisation or word-order edit, a partial replacement, or
// a generated text with the member's words added keeps the generated origin. Only a text that shares little with the
// generated one (a rewrite) is the member's own. Measured on words (letters and digits, case and diacritics folded):
//   jaccard     = shared words / all words of both;
//   containment = share of the generated text's words found in the new text.
// Derived when jaccard >= 0.5 or containment >= 0.8.
const words = (t) => String(t || "").normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
export function similarity(newText, generatedText) {
  const a = new Set(words(newText)), g = new Set(words(generatedText));
  if (!a.size || !g.size) return { jaccard: 0, containment: 0 };
  let shared = 0;
  for (const w of g) if (a.has(w)) shared++;
  return { jaccard: shared / (a.size + g.size - shared), containment: shared / g.size };
}
export function derivedFrom(newText, generatedText) {
  const s = similarity(newText, generatedText);
  return s.jaccard >= 0.5 || s.containment >= 0.8;
}
