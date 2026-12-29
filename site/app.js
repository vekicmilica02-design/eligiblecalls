// The page's application code (search, filters, call pages, assistant, router). Loaded by index.html as
// /app.js, right after org/app.js, in the same place the inline script used to be, so the order is unchanged.
(() => {
"use strict";

/* ---------- i18n ---------- */
const I18N = {
  en: {
    howTitle: "How the platform works",
    welcomeTitle: "Welcome to Eligible Calls",
    welcomeBody: "Search open European and national funding calls, see which ones your organisation can apply to, and draft the application. It takes two minutes to see how it works.",
    welcomeAbout: "How the platform works", welcomeStart: "Start searching", welcomeClose: "Close", welcomeOff: "Don't show this again",
    howBody: `<p>Eligible Calls is a directory of open European and national funding calls, plus a workspace that checks which of them fit your organisation. Anyone can search the calls; the workspace needs a sign-in.</p>
<ol><li><b>Sign in with Google</b> under Profile and create your organisation.</li>
<li><b>Fill in the profile:</b> type of organisation, country, sectors, experience and the other fields. You can upload documents (PDF, scans, Word files, images) and the platform reads them and fills in the fields, marking each value "auto-filled: please check".</li>
<li><b>Open Eligibility matching.</b> Every call gets two results. The status says whether you can apply at all (eligible, to verify, not eligible). The percentage says how well the call fits you: green is 70% and above, yellow 50 to 69%, red below 50%. Open any call to see which requirements you meet and how proposals are evaluated.</li>
<li><b>Generate project ideas.</b> Pick up to 6 calls and the AI writes a project idea for each.</li>
<li><b>Write the full application and evaluate it.</b> The platform suggests the duration, the amount, partner types and team details from the call, the idea and your profile; you check them. Then it writes the whole application part by part, in the structure of the call's official application form (Horizon Europe, Erasmus+, CERV, Creative Europe, Digital Europe and the other EU programmes). Where a call's form is not available, the structure follows the call's award criteria. The finished application is evaluated against the call's award criteria, criterion by criterion, and one button rewrites the parts that lost points and evaluates it again. You edit it, fill in what is marked, download it as PDF or Word and submit it yourself on the official portal. You can also save eligibility reports to compare later.</li>
<li><b>Ask the assistant</b> in the chat for quick questions about calls.</li></ol>
<p><b>How it helps.</b> You stop reading hundreds of call documents to find the ones you can apply to. You see early why a call does not fit (wrong applicant type, no consortium, weak fit). You start your application from a structured draft instead of a blank page.</p>
<p><b>Limits.</b> Each user gets one free idea generation; after that, idea generation, the full application and the evaluation need premium access. Each user has 20 AI actions per day. The official call documents always decide: check every fact before you submit.</p>`,
        accTitle: "Accounts and privacy (Organization Intelligence)",
    accBody: `<ul><li><b>Who runs this site.</b> Milica Vekić, in partnership with Novosadski edukativni centar (NEC, Novi Sad Educational Centre). Contact: <a href="mailto:vekicmilica02@gmail.com">vekicmilica02@gmail.com</a>.</li>
<li><b>Sign-in.</b> With Google. Eligible Calls receives your e-mail address, your name as shown in your Google account and Google's account id; it never sees your password.</li>
<li><b>What is stored</b> (Cloudflare D1): your e-mail address and name, sign-in dates, requests for premium access with their status, dates and the payment reference you enter, language, whether you asked for news e-mails and the version of this notice you accepted; your organisations, their profile and its earlier versions, who belongs to them, and the fields proposed from documents or web pages with the quoted sentence and the file name or address.</li>
<li><b>What is not stored.</b> Uploaded files: their text is read in your browser (scans with text recognition in your browser) and sent to the AI model when the profile is filled from it or when the profile assistant answers a question. So that the profile assistant can use a document again, its text is kept in this browser on your device, not on Eligible Calls’ servers; you can remove it on the Profile page, and signing out removes it. 13-digit personal identification numbers (JMBG) and personal e-mail addresses found in documents are removed from proposed fields before they are kept.</li>
<li><b>AI processing.</b> Document text and the web pages you name are sent to Cloudflare Workers AI or Groq to propose profile fields.</li>
<li><b>Who sees it.</b> Only the members of an organisation see its profile. The site's administrators can export the list of user e-mail addresses with the news-e-mail choice, and see access requests with your name, e-mail address and organisation name. When you ask for premium access, these details are e-mailed to the administrator through Resend.</li>
<li><b>News e-mails.</b> Only if you ticked the box; you can switch them off in Settings.</li>
<li><b>Deleting.</b> In Settings: delete an organisation (owners) or your whole account. Deletion removes the data from the database; it can remain for a limited period in Cloudflare's database backups (D1 Time Travel).</li></ul>`,
    brandSub: "European funding calls", navFind: "Find funding", navProgrammes: "Programmes", navDeadlines: "Deadlines", navSaved: "Saved", navOrg: "Profile", navAbout: "About",
    footData: (when) => `Data: EU Funding & Tenders Portal and other official sources (see About), imported ${when}. Always confirm on the official call page.`,
    updatedAgo: (v, u) => `Updated ${v} ${u === "m" ? "min" : u === "h" ? (v === 1 ? "hour" : "hours") : v === 1 ? "day" : "days"} ago`, updatedNow: "Updated just now", staleNote: "newer calls may be missing",
    foot: "Eligible Calls is an independent directory. The official funding body is always the authoritative source for deadlines, eligibility and amounts.",
    heroTitleA: "Find European funding", heroTitleB: "you can apply for.",
    heroLede: "Open calls from EU programmes and other official European funders, checked against the official country lists and each call's own conditions where they are published. Choose your country to see whether you can take part.",
    basedIn: "I'm based in", applyingAs: "applying as", workingOn: "working on",
    anyCountry: "Any country", anyone: "Anyone", anything: "Any sector", plCountry: "Your country", orgDefault: (n) => `Set for your organisation, ${n}.`, orgDefaultOff: "Search for everyone", plApp: "Applying as", plSector: "Working on", applyBy: "Apply by", liveCount: (n) => `${n} open calls`, portal: "Source: EU Funding & Tenders Portal",
    searchPh: "Keyword or call ID", search: "Search", tryLabel: "Try:",
    closingSoon: "Closing in the next 14 days", seeAll: "All deadlines",
    filters: "Filters", clearAll: "Clear all", showResults: "Show results",
    fStatus: "Status", stOpenNow: "Open now", stSoon: "Opening soon", opensOn: (d) => `Opens ${d}`, resultsAll: "Open and upcoming calls", fCountry: "Your country", fApplicant: "Applicant type", fSector: "Sector", fProgramme: "Programme", fScope: "Where", sc_eu: "European programmes", sc_rs: "Serbia (national)", sc_wb: "Western Balkans", fFunding: "Funding per project", budgetMin: "Minimum (€)", budgetMax: "Maximum (€)", budgetIn: (n) => `${n} calls in this range.`, budgetHidden: (n) => `${n} without an amount per project are hidden.`, budgetShown: (n) => `${n} without an amount per project are shown.`, budgetHow: "How amounts are read", budgetRule: "A call is shown when its amount per project overlaps your range. Where a call gives only a total budget, the amount per project is not known.", budgetUnknown: "Also show calls that state no amount per project", budgetFx: (cur, d, r) => `${cur} amounts are shown in euros at the European Central Bank reference rate of ${d} (1 € = ${r} ${cur}).`, budgetNoFx: (cur) => `No exchange rate for ${cur} is available, so those calls count as having no amount in euros.`, budgetCap: "Calls that state only a total budget are hidden when the total is below your minimum.", approx: "≈", fDeadline: "Deadline", fType: "Type of call", fPartner: "Partnership",
    showMore: "Show all", showLess: "Show fewer", moreCalls: (n) => `Show more calls (${n} more)`,
    elY: "Eligible", elP: "Eligible with a condition", elN: "Not eligible", elC: "Not available from the source",
    elShortY: "Eligible", elShortP: "Condition", elShortN: "Not eligible", elShortC: "Not in source",
    pickCountry: "Choose your country to see if you can apply.",
    results: "Open calls", nResults: (n) => n === 1 ? "1 call" : `${n} calls`,
    alsoEn: "Also searched in English:",
    sortDeadline: "Deadline, soonest first", sortFunding: "Highest funding per project", sortLabel: "Sort",
    noResults: "No open calls match these filters", noResultsHint: "Remove a filter, or include calls marked “Not available from the source”.",
    details: "Details", official: "Official call page", officialShort: "Official page", save: "Save", saved: "Saved",
    deadline: "Next deadline", funding: "Funding", type: "Type", partnership: "Partnership",
    daysLeft: (n) => n === 0 ? "Closes today" : n === 1 ? "1 day left" : `${n} days left`, closesIn: (h, m) => h > 0 ? `Closes in ${h} h ${m} min` : `Closes in ${m} min`, closesToday: "Closes today", closesTomorrow: "Closes tomorrow", closedNow: "Closed", brussels: "Brussels time", yourTime: (s) => `${s} your time`, dataAge: (h) => `Data is ${h} hours old: deadlines close on time, but calls published or changed since then are not shown yet.`,
    moreCutoffs: (n) => `+${n} later cut-off${n > 1 ? "s" : ""}`,
    timeNote: "Deadline time is 17:00:00 Brussels time, as published on the official topic page.",
    timeNoteOrg: "Deadline time as stated by the organiser on the official call page.",
    timeNoteDate: "The organiser gives only a date. Eligible Calls keeps the call open until 23:59 Brussels time that day; check the exact time on the call page.",
    timeUnknown: "time not stated by the organiser: check the call page", timeUnknownShort: "time not stated", tzTime: (city) => `${city} time`,
    upTo: "Up to", perGrant: "per project", topicBudget: "Topic budget", forGrants: (n) => `for about ${n} project${n > 1 ? "s" : ""}`, callBudget: "Call budget", noCurrency: "currency not stated", notStated: "Not stated",
    back: "Back to results", notFound: "Not found", homeLabel: "Eligible Calls home", mainNav: "Main", langGroup: "Language", askAssistant: "Ask the assistant", eligTabs: "Eligibility",
    canApply: "Can an applicant based in", canApply2: "take part?",
    whyLbl: "Why", sourceLbl: "Source",
    srcCall: "The call's own conditions (official text on the topic page).",
    srcList: "Official list of participating countries",
    srcNone: "The Funding & Tenders Portal data does not state the eligible countries for this call.",
    srcNoneX: "The source does not state the eligible countries for this call in structured form.", refLbl: "Reference", srcRule: "Source of the country rule",
    verifX: (how) => `Listed as open by the source · deadline after the import · call page checked: ${how}`,
    notes: "Call-specific conditions", conditionsH: "Conditions (official text)", descriptionH: "Description (official text)", excerpt: "Excerpt. The full text is on the official call page.",
    keyFacts: "Key facts", topicId: "Topic / call ID", callLbl: "Call", programme: "Programme", toa: "Type of action", opens: "Opening date", deadlinesH: "Deadlines", model: "Submission", placeLbl: "Place of action", "dm_single-stage": "Single stage", "dm_two-stage": "Two stages", "dm_multiple cut-off": "Several cut-off dates", trBtn: "Translate into English", trNote: "Machine translation of the official text. The original is authoritative.", trOrig: "Show original", trTr: "Show translation", trWorking: "Translating…", trFail: "The translation could not be made right now.", trTitle: "Machine translation. Original: ",
    fundingH: "Funding", minMax: "EU contribution per project", expected: "Expected number of grants",
    classified: "Sector and applicant tags are assigned by Eligible Calls from the programme structure and call text. They help you search; they are not official eligibility criteria.",
    eligAll: "Eligibility by country", countryUnknown: "Not available from the source",
    organiser: "Organised by", parentTopic: "EU-funded project and topic",
    importedAt: "Imported", verif: "Checks done", verifList: "Call exists on the Portal · status Open · deadline on or after the import date · link goes to this specific call",
    progTitle: "Funding programmes", progLede: "Which countries take part in each programme, according to the Commission's official lists of participating countries. Individual calls can be narrower.",
    colProgramme: "Programme", colList: "Official list", colOpen: "Open calls", noList: "No published list",
    participation: "Participation by country", openCalls: "Open calls in this programme",
    dlTitle: "Deadlines", dlLede: "Next deadline of each open call, grouped by month. The time of day is stated on each official call page.", dl7: "7 days", dl14: "14 days", dl30: "30 days", dlAll: "All", noneInWindow: "No deadlines in this window.",
    savedTitle: "Saved calls", savedLede: "Saved on this device only.", savedEmpty: "Nothing saved yet.",
    remindersNote: "Email alerts and deadline reminders need user accounts and are not part of this version.",
    tCascade: "EU project call", tExternal: "External action",
    derived: "derived",
    newBadge: "New", navUpdates: "Updates",
    updTitle: "Updates", updLede: "What changed between imports: new calls, changed deadlines, budgets or eligibility, and calls that closed. The Portal is checked every 2 hours.",
    updNew: "New", updChanged: "Changed", updClosed: "Closed", updNone: "No changes recorded yet. The log starts with the second import.",
    updDeadlines: "Deadlines", updBudget: "Topic budget", updTitleCh: "Title", updElig: (n) => `Eligibility changed for ${n} countr${n === 1 ? "y" : "ies"}`,
    updPassed: "Deadline passed", updDelisted: "No longer listed as open on the Portal", updNext: "Next deadline", updAt: "Import",
    updAuto: (when) => `Updated automatically every 2 hours. Last import: ${when}.`
  },
  sr: {
    howTitle: "Kako platforma funkcioniše",
    welcomeTitle: "Dobro došli na Eligible Calls",
    welcomeBody: "Pretražite otvorene evropske i nacionalne pozive za finansiranje, proverite na koje vaša organizacija može da konkuriše i napravite nacrt prijave. Za dva minuta saznajte kako sve funkcioniše.",
    welcomeAbout: "Kako platforma funkcioniše", welcomeStart: "Počnite pretragu", welcomeClose: "Zatvori", welcomeOff: "Ne prikazuj ponovo",
    howBody: `<p>Eligible Calls je pregled otvorenih evropskih i nacionalnih poziva za finansiranje, uz radni prostor koji proverava koji od njih odgovaraju vašoj organizaciji. Pozive može da pretražuje svako; za radni prostor je potrebna prijava.</p>
<ol><li><b>Prijavite se preko Google naloga</b> u delu Profil i napravite svoju organizaciju.</li>
<li><b>Popunite profil:</b> vrstu organizacije, državu, sektore, iskustvo i ostala polja. Možete otpremiti dokumente (PDF, skenirane dokumente, Word fajlove, slike), a platforma ih čita i popunjava polja, uz oznaku „automatski popunjeno: proverite“ za svaku vrednost.</li>
<li><b>Otvorite proveru podobnosti.</b> Svaki poziv dobija dva rezultata. Status pokazuje da li uopšte možete da konkurišete (podobni, potrebno proveriti, nepodobni). Procenat pokazuje koliko vam poziv odgovara: zeleno od 70%, žuto od 50 do 69%, crveno ispod 50%. Otvorite bilo koji poziv da vidite koje uslove ispunjavate i kako se predlozi ocenjuju.</li>
<li><b>Generišite projektne ideje.</b> Izaberite do 6 poziva, a AI za svaki piše projektnu ideju.</li>
<li><b>Napišite celu prijavu i ocenite je.</b> Platforma predlaže trajanje, iznos, vrste partnera i podatke o timu na osnovu poziva, ideje i vašeg profila; vi ih proveravate. Zatim piše celu prijavu deo po deo, u strukturi zvaničnog obrasca prijave za taj poziv (Horizont Evropa, Erasmus+, CERV, Kreativna Evropa, Digitalna Evropa i ostali programi EU). Kada obrazac poziva nije dostupan, struktura prati kriterijume za dodelu iz poziva. Gotova prijava se ocenjuje prema kriterijumima za dodelu tog poziva, kriterijum po kriterijum, a jednim dugmetom se dorađuju delovi koji su izgubili bodove i prijava se ponovo ocenjuje. Vi je dorađujete, popunjavate označena mesta, preuzimate kao PDF ili Word i sami je podnosite na zvaničnom portalu. Izveštaje o podobnosti možete sačuvati da biste ih kasnije uporedili.</li>
<li><b>Pitajte asistenta</b> u četu za brza pitanja o pozivima.</li></ol>
<p><b>Kako pomaže.</b> Ne morate da čitate stotine dokumenata da biste našli pozive za koje možete da konkurišete. Rano vidite zašto vam poziv ne odgovara (pogrešna vrsta podnosioca, nema konzorcijuma, slabo poklapanje). Prijavu počinjete od strukturisanog nacrta umesto od prazne stranice.</p>
<p><b>Ograničenja.</b> Svaki korisnik ima jedno besplatno generisanje ideja; posle toga generisanje ideja, cela prijava i ocena zahtevaju premium pristup. Svaki korisnik ima 20 AI akcija dnevno. Uvek je merodavna zvanična dokumentacija poziva: proverite svaku činjenicu pre podnošenja.</p>`,
        accTitle: "Nalozi i privatnost (Analiza organizacije)",
    accBody: `<ul><li><b>Ko upravlja sajtom.</b> Milica Vekić, u partnerstvu sa Novosadskim edukativnim centrom (NEC). Kontakt: <a href="mailto:vekicmilica02@gmail.com">vekicmilica02@gmail.com</a>.</li>
<li><b>Prijava.</b> Preko Google naloga. Eligible Calls dobija vašu e-mail adresu, ime kako je navedeno u Google nalogu i Google identifikator naloga; lozinku nikada ne vidi.</li>
<li><b>Šta se čuva</b> (Cloudflare D1): vaša e-mail adresa i ime, datumi prijave, zahtevi za premium pristup sa statusom, datumima i pozivom na broj koji unesete, jezik, da li ste tražili e-mail vesti i verzija ovog obaveštenja koju ste prihvatili; vaše organizacije, njihov profil i ranije verzije profila, ko su članovi, i polja predložena iz dokumenata ili veb-stranica, uz citiranu rečenicu i naziv datoteke ili adresu.</li>
<li><b>Šta se ne čuva.</b> Otpremljene datoteke: njihov tekst se čita u vašem pregledaču (skenirani dokumenti uz prepoznavanje teksta u pregledaču) i šalje AI modelu kada se iz njega popunjava profil ili kada asistent za profil odgovara na pitanje. Da bi asistent za profil mogao ponovo da koristi dokument, njegov tekst se čuva u ovom pregledaču na vašem uređaju, a ne na serverima Eligible Calls; možete ga ukloniti na strani Profil, a odjava ga briše. Trinaestocifreni matični brojevi građana (JMBG) i lične e-mail adrese pronađene u dokumentima uklanjaju se iz predloženih polja pre čuvanja.</li>
<li><b>AI obrada.</b> Tekst dokumenata i veb-stranice koje navedete šalju se servisima Cloudflare Workers AI ili Groq radi predlaganja polja profila.</li>
<li><b>Ko vidi podatke.</b> Profil organizacije vide samo njeni članovi. Administratori sajta mogu da izvezu spisak e-mail adresa korisnika sa izborom o e-mail vestima i vide zahteve za pristup sa vašim imenom, e-mail adresom i nazivom organizacije. Kada zatražite premium pristup, ovi podaci se administratoru šalju e-mailom preko servisa Resend.</li>
<li><b>E-mail vesti.</b> Samo ako ste označili polje; možete ih isključiti u Podešavanjima.</li>
<li><b>Brisanje.</b> U Podešavanjima: brisanje organizacije (vlasnici) ili celog naloga. Brisanjem se podaci uklanjaju iz baze; ograničeno vreme mogu ostati u rezervnim kopijama baze kod Cloudflare-a (D1 Time Travel).</li></ul>`,
    brandSub: "Evropski pozivi za finansiranje", navFind: "Pretraga", navProgrammes: "Programi", navDeadlines: "Rokovi", navSaved: "Sačuvano", navOrg: "Profil", navAbout: "O podacima",
    footData: (when) => `Podaci: EU Funding & Tenders portal i drugi zvanični izvori (vidi O podacima), preuzeto ${when}. Uvek proverite na zvaničnoj stranici poziva.`,
    updatedAgo: (v, u) => `Ažurirano pre ${v} ${u === "m" ? "min" : u === "h" ? (v % 10 === 1 && v % 100 !== 11 ? "sat" : v % 10 >= 2 && v % 10 <= 4 && (v % 100 < 12 || v % 100 > 14) ? "sata" : "sati") : v === 1 ? "dan" : "dana"}`, updatedNow: "Upravo ažurirano", staleNote: "noviji pozivi možda nedostaju",
    foot: "Eligible Calls je nezavisan katalog. Zvanični davalac sredstava je uvek merodavan izvor za rokove, uslove i iznose.",
    heroTitleA: "Pronađite evropske fondove", heroTitleB: "za koje možete da konkurišete.",
    heroLede: "Otvoreni pozivi EU programa i drugih zvaničnih evropskih davalaca sredstava, provereni prema zvaničnim listama zemalja i uslovima svakog poziva gde su objavljeni. Izaberite zemlju da biste videli da li možete da učestvujete.",
    basedIn: "Registrovan/a sam u zemlji", applyingAs: "kao", workingOn: "u oblasti",
    anyCountry: "Bilo koja zemlja", anyone: "Bilo ko", anything: "Bilo koja oblast", plCountry: "Vaša zemlja", orgDefault: (n) => `Podešeno za vašu organizaciju: ${n}.`, orgDefaultOff: "Pretraga za sve", plApp: "Prijavljujem se kao", plSector: "Oblast", applyBy: "Rok", liveCount: (n) => `${n} otvorenih poziva`, portal: "Izvor: EU Funding & Tenders portal",
    searchPh: "Ključna reč ili oznaka poziva", search: "Traži", tryLabel: "Primeri:",
    closingSoon: "Ističu u narednih 14 dana", seeAll: "Svi rokovi",
    filters: "Filteri", clearAll: "Obriši sve", showResults: "Prikaži rezultate",
    fStatus: "Status", stOpenNow: "Otvoren", stSoon: "Uskoro se otvara", opensOn: (d) => `Otvara se ${d}`, resultsAll: "Otvoreni i najavljeni pozivi", fCountry: "Vaša zemlja", fApplicant: "Vrsta podnosioca", fSector: "Oblast", fProgramme: "Program", fScope: "Odakle", sc_eu: "Evropski programi", sc_rs: "Srbija (nacionalni)", sc_wb: "Zapadni Balkan", fFunding: "Iznos po projektu", budgetMin: "Najmanje (€)", budgetMax: "Najviše (€)", budgetIn: (n) => `Poziva u ovom rasponu: ${n}.`, budgetHidden: (n) => `Skriveno bez iznosa po projektu: ${n}.`, budgetShown: (n) => `Prikazano bez iznosa po projektu: ${n}.`, budgetHow: "Kako se čitaju iznosi", budgetRule: "Poziv se prikazuje kada se njegov iznos po projektu preklapa sa vašim rasponom. Kada poziv navodi samo ukupan budžet, iznos po projektu nije poznat.", budgetUnknown: "Prikaži i pozive koji ne navode iznos po projektu", budgetFx: (cur, d, r) => `Iznosi u valuti ${cur} prikazani su u evrima po referentnom kursu Evropske centralne banke od ${d} (1 € = ${r} ${cur}).`, budgetNoFx: (cur) => `Kurs za ${cur} nije dostupan, pa se ti pozivi računaju kao pozivi bez iznosa u evrima.`, budgetCap: "Pozivi koji navode samo ukupan budžet skrivaju se kada je taj budžet manji od vašeg minimuma.", approx: "≈", fDeadline: "Rok", fType: "Vrsta poziva", fPartner: "Partnerstvo",
    showMore: "Prikaži sve", showLess: "Prikaži manje", moreCalls: (n) => `Prikaži još poziva (još ${n})`,
    elY: "Ispunjava uslove", elP: "Ispunjava uz uslov", elN: "Ne ispunjava uslove", elC: "Nije dostupno u izvoru",
    elShortY: "Da", elShortP: "Uz uslov", elShortN: "Ne", elShortC: "Nema podatka",
    pickCountry: "Izaberite zemlju da biste videli da li možete da konkurišete.",
    results: "Otvoreni pozivi", nResults: (n) => `${n} ${n % 10 === 1 && n % 100 !== 11 ? "poziv" : "poziva"}`,
    alsoEn: "Pretraženo i na engleskom:",
    sortDeadline: "Rok, najbliži prvi", sortFunding: "Najveći iznos po grantu", sortLabel: "Redosled",
    noResults: "Nema otvorenih poziva za ove filtere", noResultsHint: "Uklonite neki filter ili uključite pozive označene sa „Nije dostupno u izvoru“.",
    details: "Detalji", official: "Zvanična stranica poziva", officialShort: "Zvanična stranica", save: "Sačuvaj", saved: "Sačuvano",
    deadline: "Sledeći rok", funding: "Iznos", type: "Vrsta", partnership: "Partnerstvo",
    daysLeft: (n) => n === 0 ? "Ističe danas" : `još ${n} ${n % 10 === 1 && n % 100 !== 11 ? "dan" : "dana"}`, closesIn: (h, m) => h > 0 ? `Ističe za ${h} h ${m} min` : `Ističe za ${m} min`, closesToday: "Ističe danas", closesTomorrow: "Ističe sutra", closedNow: "Zatvoreno", brussels: "po briselskom vremenu", yourTime: (s) => `${s} po vašem vremenu`, dataAge: (h) => `Podaci su stari ${h} ${sr3(h, "sat", "sata", "sati")}: rokovi se zatvaraju na vreme, ali novi ili izmenjeni pozivi još nisu prikazani.`,
    moreCutoffs: (n) => `+${n} ${sr3(n, "kasniji rok", "kasnija roka", "kasnijih rokova")}`,
    timeNote: "Rok ističe u 17:00:00 po briselskom vremenu, kako je objavljeno na zvaničnoj stranici teme.",
    timeNoteOrg: "Vreme roka kako ga navodi organizator na zvaničnoj stranici poziva.",
    timeNoteDate: "Organizator navodi samo datum. Eligible Calls drži poziv otvorenim do 23:59 po briselskom vremenu tog dana; tačno vreme proverite na stranici poziva.",
    timeUnknown: "vreme nije navedeno: proverite stranicu poziva", timeUnknownShort: "vreme nije navedeno", tzTime: (city) => `(${city})`,
    upTo: "Do", perGrant: "po projektu", topicBudget: "Budžet teme", forGrants: (n) => `za oko ${n} ${sr3(n, "projekat", "projekta", "projekata")}`, callBudget: "Budžet poziva", noCurrency: "valuta nije navedena", notStated: "Nije navedeno",
    back: "Nazad na rezultate", notFound: "Nije pronađeno", homeLabel: "Eligible Calls, početna", mainNav: "Glavni meni", langGroup: "Jezik", askAssistant: "Pitaj asistenta", eligTabs: "Podobnost",
    canApply: "Da li podnosilac iz zemlje", canApply2: "može da učestvuje?",
    whyLbl: "Obrazloženje", sourceLbl: "Izvor",
    srcCall: "Uslovi samog poziva (zvanični tekst na stranici teme).",
    srcList: "Zvanična lista zemalja učesnica",
    srcNone: "Podaci EU Funding & Tenders portala ne navode zemlje koje ispunjavaju uslove za ovaj poziv.",
    srcNoneX: "Izvor ne navodi zemlje koje ispunjavaju uslove za ovaj poziv u strukturisanom obliku.", refLbl: "Oznaka", srcRule: "Izvor pravila o državama",
    verifX: (how) => `Izvor ga navodi kao otvoren · rok je posle preuzimanja · stranica poziva proverena: ${how}`,
    notes: "Posebni uslovi poziva", conditionsH: "Uslovi (zvanični tekst, na jeziku izvora)", descriptionH: "Opis (zvanični tekst, na jeziku izvora)", excerpt: "Izvod. Ceo tekst je na zvaničnoj stranici poziva.",
    keyFacts: "Osnovni podaci", topicId: "Oznaka teme / poziva", callLbl: "Poziv", programme: "Program", toa: "Vrsta aktivnosti", opens: "Otvaranje", deadlinesH: "Rokovi", model: "Podnošenje", placeLbl: "Mesto realizacije", "dm_single-stage": "Jednofazno", "dm_two-stage": "Dvofazno", "dm_multiple cut-off": "Više rokova", trBtn: "Prevedi na srpski", trNote: "Mašinski prevod zvaničnog teksta. Merodavan je original.", trOrig: "Prikaži original", trTr: "Prikaži prevod", trWorking: "Prevodim…", trFail: "Prevod trenutno nije mogao da se napravi.", trTitle: "Mašinski prevod. Original: ",
    fundingH: "Finansiranje", minMax: "Doprinos EU po projektu", expected: "Očekivani broj grantova",
    classified: "Oznake oblasti i vrste podnosioca dodeljuje Eligible Calls na osnovu strukture programa i teksta poziva. Služe pretrazi; nisu zvanični uslovi.",
    eligAll: "Podobnost po zemljama", countryUnknown: "Nije dostupno u izvoru",
    organiser: "Organizator", parentTopic: "EU projekat i tema",
    importedAt: "Preuzeto", verif: "Provere", verifList: "Poziv postoji na portalu · status Otvoren · rok je na dan preuzimanja ili kasnije · link vodi na ovaj konkretan poziv",
    progTitle: "Programi finansiranja", progLede: "Koje zemlje učestvuju u kom programu, prema zvaničnim listama Komisije. Pojedinačni pozivi mogu biti uži.",
    colProgramme: "Program", colList: "Zvanična lista", colOpen: "Otvoreni pozivi", noList: "Lista nije objavljena",
    participation: "Učešće po zemljama", openCalls: "Otvoreni pozivi u ovom programu",
    dlTitle: "Rokovi", dlLede: "Sledeći rok svakog otvorenog poziva, po mesecima. Tačno vreme piše na zvaničnoj stranici poziva.", dl7: "7 dana", dl14: "14 dana", dl30: "30 dana", dlAll: "Svi", noneInWindow: "Nema rokova u ovom periodu.",
    savedTitle: "Sačuvani pozivi", savedLede: "Čuva se samo na ovom uređaju.", savedEmpty: "Još ništa nije sačuvano.",
    remindersNote: "Obaveštenja e-poštom i podsetnici za rokove zahtevaju korisničke naloge i nisu deo ove verzije.",
    tCascade: "Poziv EU projekta", tExternal: "Spoljno delovanje",
    derived: "izvedeno",
    newBadge: "Novo", navUpdates: "Izmene",
    updTitle: "Izmene", updLede: "Šta se promenilo između dva preuzimanja: novi pozivi, izmenjeni rokovi, budžeti ili podobnost, i pozivi koji su zatvoreni. Portal se proverava na svaka 2 sata.",
    updNew: "Novo", updChanged: "Izmenjeno", updClosed: "Zatvoreno", updNone: "Još nema zabeleženih izmena. Evidencija počinje od drugog preuzimanja.",
    updDeadlines: "Rokovi", updBudget: "Budžet teme", updTitleCh: "Naslov", updElig: (n) => `Podobnost izmenjena za ${n} ${sr3(n, "zemlju", "zemlje", "zemalja")}`,
    updPassed: "Rok je istekao", updDelisted: "Više se ne vodi kao otvoren na portalu", updNext: "Sledeći rok", updAt: "Preuzimanje",
    updAuto: (when) => `Ažurira se automatski na svaka 2 sata. Poslednje preuzimanje: ${when}.`
  }
};
let lang = "en";
// Serbian number agreement: 1 / 2-4 / 5 and more (11-14 take the last form).
const sr3 = (n, one, few, many) => { n = Math.abs(+n) || 0; return n % 10 === 1 && n % 100 !== 11 ? one : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? few : many; };
const t = (k, ...a) => { const v = (I18N[lang][k] ?? I18N.en[k]); return typeof v === "function" ? v(...a) : (v ?? k); };
const nm = (o) => (o && (o[lang] || o.en)) || "";
const store = {
  get(k, d) { try { const v = localStorage.getItem("konkursi." + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem("konkursi." + k, JSON.stringify(v)); } catch (e) {} }
};
/* Serbian Cyrillic to Serbian Latin (with diacritics). Every string shown on the site goes through esc(), so text from calls,
   uploaded documents and saved profiles that is written in Cyrillic is always displayed in Latin script. */
const CYR2LAT = { "а": "a", "б": "b", "в": "v", "г": "g", "д": "d", "ђ": "đ", "е": "e", "ж": "ž", "з": "z", "и": "i", "ј": "j", "к": "k", "л": "l", "љ": "lj", "м": "m", "н": "n", "њ": "nj", "о": "o", "п": "p", "р": "r", "с": "s", "т": "t", "ћ": "ć", "у": "u", "ф": "f", "х": "h", "ц": "c", "ч": "č", "џ": "dž", "ш": "š" };
const CYR_ANY = /[А-ШЂЈЉЊЋЏа-шђјљњћџ]/g;
const latin = (s) => { s = String(s ?? ""); return s.search(CYR_ANY) >= 0 ? s.replace(CYR_ANY, (ch, i, all) => {
  const lo = ch.toLowerCase(), l = CYR2LAT[lo]; if (ch === lo) return l;
  const cap = l.charAt(0).toUpperCase() + l.slice(1);
  if (l.length < 2) return cap;
  const nx = all.charAt(i + 1), pv = all.charAt(i - 1);
  return (nx && nx !== nx.toLowerCase()) || (pv && pv !== pv.toLowerCase() && pv === pv.toUpperCase() && /[A-Za-zА-Яа-яЂЈЉЊЋЏ]/.test(pv)) ? l.toUpperCase() : cap;
}) : s; };
const esc = (s) => latin(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const norm = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/* ---------- data ---------- */
let TAX, PROGS, META, CALLS, CHANGES = null, P = {}, IDX = {}, BYKEY = {};
const keyOf = (c) => (c.kind === "8" ? "x-" : "") + c.id.replace(/[^A-Za-z0-9._~-]/g, "_");
const getJSON = (f) => fetch(f, { cache: "no-cache" }).then((r) => { if (!r.ok) throw new Error(f + " " + r.status); return r.json(); });
function setData(tax, progs, calls) {
  TAX = tax; PROGS = progs.programmes; META = calls; CALLS = calls.calls; P = {}; BYKEY = {}; HAY.clear(); BUDGET_CACHE.clear(); BMAX = null;
  PROGS.forEach((p) => (P[p.id] = p));
  for (const k of ["countries", "sectors", "applicants", "types", "partnership", "fundingBands", "deadlineBuckets", "sectorGroups", "applicantGroups"]) { IDX[k] = {}; TAX[k].forEach((x) => (IDX[k][x.id] = x)); }
  CALLS.forEach((c) => { c.key = keyOf(c); BYKEY[c.key] = c; });
}
// The page starts from data/list.json: data/calls.json without the official conditions texts (a third of its size).
// The texts come from data/conditions.json when a call page, the assistant or the workspace needs them (needConditions).
// Until an import has written list.json (or if it is missing), the complete calls.json is used: then the texts are already there.
const getList = () => getJSON("data/list.json").catch(() => getJSON("data/calls.json"));
const hasConds = (d) => d.calls.some((c) => c.conditions);
async function load() {
  const [tax, progs, calls] = await Promise.all([getJSON("data/taxonomy.json"), getJSON("data/programmes.json"), getList()]);
  setData(tax, progs, calls);
  if (hasConds(calls)) CONDS.gen = META.generated;
}
const CONDS = { gen: null, run: null };
function needConditions() {
  if (META && CONDS.gen === META.generated) return Promise.resolve(true);
  if (CONDS.run) return CONDS.run;
  CONDS.run = getJSON("data/conditions.json").then((d) => {
    const m = d.conditions || {};
    CALLS.forEach((c) => { if (m[c.id]) c.conditions = m[c.id]; });
    HAY.clear(); CONDS.gen = META.generated; return true;
  }).catch(() => false).finally(() => { CONDS.run = null; });
  return CONDS.run;
}
/* New imports are published every few hours. An open page checks every 15 minutes and swaps in the new data
   (the request is conditional, so an unchanged file costs a 304). */
async function checkForNewData() {
  if (document.hidden || !META) return;
  try {
    const calls = await getList();
    if (calls.generated === META.generated) return;
    const hadConds = CONDS.gen !== null;
    const [tax, progs] = await Promise.all([getJSON("data/taxonomy.json"), getJSON("data/programmes.json")]);
    const typing = document.activeElement && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) && document.getElementById("app").contains(document.activeElement);
    setData(tax, progs, calls); CHANGES = null; ID_RE = null;
    if (hasConds(calls)) CONDS.gen = META.generated; else if (hadConds) await needConditions();
    const y = window.scrollY;
    if (lastRoute === "home" && typing) { renderResults(); renderFilters(); } else route();
    applyLang(); updateSavedCount(); window.scrollTo(0, y); openSig = sigNow();
  } catch (err) { /* offline or mid-deploy: try again next time */ }
}
setInterval(checkForNewData, 15 * 60 * 1000);
document.addEventListener("visibilitychange", () => { if (!document.hidden && META && Date.now() - Date.parse(META.generated) > 2.5 * 36e5) checkForNewData(); });

/* ---------- dates ---------- */
const DAY = 864e5;
const loc = () => (lang === "sr" ? "sr-Latn-RS" : "en-GB");
function fmtDate(iso, opts) { if (!iso) return ""; const [y, m, d] = iso.slice(0, 10).split("-").map(Number); return new Intl.DateTimeFormat(loc(), Object.assign({ day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }, opts || {})).format(new Date(Date.UTC(y, m - 1, d))); }
function todayISO() { const p = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Brussels", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()); return p; }
/* Deadlines. "2026-11-30": EU Portal grant topic, 17:00 Brussels time (the Portal topic page renders every grant
   deadline that way). "2026-11-30T12:00|Europe/Belgrade": time and zone stated by the organiser. "2026-11-30|~": the
   organiser states only a date; the call stays open until 23:59 Brussels time and the page says the time is not stated.
   ingest/deadlines.py and src/core.js read the same forms. A call closes at that instant, not at midnight. */
const DL_TIME = "17:00", DL_TZ = "Europe/Brussels";
function tzOffsetMin(utcMs, tz) {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(new Date(utcMs));
  const m = {}; parts.forEach((p) => (m[p.type] = p.value));
  return (Date.UTC(+m.year, +m.month - 1, +m.day, +m.hour % 24, +m.minute, +m.second) - utcMs) / 6e4;
}
const DLPARSE = new Map();
function dlParse(s) {
  let v = DLPARSE.get(s); if (v) return v;
  const m = /^(\d{4}-\d\d-\d\d)(?:T(\d\d:\d\d)\|([A-Za-z_]+\/[A-Za-z_]+)|(\|~))?$/.exec(s) || [];
  v = m[2] ? { date: m[1], time: m[2], tz: m[3], kind: "time" } : m[4] ? { date: m[1], time: "23:59", tz: DL_TZ, kind: "date" } : { date: m[1] || String(s).slice(0, 10), time: DL_TIME, tz: DL_TZ, kind: "portal" };
  DLPARSE.set(s, v); return v;
}
const DLCACHE = new Map();
function dlMs(iso) {
  if (DLCACHE.has(iso)) return DLCACHE.get(iso);
  const p = dlParse(iso); const [y, mo, d] = p.date.split("-").map(Number); const [h, mi] = p.time.split(":").map(Number);
  const guess = Date.UTC(y, mo - 1, d, h, mi); let v = guess - tzOffsetMin(guess, p.tz) * 6e4;
  v = guess - tzOffsetMin(v, p.tz) * 6e4;
  DLCACHE.set(iso, v); return v;
}
const dlDay = (s) => +String(s).slice(8, 10);
const tzCity = (tz) => tz.split("/").pop().replace(/_/g, " ");
function shortTime(iso) { const p = dlParse(iso); return p.kind === "date" ? "" : p.time; }
function cardTime(iso) { const p = dlParse(iso); return p.kind === "portal" ? `${DL_TIME} ${t("brussels")}` : p.kind === "time" ? `${p.time} ${t("tzTime", tzCity(p.tz))}` : t("timeUnknownShort"); }
function dlPlain(iso) { const p = dlParse(iso); return p.kind === "portal" ? `${p.date} 17:00 Brussels time` : p.kind === "time" ? `${p.date} ${p.time} ${p.tz} time` : `${p.date} (time not stated by the source; treat it as possibly earlier than end of day)`; }
function timeNoteFor(c) { const n = nextDl(c) || c.deadlines[0]; const k = n ? dlParse(n).kind : "portal"; return t(k === "portal" ? "timeNote" : k === "time" ? "timeNoteOrg" : "timeNoteDate"); }
const msLeft = (iso) => dlMs(iso) - Date.now();
function daysUntil(iso) { return Math.max(0, Math.floor(msLeft(iso) / DAY)); }
function calDays(iso) { const a = Date.parse(todayISO() + "T00:00:00Z"), b = Date.parse(iso.slice(0, 10) + "T00:00:00Z"); return Math.round((b - a) / DAY); }
function nextDl(c) { const now = Date.now(); return c.deadlines.find((d) => dlMs(d) > now) || null; }
const isOpen = (c) => !!nextDl(c);
function leftText(iso) {
  const ms = msLeft(iso); if (ms <= 0) return t("closedNow");
  if (ms < DAY) return t("closesIn", Math.floor(ms / 36e5), Math.floor((ms % 36e5) / 6e4));
  const cd = calDays(iso); if (cd <= 0) return t("closesToday"); if (cd === 1) return t("closesTomorrow");
  return t("daysLeft", cd);
}
const leftSpan = (iso, cls) => `<span class="${cls}" data-dl="${iso}">${esc(leftText(iso))}</span>`;
function timeText(iso) {
  const p = dlParse(iso); if (p.kind === "date") return t("timeUnknown");
  const ms = dlMs(iso); const off = tzOffsetMin(ms, p.tz);
  let s;
  if (p.kind === "portal") { const abbr = off === 120 ? "CEST" : off === 60 ? "CET" : ""; s = `${DL_TIME} ${t("brussels")}${abbr ? " (" + abbr + ")" : ""}`; }
  else s = `${p.time} ${t("tzTime", tzCity(p.tz))}`;
  const local = -new Date(ms).getTimezoneOffset();
  if (local !== off) s += " · " + t("yourTime", new Intl.DateTimeFormat(loc(), { hour: "2-digit", minute: "2-digit" }).format(new Date(ms)));
  return s;
}

/* ---------- eligibility ---------- */
const ELCLS = { Y: "yes", P: "partial", N: "no", C: "unknown" };
// Texts from the sources (call titles, call names, divisions, notes the importer could not render, official texts)
// in the page language. Templates mark them with trs() (short: translated at once) or data-tr="b" (official text:
// translated when the visitor asks, or at once when a kept translation exists). POST /api/translate-text keeps every
// translation for all visitors, so each text is translated once.
const trs = (s) => `<span data-tr="s">${esc(s)}</span>`;
const TRX = { mem: new Map(), busy: false, again: false };
async function trPost(mode, texts, again) {
  try {
    const r = await fetch("api/translate-text", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ lang, mode, texts }) });
    const j = r.ok ? await r.json() : null;
    // New texts reach the model only with a visitor pass (one Turnstile check); kept translations come without one.
    if (j && j.pass === "required" && !again && await visitorPass()) return trPost(mode, texts, true);
    return j;
  } catch (err) { return null; }
}
// An official text in pieces of at most 7,000 characters, cut at paragraph breaks (the server takes 8,000).
function trPieces(s) {
  const out = []; let cur = "";
  for (const p of String(s).split(/(?<=\n\n)/)) {
    if (cur && cur.length + p.length > 7000) { out.push(cur); cur = ""; }
    cur += p; while (cur.length > 7000) { out.push(cur.slice(0, 7000)); cur = cur.slice(7000); }
  }
  if (cur.trim()) out.push(cur);
  return out.map((x) => x.trim()).filter(Boolean);
}
function trShort(el, text) { el.textContent = text; el.dataset.trL = lang; el.classList.add("tr-m"); el.title = t("trTitle") + el.dataset.trO.slice(0, 300); }
function trBlock(el, text) {
  el.textContent = text; el.dataset.trL = lang; el.dataset.trT = text;
  const old = el.previousElementSibling && el.previousElementSibling.classList.contains("tr-bar") ? el.previousElementSibling : null;
  const bar = old || document.createElement("p");
  bar.className = "fine tr-bar"; bar.innerHTML = `${esc(t("trNote"))} <button type="button" class="linkbtn">${esc(t("trOrig"))}</button>`;
  if (!old) el.before(bar);
  const b = bar.querySelector("button");
  b.addEventListener("click", () => { const orig = el.textContent !== el.dataset.trO; el.textContent = orig ? el.dataset.trO : el.dataset.trT; b.textContent = t(orig ? "trTr" : "trOrig"); });
}
async function trBlockRun(el, bar) {
  const pieces = trPieces(el.dataset.trO), outs = [];
  bar.innerHTML = `<span class="ec-loader" aria-hidden="true"></span> ${esc(t("trWorking"))}`;
  for (const p of pieces) { const r = await trPost("long", [p]); const x = r && r.tr && r.tr[0]; if (!x) { bar.innerHTML = esc(t("trFail")) + ` <button type="button" class="linkbtn">${esc(t("trBtn"))}</button>`; bar.querySelector("button").addEventListener("click", () => trBlockRun(el, bar)); return; } outs.push(x); }
  const text = outs.join("\n\n"); TRX.mem.set(lang + "\n" + el.dataset.trO, text); trBlock(el, text);
}
async function trScan() {
  if (!window.ECsr) return;
  if (TRX.busy) { TRX.again = true; return; }
  TRX.busy = true;
  try {
    const short = [], blocks = [];
    for (const el of document.querySelectorAll("#app [data-tr], #chatLog [data-tr]")) {
      if (el.dataset.trL === lang || el.dataset.trSkip === lang) continue;
      if (el.dataset.trO === undefined) el.dataset.trO = el.textContent;
      const o = el.dataset.trO;
      if (!window.ECsr.needsTr(o, lang)) { el.dataset.trSkip = lang; continue; }
      const m = TRX.mem.get(lang + "\n" + o);
      if (m) { if (el.dataset.tr === "b") trBlock(el, m); else trShort(el, m); continue; }
      (el.dataset.tr === "b" ? blocks : short).push(el);
    }
    // Short texts: batches of at most 25 texts and 4,000 characters.
    const todo = [...new Set(short.map((el) => el.dataset.trO.replace(/\s+/g, " ").trim()))];
    for (let i = 0; i < todo.length;) {
      const batch = []; let n = 0;
      while (i < todo.length && batch.length < 25 && (n + todo[i].length <= 4000 || !batch.length)) { n += todo[i].length; batch.push(todo[i++]); }
      const r = await trPost("short", batch);
      if (!r || !r.tr) break;
      batch.forEach((x, j) => { if (r.tr[j]) TRX.mem.set(lang + "\n" + x, r.tr[j]); });
      if (r.limited || r.unavailable) break;
    }
    for (const el of short) { const x = TRX.mem.get(lang + "\n" + el.dataset.trO.replace(/\s+/g, " ").trim()); if (x) { TRX.mem.set(lang + "\n" + el.dataset.trO, x); trShort(el, x); } else el.dataset.trSkip = lang; }
    // Official texts: shown translated when a kept translation exists; otherwise a button asks for one.
    for (const el of blocks) {
      const pieces = trPieces(el.dataset.trO);
      const r = await trPost("lookup", pieces);
      if (r && r.tr && r.tr.length === pieces.length && r.tr.every(Boolean)) { const x = r.tr.join("\n\n"); TRX.mem.set(lang + "\n" + el.dataset.trO, x); trBlock(el, x); continue; }
      if (el.dataset.trBtn === lang) continue;
      el.dataset.trBtn = lang;
      const bar = document.createElement("p"); bar.className = "fine tr-bar";
      bar.innerHTML = `<button type="button" class="btn quiet">${esc(t("trBtn"))}</button>`;
      el.before(bar);
      bar.querySelector("button").addEventListener("click", () => trBlockRun(el, bar));
    }
  } finally { TRX.busy = false; if (TRX.again) { TRX.again = false; setTimeout(trScan, 50); } }
}
let trTimer = null;
const trSoon = () => { clearTimeout(trTimer); trTimer = setTimeout(trScan, 250); };
new MutationObserver(trSoon).observe(document.getElementById("app"), { childList: true, subtree: true });
// Texts the importer writes in English (reasons, notes, programme summaries) in the page language (org/datatext.js).
const dt = (s) => (lang === "sr" && window.ECsr ? window.ECsr.data(s) : s);
const pgx = (p) => (p && lang === "sr" && window.ECsr ? window.ECsr.prog(p) : p);
const srcName = (s) => (lang === "sr" && window.ECsr ? window.ECsr.source(s) : s);
const progName = (c) => (P[c.programme] ? pgx(P[c.programme]).name : c.programmeName);
function elig(c, cc) { const e = c.eligibility[cc]; if (!e) return { s: "C", note: "" }; return { s: e[0], note: dt(c.reasons[e[1]] || "") }; }
function stampHTML(c, cc, short) {
  if (!cc) return `<span class="pick-country">${esc(t("pickCountry"))}</span>`;
  const e = elig(c, cc);
  return `<span class="stamp ${ELCLS[e.s]}" title="${esc(e.note)}"><span class="dot" aria-hidden="true"></span>${esc(nm(IDX.countries[cc]))}: ${esc(t((short ? "elShort" : "el") + e.s))}</span>`;
}

/* ---------- filters ---------- */
const FACETS = ["status", "scope", "applicants", "sectors", "programmes", "deadline", "types", "partnership"]; // funding: budget range below
const emptyFilters = () => ({ q: "", country: store.get("country", ""), status: [], scope: [], applicants: [], sectors: [], programmes: [], budget: null, budgetUnknown: false, deadline: [], types: [], partnership: [], elig: ["Y", "P", "C"], sort: "deadline" });
let F = emptyFilters();
// Set once the visitor chooses a country or applicant group, or opens a shared search: the organisation's defaults
// (orgDefaults) then leave the pickers alone for the rest of the visit.
let PICKED = /^#s\?/.test(location.hash), ORG_DEF = null;
/* ---------- budget per project (dual-range filter) ----------
   Amount per project in euros, from the call's own funding data: the stated range or maximum per grant, or the topic
   budget divided by the expected number of grants (an estimate). Other currencies are converted at the ECB reference
   rate written by the importer (META.fx); without a rate the call counts as having no amount in euros. A total budget
   (topic or open call) is not an amount per project: it only shows that no project can receive more than the total. */
const BUDGET_CACHE = new Map(); let BMAX = null; const BMIN = 1000, BSTEPS = 1000;
function toEur(v, cur) { if (v == null) return null; if (!cur || cur === "EUR") return v; const r = META.fx && META.fx.rates && META.fx.rates[cur]; return r ? v / r : null; }
function amountOf(c) {
  if (BUDGET_CACHE.has(c.key)) return BUDGET_CACHE.get(c.key);
  const f = c.funding || {}, cur = f.currency || "EUR";
  const lo0 = f.minPerGrant || f.maxPerGrant || f.approxPerGrant || null, hi0 = f.maxPerGrant || f.minPerGrant || f.approxPerGrant || null;
  let a;
  if (lo0) { const lo = toEur(lo0, cur), hi = toEur(hi0, cur); a = lo == null ? { kind: "none", cap: null, cur } : { kind: "range", lo, hi, cur, est: !f.minPerGrant && !f.maxPerGrant }; }
  else { const total = f.topicBudget || f.callBudget || null; a = { kind: "none", cap: total ? toEur(total, cur) : null, cur }; }
  BUDGET_CACHE.set(c.key, a); return a;
}
// Highest amount per project among the open calls, rounded up to the next thousand: the right end of the slider.
function budgetMax() { if (BMAX == null) { let m = 0; for (const c of CALLS) if (isOpen(c)) { const a = amountOf(c); if (a.kind === "range" && a.hi > m) m = a.hi; } BMAX = Math.ceil(m / 1000) * 1000; } return BMAX; }
// The slider moves on a logarithmic scale (amounts run from a few thousand to tens of millions); values are rounded to two significant digits.
const nice = (v) => { if (v < 1000) return Math.round(v / 100) * 100; const p = Math.pow(10, Math.floor(Math.log10(v)) - 1); return Math.round(v / p) * p; };
function valAt(pos, max) { if (pos <= 0) return 0; if (pos >= BSTEPS) return max; return Math.min(max, nice(Math.exp(Math.log(BMIN) + (pos / BSTEPS) * (Math.log(max) - Math.log(BMIN))))); }
function posOf(v, max) { if (v <= 0) return 0; if (v >= max) return BSTEPS; return Math.round(BSTEPS * (Math.log(Math.max(v, BMIN)) - Math.log(BMIN)) / (Math.log(max) - Math.log(BMIN))); }
function inBudget(c, f) {
  if (!f.budget) return true;
  const a = amountOf(c);
  if (a.kind === "range") return a.hi >= f.budget.lo && a.lo <= f.budget.hi;
  if (a.cap != null && a.cap < f.budget.lo) return false; // even the whole budget is below the minimum
  return f.budgetUnknown;
}
const eur = (v) => new Intl.NumberFormat(loc(), { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(v);
const budgetLabel = (b) => `${eur(b.lo)} – ${eur(b.hi)}`;
function bucketOf(c) { const n = nextDl(c); if (!n) return null; const d = daysUntil(n); return d <= 7 ? "week" : d <= 30 ? "month" : d <= 92 ? "quarter" : "later"; }
function inBucket(c, id) { const b = bucketOf(c); if (!b) return false; const o = ["week", "month", "quarter", "later"]; return id === "later" ? b === "later" : o.indexOf(b) <= o.indexOf(id); }
/* Serbian search words also find the calls' English text: each word or glossary phrase may be found as written or
   by an English alternative (site/org/query.js, glossary site/org/glossary-sr-en.json). Words the glossary does not
   know and that find few calls are translated by the server once (POST /api/query-en) and kept for every visitor.
   Until the module has loaded, every word must occur as written. */
let QX = null, QG = { key: "" }, QEN = {}, QASKED = new Set(), qenTimer = null;
import("./org/query.js").then(async (m) => {
  let idx = null; try { idx = m.parseGlossary(await getJSON("org/glossary-sr-en.json")); } catch (err) { /* no glossary: words as written, and the server translation */ }
  QX = { m, idx }; QG = { key: "" };
  if (lastRoute === "home" && F.q) { renderResults(); askQueryEn(); }
}).catch(() => {});
function qGroups(q) {
  const key = q + "\u0000" + Object.keys(QEN).length;
  if (QG.key !== key) QG = { key, groups: QX.m.queryGroups(q, QX.idx, { extra: QEN, plain: norm }) };
  return QG.groups;
}
// The result per call is kept for the current query: the filter counts ask the same call once per option.
let QM = { key: "", m: new WeakMap() };
function qMatch(c, q) {
  const key = (QX ? "x" : "p") + q + "\u0000" + Object.keys(QEN).length;
  if (QM.key !== key) QM = { key, m: new WeakMap() };
  let v = QM.m.get(c);
  if (v === undefined) {
    v = QX ? QX.m.matchGroups(hay(c), qGroups(q)) : norm(q).split(/\s+/).filter(Boolean).every((w) => hay(c).includes(w));
    QM.m.set(c, v);
  }
  return v;
}
const qAlsoEn = (q) => (QX && q ? QX.m.groupAlternatives(qGroups(q)) : []);
// Ask the server for English of the query's words that the glossary does not know and that find fewer than 3 open calls.
// Called on typing, on submit, and by route() for #s?... addresses (a changed hash, Back/Forward, a reload).
// Each word is asked once per page; a word whose request failed may be asked again. Answers only add words to QEN, and
// the results are redrawn only if the search shown now uses one of the new words, so a late answer never replaces them.
function askQueryEn() {
  clearTimeout(qenTimer);
  if (!QX || !F.q) return;
  const q = F.q;
  qenTimer = setTimeout(async () => {
    if (F.q !== q || lastRoute !== "home") return;
    const groups = qGroups(q);
    const words = QX.m.unknownWords(groups, CALLS.filter(isOpen).map(hay)).filter((w) => w.length >= 4 && !QASKED.has(w));
    if (!words.length) return;
    words.forEach((w) => QASKED.add(w));
    const typed = Object.fromEntries(QX.m.queryWords(q).map((w) => [w.folded, w.plain]));
    let answered = false;
    try {
      const ask = () => fetch("/api/query-en", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ words: words.map((w) => ({ w, s: typed[w] || w })) }) });
      let r = await ask(), j = r.ok ? await r.json() : {};
      if (j.pass === "required" && await visitorPass()) { r = await ask(); j = r.ok ? await r.json() : {}; }
      answered = r.ok && j.pass !== "required" && !j.limited;
      const fresh = new Set();
      for (const [w, en] of Object.entries(j.en || {})) if (en && !QEN[w]) { QEN[w] = en; fresh.add(w); }
      if (fresh.size && lastRoute === "home" && F.q && QX.m.queryWords(F.q).some((x) => fresh.has(x.folded))) renderResults();
    } catch (err) { /* offline: the words stay as written */ }
    if (!answered) words.forEach((w) => { if (!QEN[w]) QASKED.delete(w); });
  }, 700);
}
const HAY = new Map();
function hay(c) { if (!HAY.has(c.key)) HAY.set(c.key, norm([c.title, c.id, c.callId, c.callTitle, c.programmeName, (c.keywords || []).join(" "), (c.tags || []).join(" "), c.description, c.cascade ? c.cascade.project + " " + c.cascade.projectName : "", c.sectors.map((s) => IDX.sectors[s] ? IDX.sectors[s].en + " " + IDX.sectors[s].sr : s).join(" ")].join(" "))); return HAY.get(c.key); }
function match(c, f, skip) {
  if (!isOpen(c)) return false;
  if (f.q && !qMatch(c, f.q)) return false;
  const any = (arr, fn) => arr.length === 0 || arr.some(fn);
  if (skip !== "status" && !any(f.status, (s) => (c.status || "open") === s)) return false;
  if (skip !== "scope" && !any(f.scope || [], (s) => (c.scope || "eu") === s)) return false;
  if (skip !== "applicants" && !any(f.applicants, (s) => c.applicants.includes(s))) return false;
  if (skip !== "sectors" && !any(f.sectors, (s) => c.sectors.includes(s))) return false;
  if (skip !== "programmes" && !any(f.programmes, (s) => c.programme === s)) return false;
  if (skip !== "types" && !any(f.types, (s) => c.type === s)) return false;
  if (skip !== "partnership" && !any(f.partnership, (s) => c.partnership === s)) return false;
  if (skip !== "funding" && !inBudget(c, f)) return false;
  if (skip !== "deadline" && !any(f.deadline, (s) => inBucket(c, s))) return false;
  if (skip !== "elig" && f.country && !f.elig.includes(elig(c, f.country).s)) return false;
  return true;
}
/* With a country chosen, eligible calls come first, then "eligible with a condition", then "check",
   then "not eligible"; inside each group the chosen sort applies. The closing-soon strip and the
   Deadlines page stay in pure deadline order. */
