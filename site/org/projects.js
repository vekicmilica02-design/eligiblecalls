// Project Generator, "Develop my idea": a member submits the organisation's own project idea, the AI develops it into a
// structured concept (src/org/projects.js), members answer follow-up questions, edit, confirm assumptions, go back to
// earlier versions and see which open calls the project could go to.
//
// Matching uses the eligibility page's rule engine (rules.js assess) on the organisation profile with the project's text
// in place of the profile's free text: eligibility, role and restrictions come from the profile and the call data;
// thematic relevance comes from the project. The two are shown apart, and no call is called eligible here unless the
// rules say so; every call links to its report and its official page.
//
// The page code (app.js) passes its helpers in `D`, so this file draws with the same badges, scores and texts.

import { projectMatchInput } from "./schema.js";

const S = {
  en: {
    modeGen: "Generate project ideas", modeOwn: "Develop my idea",
    modeGenNote: "Ideas the AI writes from your profile for calls you choose.", modeOwnNote: "Your own project idea, developed into a structured concept and matched with open calls.",
    ownTitle: "Develop my idea", ownLede: "Describe a project your organisation wants to do. Every field is optional: write as much as you know. The AI turns it into a structured concept, asks about what is missing and shows which open calls it could go to. It never adds facts about your organisation: what it suggests is marked as a suggestion, and what it assumes is marked for you to confirm.",
    fTitle: "Project title", fDescription: "Short description", fProblem: "Problem it addresses", fTargetGroups: "Target groups", fOutcome: "Expected outcome", fExtra: "Other information (partners, place, timing, budget ideas)",
    fDocs: "Documents (optional: PDF, Word or text; up to 3)", docsNote: "The text is read in your browser; up to 6,000 characters of each document are kept with the project.",
    docRead: (n) => `Read: ${n}`, docFail: (n) => `Could not read ${n}.`,
    save: "Save", saveDevelop: "Save and develop with AI", aiUse: "Developing uses 1 of your daily AI actions.", empty: "Write at least one field.",
    myProjects: "Your projects", none: "No projects yet.", open: "Open", updated: (t) => `Updated ${t}`, openQ: (n) => `${n} open question${n === 1 ? "" : "s"}`, notDeveloped: "not developed yet",
    stage: { idea: "Idea", developing: "In development", ready: "Ready to apply", submitted: "Submitted", archived: "Archived" }, stageL: "Status",
    origin: { user: "Submitted by your organisation", generated: "Started from a generated idea" },
    back: "All projects", submission: "Your submission (kept as you wrote it)", submissionGen: "The generated idea this project started from (written by AI)", submissionNone: "Nothing was written.",
    flag: { past_date: "date already past: check it", unverified: "named institution not verified: check it" },
    develop: "Develop with AI", redevelop: "Develop again", developBusy: "The AI is developing the concept… about 20 seconds.", developed: (t) => `Developed ${t}`, cachedNote: "Nothing changed since the last development, so the stored result is shown.",
    legend: "Where each part comes from", src: { user: "Your input", profile: "From profile", ai: "AI suggestion", confirm: "To confirm" },
    srcHelp: { user: "written or confirmed by a member", profile: "taken from the saved organisation profile", ai: "suggested by AI: check before using it", confirm: "an assumption about your organisation: change it to make it your own statement" },
    confirmBtn: "This is correct", conceptT: "Project concept", noConcept: "Not developed yet. Press “Develop with AI”.",
    F: { title: "Title", problem: "Problem", objectives: "Objectives", targetGroups: "Target groups", solution: "Proposed solution", activities: "Main activities", results: "Expected results", indicators: "Indicators", impact: "Impact", partners: "Possible partners and roles", duration: "Suggested duration", budget: "Budget categories" },
    edit: "Edit", editSave: "Save changes", editCancel: "Cancel", listHint: "One item per line.", saved: "Saved.",
    qT: "Questions to complete the concept", qNone: "No open questions.", qAnswer: "Your answer", answerNow: "Answer now", qSave: "Save answers", qThen: "After answering, press “Develop again”: answers count as your own input.",
    matchT: "Calls this project could go to", matchLede: "Thematic relevance compares this project's text with each open call. Eligibility, role and restrictions come from your organisation profile and the call data, as on the eligibility page. Check every call on its official page before applying.",
    matchOk: "Relevant and open to your organisation (to verify where marked)", matchNo: "Relevant, but not open to your organisation", matchNone: "No open call is thematically close to this project yet. Add detail to the concept and develop it again.",
    thematic: "Thematic relevance", why: "Shared with the call text", eligibility: "Eligibility", restrictions: "To check", official: "Official page", report: "Full report", target: "Target call", setTarget: "Aim for this call", unsetTarget: "Remove target", noTarget: "No target call chosen.",
    revT: "Versions", revKind: { develop: "AI development", edit: "Edited", restore: "Restored", copied: "Copied from a generated idea" }, revView: "Show", revRestore: "Restore this version", revCurrent: "current",
    del: "Delete project", delQ: "Delete this project and all its versions?", toProject: "Develop in workspace", toProjectBusy: "Opening…",
    errors: { project_empty: "Write at least one field.", projects_limit: "Your organisation has used today's project developments. Try again tomorrow.", too_many_projects: "This organisation has reached 50 projects. Delete older ones first." },
    gen: "AI-generated", viewer: "You can read projects. Editors and owners create, develop and edit them.",
  },
  sr: {
    modeGen: "Generiši projektne ideje", modeOwn: "Razvij moju ideju",
    modeGenNote: "Ideje koje AI piše na osnovu profila za pozive koje izaberete.", modeOwnNote: "Vaša sopstvena projektna ideja, razrađena u strukturisan koncept i upoređena sa otvorenim pozivima.",
    ownTitle: "Razvij moju ideju", ownLede: "Opišite projekat koji vaša organizacija želi da sprovede. Nijedno polje nije obavezno: napišite onoliko koliko znate. AI ga pretvara u strukturisan koncept, pita za ono što nedostaje i pokazuje kojim otvorenim pozivima bi mogao da odgovara. Ne dodaje činjenice o vašoj organizaciji: ono što predlaže označeno je kao predlog, a ono što pretpostavlja označeno je da biste potvrdili.",
    fTitle: "Naziv projekta", fDescription: "Kratak opis", fProblem: "Problem koji rešava", fTargetGroups: "Ciljne grupe", fOutcome: "Očekivani ishod", fExtra: "Ostale informacije (partneri, mesto, vreme, ideje za budžet)",
    fDocs: "Dokumenti (nije obavezno: PDF, Word ili tekst; najviše 3)", docsNote: "Tekst se čita u vašem pregledaču; uz projekat se čuva najviše 6.000 znakova svakog dokumenta.",
    docRead: (n) => `Pročitano: ${n}`, docFail: (n) => `Nije moguće pročitati ${n}.`,
    save: "Sačuvaj", saveDevelop: "Sačuvaj i razradi uz AI", aiUse: "Razrada troši 1 od vaših dnevnih AI akcija.", empty: "Popunite bar jedno polje.",
    myProjects: "Vaši projekti", none: "Još nema projekata.", open: "Otvori", updated: (t) => `Izmenjeno ${t}`, openQ: (n) => `Otvorenih pitanja: ${n}`, notDeveloped: "još nije razrađen",
    stage: { idea: "Ideja", developing: "U razradi", ready: "Spreman za prijavu", submitted: "Podnet", archived: "Arhiviran" }, stageL: "Status",
    origin: { user: "Predložila vaša organizacija", generated: "Nastao od generisane ideje" },
    back: "Svi projekti", submission: "Vaš predlog (čuva se kako ste ga napisali)", submissionGen: "Generisana ideja od koje je projekat nastao (napisao AI)", submissionNone: "Ništa nije upisano.",
    flag: { past_date: "datum je već prošao: proverite ga", unverified: "imenovana institucija nije proverena: proverite je" },
    develop: "Razradi uz AI", redevelop: "Razradi ponovo", developBusy: "AI razrađuje koncept… oko 20 sekundi.", developed: (t) => `Razrađeno ${t}`, cachedNote: "Od poslednje razrade ništa se nije promenilo, pa je prikazan sačuvani rezultat.",
    legend: "Odakle potiče svaki deo", src: { user: "Vaš unos", profile: "Iz profila", ai: "Predlog AI", confirm: "Za potvrdu" },
    srcHelp: { user: "napisao ili potvrdio član organizacije", profile: "preuzeto iz sačuvanog profila organizacije", ai: "predlog AI: proverite pre upotrebe", confirm: "pretpostavka o vašoj organizaciji: izmenite je da bi postala vaša izjava" },
    confirmBtn: "Ovo je tačno", conceptT: "Koncept projekta", noConcept: "Još nije razrađen. Pritisnite „Razradi uz AI“.",
    F: { title: "Naziv", problem: "Problem", objectives: "Ciljevi", targetGroups: "Ciljne grupe", solution: "Predloženo rešenje", activities: "Glavne aktivnosti", results: "Očekivani rezultati", indicators: "Pokazatelji", impact: "Uticaj", partners: "Mogući partneri i uloge", duration: "Predloženo trajanje", budget: "Kategorije budžeta" },
    edit: "Izmeni", editSave: "Sačuvaj izmene", editCancel: "Otkaži", listHint: "Svaka stavka u novom redu.", saved: "Sačuvano.",
    qT: "Pitanja za dopunu koncepta", qNone: "Nema otvorenih pitanja.", qAnswer: "Vaš odgovor", answerNow: "Odgovorite", qSave: "Sačuvaj odgovore", qThen: "Kada odgovorite, pritisnite „Razradi ponovo“: odgovori se računaju kao vaš unos.",
    matchT: "Pozivi kojima projekat može da odgovara", matchLede: "Tematska relevantnost poredi tekst ovog projekta sa svakim otvorenim pozivom. Podobnost, uloga i ograničenja potiču iz profila organizacije i podataka o pozivu, kao na stranici provere podobnosti. Proverite svaki poziv na zvaničnoj stranici pre prijave.",
    matchOk: "Relevantni i otvoreni za vašu organizaciju (za proveru gde je označeno)", matchNo: "Relevantni, ali nisu otvoreni za vašu organizaciju", matchNone: "Nijedan otvoren poziv još nije tematski blizak ovom projektu. Dopunite koncept i razradite ga ponovo.",
    thematic: "Tematska relevantnost", why: "Zajedničko sa tekstom poziva", eligibility: "Podobnost", restrictions: "Za proveru", official: "Zvanična stranica", report: "Ceo izveštaj", target: "Ciljni poziv", setTarget: "Ciljaj ovaj poziv", unsetTarget: "Ukloni cilj", noTarget: "Ciljni poziv nije izabran.",
    revT: "Verzije", revKind: { develop: "Razrada uz AI", edit: "Izmenjeno", restore: "Vraćeno", copied: "Preuzeto iz generisane ideje" }, revView: "Prikaži", revRestore: "Vrati ovu verziju", revCurrent: "trenutna",
    del: "Obriši projekat", delQ: "Obrisati ovaj projekat i sve njegove verzije?", toProject: "Razradi u radnom prostoru", toProjectBusy: "Otvaram…",
    errors: { project_empty: "Popunite bar jedno polje.", projects_limit: "Vaša organizacija je danas iskoristila dozvoljeni broj razrada projekata. Pokušajte sutra.", too_many_projects: "Organizacija ima 50 projekata. Prvo obrišite starije." },
    gen: "Napisao AI", viewer: "Možete da čitate projekte. Urednici i vlasnici ih prave, razrađuju i menjaju.",
  },
};
const INPUT = ["title", "description", "problem", "targetGroups", "outcome", "extra"];
const INPUT_MAX = { title: 200, description: 4000, problem: 2000, targetGroups: 1000, outcome: 2000, extra: 4000 };
const FIELDS = ["title", "problem", "objectives", "targetGroups", "solution", "activities", "results", "indicators", "impact", "partners", "duration", "budget"];
const LISTS = new Set(["objectives", "targetGroups", "activities", "results", "indicators", "partners", "budget"]);
const THEME_MIN = 0.3, SHOW_OK = 8, SHOW_NO = 4;

