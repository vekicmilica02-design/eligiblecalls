// Words that state an area of activity or a target group, in English and Serbian (Latin, folded: no diacritics,
// dj for đ). Used by src/org/extract.js to check every item of a list field against its quote: a model can quote one
// sentence about young people and list "young people" and "adult learners"; only the item the quote states is kept.
// It also finds areas the model left out when a sentence of the source states them in so many words ("obnovljivi
// izvori energije" is energy, whatever the model chose). A word ending in * matches any word starting with it.

// Target groups (site/org/schema.js TARGET_GROUPS)
const GROUPS = {
  children: ["child*", "kids", "deca", "dece", "decu", "deci", "decom", "decij*", "decj*", "decak*", "dete", "detet*", "ucenik*", "ucenic*", "pupil*", "predskolsk*", "osnovac*"],
  youth: ["youth", "young people", "young person*", "adolescen*", "mladi", "mladih", "mladima", "mlade", "mladez*", "omladin*", "tinejdzer*", "teenager*"],
  students: ["student*"],
  adults: ["adult*", "odrasl*", "lifelong learning", "celozivotn* ucenj*", "obrazovanj* odraslih"],
  teachers: ["teacher*", "educator*", "nastavnik*", "nastavnic*", "prosvetn* radnik*", "vaspitac*", "vaspitaci*", "edukator*", "profesor*"],
  "youth-workers": ["youth worker*", "youth leader*", "omladinsk* radnik*", "omladinsk* radnic*", "omladinsk* lider*"],
  "fewer-opportunities": ["fewer opportunities", "manj* mogucnost*", "disadvantaged", "socijalno ugrozen*", "ugrozen*", "marginaliz*", "vulnerable", "ranjiv*", "poverty", "siromas*", "socijaln* iskljucen*"],
  disabilities: ["disabilit*", "disabled", "invaliditet*", "invalid*", "hendikep*", "posebn* potreb*", "smetnj* u razvoju"],
  women: ["women", "woman", "girls", "zena", "zene", "zenama", "zenu", "zenski", "zensk*", "devojk*", "devojcic*", "gender", "rodn* ravnopravnost*"],
  minorities: ["minorit*", "manjin*", "roma", "romi", "roma*", "romsk*", "ethnic*", "etnick*"],
  migrants: ["migrant*", "refugee*", "izbeglic*", "izbeglisk*", "azilant*", "asylum", "raseljen*", "displaced"],
  elderly: ["elderly", "older people", "older person*", "senior*", "starij*", "stare osobe", "penzioner*", "treceg doba"],
  unemployed: ["unemploy*", "nezaposl*", "job seeker*", "trazioc* posla"],
  rural: ["rural*", "ruraln*", "selo", "sela", "selima", "seosk*", "seoskih"],
  artists: ["artist*", "umetnik*", "umetnic*", "umetnick*", "cultural professional*", "kulturn* radnik*", "stvaralac*", "stvaraoc*", "writer*", "pisc*", "pisac*"],
  researchers: ["researcher*", "istrazivac*", "scientist*", "naucnik*", "naucnic*"],
  smes: ["sme*", "msp", "entrepreneur*", "preduzetni*", "mal* i srednj*", "small business*", "privredni*", "compan*", "preduzec*"],
  "public-sector": ["public sector", "public administration", "civil servant*", "javn* sektor*", "javn* uprav*", "drzavn* sluzben*", "lokaln* samouprav*", "public authorit*", "organ* vlasti"],
  "civil-society": ["civil society", "ngo*", "nvo", "udruzenj*", "organizacij* civilnog drustva", "cso*", "nevladin*"],
  "general-public": ["general public", "citizens", "gradjan*", "gradjanstv*", "javnost*", "sir* javnost*", "local communit*", "lokaln* zajednic*", "community", "zajednic*"],
};
// Areas of activity (site/data/taxonomy.json sectors). Ids shared with a target group (youth, smes, civil-society)
// accept the words of both lists.
const AREAS = {
  culture: ["cultur*", "kultur*", "art", "arts", "umetnost*", "umetnick*", "festival*", "pozorist*", "theatre", "muzik*", "music", "knjizevn*", "literat*", "museum*", "muzej*"],
  film: ["film*", "kinematograf*", "cinema*", "bioskop*", "dokumentar*"],
  tv: ["television", "televizij*", "tv"],
  media: ["media", "medij*", "novinar*", "journalis*", "izdavast*", "publishing"],
  "creative-industries": ["creative industr*", "kreativn* industrij*", "creative sector*", "kreativn* sektor*"],
  architecture: ["architectur*", "arhitektur*", "urbanizam", "urbanist*"],
  design: ["design*", "dizajn*"],
  digital: ["digital*", "digitaln*", "digitaliz*", "information technolog*", "informacion* tehnolog*", "ikt", "ict"],
  it: ["software", "softver*", "programiranj*", "programming", "racunar*", "computer*", "computing"],
  ai: ["artificial intelligence", "vestack* inteligencij*", "machine learning", "masinsk* ucenj*"],
  cybersecurity: ["cyber*", "sajber*", "informacion* bezbednost*", "information security"],
  innovation: ["innovat*", "inovac*", "inovativ*"],
  research: ["research*", "istrazivan*", "istrazivack*", "naucn*", "nauk*", "science", "scientific*"],
  education: ["educat*", "obrazovanj*", "obrazovn*", "edukac*", "edukativ*", "training*", "obuk*", "skol*", "school*", "ucenj*", "learning", "skills", "vestin*", "nastav*"],
  youth: ["youth", "young people", "mladi", "mladih", "mladima", "omladin*"],
  "social-inclusion": ["social inclusion", "socijaln* inkluzij*", "socijaln* ukljucivanj*", "inkluzij*", "inclusion", "socijaln* zastit*", "social protection", "socijaln* usluga*", "social service*"],
  employment: ["employment", "zaposljavanj*", "zaposlenost*", "trzist* rada", "labour market", "labor market", "radn* mest*", "jobs"],
  "human-rights": ["human rights", "ljudsk* prav*", "equality", "ravnopravnost*", "diskriminac*", "discrimination", "rodn* ravnopravnost*", "gender equality"],
  democracy: ["democra*", "demokrat*", "vladavin* prava", "rule of law", "izborn*", "election*", "ucesc* gradjana", "civic*"],
  "civil-society": ["civil society", "civiln* drustv*", "civilnog sektora", "nevladin*"],
  justice: ["justice", "pravosudj*", "pravn* pomoc*", "legal aid", "sudsk*"],
  security: ["security", "bezbednost*", "sigurnost*", "safety", "prevencij* kriminal*", "crime prevention"],
  defence: ["defence", "defense", "odbran*", "vojn*", "military"],
  health: ["health*", "zdravlj*", "zdravstven*", "medical", "medicin*", "bolest*", "disease*", "prevencij* bolest*", "mental health", "mentaln* zdravlj*"],
  environment: ["environment*", "zivotn* sredin*", "ekolog*", "ecolog*", "zastit* prirod*", "nature", "prirod*", "biodivers*", "zagadj*", "pollution", "otpad*", "waste", "reciklaz*", "recycl*", "voda", "vode", "vodama", "vodn*", "vodotok*", "water*"],
  climate: ["climate", "klim*", "klimatsk*", "emisij*", "emission*", "ugljen*", "carbon"],
  energy: ["energy", "energij*", "energetsk*", "energetik*", "obnovljiv* izvor*", "renewable*", "solar*", "solarn*", "fotonapon*", "photovoltaic*", "wind", "vetroelektr*", "biomas*", "biogas*", "geoterm*", "geotherm*", "toplotn* pump*", "heat pump*"],
  sustainability: ["sustainab*", "odrziv*", "circular*", "cirkular*"],
  food: ["food", "hran*", "agricultur*", "poljoprivred*", "farm*", "farmer*", "voce", "voca", "vocar*", "vocn*", "povrc*", "ratarst*", "stocarst*", "agro*", "ruraln* razvoj*", "rural development"],
  transport: ["transport*", "saobracaj*", "mobility", "mobilnost*", "prevoz*", "bicikl*", "cycling"],
  cities: ["city", "cities", "grad", "gradov*", "urban*", "municipal*", "opstin*", "lokaln* samouprav*"],
  "regional-dev": ["regional development", "regionaln* razvoj*", "local development", "lokaln* razvoj*", "rural development", "ruraln* razvoj*", "teritorijal*", "territorial"],
  "intl-cooperation": ["international cooperation", "medjunarodn* saradnj*", "cross border", "prekogranic*", "regionaln* saradnj*", "regional cooperation", "evropsk* integracij*", "european integration"],
  entrepreneurship: ["entrepreneur*", "preduzetni*", "business*", "biznis*", "poslovanj*", "privred*"],
  startups: ["startup*", "start up*", "startap*", "start-up*"],
  smes: ["sme*", "msp", "mal* i srednj* preduzec*", "small and medium"],
};