const ELRANK = { Y: 0, P: 1, C: 2, N: 3 };
function sortList(list) {
  const amt = (c) => { const a = amountOf(c); return a.kind === "range" ? a.hi : -1; };
  const by = F.sort === "funding" ? (a, b) => amt(b) - amt(a) : (a, b) => (nextDl(a) || "9").localeCompare(nextDl(b) || "9");
  if (!F.country) return list.sort(by);
  return list.sort((a, b) => ELRANK[elig(a, F.country).s] - ELRANK[elig(b, F.country).s] || by(a, b));
}
/* Cards with a small heading where the eligibility group changes (only when a country is chosen). */
// Cards from..to of a list, with a heading wherever the eligibility group changes (when a country is chosen).
function cardsGrouped(list, from = 0, to = list.length) {
  const part = list.slice(from, to);
  if (!F.country) return part.map(card).join("");
  let prev = from > 0 ? elig(list[from - 1], F.country).s : null;
  return part.map((c) => { const s = elig(c, F.country).s; const head = s !== prev ? `<div class="group-head ${ELCLS[s]}"><span class="dot" aria-hidden="true"></span>${esc(t("el" + s))} <span class="mono">${list.filter((x) => elig(x, F.country).s === s).length}</span></div>` : ""; prev = s; return head + card(c); }).join("");
}
/* Long lists are drawn PAGE cards at a time. Drawing all 571 cards took about a second after every filter click or
   keystroke, long enough for a second click to land and undo the first. The next cards are added when the end of the
   list comes near the screen, or with the button. */
