// Call-specific mandatory requirements, each quoted from an official text. A rule only adds checks;
// country eligibility stays in the call data (ingest/build.py). Add a rule only with its source sentence.
//
// match(call) -> boolean; info: facts the generic checks use (minCountries); checks(profile, call) -> [check]

const GUIDE_KA220 = "https://erasmus-plus.ec.europa.eu/programme-guide/part-b/key-action-2/cooperation-partnerships";
const GUIDE_KA210 = "https://erasmus-plus.ec.europa.eu/programme-guide/part-b/key-action-2/small-scale-partnerships";
const chk = (id, result, code, params = {}) => ({ id, result, code, params, source: "call-rule" });

// "legally established at least 2 years before the application deadline": only the year is in the profile,
// so a difference of exactly 2 calendar years cannot be decided.
function established(p, c, years, quote, url) {
  if (!p.yearEstablished) return chk("established", "missing", "rule.established.missing", { years, quote, url, fields: ["yearEstablished"] });
  const dy = +String(c.nextDeadline || "").slice(0, 4);
  const diff = dy - p.yearEstablished;
  if (diff > years) return chk("established", "pass", "rule.established.pass", { years, year: p.yearEstablished, quote, url });
  if (diff < years) return chk("established", "fail", "rule.established.fail", { years, year: p.yearEstablished, deadline: c.nextDeadline, quote, url });
  return chk("established", "unknown", "rule.established.date", { years, year: p.yearEstablished, deadline: c.nextDeadline, quote, url });
}

const Q_KA220_EST = "In order to be eligible, applicant/coordinator organisations must have been legally established at least 2 years before the application deadline.";
const Q_ENGO = "the applicant coordinator must be a European NGO active in the field of education and training or youth.";
// MEDIA schemes open only to one kind of company (call fiche, section 6 "Eligible participants").
const MEDIA_KIND = {
  DEVSLATE: "prod", CODEV: "prod", TVONLINE: "prod", DEVVGIM: "games", FILMDIST: "dist", FILMSALES: "sales", FILMOVE: "sales",
};
const MEDIA_QUOTE = {
  prod: "Applicants must be independent European audiovisual production companies. An audiovisual production company is a company whose main objective and activity is audiovisual production.",
  games: "be European video game production companies, XR studios or audiovisual production companies.",
  dist: "be European companies active in the audiovisual sector as cinema / theatrical distributor. This shall be the principal activity of the company or division of the company.",
  sales: "be a European Sales Agent, i.e. a European company acting as an intermediary agent for the producer",
};
const Q_PCP = "A minimum of two beneficiaries must be independent legal entities that are public procurers, each established in a different Member State or Associated Country. The suppliers of the solutions are not beneficiaries but subcontractors.";
const Q_COFUND = "A programme of activities established or implemented by legal entities managing or funding R&I programmes";
const GUIDE_CBHE = "https://erasmus-plus.ec.europa.eu/programme-guide/part-b/key-action-2/capacity-building-higher-education";
const GUIDE_CBVET = "https://erasmus-plus.ec.europa.eu/programme-guide/part-b/key-action-2/capacity-building-vet";
const Q_CBHE = "only higher education institutions (HEIs) or organisations of HEIs can be coordinators of a CBHE application.";
const Q_CBVET = "The coordinator must be an organisation active in VET.";
const GA_HORIZON = "https://ec.europa.eu/info/funding-tenders/opportunities/docs/2021-2027/horizon/wp-call/2026-2027/wp-15-general-annexes_horizon-2026-2027_en.pdf";
const COMPANY_TYPES = new Set(["sme", "startup", "company", "social-enterprise"]);
const PUBLIC_TYPES = new Set(["public-authority", "public-body"]);

