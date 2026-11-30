// Concepts for the assistant's call ranking (src/core.js rank).
//
// A question and a call can describe the same thing in different words ("PhD training" and "doctoral candidates",
// "solar for households" and "citizen energy communities"). Each concept lists the words that show it in a question
// (q, English and folded Serbian) and the words that show it in a call's title, keywords, type of action or excerpt
// (c). A word ending in * matches any word that starts with it; a phrase matches when its words follow each other.
// Concepts are themes and kinds of activity, not programmes or call names: a concept never names a call.
//
// Text is matched after core.js norm(): lower case, no diacritics, đ written dj.

export const CONCEPTS = [
  // Research careers and higher education
  { id: "doctoral", label: "doctoral training", q: ["doctoral*", "doctorate*", "phd*", "ph d", "doktor*", "doktorand*", "doktorsk*", "early stage researcher*", "early career researcher*", "young researcher*", "mladi istrazivac*", "researcher training", "training of researchers", "train* researchers", "graduate school*"], c: ["doctoral*", "doctorate*", "phd", "doctoral candidate*", "doctoral network*", "doctoral programme*", "doctoral level", "early stage researcher*"] },
  { id: "research-career", label: "research careers and mobility", q: ["research career*", "researcher career*", "career development", "mobility of researcher*", "researcher mobility", "researchers mobility", "mobilnost istrazivac*", "karijer* istrazivac*", "fellowship*", "postdoc*", "post doc*", "postdoktor*", "staff exchange*", "talent*"], c: ["postdoctoral*", "fellowship*", "fellows", "researcher*", "career*", "staff exchange*", "secondment*", "talent*", "mobility"] },
  { id: "higher-education", label: "higher education cooperation", q: ["universit*", "univerzitet*", "faculty", "faculties", "fakultet*", "higher education", "visoko obrazovanje", "joint programme*", "joint degree*", "zajednick* program*", "curricul*", "study programme*", "studijsk* program*"], c: ["higher education", "universit*", "joint programme*", "joint degree*", "european degree", "curricul*", "students", "academic*"] },
  { id: "school-education", label: "school education", q: ["school*", "skol*", "pupil*", "ucenik*", "teacher*", "nastavnik*"], c: ["school*", "pupil*", "teacher*"] },
  { id: "vet", label: "vocational education and skills", q: ["vocational", "vet", "strucn* obrazovanj*", "skills", "vestin*", "upskill*", "reskill*", "train our worker*", "train* workers", "obuk*", "dual education", "dualn*"], c: ["vocational", "vet", "skills", "upskilling", "reskilling", "training", "apprenticeship*", "work based learning"] },
  { id: "adult-learning", label: "adult learning and literacy", q: ["adult education", "adult learn*", "adult learner*", "lifelong learning", "celozivotn* ucenj*", "obrazovanj* odraslih", "older people", "older adults", "senior*", "elderly", "starij* osob*", "starij* gradjan*", "digital literacy", "digitaln* pismenost*", "media literacy", "medijsk* pismenost*", "literacy", "pismenost*", "library", "libraries", "bibliotek*"], c: ["adult learn*", "adult education", "lifelong learning", "literacy", "older people", "older adults", "senior*", "elderly", "media literacy", "digital skills", "libraries", "library"] },
  { id: "youth", label: "youth work", q: ["youth", "young people", "omladin*", "mlad*", "youth exchange*", "razmen* mladih", "youth worker*", "non formal education", "neformaln*"], c: ["youth", "young people", "youth work*", "youth exchange*", "non formal", "fewer opportunities"] },
  { id: "volunteering", label: "volunteering and solidarity", q: ["volunteer*", "volonter*", "solidarity", "solidarn*"], c: ["volunteer*", "solidarity", "european solidarity corps"] },

  // Environment and climate
  { id: "environment", label: "environmental protection", q: ["environment*", "zivotn* sredin*", "ekolog*", "ecolog*", "green", "zelen*", "sustainab*", "odrziv*", "nature", "priroda", "prirode", "prirodi", "prirodu", "prirodom", "zastit* prirod*", "ocuvanj* prirod*", "prirodn* resurs*", "prirodn* stanist*", "prirodn* bogatstv*", "prirodn* sredin*"], c: ["environment*", "ecolog*", "green", "sustainab*", "nature"] },
  { id: "biodiversity", label: "nature and biodiversity", q: ["biodivers*", "nature protection", "nature conservation", "protected area*", "zastit* prirod*", "zasticen* podruc*", "wetland*", "mocvar*", "habitat*", "species", "vrst*", "ecosystem*", "ekosistem*", "restoration", "obnov* ekosist*", "wildlife", "natura 2000"], c: ["biodiversity", "nature", "ecosystem*", "habitat*", "species", "wetland*", "restoration", "natura 2000", "protected area*", "pollinator*"] },
  { id: "water", label: "rivers and water", q: ["river*", "reka", "reke", "rekama", "recn*", "dunav*", "danube", "water*", "voda", "vode", "vodu", "vodom", "vodama", "vodn*", "vodosnabd*", "freshwater", "lake*", "jezer*", "flood*", "poplav*"], c: ["river*", "water*", "freshwater", "danube", "basin*", "lake*", "flood*", "aquatic", "wastewater"] },
  { id: "pollution", label: "pollution and environmental monitoring", q: ["pollution", "zagadj*", "air quality", "kvalitet vazduha", "monitoring", "pracenj*", "pesticid*", "contaminat*", "toxic*", "pfas"], c: ["pollution", "pollutant*", "air quality", "monitoring", "pesticide*", "contaminant*", "zero pollution", "emission*"] },
  { id: "env-education", label: "environmental education and citizen engagement", q: ["environmental education", "ekolosk* obrazovanj*", "citizen science", "gradjansk* nauk*", "citizen monitoring", "environmental awareness", "ekolosk* svest*", "civic engagement", "citizen* engagement", "public participation", "ucesc* gradjana", "local communit*", "lokaln* zajednic*"], c: ["citizen science", "citizen*", "awareness", "engagement", "participat*", "civil society", "communities", "environmental education"] },
  { id: "adaptation", label: "climate adaptation and resilience", q: ["adapt* to climate", "climate adaptation", "adaptation", "prilagodj*", "resilien*", "otpornost*", "heat wave*", "heatwave*", "toplotn* talas*", "drought*", "susa", "suse", "susn*", "flood risk"], c: ["adaptation", "climate resilien*", "resilience", "climate risk*", "heatwave*", "heat wave*", "extreme heat", "drought*", "flood*"] },
  { id: "mitigation", label: "climate neutrality and emissions", q: ["climate neutral*", "klimatsk* neutral*", "decarboni*", "dekarbonizac*", "emission*", "emisij*", "carbon", "ugljen*", "net zero"], c: ["climate neutral*", "decarboni*", "emission*", "carbon", "net zero", "greenhouse"] },
  { id: "circular", label: "circular economy and waste", q: ["circular*", "cirkular*", "waste", "otpad*", "recycl*", "reciklir*", "reuse", "ponovn* upotreb*", "repair*", "popravk*"], c: ["circular*", "waste", "recycl*", "reuse", "repair*", "remanufactur*", "secondary raw", "end of life", "lifecycle*", "product life"] },

  // Energy, kept apart: an association for solar energy communities is not a fit for tidal power or ship engines
  { id: "renewable", label: "renewable energy production", q: ["renewable*", "obnovljiv*", "solar*", "solarn*", "photovoltaic*", "fotonapon*", "wind", "vetar", "vetroelektr*", "geotherm*", "geoterm*", "biomass", "biomas*", "bioenerg*", "biogas", "biogas*", "hydropower", "hidroenerg*"], c: ["renewable*", "solar*", "photovoltaic*", "wind", "geotherm*", "biomass", "bioenerg*", "biogas", "hydropower", "heat pump*"] },
  { id: "energy-community", label: "energy communities and citizen energy", q: ["energy communit*", "energetsk* zajednic*", "citizen energy", "community energy", "energy cooperative*", "energetsk* zadrug*", "prosumer*", "prozjumer*", "self consumption", "energy poverty", "energetsk* siromast*"], c: ["energy communit*", "citizen energy", "community energy", "energy cooperative*", "prosumer*", "self consumption", "energy poverty", "energy poor", "citizen led", "local energy"] },
  { id: "efficiency", label: "energy efficiency and renovation", q: ["energy efficien*", "energetsk* efikasn*", "renovat*", "renovir*", "retrofit*", "public building*", "buildings", "building renovation", "javn* zgrad*", "insulation", "izolacij*", "zgrad*"], c: ["energy efficien*", "renovation*", "retrofit*", "buildings", "building stock", "building renovation", "energy performance", "energy saving*", "heating", "cooling"] },
  { id: "storage", label: "energy storage", q: ["storage", "skladist*", "batter*", "baterij*"], c: ["storage", "batter*", "long duration"] },
  { id: "grids", label: "smart grids and energy systems", q: ["smart grid*", "pametn* mrez*", "microgrid*", "grid*", "elektroenergetsk* mrez*", "electricity system*", "energy system*", "flexibility"], c: ["grid*", "microgrid*", "energy system*", "flexibility", "electricity network*", "demand response"] },
  { id: "hydrogen", label: "hydrogen", q: ["hydrogen", "vodonik*", "electroly*", "elektroliz*", "fuel cell*", "gorivn* celij*"], c: ["hydrogen", "electroly*", "fuel cell*"] },
  { id: "industry-decarb", label: "industrial decarbonisation", q: ["industrial decarboni*", "energy intensive", "heavy industry", "steel", "cement", "chemical industr*", "process heat", "waste heat"], c: ["industrial decarboni*", "energy intensive", "process industr*", "steel", "cement", "waste heat", "industrial heat"] },

  // Places and mobility
  { id: "cities", label: "cities and local government", q: ["municipal*", "opstin*", "city", "cities", "grad", "gradov*", "town*", "local authorit*", "lokaln* samouprav*", "urban*", "urban*"], c: ["cities", "city", "municipal*", "local authorit*", "urban*", "towns", "public authorit*"] },
  { id: "mobility", label: "sustainable mobility and transport", q: ["mobility", "mobilnost", "transport*", "saobracaj*", "public transport", "javn* prevoz", "cycling", "biciklis*", "bus", "buses", "autobus*"], c: ["mobility", "transport*", "public transport", "passenger*", "cycling", "bus", "buses", "coach*", "logistics"] },
  { id: "regional", label: "regional and cross-border development", q: ["regional development", "regionaln* razvoj*", "cross border", "prekogranic*", "rural development", "ruraln* razvoj*", "territorial", "teritorijal*", "neighbouring countr*", "neighboring countr*", "susedn* zemlj*"], c: ["regional development", "cross border", "territorial", "rural", "interreg", "programme area", "border region*"] },

  // Business and innovation
  { id: "sme-growth", label: "SME growth and digitalisation", q: ["sme*", "msp", "small compan*", "small and medium", "small or medium", "mal* preduzec*", "mal* i srednj*", "company", "compan*", "preduzec*", "firm*", "firm*", "manufactur*", "proizvodn*", "factory", "fabrik*", "digitalis*", "digitaliz*", "industry 4 0", "automation", "automatiz*"], c: ["sme*", "small and medium", "companies", "manufactur*", "factory", "production line*", "production process*", "digitali*", "industry 4 0", "automation", "made in europe", "uptake"] },
  { id: "startup", label: "startups and scale-up", q: ["startup*", "start up*", "startap*", "scale up*", "scaleup*", "skaliranj*", "investor*", "investitor*", "venture", "equity", "accelerat*", "akcelerat*", "seed"], c: ["startup*", "start up*", "scale up*", "scaleup*", "investor*", "venture", "equity", "accelerat*", "commerciali*", "market uptake", "go to market"] },
  { id: "market-expansion", label: "new markets and internationalisation", q: ["new market*", "eu market*", "european market*", "foreign market*", "international market*", "internationali*", "export*", "izvoz*", "nov* trzist*", "inostran* trzist*", "evropsk* trzist*", "scale to", "expand abroad", "expand to", "grow into", "siren* na", "prosiren* poslovanj*"], c: ["new market*", "european market*", "market expansion", "international market*", "internationali*", "export*", "market entry", "go to market", "cross border expansion"] },
  { id: "edtech", label: "education technology and digital learning", q: ["edtech", "ed tech", "education technolog*", "educational technolog*", "e learning", "elearning", "learning platform*", "online learning", "digital learning", "digital education", "teaches programming", "teach programming", "coding for*", "programiranj*", "digitaln* nastav*", "digitaln* obrazovanj*", "onlajn nastav*", "platform* za ucenj*"], c: ["edtech", "education technolog*", "digital education", "digital learning", "e learning", "learning technolog*", "online learning", "digital skills", "learning environment*"] },
  { id: "entrepreneurship", label: "entrepreneurship and business support", q: ["entrepreneur*", "preduzetni*", "business support", "podrsk* poslovanj*", "business development", "self employ*", "samozaposl*", "business plan*"], c: ["entrepreneur*", "business support", "business development", "self employ*", "business"] },
  { id: "ai-digital", label: "AI and digital technology", q: ["artificial intelligence", "vestack* inteligencij*", "ai", "machine learning", "masinsk* ucenj*", "data", "podac*", "software", "softver*", "digital*", "digitaln*", "app", "aplikacij*", "platform*", "platform*"], c: ["artificial intelligence", "ai", "machine learning", "data", "software", "digital*", "platform*", "algorithm*"] },
  { id: "cybersecurity", label: "cybersecurity", q: ["cyber*", "sajber*", "kibernetick*", "information security", "informacion* bezbednost*", "network security", "bezbednost* mrez*", "ransomware", "malware", "hacker*", "haker*", "penetration test*"], c: ["cyber*", "information security", "network security", "threat detection", "intrusion detection", "ransomware", "malware", "incident response"] },
  { id: "language-tech", label: "language technology", q: ["natural language", "nlp", "language technolog*", "jezick* tehnolog*", "obrad* prirodn* jezik*", "prirodn* jezik*", "language model*", "jezick* model*", "llm*", "speech recognition", "prepoznavanj* govor*", "machine translation", "masinsk* prevod*", "multilingual*", "visejezic*"], c: ["language technolog*", "natural language", "language model*", "large language", "llm*", "multilingual*", "speech", "machine translation", "language data", "languages"] },
  { id: "health-civil-society", label: "patient and health civil-society organisations", q: ["patient* association*", "patient* organi*", "patients group*", "patient group*", "patient advoca*", "udruzenj* pacijen*", "udruzenj* obolel*", "obolel*", "rare disease*", "retk* bolest*", "health ngo*", "health civil society", "zdravstven* udruzenj*"], c: ["patient organi*", "patients organi*", "patient association*", "health ngo*", "health non governmental", "patient advoca*", "rare disease*"] },
  { id: "health-innovation", label: "health and medical technology", q: ["medical", "medicin*", "health*", "zdravlj*", "zdravstven*", "hospital*", "bolnic*", "diagnos*", "dijagnost*", "patient*", "pacijent*", "clinical", "klinick*", "disease*", "bolest*", "diabet*", "dijabet*", "chronic*", "hronicn*", "cancer", "karcinom*", "medtech", "e health", "ehealth", "digital health"], c: ["health*", "medical", "diagnos*", "patient*", "clinical", "hospital*"] },
  { id: "research", label: "research and innovation", q: ["research*", "istrazivan*", "istrazivac*", "r d", "r and d", "scientific", "naucn*", "science", "nauk*", "laborator*", "researchers", "innovat*", "inovac*", "inovativ*", "develop* a new product", "new product", "nov* proizvod*", "prototype*", "prototip*", "pilot*", "demonstrat*"], c: ["research*", "innovation*", "scientific", "pilot*", "demonstrat*", "prototype*"] },

  // Society and culture
  { id: "social-inclusion", label: "social inclusion", q: ["social inclusion", "socijaln* ukljucivanj*", "inclusion", "ukljucivanj*", "disabilit*", "invaliditet*", "osob* sa invaliditet*", "marginali*", "disadvantaged", "fewer opportunities", "manj* mogucnost*", "poverty", "siromast*", "roma", "romi", "romsk*", "vulnerable", "ranjiv*", "minorit*", "manjin*"], c: ["social inclusion", "inclusion", "disabilit*", "disadvantaged", "marginali*", "vulnerable", "poverty", "fewer opportunities", "roma", "minorit*", "inequalit*"] },
  { id: "employment", label: "employment and labour market", q: ["employment", "employ", "employs", "employing", "zaposljav*", "zaposlen* osob*", "unemploy*", "nezaposl*", "jobs", "job seeker*", "posao", "radn* mest*", "labour market", "labor market", "trzist* rada", "work integration", "radn* integracij*", "workers", "radnic*"], c: ["employment", "employ*", "unemploy*", "labour market", "labor market", "jobs", "work integration", "workers", "workforce"] },
  { id: "social-economy", label: "social economy and social innovation", q: ["social enterprise*", "socijaln* preduzec*", "socijaln* preduzetn*", "social economy", "socijaln* ekonomij*", "social innovation", "socijaln* inovac*", "social entrepreneur*", "cooperative*", "zadrug*"], c: ["social econom*", "social enterprise*", "social innovation", "social entrepreneur*", "cooperative*"] },
  { id: "gender", label: "gender equality", q: ["women", "zen*", "gender", "rodn*", "girls", "devojk*"], c: ["women", "gender", "girls", "female"] },
  { id: "democracy", label: "democracy, citizenship and rights", q: ["democra*", "demokrat*", "citizenship", "gradjanstv*", "civil society", "civiln* drustv*", "rule of law", "vladavin* prava", "human rights", "ljudsk* prav*", "media freedom", "remembrance", "town twinning", "bratimljenj*"], c: ["democra*", "citizens", "civil society", "rights", "rule of law", "remembrance", "twinning", "civic*", "participation", "values"] },
  { id: "culture", label: "culture and the arts", q: ["cultur*", "kultur*", "artist*", "umetni*", "art", "arts", "umetnost*", "festival*", "festival*", "theatre", "theater", "pozorist*", "music", "muzik*", "performing", "museum*", "muzej*"], c: ["cultur*", "artist*", "arts", "festival*", "creative", "cultural operator*", "performing", "music", "museum*", "audience*"] },
  { id: "literature", label: "literature, books and translation", q: ["literat*", "knjizevn*", "book*", "knjig*", "publish*", "izdavac*", "izdavast*", "translat*", "prevod*", "prevodilac*", "writer*", "pisac*", "pisc*", "author*", "autor*", "reading", "citanj*"], c: ["literar*", "literature", "book*", "publish*", "translat*", "writer*", "author*", "reading"] },
  { id: "heritage", label: "cultural heritage", q: ["heritage", "nasledj*", "bastin*", "monument*", "spomenik*", "historic*", "istorijsk*", "archaeolog*", "arheolo*"], c: ["heritage", "monument*", "historic*", "archaeolog*"] },
  { id: "film-media", label: "film and audiovisual media", q: ["film*", "audiovisual*", "audiovizuel*", "cinema*", "bioskop*", "documentar*", "dokumentar*", "television", "televizij*", "video game*", "video igr*", "journalis*", "novinar*", "news media", "media literacy", "medijsk* pismenost*"], c: ["film*", "audiovisual", "cinema*", "documentar*", "television", "tv", "video game*", "journalis*", "news", "media"] },
  { id: "tourism", label: "tourism", q: ["touris*", "turiz*", "visitor*", "posetioc*"], c: ["touris*", "visitor*"] },

  // Food and land
  { id: "agriculture", label: "farming and agriculture", q: ["agricultur*", "poljoprivred*", "farm*", "farmer*", "fruit grower*", "vocar*", "vocnjak*", "grower*", "uzgajivac*", "crop*", "usev*", "livestock", "stocar*", "orchard*", "precision agriculture", "preciznu poljoprivred*", "precizn* poljoprivred*", "pesticid*", "agro*", "seljak*"], c: ["agricultur*", "farm*", "farmer*", "crop*", "livestock", "agroecolog*", "orchard*", "precision farming", "precision agriculture", "pesticide*", "agri"] },
  { id: "food", label: "food systems", q: ["food", "hran*", "nutrition", "ishran*", "food processing", "prerad* hrane"], c: ["food", "nutrition", "diet*", "food system*"] },
  { id: "soil", label: "soil", q: ["soil", "zemljist*", "tlo"], c: ["soil*"] },
  { id: "forest", label: "forests and wood", q: ["forest*", "suma", "sume", "sumsk*", "sumar*", "wood*", "drvo", "drvn*"], c: ["forest*", "wood*", "timber"] },

  // Cooperation shape
  { id: "partnership", label: "international partnership", q: ["international partner*", "medjunarodn*", "cooperation with organi*", "saradnj* sa organizacij*", "european partner*", "evropsk* partner*", "other european countries", "drugih evropskih zemalja", "network*", "mrez*", "consortium", "konzorcij*"], c: ["cooperation", "partnership*", "network*", "transnational", "consortium", "consortia", "exchange*"] },
];