const PAGE = 40;
function moreCards(box, list, n, onGrow) {
  if (!box || n >= list.length) return;
  const wrap = document.createElement("div"); wrap.className = "cards-more";
  const b = document.createElement("button"); b.type = "button"; b.className = "btn quiet";
  const label = () => { b.textContent = t("moreCalls", list.length - n); };
  label(); wrap.appendChild(b); box.after(wrap);
  let io = null;
  const grow = () => {
    if (!box.isConnected) { if (io) io.disconnect(); return; }
    const m = Math.min(list.length, n + PAGE);
    const tpl = document.createElement("template"); tpl.innerHTML = cardsGrouped(list, n, m);
    bindSaves(tpl.content); box.appendChild(tpl.content); n = m; if (onGrow) onGrow(n);
    if (n >= list.length) { if (io) io.disconnect(); wrap.remove(); return; }
    label(); if (io) { io.unobserve(wrap); io.observe(wrap); }
  };
  b.addEventListener("click", grow);
  if ("IntersectionObserver" in window) { io = new IntersectionObserver((es) => { if (es[0].isIntersecting) grow(); }, { rootMargin: "900px 0px" }); io.observe(wrap); }
}
function facetCount(facet, id) { const f = Object.assign({}, F, { [facet]: [id] }); return CALLS.filter((c) => match(c, f)).length; }

/* ---------- formatting ---------- */
function money(n, cur) { if (!cur) return new Intl.NumberFormat(loc(), { maximumFractionDigits: 0 }).format(n) + ` (${t("noCurrency")})`; return new Intl.NumberFormat(loc(), { style: "currency", currency: cur, maximumFractionDigits: 0 }).format(n); }
function fundingText(c) {
  const f = c.funding || {};
  const conv = (v) => (f.currency && f.currency !== "EUR" && toEur(v, f.currency) != null ? ` (${t("approx")} ${eur(toEur(v, f.currency))})` : "");
  if (f.minPerGrant && f.maxPerGrant && f.minPerGrant !== f.maxPerGrant) return `${money(f.minPerGrant, f.currency)} – ${money(f.maxPerGrant, f.currency)} ${t("perGrant")}${conv(f.maxPerGrant)}`;
  if (f.maxPerGrant) return `${t("upTo")} ${money(f.maxPerGrant, f.currency)} ${t("perGrant")}${conv(f.maxPerGrant)}`;
  if (f.topicBudget) return `${t("topicBudget")} ${money(f.topicBudget, f.currency)}${f.expectedGrants ? " " + t("forGrants", f.expectedGrants) : ""}${conv(f.topicBudget)}`;
  if (f.callBudget) return `${t("callBudget")} ${money(f.callBudget, f.currency)}${conv(f.callBudget)}`;
  return t("notStated");
}
function deadlineHTML(c, long) {
  const n = nextDl(c); if (!n) return "–";
  const d = daysUntil(n); const later = c.deadlines.filter((x) => x > n).length;
  return `<span>${esc(fmtDate(n, long ? {} : { month: "short" }))}${(long ? timeText(n) : shortTime(n)) ? ", " + esc(long ? timeText(n) : shortTime(n)) : ""}</span>${leftSpan(n, "left" + (d > 30 ? " calm" : ""))}${later ? `<span class="left calm">${esc(t("moreCutoffs", later))}</span>` : ""}${long ? `<span class="fine">${esc(timeNoteFor(c))}</span>` : ""}`;
}
const tagList = (ids, dict, cls, max) => { const s = ids.slice(0, max); const more = ids.length - s.length; return s.map((id) => `<span class="tag ${cls}">${esc(nm(dict[id]) || id)}</span>`).join("") + (more > 0 ? `<span class="tag ${cls}">+${more}</span>` : ""); };
const isSoon = (c) => c.status === "forthcoming";
const isNew = (c) => c.firstSeen && Date.now() - Date.parse(c.firstSeen) < 7 * DAY;
const newBadge = (c) => (isNew(c) ? `<span class="badge new">${esc(t("newBadge"))}</span>` : "");
const scopeBadge = (c) => (c.scope && c.scope !== "eu" ? `<span class="badge scope">${esc(t("sc_" + c.scope))}</span>` : "");
const typeBadge = (c) => c.type === "cascade" ? `<span class="badge demo">${esc(t("tCascade"))}</span>` : c.type === "external" ? `<span class="badge s-opening">${esc(t("tExternal"))}</span>` : "";
const progShort = (c) => (P[c.programme] && pgx(P[c.programme]).short) || c.programmeName || c.programme;

/* ---------- saved ---------- */
let SAVED = new Set(store.get("saved2", []));
function toggleSave(k) { SAVED.has(k) ? SAVED.delete(k) : SAVED.add(k); store.set("saved2", [...SAVED]); updateSavedCount(); document.querySelectorAll(`[data-save="${k}"]`).forEach(setSaveBtn); }
function setSaveBtn(b) { const on = SAVED.has(b.dataset.save); b.setAttribute("aria-pressed", on); b.textContent = on ? "★ " + t("saved") : "☆ " + t("save"); }
function updateSavedCount() { const el = document.getElementById("savedCount"); const n = [...SAVED].filter((k) => BYKEY[k] && isOpen(BYKEY[k])).length; el.hidden = n === 0; el.textContent = n; }
const bindSaves = (root) => root.querySelectorAll("[data-save]").forEach((b) => { setSaveBtn(b); b.addEventListener("click", () => toggleSave(b.dataset.save)); });

/* ---------- card ---------- */
const ICON = {
  search: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>',
  money: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M17 6.5A7 7 0 1 0 17 17.5"/><path d="M4 10h9M4 14h9"/></svg>',
  type: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M4 5h11l5 5v9H4z"/><path d="M15 5v5h5"/></svg>',
  people: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="9" cy="8" r="3"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><path d="M16 5a3 3 0 0 1 0 6M21 20c0-2.6-1.7-4.9-4-5.7"/></svg>'
};
function card(c) {
  const n = nextDl(c); const d = n ? daysUntil(n) : null; const later = n ? c.deadlines.filter((x) => x > n).length : 0;
  return `<article class="card">
    <div class="card-date${d != null && d <= 14 ? " urgent" : ""}">${n ? `<span class="cd-l">${esc(t("applyBy"))}</span><span class="cd-d">${dlDay(n)}</span><span class="cd-m">${esc(fmtDate(n, { day: undefined, month: "short" }))}</span><span class="cd-t">${esc(cardTime(n))}</span>${leftSpan(n, "cd-left")}${later ? `<span class="cd-more">${esc(t("moreCutoffs", later))}</span>` : ""}` : "–"}</div>
    <div class="card-main">
      <div class="card-kicker"><a href="#p-${esc(c.programme)}">${esc(progShort(c))}</a><span class="sep" aria-hidden="true"></span><span class="mono">${c.cascade ? esc(t("organiser")) + ": " + esc(c.cascade.project || "") : esc(c.id)}</span>${scopeBadge(c)}${typeBadge(c)}${newBadge(c)}</div>
      ${isSoon(c) ? `<div class="cc-soon">${esc(c.opens ? t("opensOn", fmtDate(c.opens, { year: undefined, month: "short" })) : t("stSoon"))}</div>` : ""}
      <h3><a href="#c-${c.key}">${trs(c.title)}</a></h3>
      ${(c.cascade ? c.cascade.projectName : c.callTitle) && (c.cascade ? c.cascade.projectName : c.callTitle) !== c.title ? `<div class="body">${trs(c.cascade ? c.cascade.projectName : c.callTitle)}</div>` : ""}
      <ul class="meta-line">
        <li title="${esc(t("funding"))}">${ICON.money}<span>${esc(fundingText(c))}</span></li>
        <li title="${esc(t("type"))}">${ICON.type}<span>${esc(nm(IDX.types[c.type]))}</span></li>
        <li title="${esc(t("partnership"))}">${ICON.people}<span>${esc(nm(IDX.partnership[c.partnership]))}</span></li>
      </ul>
      <div class="tags">${tagList(c.sectors, IDX.sectors, "", 4)}${tagList(c.applicants, IDX.applicants, "app", 3)}</div>
    </div>
    <div class="card-side">
      <div class="elig-row">${stampHTML(c, F.country)}</div>
      <div class="card-actions"><a class="btn ext" href="${esc(c.url)}" target="_blank" rel="noopener">${esc(t("official"))} <span class="arr" aria-hidden="true">↗</span></a><div class="row"><a class="btn ghost" href="#c-${c.key}">${esc(t("details"))}</a><button type="button" class="savebtn" data-save="${c.key}"></button></div></div>
    </div>
  </article>`;
}

/* ---------- loading animation: every element with class "ec-loader" plays it. The player and the animation are
   loaded on first use; an animation started later joins the same beat, so a redrawn status line does not jump. ---------- */
