// Quick setup of an organisation profile (December 2026): the review list, the guided interview and their texts.
// Plain ES module without page code, so test/org-onboarding.test.js can run it in Node.
//
// The review list groups what the sources propose by profile field. It never decides anything: each value is confirmed
// by the member, one at a time (POST /api/orgs/:id/claims/confirm, Remediation 12 R-01), or typed by the member (profile
// save, member_declared). A value the sources disagree on is shown with every source; none is pre-selected.

// Fields matching reads (site/org/rules.js), in the order a member is asked about them.
export const MATCH_FIELDS = ["orgType", "country", "activityAreas", "targetGroups", "yearEstablished", "employees", "volunteers", "euFunding", "erasmus", "partnerCountries", "previousProjects", "partnerships"];
export const REQUIRED_FIELDS = ["name", "orgType", "country"];

// Trust of a stored record (site/org/schema.js trustOfRecord vocabulary) to the label the member sees.
export const ADMITTED_TRUST = new Set(["member_declared", "member_confirmed", "registry_verified"]);

// Public e-mail providers: their domain is never offered as the organisation's website.
const PUBLIC_MAIL = new Set(["gmail.com", "googlemail.com", "yahoo.com", "yahoo.co.uk", "hotmail.com", "outlook.com", "live.com", "msn.com", "icloud.com", "me.com", "aol.com",
  "proton.me", "protonmail.com", "gmx.com", "gmx.de", "gmx.net", "web.de", "mail.ru", "yandex.ru", "yandex.com", "zoho.com", "eunet.rs", "open.telekom.rs", "sbb.rs", "mts.rs",
  "ptt.rs", "verat.net", "orion.rs", "beotel.rs", "neobee.net", "yubc.net", "ikomline.net", "medianis.net", "nadlanu.com", "abv.bg", "t-com.me", "t-online.de", "libero.it", "free.fr", "orange.fr", "wp.pl", "o2.pl", "seznam.cz", "freemail.hu"]);
// The website an organisation's e-mail address suggests (info@udruzenje.rs -> https://udruzenje.rs), or null.
export function websiteFromEmail(email) {
  const m = String(email || "").trim().toLowerCase().match(/^[^@\s]+@([a-z0-9.-]+\.[a-z]{2,})$/);
  if (!m) return null;
  const d = m[1].replace(/^(mail|email|smtp)\./, "");
  if (PUBLIC_MAIL.has(d) || /(^|\.)(gmail|yahoo|hotmail|outlook|icloud)\./.test(d)) return null;
  return "https://" + d;
}

// Where a value comes from, as a short label key (see TEXT.src).
export function sourceKind(kind) { return kind === "web" ? "web" : kind === "document" ? "document" : kind === "assistant" ? "assistant" : "other"; }
// The label of a stored value: who stands behind it.
export function trustLabel(trust, source) {
  if (trust === "member_declared") return "declared";
  if (trust === "member_confirmed") return source === "web" ? "confirmedWeb" : source === "document" ? "confirmedDoc" : source === "assistant" ? "confirmedAssistant" : "confirmed";
  if (trust === "registry_verified") return "registry";
  return "legacy";
}

// Equal for the review list: lists in any order, text without surrounding spaces and case (the server decides with
// site/org/canon.js equivalent; this only keeps an agreeing source from showing as a disagreement).
export function sameValue(a, b) {
  const n = (v) => (Array.isArray(v) ? [...v].map(String).sort().join("\u0001") : typeof v === "string" ? v.trim().replace(/\s+/g, " ").toLowerCase() : JSON.stringify(v ?? null));
  return n(a) === n(b);
}
const hasValue = (v) => !(v === undefined || v === null || v === "" || (Array.isArray(v) && !v.length));
const STATUS_ORDER = { ready: 0, conflict: 1, decide: 2, legacy: 3, missing: 4, skipped: 5, done: 6 };