export function makeProjects(D) {
  const { api, esc, L, ST, EC, assess, opState, errText, statusBadge, scoreNum, scoreMeter, roleLine, codeText, fmtTime, canEdit, refresh, go, readDocument, trs, matchProfile, assessOpts, activeCalls, bgStart, bgEnd, bgBusy, ownOrgName } = D;
  const P = (k, ...a) => { const g = (o) => k.split(".").reduce((x, y) => (x ? x[y] : undefined), o); const v = g(S[L()]) ?? g(S.en); return typeof v === "function" ? v(...a) : v ?? k; };
  const err = (e) => (S[L()].errors[e && e.message] || errText(e));
  const cap = (k) => "f" + k[0].toUpperCase() + k.slice(1);
  const chip = (src) => `<span class="src-chip src-${esc(src)}" title="${esc(P("srcHelp." + src))}">${esc(P("src." + src))}</span>`;
  const base = () => `#org/${ST.org.id}/ideas`;

  const modeTabs = (mode) => `<nav class="pg-modes" aria-label="${esc(P("modeOwn"))}">
      <a href="${base()}"${mode === "gen" ? ' aria-current="page"' : ""}><b>${esc(P("modeGen"))}</b><span class="fine">${esc(P("modeGenNote"))}</span></a>
      <a href="${base()}/mine"${mode === "own" ? ' aria-current="page"' : ""}><b>${esc(P("modeOwn"))}</b><span class="fine">${esc(P("modeOwnNote"))}</span></a></nav>`;

  // Developing a project as a task that keeps running while the member is on other pages (org/app.js bgStart).
  const devTask = (pid, name, msgId) => {
    const orgId = ST.org.id, page = `#org/${orgId}/ideas/p/${pid}`;
    return bgStart("dev:" + pid, { orgId, orgName: ownOrgName(), name: name || P("modeOwn"), href: page,
      find: () => (location.hash === page ? document.getElementById("pgDevMsg") : msgId ? document.getElementById(msgId) : null),
      hold: () => [document.getElementById("pgDev")] });
  };

  // ---------- list and submission form ----------
  async function listHTML() {
    let projects = []; try { projects = (await api("GET", `/orgs/${ST.org.id}/projects`)).projects; } catch { /* shown empty */ }
    ST.projects = projects;
    const form = canEdit() ? `<section class="oi-card"><h2>${esc(P("ownTitle"))}</h2><form id="pgForm" class="pg-form" novalidate>
        ${INPUT.map((k) => `<div class="fld"><label for="pg-${k}">${esc(P(cap(k)))}</label>${k === "title" ? `<input type="text" id="pg-${k}" maxlength="${INPUT_MAX[k]}">` : `<textarea id="pg-${k}" rows="${k === "description" ? 4 : 2}" maxlength="${INPUT_MAX[k]}"></textarea>`}</div>`).join("")}
        <div class="fld"><label for="pg-docs">${esc(P("fDocs"))}</label><input type="file" id="pg-docs" multiple accept=".pdf,.docx,.txt,.md,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain"><span class="fine">${esc(P("docsNote"))}</span><div id="pgDocsMsg" class="fine" role="status"></div></div>
        <div class="oi-row"><button type="submit" class="btn cta" data-dev="1">${esc(P("saveDevelop"))}</button><button type="submit" class="btn quiet" data-dev="0">${esc(P("save"))}</button><span class="fine">${esc(P("aiUse"))}</span></div>
        <div id="pgFormMsg" role="status"></div></form></section>` : `<p class="note">${esc(P("viewer"))}</p>`;
    const card = (x) => `<article class="oi-card pg-item"><div class="oi-row"><span class="st pg-st-${esc(x.stage)}">${esc(P("stage." + x.stage))}</span>${x.origin === "generated" ? `<span class="ai-tag">AI</span>` : ""}<span class="fine">${esc(P("updated", fmtTime(x.updatedAt)))}</span></div>
        <h3><a href="${base()}/p/${esc(x.id)}">${esc(x.title || "…")}</a></h3>
        <p class="fine">${x.developed ? "" : esc(P("notDeveloped")) + " · "}${x.openQuestions ? `<a href="${base()}/p/${esc(x.id)}/q">${esc(P("openQ", x.openQuestions))} →</a> · ` : ""}${x.target ? esc(P("target")) + ": " + esc(callName(x.target)) : esc(P("noTarget"))}</p></article>`;
    return `${form}<h2 class="idea-h">${esc(P("myProjects"))} (${projects.length})</h2>${projects.length ? `<div class="match-list">${projects.map(card).join("")}</div>` : `<p class="fine">${esc(P("none"))}</p>`}`;
  }
  const callName = (id) => { const c = (EC.CALLS || []).find((x) => x.id === id); return c ? c.title : id; };

  function bindList() {
    const f = document.getElementById("pgForm");
    if (!f) return;
    const docs = [];
    const fileIn = document.getElementById("pg-docs"), dm = document.getElementById("pgDocsMsg");
    fileIn.addEventListener("change", async () => {
      docs.length = 0; dm.textContent = "";
      for (const file of [...fileIn.files].slice(0, 3)) {
        try { const r = await readDocument(file, () => {}); if (r.text.trim()) { docs.push({ name: file.name, text: r.text.slice(0, 6000) }); dm.textContent = P("docRead", docs.map((d) => d.name).join(", ")); } else dm.textContent = P("docFail", file.name); }
        catch { dm.textContent = P("docFail", file.name); }
      }
    });
    let dev = true;
    f.querySelectorAll("button[type=submit]").forEach((b) => b.addEventListener("click", () => { dev = b.dataset.dev === "1"; }));
    f.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const m = document.getElementById("pgFormMsg"), input = {};
      for (const k of INPUT) { const v = document.getElementById("pg-" + k).value.trim(); if (v) input[k] = v; }
      if (docs.length) input.docs = docs.slice();
      if (!Object.keys(input).length) { m.className = "note warn"; m.textContent = P("empty"); return; }
      f.querySelectorAll("button").forEach((b) => { b.disabled = true; });
      try {
        const orgId = ST.org.id, r = await api("POST", `/orgs/${orgId}/projects`, { input, lang: L() });
        if (dev) {
          const task = devTask(r.project.id, input.title, "pgFormMsg");
          opState(task, "generating", P("developBusy"));
          try { await api("POST", `/orgs/${orgId}/projects/${r.project.id}/develop`, { lang: L() }); opState(task, "completed", ""); }
          catch (e) { ST.pgNote = { warn: true, text: err(e) }; opState(task, "failed", err(e)); }
          // the member who moved on is not pulled back: the box on their page links to the project
          const stayed = m.isConnected && location.hash === `#org/${orgId}/ideas/mine`;
          bgEnd(task);
          if (stayed) go(`org/${orgId}/ideas/p/${r.project.id}`);
          return;
        }
        go(`org/${orgId}/ideas/p/${r.project.id}`);
      } catch (e) { m.className = "note err"; m.textContent = err(e); f.querySelectorAll("button").forEach((b) => { b.disabled = false; }); }
    });
  }

  // ---------- matching ----------
  const projectText = (x) => {
    const f = x.fields || {}, parts = [];
    for (const k of ["title", "problem", "objectives", "targetGroups", "solution", "activities", "results", "impact"]) {
      const v = f[k]; if (!v) continue;
      for (const it of Array.isArray(v) ? v : [v]) parts.push(it.t);
    }
    if (!parts.length) for (const k of INPUT) if (x.input[k]) parts.push(x.input[k]);
    return parts.join(". ");
  };
  function matches(x) {
    const text = projectText(x);
    if (!text) return { ok: [], no: [] };
    // Organisation facts (trusted values only) plus this project's text as the theme (site/org/schema.js
    // projectMatchInput). The project text is input for this match, not a profile value.
    const prof = projectMatchInput(matchProfile(), text);
    const opts = assessOpts();
    const all = activeCalls().map((c) => ({ c, r: assess(prof, c, opts) })).map((y) => ({ ...y, th: y.r.dims.objectives.text ?? y.r.dims.objectives.s, words: y.r.dims.objectives.words || [] }))
      // At least two shared distinctive words: one common word alone is not a thematic match.
      .filter((y) => y.th >= THEME_MIN && y.words.length >= 2).sort((a, b) => b.th - a.th);
    return { ok: all.filter((y) => y.r.status !== "ineligible").slice(0, SHOW_OK), no: all.filter((y) => y.r.status === "ineligible").slice(0, SHOW_NO) };
  }
  const matchItem = (x, y) => {
    const c = y.c, r = y.r, dl = EC.nextDl(c), th = Math.round(100 * y.th);
    const open = r.checks.filter((k) => k.result !== "pass");
    const isTarget = x.target === c.id;
    return `<article class="oi-card pg-call${isTarget ? " pg-target" : ""}">
      <h3><a href="#org/${ST.org.id}/match/${encodeURIComponent(c.key)}">${trs(c.title)}</a></h3>
      <div class="oi-row"><span>${esc((EC.P[c.programme] || {}).short || c.programme)}</span>${dl ? `<span>${esc(EC.fmtDate(dl))} · <span data-dl="${esc(dl)}">${esc(EC.leftText(dl))}</span></span>` : ""}${c.url ? `<a class="fine" href="${esc(c.url)}" target="_blank" rel="noopener">${esc(P("official"))} ↗</a>` : ""}</div>
      <div class="pg-scores"><div><span class="fine">${esc(P("thematic"))}</span><div class="oi-row">${scoreNum(th, r.status)}</div>${scoreMeter(th, r.status)}${y.words.length ? `<span class="fine">${esc(P("why"))}: ${esc(y.words.slice(0, 6).join(", "))}</span>` : ""}</div>
        <div><span class="fine">${esc(P("eligibility"))}</span><div class="oi-row">${statusBadge(r.status, r.checks)}</div>${roleLine(r.role)}</div></div>
      ${open.length ? `<details class="pg-checks"><summary>${esc(P("restrictions"))} (${open.length})</summary><ul>${open.slice(0, 8).map((k) => `<li>${esc(codeText(k))}</li>`).join("")}</ul></details>` : ""}
      ${canEdit() ? `<div class="oi-row"><button type="button" class="btn ${isTarget ? "ghost" : "quiet"}" data-target="${isTarget ? "" : esc(c.id)}">${esc(P(isTarget ? "unsetTarget" : "setTarget"))}</button><a class="fine" href="#org/${ST.org.id}/match/${encodeURIComponent(c.key)}">${esc(P("report"))} →</a></div>` : ""}
    </article>`;
  };

  // ---------- workspace ----------
  const valueHTML = (k, v) => {
    if (!v) return `<p class="fine">–</p>`;
    // Remediation 12 (A-05): an assumption is not confirmed with a button; the member edits it to make it their own text.
    const conf = () => "";
    // Checks made by the server (src/org/projects.js checkFields): a date already past, an institution nobody named.
    const flags = (it) => (it.flags || []).filter((f) => f === "past_date" || f === "unverified").map((f) => ` <span class="pg-flag">${esc(P("flag." + f))}</span>`).join("");
    if (Array.isArray(v)) return `<ul class="pg-list">${v.map((it, j) => `<li>${chip(it.src)} ${esc(it.t)}${flags(it)}${conf(it, j)}</li>`).join("")}</ul>`;
    return `<p>${chip(v.src)} ${esc(v.t)}${flags(v)}${conf(v, null)}</p>`;
  };
  async function workspaceHTML(pid) {
    const x = (await api("GET", `/orgs/${ST.org.id}/projects/${pid}`)).project;
    ST.project = x;
    const f = x.fields, can = canEdit();
    const sub = INPUT.filter((k) => x.input[k]).map((k) => `<div><h4>${esc(P(cap(k)))}</h4><p>${esc(x.input[k])}</p></div>`).join("")
      + (x.input.docs || []).map((d) => `<div><h4>${esc(d.name)}</h4><p class="fine">${esc(d.text.slice(0, 400))}${d.text.length > 400 ? "…" : ""}</p></div>`).join("");
    const qs = x.questions || [];
    const m = matches(x);
    const revs = (x.revisions || []).slice().reverse();
    const last = revs[0];
    const note = ST.pgNote; ST.pgNote = null;
    return `<p class="fine"><a href="${base()}/mine">← ${esc(P("back"))}</a></p>
      <h1>${esc((f && f.title && f.title.t) || x.input.title || "…")}</h1>
      <div class="oi-row">${can ? `<label class="fine" for="pgStage">${esc(P("stageL"))}</label><select id="pgStage">${["idea", "developing", "ready", "submitted", "archived"].map((s) => `<option value="${s}"${s === x.stage ? " selected" : ""}>${esc(P("stage." + s))}</option>`).join("")}</select>` : `<span class="st">${esc(P("stage." + x.stage))}</span>`}
        <span class="fine">${esc(P("origin." + x.origin))}</span>${x.developedAt ? `<span class="fine">· ${esc(P("developed", fmtTime(x.developedAt)))}</span>` : ""}</div>
      ${note ? `<p class="note ${note.warn ? "warn" : "ok"}">${esc(note.text)}</p>` : ""}
      ${can && qs.some((q) => !q.answer) ? `<p class="note warn">${esc(P("openQ", qs.filter((q) => !q.answer).length))} <button type="button" class="btn cta alt" id="pgToQ">${esc(P("answerNow"))}</button></p>` : ""}
      <p class="fine">${esc(P("target"))}: ${x.target ? `<b>${trs(callName(x.target))}</b>` : esc(P("noTarget"))}</p>
      <details class="oi-card pg-sub"><summary>${esc(P(x.origin === "generated" ? "submissionGen" : "submission"))}</summary>${sub || `<p class="fine">${esc(P("submissionNone"))}</p>`}</details>
      ${can ? `<div class="oi-row"><button type="button" class="btn cta" id="pgDev">${esc(P(f ? "redevelop" : "develop"))}</button><span class="fine">${esc(P("aiUse"))}</span></div><div id="pgDevMsg" role="status"></div>` : ""}
      <section class="oi-card"><h2>${esc(P("conceptT"))}</h2>
        <p class="fine pg-legend">${esc(P("legend"))}: ${["user", "profile", "ai", "confirm"].map((s) => `${chip(s)} <span>${esc(P("srcHelp." + s))}</span>`).join(" · ")}</p>
        ${f ? `<div id="pgView">${FIELDS.map((k) => `<div class="pg-field"><h4>${esc(P("F." + k))}</h4>${valueHTML(k, f[k])}</div>`).join("")}</div>
          ${can ? `<div class="oi-row"><button type="button" class="btn quiet" id="pgEdit">${esc(P("edit"))}</button><span id="pgEditMsg" class="fine" role="status"></span></div>
          <form id="pgEditForm" hidden><p class="fine">${esc(P("listHint"))}</p>${FIELDS.map((k) => { const v = f[k]; const val = Array.isArray(v) ? v.map((i) => i.t).join("\n") : v ? v.t : "";
            return `<div class="fld"><label for="pge-${k}">${esc(P("F." + k))}</label>${k === "title" || k === "duration" ? `<input type="text" id="pge-${k}" value="${esc(val)}">` : `<textarea id="pge-${k}" rows="${LISTS.has(k) ? 4 : 3}">${esc(val)}</textarea>`}</div>`; }).join("")}
            <div class="oi-row"><button type="submit" class="btn">${esc(P("editSave"))}</button><button type="button" class="btn ghost" id="pgEditCancel">${esc(P("editCancel"))}</button></div></form>` : ""}`
          : `<p class="fine">${esc(P("noConcept"))}</p>`}
      </section>
      <section class="oi-card"><h2>${esc(P("qT"))}</h2>
        ${qs.length ? `<form id="pgQ">${qs.map((q, i) => `<div class="fld"><label for="pgq-${i}">${esc(q.q)}</label>${can ? `<textarea id="pgq-${i}" rows="2" maxlength="1500" placeholder="${esc(P("qAnswer"))}">${esc(q.answer || "")}</textarea>` : `<p>${esc(q.answer || "–")}</p>`}</div>`).join("")}
          ${can ? `<div class="oi-row"><button type="submit" class="btn quiet">${esc(P("qSave"))}</button><span class="fine">${esc(P("qThen"))}</span><span id="pgQMsg" class="fine" role="status"></span></div>` : ""}</form>`
          : `<p class="fine">${esc(P("qNone"))}</p>`}
      </section>
      <section class="oi-card"><h2>${esc(P("matchT"))}</h2><p class="fine">${esc(P("matchLede"))}</p>
        ${m.ok.length || m.no.length ? `${m.ok.length ? `<h3>${esc(P("matchOk"))}</h3><div class="match-list">${m.ok.map((y) => matchItem(x, y)).join("")}</div>` : ""}
          ${m.no.length ? `<h3>${esc(P("matchNo"))}</h3><div class="match-list">${m.no.map((y) => matchItem(x, y)).join("")}</div>` : ""}` : `<p class="fine">${esc(P("matchNone"))}</p>`}
      </section>
      ${revs.length ? `<section class="oi-card"><h2>${esc(P("revT"))}</h2><ul class="pg-revs">${revs.map((r) => `<li><span>${r.n}. ${esc(P("revKind." + r.kind))} · ${esc(fmtTime(r.at))}</span>${r === last ? ` <span class="fine">(${esc(P("revCurrent"))})</span>` : ` <button type="button" class="linkbtn" data-rev="${r.n}">${esc(P("revView"))}</button>${can ? ` <button type="button" class="linkbtn" data-restore="${r.n}">${esc(P("revRestore"))}</button>` : ""}`}<div class="pg-rev" data-revbox="${r.n}"></div></li>`).join("")}</ul></section>` : ""}
      ${can ? `<p><button type="button" class="linkbtn" id="pgDel">${esc(P("del"))}</button></p>` : ""}`;
  }

  // The first question still without an answer, with the cursor in its field.
  function toQuestion() {
    const f = document.getElementById("pgQ"); if (!f) return;
    const all = [...f.querySelectorAll("textarea")], el = all.find((t) => !t.value.trim()) || all[0];
    if (el) { el.scrollIntoView({ block: "center" }); el.focus({ preventScroll: true }); }
  }
  function bindWorkspace(pid, ask) {
    const x = ST.project, url = `/orgs/${ST.org.id}/projects/${pid}`;
    if (!x || x.id !== pid) return;
    const patch = async (body, msgEl) => {
      try { ST.project = (await api("PATCH", url, body)).project; refresh(); }
      catch (e) { if (msgEl) { msgEl.textContent = err(e); msgEl.className = "fine bad"; } }
    };
    const jump = document.getElementById("pgToQ"); if (jump) jump.addEventListener("click", toQuestion);
    if (ask && !ST.quiet) { toQuestion(); try { history.replaceState(null, "", `${base()}/p/${pid}`); } catch { /* the address keeps the step */ } }
    const st = document.getElementById("pgStage"); if (st) st.addEventListener("change", () => patch({ stage: st.value }));
    const dev = document.getElementById("pgDev");
    if (dev) dev.addEventListener("click", async () => {
      if (bgBusy("dev:" + pid)) return;
      const m = document.getElementById("pgDevMsg"), task = devTask(pid, (x.fields && x.fields.title && x.fields.title.t) || x.input.title); dev.disabled = true; opState(task, "generating", P("developBusy"));
      // Remediation 12 (review F-13): one key per development until a definite answer (a retry reuses it).
      const sig = url + "|" + L();
      if (!ST.devKey || ST.devKey.sig !== sig) ST.devKey = { sig, key: "dev" + Math.random().toString(36).slice(2, 14) };
      try { const r = await api("POST", url + "/develop", { lang: L(), requestKey: ST.devKey.key }).catch((e) => { if (e.status && e.status < 500) ST.devKey = null; throw e; }); ST.devKey = null; ST.project = r.project; if (r.cached) ST.pgNote = { text: P("cachedNote") }; opState(task, "completed", ""); const here = !!task.find(); bgEnd(task); if (here) refresh(); }
      catch (e) { opState(task, "failed", err(e)); bgEnd(task); if (m.isConnected) opState(m, "failed", err(e)); dev.disabled = false; }
    });
    const ed = document.getElementById("pgEdit"), form = document.getElementById("pgEditForm");
    if (ed && form) {
      ed.addEventListener("click", () => { form.hidden = false; document.getElementById("pgView").hidden = true; ed.hidden = true; });
      document.getElementById("pgEditCancel").addEventListener("click", () => { form.hidden = true; document.getElementById("pgView").hidden = false; ed.hidden = false; });
      form.addEventListener("submit", (ev) => {
        ev.preventDefault();
        const fields = {};
        // Remediation 12 (IA-02): an unchanged line is sent with its item id; a changed or new line is the member's text.
        const cur = (ST.project && ST.project.fields) || {};
        for (const k of FIELDS) {
          const v = document.getElementById("pge-" + k).value;
          if (!LISTS.has(k)) { fields[k] = v.trim(); continue; }
          const old = Array.isArray(cur[k]) ? cur[k] : [];
          fields[k] = v.split("\n").map((s) => s.trim()).filter(Boolean).map((t, i) => (old[i] && old[i].id && old[i].t === t ? { id: old[i].id, t } : t));
        }
        patch({ fields }, document.getElementById("pgEditMsg"));
      });
    }

    const q = document.getElementById("pgQ");
    if (q) q.addEventListener("submit", (ev) => {
      ev.preventDefault();
      const answers = {}; (x.questions || []).forEach((_, i) => { const el = document.getElementById("pgq-" + i); if (el) answers[i] = el.value.trim(); });
      patch({ answers }, document.getElementById("pgQMsg"));
    });
    document.querySelectorAll("[data-target]").forEach((b) => b.addEventListener("click", () => { b.disabled = true; patch({ target: b.dataset.target || null }); }));
    document.querySelectorAll("[data-rev]").forEach((b) => b.addEventListener("click", async () => {
      const box = document.querySelector(`[data-revbox="${b.dataset.rev}"]`);
      if (box.innerHTML) { box.innerHTML = ""; return; }
      try { const r = (await api("GET", `${url}/revisions/${b.dataset.rev}`)).revision; box.innerHTML = FIELDS.filter((k) => r.fields[k]).map((k) => `<div class="pg-field"><h4>${esc(P("F." + k))}</h4>${valueHTML(k, r.fields[k]).replace(/<button[^>]*data-confirm[^>]*>[^<]*<\/button>/g, "")}</div>`).join(""); }
      catch (e) { box.textContent = err(e); }
    }));
    document.querySelectorAll("[data-restore]").forEach((b) => b.addEventListener("click", () => { b.disabled = true; patch({ restore: +b.dataset.restore }); }));
    const del = document.getElementById("pgDel");
    if (del) del.addEventListener("click", async () => {
      if (!window.confirm(P("delQ"))) return;
      try { await api("DELETE", url); go(`org/${ST.org.id}/ideas/mine`); } catch (e) { del.textContent = err(e); }
    });
  }

  // A generated idea opened as a project in the workspace (the idea itself stays as it is).
  function bindFromIdea() {
    document.querySelectorAll('[data-act="toproject"]').forEach((b) => b.addEventListener("click", async () => {
      const card = b.closest("[data-idea]"); b.disabled = true; b.textContent = P("toProjectBusy");
      try { const r = await api("POST", `/orgs/${ST.org.id}/projects`, { from: card.dataset.idea, lang: L() }); go(`org/${ST.org.id}/ideas/p/${r.project.id}`); }
      catch (e) { b.disabled = false; b.textContent = err(e); }
    }));
  }
  const fromIdeaButton = () => (canEdit() ? `<button type="button" class="btn ghost" data-act="toproject">${esc(P("toProject"))}</button>` : "");

  return { modeTabs, listHTML, bindList, workspaceHTML, bindWorkspace, bindFromIdea, fromIdeaButton, P };
}