const Loader = (() => {
  const PERIOD = 1200, FRAMES = 30;   // 30 frames at 25 fps
  const live = new Map(); let lib = null, data = null, wait = null;
  function load() {
    if (!wait) wait = Promise.all([
      new Promise((ok, no) => { if (window.lottie) return ok(window.lottie); const sc = document.createElement("script"); sc.src = "vendor/lottie_light.min.js"; sc.onload = () => ok(window.lottie); sc.onerror = no; document.head.appendChild(sc); }),
      fetch("vendor/loader.json").then((r) => { if (!r.ok) throw new Error("loader"); return r.text(); }),
    ]).then(([l, d]) => { lib = l; data = d; }).catch(() => { wait = null; });
    return wait;
  }
  function mount(el) {
    if (live.has(el)) return;
    live.set(el, null);
    load().then(() => {
      if (!lib || !el.isConnected || live.get(el)) return;
      const a = lib.loadAnimation({ container: el, renderer: "svg", loop: true, autoplay: false, animationData: JSON.parse(data), rendererSettings: { preserveAspectRatio: "xMidYMid meet" } });
      live.set(el, a);
      // Reduced motion: the mark still plays, at half speed, so work in progress never looks frozen.
      if (matchMedia("(prefers-reduced-motion: reduce)").matches) a.setSpeed(0.5);
      a.goToAndPlay(((performance.now() % PERIOD) / PERIOD) * FRAMES, true);
    });
  }
  function sweep() { for (const [el, a] of live) if (!el.isConnected) { if (a) a.destroy(); live.delete(el); } }
  function scan(n) { if (n.nodeType !== 1) return; if (n.classList.contains("ec-loader")) mount(n); else if (n.firstElementChild) n.querySelectorAll(".ec-loader").forEach(mount); }
  new MutationObserver((ms) => {
    let gone = false;
    for (const m of ms) { if (m.target.closest && m.target.closest(".ec-loader")) continue; m.addedNodes.forEach(scan); if (m.removedNodes.length) gone = true; }
    if (gone && live.size) sweep();
  }).observe(document.documentElement, { childList: true, subtree: true });
  return { scan: () => scan(document.body) };
})();

/* ---------- hero: field of dotted wave lines (canvas). Slow, pauses when hidden, still under reduced motion ---------- */
const Wave = (() => {
  let cv = null, ctx = null, raf = 0, io = null, ro = null, visible = true, W = 0, H = 0, dpr = 1, cA = "117,101,148", cB = "208,108,204", cC = "110,156,96", boost = 1, last = 0, t0 = 0;
  const still = () => window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  function colours() { const cs = getComputedStyle(document.documentElement); cA = cs.getPropertyValue("--wave-a").trim() || cA; cB = cs.getPropertyValue("--wave-b").trim() || cB; cC = cs.getPropertyValue("--wave-c").trim() || cC; boost = parseFloat(cs.getPropertyValue("--wave-alpha")) || 1; }
  function size() { if (!cv) return; const r = cv.getBoundingClientRect(); dpr = Math.min(2, window.devicePixelRatio || 1); W = r.width; H = r.height; cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); draw(t0); }
  const smooth = (a, b, x) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); };
  function draw(t) {
    if (!ctx || !W) return;
    ctx.clearRect(0, 0, W, H);
    const narrow = W < 720, lines = narrow ? 14 : 22, gap = narrow ? 8 : 9, dot = 2;
    const top = narrow ? H * 0.55 : H * 0.18, span = H - top + 20;
    for (let i = 0; i < lines; i++) {
      const peach = i % 6 === 3, third = i % 7 === 5;
      ctx.fillStyle = `rgb(${peach ? cB : third ? cC : cA})`;
      const base = top + (i / (lines - 1)) * span;
      const amp = 14 + 26 * Math.sin(i * 0.37 + 1.1) ** 2;
      for (let x = -gap; x < W + gap; x += gap) {
        const u = x / W;
        const y = base + amp * Math.sin(u * 5.2 + t * 0.00022 + i * 0.28) + 9 * Math.sin(u * 11.0 - t * 0.00013 + i * 0.55);
        const fade = narrow ? 0.4 : 0.1 + 0.75 * smooth(0.15, 0.85, u);
        const depth = 0.55 + 0.45 * (i / lines);
        ctx.globalAlpha = Math.min(1, (peach || third ? 1 : 0.8) * fade * depth * boost);
        ctx.fillRect(x, y, dot, dot);
      }
    }
    ctx.globalAlpha = 1;
  }
  function loop(ts) {
    raf = 0;
    if (!cv || !cv.isConnected) return stop();
    if (ts - last > 33) { t0 = ts; draw(ts); last = ts; }
    if (visible && !document.hidden && !still()) raf = requestAnimationFrame(loop);
  }
  function play() { if (!raf && cv && visible && !document.hidden && !still()) raf = requestAnimationFrame(loop); }
  function stop() { if (raf) cancelAnimationFrame(raf); raf = 0; if (io) io.disconnect(); if (ro) ro.disconnect(); io = ro = null; }
  function mount(el) {
    stop(); cv = el; if (!cv || !cv.getContext) return; ctx = cv.getContext("2d"); colours();
    if ("ResizeObserver" in window) { ro = new ResizeObserver(size); ro.observe(cv); } size();
    if ("IntersectionObserver" in window) { io = new IntersectionObserver((es) => { visible = es[0].isIntersecting; visible ? play() : (raf && cancelAnimationFrame(raf), raf = 0); }); io.observe(cv); }
    play();
  }
  document.addEventListener("visibilitychange", () => (document.hidden ? (raf && cancelAnimationFrame(raf), raf = 0) : play()));
  if (window.matchMedia) {
    matchMedia("(prefers-color-scheme: dark)").addEventListener?.("change", () => { colours(); draw(t0); });
    matchMedia("(prefers-reduced-motion: reduce)").addEventListener?.("change", () => { draw(t0); play(); });
  }
  return { mount, refresh: () => { colours(); draw(t0); } };
})();

/* ---------- home ---------- */
function groupMatch(groups, key, sel) { const g = groups.find((g) => g[key].length === sel.length && g[key].every((x) => sel.includes(x))); return g ? g.id : ""; }
function countryOptions(sel, withAny) {
  const labels = TAX.countryGroupLabels; const order = ["WB6", "EU27", "EEA-EFTA", "EAST", "OTHER"];
  return (withAny ? `<option value="">${esc(t("anyCountry"))}</option>` : "") + order.map((g) => `<optgroup label="${esc(labels[g][lang === "sr" ? 1 : 0])}">${TAX.countries.filter((c) => c.group === g).sort((a, b) => nm(a).localeCompare(nm(b))).map((c) => `<option value="${c.id}"${c.id === sel ? " selected" : ""}>${esc(nm(c))}</option>`).join("")}</optgroup>`).join("");
}
function renderHome() {
  const app = document.getElementById("app");
  // typed into the early hero (preHero) before the data arrived: keep the words and the cursor
  const pre = document.getElementById("q"), preFocus = pre && pre.dataset.pre === "1" && document.activeElement === pre;
  if (pre && pre.dataset.pre === "1" && pre.value.trim() && !F.q) F.q = pre.value.trim();
  const ag = groupMatch(TAX.applicantGroups, "applicants", F.applicants), sg = groupMatch(TAX.sectorGroups, "sectors", F.sectors);
  const soon = CALLS.filter((c) => isOpen(c) && daysUntil(nextDl(c)) <= 14).sort((a, b) => nextDl(a).localeCompare(nextDl(b))).slice(0, 12);
  app.innerHTML = `
  <section class="hero"><canvas class="wave" aria-hidden="true"></canvas><div class="wrap">
    <h1>${esc(t("heroTitleA"))} <span class="h1-accent">${esc(t("heroTitleB"))}</span></h1><p class="lede">${esc(t("heroLede"))}</p>
    <form class="builder" id="builder" role="search">
      <div class="searchrow"><span class="sicon" aria-hidden="true">${ICON.search}</span><label class="vh" for="q">${esc(t("searchPh"))}</label><input id="q" type="search" placeholder="${esc(t("searchPh"))}" value="${esc(F.q)}" autocomplete="off"><button class="btn big" type="submit">${esc(t("search"))}</button></div>
      <div class="profile-row">
        <label class="pick${F.country ? " set" : ""}" for="bCountry"><span class="pl">${esc(t("plCountry"))}</span><select id="bCountry">${countryOptions(F.country, true)}</select></label>
        <label class="pick${ag ? " set" : ""}" for="bApp"><span class="pl">${esc(t("plApp"))}</span><select id="bApp"><option value="">${esc(t("anyone"))}</option>${TAX.applicantGroups.map((g) => `<option value="${g.id}"${g.id === ag ? " selected" : ""}>${esc(nm(g))}</option>`).join("")}</select></label>
        <label class="pick${sg ? " set" : ""}" for="bSector"><span class="pl">${esc(t("plSector"))}</span><select id="bSector"><option value="">${esc(t("anything"))}</option>${TAX.sectorGroups.map((g) => `<option value="${g.id}"${g.id === sg ? " selected" : ""}>${esc(nm(g))}</option>`).join("")}</select></label>
      </div>
    </form>
    <button type="button" class="hero-ask" data-chat-open><span aria-hidden="true">✦</span> <span data-ci18n="heroAsk">${esc(ct("heroAsk"))}</span></button>
  </div></section>
  ${soon.length ? `<section class="soon wrap"><div class="soon-head"><h2>${esc(t("closingSoon"))}</h2><a href="#deadlines">${esc(t("seeAll"))}</a></div>
    <div class="soon-list">${soon.map((c) => { const n = nextDl(c); return `<a class="soon-item" href="#c-${c.key}"><div class="dateblock"><div class="d">${dlDay(n)}</div><div class="m">${esc(fmtDate(n, { month: "short", day: undefined, year: undefined }))}</div></div><div style="min-width:0"><div class="t">${trs(c.title)}</div><div class="p">${esc(progShort(c))} · ${leftSpan(n, "")}${F.country ? " · " + esc(nm(IDX.countries[F.country])) + ": " + esc(t("elShort" + elig(c, F.country).s)) : ""}</div></div></a>`; }).join("")}</div></section>` : ""}
  <div class="wrap results-wrap" id="results"><aside class="filters" id="filters" aria-label="${esc(t("filters"))}"></aside><div id="resultsCol" style="min-width:0"></div></div>`;
  const apply = () => refresh();
  document.getElementById("builder").addEventListener("submit", (e) => { e.preventDefault(); clearTimeout(qTimer); F.q = document.getElementById("q").value.trim(); apply(); askQueryEn(); document.getElementById("results").scrollIntoView(); });
  let qTimer = 0;
  document.getElementById("q").addEventListener("input", (e) => { clearTimeout(qTimer); const v = e.target.value.trim(); qTimer = setTimeout(() => { F.q = v; apply(); askQueryEn(); }, 220); });
  document.getElementById("bCountry").addEventListener("change", (e) => { PICKED = true; F.country = e.target.value; store.set("country", F.country); renderHome(); });
  document.getElementById("bApp").addEventListener("change", (e) => { PICKED = true; const g = IDX.applicantGroups[e.target.value]; F.applicants = g ? g.applicants.slice() : []; apply(); });
  document.getElementById("bSector").addEventListener("change", (e) => { const g = IDX.sectorGroups[e.target.value]; F.sectors = g ? g.sectors.slice() : []; apply(); });
  renderFilters(); renderResults(); orgLine(); orgDefaults();
  if (preFocus) { const q = document.getElementById("q"); q.focus(); q.setSelectionRange(q.value.length, q.value.length); if (F.q) askQueryEn(); }
  Wave.mount(app.querySelector("canvas.wave"));
  updateAge();
}
// Fills the home pickers from the signed-in member's organisation (org/app.js searchDefaults). The values are not
// stored, so signing out returns the visitor's own choices on the next load.
function orgDefaults() {
  if (PICKED) return;
  if (!window.ECOrg) { window.addEventListener("ecorg-ready", () => { if (lastRoute === "home") orgDefaults(); }, { once: true }); return; }
  if (!window.ECOrg.searchDefaults) return;
  window.ECOrg.searchDefaults().then((d) => {
    if (!d || PICKED || lastRoute !== "home" || (!d.country && !d.group)) { if (!d && ORG_DEF) { ORG_DEF = null; orgLine(); } return; }
    const g = d.group && IDX.applicantGroups[d.group], apps = g ? g.applicants : F.applicants;
    const same = (!d.country || d.country === F.country) && apps.join() === F.applicants.join() && ORG_DEF && ORG_DEF.id === d.id;
    ORG_DEF = d;
    if (same) return orgLine();
    if (d.country) F.country = d.country;
    F.applicants = apps.slice();
    const active = document.activeElement && document.activeElement.id === "q";
    renderHome(); syncSearchHash();
    if (active) document.getElementById("q").focus();
  }).catch(() => {});
}
function orgLine() {
  const b = document.getElementById("builder"); if (!b) return;
  let el = document.getElementById("orgDefault");
  if (!ORG_DEF || PICKED) { if (el) el.remove(); return; }
  if (!el) { el = document.createElement("p"); el.id = "orgDefault"; el.className = "org-default"; b.appendChild(el); }
  el.innerHTML = `${esc(t("orgDefault", ORG_DEF.name))} <button type="button" class="linkbtn">${esc(t("orgDefaultOff"))}</button>`;
  el.querySelector("button").addEventListener("click", () => { PICKED = true; F.country = ""; F.applicants = []; store.set("country", ""); renderHome(); syncSearchHash(); });
}
function syncBuilder() {
  const a = document.getElementById("bApp"); if (!a) return;
  a.value = groupMatch(TAX.applicantGroups, "applicants", F.applicants);
  document.getElementById("bSector").value = groupMatch(TAX.sectorGroups, "sectors", F.sectors);
  ["bCountry", "bApp", "bSector"].forEach((id) => { const el = document.getElementById(id); if (el && el.parentElement.classList.contains("pick")) el.parentElement.classList.toggle("set", !!el.value); });
}
function facetDef() {
  const used = (list, key) => list.filter((x) => CALLS.some((c) => (Array.isArray(c[key]) ? c[key].includes(x.id) : c[key] === x.id)));
  return [
    ...(CALLS.some(isSoon) ? [{ key: "status", title: t("fStatus"), items: [{ id: "open", label: t("stOpenNow") }, { id: "forthcoming", label: t("stSoon") }], limit: 5, open: true }] : []),
    // Where the call comes from (European programmes, Serbian national institutions): shown only when calls of more than one scope are listed.
    ...(new Set(CALLS.map((c) => c.scope || "eu")).size > 1 ? [{ key: "scope", title: t("fScope"), items: ["eu", "rs", "wb"].filter((id) => CALLS.some((c) => (c.scope || "eu") === id)).map((id) => ({ id, label: t("sc_" + id) })), limit: 5, open: true }] : []),
    { key: "applicants", title: t("fApplicant"), items: used(TAX.applicants, "applicants").map((x) => ({ id: x.id, label: nm(x) })), limit: 9, open: true, note: t("derived") },
    { key: "sectors", title: t("fSector"), items: used(TAX.sectors, "sectors").map((x) => ({ id: x.id, label: nm(x) })), limit: 8, open: true, note: t("derived") },
    { key: "programmes", title: t("fProgramme"), items: PROGS.filter((p) => CALLS.some((c) => c.programme === p.id)).map((p) => ({ id: p.id, label: pgx(p).short })), limit: 30 },
    { key: "deadline", title: t("fDeadline"), items: TAX.deadlineBuckets.map((x) => ({ id: x.id, label: nm(x) })), limit: 10 },
    { key: "funding", title: t("fFunding"), custom: true },
    { key: "types", title: t("fType"), items: TAX.types.map((x) => ({ id: x.id, label: nm(x) })), limit: 10 },
    { key: "partnership", title: t("fPartner"), items: TAX.partnership.map((x) => ({ id: x.id, label: nm(x) })), limit: 10 }
  ];
}
/* Budget range: two handles on one track, two number fields for exact amounts, and a note on what is not shown. */
function budgetBlock() {
  const max = budgetMax(); if (!max) return "";
  const b = F.budget || { lo: 0, hi: max };
  const open = openState.funding ?? !!F.budget;
  const base = CALLS.filter((c) => match(c, F, "funding"));
  let inRange = 0, unknown = 0;
  for (const c of base) { const a = amountOf(c); if (a.kind === "range") { if (!F.budget || inBudget(c, F)) inRange++; } else if (!(F.budget && a.cap != null && a.cap < F.budget.lo)) unknown++; }
  const curs = [...new Set(CALLS.filter(isOpen).map((c) => (c.funding || {}).currency).filter((x) => x && x !== "EUR"))];
  const fx = curs.map((cur) => { const r = META.fx && META.fx.rates && META.fx.rates[cur]; return r ? t("budgetFx", cur, fmtDate(META.fx.date), r) : t("budgetNoFx", cur); }).join(" ");
  return `<details class="facet" data-key="funding"${open ? " open" : ""}><summary>${esc(t("fFunding"))}${F.budget ? `<span class="n">1</span>` : ""}</summary>
    <div class="budget">
      <p class="budget-now" id="bNow">${esc(budgetLabel(b))}</p>
      <div class="range2"><div class="track"><i id="bFill" style="left:${posOf(b.lo, max) / 10}%;right:${100 - posOf(b.hi, max) / 10}%"></i></div>
        <input type="range" id="bLo" min="0" max="${BSTEPS}" step="1" value="${posOf(b.lo, max)}" aria-label="${esc(t("budgetMin"))}" aria-valuetext="${esc(eur(b.lo))}">
        <input type="range" id="bHi" min="0" max="${BSTEPS}" step="1" value="${posOf(b.hi, max)}" aria-label="${esc(t("budgetMax"))}" aria-valuetext="${esc(eur(b.hi))}"></div>
      <div class="budget-vals"><label>${esc(t("budgetMin"))}<input type="number" id="bLoN" min="0" max="${max}" step="1000" inputmode="numeric" value="${Math.round(b.lo)}"></label>
        <label>${esc(t("budgetMax"))}<input type="number" id="bHiN" min="0" max="${max}" step="1000" inputmode="numeric" value="${Math.round(b.hi)}"></label></div>
      <p class="fine" id="bSum">${esc(t("budgetIn", inRange))}${F.budget && unknown ? " " + esc(t(F.budgetUnknown ? "budgetShown" : "budgetHidden", unknown)) : ""}</p>
      <label class="opt" for="bUnknown"><input type="checkbox" id="bUnknown"${F.budgetUnknown ? " checked" : ""}><span>${esc(t("budgetUnknown"))}</span><span class="c">${unknown}</span></label>
      <details class="budget-info"><summary class="fine">${esc(t("budgetHow"))}</summary><p class="fine">${esc(t("budgetRule"))} ${esc(t("budgetCap"))}${fx ? " " + esc(fx) : ""}</p></details>
    </div></details>`;
}
// Dragging updates the results at once; letting go also updates the counts in the other filters.
function bindBudget(el) {
  const lo = el.querySelector("#bLo"), hi = el.querySelector("#bHi"); if (!lo) return;
  const max = budgetMax(), loN = el.querySelector("#bLoN"), hiN = el.querySelector("#bHiN");
  const apply = (a, b) => { a = Math.max(0, Math.min(a, max)); b = Math.max(0, Math.min(b, max)); if (a > b) [a, b] = [b, a]; F.budget = a <= 0 && b >= max ? null : { lo: a, hi: b }; };
  const show = () => { const b = F.budget || { lo: 0, hi: max }; el.querySelector("#bNow").textContent = budgetLabel(b); const fill = el.querySelector("#bFill"); fill.style.left = posOf(b.lo, max) / 10 + "%"; fill.style.right = 100 - posOf(b.hi, max) / 10 + "%"; lo.setAttribute("aria-valuetext", eur(b.lo)); hi.setAttribute("aria-valuetext", eur(b.hi)); loN.value = Math.round(b.lo); hiN.value = Math.round(b.hi); };
  const slide = (which) => () => { if (+lo.value > +hi.value) (which === "lo" ? (lo.value = hi.value) : (hi.value = lo.value)); apply(valAt(+lo.value, max), valAt(+hi.value, max)); show(); renderResults(); };
  lo.addEventListener("input", slide("lo")); hi.addEventListener("input", slide("hi"));
  lo.addEventListener("change", refresh); hi.addEventListener("change", refresh);
  const typed = () => { apply(+loN.value || 0, hiN.value === "" ? max : +hiN.value); refresh(); };
  loN.addEventListener("change", typed); hiN.addEventListener("change", typed);
  el.querySelector("#bUnknown").addEventListener("change", (e) => { F.budgetUnknown = e.target.checked; refresh(); });
}
const openState = {}; const expanded = {};
function renderFilters() {
  const el = document.getElementById("filters"); if (!el) return;
  const countryBlock = `<details class="facet" open><summary>${esc(t("fCountry"))}${F.country ? `<span class="n">1</span>` : ""}</summary><div class="opts" style="margin-top:8px"><label class="vh" for="fCountrySel">${esc(t("fCountry"))}</label><select id="fCountrySel" class="toolbar-sel" style="padding:10px 14px;border:1px solid var(--line);border-radius:var(--r);background-color:var(--bg);width:100%">${countryOptions(F.country, true)}</select></div></details>`;
  const html = facetDef().map((fd) => {
    if (fd.custom) return budgetBlock();
    const sel = F[fd.key]; const isOpen = openState[fd.key] ?? (fd.open || sel.length > 0);
    const items = fd.items.map((it) => ({ ...it, c: facetCount(fd.key, it.id) }));
    const visible = expanded[fd.key] ? items : items.filter((it, i) => i < fd.limit || sel.includes(it.id));
    const opts = visible.map((it) => { const id = `f-${fd.key}-${it.id}`; return `<label class="opt${it.c === 0 && !sel.includes(it.id) ? " zero" : ""}" for="${id}"><input type="checkbox" id="${id}" data-facet="${fd.key}" value="${it.id}"${sel.includes(it.id) ? " checked" : ""}><span>${esc(it.label)}</span><span class="c">${it.c}</span></label>`; }).join("");
    const more = items.length > fd.limit ? `<button type="button" class="linkbtn" data-more="${fd.key}">${esc(expanded[fd.key] ? t("showLess") : t("showMore") + ` (${items.length})`)}</button>` : "";
    return `<details class="facet" data-key="${fd.key}"${isOpen ? " open" : ""}><summary>${esc(fd.title)}${fd.note ? ` <span class="fine">(${esc(fd.note)})</span>` : ""}${sel.length ? `<span class="n">${sel.length}</span>` : ""}</summary><div class="opts">${opts}</div>${more}</details>`;
  }).join("");
  el.innerHTML = `<div class="filters-head"><h2>${esc(t("filters"))}</h2>${activeCount() ? `<button type="button" class="linkbtn" id="clearAll">${esc(t("clearAll"))}</button>` : ""}</div>${countryBlock}${html}
    <div class="filters-close"><button type="button" class="btn quiet" id="fClear">${esc(t("clearAll"))}</button><button type="button" class="btn" id="fDone">${esc(t("showResults"))}</button></div>`;
  el.querySelector("#fCountrySel").addEventListener("change", (e) => { PICKED = true; F.country = e.target.value; store.set("country", F.country); const b = document.getElementById("bCountry"); if (b) b.value = F.country; refresh(); });
  el.querySelectorAll("input[data-facet]").forEach((cb) => cb.addEventListener("change", () => { const arr = F[cb.dataset.facet]; const i = arr.indexOf(cb.value); cb.checked ? i < 0 && arr.push(cb.value) : i >= 0 && arr.splice(i, 1); refresh(); }));
  el.querySelectorAll("details.facet[data-key]").forEach((d) => d.addEventListener("toggle", () => (openState[d.dataset.key] = d.open)));
  bindBudget(el);
  el.querySelectorAll("[data-more]").forEach((b) => b.addEventListener("click", () => { expanded[b.dataset.more] = !expanded[b.dataset.more]; renderFilters(); }));
  const clear = () => { const s = F.sort, c = F.country; F = emptyFilters(); F.sort = s; F.country = c; const q = document.getElementById("q"); if (q) q.value = ""; refresh(); };
  const ca = el.querySelector("#clearAll"); if (ca) ca.addEventListener("click", clear);
  el.querySelector("#fClear").addEventListener("click", clear);
  el.querySelector("#fDone").addEventListener("click", () => { el.classList.remove("open"); document.getElementById("resultsCol").scrollIntoView(); });
}
function refresh() { const f = document.getElementById("filters"); const sc = f ? f.scrollTop : 0; renderFilters(); if (f) document.getElementById("filters").scrollTop = sc; renderResults(); syncBuilder(); }
function activeCount() { return FACETS.reduce((n, k) => n + F[k].length, 0) + (F.q ? 1 : 0) + (F.budget ? 1 : 0); }
function labelFor(k, id) { if (k === "status") return t(id === "open" ? "stOpenNow" : "stSoon"); if (k === "scope") return t("sc_" + id); const m = { sectors: IDX.sectors, applicants: IDX.applicants, funding: IDX.fundingBands, deadline: IDX.deadlineBuckets, types: IDX.types, partnership: IDX.partnership }; return k === "programmes" ? (P[id] ? P[id].short : id) : nm(m[k][id]); }
let resN = PAGE, resSig = "";
function renderResults() {
  const col = document.getElementById("resultsCol"); if (!col) return;
  const list = sortList(CALLS.filter((c) => match(c, F)));
  const sig = JSON.stringify(F) + lang; if (sig !== resSig) { resSig = sig; resN = PAGE; }
  const grp = { sectors: groupMatch(TAX.sectorGroups, "sectors", F.sectors), applicants: groupMatch(TAX.applicantGroups, "applicants", F.applicants) };
  const chips = FACETS.flatMap((k) => grp[k] ? [`<button type="button" class="af" data-rm="${k}:*">${esc(nm((k === "sectors" ? IDX.sectorGroups : IDX.applicantGroups)[grp[k]]))}</button>`] : F[k].map((id) => `<button type="button" class="af" data-rm="${k}:${id}">${esc(labelFor(k, id))}</button>`));
  if (F.q) chips.unshift(`<button type="button" class="af" data-rm="q:">“${esc(F.q)}”</button>`);
  if (F.budget) chips.push(`<button type="button" class="af" data-rm="budget:">${esc(t("fFunding"))}: ${esc(budgetLabel(F.budget))}</button>`);
  const eTabs = F.country ? ["Y", "P", "C", "N"].map((s) => `<button type="button" data-el="${s}" aria-pressed="${F.elig.includes(s)}">${esc(t("elShort" + s))} <span class="mono">${CALLS.filter((c) => match(c, Object.assign({}, F, { elig: [s] }))).length}</span></button>`).join("") : "";
  col.innerHTML = `
    <div class="toolbar"><div><h2>${esc(t(CALLS.some(isSoon) ? "resultsAll" : "results"))} <span class="cnt">${list.length}</span></h2><div class="meta" aria-live="polite">${esc(t("nResults", list.length))}${F.country ? " · " + esc(nm(IDX.countries[F.country])) : ""}</div>${(() => { const a = qAlsoEn(F.q); return a.length ? `<div class="meta qen">${esc(t("alsoEn"))} ${esc(a.slice(0, 8).join(", "))}</div>` : ""; })()}</div>
      <div class="toolbar-right"><button type="button" class="btn quiet mobile-filter-btn" id="openFilters">${esc(t("filters"))}${activeCount() ? ` (${activeCount()})` : ""}</button>
      <label class="vh" for="sort">${esc(t("sortLabel"))}</label><select id="sort"><option value="deadline">${esc(t("sortDeadline"))}</option><option value="funding">${esc(t("sortFunding"))}</option></select></div></div>
    ${eTabs ? `<div class="elig-tabs" role="group" aria-label="${esc(t("eligTabs"))}">${eTabs}</div>` : ""}
    ${chips.length ? `<div class="active-filters">${chips.join("")}</div>` : ""}
    <div class="cards">${list.length ? cardsGrouped(list, 0, resN) : `<div class="empty"><h3>${esc(t("noResults"))}</h3><p>${esc(t("noResultsHint"))}</p></div>`}</div>`;
  col.querySelector("#sort").value = F.sort;
  col.querySelector("#sort").addEventListener("change", (e) => { F.sort = e.target.value; renderResults(); });
  col.querySelectorAll("[data-el]").forEach((b) => b.addEventListener("click", () => { const s = b.dataset.el; const i = F.elig.indexOf(s); if (i >= 0) { if (F.elig.length > 1) F.elig.splice(i, 1); } else F.elig.push(s); refresh(); }));
  col.querySelectorAll("[data-rm]").forEach((b) => b.addEventListener("click", () => { const [k, id] = b.dataset.rm.split(":"); if (k === "q") { F.q = ""; const q = document.getElementById("q"); if (q) q.value = ""; } else if (k === "budget") F.budget = null; else F[k] = id === "*" ? [] : F[k].filter((x) => x !== id); refresh(); }));
  col.querySelector("#openFilters").addEventListener("click", () => document.getElementById("filters").classList.add("open"));
  bindSaves(col);
  moreCards(col.querySelector(".cards"), list, Math.min(resN, list.length), (n) => { resN = n; });
  syncSearchHash();
}
function renderBrowse() {
  const el = document.getElementById("browse"); const open = CALLS.filter(isOpen);
  el.innerHTML = `<section><h2>${esc(lang === "sr" ? "Po oblasti" : "Browse by sector")}</h2><div class="tiles">${TAX.sectorGroups.map((g) => `<button type="button" class="tile" data-bs="${g.id}"><span>${esc(nm(g))}</span><span class="c">${open.filter((c) => c.sectors.some((s) => g.sectors.includes(s))).length}</span></button>`).join("")}</div></section>
    <section><h2>${esc(t("navProgrammes"))}</h2><div class="tiles">${PROGS.filter((p) => p.openCalls).map((p) => `<a class="tile" href="#p-${p.id}"><span>${esc(pgx(p).short)}</span><span class="c">${open.filter((c) => c.programme === p.id).length}</span></a>`).join("")}</div></section>`;
  el.querySelectorAll("[data-bs]").forEach((b) => b.addEventListener("click", () => { F.sectors = IDX.sectorGroups[b.dataset.bs].sectors.slice(); refresh(); document.getElementById("results").scrollIntoView(); }));
}

