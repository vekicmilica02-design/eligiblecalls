// Geographic focus of a call: some calls fund work in one region outside the applicant's country ("Renewable Energy
// Valleys in Africa"). Read from the call's title only, where the focus is stated; the call text names many places in
// passing. Used by the matching rules (site/org/rules.js) and by the idea prompts (src/org/ideas.js).
//
// countries: countries of the region that the profile's country lists can hold (site/data/taxonomy.json covers
// Europe only). words: names that show a profile or an idea is about the region (folded: lower case, no diacritics).
const fold = (s) => String(s ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "dj");

const REGIONS = [
  { id: "africa", en: "Africa", sr: "Afrika", title: /\bafrica(n)?\b/i, not: /african swine fever/i, countries: [],
    words: /\b(africa\w*|afrik\w*|african union|kenya\w*|keni\w*|nigeria\w*|nigerij\w*|ghana\w*|gan[aei]\b|ethiopia\w*|etiopij\w*|egypt\w*|egip\w*|morocc\w*|marok\w*|tunisia\w*|tunis\w*|algeria\w*|alzir\w*|senegal\w*|tanzania\w*|tanzanij\w*|uganda\w*|rwanda\w*|ruand\w*|south africa|juzn\w* afrik\w*|cameroon|kamerun\w*|cote d.?ivoire|obala slonovace|mozambi\w*|zambia\w*|zambij\w*|namibia\w*|namibij\w*|botswana|angola|sahel\w*)\b/ },
  { id: "latam", en: "Latin America and the Caribbean", sr: "Latinska Amerika i Karibi", title: /\b(latin america\w*|caribbean)\b/i, countries: [],
    words: /\b(latin\w* americ\w*|latinsk\w* amerik\w*|caribbean|karib\w*|brazil\w*|brazil|mexic\w*|meksik\w*|chile\w*|cile\b|argentin\w*|colombia\w*|kolumbij\w*|peru\w*)\b/ },
  { id: "westernBalkans", en: "the Western Balkans", sr: "Zapadni Balkan", title: /\bwestern balkans?\b/i, countries: ["AL", "BA", "XK", "ME", "MK", "RS"],
    words: /\b(western balkans?|zapadn\w* balkan\w*)\b/ },
  { id: "ukraine", en: "Ukraine", sr: "Ukrajina", title: /\bukrain\w*\b/i, countries: ["UA"], words: /\b(ukrain\w*|ukrajin\w*)\b/ },
  { id: "southMed", en: "the South Mediterranean", sr: "Južni Mediteran", title: /\bsouth(ern)? mediterranean\b/i, countries: [],
    words: /\b(south\w* mediterranean|juzn\w* mediteran\w*|egypt\w*|egip\w*|morocc\w*|marok\w*|tunisia\w*|tunis\w*|algeria\w*|alzir\w*|leban\w*|liban\w*|jordan\w*|jordan|israel\w*|izrael\w*|palestin\w*|libya\w*|libij\w*)\b/ },
  { id: "mediterranean", en: "the Mediterranean", sr: "Mediteran", title: /\bmediterranean\b/i, not: /biogeographical/i, countries: ["ES", "FR", "IT", "MT", "SI", "HR", "BA", "ME", "AL", "GR", "TR", "CY"],
    words: /\b(mediterranean|mediteran\w*|sredozem\w*)\b/ },
  { id: "blackSea", en: "the Black Sea", sr: "Crno more", title: /\bblack sea\b/i, not: /biogeographical/i, countries: ["BG", "RO", "UA", "GE", "TR"], words: /\b(black sea|crn\w* mor\w*)\b/ },
  { id: "arctic", en: "the Arctic", sr: "Arktik", title: /\barctic\b/i, countries: ["SE", "FI", "NO", "IS", "DK", "FO"], words: /\b(arctic|arktik\w*|arktick\w*)\b/ },
];
export const REGION = Object.fromEntries(REGIONS.map((r) => [r.id, r]));

// The region a call's work is about, or null. c: a call of the browser data (title) or of the server index (t).
export function callRegion(c) {
  const title = String((c && (c.title || c.t)) || "");
  return REGIONS.find((r) => r.title.test(title) && !(r.not && r.not.test(title))) || null;
}

// Whether a text names the region (its name or one of its countries).
export const mentionsRegion = (text, region) => !!region && region.words.test(fold(text));

// Whether the organisation already works in or with the region: its country, its partners' countries, or the region
// named in what the profile says about its work and partnerships.
const PROFILE_TEXT = ["description", "mission", "objectives", "previousProjects", "fundingDetails", "partnerships", "expertise"];
export function profileInRegion(p, region) {
  if (!region || !p) return false;
  if (p.country && region.countries.includes(p.country)) return true;
  if ((p.partnerCountries || []).some((x) => region.countries.includes(x))) return true;
  return mentionsRegion(PROFILE_TEXT.map((k) => p[k] || "").join(" "), region);
}