// Folded word patterns to a regular expression. "solar*" -> word starting with solar, "energy communit*" -> phrase.
// CPU: a question-side pattern (quick = true) first checks that the question contains the start of one of the
// alternatives (" " plus the letters before the first * or space), a plain substring search. A question that contains
// none cannot match, so most of these patterns are never run, and never compiled (compiling them all on a cold Worker
// cost about 4 ms). Call-side patterns run on long texts, where the regular expression alone is faster.
function pattern(list, quick = false) {
  const words = list.map((p) => p.trim().split(/\s+/));
  const source = () => " (?:" + words.map((ws) => ws.map((w) => (w.endsWith("*") ? w.slice(0, -1).replace(/[^a-z0-9]/g, "") + "[a-z0-9]*" : w.replace(/[^a-z0-9]/g, ""))).join(" ")).join("|") + ")(?= )";
  if (!quick) return new RegExp(source());
  // Question side: the regular expression is built only when the prefilter passes.
  const pre = [...new Set(words.map((ws) => " " + ws[0].replace(/\*$/, "").replace(/[^a-z0-9]/g, "")))];
  let re = null;
  return { test(s) { for (const p of pre) if (s.includes(p)) return (re || (re = new RegExp(source()))).test(s); return false; }, get source() { return (re || (re = new RegExp(source()))).source; } };
}
let compiled = null;
export function concepts() {
  // cre (call side) is compiled on first use: most questions show a handful of concepts.
  if (!compiled) compiled = CONCEPTS.map((k) => { let cre = null; return { ...k, qre: pattern(k.q, true), get cre() { return cre || (cre = pattern(k.c)); } }; });
  return compiled;
}