/* ---------- detail ---------- */
function countryGroupsHTML(getStatus) {
  const groups = { Y: [], P: [], C: [], N: [] };
  TAX.countries.forEach((c) => { const e = getStatus(c.id); groups[e.s].push({ c, note: e.note }); });
  return `<div class="country-groups">${["Y", "P", "C", "N"].filter((s) => groups[s].length).map((s) => {
    const items = groups[s].sort((a, b) => nm(a.c).localeCompare(nm(b.c)));
    const withNotes = s === "P" || s === "N";
    return `<div><div class="lbl ${ELCLS[s]}"><span class="stamp ${ELCLS[s]}" style="padding:0 6px"><span class="dot"></span>${esc(t("el" + s))}</span> ${items.length}</div>${withNotes ? `<ul style="margin:0;padding-left:18px">${items.map((x) => `<li><b>${esc(nm(x.c))}</b>${x.note ? ": " + trs(x.note) : ""}</li>`).join("")}</ul>` : `<div style="font-size:14px">${items.map((x) => esc(nm(x.c))).join(", ")}</div>`}</div>`;
  }).join("")}</div>`;
}
function renderDetail(key) {
  const c = BYKEY[key]; const app = document.getElementById("app");
  if (c && CONDS.gen !== META.generated) needConditions().then((ok) => { if (ok && c.conditions && lastRoute === "detail" && decodeURIComponent(location.hash.slice(1)) === "c-" + key) renderDetail(key); });
  if (!c) { app.innerHTML = `<div class="wrap page"><h1>${esc(t("notFound"))}</h1><p><a href="#">${esc(t("back"))}</a></p></div>`; return; }
  const p = P[c.programme] || {}; const cc = F.country;
  const e = cc ? elig(c, cc) : null;
  const src = e && e.s === "C" ? esc(t(c.kind === "1" ? "srcNone" : "srcNoneX")) : c.countrySource ? `<a href="${esc(c.countrySource.url)}" target="_blank" rel="noopener">${esc(t("srcRule"))} ↗</a>` : c.ruleSource === "source" ? esc(srcName(c.source)) : c.ruleSource === "call" ? esc(t("srcCall")) : c.ruleSource === "programme-list" && p.list ? `${esc(t("srcList"))}: <a href="${esc(p.list.url)}" target="_blank" rel="noopener">${esc(pgx(p).name)}, ${esc(p.list.version)}</a>` : esc(t("srcNone"));
  const f = c.funding || {}; const td = todayISO();
  app.innerHTML = `<div class="wrap">
    <a class="back" href="#" data-back>← ${esc(t("back"))}</a>
    <div class="detail">
      <article style="min-width:0">
        <div class="card-top"><div class="card-ref mono">${esc(c.id)} · <a href="#p-${esc(c.programme)}">${esc(progName(c))}</a></div><div class="badges">${typeBadge(c)}${isSoon(c) ? `<span class="badge soon">${esc(c.opens ? t("opensOn", fmtDate(c.opens)) : t("stSoon"))}</span>` : `<span class="badge s-active">${esc(t("stOpenNow"))}</span>`}</div></div>
        <h1>${trs(c.title)}</h1>
        <div class="fine">${c.cascade ? esc(t("organiser") + ": " + c.cascade.project + " (" + c.cascade.projectName + ")") : trs(c.callTitle || "")}</div>
        <div class="answer ${e ? ELCLS[e.s] : "unknown"}">
          <div class="q">${esc(t("canApply"))} <select id="dCountry" class="inline-country" aria-label="${esc(t("fCountry"))}">${countryOptions(cc, true)}</select> ${esc(t("canApply2"))}</div>
          ${e ? `<div class="a">${esc(t("el" + e.s))}</div>${e.note ? `<div class="why">${trs(e.note)}</div>` : ""}<div class="src">${esc(t("sourceLbl"))}: ${src}</div>` : `<div class="why">${esc(t("pickCountry"))}</div>`}
        </div>
        ${c.notes.length ? `<section><h2>${esc(t("notes"))}</h2><ul class="notes">${c.notes.map((n) => `<li>${trs(dt(n))}</li>`).join("")}</ul></section>` : ""}
        <section><h2>${esc(t("keyFacts"))}</h2><dl class="kv" style="grid-template-columns:150px minmax(0,1fr)">
          <dt>${esc(c.kind === "1" ? t("topicId") : t("refLbl"))}</dt><dd class="mono">${esc(c.id)}</dd>
          ${c.callId ? `<dt>${esc(t("callLbl"))}</dt><dd><span class="mono">${esc(c.callId)}</span>${c.callTitle ? " · " + trs(c.callTitle) : ""}</dd>` : ""}
          <dt>${esc(t("programme"))}</dt><dd>${esc(progName(c))}${c.division.length ? " · " + trs(c.division.join(", ")) : ""}</dd>
          ${c.typesOfAction.length ? `<dt>${esc(t("toa"))}</dt><dd>${trs(c.typesOfAction.join("; "))}</dd>` : ""}
          ${c.place ? `<dt>${esc(t("placeLbl"))}</dt><dd>${esc(c.place.join(", "))}</dd>` : ""}
          ${c.opens ? `<dt>${esc(t("opens"))}</dt><dd>${esc(fmtDate(c.opens))}</dd>` : ""}
          ${c.deadlineModel ? `<dt>${esc(t("model"))}</dt><dd>${esc(t("dm_" + c.deadlineModel) !== "dm_" + c.deadlineModel ? t("dm_" + c.deadlineModel) : c.deadlineModel)}</dd>` : ""}
          <dt>${esc(t("deadlinesH"))}</dt><dd><ul class="deadline-list">${c.deadlines.map((d) => `<li class="${msLeft(d) <= 0 ? "past" : d === nextDl(c) ? "next" : ""}">${esc(fmtDate(d))}, ${esc(timeText(d))}${d === nextDl(c) ? " · " + leftSpan(d, "") : ""}</li>`).join("")}</ul><span class="fine">${esc(timeNoteFor(c))}</span></dd>
          <dt>${esc(t("partnership"))}</dt><dd>${esc(nm(IDX.partnership[c.partnership]))}${c.partnershipNote ? `<div class="fine">${trs(dt(c.partnershipNote))}</div>` : ""}</dd>
        </dl></section>
        <section><h2>${esc(t("fundingH"))}</h2><dl class="kv" style="grid-template-columns:150px minmax(0,1fr)">
          ${f.topicBudget ? `<dt>${esc(t("topicBudget"))}</dt><dd>${esc(money(f.topicBudget, f.currency))}</dd>` : ""}
          ${f.expectedGrants ? `<dt>${esc(t("expected"))}</dt><dd>${esc(f.expectedGrants)}</dd>` : ""}
          ${f.minPerGrant || f.maxPerGrant ? `<dt>${esc(t("minMax"))}</dt><dd>${esc([f.minPerGrant, f.maxPerGrant].filter(Boolean).map((v) => money(v, f.currency)).join(" – "))}</dd>` : ""}
          ${f.callBudget ? `<dt>${esc(t("callBudget"))}</dt><dd>${esc(money(f.callBudget, f.currency))}</dd>` : ""}
          ${!f.topicBudget && !f.callBudget ? `<dt>${esc(t("funding"))}</dt><dd>${esc(t("notStated"))}</dd>` : ""}
        </dl></section>
        ${c.conditions ? `<section><h2>${esc(t("conditionsH"))}</h2><div class="official-text" data-tr="b">${esc(c.conditions)}</div>${c.conditionsTruncated ? `<p class="fine">${esc(t("excerpt"))}</p>` : ""}</section>` : ""}
        ${c.description ? `<section><h2>${esc(t("descriptionH"))}</h2><div class="official-text" data-tr="b">${esc(c.description)}</div>${c.descriptionTruncated || c.cascade ? `<p class="fine">${esc(t("excerpt"))}</p>` : ""}</section>` : ""}
        ${c.cascade && c.cascade.info ? `<section><h2>${esc(t("organiser"))}</h2><div class="official-text" data-tr="b">${esc(c.cascade.info)}</div><p class="fine">${esc(t("parentTopic"))}: ${esc(c.cascade.project)} · ${esc(c.cascade.topic)}</p></section>` : ""}
        <section><h2>${esc(t("eligAll"))}</h2>${countryGroupsHTML((id) => elig(c, id))}</section>
        <section><h2>${esc(t("sectors"))}</h2><div class="tags">${tagList(c.sectors, IDX.sectors, "", 99)}${tagList(c.applicants, IDX.applicants, "app", 99)}</div><p class="fine">${esc(t("classified"))} ${trs(dt(c.applicantNote))}</p></section>
      </article>
      <div class="side">
        <div class="panel official">
          <a class="btn big" href="${esc(c.url)}" target="_blank" rel="noopener">${esc(t("official"))} ↗</a>
          <div class="fine mono" style="overflow-wrap:anywhere">${esc(c.url)}</div>
          <button type="button" class="savebtn" data-save="${c.key}"></button>
          <p class="fine">${esc(t("foot"))}</p>
        </div>
        <div class="panel"><h2>${esc(t("sourceLbl"))}</h2><dl class="kv">
          <dt>${esc(t("sourceLbl"))}</dt><dd>${esc(c.source)}</dd>
          <dt>${esc(t("importedAt"))}</dt><dd>${esc(fmtDate(c.lastVerified))}</dd>
          <dt>${esc(t("verif"))}</dt><dd class="fine">${esc(c.kind === "1" ? t("verifList") : t("verifX", c.urlCheck || ""))}</dd></dl></div>
      </div>
    </div></div>`;
  app.querySelector("[data-back]").addEventListener("click", (ev) => { ev.preventDefault(); if (history.length > 1 && lastRoute === "home") history.back(); else location.hash = ""; });
  app.querySelector("#dCountry").addEventListener("change", (ev) => { F.country = ev.target.value; store.set("country", F.country); renderDetail(key); });
  bindSaves(app);
}
I18N.en.sectors = "Sectors and applicant types"; I18N.sr.sectors = "Oblasti i tipovi podnosilaca";

/* ---------- programmes ---------- */
function renderProgrammes() {
  const app = document.getElementById("app");
  const open = (p) => CALLS.filter((c) => c.programme === p.id && isOpen(c)).length;
  app.innerHTML = `<div class="wrap page"><h1>${esc(t("progTitle"))}</h1><p class="lede">${esc(t("progLede"))}</p>
    <div class="prog-table-wrap"><table class="progs"><thead><tr><th>${esc(t("colProgramme"))}</th><th>${esc(t("colList"))}</th>${F.country ? `<th>${esc(nm(IDX.countries[F.country]))}</th>` : ""}<th>${esc(t("colOpen"))}</th></tr></thead><tbody>
    ${PROGS.map((p0) => { const p = pgx(p0); return `<tr><td><a class="pname" href="#p-${p.id}">${esc(p.name)}</a>${p.summary ? `<div class="fine">${esc(p.summary)}</div>` : ""}</td>
      <td>${p.list ? `<a href="${esc(p.list.url)}" target="_blank" rel="noopener" class="fine">${esc(p.list.version)}</a>` : `<span class="fine">${esc(t("noList"))}</span>`}</td>
      ${F.country ? `<td>${p.countries ? (() => { const [s, n] = p.countries[F.country]; return `<span class="stamp ${ELCLS[s]}" title="${esc(dt(n))}" style="font-size:12px"><span class="dot"></span>${esc(t("elShort" + s))}</span>`; })() : `<span class="stamp unknown" style="font-size:12px"><span class="dot"></span>${esc(t("elShortC"))}</span>`}</td>` : ""}
      <td class="num">${open(p)}</td></tr>`; }).join("")}
    </tbody></table></div></div>`;
}
function renderProgramme(id) {
  const p = pgx(P[id]); const app = document.getElementById("app");
  if (!p) { app.innerHTML = `<div class="wrap page"><h1>${esc(t("notFound"))}</h1></div>`; return; }
  const calls = sortList(CALLS.filter((c) => c.programme === id && isOpen(c)));
  app.innerHTML = `<div class="wrap page"><a class="back" href="#programmes" style="margin-top:0">← ${esc(t("navProgrammes"))}</a>
    <h1>${esc(p.name)}</h1>${p.summary ? `<p class="lede">${esc(p.summary)}</p>` : ""}
    <div class="prog-grid"><div style="min-width:0">
      <section><h2>${esc(t("participation"))}</h2>${p.countries ? countryGroupsHTML((cc) => ({ s: p.countries[cc][0], note: dt(p.countries[cc][1]) })) : `<p>${esc(p.note)}</p>`}
        ${p.note && p.countries ? `<p class="fine">${esc(p.note)}</p>` : ""}</section>
      <section><h2>${esc(t("openCalls"))} (${calls.length})</h2><div class="cards" id="progCards">${cardsGrouped(calls, 0, PAGE) || "–"}</div></section>
    </div>
    <div class="side">${p.list ? `<div class="panel"><h2>${esc(t("colList"))}</h2><p class="fine">${esc(p.list.version)} · checked ${esc(fmtDate(p.list.checked))}</p><a class="btn" href="${esc(p.list.url)}" target="_blank" rel="noopener">PDF ↗</a></div>` : ""}</div>
    </div></div>`;
  bindSaves(app);
  moreCards(document.getElementById("progCards"), calls, Math.min(PAGE, calls.length));
}