// The review list.
//   fields:   schema FIELDS; groups: { section: [field ids] } (the profile form's sections)
//   profile:  the stored profile (values and _meta records); trustOf(record) -> trust level
//   view:     GET /api/orgs/:id/claims ({ claims, legacy, assistant })
//   skipped:  Set of field ids the member chose to skip (kept in the browser)
// Returns { sections: [{ id, items }], counts, essentials: { done, total }, required: { done, total }, ready }.
export function reviewModel({ fields, groups, profile, view, trustOf, skipped = new Set() }) {
  const F = Object.fromEntries(fields.map((f) => [f.id, f]));
  const meta = (profile && profile._meta) || {};
  const byField = new Map();
  const add = (fid) => { if (!byField.has(fid)) byField.set(fid, []); return byField.get(fid); };
  for (const c of (view && view.claims) || []) if (F[c.field]) add(c.field).push({ ...c, origin: "run" });
  for (const a of (view && view.assistant) || []) if (F[a.field]) add(a.field).push({ origin: "assistant", originId: a.originId, field: a.field, value: a.value, hash: a.hash, state: a.state, kind: "assistant", source: "assistant", evidence: (a.quotes || []).map((q) => (q && (q.quote || q.text)) || "").filter(Boolean).join(" … ").slice(0, 600) });
  const legacy = new Map(((view && view.legacy) || []).map((x) => [x.field, x]));
  const items = new Map();
  for (const f of fields) {
    const cur = profile ? profile[f.id] : undefined;
    const rec = meta[f.id];
    const trust = hasValue(cur) ? trustOf(rec) : null;
    const current = hasValue(cur) ? { value: cur, trust, source: (rec && rec.source) || null, sourceName: (rec && rec.sourceName) || null, label: trustLabel(trust, rec && rec.source) } : null;
    // Values the sources propose, one option per distinct value (the value hash), each with every source that states it.
    const opts = new Map();
    for (const c of byField.get(f.id) || []) {
      if (c.state === "rejected" || c.hash === undefined || c.value === undefined) continue;
      if (!opts.has(c.hash)) opts.set(c.hash, { hash: c.hash, value: c.value, claims: [], sources: [] });
      const o = opts.get(c.hash);
      o.claims.push(c);
      o.sources.push({ kind: sourceKind(c.kind), name: c.source || "", runId: c.origin === "run" ? c.originId : null, evidence: c.evidence || "", state: c.state, reason: c.reason || null, confirmed: !!c.confirmed, confidence: c.confidence || null });
    }
    const rejected = (byField.get(f.id) || []).filter((c) => c.state === "rejected").map((c) => ({ kind: sourceKind(c.kind), name: c.source || "", reason: c.reason || null }));
    let options = [...opts.values()].map((o) => {
      // the claim a Confirm sends: a pending one, from a document before a website before the assistant
      const rank = (c) => (c.kind === "document" ? 0 : c.kind === "web" ? 1 : 2);
      const pending = o.claims.filter((c) => c.state === "pending" && !c.confirmed).sort((a, b) => rank(a) - rank(b));
      const sameAsCurrent = !!(current && ADMITTED_TRUST.has(current.trust) && sameValue(o.value, current.value));
      return { ...o, confirmClaim: pending[0] || null, needsDecision: o.claims.some((c) => c.state === "decision_required"), stale: o.claims.every((c) => c.state === "stale"), sameAsCurrent };
    });
    // A value already admitted in the profile needs nothing more: its options are shown as agreeing sources only.
    const differing = options.filter((o) => !o.sameAsCurrent);
    const admitted = !!(current && ADMITTED_TRUST.has(current.trust));
    const distinct = differing.filter((o) => !o.stale);
    let status;
    if (skipped.has(f.id) && !admitted) status = "skipped";
    else if (admitted && !distinct.length) status = "done";
    else if (distinct.length + (admitted ? 1 : 0) > 1) status = "conflict";
    else if (distinct.length === 1 && distinct[0].confirmClaim) status = "ready";
    else if (distinct.length === 1 && distinct[0].needsDecision) status = "decide";
    else if (legacy.has(f.id) && !admitted) status = "legacy";
    else if (admitted) status = "done";
    else status = "missing";
    items.set(f.id, { field: f.id, kind: f.kind, status, current, options, rejected, legacy: legacy.get(f.id) || null,
      conflict: status === "conflict", essential: MATCH_FIELDS.includes(f.id), required: REQUIRED_FIELDS.includes(f.id) });
  }
  const sections = Object.entries(groups).map(([id, ids]) => ({ id, items: ids.filter((x) => items.has(x)).map((x) => items.get(x))
    .sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || (b.essential - a.essential)) }));
  const all = [...items.values()];
  const counts = {}; for (const i of all) counts[i.status] = (counts[i.status] || 0) + 1;
  const done = (i) => !!(i.current && ADMITTED_TRUST.has(i.current.trust));
  const ess = all.filter((i) => i.essential), req = all.filter((i) => i.required);
  return { sections, counts, items: Object.fromEntries(items),
    essentials: { done: ess.filter(done).length, total: ess.length },
    required: { done: req.filter(done).length, total: req.length },
    ready: req.every(done) };
}

// Sources that wait for the member's decision (which organisation they are about), from GET /extractions: the latest
// reading of each source, newest first.
export function sourcesToDecide(runs, profile) {
  const seen = new Set(), out = [];
  for (const r of runs || []) {
    const key = (r.fields && r.fields._key) || r.id;
    if (seen.has(key)) continue;
    seen.add(key);
    const dec = ((profile && profile._sources) || {})[key];
    const decidedHere = dec && dec.run === r.id;
    const state = r.identity && r.identity.decision;
    if (decidedHere && dec.decision !== "same") continue;             // related or another organisation: nothing to do
    if (decidedHere && dec.decision === "same" && (!state || state === "ok")) continue;
    out.push(r);
  }
  return out;
}