export const CALL_RULES = [
  {
    id: "erasmus-ka220",
    match: (c) => c.erasmusAction === "KA220" || /^ERASMUS-(EDU|YOUTH)-\d{4}-PCOOP-ENGO/.test(c.id) || /^ERASMUS-SPORT-\d{4}-SCP$/.test(c.id),
    info: { minCountries: 3 },
    checks: (p, c) => [established(p, c, 2, Q_KA220_EST, GUIDE_KA220)],
  },
  {
    id: "erasmus-ka210",
    match: (c) => c.erasmusAction === "KA210" || /^ERASMUS-SPORT-\d{4}-SSCP$/.test(c.id),
    info: { minCountries: 2 },
    checks: () => [],
  },
  {
    id: "erasmus-engo",
    match: (c) => /^ERASMUS-(EDU|YOUTH)-\d{4}-PCOOP-ENGO/.test(c.id),
    checks: () => [chk("europeanNgo", "unknown", "rule.engo", { quote: Q_ENGO, url: GUIDE_KA220 })],
  },
  {
    // European Universities and the European Degree action are for higher education institutions (call objective).
    id: "erasmus-heis",
    match: (c) => /^ERASMUS-EDU-\d{4}-(EUR-UNIV|EUED)\b/.test(c.id),
    checks: (p, c) => {
      const m = String(c.description || "").match(/[^.]*higher education institutions[^.]*\./i);
      const quote = m ? m[0].trim().slice(0, 400) : "";
      if (!p.orgType) return [chk("heis", "missing", "rule.heis.missing", { quote, fields: ["orgType"] })];
      return [p.orgType === "university" ? chk("heis", "pass", "rule.heis.pass", { quote }) : chk("heis", "warn", "rule.heis.warn", { quote })];
    },
  },
  {
    // Capacity building in higher education and in VET: the coordinator must be a higher education institution (CBHE)
    // or an organisation active in VET (CB-VET). Other organisations can still take part as partners.
    id: "erasmus-cb-coordinator",
    match: (c) => /^ERASMUS-EDU-\d{4}-(CBHE|CB-VET)-/.test(c.id),
    checks: (p, c) => {
      const he = /-CBHE-/.test(c.id);
      const params = { quote: he ? Q_CBHE : Q_CBVET, url: he ? GUIDE_CBHE : GUIDE_CBVET, kind: he ? "hei" : "vet" };
      if (!p.orgType) return [chk("coordType", "missing", "rule.cbcoord.missing", { ...params, fields: ["orgType"] })];
      if (p.orgType === (he ? "university" : "vet")) return [chk("coordType", "pass", "rule.cbcoord.pass", params)];
      return [he ? chk("coordType", "warn", "rule.cbcoord.partner", params) : chk("coordType", "unknown", "rule.cbcoord.check", params)];
    },
  },
  {
    // MEDIA company schemes: only the kind of company the call names may apply (production companies, video game
    // and XR studios, cinema distributors or sales agents). A cultural centre, NGO or university cannot, however well
    // its activities match.
    id: "media-companies",
    match: (c) => /^CREA-MEDIA-\d{4}-([A-Z]+)/.test(c.id) && !!MEDIA_KIND[c.id.match(/^CREA-MEDIA-\d{4}-([A-Z]+)/)[1]],
    checks: (p, c) => {
      const kind = MEDIA_KIND[c.id.match(/^CREA-MEDIA-\d{4}-([A-Z]+)/)[1]];
      const params = { kind, quote: MEDIA_QUOTE[kind], url: c.url || "" };
      if (!p.orgType) return [chk("mediaCompany", "missing", "rule.media.missing", { ...params, fields: ["orgType"] })];
      return [COMPANY_TYPES.has(p.orgType) ? chk("mediaCompany", "unknown", "rule.media.check", params) : chk("mediaCompany", "fail", "rule.media.fail", params)];
    },
  },
  {
    // Pre-commercial procurement and public procurement of innovative solutions: at least two beneficiaries are public
    // procurers, and the companies that develop or supply the solutions are not beneficiaries but subcontractors
    // (Horizon Europe General Annexes B and D).
    id: "pcp-procurers",
    match: (c) => (c.typesOfAction || []).some((t) => /^HORIZON-(PCP|PPI)\b/.test(String(t))),
    checks: (p) => {
      const params = { quote: Q_PCP, url: GA_HORIZON };
      if (!p.orgType) return [chk("procurer", "missing", "rule.procurer.missing", { ...params, fields: ["orgType"] })];
      if (PUBLIC_TYPES.has(p.orgType)) return [chk("procurer", "pass", "rule.procurer.public", params)];
      return [chk("procurer", COMPANY_TYPES.has(p.orgType) ? "warn" : "unknown", COMPANY_TYPES.has(p.orgType) ? "rule.procurer.supplier" : "rule.procurer.other", params)];
    },
  },
  {
    // Programme co-fund actions are carried out by entities that manage or fund research and innovation programmes
    // (ministries, funding agencies, regional programme owners), not by the organisations those programmes fund
    // (Horizon Europe General Annex B). The profile cannot say whether an organisation runs such a programme.
    id: "cofund-programme-owners",
    match: (c) => (c.typesOfAction || []).some((t) => /^HORIZON-COFUND\b/.test(String(t))),
    checks: (p) => {
      const params = { quote: Q_COFUND, url: GA_HORIZON };
      if (!p.orgType) return [chk("programmeOwner", "missing", "rule.cofund.missing", { ...params, fields: ["orgType"] })];
      return [chk("programmeOwner", PUBLIC_TYPES.has(p.orgType) || p.orgType === "research" ? "unknown" : "warn", "rule.cofund.check", params)];
    },
  },
];
export { GUIDE_KA210, GUIDE_KA220 };
// The same official sentences, for the public assistant's call data (src/core.js).
export const ROLE_QUOTES = { MEDIA_KIND, MEDIA_QUOTE, Q_PCP, Q_COFUND, GA_HORIZON };