/* ---------- deadlines / saved / about ---------- */
let dlWindow = "all";
function renderDeadlines() {
  const app = document.getElementById("app");
  const lim = { d7: 7, d14: 14, d30: 30, all: Infinity }[dlWindow];
  const list = CALLS.filter((c) => isOpen(c) && daysUntil(nextDl(c)) <= lim && (!F.country || F.elig.includes(elig(c, F.country).s))).sort((a, b) => nextDl(a).localeCompare(nextDl(b)));
  const months = {}; list.forEach((c) => { const k = nextDl(c).slice(0, 7); (months[k] = months[k] || []).push(c); });
  app.innerHTML = `<div class="wrap page"><h1>${esc(t("dlTitle"))}</h1><p class="lede">${esc(t("dlLede"))}</p>
    <div class="seg" role="group">${[["d7", "dl7"], ["d14", "dl14"], ["d30", "dl30"], ["all", "dlAll"]].map(([k, l]) => `<button type="button" data-w="${k}" aria-pressed="${dlWindow === k}">${esc(t(l))}</button>`).join("")}</div>
    <div class="agenda">${Object.keys(months).length ? Object.entries(months).map(([k, arr]) => `<section><h2>${esc(fmtDate(k + "-01", { day: undefined }))}</h2><div class="agenda-list">${arr.map((c) => { const n = nextDl(c); return `<a class="agenda-item" href="#c-${c.key}"><div class="dateblock"><div class="d"${daysUntil(n) > 14 ? ' style="color:var(--ink)"' : ""}>${dlDay(n)}</div><div class="m">${esc(fmtDate(n, { month: "short", day: undefined, year: undefined }))}</div></div><div style="min-width:0"><div class="t">${trs(c.title)}</div><div class="p">${esc(progShort(c))} · ${esc(c.id)} · ${shortTime(n) ? esc(shortTime(n)) + " · " : ""}${leftSpan(n, "")}</div></div>${F.country ? stampHTML(c, F.country, true) : ""}</a>`; }).join("")}</div></section>`).join("") : `<p class="empty">${esc(t("noneInWindow"))}</p>`}</div>
    <p class="fine" style="margin-top:20px">${esc(t("remindersNote"))}</p></div>`;
  app.querySelectorAll("[data-w]").forEach((b) => b.addEventListener("click", () => { dlWindow = b.dataset.w; renderDeadlines(); }));
}
async function renderUpdates() {
  const app = document.getElementById("app");
  const when = (iso) => new Intl.DateTimeFormat(loc(), { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
  if (!CHANGES) { app.innerHTML = `<div class="wrap page"><h1>${esc(t("updTitle"))}</h1><p class="loading">…</p></div>`; try { CHANGES = await getJSON("data/changes.json"); } catch (err) { CHANGES = { events: [] }; } if (lastRoute !== "updates") return; }
  const ev = CHANGES.events || [];
  const groups = []; ev.forEach((e) => { const g = groups[groups.length - 1]; if (g && g.at === e.at) g.items.push(e); else groups.push({ at: e.at, items: [e] }); });
  const link = (e) => { const c = CALLS.find((x) => x.id === e.id); return c && isOpen(c) ? `<a href="#c-${c.key}">${trs(e.title)}</a>` : trs(e.title); };
  const detail = (e) => {
    if (e.kind === "new") return `${esc(t("updNext"))}: ${esc(fmtDate(e.nextDeadline))}, ${esc(cardTime(e.nextDeadline))}`;
    if (e.kind === "closed") return esc(e.reason === "deadline passed" ? t("updPassed") : t("updDelisted"));
    const ch = e.changes || {}; const out = [];
    if (ch.deadlines) out.push(`${esc(t("updDeadlines"))}: ${esc(ch.deadlines[0].map((d) => fmtDate(d)).join(", ") || "–")} → ${esc(ch.deadlines[1].map((d) => fmtDate(d)).join(", ") || "–")}`);
    if (ch.topicBudget) out.push(`${esc(t("updBudget"))}: ${ch.topicBudget[0] ? esc(money(ch.topicBudget[0], "EUR")) : "–"} → ${ch.topicBudget[1] ? esc(money(ch.topicBudget[1], "EUR")) : "–"}`);
    if (ch.title) out.push(`${esc(t("updTitleCh"))}: ${esc(ch.title[0])} → ${esc(ch.title[1])}`);
    if (ch.eligibility) { const ks = Object.keys(ch.eligibility); out.push(`${esc(t("updElig", ks.length))}: ${ks.map((k) => `${esc(nm(IDX.countries[k]) || k)} ${esc(t("elShort" + ch.eligibility[k][0]))} → ${esc(t("elShort" + ch.eligibility[k][1]))}`).join("; ")}`); }
    return out.join("<br>");
  };
  app.innerHTML = `<div class="wrap page"><h1>${esc(t("updTitle"))}</h1><p class="lede">${esc(t("updLede"))}</p>
    <p class="fine">${esc(t("updAuto", when(META.generated)))}</p>
    ${groups.length ? groups.map((g) => `<section><h2>${esc(t("updAt"))} ${esc(when(g.at))}</h2><ul class="updates">${g.items.map((e) => `<li><div class="k ${e.kind}">${esc(t({ new: "updNew", changed: "updChanged", closed: "updClosed" }[e.kind]))}</div><div><div class="t">${link(e)}</div><div class="d"><span class="mono">${esc(e.id)}</span> · ${esc((P[e.programme] && P[e.programme].short) || e.programme)}</div><div class="d">${detail(e)}</div></div></li>`).join("")}</ul></section>`).join("") : `<p class="empty">${esc(t("updNone"))}</p>`}</div>`;
}
function renderSaved() {
  const app = document.getElementById("app");
  const list = sortList(CALLS.filter((c) => SAVED.has(c.key)));
  app.innerHTML = `<div class="wrap page"><h1>${esc(t("savedTitle"))}</h1><p class="lede">${esc(t("savedLede"))}</p><div class="cards">${list.length ? list.map(card).join("") : `<div class="empty">${esc(t("savedEmpty"))}</div>`}</div><p class="fine" style="margin-top:20px">${esc(t("remindersNote"))}</p></div>`;
  app.querySelectorAll("[data-save]").forEach((b) => { setSaveBtn(b); b.addEventListener("click", () => { toggleSave(b.dataset.save); renderSaved(); }); });
}
function aboutEn(k, st) {
  return `  <p class="lede">Where the calls come from, how eligibility is decided, and what is not known.</p>
  <h2 id="how">${esc(t("howTitle"))}</h2>${t("howBody")}
  <h2>Sources</h2>
  <p>Every call comes from an official source and links to the call's own page. Last import: ${esc(new Date(META.generated).toUTCString())}.</p>
  <ul>${(META.sources || []).map((s) => `<li><b>${esc(s.name)}</b>: ${(k.bySource && k.bySource[s.key]) || 0} calls published${s.ok === false ? ` (the last update failed; data from ${esc(s.fetchedAt ? new Date(s.fetchedAt).toUTCString() : "an earlier import")} is shown)` : ""}.</li>`).join("")}</ul>
  <h2>What was checked</h2>
  <ul><li>EU grant topics: the Portal search returned ${k.searchResults} rows, ${k.unique} unique calls. Every topic is checked against its own topic details; status and deadlines are taken from there, not from the search index.${k.topicPageMissing ? ` ${k.topicPageMissing} topics had no topic details and are not shown.` : ""} ${k.grantTopicsPast != null ? k.grantTopicsPast : ""} topics marked “Open” had no deadline left or were not open on their topic page; they are not shown.</li>
  <li>Calls run by EU-funded projects (financial support to third parties) are listed on the Portal, but their Portal address is shared by several calls. Such a call is published only when an organiser link in the Portal record opens a live page that shows this call (its title, or most of its distinctive title words, appear on the page). Links to forms, video meetings and login pages are not accepted.</li>
  <li>Other sources (Interreg, EEA and Norway Grants, ERA-LEARN, UKRI): only calls the source lists as open or upcoming, with a deadline after the import, are published. The call page named by the source is opened at least once a day and must load; pages on other sites must show the call.</li>
  <li>Deadlines: EU grant topics close at 17:00:00 Brussels time on the listed date (the Portal topic page renders them that way). Other calls close at the time the source states. When a source gives only a date, the call is kept open until 23:59 Brussels time that day and the page says the time is not stated: check the exact time on the call page. Times are converted to your local time when it differs.</li>
  <li>The page checks the clock every 20 seconds, so a call disappears at its deadline even if the page stays open, and it loads new imports while open.</li>
  <li>If an EU grant topic's official text limits participation in a way Eligible Calls has not reviewed yet, non-EU countries are shown as “Not available from the source” until it is reviewed.</li>
  <li>Not published: ${k.uniqueByType && k.uniqueByType["2"] != null ? k.uniqueByType["2"] : "some"} EU external action calls. The Portal page shows no data and the PROSPECT page needs an EU Login, so the link could not be confirmed.</li></ul>
  <h2>How eligibility is decided</h2>
  <ol><li><b>The call's own text first.</b> Where the official conditions limit participation to named countries (for example some EuroHPC and EIC calls), that rule decides.</li>
  <li><b>Programme strands next.</b> From the Commission's lists of participating countries: for example, some countries take part in Digital Europe only for objectives 1, 2, 4 and 5, in Creative Europe only for the Culture strand, or in CERV for all strands except Union Values.</li>
  <li><b>Programme participation.</b> Whether the country is on the official list for that programme.</li>
  <li><b>Other sources: what the source states.</b> Interreg calls: countries in the programme area are “eligible with a condition” (only organisations in the eligible regions), others are not eligible. EEA and Norway Grants: the beneficiary country publishing the call is eligible. European partnership joint calls: countries whose funding organisation takes part are “eligible with a condition” (national funding rules apply). UKRI: UK organisations that meet UKRI's rules; other countries are not eligible where the call page says so.</li>
  <li><b>Otherwise: “Not available from the source”.</b> Never “Eligible” by default. This applies when the Portal data does not state the eligible countries and only refers to a call document (for example the Chips Joint Undertaking calls and programmes without a published list of participating countries). A Joint Undertaking call whose conditions point to Annex B of the Horizon Europe General Annexes uses the Horizon Europe list.</li></ol>
  <p>Where none of this gives an answer, we read the call document, work programme, list of participating countries or organiser page and record “Eligible” or “Not eligible” with a link to the source.</p>
  <p>Across ${CALLS.length} calls and ${TAX.countries.length} countries: ${st.Y} eligible, ${st.P} eligible with a condition, ${st.N} not eligible, ${st.C} to be checked in the call document.</p>
  <p>Programme-level rules do not cover everything. Calls can add conditions such as a minimum consortium, restrictions on entities controlled from outside the EU, or security rules in the call document. These are listed under “Call-specific conditions” when they appear in the official text.</p>
  <h2>What Eligible Calls adds</h2>
  <p>Sector and applicant-type tags are assigned by Eligible Calls from the programme structure and call text, to make search possible. They are marked as derived and are not eligibility rules.</p>
  <h2>Updating</h2>
  <p>A scheduled job reads all sources every 2 hours, re-checks the topic details of new or changed EU calls and the call pages of the other sources, rebuilds the data and publishes it. If one source fails, its last good data is kept for up to 3 days (calls still close at their deadlines). New, changed and closed calls are listed on the <a href="#updates">Updates</a> page. Last import: ${esc(new Date(META.generated).toUTCString())}.</p>
  <p>The lists of participating countries are checked weekly for new versions. A new list is read and encoded by hand before eligibility answers change.</p>
  <h2>The assistant</h2>
  <p>The assistant answers only from the calls on this site. It picks the calls closest to your description by keyword, then an open-source language model (Llama on Cloudflare Workers AI, or GPT-OSS on Groq when the first is busy) writes the answer. Your messages and any attached text are sent to that service to write the answer and are not stored by Eligible Calls. It runs within free daily limits, so it may pause until the next day. Its answers are guidance; the official call documents decide.</p>
`;
}
function aboutSr(k, st) {
  const when = (iso) => new Intl.DateTimeFormat("sr-Latn", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Belgrade", timeZoneName: "short" }).format(new Date(iso));
  return `  <p class="lede">Odakle dolaze pozivi, kako se određuje podobnost i šta nije poznato.</p>
  <h2 id="how">${esc(t("howTitle"))}</h2>${t("howBody")}
  <h2>Izvori</h2>
  <p>Svaki poziv potiče iz zvaničnog izvora i vodi na sopstvenu stranicu poziva. Poslednji uvoz: ${esc(when(META.generated))}.</p>
  <ul>${(META.sources || []).map((s) => `<li><b>${esc(srcName(s.name))}</b>: objavljeno poziva: ${(k.bySource && k.bySource[s.key]) || 0}${s.ok === false ? ` (poslednje ažuriranje nije uspelo; prikazuju se podaci od ${esc(s.fetchedAt ? when(s.fetchedAt) : "ranijeg uvoza")})` : ""}.</li>`).join("")}</ul>
  <h2>Šta je provereno</h2>
  <ul><li>Teme grantova EU: pretraga portala vratila je ${k.searchResults} redova, od toga ${k.unique} različitih poziva. Svaka tema se proverava prema sopstvenoj stranici sa detaljima; status i rokovi preuzimaju se odatle, a ne iz indeksa pretrage.${k.topicPageMissing ? ` Za ${k.topicPageMissing} tema nije bilo stranice sa detaljima i one se ne prikazuju.` : ""} ${k.grantTopicsPast != null ? `Tema označenih kao „otvorene“ kojima je rok prošao ili koje nisu bile otvorene na svojoj stranici: ${k.grantTopicsPast}; one se ne prikazuju.` : ""}</li>
  <li>Pozivi koje vode projekti finansirani iz EU (finansijska podrška trećim licima) navedeni su na portalu, ali više takvih poziva deli istu adresu na portalu. Takav poziv se objavljuje samo kada veza ka organizatoru u zapisu portala otvara aktivnu stranicu koja prikazuje baš taj poziv (njegov naslov ili većina karakterističnih reči naslova nalaze se na stranici). Veze ka obrascima, video-sastancima i stranicama za prijavu se ne prihvataju.</li>
  <li>Ostali izvori (Interreg, EEP i Norveški grantovi, ERA-LEARN, UKRI): objavljuju se samo pozivi koje izvor navodi kao otvorene ili predstojeće, sa rokom posle uvoza. Stranica poziva koju navodi izvor otvara se najmanje jednom dnevno i mora da se učita; stranice na drugim sajtovima moraju da prikazuju poziv.</li>
  <li>Rokovi: teme grantova EU zatvaraju se u 17:00:00 po briselskom vremenu na navedeni datum (tako ih prikazuje stranica teme na portalu). Ostali pozivi zatvaraju se u vreme koje navodi izvor. Kada izvor navodi samo datum, poziv ostaje otvoren do 23:59 po briselskom vremenu tog dana, a stranica navodi da vreme nije navedeno: tačno vreme proverite na stranici poziva. Vreme se preračunava u vaše lokalno vreme kada se razlikuje.</li>
  <li>Stranica proverava sat na svakih 20 sekundi, pa poziv nestaje u trenutku isteka roka čak i ako je stranica otvorena, a nove uvoze učitava dok je otvorena.</li>
  <li>Ako zvanični tekst teme granta EU ograničava učešće na način koji Eligible Calls još nije pregledao, zemlje van EU prikazuju se kao „Nije dostupno u izvoru“ dok se tekst ne pregleda.</li>
  <li>Nije objavljeno: ${k.uniqueByType && k.uniqueByType["2"] != null ? k.uniqueByType["2"] : "nekoliko"} poziva za spoljne aktivnosti EU. Stranica na portalu ne prikazuje podatke, a stranica PROSPECT zahteva EU Login, pa veza nije mogla da se potvrdi.</li></ul>
  <h2>Kako se određuje podobnost</h2>
  <ol><li><b>Prvo tekst samog poziva.</b> Kada zvanični uslovi ograničavaju učešće na navedene zemlje (na primer kod nekih poziva EuroHPC i EIC), odlučuje to pravilo.</li>
  <li><b>Zatim potprogrami.</b> Prema spiskovima zemalja učesnica Evropske komisije: na primer, neke zemlje učestvuju u programu Digitalna Evropa samo u ciljevima 1, 2, 4 i 5, u Kreativnoj Evropi samo u potprogramu Kultura, a u programu CERV u svim potprogramima osim Vrednosti Unije.</li>
  <li><b>Učešće u programu.</b> Da li je zemlja na zvaničnom spisku za taj program.</li>
  <li><b>Ostali izvori: ono što izvor navodi.</b> Pozivi Interreg: zemlje u programskoj oblasti su „podobne uz uslov“ (samo organizacije iz podobnih regiona), ostale nisu podobne. EEP i Norveški grantovi: podobna je zemlja korisnica koja objavljuje poziv. Zajednički pozivi evropskih partnerstava: zemlje čija organizacija za finansiranje učestvuje su „podobne uz uslov“ (važe nacionalna pravila finansiranja). UKRI: organizacije iz Ujedinjenog Kraljevstva koje ispunjavaju pravila UKRI; ostale zemlje nisu podobne kada to stranica poziva navodi.</li>
  <li><b>U ostalim slučajevima: „Nije dostupno u izvoru“.</b> Nikada „Podobno“ podrazumevano. To važi kada podaci portala ne navode podobne zemlje, već upućuju na dokument poziva (na primer pozivi zajedničkog preduzeća Chips i programi bez objavljenog spiska zemalja učesnica). Poziv zajedničkog preduzeća čiji uslovi upućuju na aneks B Opštih aneksa programa Horizont Evropa koristi spisak programa Horizont Evropa.</li></ol>
  <p>Kada ništa od navedenog ne daje odgovor, čitamo dokument poziva, program rada, spisak zemalja učesnica ili stranicu organizatora i upisujemo „Ispunjava uslove“ ili „Ne ispunjava uslove“, uz link ka izvoru.</p>
  <p>Za ${CALLS.length} poziva i ${TAX.countries.length} zemalja: podobno ${st.Y}, podobno uz uslov ${st.P}, nije podobno ${st.N}, treba proveriti u dokumentu poziva ${st.C}.</p>
  <p>Pravila na nivou programa ne obuhvataju sve. Pozivi mogu da dodaju uslove kao što su najmanji konzorcijum, ograničenja za pravna lica koja kontrolišu subjekti izvan EU ili bezbednosna pravila u dokumentu poziva. Oni se navode pod „Posebni uslovi poziva“ kada se pojave u zvaničnom tekstu.</p>
  <h2>Šta Eligible Calls dodaje</h2>
  <p>Oznake sektora i vrsta podnosilaca dodeljuje Eligible Calls na osnovu strukture programa i teksta poziva, da bi pretraga bila moguća. Označene su kao izvedene i nisu pravila o podobnosti.</p>
  <p>Zvanični tekstovi poziva (naslovi, opisi, uslovi i kriterijumi) prikazuju se onako kako ih izvor objavljuje, najčešće na engleskom jeziku. Sve ostalo na stranici je na srpskom.</p>
  <h2>Ažuriranje</h2>
  <p>Planirani zadatak čita sve izvore na svaka 2 sata, ponovo proverava detalje novih ili izmenjenih poziva EU i stranice poziva ostalih izvora, ponovo gradi podatke i objavljuje ih. Ako jedan izvor ne uspe, njegovi poslednji ispravni podaci čuvaju se do 3 dana (pozivi se i dalje zatvaraju na dan roka). Novi, izmenjeni i zatvoreni pozivi navode se na stranici <a href="#updates">Novosti</a>. Poslednji uvoz: ${esc(when(META.generated))}.</p>
  <p>Spiskovi zemalja učesnica proveravaju se jednom nedeljno. Nova verzija spiska čita se i unosi ručno pre nego što se odgovori o podobnosti promene.</p>
  <h2>Asistent</h2>
  <p>Asistent odgovara samo na osnovu poziva sa ovog sajta. Po ključnim rečima bira pozive najbliže vašem opisu, a zatim jezički model otvorenog koda (Llama na Cloudflare Workers AI, ili GPT-OSS na Groq kada je prvi zauzet) piše odgovor. Vaše poruke i priloženi tekst šalju se tom servisu radi pisanja odgovora i Eligible Calls ih ne čuva. Radi u okviru besplatnih dnevnih ograničenja, pa može da pauzira do sledećeg dana. Njegovi odgovori su smernice; odlučuju zvanični dokumenti poziva.</p>
`;
}
function renderAbout() {
  const app = document.getElementById("app"); const k = META.counts;
  const st = { Y: 0, P: 0, N: 0, C: 0 }; CALLS.forEach((c) => Object.values(c.eligibility).forEach(([s]) => st[s]++));
  app.innerHTML = `<div class="wrap page prose"><h1>${esc(lang === "sr" ? "O podacima" : "About the data")}</h1>
${lang === "sr" ? aboutSr(k, st) : aboutEn(k, st)}
  <p>${esc(t("remindersNote"))}</p>
  <h2 id="accounts">${esc(t("accTitle"))}</h2>${t("accBody")}</div>`;
  // A link can ask for one part of this page: "ec-scroll-accounts" (Accounts and privacy) or "ec-scroll-about" = part id.
  let part = null;
  try { part = sessionStorage.getItem("ec-scroll-about") || (sessionStorage.getItem("ec-scroll-accounts") ? "accounts" : null); sessionStorage.removeItem("ec-scroll-about"); sessionStorage.removeItem("ec-scroll-accounts"); } catch (err) { /* storage blocked */ }
  if (location.hash === "#about" && part) setTimeout(() => { const a = document.getElementById(part); if (a) { a.setAttribute("tabindex", "-1"); a.scrollIntoView(); a.focus({ preventScroll: true }); } }, 60);
}

/* ---------- project-match assistant ----------
   On the public site it calls /api/chat (Cloudflare Pages Function: Workers AI, Groq as fallback).
   In the claude.ai preview, where /api is absent, it falls back to the viewer's Claude through the `sample` capability. */
const CHAT = { mode: null, sample: null, toolsOk: false, turns: [], doc: null, ctl: null, busy: false, health: null };
const CFG = window.KONKURSI_CONFIG || {};
// pdf.js 3.11 can compile font outlines with eval (CVE-2024-4367, fixed in 4.2.67); every getDocument call sets
// isEvalSupported: false, and the CSP has no 'unsafe-eval' either.
const PDFJS = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js";
const PDFJS_WORKER = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
const MAMMOTH = "https://cdnjs.cloudflare.com/ajax/libs/mammoth/1.6.0/mammoth.browser.min.js";
const loadScript = (src) => new Promise((res, rej) => { if (document.querySelector(`script[src="${src}"]`)) return res(); const s = document.createElement("script"); s.src = src; s.onload = res; s.onerror = () => rej(new Error("load " + src)); document.head.appendChild(s); });
let DOC_MAX = 8000;

const CI18N = {
  en: {
    open: "Ask the assistant", heroAsk: "Or describe your project and let the assistant find matching calls", title: "Project match assistant", sub: "Describe your project or attach your application. The assistant matches it against the open calls on this site.",
    ph: "Describe your project…", send: "Send", stop: "Stop", attach: "Attach PDF, DOCX or TXT", remove: "Remove",
    thinking: "Reading the open calls…", tool: (n) => `Checking ${n}…`, searching: (q) => `Searching calls for “${q}”…`,
    unavailable: "The assistant is not available right now. Search and filters work as usual.",
    resting: (time) => `The assistant has used today's free capacity and is back at ${time} (your time). Search and filters work as usual.`,
    visitorLimit: (n, time) => `You have used today's ${n} questions. More from ${time} (your time).`,
    verify: "Could not confirm that this is a person and not a bot. Reload the page and try again.",
    interrupted: "The answer stopped early. Send the question again.",
    privacy: "Messages and attached text are sent to Cloudflare Workers AI or Groq to write the answer. Eligible Calls does not store them.",
    declined: "The assistant needs permission to use Claude on your account. Reload the page to be asked again.",
    limited: "Too many requests right now. Wait a moment and send again.", failed: "Something went wrong. Try sending again.", refused: "The assistant could not answer that request. Try rephrasing it.",
    cut: "The answer was cut short. Ask for a shorter answer or one call at a time.",
    extracting: "Reading the document…", docTooLong: (n) => `Only the first ${n.toLocaleString()} characters are used.`, docFail: "Could not read this file. Try PDF, DOCX or TXT, or paste the text.",
    starters: ["I'm an NGO in Serbia working on gender-based violence prevention. What can we apply for?", "Which open calls fit an independent film production company from Croatia?", "We are a small AI startup in Germany. What should we apply for first, and by when?"],
    msgLabel: "Message", profileSub: "answers from your statute and website", profileThinking: "Reading your statute and website…",
    context: "Using your filters", none: "no filters set", disclaimer: "Answers are based only on the calls shown on this site. Always confirm in the official call documents.", clear: "New conversation",
  },
  sr: {
    open: "Pitaj asistenta", heroAsk: "Ili opišite projekat i neka asistent pronađe odgovarajuće pozive", title: "Asistent za izbor poziva", sub: "Opišite projekat ili priložite prijavu. Asistent ga poredi sa otvorenim pozivima na ovom sajtu.",
    ph: "Opišite svoj projekat…", send: "Pošalji", stop: "Zaustavi", attach: "Priloži PDF, DOCX ili TXT", remove: "Ukloni",
    thinking: "Čitam otvorene pozive…", tool: (n) => `Proveravam ${n}…`, searching: (q) => `Pretražujem pozive za „${q}“…`,
    unavailable: "Asistent trenutno nije dostupan. Pretraga i filteri rade normalno.",
    resting: (time) => `Asistent je potrošio današnji besplatni kapacitet i ponovo radi od ${time} (po vašem vremenu). Pretraga i filteri rade normalno.`,
    visitorLimit: (n, time) => `Iskoristili ste današnjih ${n} pitanja. Nova pitanja možete postaviti od ${time} (po vašem vremenu).`,
    verify: "Nije potvrđeno da ste osoba, a ne bot. Osvežite stranicu i pokušajte ponovo.",
    interrupted: "Odgovor je prekinut. Pošaljite pitanje ponovo.",
    privacy: "Poruke i priloženi tekst šalju se servisima Cloudflare Workers AI ili Groq radi pisanja odgovora. Eligible Calls ih ne čuva.",
    declined: "Asistentu je potrebna dozvola da koristi Claude na vašem nalogu. Osvežite stranicu da biste ponovo dobili pitanje.",
    limited: "Trenutno ima previše zahteva. Sačekajte malo i pošaljite ponovo.", failed: "Nešto nije u redu. Pokušajte ponovo.", refused: "Asistent nije mogao da odgovori na ovaj zahtev. Preformulišite pitanje.",
    cut: "Odgovor je prekinut. Zatražite kraći odgovor ili postavite pitanje o jednom pozivu.",
    extracting: "Čitam dokument…", docTooLong: (n) => `Koristi se samo prvih ${n.toLocaleString()} znakova.`, docFail: "Ne mogu da pročitam ovu datoteku. Probajte PDF, DOCX ili TXT, ili nalepite tekst.",
    starters: ["Udruženje smo iz Srbije i bavimo se prevencijom rodno zasnovanog nasilja. Na šta možemo da konkurišemo?", "Koji otvoreni pozivi odgovaraju nezavisnoj filmskoj produkciji iz Hrvatske?", "Mali smo AI startap iz Nemačke. Na šta da konkurišemo prvo i do kada?"],
    msgLabel: "Poruka", profileSub: "odgovori na osnovu vašeg statuta i veb-sajta", profileThinking: "Čitam vaš statut i veb-sajt…",
    context: "Koristim vaše filtere", none: "filteri nisu izabrani", disclaimer: "Odgovori se zasnivaju samo na pozivima prikazanim na ovom sajtu. Uvek proverite zvaničnu dokumentaciju poziva.", clear: "Novi razgovor",
  },
};
const ct = (k, ...a) => { const v = (CI18N[lang][k] ?? CI18N.en[k]); return typeof v === "function" ? v(...a) : v; };

function brusselsNowText() { return new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: DL_TZ, timeZoneName: "short" }).format(new Date()); }
function hoursLeft(iso) { return Math.round(msLeft(iso) / 36e5); }
function catalogLine(c) {
  const n = nextDl(c); const later = c.deadlines.filter((x) => x > n);
  const f = c.funding || {};
  const money = f.maxPerGrant ? `per project ${f.minPerGrant ? "EUR " + f.minPerGrant + "–" : "up to "}EUR ${f.maxPerGrant}` : f.topicBudget ? `topic budget EUR ${f.topicBudget}${f.expectedGrants ? " for ~" + f.expectedGrants + " grants" : ""}` : "funding not stated";
  const el = F.country ? ` | eligibility(${F.country}): ${elig(c, F.country).s}` : "";
  const desc = (c.description || "").replace(/\s+/g, " ").slice(0, 220);
  return `${c.id} | ${c.title} | ${progShort(c)}${c.callTitle && c.callTitle !== c.title ? " / " + c.callTitle : ""} | next deadline ${dlPlain(n)} (${hoursLeft(n)} h from now)${later.length ? " +later cut-offs " + later.join(",") : ""} | ${money} | ${(IDX.types[c.type] || {}).en || c.type} | partnership: ${(IDX.partnership[c.partnership] || {}).en || c.partnership} | sectors: ${c.sectors.join(",")} | applicants(derived): ${c.applicants.join(",")}${el} | ${desc}`;
}
function profileText() {
  const parts = [];
  if (F.country) parts.push("based in " + nm(IDX.countries[F.country]) + " (" + F.country + ")");
  const ag = groupMatch(TAX.applicantGroups, "applicants", F.applicants); if (ag) parts.push("applying as " + IDX.applicantGroups[ag].en);
  const sg = groupMatch(TAX.sectorGroups, "sectors", F.sectors); if (sg) parts.push("sector: " + IDX.sectorGroups[sg].en);
  return parts.join("; ");
}
function rulesTurn() {
  const open = CALLS.filter(isOpen).sort((a, b) => nextDl(a).localeCompare(nextDl(b)));
  const countryCodes = TAX.countries.map((c) => c.id + "=" + c.en).join(", ");
  return [
    "You are the Eligible Calls project-match assistant. Eligible Calls lists open EU funding calls imported from the EU Funding & Tenders Portal. You help applicants find which open calls fit their project and what to do next.",
    "",
    "RULES",
    "- Recommend ONLY calls from the OPEN CALLS list below, by their exact ID. Never invent calls, programmes, amounts, deadlines, eligibility rules, URLs or partners. If something is not in the data, say it is not in the data and point to the official call page.",
    "- Current time: " + brusselsNowText() + ". Each deadline is given with its time: EU Portal grant topics close at 17:00 Brussels time; calls from other organisers close at the time they state, and when only a date is known, say so and tell the user to check the exact time on the call page. A call whose deadline has passed is closed. Give the exact deadline and how much time is left. Flag deadlines under 14 days as very tight and say whether a realistic application is still possible.",
    "- Eligibility status codes: Y eligible, P eligible with a condition, N not eligible, C not available from the source data (the Portal data refers to a call document). They come from the Commission's official lists of participating countries and the call's own text. Never upgrade C or P to Y. If the user's country is unknown and it matters, ask for it.",
    "- Before you strongly recommend a call, open it with get_call_details to read its official conditions and description, and use the country argument to get the exact eligibility reason.",
    "- Sector and applicant tags are derived by Eligible Calls and are hints only. Judge fit from the call's title, description and conditions.",
    "- The data imported on " + new Date(META.generated).toUTCString() + " is the only source you have. You cannot browse the web.",
    "- This is guidance, not a legal eligibility decision. The official call documents prevail.",
    "- Reply in the language the user writes in (Serbian Latin script if they write Serbian).",
    "",
    "WHEN THE USER DESCRIBES A PROJECT OR ATTACHES AN APPLICATION",
    "1. Restate the project in two or three lines (what, who applies, where based, budget, timing). List any missing facts that change the answer.",
    "2. Give a ranked shortlist of at most 5 matching calls. For each: ID and title, why it fits, eligibility for their country (status and reason), next deadline with time left, funding, partnership requirement, main gap or risk.",
    "3. Recommend a course of action: which call to target first and why, what to adapt in the project to fit it, partners needed, documents to prepare, and a dated plan counted back from the deadline.",
    "4. If nothing fits well, say so plainly and explain what would need to change. Do not stretch a weak match.",
    "Use short headings and bullet lists. Write call IDs exactly as given so the page can link them.",
    "",
    "USER PROFILE FROM THE SITE FILTERS: " + (profileText() || "none set"),
    "COUNTRY CODES: " + countryCodes,
    "",
    "OPEN CALLS (" + open.length + "), one per line: ID | title | programme / call | next deadline | funding | type | partnership | sectors | applicants | eligibility for the user's country when known | description excerpt",
    ...open.map(catalogLine),
    CHAT.doc ? "\nATTACHED PROJECT DOCUMENT \"" + CHAT.doc.name + "\"" + (CHAT.doc.truncated ? " (first " + DOC_MAX + " characters)" : "") + ":\n<<<\n" + CHAT.doc.text + "\n>>>" : "",
  ].join("\n");
}
function callDetails(id, country) {
  const c = CALLS.find((x) => x.id === String(id).trim());
  if (!c) throw new Error("No call with ID " + id + " in the data. Use an ID from the OPEN CALLS list.");
  const n = nextDl(c);
  const out = {
    id: c.id, title: c.title, programme: c.programmeName, call: c.callId + " " + (c.callTitle || ""), status: n ? "open" : "closed",
    deadlines: c.deadlines.map((d) => ({ date: d.slice(0, 10), time: dlPlain(d).slice(11), hoursLeft: hoursLeft(d), passed: msLeft(d) <= 0 })),
    typesOfAction: c.typesOfAction, funding: c.funding, partnership: c.partnership, partnershipNote: c.partnershipNote,
    callSpecificNotes: c.notes, officialUrl: c.url,
    conditions: (c.conditions || "").slice(0, 7000) + (c.conditionsTruncated ? " [excerpt: full text on official page]" : ""),
    description: (c.description || "").slice(0, 7000) + (c.descriptionTruncated ? " [excerpt: full text on official page]" : ""),
  };
  const cc = country ? String(country).toUpperCase().trim() : F.country;
  if (cc && c.eligibility[cc]) { const e = elig(c, cc); out.eligibility = { country: cc, status: e.s, reason: e.note }; }
  const groups = { Y: [], P: [], C: [], N: [] }; Object.entries(c.eligibility).forEach(([k, [s]]) => groups[s].push(k)); out.eligibilityByStatus = groups;
  return out;
}
function searchCalls(q) {
  const words = norm(q).split(/\s+/).filter((w) => w.length > 2);
  if (!words.length) throw new Error("Give at least one search word longer than two letters.");
  // Serbian words also count by their English alternatives (glossary, site/org/query.js).
  const alts = QX ? QX.m.queryGroups(q, QX.idx, { plain: norm }).flatMap((g) => g.alts.flatMap((a) => a.split(" "))) : [];
  const all = [...new Set([...words, ...alts.filter((a) => a.length > 2)])];
  return CALLS.filter(isOpen).map((c) => { const h = norm([c.title, c.callTitle, c.description, c.conditions, (c.keywords || []).join(" "), (c.tags || []).join(" ")].join(" ")); return { c, s: all.reduce((a, w) => a + (h.split(w).length - 1), 0) }; })
    .filter((x) => x.s > 0).sort((a, b) => b.s - a.s).slice(0, 15).map((x) => ({ id: x.c.id, title: x.c.title, hits: x.s, nextDeadline: dlPlain(nextDl(x.c)) }));
}

/* safe rendering: escape, then a small markdown subset; call IDs become links */
let ID_RE = null;
// Links in an answer: a markdown link or a bare https address becomes a link only when it is a Funding & Tenders
// Portal page or a call's own official page; any other address stays plain text. Links are set aside before call IDs
// are linked, so an ID inside an address is not linked a second time. Markdown tables become HTML tables.
let CALL_URLS = null;
const linkOk = (u) => /^https:\/\/ec\.europa\.eu\//.test(u) || (CALL_URLS || (CALL_URLS = new Set(CALLS.map((c) => c.url).filter(Boolean)))).has(u);
function renderMd(src) {
  if (!ID_RE) { ID_RE = new RegExp("\\b(" + CALLS.map((c) => c.id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).sort((a, b) => b.length - a.length).join("|") + ")\\b", "g"); CALL_URLS = null; }
  const inline = (s) => {
    const keep = [];
    const put = (html) => `\u0000${keep.push(html) - 1}\u0000`;
    const link = (u, label) => { const url = u.replace(/[.,;:]+$/, ""); const rest = u.slice(url.length); return linkOk(url) ? put(`<a href="${esc(url)}" target="_blank" rel="noopener">${esc(label == null ? url : label)}</a>`) + esc(rest) : null; };
    s = s.replace(/\[([^\]]+)\]\((https:\/\/[^\s)]+)\)/g, (m, label, u) => link(u, label) ?? m)
      .replace(/https:\/\/[^\s<>()|"'\]]+/g, (u) => link(u) ?? u);
    return esc(s)
      .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
      .replace(/(^|[\s(])\*([^*\s][^*]*?)\*(?=[\s).,;:]|$)/g, "$1<em>$2</em>")
      .replace(ID_RE, (m) => { const c = CALLS.find((x) => x.id === m); return c ? `<a href="#c-${c.key}" class="cid">${m}</a>` : m; })
      .replace(/\u0000(\d+)\u0000/g, (m, i) => keep[+i]);
  };
  const lines = src.split("\n"); let html = "", list = null, table = null;
  const close = () => { if (list) { html += `</${list}>`; list = null; } };
  const cells = (l) => l.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
  // A table of up to 3 columns stays a table. A wider one (the usual call shortlist) is shown as one card per row:
  // the row's first real cell as its title, the other cells under their column names, which reads well in the panel.
  const endTable = () => {
    if (!table) return;
    const [head, ...rows] = table;
    if (head.length <= 3 || !rows.length) html += `<div class="md-table"><table>${table.map((r, i) => `<tr>${r.map((c) => (i ? `<td>${inline(c)}</td>` : `<th>${inline(c)}</th>`)).join("")}</tr>`).join("")}</table></div>`;
    else {
      const first = /^#?$|^no\.?$|^rank$/i.test(head[0]) ? 1 : 0;
      html += rows.map((r) => `<div class="md-card"><div class="md-card-t">${first && r[0] ? `<span class="md-n">${inline(r[0])}</span> ` : ""}${inline(r[first] || "")}</div><dl>${head.slice(first + 1).map((h, i) => (r[first + 1 + i] ? `<div><dt>${inline(h)}</dt><dd>${inline(r[first + 1 + i])}</dd></div>` : "")).join("")}</dl></div>`).join("");
    }
    table = null;
  };
  for (const raw of lines) {
    const l = raw.trimEnd();
    let m;
    if (/^\s*\|.*\|\s*$/.test(l)) { close(); if (!/^[\s|:-]+$/.test(l)) (table = table || []).push(cells(l)); continue; }
    if (!l.trim()) { if (!table) close(); continue; }   // a blank line between table rows keeps the table
    endTable();
    if ((m = l.match(/^#{1,4}\s+(.*)/)) || (m = l.match(/^\s*\*\*([^*]+)\*\*:?\s*$/))) { close(); html += `<h4>${inline(m[1].replace(/\*\*/g, ""))}</h4>`; continue; }
    if (/^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(l)) { close(); html += "<hr>"; continue; }
    if ((m = l.match(/^\s*>\s?(.*)/))) { close(); html += `<p class="md-note">${inline(m[1])}</p>`; continue; }
    if ((m = l.match(/^\s*[-*•]\s+(.*)/))) { if (list !== "ul") { close(); html += "<ul>"; list = "ul"; } html += `<li>${inline(m[1])}</li>`; continue; }
    if ((m = l.match(/^\s*\d+[.)]\s+(.*)/))) { if (list !== "ol") { close(); html += "<ol>"; list = "ol"; } html += `<li>${inline(m[1])}</li>`; continue; }
    close(); html += `<p>${inline(l)}</p>`;
  }
  endTable(); close(); return html;
}

function chatEls() { return { panel: document.getElementById("chatPanel"), log: document.getElementById("chatLog"), box: document.getElementById("chatBox"), send: document.getElementById("chatSend"), file: document.getElementById("chatFile"), doc: document.getElementById("chatDoc"), note: document.getElementById("chatNote"), ctx: document.getElementById("chatCtx") }; }
function chatStatic() {
  const e = chatEls(); if (!e.panel) return;
  document.querySelectorAll("[data-ci18n]").forEach((el) => (el.textContent = ct(el.dataset.ci18n)));
  e.box.placeholder = ct("ph");
  e.send.textContent = ct(CHAT.busy ? "stop" : "send");
  document.getElementById("chatAttachBtn").setAttribute("aria-label", ct("attach")); document.getElementById("chatAttachBtn").title = ct("attach");
  e.ctx.textContent = ct("context") + ": " + (profileText() || ct("none"));
  if (!CHAT.turns.length) renderStarters();
  renderDocChip();
  const pv = document.getElementById("chatPrivacy"); if (pv) pv.textContent = CHAT.mode === "api" ? ct("privacy") : "";
}
function renderStarters() {
  const e = chatEls();
  // In an organisation's workspace: questions for the empty parts of its profile (org/app.js profileAssist).
  const pa = window.ECOrg && window.ECOrg.profileAssist ? window.ECOrg.profileAssist.available() : null;
  const paHTML = pa && pa.fields.length ? `<p class="fine"><b>${esc(pa.title)}: ${esc(pa.name)}</b> · ${esc(ct("profileSub"))}</p><div class="starters">${pa.fields.map((f) => `<button type="button" class="starter" data-pa="${f.id}">${esc(f.q)}</button>`).join("")}</div>` : "";
  e.log.innerHTML = `<div class="chat-empty">${paHTML}<p>${esc(ct("sub"))}</p><div class="starters">${ct("starters").map((s, i) => `<button type="button" class="starter" data-st="${i}">${esc(s)}</button>`).join("")}</div></div>`;
  e.log.querySelectorAll("[data-st]").forEach((b) => b.addEventListener("click", () => { e.box.value = ct("starters")[+b.dataset.st]; e.box.focus(); autosize(); }));
  e.log.querySelectorAll("[data-pa]").forEach((b) => b.addEventListener("click", () => askProfile(b.dataset.pa, b.textContent)));
}
// A profile question in the chat: the answer comes from the organisation's statute and website, with a button that
// writes it into the profile.
async function askProfile(field, label) {
  const e = chatEls(), PA = window.ECOrg.profileAssist;
  if (CHAT.busy) return;
  addMsg("user", `<p>${esc(label)}</p>`);
  const bubble = addMsg("assistant", `<p class="thinking" role="status"><span class="ec-loader" aria-hidden="true"></span><span class="tt">${esc(ct("profileThinking"))}</span></p>`);
  CHAT.busy = true;
  try {
    const a = await PA.ask({ field });
    const draw = () => {
      bubble.innerHTML = PA.html(a);
      const add = bubble.querySelector("[data-pa-add]");
      if (add) add.addEventListener("click", async () => {
        add.disabled = true;
        try { const msg = await PA.apply(a.id); draw(); bubble.insertAdjacentHTML("beforeend", `<p class="fine">${esc(msg)}</p>`); }
        catch (err) { add.disabled = false; bubble.insertAdjacentHTML("beforeend", `<p class="fine">${esc(PA.error(err))}</p>`); }
      });
    };
    draw();
  } catch (err) { bubble.innerHTML = `<p>${esc(PA.error(err))}</p>`; }
  finally { CHAT.busy = false; e.log.scrollTop = e.log.scrollHeight; }
}
function renderDocChip() {
  const e = chatEls();
  e.doc.hidden = !CHAT.doc;
  if (CHAT.doc) e.doc.innerHTML = `<span>📄 ${esc(CHAT.doc.name)} · ${CHAT.doc.words.toLocaleString()} words${CHAT.doc.truncated ? " · " + esc(ct("docTooLong", DOC_MAX)) : ""}</span><button type="button" class="linkbtn" id="chatDocRm">${esc(ct("remove"))}</button>`;
  const rm = document.getElementById("chatDocRm"); if (rm) rm.addEventListener("click", () => { CHAT.doc = null; renderDocChip(); });
}
function autosize() { const b = chatEls().box; b.style.height = "auto"; b.style.height = Math.min(b.scrollHeight, 220) + "px"; }
function addMsg(role, html) { const e = chatEls(); if (!CHAT.turns.length && e.log.querySelector(".chat-empty")) e.log.innerHTML = ""; const d = document.createElement("div"); d.className = "msg " + role; d.innerHTML = html; e.log.appendChild(d); e.log.scrollTop = e.log.scrollHeight; return d; }
function setBusy(b) { CHAT.busy = b; const e = chatEls(); e.send.textContent = b ? ct("stop") : ct("send"); e.send.classList.toggle("stop", b); e.box.disabled = false; }
function openChat() { needConditions(); const e = chatEls(); e.panel.hidden = false; document.body.classList.add("chat-open"); if (CHAT.health && CHAT.health.turnstile) setupTurnstile(); chatStatic(); setTimeout(() => e.box.focus(), 50); }
function closeChat() { chatEls().panel.hidden = true; document.body.classList.remove("chat-open"); }

async function readDoc(file) {
  const e = chatEls(); e.note.textContent = ct("extracting");
  try {
    let text = ""; const name = file.name; const ext = name.split(".").pop().toLowerCase();
    if (ext === "pdf" || file.type === "application/pdf") {
      await loadScript(PDFJS_WORKER); await loadScript(PDFJS);
      const pdf = await window.pdfjsLib.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false }).promise;
      for (let p = 1; p <= pdf.numPages && text.length < DOC_MAX + 2000; p++) { const pg = await pdf.getPage(p); const tc = await pg.getTextContent(); text += tc.items.map((i) => i.str).join(" ") + "\n\n"; }
    } else if (ext === "docx") {
      await loadScript(MAMMOTH);
      text = (await window.mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() })).value;
    } else if (["txt", "md", "rtf", "csv"].includes(ext) || file.type.startsWith("text/")) {
      text = await file.text();
    } else throw new Error("type");
    text = text.replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
    if (!text) throw new Error("empty");
    CHAT.doc = { name, text: text.slice(0, DOC_MAX), truncated: text.length > DOC_MAX, words: text.split(/\s+/).length };
    e.note.textContent = "";
  } catch (err) { CHAT.doc = null; e.note.textContent = ct("docFail"); }
  renderDocChip();
}