// Version of the call-side patterns: ingest/precompute.mjs stores each call's concept matches in the index with this
// version, and src/core.js uses them only when the versions agree (otherwise it matches the text itself).
let version = null;
export function conceptVersion() {
  if (version) return version;
  const s = JSON.stringify(CONCEPTS.map((k) => [k.id, k.c]));
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (version = (h >>> 0).toString(36) + "." + CONCEPTS.length);
}

// Text in the form the patterns expect: folded words separated by single spaces, with a space at each end.
export function spaced(normText) { return " " + String(normText).replace(/[^a-z0-9]+/g, " ").trim() + " "; }

// Regions that calls are written for. A call for one region is no fit for an applicant from elsewhere, even when its
// country list lets that applicant take part, unless the question names the region. countries: ISO codes inside it.
export const REGIONS = [
  { id: "africa", c: ["africa*", "sub saharan", "au eu", "african union"], countries: "DZ AO BJ BW BF BI CV CM CF TD KM CD CG CI DJ EG GQ ER SZ ET GA GM GH GN GW KE LS LR LY MG MW ML MR MU MA MZ NA NE NG RW ST SN SC SL SO ZA SS SD TZ TG TN UG ZM ZW" },
  { id: "latin-america", c: ["latin america*", "caribbean", "central america*", "south america*", "lac", "eu lac", "celac"], countries: "AR BO BR CL CO CR CU DO EC SV GT HN MX NI PA PY PE UY VE AG BS BB BZ DM GD GY HT JM KN LC VC SR TT" },
  { id: "asia-pacific", c: ["asia*", "pacific", "indo pacific", "asean", "central asia*", "south east asia*", "southeast asia*"], countries: "AF BD BT BN KH CN IN ID JP KZ KG LA MY MV MN MM NP KP PK PH SG KR LK TJ TH TL TM UZ VN AU NZ FJ PG WS SB TO VU" },
  { id: "neighbourhood-east", c: ["neighbourhood east", "neighborhood east", "eastern partnership", "eastern neighbo*"], countries: "AM AZ BY GE MD UA" },
  { id: "south-med", c: ["south mediterranean", "southern mediterranean", "southern neighbo*", "mena", "middle east"], countries: "DZ EG IL JO LB LY MA PS SY TN" },
  { id: "western-balkans", c: ["western balkan*"], countries: "AL BA ME MK RS XK" },
  { id: "ukraine", c: ["ukrain*"], countries: "UA" },
  { id: "moldova", c: ["moldova*"], countries: "MD" },
  { id: "arctic", c: ["arctic"], countries: "GL IS NO SE FI" },
  { id: "canada", c: ["canad*"], countries: "CA" },
  { id: "japan", c: ["japan*"], countries: "JP" },
  { id: "india", c: ["india", "indian"], countries: "IN" },
  { id: "china", c: ["china", "chinese"], countries: "CN" },
  { id: "korea", c: ["korea*"], countries: "KR" },
  { id: "us", c: ["united states", "eu us"], countries: "US" },
];
// The same regions as a question names them (Serbian too). A question that names a region opts in to its calls.
const REGION_Q = { "africa": ["afri*"], "latin-america": ["latin*", "latinsk*", "caribbean", "karib*"], "asia-pacific": ["asia*", "azij*", "pacific", "pacifik*"], "neighbourhood-east": ["eastern partnership", "istocn* partnerstv*", "neighbo*rhood east"], "south-med": ["mediterranean", "mediteran*", "middle east", "bliski istok"], "western-balkans": ["western balkan*", "zapadn* balkan*", "balkan*"], "ukraine": ["ukrain*", "ukrajin*"], "moldova": ["moldov*"], "arctic": ["arctic", "arktik*"], "canada": ["canad*", "kanad*"], "japan": ["japan*"], "india": ["india*", "indij*"], "china": ["china", "chinese", "kin*"], "korea": ["korea*", "korej*"], "us": ["united states", "usa", "sad", "america*", "amerik*"] };