// Terms that are clear enough on their own to add an area the model did not list, when a sentence of the source
// contains them (a source that "promotes renewable energy sources" works in energy).
const STRONG = {
  energy: ["obnovljiv* izvor* energij*", "renewable energy", "energetsk* efikasnost*", "energy efficien*", "energetsk* zajednic*", "energy communit*", "energetsk* siromast*", "energy poverty", "solarn* energij*", "solar energy", "fotonapon*", "photovoltaic*", "energetsk* tranzicij*", "energy transition"],
  environment: ["zastit* zivotn* sredin*", "environmental protection", "zastit* prirod*", "nature protection", "ocuvanj* biodiverzitet*", "biodiversity"],
  climate: ["klimatsk* promen*", "climate change", "klimatsk* akcij*", "climate action"],
  "social-inclusion": ["socijaln* inkluzij*", "social inclusion", "socijaln* ukljucivanj*"],
  education: ["neformaln* obrazovanj*", "non formal education", "obrazovanj* odraslih", "adult education"],
  culture: ["kulturn* nasledj*", "cultural heritage", "savremen* umetnost*", "contemporary art"],
};

function pattern(list) {
  const alt = list.map((p) => p.trim().split(/\s+/).map((w) => (w.endsWith("*") ? w.slice(0, -1).replace(/[^a-z0-9]/g, "") + "[a-z0-9]*" : w.replace(/[^a-z0-9]/g, ""))).join(" "));
  return new RegExp(" (?:" + alt.join("|") + ")(?= )");
}
const T = { ...GROUPS };
for (const [k, v] of Object.entries(AREAS)) T[k] = [...new Set([...(T[k] || []), ...v])];
const RE = Object.fromEntries(Object.entries(T).map(([k, v]) => [k, pattern(v)]));
const STRONG_RE = Object.fromEntries(Object.entries(STRONG).map(([k, v]) => [k, pattern(v)]));
const AREAS_IN = new Set(["culture", "film", "tv", "media", "creative-industries", "architecture", "design", "digital", "it", "ai", "cybersecurity", "innovation", "research", "education", "youth", "social-inclusion", "employment", "human-rights", "democracy", "civil-society", "justice", "security", "defence", "health", "environment", "climate", "energy", "sustainability", "food", "transport", "cities", "regional-dev", "intl-cooperation", "entrepreneurship", "startups", "smes"]);

const spaced = (key) => " " + key + " ";

// Does the quote (already through extract.js matchKey) state this list item? Items without a word list (for example
// "other") are left to the quote check alone.
export function itemSupported(id, quoteKey) {
  const re = RE[id];
  return re ? re.test(spaced(quoteKey)) : true;
}
export const knownItem = (id) => !!RE[id];

// Sentences of the source, for evidence: split at sentence ends and line breaks, kept short enough to quote.
export function sentences(text) {
  return String(text || "").split(/(?<=[.!?;])\s+|\n+/).map((s) => s.trim()).filter((s) => s.length >= 12 && s.length <= 400);
}

// The first sentence of the source that states the item (for an item whose own quote does not), or null.
export function findSentence(id, sents, keyOf, strong = false) {
  const re = strong ? STRONG_RE[id] : RE[id];
  if (!re) return null;
  for (const s of sents) if (re.test(spaced(keyOf(s)))) return s;
  return null;
}
export const STRONG_AREAS = Object.keys(STRONG).filter((k) => AREAS_IN.has(k));