const hhmm = (iso) => new Intl.DateTimeFormat(loc(), { hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
function chatError(code, info) {
  const e = chatEls();
  e.note.classList.remove("info");
  if (code === "cancelled") return;
  if (code === "resting") { e.note.textContent = ct("resting", hhmm(info.resetAt)); e.note.classList.add("info"); }
  else if (code === "visitor_limit") { e.note.textContent = ct("visitorLimit", info.limit, hhmm(info.resetAt)); e.note.classList.add("info"); }
  else if (code === "verification") e.note.textContent = ct("verify");
  else if (code === "interrupted") e.note.textContent = ct("interrupted");
  else if (code === "rate_limited") e.note.textContent = ct("limited");
  else if (code === "refused") e.note.textContent = ct("refused");
  else if (code === "prompt_too_large" || code === "too_large") e.note.textContent = ct("docTooLong", DOC_MAX);
  else if (["not_granted", "sampling_disabled", "not_declared", "capability_disabled", "capability_removed"].includes(code)) { e.note.textContent = code === "not_granted" ? ct("declined") : ct("unavailable"); CHAT.sample = null; CHAT.mode = null; }
  else if (code === "disabled") { e.note.textContent = ct("unavailable"); CHAT.mode = null; }
  else e.note.textContent = ct("failed");
}

/* Turnstile (bot check) on the public site, when a site key is configured */
const TS = { ready: null, id: null, token: null, asking: false };
function setupTurnstile() {
  if (TS.ready || !CFG.turnstileSiteKey) return;
  TS.ready = new Promise((res) => { window.__konkursiTs = res; });
  loadScript("https://challenges.cloudflare.com/turnstile/v0/api.js?onload=__konkursiTs&render=explicit").catch(() => {});
  TS.ready.then(() => { TS.id = window.turnstile.render("#chatTs", tsOptions((tok) => { TS.token = tok; }, (on) => { TS.asking = on; })); });
}
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFor(fn, ms) { for (let t = 0; t < ms && !fn(); t += 250) await pause(250); return fn(); }
// Shared widget options. "asking" is true while Turnstile shows the visitor a check to click.
function tsOptions(onToken, onAsking) {
  return { sitekey: CFG.turnstileSiteKey, appearance: "interaction-only", size: "flexible", "refresh-expired": "auto", callback: onToken,
    "before-interactive-callback": () => onAsking(true), "after-interactive-callback": () => onAsking(false) };
}
// A first render now and then gives no token at all; one reset produces a new one within seconds (seen live in
// November 2026). Never reset while the visitor is being shown a check.
async function tokenOrReset(get, id, asking) {
  if (await waitFor(get, 8000)) return get();
  if (id() != null && window.turnstile && !asking()) { try { window.turnstile.reset(id()); } catch (err) {} }
  return (await waitFor(get, 20000)) || "";
}
async function turnstileToken() {
  if (!TS.ready && CHAT.health && CHAT.health.turnstile) setupTurnstile();
  if (!TS.ready) return "";
  await Promise.race([TS.ready, pause(8000)]);
  return tokenOrReset(() => TS.token, () => TS.id, () => TS.asking);
}
function resetTurnstile() { if (TS.id != null && window.turnstile) { TS.token = null; try { window.turnstile.reset(TS.id); } catch (err) {} } }

async function sendApi(bubble) {
  const body = {
    messages: CHAT.turns, lang,
    profile: { country: F.country || null, sectors: F.sectors, applicants: F.applicants, text: profileText() },
    doc: CHAT.doc ? { name: CHAT.doc.name, text: CHAT.doc.text } : null,
  };
  let r;
  // A token Turnstile rejects (expired, or used by an earlier send) gets one fresh token and one more try.
  for (let tries = 0; ; tries++) {
    body.turnstile = await turnstileToken();
    r = await fetch("api/chat", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: CHAT.ctl.signal });
    resetTurnstile();
    if (r.status !== 403 || tries > 0 || !TS.ready) break;
    const j = await r.clone().json().catch(() => ({}));
    if (j.error !== "verification") break;
  }
  if (!r.ok || !(r.headers.get("content-type") || "").includes("event-stream")) {
    const j = await r.json().catch(() => ({}));
    throw Object.assign(new Error(j.error || "failed"), { code: j.error || "failed", info: j });
  }
  const reader = r.body.getReader(); const dec = new TextDecoder();
  let buf = "", text = "", done = false, cut = false;
  const e = chatEls();
  for (;;) {
    const { value, done: end } = await reader.read();
    if (end) break;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf("\n\n")) >= 0) {
      const line = buf.slice(0, i).trim(); buf = buf.slice(i + 2);
      if (!line.startsWith("data:")) continue;
      let ev; try { ev = JSON.parse(line.slice(5)); } catch (err) { continue; }
      if (ev.d) { text += ev.d; bubble.innerHTML = renderMd(text); e.log.scrollTop = e.log.scrollHeight; }
      else if (ev.done) { done = true; cut = !!ev.truncated; }
      else if (ev.error) throw Object.assign(new Error(ev.error), { code: ev.error, text });
    }
  }
  if (!done) throw Object.assign(new Error("interrupted"), { code: "interrupted", text });
  return { text, truncated: cut };
}

