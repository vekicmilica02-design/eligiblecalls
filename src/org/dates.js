// Dates written in project texts (English and Serbian, Latin script), and which of them are already past.
// Used by the Project Generator (src/org/projects.js) and the ideation agent (src/org/ideas.js): the model is told
// today's date, and every past date it still writes is flagged, never silently replaced.

const fold = (s) => String(s ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "dj");

// Month names with Serbian case endings ("mart", "marta", "martu") and short forms ("Mar", "Sept").
// The whole word must match: "Maybe" and "Marketing" are not months.
const MONTHS = ["jan(uary|uar(a|u|om|e)?)?", "feb(ruary|ruar(a|u|om|e)?)?", "mar(ch|t(a|u|om|e)?)?", "apr(il(a|u|om|e)?)?", "(may|maj(a|u|om|e)?)",
  "jun(e|a|u|om)?", "jul(y|a|u|om)?", "(aug(ust)?|avg(ust(a|u|om|e)?)?)", "sep(t|tember|tembar|tembr(a|u|om))?", "o[ck]t(ober|obar|obr(a|u|om))?",
  "nov(ember|embar|embr(a|u|om))?", "de[cz](ember|embar|embr(a|u|om))?"].map((x) => new RegExp(`^${x}$`));
export const monthOf = (w) => { const f = fold(w); const i = MONTHS.findIndex((re) => re.test(f)); return i < 0 ? null : i + 1; };

const WORD = "([A-Za-zČčĆćŠšŽžĐđ]{3,12})";
const YEAR = "(20\\d\\d)";
// Every date in a text: { y, m, text }. m is the last month the date can mean: a year alone is December, a quarter
// its last month, so "2026" or "Q4 2026" is not past during 2026.
// A date after "since", "founded", "osnovano", "još od" and the like is the organisation's history, not a plan: it is
// read (so no shorter date is found inside it) but not returned.
const HISTORY = /\b(since|founded|established|registered|osnovan\w*|registrovan\w*|osnivanj\w*|još od|jos od)\b[^.;:!?]{0,20}$/i;
export function datesIn(s) {
  const t = String(s ?? ""), out = [], taken = [];
  const add = (y, m, text, at) => { if (!HISTORY.test(t.slice(Math.max(0, at - 40), at))) out.push({ y, m, text }); taken.push([at, at + text.length]); };
  const free = (at, len) => !taken.some(([a, b]) => at < b && at + len > a);
  // A range of months before one year: "mart-avgust 2026", "March to June 2027".
  for (const m of t.matchAll(new RegExp(`\\b${WORD}\\s*(?:[-–‑]|to|do)\\s*${WORD}\\.?\\s+${YEAR}\\b`, "g"))) {
    const a = monthOf(m[1]), b = monthOf(m[2]);
    if (a && b) add(+m[3], a, m[0], m.index);
  }
  for (const m of t.matchAll(new RegExp(`\\b${WORD}\\.?\\s+${YEAR}\\b`, "g"))) { const mo = monthOf(m[1]); if (mo && free(m.index, m[0].length)) add(+m[2], mo, m[0], m.index); }
  for (const m of t.matchAll(/\b(\d{1,2})\.\s?(\d{1,2})\.\s?(20\d\d)\b/g)) if (+m[2] >= 1 && +m[2] <= 12 && free(m.index, m[0].length)) add(+m[3], +m[2], m[0], m.index);
  for (const m of t.matchAll(/\b(20\d\d)-(\d{2})(?:-\d{2})?\b/g)) if (+m[2] >= 1 && +m[2] <= 12 && free(m.index, m[0].length)) add(+m[1], +m[2], m[0], m.index);
  for (const m of t.matchAll(/\bQ([1-4])\s*(20\d\d)\b/g)) if (free(m.index, m[0].length)) add(+m[2], 3 * +m[1], m[0], m.index);
  for (const m of t.matchAll(/\b([1-4])\.\s*kvartal\w*\s+(20\d\d)\b/gi)) if (free(m.index, m[0].length)) add(+m[2], 3 * +m[1], m[0], m.index);
  // A year alone ("do kraja 2025. godine", "by 2025"). A span of years ("1900-2020") is history, not a plan.
  for (const m of t.matchAll(/\b(20\d\d)\b/g)) {
    if (!free(m.index, 4)) continue;
    const before = t.slice(Math.max(0, m.index - 6), m.index), after = t.slice(m.index + 4, m.index + 10);
    if (/\d{4}\s*[-–‑]\s*$/.test(before) || /^\s*[-–‑]\s*\d{4}/.test(after)) continue;
    add(+m[1], 12, m[1], m.index);
  }
  return out;
}

// The dates in a text that are already past on the day of `now` (ms): before the current month.
export function pastDates(text, now) {
  const d = new Date(now), cur = d.getUTCFullYear() * 12 + d.getUTCMonth() + 1;
  return datesIn(text).filter((x) => x.y * 12 + x.m < cur).map((x) => x.text);
}

// Today's date for a prompt: "30 November 2026 (2026-11-30)".
const EN_MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export function todayLine(now) {
  const d = new Date(now);
  return `${d.getUTCDate()} ${EN_MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()} (${d.toISOString().slice(0, 10)})`;
}
