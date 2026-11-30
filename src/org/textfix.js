// Small corrections and checks on generated project texts (Project Generator, ideation agent).

// The river Morava declined as if it were the village "Moravci" (a real place, so only the river's own context is
// corrected): "reka Moravci" → "reka Morava", "reke Moravci" → "reke Morave", "na reci Moravci" → "na reci Moravi".
const RIVER = [
  [/\b(reka|Reka)\s+Moravci\b/g, "$1 Morava"],
  [/\b(reke|Reke)\s+Moravci\b/g, "$1 Morave"],
  [/\b(reci|Reci)\s+Moravci\b/g, "$1 Moravi"],
  [/\b(rekom|Rekom)\s+Moravci\b/g, "$1 Moravom"],
  [/\b(reku|Reku)\s+Moravci\b/g, "$1 Moravu"],
];
export function fixPlaceNames(text) {
  let t = String(text ?? "");
  for (const [re, to] of RIVER) t = t.replace(re, to);
  return t;
}

// A text that names one specific institution ("University of Novi Sad", "univerzitet u Čačku", "Gradska biblioteka
// Čačak", "National Institute of Public Health", "ministarstvo prosvete") rather than a type of partner ("research
// institute, Serbia", "public water agency"). Used to mark such names as unverified when the member or the profile did
// not give them.
// Under the "i" flag a \p{Lu} test would also accept lower case, so only the first letter of each kind word is made
// case-free here.
const cf = (w) => `[${w[0].toUpperCase()}${w[0]}]${w.slice(1)}`;
const KINDS = ["univerzitet\\w*", "university", "fakultet\\w*", "faculty", "institut\\w*", "institute", "ministarstv\\w*", "ministry", "agencij\\w*", "agency",
  "zavod\\w*", "biblioteka", "biblioteke", "library", "centar", "centre", "center", "muzej\\w*", "museum", "komor\\w*", "chamber"];
const KIND = `(?:${KINDS.map(cf).join("|")})`;
const KIND_CAP = `(?:${KINDS.map((w) => w[0].toUpperCase() + w.slice(1)).join("|")})`;
const NAMED = [
  new RegExp(`\\b${KIND}\\s+(?:of|u|in|iz|na)\\s+\\p{Lu}`, "u"),                // University of Novi Sad, univerzitet u Čačku
  new RegExp(`\\b${KIND}\\s+\\p{Lu}\\p{Ll}`, "u"),                               // biblioteka Čačak (a capitalised name right after)
  new RegExp(`\\p{Lu}\\p{L}+\\s+(?:\\p{Lu}\\p{L}+\\s+)*${KIND_CAP}\\b`, "u"),          // National Institute, European Soil Data Centre
  new RegExp(`\\b(?:${cf("ministarstv\\w*")}|${cf("ministry")})\\s+(?:of\\s+|za\\s+)?\\p{L}{4,}`, "u"),   // a ministry is always one specific body
];
export function namedInstitution(text) {
  const t = String(text ?? "");
  return NAMED.some((re) => re.test(t));
}