async function sendSample(bubble, status) {
  const tools = CHAT.toolsOk ? [
    { name: "get_call_details", description: "Returns the official details of one open call: deadlines (with their time), funding, types of action, partnership, call-specific notes, the official conditions text, the description, the official URL, and eligibility for a country (status and reason) plus all countries grouped by status. Use before recommending a call.",
      inputSchema: { type: "object", properties: { id: { type: "string", description: "Exact call ID from the OPEN CALLS list" }, country: { type: "string", description: "Two-letter country code of the applicant, optional" } }, required: ["id"] },
      execute: (inp) => { status(ct("tool", String(inp.id))); return callDetails(inp.id, inp.country); } },
    { name: "search_calls", description: "Full-text search over the titles, descriptions and conditions of all open calls. Returns up to 15 call IDs with hit counts. Use when the catalog excerpts are not enough to find relevant calls.",
      inputSchema: { type: "object", properties: { query: { type: "string", description: "Keywords, e.g. 'film distribution festival'" } }, required: ["query"] },
      execute: (inp) => { status(ct("searching", String(inp.query))); return searchCalls(String(inp.query)); } },
  ] : undefined;
  const e = chatEls();
  const input = [{ role: "user", content: rulesTurn() }, ...CHAT.turns];
  const opts = { signal: CHAT.ctl.signal, onText: ({ text }) => { bubble.innerHTML = renderMd(text); e.log.scrollTop = e.log.scrollHeight; } };
  if (tools) opts.tools = tools; else opts.cache = false;
  return CHAT.sample(input, opts);
}

async function sendChat() {
  const e = chatEls();
  if (CHAT.busy) { CHAT.ctl?.abort(); return; }
  const text = e.box.value.trim();
  if (!text && !CHAT.doc) return;
  if (!CHAT.mode) { e.note.textContent = ct("unavailable"); return; }
  const userText = text || (lang === "sr" ? "Analiziraj priloženi projekat i predloži najbolje pozive i plan." : "Analyse the attached project and recommend the best calls and a plan.");
  addMsg("user", `<p>${esc(userText)}</p>${CHAT.doc ? `<p class="fine">📄 ${esc(CHAT.doc.name)}</p>` : ""}`);
  e.box.value = ""; autosize(); e.note.textContent = ""; e.note.classList.remove("info");
  CHAT.turns.push({ role: "user", content: userText });
  while (CHAT.turns.length > 10) CHAT.turns.splice(0, 2);
  const bubble = addMsg("assistant", `<p class="thinking" role="status"><span class="ec-loader" aria-hidden="true"></span><span class="tt">${esc(ct("thinking"))}</span></p>`);
  const status = (s) => { const el = bubble.querySelector(".thinking .tt"); if (el) el.textContent = s; };
  CHAT.ctl = new AbortController(); setBusy(true);
  try {
    const res = CHAT.mode === "api" ? await sendApi(bubble) : await sendSample(bubble, status);
    bubble.innerHTML = renderMd(res.text) + (res.truncated ? `<p class="fine">${esc(ct("cut"))}</p>` : "");
    CHAT.turns.push({ role: "assistant", content: res.text });
  } catch (err) {
    const code = err && err.name === "AbortError" ? "cancelled" : (err && err.code) || "failed";
    if (err && err.text) bubble.innerHTML = renderMd(err.text); else bubble.remove();
    CHAT.turns.pop();
    chatError(code, (err && err.info) || {});
  } finally { setBusy(false); e.log.scrollTop = e.log.scrollHeight; }
}

async function apiHealth() {
  const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), 4000);
  try {
    const r = await fetch("api/health", { cache: "no-store", signal: ctl.signal });
    if (!r.ok || !(r.headers.get("content-type") || "").includes("json")) return null;
    const j = await r.json(); return j && j.ok ? j : null;
  } catch (err) { return null; } finally { clearTimeout(tm); }
}

async function initChat() {
  const e = chatEls(); if (!e.panel) return;
  document.addEventListener("click", (ev) => { if (ev.target.closest && ev.target.closest("[data-chat-open]")) openChat(); });
  // Start Turnstile when a visitor points at or tabs to an assistant button, so the token is usually ready by the first send.
  const warm = (ev) => { if (ev.target.closest && ev.target.closest("[data-chat-open]") && CHAT.health && CHAT.health.turnstile) setupTurnstile(); };
  document.addEventListener("pointerover", warm, { passive: true }); document.addEventListener("focusin", warm);
  document.getElementById("chatClose").addEventListener("click", closeChat);
  document.getElementById("chatClear").addEventListener("click", () => { CHAT.ctl?.abort(); CHAT.turns = []; CHAT.doc = null; chatStatic(); });
  e.send.addEventListener("click", sendChat);
  e.box.addEventListener("input", autosize);
  e.box.addEventListener("keydown", (ev) => { if (ev.key === "Enter" && !ev.shiftKey) { ev.preventDefault(); sendChat(); } });
  document.getElementById("chatAttachBtn").addEventListener("click", () => e.file.click());
  e.file.addEventListener("change", () => { if (e.file.files[0]) readDoc(e.file.files[0]); e.file.value = ""; });
  document.addEventListener("keydown", (ev) => { if (ev.key === "Escape" && !e.panel.hidden) closeChat(); });
  chatStatic();
  const h = await apiHealth();
  if (h) {
    CHAT.health = h; DOC_MAX = 8000;
    // Turnstile (about 1.7 MB and some CPU for its check) starts when the assistant is opened, not on every page load.
    if (h.chat || h.resting) { CHAT.mode = "api"; if (h.turnstile && !e.panel.hidden) setupTurnstile(); }
    if (h.resting) chatError("resting", h);
    else if (!h.chat) e.note.textContent = ct("unavailable");
    chatStatic();
    return;
  }
  try { CHAT.sample = window.claude && window.claude.use ? await window.claude.use("sample") : null; } catch (err) { CHAT.sample = null; }
  if (CHAT.sample) { CHAT.mode = "sample"; DOC_MAX = 40000; try { const lim = await CHAT.sample.limits(); CHAT.toolsOk = !!lim.tools; } catch (err) { CHAT.toolsOk = false; } }
  else e.note.textContent = ct("unavailable");
}

/* ---------- live clock: countdowns tick, closed calls drop out at 17:00 Brussels ---------- */
let openSig = "";
const sigNow = () => CALLS ? CALLS.filter(isOpen).map((c) => c.key + "@" + nextDl(c)).join("|") : "";
/* Data age in the hero: "Updated 2 hours ago". Over 12 hours (imports run every 4) it turns terracotta. */
function updateAge() {
  if (!META) return;
  const min = Math.max(0, Math.floor((Date.now() - Date.parse(META.generated)) / 6e4));
  const txt = min < 2 ? t("updatedNow") : min < 60 ? t("updatedAgo", min, "m") : min < 48 * 60 ? t("updatedAgo", Math.floor(min / 60), "h") : t("updatedAgo", Math.floor(min / 1440), "d");
  const stale = min >= 12 * 60;
  document.querySelectorAll("[data-age]").forEach((el) => { el.textContent = "· " + txt + (stale ? " · " + t("staleNote") : ""); el.classList.toggle("stale", stale); });
}
function tick() {
  if (!CALLS) return;
  updateAge();
  document.querySelectorAll("[data-dl]").forEach((el) => { const v = leftText(el.dataset.dl); if (el.textContent !== v) el.textContent = v; });
  const sig = sigNow();
  if (openSig && sig !== openSig) {
    const y = window.scrollY;
    const typing = document.activeElement && document.getElementById("app").contains(document.activeElement) && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName);
    if (lastRoute === "home" && typing) { renderResults(); renderFilters(); document.querySelectorAll(".soon-item [data-dl]").forEach((el) => { if (msLeft(el.dataset.dl) <= 0) el.closest(".soon-item").remove(); }); }
    else if (lastRoute === "home") renderHome(); else route();
    applyLang(); updateSavedCount(); window.scrollTo(0, y);
  }
  openSig = sig;
}
setInterval(tick, 20000);
document.addEventListener("visibilitychange", () => { if (!document.hidden) tick(); });

/* ---------- router ---------- */
let lastRoute = "home", homeScroll = 0;
// Search and filters in the address (#s?q=...&country=RS&sectors=g-green): a search can be shared, bookmarked, reloaded,
// and Back from a call returns to it. Only values that differ from the defaults are written.
const ARR_F = ["status", "scope", "applicants", "sectors", "programmes", "deadline", "types", "partnership", "elig"];
function filtersToHash(f) {
  const p = new URLSearchParams();
  if (f.q) p.set("q", f.q);
  if (f.country) p.set("country", f.country);
  for (const k of ARR_F) { const v = f[k] || [], def = k === "elig" ? ["Y", "P", "C"] : []; if (v.join(",") !== def.join(",")) p.set(k, v.join(",")); }
  if (f.budget && f.budget.length === 2) p.set("budget", f.budget.map((x) => Math.round(x)).join("-"));
  if (f.budgetUnknown) p.set("budgetUnknown", "1");
  if (f.sort && f.sort !== "deadline") p.set("sort", f.sort);
  const s = p.toString();
  return s ? "#s?" + s : "";
}
function hashToFilters(h) {
  const p = new URLSearchParams(h.slice(2)), f = emptyFilters();
  const list = (k) => (p.get(k) || "").split(",").map((x) => x.trim()).filter((x) => /^[A-Za-z0-9_.:-]{1,60}$/.test(x)).slice(0, 40);
  f.q = (p.get("q") || "").slice(0, 200);
  const cc = (p.get("country") || "").toUpperCase(); if (IDX.countries && IDX.countries[cc]) f.country = cc;
  for (const k of ARR_F) if (p.has(k)) f[k] = list(k);
  const b = (p.get("budget") || "").split("-").map(Number); if (b.length === 2 && b.every((x) => isFinite(x) && x >= 0) && b[0] <= b[1]) f.budget = b;
  f.budgetUnknown = p.get("budgetUnknown") === "1";
  if (/^[a-z-]{1,30}$/.test(p.get("sort") || "")) f.sort = p.get("sort");
  return f;
}
// Keeps the address in step with the filters while the home view is shown (replaceState: no history entry per click).
function syncSearchHash() {
  if (lastRoute !== "home" || !/^(#|#s\?.*)?$/.test(location.hash)) return;
  const want = filtersToHash(F);
  if (location.hash === want || (!want && (location.hash === "" || location.hash === "#"))) return;
  try { history.replaceState(null, "", location.pathname + location.search + want); } catch (err) { /* address stays as it was */ }
}
const KNOWN = /^(c-|p-|s\?|org$|org\/|signin=)|^(programmes|deadlines|saved|updates|about)?$/;
function route() {
  let h = decodeURIComponent(location.hash.slice(1)); let r = "home";
  // an address the site does not know opens the home page, with a clean address
  if (!KNOWN.test(h)) { try { history.replaceState(null, "", location.pathname + location.search); } catch (err) {} h = ""; }
  if (h.startsWith("s?")) { const f = hashToFilters(h); F = f; if (f.country) store.set("country", f.country); }
  if (h.startsWith("c-")) { r = "detail"; renderDetail(h.slice(2)); }
  else if (h.startsWith("p-")) { r = "programmes"; renderProgramme(h.slice(2)); }
  else if (h === "programmes") { r = "programmes"; renderProgrammes(); }
  else if (h === "deadlines") { r = "deadlines"; renderDeadlines(); }
  else if (h === "saved") { r = "saved"; renderSaved(); }
  else if (h === "updates") { r = "updates"; renderUpdates(); }
  else if (h === "about") { r = "about"; renderAbout(); }
  else if (h === "org" || h.startsWith("org/") || h.startsWith("signin=")) { r = "org"; renderOrg(h); }
  else renderHome();
  document.querySelectorAll("nav.main a").forEach((a) => { if (a.dataset.route === r) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); });
  if (r === "home" && lastRoute === "detail" && homeScroll) window.scrollTo(0, homeScroll); else if (r !== "home" || lastRoute !== "home") window.scrollTo(0, 0);
  lastRoute = r;
  if (r === "home") { syncSearchHash(); askQueryEn(); }
  // a title per view, for the browser tab, history and bookmarks
  // (the organisation pages draw themselves later, from org/app.js, so they get a fixed title)
  setTimeout(() => { const hd = document.querySelector("#app h1"); document.title = r === "org" ? "Organization Intelligence | Eligible Calls" : r === "home" || !hd || !hd.textContent.trim() ? "Eligible Calls" : hd.textContent.trim().slice(0, 90) + " | Eligible Calls"; }, 0);
}
window.addEventListener("scroll", () => { if (lastRoute === "home") homeScroll = window.scrollY; }, { passive: true });
function applyLang() {
  document.documentElement.lang = lang === "sr" ? "sr-Latn" : "en";
  document.querySelectorAll("[data-i18n]").forEach((el) => (el.textContent = t(el.dataset.i18n)));
  document.querySelectorAll("[data-i18n-label]").forEach((el) => el.setAttribute("aria-label", t(el.dataset.i18nLabel)));
  document.getElementById("footText").textContent = t("foot");
  if (META) {
    const ageH = Math.floor((Date.now() - Date.parse(META.generated)) / 36e5);
    document.getElementById("footData").textContent = t("footData", new Intl.DateTimeFormat(loc(), { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Brussels", timeZoneName: "short" }).format(new Date(META.generated)));
    updateAge();
  }
  document.querySelectorAll("[data-lang]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.lang === lang));
  chatStatic();
}
document.querySelectorAll("[data-lang]").forEach((b) => b.addEventListener("click", () => { lang = b.dataset.lang; store.set("lang", lang); applyLang(); route(); }));
document.querySelectorAll('[data-nav="home"], nav.main a[data-route="home"]').forEach((a) => a.addEventListener("click", (e) => { if (location.hash === "" || location.hash === "#") { e.preventDefault(); route(); } }));
/* Light / dark: light by default; the visitor's choice is kept on this device. */
const darkNow = () => document.documentElement.dataset.theme ? document.documentElement.dataset.theme === "dark" : !!(window.matchMedia && matchMedia("(prefers-color-scheme: dark)").matches);
function syncThemeBtn() { const b = document.getElementById("themeBtn"); if (b) { const d = darkNow(); b.setAttribute("aria-label", d ? (lang === "sr" ? "Svetla tema" : "Switch to light theme") : (lang === "sr" ? "Tamna tema" : "Switch to dark theme")); b.title = b.getAttribute("aria-label"); } }
document.getElementById("themeBtn").addEventListener("click", () => { const next = darkNow() ? "light" : "dark"; document.documentElement.dataset.theme = next; store.set("theme", next); document.getElementById("themeColor").content = next === "dark" ? "#232323" : "#fffcf3"; syncThemeBtn(); Wave.refresh(); });
if (window.matchMedia) matchMedia("(prefers-color-scheme: dark)").addEventListener?.("change", syncThemeBtn);
/* Organization Intelligence lives in site/org/app.js (an ES module). It reads the loaded data through this bridge. */
// The module waits for the call data itself, and only for a signed-in user (EC.dataReady, EC.needConditions): the
// sign-in page needs none of it.
let orgEarly = null;
function renderOrg(h) {
  if (orgEarly === h) { orgEarly = null; return; } // drawn already by preOrg(), before the data arrived
  orgEarly = null;
  if (window.ECOrg) return window.ECOrg.render(h);
  document.getElementById("app").innerHTML = `<div class="wrap loading">${lang === "sr" ? "Učitavanje…" : "Loading…"}</div>`;
  window.addEventListener("ecorg-ready", () => { if (lastRoute === "org") window.ECOrg.render(decodeURIComponent(location.hash.slice(1))); }, { once: true });
}
async function turnstileInto(el) {
  if (!CFG.turnstileSiteKey) return () => Promise.resolve("");
  setupTurnstile();
  await Promise.race([TS.ready, new Promise((r) => setTimeout(r, 8000))]);
  if (!window.turnstile) return () => Promise.resolve("");
  let token = null, asking = false;
  const id = window.turnstile.render(el, tsOptions((tok) => { token = tok; }, (on) => { asking = on; }));
  return async () => { const v = await tokenOrReset(() => token, () => id, () => asking); token = null; try { window.turnstile.reset(id); } catch (err) {} return v; };
}
// Visitor pass (src/pass.js): one Turnstile check gives a cookie for a few hours, needed when a translation or a search
// word has to be asked of the model. Several requests waiting at once share one check.
const VPASS = { until: 0, run: null };
function visitorPass() {
  if (Date.now() < VPASS.until) return Promise.resolve(true);
  if (VPASS.run) return VPASS.run;
  VPASS.run = (async () => {
    try {
      let box = document.getElementById("passTs");
      if (!box) { box = document.createElement("div"); box.id = "passTs"; box.className = "pass-ts"; document.body.appendChild(box); }
      const get = await turnstileInto(box);
      const token = await get();
      if (CFG.turnstileSiteKey && !token) return false;
      const r = await fetch("api/pass", { method: "POST", headers: { "content-type": "application/json", "x-requested-with": "eligiblecalls" }, body: JSON.stringify({ turnstile: token }) });
      if (!r.ok) return false;
      const j = await r.json().catch(() => ({}));
      VPASS.until = Date.now() + Math.max(0, (j.ttl || 0) - 120) * 1000;
      return true;
    } catch (err) { return false; }
    finally { VPASS.run = null; }
  })();
  return VPASS.run;
}
// Programmes with their names and summaries in the page language (org/datatext.js), for org/app.js.
let P_SR = null;
function progsInLang() {
  if (lang !== "sr" || !window.ECsr) return P;
  if (!P_SR || P_SR.src !== P) { const o = {}; for (const k of Object.keys(P)) o[k] = window.ECsr.prog(P[k]); P_SR = { src: P, o }; }
  return P_SR.o;
}
window.EC = {
  get lang() { return lang; }, t, esc, nm, trs, fmtDate, nextDl, isOpen, leftText, money, loadScript, keyOf, turnstileInto, route,
  PDFJS, PDFJS_WORKER, MAMMOTH,
  needConditions, get dataReady() { return startData(); },
  get CALLS() { return CALLS; }, get TAX() { return TAX; }, get META() { return META; }, get P() { return progsInLang(); }, get BYKEY() { return BYKEY; },
};
lang = store.get("lang", "en") === "sr" ? "sr" : "en";
syncThemeBtn();
/* Welcome that leads to "How the platform works" on the About page. Shown on every load of the home page (a visitor
   who came by a link to a call or another page is left to it), and not while another window of the page is open,
   until the visitor presses "Don't show this again" (localStorage konkursi.welcomeOff). Closing it any other way
   (button, ×, Escape, a click outside) hides it for this page load only. */
function maybeWelcome() {
  const d = document.getElementById("welcome");
  if (!d || typeof d.showModal !== "function" || store.get("welcomeOff", false) || lastRoute !== "home" || location.hash.length > 1) return;
  setTimeout(() => {
    if (store.get("welcomeOff", false) || lastRoute !== "home" || location.hash.length > 1 || document.querySelector("dialog[open]") || !document.getElementById("chatPanel").hidden) return;
    applyLang();
    d.showModal();
    d.querySelector('[data-welcome="about"]').focus();
  }, 900);
}
function initWelcome() {
  const d = document.getElementById("welcome"); if (!d) return;
  d.querySelectorAll('[data-welcome="close"]').forEach((b) => b.addEventListener("click", () => d.close()));
  d.querySelector('[data-welcome="off"]').addEventListener("click", () => { store.set("welcomeOff", true); d.close(); });
  d.querySelector('[data-welcome="about"]').addEventListener("click", () => { try { sessionStorage.setItem("ec-scroll-about", "how"); } catch (err) { /* storage blocked */ } d.close(); });
  // A click on the backdrop (outside the dialog's box) closes it; clicks on its padding do not.
  d.addEventListener("click", (e) => { if (e.target !== d) return; const r = d.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) d.close(); });
}
// The hero (heading, text, search box) does not depend on the data, so the home page draws it at once and the visitor
// sees the page's main text before the call list has arrived. renderHome() replaces it with the same markup and keeps
// what was typed in the meantime.
(function preHero() {
  const h = decodeURIComponent(location.hash.slice(1));
  if (h && !h.startsWith("s?")) { if (lang === "sr" && document.getElementById("bootMsg")) document.getElementById("bootMsg").textContent = "Učitavam pozive…"; return; }
  const q = h.startsWith("s?") ? (new URLSearchParams(h.slice(2)).get("q") || "").slice(0, 200) : "";
  const pick = (id, label, any) => `<label class="pick" for="${id}"><span class="pl">${esc(t(label))}</span><select id="${id}" disabled><option>${esc(t(any))}</option></select></label>`;
  const app = document.getElementById("app");
  app.innerHTML = `<section class="hero"><canvas class="wave" aria-hidden="true"></canvas><div class="wrap">
    <h1>${esc(t("heroTitleA"))} <span class="h1-accent">${esc(t("heroTitleB"))}</span></h1><p class="lede">${esc(t("heroLede"))}</p>
    <form class="builder" id="builder" role="search">
      <div class="searchrow"><span class="sicon" aria-hidden="true">${ICON.search}</span><label class="vh" for="q">${esc(t("searchPh"))}</label><input id="q" type="search" data-pre="1" placeholder="${esc(t("searchPh"))}" value="${esc(q)}" autocomplete="off"><button class="btn big" type="submit">${esc(t("search"))}</button></div>
      <div class="profile-row">${pick("bCountry", "plCountry", "anyCountry")}${pick("bApp", "plApp", "anyone")}${pick("bSector", "plSector", "anything")}</div>
    </form>
    <button type="button" class="hero-ask" data-chat-open><span aria-hidden="true">✦</span> <span data-ci18n="heroAsk">${esc(ct("heroAsk"))}</span></button>
  </div></section><div class="wrap loading" id="bootMsg">${lang === "sr" ? "Učitavam pozive…" : "Loading calls…"}</div>`;
  app.querySelector("#builder").addEventListener("submit", (e) => e.preventDefault());
})();
// The call list is loaded once, on first need. Every page needs it at once, except an Organization Intelligence
// address: that is drawn as soon as its module is ready, and the list starts loading after that first paint (a
// signed-in view asks for it at once through EC.dataReady), so the sign-in page does not share the network with it.
let DATA_READY = null;
function startData() {
  if (DATA_READY) return DATA_READY;
  DATA_READY = load();
  DATA_READY.then(() => { applyLang(); updateSavedCount(); window.addEventListener("hashchange", route); route(); openSig = sigNow(); initChat(); initWelcome(); maybeWelcome(); })
    .catch((err) => { document.getElementById("app").innerHTML = `<div class="wrap page"><h1>${lang === "sr" ? "Datoteke sa podacima nisu mogle da se učitaju" : "Could not load the data files"}</h1><p>${esc(err.message)}</p></div>`; });
  return DATA_READY;
}
(function preOrg() {
  const h = decodeURIComponent(location.hash.slice(1));
  if (!(h === "org" || h.startsWith("org/") || h.startsWith("signin="))) return startData();
  orgEarly = h; lastRoute = "org";
  const later = () => requestAnimationFrame(() => setTimeout(startData, 0));
  const go = () => { if (decodeURIComponent(location.hash.slice(1)) === h) Promise.resolve(window.ECOrg.render(h)).finally(later); else startData(); };
  if (window.ECOrg) go(); else window.addEventListener("ecorg-ready", go, { once: true });
  setTimeout(startData, 5000); // in case the module never reports ready
})();
})();