// The guided interview: what to ask when the sources left an important field empty. A field with a value, a pending
// suggestion, a legacy value (it is confirmed or replaced in the review list) or a skip is not asked.
export const INTERVIEW = [
  { field: "orgType", type: "choice" }, { field: "country", type: "country" }, { field: "geoScope", type: "choice" },
  { field: "targetGroups", type: "chips" }, { field: "activityAreas", type: "chips" },
  { field: "euFunding", type: "choice" }, { field: "erasmus", type: "choice" },
  { field: "yearEstablished", type: "number" }, { field: "employees", type: "number" }, { field: "volunteers", type: "number" },
  { field: "description", type: "text", prompt: "qDescription" }, { field: "previousProjects", type: "text", prompt: "qProjects" }, { field: "partnerships", type: "text", prompt: "qPartners" },
];
export function interviewPlan(model) {
  return INTERVIEW.filter((q) => { const i = model.items[q.field]; return i && (i.status === "missing"); });
}

// ---------------------------------------------------------------------------------------------------------------------
// Texts (English and Serbian Latin).
// Onboarding v2: the basics a member checks before the reading starts (name, country, organisation type, city), suggested
// from what the statute and the website's start page say about themselves. Pure text rules, no model. A suggestion is
// only shown: the member accepts or changes it, and only the member's choice is saved (profile save, member_declared).
const LATIN = { "А": "A", "Б": "B", "В": "V", "Г": "G", "Д": "D", "Ђ": "Đ", "Е": "E", "Ж": "Ž", "З": "Z", "И": "I", "Ј": "J", "К": "K", "Л": "L", "Љ": "Lj", "М": "M", "Н": "N", "Њ": "Nj", "О": "O", "П": "P", "Р": "R", "С": "S", "Т": "T", "Ћ": "Ć", "У": "U", "Ф": "F", "Х": "H", "Ц": "C", "Ч": "Č", "Џ": "Dž", "Ш": "Š" };
export const latinOf = (s) => String(s || "").replace(/[\u0400-\u04FF]/g, (c) => { const u = c.toUpperCase(), l = LATIN[u]; if (!l) return c; return c === u ? l : l.toLowerCase(); });
const QUOTES = /["„“”«»‘’']/g;
const cleanName = (x) => {
  let n = String(x || "").replace(QUOTES, "").replace(/\s+/g, " ").replace(/[\s.,;:–—-]+$/, "").trim();
  if (n.length < 3 || n.length > 160) return "";
  // ALL CAPS as written in a statute title: Title Case for the form (the member can change it)
  // ALL CAPS as written in a statute title ("UDRUŽENJA ZELENI MOST"): sentence case, as Serbian writes names; a single
  // word in capitals is an abbreviation and stays
  if (n === n.toUpperCase() && /\s/.test(n) && /\p{L}{4}/u.test(n)) n = n.charAt(0) + n.slice(1).toLowerCase();
  // a statute's title names the organisation in the genitive ("Statut udruženja ..."): the nominative for the form
  n = n.replace(/^(udru[zž]enj)a\b/i, "$1e").replace(/^(fondacij|asocijacij|organizacij|zadu[zž]bin|mre[zž])e\b/i, "$1a").replace(/^(savez)a\b/i, "$1");
  return n;
};
const NAME_RULES = [
  // "Naziv Udruženja je: Zeleni most", "Naziv udruženja glasi „Zeleni most“", "Udruženje nosi naziv: ..."
  /naziv (?:udru[zž]enja|fondacije|zadu[zž]bine|organizacije|saveza|asocijacije|mre[zž]e|ustanove|dru[sš]tva)(?: je| glasi|:)\s*:?\s*([^\n.;]{3,160})/i,
  /(?:udru[zž]enje|fondacija|zadu[zž]bina|organizacija|savez|asocijacija) (?:nosi|ima) naziv:?\s*([^\n.;]{3,160})/i,
  /(?:pun|puni|zvani[cč]ni) naziv[^:\n]{0,40}:\s*([^\n;]{3,160})/i,
  /the (?:full )?name of the (?:association|organi[sz]ation|foundation|network|union) (?:is|shall be):?\s*([^\n.;]{3,160})/i,
];
const TITLE_RULE = /^\s*statut\s+((?:udru[zž]enja|fondacije|zadu[zž]bine|saveza|asocijacije|mre[zž]e|organizacije)[^\n]{3,160})$/im;
const TYPE_RULES = [
  ["foundation", /\b(fondacij|zadu[zž]bin|foundation|stiftung)/i],
  ["social-enterprise", /\b(zadrug|cooperative|socijaln\p{L}* preduze)/iu],
  ["university", /\b(univerzitet|fakultet|university|faculty)/i],
  ["research", /\b(institut|institute|istra[zž]iva[cč]k)/i],
  ["school", /\b(osnovna [sš]kola|srednja [sš]kola|gimnazij|primary school|secondary school)/i],
  ["cultural", /\b(muzej|pozori[sš]t|galerij|bibliotek|museum|theatre|theater|library|ustanova kulture)/i],
  ["sme", /\b(d\.?o\.?o\.?|doo|a\.d\.|ltd|gmbh|llc)\b/i],
  ["ngo", /\b(udru[zž]enj|savez|asocijacij|mre[zž]a organizacija|association|verein|ngo|nvo|organizacij\p{L}* civilnog)/iu],
];
const COUNTRY_RULES = [["RS", /republi(?:ke|ka|ci) srbij|srbij[ae]|serbia/i], ["HR", /republi(?:ke|ka) hrvatsk|hrvatsk|croatia/i], ["BA", /bosn[ae] i hercegovin|bosnia/i], ["ME", /crn[ae] gor|montenegro/i], ["MK", /severn[ae] makedonij|north macedonia/i], ["SI", /slovenij|slovenia/i]];
export function suggestBasics({ statute = "", site = null } = {}) {
  const st = latinOf(statute).slice(0, 20000);
  const out = { name: "", nameFrom: "", country: "", countryFrom: "", orgType: "", otherNames: [] };
  for (const re of NAME_RULES) { const m = st.match(re); const n = m && cleanName(m[1]); if (n) { out.name = n; out.nameFrom = "statute"; break; } }
  if (!out.name) { const m = st.match(TITLE_RULE); const n = m && cleanName(m[1]); if (n) { out.name = n; out.nameFrom = "statute"; } }
  if (!out.name && site) {
    const short = cleanName(site.siteName) || cleanName(site.title), long = cleanName(site.longName);
    const n = long || short;
    if (n) { out.name = n; out.nameFrom = "website"; }
    if (long && short && short !== long && !out.otherNames.includes(short)) out.otherNames.push(short);
  }
  // the type from the name first ("Fondacija ..."), else from the legal form the statute states first ("Statut udruženja",
  // "Udruženje ... je ... udruženje"): the earliest match in its opening text, not a later mention of research or schools
  for (const [id, re] of TYPE_RULES) if (re.test(out.name)) { out.orgType = id; break; }
  if (!out.orgType) {
    let best = null;
    for (const [id, re] of TYPE_RULES) { const m = st.slice(0, 3000).match(re); if (m && (!best || m.index < best.i)) best = { id, i: m.index }; }
    if (best) out.orgType = best.id;
  }
  // other names the statute gives itself: the short name and the name in English ("Skraćeni naziv je: BOŠ", "Pun naziv
  // udruženja na engleskom jeziku je: Belgrade Open School"); offered for Other names, saved only if the member keeps them
  const others = [];
  for (const re of [/skra[cć]eni naziv(?: udru[zž]enja| fondacije| organizacije)?(?: je| glasi|:)\s*:?\s*([^\n.;,]{2,60})/gi, /naziv(?: udru[zž]enja| fondacije| organizacije)? na engleskom(?: jeziku)?(?: je| glasi|:)\s*:?\s*([^\n.;,]{3,120})/gi, /(?:short name|abbreviated name|name in english)(?: is|:)\s*:?\s*([^\n.;,]{2,120})/gi]) {
    for (const m of st.matchAll(re)) { const n = cleanName(m[1]); if (n && n !== out.name && !others.includes(n)) others.push(n); }
  }
  out.otherNames = [...new Set([...others, ...out.otherNames])].slice(0, 4);
  for (const [cc, re] of COUNTRY_RULES) if (re.test(st.slice(0, 20000))) { out.country = cc; out.countryFrom = "statute"; break; }
  if (!out.country && site && site.country) { out.country = site.country; out.countryFrom = "website"; }
  return out;
}

export const TEXT = {
  en: {
    nav: "Quick setup",
    createTitle: "Set up your organisation", createLede: "Tell us who you are. Eligible Calls then reads your website and your documents and prepares the profile; you check each value before it is used.",
    name: "Organisation name", country: "Country", orgType: "Organisation type", optional: "If you have them (optional)",
    website: "Website", regNo: "Registration number (matični broj or PIB)", oid: "EU PIC or Erasmus+ OID",
    websiteHint: (w) => `Your e-mail address suggests ${w}.`, useIt: "Use it",
    start: "Start", creating: "Creating the profile…", needName: "Enter the organisation's name.", needCountry: "Choose the country.", needType: "Choose the organisation type.",
    steps: { research: "Research", documents: "Documents", review: "Review", interview: "Questions" },
    stepOf: (n, m) => `Step ${n} of ${m}`,
    researchTitle: "We are reading your website", researchLede: "Your website's main pages, its About and Contact pages, and the documents it links to. Nothing is added to the profile yet.",
    noWebsite: "No website is entered. Add one to let us read it, or continue with your documents or a few questions.",
    addWebsite: "Website address", readWebsite: "Read the website", readAgain: "Read the website again", reading: "Reading…",
    readDone: (n) => `Read ${n} page${n === 1 ? "" : "s"}.`, readFail: "The website could not be read.", tryAgain: "Try again", alreadyRead: (t) => `Read ${t}.`,
    freeReading: "Reading for the first time uses your organisation's setup allowance, not your daily AI actions.",
    docsFound: "Documents on your website", docsFoundLede: "Read the ones that describe your organisation (statute, annual report, project reports). Each is read in your browser and not stored.",
    readDoc: "Read this document", docReading: "Reading the document…", docQueued: "The document is being read. You can continue meanwhile.", docFail: "This document could not be fetched.",
    startTitle: "Set up your organisation", startLede: "Add your website and your statute. The AI reads everything they say about your organisation: the website's pages, the important documents it links to (statute, registration, annual reports) and the whole statute. Then you confirm each value, one at a time.",
    startSite: "Website", startFiles: "Statute and other documents", startFilesNote: "PDF (text or scanned), DOCX, JPG, PNG, TIFF or TXT, in Cyrillic or Latin script, up to 5 files. They are read in your browser; the files are not stored.",
    startGo: "Start", startNeed: "Add your website or at least one document.", startManual: "No website and no statute? Enter the details yourself",
    readingFile: (i, n, name) => `Reading file ${i} of ${n}: ${name}…`, siteChecking: "Opening the website…", siteFailed: (why) => `The website could not be opened (${why}). You can continue; it can be read again later.`,
    basicsTitle: "Check the basics", basicsLede: "Found in your statute or on your website. The AI needs your organisation's name to tell your own statements from those about partners and donors, so check it first. Change anything that is wrong.",
    fromStatute: "from the statute", fromWebsite: "from the website", otherNamesNote: "Short names, abbreviations and the name in other languages help the AI recognise your organisation in your documents. Remove any that are not yours.", basicsGo: "Continue and read everything", basicsBack: "Back",
    allTitle: "Reading your sources", allLede: "This takes one to a few minutes. You can stay on this page; values appear on the Review step when the reading ends.",
    allWebsite: (n) => `Website: ${n} page${n === 1 ? "" : "s"} read.`, allWebsiteBusy: "Website: reading the pages…", allWebsiteLeft: (n) => ` ${n} page${n === 1 ? "" : "s"} did not fit or could not be read.`,
    allFile: (name) => `Document: ${name}`, allSiteDoc: (name) => `From your website: ${name}`, allWaiting: "waiting", allBusy: "reading…", allOk: "read", allFailed: (why) => `not read: ${why}`,
    allDone: "Reading finished. Check what was found and confirm each value.", allLeft: "Some sources could not be read now (for example because today's AI allowance is used). They stay listed on the Research step with \"Try again\"; read them later.", allGoReview: "Go to review", allLeftOrg: "another organisation was opened; read it from this list later",
    docDone: "Read. Its values are on the Review step.", docFailed: (why) => `Reading failed: ${why}`, docRetry: "Try again", readDocAgain: "Read again",
    docsTitle: "Add your documents", docsLede: "The documents that help most: statute (statut), APR registration extract, the latest annual or narrative report, a previous Erasmus+ or EU application. They are read in your browser and not stored.",
    upload: "Choose a file", uploadNote: "PDF (text or scanned), DOCX, TXT or images.", sourcesRead: "Sources read",
    noSources: "No sources yet.", next: "Continue", back: "Back", finishLater: "You can stop at any time: everything you confirm is saved, and the rest waits here.",
    reviewTitle: "Check what we found", reviewLede: "Each value is used only after you confirm it, one at a time. Edit a value to write your own, or skip it.",
    progress: (d, t) => `Fields for matching: ${d} of ${t} filled.`, readyNote: "The profile can be used for matching: name, type and country are set.", notReadyNote: "Matching needs at least the name, the organisation type and the country.",
    decideTitle: "Which organisation is this source about?", decideLede: "Values from a source can be confirmed after you say it is about your organisation. Compare what the source states with your profile.",
    inSource: "The source states", inProfile: "Your profile", nothingStated: "not stated",
    same: "It is our organisation", related: "A related organisation", different: "Another organisation",
    addName: (n) => `Add “${n}” as another name of our organisation`, addAbbr: (a) => `Add the abbreviation “${a}” as another name`, addNameNote: "Use this when the source writes your organisation's name differently: in another language, an older form or an abbreviation. It is saved as your own statement; every value still waits for your confirmation.",
    nameAdded: "The name is added. The website is read again with it.", nameAddedDoc: "The name is added. Read the document again so that its values are checked with this name.",
    leftOutHint: "If a source writes your organisation's name differently (another language, an abbreviation), add that name under Other names and read the source again: values it states about your organisation can then be confirmed.",
    st: { ready: "suggested", conflict: "sources disagree", decide: "waiting for your decision on the source", legacy: "older value, not confirmed", missing: "not found", skipped: "skipped", done: "in your profile" },
    src: { web: "website", document: "document", assistant: "profile assistant", other: "source" },
    lab: { declared: "entered by you", confirmedWeb: "confirmed by you, from the website", confirmedDoc: "confirmed by you, from a document", confirmedAssistant: "confirmed by you, from the assistant", confirmed: "confirmed by you", registry: "checked against a register", legacy: "older value, not confirmed" },
    from: "from", quote: "Show the quote", current: "In your profile:", conflictNote: "The sources give different values. Choose one, or write your own.",
    confirm: "Confirm", replace: "Use this instead of the current value", edit: "Edit", save: "Save as my own", cancel: "Cancel", skip: "Skip", unskip: "Ask me again",
    confirmed: "Confirmed.", saved: "Saved.", legacyConfirm: "Confirm this older value",
    missingNote: "None of your sources states this.", rejectedNote: (n) => `${n} value${n === 1 ? " was" : "s were"} left out (about another organisation, or not found in the source).`,
    staleNote: "Read under older rules: read the source again to confirm it.",
    allSections: { identity: "Identity", about: "Mission and activities", experience: "Experience", capacity: "Capacity and resources", partners: "Partnerships" },
    showDone: (n) => `Already in your profile (${n})`,
    interviewTitle: "A few questions", interviewLede: "Your sources do not state these. Answer what you can; everything is optional and saved as entered by you.",
    qDescription: "What does your organisation do, and why?", qProjects: "What have you done so far (activities, projects)?", qPartners: "Who do you work with (partners, networks)?",
    saveAnswers: "Save my answers", noQuestions: "Nothing important is missing.", answersSaved: (n) => `${n} answer${n === 1 ? "" : "s"} saved.`,
    doneTitle: "Your profile is ready for matching", doneLede: "You can come back to Quick setup at any time to check new suggestions.", openMatching: "Show the calls that fit",
    banner: "Finish setting up your profile: suggestions from your sources are waiting.", bannerGo: "Continue setup",
    errs: { page_unavailable: "The website did not answer.", robots_disallow: "The website does not allow automatic reading (robots.txt).", url_invalid: "This is not a valid web address.", url_not_allowed: "This address cannot be read.",
      page_empty: "The website has no readable text (it may need JavaScript).", pdf_upload_instead: "This address is a PDF: add it as a document instead.", ai_user_limit: "Today's AI actions are used up. Continue tomorrow, or answer the questions.",
      ai_resting: "The AI service has reached today's limit. Continue tomorrow; your answers and confirmations are saved.", ai_busy: "The AI service is busy. Try again in a minute.",
      document_unavailable: "The document could not be fetched from the website.", document_too_large: "The document is larger than 10 MB.", unsupported_type: "This is not a PDF or DOCX document.", not_listed: "This document is not on the list of your website.",
      replace_required: "Your profile already has another value.", legacy_field_locked: "This field holds an older value: confirm it or replace it.", version_conflict: "The profile changed meanwhile. The list was reloaded." },
  },
  sr: {
    nav: "Brzo podešavanje",
    createTitle: "Podesite profil organizacije", createLede: "Recite nam ko ste. Eligible Calls zatim čita vaš veb-sajt i vaša dokumenta i priprema profil; svaku vrednost proveravate pre nego što se koristi.",
    name: "Naziv organizacije", country: "Država", orgType: "Vrsta organizacije", optional: "Ako imate (opciono)",
    website: "Veb-sajt", regNo: "Matični broj ili PIB", oid: "EU PIC ili Erasmus+ OID",
    websiteHint: (w) => `Vaša e-mail adresa upućuje na ${w}.`, useIt: "Koristi",
    start: "Počni", creating: "Pravimo profil…", needName: "Upišite naziv organizacije.", needCountry: "Izaberite državu.", needType: "Izaberite vrstu organizacije.",
    steps: { research: "Pretraga", documents: "Dokumenta", review: "Provera", interview: "Pitanja" },
    stepOf: (n, m) => `Korak ${n} od ${m}`,
    researchTitle: "Čitamo vaš veb-sajt", researchLede: "Glavne stranice sajta, stranice „O nama” i „Kontakt” i dokumenta na koja sajt upućuje. U profil se još ništa ne upisuje.",
    noWebsite: "Veb-sajt nije upisan. Dodajte ga da bismo ga pročitali ili nastavite sa dokumentima ili sa nekoliko pitanja.",
    addWebsite: "Adresa veb-sajta", readWebsite: "Pročitaj veb-sajt", readAgain: "Pročitaj veb-sajt ponovo", reading: "Čitamo…",
    readDone: (n) => `Pročitano stranica: ${n}.`, readFail: "Veb-sajt nije mogao da se pročita.", tryAgain: "Pokušaj ponovo", alreadyRead: (t) => `Pročitano ${t}.`,
    freeReading: "Prvo čitanje koristi dodatak vaše organizacije za podešavanje, a ne vaše dnevne AI radnje.",
    docsFound: "Dokumenta na vašem veb-sajtu", docsFoundLede: "Pročitajte ona koja opisuju vašu organizaciju (statut, godišnji izveštaj, izveštaji o projektima). Svako se čita u vašem pregledaču i ne čuva se.",
    readDoc: "Pročitaj ovaj dokument", docReading: "Čitamo dokument…", docQueued: "Dokument se čita. U međuvremenu možete da nastavite.", docFail: "Ovaj dokument nije mogao da se preuzme.",
    startTitle: "Podesite profil organizacije", startLede: "Dodajte veb-sajt i statut. AI čita sve što oni govore o vašoj organizaciji: stranice veb-sajta, važna dokumenta na koja sajt upućuje (statut, rešenje o registraciji, godišnje izveštaje) i ceo statut. Zatim potvrđujete svaku vrednost, jednu po jednu.",
    startSite: "Veb-sajt", startFiles: "Statut i druga dokumenta", startFilesNote: "PDF (tekst ili sken), DOCX, JPG, PNG, TIFF ili TXT, ćirilica ili latinica, do 5 datoteka. Čitaju se u vašem pregledaču; datoteke se ne čuvaju.",
    startGo: "Počni", startNeed: "Dodajte veb-sajt ili bar jedan dokument.", startManual: "Nemate ni veb-sajt ni statut? Unesite podatke sami",
    readingFile: (i, n, name) => `Čitanje datoteke ${i} od ${n}: ${name}…`, siteChecking: "Otvaranje veb-sajta…", siteFailed: (why) => `Veb-sajt nije moguće otvoriti (${why}). Možete nastaviti; može se pročitati kasnije.`,
    basicsTitle: "Proverite osnovne podatke", basicsLede: "Pronađeno u vašem statutu ili na veb-sajtu. AI-ju je potreban naziv vaše organizacije da bi razlikovao vaše izjave od izjava o partnerima i donatorima, zato ga prvo proverite. Promenite sve što nije tačno.",
    fromStatute: "iz statuta", fromWebsite: "sa veb-sajta", otherNamesNote: "Skraćeni nazivi, skraćenice i naziv na drugim jezicima pomažu AI-ju da prepozna vašu organizaciju u dokumentima. Uklonite one koji nisu vaši.", basicsGo: "Nastavi i pročitaj sve", basicsBack: "Nazad",
    allTitle: "Čitanje izvora", allLede: "Ovo traje od jednog do nekoliko minuta. Možete ostati na ovoj stranici; vrednosti se pojavljuju u koraku Provera kada se čitanje završi.",
    allWebsite: (n) => `Veb-sajt: pročitano stranica: ${n}.`, allWebsiteBusy: "Veb-sajt: čitanje stranica…", allWebsiteLeft: (n) => ` Stranica koje nisu stale ili nisu pročitane: ${n}.`,
    allFile: (name) => `Dokument: ${name}`, allSiteDoc: (name) => `Sa vašeg veb-sajta: ${name}`, allWaiting: "čeka", allBusy: "čita se…", allOk: "pročitano", allFailed: (why) => `nije pročitano: ${why}`,
    allDone: "Čitanje je završeno. Pregledajte šta je pronađeno i potvrdite svaku vrednost.", allLeft: "Neki izvori sada nisu mogli da se pročitaju (na primer jer je današnji AI limit iskorišćen). Ostaju na spisku u koraku Pretraga sa dugmetom \"Pokušaj ponovo\"; pročitajte ih kasnije.", allGoReview: "Idi na proveru", allLeftOrg: "otvorena je druga organizacija; pročitajte ga kasnije sa ovog spiska",
    docDone: "Pročitan. Njegove vrednosti su u koraku Provera.", docFailed: (why) => `Čitanje nije uspelo: ${why}`, docRetry: "Pokušaj ponovo", readDocAgain: "Pročitaj ponovo",
    docsTitle: "Dodajte svoja dokumenta", docsLede: "Najviše pomažu: statut, izvod iz APR-a, poslednji godišnji ili narativni izveštaj, ranija prijava za Erasmus+ ili EU. Čitaju se u vašem pregledaču i ne čuvaju se.",
    upload: "Izaberite fajl", uploadNote: "PDF (tekst ili skeniran), DOCX, TXT ili slike.", sourcesRead: "Pročitani izvori",
    noSources: "Još nema izvora.", next: "Nastavi", back: "Nazad", finishLater: "Možete da prekinete kad god želite: sve što potvrdite je sačuvano, a ostalo vas čeka ovde.",
    reviewTitle: "Proverite šta smo pronašli", reviewLede: "Svaka vrednost se koristi tek kada je potvrdite, jednu po jednu. Izmenite vrednost da biste upisali svoju ili je preskočite.",
    progress: (d, t) => `Polja za usklađenost: popunjeno ${d} od ${t}.`, readyNote: "Profil može da se koristi za usklađenost: naziv, vrsta i država su upisani.", notReadyNote: "Za usklađenost su potrebni bar naziv, vrsta organizacije i država.",
    decideTitle: "O kojoj organizaciji govori ovaj izvor?", decideLede: "Vrednosti iz izvora mogu da se potvrde kada kažete da se izvor odnosi na vašu organizaciju. Uporedite šta izvor navodi sa vašim profilom.",
    inSource: "Izvor navodi", inProfile: "Vaš profil", nothingStated: "nije navedeno",
    same: "To je naša organizacija", related: "Povezana organizacija", different: "Druga organizacija",
    addName: (n) => `Dodaj „${n}” kao drugi naziv naše organizacije`, addAbbr: (a) => `Dodaj skraćenicu „${a}” kao drugi naziv`, addNameNote: "Koristite ovo kada izvor drugačije piše naziv vaše organizacije: na drugom jeziku, u starijem obliku ili kao skraćenicu. Čuva se kao vaša izjava; svaka vrednost i dalje čeka vašu potvrdu.",
    nameAdded: "Naziv je dodat. Veb-sajt se ponovo čita sa njim.", nameAddedDoc: "Naziv je dodat. Ponovo pročitajte dokument da bi se njegove vrednosti proverile sa ovim nazivom.",
    leftOutHint: "Ako izvor drugačije piše naziv vaše organizacije (na drugom jeziku, skraćenicu), dodajte taj naziv u polje Drugi nazivi i ponovo pročitajte izvor: vrednosti koje navodi o vašoj organizaciji tada mogu da se potvrde.",
    st: { ready: "predlog", conflict: "izvori se ne slažu", decide: "čeka vašu odluku o izvoru", legacy: "ranija vrednost, nije potvrđena", missing: "nije pronađeno", skipped: "preskočeno", done: "u vašem profilu" },
    src: { web: "veb-sajt", document: "dokument", assistant: "asistent za profil", other: "izvor" },
    lab: { declared: "upisali ste", confirmedWeb: "potvrdili ste, sa veb-sajta", confirmedDoc: "potvrdili ste, iz dokumenta", confirmedAssistant: "potvrdili ste, od asistenta", confirmed: "potvrdili ste", registry: "provereno u registru", legacy: "ranija vrednost, nije potvrđena" },
    from: "iz", quote: "Prikaži navod", current: "U vašem profilu:", conflictNote: "Izvori navode različite vrednosti. Izaberite jednu ili upišite svoju.",
    confirm: "Potvrdi", replace: "Koristi ovo umesto sadašnje vrednosti", edit: "Izmeni", save: "Sačuvaj kao svoje", cancel: "Otkaži", skip: "Preskoči", unskip: "Pitaj me ponovo",
    confirmed: "Potvrđeno.", saved: "Sačuvano.", legacyConfirm: "Potvrdi ovu raniju vrednost",
    missingNote: "Nijedan vaš izvor ovo ne navodi.", rejectedNote: (n) => `Izostavljeno vrednosti: ${n} (odnose se na drugu organizaciju ili nisu pronađene u izvoru).`,
    staleNote: "Pročitano po ranijim pravilima: pročitajte izvor ponovo da biste potvrdili.",
    allSections: { identity: "Osnovni podaci", about: "Misija i aktivnosti", experience: "Iskustvo", capacity: "Kapaciteti i resursi", partners: "Partnerstva" },
    showDone: (n) => `Već u vašem profilu (${n})`,
    interviewTitle: "Nekoliko pitanja", interviewLede: "Vaši izvori ovo ne navode. Odgovorite na ono što možete; sve je opciono i čuva se kao vaš unos.",
    qDescription: "Čime se vaša organizacija bavi i zašto?", qProjects: "Šta ste do sada radili (aktivnosti, projekti)?", qPartners: "Sa kim sarađujete (partneri, mreže)?",
    saveAnswers: "Sačuvaj odgovore", noQuestions: "Ništa važno ne nedostaje.", answersSaved: (n) => `Sačuvano odgovora: ${n}.`,
    doneTitle: "Vaš profil je spreman za usklađenost", doneLede: "U Brzo podešavanje možete da se vratite kad god želite da proverite nove predloge.", openMatching: "Prikaži odgovarajuće konkurse",
    banner: "Završite podešavanje profila: predlozi iz vaših izvora čekaju.", bannerGo: "Nastavi podešavanje",
    errs: { page_unavailable: "Veb-sajt se nije odazvao.", robots_disallow: "Veb-sajt ne dozvoljava automatsko čitanje (robots.txt).", url_invalid: "Ovo nije ispravna veb-adresa.", url_not_allowed: "Ova adresa ne može da se pročita.",
      page_empty: "Veb-sajt nema tekst koji može da se pročita (možda zahteva JavaScript).", pdf_upload_instead: "Ova adresa je PDF: dodajte je kao dokument.", ai_user_limit: "Današnje AI radnje su potrošene. Nastavite sutra ili odgovorite na pitanja.",
      ai_resting: "AI servis je dostigao današnje ograničenje. Nastavite sutra; vaši odgovori i potvrde su sačuvani.", ai_busy: "AI servis je zauzet. Pokušajte ponovo za minut.",
      document_unavailable: "Dokument nije mogao da se preuzme sa veb-sajta.", document_too_large: "Dokument je veći od 10 MB.", unsupported_type: "Ovo nije PDF ili DOCX dokument.", not_listed: "Ovaj dokument nije na spisku vašeg veb-sajta.",
      replace_required: "Vaš profil već ima drugu vrednost.", legacy_field_locked: "Ovo polje ima raniju vrednost: potvrdite je ili zamenite.", version_conflict: "Profil se u međuvremenu promenio. Spisak je ponovo učitan." },
  },
};
// A text in the page language: ot("sr")("st.ready"), ot("en")("progress", 3, 12).
export function ot(lang) {
  const dict = TEXT[lang === "sr" ? "sr" : "en"];
  return (key, ...args) => {
    const v = key.split(".").reduce((o, k) => (o && typeof o === "object" ? o[k] : undefined), dict);
    return typeof v === "function" ? v(...args) : v === undefined ? "" : v;
  };
}