// Kinds of applicant a question names. tags: the call applicant tags (ingest/build.py) that fit them.
export const APPLICANT_TYPES = [
  { id: "university", q: ["universit*", "univerzitet*", "faculty", "faculties", "fakultet*", "higher education institution*", "visokoskolsk*", "college*"], tags: ["university", "organisation"] },
  { id: "research", q: ["research institute*", "research centre*", "research center*", "research organi*", "istrazivack* institut*", "naucn* institut*", "institute*", "institut", "instituta", "institutu", "institutom", "laborator*"], tags: ["university", "organisation"] },
  { id: "ngo", q: ["ngo*", "nvo", "non governmental", "nevladin*", "non profit", "nonprofit", "neprofitn*", "association*", "udruzenj*", "udruga", "civil society organi*", "organizacij* civilnog drustva", "foundation", "fondacij*", "youth organi*", "omladinsk* organizacij*", "cultural organi*", "student organi*", "studentsk* organizacij*"], tags: ["ngo", "organisation"] },
  { id: "public", q: ["municipalit*", "opstin*", "city of", "city council", "grad ", "local authorit*", "local government", "lokaln* samouprav*", "public institution*", "javn* ustanov*", "public body", "ministr*", "ministarstv*", "public agenc*", "javn* preduzec*", "javn* komunaln* preduzec*", "komunaln* preduzec*", "public utilit*", "public enterprise*", "public company", "utility company", "region of", "pokrajin*", "public school*", "osnovn* skol*", "srednj* skol*", "public hospital*", "general hospital*", "opst* bolnic*", "klinick* centar*", "clinical centre*", "clinical center*", "dom zdravlja", "health centre*", "regional development agenc*", "regionaln* razvojn* agencij*", "chamber of commerce", "privredn* komor*"], tags: ["public", "organisation"] },
  { id: "sme", q: ["sme*", "msp", "small compan*", "small and medium", "small or medium", "mal* preduzec*", "mal* i srednj*", "srednj* preduzec*", "company", "companies", "preduzec*", "firm", "firma", "firmu", "doo", "manufacturer*", "proizvodjac*"], tags: ["sme", "organisation"] },
  { id: "startup", q: ["startup*", "start up*", "startap*", "spin off*", "spinoff*"], tags: ["startup", "sme", "organisation"] },
  { id: "large-company", q: ["large compan*", "large enterprise*", "large it compan*", "big compan*", "multinational*", "velik* preduzec*", "velik* kompanij*", "velik* firm*"], tags: ["organisation"] },
  { id: "social-enterprise", q: ["social enterprise*", "socijaln* preduzec*", "social cooperative*", "socijaln* zadrug*", "work integration social"], tags: ["ngo", "sme", "organisation"] },
  { id: "cooperative", q: ["cooperative*", "co operative*", "zadrug*", "farmers association*", "growers", "producer organi*", "proizvodjack* organizacij*"], tags: ["sme", "organisation"] },
  { id: "funder", q: ["funding agenc*", "research funding organi*", "fond za", "innovation fund", "programme owner*", "program owner*"], tags: ["public", "organisation"] },
  { id: "individual", q: ["i am a researcher", "i am a phd", "as an individual", "kao pojedinac", "freelanc*", "individual artist*"], tags: ["researcher", "individual", "student"] },
];

let regs = null, apps = null;
export function regions() {
  if (!regs) regs = REGIONS.map((r) => ({ ...r, cre: pattern(r.c), cg: new RegExp(pattern(r.c).source, "g"), qre: pattern(REGION_Q[r.id] || r.c, true), set: new Set(r.countries.split(" ")) }));
  return regs;
}
export function applicantTypes() {
  if (!apps) apps = APPLICANT_TYPES.map((a) => ({ ...a, re: pattern(a.q, true) }));
  return apps;
}
// A question that asks for research: then research actions are no worse a fit than other kinds of action.
export const RESEARCH_INTENT = pattern(["research*", "researcher*", "istrazivan*", "istrazivac*", "istrazivack*", "r d", "r and d", "scientific*", "scientist*", "naucn*", "naucnic*", "science", "nauk*", "phd*", "doctoral*", "doktor*", "laborator*", "academic*", "akademsk*"], true);

// Fields that a call's title can tie it to. A call whose title is about ships, aircraft, space, defence or nuclear
// technology is no fit for a question that does not mention that field, however many other words it shares.
export const DOMAINS = [
  { id: "maritime", c: ["ship", "ships", "shipping", "shipbuilding", "vessel*", "maritime", "waterborne", "port", "ports", "harbour*", "offshore", "ocean*", "marine", "fisher*", "aquaculture", "seabed", "coastal"], q: ["ship", "ships", "shipping", "vessel*", "maritime", "waterborne", "port", "ports", "offshore", "brod*", "luka", "luke", "ocean*", "okean*", "sea", "seas", "marine", "fish*", "ribar*", "ribnjak*", "aquaculture", "akvakultur*", "coast*", "obal*"] },
  { id: "aviation", c: ["aircraft*", "aviation", "airport*", "aeronaut*", "airborne", "airspace"], q: ["aircraft*", "aviation", "airport*", "avio*", "aerodrom*", "vazduhoplov*", "drone*", "dron*"] },
  { id: "space", c: ["satellite*", "orbit*", "launcher*", "copernicus", "galileo", "egnss", "outer space", "space based", "space technolog*", "space sector", "space mission*", "in space", "space weather", "space debris", "space situational", "space components", "space science"], q: ["space", "svemir*", "satellite*", "satelit*", "orbit*", "copernicus", "galileo", "earth observation", "egnss"] },
  { id: "defence", c: ["defence", "defense", "military", "armed forces", "weapon*"], q: ["defence", "defense", "military", "odbran*", "vojsk*", "vojn*", "security", "bezbednost*"] },
  { id: "nuclear", c: ["nuclear", "fusion", "fission", "radioactive", "radiation protection", "euratom"], q: ["nuclear", "nuklear*", "fusion", "fuzij*", "radiation", "zracenj*", "radioactiv*", "radioaktiv*"] },
  { id: "automotive", c: ["automotive", "vehicle*", "car", "cars", "truck*", "zero emission road"], q: ["automotive", "vehicle*", "vozil*", "car", "cars", "automobil*", "truck*", "kamion*", "mobility", "mobilnost", "transport*", "saobracaj*", "bus", "buses", "autobus*"] },
  { id: "sport", c: ["sport", "sports", "athlete*"], q: ["sport*", "athlete*", "sportist*", "fudbal*", "football", "kosark*", "basketball", "rekreacij*", "recreation*", "physical activit*", "fizick* aktivnost*"] },
  { id: "rail", c: ["rail", "railway*", "rail freight", "trains"], q: ["rail*", "railway*", "zeleznic*", "pruga", "train", "trains", "voz", "vozov*"] },
];
let doms = null;
export function domains() {
  if (!doms) doms = DOMAINS.map((d) => ({ ...d, cre: pattern(d.c), qre: pattern(d.q, true) }));
  return doms;
}
// Any region or field word at all: a quick first test before the per-region and per-field patterns.
export const REGION_ANY = pattern(REGIONS.flatMap((r) => r.c));
export const DOMAIN_ANY = pattern(DOMAINS.flatMap((d) => d.c));
