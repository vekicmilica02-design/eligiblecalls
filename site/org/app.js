// Organization Intelligence: the organisation dashboard of Eligible Calls.
// Uses the page's loaded data through window.EC (index.html) and the API under /api/.
import { trustOfRecord, FIELDS, FIELD, ORG_TYPES, TARGET_GROUPS, SCOPES, EXPERIENCE, completeness, metaStatus, untrustedFields, trustedProfile, statusOf, legacyReview, legacyReviewFields, checkState, currentChecks, splitNames, otherNameOk, CORE_FIELDS } from "./schema.js";
import { assessAll, assess, buildDF, band, scoreTier, STATUS_ORDER, DEFAULT_WEIGHTS, HIGH, isHigh, mandatorySummary, setGlossary, glossaryVersion, reconcileAiCountry, isUnconfirmed, listEntry, isEU } from "./rules.js";
import { TEXT_FIELDS, textHash, estTokens, nonStandardSerbian, serbianLexFix } from "./lang.js";
import { rubricFor, rubricStatus, erasmusYear } from "./rubric.js";
import { ASSIST_FIELDS, assistFields, pickPassages } from "./assist.js";
import { templateFor, tplOf, unitsOf, checkDraft, documentModel, factsText, ERASMUS_FIELDS, suggestFacts, factWarnings, draftHash, tbcCount, tbcPlaces, fillPlace, tbcSplit, TBC_SRC, tidyText, blocksOf, cleanTitle, toLatin, placePartner } from "./templates.js";
import { makeProjects } from "./projects.js";
import { CLIENT_VERSION, GATE_POLICY_PAGE } from "./version.js";
import { appPdfDoc, textParts, ganttCols, NO_LIGATURES } from "./apppdf.js";
import { validatePlan, checkSections, traceMatrix, findingText, catLabel, findingCounts, sortFindings, PV, FIXABLE } from "./plancheck.js";
import { valueHash } from "./canon.js";
import { reviewModel, sourcesToDecide, interviewPlan, websiteFromEmail, ot, sameValue as obSame, suggestBasics, groupSources, oneLanguage } from "./onboard.js";
import { REGION } from "./geo.js";
import { ideaIn as ideaInRaw, evalIn as evalInRaw, ideaTexts, evalTexts, applyIdeaTexts, applyEvalTexts } from "./content.js";

const EC = window.EC;
const esc = EC.esc;
const L = () => (EC.lang === "sr" ? "sr" : "en");
const nm = (o) => (o ? o[L()] || o.en : "");
// A text from a source (call title, official criteria text) that the page translates when it is not in the page
// language (index.html trScan, POST /api/translate-text).
const trs = (s) => (EC.trs ? EC.trs(s ?? "") : esc(s ?? ""));

/* ---------- text ---------- */
const S = {
  en: {
    title: "Organization Intelligence", orgSwitch: "Organisation", lede: "A profile of your organisation, checked against every open call on Eligible Calls.",
    signinTitle: "Sign in to Organization Intelligence", signinLede: "Create a profile of your organisation, check its eligibility for the open calls and keep the results. Sign in with your Google account: Eligible Calls receives only your e-mail address from Google, never your password.",
    google: "Sign in with Google", acceptFirst: "Tick the privacy box first.", orEmail: "Or receive a sign-in link by e-mail",
    inviteNote: "They get access when they sign in with Google using this address.",
    email: "E-mail address", sendLink: "Send sign-in link", accept: (url) => `I agree that Eligible Calls stores my e-mail address and my organisation's profile to provide this service, as described in the <a href="${url}">privacy notice</a>.`,
    news: "Send me occasional news about new funding calls (optional; you can stop it any time).",
    linkSent: "Check your inbox: the link works once and expires in 20 minutes.", devLink: "Local development: e-mail is not sent. Use this link:",
    continueTitle: "Finish signing in", continueBtn: "Continue", linkInvalid: "This link is not valid any more (it was used, or it expired). Ask for a new one.",
    createTitle: "Create your organisation", createLede: "Start with the name. You can fill in the profile by hand, from documents, or from your website.", orgName: "Organisation name", create: "Create",
    nav: { overview: "Overview", setup: "Quick setup", profile: "Organisation profile", documents: "Documents and sources", matching: "Eligibility matching", ideas: "Project Generator", evaluation: "Evaluation guidelines", reports: "Saved reports", settings: "Settings" },
    soon: "next phase", newOrg: "+ New organisation", signOut: "Sign out",
    appQuote: "Call text", appSourceList: "Source: the funder's own list of applicant types.", complete: "Profile completeness", analysed: "Open calls analysed", high: "Highly compatible (70%+)", eligibleN: "Eligible on available information",
    missingTitle: "Missing information", missingNone: "Every field that counts for matching is filled in.", strengthsTitle: "Strengths seen in the profile",
    upcoming: "Upcoming deadlines of compatible calls", none: "None yet.", lastUpdate: (d, v) => `Profile version ${v}, saved ${d}.`, recentRuns: "Recent extractions",
    fillProfile: "Fill in the profile", openMatching: "See all matches",
    save: "Save profile", saved: (v) => `Saved as version ${v}.`, unsaved: "Unsaved changes", conflict: "Someone else saved the profile in the meantime. Reload to see their version; your changes are kept in this form.", reload: "Reload", savedMerged: "Values saved meanwhile (from a document, a website or another member) were kept; your changes were added on top.", conflictBusy: "The profile is being changed right now (a document or website is still being read). Wait a moment and save again; your changes are kept in this form.", conflictTitle: "Changed by someone else while you were editing", conflictLede: "After you opened this page, another member, a document or a website saved these fields, and you changed them too. Nothing has been saved yet. Choose which value to keep for each field.", conflictTheirs: (v, t) => `Saved meanwhile (version ${v}, ${t})`, conflictMine: "Your value in this form", keepTheirs: "Keep the saved value", keepMine: "Use my value", conflictSave: "Save with these choices", conflictWait: "Not saved: choose a value for each field in the box below.", savedKept: (l) => `Kept from the newer version: ${l}.`, emptyValue: "(empty)",
    invalid: "Some fields are not valid; they are marked below.", viewerNote: "You can view this organisation. Only editors and owners can change it.",
    sections: { identity: "Identity", about: "Mission and activities", experience: "Experience", capacity: "Capacity and resources", partners: "Partnerships" },
    prov: { manual: "entered by hand", document: "from document", web: "from website", assistant: "written by the assistant" }, unverified: "auto-filled: please check", verifiedBy: "approved",
    yes: "Yes", no: "No", unknown: "Not stated",
    docsTitle: "Documents and sources", docsLede: "Upload a statute, registration certificate, annual report or project document (also scanned, in Cyrillic or Latin script), or name your website. The text is read in your browser, with OCR for scans, and sent once to the AI model; the file itself is not stored. Values found with clear evidence fill empty profile fields only when the source is about your organisation: the same registration number, the same registered name and seat, or your confirmation. They are marked with their source and count in matching after you confirm them. Values that differ from the profile are shown for you to decide.",
    upload: "Choose a document or scan", reading: "Reading the document…", sending: (i, n) => `Analysing part ${i} of ${n}…`, jobOpen: "Review the values found", jobDocs: "Documents and sources", jobClose: "Close", bgOpen: "Open the result", bgView: "Go to the page", namesErr: "Separate names with semicolons. Each name needs two words or more, or an abbreviation of 3 to 8 capital letters (for example NSHC). At most 4 names.", namesHint: "For example the name in English, a translation or an abbreviation, separated by semicolons", jobBusy: "A document is still being read. Wait until it is finished, then upload the next one.", aiWait: (i, n, s) => `Part ${i} of ${n}: the AI service's per-minute limit is reached, trying again in ${s} s…`, scanned: "No text could be read from this file. Type the facts in the profile, or try another copy of the document.",
    tooLong: (n, max) => `The document is long: only the first ${max} parts (${n} characters) are analysed.`,
    aiLeft: (l, n, t) => `AI actions left today: ${l} of ${n} (renewed at ${t})`, partCached: (i, n) => `Part ${i} of ${n} was read before: no AI action used.`,
    docNeeds: (n, l) => `This document has ${n} parts and needs up to ${n} AI actions; you have ${l} left today. Parts read before need none.`,
    docCached: (c, n) => `${c} of ${n} parts came from an earlier reading of the same text (no AI actions used).`,
    docResume: "The parts read so far are kept: upload the same file again after the renewal and they will not use AI actions.",
    webTitle: "Read from your website", webLede: "We read the page you name and up to two linked pages about the organisation (\"About us\", \"Mission\", \"Projects\"), on the same site, respecting robots.txt. Only facts that are quoted from those pages are proposed.", url: "Website or page address", readSite: "Read website",
    review: "Review proposed fields", reviewLede: "Each value comes with the sentence it was taken from. Values that are not clearly supported by their quote, or that the profile already has, start unticked; check them yourself. Lists are added to what the profile already has.",
    field: "Field", proposed: "Proposed value", current: "Current value", evidence: "Source quote", conf: "Confidence", found: "Quote found in source", notFound: "Quote NOT found in source", valueNotInQuote: "Quote found, but the value is not written in it", weakQuote: "Quote found, but it does not clearly state this value", adds: (v) => `Adds: ${v}`, alreadyHas: "Already in the profile", same: "Same as the profile",
    apply: "Apply selected to profile", discard: "Discard", applied: (n) => `${n} field(s) added to the profile.`, runs: "Earlier extractions", status: { review: "to review", applied: "applied", discarded: "discarded" }, del: "Delete", open: "Open",
    confL: { high: "high", medium: "medium", low: "low" }, dropped: (n) => `${n} proposed value(s) were removed because they were invalid or contained personal data.`, noQuote: (n) => `${n} value(s) without a quote from the source were left out.`,
    matchTitle: "Eligibility matching", matchLede: (n, d) => `${n} open and upcoming calls checked against your organisation profile, with call data of ${d}.`,
    mxStatusT: "Mandatory eligibility", mxStatus: "Can you apply? Country, type of organisation, consortium and the conditions read from each call's official documents. One unmet condition makes a call not eligible, whatever its percentage; a condition that could not be verified is shown as to verify.",
    mxScoreT: "Strategic compatibility", mxScore: "How well the call fits your mission, experience, target groups and capacity. It helps you choose between calls you can apply to; it never overrides the status.",
    legendL: { low: "Low", medium: "Medium", high: "High" }, filtersT: "Filter and sort", resetF: "Reset filters", compatK: "Compatibility", mreq: (p, v, f) => `${p} met · ${v} to verify · ${f} not met`,
    scoreLegend: "Fit with your work: red 0–49%, yellow 50–69%, green 70–100%.", tierL: { high: "70–100%", medium: "50–69%", low: "0–49%" },
    notice: "Both results come from rules applied to your profile and the call data. They are not a legal decision and not a chance of funding: the call's official documents always prevail.",
    fStatus: "All statuses", fProg: "All programmes", fDl: "Any deadline", dl30: "Next 30 days", dl60: "Next 60 days", dl120: "Next 120 days", onlyHigh: "Only 70%+", sortScore: "Sort: compatibility", sortDl: "Sort: deadline",
    showing: (n, m) => `${n} of ${m} calls`, more: "Show more", strengths: "Strengths", problems: "Possible problems", missing: "Missing information", next: "Next step", report: "Detailed assessment", official: "Official page",
    deadline: "Deadline", funding: "Funding", notStated: "No requirement stated", missingCall: "The profile has the information this assessment uses for this call.", perGrant: "per grant", topicBudget: "total budget of the topic", programme: "Programme", noCountry: "Add your country and organisation type to the profile: without them no call can be checked.",
    statusL: { eligible: "Eligible based on available information", potential: "Potentially eligible: verification required", ineligible: "Ineligible: mandatory requirement not met", insufficient: "Insufficient information" },
    bandOff: "Not eligible: thematic similarity only", offNote: "This call is not eligible for your organisation: a mandatory condition is not met. The percentage only shows how close its topic is to your work and does not change eligibility.",
    bandL: { high: "High compatibility", medium: "Medium compatibility", excellent: "Excellent compatibility", strong: "Strong compatibility", moderate: "Moderate compatibility", low: "Low compatibility", verylow: "Very low compatibility" },
    repA: "Overall assessment", mandT: "Mandatory eligibility: can you apply?", stratT: "Strategic compatibility: how well does it fit?", stratWhat: "Weighted fit of the call with your mission and areas of activity, experience, target groups, capacity and partnerships. Country and organisation type are not part of it: they decide the status.", offT: "Official eligibility documentation", offLede: "The mandatory conditions above that are marked as an official call document come from this source. Eligible Calls reads the eligibility section of the call document (or the funder page) and keeps the quoted sentence of every condition.", offPub: "Publisher", offDoc: "Document", offPublished: "Published", offVerified: "Last verified", offNone: "No official eligibility document is read for this call.", aiT: "AI check against the official text", aiLede: "The AI lists every mandatory condition in the official text, quotes it, and checks your profile against it. Only conditions whose quote is found in the official text are kept; a result that does not rest on a filled profile field is shown as to verify. The results count in the eligibility status. The check runs on its own the first time an editor opens the report of this call; after the profile changes, run it again with the button.", aiRun: "Check my profile against the official text", aiRerun: "Check again", aiStale: (v) => `Made with profile version ${v}; your profile has changed since. Run the check again to update the status.`, aiStalePolicy: "Made before the current rules on which profile values count (values from documents, websites, the assistant and lists of the earlier profile form now count only after you confirm them). It is not used for the status above. Run the check again to update it.", aiNoText: "There is no official text for an AI check of this call.", aiApplies: { applicant: "applicant", coordinator: "coordinator", consortium: "consortium", all: "all participants" }, aiMade: (t) => `Checked ${t}`, aiCounts: "These results count in the status above.", aiFix: (b, n, r, eu) => ({ list: eu ? `${n} is an EU Member State: the country condition is met.` : `${n} is not an EU Member State, but the official list of participating countries of this programme includes it${r ? " (" + String(r).replace(/\.$/, "") + ")" : ""}: the country condition is met. The other conditions of the call are checked separately.`, restrict: `The official list of participating countries includes ${n}${r ? " (" + String(r).replace(/\.$/, "") + ")" : ""}, but the quoted text may limit this call to named countries or to EU Member States, or set a rule for one role: check it in the call document.`, security: `The official list of participating countries includes ${n}${r ? " (" + String(r).replace(/\.$/, "") + ")" : ""}. This condition is about control, ownership or security, not about the country where your organisation is established: check it in the call document.`, consortium: `The official list of participating countries includes ${n}${r ? " (" + String(r).replace(/\.$/, "") + ")" : ""}. This condition concerns the composition of the consortium: it is met once the partners make up the required composition.`, unclear: `The official list of participating countries includes ${n}${r ? " (" + String(r).replace(/\.$/, "") + ")" : ""}, but this text does not say clearly whether the condition is met: check it in the call document.` })[b] || "", aiCoordOnly: "This condition applies to the coordinator only: your organisation can still take part as a partner.", aiWas: (s) => `The AI's reading, replaced by the list: ${s}`, aiFixSummary: "The AI's summary is not shown: it rested on its reading of the country condition, which the official list of participating countries corrects.", repB: "Requirements checked", repB2: "Compatibility by dimension", repC: "Organisational strengths", repD: "Eligibility gaps", repE: "Missing information", repF: "Recommendations", roleT: "Possible role", roleC: "Coordinator", roleP: "Partner", roleV: { yes: "possible", no: "not possible", check: "to verify", na: "not applicable" },
    requirement: "Requirement", result: "Result", basis: "Basis", weight: "Weight", part: "Score",
    resL: { pass: "Met", fail: "Not met", warn: "Possible problem", unknown: "To verify", missing: "Profile data missing" },
    srcL: { official: "official call document", "official-ai": "official document, AI-checked", "programme-list": "Commission list of participating countries", call: "call text", source: "source of the call", derived: "Eligible Calls rules on the call text", "call-rule": "official text quoted", none: "source data" },
    capNote: "Score limited because the call shares little with your areas and objectives.",
    geoCapNote: (r) => `Score limited to 60: the call's work takes place in ${r}, where your profile shows no partner or work.`,
    genIdea: "Generate project idea", genIdeaNote: "Opens the Project Generator with this call selected and starts writing an idea.",
    genIdeaNotOpen: "This call is not among the calls open to your organisation, so no idea can be generated for it.",
    assessedAt: (d, v, g) => `Assessed ${d} on profile version ${v} and call data of ${g}. The assessment is recalculated whenever the profile or the call data change.`,
    explain: { eligible: "No mandatory requirement fails on the information available, and every checked requirement is met.", potential: "No mandatory requirement fails, but some need to be verified in the call document or need more profile data.", ineligible: "At least one mandatory requirement is not met. The compatibility score is shown for information only.", insufficient: "Country and organisation type are needed before eligibility can be checked." },
    dims: { orgType: "Organisation type and legal status", country: "Country and geographic eligibility", objectives: "Alignment with funding objectives", experience: "Experience and previous projects", targetGroups: "Target groups and beneficiaries", capacity: "Operational and administrative capacity", partnerships: "Partnerships and international cooperation" },
    evalTitle: "Evaluation guidelines", evalLede: "How proposals are scored, taken from the official documents: Horizon Europe's General Annex D, each call's own call document, the funder's call page, and the Erasmus+ Programme Guide. Eligibility (can we apply?) and quality (would evaluators score the proposal well?) are separate questions: an eligible organisation can still submit a weak proposal.",
    evalTabCalls: "By call", evalCallsNote: "Your open calls, most compatible first. Criteria are quoted in English, the language of the official documents; the call's own documents prevail.", progL: "Programme",
    evalShowIneligible: "Also show calls you cannot apply to", evalCount: (n, k) => `${n} calls; for ${k} of them the criteria are shown here, for the others the call says where to find them.`,
    kindL: { framework: "General Annex D", document: "Call document", page: "Funder's page", pointer: "See the call", erasmus: "Erasmus+ Programme Guide" }, openReport: "Detailed report",
    critNone: "No information on evaluation criteria for this call.", critLang: "", fromCallPage: "Specific to this call (call page):",
    critFromAnnex: (row) => `Horizon Europe General Annex D, row "${row}".`, heAnnex: "General Annex D", critFromDoc: "Section \"Award criteria\" of the call document", callDoc: "Call document", evalForm: "Evaluation form",
    critFromPage: (src) => `${src} call page, section "How we will assess your application".`, critPointer: "The criteria are not published in a form this site can read. They are in the call's own documents.", critPointerNote: "The call page says where its criteria are:",
    criterion: "Criterion", minPass: "Minimum", maxScore: "Maximum", fullText: "Full text of the criteria",
    scoreOf5: "scored 0–5", iaWeight: "Impact weighted ×1.5 for ranking (Innovation actions)", heThresholds: "Each criterion 0–5 · threshold 3 · overall threshold 10 of 15", twoStageChip: "Two-stage call",
    stage1Short: "1st stage", stage1Mark: "Also assessed in the first stage of a two-stage call (bold in the annex)", stage1Note: "In the first stage of a two-stage call only Excellence and Impact are scored, on the aspects marked \"1st stage\", with a threshold of 4 each.",
    heScoringTitle: "Scores and thresholds", heTwoStageTitle: "Two-stage calls", openCallsUsing: (n) => `Open calls on Eligible Calls scored this way: ${n}.`,
    heOwn: "Marie Skłodowska-Curie Actions, the European Research Council, the European Innovation Council, prizes and some partnership calls use their own criteria; their calls point to them under \"By call\".",
    retrieved: (d) => `retrieved ${d}`, repEval: "How this call is evaluated", critNotice: "Preliminary self-assessment aid. The work programme and the call's own documents prevail.",
    guide: (y, v) => `Programme Guide ${y}, ${v}`, guideNotice: "Preliminary self-assessment aid. Evaluators score against the official guide of the call year; the guide prevails.", maxPts: (m, n) => `max ${m} points · ${n === null || n === undefined ? "no individual minimum applied" : "minimum " + n}`, totalMin: (n) => `Proposals need at least ${n} points in total and at least the minimum shown for each criterion.`,
    rounds: "Deadlines in this guide (national agencies)", optional: "if the national agency organises it", where: "Apply to the Erasmus+ national agency of your country.", na: "National agencies",
    ideasTitle: "Project Generator", ideasLede: "Concepts for projects your organisation could develop, each linked to an open call listed on Eligible Calls. An AI model writes them from your saved profile and the calls you select; the calls, deadlines, eligibility and compatibility scores come from the platform's data and rules.",
    ideasAi: "AI-generated proposal: check it against the call documents before relying on it.", ideaPast: (d) => `This idea contains dates already past (${d}): change them before using it.`, ideaRegion: (r) => `The call's work takes place in ${r}, but this idea does not place its activities there. Generate it again or adapt it before using it.`, ideasPick: "Calls to build ideas on", ideasPickNote: (n) => `Your most compatible open calls: eligible or to verify, with a score of 50% or more. Up to ${n} can be used in one run.`,
    ideasNoCalls: "No open call reaches 50% compatibility with the profile yet. Complete the profile or look at the matching page.", ideasNeed: "To generate ideas the profile needs a name, organisation type, country, and a description, mission or objectives.",
    ideasGenerate: "Generate ideas", ideasRegenerate: "Generate new ideas", ideasBusy: "Writing one idea for each selected call… about 20 seconds per call.", ideasUse: "Each selected call uses 1 of your daily AI actions. Generating again replaces the earlier suggestions you did not save; saved ideas are kept.",
    ideasDone: (n, k) => `${n} idea(s) generated for ${k} selected call(s).`, ideasZero: "No idea could be generated for the selected calls.",
    ideasMissing: "No idea for:", ideasRetry: "To try these calls again, save the ideas you want to keep first: generating again replaces unsaved suggestions.",
    ideaWhy: { closed: "the call is closed", not_eligible: "organisations from your country cannot apply", unknown_call: "the call is no longer published", too_many: "more than 6 calls were selected", no_fit: "the AI found that the organisation cannot take part in this call", incomplete: "the AI answer was incomplete", ai_bad_answer: "the AI answer could not be read", ai_user_limit: "your AI actions for today are used up", ai_resting: "the AI allowance for today is used up", ai_busy: "the AI service was busy", ai_unavailable: "the AI service did not answer" },
    ideasNone: "No ideas yet.", ideasSaved: "Saved ideas", unconfirmed: "Country rule not checked yet", srcRule: "Source of the country rule", srcT: "Official sources and documents", srcCall: "Call page", srcElig: "Eligibility text", srcCrit: "Award criteria", srcForm: "Application form", nextT: "What you can do with this idea:", nextEval: "Evaluate the application", ideasWritten: "Your project proposals", ideasMore: "Choose calls and generate new ideas", ideasSuggested: "Latest suggestions", ideasViewerNote: "You can read the ideas. Editors and owners generate, save and annotate them.",
    ideaSavedChip: "Saved", ideaSave: "Save", ideaUnsave: "Remove from saved", ideaNotes: "Notes", ideaNotesSave: "Save notes", ideaNotesSaved: "Notes saved.", ideaCompare: "Compare", ideaDelete: "Delete",
    ideaF: { concept: "Project concept", problem: "Problem addressed", solution: "Proposed solution", objectives: "Main objectives", targetGroups: "Target groups", activities: "Proposed activities", expectedResults: "Expected results and impact", potentialPartners: "Potential partners", whyItFits: "Why this project makes sense", methodology: "Methodology", workPlan: "Work plan", impactPathway: "Pathway to impact", dissemination: "Dissemination, exploitation and communication", management: "Management, resources and risks" },
    fitExplainT: "Why this estimate", fitStrengths: "What fits", fitWeak: "What is weak or missing", fitImprove: "To raise the fit", fitExplainRun: "Explain this estimate", ideaCall: "Matching funding opportunity", compatRule: "Organisation–call compatibility (rules)", conceptFitL: "Concept fit (AI estimate)", fitTitle: "AI ratings (1–5)",
    fitL: { alignment: "Alignment with the call", priorities: "Programme priorities", feasibility: "Feasibility", impact: "Potential impact" },
    ideaStale: (v) => `Generated from profile version ${v}; the profile has changed since.`, ideaClosed: "This call is no longer open.", ideaGen: (d, sc) => `Generated ${d}; compatibility at that time ${sc}%.`,
    compareTitle: "Comparison", compareHint: "Tick Compare on two or three ideas to see them side by side.", compareMax: "You can compare up to three ideas.", savedIdeasN: "Saved project ideas",
    reportsTitle: "Saved reports", reportsSoon: "Saving and exporting reports comes with the evaluation assistant (next phase). Assessments are recalculated live on the matching page.",
    settingsTitle: "Settings", members: "Members", invite: "Add a member by e-mail", role: "Role", roles: { owner: "Owner", editor: "Editor", viewer: "Viewer" }, add: "Add",
    invited: "Invited (not signed up yet)", remove: "Remove", leave: "Leave this organisation", versions: "Profile history", changedF: "Changed fields", by: "by",
    account: "Your account", newsToggle: "News e-mails", deleteAccount: "Delete my account", deleteAccountNote: "Deletes your account, your sign-in sessions and the organisations where you are the only member.", deleteAccountConfirm: "Yes, delete my account permanently", cancel: "Cancel", signedInAs: (e) => `Signed in as ${e}`,
    deleteOrg: "Delete this organisation", deleteOrgNote: (n) => `Deletes the profile, its history and all extraction results. Type the organisation name (${n}) to confirm.`, confirmDel: "Delete permanently",
    savedReportsN: "Saved reports", goReports: "Open saved reports",
    repSaveTitle: "Save this report", repSaveLede: "Keeps this assessment as it is now, with the profile version and the call data date, so you can return to it, compare it later and download it as PDF.",
    repNote: "Note", repNotePh: "e.g. discussed with the board, apply in March", repSave: "Save report", repSaved: "Report saved.", repOpenSaved: "Open in Saved reports",
    reportsLede: "Eligibility reports saved from the matching page. Each one keeps the assessment as it was when saved; the Now column shows today's score for the same call and profile.",
    reportsEmpty: "No saved reports yet. Open a call in Eligibility matching and press Save report.", reportsSearch: "Search in call names and notes",
    repCsv: "Download list (CSV)", repColSaved: "Saved", repColCall: "Call", repColScore: "Score then", repColStatus: "Status then", repColNow: "Now",
    repCallGone: "The call is no longer in the published data.", repSavedAt: (t) => `Saved ${t}`, repProfileV: (v) => `profile version ${v}`, repProfileNow: (v) => `(now ${v})`, repDataDate: (d) => `call data of ${d}`,
    repNoteSave: "Save note", repNoteSaved: "Note saved.", repPdf: "Download report (PDF)", repDelete: "Delete report", repDeleteConfirm: "Click again to delete",
    repChange: "Since this report was saved", repThen: "Saved", repNow: "Now", repNewCheck: "new check", repSameResult: "All requirements have the same result as when the report was saved.",
    repOpenCurrent: "Open the current report", repSavedVersion: "Saved report", repPdfFooter: "preliminary self-assessment, the call documents prevail",
    goComplete: "Fill in missing fields", goProfile: "Edit profile", goList: "Show the calls", goIdeas: "Open saved ideas",
    missingHere: (n) => `${n} field${n === 1 ? " is" : "s are"} still empty. They are marked below.`, orFromDocs: "Or fill them from a document",
    ocrLoading: "Loading text recognition (OCR) for Serbian Cyrillic, Serbian Latin and English. The first time takes a little longer.",
    readingPage: (i, n) => `Reading page ${i} of ${n}…`, ocrPage: (i, n) => `Recognising text on page ${i} of ${n} (OCR)…`,
    ocrDone: (n) => `Text recognised by OCR on ${n} page${n === 1 ? "" : "s"}.`, ocrLow: (n) => `${n} page${n === 1 ? " was" : "s were"} hard to read; check the filled values.`,
    ocrEmpty: "OCR found almost no text in this file. Try a sharper scan (at least 300 dpi), or type the facts in the profile.",
    ocrUnavailable: "Text recognition could not be loaded. Check the connection and try again.", badType: "This file type is not supported.",
    uploadFormats: "PDF (text or scanned), JPG, PNG, TIFF, DOCX or TXT. Cyrillic and Latin script are both read.",
    readingSite: "Reading the website…", filling: "Filling the profile…",
    notFilledYet: "The data from this source has not been applied to the profile yet.", fillNow: "Fill the profile",
    filledFrom: (s) => `Filled from: ${s}`, filledN: (n) => `${n} field${n === 1 ? "" : "s"} filled.`,
    conflictsN: (n) => `${n} value${n === 1 ? " differs" : "s differ"} from the profile and ${n === 1 ? "was" : "were"} not changed.`,
    notAppliedN: (n) => `${n} uncertain value${n === 1 ? " was" : "s were"} not used.`,
    filledValue: "Value now in the profile", addedToList: "added to the list", replaced: (v) => `before: ${v}`,
    conflictsTitle: "Different from the profile", conflictsLede: "The profile already has another value. Nothing was overwritten; choose which one to keep.",
    foundValue: "Found in the source", useFound: "Use found value", keepCurrent: "Keep current",
    notAppliedTitle: (n) => `Uncertain values not used (${n})`, useAnyway: "Use anyway",
    why: { conflicting_part: "From a part of this document that does not agree with your organisation's identity: held back until you approve that part.", low_confidence: "The model was not sure.", quote_not_found: "The quoted text was not found in the source.", value_not_in_evidence: "The value does not appear in the quoted text.", weak_evidence: "The quoted text only weakly supports the value.", adds_to_confirmed_list: "Adds items to a list you confirmed. Add them yourself if they are right.", other_organisation: "The quoted sentence is about another organisation: not added.", ownership_unclear: "The quoted sentence does not show clearly which organisation it is about. Add it only if it is about yours." },
    idn: { stale: "Your organisation's identity details (legal name, registration number, seat or country) changed after this document was confirmed. Decide again whether it is about your organisation.", reread: "This document was confirmed before the current checks, or it was read again. Decide again whether it is about your organisation.", held: "Held back: parts of this document that do not agree with your organisation's identity", heldLede: "Values and text from these parts are not used, and the assistant does not receive them. Approve a part only if it is about your organisation.",
      partState: { conflicting: "states another organisation's identity", unstated: "states no identity" }, part: (n) => `Part ${n}`, approvePart: (n) => `Part ${n} is about our organisation`,
      title: "Which organisation is this source about?", lede: "Nothing from this source was added to the profile. Decide below whether it is about your organisation; matching details (registration number, registered name and seat) are shown to help you, they do not decide for you. After your decision, each value enters the profile only when you confirm it.",
      src: "In the source", prof: "In the profile", legalName: "Registered name", registrationNumber: "Registration number", registeredOffice: "Registered office", country: "Country", none: "not stated",
      others: "Other organisations the source names (they never prove which organisation this is):", rel: { brand: "brand", parent: "parent company", subsidiary: "subsidiary", predecessor: "predecessor", successor: "successor", merger: "merger", partner: "partner", other: "other" },
      same: "It is our organisation", sameNote: "This decision adds nothing to the profile. The values found are listed below; each one enters the profile only when you confirm it.", related: "A related organisation (brand owner, parent, subsidiary)", different: "Another organisation",
      decided: { same: "You confirmed that this source is about your organisation. Confirm the values below one at a time.", related: "Marked as a related organisation: nothing was added.", different: "Marked as another organisation: nothing was added." }, matched: "Matched automatically: the document's own title or legal-name field names your organisation. No member has confirmed it.", job: "Confirm which organisation this is: nothing added yet",
      r: { competing_identity: () => "The source also names another organisation or another registration number as its own, so it does not show clearly which organisation it is about.", registration_owner_unclear: (p, s) => `The source names the registration number ${s}, but not as the number of the organisation it is about.`, registration_not_comparable: (p, s) => `The registration numbers cannot be compared: profile ${p}, source ${s}.`, registration_differs: (p, s) => `Registration number differs: profile ${p}, source ${s}.`, country_differs: (p, s) => `Country differs: profile ${p}, source ${s}.`, legal_name_differs: (p, s) => `Registered name differs: profile ${p}, source ${s}.`,
        name_differs: (p, s) => `The source names ${s}; the profile is ${p}. A name alone does not show which organisation this is.`, name_similar_only: (p, s) => `The names are similar (${p} / ${s}), but a similar name does not prove it is the same organisation.`,
        office_differs: (p, s) => `Registered office differs: profile ${p}, source ${s}.`,
        legal_form_differs: (p, s) => `The legal form differs: profile ${p}, source ${s}. A different legal form (for example AG and GmbH, or a foundation and an association) is a different legal entity.`,
        legal_form_unknown: (p, s) => `The name matches (${p} / ${s}), but the legal form is not stated on both sides, so the name and seat alone do not show that this is the same legal entity.`,
        registration_context_missing: (p, s) => `The registration numbers agree (${p} / ${s}), but the same number can exist in another country or, in Germany, at another register court: the country${/^(HRA|HRB|VR|GnR|PR)/i.test(String(s)) ? " and the seat" : ""} must agree as well.`,
        source_identity_inconsistent: (p, s) => `Parts of this source state different identity details (${s}), so the source itself does not show which organisation it is about. Nothing from it is used until you decide.`,
        source_identity_missing: (p, s) => `The source has no identity statement (registered name, number, seat); the values ${s} come only from the text read for the profile and cannot establish identity on their own.`, register_division_inconsistent: (p, s) => `The source gives ${s}. German companies (AG, GmbH) are registered in division B (HRB), not A (HRA), so this number probably belongs to another legal entity of the same group.`,
        source_states_no_identity: () => "The source states no name, registration number or seat of the legal entity it is about.", profile_has_no_identity: () => "The profile has nothing yet to compare the source with (registered name, registration number, seat).",
        not_enough_to_match: () => "At most one detail matches, which is not enough to establish identity.", name_changed_same_registration: (p, s) => `Same registration number, different name (${p} / ${s}): probably a change of name.` } },
    cl: { staleReading: "This reading was made before the current checks, so its values cannot be confirmed. Read the source again on this page; the new reading lists its values to confirm.", title: "Values found in this source", lede: "Nothing from a source enters your profile on its own. Confirm each value you agree with, one at a time; a confirmed value is used for matching and by the AI. Sentences are used by the profile assistant only after you allow each one.",
      loading: "Loading the values…", none: "No values to confirm from this reading.", confirm: "Confirm this value", replace: "Replace my current value with this one", attest: "Let the assistant use this sentence", attested: "The assistant may use this sentence.",
      done: "Confirmed.", allDone: (n, name) => `All values from ${name} are confirmed (${n}).`, showDone: (n) => `Show confirmed documents (${n})`, hideDone: "Hide confirmed documents", state: { pending: "waiting for your confirmation", decision_required: "decide first whether this source is about your organisation", rejected: "cannot be confirmed", stale: "read the source again" },
      reason: { other_organisation: "the sentence is about another organisation", quote_not_found: "the quote was not found in the source", held_part: "from a part about another organisation", malformed: "not a valid value", newer_reading: "a newer reading exists", stale_reading: "read under older rules", document_incomplete: "not every part was read", seal: "the reading cannot be checked", names_changed: "your organisation's names changed", competing_organisation: "the source states another organisation's identity; only sentences that name your organisation count", none: "no decision on this source yet", different: "you marked this source as another organisation", related: "you marked this source as a related organisation", other_run: "your decision was made on another reading of this source", legacy: "your decision was made before the current rules", matched_not_member: "matched automatically; a member has not decided", no_admitted_name: "your organisation's legal name or name is not confirmed yet: confirm it in the profile first", stale: "your organisation's identity details changed after the decision", needs_review: "the decision needs a new review" } },
    st: { quoteLegacy: "It was saved from:", otherQuote: "This value rests on a quote about another organisation, so it cannot be confirmed as it stands. Use Replace and type the value yourself.", unverified: "not confirmed: not used for matching", confirm: "Confirm", replace: "Replace", confirmed: "confirmed by you", verified: "verified", confirmAll: (n) => `Confirm all ${n}`,
      note: (n) => `${n} ${n === 1 ? "value" : "values"} taken from documents, websites or the assistant ${n === 1 ? "is" : "are"} shown in the profile but not used for matching or eligibility until you confirm ${n === 1 ? "it" : "them"}.`, review: "Review in the profile",
      legacy: "saved by an earlier version of the profile form: please confirm", unrecorded: "origin not recorded: please confirm",
      earlier: "confirmed under earlier rules for recognising your organisation's sentences: please confirm again",
      legacyNote: (n) => `${n === 1 ? "One list was" : n + " lists were"} saved by an earlier version of the profile form, which could record a list as entered by you even when you had not changed it. ${n === 1 ? "It is" : "They are"} shown in the profile but not used for matching or eligibility until you confirm ${n === 1 ? "it" : "them"}. Nothing has been removed.`,
      reviewTitle: "Check each value and where it comes from before you confirm it. Confirmed values count for matching and eligibility as your organisation's own statement.",
      confirmSel: (n) => `Confirm selected (${n})`, cancel: "Cancel",
      conflict: (p) => `from part ${p} of a document whose parts name different organisations`, confirmConflict: "Confirm this value anyway",
      reviewConflict: (n) => `${n === 1 ? "One value comes" : n + " values come"} from a part of a document about another organisation. ${n === 1 ? "It is" : "They are"} not included here: confirm each one on its own in the profile.` },
    reviewProfile: "Check the profile", autoNote: "Filled fields are marked with their source and stay editable.",
    runSummary: (f, c) => `${f} filled · ${c} to decide`,
    evTitle: "Evaluation of the application against the call's criteria (indicative)", evLede: "Scores the full application against the award criteria of the call, criterion by criterion, as published in that call's documentation (Horizon Europe General Annex D, the call document, the funder's assessment page, or the Erasmus+ Programme Guide). AI-assisted and indicative only; the official assessment is done by the funder's experts.",
    evCrit: (i, n, t) => `Criterion ${i} of ${n}: ${t}`, evNeedApp: "The evaluation reads the full application, not the short idea. Write the full application above, then evaluate it here.",
    evNeedParts: (w, t) => `Write the remaining parts of the application first (${w} of ${t} written).`, evStale: "The application has changed since this evaluation. Evaluate again to score the current text.",
    evTbc: (n) => `${n} place(s) in the application are marked "to be confirmed". The evaluation counts them as missing information; filling them in is usually the quickest way to gain points.`,
    evImprove: "Improve the application using this evaluation", evImproveLede: "Rewrites the parts behind each criterion that lost points, following the evaluator's comments. Your facts, numbers and edits are kept; facts the platform does not have are marked \"to be confirmed\". Then the application is evaluated again.",
    evImproving: (i, n, t) => `Improving part ${i} of ${n}: ${t}`, evImproved: (a, b, m) => `Improved and evaluated again: ${a} → ${b} of ${m}.`, evImproveStop: "Improving stopped. The parts already improved are kept; press the button again to continue.",
    evWill: "Criteria used:", evCritList: (l) => `scored on ${l}`, evShown: "Evaluation shown", evRerun: "Evaluate again", evShortDoc: "Call criteria", evShortText: "Funder criteria",
    evNoCriteria: "The award criteria of this call are not in our data (the funder publishes them only in documents we cannot read), so the idea cannot be evaluated here. Check the call's own documents:",
    evTextScale: "the funder states no point scale: each criterion is scored 0 to 5 as an indication", evNoThreshold: "No threshold stated", evNoTotal: "the documentation states no overall threshold", evBasis: "Basis", evSourceDoc: "Call documentation",
    evRun: "Evaluate the application", evBusy: "Evaluating the application…", evDone: "Evaluation saved.",
    evPass: "Above the thresholds", evFail: "Below a threshold",
    evStrengths: "Strengths", evWeak: "Weaknesses", evMissing: "Missing elements", evRec: "Recommendations",
    evNoMin: (names) => `No individual minimum for ${names}: the call document states none ("n/a"), so these criteria count only towards the overall threshold.`,
    evAuto: (i, n) => `idea ${i} of ${n}`, evAutoDone: (n, f) => `Evaluated automatically: ${n} idea(s), ${f} below a threshold.`, evAutoRevised: (n, ok) => `${n} idea(s) below the threshold were revised using their evaluation; ${ok} now pass.`, improveRun: "Revise the idea using this evaluation", improveBusy: "Revising the idea using the evaluation…", revised: (n, t, m) => `Revised version ${n}, written to the evaluation of the earlier version (${t} / ${m}).`, trNeeded: "Part of this idea or its evaluation was written in Serbian.", trRun: "Show in English", trBusy: "Translating…", evNoteQuoted: "From the call document:", evNoteQuotedGuide: "From the Programme Guide:", evAutoStop: "Automatic evaluation stopped:", evAutoMore: (n) => `${n} more idea(s) can be evaluated with the Evaluate button on their cards.`, evSame: "Nothing has changed since the last evaluation, so the saved result is shown.",
    evAutoPremium: "Ideas are evaluated automatically with premium access; without it, the evaluation stays empty.", evAutoNone: "The award criteria of the selected calls are not in our data, so no idea could be evaluated automatically.",
    ideasBelow: "Below the evaluation threshold", ideaBelowChip: "Below the evaluation threshold", pickBelow: "your last idea for this call was below the evaluation threshold",
    ideasBelowNote: "The indicative evaluation scored these concepts below the threshold of their call, so they are not recommended as written. They stay here so you can revise them and evaluate again; the call itself may still suit your organisation with a different concept.",
    conceptFitBasis: "Estimated by the AI when the idea was written, from your saved profile and the call's description (title, programme, eligibility, funding and an excerpt of the call text). It rates this concept, not the organisation; the proposal PDF is not used.",
    evalTabsNote: "Horizon Europe (General Annex D) scores every call with one set of criteria, and the Erasmus+ Programme Guide sets the criteria of each Erasmus+ action, so each has its own tab. Other programmes set their criteria in each call's own document; choose them under \"By call\" with the programme filter.",
    evThreshold: (t, m) => `funding threshold ${t} of ${m} points`,
    evGuide: (y, v) => `Programme Guide ${y}${v ? ", " + v : ""}`, evUsedProposal: "uses the detailed proposal",
    evScore: "Score", evTotal: "Total", evPriority: "What to improve first",
    evDisclaimer: "AI-assisted indicative evaluation. It is not an official score and does not predict the funder's decision.",
    evWhy: { guide_missing: (y, have) => `The award criteria of this Erasmus+ call are set in the Erasmus+ Programme Guide ${y}, which is not in our data yet${have && have.length ? ` (the data has the guide of ${have.join(", ")})` : ""}. The guide of another year is not used, because criteria and thresholds change from year to year. The guide of the call year:`,
      action_unavailable: (y, a, d) => `The Erasmus+ Programme Guide ${y} sets the award criteria of this action (${a}), but that section could not be read: ${d === "page_unavailable" ? "the guide's page did not open" : "its text could not be read reliably"}. This does not mean the call has no award criteria. The guide's section:`,
      documents_only: "The award criteria of this call are only in documents we cannot read yet, so the application cannot be evaluated here. This does not mean the call has no award criteria. The call's own documents:",
      no_entry: "The award criteria of this call are not in our data, so the application cannot be evaluated here. The call's own documents:" },
    evIdT: "Programme and action identified", evRegion: (c, n) => `Region ${c} (${n})`, evRegionPri: "Priorities of the region in the guide", evStrand: (n, t) => `Strand ${n}${t ? ": " + t : ""}`, evStrandNone: "Strand: not stated in the application",
    evDocsT: "Official documents used", evWeb: "web version, Part B, award criteria", evPdf: (p) => `PDF of the guide, page${p.includes(",") ? "s" : ""} ${p}`, evPage: (p) => `guide p. ${p}`,
    evEvidence: "Evidence in the application", evAssume: "Assumptions to confirm", evInsufficient: "Insufficiently evidenced: no passage of the application supports this score, or the evaluator could not judge it from the text. It is not counted as met.",
    evStanding: { meets: (t, th, m) => `The total of ${t} of ${m} reaches the funding threshold of ${th}, and every minimum score is reached. This is an indication only: funding depends on the ranking against other proposals and on the budget.`,
      below: (t, th, m, under, low) => `Below the official thresholds: ${[low ? `the total of ${t} of ${m} is under the funding threshold of ${th}` : "", under.length ? `${under.join(", ")} ${under.length > 1 ? "are under their" : "is under its"} minimum score` : ""].filter(Boolean).join("; ") || `${t} of ${m}`}. As written, the application would not be considered for funding.`,
      unverified: () => "No overall verdict: at least one criterion is insufficiently evidenced, so the evaluation does not say that the thresholds are reached.",
      no_threshold: () => "The documentation states no threshold to compare with." },
    evCompetitive: "Does the application appear competitive?",
    evMade: (t) => `Evaluated ${t}`,
    premiumTag: "Premium", premiumNeeded: "The detailed PDF and the evaluation are premium features.", premiumHow: "How to get access",
    premiumUntil: (t) => `Premium access active until ${t}.`,
    ideaMore: "Problem addressed, main objectives, activities and expected results", ideaMoreHint: "Open to read the full idea: solution, target groups, potential partners and why it fits the call.",
    pdfCreate: "Create detailed proposal (PDF)", pdfDownload: "Download proposal (PDF)", pdfRegenerate: "Write the proposal again",
    pdfBusy: "Writing the detailed proposal. This takes up to a minute…", pdfDrawing: "Preparing the PDF…", pdfDone: "PDF downloaded.", pdfFail: "The PDF could not be created. Try again.",
    pdf: { applicant: "Applicant", call: "Call", deadline: "Deadline", duration: "Duration", months: "months", made: "Prepared",
      disclaimer: "Draft prepared with AI assistance from the organisation profile and the call data. Check every fact, number and rule against the call documents before using it in an application. Text marked \"(to be confirmed)\" needs your input.",
      tbc: "(to be confirmed)", concept: "Project concept", problem: "Problem and needs analysis", mainObjectives: "Main objectives", specificObjectives: "Specific objectives",
      targetGroups: "Target groups and beneficiaries", group: "Group", description: "Description", reach: "Reach",
      workPackages: "Activities and work packages", period: "Period", lead: "Lead", activities: "Activities", deliverables: "Deliverables",
      methodology: "Methodology", outputs: "Expected outputs and results", output: "Output", indicator: "Indicator", target: "Target", impact: "Impact",
      partnership: "Partnership", partnerProfile: "Partner profile", country: "Country", role: "Role",
      timeline: "Timeline", phase: "Phase", milestones: "Milestones", monitoring: "Monitoring and evaluation", sustainability: "Sustainability",
      risks: "Risks and mitigation", risk: "Risk", likelihood: "Likelihood", mitigation: "Mitigation", lk: { low: "low", medium: "medium", high: "high" },
      alignment: "Alignment with the call and programme priorities", budget: "Indicative budget structure", requested: "Requested amount", callMax: "call maximum",
      noTotal: "The call states no amount per project; the structure below is in shares of the total.", category: "Category", share: "Share", indicative: "Indicative amount", noteCol: "Note",
      footer: "AI-assisted draft, check before use" },
    app: {
      title: "Full application", follows: "Follows the official structure",
      formUnread: "The official form of this call could not be read automatically, so this text does not follow its headings. Copy it into the official form:", noForm: "Our data has no official application form for this call, so this text is not in its format. Before submitting, take the form from the call page:", formMany: (n) => `This call lists ${n} forms. Check which one fits your action:`, basisCriteria: "This call's official application form is not in our data, so the structure follows the call's award criteria. Check the call's own form and move the text into it.",
      basisGeneral: "This call's official application form and award criteria are not in our data, so the text follows a general project structure. Check the call's own form and move the text into it.", premium: "Writing the full application is a premium feature.",
      lede: "Writes the whole application in the order of the official template, part by part, from your profile, this idea and the details below. Tables, months and amounts are made from one plan, so they match everywhere. You review it, fill in what is marked, and submit it yourself on the official portal.",
      start: "Write the full application", open: "Open the application", hide: "Close the application", cont: "Continue writing", again: "Write again with new details",
      againWarn: "Writing again replaces the current text, including your edits. Continue?", partsWritten: (n) => `${n} part(s) written so far.`,
      pdf: "Download PDF", docx: "Download Word (.docx)", earlier: "Download the earlier short proposal (PDF)",
      fTitle: "Details for the application", fNote: "What you enter here is used as fact. Whatever is missing is written as \"(to be confirmed)\" so you can fill it in later. Nothing is invented about your organisation or partners.",
      fLang: "Language of the application", fLangHe: "Horizon Europe proposals are normally written in English.", fLangEp: "The Erasmus+ form also asks for the project summary in English; it is written as well.",
      fDur: "Duration (months)", fAmount: "Requested EU contribution (EUR)", fAmountMax: (m) => `The call states up to ${m} EUR per project.`, fLump: "Lump sum (EUR)", fLumpPick: "Choose…",
      fLumpTopic: "This topic uses lump sum funding (page limit is higher)", fField: "Field", fRole: "Our role", fCoord: "Coordinator", fPartner: "Partner",
      fTrl: "Technology readiness level (optional)", fTrlStart: "at the start", fTrlEnd: "at the end", improved: "improved after the evaluation",
      tbcTitle: (n) => `Places to fill in (${n})`, tbcShow: "See it in the text", tbcGo: "Fill in the open places", tbcLede: "Facts the platform did not have are marked in the text. Type each fact and press Fill in, or open the place in the text to rewrite the sentence around it. The PDF and Word files highlight the places still open.",
      tbcPartner: "To name a partner everywhere, including the tables, use \"Write again with new details\" and add the partner there.", tbcFill: "Fill in", tbcPh: "Type the missing fact", tbcShow: "Show in the text", tbcDone: "All places are filled in.", tbcEmpty: "Type the fact first.", serverRetry: (s) => `The server did not finish the request. Trying again in ${s} s…`,
      suggNote: "The values below are suggested from the call, the idea and your organisation profile. Check them and change what does not fit before writing.",
      sugg: { call: "from the call", rules: "programme rule", usual: "usual for this type of action; the call states none", callMax: "the call's amount per project", callRange: "the top of the call's range",
        idea: "partner types from the idea: replace them with your real partners", profile: "from your organisation profile" },
      trlCall: (t) => `The call says: "${t}".`,
      warn: { amountHigh: (m) => `Above the call's maximum of ${m} EUR per project.`, amountLowRange: (a, b) => `Far below what the call funds per project (${a} to ${b} EUR). A plan this small will not match the work the call expects.`,
        amountLow: (m) => `Far below the call's ${m} EUR per project.`, durRange: (a, b) => `Outside the duration the call allows (${a} to ${b} months).`, durShort: (u) => `Very short for this type of action; ${u} months is usual.` },
      warnConfirm: (l) => `Some values look wrong for this call:\n${l}\n\nWrite the application anyway?`,
      fPartners: "Partners, one per line", fPartnersPh: "Name | Country | Type | Expertise and role in the project", fPartnersHint: (n) => `The programme needs at least ${n} organisations, including yours, from ${n} different countries. Missing partners are shown as places to fill in.`,
      fTeam: "Team and key staff (roles, expertise; no personal data you do not want in the text)", fTrack: "Previous projects and results of your organisation and partners", fExtra: "Other facts the text must use (pilots, data, infrastructure, letters of support, policy links)",
      fGo: "Write the application", fCancel: "Cancel", fields: { school: "School education", vet: "Vocational education and training", adult: "Adult education", youth: "Youth", higher: "Higher education" },
      planning: "Planning objectives, work packages, deliverables and amounts…", planFixing: "Checking the plan against the call and closing its gaps…", planFixFail: "The plan could not be completed automatically; its gaps are listed below. Writing continues.",
      pf: { title: "Find partners in EU project data", lede: "(organisations from Horizon Europe projects)", country: "Countries", kind: "Kind", go: "Suggest partners", pick: "Choose at least one country.", searching: "Searching…",
        found: (n) => `${n} organisations, ordered by how closely the topics of their past projects match this idea.`, none: "No organisation with matching projects in these countries.", exp: (n, c) => `${n} Horizon Europe project${n === 1 ? "" : "s"}${c ? `, coordinator of ${c}` : ""}`,
        same: (n) => `${n} in the same part of Horizon Europe`, words: "matching words", coord: "coordinator", site: "website", add: "Add as a partner", added: "Added to the partners field as a partner not yet confirmed.", role: "role to be agreed, not yet confirmed",
        filled: (pl) => `Put in the open place “${pl}” as a partner not yet confirmed: it meets the country and type that place states. Check its role and eligibility.`,
        separate: (pl, why) => `Added on a line of its own as a partner not yet confirmed. It does not meet the open places (for example “${pl}”: ${why}), so they stay unchanged.`,
        why: { country: "country", kind: "organisation type", unchecked: "a requirement the platform cannot check" },
        note: "Source: CORDIS open data on Horizon Europe projects (European Commission, CC BY 4.0). The list shows organisations that took part in Horizon Europe projects, ordered by how closely their project topics match this idea. The number of projects shows past participation only: it is not a measure of quality and does not show whether an organisation is available or interested. Many NGOs, schools and youth organisations have no Horizon Europe project and are not in this data; Erasmus+ project data is not included yet. A partner you add stays unconfirmed until you agree the partnership with it; nothing is sent to the organisation.",
        kinds: { any: "Any kind", university: "University", research: "Research organisation", company: "Company", public: "Public body", other: "Other (NGO, association, foundation)" } },
      qc: { fixTitle: "Fix the items of a part", fixLede: "The part is written again once, with only the sentences these items concern corrected; values no source gives become (to be confirmed). It uses 1 AI action per part. Check the result: the text from before can be put back.", fixN: (n) => `${n} item${n === 1 ? "" : "s"}`, fixBtn: "Fix this part (1 AI action)", fixing: "Correcting this part…", fixedN: (a, b) => `Corrected: ${a} item${a === 1 ? "" : "s"} before, ${b} after.`, fixNone: "Nothing to correct in this part.",
        fixReverted: (n) => `${n} change${n === 1 ? "" : "s"} outside the flagged sentences undone.`, fixCrossing: (n) => `${n} change${n === 1 ? "" : "s"} across the edge of a flagged sentence not applied.`,
        fixUnlocated: (n) => `${n} item${n === 1 ? "" : "s"} not found in the text, left for you.`, fixIntroduced: (n) => `${n} new item${n === 1 ? "" : "s"}: check this part.`,
        fixUnchanged: "No correction could be applied safely, so the text is unchanged. The AI action was used.", fixNotFound: "The items of this part could not be found in its text, so nothing was sent to the AI and no action was used. Correct them by hand.", undo: (t) => `Put back the text of ${t} from before the correction`,
        title: "Consistency check", lede: "The platform compares every written part with the plan (the single source of truth) and with the other parts, and looks for numbers and facts no source gives. Nothing is changed automatically: check each item.",
        plan: "Plan check (before writing)", sections: "Written parts", none: "No problems found.", counts: (c) => `${c.contradiction} contradiction(s), ${c.missing} missing, ${c.unsupported} unsupported claim(s), ${c.review} to check`,
        statement: "Statement", expected: "Expected", source: "Source of truth", where: "Where", repaired: (n) => `The plan was completed once before writing (${n} addition(s)).`,
        trace: "Call requirements and where the plan carries them out", req: "Requirement", wp: "Work package", tasks: "Tasks", who: "Responsible", outputs: "Outputs", parts: "Parts", notCovered: "not covered", kinds: { outcome: "expected outcome", scope: "scope", initiative: "initiative", condition: "condition" } },
      writing: (i, n, t) => `Part ${i} of ${n}: ${t}`, busyWait: (s) => `The AI is busy (free tier, per-minute limit). Trying again in ${s} s…`,
      done: "All parts are written. Review them below, fill in what is marked, then download.", stopped: "Writing stopped. Written parts are kept; press Continue writing to finish.",
      checks: "Checks done by the platform", unitMissing: "not written yet", edited: "edited by you", chars: (n) => `${n.toLocaleString("en-GB")} characters`,
      edit: "Edit", save: "Save", cancel: "Cancel", rewrite: "Write this part again", copy: "Copy", copied: "Copied.", saved: "Saved.", rewriteWarn: "Writing this part again replaces its text, including your edits. Continue?",
      formLimits: "The online form shows the character limit of each field; compare it with the length shown here.",
      declaration: "The Erasmus+ form asks the applicant to confirm that the application contains original content authored by the applicant organisation. Treat this text as a draft: rewrite it in your own words and check every statement.",
      heNote: "Part A (participants, budget table, ethics and security) is filled in directly on the Funding & Tenders Portal; this document is Part B.",
      doc: { acronym: "Acronym", call: "Call", template: "Template", duration: "Duration", months: "months", requested: "Requested EU contribution", lumpSum: "Lump sum",
        disclaimer: "Draft prepared with AI assistance from the organisation's profile, the idea, the applicant's details and the call data, in the structure of the official template. Check every fact, number and rule against the call documents. Text marked \"(to be confirmed)\" needs your input. The applicant is responsible for the submitted content.",
        tbc: "(to be completed)", tbcShort: "(to be confirmed)", participants: "List of participants", no: "No.", participant: "Participant", country: "Country", orgType: "Type", partner: "partner", coordinator: "coordinator",
        gantt: "Timing of the work packages (Gantt chart)", t31a: "List of work packages", t31b: "Work package description", t31c: "List of deliverables", t31d: "List of milestones", t31e: "Critical risks for implementation", t31f: "Summary of staff effort",
        t31g: "'Subcontracting costs' items", t31h: "'Purchase costs' items (major equipment costs)", t31gNote: "To be completed by the consortium if subcontracting is planned: participant, cost (EUR), description of tasks and justification.", t31hNote: "To be completed for participants whose equipment costs exceed 15% of their personnel costs: participant, cost (EUR), justification.",
        wpNo: "WP No.", wpTitle: "Work package title", leadNo: "Lead No.", leadName: "Lead participant", pm: "Person-months", startM: "Start month", endM: "End month", startEnd: "Start and end", objectives: "Objectives", descWork: "Description of work",
        delName: "Deliverable name", shortDesc: "Short description", type: "Type", dissem: "Dissemination level", month: "Delivery month", msName: "Milestone name", relWp: "Related WP(s)", dueMonth: "Due month", verification: "Means of verification",
        riskDesc: "Description of risk", wpsInvolved: "WP(s) involved", mitigation: "Proposed risk-mitigation measures", likelihood: "likelihood", severity: "severity", lv: { low: "low", medium: "medium", high: "high" }, totalPm: "Total person-months",
        context: "Context", item: "Item", value: "Value", field: "Field", formLang: "Language used to fill in the form", participatingOrgs: "Participating organisations",
        activity: "Activity", venue: "Venue", start: "Start", end: "End", lead: "Leading organisation", amount: "Amount (EUR)", expected: "Expected results", grant: "Grant (EUR)", noActivities: "Number of activities", total: "Total",
        pmAmount: "Grant amount allocated to project management", budgetSummary: "Budget summary", subcontractNote: "Subcontracting of services is allowed if it does not cover core activities; if planned, its amount must be included in the description of the activities.", characters: "characters", footer: "AI-assisted draft, check before submitting" },
      chk: { pagesUnknown: (p) => `Estimated length about ${p} pages; the call's page limit is not in our data.`, basisCriteria: "Structure built from the call's award criteria, not from an official form: check the call's application form.", basisGeneral: "General structure, not an official form: check the call's application form and its questions.",
        unitsDone: (n) => `All ${n} parts are written.`, unitsMissing: (m, n) => `${m} of ${n} parts are not written yet.`, pages: (p, l) => `Estimated length about ${p} pages; the limit is ${l} pages (the official template at its font size decides).`,
        consortium: (n, c) => `${n} organisations from ${c} countries.`, consortiumHE: (n, c) => `${n} organisations from ${c} countries named. Most Horizon Europe topics need at least 3 independent organisations from 3 different EU Member States or Associated Countries; check the topic's conditions.`,
        consortiumEP: (mo, mc, n, c) => `The action needs at least ${mo} organisations from ${mc} different countries (EU Member States or third countries associated to the Programme); ${n} from ${c} countries are named.`,
        consortiumCall: (mo, mc, n, c) => `The call needs at least ${mo} independent legal entities from ${mc} different countries; ${n} with ${c} confirmed countries are named (partners to be confirmed do not count).`,
        consortiumUnknown: (n) => `The call's conditions on the number of partners and countries could not be read from its documents. The draft has ${n} participants; check the minimum in the call document.`,
        durationGuide: (m, r) => `Duration ${m} months: within the Programme Guide's durations for this action (${r} months).`,
        durationGuideOff: (m, r) => `Duration ${m} months: the Programme Guide gives ${r} months for this action.`,
        consortiumEU: (m, n) => `The call needs at least ${m} applicants from EU Member States; ${n} named so far (associated countries such as Serbia are eligible but are not EU Member States).`,
        dmp: (id, m) => `Data management plan: ${id}, month ${m}.`, dmpMissing: "No data management plan deliverable by month 6 (required for funded proposals).", pmWp: (id) => `Project management work package: ${id}.`, pmWpMissing: "No project management work package (the template advises one).",
        overMax: (a, m) => `The requested amount ${a} EUR is above the call's ${m} EUR per project.`, lumpSum: (a) => `Lump sum: ${a} EUR.`, lumpSumMissing: (l) => `Choose one of the lump sums: ${l.join(", ")} EUR.`,
        duration: (d, a, b) => `Duration ${d} months (allowed ${a} to ${b}).`, durationMissing: (a, b) => `Set the duration (${a} to ${b} months).`, split: (n, a) => `The ${n} amounts add up to the lump sum of ${a} EUR.`, splitOff: (s, a) => `The amounts add up to ${s} EUR, not ${a} EUR.`,
        fieldMissing: "Choose the field (school, VET, adult, youth or higher education).", tbc: (n) => `${n} place(s) marked "to be confirmed" need your input.`, noTbc: "Nothing is marked \"to be confirmed\"." } },
    pwTitle: "Premium access", pwTitleFree: "Free trial", pwLede: "You have used your free idea generation. Premium access unlocks further idea generation, the detailed proposal PDF and the Erasmus+ evaluation.",
    pwFreeLeft: (n) => `You can generate project ideas ${n === 1 ? "once" : n + " times"} for free. The detailed proposal PDF and the Erasmus+ evaluation need premium access.`,
    pwAskEarly: "Ask for premium access now", pwAsk: "Request access", pwAskDone: "Request sent. The administrator has been notified.",
    pwSent: (t) => `Request sent ${t}. Access is activated by the administrator after the payment is confirmed.`,
    pwHowPay: "How to pay", pwNoInstructions: "The administrator will contact you with payment details.",
    pwRef: "Payment reference or note (optional)", pwPaidBtn: "I have paid", pwPaidDone: "Thank you. The administrator will check the payment and activate access.",
    pwPaid: (t) => `Payment reported ${t}. Waiting for the administrator to confirm it.`,
    pwStatus: { rejected: "Your last request was declined", revoked: "Your premium access was revoked", expired: "Your premium access has expired" },
    working: "Working…", loadingPage: "Loading…", op: { uploading: "Uploading", reading: "Reading the document", ocr: "Recognising text (OCR)", analysing: "Analysing with AI", researching: "Reading the website", generating: "Generating with AI", drawing: "Drawing the PDF", saving: "Saving", checking: "Checking against the official text", translating: "Translating to English", completed: "Done", failed: "Failed" },
    trT: "English copy for matching", trLede: "Call texts are in English, so text written in another language is matched through an English copy. The copy below is a machine translation, used only for matching: your original text stays the profile record. You can correct the copy; your edits are kept and never replaced by a new automatic translation.",
    trMachine: (m, t) => `Machine translation${m ? " (" + m + ")" : ""}, ${t}`, trEdited: (t) => `Edited by you, ${t}`, trStaleAuto: "Made from an earlier version of the text, so it is not used for matching until it is translated again.", trStaleEdited: "The original text has changed since you edited this copy. Check that it still matches.",
    as: { title: "Profile assistant", lede: "Writes the missing parts of your profile from your statute or other documents and from your website. Pick a question, check the answer, then add it to the profile with one click.",
      loadingSrc: "Looking for your sources…", srcH: "Sources the assistant uses", srcOk: "confirmed as yours by a member", srcAuto: "matched automatically by its own legal-name evidence (not confirmed by a member)", srcReviewAuto: "matched automatically before the current checks: needs your review", srcHeld: (p) => `confirmed as yours by a member; ${p.includes(",") ? "parts" : "part"} ${p} held back`, srcNo: "not confirmed as yours: not used", srcRelated: "marked as another organisation: not used", isOurs: "It is ours", notOurs: "Not ours", unsupportedS: "Sentences the sources do not support:", excluded: (n) => `${n} source${n === 1 ? " was" : "s were"} not used because ${n === 1 ? "it is" : "they are"} not confirmed as your organisation's own.`, chars: (n) => `${n} characters`, forget: "Remove from this browser", noDocs: "No document yet. Add your statute here or on the Documents page.",
      website: "Website", noSite: "no address in the profile", addDoc: "Add a document (statute)", docNote: "PDF, scan, DOCX or TXT. The text is kept only in this browser on this device.", docAdded: (n) => `${n} was added. Read and check it so the assistant can use it.`, srcUsable: "read and confirmed as yours by a member", srcUsableAuto: "read and matched automatically by its title or legal-name field (not confirmed by a member)", srcHeldAuto: (p) => `matched automatically (not confirmed by a member); ${p.includes(",") ? "parts" : "part"} ${p} held back`, srcNeedsReview: "read, but not identified by its own title or legal-name field: needs your review on the Documents page: not used", srcMismatch: "read: it names another organisation (rejected): not used", srcNotRead: "not read and checked yet: not used", srcUndecided: "read, waiting for your decision on the Documents page: not used", srcIncomplete: "not every part was read: not used", srcReread: "read before the current checks: read it again to use it", srcCheckFailed: "status not checked here: a question checks it again before using it", srcUnknown: "status not recognised: read it again to use it", srcCheckNote: "The status of these sources could not be checked here. Earlier results are not shown and nothing is confirmed. A question checks its sources again and uses only those the server confirms.", srcReview: "your organisation's identity details changed: decide again on the Documents page", srcUnavailable: "document checks are not available on this server right now (no document key): not used", srcInvalid: "this reading can no longer be checked (the server's document key changed): read it again to use it", srcHeldAll: "every part of this document is held back until you approve one on the Documents page: not used", exclOther: "Sentences about another organisation, or that do not show clearly which organisation they are about, were left out.", exclLimit: "Some passages were left out: the assistant checks at most 16,000 characters from at most 6 documents per question. Ask about fewer documents at a time.", srcPartial: (n, t) => `only the first ${n} of ${t} characters were read; the rest is not used`, readNow: "Read and check", openDocs: "Decide on the Documents page", recheck: "Check again", chooseSent: "Choose the sentences the assistant may use", chooseLede: "The assistant uses a sentence of this document only after you allow it, one sentence at a time. A sentence that is not shown to be about your organisation cannot be allowed.", allow: "Allow", allowed: "Allowed: the assistant may use this sentence.", withdraw: "Withdraw", withdrawn: "Withdrawn.",
      missingH: (n) => `Questions for the ${n} empty ${n === 1 ? "field" : "fields"} of your profile`, all: (n) => `Answer all ${n}`, cost: "Answers for empty fields do not use your daily AI actions; your own questions use 1 each.", noneMissing: "Every free-text field of the profile is filled. You can still ask your own question.",
      askLbl: "Your own question about the organisation", askPh: "For example: Which target groups do we work with?", ask: "Ask",
      writing: (q) => `Writing the answer to “${q}” from your sources…`, writingN: (i, n, q) => `${i} of ${n}: ${q}`, ready: "The answer is ready: check it, edit if needed and add it to the profile.", notEnoughShort: "Your sources do not answer this question.",
      allDone: (k, n) => `${k} of ${n} answers written. Check them below, then add them to the profile.`, notEnough: "Your sources do not contain enough to answer this.", unsupported: "None of the quotes was found in the sources: check this answer against your documents before adding it.",
      gaps: "Not in the sources:", quotes: (f, n) => `Supporting quotes (${f} of ${n} found in the sources)`, found: (s) => `found in ${s}`, notFound: "not found in the sources", sources: "Sources",
      add: (f) => `Add to profile: ${f}`, added: "Added to the profile", again: "Write again", remove: "Remove", addAll: (n) => `Add all ${n} answers to the profile`, saving: "Saving to the profile…",
      saved: (list) => `Added to the profile: ${list}.`, editFirst: "Edit on the Profile page", skipped: (list) => `Not replaced, because they were filled in the meantime: ${list}.`, noSources: "Add a document or a website address first." },
    trNone: "No English copy yet: matching uses the original text.", trRun: "Translate now", trSave: "Save copy", trSaved: "Copy saved.", trCleared: "Copy removed; the next save makes a machine translation again.", trDone: (n) => `English copy made for ${n} field(s).`, trNothing: "Every field already has an English copy.", trFailed: "The translation could not be made, so the original text is shown:", trPartial: (list) => `Not translated this time: ${list}. The original text is shown for them; press Translate now to try again.`, trShown: "machine translation", trOrigTip: "Original: ", trWaiting: "original; translation pending", trMaking: "Translating the profile texts…", trDoneAll: "The profile texts are shown in English.", trPendingN: (list) => `Not yet in English: ${list}.`,
    trUse: "Used for matching", trOrig: "Original text",
    adminTitle: "Administration", auAgents: "Use by function today", auAgentsNote: "Workers AI neurons count only for the Workers AI share; tokens count for every provider. Each row is the sum of the model requests made for that function.", auFn: "Function", auAg: { extract: "Reading documents", research: "Reading websites", ideas: "Project idea generation", fit: "Fit explanation", proposal: "Detailed proposal", evaluate: "Evaluation against call criteria", official: "Official eligibility check", translate: "Translations", assistant: "Profile assistant", improve: "Revising ideas below the threshold", project: "Project Generator: developing own projects", other: "Other" }, auTitle: "AI usage today", auRefresh: "Refresh", auProvider: "Provider and model", auUsed: "Used", auBudget: "Daily budget", auOfBudget: "Of budget", auReq: "Requests",
    auLede: (d, r, s) => `UTC day ${d}. Allowances reset at ${r} (Belgrade time). The site stops each provider at its budget and moves to the next one; the workspace may use at most ${s}% of each budget, so the public assistant keeps working.`,
    auMsgs: (v, l) => `assistant messages from ${v} visitors (limit ${l} per visitor)`, auActions: (u, l) => `workspace AI actions by ${u} users (limit ${l} per user)`, auRequests: "AI requests in total",
    auNeurons: "neurons", auTokens: "tokens", auFree: (f) => `free tier ${f}`, auCached: (n, t) => `${n} answer${n === 1 ? "" : "s"} came from stored results today (${t} tokens the providers did not have to serve).`, auCacheCol: "From stored results", auOff: "not configured", auUsers: "Workspace AI actions per user", auWeek: "Last 7 days", auDay: "Day (UTC)", admLede: "Premium access requests, users and subscription settings. Changes take effect immediately.",
    admSt: { none: "No request", pending_payment: "Pending payment", payment_submitted: "Payment submitted", active: "Active", rejected: "Rejected", revoked: "Revoked", expired: "Expired" },
    admFilter: "Filter requests", admOpen: "Waiting", admAll: "All, with history", admRequests: "Access requests", admUsers: "Users",
    admWhen: "Requested", admUser: "User", admPlanCol: "Plan", admStatus: "Status", admJoined: "Joined", admRuns: "Idea runs",
    admPaidAt: (t) => `paid ${t}`, admRef: "Reference", admOld: "older request", admGranted: (d) => `granted ${d}`, admEnds: (d) => `ends ${d}`,
    admMailed: "admin e-mail sent", admNotMailed: (e) => `admin e-mail not delivered to every address (${e})`, admBy: (e) => `by ${e}`,
    admSetup: "Setup for paid access", admSetupOk: "E-mail notifications and payment settings are complete.",
    admMailOff: (m) => `Admin e-mails are not sent: set ${m} in Cloudflare (Workers & Pages → eligiblecalls → Settings → Variables and Secrets), then redeploy.`,
    admMailFrom: (f) => `Sender: ${f}. With Resend's test sender (onboarding@resend.dev) e-mails reach only the Resend account's own address; verify a domain in Resend to write to other addresses.`,
    admPayOff: "No payment instructions yet: users who ask for access are told that the administrator will contact them.",
    admUnpriced: (n) => `Plans without a price: ${n}.`,
    admWaiting: (n, m) => `${n} request${n === 1 ? "" : "s"} waiting${m ? `, ${m} without an admin e-mail` : ""}.`,
    admResend: "Send the admin e-mail again", admResent: "Admin e-mail sent.", admResendFail: (e) => `Admin e-mail not sent: ${e}`,
    admManage: "Manage", admNote: "Note (shown to the user)", admDays: "Days of access (empty = default)",
    admApprove: "Approve and activate", admMarkPaid: "Mark as paid", admReject: "Reject", admRevoke: "Revoke", admExpire: "Mark expired", admGrant: "Grant access",
    admDone: "Saved.", admSave: "Save settings", admCsv: "Download users (CSV)",
    admSettings: "Subscription settings", admSettingsLede: "Plans and prices are shown to users as written here. No price is built into the code.",
    admFree: "Free idea generations per user", admDaysDefault: "Default days of access (empty = until revoked)",
    admPlan: "Plan", admPlanId: "Code", admPlanName: "Name", admPlanPrice: "Price (as shown)", admPricePh: "e.g. 49 EUR per year", admPlanDesc: "Description", admAddPlan: "+ Add plan",
    admPay: "Payment instructions shown after a request (bank account, reference format)",
    errors: { plan_in_use: "The plan can no longer be completed automatically: parts of the application are already written from it.", document_not_read: "Read and check this document first (on the Documents page, or with “Read and check” here).", no_attested_sentences: "No sentence of the chosen sources is allowed yet. Choose the sentences the assistant may use (assistant sources) or allow a value's sentence on the Documents page.", website_not_read: "Read the website first (Documents page, “Read a website”); then decide on that reading.", not_attestable: "This sentence cannot be allowed: it is not one sentence of this reading that is about your organisation.", one_sentence: "Allow one whole sentence at a time.", unsupported_answer: "This answer is not supported by the sentences it was written from; edit it into your own text or ask again.", assistant_text: "This text comes from an assistant answer: confirm the answer itself, or write your own text.", idempotency_key_reused: "This request was already used for something else; try again.", role_changed: "Your role in this organisation changed; nothing was saved.", stale_artifact: "This was made before the trust update; generate it again.", identity_review: "Your organisation's identity details changed: decide again whether this document is about your organisation.", run_closed: "This reading of the document is already finished. Upload the document again.", part_already_read: "This part of the document was already read.", run_other_document: "This part does not belong to the document being read. Upload the document again.", run_part_count: "This part does not belong to the document being read. Upload the document again.", bad_run: "This part does not belong to the document being read. Upload the document again.", run_busy: "Another part was saved at the same time. Try again.", document_incomplete: "Not every part of this document was read (the upload was interrupted). Upload the document again.", conflict_confirm_individually: "This value comes from a part of a document about another organisation. Confirm it on its own, with its own button.", not_decided: "Decide first whether this document is about your organisation.", no_sources: "Add a document or a website address first.", org_changed: "The organisation changed while the question was being answered. Ask again here; nothing from the other organisation is shown.", no_confirmed_sources: "None of the selected sources is confirmed as your organisation's own. Confirm them under “Sources the assistant uses”.", no_own_sentences: "The selected passages are about another organisation, or do not show clearly which organisation they are about, so they were not sent to the assistant.", assist_limit: "Your organisation has used today's profile assistant answers. They reset at midnight UTC.", no_official_text: "There is no official text for an AI check of this call.", no_criteria: "The award criteria of this call are not in our data, so the idea cannot be evaluated here.", too_many_reports: "This organisation has reached 200 saved reports. Delete older ones first.", too_large: "This report is too large to save.", premium_required: "This needs premium access. See Premium access on the Project Generator page.", no_open_request: "There is no open access request. Request access first.", signin: "Please sign in.", role: "Your role does not allow this.", not_found: "Not found, or you do not have access.", email: "Enter a valid e-mail address.", terms: "Please accept the privacy notice.", verification: "The bot check failed. Reload the page and try again.", too_many: "Too many requests for today. Try again tomorrow.", email_unavailable: "Sign-in e-mails cannot be sent right now.", ai_user_limit: "You have used today's AI actions. They reset at midnight UTC.", ai_resting: "The AI allowance for today is used up. It resets at midnight UTC.", ai_busy: "The AI service is busy. Try again in a minute.", ai_unavailable: "The AI service did not answer. Try again later.", ai_bad_answer: "The AI answer could not be read. Try again.", not_below: "This idea is not below the threshold, so it is not revised.", revision_limit: "This idea has already been revised twice. Generate a new idea for the call instead.", url_invalid: "Enter a public web address (https://…).", robots_disallow: "The site's robots.txt does not allow automated reading of this page.", page_unavailable: "The page could not be opened.", pdf_upload_instead: "This address is a PDF: download it and upload it as a document.", unsupported_type: "This address is not a web page.", page_empty: "No readable text on this page.", text_too_short: "Too little text to analyse.", last_owner: "An organisation needs at least one owner.", transfer_ownership: "Make another member owner of your shared organisations first.", version_conflict: "Someone else saved the profile in the meantime.", too_many_orgs: "You have reached the number of organisations per account.", google_off: "Google sign-in is not set up on this site yet.", google_cancelled: "Google sign-in was cancelled.", google_state: "The sign-in took too long or was opened in another tab. Please try again.", google_failed: "Google sign-in failed. Please try again.", google_unverified: "Google has not verified this e-mail address.", email_login_off: "Sign-in by e-mail link is not available.", server_error: "Something went wrong on the server.", setup_allowance_used: "Today's setup allowance for this organisation is used. The rest is read tomorrow; your daily AI actions are not used.", csrf: "The request was blocked as cross-site. Reload the page.", db_unavailable: "The database is not connected.", network: "No connection to the server.", ideas_limit: "Your organisation has used today's idea generations. Try again tomorrow.", no_calls: "None of the selected calls is open to your organisation.", profile_incomplete: "Complete the profile first: name, type, country and a description.", data_unavailable: "The call data could not be read. Try again later." },
  },
  sr: {
    title: "Analiza organizacije", orgSwitch: "Organizacija", lede: "Profil vaše organizacije, proveren u odnosu na sve otvorene pozive na Eligible Calls.",
    signinTitle: "Prijava na analizu organizacije", signinLede: "Napravite profil svoje organizacije, proverite podobnost za otvorene pozive i sačuvajte rezultate. Prijavite se Google nalogom: Eligible Calls od Google-a dobija samo vašu e-mail adresu, nikada lozinku.",
    google: "Prijava preko Google naloga", acceptFirst: "Prvo označite polje o privatnosti.", orEmail: "Ili dobijte link za prijavu e-poštom",
    inviteNote: "Dobiće pristup kada se prijave Google nalogom sa ovom adresom.",
    email: "E-mail adresa", sendLink: "Pošalji link za prijavu", accept: (url) => `Saglasan/saglasna sam da Eligible Calls čuva moju e-mail adresu i profil organizacije radi pružanja ove usluge, kako je opisano u <a href="${url}">obaveštenju o privatnosti</a>.`,
    news: "Povremeno mi šaljite vesti o novim pozivima (nije obavezno; možete se odjaviti u svakom trenutku).",
    linkSent: "Proverite poštu: link važi jednom i ističe za 20 minuta.", devLink: "Lokalni razvoj: e-mail se ne šalje. Koristite ovaj link:",
    continueTitle: "Završite prijavu", continueBtn: "Nastavi", linkInvalid: "Ovaj link više ne važi (već je iskorišćen ili je istekao). Zatražite novi.",
    createTitle: "Napravite organizaciju", createLede: "Počnite od naziva. Profil možete popuniti ručno, iz dokumenata ili sa veb-sajta.", orgName: "Naziv organizacije", create: "Napravi",
    nav: { overview: "Pregled", setup: "Brzo podešavanje", profile: "Profil organizacije", documents: "Dokumenti i izvori", matching: "Provera podobnosti", ideas: "Generator projekata", evaluation: "Kriterijumi ocenjivanja", reports: "Sačuvani izveštaji", settings: "Podešavanja" },
    soon: "sledeća faza", newOrg: "+ Nova organizacija", signOut: "Odjava",
    appQuote: "Tekst poziva", appSourceList: "Izvor: spisak vrsta podnosilaca koji objavljuje davalac sredstava.", complete: "Popunjenost profila", analysed: "Analiziranih otvorenih poziva", high: "Visoka kompatibilnost (70%+)", eligibleN: "Podobni prema dostupnim podacima",
    missingTitle: "Podaci koji nedostaju", missingNone: "Sva polja važna za proveru su popunjena.", strengthsTitle: "Prednosti uočene u profilu",
    upcoming: "Predstojeći rokovi kompatibilnih poziva", none: "Još nema.", lastUpdate: (d, v) => `Verzija profila ${v}, sačuvana ${d}.`, recentRuns: "Poslednja izdvajanja",
    fillProfile: "Popunite profil", openMatching: "Svi rezultati",
    save: "Sačuvaj profil", saved: (v) => `Sačuvano kao verzija ${v}.`, unsaved: "Nesačuvane izmene", conflict: "Neko drugi je u međuvremenu sačuvao profil. Učitajte ponovo da biste videli njegovu verziju; vaše izmene ostaju u formularu.", reload: "Učitaj ponovo", savedMerged: "Podaci sačuvani u međuvremenu (iz dokumenta, sa veb-sajta ili od drugog člana) su zadržani, a vaše izmene su dodate.", conflictBusy: "Profil se upravo menja (dokument ili veb-sajt se još čita). Sačekajte trenutak i sačuvajte ponovo; vaše izmene ostaju u formularu.", conflictTitle: "Neko drugi je izmenio ova polja dok ste uređivali", conflictLede: "Pošto ste otvorili ovu stranicu, drugi član, dokument ili veb-sajt je sačuvao ova polja, a izmenili ste ih i vi. Ništa još nije sačuvano. Za svako polje izaberite koju vrednost zadržavate.", conflictTheirs: (v, t) => `Sačuvano u međuvremenu (verzija ${v}, ${t})`, conflictMine: "Vaša vrednost u formularu", keepTheirs: "Zadrži sačuvanu vrednost", keepMine: "Koristi moju vrednost", conflictSave: "Sačuvaj sa ovim izborom", conflictWait: "Nije sačuvano: u okviru ispod izaberite vrednost za svako polje.", savedKept: (l) => `Zadržano iz novije verzije: ${l}.`, emptyValue: "(prazno)",
    invalid: "Neka polja nisu ispravna; označena su ispod.", viewerNote: "Možete da pregledate ovu organizaciju. Menjati je mogu samo urednici i vlasnici.",
    sections: { identity: "Osnovni podaci", about: "Misija i aktivnosti", experience: "Iskustvo", capacity: "Kapaciteti i resursi", partners: "Partnerstva" },
    prov: { manual: "uneto ručno", document: "iz dokumenta", web: "sa sajta", assistant: "napisao asistent" }, unverified: "automatski popunjeno: proverite", verifiedBy: "odobreno",
    yes: "Da", no: "Ne", unknown: "Nije navedeno",
    docsTitle: "Dokumenti i izvori", docsLede: "Otpremite statut, rešenje o registraciji, godišnji izveštaj ili projektni dokument (i skeniran, na ćirilici ili latinici), ili navedite svoj sajt. Tekst se čita u vašem pregledaču, sa OCR-om za skenirane dokumente, i jednom šalje AI modelu; sama datoteka se ne čuva. Vrednosti sa jasnim dokazom popunjavaju prazna polja profila samo kada se izvor odnosi na vašu organizaciju: isti matični broj, isti registrovani naziv i sedište, ili vaša potvrda. Označene su izvorom i računaju se u usklađenost kada ih potvrdite. Vrednosti koje se razlikuju od profila prikazuju se da vi odlučite.",
    upload: "Izaberite dokument ili sken", reading: "Čitanje dokumenta…", sending: (i, n) => `Analiza dela ${i} od ${n}…`, jobOpen: "Pregledajte pronađene podatke", jobDocs: "Dokumenti i izvori", jobClose: "Zatvori", bgOpen: "Otvorite rezultat", bgView: "Idite na stranu", namesErr: "Nazive razdvojite tačkom i zarezom. Svaki naziv treba da ima bar dve reči ili da bude skraćenica od 3 do 8 velikih slova (na primer NSHC). Najviše 4 naziva.", namesHint: "Na primer naziv na engleskom, prevod ili skraćenica, razdvojeni tačkom i zarezom", jobBusy: "Dokument se još čita. Sačekajte da se završi, pa otpremite sledeći.", aiWait: (i, n, s) => `Deo ${i} od ${n}: dostignuto je ograničenje AI servisa po minutu, novi pokušaj za ${s} s…`, scanned: "Iz ove datoteke nije moguće pročitati tekst. Unesite podatke u profil ili pokušajte sa drugom kopijom dokumenta.",
    tooLong: (n, max) => `Dokument je dugačak: analizira se samo prvih ${max} delova (${n} znakova).`,
    aiLeft: (l, n, t) => `Preostale AI akcije danas: ${l} od ${n} (obnavljaju se u ${t})`, partCached: (i, n) => `Deo ${i} od ${n} je već pročitan: AI akcija nije potrošena.`,
    docNeeds: (n, l) => `Dokument ima ${n} delova i treba mu najviše ${n} AI akcija; danas vam je ostalo ${l}. Delovi koji su već pročitani ne troše akcije.`,
    docCached: (c, n) => `${c} od ${n} delova preuzeto je iz ranijeg čitanja istog teksta (bez AI akcija).`,
    docResume: "Do sada pročitani delovi su sačuvani: otpremite isti dokument ponovo posle obnavljanja i oni neće trošiti AI akcije.",
    webTitle: "Čitanje sa vašeg sajta", webLede: "Čitamo stranicu koju navedete i najviše dve povezane stranice o organizaciji („O nama“, „Misija“, „Projekti“) na istom sajtu, uz poštovanje robots.txt. Predlažu se samo podaci citirani sa tih stranica.", url: "Adresa sajta ili stranice", readSite: "Pročitaj sajt",
    review: "Pregled predloženih polja", reviewLede: "Uz svaku vrednost stoji rečenica iz koje je preuzeta. Vrednosti koje citat ne potvrđuje jasno, ili koje profil već ima, nisu označene; proverite ih sami. Liste se dodaju na ono što profil već ima.",
    field: "Polje", proposed: "Predložena vrednost", current: "Trenutna vrednost", evidence: "Citat iz izvora", conf: "Pouzdanost", found: "Citat pronađen u izvoru", notFound: "Citat NIJE pronađen u izvoru", valueNotInQuote: "Citat je pronađen, ali vrednost u njemu nije napisana", weakQuote: "Citat je pronađen, ali ne navodi jasno ovu vrednost", adds: (v) => `Dodaje: ${v}`, alreadyHas: "Već postoji u profilu", same: "Isto kao u profilu",
    apply: "Primeni označeno na profil", discard: "Odbaci", applied: (n) => `Polja dodata u profil: ${n}.`, runs: "Ranija izdvajanja", status: { review: "za pregled", applied: "primenjeno", discarded: "odbačeno" }, del: "Obriši", open: "Otvori",
    confL: { high: "visoka", medium: "srednja", low: "niska" }, dropped: (n) => `Uklonjeno predloženih vrednosti: ${n} (neispravne ili sa ličnim podacima).`, noQuote: (n) => `Izostavljene vrednosti bez citata iz izvora: ${n}.`,
    matchTitle: "Provera podobnosti", matchLede: (n, d) => `Provereno je ${n} otvorenih i najavljenih poziva u odnosu na profil vaše organizacije, prema podacima o pozivima od ${d}.`,
    mxStatusT: "Obavezna podobnost", mxStatus: "Da li možete da konkurišete? Država, vrsta organizacije, konzorcijum i uslovi pročitani iz zvaničnih dokumenata svakog poziva. Jedan neispunjen uslov čini poziv nepodobnim, bez obzira na procenat; uslov koji nije mogao da se proveri prikazan je kao za proveru.",
    mxScoreT: "Strateška usklađenost", mxScore: "Koliko poziv odgovara vašoj misiji, iskustvu, ciljnim grupama i kapacitetu. Pomaže vam da birate među pozivima za koje možete da konkurišete; nikada ne menja status.",
    legendL: { low: "Niska", medium: "Srednja", high: "Visoka" }, filtersT: "Filteri i redosled", resetF: "Poništi filtere", compatK: "Usklađenost", mreq: (p, v, f) => `${p} ispunjeno · ${v} za proveru · ${f} nije ispunjeno`,
    scoreLegend: "Usklađenost sa vašim radom: crvena 0–49%, žuta 50–69%, zelena 70–100%.", tierL: { high: "70–100%", medium: "50–69%", low: "0–49%" },
    notice: "Oba rezultata dobijena su primenom pravila na vaš profil i podatke o pozivu. Nisu pravna odluka niti verovatnoća finansiranja: uvek su merodavna zvanična dokumenta poziva.",
    fStatus: "Svi statusi", fProg: "Svi programi", fDl: "Bilo koji rok", dl30: "Narednih 30 dana", dl60: "Narednih 60 dana", dl120: "Narednih 120 dana", onlyHigh: "Samo 70%+", sortScore: "Redosled: kompatibilnost", sortDl: "Redosled: rok",
    showing: (n, m) => `${n} od ${m} poziva`, more: "Prikaži još", strengths: "Prednosti", problems: "Mogući problemi", missing: "Nedostajući podaci", next: "Sledeći korak", report: "Detaljna procena", official: "Zvanična stranica",
    deadline: "Rok", funding: "Iznos", notStated: "Uslov nije naveden", missingCall: "Profil sadrži podatke koje ova procena koristi za ovaj poziv.", perGrant: "po grantu", topicBudget: "ukupan budžet teme", programme: "Program", noCountry: "Dodajte državu i vrstu organizacije u profil: bez njih nijedan poziv ne može da se proveri.",
    statusL: { eligible: "Podobna prema dostupnim podacima", potential: "Moguće podobna: potrebna provera", ineligible: "Nije podobna: obavezan uslov nije ispunjen", insufficient: "Nedovoljno podataka" },
    bandOff: "Nije podobna: samo tematska sličnost", offNote: "Ovaj poziv nije podoban za vašu organizaciju: obavezan uslov nije ispunjen. Procenat pokazuje samo koliko je tema poziva bliska vašem radu i ne menja podobnost.",
    bandL: { high: "Visoka kompatibilnost", medium: "Srednja kompatibilnost", excellent: "Odlična kompatibilnost", strong: "Velika kompatibilnost", moderate: "Umerena kompatibilnost", low: "Niska kompatibilnost", verylow: "Veoma niska kompatibilnost" },
    repA: "Ukupna procena", mandT: "Obavezna podobnost: da li možete da konkurišete?", stratT: "Strateška usklađenost: koliko poziv odgovara?", stratWhat: "Ponderisana usklađenost poziva sa vašom misijom i oblastima rada, iskustvom, ciljnim grupama, kapacitetom i partnerstvima. Država i vrsta organizacije nisu deo nje: one određuju status.", offT: "Zvanična dokumentacija o podobnosti", offLede: "Obavezni uslovi iznad koji su označeni kao zvanični dokument poziva potiču iz ovog izvora. Eligible Calls čita deo o podobnosti iz dokumenta poziva (ili sa stranice finansijera) i čuva citiranu rečenicu za svaki uslov.", offPub: "Izdavač", offDoc: "Dokument", offPublished: "Objavljeno", offVerified: "Poslednja provera", offNone: "Za ovaj poziv se ne čita zvanični dokument o podobnosti.", aiT: "AI provera prema zvaničnom tekstu", aiLede: "AI navodi svaki obavezan uslov iz zvaničnog teksta, citira ga i proverava vaš profil. Zadržavaju se samo uslovi čiji je citat pronađen u zvaničnom tekstu; rezultat koji se ne oslanja na popunjeno polje profila prikazuje se kao za proveru. Rezultati se računaju u status podobnosti. Provera se pokreće sama kada urednik prvi put otvori izveštaj o ovom pozivu; posle izmene profila pokrećete je dugmetom „Proveri ponovo“.", aiRun: "Proveri profil prema zvaničnom tekstu", aiRerun: "Proveri ponovo", aiStale: (v) => `Urađeno na osnovu verzije profila ${v}; profil se od tada promenio. Ponovite proveru da biste ažurirali status.`, aiStalePolicy: "Urađeno pre važećih pravila o tome koje se vrednosti profila računaju (vrednosti iz dokumenata, sa sajtova, od asistenta i liste ranijeg obrasca profila sada se računaju tek kada ih potvrdite). Ne koristi se za status iznad. Ponovite proveru da biste je ažurirali.", aiNoText: "Za ovaj poziv nema zvaničnog teksta za AI proveru.", aiApplies: { applicant: "podnosilac", coordinator: "koordinator", consortium: "konzorcijum", all: "svi učesnici" }, aiMade: (t) => `Provereno ${t}`, aiCounts: "Ovi rezultati se računaju u status iznad.", aiFix: (b, n, r, eu) => ({ list: eu ? `${n} je država članica EU: uslov o državi je ispunjen.` : `${n} nije država članica EU, ali se nalazi na zvaničnoj listi zemalja učesnica ovog programa${r ? " (" + String(r).replace(/\.$/, "") + ")" : ""}: uslov o državi je ispunjen. Ostali uslovi poziva proveravaju se posebno.`, restrict: `Država ${n} se nalazi na zvaničnoj listi zemalja učesnica programa${r ? " (" + String(r).replace(/\.$/, "") + ")" : ""}, ali citirani tekst možda ograničava ovaj poziv na navedene zemlje ili na države članice EU, ili postavlja pravilo za jednu ulogu: proverite to u dokumentu poziva.`, security: `Država ${n} se nalazi na zvaničnoj listi zemalja učesnica programa${r ? " (" + String(r).replace(/\.$/, "") + ")" : ""}. Ovaj uslov se odnosi na kontrolu, vlasništvo ili bezbednost, a ne na državu u kojoj je vaša organizacija osnovana: proverite ga u dokumentu poziva.`, consortium: `Država ${n} se nalazi na zvaničnoj listi zemalja učesnica programa${r ? " (" + String(r).replace(/\.$/, "") + ")" : ""}. Ovaj uslov se odnosi na sastav konzorcijuma: ispunjen je kada partneri čine propisani sastav.`, unclear: `Država ${n} se nalazi na zvaničnoj listi zemalja učesnica programa${r ? " (" + String(r).replace(/\.$/, "") + ")" : ""}, ali iz ovog teksta nije jasno da li je uslov ispunjen: proverite to u dokumentu poziva.` })[b] || "", aiCoordOnly: "Ovaj uslov važi samo za koordinatora: vaša organizacija i dalje može da učestvuje kao partner.", aiWas: (s) => `Tumačenje AI modela, zamenjeno listom: ${s}`, aiFixSummary: "Rezime AI modela nije prikazan: zasnivao se na tumačenju uslova o državi koje zvanična lista zemalja učesnica programa ispravlja.", repB: "Provereni uslovi", repB2: "Kompatibilnost po dimenzijama", repC: "Prednosti organizacije", repD: "Nedostaci u podobnosti", repE: "Podaci koji nedostaju", repF: "Preporuke", roleT: "Moguća uloga", roleC: "Koordinator", roleP: "Partner", roleV: { yes: "moguće", no: "nije moguće", check: "za proveru", na: "ne primenjuje se" },
    requirement: "Uslov", result: "Rezultat", basis: "Osnov", weight: "Ponder", part: "Ocena",
    resL: { pass: "Ispunjen", fail: "Nije ispunjen", warn: "Mogući problem", unknown: "Za proveru", missing: "Nedostaju podaci u profilu" },
    srcL: { official: "zvanični dokument poziva", "official-ai": "zvanični dokument, AI provera", "programme-list": "lista zemalja učesnica Evropske komisije", call: "tekst poziva", source: "izvor poziva", derived: "pravila Eligible Calls nad tekstom poziva", "call-rule": "citiran zvanični tekst", none: "izvorni podaci" },
    capNote: "Ocena je ograničena jer poziv ima malo dodirnih tačaka sa vašim oblastima i ciljevima.",
    geoCapNote: (r) => `Ocena je ograničena na 60: aktivnosti poziva odvijaju se u regionu ${r}, a profil ne navodi partnere ni rad tamo.`,
    genIdea: "Generiši ideju projekta", genIdeaNote: "Otvara Generator projekata sa izabranim ovim pozivom i počinje pisanje ideje.",
    genIdeaNotOpen: "Ovaj poziv nije među pozivima otvorenim za vašu organizaciju, pa za njega ne može da se generiše ideja.",
    assessedAt: (d, v, g) => `Procenjeno ${d} na verziji profila ${v} i podacima o pozivima od ${g}. Procena se ponovo računa pri svakoj izmeni profila ili podataka o pozivu.`,
    explain: { eligible: "Nijedan obavezan uslov nije prekršen prema dostupnim podacima i svi provereni uslovi su ispunjeni.", potential: "Nijedan obavezan uslov nije prekršen, ali neke treba proveriti u dokumentu poziva ili dopuniti profil.", ineligible: "Najmanje jedan obavezan uslov nije ispunjen. Ocena kompatibilnosti je samo informativna.", insufficient: "Za proveru podobnosti potrebni su država i vrsta organizacije." },
    dims: { orgType: "Vrsta i pravni status organizacije", country: "Država i geografska podobnost", objectives: "Usklađenost sa ciljevima poziva", experience: "Iskustvo i prethodni projekti", targetGroups: "Ciljne grupe i korisnici", capacity: "Operativni i administrativni kapacitet", partnerships: "Partnerstva i međunarodna saradnja" },
    evalTitle: "Kriterijumi ocenjivanja", evalLede: "Kako se predlozi boduju, prema zvaničnim dokumentima: Opšti aneks D programa Horizont Evropa, dokument svakog poziva, stranica finansijera i Vodič kroz program Erasmus+. Podobnost (smemo li da konkurišemo?) i kvalitet (da li bi ocenjivači dobro ocenili predlog?) su odvojena pitanja: podobna organizacija i dalje može podneti slab predlog.",
    evalTabCalls: "Po pozivu", evalCallsNote: "Vaši otvoreni pozivi, najkompatibilniji prvi. Kriterijumi su navedeni na engleskom, jeziku zvaničnih dokumenata; merodavna su dokumenta samog poziva.", progL: "Program",
    evalShowIneligible: "Prikaži i pozive na koje ne možete da konkurišete", evalCount: (n, k) => `Poziva: ${n}; za ${k} kriterijumi su prikazani ovde, za ostale poziv navodi gde se nalaze.`,
    kindL: { framework: "Opšti aneks D", document: "Dokument poziva", page: "Stranica finansijera", pointer: "Videti poziv", erasmus: "Vodič kroz program Erasmus+" }, openReport: "Detaljan izveštaj",
    critNone: "Nema podataka o kriterijumima ocenjivanja za ovaj poziv.", critLang: "Tekst kriterijuma je mašinski preveden sa engleskog; merodavan je zvanični tekst (pređite mišem preko teksta za original).", fromCallPage: "Posebno za ovaj poziv (stranica poziva):",
    critFromAnnex: (row) => `Opšti aneks D programa Horizont Evropa, red „${row}“.`, heAnnex: "Opšti aneks D", critFromDoc: "Odeljak „Award criteria“ dokumenta poziva", callDoc: "Dokument poziva", evalForm: "Obrazac za ocenjivanje",
    critFromPage: (src) => `Stranica poziva (${src}), odeljak „How we will assess your application“.`, critPointer: "Kriterijumi nisu objavljeni u obliku koji ovaj sajt može da pročita. Nalaze se u dokumentima samog poziva.", critPointerNote: "Stranica poziva navodi gde su kriterijumi:",
    criterion: "Kriterijum", minPass: "Minimum", maxScore: "Maksimum", fullText: "Ceo tekst kriterijuma",
    scoreOf5: "ocena 0–5", iaWeight: "Uticaj se množi sa 1,5 za rangiranje (inovacione akcije)", heThresholds: "Svaki kriterijum 0–5 · prag 3 · ukupni prag 10 od 15", twoStageChip: "Poziv u dve faze",
    stage1Short: "1. faza", stage1Mark: "Ocenjuje se i u prvoj fazi poziva u dve faze (podebljano u aneksu)", stage1Note: "U prvoj fazi poziva u dve faze boduju se samo Izvrsnost i Uticaj, i to aspekti označeni sa „1. faza“, uz prag 4 za svaki.",
    heScoringTitle: "Ocene i pragovi", heTwoStageTitle: "Pozivi u dve faze", openCallsUsing: (n) => `Otvorenih poziva na Eligible Calls koji se ovako ocenjuju: ${n}.`,
    heOwn: "Akcije Marije Sklodovske-Kiri, Evropski istraživački savet, Evropski savet za inovacije, nagrade i neki pozivi partnerstava imaju sopstvene kriterijume; njihovi pozivi upućuju na njih u delu „Po pozivu“.",
    retrieved: (d) => `preuzeto ${d}`, repEval: "Kako se ovaj poziv ocenjuje", critNotice: "Pomoć za preliminarnu samoprocenu. Merodavni su program rada i dokumenta samog poziva.",
    guide: (y, v) => `Vodič kroz program ${y}, ${String(v).replace(/^Version (\d+) of /, "verzija $1 od ")}`, guideNotice: "Pomoć za preliminarnu samoprocenu. Ocenjivači boduju prema zvaničnom vodiču za godinu poziva; vodič je merodavan.", maxPts: (m, n) => `najviše ${m} bodova · ${n === null || n === undefined ? "bez pojedinačnog minimuma" : "najmanje " + n}`, totalMin: (n) => `Predlog mora imati najmanje ${n} bodova ukupno i najmanje navedeni minimum po svakom kriterijumu.`,
    rounds: "Rokovi u ovom vodiču (nacionalne agencije)", optional: "ako ga nacionalna agencija organizuje", where: "Prijava se podnosi Erasmus+ nacionalnoj agenciji vaše zemlje.", na: "Nacionalne agencije",
    ideasTitle: "Generator projekata", ideasLede: "Koncepti projekata koje vaša organizacija može da razvije, svaki vezan za otvoren poziv sa Eligible Calls. Piše ih AI model na osnovu sačuvanog profila i poziva koje izaberete; pozivi, rokovi, podobnost i ocene kompatibilnosti potiču iz podataka i pravila platforme.",
    ideasAi: "Predlog koji je napisao AI: proverite ga u dokumentaciji poziva pre nego što se na njega oslonite.", ideaPast: (d) => `Ova ideja sadrži datume koji su već prošli (${d}): izmenite ih pre upotrebe.`, ideaRegion: (r) => `Aktivnosti poziva odvijaju se u regionu ${r}, ali ova ideja ne smešta aktivnosti tamo. Generišite je ponovo ili je prilagodite pre upotrebe.`, ideasPick: "Pozivi za ideje", ideasPickNote: (n) => `Vaši najkompatibilniji otvoreni pozivi: podobni ili za proveru, sa ocenom od najmanje 50%. U jednom pokretanju može se koristiti najviše ${n}.`,
    ideasNoCalls: "Nijedan otvoren poziv još nema 50% kompatibilnosti sa profilom. Dopunite profil ili pogledajte stranicu provere podobnosti.", ideasNeed: "Za ideje profil mora imati naziv, vrstu organizacije, državu i opis, misiju ili ciljeve.",
    ideasGenerate: "Napravi ideje", ideasRegenerate: "Napravi nove ideje", ideasBusy: "Pišem po jednu ideju za svaki izabrani poziv… oko 20 sekundi po pozivu.", ideasUse: "Svaki izabrani poziv troši 1 od vaših dnevnih AI akcija. Novo generisanje zamenjuje ranije predloge koje niste sačuvali; sačuvane ideje ostaju.",
    ideasDone: (n, k) => `Napravljeno ideja: ${n} (izabranih poziva: ${k}).`, ideasZero: "Za izabrane pozive nije bilo moguće napraviti nijednu ideju.",
    ideasMissing: "Nema ideje za:", ideasRetry: "Da biste ponovo probali ove pozive, prvo sačuvajte ideje koje želite da zadržite: novo pokretanje zamenjuje nesačuvane predloge.",
    ideaWhy: { closed: "poziv je zatvoren", not_eligible: "organizacije iz vaše države ne mogu da konkurišu", unknown_call: "poziv više nije objavljen", too_many: "izabrano je više od 6 poziva", no_fit: "AI je utvrdio da organizacija ne može da učestvuje u ovom pozivu", incomplete: "odgovor AI modela je bio nepotpun", ai_bad_answer: "odgovor AI modela nije mogao da se pročita", ai_user_limit: "iskoristili ste današnje AI akcije", ai_resting: "današnja AI kvota je potrošena", ai_busy: "AI servis je bio zauzet", ai_unavailable: "AI servis nije odgovorio" },
    ideasNone: "Još nema ideja.", ideasSaved: "Sačuvane ideje", unconfirmed: "Pravilo za državu još nije provereno", srcRule: "Izvor pravila o državama", srcT: "Zvanični izvori i dokumenta", srcCall: "Stranica poziva", srcElig: "Tekst o podobnosti", srcCrit: "Kriterijumi ocenjivanja", srcForm: "Obrazac za prijavu", nextT: "Šta možete sa ovom idejom:", nextEval: "Ocenite prijavu", ideasWritten: "Vaši predlozi projekata", ideasMore: "Izaberite pozive i generišite nove ideje", ideasSuggested: "Najnoviji predlozi", ideasViewerNote: "Možete da čitate ideje. Urednici i vlasnici ih prave, čuvaju i dopisuju beleške.",
    ideaSavedChip: "Sačuvano", ideaSave: "Sačuvaj", ideaUnsave: "Ukloni iz sačuvanih", ideaNotes: "Beleške", ideaNotesSave: "Sačuvaj beleške", ideaNotesSaved: "Beleške su sačuvane.", ideaCompare: "Uporedi", ideaDelete: "Obriši",
    ideaF: { concept: "Koncept projekta", problem: "Problem koji se rešava", solution: "Predloženo rešenje", objectives: "Glavni ciljevi", targetGroups: "Ciljne grupe", activities: "Predložene aktivnosti", expectedResults: "Očekivani rezultati i uticaj", potentialPartners: "Mogući partneri", whyItFits: "Zašto ovaj projekat ima smisla", methodology: "Metodologija", workPlan: "Plan rada", impactPathway: "Put do uticaja", dissemination: "Diseminacija, eksploatacija i komunikacija", management: "Upravljanje, resursi i rizici" },
    fitExplainT: "Zašto ova procena", fitStrengths: "Šta se uklapa", fitWeak: "Šta je slabo ili nedostaje", fitImprove: "Kako povećati uklapanje", fitExplainRun: "Objasni ovu procenu", ideaCall: "Odgovarajući poziv", compatRule: "Kompatibilnost organizacije i poziva (pravila)", conceptFitL: "Uklapanje koncepta (AI procena)", fitTitle: "AI ocene (1–5)",
    fitL: { alignment: "Usklađenost sa pozivom", priorities: "Prioriteti programa", feasibility: "Izvodljivost", impact: "Mogući uticaj" },
    ideaStale: (v) => `Napravljeno na osnovu verzije profila ${v}; profil je od tada izmenjen.`, ideaClosed: "Ovaj poziv više nije otvoren.", ideaGen: (d, sc) => `Napravljeno ${d}; kompatibilnost tada ${sc}%.`,
    compareTitle: "Poređenje", compareHint: "Označite „Uporedi“ na dve ili tri ideje da ih vidite jednu pored druge.", compareMax: "Možete uporediti najviše tri ideje.", savedIdeasN: "Sačuvane projektne ideje",
    reportsTitle: "Sačuvani izveštaji", reportsSoon: "Čuvanje i izvoz izveštaja dolazi uz asistenta za ocenjivanje (sledeća faza). Procene se računaju uživo na stranici provere podobnosti.",
    settingsTitle: "Podešavanja", members: "Članovi", invite: "Dodajte člana preko e-mail adrese", role: "Uloga", roles: { owner: "Vlasnik", editor: "Urednik", viewer: "Posmatrač" }, add: "Dodaj",
    invited: "Pozvan (još nije registrovan)", remove: "Ukloni", leave: "Napusti ovu organizaciju", versions: "Istorija profila", changedF: "Izmenjena polja", by: "",
    account: "Vaš nalog", newsToggle: "E-mail vesti", deleteAccount: "Obriši moj nalog", deleteAccountNote: "Briše vaš nalog, sesije prijave i organizacije u kojima ste jedini član.", deleteAccountConfirm: "Da, trajno obriši moj nalog", cancel: "Otkaži", signedInAs: (e) => `Prijavljeni ste kao ${e}`,
    deleteOrg: "Obriši ovu organizaciju", deleteOrgNote: (n) => `Briše profil, njegovu istoriju i sve rezultate izdvajanja. Upišite naziv organizacije (${n}) da potvrdite.`, confirmDel: "Trajno obriši",
    savedReportsN: "Sačuvani izveštaji", goReports: "Otvori sačuvane izveštaje",
    repSaveTitle: "Sačuvajte ovaj izveštaj", repSaveLede: "Čuva ovu procenu kakva je sada, sa verzijom profila i datumom podataka o pozivu, da biste joj se vratili, kasnije je uporedili i preuzeli kao PDF.",
    repNote: "Napomena", repNotePh: "npr. razgovarano sa upravom, prijava u martu", repSave: "Sačuvaj izveštaj", repSaved: "Izveštaj je sačuvan.", repOpenSaved: "Otvori u Sačuvanim izveštajima",
    reportsLede: "Izveštaji o podobnosti sačuvani sa stranice provere. Svaki čuva procenu kakva je bila pri čuvanju; kolona Sada prikazuje današnju ocenu za isti poziv i profil.",
    reportsEmpty: "Još nema sačuvanih izveštaja. Otvorite poziv u odeljku „Provera podobnosti“ i kliknite na „Sačuvaj izveštaj“.", reportsSearch: "Pretraga po nazivu poziva i napomenama",
    repCsv: "Preuzmi spisak (CSV)", repColSaved: "Sačuvano", repColCall: "Poziv", repColScore: "Ocena tada", repColStatus: "Status tada", repColNow: "Sada",
    repCallGone: "Poziv više nije u objavljenim podacima.", repSavedAt: (t) => `Sačuvano ${t}`, repProfileV: (v) => `verzija profila ${v}`, repProfileNow: (v) => `(sada ${v})`, repDataDate: (d) => `podaci o pozivu od ${d}`,
    repNoteSave: "Sačuvaj napomenu", repNoteSaved: "Napomena je sačuvana.", repPdf: "Preuzmi izveštaj (PDF)", repDelete: "Obriši izveštaj", repDeleteConfirm: "Kliknite ponovo za brisanje",
    repChange: "Od čuvanja izveštaja", repThen: "Sačuvano", repNow: "Sada", repNewCheck: "nova provera", repSameResult: "Svi uslovi imaju isti rezultat kao pri čuvanju izveštaja.",
    repOpenCurrent: "Otvori trenutni izveštaj", repSavedVersion: "Sačuvani izveštaj", repPdfFooter: "preliminarna samoprocena, dokumentacija poziva ima prednost",
    goComplete: "Popunite prazna polja", goProfile: "Uredite profil", goList: "Prikaži pozive", goIdeas: "Otvori sačuvane ideje",
    missingHere: (n) => `Praznih polja: ${n}. Označena su ispod.`, orFromDocs: "Ili ih popunite iz dokumenta",
    ocrLoading: "Učitava se prepoznavanje teksta (OCR) za srpsku ćirilicu, latinicu i engleski. Prvi put traje malo duže.",
    readingPage: (i, n) => `Čita se strana ${i} od ${n}…`, ocrPage: (i, n) => `Prepoznaje se tekst na strani ${i} od ${n} (OCR)…`,
    ocrDone: (n) => `OCR je prepoznao tekst na stranama: ${n}.`, ocrLow: (n) => `Teško čitljivih strana: ${n}. Proverite popunjene vrednosti.`,
    ocrEmpty: "OCR u ovoj datoteci nije pronašao skoro nikakav tekst. Pokušajte sa oštrijim skeniranjem (najmanje 300 dpi) ili unesite podatke u profil.",
    ocrUnavailable: "Prepoznavanje teksta nije moglo da se učita. Proverite vezu i pokušajte ponovo.", badType: "Ova vrsta datoteke nije podržana.",
    uploadFormats: "PDF (tekstualni ili skeniran), JPG, PNG, TIFF, DOCX ili TXT. Čitaju se i ćirilica i latinica.",
    readingSite: "Čita se sajt…", filling: "Popunjava se profil…",
    notFilledYet: "Podaci iz ovog izvora još nisu uneti u profil.", fillNow: "Popuni profil",
    filledFrom: (s) => `Popunjeno iz: ${s}`, filledN: (n) => `Popunjenih polja: ${n}.`,
    conflictsN: (n) => `Vrednosti različitih od profila: ${n} (nisu menjane).`,
    notAppliedN: (n) => `Nesigurnih vrednosti koje nisu korišćene: ${n}.`,
    filledValue: "Vrednost sada u profilu", addedToList: "dodato na listu", replaced: (v) => `ranije: ${v}`,
    conflictsTitle: "Razlikuje se od profila", conflictsLede: "Profil već ima drugu vrednost. Ništa nije prepisano; izaberite koju zadržavate.",
    foundValue: "Pronađeno u izvoru", useFound: "Koristi pronađeno", keepCurrent: "Zadrži postojeće",
    notAppliedTitle: (n) => `Nesigurne vrednosti koje nisu korišćene (${n})`, useAnyway: "Ipak koristi",
    why: { conflicting_part: "Iz dela ovog dokumenta koji se ne slaže sa identitetom vaše organizacije: zadržano dok ne odobrite taj deo.", low_confidence: "Model nije bio siguran.", quote_not_found: "Navedeni citat nije pronađen u izvoru.", value_not_in_evidence: "Vrednost se ne pojavljuje u citatu.", weak_evidence: "Citat slabo potkrepljuje vrednost.", adds_to_confirmed_list: "Dodaje stavke na listu koju ste potvrdili. Dodajte ih sami ako su tačne.", other_organisation: "Navedena rečenica se odnosi na drugu organizaciju: nije dodato.", ownership_unclear: "Iz navedene rečenice se ne vidi jasno na koju se organizaciju odnosi. Dodajte je samo ako se odnosi na vašu." },
    idn: { stale: "Podaci o identitetu vaše organizacije (pravni naziv, matični broj, sedište ili država) promenjeni su posle potvrde ovog dokumenta. Odlučite ponovo da li se odnosi na vašu organizaciju.", reread: "Ovaj dokument je potvrđen pre sadašnjih provera, ili je ponovo pročitan. Odlučite ponovo da li se odnosi na vašu organizaciju.", held: "Zadržano: delovi ovog dokumenta koji se ne slažu sa identitetom vaše organizacije", heldLede: "Vrednosti i tekst iz ovih delova se ne koriste, i asistent ih ne dobija. Odobrite deo samo ako se odnosi na vašu organizaciju.",
      partState: { conflicting: "navodi identitet druge organizacije", unstated: "ne navodi identitet" }, part: (n) => `Deo ${n}`, approvePart: (n) => `Deo ${n} se odnosi na našu organizaciju`,
      title: "Na koju organizaciju se odnosi ovaj izvor?", lede: "Ništa iz ovog izvora nije dodato u profil. Ispod odlučite da li se odnosi na vašu organizaciju; podaci za poređenje (matični broj, registrovani naziv i sedište) prikazani su kao pomoć, ne odlučuju umesto vas. Posle vaše odluke svaka vrednost ulazi u profil tek kada je potvrdite.",
      src: "U izvoru", prof: "U profilu", legalName: "Registrovani naziv", registrationNumber: "Matični broj", registeredOffice: "Sedište", country: "Država", none: "nije navedeno",
      others: "Druge organizacije koje izvor pominje (one nikada ne dokazuju o kojoj je organizaciji reč):", rel: { brand: "brend", parent: "matično društvo", subsidiary: "zavisno društvo", predecessor: "prethodnik", successor: "pravni sledbenik", merger: "spajanje", partner: "partner", other: "drugo" },
      same: "To je naša organizacija", sameNote: "Ova odluka ništa ne dodaje u profil. Pronađene vrednosti su navedene ispod; svaka ulazi u profil tek kada je potvrdite.", related: "Povezana organizacija (vlasnik brenda, matično ili zavisno društvo)", different: "Druga organizacija",
      decided: { same: "Potvrdili ste da se ovaj izvor odnosi na vašu organizaciju. Vrednosti ispod potvrdite jednu po jednu.", related: "Označeno kao povezana organizacija: ništa nije dodato.", different: "Označeno kao druga organizacija: ništa nije dodato." }, matched: "Automatski prepoznato: naslov dokumenta ili polje s pravnim nazivom navodi vašu organizaciju. Nijedan član to nije potvrdio.", job: "Potvrdite o kojoj je organizaciji reč: ništa još nije dodato",
      r: { competing_identity: () => "Izvor kao svoj navodi i drugu organizaciju ili drugi matični broj, pa se ne vidi jasno na koju se organizaciju odnosi.", registration_owner_unclear: (p, s) => `Izvor navodi matični broj ${s}, ali ne kao broj organizacije na koju se odnosi.`, registration_not_comparable: (p, s) => `Matični brojevi ne mogu da se uporede: u profilu ${p}, u izvoru ${s}.`, registration_differs: (p, s) => `Matični broj se razlikuje: u profilu ${p}, u izvoru ${s}.`, country_differs: (p, s) => `Država se razlikuje: u profilu ${p}, u izvoru ${s}.`, legal_name_differs: (p, s) => `Registrovani naziv se razlikuje: u profilu ${p}, u izvoru ${s}.`,
        name_differs: (p, s) => `Izvor navodi naziv ${s}, a u profilu je ${p}. Sam naziv ne pokazuje o kojoj je organizaciji reč.`, name_similar_only: (p, s) => `Nazivi su slični (${p} / ${s}), ali sličan naziv ne dokazuje da je reč o istoj organizaciji.`,
        office_differs: (p, s) => `Sedište se razlikuje: u profilu ${p}, u izvoru ${s}.`,
        legal_form_differs: (p, s) => `Pravna forma se razlikuje: u profilu ${p}, u izvoru ${s}. Druga pravna forma (na primer AG i GmbH, ili fondacija i udruženje) znači drugo pravno lice.`,
        legal_form_unknown: (p, s) => `Naziv se poklapa (${p} / ${s}), ali pravna forma nije navedena na obe strane, pa sam naziv i sedište ne pokazuju da je reč o istom pravnom licu.`,
        registration_context_missing: (p, s) => `Matični brojevi se poklapaju (${p} / ${s}), ali isti broj može postojati u drugoj državi ili, u Nemačkoj, kod drugog registarskog suda: mora se poklapati i država${/^(HRA|HRB|VR|GnR|PR)/i.test(String(s)) ? " i sedište" : ""}.`,
        source_identity_inconsistent: (p, s) => `Delovi ovog izvora navode različite podatke o identitetu (${s}), pa sam izvor ne pokazuje na koju se organizaciju odnosi. Ništa iz njega se ne koristi dok ne odlučite.`,
        source_identity_missing: (p, s) => `Izvor nema izjavu o identitetu (registrovani naziv, broj, sedište); vrednosti ${s} potiču samo iz teksta pročitanog za profil i same ne mogu da potvrde identitet.`, register_division_inconsistent: (p, s) => `Izvor navodi ${s}. Nemačka društva (AG, GmbH) upisuju se u odeljak B registra (HRB), a ne A (HRA), pa ovaj broj verovatno pripada drugom pravnom licu iz iste grupe.`,
        source_states_no_identity: () => "Izvor ne navodi naziv, matični broj ni sedište pravnog lica na koje se odnosi.", profile_has_no_identity: () => "Profil još nema podatke sa kojima bi se izvor uporedio (registrovani naziv, matični broj, sedište).",
        not_enough_to_match: () => "Poklapa se najviše jedan podatak, što nije dovoljno da se utvrdi identitet.", name_changed_same_registration: (p, s) => `Isti matični broj, drugi naziv (${p} / ${s}): verovatno promena naziva.` } },
    cl: { staleReading: "Ovo čitanje je napravljeno pre važećih provera, pa njegove vrednosti ne mogu da se potvrde. Pročitajte izvor ponovo na ovoj strani; novo čitanje navodi vrednosti za potvrdu.", title: "Vrednosti pronađene u ovom izvoru", lede: "Ništa iz izvora ne ulazi u profil samo od sebe. Potvrdite svaku vrednost sa kojom se slažete, jednu po jednu; potvrđena vrednost se koristi za usklađenost i u AI obradi. Asistent za profil koristi rečenice tek pošto dozvolite svaku od njih.",
      loading: "Učitavanje vrednosti…", none: "Iz ovog čitanja nema vrednosti za potvrdu.", confirm: "Potvrdi ovu vrednost", replace: "Zameni moju trenutnu vrednost ovom", attest: "Dozvoli asistentu da koristi ovu rečenicu", attested: "Asistent može da koristi ovu rečenicu.",
      done: "Potvrđeno.", allDone: (n, name) => `Sve vrednosti iz izvora ${name} su potvrđene (${n}).`, showDone: (n) => `Prikaži potvrđene dokumente (${n})`, hideDone: "Sakrij potvrđene dokumente", state: { pending: "čeka vašu potvrdu", decision_required: "prvo odlučite da li se ovaj izvor odnosi na vašu organizaciju", rejected: "ne može da se potvrdi", stale: "pročitajte izvor ponovo" },
      reason: { other_organisation: "rečenica se odnosi na drugu organizaciju", quote_not_found: "citat nije pronađen u izvoru", held_part: "iz dela o drugoj organizaciji", malformed: "vrednost nije ispravna", newer_reading: "postoji novije čitanje", stale_reading: "pročitano po starijim pravilima", document_incomplete: "nisu pročitani svi delovi", seal: "čitanje ne može da se proveri", names_changed: "nazivi vaše organizacije su promenjeni", competing_organisation: "izvor navodi identitet druge organizacije; važe samo rečenice koje imenuju vašu organizaciju", none: "o ovom izvoru još nije odlučeno", different: "označili ste ovaj izvor kao drugu organizaciju", related: "označili ste ovaj izvor kao povezanu organizaciju", other_run: "odluka je doneta za drugo čitanje ovog izvora", legacy: "odluka je doneta pre važećih pravila", matched_not_member: "automatski upareno; član nije odlučio", no_admitted_name: "pravni naziv ili naziv vaše organizacije još nije potvrđen: prvo ga potvrdite u profilu", stale: "identifikacioni podaci vaše organizacije su promenjeni posle odluke", needs_review: "odluku treba ponovo pregledati" } },
    st: { quoteLegacy: "Sačuvano je iz:", otherQuote: "Ova vrednost se oslanja na navod o drugoj organizaciji, pa ne može da se potvrdi takva kakva je. Izaberite Zameni i sami upišite vrednost.", unverified: "nije potvrđeno: ne koristi se za usklađenost", confirm: "Potvrdi", replace: "Zameni", confirmed: "potvrdili ste", verified: "provereno", confirmAll: (n) => `Potvrdi sve (${n})`,
      note: (n) => `Vrednosti preuzete iz dokumenata, sa sajtova ili od asistenta (${n}) prikazane su u profilu, ali se ne koriste za usklađenost ni podobnost dok ih ne potvrdite.`, review: "Pregledajte u profilu",
      legacy: "sačuvala ranija verzija obrasca profila: potvrdite", unrecorded: "poreklo nije zabeleženo: potvrdite",
      earlier: "potvrđeno po ranijim pravilima za prepoznavanje rečenica vaše organizacije: potvrdite ponovo",
      legacyNote: (n) => `${n === 1 ? "Jednu listu je" : "Liste (" + n + ") je"} sačuvala ranija verzija obrasca profila, koja je mogla da zabeleži listu kao da ste je vi uneli i kada je niste menjali. ${n === 1 ? "Prikazana je" : "Prikazane su"} u profilu, ali se ne ${n === 1 ? "koristi" : "koriste"} za usklađenost ni podobnost dok ${n === 1 ? "je" : "ih"} ne potvrdite. Ništa nije uklonjeno.`,
      reviewTitle: "Proverite svaku vrednost i njen izvor pre nego što je potvrdite. Potvrđene vrednosti se računaju u usklađenost i podobnost kao izjava vaše organizacije.",
      confirmSel: (n) => `Potvrdi izabrano (${n})`, cancel: "Otkaži",
      conflict: (p) => `iz dela ${p} dokumenta čiji delovi navode različite organizacije`, confirmConflict: "Ipak potvrdi ovu vrednost",
      reviewConflict: (n) => `Vrednosti iz dela dokumenta o drugoj organizaciji (${n}) nisu uključene ovde: potvrdite svaku posebno u profilu.` },
    reviewProfile: "Proverite profil", autoNote: "Popunjena polja su označena izvorom i mogu se menjati.",
    runSummary: (f, c) => `popunjeno ${f} · za odluku ${c}`,
    evTitle: "Ocena prijave prema kriterijumima poziva (okvirna)", evLede: "Cela prijava se ocenjuje prema kriterijumima za dodelu poziva, kriterijum po kriterijum, onako kako su objavljeni u dokumentaciji tog poziva (Aneks D programa Horizont Evropa, dokument poziva, stranica finansijera o oceni ili Vodič kroz program Erasmus+). Ocena uz pomoć AI je samo okvirna; zvaničnu ocenu daju eksperti finansijera.",
    evCrit: (i, n, t) => `Kriterijum ${i} od ${n}: ${t}`, evNeedApp: "Ocenjuje se cela prijava, a ne kratka ideja. Napišite celu prijavu iznad, pa je ovde ocenite.",
    evNeedParts: (w, t) => `Prvo napišite preostale delove prijave (napisano: ${w} od ${t}).`, evStale: "Prijava je izmenjena posle ove ocene. Ocenite je ponovo da biste dobili ocenu sadašnjeg teksta.",
    evTbc: (n) => `Mesta u prijavi označena sa „potrebno potvrditi“: ${n}. Ocena ih računa kao podatke koji nedostaju; njihovo popunjavanje je obično najbrži način da se dobiju bodovi.`,
    evImprove: "Doradi prijavu na osnovu ove ocene", evImproveLede: "Prepisuju se delovi prijave koji su izgubili bodove, prema komentarima ocenjivača. Vaše činjenice, brojevi i izmene se zadržavaju; podaci koje platforma nema označavaju se sa „potrebno potvrditi“. Zatim se prijava ponovo ocenjuje.",
    evImproving: (i, n, t) => `Dorađuje se deo ${i} od ${n}: ${t}`, evImproved: (a, b, m) => `Prijava je dorađena i ponovo ocenjena: ${a} → ${b} od ${m}.`, evImproveStop: "Dorada je prekinuta. Već dorađeni delovi su sačuvani; ponovo pritisnite dugme da biste nastavili.",
    evWill: "Kriterijumi:", evCritList: (l) => `ocenjuje se ${l}`, evShown: "Prikazana ocena", evRerun: "Oceni ponovo", evShortDoc: "Kriterijumi poziva", evShortText: "Kriterijumi finansijera",
    evNoCriteria: "Kriterijumi za dodelu ovog poziva nisu u našim podacima (finansijer ih objavljuje samo u dokumentima koje ne možemo da pročitamo), pa ideja ovde ne može da se oceni. Pogledajte dokumenta poziva:",
    evTextScale: "finansijer ne navodi skalu bodova: svaki kriterijum se okvirno ocenjuje od 0 do 5", evNoThreshold: "Prag nije naveden", evNoTotal: "dokumentacija ne navodi ukupni prag", evBasis: "Osnova", evSourceDoc: "Dokumentacija poziva",
    evRun: "Oceni prijavu", evBusy: "Prijava se ocenjuje…", evDone: "Ocena je sačuvana.",
    evPass: "Iznad pragova", evFail: "Ispod praga",
    evStrengths: "Snage", evWeak: "Slabosti", evMissing: "Elementi koji nedostaju", evRec: "Preporuke",
    evNoMin: (names) => `Nema pojedinačnog minimuma za: ${names}. Dokument poziva ga ne navodi („n/a“), pa se ovi kriterijumi računaju samo u ukupni prag.`,
    evAuto: (i, n) => `ideja ${i} od ${n}`, evAutoDone: (n, f) => `Automatski ocenjeno: ${n} ideja, ispod praga: ${f}.`, evAutoRevised: (n, ok) => `Ideje ispod praga dorađene na osnovu ocene: ${n}; sada prolazi: ${ok}.`, improveRun: "Doradi ideju na osnovu ove ocene", improveBusy: "Ideja se dorađuje na osnovu ocene…", revised: (n, t, m) => `Dorađena verzija ${n}, napisana na osnovu ocene prethodne verzije (${t} / ${m}).`, trNeeded: "Deo ove ideje ili njene ocene nije napisan na standardnom srpskom jeziku.", trRun: "Prikaži na srpskom", trBusy: "Prevodi se…", evNoteQuoted: "Iz dokumenta poziva (citat na engleskom):", evNoteQuotedGuide: "Iz Vodiča kroz program (citat na engleskom):", evAutoStop: "Automatsko ocenjivanje je zaustavljeno:", evAutoMore: (n) => `Preostale ideje (${n}) možete oceniti dugmetom „Oceni“ na njihovim karticama.`, evSame: "Od poslednje ocene ništa se nije promenilo, pa je prikazan sačuvani rezultat.",
    evAutoPremium: "Ideje se automatski ocenjuju uz premijum pristup; bez njega ocena ostaje prazna.", evAutoNone: "Kriterijumi za dodelu izabranih poziva nisu u našim podacima, pa nijedna ideja nije mogla automatski da se oceni.",
    ideasBelow: "Ispod praga ocenjivanja", ideaBelowChip: "Ispod praga ocenjivanja", pickBelow: "vaša poslednja ideja za ovaj poziv bila je ispod praga ocenjivanja",
    ideasBelowNote: "Okvirna ocena je ove koncepte bodovala ispod praga njihovog poziva, pa ih u ovom obliku ne preporučujemo. Ostaju ovde da biste ih doradili i ponovo ocenili; sam poziv i dalje može da odgovara vašoj organizaciji uz drugačiji koncept.",
    conceptFitBasis: "AI procena napravljena kada je ideja napisana, na osnovu sačuvanog profila i opisa poziva (naziv, program, podobnost, finansiranje i deo teksta poziva). Ocenjuje ovaj koncept, a ne organizaciju; PDF predloga se ne koristi.",
    evalTabsNote: "Horizont Evropa (Opšti aneks D) ocenjuje svaki poziv istim kriterijumima, a Vodič kroz program Erasmus+ utvrđuje kriterijume za svaku Erasmus+ aktivnost, pa svaki ima svoju karticu. Ostali programi navode kriterijume u dokumentu svakog poziva; izaberite ih pod „Po pozivu“ pomoću filtera programa.",
    evThreshold: (t, m) => `prag za finansiranje ${t} od ${m} bodova`,
    evGuide: (y, v) => `Vodič kroz program ${y}${v ? ", " + v : ""}`, evUsedProposal: "korišćen detaljan predlog",
    evScore: "Bodovi", evTotal: "Ukupno", evPriority: "Šta prvo poboljšati",
    evDisclaimer: "Okvirna ocena uz pomoć AI. Nije zvanična ocena i ne predviđa odluku finansijera.",
    evWhy: { guide_missing: (y, have) => `Kriterijumi za dodelu ovog Erasmus+ poziva utvrđeni su u Vodiču kroz program Erasmus+ za ${y}. godinu, koji još nije u našim podacima${have && have.length ? ` (u podacima je vodič za ${have.join(", ")})` : ""}. Vodič za drugu godinu se ne koristi, jer se kriterijumi i pragovi menjaju iz godine u godinu. Vodič za godinu poziva:`,
      action_unavailable: (y, a, d) => `Vodič kroz program Erasmus+ za ${y}. godinu utvrđuje kriterijume za dodelu ove aktivnosti (${a}), ali taj deo nije mogao da se pročita: ${d === "page_unavailable" ? "stranica vodiča se nije otvorila" : "njen tekst nije mogao pouzdano da se pročita"}. To ne znači da poziv nema kriterijume za dodelu. Deo vodiča:`,
      documents_only: "Kriterijumi za dodelu ovog poziva nalaze se samo u dokumentima koje još ne možemo da pročitamo, pa prijava ovde ne može da se oceni. To ne znači da poziv nema kriterijume za dodelu. Dokumenta poziva:",
      no_entry: "Kriterijumi za dodelu ovog poziva nisu u našim podacima, pa prijava ovde ne može da se oceni. Dokumenta poziva:" },
    evIdT: "Prepoznati program i aktivnost", evRegion: (c, n) => `Region ${c} (${n})`, evRegionPri: "Prioriteti regiona u vodiču", evStrand: (n, t) => `Strand ${n}${t ? ": " + t : ""}`, evStrandNone: "Strand: nije naveden u prijavi",
    evDocsT: "Korišćena zvanična dokumenta", evWeb: "veb-verzija, deo B, kriterijumi za dodelu", evPdf: (p) => `PDF vodiča, str. ${p}`, evPage: (p) => `vodič, str. ${p}`,
    evEvidence: "Dokazi u prijavi", evAssume: "Pretpostavke koje treba potvrditi", evInsufficient: "Nedovoljno potkrepljeno: nijedan deo prijave ne potkrepljuje ovu ocenu, ili ocenjivač nije mogao da je proceni iz teksta. Ne računa se kao ispunjeno.",
    evStanding: { meets: (t, th, m) => `Ukupno ${t} od ${m} dostiže prag za finansiranje od ${th}, a dostignut je i minimum svakog kriterijuma. Ovo je samo okvirno: finansiranje zavisi od rangiranja u odnosu na druge predloge i od budžeta.`,
      below: (t, th, m, under, low) => `Ispod zvaničnih pragova: ${[low ? `ukupno ${t} od ${m} je ispod praga za finansiranje od ${th}` : "", under.length ? `ispod minimuma: ${under.join(", ")}` : ""].filter(Boolean).join("; ") || `${t} od ${m}`}. U ovom obliku prijava ne bi bila razmatrana za finansiranje.`,
      unverified: () => "Bez ukupnog zaključka: bar jedan kriterijum je nedovoljno potkrepljen, pa ocena ne tvrdi da su pragovi dostignuti.",
      no_threshold: () => "Dokumentacija ne navodi prag za poređenje." },
    evCompetitive: "Da li je prijava konkurentna?",
    evMade: (t) => `Ocenjeno ${t}`,
    premiumTag: "Premium", premiumNeeded: "Detaljan PDF i ocena su premium funkcije.", premiumHow: "Kako dobiti pristup",
    premiumUntil: (t) => `Premium pristup važi do ${t}.`,
    ideaMore: "Problem, glavni ciljevi, aktivnosti i očekivani rezultati", ideaMoreHint: "Otvorite za celu ideju: rešenje, ciljne grupe, mogući partneri i zašto odgovara pozivu.",
    pdfCreate: "Napravi detaljan predlog (PDF)", pdfDownload: "Preuzmi predlog (PDF)", pdfRegenerate: "Napiši predlog ponovo",
    pdfBusy: "Piše se detaljan predlog. To traje do jednog minuta…", pdfDrawing: "Priprema se PDF…", pdfDone: "PDF je preuzet.", pdfFail: "PDF nije mogao da se napravi. Pokušajte ponovo.",
    pdf: { applicant: "Podnosilac", call: "Poziv", deadline: "Rok", duration: "Trajanje", months: "meseci", made: "Pripremljeno",
      disclaimer: "Nacrt pripremljen uz pomoć AI na osnovu profila organizacije i podataka o pozivu. Proverite svaku činjenicu, broj i pravilo u dokumentaciji poziva pre upotrebe u prijavi. Tekst označen sa „(potrebno potvrditi)“ zahteva vaš unos.",
      tbc: "(potrebno potvrditi)", concept: "Koncept projekta", problem: "Problem i analiza potreba", mainObjectives: "Glavni ciljevi", specificObjectives: "Specifični ciljevi",
      targetGroups: "Ciljne grupe i korisnici", group: "Grupa", description: "Opis", reach: "Obuhvat",
      workPackages: "Aktivnosti i radni paketi", period: "Period", lead: "Nosilac", activities: "Aktivnosti", deliverables: "Isporuke",
      methodology: "Metodologija", outputs: "Očekivani rezultati", output: "Rezultat", indicator: "Indikator", target: "Cilj", impact: "Uticaj",
      partnership: "Partnerstvo", partnerProfile: "Profil partnera", country: "Država", role: "Uloga",
      timeline: "Vremenski plan", phase: "Faza", milestones: "Ključne tačke", monitoring: "Praćenje i evaluacija", sustainability: "Održivost",
      risks: "Rizici i mere", risk: "Rizik", likelihood: "Verovatnoća", mitigation: "Mera", lk: { low: "niska", medium: "srednja", high: "visoka" },
      alignment: "Usklađenost sa pozivom i prioritetima programa", budget: "Okvirna struktura budžeta", requested: "Traženi iznos", callMax: "maksimum poziva",
      noTotal: "Poziv ne navodi iznos po projektu; struktura ispod je u udelima ukupnog iznosa.", category: "Kategorija", share: "Udeo", indicative: "Okvirni iznos", noteCol: "Napomena",
      footer: "nacrt uz pomoć AI, proverite pre upotrebe" },
    app: {
      title: "Cela prijava", follows: "Prati zvaničnu strukturu",
      formUnread: "Zvanični obrazac ovog poziva nije mogao automatski da se pročita, pa ovaj tekst ne prati njegove naslove. Unesite ga u zvanični obrazac:", noForm: "U našim podacima nema zvaničnog obrasca za ovaj poziv, pa ovaj tekst nije u njegovom formatu. Pre predaje preuzmite obrazac sa stranice poziva:", formMany: (n) => `Ovaj poziv navodi ${n} obrasca. Proverite koji odgovara vašoj akciji:`, basisCriteria: "Zvanični obrazac prijave za ovaj poziv nije u našim podacima, pa struktura prati kriterijume za dodelu iz poziva. Proverite obrazac samog poziva i prenesite tekst u njega.",
      basisGeneral: "Zvanični obrazac prijave i kriterijumi za ovaj poziv nisu u našim podacima, pa tekst prati opštu strukturu projekta. Proverite obrazac samog poziva i prenesite tekst u njega.", premium: "Pisanje cele prijave je premium funkcija.",
      lede: "Piše celu prijavu redom kojim ide zvanični obrazac, deo po deo, na osnovu vašeg profila, ove ideje i podataka ispod. Tabele, meseci i iznosi nastaju iz jednog plana, pa se svuda slažu. Vi pregledate tekst, popunite označena mesta i sami podnosite prijavu na zvaničnom portalu.",
      start: "Napiši celu prijavu", open: "Otvori prijavu", hide: "Zatvori prijavu", cont: "Nastavi pisanje", again: "Napiši ponovo sa novim podacima",
      againWarn: "Ponovno pisanje zamenjuje sadašnji tekst, uključujući vaše izmene. Nastaviti?", partsWritten: (n) => `Broj do sada napisanih delova: ${n}.`,
      pdf: "Preuzmi PDF", docx: "Preuzmi Word (.docx)", earlier: "Preuzmi raniji kratak predlog (PDF)",
      fTitle: "Podaci za prijavu", fNote: "Ono što ovde unesete koristi se kao činjenica. Ono što nedostaje upisuje se kao „(potrebno potvrditi)“, da biste kasnije dopunili. Ništa se ne izmišlja o vašoj organizaciji ni o partnerima.",
      fLang: "Jezik prijave", fLangHe: "Predlozi za Horizont Evropa se po pravilu pišu na engleskom.", fLangEp: "Erasmus+ obrazac traži i rezime projekta na engleskom; i on se piše.",
      fDur: "Trajanje (meseci)", fAmount: "Traženi doprinos EU (EUR)", fAmountMax: (m) => `Poziv navodi najviše ${m} EUR po projektu.`, fLump: "Paušalni iznos (EUR)", fLumpPick: "Izaberite…",
      fLumpTopic: "Ova tema se finansira paušalnim iznosom (ograničenje broja strana je veće)", fField: "Oblast", fRole: "Naša uloga", fCoord: "Koordinator", fPartner: "Partner",
      fTrl: "Nivo tehnološke spremnosti (TRL, nije obavezno)", fTrlStart: "na početku", fTrlEnd: "na kraju", improved: "dorađeno posle ocene",
      tbcTitle: (n) => `Mesta za popunjavanje (${n})`, tbcShow: "Pogledaj u tekstu", tbcGo: "Popunite otvorena mesta", tbcLede: "Podaci koje platforma nije imala označeni su u tekstu. Upišite svaki podatak i pritisnite Popuni, ili otvorite mesto u tekstu da biste preradili rečenicu oko njega. PDF i Word fajlovi ističu mesta koja su još otvorena.",
      tbcPartner: "Da biste partnera naveli svuda, uključujući tabele, koristite „Napiši ponovo sa novim podacima“ i tamo dodajte partnera.", tbcFill: "Popuni", tbcPh: "Upišite podatak koji nedostaje", tbcShow: "Prikaži u tekstu", tbcDone: "Sva mesta su popunjena.", tbcEmpty: "Prvo upišite podatak.", serverRetry: (s) => `Server nije završio zahtev. Novi pokušaj za ${s} s…`,
      suggNote: "Vrednosti ispod su predložene na osnovu poziva, ideje i profila vaše organizacije. Proverite ih i izmenite ono što ne odgovara pre pisanja.",
      sugg: { call: "iz poziva", rules: "pravilo programa", usual: "uobičajeno za ovu vrstu akcije; poziv ga ne navodi", callMax: "iznos po projektu iz poziva", callRange: "gornja granica raspona iz poziva",
        idea: "vrste partnera iz ideje: zamenite ih svojim stvarnim partnerima", profile: "iz profila vaše organizacije" },
      trlCall: (t) => `U pozivu piše: „${t}“.`,
      warn: { amountHigh: (m) => `Iznad najvišeg iznosa po projektu iz poziva (${m} EUR).`, amountLowRange: (a, b) => `Daleko ispod iznosa koji poziv finansira po projektu (od ${a} do ${b} EUR). Ovako mali plan neće odgovarati obimu rada koji poziv očekuje.`,
        amountLow: (m) => `Daleko ispod iznosa od ${m} EUR po projektu iz poziva.`, durRange: (a, b) => `Van trajanja koje poziv dozvoljava (od ${a} do ${b} meseci).`, durShort: (u) => `Veoma kratko za ovu vrstu akcije; uobičajeno je ${u} meseci.` },
      warnConfirm: (l) => `Neke vrednosti ne odgovaraju ovom pozivu:\n${l}\n\nIpak napisati prijavu?`,
      fPartners: "Partneri, jedan po redu", fPartnersPh: "Naziv | Država | Vrsta | Stručnost i uloga u projektu", fPartnersHint: (n) => `Najmanji broj organizacija, uključujući vašu: ${n}, i to iz isto toliko različitih država. Partneri koji nedostaju prikazuju se kao mesta za popunjavanje.`,
      fTeam: "Tim i ključno osoblje (uloge, stručnost; bez ličnih podataka koje ne želite u tekstu)", fTrack: "Prethodni projekti i rezultati vaše organizacije i partnera", fExtra: "Druge činjenice koje tekst mora da koristi (pilot-projekti, podaci, infrastruktura, pisma podrške, veza sa javnim politikama)",
      fGo: "Napiši prijavu", fCancel: "Otkaži", fields: { school: "Školsko obrazovanje", vet: "Stručno obrazovanje i obuka", adult: "Obrazovanje odraslih", youth: "Mladi", higher: "Visoko obrazovanje" },
      planning: "Planiraju se ciljevi, radni paketi, isporuke i iznosi…", planFixing: "Plan se proverava u odnosu na poziv i dopunjuje…", planFixFail: "Plan nije mogao automatski da se dopuni; njegovi nedostaci su navedeni ispod. Pisanje se nastavlja.",
      pf: { title: "Pronađite partnere u podacima o EU projektima", lede: "(organizacije iz projekata programa Horizont Evropa)", country: "Države", kind: "Vrsta", go: "Predloži partnere", pick: "Izaberite bar jednu državu.", searching: "Pretraga…",
        found: (n) => `Organizacija: ${n}, poređane po tome koliko se teme njihovih ranijih projekata poklapaju sa ovom idejom.`, none: "U ovim državama nema organizacije sa sličnim projektima.", exp: (n, c) => `projekata Horizonta Evropa: ${n}${c ? `, koordinator u ${c}` : ""}`,
        same: (n) => `u istom delu Horizonta Evropa: ${n}`, words: "reči koje se poklapaju", coord: "koordinator", site: "veb-sajt", add: "Dodaj kao partnera", added: "Dodato u polje partnera kao partner koji još nije potvrđen.", role: "uloga po dogovoru, još nije potvrđeno",
        filled: (pl) => `Upisano na otvoreno mesto „${pl}” kao partner koji još nije potvrđen: odgovara zemlji i vrsti koje to mesto navodi. Proverite ulogu i prihvatljivost.`,
        separate: (pl, why) => `Dodato u poseban red kao partner koji još nije potvrđen. Ne odgovara otvorenim mestima (na primer „${pl}”: ${why}), pa su ona ostala nepromenjena.`,
        why: { country: "zemlja", kind: "vrsta organizacije", unchecked: "uslov koji platforma ne može da proveri" },
        note: "Izvor: CORDIS otvoreni podaci o projektima Horizonta Evropa (Evropska komisija, CC BY 4.0). Na spisku su organizacije koje su učestvovale u projektima Horizonta Evropa, poređane po tome koliko se teme njihovih projekata poklapaju sa ovom idejom. Broj projekata pokazuje samo ranije učešće: nije mera kvaliteta i ne pokazuje da li je organizacija dostupna ili zainteresovana. Mnoga udruženja, škole i omladinske organizacije nemaju projekat Horizonta Evropa i nisu u ovim podacima; podaci o Erasmus+ projektima još nisu uključeni. Partner koga dodate ostaje nepotvrđen dok s njim ne dogovorite partnerstvo; organizaciji se ništa ne šalje.",
        kinds: { any: "Bilo koja vrsta", university: "Univerzitet", research: "Istraživačka organizacija", company: "Preduzeće", public: "Javno telo", other: "Ostalo (udruženje, fondacija)" } },
      qc: { fixTitle: "Ispravka stavki jednog dela", fixLede: "Deo se piše ponovo jednom, a ispravljaju se samo rečenice na koje se stavke odnose; vrednosti koje nijedan izvor ne navodi postaju (potrebno potvrditi). Troši se 1 AI akcija po delu. Proverite rezultat: tekst od pre ispravke može da se vrati.", fixN: (n) => `stavki: ${n}`, fixBtn: "Ispravi ovaj deo (1 AI akcija)", fixing: "Ispravljanje ovog dela…", fixedN: (a, b) => `Ispravljeno: stavki pre ${a}, posle ${b}.`, fixNone: "U ovom delu nema šta da se ispravi.",
        fixReverted: (n) => `Poništenih izmena van označenih rečenica: ${n}.`, fixCrossing: (n) => `Neprimenjenih izmena preko granice označene rečenice: ${n}.`,
        fixUnlocated: (n) => `Stavki koje nisu pronađene u tekstu, ostavljenih vama: ${n}.`, fixIntroduced: (n) => `Novih stavki: ${n}; proverite ovaj deo.`,
        fixUnchanged: "Nijedna ispravka nije mogla bezbedno da se primeni, pa je tekst nepromenjen. AI akcija je potrošena.", fixNotFound: "Stavke ovog dela nisu pronađene u njegovom tekstu, pa ništa nije poslato AI i akcija nije potrošena. Ispravite ih ručno.", undo: (t) => `Vrati tekst dela ${t} od pre ispravke`,
        title: "Provera doslednosti", lede: "Platforma poredi svaki napisani deo sa planom (jedinim izvorom istine) i sa ostalim delovima i traži brojeve i činjenice koje nijedan izvor ne navodi. Ništa se ne menja automatski: proverite svaku stavku.",
        plan: "Provera plana (pre pisanja)", sections: "Napisani delovi", none: "Nisu pronađeni problemi.", counts: (c) => `protivrečnosti: ${c.contradiction}, nedostaje: ${c.missing}, nepotkrepljenih tvrdnji: ${c.unsupported}, za proveru: ${c.review}`,
        statement: "Tvrdnja", expected: "Očekivano", source: "Izvor istine", where: "Gde", repaired: (n) => `Plan je jednom dopunjen pre pisanja (dodataka: ${n}).`,
        trace: "Zahtevi poziva i gde ih plan izvršava", req: "Zahtev", wp: "Radni paket", tasks: "Zadaci", who: "Odgovoran", outputs: "Rezultati", parts: "Delovi", notCovered: "nije pokriveno", kinds: { outcome: "očekivani ishod", scope: "obuhvat", initiative: "inicijativa", condition: "uslov" } },
      writing: (i, n, t) => `Deo ${i} od ${n}: ${t}`, busyWait: (s) => `AI je zauzet (besplatni nivo, ograničenje po minutu). Novi pokušaj za ${s} s…`,
      done: "Svi delovi su napisani. Pregledajte ih ispod, popunite označena mesta, pa preuzmite.", stopped: "Pisanje je prekinuto. Napisani delovi su sačuvani; pritisnite Nastavi pisanje da biste završili.",
      checks: "Provere koje radi platforma", unitMissing: "još nije napisano", edited: "izmenili ste", chars: (n) => `znakova: ${n.toLocaleString("sr-Latn-RS")}`,
      edit: "Izmeni", save: "Sačuvaj", cancel: "Otkaži", rewrite: "Napiši ovaj deo ponovo", copy: "Kopiraj", copied: "Kopirano.", saved: "Sačuvano.", rewriteWarn: "Ponovno pisanje ovog dela zamenjuje njegov tekst, uključujući vaše izmene. Nastaviti?",
      formLimits: "Onlajn obrazac prikazuje ograničenje broja znakova za svako polje; uporedite ga sa dužinom prikazanom ovde.",
      declaration: "Erasmus+ obrazac traži od podnosioca da potvrdi da prijava sadrži originalan sadržaj čiji je autor organizacija podnosilac. Ovaj tekst koristite kao nacrt: preradite ga svojim rečima i proverite svaku tvrdnju.",
      heNote: "Deo A (učesnici, tabela budžeta, etika i bezbednost) popunjava se direktno na portalu Funding & Tenders; ovaj dokument je Deo B.",
      doc: { acronym: "Akronim", call: "Poziv", template: "Obrazac", duration: "Trajanje", months: "meseci", requested: "Traženi doprinos EU", lumpSum: "Paušalni iznos",
        disclaimer: "Nacrt pripremljen uz pomoć AI na osnovu profila organizacije, ideje, podataka podnosioca i podataka o pozivu, u strukturi zvaničnog obrasca. Proverite svaku činjenicu, broj i pravilo u dokumentaciji poziva. Tekst označen sa „(potrebno potvrditi)“ zahteva vaš unos. Za podneti sadržaj odgovara podnosilac.",
        tbc: "(potrebno dopuniti)", tbcShort: "(potrebno potvrditi)", participants: "Spisak učesnika", no: "Br.", participant: "Učesnik", country: "Država", orgType: "Vrsta", partner: "partner", coordinator: "koordinator",
        gantt: "Vremenski raspored radnih paketa (Gantov dijagram)", t31a: "Spisak radnih paketa", t31b: "Opis radnog paketa", t31c: "Spisak isporuka", t31d: "Spisak ključnih tačaka", t31e: "Kritični rizici za realizaciju", t31f: "Pregled angažovanja osoblja",
        t31g: "Stavke „troškova podugovaranja“", t31h: "Stavke „troškova nabavke“ (veća oprema)", t31gNote: "Konzorcijum popunjava ako planira podugovaranje: učesnik, trošak (EUR), opis zadataka i obrazloženje.", t31hNote: "Popunjava se za učesnike čiji troškovi opreme prelaze 15% troškova osoblja: učesnik, trošak (EUR), obrazloženje.",
        wpNo: "Br. RP", wpTitle: "Naziv radnog paketa", leadNo: "Br. nosioca", leadName: "Nosilac", pm: "Osoba-meseci", startM: "Početni mesec", endM: "Završni mesec", startEnd: "Početak i kraj", objectives: "Ciljevi", descWork: "Opis rada",
        delName: "Naziv isporuke", shortDesc: "Kratak opis", type: "Vrsta", dissem: "Nivo dostupnosti", month: "Mesec isporuke", msName: "Naziv ključne tačke", relWp: "Povezani RP", dueMonth: "Rok (mesec)", verification: "Način provere",
        riskDesc: "Opis rizika", wpsInvolved: "Povezani RP", mitigation: "Predložene mere za ublažavanje rizika", likelihood: "verovatnoća", severity: "ozbiljnost", lv: { low: "niska", medium: "srednja", high: "visoka" }, totalPm: "Ukupno osoba-meseci",
        context: "Kontekst", item: "Stavka", value: "Vrednost", field: "Oblast", formLang: "Jezik na kom se popunjava obrazac", participatingOrgs: "Organizacije učesnice",
        activity: "Aktivnost", venue: "Mesto", start: "Početak", end: "Kraj", lead: "Organizacija nosilac", amount: "Iznos (EUR)", expected: "Očekivani rezultati", grant: "Iznos granta (EUR)", noActivities: "Broj aktivnosti", total: "Ukupno",
        pmAmount: "Iznos granta za upravljanje projektom", budgetSummary: "Pregled budžeta", subcontractNote: "Podugovaranje usluga je dozvoljeno ako ne obuhvata ključne aktivnosti; ako je planirano, iznos mora biti uključen u opis aktivnosti.", characters: "znakova", footer: "Nacrt urađen uz pomoć AI, proverite pre podnošenja" },
      chk: { pagesUnknown: (p) => `Procenjena dužina je oko ${p} str.; ograničenje broja strana za ovaj poziv nije u našim podacima.`, basisCriteria: "Struktura je napravljena iz kriterijuma za dodelu, a ne iz zvaničnog obrasca: proverite obrazac prijave za poziv.", basisGeneral: "Opšta struktura, a ne zvanični obrazac: proverite obrazac prijave za poziv i njegova pitanja.",
        unitsDone: (n) => `Napisani su svi delovi (${n}).`, unitsMissing: (m, n) => `Nenapisani delovi: ${m} od ${n}.`, pages: (p, l) => `Procenjena dužina je oko ${p} str.; ograničenje je ${l} str. (merodavan je zvanični obrazac sa propisanim fontom).`,
        consortium: (n, c) => `Organizacija: ${n}; različitih država: ${c}.`, consortiumHE: (n, c) => `Navedeno organizacija: ${n}; različitih država: ${c}. Većina tema Horizonta Evropa traži najmanje 3 nezavisne organizacije iz 3 različite države članice EU ili pridružene države; proverite uslove teme.`,
        consortiumEP: (mo, mc, n, c) => `Akcija traži najmanje ${mo} organizacije iz ${mc} različite države (države članice EU ili treće zemlje pridružene Programu). Navedeno organizacija: ${n}; različitih država: ${c}.`,
        consortiumCall: (mo, mc, n, c) => `Poziv traži najmanje ${mo} nezavisnih pravnih lica iz ${mc} različitih zemalja; navedeno je ${n}, sa ${c} potvrđenih zemalja (partneri koje treba potvrditi se ne računaju).`,
        consortiumUnknown: (n) => `Uslovi poziva o broju partnera i država nisu mogli da se pročitaju iz njegovih dokumenata. Nacrt ima ${n} učesnika; proverite najmanji broj u dokumentu poziva.`,
        durationGuide: (m, r) => `Trajanje ${m} meseci: u okviru trajanja koje Vodič kroz program predviđa za ovu akciju (${r} meseci).`,
        durationGuideOff: (m, r) => `Trajanje ${m} meseci: Vodič kroz program za ovu akciju predviđa ${r} meseci.`,
        consortiumEU: (m, n) => `Poziv traži najmanje ${m} podnosilaca iz država članica EU; za sada je navedeno ${n} (pridružene zemlje kao što je Srbija su prihvatljive, ali nisu članice EU).`,
        dmp: (id, m) => `Plan upravljanja podacima: ${id}, mesec ${m}.`, dmpMissing: "Nema isporuke plana upravljanja podacima do 6. meseca (obavezan za finansirane predloge).", pmWp: (id) => `Radni paket za upravljanje projektom: ${id}.`, pmWpMissing: "Nema radnog paketa za upravljanje projektom (obrazac ga preporučuje).",
        overMax: (a, m) => `Traženi iznos ${a} EUR je veći od ${m} EUR po projektu koliko navodi poziv.`, lumpSum: (a) => `Paušalni iznos: ${a} EUR.`, lumpSumMissing: (l) => `Izaberite jedan od paušalnih iznosa: ${l.join(", ")} EUR.`,
        duration: (d, a, b) => `Trajanje u mesecima: ${d} (dozvoljeno od ${a} do ${b}).`, durationMissing: (a, b) => `Unesite trajanje (od ${a} do ${b} meseci).`, split: (n, a) => `Zbir iznosa (stavki: ${n}) jednak je paušalnom iznosu od ${a} EUR.`, splitOff: (s, a) => `Zbir iznosa je ${s} EUR, a ne ${a} EUR.`,
        fieldMissing: "Izaberite oblast (školsko, stručno obrazovanje, obrazovanje odraslih, mladi ili visoko obrazovanje).", tbc: (n) => `Mesta označena sa „potrebno potvrditi“ koja traže vaš unos: ${n}.`, noTbc: "Ništa nije označeno sa „potrebno potvrditi“." } },
    pwTitle: "Premium pristup", pwTitleFree: "Besplatna proba", pwLede: "Iskoristili ste besplatno generisanje ideja. Premium pristup omogućava dalje generisanje ideja, detaljan predlog u PDF-u i Erasmus+ ocenu.",
    pwFreeLeft: (n) => `Projektne ideje možete besplatno generisati ${n === 1 ? "jednom" : n + " puta"}. Detaljan predlog u PDF-u i Erasmus+ ocena zahtevaju premium pristup.`,
    pwAskEarly: "Zatražite premium pristup sada", pwAsk: "Zatraži pristup", pwAskDone: "Zahtev je poslat. Administrator je obavešten.",
    pwSent: (t) => `Zahtev poslat ${t}. Administrator aktivira pristup kada potvrdi uplatu.`,
    pwHowPay: "Kako platiti", pwNoInstructions: "Administrator će vam se javiti sa podacima za uplatu.",
    pwRef: "Poziv na broj ili napomena (nije obavezno)", pwPaidBtn: "Uplatio/la sam", pwPaidDone: "Hvala. Administrator će proveriti uplatu i aktivirati pristup.",
    pwPaid: (t) => `Uplata prijavljena ${t}. Čeka se potvrda administratora.`,
    pwStatus: { rejected: "Vaš poslednji zahtev je odbijen", revoked: "Vaš premium pristup je opozvan", expired: "Vaš premium pristup je istekao" },
    working: "Radi se…", loadingPage: "Učitavanje…", op: { uploading: "Otpremanje", reading: "Čitanje dokumenta", ocr: "Prepoznavanje teksta (OCR)", analysing: "AI analiza", researching: "Čitanje sajta", generating: "AI izrada", drawing: "Izrada PDF-a", saving: "Čuvanje", checking: "Provera prema zvaničnom tekstu", translating: "Prevođenje na engleski", completed: "Gotovo", failed: "Neuspešno" },
    trT: "Engleska verzija za poređenje", trLede: "Tekstovi poziva su na engleskom, pa se tekst napisan na drugom jeziku poredi preko engleske verzije. Verzija ispod je mašinski prevod koji služi samo za poređenje: vaš originalni tekst ostaje zapis u profilu. Prevod možete ispraviti; vaše izmene se čuvaju i novi automatski prevod ih nikada ne zamenjuje.",
    trMachine: (m, t) => `Mašinski prevod${m ? " (" + m + ")" : ""}, ${t}`, trEdited: (t) => `Vaša izmena, ${t}`, trStaleAuto: "Napravljen je od ranije verzije teksta, pa se ne koristi za poređenje dok se ponovo ne prevede.", trStaleEdited: "Originalni tekst se promenio otkako ste izmenili ovaj prevod. Proverite da li se i dalje slaže.",
    as: { title: "Asistent za profil", lede: "Piše delove profila koji nedostaju na osnovu vašeg statuta ili drugih dokumenata i vašeg veb-sajta. Izaberite pitanje, proverite odgovor i dodajte ga u profil jednim klikom.",
      loadingSrc: "Tražim vaše izvore…", srcH: "Izvori koje asistent koristi", srcOk: "član je potvrdio da je vaše", srcAuto: "automatski prepoznato po sopstvenom pravnom nazivu (član nije potvrdio)", srcReviewAuto: "automatski prepoznato pre sadašnjih provera: potrebna je vaša provera", srcHeld: (p) => `član je potvrdio da je vaše; ${p.includes(",") ? "delovi" : "deo"} ${p} ${p.includes(",") ? "zadržani" : "zadržan"}`, srcNo: "nije potvrđeno kao vaše: ne koristi se", srcRelated: "označeno kao druga organizacija: ne koristi se", isOurs: "Naše je", notOurs: "Nije naše", unsupportedS: "Rečenice koje izvori ne potvrđuju:", excluded: (n) => `Izvora koji nisu korišćeni jer nisu potvrđeni kao izvori vaše organizacije: ${n}.`, chars: (n) => `${n} znakova`, forget: "Ukloni iz ovog pregledača", noDocs: "Još nema dokumenata. Dodajte statut ovde ili na strani Dokumenti.",
      website: "Veb-sajt", noSite: "u profilu nema adrese", addDoc: "Dodaj dokument (statut)", docNote: "PDF, skenirani dokument, DOCX ili TXT. Tekst se čuva samo u ovom pregledaču na ovom uređaju.", docAdded: (n) => `Dokument ${n} je dodat. Pročitajte ga i proverite da bi ga asistent koristio.`, srcUsable: "pročitano; član je potvrdio da je vaše", srcUsableAuto: "pročitano i automatski prepoznato po naslovu ili polju s pravnim nazivom (član nije potvrdio)", srcHeldAuto: (p) => `automatski prepoznato (član nije potvrdio); ${p.includes(",") ? "delovi" : "deo"} ${p} ${p.includes(",") ? "zadržani" : "zadržan"}`, srcNeedsReview: "pročitano, ali nije prepoznato po sopstvenom naslovu ili polju s pravnim nazivom: potrebna je vaša provera na strani Dokumenti: ne koristi se", srcMismatch: "pročitano: navodi drugu organizaciju (odbijeno): ne koristi se", srcNotRead: "još nije pročitano i provereno: ne koristi se", srcUndecided: "pročitano, čeka vašu odluku na strani Dokumenti: ne koristi se", srcIncomplete: "nisu pročitani svi delovi: ne koristi se", srcReread: "pročitano pre sadašnjih provera: pročitajte ga ponovo da bi se koristilo", srcCheckFailed: "stanje ovde nije provereno: pitanje ga ponovo proverava pre upotrebe", srcUnknown: "stanje nije prepoznato: pročitajte ga ponovo da bi se koristilo", srcCheckNote: "Stanje ovih izvora ovde nije moguće proveriti. Ranije provere se ne prikazuju i ništa se ne potvrđuje. Pitanje ponovo proverava svoje izvore i koristi samo one koje server potvrdi.", srcReview: "podaci o identitetu vaše organizacije su promenjeni: odlučite ponovo na strani Dokumenti", srcUnavailable: "provera dokumenata trenutno nije dostupna na ovom serveru (nema ključa za dokumente): ne koristi se", srcInvalid: "ovo čitanje više ne može da se proveri (ključ servera za dokumente je promenjen): pročitajte dokument ponovo da bi se koristio", srcHeldAll: "svi delovi ovog dokumenta su zadržani dok ne odobrite neki deo na strani Dokumenti: ne koristi se", exclOther: "Rečenice o drugoj organizaciji, ili iz kojih se ne vidi jasno na koju se organizaciju odnose, su izostavljene.", exclLimit: "Neki odlomci su izostavljeni: asistent po pitanju proverava najviše 16.000 znakova iz najviše 6 dokumenata. Pitajte o manje dokumenata odjednom.", srcPartial: (n, t) => `pročitano je samo prvih ${n} od ${t} znakova; ostatak se ne koristi`, readNow: "Pročitaj i proveri", openDocs: "Odluči na strani Dokumenti", recheck: "Proveri ponovo", chooseSent: "Izaberite rečenice koje asistent sme da koristi", chooseLede: "Asistent koristi rečenicu ovog dokumenta tek kada je dozvolite, jednu po jednu. Rečenica iz koje se ne vidi da se odnosi na vašu organizaciju ne može da se dozvoli.", allow: "Dozvoli", allowed: "Dozvoljeno: asistent sme da koristi ovu rečenicu.", withdraw: "Povuci", withdrawn: "Povučeno.",
      missingH: (n) => `Pitanja za ${n} ${sr3(n, "prazno polje", "prazna polja", "praznih polja")} vašeg profila`, all: (n) => `Odgovori na sva pitanja (${n})`, cost: "Odgovori za prazna polja ne troše vaše dnevne AI akcije; vaša pitanja troše po 1.", noneMissing: "Sva tekstualna polja profila su popunjena. I dalje možete da postavite svoje pitanje.",
      askLbl: "Vaše pitanje o organizaciji", askPh: "Na primer: Sa kojim ciljnim grupama radimo?", ask: "Pitaj",
      writing: (q) => `Pišem odgovor na pitanje „${q}“ na osnovu vaših izvora…`, writingN: (i, n, q) => `${i} od ${n}: ${q}`, ready: "Odgovor je spreman: proverite ga, po potrebi izmenite i dodajte u profil.", notEnoughShort: "Vaši izvori ne odgovaraju na ovo pitanje.",
      allDone: (k, n) => `Napisano odgovora: ${k} od ${n}. Proverite ih ispod, pa ih dodajte u profil.`, notEnough: "Vaši izvori ne sadrže dovoljno podataka za odgovor.", unsupported: "Nijedan citat nije pronađen u izvorima: pre dodavanja proverite ovaj odgovor u svojim dokumentima.",
      gaps: "Nema u izvorima:", quotes: (f, n) => `Citati kao potvrda (u izvorima pronađeno ${f} od ${n})`, found: (s) => `pronađeno u: ${s}`, notFound: "nije pronađeno u izvorima", sources: "Izvori",
      add: (f) => `Dodaj u profil: ${f}`, added: "Dodato u profil", again: "Napiši ponovo", remove: "Ukloni", addAll: (n) => `Dodaj sve odgovore u profil (${n})`, saving: "Čuvam u profil…",
      saved: (list) => `Dodato u profil: ${list}.`, editFirst: "Izmeni na strani Profil", skipped: (list) => `Nije zamenjeno jer je u međuvremenu popunjeno: ${list}.`, noSources: "Prvo dodajte dokument ili adresu veb-sajta." },
    trNone: "Još nema engleske verzije: za poređenje se koristi originalni tekst.", trRun: "Prevedi sada", trSave: "Sačuvaj prevod", trSaved: "Prevod je sačuvan.", trCleared: "Prevod je uklonjen; sledeće čuvanje pravi novi mašinski prevod.", trDone: (n) => `Engleska verzija napravljena za polja: ${n}.`, trNothing: "Sva polja već imaju englesku verziju.", trFailed: "Prevod nije napravljen, pa se prikazuje originalni tekst:", trPartial: (list) => `Ovaj put nije prevedeno: ${list}. Za ta polja prikazuje se originalni tekst; kliknite Prevedi sada da pokušate ponovo.`, trShown: "mašinski prevod", trOrigTip: "Original: ", trWaiting: "original; prevod je u izradi", trMaking: "Prevodim tekstove profila…", trDoneAll: "Tekstovi profila prikazani su na srpskom.", trPendingN: (list) => `Još nije na srpskom: ${list}.`,
    trUse: "Koristi se za poređenje", trOrig: "Originalni tekst",
    adminTitle: "Administracija", auAgents: "Potrošnja po funkcijama danas", auAgentsNote: "Neuroni se računaju samo za Workers AI; tokeni za svakog dobavljača. Svaki red je zbir zahteva modelu poslatih za tu funkciju.", auFn: "Funkcija", auAg: { extract: "Čitanje dokumenata", research: "Čitanje veb-sajtova", ideas: "Generisanje projektnih ideja", fit: "Obrazloženje podudarnosti", proposal: "Detaljan predlog projekta", evaluate: "Ocena prema kriterijumima poziva", official: "Provera zvaničnih uslova podobnosti", translate: "Prevodi", assistant: "Asistent za profil", improve: "Dorada ideja ispod praga", project: "Generator projekata: razrada sopstvenih projekata", other: "Ostalo" }, auTitle: "Potrošnja AI danas", auRefresh: "Osveži", auProvider: "Dobavljač i model", auUsed: "Potrošeno", auBudget: "Dnevni budžet", auOfBudget: "Od budžeta", auReq: "Zahtevi",
    auLede: (d, r, s) => `UTC dan ${d}. Dozvoljena potrošnja se obnavlja u ${r} (po beogradskom vremenu). Sajt zaustavlja svakog dobavljača na njegovom budžetu i prelazi na sledećeg; radni prostor organizacija sme da potroši najviše ${s}% svakog budžeta, da bi javni asistent nastavio da radi.`,
    auMsgs: (v, l) => `poruka asistentu od ${v} posetilaca (ograničenje ${l} po posetiocu)`, auActions: (u, l) => `AI radnji u radnom prostoru, ${u} korisnika (ograničenje ${l} po korisniku)`, auRequests: "AI zahteva ukupno",
    auNeurons: "neurona", auTokens: "tokena", auFree: (f) => `besplatno ${f}`, auCached: (n, t) => `Iz sačuvanih odgovora danas: ${n} (${t} tokena koje dobavljači nisu morali da obrade).`, auCacheCol: "Iz sačuvanih odgovora", auOff: "nije podešeno", auUsers: "AI radnje po korisniku", auWeek: "Poslednjih 7 dana", auDay: "Dan (UTC)", admLede: "Zahtevi za premium pristup, korisnici i podešavanja pretplate. Izmene važe odmah.",
    admSt: { none: "Bez zahteva", pending_payment: "Čeka uplatu", payment_submitted: "Uplata prijavljena", active: "Aktivno", rejected: "Odbijeno", revoked: "Opozvano", expired: "Isteklo" },
    admFilter: "Filter zahteva", admOpen: "Na čekanju", admAll: "Svi, sa istorijom", admRequests: "Zahtevi za pristup", admUsers: "Korisnici",
    admWhen: "Zatraženo", admUser: "Korisnik", admPlanCol: "Paket", admStatus: "Status", admJoined: "Registrovan", admRuns: "Generisanja",
    admPaidAt: (t) => `plaćeno ${t}`, admRef: "Poziv na broj", admOld: "stariji zahtev", admGranted: (d) => `odobreno ${d}`, admEnds: (d) => `ističe ${d}`,
    admMailed: "administratoru poslat e-mail", admNotMailed: (e) => `e-mail nije stigao na sve adrese (${e})`, admBy: (e) => `odlučio/la ${e}`,
    admSetup: "Podešavanje plaćenog pristupa", admSetupOk: "Obaveštenja e-poštom i podešavanja plaćanja su potpuna.",
    admMailOff: (m) => `E-mailovi administratoru se ne šalju: podesite ${m} u Cloudflare-u (Workers & Pages → eligiblecalls → Settings → Variables and Secrets), pa ponovo objavite sajt.`,
    admMailFrom: (f) => `Pošiljalac: ${f}. Sa probnim pošiljaocem servisa Resend (onboarding@resend.dev) e-mailovi stižu samo na adresu Resend naloga; da biste slali na druge adrese, potvrdite domen u Resend-u.`,
    admPayOff: "Još nema uputstva za plaćanje: korisnici koji zatraže pristup dobijaju poruku da će ih administrator kontaktirati.",
    admUnpriced: (n) => `Paketi bez cene: ${n}.`,
    admWaiting: (n, m) => `Zahteva na čekanju: ${n}${m ? `, bez e-maila administratoru: ${m}` : ""}.`,
    admResend: "Ponovo pošalji e-mail administratoru", admResent: "E-mail administratoru je poslat.", admResendFail: (e) => `E-mail administratoru nije poslat: ${e}`,
    admManage: "Upravljaj", admNote: "Napomena (vidi je korisnik)", admDays: "Dana pristupa (prazno = podrazumevano)",
    admApprove: "Odobri i aktiviraj", admMarkPaid: "Označi kao plaćeno", admReject: "Odbij", admRevoke: "Opozovi", admExpire: "Označi kao isteklo", admGrant: "Dodeli pristup",
    admDone: "Sačuvano.", admSave: "Sačuvaj podešavanja", admCsv: "Preuzmi korisnike (CSV)",
    admSettings: "Podešavanja pretplate", admSettingsLede: "Paketi i cene prikazuju se korisnicima onako kako su ovde upisani. Nijedna cena nije upisana u kod.",
    admFree: "Besplatnih generisanja ideja po korisniku", admDaysDefault: "Podrazumevano dana pristupa (prazno = do opoziva)",
    admPlan: "Paket", admPlanId: "Šifra", admPlanName: "Naziv", admPlanPrice: "Cena (kako se prikazuje)", admPricePh: "npr. 49 EUR godišnje", admPlanDesc: "Opis", admAddPlan: "+ Dodaj paket",
    admPay: "Uputstvo za uplatu prikazano posle zahteva (račun, format poziva na broj)",
    errors: { plan_in_use: "Plan više ne može automatski da se dopuni: delovi prijave su već napisani na osnovu njega.", document_not_read: "Prvo pročitajte i proverite ovaj dokument (na strani Dokumenti ili dugmetom „Pročitaj i proveri“ ovde).", no_attested_sentences: "Nijedna rečenica izabranih izvora još nije dozvoljena. Izaberite rečenice koje asistent sme da koristi (izvori asistenta) ili dozvolite rečenicu neke vrednosti na strani Dokumenti.", website_not_read: "Prvo pročitajte veb-sajt (strana Dokumenti, „Pročitaj veb-sajt“), pa odlučite o tom čitanju.", not_attestable: "Ova rečenica ne može da se dozvoli: nije jedna rečenica ovog čitanja koja se odnosi na vašu organizaciju.", one_sentence: "Dozvolite jednu celu rečenicu odjednom.", unsupported_answer: "Ovaj odgovor nije potkrepljen rečenicama iz kojih je napisan; izmenite ga u svoj tekst ili pitajte ponovo.", assistant_text: "Ovaj tekst potiče iz odgovora asistenta: potvrdite sam odgovor ili napišite svoj tekst.", idempotency_key_reused: "Ovaj zahtev je već iskorišćen za nešto drugo; pokušajte ponovo.", role_changed: "Vaša uloga u organizaciji je promenjena; ništa nije sačuvano.", stale_artifact: "Ovo je napravljeno pre ažuriranja pouzdanosti; generišite ponovo.", identity_review: "Podaci o identitetu vaše organizacije su promenjeni: odlučite ponovo da li se ovaj dokument odnosi na vašu organizaciju.", run_closed: "Ovo čitanje dokumenta je već završeno. Otpremite dokument ponovo.", part_already_read: "Ovaj deo dokumenta je već pročitan.", run_other_document: "Ovaj deo ne pripada dokumentu koji se čita. Otpremite dokument ponovo.", run_part_count: "Ovaj deo ne pripada dokumentu koji se čita. Otpremite dokument ponovo.", bad_run: "Ovaj deo ne pripada dokumentu koji se čita. Otpremite dokument ponovo.", run_busy: "Drugi deo je sačuvan u isto vreme. Pokušajte ponovo.", document_incomplete: "Nisu pročitani svi delovi ovog dokumenta (otpremanje je prekinuto). Otpremite dokument ponovo.", conflict_confirm_individually: "Ova vrednost potiče iz dela dokumenta o drugoj organizaciji. Potvrdite je posebno, njenim dugmetom.", not_decided: "Prvo odlučite da li se ovaj dokument odnosi na vašu organizaciju.", no_sources: "Prvo dodajte dokument ili adresu veb-sajta.", org_changed: "Organizacija se promenila dok je odgovor bio u pripremi. Pitajte ponovo ovde; ništa od druge organizacije se ne prikazuje.", no_confirmed_sources: "Nijedan izabrani izvor nije potvrđen kao izvor vaše organizacije. Potvrdite ih pod „Izvori koje asistent koristi“.", no_own_sentences: "Izabrani odlomci se odnose na drugu organizaciju, ili se iz njih ne vidi jasno na koju se organizaciju odnose, pa nisu poslati asistentu.", assist_limit: "Vaša organizacija je danas iskoristila odgovore asistenta za profil. Obnavljaju se u ponoć po UTC.", no_official_text: "Za ovaj poziv nema zvaničnog teksta za AI proveru.", no_criteria: "Kriterijumi za dodelu ovog poziva nisu u našim podacima, pa ideja ovde ne može da se oceni.", too_many_reports: "Organizacija je dostigla 200 sačuvanih izveštaja. Prvo obrišite starije.", too_large: "Izveštaj je prevelik za čuvanje.", premium_required: "Za ovo je potreban premium pristup. Pogledajte Premium pristup na strani Generator projekata.", no_open_request: "Nema otvorenog zahteva za pristup. Prvo zatražite pristup.", signin: "Prijavite se.", role: "Vaša uloga to ne dozvoljava.", not_found: "Nije pronađeno ili nemate pristup.", email: "Unesite ispravnu e-mail adresu.", terms: "Prihvatite obaveštenje o privatnosti.", verification: "Provera zaštite od botova nije uspela. Osvežite stranicu i pokušajte ponovo.", too_many: "Previše zahteva za danas. Pokušajte sutra.", email_unavailable: "E-mail za prijavu trenutno ne može da se pošalje.", ai_user_limit: "Iskoristili ste današnje AI akcije. Obnavljaju se u ponoć po UTC.", ai_resting: "Današnja AI kvota je potrošena. Obnavlja se u ponoć po UTC.", ai_busy: "AI servis je zauzet. Pokušajte za minut.", ai_unavailable: "AI servis nije odgovorio. Pokušajte kasnije.", ai_bad_answer: "Odgovor AI modela nije moguće pročitati. Pokušajte ponovo.", not_below: "Ova ideja nije ispod praga, pa se ne dorađuje.", revision_limit: "Ova ideja je već dva puta dorađena. Umesto toga generišite novu ideju za ovaj poziv.", url_invalid: "Unesite javnu veb-adresu (https://…).", robots_disallow: "robots.txt ovog sajta ne dozvoljava automatsko čitanje stranice.", page_unavailable: "Stranicu nije moguće otvoriti.", pdf_upload_instead: "Ova adresa je PDF: preuzmite ga i otpremite kao dokument.", unsupported_type: "Ova adresa nije veb-stranica.", page_empty: "Na stranici nema čitljivog teksta.", text_too_short: "Premalo teksta za analizu.", last_owner: "Organizacija mora imati bar jednog vlasnika.", transfer_ownership: "Prvo dodelite ulogu vlasnika drugom članu zajedničkih organizacija.", version_conflict: "Neko drugi je u međuvremenu sačuvao profil.", too_many_orgs: "Dostigli ste broj organizacija po nalogu.", google_off: "Prijava preko Google naloga još nije podešena na ovom sajtu.", google_cancelled: "Prijava preko Google naloga je otkazana.", google_state: "Prijava je trajala predugo ili je otvorena u drugoj kartici. Pokušajte ponovo.", google_failed: "Prijava preko Google naloga nije uspela. Pokušajte ponovo.", google_unverified: "Google nije potvrdio ovu e-mail adresu.", email_login_off: "Prijava linkom preko e-pošte nije dostupna.", server_error: "Greška na serveru.", setup_allowance_used: "Današnji dodatak za podešavanje ove organizacije je iskorišćen. Ostatak se čita sutra; vaše dnevne AI radnje se ne koriste.", csrf: "Zahtev je blokiran jer dolazi sa drugog sajta. Osvežite stranicu.", db_unavailable: "Baza podataka nije povezana.", network: "Nema veze sa serverom.", ideas_limit: "Vaša organizacija je danas iskoristila dozvoljeni broj generisanja ideja. Pokušajte sutra.", no_calls: "Nijedan izabrani poziv nije otvoren za vašu organizaciju.", profile_incomplete: "Prvo dopunite profil: naziv, vrsta organizacije, država i opis.", data_unavailable: "Podaci o pozivima nisu mogli da se učitaju. Pokušajte kasnije." },
  },
};
const T = (k, ...a) => { const v = k.split(".").reduce((o, x) => (o ? o[x] : undefined), S[L()]) ?? k.split(".").reduce((o, x) => (o ? o[x] : undefined), S.en); return typeof v === "function" ? v(...a) : v ?? k; };
const errText = (e) => T("errors." + (e && e.message)) !== "errors." + (e && e.message) ? T("errors." + e.message) : (e && e.message) || "error";

// Requirement texts (codes from rules.js / call_rules.js).
const appName = (id) => nm((EC.TAX.applicants || []).find((a) => a.id === id)) || id;
const sectorName = (id) => nm((EC.TAX.sectors || []).find((a) => a.id === id)) || id;
const groupName = (id) => nm(TARGET_GROUPS.find((g) => g.id === id)) || id;
const ccName = (cc) => nm((EC.TAX.countries || []).find((c) => c.id === cc)) || cc;
const fieldName = (id) => nm(FIELD[id]) || id;
const listOf = (a, f = (x) => x) => (a || []).map(f).join(", ");
// Missing profile values, each a link to its own field.
const fieldLinks = (ids, orgId) => (ids || []).map((id) => (FIELD[id] ? `<a href="#org/${orgId}/profile/f/${id}">${esc(fieldName(id))}</a>` : esc(fieldName(id)))).join(", ");
// Scrolls to an answer field and puts the cursor in it.
function focusField(box) {
  if (!box) return;
  box.scrollIntoView({ block: "center" });
  const inp = box.matches("input,select,textarea") ? box : box.querySelector("input,select,textarea");
  if (inp) inp.focus({ preventScroll: true });
}
const appSrc = (p) => (p.quote && /^(text|source)$/.test(p.basis) && !/^From the source's/.test(p.quote) ? `${T("appQuote")}: “${p.quote}”` : p.basis === "source" ? T("appSourceList") : "");
const OFFST = { not_page: "the link is not a web page", robots: "the site's robots.txt does not allow automated reading", unavailable: "the document did not open", not_pdf: "the link is not a document", no_section: "no eligibility section was found", no_document: "the Portal names no call document" };
const OFFST_SR = { not_page: "veza ne vodi do veb-stranice", robots: "robots.txt sajta ne dozvoljava automatsko čitanje", unavailable: "dokument nije mogao da se otvori", not_pdf: "veza ne vodi do dokumenta", no_section: "deo o podobnosti nije pronađen", no_document: "portal ne navodi dokument poziva" };
// Serbian number agreement: 1 / 2-4 / 5 and more (and 11-14 take the last form).
const sr3 = (n, one, few, many) => { n = Math.abs(+n) || 0; return n % 10 === 1 && n % 100 !== 11 ? one : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? few : many; };
const srYears = (n) => `${n} ${sr3(n, "godinu", "godine", "godina")}`;
const srOther = (n) => `${n} ${sr3(n, "drugoj zemlji", "druge zemlje", "drugih zemalja")}`;
const srNeed = (n) => `${n} ${sr3(n, "druge podobne zemlje", "druge podobne zemlje", "drugih podobnih zemalja")}`;
const consText = (p) => L() === "sr" ? [p.minApplicants ? `najmanje ${p.minApplicants} ${sr3(p.minApplicants, "podnosioca", "podnosioca", "podnosilaca")}` : "", p.minCountries ? `iz ${p.minCountries} ${sr3(p.minCountries, "zemlje", "zemlje", "zemalja")}` : ""].filter(Boolean).join(" ") : [p.minApplicants ? `at least ${p.minApplicants} applicants` : "", p.minCountries ? `from ${p.minCountries} countries` : ""].filter(Boolean).join(" ");
// Kinds of company the MEDIA company schemes admit (call_rules.js MEDIA_KIND).
const MEDIA_EN = { prod: "independent European audiovisual production companies", games: "European video game production companies, XR studios or audiovisual production companies", dist: "European cinema (theatrical) distributors", sales: "European sales agents" };
const MEDIA_SR = { prod: "nezavisna evropska preduzeća za audiovizuelnu produkciju", games: "evropska preduzeća za produkciju video igara, XR studiji ili preduzeća za audiovizuelnu produkciju", dist: "evropski bioskopski distributeri", sales: "evropski agenti prodaje" };
const MEDIA_SR_GEN = { prod: "nezavisna evropska preduzeća za audiovizuelnu produkciju", games: "evropska preduzeća za produkciju video igara, XR studije i preduzeća za audiovizuelnu produkciju", dist: "evropske bioskopske distributere", sales: "evropske agente prodaje" };
const CODES = {
  en: {
    "country.Y": (p) => `${ccName(p.cc)} is eligible.`, "country.P": (p) => `${ccName(p.cc)} is eligible with a condition. ${p.reason}`, "country.C": (p) => `Eligibility for ${ccName(p.cc)} is not in the source data. ${p.reason}`,
    "country.N": (p) => `${ccName(p.cc)} is not eligible. ${p.reason}`, "country.notListed": (p) => `No eligibility data for ${ccName(p.cc)}.`, "country.missing": () => "Country of establishment is missing from the profile.",
    "applicant.listed": (p) => `Your organisation type is among the applicant types for this call (${listOf(p.listed, appName)}). ${p.note || ""}`, "applicant.notStated": () => "The call data does not state applicant types.",
    "applicant.informal": () => "An informal group is not a legal entity: check whether the call accepts such applicants.", "applicant.individualsOnly": (p) => `This call is for individuals (${listOf(p.listed, appName)}), not organisations. ${appSrc(p)}`,
    "applicant.notListed": (p) => `Your organisation type is not among the listed applicant types (${listOf(p.listed, appName)}). Check the call conditions.`, "applicant.missing": () => "Organisation type is missing from the profile.",
    "applicant.restricted": (p) => `The call is limited to ${listOf(p.allowed, appName)}, and your organisation type is not one of them. ${appSrc(p)}`,
    "applicant.restrictedPass": (p) => `The call is limited to ${listOf(p.allowed, appName)}, and your organisation type is one of them. ${appSrc(p)}`,
    "applicant.restrictedCheck": (p) => `The call is limited to ${listOf(p.allowed, appName)}. Check whether your organisation qualifies. ${appSrc(p)}`,
    "applicant.smeCheck": (p) => `The call is limited to ${listOf(p.allowed, appName)}. Under Commission Recommendation 2003/361/EC an organisation of any legal form that carries out an economic activity can be an SME if it has fewer than 250 staff and public bodies do not control 25% or more of it: check whether yours qualifies. ${appSrc(p)}`,
    "applicant.leadOnly": (p) => `The lead applicant must be one of: ${listOf(p.allowed, appName)}. You could still take part as a partner. ${appSrc(p)}`,
    "applicant.individualsMentioned": (p) => `The call text mentions ${listOf(p.listed, appName)}, which does not say whether organisations can apply or host the grant. Check the call conditions.`,
    "partnership.individual": () => "Individual applications only.", "partnership.alone": () => "A single applicant can apply.", "partnership.unspecified": () => "The call data states no consortium requirement. Check the call conditions.",
    "partnership.consortiumMet": (p) => `Consortium required: your profile lists partners in ${p.have} other countries (needed: ${p.need}).`,
    "geo.inside": (p) => `The call's work takes place in ${regionName(p.region, "en")}; your profile shows a link with it (country, partners or work there).`,
    "geo.outside": (p) => `The call's work takes place in ${regionName(p.region, "en")}. Your organisation can still take part from ${p.cc || "its country"} if the country is eligible, but the activities must be there and the call usually requires partners from there. Your profile shows no partner or work in ${regionName(p.region, "en")}.`,
    "partnership.consortiumGap": (p) => `Consortium required${p.need ? `: partners from at least ${p.need} other eligible countries` : ""}. Your profile lists partners in ${p.have}. ${p.note || ""}`,
    "partnership.consortiumMissing": (p) => `Consortium required; the profile has no partner information. ${p.note || ""}`,
    "rule.established.pass": (p) => `Legally established at least ${p.years} years before the deadline: established in ${p.year}.`, "rule.established.fail": (p) => `Must be legally established at least ${p.years} years before the deadline (${String(p.deadline).slice(0, 10)}); established in ${p.year}.`,
    "rule.established.date": (p) => `Must be legally established at least ${p.years} years before the deadline (${String(p.deadline).slice(0, 10)}); established in ${p.year}: the exact registration date decides.`, "rule.established.missing": (p) => `Must be legally established at least ${p.years} years before the deadline; the year of establishment is missing.`,
    "rule.engo": () => "The applicant must be a European NGO active in education and training or youth.", "rule.heis.warn": () => "This action is for higher education institutions and your organisation is not one. This can disqualify the application: check the call document.",
    "rule.heis.pass": () => "Higher education institution, as the action requires.", "rule.heis.missing": () => "Organisation type is missing; this action is for higher education institutions.",
    "rule.media.fail": (p) => `Only ${MEDIA_EN[p.kind] || MEDIA_EN.prod} may apply to this MEDIA scheme. Your organisation type is not one.`,
    "rule.media.check": (p) => `Only ${MEDIA_EN[p.kind] || MEDIA_EN.prod} may apply, with that as their main activity. Check that this describes your company.`,
    "rule.media.missing": (p) => `Organisation type is missing; this MEDIA scheme is only for ${MEDIA_EN[p.kind] || MEDIA_EN.prod}.`,
    "rule.procurer.public": () => "Public buyer: pre-commercial and innovation procurement projects are led by public procurers.",
    "rule.procurer.supplier": () => "In procurement projects the beneficiaries are public procurers. A company does not apply; it can bid later as a supplier (subcontractor).",
    "rule.procurer.other": () => "The beneficiaries must be public procurers. Check whether your organisation buys as a public procurer.",
    "rule.procurer.missing": () => "Organisation type is missing; the beneficiaries of procurement projects are public procurers.",
    "rule.cofund.check": () => "Programme co-fund actions are carried out by bodies that manage or fund research and innovation programmes, such as ministries and funding agencies. Check that your organisation runs such a programme.",
    "rule.cofund.missing": () => "Organisation type is missing; programme co-fund actions are for bodies that manage or fund research programmes.",
    "rule.cbcoord.pass": (p) => (p.kind === "hei" ? "Higher education institution: it can coordinate, as the action requires." : "VET provider: it can coordinate, as the action requires."),
    "rule.cbcoord.partner": () => "Only higher education institutions or organisations of higher education institutions can coordinate. Your organisation can take part as a partner if it is active in the labour market or in education, training or youth.",
    "rule.cbcoord.check": () => "The coordinator must be an organisation active in VET. Partners must be active in VET or in the labour market. Check which role fits your organisation.",
    "rule.cbcoord.missing": () => "Organisation type is missing; this action sets a condition on the coordinator.",
    "role.coordType": () => "The call limits who can coordinate; your organisation can take part as a partner.",
    "role.missing": () => "Add country and organisation type to see the possible role.",
    "role.none": () => "Not eligible in either role.",
    "role.pcp": () => "Beneficiaries are public procurers; see the procurement condition.",
    "role.coordNonProfit": () => "The coordinator must be a non-profit entity; your organisation can join as a partner.",
    "role.forProfitPartner": () => "For-profit entities can take part only as partners.",
    "role.coordRule": () => "The call sets a condition on who coordinates; see the checks above.",
    "role.single": () => "Single applicant: your organisation applies on its own.",
    "role.horizon": () => "Horizon Europe sets no extra condition for the coordinator (General Annex B). The call topic may still add one.",
    "role.aiCoordinator": () => "The AI check found a condition for the coordinator that your organisation does not meet (see the official text below). It applies to the coordinator only.",
    "role.document": () => "The data does not say who may coordinate. Read the call document before you take the lead.",
    "str.sectors": (p) => `Shared areas of activity: ${listOf(p.sectors, sectorName)}.`, "str.words": (p) => `Words shared with the call text: ${p.words.join(", ")}.`, "str.groups": (p) => `The call mentions your target groups: ${listOf(p.groups, groupName)}.`,
    "str.experience": (p) => `Experience as ${p.role === "both" ? "partner and coordinator" : p.role} in ${p.programme === "ERASMUS" ? "Erasmus+" : "EU-funded"} projects.`, "str.capacity": () => "Team size fits the size of the grant.", "str.country": (p) => `${ccName(p.cc)} is fully eligible.`,
    "off.unverified": (p) => (p.status === "page_text" ? "No condition is taken from this call by rule. The eligibility section of its own page was read; the AI check below compares your organisation with it. Confirm the result in the call's documents." : p.status === "not_researched" ? "Eligible Calls does not read the official documents of this call (it is published outside the EU Funding & Tenders Portal and UKRI). The mandatory conditions are not verified: read them in the call's own documents." : `The official eligibility text could not be read (${OFFST[p.status] || p.status}). The mandatory conditions are not verified: read them in the call document.`),
    "off.read": (p) => `The official eligibility text was read (${p.title}). None of the conditions that can be checked automatically excludes your organisation; the AI check below lists them all.`,
    "off.country.pass": (p) => `${ccName(p.cc)} is among the eligible countries listed in the call document.`, "off.country.fail": (p) => `The call document lists the eligible countries and ${ccName(p.cc)} is not among them.`,
    "off.natural.pass": () => "Natural persons are not eligible; your organisation applies as an organisation.", "off.natural.fail": () => "Natural persons are not eligible for this call.", "off.natural.missing": () => "Natural persons are not eligible; the organisation type is missing in the profile.",
    "off.legal.fail": () => "Applicants must be legal entities; an informal group is not one.", "off.legal.exceptional": () => "Applicants must be legal entities; entities without legal personality may take part only exceptionally, if their representatives can take on legal obligations for them.",
    "off.coordinator.forProfit": () => "The coordinator (lead applicant) must be a non-profit entity: a for-profit organisation can take part only as a co-applicant.", "off.forProfit.partner": () => "For-profit organisations may apply only in partnership with public or non-profit organisations.",
    "off.public.pass": () => "The call is for public bodies; your organisation type is one.", "off.public.check": () => "The call is for public bodies: check whether your organisation qualifies.",
    "off.consortium.met": (p) => `Consortium required (${consText(p)}): your profile lists partners in ${p.have} other countries.`, "off.consortium.gap": (p) => `Consortium required (${consText(p)}): you will need partners from at least ${p.need} other countries; your profile lists ${p.have}.`,
    "off.consortium.missing": (p) => `Consortium required (${consText(p)}); the profile has no partner information.`, "off.consortium.single": () => "A single applicant may apply.",
    "off.ai": (p) => `${p.condition}${p.reason ? ". " + p.reason : ""}`,
    "off.ai.coordinator": (p) => `${p.condition}${p.reason ? ". " + p.reason : ""}. ${T("aiCoordOnly")}`,
    "off.ai.country.list": (p) => `${p.condition}. ${T("aiFix", "list", ccName(p.cc), dataText(p.listReason), p.eu)}`,
    "off.ai.country.restrict": (p) => `${p.condition}. ${T("aiFix", "restrict", ccName(p.cc), dataText(p.listReason), p.eu)}`,
    "off.ai.country.security": (p) => `${p.condition}. ${T("aiFix", "security", ccName(p.cc), dataText(p.listReason), p.eu)}`,
    "off.ai.country.consortium": (p) => `${p.condition}. ${T("aiFix", "consortium", ccName(p.cc), dataText(p.listReason), p.eu)}`,
    "off.ai.country.unclear": (p) => `${p.condition}. ${T("aiFix", "unclear", ccName(p.cc), dataText(p.listReason), p.eu)}`,
    "rec.verifyOfficial": () => "Read the eligibility section of the official call document before applying: it could not be verified here.", "rec.officialWarn": () => "The official document sets a condition that may limit your role: see the quoted text.",
    "rec.notEligible": () => "A mandatory requirement is not met. Unless the call document says otherwise, focus on other calls.", "rec.complete": (p) => `Complete the profile: ${listOf(p.fields, fieldName)}.`,
    "rec.checkCountry": (p) => `Read the eligible-countries section of the call for ${ccName(p.cc)}.`, "rec.checkApplicant": () => "Confirm in the call conditions that your type of organisation can apply.",
    "rec.geo": (p) => `Plan the project in ${regionName(p.region, "en")} with partners from there, and check the call's conditions for them.`,
    "rec.partners": (p) => `Find partners${p.need ? ` from at least ${p.need} other eligible countries` : ""} well before the deadline.`, "rec.rule": () => "Verify the quoted requirement in the official text.",
    "rec.groups": () => "Explain in the proposal how your target groups relate to the beneficiaries named in the call.", "rec.readDocument": () => "The source shows only part of the conditions: read the call document.", "rec.officialPage": () => "Open the official call page; it prevails over this assessment.",
  },
  sr: {
    "country.Y": (p) => `Država ${ccName(p.cc)} je podobna.`, "country.P": (p) => `Država ${ccName(p.cc)} je podobna uz uslov. ${p.reason}`, "country.C": (p) => `Podobnost za državu ${ccName(p.cc)} nije navedena u izvornim podacima. ${p.reason}`,
    "country.N": (p) => `Država ${ccName(p.cc)} nije podobna. ${p.reason}`, "country.notListed": (p) => `Nema podataka o podobnosti za državu ${ccName(p.cc)}.`, "country.missing": () => "U profilu nedostaje država sedišta.",
    "applicant.listed": (p) => `Vrsta vaše organizacije je među podnosiocima za ovaj poziv (${listOf(p.listed, appName)}). ${p.note || ""}`, "applicant.notStated": () => "Podaci o pozivu ne navode vrste podnosilaca.",
    "applicant.informal": () => "Neformalna grupa nije pravno lice: proverite da li poziv prihvata takve podnosioce.", "applicant.individualsOnly": (p) => `Poziv je namenjen pojedincima (${listOf(p.listed, appName)}), ne organizacijama. ${appSrc(p)}`,
    "applicant.notListed": (p) => `Vrsta vaše organizacije nije među navedenim podnosiocima (${listOf(p.listed, appName)}). Proverite uslove poziva.`, "applicant.missing": () => "U profilu nedostaje vrsta organizacije.",
    "applicant.restricted": (p) => `Poziv je ograničen na: ${listOf(p.allowed, appName)}, a vrsta vaše organizacije nije među njima. ${appSrc(p)}`,
    "applicant.restrictedPass": (p) => `Poziv je ograničen na: ${listOf(p.allowed, appName)}, i vrsta vaše organizacije je među njima. ${appSrc(p)}`,
    "applicant.restrictedCheck": (p) => `Poziv je ograničen na: ${listOf(p.allowed, appName)}. Proverite da li vaša organizacija ispunjava taj uslov. ${appSrc(p)}`,
    "applicant.smeCheck": (p) => `Poziv je ograničen na: ${listOf(p.allowed, appName)}. Prema Preporuci Komisije 2003/361/EZ organizacija bilo kog pravnog oblika koja obavlja privrednu delatnost može biti MSP ako ima manje od 250 zaposlenih i javni organi ne kontrolišu 25% ili više nje: proverite da li vaša organizacija ispunjava taj uslov. ${appSrc(p)}`,
    "applicant.leadOnly": (p) => `Nosilac projekta mora biti: ${listOf(p.allowed, appName)}. I dalje možete učestvovati kao partner. ${appSrc(p)}`,
    "applicant.individualsMentioned": (p) => `Tekst poziva pominje: ${listOf(p.listed, appName)}, što ne govori da li organizacije mogu da konkurišu ili da budu domaćini granta. Proverite uslove poziva.`,
    "partnership.individual": () => "Samo pojedinačne prijave.", "partnership.alone": () => "Može da konkuriše jedan podnosilac.", "partnership.unspecified": () => "Podaci o pozivu ne navode uslov konzorcijuma. Proverite uslove poziva.",
    "partnership.consortiumMet": (p) => `Potreban konzorcijum: profil navodi partnere u ${srOther(p.have)} (potrebno: ${p.need}).`,
    "geo.inside": (p) => `Aktivnosti poziva odvijaju se u regionu: ${regionName(p.region, "sr")}; profil pokazuje vezu sa njim (država, partneri ili rad tamo).`,
    "geo.outside": (p) => `Aktivnosti poziva odvijaju se u regionu: ${regionName(p.region, "sr")}. Vaša organizacija i dalje može da učestvuje iz ${p.cc || "svoje države"} ako je država prihvatljiva, ali aktivnosti moraju biti tamo i poziv obično traži partnere odande. Profil ne navodi partnere ni rad u tom regionu.`,
    "partnership.consortiumGap": (p) => `Potreban konzorcijum${p.need ? `: partneri iz najmanje ${srNeed(p.need)}` : ""}. Profil navodi partnere u ${p.have}. ${p.note || ""}`,
    "partnership.consortiumMissing": (p) => `Potreban konzorcijum; profil nema podatke o partnerima. ${p.note || ""}`,
    "rule.established.pass": (p) => `Pravno osnovana najmanje ${srYears(p.years)} pre roka: osnovana ${p.year}.`, "rule.established.fail": (p) => `Mora biti pravno osnovana najmanje ${srYears(p.years)} pre roka (${String(p.deadline).slice(0, 10)}); osnovana ${p.year}.`,
    "rule.established.date": (p) => `Mora biti pravno osnovana najmanje ${srYears(p.years)} pre roka (${String(p.deadline).slice(0, 10)}); osnovana ${p.year}: odlučuje tačan datum registracije.`, "rule.established.missing": (p) => `Mora biti pravno osnovana najmanje ${srYears(p.years)} pre roka; godina osnivanja nedostaje.`,
    "rule.engo": () => "Podnosilac mora biti evropska nevladina organizacija aktivna u obrazovanju i obuci ili radu sa mladima.", "rule.heis.warn": () => "Ova aktivnost je namenjena visokoškolskim ustanovama, a vaša organizacija to nije. To može diskvalifikovati prijavu: proverite dokument poziva.",
    "rule.heis.pass": () => "Visokoškolska ustanova, kako aktivnost zahteva.", "rule.heis.missing": () => "Vrsta organizacije nedostaje; aktivnost je namenjena visokoškolskim ustanovama.",
    "rule.media.fail": (p) => `Na ovu MEDIA šemu mogu da se prijave samo ${MEDIA_SR[p.kind] || MEDIA_SR.prod}. Vaša vrsta organizacije nije takva.`,
    "rule.media.check": (p) => `Prijavljuju se samo ${MEDIA_SR[p.kind] || MEDIA_SR.prod}, kojima je to glavna delatnost. Proverite da li to važi za vaše preduzeće.`,
    "rule.media.missing": (p) => `Vrsta organizacije nedostaje; ova MEDIA šema je samo za ${MEDIA_SR_GEN[p.kind] || MEDIA_SR_GEN.prod}.`,
    "rule.procurer.public": () => "Javni naručilac: projekte predkomercijalne i inovativne javne nabavke vode javni naručioci.",
    "rule.procurer.supplier": () => "Korisnici projekata nabavke su javni naručioci. Preduzeće se ne prijavljuje; kasnije može da učestvuje kao dobavljač (podizvođač).",
    "rule.procurer.other": () => "Korisnici moraju biti javni naručioci. Proverite da li vaša organizacija nabavlja kao javni naručilac.",
    "rule.procurer.missing": () => "Vrsta organizacije nedostaje; korisnici projekata nabavke su javni naručioci.",
    "rule.cofund.check": () => "Aktivnosti programskog sufinansiranja sprovode tela koja upravljaju programima istraživanja i inovacija ili ih finansiraju, kao što su ministarstva i fondovi. Proverite da li vaša organizacija vodi takav program.",
    "rule.cofund.missing": () => "Vrsta organizacije nedostaje; programsko sufinansiranje je za tela koja upravljaju programima istraživanja ili ih finansiraju.",
    "rule.cbcoord.pass": (p) => (p.kind === "hei" ? "Visokoškolska ustanova: može da koordinira, kako aktivnost zahteva." : "Ustanova za stručno obrazovanje: može da koordinira, kako aktivnost zahteva."),
    "rule.cbcoord.partner": () => "Koordinator može biti samo visokoškolska ustanova ili organizacija visokoškolskih ustanova. Vaša organizacija može da učestvuje kao partner ako je aktivna na tržištu rada ili u obrazovanju, obuci ili radu sa mladima.",
    "rule.cbcoord.check": () => "Koordinator mora biti organizacija aktivna u stručnom obrazovanju i obuci. Partneri moraju biti aktivni u stručnom obrazovanju ili na tržištu rada. Proverite koja uloga odgovara vašoj organizaciji.",
    "rule.cbcoord.missing": () => "Vrsta organizacije nedostaje; ova aktivnost postavlja uslov za koordinatora.",
    "role.coordType": () => "Poziv ograničava ko može da koordinira; vaša organizacija može da učestvuje kao partner.",
    "role.missing": () => "Dodajte državu i vrstu organizacije da biste videli moguću ulogu.",
    "role.none": () => "Niste prihvatljivi ni u jednoj ulozi.",
    "role.pcp": () => "Korisnici su javni naručioci; pogledajte uslov o nabavci.",
    "role.coordNonProfit": () => "Koordinator mora biti neprofitna organizacija; vaša organizacija može da učestvuje kao partner.",
    "role.forProfitPartner": () => "Profitne organizacije mogu da učestvuju samo kao partneri.",
    "role.coordRule": () => "Poziv postavlja uslov o tome ko koordinira; pogledajte provere iznad.",
    "role.single": () => "Pojedinačni podnosilac: vaša organizacija se prijavljuje samostalno.",
    "role.horizon": () => "Horizont Evropa ne postavlja dodatni uslov za koordinatora (Opšti aneks B). Tema poziva ipak može da ga doda.",
    "role.aiCoordinator": () => "AI provera je našla uslov za koordinatora koji vaša organizacija ne ispunjava (vidite zvanični tekst ispod). Važi samo za koordinatora.",
    "role.document": () => "Podaci ne navode ko može da koordinira. Pročitajte dokument poziva pre nego što preuzmete vođenje.",
    "str.sectors": (p) => `Zajedničke oblasti delovanja: ${listOf(p.sectors, sectorName)}.`, "str.words": (p) => `Reči zajedničke sa tekstom poziva: ${p.words.join(", ")}.`, "str.groups": (p) => `Poziv pominje vaše ciljne grupe: ${listOf(p.groups, groupName)}.`,
    "str.experience": (p) => `Iskustvo kao ${p.role === "both" ? "partner i koordinator" : p.role === "coordinator" ? "koordinator" : "partner"} u ${p.programme === "ERASMUS" ? "Erasmus+" : "EU"} projektima.`, "str.capacity": () => "Veličina tima odgovara veličini granta.", "str.country": (p) => `Država ${ccName(p.cc)} je u potpunosti podobna.`,
    "off.unverified": (p) => (p.status === "page_text" ? "Nijedan uslov ovog poziva nije preuzet po pravilima. Pročitan je deo o podobnosti sa stranice poziva; AI provera ispod poredi vašu organizaciju sa njim. Potvrdite rezultat u dokumentima poziva." : p.status === "not_researched" ? "Eligible Calls ne čita zvanična dokumenta ovog poziva (objavljen je van portala EU Funding & Tenders i UKRI). Obavezni uslovi nisu provereni: pročitajte ih u dokumentima poziva." : `Zvanični tekst o podobnosti nije mogao da se pročita (${OFFST_SR[p.status] || p.status}). Obavezni uslovi nisu provereni: pročitajte ih u dokumentu poziva.`),
    "off.read": (p) => `Zvanični tekst o podobnosti je pročitan (${p.title}). Nijedan uslov koji može automatski da se proveri ne isključuje vašu organizaciju; AI provera ispod navodi sve uslove.`,
    "off.country.pass": (p) => `Država ${ccName(p.cc)} je među podobnim državama navedenim u dokumentu poziva.`, "off.country.fail": (p) => `Dokument poziva navodi podobne države, a ${ccName(p.cc)} nije među njima.`,
    "off.natural.pass": () => "Fizička lica nisu podobna; vaša organizacija konkuriše kao organizacija.", "off.natural.fail": () => "Fizička lica nisu podobna za ovaj poziv.", "off.natural.missing": () => "Fizička lica nisu podobna; u profilu nedostaje vrsta organizacije.",
    "off.legal.fail": () => "Podnosioci moraju biti pravna lica; neformalna grupa to nije.", "off.legal.exceptional": () => "Podnosioci moraju biti pravna lica; subjekti bez pravnog subjektiviteta mogu da učestvuju samo izuzetno, ako njihovi predstavnici mogu da preuzmu pravne obaveze za njih.",
    "off.coordinator.forProfit": () => "Koordinator (glavni podnosilac) mora biti neprofitna organizacija: profitna organizacija može da učestvuje samo kao partner.", "off.forProfit.partner": () => "Profitne organizacije mogu da konkurišu samo u partnerstvu sa javnim ili neprofitnim organizacijama.",
    "off.public.pass": () => "Poziv je namenjen javnim telima; vaša vrsta organizacije to jeste.", "off.public.check": () => "Poziv je namenjen javnim telima: proverite da li vaša organizacija ispunjava uslov.",
    "off.consortium.met": (p) => `Potreban konzorcijum (${consText(p)}): profil navodi partnere u ${srOther(p.have)}.`, "off.consortium.gap": (p) => `Potreban konzorcijum (${consText(p)}): biće vam potrebni partneri iz najmanje ${srNeed(p.need)}; profil navodi ${p.have}.`,
    "off.consortium.missing": (p) => `Potreban konzorcijum (${consText(p)}); profil nema podatke o partnerima.`, "off.consortium.single": () => "Može da konkuriše jedan podnosilac.",
    "off.ai": (p) => `${p.condition}${p.reason ? ". " + p.reason : ""}`,
    "off.ai.coordinator": (p) => `${p.condition}${p.reason ? ". " + p.reason : ""}. ${T("aiCoordOnly")}`,
    "off.ai.country.list": (p) => `${p.condition}. ${T("aiFix", "list", ccName(p.cc), dataText(p.listReason), p.eu)}`,
    "off.ai.country.restrict": (p) => `${p.condition}. ${T("aiFix", "restrict", ccName(p.cc), dataText(p.listReason), p.eu)}`,
    "off.ai.country.security": (p) => `${p.condition}. ${T("aiFix", "security", ccName(p.cc), dataText(p.listReason), p.eu)}`,
    "off.ai.country.consortium": (p) => `${p.condition}. ${T("aiFix", "consortium", ccName(p.cc), dataText(p.listReason), p.eu)}`,
    "off.ai.country.unclear": (p) => `${p.condition}. ${T("aiFix", "unclear", ccName(p.cc), dataText(p.listReason), p.eu)}`,
    "rec.verifyOfficial": () => "Pre prijave pročitajte deo o podobnosti u zvaničnom dokumentu poziva: ovde nije mogao da se proveri.", "rec.officialWarn": () => "Zvanični dokument postavlja uslov koji može da ograniči vašu ulogu: pogledajte citirani tekst.",
    "rec.notEligible": () => "Obavezan uslov nije ispunjen. Osim ako dokument poziva ne kaže drugačije, usmerite se na druge pozive.", "rec.complete": (p) => `Dopunite profil: ${listOf(p.fields, fieldName)}.`,
    "rec.checkCountry": (p) => `Pročitajte deo poziva o podobnim zemljama za državu ${ccName(p.cc)}.`, "rec.checkApplicant": () => "Potvrdite u uslovima poziva da vaša vrsta organizacije može da konkuriše.",
    "rec.geo": (p) => `Planirajte projekat u regionu ${regionName(p.region, "sr")} sa partnerima odande i proverite uslove poziva za njih.`,
    "rec.partners": (p) => `Pronađite partnere${p.need ? ` iz najmanje ${srNeed(p.need)}` : ""} na vreme pre roka.`, "rec.rule": () => "Proverite citirani uslov u zvaničnom tekstu.",
    "rec.groups": () => "U predlogu objasnite kako su vaše ciljne grupe povezane sa korisnicima koje poziv navodi.", "rec.readDocument": () => "Izvor prikazuje samo deo uslova: pročitajte dokument poziva.", "rec.officialPage": () => "Otvorite zvaničnu stranicu poziva; ona je merodavna.",
  },
};
// Reasons and notes the importer writes in English are shown in Serbian on a Serbian page (org/datatext.js).
const dataText = (s) => (L() === "sr" && globalThis.ECsr ? globalThis.ECsr.data(s) : s);
const regionName = (id, lang) => { const r = REGION[id]; return r ? r[lang] || r.en : id; };
const codeText = (x) => {
  const f = CODES[L()][x.code] || CODES.en[x.code];
  const p = x.params && x.params.reason ? { ...x.params, reason: dataText(x.params.reason) } : x.params || {};
  return f ? f(p).trim() : x.code;
};

/* ---------- operation status ---------- */
// What the page is doing right now, tied to the real asynchronous work: nothing is shown while idle; a busy state
// (reading, ocr, analysing, researching, generating, drawing, saving) shows the moving mark and, where the work can
// be counted (pages read, OCR progress, parts analysed), a progress bar; completed and failed end the animation.
const OP_BUSY = new Set(["uploading", "reading", "ocr", "analysing", "researching", "generating", "drawing", "saving", "checking", "translating"]);
// The loading animation is kept for work that takes seconds (documents, AI, PDF); a quick save shows only its text.
const OP_ANIM = new Set(["uploading", "reading", "ocr", "analysing", "researching", "generating", "drawing", "checking", "translating"]);
// AI work that takes seconds to minutes: the status shows how long it has been running.
const OP_TIMED = new Set(["generating", "analysing", "checking", "translating", "researching"]);
function opState(el, state, detail = "", pct = null) {
  if (!el) return;
  if (el.bg) return bgSay(el, state, detail, pct);
  if (el._opTimer) { clearInterval(el._opTimer); el._opTimer = null; }
  if (state === "idle") { el.className = "op"; el.removeAttribute("aria-busy"); el.innerHTML = ""; return; }
  const busy = OP_BUSY.has(state), p = pct === null || pct === undefined || isNaN(pct) ? null : Math.max(0, Math.min(100, Math.round(pct)));
  el.className = `op op-${state}${busy ? " busy" : ""}${busy && p === null ? " sweep" : ""}`;
  el.setAttribute("aria-busy", busy ? "true" : "false");
  if (busy && OP_TIMED.has(state)) {
    const t0 = el._opStart && el._opState === state ? el._opStart : Date.now();
    el._opStart = t0; el._opState = state;
    el._opTimer = setInterval(() => {
      const tm = el.isConnected && el.querySelector(".op-time");
      if (!tm) { clearInterval(el._opTimer); el._opTimer = null; return; }
      const s = Math.floor((Date.now() - t0) / 1000); tm.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
    }, 1000);
  } else { el._opStart = null; el._opState = null; }
  el.innerHTML = `${busy && !OP_ANIM.has(state) ? "" : `<span class="op-ic${busy ? " ec-loader" : ""}" aria-hidden="true"></span>`}<span class="op-t"><b>${esc(T("op." + state))}</b>${detail ? ` <span>${esc(detail)}</span>` : ""}</span>${p !== null ? `<span class="op-bar" role="progressbar" aria-valuenow="${p}" aria-valuemin="0" aria-valuemax="100"><i style="width:${p}%"></i></span><span class="fine num">${p}%</span>` : ""}${busy && OP_TIMED.has(state) ? `<span class="op-time fine num" aria-hidden="true">0:00</span>` : ""}`;
}
/* ---------- generation and evaluation that keep running across pages ---------- */
// A running piece of AI work is a task, not a status line: it keeps its state here, writes it into whatever status line
// of its page is on screen, and shows it in a small box on every other page. The requests are sent by this tab, so
// closing or reloading it stops them and the browser asks first.
const BG = new Map();
const bgBusy = (key) => { const t = BG.get(key); return !!(t && !t.done); };
const bgGuard = (ev) => { ev.preventDefault(); ev.returnValue = ""; };
const ideaEl = (id, sel) => document.querySelector(`article.idea[data-idea="${CSS.escape(id)}"]${sel ? " " + sel : ""}`);
function bgStart(key, t) {
  const task = { bg: true, key, done: false, state: "generating", text: "", pct: null, ...t };
  BG.set(key, task); window.addEventListener("beforeunload", bgGuard);
  return task;
}
// What the page of a task shows while it runs: its status, and the buttons that would start it a second time held back.
function bgPaint(t) {
  const el = t.find();
  if (!el) return false;
  opState(el, t.state, t.text, t.pct);
  if (!t.done && t.hold) t.hold().forEach((b) => { if (b) b.disabled = true; });
  return true;
}
function bgSay(t, state, detail, pct) {
  if (state === "idle") return;
  Object.assign(t, { state, text: detail, pct });
  if (BG.get(t.key) === t) { bgPaint(t); bgDraw(); }
}
// Ends a task; ok false or a failed status keeps it listed until it has been seen or closed.
function bgEnd(t) {
  if (BG.get(t.key) !== t) return;
  t.done = true;
  if (![...BG.values()].some((x) => !x.done)) window.removeEventListener("beforeunload", bgGuard);
  if (t.find()) BG.delete(t.key);
  bgDraw();
}
function bgDraw() {
  let box = document.getElementById("ecTasks");
  if (!box) { box = document.createElement("div"); box.id = "ecTasks"; box.className = "ec-tasks"; box.setAttribute("role", "status"); box.setAttribute("aria-live", "polite"); document.body.appendChild(box); }
  const away = [...BG.values()].filter((t) => !t.find());
  box.innerHTML = away.map((t) => `<div class="ec-job" data-bg="${esc(t.key)}"><div class="ec-job-h"><b>${esc(t.name)}</b><span class="fine">${esc(t.orgName || "")}</span>${t.done ? `<button type="button" class="linkbtn ec-job-x" aria-label="${esc(T("jobClose"))}">×</button>` : ""}</div>
    <div class="op"></div><a href="${esc(t.href)}">${esc(T(t.done && t.state !== "failed" ? "bgOpen" : "bgView"))} →</a></div>`).join("");
  away.forEach((t, i) => {
    const c = box.children[i];
    opState(c.querySelector(".op"), t.state, t.text, t.pct);
    const x = c.querySelector(".ec-job-x"); if (x) x.addEventListener("click", () => { BG.delete(t.key); bgDraw(); });
    c.querySelector("a").addEventListener("click", () => { ST.toIdea = t.ideaId || null; });
  });
  const doc = document.getElementById("ecJob");
  box.style.bottom = doc && !doc.hidden ? `${doc.offsetHeight + 24}px` : "";
}
// After a page is drawn: its running tasks take over their status lines again; a finished one seen here is done with.
function bgSync() {
  for (const t of [...BG.values()]) if (bgPaint(t) && t.done) BG.delete(t.key);
  bgDraw();
}
window.addEventListener("hashchange", () => setTimeout(bgDraw, 0));
const ownOrgName = () => (ST.org && ((ST.org.profile && ST.org.profile.name) || ST.org.name)) || "";
function ideaTask(kind, x, msgSel) {
  const orgId = ST.org.id, title = (ideaIn(x, L()) || x.idea || {}).title || "";
  return bgStart(kind + ":" + x.id, { orgId, ideaId: x.id, orgName: ownOrgName(), name: title, href: `#org/${orgId}/ideas`, find: () => ideaEl(x.id, msgSel),
    hold: () => [...(ideaEl(x.id) ? ideaEl(x.id).querySelectorAll('[data-act="appstart"],[data-act="appagain"],[data-act="appcont"],[data-act="evaluate"],[data-act="evimprove"],[data-act="del"],[data-uact],[data-qcfix],[data-tbcsave],[data-appform] [type="submit"]') : [])] });
}
// The page of an idea is drawn again when work on it ended while its card was replaced (the member came back meanwhile).
function bgRefresh(card, orgId) { if (card && !card.isConnected && new RegExp(`^#org/${orgId}/ideas$`).test(location.hash)) refresh(); }
// Placeholder cards with a soft shimmer where generated ideas will appear, one per selected call.
const ideaSkeletons = (n) => `<div class="skel-list" aria-hidden="true">${Array.from({ length: Math.max(1, Math.min(n, 3)) }, () =>
  `<div class="skel-card"><i class="sk w40"></i><i class="sk w90"></i><i class="sk w75"></i><i class="sk w60"></i></div>`).join("")}</div>`;

/* ---------- API ---------- */
async function api(method, path, body) {
  let r;
  // Remediation 12 (IA-09): every request names the page version; a write from an older page is refused (409
  // client_outdated) and the page is loaded again, so an old page never sends whole profiles or pre-filled lists.
  try { r = await fetch("/api" + path, { method, credentials: "same-origin", headers: { "content-type": "application/json", "x-requested-with": "eligiblecalls", "x-ec-client": CLIENT_VERSION }, body: body ? JSON.stringify(body) : undefined }); }
  catch { throw Object.assign(new Error("network"), { status: 0 }); }
  let j = null; try { j = await r.json(); } catch { /* not JSON */ }
  if (r.status === 409 && j && j.error === "client_outdated") { location.reload(); throw Object.assign(new Error("client_outdated"), { status: 409, data: j }); }
  if (method !== "GET" && /^\/orgs\//.test(path) && AI_PATH.test(path)) aiRefresh();
  if (!r.ok) throw Object.assign(new Error((j && j.error) || "server_error"), { status: r.status, data: j });
  return j;
}
// Requests that can use AI actions; after each one the "AI actions left" line is read again (one small request).
const AI_PATH = /\/(extract|research|assistant|ideas|evaluate|evaluation|official-checks|fit-explanation|proposal|translation|translate|improve|develop)(\/|$)/;
let aiTimer = null;
function aiRefresh() {
  clearTimeout(aiTimer);
  aiTimer = setTimeout(async () => {
    try { const a = await api("GET", "/me/ai"); if (ST.me && ST.me.user) ST.me.ai = a; aiLeftDraw(); } catch { /* keeps the last value */ }
  }, 400);
}
const aiLeftText = () => {
  const a = ST.me && ST.me.ai;
  if (!a) return "";
  const t = new Intl.DateTimeFormat(L() === "sr" ? "sr-Latn-RS" : "en-GB", { hour: "2-digit", minute: "2-digit" }).format(new Date(a.resetAt));
  return T("aiLeft", a.left, a.limit, t);
};
function aiLeftDraw() { const el = document.getElementById("oiAiLeft"); if (el) { el.textContent = aiLeftText(); el.classList.toggle("bad", !!(ST.me && ST.me.ai && ST.me.ai.left === 0)); } }

/* ---------- state ---------- */
const ST = { me: undefined, org: null, results: null, resultsKey: "", stats: null, statsGen: "", filters: { status: "", prog: "", dl: "", high: false, sort: "score", shown: 30 }, review: null, guide: null, evalSel: {}, compare: new Set() };
// A workspace view finishing after the visitor has left the workspace must not paint over the page now shown.
const DETACHED = document.createElement("div");
const app = () => (/^#(org|signin=)/.test(location.hash) ? document.getElementById("app") : DETACHED);
const go = (h) => { if (location.hash === "#" + h) EC.route(); else location.hash = h; };
const fmtTime = (ms) => new Intl.DateTimeFormat(L() === "sr" ? "sr-Latn-RS" : "en-GB", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(ms));

async function loadMe(force) { if (ST.me === undefined || force) { try { ST.me = await api("GET", "/me"); } catch (e) { ST.me = { user: null, error: e.message }; } } return ST.me; }
// Official eligibility conditions of all calls (site/org/eligibility.json, ingest/eligibility_docs.py), loaded once.
// Serbian to English glossary for the thematic match (site/org/glossary-sr-en.json), loaded once.
async function loadGlossary() {
  if (ST.gloss === undefined) { try { const r = await fetch("org/glossary-sr-en.json", { cache: "no-cache" }); ST.gloss = r.ok ? await r.json() : null; } catch { ST.gloss = null; } if (ST.gloss) setGlossary(ST.gloss); }
  return ST.gloss;
}
async function loadElig() {
  if (ST.elig === undefined) { try { const r = await fetch("org/eligibility.json", { cache: "no-cache" }); ST.elig = r.ok ? await r.json() : null; } catch { ST.elig = null; } }
  return ST.elig;
}
// AI checks of this organisation's profile against official texts; only those made with the current profile count.
async function loadOfficial(id) {
  let checks; try { checks = (await api("GET", `/orgs/${id}/official-checks`)).checks; } catch { checks = []; }
  if (routeOrg() !== id) return checks;   // PCFA-10 (AUD09-N01): another organisation is open now; its checks stay
  ST.off = checks; ST.offKey = ST.off.map((x) => x.callId + ":" + x.at).join("|");
  return checks;
}
// Stored official checks count only while current: same profile version, current trust policy, same trusted fields.
const aiMap = () => Object.fromEntries(currentChecks(ST.off, ST.org.profile, ST.org.version).map((x) => [x.callId, x.conditions.map((c) => ({ ...c, title: x.source.title, url: x.source.url }))]));
const assessOpts = () => ({ stats: ST.stats || buildDF(activeCalls()), elig: ST.elig || null, ai: aiMap() });
// PCFA-10 (AUD09-N01): the organisation in the address bar (#org/<id>/...), or null on other pages.
// Remediation 12 final (re-audit RA-01): a section keeps what it loaded in ST (lists that exports and handlers read) only
// while its organisation is still the open one.
const stillOpen = (id) => routeOrg() === id && !!ST.org && ST.org.id === id;
const routeOrg = () => { const p = decodeURIComponent(location.hash.slice(1)).split("/"); return p[0] === "org" && p[1] ? p[1] : null; };
// Loads an organisation. It becomes the organisation on screen (ST.org) only if the address still names it when the answer
// arrives: an answer for an organisation the member has left (a decision, a reading, a save) never replaces the one open now.
// The caller gets the loaded organisation either way and must check `ST.org.id` before drawing or navigating.
async function loadOrg(id, force) {
  if (!force && ST.org && ST.org.id === id) return ST.org;
  const [org] = await Promise.all([api("GET", "/orgs/" + id), loadElig(), loadOfficial(id), loadGlossary()]);
  if (routeOrg() !== id) return org;
  ST.org = org; ST.review = null;
  try { localStorage.setItem("konkursi.org", JSON.stringify(id)); } catch {}
  return ST.org;
}
const canEdit = () => ST.org && (ST.org.role === "owner" || ST.org.role === "editor");

function activeCalls() { return (EC.CALLS || []).filter((c) => EC.isOpen(c)); }
// The profile as matching sees it: with the English copies of its free text where they exist (src/org/translate.js).
// One object per profile version and set of copies, so the rules engine's per-profile memo works.
function matchProfile() {
  const o = ST.org, te = (o.translation && o.translation.textEn) || {};
  const key = o.id + "@" + o.version + "@" + textHash(JSON.stringify(te));
  if (ST.mpKey !== key) { ST.mp = Object.keys(te).length ? { ...o.profile, textEn: te } : o.profile; ST.mpKey = key; }
  return ST.mp;
}
function results() {
  const calls = activeCalls();
  matchProfile();
  const key = ST.org.id + "@" + ST.org.version + "@" + EC.META.generated + "@" + calls.length + "@" + (ST.elig ? ST.elig.generated : "-") + "@" + (ST.offKey || "") + "@" + ST.mpKey + "@" + glossaryVersion();
  if (ST.resultsKey === key && ST.results) return ST.results;
  if (ST.statsGen !== EC.META.generated) { ST.stats = buildDF(calls); ST.statsGen = EC.META.generated; }
  const byId = new Map(calls.map((c) => [c.id, c]));
  ST.results = assessAll(matchProfile(), calls, assessOpts()).map((r) => ({ ...r, call: byId.get(r.callId) }));
  ST.resultsKey = key; ST.resultsAt = Date.now();
  return ST.results;
}

/* ---------- entry ---------- */
async function render(h) {
  try {
    if (h.startsWith("signin=")) return renderSignin(h.slice(7));
    const parts = h.split("/");
    const me = await loadMe(parts[1] === "signin-error");
    if (!me.user) return renderLogin(parts[1] === "signin-error" ? parts[2] : me.error, me.signin);
    // Signed in: the views below read the call data (with the conditions texts), which may still be loading.
    if (!EC.META || !(await EC.needConditions())) {
      app().innerHTML = `<div class="wrap loading">${esc(T("loadingPage"))}</div>`;
      await EC.dataReady; await EC.needConditions();
      if (decodeURIComponent(location.hash.slice(1)) !== h) return;
    }
    if (parts[1] === "signin-error") return location.replace("#org");
    if (h === "org") {
      if (!me.orgs.length) return renderCreate();
      let last = null; try { last = JSON.parse(localStorage.getItem("konkursi.org")); } catch {}
      const id = me.orgs.some((o) => o.id === last) ? last : me.orgs[0].id;
      return location.replace("#org/" + id);
    }
    if (parts[1] === "new") return renderCreate();
    if (parts[1] === "admin") return await renderAdmin(parts.slice(2));
    const id = parts[1];
    let sec = parts[2] || "overview", arg = parts.slice(3).join("/");
    if (!ST.quiet) shell(id, sec, `<div class="page-wait" role="status" aria-busy="true">${esc(T("loadingPage"))}</div>`);
    await loadOrg(id);
    if (routeOrg() !== id || !ST.org || ST.org.id !== id) return;   // PCFA-10: the member went elsewhere meanwhile; that page draws itself
    const body = await ({ overview: secOverview, setup: secSetup, profile: secProfile, documents: secDocuments, matching: secMatching, match: secReport, ideas: secIdeas, evaluation: secEvaluation, reports: secReports, settings: secSettings }[sec] || secOverview)(arg);
    // Remediation 12 final (independent audit FA-01): the section's own requests may answer after the member opened another
    // page or organisation; a section is drawn, and its handlers bound to ST.org, only while its organisation and section
    // are still the open ones. (A section may drop its own argument from the address, as matching does with a preset.)
    const now = decodeURIComponent(location.hash.slice(1)).split("/");
    if (now[0] !== "org" || now[1] !== id || (now[2] || "overview") !== sec || !ST.org || ST.org.id !== id) return;
    shell(id, sec === "match" ? "matching" : sec === "report" ? "reports" : sec, body);
    afterRender[sec] && afterRender[sec](arg);
    bgSync();
  } catch (e) {
    if (e.status === 401) { ST.me = undefined; return renderLogin(null, (await loadMe(true)).signin); }
    app().innerHTML = `<div class="wrap page"><h1>${esc(T("title"))}</h1><p class="note err">${esc(errText(e))}</p><p><a href="#org">${esc(T("nav.overview"))}</a></p></div>`;
  }
}

// Shows the result of an action on the page the user is on: the page is drawn again without the loading placeholder,
// at the same scroll position and with the same sections open. (refresh() is a navigation: it starts at the top.)
function detailsKey(d, i) { const c = d.closest("[data-idea]"); return (c ? c.dataset.idea : "") + ":" + (d.id || d.dataset.ev || d.querySelector("summary") && d.querySelector("summary").textContent.replace(/[\d.,/%\s]+/g, " ").trim().slice(0, 40) || i); }
let refreshing = null;
function refresh() {
  if (refreshing) return refreshing;
  const y = scrollY, open = new Set([...app().querySelectorAll("details")].map((d, i) => (d.open ? detailsKey(d, i) : null)).filter(Boolean));
  ST.quiet = true;
  refreshing = render(decodeURIComponent(location.hash.slice(1))).finally(() => {
    ST.quiet = false; refreshing = null;
    app().querySelectorAll("details").forEach((d, i) => { if (open.has(detailsKey(d, i))) d.open = true; });
    scrollTo(0, y);
  });
  return refreshing;
}
EC.refresh = refresh;

function shell(id, sec, body) {
  const me = ST.me, org = ST.org && ST.org.id === id ? ST.org : null;
  const items = ["overview", "setup", "profile", "documents", "matching", "ideas", "evaluation", "reports", "settings"];
  const soon = new Set();
  app().innerHTML = `<div class="wrap oi">
    <aside class="oi-side">
      <div class="oi-org"><span class="eyebrow">${esc(T("title"))}</span><span class="n">${esc(org ? org.name : "")}</span>
        ${me.orgs.length > 1 ? `<select id="oiSwitch" aria-label="${esc(T("orgSwitch"))}">${me.orgs.map((o) => `<option value="${o.id}"${o.id === id ? " selected" : ""}>${esc(o.name)}</option>`).join("")}</select>` : ""}
        <span class="fine">${esc(me.user.email)}${org ? " · " + esc(T("roles." + org.role)) : ""}</span>
        <span class="fine${me.ai && me.ai.left === 0 ? " bad" : ""}" id="oiAiLeft">${esc(aiLeftText())}</span></div>
      <nav class="oi-nav" aria-label="${esc(T("title"))}">${items.map((s) => `<a href="#org/${id}/${s}"${s === sec ? ' aria-current="page"' : ""}>${esc(T("nav." + s))}${soon.has(s) ? `<span class="soon">${esc(T("soon"))}</span>` : ""}</a>`).join("")}</nav>
      <div class="fine"><a href="#org/new">${esc(T("newOrg"))}</a>${me.user.admin ? ` · <a href="#org/admin">${esc(T("adminTitle"))}</a>` : ""} · <button type="button" class="linkbtn" id="oiOut">${esc(T("signOut"))}</button></div>
    </aside>
    <div class="oi-main">${body}</div></div>`;
  const sw = document.getElementById("oiSwitch"); if (sw) sw.addEventListener("change", () => go("org/" + sw.value + "/" + sec));
  bindAccount();
}
const afterRender = {};

/* ---------- administrator: premium access requests, users, subscription settings ---------- */
const ADM_ST = ["pending_payment", "payment_submitted", "active", "rejected", "revoked", "expired"];
const dOnly = (ms) => (ms ? new Intl.DateTimeFormat(L() === "sr" ? "sr-Latn-RS" : "en-GB", { day: "numeric", month: "short", year: "numeric" }).format(new Date(ms)) : "");
const stBadge = (st) => `<span class="st st-${esc(st)}">${esc(T("admSt." + st))}</span>`;
async function renderAdmin(parts) {
  const me = ST.me;
  if (!me.user.admin) { app().innerHTML = `<div class="wrap page"><h1>${esc(T("adminTitle"))}</h1><p class="note err">${esc(T("errors.not_found"))}</p><p><a href="#org">${esc(T("nav.overview"))}</a></p></div>`; return; }
  app().innerHTML = `<div class="wrap page adm"><div class="page-wait" role="status" aria-busy="true">${esc(T("loadingPage"))}</div></div>`;
  const [d, u] = await Promise.all([api("GET", "/admin/access"), api("GET", "/admin/usage").catch(() => null)]);
  const focus = parts[0] === "r" ? parts[1] : null;
  const f = ST.admFilter || "open";
  const isOpen = (r) => r.effective === "pending_payment" || r.effective === "payment_submitted";
  const counts = Object.fromEntries(ADM_ST.map((k) => [k, d.requests.filter((r) => r.current && r.effective === k).length]));
  const shown = d.requests.filter((r) => r.id === focus || (f === "open" ? isOpen(r) && r.current : f === "all" ? true : r.current && r.effective === f));
  const set = d.settings;
  const planName = (id) => { const pl = set.plans.find((x) => x.id === id); return pl ? pl.name + (pl.price ? " · " + pl.price : "") : id || ""; };
  const reqRow = (r) => `<tr id="ar-${esc(r.id)}"${r.id === focus ? ' class="hl"' : ""}>
      <td>${esc(fmtTime(r.requestedAt))}${r.paidAt ? `<div class="fine">${esc(T("admPaidAt", fmtTime(r.paidAt)))}</div>` : ""}</td>
      <td>${r.name ? `<b>${esc(r.name)}</b><div class="fine">${esc(r.email)}</div>` : `<b>${esc(r.email)}</b>`}${r.org ? `<div class="fine">${esc(r.org)}</div>` : ""}</td>
      <td>${esc(planName(r.plan))}${r.paymentRef ? `<div class="fine">${esc(T("admRef"))}: ${esc(r.paymentRef)}</div>` : ""}</td>
      <td>${stBadge(r.effective)}${r.current ? "" : `<div class="fine">${esc(T("admOld"))}</div>`}${r.grantedAt ? `<div class="fine">${esc(T("admGranted", dOnly(r.grantedAt)))}</div>` : ""}${r.expiresAt ? `<div class="fine">${esc(T("admEnds", dOnly(r.expiresAt)))}</div>` : ""}
        <div class="fine">${r.notified ? esc(T("admMailed")) : `<span class="bad">${esc(T("admNotMailed", r.notifyError || "-"))}</span> <button type="button" class="linkbtn" data-rn="${esc(r.id)}">${esc(T("admResend"))}</button>`}</div>${r.decidedBy ? `<div class="fine">${esc(T("admBy", r.decidedBy))}</div>` : ""}${r.adminNote ? `<div class="fine">“${esc(r.adminNote)}”</div>` : ""}</td>
      <td><details class="adm-act"${r.id === focus ? " open" : ""}><summary>${esc(T("admManage"))}</summary>
        <div class="fld"><label for="an-${esc(r.id)}">${esc(T("admNote"))}</label><input type="text" id="an-${esc(r.id)}" maxlength="1000" value="${esc(r.adminNote)}"></div>
        <div class="fld"><label for="ad-${esc(r.id)}">${esc(T("admDays"))}</label><input type="number" id="ad-${esc(r.id)}" min="1" max="3660" placeholder="${set.accessDays || "∞"}"></div>
        <div class="oi-row">${r.effective !== "active" ? `<button type="button" class="btn" data-ra="approve" data-id="${esc(r.id)}">${esc(T("admApprove"))}</button>` : ""}
          ${r.effective === "pending_payment" ? `<button type="button" class="btn quiet" data-ra="paid" data-id="${esc(r.id)}">${esc(T("admMarkPaid"))}</button>` : ""}
          ${isOpen(r) ? `<button type="button" class="btn ghost" data-ra="reject" data-id="${esc(r.id)}">${esc(T("admReject"))}</button>` : ""}
          ${r.effective === "active" ? `<button type="button" class="btn ghost" data-ra="revoke" data-id="${esc(r.id)}">${esc(T("admRevoke"))}</button><button type="button" class="btn ghost" data-ra="expire" data-id="${esc(r.id)}">${esc(T("admExpire"))}</button>` : ""}</div>
      </details></td></tr>`;
  const userRow = (u) => `<tr><td>${u.name ? `<b>${esc(u.name)}</b><div class="fine">${esc(u.email)}</div>` : `<b>${esc(u.email)}</b>`}</td><td>${esc(dOnly(u.createdAt))}</td><td class="num">${u.ideaRuns}</td>
      <td>${stBadge(u.status)}${u.grantedAt && u.status === "active" ? `<div class="fine">${esc(T("admGranted", dOnly(u.grantedAt)))}</div>` : ""}${u.expiresAt && u.status === "active" ? `<div class="fine">${esc(T("admEnds", dOnly(u.expiresAt)))}</div>` : ""}</td>
      <td>${u.status === "active" ? `<button type="button" class="btn ghost" data-ua="revoke" data-uid="${esc(u.id)}">${esc(T("admRevoke"))}</button>` : `<button type="button" class="btn quiet" data-ua="grant" data-uid="${esc(u.id)}">${esc(T("admGrant"))}</button>`}</td></tr>`;
  // What still has to be set up, and the requests waiting (so nothing waits unseen when an e-mail failed).
  const setupHTML = () => {
    const c = d.config || { email: { ready: true, missing: [] }, payment: { instructions: true, unpriced: [] } };
    const waiting = d.requests.filter((r) => r.current && isOpen(r)), unmailed = waiting.filter((r) => !r.notified).length;
    const items = [];
    if (!c.email.ready) items.push(T("admMailOff", c.email.missing.join(", ")));
    else if (/resend\.dev/i.test(c.email.from || "")) items.push(T("admMailFrom", c.email.from));
    if (!c.payment.instructions) items.push(T("admPayOff"));
    if (c.payment.unpriced.length) items.push(T("admUnpriced", c.payment.unpriced.join(", ")));
    const wait = waiting.length ? `<p class="note${unmailed ? " err" : ""}">${esc(T("admWaiting", waiting.length, unmailed))}</p>` : "";
    return `<section class="oi-card adm-setup"><h2>${esc(T("admSetup"))}</h2>${wait}${items.length ? `<ul>${items.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : `<p class="fine">${esc(T("admSetupOk"))}</p>`}</section>`;
  };
  const planRow = (pl, i) => `<fieldset class="adm-plan" data-plan="${i}"><legend>${esc(T("admPlan"))} ${i + 1}</legend>
      <div class="fld"><label>${esc(T("admPlanId"))}<input type="text" data-k="id" maxlength="40" value="${esc(pl.id)}"></label></div>
      <div class="fld"><label>${esc(T("admPlanName"))}<input type="text" data-k="name" maxlength="80" value="${esc(pl.name)}"></label></div>
      <div class="fld"><label>${esc(T("admPlanPrice"))}<input type="text" data-k="price" maxlength="80" value="${esc(pl.price)}" placeholder="${esc(T("admPricePh"))}"></label></div>
      <div class="fld"><label>${esc(T("admPlanDesc"))}<textarea data-k="description" rows="2" maxlength="600">${esc(pl.description)}</textarea></label></div>
      ${set.plans.length > 1 ? `<button type="button" class="linkbtn" data-rmplan="${i}">${esc(T("del"))}</button>` : ""}</fieldset>`;
  app().innerHTML = `<div class="wrap page adm">
    <p class="fine"><a href="#org">← ${esc(T("nav.overview"))}</a> · <a href="/api/admin/users.csv">${esc(T("admCsv"))}</a></p>
    <h1>${esc(T("adminTitle"))}</h1><p class="lede">${esc(T("admLede"))}</p>
    ${setupHTML()}
    ${usageHTML(u)}
    <div class="adm-f" role="group" aria-label="${esc(T("admFilter"))}">${["open", ...ADM_ST, "all"].map((k) => `<button type="button" class="chip${k === f ? " on" : ""}" data-f="${k}" aria-pressed="${k === f}">${esc(k === "open" ? T("admOpen") : k === "all" ? T("admAll") : T("admSt." + k))}${k === "open" ? ` (${counts.pending_payment + counts.payment_submitted})` : k === "all" ? "" : ` (${counts[k]})`}</button>`).join("")}</div>
    <section class="oi-card"><h2>${esc(T("admRequests"))}</h2><div role="status" id="admMsg"></div>
      ${shown.length ? `<div class="tscroll"><table class="oi-t adm-t"><thead><tr><th>${esc(T("admWhen"))}</th><th>${esc(T("admUser"))}</th><th>${esc(T("admPlanCol"))}</th><th>${esc(T("admStatus"))}</th><th></th></tr></thead><tbody>${shown.map(reqRow).join("")}</tbody></table></div>` : `<p class="fine">${esc(T("none"))}</p>`}</section>
    <section class="oi-card"><h2>${esc(T("admUsers"))} (${d.users.length})</h2>
      <div class="tscroll"><table class="oi-t adm-t"><thead><tr><th>${esc(T("admUser"))}</th><th>${esc(T("admJoined"))}</th><th>${esc(T("admRuns"))}</th><th>${esc(T("admStatus"))}</th><th></th></tr></thead><tbody>${d.users.map(userRow).join("")}</tbody></table></div><div role="status" id="admUMsg"></div></section>
    <section class="oi-card"><h2>${esc(T("admSettings"))}</h2><p class="fine">${esc(T("admSettingsLede"))}</p>
      <form id="admSet">
        <div class="oi-cols"><div class="fld"><label for="asFree">${esc(T("admFree"))}</label><input type="number" id="asFree" min="0" max="100" value="${set.freeIdeaRuns}"></div>
        <div class="fld"><label for="asDays">${esc(T("admDaysDefault"))}</label><input type="number" id="asDays" min="1" max="3660" value="${set.accessDays || ""}" placeholder="∞"></div></div>
        <div id="asPlans">${set.plans.map(planRow).join("")}</div>
        <p><button type="button" class="linkbtn" id="asAdd">${esc(T("admAddPlan"))}</button></p>
        <div class="fld"><label for="asPay">${esc(T("admPay"))}</label><textarea id="asPay" rows="4" maxlength="2000">${esc(set.paymentInstructions)}</textarea></div>
        <div class="oi-row"><button class="btn" type="submit">${esc(T("admSave"))}</button></div><div role="status" id="asMsg"></div>
      </form></section></div>`;
  bindAccount();
  const ur = document.getElementById("auRefresh"); if (ur) ur.addEventListener("click", () => renderAdmin(parts));
  document.querySelectorAll("[data-f]").forEach((b) => b.addEventListener("click", () => { ST.admFilter = b.dataset.f; renderAdmin([]); }));
  const busy = async (el, out, fn) => { el.disabled = true; opState(out, "saving"); try { await fn(); ST.admNote = T("admDone"); await renderAdmin(parts); } catch (e) { out.className = "note err"; out.textContent = errText(e); el.disabled = false; } };
  document.querySelectorAll("[data-ra]").forEach((b) => b.addEventListener("click", () => {
    const id = b.dataset.id, days = parseInt(document.getElementById("ad-" + id).value, 10);
    busy(b, document.getElementById("admMsg"), () => api("POST", `/admin/access/${id}`, { action: b.dataset.ra, note: document.getElementById("an-" + id).value, ...(days > 0 ? { days } : {}) }));
  }));
  document.querySelectorAll("[data-rn]").forEach((b) => b.addEventListener("click", async () => {
    const out = document.getElementById("admMsg"); b.disabled = true; opState(out, "saving");
    try {
      const r = await api("POST", `/admin/access/${b.dataset.rn}/notify`);
      if (r.sent) { ST.admNote = T("admResent"); await renderAdmin(parts); }
      else { out.className = "note err"; out.textContent = T("admResendFail", r.reason || "-"); b.disabled = false; }
    } catch (e) { out.className = "note err"; out.textContent = errText(e); b.disabled = false; }
  }));
  document.querySelectorAll("[data-ua]").forEach((b) => b.addEventListener("click", () => busy(b, document.getElementById("admUMsg"), () => api("POST", `/admin/users/${b.dataset.uid}/access`, { action: b.dataset.ua }))));
  const readPlans = () => [...document.querySelectorAll("#asPlans .adm-plan")].map((fs) => Object.fromEntries([...fs.querySelectorAll("[data-k]")].map((i) => [i.dataset.k, i.value])));
  document.getElementById("asAdd").addEventListener("click", () => { set.plans = [...readPlans(), { id: "plan-" + (set.plans.length + 1), name: "", price: "", description: "" }]; document.getElementById("asPlans").innerHTML = set.plans.map(planRow).join(""); bindRm(); });
  const bindRm = () => document.querySelectorAll("[data-rmplan]").forEach((b) => b.addEventListener("click", () => { const pl = readPlans(); pl.splice(+b.dataset.rmplan, 1); set.plans = pl; document.getElementById("asPlans").innerHTML = set.plans.map(planRow).join(""); bindRm(); }));
  bindRm();
  document.getElementById("admSet").addEventListener("submit", (ev) => {
    ev.preventDefault();
    const days = parseInt(document.getElementById("asDays").value, 10), free = parseInt(document.getElementById("asFree").value, 10);
    const btn = ev.target.querySelector("button[type=submit]");
    busy(btn, document.getElementById("asMsg"), () => api("PUT", "/admin/settings", { subscription: { freeIdeaRuns: free >= 0 ? free : 1, accessDays: days > 0 ? days : null, plans: readPlans(), paymentInstructions: document.getElementById("asPay").value } }));
  });
  if (ST.admNote) { const m = document.getElementById("admMsg"); m.className = "note ok"; m.textContent = ST.admNote; ST.admNote = null; }
  if (focus) { const r = document.getElementById("ar-" + focus); if (r) r.scrollIntoView({ block: "center" }); }
}

// AI usage today (UTC day): each provider against the daily budget the site enforces, assistant and workspace use.
function usageHTML(u) {
  if (!u) return `<section class="oi-card"><h2>${esc(T("auTitle"))}</h2><p class="note err">${esc(T("errors.server_error"))}</p></section>`;
  const n = (x) => Math.round(x || 0).toLocaleString(L() === "sr" ? "sr-Latn-RS" : "en-GB");
  const bar = (used, budget) => { const p = budget ? Math.min(100, Math.round((100 * used) / budget)) : 0; return `<div class="au-bar" role="img" aria-label="${p}%"><span class="${p >= 90 ? "hi" : p >= 60 ? "mid" : "lo"}" style="width:${p}%"></span></div><span class="fine num">${p}%</span>`; };
  const reset = new Intl.DateTimeFormat(L() === "sr" ? "sr-Latn-RS" : "en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Belgrade" }).format(new Date(u.resetAt));
  return `<section class="oi-card au"><div class="oi-row au-head"><h2>${esc(T("auTitle"))}</h2><button type="button" class="btn ghost" id="auRefresh">${esc(T("auRefresh"))}</button></div>
    <p class="fine">${esc(T("auLede", u.day, reset, Math.round(u.workspaceShare * 100)))}</p>
    <div class="au-stats"><div><b>${n(u.assistant.messages)}</b><span class="fine">${esc(T("auMsgs", u.assistant.visitors, u.visitorLimit))}</span></div>
      <div><b>${n(u.workspace.actions)}</b><span class="fine">${esc(T("auActions", u.workspace.users.length, u.perUserLimit))}</span></div>
      <div><b>${n(u.providers.reduce((s, p) => s + p.requests, 0))}</b><span class="fine">${esc(T("auRequests"))}</span></div></div>
    <div class="tscroll"><table class="oi-t au-t"><thead><tr><th>${esc(T("auProvider"))}</th><th class="num">${esc(T("auUsed"))}</th><th class="num">${esc(T("auBudget"))}</th><th>${esc(T("auOfBudget"))}</th><th class="num">${esc(T("auReq"))}</th></tr></thead><tbody>
      ${u.providers.map((p) => `<tr><td>${esc(p.key === "workers-ai" ? "Workers AI" : p.key.startsWith("cerebras:") ? "Cerebras" : "Groq")}<div class="fine">${esc(p.name)}${p.configured ? "" : " · " + esc(T("auOff"))}</div></td><td class="num">${n(p.used)} <span class="fine">${esc(p.unit === "neurons" ? T("auNeurons") : T("auTokens"))}</span></td><td class="num">${n(p.budget)}${p.free ? `<div class="fine">${esc(T("auFree", n(p.free)))}</div>` : ""}</td><td><div class="au-p">${bar(p.used, p.budget)}</div></td><td class="num">${n(p.requests)}</td></tr>`).join("")}
    </tbody></table></div>
    ${(u.cached || []).length ? `<p class="fine">${esc(T("auCached", u.cached.reduce((s, c) => s + c.requests, 0), n(u.cached.reduce((s, c) => s + c.tokens, 0))))}</p>` : ""}
    ${(u.agents || []).length ? `<details open><summary>${esc(T("auAgents"))}</summary><p class="fine">${esc(T("auAgentsNote"))}</p><div class="tscroll"><table class="oi-t"><thead><tr><th>${esc(T("auFn"))}</th><th class="num">${esc(T("auNeurons"))}</th><th class="num">${esc(T("auTokens"))}</th><th class="num">${esc(T("auReq"))}</th></tr></thead><tbody>${u.agents.map((a) => `<tr><td>${esc(T("auAg." + a.key) || a.key)}</td><td class="num">${n(a.neurons)}</td><td class="num">${n(a.tokens)}</td><td class="num">${n(a.requests)}</td></tr>`).join("")}</tbody></table></div></details>` : ""}
    ${u.workspace.users.length ? `<details><summary>${esc(T("auUsers"))}</summary><table class="oi-t"><tbody>${u.workspace.users.map((x) => `<tr><td>${esc(x.email)}</td><td class="num">${x.count} / ${u.perUserLimit}</td></tr>`).join("")}</tbody></table></details>` : ""}
    <details><summary>${esc(T("auWeek"))}</summary><div class="tscroll"><table class="oi-t"><thead><tr><th>${esc(T("auDay"))}</th><th class="num">${esc(T("auReq"))}</th><th class="num">Workers AI (${esc(T("auNeurons"))})</th><th class="num">Groq (${esc(T("auTokens"))})</th><th class="num">${esc(T("auCacheCol"))}</th></tr></thead><tbody>
      ${u.days.map((x) => `<tr><td>${esc(x.day)}</td><td class="num">${n(x.requests)}</td><td class="num">${n(x.neurons)}</td><td class="num">${n(x.groqTokens)}</td><td class="num">${n(x.cached)}</td></tr>`).join("")}</tbody></table></div></details></section>`;
}

/* ---------- sign-in ---------- */
const GLOGO = '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 48 48"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.7 13.3l7.9 6.1C12.5 13.6 17.8 9.5 24 9.5z"/><path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.4 5.8c4.3-4 6.9-9.9 6.9-17.2z"/><path fill="#FBBC05" d="M10.6 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.1C1 16.6 0 20.2 0 24s1 7.4 2.7 10.7l7.9-6.1z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.4-5.8c-2.1 1.4-4.8 2.2-8.5 2.2-6.2 0-11.5-4.1-13.4-9.9l-7.9 6.1C6.6 42.6 14.6 48 24 48z"/></svg>';
function renderLogin(err, signin) {
  const sg = signin || { google: true, email: false };
  app().innerHTML = `<div class="wrap"><div class="auth">
    <span class="eyebrow">${esc(T("title"))}</span><h1>${esc(T("signinTitle"))}</h1><p>${esc(T("signinLede"))}</p>
    <label class="chk"><input type="checkbox" id="oiAccept"> <span>${T("accept", "#about")}</span></label>
    <label class="chk"><input type="checkbox" id="oiNews"> <span>${esc(T("news"))}</span></label>
    ${sg.google ? `<div><button class="btn big gbtn" type="button" id="oiGoogle">${GLOGO} ${esc(T("google"))}</button></div>` : ""}
    <div id="oiMsg" role="status">${err && err !== "signin" ? `<p class="note err">${esc(errText({ message: err }))}</p>` : !sg.google && !sg.email ? `<p class="note err">${esc(T("errors.google_off"))}</p>` : ""}</div>
    ${sg.email ? `<form id="oiLogin" novalidate style="display:grid;gap:12px"><h2 style="font-size:16px">${esc(T("orEmail"))}</h2>
      <div class="fld"><label for="oiEmail">${esc(T("email"))}</label><input type="email" id="oiEmail" autocomplete="email" required></div>
      <div id="oiTs"></div><div><button class="btn quiet" type="submit">${esc(T("sendLink"))}</button></div></form>` : ""}
  </div></div>`;
  const msg = document.getElementById("oiMsg");
  app().querySelectorAll('a[href="#about"]').forEach((a) => a.addEventListener("click", () => { try { sessionStorage.setItem("ec-scroll-accounts", "1"); } catch {} }));
  const g = document.getElementById("oiGoogle");
  if (g) g.addEventListener("click", () => {
    if (!document.getElementById("oiAccept").checked) { msg.innerHTML = `<p class="note err">${esc(T("acceptFirst"))}</p>`; return; }
    const q = new URLSearchParams({ accept: "1", news: document.getElementById("oiNews").checked ? "1" : "0", lang: L() });
    location.href = "/api/auth/google?" + q;
  });
  const form = document.getElementById("oiLogin");
  if (!form) return;
  const tsReady = EC.turnstileInto(document.getElementById("oiTs"));
  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const btn = form.querySelector("button[type=submit]");
    btn.disabled = true; msg.innerHTML = "";
    try {
      const token = await (await tsReady)();
      const r = await api("POST", "/auth/request", { email: document.getElementById("oiEmail").value, accept: document.getElementById("oiAccept").checked, news: document.getElementById("oiNews").checked, lang: L(), turnstile: token });
      msg.innerHTML = `<p class="note ok">${esc(T("linkSent"))}</p>` + (r.devLink ? `<p class="note">${esc(T("devLink"))} <a class="devlink" href="${esc(r.devLink)}">${esc(r.devLink)}</a></p>` : "");
    } catch (e) { msg.innerHTML = `<p class="note err">${esc(errText(e))}</p>`; }
    btn.disabled = false;
  });
}
function renderSignin(token) {
  history.replaceState(null, "", location.pathname + location.search + "#org"); // the token leaves the address bar
  app().innerHTML = `<div class="wrap"><div class="auth"><h1>${esc(T("continueTitle"))}</h1><div><button class="btn big" id="oiCont">${esc(T("continueBtn"))}</button></div><div id="oiMsg" role="status"></div></div></div>`;
  document.getElementById("oiCont").addEventListener("click", async (ev) => {
    ev.target.disabled = true;
    try { await api("POST", "/auth/verify", { token }); ST.me = undefined; go("org"); }
    catch (e) { document.getElementById("oiMsg").innerHTML = `<p class="note err">${esc(e.message === "link_invalid" ? T("linkInvalid") : errText(e))}</p><p><a href="#org">${esc(T("sendLink"))}</a></p>`; }
  });
}
// Sign out, and account deletion in two steps (the first click asks for confirmation).
function bindAccount() {
  const out = document.getElementById("oiOut");
  if (out && !out.dataset.bound) out.dataset.bound = "1", out.addEventListener("click", async () => { await api("POST", "/auth/logout").catch(() => {}); await ldocClear(); BG.clear(); bgDraw(); window.removeEventListener("beforeunload", bgGuard); ST.me = undefined; ST.org = null; go("org"); });
  const del = document.getElementById("oiDelMe"), msg = document.getElementById("oiAccMsg");
  if (!del || !msg || del.dataset.bound) return;
  del.dataset.bound = "1";
  del.addEventListener("click", () => {
    msg.innerHTML = `<p class="note warn">${esc(T("deleteAccountNote"))}</p><div class="oi-row"><button type="button" class="btn" id="oiDelYes">${esc(T("deleteAccountConfirm"))}</button><button type="button" class="btn ghost" id="oiDelNo">${esc(T("cancel"))}</button></div>`;
    document.getElementById("oiDelNo").addEventListener("click", () => { msg.innerHTML = ""; });
    document.getElementById("oiDelYes").addEventListener("click", async () => {
      try { await api("DELETE", "/me"); await ldocClear(); BG.clear(); bgDraw(); window.removeEventListener("beforeunload", bgGuard); ST.me = undefined; ST.org = null; go("org"); }
      catch (e) { msg.innerHTML = `<p class="note err">${esc(errText(e))}</p>`; }
    });
  });
}
// Onboarding v2: "New organisation" opens the quick setup itself. The member adds the website and the statute (and other
// documents); the files are read in this browser (OCR for scans), the website's start page is opened for its name and
// country (POST /me/site-identity, no model), and the basics (name, country, type) are suggested from what they say. The
// member checks them once: the name is what the attribution uses to tell the organisation's own statements from others'
// (src/org/subject.js), so the reading starts only after it. Then everything is read (runAll on the Research step).
const START = { files: [], site: null };
function renderCreate() {
  const me = ST.me && ST.me.user ? ST.me : null;
  const suggest = me ? websiteFromEmail(me.user.email) : null;
  app().innerHTML = `<div class="wrap"><form class="auth ob-create" id="obStart" novalidate><span class="eyebrow">${esc(T("title"))}</span><h1>${esc(OT("startTitle"))}</h1><p>${esc(OT("startLede"))}</p>
    <div class="fld"><label for="obSite">${esc(OT("startSite"))}</label><input type="url" id="obSite" placeholder="https://" autocomplete="url"></div>
    ${suggest ? `<p class="fine">${esc(OT("websiteHint", suggest))} <button type="button" class="linkbtn" data-usesite="${esc(suggest)}">${esc(OT("useIt"))}</button></p>` : ""}
    <div class="fld"><span class="lbl">${esc(OT("startFiles"))}</span><div class="drop"><label class="btn cta alt" for="obFiles">${esc(OT("upload"))}</label><input type="file" id="obFiles" accept="${ACCEPT}" multiple hidden><p class="fine">${esc(OT("startFilesNote"))}</p><ul class="st-list" id="obFileList"></ul></div></div>
    <div><button class="btn" type="submit" id="obGo">${esc(OT("startGo"))}</button></div><div class="op" id="oiMsg" role="status" aria-live="polite"></div>
    <p class="fine"><button type="button" class="linkbtn" id="obManual">${esc(OT("startManual"))}</button></p>
    ${me ? `<p class="fine">${esc(T("signedInAs", me.user.email))} · <button type="button" class="linkbtn" id="oiOut">${esc(T("signOut"))}</button>${me.orgs.length ? "" : ` · <button type="button" class="linkbtn" id="oiDelMe">${esc(T("deleteAccount"))}</button>`}</p><div id="oiAccMsg" role="status"></div>` : ""}</form></div>`;
  bindAccount();
  START.files = []; START.site = null;
  const use = document.querySelector("[data-usesite]"); if (use) use.addEventListener("click", () => { document.getElementById("obSite").value = use.dataset.usesite; });
  document.getElementById("obManual").addEventListener("click", () => renderCreateManual());
  const list = document.getElementById("obFileList");
  const drawFiles = () => { list.innerHTML = START.files.map((f, i) => `<li>${esc(f.name)} <button type="button" class="linkbtn" data-rmfile="${i}">${esc(T("remove") || "×")}</button></li>`).join(""); list.querySelectorAll("[data-rmfile]").forEach((b) => b.addEventListener("click", () => { START.files.splice(+b.dataset.rmfile, 1); drawFiles(); })); };
  document.getElementById("obFiles").addEventListener("change", (ev) => { for (const f of ev.target.files) if (START.files.length < 5 && !START.files.some((x) => x.name === f.name && x.size === f.size)) START.files.push(f); ev.target.value = ""; drawFiles(); });
  let busy = false;
  document.getElementById("obStart").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    if (busy) return;
    const msg = document.getElementById("oiMsg"), url = document.getElementById("obSite").value.trim();
    if (!url && !START.files.length) { opState(msg, "failed", OT("startNeed")); return; }
    busy = true; document.getElementById("obGo").disabled = true;
    const read = [];
    try {
      // the files, in this browser (the text stays here until the reading sends it part by part)
      for (let i = 0; i < START.files.length; i++) {
        const f = START.files[i];
        opState(msg, "reading", OT("readingFile", i + 1, START.files.length, f.name));
        try {
          const doc = await readDocument(f, (t) => opState(msg, "reading", `${OT("readingFile", i + 1, START.files.length, f.name)} ${t === f.name ? "" : t}`));
          const text = doc.text.replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
          read.push({ name: f.name, text, ok: text.replace(/\s/g, "").length >= 80, ocr: doc.ocrPages || 0 });
        } catch (e) { read.push({ name: f.name, text: "", ok: false, err: e.message === "type" ? T("badType") : e.message === "ocr_unavailable" ? T("ocrUnavailable") : errText(e) }); }
      }
      let site = null, siteErr = "";
      if (url) {
        opState(msg, "researching", OT("siteChecking"));
        try { site = await api("POST", "/me/site-identity", { url }); } catch (e) { siteErr = OT("siteFailed", obErr(e)); }
      }
      // the statute first: the file whose name or first lines say "statut"/"statute", else the first file read
      const ok = read.filter((x) => x.ok);
      const statute = ok.find((x) => /statut|statute|satzung/i.test(x.name + " " + x.text.slice(0, 400))) || ok[0] || null;
      const sug = suggestBasics({ statute: statute ? statute.text : "", site });
      msg.innerHTML = "";
      renderBasics({ url: site ? site.url : url, site, siteErr, files: read, sug });
    } catch (e) { busy = false; document.getElementById("obGo").disabled = false; opState(msg, "failed", errText(e)); }
  });
}
function renderBasics({ url, site, siteErr, files, sug }) {
  const countries = [...(EC.TAX.countries || [])].sort((a, b) => nm(a).localeCompare(nm(b)));
  const from = (k) => (k ? ` <span class="fine">(${esc(OT(k === "statute" ? "fromStatute" : "fromWebsite"))})</span>` : "");
  const country = sug.country || "RS";
  app().innerHTML = `<div class="wrap"><form class="auth ob-create" id="obBasics" novalidate><span class="eyebrow">${esc(T("title"))}</span><h1>${esc(OT("basicsTitle"))}</h1><p>${esc(OT("basicsLede"))}</p>
    ${siteErr ? `<p class="note warn">${esc(siteErr)}</p>` : ""}
    ${files.filter((f) => !f.ok).map((f) => `<p class="note warn">${esc(f.name)}: ${esc(f.err || T("scanned"))}</p>`).join("")}
    <div class="fld"><label for="oiName">${esc(OT("name"))}${from(sug.nameFrom)}</label><input type="text" id="oiName" maxlength="200" required autocomplete="organization" value="${esc(sug.name)}"></div>
    <div class="fld"><label for="obCountry">${esc(OT("country"))}${from(sug.countryFrom)}</label><select id="obCountry" required><option value=""></option>${countries.map((c) => `<option value="${c.id}"${c.id === country ? " selected" : ""}>${esc(nm(c))}</option>`).join("")}</select></div>
    <fieldset class="fld"><legend>${esc(OT("orgType"))}</legend><div class="chips" id="obType">${ORG_TYPES.map((o) => `<label><input type="radio" name="obType" value="${o.id}"${o.id === sug.orgType ? " checked" : ""}>${esc(nm(o))}</label>`).join("")}</div></fieldset>
    <div class="fld"><label for="obOther">${esc(nm(FIELD.otherNames))}${sug.otherNames && sug.otherNames.length ? from("statute") : ""}</label><input type="text" id="obOther" maxlength="300" placeholder="${esc(T("namesHint"))}" value="${esc((sug.otherNames || []).filter(otherNameOk).join("; "))}"><p class="fine">${esc(OT("otherNamesNote"))}</p></div>
    <div class="oi-row"><button class="btn" type="submit">${esc(OT("basicsGo"))}</button> <button type="button" class="btn quiet" id="obBack">${esc(OT("basicsBack"))}</button></div><div id="oiMsg" role="status" aria-live="polite"></div></form></div>`;
  document.getElementById("obBack").addEventListener("click", () => renderCreate());
  let busy = false;
  document.getElementById("obBasics").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    if (busy) return;
    const msg = document.getElementById("oiMsg"), say = (t, cls = "err") => { msg.innerHTML = `<p class="note ${cls}">${esc(t)}</p>`; };
    const name = document.getElementById("oiName").value.trim(), countryV = document.getElementById("obCountry").value;
    const type = (document.querySelector('input[name="obType"]:checked') || {}).value || "";
    if (!name) return say(OT("needName"));
    if (!countryV) return say(OT("needCountry"));
    if (!type) return say(OT("needType"));
    busy = true; say(OT("creating"), "");
    try {
      // the member's own values (profile save, member_declared): what the member saw and accepted here
      const r = await api("POST", "/orgs", { name });
      const o = await api("GET", "/orgs/" + r.id);
      const other = splitNames(document.getElementById("obOther").value).filter(otherNameOk).slice(0, 4).join("; ");
      const prof = { orgType: type, country: countryV, ...(url ? { website: url } : {}), ...(other ? { otherNames: other } : {}) };
      try { await api("PUT", `/orgs/${r.id}/profile`, { profile: prof, baseVersion: o.version }); }
      catch (e) { if (e.data && e.data.fields) { for (const k of Object.keys(e.data.fields)) delete prof[k]; await api("PUT", `/orgs/${r.id}/profile`, { profile: prof, baseVersion: o.version }).catch(() => {}); } }
      ST.autoAll = { orgId: r.id, url: url || "", files: files.filter((f) => f.ok).map((f) => ({ name: f.name, text: f.text })) };
      try { sessionStorage.setItem("konkursi.autoread." + r.id, "all"); } catch {}
      ST.me = undefined; go(`org/${r.id}/setup/research`);
    } catch (e) { busy = false; say(errText(e)); }
  });
}
// Quick setup, step 0 by hand: the organisation's identity only (name, country, type; website and identifiers if known).
// Each value is the member's own (profile save, member_declared). The rest is read from the organisation's sources.
function renderCreateManual() {
  const me = ST.me && ST.me.user ? ST.me : null;
  const suggest = me ? websiteFromEmail(me.user.email) : null;
  const countries = [...(EC.TAX.countries || [])].sort((a, b) => nm(a).localeCompare(nm(b)));
  app().innerHTML = `<div class="wrap"><form class="auth ob-create" id="oiCreate" novalidate><span class="eyebrow">${esc(T("title"))}</span><h1>${esc(OT("createTitle"))}</h1><p>${esc(OT("createLede"))}</p>
    <div class="fld"><label for="oiName">${esc(OT("name"))}</label><input type="text" id="oiName" maxlength="200" required autocomplete="organization"></div>
    <div class="fld"><label for="obCountry">${esc(OT("country"))}</label><select id="obCountry" required><option value=""></option>${countries.map((c) => `<option value="${c.id}"${c.id === "RS" ? " selected" : ""}>${esc(nm(c))}</option>`).join("")}</select></div>
    <fieldset class="fld"><legend>${esc(OT("orgType"))}</legend><div class="chips" id="obType">${ORG_TYPES.map((o) => `<label><input type="radio" name="obType" value="${o.id}">${esc(nm(o))}</label>`).join("")}</div></fieldset>
    <details class="ob-opt-ids"${suggest ? " open" : ""}><summary>${esc(OT("optional"))}</summary>
      <div class="fld"><label for="obSite">${esc(OT("website"))}</label><input type="url" id="obSite" placeholder="https://"></div>
      ${suggest ? `<p class="fine">${esc(OT("websiteHint", suggest))} <button type="button" class="linkbtn" data-usesite="${esc(suggest)}">${esc(OT("useIt"))}</button></p>` : ""}
      <div class="fld"><label for="obReg">${esc(OT("regNo"))}</label><input type="text" id="obReg" maxlength="60"></div>
      <div class="fld"><label for="obOid">${esc(OT("oid"))}</label><input type="text" id="obOid" maxlength="20"></div>
    </details>
    <div><button class="btn" type="submit">${esc(OT("start"))}</button></div><div id="oiMsg" role="status" aria-live="polite"></div>
    ${me ? `<p class="fine">${esc(T("signedInAs", me.user.email))} · <button type="button" class="linkbtn" id="oiOut">${esc(T("signOut"))}</button>${me.orgs.length ? "" : ` · <button type="button" class="linkbtn" id="oiDelMe">${esc(T("deleteAccount"))}</button>`}</p><div id="oiAccMsg" role="status"></div>` : ""}</form></div>`;
  bindAccount();
  const use = document.querySelector("[data-usesite]"); if (use) use.addEventListener("click", () => { document.getElementById("obSite").value = use.dataset.usesite; });
  let busy = false;
  document.getElementById("oiCreate").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    if (busy) return;
    const msg = document.getElementById("oiMsg"), say = (t, cls = "err") => { msg.innerHTML = `<p class="note ${cls}">${esc(t)}</p>`; };
    const name = document.getElementById("oiName").value.trim(), country = document.getElementById("obCountry").value;
    const type = (document.querySelector('input[name="obType"]:checked') || {}).value || "";
    if (!name) return say(OT("needName"));
    if (!country) return say(OT("needCountry"));
    if (!type) return say(OT("needType"));
    const extra = {};
    for (const [k, id] of Object.entries({ website: "obSite", registrationNumber: "obReg", oid: "obOid" })) { const v = document.getElementById(id).value.trim(); if (v) extra[k] = v; }
    busy = true; say(OT("creating"), "");
    try {
      const r = await api("POST", "/orgs", { name });
      const o = await api("GET", "/orgs/" + r.id);
      try { await api("PUT", `/orgs/${r.id}/profile`, { profile: { orgType: type, country, ...extra }, baseVersion: o.version }); }
      // a value the server refuses (for example a malformed web address) is left out; the others are saved
      catch (e) { if (e.data && e.data.fields) { const keep = { orgType: type, country, ...extra }; for (const k of Object.keys(e.data.fields)) delete keep[k]; await api("PUT", `/orgs/${r.id}/profile`, { profile: keep, baseVersion: o.version }).catch(() => {}); } }
      ST.me = undefined; go(`org/${r.id}/setup/research`);
    } catch (e) { busy = false; say(errText(e)); }
  });
}

/* ---------- overview ---------- */
const statusBadge = (s, checks) => (isUnconfirmed(s, checks) ? `<span class="st potential" data-unconfirmed>${esc(T("unconfirmed"))}</span>` : `<span class="st ${s}">${esc(T("statusL." + s))}</span>`);
const meter = (pct, cls = "") => `<div class="meter ${cls}"><i style="width:${Math.max(0, Math.min(100, pct))}%"></i></div>`;
// Compatibility scores everywhere use the same three colours (scoreTier); status badges use the mandatory checks.
// A call that is not eligible keeps its score for reference, in neutral grey: thematic similarity never overrides
// a failed mandatory condition, so it gets no green, yellow or red.
const tierCls = (score, status) => (status === "ineligible" ? "t-off" : "t-" + scoreTier(score));
const scoreMeter = (score, status) => meter(score, tierCls(score, status));
const scoreNum = (score, status) => `<b class="scn ${tierCls(score, status)}">${score}%</b>`;
const bandText = (bnd, status) => T(status === "ineligible" ? "bandOff" : "bandL." + bnd);
// Overview: the organisation's position at a glance. The statistics are shortcuts: each one opens the
// eligibility matching list with the filter it counts, the profile's missing fields or the saved ideas.
async function secOverview(arg) {
  const org = ST.org, p = org.profile, c = completeness(p), id = org.id;
  let savedIdeas = 0; try { savedIdeas = (await api("GET", `/orgs/${id}/ideas`)).ideas.filter((x) => x.status === "saved").length; } catch { /* shown as 0 */ }
  const res = results();
  let savedReports = 0; try { savedReports = (await api("GET", `/orgs/${id}/reports`)).reports.length; } catch { /* shown as 0 */ }
  const ok = res.filter((r) => r.status === "eligible" || r.status === "potential");
  const high = res.filter(isHigh);
  const soon = ok.filter((r) => r.score >= 60).map((r) => ({ r, dl: EC.nextDl(r.call) })).filter((x) => x.dl).sort((a, b) => a.dl.localeCompare(b.dl)).slice(0, 6);
  // Strengths rest only on trusted values (typed or confirmed), like the matching itself.
  const tp = trustedProfile(p);
  const strengths = [];
  if (tp.activityAreas && tp.activityAreas.length) strengths.push(`${T("dims.objectives")}: ${listOf(tp.activityAreas, sectorName)}`);
  if (tp.targetGroups && tp.targetGroups.length) strengths.push(`${T("dims.targetGroups")}: ${listOf(tp.targetGroups, groupName)}`);
  for (const k of ["euFunding", "erasmus"]) if (tp[k] === "coordinator" || tp[k] === "both") { strengths.push(nm(FIELD[k]) + ": " + nm(EXPERIENCE.find((x) => x.id === tp[k]))); break; }
  if (tp.partnerCountries && tp.partnerCountries.length) strengths.push(`${nm(FIELD.partnerCountries)}: ${listOf(tp.partnerCountries, ccName)}`);
  const stat = (href, label, v, extra = "", hint = "") => `<a class="stat go" href="${href}"><span class="l">${esc(label)}</span><span class="v">${v}</span>${extra}<span class="hint">${esc(hint)} →</span></a>`;
  return `<h1>${esc(org.name)}</h1>
    ${!p.country || !p.orgType ? `<p class="note warn">${esc(T("noCountry"))} <a href="#org/${id}/profile/missing">${esc(T("fillProfile"))}</a></p>` : ""}
    ${canEdit() && (!tp.orgType || !tp.country || c.pct < 50) ? `<p class="note" data-setup-banner>${esc(OT("banner"))} <a href="#org/${id}/setup">${esc(OT("bannerGo"))} →</a></p>` : ""}
    ${untrustedHTML()}
    <div class="oi-grid">
      ${stat(`#org/${id}/profile/missing`, T("complete"), c.pct + "%", meter(c.pct), c.missing.length ? T("goComplete") : T("goProfile"))}
      ${stat(`#org/${id}/matching/all`, T("analysed"), res.length, "", T("goList"))}
      ${stat(`#org/${id}/matching/high`, T("high"), high.length, "", T("goList"))}
      ${stat(`#org/${id}/matching/eligible`, T("eligibleN"), res.filter((r) => r.status === "eligible").length, "", T("goList"))}
      ${stat(`#org/${id}/ideas/saved`, T("savedIdeasN"), savedIdeas, "", T("goIdeas"))}
      ${stat(`#org/${id}/reports`, T("savedReportsN"), savedReports, "", T("goReports"))}
    </div>
    <div class="oi-card"><h2>${esc(T("upcoming"))}</h2>${soon.length ? `<div class="tw"><table class="oi-t upc"><tbody>${soon.map(({ r, dl }) => `<tr><td class="num">${esc(EC.fmtDate(dl))}</td><td><a href="#org/${id}/match/${encodeURIComponent(r.call.key)}">${trs(r.call.title)}</a><div class="fine">${esc((EC.P[r.call.programme] || {}).short || r.call.programmeName || "")}</div></td><td class="num">${scoreNum(r.score, r.status)}</td><td>${statusBadge(r.status)}</td></tr>`).join("")}</tbody></table></div>` : `<p class="fine">${esc(T("none"))}</p>`}</div>
    <div class="oi-cols mt">
      <div class="oi-card"><h2>${esc(T("missingTitle"))}</h2>${c.missing.length ? `<p>${fieldLinks(c.missing.slice(0, 12), id)}</p><p><a href="#org/${id}/profile/missing">${esc(T("fillProfile"))} →</a></p>` : `<p class="fine">${esc(T("missingNone"))}</p>`}
        <h2 class="mt">${esc(T("strengthsTitle"))}</h2>${strengths.length ? `<ul>${strengths.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : `<p class="fine">${esc(T("none"))}</p>`}</div>
    </div>
    <p><a class="btn quiet" href="#org/${id}/matching/all">${esc(T("openMatching"))} →</a></p>
    ${org.updatedAt ? `<p class="fine">${esc(T("lastUpdate", fmtTime(org.updatedAt), org.version))}</p>` : ""}`;
}
// Eligibility matching: every analysed call with its eligibility status and score. The argument sets a filter
// (from the overview statistics): all, high (70%+), eligible.
function secMatching(arg) {
  const F = ST.filters;
  if (arg === "all") Object.assign(F, { status: "", high: false, prog: "", dl: "", shown: 30 });
  if (arg === "high") Object.assign(F, { status: "", high: true, prog: "", dl: "", shown: 30 });
  if (arg === "eligible") Object.assign(F, { status: "eligible", high: false, prog: "", dl: "", shown: 30 });
  // A preset from the overview is applied once: the address goes back to the plain tab, so unticking a filter
  // re-renders without the preset being applied again.
  if (arg) try { history.replaceState(null, "", location.pathname + location.search + `#org/${ST.org.id}/matching`); } catch { /* keeps working, the preset stays in the address */ }
  return `<section id="oiMatches" class="matches">${matchingHTML()}</section>`;
}
afterRender.matching = () => bindMatching();

/* ---------- profile ---------- */
const GROUPS = { identity: ["name", "otherNames", "legalName", "orgType", "country", "city", "registeredOffice", "registrationNumber", "oid", "yearEstablished", "website"], about: ["description", "mission", "objectives", "activityAreas", "targetGroups", "geoScope"],
  experience: ["previousProjects", "euFunding", "erasmus", "fundingDetails", "eche"], capacity: ["employees", "volunteers", "infrastructure", "capacity", "expertise"], partners: ["partnerCountries", "partnerships"] };
// Source and trust status of a profile value. An unverified value (from a document, a website or the assistant) is not
// used for matching or eligibility until a member confirms it here (site/org/schema.js trustedProfile).
// Values shown in the profile that matching and eligibility do not use yet (unverified), with a link to confirm them.
// The notes about unverified values: found values (documents, websites, assistant) and lists of the earlier form.
function untrustedNotes(p) {
  const all = untrustedFields(p).length, legacy = legacyReviewFields(p).length, other = all - legacy;
  return [other ? T("st.note", other) : "", legacy ? T("st.legacyNote", legacy) : ""].filter(Boolean).join(" ");
}
function untrustedHTML() {
  const n = untrustedFields(ST.org.profile).length;
  return n ? `<p class="note warn">${esc(untrustedNotes(ST.org.profile))} <a href="#org/${ST.org.id}/profile">${esc(T("st.review"))} →</a></p>` : "";
}
function provBadge(m, fid) {
  // A value from an approved part of a document whose parts name different organisations: its origin stays visible, and it
  // is confirmed only on its own, with an explicit button (the server refuses it otherwise).
  const marked = !!(m && m.conflict && Array.isArray(m.conflict.parts));
  // Remediation 12 (D3): an unverified (legacy) value is read-only; the member confirms that one value as it stands, or
  // replaces it (an empty input whose saved value is the member's). No value is confirmed together with another.
  const confirmBtn = fid && canEdit() ? `<button type="button" class="linkbtn" data-lconfirm="${fid}">${esc(T("st.confirm"))}</button> <button type="button" class="linkbtn" data-lreplace="${fid}">${esc(T("st.replace"))}</button>` : "";
  const conflictMark = marked ? `<span class="prov unver">${esc(T("st.conflict", m.conflict.parts.join(", ")))}</span>` : "";
  if (!m) return fid && statusOf(ST.org.profile, fid) === "unverified" ? `<span class="prov unver">${esc(T("st.unrecorded"))}</span>${confirmBtn}` : "";
  // Remediation 12 final (PC-03): the quote the legacy value was saved from stands next to the Confirm button
  if (legacyReview(m, fid)) return `<span class="prov unver">${esc(T("st.legacy"))}</span>${m.evidence ? ` <span class="fine" data-lquote>${esc(T("st.quoteLegacy"))} <span class="quote">${esc(m.evidence)}</span></span>` : ""}${confirmBtn}`;
  const cls = m.source === "manual" ? "" : m.source === "document" || m.source === "assistant" ? "doc" : "web";
  const src = m.sourceName || m.sourceUrl || "";
  const st = metaStatus(m, fid);
  // Phase C: a confirmation made under the earlier attribution rules reads as unverified (site/org/schema.js trustOfRecord)
  const mark = st === "unverified" && m.trust === "member_confirmed" ? `<span class="prov unver">${esc(T("st.earlier"))}</span>${confirmBtn}`
    : st === "unverified" ? `<span class="prov unver">${esc(T("st.unverified"))}</span>${confirmBtn}`
    : st === "independently_verified" ? `<span class="prov ok">${esc(T("st.verified"))}</span>` : m.source !== "manual" ? `<span class="prov ok">${esc(T("st.confirmed"))}</span>` : "";
  return `<span class="prov ${cls}" title="${esc((m.evidence ? "“" + m.evidence + "” " : "") + src)}">${esc(T("prov." + m.source))}${src && m.source !== "manual" ? ": " + esc(src.slice(0, 40)) : ""}</span>${conflictMark}${mark}`;
}
function input(f, v, dis) {
  const id = "f_" + f.id, d = dis ? " disabled" : "";
  const opts = (list, multi) => list.map((o) => `<label><input type="${multi ? "checkbox" : "radio"}" name="${id}" value="${o.id}"${(multi ? (v || []).includes(o.id) : v === o.id) ? " checked" : ""}${d}>${esc(nm(o))}</label>`).join("");
  switch (f.kind) {
    case "long": return `<textarea id="${id}" maxlength="${f.max}"${d}>${esc(v || "")}</textarea>`;
    case "int": case "year": return `<input type="number" id="${id}" ${f.kind === "year" ? 'min="1800" max="' + new Date().getFullYear() + '"' : 'min="0"'} value="${v ?? ""}"${d}>`;
    case "url": return `<input type="url" id="${id}" value="${esc(v || "")}" placeholder="https://"${d}>`;
    case "bool": return `<select id="${id}"${d}><option value="">${esc(T("unknown"))}</option><option value="true"${v === true ? " selected" : ""}>${esc(T("yes"))}</option><option value="false"${v === false ? " selected" : ""}>${esc(T("no"))}</option></select>`;
    case "enum": return `<select id="${id}"${d}><option value=""></option>${f.options.map((o) => `<option value="${o.id}"${v === o.id ? " selected" : ""}>${esc(nm(o))}</option>`).join("")}</select>`;
    case "country": return `<select id="${id}"${d}><option value=""></option>${EC.TAX.countries.map((c) => `<option value="${c.id}"${v === c.id ? " selected" : ""}>${esc(nm(c))}</option>`).join("")}</select>`;
    case "multi": return `<div class="chips" id="${id}">${opts(f.source === "sectors" ? EC.TAX.sectors : f.options, true)}</div>`;
    case "countries": return `<div class="chips" id="${id}">${opts(EC.TAX.countries, true)}</div>`;
    case "names": return `<input type="text" id="${id}" maxlength="${f.max}" value="${esc(v || "")}" placeholder="${esc(T("namesHint"))}"${d}>`;
    default: return `<input type="text" id="${id}" maxlength="${f.max}" value="${esc(v || "")}"${d}>`;
  }
}
function readField(f) {
  const id = "f_" + f.id, el = document.getElementById(id);
  if (!el) return undefined;
  if (f.kind === "multi" || f.kind === "countries") return [...el.querySelectorAll("input:checked")].map((x) => x.value);
  if (f.kind === "int" || f.kind === "year") return el.value === "" ? null : +el.value;
  if (f.kind === "bool") return el.value === "" ? null : el.value === "true";
  return el.value.trim() || null;
}
// Puts a value into a field of the profile form (the reverse of readField).
function setField(f, v) {
  const el = document.getElementById("f_" + f.id);
  if (!el) return;
  if (f.kind === "multi" || f.kind === "countries") { const on = new Set(v || []); el.querySelectorAll("input[type=checkbox]").forEach((x) => { x.checked = on.has(x.value); }); return; }
  el.value = v === null || v === undefined ? "" : String(v);
}
// A long free-text field in the page language: the copy in that language when the original is written in the other one
// (src/org/translate.js); otherwise the original. A copy whose original changed since is not shown.
function shownOf(org, f) {
  const v = org && org.profile ? org.profile[f] : undefined;
  if (!v || !FIELD[f] || FIELD[f].kind !== "long" || !org.translation) return v;
  const x = (L() === "sr" ? org.translation.sr : org.translation.fields) || {};
  return x[f] && !x[f].stale && x[f].text ? x[f].text : v;
}
function trBadge(org, f) {
  const v = org.profile[f];
  if (!v || FIELD[f].kind !== "long" || !org.translation) return "";
  if (shownOf(org, f) !== v) return `<span class="prov tr" title="${esc(T("trOrigTip") + v.slice(0, 400))}">${esc(T("trShown"))}</span>`;
  const pend = (L() === "sr" ? org.translation.pendingSr : org.translation.pending) || [];
  return pend.includes(f) ? `<span class="prov unver">${esc(T("trWaiting"))}</span>` : "";
}
function secProfile(arg) {
  const org = ST.org, p = org.profile, meta = p._meta || {}, dis = !canEdit();
  const wide = new Set(["long", "multi", "countries"]);
  const miss = completeness(p).missing;
  return `<h1>${esc(T("nav.profile"))}</h1>${dis ? `<p class="note">${esc(T("viewerNote"))}</p>` : ""}
    ${arg === "missing" && miss.length && !dis ? `<p class="note warn">${esc(T("missingHere", miss.length))} <a href="#org/${org.id}/documents">${esc(T("orFromDocs"))} →</a></p>` : ""}
    ${dis ? "" : assistHTML()}
    ${trHTML()}
    ${untrustedFields(p).length ? `<p class="note warn" id="stNote">${esc(untrustedNotes(p))}</p>` : ""}
    <form class="form" id="oiProfile" novalidate>${Object.entries(GROUPS).map(([g, ids]) => `<fieldset><legend>${esc(T("sections." + g))}</legend>${ids.map((fid) => { const f = FIELD[fid]; return `<div class="fld${wide.has(f.kind) ? " wide" : ""}" data-f="${fid}"><${f.kind === "multi" || f.kind === "countries" ? "span class=\"lbl\"" : `label for="f_${fid}"`}>${esc(nm(f))} ${provBadge(meta[fid], fid)}${trBadge(org, fid)}</${f.kind === "multi" || f.kind === "countries" ? "span" : "label"}>${input(f, shownOf(org, fid), dis || statusOf(p, fid) === "unverified")}<span class="err" hidden></span></div>`; }).join("")}</fieldset>`).join("")}
    ${dis ? "" : `<div class="savebar"><button class="btn" type="submit">${esc(T("save"))}</button><span id="oiSaveMsg" class="fine" role="status"></span></div>`}</form>`;
}
// Copies of the long free-text fields in the other site language (src/org/translate.js). The form above shows each
// field in the page language; this line says what is being translated and offers to try again after a failure.
function trHTML() {
  const org = ST.org, tr = org.translation, dis = !canEdit();
  const pend = tr ? (L() === "sr" ? tr.pendingSr : tr.pending) || [] : [];
  return `<section class="tr-line" id="oiTr"><div class="op" id="oiTrMsg" role="status" aria-live="polite"></div>
    ${!dis && pend.length ? `<div class="oi-row"><span class="fine">${esc(T("trPendingN", pend.map((f) => nm(FIELD[f])).join(", ")))}</span><button type="button" class="btn quiet" id="trRun">${esc(T("trRun"))}</button></div>` : ""}</section>`;
}
function bindTr() {
  const run = document.getElementById("trRun");
  if (run) run.addEventListener("click", () => ensureEnglish(document.getElementById("oiTrMsg"), true));
}
function redrawTr() { const box = document.getElementById("oiTr"); if (!box) return; const d = document.createElement("div"); d.innerHTML = trHTML(); box.replaceWith(d.firstElementChild); bindTr(); }
// Makes the missing copies: English always (matching reads it), the page language when it is Serbian. A few per
// request, repeated while the server says more are left; a field that fails is skipped for the rest of the round.
// The profile is already saved; a failure only means the original text is shown and used.
const TRRUN = { on: false };
async function ensureEnglish(el, force) {
  const org = ST.org, tr = org && org.translation;
  if (!org || !tr || !canEdit() || TRRUN.on) return;
  const pend = [...(tr.pending || []), ...(L() === "sr" ? tr.pendingSr || [] : [])];
  if (!force && !pend.length) return;
  TRRUN.on = true;
  const run = document.getElementById("trRun"); if (run) run.disabled = true;
  opState(el, "translating", T("trMaking"));
  const skip = [], failed = [];
  let made = 0, lastErr = null;
  try {
    for (let round = 0; round < 8; round++) {
      let r;
      try { r = await api("POST", `/orgs/${org.id}/translation`, { lang: L(), skip }); }
      catch (e) { lastErr = e; break; }
      if (ST.org && ST.org.id === org.id) { const { translated, translatedAll, failed: f1, failedAll, more, model, ...view } = r; ST.org.translation = view; ST.resultsKey = null; }
      made += (r.translatedAll || []).length;
      for (const x of r.failedAll || []) { skip.push(x); failed.push(x.split(":")[1]); }
      if (!r.more) break;
    }
  } finally { TRRUN.on = false; }
  // The form shows the new copies when the member has not started editing it.
  const form = document.getElementById("oiProfile");
  if (made && location.hash === `#org/${org.id}/profile` && !(form && form.dataset.dirty)) await refresh();
  else redrawTr();
  const msg = document.getElementById("oiTrMsg") || el;
  if (lastErr && !made) opState(msg, "failed", T("trFailed") + " " + errText(lastErr));
  else if (failed.length) opState(msg, "completed", T("trPartial", [...new Set(failed)].map((f) => nm(FIELD[f])).join(", ")));
  else if (made) opState(msg, "completed", T("trDoneAll"));
  else opState(msg, "idle");
}
/* ---------- profile assistant ---------- */
// Questions for the empty free-text fields of the profile (site/org/assist.js), answered by the API from the statute or
// other documents read in this browser and from the organisation's website (src/org/assistant.js). An answer goes into
// the profile only when the member adds it (one field, or all answers at once).
// Documents are kept in this browser (IndexedDB, this device only) so the assistant can use them again; they are
// never stored on the server. Signing out removes them.
const LDOC = { db: null };
function ldocDb() {
  if (LDOC.db) return LDOC.db;
  LDOC.db = new Promise((res, rej) => {
    try {
      const r = indexedDB.open("ec-docs", 1);
      r.onupgradeneeded = () => { const s = r.result.createObjectStore("docs", { keyPath: "key" }); s.createIndex("org", "orgId"); };
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    } catch (e) { rej(e); }
  });
  return LDOC.db;
}
async function ldocTx(mode, fn) {
  const db = await ldocDb();
  return new Promise((res, rej) => { const tx = db.transaction("docs", mode); const st = tx.objectStore("docs"); const out = fn(st); tx.oncomplete = () => res(out && out.result !== undefined ? out.result : out); tx.onerror = () => rej(tx.error); });
}
// Fingerprint of a document's whole text: names the document in the organisation's source decisions
// (profile._sources "doc:<fingerprint>"), the same in the Documents page and in the assistant.
const docHash = (text) => textHash(String(text || "")).replace(":", "-");
const ldocList = (orgId) => ldocTx("readonly", (st) => st.index("org").getAll(orgId)).then((r) => (r || []).sort((a, b) => b.at - a.at)).catch(() => []);
const ldocPut = (orgId, name, text) => ldocTx("readwrite", (st) => st.put({ key: orgId + "|" + name, orgId, name, text: String(text).slice(0, 200000), chars: text.length, at: Date.now() })).catch(() => {});
const ldocDel = (key) => ldocTx("readwrite", (st) => st.delete(key)).catch(() => {});
const ldocClear = () => ldocTx("readwrite", (st) => st.clear()).catch(() => {});

const AS = { byOrg: {} };   // answers of this visit, per organisation: [{id, field, question, answer, quotes, ...}]
const asList = (orgId = ST.org.id) => (AS.byOrg[orgId] = AS.byOrg[orgId] || []);
// PCFA-09: one rule for the state the server sent for a source, used by the sources list and by every assistant request.
const docMsg = { usable: "as.srcUsable", not_read: "as.srcNotRead", undecided: "as.srcUndecided", needs_review: "as.srcNeedsReview", mismatch: "as.srcMismatch", incomplete: "as.srcIncomplete", needs_reread: "as.srcReread", identity_review: "as.srcReview", fingerprint_unavailable: "as.srcUnavailable", fingerprint_invalid: "as.srcInvalid", held: "as.srcHeldAll", different: "as.srcRelated", related: "as.srcRelated", check_failed: "as.srcCheckFailed", unknown: "as.srcUnknown" };
// PCFA-07, PCFA-08: a state counts only as an object with a state the server sends. A key the server did not answer (the
// request failed, the answer was incomplete) is "check_failed": nothing earlier is shown in its place. Any other value is
// "unknown": not used, and the document can be read again (the reading goes through the server's checks).
const known = (x) => !!x && typeof x === "object" && !Array.isArray(x) && typeof x.state === "string" && Object.hasOwn(docMsg, x.state) && x.state !== "check_failed" && x.state !== "unknown";
const stateOf = (x) => (x === undefined ? { state: "check_failed" } : known(x) ? x : { state: "unknown" });
// PCFA-09 (AUD-PCFA-07): which documents and whether the website go to the assistant, kept per organisation
const selOf = (orgId) => ((AS.selBy = AS.selBy || {})[orgId] = AS.selBy[orgId] || {});
function asAnswerHTML(a) {
  const ed = canEdit(), f = a.field && FIELD[a.field];
  const src = a.sources.map((s) => (s.kind === "web" ? s.url.replace(/^https?:\/\//, "") : s.name)).join(" · ");
  const quotes = a.quotes.length ? `<details class="as-q"><summary>${esc(T("as.quotes", a.quotes.filter((q) => q.found).length, a.quotes.length))}</summary><ul>${a.quotes.map((q) => `<li><span class="quote">${esc(q.text)}</span> <span class="fine">${esc(q.found ? T("as.found", q.source || "") : T("as.notFound"))}</span></li>`).join("")}</ul></details>` : "";
  const body = !a.enough
    ? `<p class="note warn">${esc(T("as.notEnough"))}${a.gaps ? " " + esc(a.gaps) : ""}</p>`
    : `${f ? `<div class="fld"><label class="sr-only" for="as_${a.id}">${esc(nm(f))}</label><textarea id="as_${a.id}" rows="8" maxlength="${f.max}"${ed && !a.applied ? "" : " disabled"}>${esc(a.answer)}</textarea></div>` : `<div class="as-free">${a.answer.split(/\n{2,}/).map((p) => `<p>${esc(p)}</p>`).join("")}</div>`}
       ${a.supported ? "" : `<p class="note warn">${esc(T("as.unsupported"))}</p>`}${a.unsupported && a.unsupported.length ? `<details class="as-q"><summary>${esc(T("as.unsupportedS"))} ${a.unsupported.length}</summary><ul>${a.unsupported.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></details>` : ""}${a.gaps ? `<p class="fine">${esc(T("as.gaps"))} ${esc(a.gaps)}</p>` : ""}
       ${a.excluded && a.excluded.filter((x) => x.why !== "other_organisation").length ? `<p class="fine">${esc(T("as.excluded", a.excluded.filter((x) => x.why !== "other_organisation").length))}</p>` : ""}
       ${a.excluded && a.excluded.some((x) => x.why === "other_organisation") ? `<p class="fine" data-asother>${esc(T("as.exclOther"))}</p>` : ""}
       ${a.excluded && a.excluded.some((x) => ["over_budget", "too_many_documents"].includes(x.why)) ? `<p class="fine" data-aslimit>${esc(T("as.exclLimit"))}</p>` : ""}`;
  const btns = ed ? `<div class="oi-row">${a.enough && f && !a.applied ? `<button type="button" class="btn" data-asadd="${a.id}">${esc(T("as.add", nm(f)))}</button>` : ""}${a.applied ? `<span class="fine ok">✓ ${esc(T("as.added"))}</span>` : ""}
      <button type="button" class="btn ghost" data-asagain="${a.id}">${esc(T("as.again"))}</button><button type="button" class="linkbtn" data-asdel="${a.id}">${esc(T("as.remove"))}</button></div>` : "";
  return `<div class="as-item" data-asid="${a.id}"><p class="as-ask"><b>${esc(a.question)}</b></p>${body}<p class="fine">${esc(T("as.sources"))}: ${esc(src)}${a.model ? " · " + esc(String(a.model).split("/").pop()) : ""}</p>${quotes}${btns}<div class="op" data-asmsg role="status"></div></div>`;
}
function assistHTML() {
  const org = ST.org, p = org.profile;
  const missing = assistFields(p);
  const list = asList();
  const pending = list.filter((a) => a.enough && a.field && !a.applied);
  return `<section class="oi-card as" id="oiAssist"><h2>${esc(T("as.title"))}</h2><p class="fine">${esc(T("as.lede"))}</p>
    <div class="as-src" id="asSrc"><p class="fine">${esc(T("as.loadingSrc"))}</p></div>
    ${missing.length ? `<h3>${esc(T("as.missingH", missing.length))}</h3><div class="starters as-chips">${missing.map((f) => `<button type="button" class="starter" data-asfield="${f}">${esc(ASSIST_FIELDS[f][L()])}</button>`).join("")}</div>
      <div class="oi-row"><button type="button" class="btn quiet" id="asAll">${esc(T("as.all", missing.length))}</button><span class="fine">${esc(T("as.cost"))}</span></div>` : `<p class="note ok">${esc(T("as.noneMissing"))}</p>`}
    <form class="oi-row as-ask-form" id="asAskForm"><div class="fld grow"><label for="asQ">${esc(T("as.askLbl"))}</label><input type="text" id="asQ" maxlength="500" placeholder="${esc(T("as.askPh"))}"></div><button class="btn ghost" type="submit">${esc(T("as.ask"))}</button></form>
    <div class="op" id="asMsg" role="status" aria-live="polite"></div>
    ${void pending || ""}
    <div class="as-list">${list.slice().reverse().map(asAnswerHTML).join("")}</div></section>`;
}
function redrawAssist() { const box = document.getElementById("oiAssist"); if (!box) return; const d = document.createElement("div"); d.innerHTML = assistHTML(); box.replaceWith(d.firstElementChild); bindAssist(); }
async function asSourcesDraw() {
  const box = document.getElementById("asSrc"); if (!box) return;
  // PCFA-09 (AUD-PCFA-01): every draw of the sources list is a generation. An answer is used only by the draw that asked
  // for it, while that draw is still the latest one (in this card or a new one) and its organisation is still on screen.
  // "Check again", a decision, a reading and an added or removed document start a new draw in the same card.
  const gen = (AS.gen = (AS.gen || 0) + 1);
  const org = ST.org, docs = await ldocList(org.id);
  if (!box.isConnected) return;   // the page was drawn again meanwhile; the new card draws its own sources
  if (gen !== AS.gen) return;   // PCFA-09: a newer draw started meanwhile
  // PCFA-10 (AUD09-N10): no source state is kept between draws or used by a question (asAsk checks its own sources).
  const sel = selOf(org.id);
  const site = org.profile.website || "";
  // Whether each source is confirmed as the organisation's own; only confirmed ones are used by the assistant.
  const dec = org.profile._sources || {};
  for (const d of docs) d.hash = d.hash || docHash(d.text);
  const webKey = site ? "web:" + (() => { try { return new URL(/^https?:/i.test(site) ? site : "https://" + site).hostname.toLowerCase().replace(/^www\./, ""); } catch { return ""; } })() : "";
  // Remediation 7 (A6-3): four states. "ok": a member confirmed it ("same"); "auto": the server matched it on the
  // source's own legal-name evidence ("matched" with evidence); "review": an automatic match without that evidence
  // (recorded before it was required): not used until a member decides; "rel": a member marked it as another
  // organisation.
  // Phase C (R-D6): a stored "matched" decision, with or without evidence, is never a decision: it needs a member's review.
  const stOf = (key) => { const x = dec[key]; return !x ? "no" : x.decision === "same" ? "ok" : x.decision === "matched" ? "review" : "rel"; };
  // Documents: what the server read and recorded of each one (GET .../sources, src/org/doctrust.js). Only text the server
  // read, in a reading whose identity was checked and decided under the current identity details, is used. A document
  // added here is read and checked like one uploaded on the Documents page before the assistant can use it.
  let states = {};
  // PC-02: the website's key is asked too; its state comes from the server, not from the stored decision alone
  const askKeys = [...docs.map((d) => "doc:" + d.hash), ...(webKey ? [webKey] : [])];
  try { states = askKeys.length ? (await api("GET", `/orgs/${org.id}/sources?keys=${encodeURIComponent(askKeys.join(","))}`)).states || {} : {}; } catch { states = {}; }
  if (gen !== AS.gen || !ST.org || ST.org.id !== org.id) return;   // PCFA-09: an older draw's answer (same card or not), or another organisation on screen
  if (!box.isConnected) return;   // PCFA-07: an answer for a page drawn again meanwhile (possibly another organisation's) is not kept
  const unchecked = askKeys.some((k) => states[k] === undefined);
  const docHTML = (d) => {
    const st = stateOf(states["doc:" + d.hash]);
    const usable = asDocParts(d, st);
    const held = st.state === "usable" && st.released ? Array.from({ length: st.of || 1 }, (_, i) => i + 1).filter((n) => !st.released.includes(n)) : [];
    const read = splitText(d.text), partial = st.state === "usable" && read.covered < d.text.length ? T("as.srcPartial", read.covered.toLocaleString(L() === "sr" ? "sr-Latn" : "en-GB"), d.text.length.toLocaleString(L() === "sr" ? "sr-Latn" : "en-GB")) : "";
    // Only a member's decision is worded as confirmed (A6-3); an automatic match says that no member confirmed it.
    const auto = st.state === "usable" && st.decision !== "same";
    const label = st.state === "usable" ? (held.length ? T(auto ? "as.srcHeldAuto" : "as.srcHeld", held.join(", ")) : T(auto ? "as.srcUsableAuto" : "as.srcUsable")) : T(docMsg[st.state] || "as.srcNotRead");
    const act = !canEdit() || st.state === "usable" ? "" : st.state === "identity_review" && st.run ? ` <button type="button" class="linkbtn" data-asrecheck="${esc(st.run)}">${esc(T("as.recheck"))}</button>`
      : ["undecided", "needs_review", "mismatch"].includes(st.state) && st.run ? ` <button type="button" class="linkbtn" data-asopen="${esc(st.run)}">${esc(T("as.openDocs"))}</button>`
      : st.state === "held" && st.run ? ` <button type="button" class="linkbtn" data-asopen="${esc(st.run)}">${esc(T("as.openDocs"))}</button>`
      : ["not_read", "needs_reread", "incomplete", "fingerprint_invalid", "unknown"].includes(st.state) ? ` <button type="button" class="linkbtn" data-asread="${esc(d.key)}">${esc(T("as.readNow"))}</button>` : "";
    const choose = canEdit() && st.state === "usable" && st.run && usable.length ? ` <button type="button" class="linkbtn" data-assent="${esc(d.key)}">${esc(T("as.chooseSent"))}</button>` : "";
    return `<span class="as-src-st prov ${usable.length && !held.length ? (auto ? "auto" : "ok") : "unver"}" data-asstate="${esc(st.state)}"${st.state === "usable" ? ` data-asdecision="${auto ? "matched" : "same"}"` : ""}>${esc(label)}</span>${partial ? ` <span class="fine" data-aspartial>${esc(partial)}</span>` : ""}${act}${choose}`;
  };
  // PC-02: a member's decision shows as confirmed only when the server says the website reading is usable now; otherwise
  // the server's state is shown (a reading made before the current checks, a changed identity, no reading)
  // PCFA-09 (AUD-PCFA-06): a website reading that is not current, not recognised or missing can be read again from here.
  // The new reading goes through the server's checks and waits for the member's decision on the Documents page.
  const webRead = (s) => (canEdit() && site && ["needs_reread", "unknown", "not_read"].includes(s) ? ` <button type="button" class="linkbtn" data-aswebread>${esc(T("as.readNow"))}</button>` : "");
  const stHTML = (key, attrs) => { const sv = states[key]; if (stOf(key) === "ok" && (!sv || sv.state !== "usable")) return `<span class="as-src-st prov unver" data-asweb="stale" data-asstate="${esc(stateOf(sv).state)}">${esc(T(docMsg[stateOf(sv).state]))}</span>${webRead(stateOf(sv).state)}`; const st = stOf(key); return `<span class="as-src-st prov ${st === "ok" ? "ok" : st === "auto" ? "auto" : "unver"}" data-asweb="${st}">${esc(T(st === "ok" ? "as.srcOk" : st === "auto" ? "as.srcAuto" : st === "review" ? "as.srcReviewAuto" : st === "rel" ? "as.srcRelated" : "as.srcNo"))}</span>${["no", "review", "auto"].includes(st) && canEdit() ? ` <button type="button" class="linkbtn" data-assrc="same" ${attrs}>${esc(T("as.isOurs"))}</button> <button type="button" class="linkbtn" data-assrc="different" ${attrs}>${esc(T("as.notOurs"))}</button>` : ""}`; };
  box.innerHTML = `<p class="fine"><b>${esc(T("as.srcH"))}</b></p>${unchecked ? `
    <p class="fine" data-ascheckfail role="status">${esc(T("as.srcCheckNote"))} <button type="button" class="linkbtn" data-asretry>${esc(T("as.recheck"))}</button></p>` : ""}
    ${docs.length ? docs.map((d) => `<label class="as-doc"><input type="checkbox" data-asdoc="${esc(d.key)}"${sel[d.key] !== false ? " checked" : ""}> ${esc(d.name)} <span class="fine">(${esc(T("as.chars", d.chars.toLocaleString(L() === "sr" ? "sr-Latn" : "en-GB")))})</span> ${docHTML(d)} <button type="button" class="linkbtn" data-asdocdel="${esc(d.key)}">${esc(T("as.forget"))}</button></label><div class="as-sent" data-assentbox="${esc(d.key)}" hidden></div>`).join("") : `<p class="fine">${esc(T("as.noDocs"))}</p>`}
    <label class="as-doc"><input type="checkbox" id="asWeb"${site ? (sel.web !== false ? " checked" : "") : " disabled"}> ${esc(T("as.website"))}: ${site ? esc(site) + " " + stHTML(webKey, `data-kind="web" data-url="${esc(site)}"`) : `<span class="fine">${esc(T("as.noSite"))}</span>`}</label>
    <div class="oi-row"><label class="btn cta alt" for="asFile">${esc(T("as.addDoc"))}</label><input type="file" id="asFile" accept="${ACCEPT}" hidden><span class="fine">${esc(T("as.docNote"))}</span></div><div class="op" id="asFileMsg" role="status"></div>`;
  // PCFA-10 (AUD09-N01, N03): an answer to an action on this card acts only while its organisation is still the one open
  const here = () => !!ST.org && ST.org.id === org.id && routeOrg() === org.id;
  box.querySelectorAll("[data-asdoc]").forEach((c) => c.addEventListener("change", () => (sel[c.dataset.asdoc] = c.checked)));
  const w = document.getElementById("asWeb"); if (w) w.addEventListener("change", () => (sel.web = w.checked));
  box.querySelectorAll("[data-asretry]").forEach((b) => b.addEventListener("click", () => asSourcesDraw()));
  box.querySelectorAll("[data-aswebread]").forEach((b) => b.addEventListener("click", async () => {
    b.disabled = true;
    // PCFA-10 (AUD09-N03): when the reading answers after the member opened another organisation, nothing moves
    try { const r = await api("POST", `/orgs/${org.id}/research`, { url: site }); await loadOrg(org.id, true); if (!here()) return; ST.openRun = r.id; location.hash = `#org/${org.id}/documents`; }
    catch (e) { if (!here()) return; b.disabled = false; opState(document.getElementById("asFileMsg"), "failed", errText(e)); }
  }));
  box.querySelectorAll("[data-asdocdel]").forEach((b) => b.addEventListener("click", async () => { await ldocDel(b.dataset.asdocdel); asSourcesDraw(); }));
  // Remediation 12 closure (2026-12-09): the member allows the assistant one sentence at a time (POST
  // .../extractions/:run/sentences/attest, one whole sentence of one part; DELETE withdraws). The sentences are those of
  // the parts the server read and released (asDocParts); a sentence across a released boundary is sent under the part it
  // starts in. The server refuses any sentence that is not the organisation's own (409 not_attestable).
  box.querySelectorAll("[data-assent]").forEach((b) => b.addEventListener("click", (ev) => {
    ev.preventDefault();
    const d = docs.find((x) => x.key === b.dataset.assent), list = box.querySelector(`[data-assentbox="${CSS.escape(b.dataset.assent)}"]`);
    if (!d || !list) return;
    if (!list.hidden) { list.hidden = true; return; }
    const st = states["doc:" + d.hash] || {};
    const parts = splitText(d.text).slice(0, st.read || st.of || 1);
    const starts = []; { let at = 0; for (const t of parts) { starts.push(at); at += t.length; } }
    const items = [];
    for (const seg of asDocParts(d, st)) {
      const base = starts[seg.n - 1];
      // a sentence ends at . ! ? … followed by a capital letter or a digit, or at a line break ("2014. godine" stays whole)
      let from = 0;
      for (const piece of seg.text.split(/(?<=[.!?…]["'»”)\]]*)\s+(?=[\p{Lu}0-9„"(])|\n+/u)) {
        const raw = piece.trim(), i = seg.text.indexOf(piece, from); from = i < 0 ? from : i + piece.length;
        if (raw.split(/\s+/).length < 3 || i < 0) continue;
        const at = base + i + (piece.length - piece.trimStart().length);
        let part = seg.n; while (part < seg.to && starts[part] <= at) part++;
        items.push({ raw, part });
      }
    }
    list.innerHTML = `<p class="fine">${esc(T("as.chooseLede"))}</p><ul class="st-list">${items.map((x, i) => `<li data-assi="${i}"><span class="quote">${esc(x.raw)}</span> <button type="button" class="linkbtn" data-asatt="${i}">${esc(T("as.allow"))}</button> <span class="fine" data-asattmsg></span></li>`).join("")}</ul>`;
    list.hidden = false;
    list.querySelectorAll("[data-asatt]").forEach((x) => x.addEventListener("click", async () => {
      const it = items[+x.dataset.asatt], li = x.closest("li"), msg = li.querySelector("[data-asattmsg]"), withdraw = x.dataset.on === "1";
      x.disabled = true;
      try {
        await api(withdraw ? "DELETE" : "POST", `/orgs/${org.id}/extractions/${st.run}/sentences/attest`, { part: it.part, text: it.raw });
        msg.textContent = " " + T(withdraw ? "as.withdrawn" : "as.allowed");
        x.dataset.on = withdraw ? "0" : "1"; x.textContent = T(withdraw ? "as.allow" : "as.withdraw"); li.dataset.allowed = withdraw ? "0" : "1";
      } catch (e) { msg.textContent = " " + errText(e); }
      x.disabled = false;
    }));
  }));
  // A reading waiting for a decision, or decided under other identity details: checked again (the server decides anew under
  // the current details, or asks the member) and opened on the Documents page.
  const openRun = (run) => { if (!here()) return; ST.openRun = run; location.hash = `#org/${org.id}/documents`; };
  box.querySelectorAll("[data-asopen]").forEach((b) => b.addEventListener("click", () => openRun(b.dataset.asopen)));
  box.querySelectorAll("[data-asrecheck]").forEach((b) => b.addEventListener("click", async () => {
    b.disabled = true;
    try { await loadOrg(org.id, true); openRun(b.dataset.asrecheck); }
    catch (e) { if (!here()) return; b.disabled = false; opState(document.getElementById("asFileMsg"), "failed", errText(e)); }
  }));
  // Read and check a document kept in this browser: the same reading as on the Documents page (identity check included).
  box.querySelectorAll("[data-asread]").forEach((b) => b.addEventListener("click", async () => {
    const d = docs.find((x) => x.key === b.dataset.asread); if (!d || docJobBusy()) return;
    b.disabled = true;
    await runDocJob({ name: d.name, text: d.text });
    if (box.isConnected) asSourcesDraw();
  }));
  // A member's decision that a document or the website is (or is not) the organisation's own.
  box.querySelectorAll("[data-assrc]").forEach((b) => b.addEventListener("click", async (ev) => {
    ev.preventDefault(); b.disabled = true;
    try {
      await api("POST", `/orgs/${org.id}/sources`, { kind: b.dataset.kind, hash: b.dataset.hash, url: b.dataset.url, name: b.dataset.name, decision: b.dataset.assrc });
      // PCFA-10 (AUD09-N01): the decision is saved for its organisation; if another one is open now, its page is left alone
      await loadOrg(org.id, true); if (here()) asSourcesDraw();
    } catch (e) { if (!here()) return; b.disabled = false; opState(document.getElementById("asFileMsg"), "failed", errText(e)); }
  }));
  const file = box.querySelector("#asFile");
  if (file) file.addEventListener("change", async () => {
    const f = file.files[0]; file.value = ""; if (!f) return;
    const m = document.getElementById("asFileMsg");
    try {
      const doc = await readDocument(f, (t, st = "reading", pct = null) => opState(m, st, t, pct));
      const text = doc.text.replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
      if (text.replace(/\s/g, "").length < 80) { opState(m, "failed", T(doc.ocrPages ? "ocrEmpty" : "scanned")); return; }
      await ldocPut(org.id, f.name, text);
      opState(m, "completed", T("as.docAdded", f.name));
      asSourcesDraw();
    } catch (e) { opState(m, "failed", e.message === "type" ? T("badType") : e.message === "ocr_unavailable" ? T("ocrUnavailable") : errText(e)); }
  });
}
// The parts of a document kept in this browser that the assistant may read: the parts the server read (splitText gives the
// same parts the Documents page sent), and of a document whose parts name different organisations only the released ones.
// Text after the last part read is never offered. Adjacent released parts whose boundary the server recorded (st.boundaries)
// are joined, so a passage may run across them (A5-12). st: the document's state from GET .../sources; the page shows
// "usable" only for that state, which the server gives only when it would accept the document's released text.
function asDocParts(d, st) {
  if (!st || st.state !== "usable") return [];
  const parts = splitText(d.text).slice(0, st.read || st.of || 1);
  const out = [];
  parts.forEach((text, i) => {
    const n = i + 1;
    if (st.released && !st.released.includes(n)) return;
    const last = out[out.length - 1];
    if (last && last.to === n - 1 && (st.boundaries || []).includes(n - 1)) { last.text += text; last.to = n; }
    else out.push({ n, to: n, text });
  });
  return out;
}
// One question: document passages chosen here, the website read by the server.
// PCFA-09 (AUD-PCFA-03, AUD-PCFA-04): every assistant request (the profile card and the site chat) builds its document
// passages here, from this organisation's documents in this browser and its own selection, released by a check of their
// state that the server answers for this request. Nothing drawn earlier is used: a failed check, a stale reading, an
// unrecognised state or another organisation's state sends no document text. The website is read by the server.
async function asAsk({ field = null, question = "", fresh = false, replace = null, orgId = null }) {
  // PCFA-10 (AUD09-N02): a caller that started for one organisation (Fill all) passes it; another one on screen stops the call
  if (!ST.org || (orgId && ST.org.id !== orgId)) throw Object.assign(new Error("org_changed"), { message: "org_changed" });
  const org = ST.org, sel = selOf(org.id);
  const docs = (await ldocList(org.id)).filter((d) => sel[d.key] !== false);
  const useWeb = !!org.profile.website && sel.web !== false;
  if (!docs.length && !useWeb) throw Object.assign(new Error("no_sources"), { message: "no_sources" });
  for (const d of docs) d.hash = d.hash || docHash(d.text);
  let states = null;   // no answer: no document text
  try { states = docs.length ? (await api("GET", `/orgs/${org.id}/sources?keys=${encodeURIComponent(docs.map((d) => "doc:" + d.hash).join(","))}`)).states : null; } catch { states = null; }
  if (!ST.org || ST.org.id !== org.id) throw Object.assign(new Error("org_changed"), { message: "org_changed" });   // nothing is sent
  const hashOf = Object.fromEntries(docs.map((d) => [d.name, d.hash]));
  // Only the parts the server read and released (asDocParts); adjacent released parts with a recorded boundary are one text
  // (the server checks every passage against what it recorded of each part and boundary, and refuses anything else).
  const parts = docs.flatMap((d) => asDocParts(d, stateOf(states && states["doc:" + d.hash])).map((p) => ({ name: d.name, text: p.text })));
  const passages = pickPassages(parts, { field, question, budget: useWeb ? 2600 : 4200 }).map((x) => ({ ...x, hash: hashOf[x.source] }));
  const r = await api("POST", `/orgs/${org.id}/assistant`, { field, question, lang: L(), passages, useWebsite: useWeb, fresh });
  const a = { id: replace || Math.random().toString(36).slice(2, 10), ...r, applied: false };
  const list = asList(org.id);   // PCFA-09: the answer belongs to the organisation it was asked for
  const i = list.findIndex((x) => x.id === replace || (field && x.field === field && !x.applied));
  if (i >= 0) list[i] = a; else list.push(a);
  if (!ST.org || ST.org.id !== org.id) throw Object.assign(new Error("org_changed"), { message: "org_changed" });   // kept for its organisation, not shown here
  return a;
}
// Remediation 12 (R-01, D5 default): ONE answer per action. An answer kept as written is confirmed as that one claim
// (POST /claims/confirm: member_confirmed, bound to the sentences it was written from). An answer the member edited is
// the member's own text and is saved as such (PUT /profile: member_declared). A field filled meanwhile is not replaced.
async function asApply(items) {
  const orgId = ST.org.id, done = [], skipped = [];
  const a = items[0];
  if (!a) return { done, skipped };
  const el = document.getElementById("as_" + a.id); const text = ((el ? el.value : a.answer) || "").trim();
  if (!text) return { done, skipped };
  const cur = await loadOrg(orgId, true);
  // PCFA-10: the member opened another organisation before the write; nothing is written (the answer stays in its list)
  if (!ST.org || ST.org.id !== orgId) throw Object.assign(new Error("org_changed"), { message: "org_changed" });
  const v = cur.profile[a.field];
  if (v !== undefined && v !== null && String(v).trim() && String(v).trim() !== text) { skipped.push(a); return { done, skipped }; }
  if (a.claim && text === String(a.answer || "").trim()) await api("POST", `/orgs/${orgId}/claims/confirm`, { origin: "assistant", originId: a.claim.id, field: a.field, valueHash: a.claim.valueHash, baseVersion: cur.version });
  else await api("PUT", `/orgs/${orgId}/profile`, { profile: { [a.field]: text.slice(0, FIELD[a.field].max) }, baseVersion: cur.version });
  a.applied = true; done.push(a);
  return { done, skipped };
}
function bindAssist() {
  const box = document.getElementById("oiAssist"); if (!box) return;
  asSourcesDraw();
  const msg = () => document.getElementById("asMsg");
  const lock = (on) => box.querySelectorAll("button, input").forEach((b) => { if (on) { b.dataset.wasOff = b.disabled ? "1" : ""; b.disabled = true; } else b.disabled = b.dataset.wasOff === "1"; });
  const run = async (fn) => { lock(true); try { await fn(); } catch (e) { opState(msg(), "failed", e.message === "no_sources" ? T("as.noSources") : errText(e)); lock(false); return; } lock(false); };
  const ask = (field, question) => run(async () => {
    opState(msg(), "generating", T("as.writing", field ? ASSIST_FIELDS[field][L()] : question));
    const a = await asAsk({ field, question });
    redrawAssist(); opState(document.getElementById("asMsg"), "completed", a.enough ? T("as.ready") : T("as.notEnoughShort"));
  });
  box.querySelectorAll("[data-asfield]").forEach((b) => b.addEventListener("click", () => ask(b.dataset.asfield, "")));
  const form = document.getElementById("asAskForm");
  form.addEventListener("submit", (ev) => { ev.preventDefault(); const q = document.getElementById("asQ").value.trim(); if (q.length >= 5) ask(null, q); });
  const all = document.getElementById("asAll");
  if (all) all.addEventListener("click", () => run(async () => {
    // PCFA-10 (AUD09-N02): every question of the run is for the organisation it started on; the run stops when another one is opened
    const orgId = ST.org.id;
    const fields = assistFields(ST.org.profile).filter((f) => !asList().some((a) => a.field === f && !a.applied));
    let n = 0, failed = 0;
    for (const f of fields) {
      if (!ST.org || ST.org.id !== orgId) throw Object.assign(new Error("org_changed"), { message: "org_changed" });
      opState(msg(), "generating", T("as.writingN", ++n, fields.length, ASSIST_FIELDS[f][L()]), (100 * (n - 1)) / fields.length);
      try { await asAsk({ field: f, orgId }); } catch (e) { failed++; if (["ai_user_limit", "ai_resting", "no_sources", "assist_limit", "org_changed"].includes(e.message)) throw e; }
    }
    redrawAssist(); opState(document.getElementById("asMsg"), "completed", T("as.allDone", n - failed, fields.length));
  }));
  box.querySelectorAll("[data-asagain]").forEach((b) => b.addEventListener("click", () => run(async () => {
    const a = asList().find((x) => x.id === b.dataset.asagain);
    opState(msg(), "generating", T("as.writing", a.question));
    await asAsk({ field: a.field, question: a.field ? "" : a.question, fresh: true, replace: a.id });
    redrawAssist();
  })));
  box.querySelectorAll("[data-asdel]").forEach((b) => b.addEventListener("click", () => { AS.byOrg[ST.org.id] = asList().filter((x) => x.id !== b.dataset.asdel); redrawAssist(); }));
  const apply = (items) => run(async () => {
    opState(msg(), "saving", T("as.saving"));
    const r = await asApply(items);
    ST.me = undefined; await loadMe(); ST.resultsKey = null;
    await refresh();
    const m = document.getElementById("asMsg");
    opState(m, "completed", T("as.saved", r.done.map((a) => nm(FIELD[a.field])).join(", ")) + (r.skipped.length ? " " + T("as.skipped", r.skipped.map((a) => nm(FIELD[a.field])).join(", ")) : ""));
    ensureEnglish(document.getElementById("oiTrMsg"));
  });
  box.querySelectorAll("[data-asadd]").forEach((b) => b.addEventListener("click", () => apply([asList().find((x) => x.id === b.dataset.asadd)])));
}
afterRender.profile = (arg) => {
  const form = document.getElementById("oiProfile"); if (!form) return;
  if (arg === "missing") {
    // Highlight what completeness counts as missing and take the user to the first one.
    const miss = completeness(ST.org.profile).missing;
    miss.forEach((k) => { const box = form.querySelector(`[data-f="${k}"]`); if (box) box.classList.add("need"); });
    const first = miss.length && form.querySelector(`[data-f="${miss[0]}"]`);
    focusField(first);
  }
  if (arg && arg.startsWith("f/")) {
    const box = form.querySelector(`[data-f="${CSS.escape(arg.slice(2))}"]`);
    if (box) { box.classList.add("need"); focusField(box); }
    // used once: a page drawn again keeps the member where they are
    try { history.replaceState(null, "", location.pathname + location.search + `#org/${ST.org.id}/profile`); } catch { /* the address keeps the field */ }
  }
  bindTr();
  bindAssist();
  if (!canEdit()) return;
  ensureEnglish(document.getElementById("oiTrMsg"));
  const msg = document.getElementById("oiSaveMsg");
  // Remediation 12 (R-02): confirm ONE legacy value as it stands (server: POST /profile/legacy-confirm, with the hash of
  // the value shown). Not while the form has unsaved changes.
  const lconfirm = async (fid, btn) => {
    if (form.dataset.dirty === "1") { msg.textContent = T("unsaved"); return; }
    btn.disabled = true;
    try { await api("POST", `/orgs/${ST.org.id}/profile/legacy-confirm`, { field: fid, valueHash: await valueHash(FIELD[fid], ST.org.profile[fid]), baseVersion: ST.org.version }); await loadOrg(ST.org.id, true); ST.resultsKey = null; refresh(); }
    catch (e) { btn.disabled = false; msg.textContent = e.data && e.data.reason === "evidence_other_organisation" ? T("st.otherQuote") : errText(e); }
  };
  form.querySelectorAll("[data-lconfirm]").forEach((b) => b.addEventListener("click", (ev) => { ev.preventDefault(); lconfirm(b.dataset.lconfirm, b); }));
  // Replace: the input is emptied and opened; the saved value is the member's own (server: replace list).
  const replacing = new Set();
  form.querySelectorAll("[data-lreplace]").forEach((b) => b.addEventListener("click", (ev) => {
    ev.preventDefault();
    const fid = b.dataset.lreplace, box = form.querySelector(`[data-f="${fid}"]`); if (!box) return;
    replacing.add(fid);
    box.querySelectorAll("input,select,textarea").forEach((x) => { x.disabled = false; if (x.type === "checkbox" || x.type === "radio") x.checked = false; else x.value = ""; });
    form.dataset.dirty = "1"; msg.textContent = T("unsaved");
    const first = box.querySelector("input,select,textarea"); if (first) first.focus();
  }));
  // The form saves against the profile it was drawn from, and writes only the fields changed in the form. When the
  // profile changed meanwhile (a document or website read in the background, or another member), fields changed only
  // there are kept and this form's changes are added on top. A field changed both there and here is never decided
  // silently: nothing is saved, both values are shown, and the member chooses which one to keep.
  let drawn = ST.org;
  form.addEventListener("input", (ev) => {
    if (ev.target.closest("#oiConflict")) return;   // a choice in the conflict box is not an edit of the profile
    form.dataset.dirty = "1"; msg.textContent = T("unsaved");
    const box = ev.target.closest(".need"); if (box) box.classList.remove("need");
    // Editing a field again cancels an earlier "keep the saved value" for it: the new value is the member's.
    const fld = ev.target.closest('[id^="f_"]'); if (fld) delete choice[fld.id.slice(2)];
  });
  const norm = (v) => (Array.isArray(v) ? (v.length ? [...v].sort() : null) : v === "" || v === undefined ? null : v);
  const same = (a, b) => JSON.stringify(norm(a)) === JSON.stringify(norm(b));
  let choice = {};   // field id -> "mine" | "theirs", from the conflict box
  // field id -> the value saved elsewhere that the member saw in the conflict box. A field is a conflict again only
  // when the saved value changed once more after the member chose.
  let seen = {};
  let busy = false;
  const save = async () => {
    if (busy) return;   // a second click while a save runs would write a second version
    busy = true;
    const btn = form.querySelector('[type="submit"]'); if (btn) btn.disabled = true;
    // A field counts as changed only when it differs from what the form showed (a long field may show its translation;
    // a list counts as the same in any order).
    const mine = {};
    // Remediation 12 (review F-05): a read-only legacy field is never part of a save unless the member chose Replace.
    for (const f of FIELDS) { if (statusOf(drawn.profile, f.id) === "unverified" && !replacing.has(f.id)) continue; const v = readField(f); if (!same(v, shownOf(drawn, f.id))) mine[f.id] = v; }
    for (const [k, c] of Object.entries(choice)) if (c === "theirs") delete mine[k];
    // Remediation 12 (IA-06, IA-09): only the fields changed in this form are sent; a field emptied here is named in
    // clear; a legacy field the member replaced is named in replace. Nothing about trust or sources is sent.
    const partial = () => {
      const profile = {}, clear = [], replace = [];
      for (const [k, v] of Object.entries(mine)) {
        if (v === null || v === undefined || v === "" || (Array.isArray(v) && !v.length)) clear.push(k); else profile[k] = v;
        if (replacing.has(k)) replace.push(k);
      }
      return { profile, ...(clear.length ? { clear } : {}), ...(replace.length ? { replace } : {}) };
    };
    form.querySelectorAll(".err").forEach((e) => (e.hidden = true));
    const orgId = drawn.id;
    let kept = [];
    try {
      let base = drawn, r;
      for (let attempt = 0; ; attempt++) {
        try { r = await api("PUT", `/orgs/${orgId}/profile`, { ...partial(), baseVersion: base.version }); break; }
        catch (e) {
          if (e.message !== "version_conflict" || attempt >= 2) throw e;
          const newer = await api("GET", "/orgs/" + orgId);
          const there = FIELDS.filter((f) => !same(newer.profile[f.id], drawn.profile[f.id])).map((f) => f.id);
          const clash = Object.keys(mine).filter((k) => there.includes(k) && !same(mine[k], newer.profile[k]) && !(k in seen && same(seen[k], newer.profile[k])));
          if (clash.length) { showConflict(clash, mine, newer); msg.textContent = T("conflictWait"); return; }
          kept = there.filter((k) => !(k in mine));
          base = newer;   // the newer version, with this form's changes on top
        }
      }
      choice = {}; seen = {}; replacing.clear(); delete form.dataset.dirty;
      const saved = await loadOrg(orgId, true);
      // PCFA-10 (AUD09-N01): saved for its organisation; if the member opened another one meanwhile, its page is left alone
      if (!ST.org || ST.org.id !== orgId || routeOrg() !== orgId) return;
      drawn = saved; ST.me = undefined; await loadMe();
      const box = document.getElementById("oiConflict"); if (box) box.remove();
      const text = T("saved", r.version) + (kept.length ? " " + T("savedKept", listOf(kept, fieldName)) : "");
      if (kept.length) { await refresh(); const m2 = document.getElementById("oiSaveMsg"); if (m2) m2.textContent = text; return; }   // the form shows the kept values
      msg.textContent = text;
      redrawTr(); ensureEnglish(document.getElementById("oiTrMsg"));
    } catch (e) {
      if (e.message === "invalid" && e.data && e.data.fields) {
        for (const [k, code] of Object.entries(e.data.fields)) { const box = form.querySelector(`[data-f="${k}"] .err`); if (box) { box.hidden = false; box.textContent = code === "names" ? T("namesErr") : code; } }
        msg.textContent = T("invalid");
      } else if (e.message === "version_conflict") msg.textContent = T("conflictBusy");
      else msg.textContent = errText(e);
    } finally { busy = false; if (btn) btn.disabled = false; }
  };
  // Both values of each field changed here and elsewhere; the member picks one per field, then saves again.
  const showConflict = (clash, mine, newer) => {
    let box = document.getElementById("oiConflict");
    if (!box) { box = document.createElement("div"); box.id = "oiConflict"; box.className = "oi-card conflict"; box.setAttribute("role", "alert"); form.querySelector(".savebar").before(box); }
    const show = (f, v) => esc(valueText(FIELD[f], v) || T("emptyValue"));
    box.innerHTML = `<h2>${esc(T("conflictTitle"))}</h2><p class="fine">${esc(T("conflictLede"))}</p>
      ${clash.map((k) => `<fieldset data-cf="${k}"><legend>${esc(fieldName(k))}</legend>
        <label><input type="radio" name="cf_${k}" value="theirs"> ${esc(T("keepTheirs"))}<span class="cf-v"><span class="fine">${esc(T("conflictTheirs", newer.version, newer.updatedAt ? fmtTime(newer.updatedAt) : ""))}</span><br>${show(k, newer.profile[k])}</span></label>
        <label><input type="radio" name="cf_${k}" value="mine"> ${esc(T("keepMine"))}<span class="cf-v"><span class="fine">${esc(T("conflictMine"))}</span><br>${show(k, mine[k])}</span></label></fieldset>`).join("")}
      <p><button type="button" class="btn" id="oiConflictSave" disabled>${esc(T("conflictSave"))}</button></p>`;
    const go = box.querySelector("#oiConflictSave");
    const ready = () => { go.disabled = !clash.every((k) => box.querySelector(`input[name="cf_${k}"]:checked`)); };
    box.querySelectorAll("input[type=radio]").forEach((x) => x.addEventListener("change", ready)); ready();
    go.addEventListener("click", () => {
      if (busy) return;
      go.disabled = true;
      for (const k of clash) { choice[k] = box.querySelector(`input[name="cf_${k}"]:checked`).value; seen[k] = newer.profile[k]; }
      // A field kept as saved meanwhile is no longer a change of this form; the form shows that value.
      for (const k of clash) if (choice[k] === "theirs") setField(FIELD[k], newer.profile[k]);
      save().finally(() => { if (box.isConnected) ready(); });
    });
    box.scrollIntoView({ block: "center" });
  };
  form.addEventListener("submit", (ev) => { ev.preventDefault(); save(); });
};

/* ---------- documents and web research ---------- */
// Text is read in the browser. Pages without a text layer (scans), TIFF files and photos go through OCR
// (Tesseract, Serbian Cyrillic + Serbian Latin + English), also in the browser; the file is never uploaded.
// One part of a document is one model request. It must fit the smallest per-minute limit of the provider chain
// (Groq free plan: 8,000 tokens with the answer) together with the instructions (about 1,200 tokens) and the
// answer (1,800): parts are cut by estimated tokens, so Cyrillic text gets shorter parts than English.
const CHUNK = 14000, MAX_PARTS = 6, PART_TOKENS = 4200;
const TESS = "https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js";
const PAKO = "https://cdnjs.cloudflare.com/ajax/libs/pako/2.1.0/pako.min.js";
const UTIF_JS = "https://cdn.jsdelivr.net/npm/utif@3.1.0/UTIF.js";
const OCR_LANGS = "srp+srp_latn+eng", OCR_MAX_PAGES = 30;
const IMG_EXT = ["jpg", "jpeg", "png", "webp", "bmp", "gif"], TIF_EXT = ["tif", "tiff"];
const ACCEPT = ".pdf,.docx,.txt,.md,.tif,.tiff,.jpg,.jpeg,.png,.webp,.bmp,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain,image/tiff,image/jpeg,image/png,image/webp";
let OCR = null, OCR_LOG = null;
function ocrWorker() {
  if (!OCR) OCR = EC.loadScript(TESS).then(() => window.Tesseract.createWorker(OCR_LANGS, 1, { logger: (m) => OCR_LOG && OCR_LOG(m) }))
    .catch((e) => { OCR = null; throw new Error("ocr_unavailable"); });
  return OCR;
}
async function ocr(image, label, say) {
  const w = await ocrWorker();
  OCR_LOG = (m) => { if (m.status === "recognizing text") say(label, "ocr", 100 * (m.progress || 0)); else if (/load|initiali/.test(m.status || "")) say(T("ocrLoading"), "ocr"); };
  const r = await w.recognize(image);
  OCR_LOG = null;
  return { text: r.data.text || "", conf: r.data.confidence || 0 };
}
// Returns {text, ocrPages, pages, lowConf}.
async function readDocument(file, say) {
  const ext = file.name.split(".").pop().toLowerCase();
  const out = { text: "", ocrPages: 0, pages: 0, lowConf: 0 };
  const addOcr = (r) => { out.text += r.text + "\n\n"; out.ocrPages++; if (r.conf < 55) out.lowConf++; };
  if (ext === "pdf" || file.type === "application/pdf") {
    await EC.loadScript(EC.PDFJS_WORKER); await EC.loadScript(EC.PDFJS);
    const pdf = await window.pdfjsLib.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false }).promise;
    out.pages = pdf.numPages;
    for (let i = 1; i <= pdf.numPages && out.text.length < CHUNK * MAX_PARTS; i++) {
      say(T("readingPage", i, pdf.numPages), "reading", (100 * (i - 1)) / pdf.numPages);
      const pg = await pdf.getPage(i);
      const t = (await pg.getTextContent()).items.map((x) => x.str).join(" ");
      if (t.replace(/\s/g, "").length >= 40) { out.text += t + "\n\n"; continue; }
      if (out.ocrPages >= OCR_MAX_PAGES) continue;
      // No text layer: draw the page at about 200 dpi and recognise it.
      const vp = pg.getViewport({ scale: 2.8 });
      const cv = document.createElement("canvas"); cv.width = Math.ceil(vp.width); cv.height = Math.ceil(vp.height);
      await pg.render({ canvasContext: cv.getContext("2d"), viewport: vp }).promise;
      addOcr(await ocr(cv, T("ocrPage", i, pdf.numPages), say));
    }
    return out;
  }
  if (TIF_EXT.includes(ext) || file.type === "image/tiff") {
    await EC.loadScript(PAKO); await EC.loadScript(UTIF_JS);
    const buf = await file.arrayBuffer(), ifds = window.UTIF.decode(buf);
    out.pages = ifds.length;
    for (let i = 0; i < ifds.length && i < OCR_MAX_PAGES; i++) {
      window.UTIF.decodeImage(buf, ifds[i], ifds);
      const w = ifds[i].width, h = ifds[i].height; if (!w || !h) continue;
      const cv = document.createElement("canvas"); cv.width = w; cv.height = h;
      const ctx = cv.getContext("2d"), img = ctx.createImageData(w, h); img.data.set(window.UTIF.toRGBA8(ifds[i])); ctx.putImageData(img, 0, 0);
      addOcr(await ocr(cv, T("ocrPage", i + 1, ifds.length), say));
    }
    return out;
  }
  if (IMG_EXT.includes(ext) || file.type.startsWith("image/")) { out.pages = 1; addOcr(await ocr(file, T("ocrPage", 1, 1), say)); return out; }
  if (ext === "docx") { await EC.loadScript(EC.MAMMOTH); out.text = (await window.mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() })).value; return out; }
  if (["txt", "md"].includes(ext) || file.type.startsWith("text/")) { out.text = await file.text(); return out; }
  throw new Error("type");
}
function splitText(text) {
  const parts = []; let i = 0;
  while (i < text.length && parts.length < MAX_PARTS) {
    let end = Math.min(text.length, i + CHUNK);
    for (let k = 0, est; k < 8 && (est = estTokens(text.slice(i, end))) > PART_TOKENS; k++) end = i + Math.floor(((end - i) * PART_TOKENS) / est * 0.97);
    const len = end - i;
    if (end < text.length) { const cut = text.lastIndexOf("\n", end); if (cut > i + len * 0.6) end = cut; }
    parts.push(text.slice(i, end)); i = end;
  }
  parts.covered = i;   // characters sent; the rest of a very long document is not analysed
  return parts;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function valueText(f, v) {
  if (v === undefined || v === null || v === "") return "";
  if (f.kind === "long" && ST.org && ST.org.profile[f.id] === v) return String(shownOf(ST.org, f.id));
  if (f.kind === "enum") return nm(f.options.find((o) => o.id === v)) || v;
  if (f.kind === "multi") return listOf(v, f.source === "sectors" ? sectorName : groupName);
  if (f.kind === "countries") return listOf(v, ccName);
  if (f.kind === "country") return ccName(v);
  if (f.kind === "bool") return v ? T("yes") : T("no");
  return String(v);
}
// List fields (areas, target groups, partner countries) are merged with what the profile has; other fields replace it.
const isList = (k) => ["multi", "countries"].includes(FIELD[k].kind);
const sameValue = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const whyText = (w) => T("why." + w) || w;
// What the automatic fill did with one source: written fields, conflicts to decide, values left out.
// A source not identified as this organisation: what it states about itself, why it was held back, and the member's
// decision (src/org/identity.js, POST /extractions/:id/identity).
function identityHTML(run) {
  const r = run.result, idn = r.identity || {}, ed = canEdit(), p = ST.org.profile;
  if (r.decided) return `<div class="oi-card"><h2>${esc(run.sourceName)}</h2><p class="note">${esc(T("idn.decided." + r.decided))}</p></div>`;
  const s = idn.source || {};
  // Phase C (audit F-01, F-02): the profile column shows the organisation's admitted identity values only, the same values
  // the server compares (src/org/identity.js profileIdentity); a legacy value or another source's decision is not shown as
  // the organisation's identity
  const tp = trustedProfile(p);
  const prof = { legalName: tp.legalName || tp.name, registrationNumber: tp.registrationNumber, registeredOffice: tp.registeredOffice || tp.city, country: tp.country };
  const val = (k, v) => (v ? (k === "country" ? ccName(v) : v) : T("idn.none"));
  const rows = ["legalName", "registrationNumber", "registeredOffice", "country"].map((k) => `<tr><td>${esc(T("idn." + k))}</td><td>${esc(val(k, s[k]))}</td><td>${esc(val(k, prof[k]))}</td></tr>`).join("");
  const others = (idn.otherEntities || []).map((o) => `<li>${esc(o.name)} <span class="fine">(${esc(T("idn.rel." + o.relation) || o.relation)})</span>${o.evidence ? `<div class="quote">${esc(o.evidence)}</div>` : ""}</li>`).join("");
  const again = idn.decisionState === "stale" ? T("idn.stale") : ["legacy", "other_run"].includes(idn.decisionState) ? T("idn.reread") : "";
  return `<div class="oi-card idn-box" id="fill-${run.id}"><h2>${esc(T("idn.title"))}</h2><p class="fine"><b>${esc(run.sourceName)}</b></p>${again ? `<p class="note warn" data-idn-again>${esc(again)}</p>` : ""}<p>${esc(T("idn.lede"))}</p>
    <ul class="idn-r">${(idn.reasons || []).map((x) => `<li>${esc(T("idn.r." + x.code, x.profile || "", x.source || ""))}</li>`).join("")}</ul>
    <div class="tw"><table class="oi-t"><thead><tr><th></th><th>${esc(T("idn.src"))}</th><th>${esc(T("idn.prof"))}</th></tr></thead><tbody>${rows}</tbody></table></div>
    ${others ? `<p class="fine">${esc(T("idn.others"))}</p><ul>${others}</ul>` : ""}
    ${ed ? `<div class="oi-row"><button type="button" class="btn" data-iddec="same" data-run="${run.id}">${esc(T("idn.same"))}</button><button type="button" class="btn ghost" data-iddec="related" data-run="${run.id}">${esc(T("idn.related"))}</button><button type="button" class="btn ghost" data-iddec="different" data-run="${run.id}">${esc(T("idn.different"))}</button></div><p class="fine">${esc(T("idn.sameNote"))}</p>` : ""}
    <div role="status" class="fill-msg"></div></div>`;
}
// Remediation 12: a reading never fills the profile. The panel shows the source's identity decision (bound to this
// reading) and its values as claims, each confirmed on its own (POST /claims/confirm), and lets the member allow the
// assistant to use one sentence at a time (POST /extractions/:id/sentences/attest). Nothing is pre-selected.
const runKeyOf = (run) => (run.fields && run.fields._key) || (run.kind === "web" && run.sourceUrl ? "web:" + new URL(run.sourceUrl).hostname.replace(/^www\./, "") : "doc:run-" + run.id);
function fillHTML(run) {
  const dec = (ST.org.profile._sources || {})[runKeyOf(run)] || null;
  // decided: the member's "same" for this reading, and (the server's view, GET /extractions identity.decision) still
  // valid under the current identity details; a decision that no longer applies is offered again
  const dstate = run.identity && run.identity.decision;
  const decided = !!(dec && dec.decision === "same" && dec.run === run.id && (!dstate || dstate === "ok"));
  const idb = (run.fields && run.fields._identity) || {};
  const src = {}; for (const k of ["legalName", "registrationNumber", "registeredOffice", "country"]) { const x = idb[k]; src[k] = x && typeof x === "object" ? x.value : x; }
  // the server's comparison of the source's identity with the profile (GET /extractions identity): what the source states
  // about itself and why it is not identified as the organisation, shown before the member decides
  const sid = run.identity || null;
  if (sid && sid.source) for (const k of Object.keys(src)) if (!src[k] && sid.source[k]) src[k] = sid.source[k];
  const other = dec && dec.run === run.id && dec.decision !== "same" ? dec.decision : null;
  const again = dec && dec.decision === "same" && dstate && dstate !== "ok" ? dstate : null;
  const idBox = decided ? `<p class="note ok" data-decided>${esc(T("idn.decided.same"))}</p>` : identityHTML({ ...run, result: { identity: { source: src, reasons: sid && Array.isArray(sid.reasons) ? sid.reasons : [], otherEntities: sid && Array.isArray(sid.otherEntities) ? sid.otherEntities : [], ...(again ? { decisionState: again } : {}) }, ...(other ? { decided: other } : {}) } });
  // Remediation 12 closure (2026-12-09, legacy browser journey profile_parts): a decided document whose parts state
  // different identity details lists the parts held back by the decision, each with its own approval (POST
  // .../extractions/:id/parts, one part per action); the R11 fill card listed them, the R12 card had lost the list.
  const conf = decided && dec.conflict && dec.conflict.run === run.id ? dec.conflict : null;
  const approved = new Set(((conf && conf.approved) || []).map((a) => +a.part));
  const held = conf ? Object.entries(conf.parts || {}).filter(([n, st]) => st !== "agrees" && !approved.has(+n)).map(([n, st]) => ({ part: +n, state: st })).sort((a, b) => a.part - b.part) : [];
  const heldBox = held.length ? `<h3>${esc(T("idn.held"))}</h3><p class="fine">${esc(T("idn.heldLede"))}</p><ul class="st-list" id="held-${run.id}">${held.map((h) => `<li>${esc(T("idn.part", h.part))}: ${esc(T("idn.partState." + h.state) || h.state)}${canEdit() ? ` <button type="button" class="btn ghost" data-approve-part="${h.part}" data-run="${run.id}">${esc(T("idn.approvePart", h.part))}</button>` : ""}</li>`).join("")}</ul>` : "";
  return `<div class="oi-card fill" id="fill-${run.id}">${idBox}${heldBox}<h3>${esc(T("cl.title"))}</h3><p class="fine">${esc(T("cl.lede"))}</p><div data-claims="${run.id}"><p class="fine">${esc(T("cl.loading"))}</p></div><div role="status" class="fill-msg"></div></div>`;
}
// A document with nothing left to decide: its values were confirmed, so its card and its row leave the page.
const waiting = (c) => c.state === "pending" && !c.confirmed;
const settledRuns = (claims) => new Set([...new Set(claims.map((c) => c.originId))].filter((id) => { const mine = claims.filter((c) => c.originId === id); return mine.some((c) => c.confirmed) && !mine.some(waiting); }));
// Whether the organisation's decision on a document keeps any of its parts back (fillHTML lists them for approval).
function heldLeft(run) {
  const dec = (ST.org.profile._sources || {})[runKeyOf(run)], conf = dec && dec.conflict && dec.conflict.run === run.id ? dec.conflict : null;
  const approved = new Set(((conf && conf.approved) || []).map((a) => +a.part));
  return !!conf && Object.entries(conf.parts || {}).some(([n, st]) => st !== "agrees" && !approved.has(+n));
}
function closeSettled(box, run, mine) {
  const card = box.querySelector(`#fill-${run.id}`);
  if (!card || card.querySelector("[data-approve-part]")) return;
  ST.openRun = null;
  box.innerHTML = `<p class="note ok" role="status">${esc(T("cl.allDone", mine.filter((c) => c.confirmed).length, run.sourceName))}</p>`;
  const row = document.querySelector(`tr[data-run="${run.id}"]`);
  if (row) { row.classList.add("settled"); row.hidden = true; settledView(); }
}
// The list of read documents shows the ones still waiting; confirmed ones are behind one link, so they can be removed.
function settledView() {
  const card = document.getElementById("oiRuns"), btn = document.getElementById("oiSettled");
  if (!card || !btn) return;
  const done = card.querySelectorAll("tr.settled").length, all = card.querySelectorAll("tr[data-run]").length, show = !!ST.showSettled;
  card.querySelectorAll("tr.settled").forEach((r) => { r.hidden = !show; });
  btn.hidden = !done; btn.textContent = T(show ? "cl.hideDone" : "cl.showDone", done);
  card.classList.toggle("bare", !show && done === all && all > 0);
}
async function loadClaims(box, run) {
  const list = box.querySelector(`[data-claims="${run.id}"]`); if (!list) return;
  let v; try { v = await api("GET", `/orgs/${ST.org.id}/claims`); } catch (e) { list.innerHTML = `<p class="note err">${esc(errText(e))}</p>`; return; }
  const mine = (v.claims || []).filter((c) => c.originId === run.id), ed = canEdit();
  if (!mine.length) { list.innerHTML = `<p class="fine">${esc(T("cl.none"))}</p>`; return; }
  // Remediation 12 final (PCF-06): a reading made under an earlier policy offers nothing to confirm; the card says so and
  // points to reading the source again, instead of the general "confirm each value" lede alone
  const staleOnly = mine.every((c) => c.state === "stale" && c.reason === "stale_reading");
  list.innerHTML = (staleOnly ? `<p class="note warn" data-stalereading>${esc(T("cl.staleReading"))}</p>` : "") + `<ul class="st-list cl-list">${mine.map((c) => `<li data-claim="${esc(c.field)}"><b>${esc(nm(FIELD[c.field]))}</b>: ${esc(valueText(FIELD[c.field], c.value))}
    <span class="fine">· ${esc(c.confirmed ? T("cl.done") : T("cl.state." + c.state) || c.state)}${c.reason && T("cl.reason." + c.reason) ? " (" + esc(T("cl.reason." + c.reason)) + ")" : ""}</span>
    ${c.evidence ? `<p class="quote">${esc(c.evidence)}</p>` : ""}
    ${ed && c.state === "pending" && !c.confirmed ? `<div class="oi-row"><button type="button" class="btn" data-cconfirm="${esc(c.field)}" data-hash="${esc(c.hash)}">${esc(T("cl.confirm"))}</button></div>` : ""}
    ${ed && c.state === "pending" && c.evidence ? `<button type="button" class="linkbtn" data-attest="${esc(c.field)}">${esc(T("cl.attest"))}</button>` : ""}<span class="fine" data-cmsg></span></li>`).join("")}</ul>`;
  const byField = new Map(mine.map((c) => [c.field, c]));
  list.querySelectorAll("[data-cconfirm]").forEach((b) => b.addEventListener("click", async () => {
    const li = b.closest("li"), m = li.querySelector("[data-cmsg]"), c = byField.get(b.dataset.cconfirm);
    b.disabled = true;
    const send = (replace) => api("POST", `/orgs/${ST.org.id}/claims/confirm`, { origin: "run", originId: run.id, field: c.field, valueHash: c.hash, baseVersion: ST.org.version, ...(replace ? { replace: true } : {}) });
    try {
      await send(b.dataset.replace === "1"); await loadOrg(ST.org.id, true); ST.resultsKey = null; m.textContent = " " + T("cl.done"); b.remove();
      c.confirmed = true;
      if (!mine.some(waiting)) closeSettled(box, run, mine);
    }
    catch (e) {
      b.disabled = false;
      if (e.message === "replace_required") { b.dataset.replace = "1"; b.textContent = T("cl.replace"); m.textContent = ""; }
      else { m.textContent = " " + errText(e); if (e.message === "version_conflict") await loadOrg(ST.org.id, true); }
    }
  }));
  list.querySelectorAll("[data-attest]").forEach((b) => b.addEventListener("click", async () => {
    const li = b.closest("li"), m = li.querySelector("[data-cmsg]"), c = byField.get(b.dataset.attest);
    const e0 = run.fields[c.field] || {}, part = Array.isArray(e0.parts) && e0.parts.length ? e0.parts[0] : 1;
    b.disabled = true;
    try { await api("POST", `/orgs/${ST.org.id}/extractions/${run.id}/sentences/attest`, { part, text: c.evidence }); m.textContent = " " + T("cl.attested"); b.remove(); }
    catch (e) { b.disabled = false; m.textContent = " " + errText(e); }
  }));
}
async function secDocuments() {
  const org = ST.org, dis = !canEdit();
  let runs = [];
  try { runs = (await api("GET", `/orgs/${org.id}/extractions`)).extractions; } catch { /* shown empty */ }
  if (!stillOpen(org.id)) return "";
  ST.runs = runs;
  let done = new Set(); if (runs.length) try { done = settledRuns((await api("GET", `/orgs/${org.id}/claims`)).claims || []); } catch { /* every document stays listed */ }
  for (const r of runs) if (heldLeft(r)) done.delete(r.id);   // a part still waits for its own approval
  if (!stillOpen(org.id)) return "";
  // A document read in the background for this organisation opens its values when the page is visited.
  if (JOB.cur && JOB.cur.done && JOB.cur.orgId === org.id && !JOB.cur.seen) { ST.openRun = JOB.cur.runId; JOB.cur.seen = true; }
  if (done.has(ST.openRun) && !ST.showSettled) ST.openRun = null;
  const open = ST.openRun && runs.find((r) => r.id === ST.openRun);
  return `<h1>${esc(T("docsTitle"))}</h1><p class="lede">${esc(T("docsLede"))}</p>${dis ? `<p class="note">${esc(T("viewerNote"))}</p>` : ""}
    ${dis ? "" : `<div class="drop"><label class="btn cta" for="oiFile">${esc(T("upload"))}</label><input type="file" id="oiFile" accept="${ACCEPT}" hidden><p class="fine">${esc(T("uploadFormats"))}</p><div class="op" id="oiProg" role="status" aria-live="polite"></div><div class="op" id="oiTrMsg" role="status" aria-live="polite"></div></div>
    <form class="oi-card" id="oiWeb"><h2>${esc(T("webTitle"))}</h2><p class="fine">${esc(T("webLede"))}</p><div class="fld"><label for="oiUrl">${esc(T("url"))}</label><input type="url" id="oiUrl" placeholder="https://" value="${esc(org.profile.website || "")}"></div><div><button class="btn" type="submit">${esc(T("readSite"))}</button></div><div class="op" id="oiWebMsg" role="status"></div></form>`}
    <div id="oiReview">${open ? fillHTML(open) : ""}</div>
    <div class="oi-card" id="oiRuns"><button type="button" class="linkbtn" id="oiSettled" hidden></button><h2>${esc(T("runs"))}</h2>${runs.length ? `<div class="tw"><table class="oi-t"><tbody>${runs.map((r) => `<tr data-run="${esc(r.id)}"${done.has(r.id) ? ' class="settled" hidden' : ""}><td>${esc(fmtTime(r.at))}</td><td>${esc(r.sourceName)}${r.sourceUrl ? ` <a class="fine" href="${esc(r.sourceUrl)}" target="_blank" rel="noopener">↗</a>` : ""}<div class="fine">${r.result ? esc(T("runSummary", r.result.filled.length, r.result.conflicts.length)) : Object.keys(r.fields).length + " · " + esc(T("status." + r.status))}</div></td><td><button type="button" class="btn ghost" data-open="${r.id}">${esc(T("open"))}</button>${dis ? "" : ` <button type="button" class="linkbtn" data-del="${r.id}">${esc(T("del"))}</button>`}</td></tr>`).join("")}</tbody></table></div>` : `<p class="fine">${esc(T("none"))}</p>`}</div>`;
}
/* ---------- document upload that keeps running across pages ---------- */
// One document at a time is read (OCR runs in this browser tab), analysed and applied to the organisation's profile
// while the member moves around the site. Its progress shows in a small box on every page and on the Documents page.
// Reloading or leaving the site stops it, so the browser asks first while it runs.
const JOB = { cur: null };
const docJobBusy = () => !!(JOB.cur && !JOB.cur.done && !JOB.cur.err);
const jobGuard = (ev) => { ev.preventDefault(); ev.returnValue = ""; };
function jobDraw() {
  const j = JOB.cur;
  let box = document.getElementById("ecJob");
  if (!box) { box = document.createElement("div"); box.id = "ecJob"; box.className = "ec-job"; box.setAttribute("role", "status"); box.setAttribute("aria-live", "polite"); box.hidden = true; document.body.appendChild(box); }
  const docs = j && location.hash === `#org/${j.orgId}/documents`;
  const prog = document.getElementById("oiProg"), lbl = document.querySelector('label[for="oiFile"]');
  if (lbl) lbl.classList.toggle("busy", docJobBusy());
  if (j && prog && ST.org && ST.org.id === j.orgId) opState(prog, j.state, j.text, j.pct);
  if (!j || docs) { box.hidden = true; return; }   // the Documents page shows the job in its own status line
  box.hidden = false;
  box.innerHTML = `<div class="ec-job-h"><b>${esc(j.name)}</b><span class="fine">${esc(j.orgName)}</span>${j.done || j.err ? `<button type="button" class="linkbtn ec-job-x" data-jx aria-label="${esc(T("jobClose"))}">×</button>` : ""}</div>
    <div class="op" data-jop></div>${j.done || j.err ? `<a href="#org/${esc(j.orgId)}/documents">${esc(T(j.done ? "jobOpen" : "jobDocs"))} →</a>` : ""}`;
  opState(box.querySelector("[data-jop]"), j.state, j.text, j.pct);
  const x = box.querySelector("[data-jx]"); if (x) x.addEventListener("click", () => { JOB.cur = null; jobDraw(); });
}
window.addEventListener("hashchange", () => setTimeout(jobDraw, 0));
// f: a File chosen by the member, or {name, text} of a document already kept in this browser (read again, no file needed).
// Returns the job ({done} or {err, text}), so a caller (the quick setup's website documents) can show the outcome next to
// its own button and offer a retry.
// opts (Quick setup, December 2026): setup: read with the organisation's setup allowance, never the member's daily
// actions (the server refuses with setup_allowance_used instead); maxParts: read at most this many parts (the first
// ones); oneLanguage: a document that repeats itself in another language is read in one language (site/org/onboard.js).
async function runDocJob(f, opts = {}) {
  const org = ST.org, orgId = org.id;
  const j = JOB.cur = { orgId, orgName: (org.profile && org.profile.name) || org.name || "", name: f.name, state: "reading", text: f.name, pct: null };
  const say = (t, st = "reading", pct = null) => { Object.assign(j, { text: t, state: st, pct }); if (JOB.cur === j) jobDraw(); };
  window.addEventListener("beforeunload", jobGuard);
  say(f.name, "reading");
  try {
    const doc = typeof f.text === "string" && !(f instanceof Blob) ? { text: f.text, ocrPages: 0, lowConf: 0 } : await readDocument(f, say);
    const full = doc.text.replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
    if (full.replace(/\s/g, "").length < 80) { j.err = true; say(T(doc.ocrPages ? "ocrEmpty" : "scanned"), "failed"); return j; }
    ldocPut(orgId, f.name, full);   // kept in this browser for the profile assistant (never sent for storage)
    const ol = opts.oneLanguage ? oneLanguage(full) : { text: full, dropped: [] };
    const text = ol.text;
    j.lang = ol.dropped.length ? ol.lang : null;
    let parts = splitText(text);
    j.partsAll = parts.length;
    if (opts.maxParts && parts.length > opts.maxParts) { const cov = parts.slice(0, opts.maxParts).join("").length; parts = parts.slice(0, opts.maxParts); parts.covered = cov; }
    let last = null, runId = null, cached = 0;
    const left = ST.me && ST.me.ai ? ST.me.ai.left : null;
    const warn = left !== null && left < parts.length ? " " + T("docNeeds", parts.length, left) : "";
    for (let i = 0; i < parts.length; i++) {
      say(T("sending", i + 1, parts.length) + warn, "analysing", (100 * i) / parts.length);
      // The AI providers' per-minute limits are shared by every request: when all of them are reached
      // (ai_busy), wait and send the same part again, at most three times.
      for (let k = 0; ; k++) {
        try { last = await api("POST", `/orgs/${orgId}/extract`, { sourceName: f.name, text: parts[i], part: i + 1, parts: parts.length, runId, sourceHash: docHash(text), ...(opts.setup ? { setup: true } : {}) }); break; }
        catch (e) {
          // The part was stored but the answer did not arrive (a retry): the server keeps the stored part.
          if (e && e.status === 409 && e.message === "part_already_read" && runId) { last = { id: runId }; break; }
          const wait = [20, 40, 60][k];
          if (!(e && e.status === 503 && e.message === "ai_busy") || wait === undefined) throw e;
          for (let sec = wait; sec > 0; sec--) { say(T("aiWait", i + 1, parts.length, sec), "analysing", (100 * i) / parts.length); await sleep(1000); }
        }
      }
      runId = last.id; j.partsRead = i + 1;
      if (last.cached) { cached++; say(T("partCached", i + 1, parts.length), "analysing", (100 * (i + 1)) / parts.length); }
    }
    // Remediation 12: nothing is applied; the Documents page shows the identity decision and the values to confirm.
    j.done = true; j.runId = runId; j.blocked = true;
    say([f.name, T("idn.job"), doc.ocrPages ? T("ocrDone", doc.ocrPages) : "", doc.lowConf ? T("ocrLow", doc.lowConf) : "", parts.covered < text.length ? T("tooLong", parts.covered, MAX_PARTS) : "", cached ? T("docCached", cached, parts.length) : ""].filter(Boolean).join(" "), "completed");
    // The organisation on screen is the one the document was for: load the filled profile. Only the Documents page
    // is drawn again (it shows the values found); other pages keep what the member is doing.
    if (ST.org && ST.org.id === orgId) {
      await loadOrg(orgId, true); ST.me = undefined; await loadMe(); ST.resultsKey = null;
      ensureEnglish(document.getElementById("oiTrMsg"));
      if (location.hash === `#org/${orgId}/documents`) { ST.openRun = runId; refresh(); }
    }
  } catch (e) {
    j.err = true; j.later = !!(e && e.message === "setup_allowance_used");
    say(e.message === "type" ? T("badType") : e.message === "ocr_unavailable" ? T("ocrUnavailable") : errText(e) + (e && e.message === "ai_user_limit" ? " " + T("docResume") : ""), "failed");
  } finally {
    window.removeEventListener("beforeunload", jobGuard);
    jobDraw();
  }
  return j;
}
afterRender.documents = () => {
  const org = ST.org;
  // PCFA-10 (AUD09-N01): answers that arrive after the member opened another organisation change nothing on screen
  const here = () => !!ST.org && ST.org.id === org.id && routeOrg() === org.id;
  const show = (run) => { ST.openRun = run.id; const box = document.getElementById("oiReview"); box.innerHTML = fillHTML(run); bindFill(box); loadClaims(box, run); box.scrollIntoView({ behavior: "smooth", block: "start" }); };
  const bindFill = (box) => {
    box.querySelectorAll("[data-iddec]").forEach((b) => b.addEventListener("click", async () => {
      const msg = box.querySelector(".fill-msg"); b.disabled = true;
      try {
        const r = await api("POST", `/orgs/${org.id}/extractions/${b.dataset.run}/identity`, { decision: b.dataset.iddec });
        await loadOrg(org.id, true); if (!here()) return; ST.me = undefined; await loadMe(); ST.resultsKey = null;
        const run0 = ST.runs.find((x) => x.id === b.dataset.run) || {};
        // the decision just made applies to this reading (the list's identity.decision was read before it)
        const run = { ...run0, result: r.result, status: r.result.decided === "same" ? "review" : "discarded", ...(run0.identity ? { identity: { ...run0.identity, decision: b.dataset.iddec === "same" ? "ok" : b.dataset.iddec } } : {}) };
        ST.runs = ST.runs.map((x) => (x.id === run.id ? run : x));
        show(run);
      } catch (e) { if (!here()) return; b.disabled = false; if (msg) { msg.className = "note err fill-msg"; msg.textContent = errText(e); } }
    }));
    box.querySelectorAll("[data-approve-part]").forEach((b) => b.addEventListener("click", async () => {
      const msg = box.querySelector(".fill-msg"); b.disabled = true;
      try {
        const runId = b.dataset.run; await api("POST", `/orgs/${org.id}/extractions/${runId}/parts`, { approve: [+b.dataset.approvePart] });
        await loadOrg(org.id, true); if (!here()) return;
        const run = { ...(ST.runs.find((x) => x.id === runId) || {}) };
        ST.runs = ST.runs.map((x) => (x.id === runId ? run : x)); show(run);
      } catch (e) { if (!here()) return; b.disabled = false; if (msg) { msg.className = "note err fill-msg"; msg.textContent = errText(e); } }
    }));
  };
  bindFill(document.getElementById("oiReview"));
  const sb = document.getElementById("oiSettled");
  if (sb) { sb.addEventListener("click", () => { ST.showSettled = !ST.showSettled; settledView(); }); settledView(); }
  document.querySelectorAll("[data-open]").forEach((b) => b.addEventListener("click", () => show(ST.runs.find((x) => x.id === b.dataset.open))));
  document.querySelectorAll("[data-del]").forEach((b) => b.addEventListener("click", async () => { await api("DELETE", `/orgs/${org.id}/extractions/${b.dataset.del}`).catch(() => {}); if (ST.openRun === b.dataset.del) ST.openRun = null; refresh(); }));
  const file = document.getElementById("oiFile");
  if (file) file.addEventListener("change", () => {
    const f = file.files[0]; file.value = ""; if (!f) return;
    if (docJobBusy()) { opState(document.getElementById("oiProg"), "failed", T("jobBusy")); return; }
    runDocJob(f, { setup: true, oneLanguage: true, maxParts: SETUP_PARTS.upload });
  });
  jobDraw();
  const web = document.getElementById("oiWeb");
  if (web) web.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const m = document.getElementById("oiWebMsg"); opState(m, "researching", document.getElementById("oiUrl").value);
    try {
      const r = await api("POST", `/orgs/${org.id}/research`, { url: document.getElementById("oiUrl").value });
      if (!here()) return;   // the reading is kept on the server for its organisation; the page open now is left alone
      ST.runs = [{ id: r.id, kind: "web", sourceName: new URL(r.pages[0]).hostname, sourceUrl: r.pages[0], fields: r.fields, status: "review", at: Date.now() }, ...ST.runs];
      // Remediation 12: a website reading applies nothing; the panel asks for the decision (bound to this reading) and
      // shows the values to confirm one at a time.
      await loadOrg(org.id, true); if (!here()) return;
      opState(m, "completed", T("idn.job") + " · " + r.pages.join(" · "));
      show(ST.runs[0]);
    } catch (e) { if (here()) opState(m, "failed", errText(e)); }
  });
};

/* ---------- quick setup (onboarding, December 2026) ---------- */
// The organisation gives its identity; the site reads its website and documents and lists what they state, field by
// field (site/org/onboard.js reviewModel). Each value enters the profile only through the member: Confirm sends ONE claim
// (POST /claims/confirm, member_confirmed), Edit saves the member's own text (profile save, member_declared), an older
// value is confirmed on its own (POST /profile/legacy-confirm). Nothing is confirmed in bulk and nothing is pre-selected.
const OT = (k, ...a) => ot(L())(k, ...a);
const obErr = (e) => OT("errs." + (e && e.message)) || errText(e);
const SETUP_STEPS = ["research", "documents", "review", "interview"];
const skipKey = (id) => "konkursi.skip." + id;
const skippedOf = (id) => { try { return new Set(JSON.parse(localStorage.getItem(skipKey(id)) || "[]")); } catch { return new Set(); } };
const setSkipped = (id, set) => { try { localStorage.setItem(skipKey(id), JSON.stringify([...set])); } catch { /* storage unavailable: kept for this page only */ } };
const webHost = (u) => { try { return new URL(/^https?:\/\//i.test(u) ? u : "https://" + u).hostname.toLowerCase().replace(/^www\./, ""); } catch { return ""; } };
// What the review list needs, read fresh: the claims view and the readings (identity facts for the source decisions).
async function setupData(org) {
  const [view, runs] = await Promise.all([api("GET", `/orgs/${org.id}/claims`).catch(() => ({ claims: [], legacy: [], assistant: [] })), api("GET", `/orgs/${org.id}/extractions`).then((r) => r.extractions).catch(() => [])]);
  const model = reviewModel({ fields: FIELDS, groups: GROUPS, profile: org.profile, view, trustOf: trustOfRecord, skipped: skippedOf(org.id) });
  return { view, runs, model, decide: sourcesToDecide(runs, org.profile) };
}
function setupSteps(step) {
  return `<ol class="ob-steps">${SETUP_STEPS.map((s, i) => `<li${s === step ? ' aria-current="step"' : ""}><a href="#org/${ST.org.id}/setup/${s}">${i + 1}. ${esc(OT("steps." + s))}</a></li>`).join("")}</ol>`;
}
async function secSetup(arg) {
  // the review list and the profile it is compared with are read together, fresh (a reading or another member may have
  // changed the profile since the organisation was loaded)
  const org = await loadOrg(ST.org.id, true);
  if (!stillOpen(org.id)) return "";
  const ed = canEdit();
  const d = await setupData(org);
  if (!stillOpen(org.id)) return "";
  ST.setup = d;
  const webRuns = d.runs.filter((r) => r.kind === "web");
  const step = SETUP_STEPS.includes(arg) ? arg : (!webRuns.length && org.profile.website && ed ? "research" : "review");
  const head = `<h1>${esc(OT("nav"))}</h1>${setupSteps(step)}<p class="fine">${esc(OT("stepOf", SETUP_STEPS.indexOf(step) + 1, SETUP_STEPS.length))} · ${esc(OT("finishLater"))}</p>`;
  if (!ed) return head + `<p class="note">${esc(T("viewerNote"))}</p>` + reviewHTML(d, false);
  if (step === "research") return head + researchHTML(org, webRuns);
  if (step === "documents") return head + documentsStepHTML(d);
  if (step === "interview") return head + interviewHTML(d);
  return head + reviewHTML(d, true);
}
function researchHTML(org, webRuns) {
  const site = org.profile.website || "", host = webHost(site);
  const latest = webRuns.find((r) => (r.fields && r.fields._key) === "web:" + host) || webRuns[0] || null;
  const suggest = !site && ST.me && ST.me.user ? websiteFromEmail(ST.me.user.email) : null;
  const docs = latest && latest.fields && Array.isArray(latest.fields._docs) ? latest.fields._docs : [];
  const ob = org.onboarding && org.onboarding.active ? `<p class="fine" data-allowance>${esc(OT("freeReading", Math.max(0, +org.onboarding.left || 0)))}</p>` : `<p class="fine" data-allowance>${esc(OT("paidReading"))}</p>`;
  return `${ALL.cur && ALL.cur.orgId === org.id ? `<div class="oi-card" id="obAll">${allInner()}</div>` : ""}<div class="oi-card"><h2>${esc(OT("researchTitle"))}</h2><p>${esc(OT("researchLede"))}</p>${ob}
    ${site ? "" : `<p class="note">${esc(OT("noWebsite"))}</p>`}
    <form id="obWeb" class="ob-form"><div class="fld"><label for="obUrl">${esc(OT("addWebsite"))}</label><input type="url" id="obUrl" placeholder="https://" value="${esc(site)}"></div>
    ${suggest ? `<p class="fine" data-suggest>${esc(OT("websiteHint", suggest))} <button type="button" class="linkbtn" data-usesite="${esc(suggest)}">${esc(OT("useIt"))}</button></p>` : ""}
    <div class="oi-row"><button class="btn" type="submit">${esc(latest ? OT("readAgain") : OT("readWebsite"))}</button></div><div class="op" id="obWebMsg" role="status" aria-live="polite"></div></form>
    ${latest ? `<p class="fine" data-read>${esc(OT("alreadyRead", fmtTime(latest.at)))} <b>${esc(latest.sourceName)}</b></p>` : ""}</div>
    ${docs.length ? `<details class="oi-card" id="obDocs"><summary><b>${esc(OT("docsOther", docs.length))}</b></summary><p class="fine">${esc(OT("docsOtherLede"))}</p><ul class="st-list">${docs.map((x) => `<li><b>${esc(x.t || x.u)}</b> <span class="fine">${esc(x.u)}</span><div class="oi-row"><button type="button" class="btn ghost" data-sitedoc="${esc(x.u)}" data-run="${esc(latest.id)}">${esc(OT("readDoc"))}</button><span class="fine" data-dmsg></span></div></li>`).join("")}</ul></details>` : ""}
    <p class="oi-row"><a class="btn quiet" href="#org/${org.id}/setup/documents">${esc(OT("next"))} →</a></p>`;
}
function documentsStepHTML(d) {
  const org = ST.org, seen = new Set(), runs = d.runs.filter((r) => { const k = (r.fields && r.fields._key) || r.id; if (seen.has(k)) return false; seen.add(k); return true; });
  return `<div class="oi-card"><h2>${esc(OT("docsTitle"))}</h2><p>${esc(OT("docsLede"))}</p>
    <div class="drop"><label class="btn cta" for="oiFile">${esc(OT("upload"))}</label><input type="file" id="oiFile" accept="${ACCEPT}" hidden><p class="fine">${esc(OT("uploadNote"))}</p><div class="op" id="oiProg" role="status" aria-live="polite"></div></div></div>
    <div class="oi-card"><h2>${esc(OT("sourcesRead"))}</h2>${runs.length ? `<ul class="st-list">${runs.map((r) => `<li>${esc(OT("src." + (r.kind === "web" ? "web" : "document")))}: <b>${esc(r.sourceName)}</b> <span class="fine">${esc(fmtTime(r.at))}</span></li>`).join("")}</ul>` : `<p class="fine">${esc(OT("noSources"))}</p>`}</div>
    <p class="oi-row"><a class="btn quiet" href="#org/${org.id}/setup/research">← ${esc(OT("back"))}</a> <a class="btn" href="#org/${org.id}/setup/review">${esc(OT("next"))} →</a></p>`;
}
// The member's decision on which organisation a source is about (POST /extractions/:id/identity), with the facts the
// server compared (GET /extractions identity); the page never decides it.
// Names a source offers to add as the organisation's other names: its legal name when it writes the organisation's name
// differently, and the abbreviations it defines right after the name. Each is saved only when a member presses its button.
function nameOffers(r) {
  const tp = trustedProfile(ST.org.profile), s = (r.identity && r.identity.source) || {};
  const known = new Set([tp.name, ...splitNames(tp.otherNames || "")].filter(Boolean).map((x) => String(x).trim().toLowerCase()));
  const differs = ((r.identity && r.identity.reasons) || []).some((x) => x.code === "name_differs" || x.code === "name_similar_only");
  const addName = differs && typeof s.legalName === "string" && otherNameOk(s.legalName.trim()) && !known.has(s.legalName.trim().toLowerCase()) ? s.legalName.trim() : null;
  const room = 4 - splitNames(tp.otherNames || "").length;
  const abbrs = ((r.identity && r.identity.abbreviations) || []).filter((a) => otherNameOk(a) && !known.has(a.toLowerCase()));
  return [...(addName ? [[addName, OT("addName", addName)]] : []), ...abbrs.map((a) => [a, OT("addAbbr", a)])].slice(0, Math.max(0, room));
}
const addNameBox = (offers, r) => (offers.length ? `<div class="ob-addname">${offers.map(([v, label]) => `<button type="button" class="btn ghost" data-addname="${esc(v)}" data-kind="${esc(r.kind)}" data-url="${esc(r.kind === "web" ? r.sourceUrl || "" : "")}">${esc(label)}</button>`).join(" ")}<p class="fine">${esc(OT("addNameNote"))}</p></div>` : "");
function decideHTML(r) {
  const tp = trustedProfile(ST.org.profile), s = (r.identity && r.identity.source) || {};
  const prof = { legalName: tp.legalName || tp.name, registrationNumber: tp.registrationNumber, registeredOffice: tp.registeredOffice || tp.city, country: tp.country };
  const val = (k, v) => (v ? (k === "country" ? ccName(v) : v) : OT("nothingStated"));
  const rows = ["legalName", "registrationNumber", "registeredOffice", "country"].map((k) => `<tr><td>${esc(T("idn." + k))}</td><td>${esc(val(k, s[k]))}</td><td>${esc(val(k, prof[k]))}</td></tr>`).join("");
  // The source writes the organisation's name differently, or defines an abbreviation for it: the member may add that
  // name as another name of the organisation (a member_declared save of Other names; nothing else changes, and the
  // source's values still wait for the decision and for confirmation one by one).
  const addBox = addNameBox(nameOffers(r), r);
  return `<div class="oi-card ob-decide" data-decide="${r.id}"><h3>${esc(OT("src." + (r.kind === "web" ? "web" : "document")))}: ${esc(r.sourceName)}</h3>
    <ul class="idn-r">${((r.identity && r.identity.reasons) || []).map((x) => `<li>${esc(T("idn.r." + x.code, x.profile || "", x.source || ""))}</li>`).join("")}</ul>
    <div class="tw"><table class="oi-t"><thead><tr><th></th><th>${esc(OT("inSource"))}</th><th>${esc(OT("inProfile"))}</th></tr></thead><tbody>${rows}</tbody></table></div>${addBox}
    <div class="oi-row"><button type="button" class="btn" data-obdec="same" data-run="${r.id}">${esc(OT("same"))}</button><button type="button" class="btn ghost" data-obdec="related" data-run="${r.id}">${esc(OT("related"))}</button><button type="button" class="btn ghost" data-obdec="different" data-run="${r.id}">${esc(OT("different"))}</button></div><p class="fine" data-dmsg></p></div>`;
}
// Quick setup v3 (December 2026): one value per field is shown (the order of site/org/onboard.js rankOptions), with the
// sources that state it; the other values sit behind "Other values". Every value is still confirmed on its own.
const srcLine = (o) => o.sources.map((x) => `<li><span class="ob-src ob-src-${esc(x.kind)}">${esc(OT("src." + x.kind))}</span> ${esc(x.name)}${x.state === "stale" ? ` <span class="fine">· ${esc(OT("staleNote"))}</span>` : ""}
    ${x.evidence ? `<details><summary>${esc(OT("quote"))}</summary><p class="quote">${esc(x.evidence)}</p></details>` : ""}</li>`).join("");
function optionHTML(it, o, ed) {
  const f = FIELD[it.field], c = o.confirmClaim;
  const replace = !!(it.current && it.current.value !== undefined);
  const act = ed && c ? `<button type="button" class="btn" data-obconfirm="${esc(it.field)}" data-hash="${esc(o.hash)}"${replace ? ' data-replace="1"' : ""}>${esc(replace ? OT("replace") : OT("confirm"))}</button>` : "";
  const wait = !c && o.needsDecision ? `<p class="fine" data-waitsrc>${esc(OT("waitSource"))}</p>` : "";
  return `<div class="ob-opt" data-opt="${esc(o.hash)}"><p class="ob-val">${esc(valueText(f, o.value))}</p><p class="fine">${esc(OT("foundIn"))}</p><ul class="ob-srcs">${srcLine(o)}</ul>${wait}${act ? `<div class="oi-row">${act}</div>` : ""}</div>`;
}
function itemHTML(it, ed) {
  const f = FIELD[it.field];
  const cur = it.current ? `<p class="fine ob-cur">${esc(OT("current"))} <b>${esc(valueText(f, it.current.value))}</b> <span class="ob-lab ob-lab-${esc(it.current.label)}">${esc(OT("lab." + it.current.label))}</span></p>` : "";
  const best = it.best ? optionHTML(it, it.best, ed) : "";
  const others = it.others && it.others.length ? `<details class="ob-others"><summary>${esc(OT("otherValues", it.others.length))}</summary>${it.others.map((o) => optionHTML(it, o, ed)).join("")}</details>` : "";
  const legacy = it.status === "legacy" && ed && it.legacy && it.legacy.confirmable ? `<div class="oi-row"><button type="button" class="btn" data-oblegacy="${esc(it.field)}">${esc(OT("legacyConfirm"))}</button></div>` : "";
  const tools = ed ? `<div class="oi-row ob-tools"><button type="button" class="linkbtn" data-obedit="${esc(it.field)}">${esc(OT("edit"))}</button>${it.status === "skipped" ? `<button type="button" class="linkbtn" data-obunskip="${esc(it.field)}">${esc(OT("unskip"))}</button>` : it.status !== "done" ? `<button type="button" class="linkbtn" data-obskip="${esc(it.field)}">${esc(OT("skip"))}</button>` : ""}</div>` : "";
  return `<div class="ob-item ob-${esc(it.status)}" data-item="${esc(it.field)}"><div class="ob-h"><b>${esc(nm(f))}</b></div>${cur}${best}${others}${legacy}${tools}<div class="ob-edit" hidden></div><p class="fine" data-imsg role="status"></p></div>`;
}
// The source question (Quick setup v3): sources that name the organisation as the profile does, and show nothing against
// it, are asked together; the answer is sent for each of them (one decision per source). Any other source is asked on
// its own, with its facts (decideHTML).
function groupHTML(g) {
  if (!g.together.length) return "";
  const name = (ST.org.profile && ST.org.profile.name) || ST.org.name || "";
  // the group's folded list holds each source's facts without its name offers; the offers are shown once, here
  const seen = new Set(), offers = [];
  for (const r of g.together) for (const o of nameOffers(r)) if (!seen.has(o[0].toLowerCase())) { seen.add(o[0].toLowerCase()); offers.push([o, r]); }
  const each = g.together.map((r) => decideHTML(r).replace(/<div class="ob-addname">[\s\S]*?<\/div>/, "")).join("");
  return `<div class="oi-card ob-group" data-group="${esc(JSON.stringify(g.together.map((r) => r.id)))}"><h2>${esc(OT("groupTitle"))}</h2><p class="fine">${esc(OT("groupLede", name))}</p>
    <ul class="st-list">${g.together.map((r) => `<li>${esc(OT("src." + (r.kind === "web" ? "web" : "document")))}: <b>${esc(r.sourceName)}</b></li>`).join("")}</ul>
    ${offers.map(([o, r]) => addNameBox([o], r)).join("")}
    <div class="oi-row"><button type="button" class="btn" data-obgroup="same">${esc(OT("groupYes"))}</button><button type="button" class="btn ghost" data-obeach>${esc(OT("groupEach"))}</button></div><p class="fine" data-dmsg role="status"></p>
    <div data-eachlist hidden>${each}</div></div>`;
}
const SHOW = new Set(["ready", "conflict", "decide", "legacy"]);
function reviewHTML(d, ed) {
  const m = d.model, org = ST.org, c = completeness(org.profile);
  const head = `<div class="oi-card"><h2>${esc(OT("reviewTitle"))}</h2><p>${esc(OT("reviewLede3"))}</p>
    <p data-progress><b>${esc(OT("progress3", c.done, c.total))}</b></p>${meter(c.pct)}
    <p class="note ${m.ready ? "ok" : "warn"}" data-ready="${m.ready ? 1 : 0}">${esc(m.ready ? OT("readyNote") : OT("notReadyNote"))}</p></div>`;
  const g = groupSources(d.decide);
  const dec = ed && d.decide.length ? groupHTML(g) + (g.each.length ? `<div class="oi-card"><h2>${esc(OT("decideTitle"))}</h2><p class="fine">${esc(OT("decideLede"))}</p>${g.each.map(decideHTML).join("")}</div>` : "") : "";
  const all = Object.values(m.items), order = (ids) => (a, b) => ids.indexOf(a.field) - ids.indexOf(b.field);
  const fieldIds = FIELDS.map((f) => f.id);
  const core = all.filter((i) => i.essential && SHOW.has(i.status)).sort(order(CORE_FIELDS));
  const extra = all.filter((i) => !i.essential && SHOW.has(i.status)).sort(order(fieldIds));
  const card = (title, items, id) => (items.length ? `<section class="oi-card ob-sec" data-sec="${id}"><h2>${esc(title)}</h2>${items.map((i) => itemHTML(i, ed)).join("")}</section>` : "");
  const missing = all.filter((i) => i.essential && i.status === "missing").length;
  const plan = interviewPlan(m);
  const miss = missing ? `<p class="note" data-notfound>${esc(OT("notFound", missing))}${plan.length && ed ? ` <a href="#org/${org.id}/setup/interview">${esc(OT("notFoundGo"))} →</a>` : ""}</p>` : "";
  const done = all.filter((i) => i.status === "done").sort(order(fieldIds)), skipped = all.filter((i) => i.status === "skipped").sort(order(fieldIds));
  const rest = (done.length || skipped.length) ? `<div class="oi-card">${done.length ? `<details class="ob-donelist"><summary>${esc(OT("showDone", done.length))}</summary>${done.map((i) => itemHTML(i, ed)).join("")}</details>` : ""}${skipped.length ? `<details class="ob-skiplist"><summary>${esc(OT("showSkipped", skipped.length))}</summary>${skipped.map((i) => itemHTML(i, ed)).join("")}</details>` : ""}</div>` : "";
  const tail = `<p class="oi-row">${plan.length && ed ? `<a class="btn quiet" href="#org/${org.id}/setup/interview">${esc(OT("interviewTitle"))} →</a>` : ""} ${m.ready ? `<a class="btn" href="#org/${org.id}/matching/all">${esc(OT("openMatching"))} →</a>` : ""}</p>`;
  return head + dec + card(OT("coreTitle"), core, "core") + miss + card(OT("extraTitle"), extra, "extra") + rest + tail;
}
function interviewHTML(d) {
  const plan = interviewPlan(d.model), org = ST.org;
  if (!plan.length) return `<div class="oi-card"><h2>${esc(OT("interviewTitle"))}</h2><p>${esc(OT("noQuestions"))}</p><p><a class="btn" href="#org/${org.id}/setup/review">${esc(OT("steps.review"))} →</a></p></div>`;
  const q = (x) => { const f = FIELD[x.field]; return `<div class="fld${["chips", "text"].includes(x.type) ? " wide" : ""}" data-q="${x.field}"><${x.type === "chips" ? 'span class="lbl"' : `label for="f_${x.field}"`}>${esc(x.prompt ? OT(x.prompt) : nm(f))}</${x.type === "chips" ? "span" : "label"}>${input(f, null)}</div>`; };
  return `<form class="oi-card form" id="obInterview"><h2>${esc(OT("interviewTitle"))}</h2><p>${esc(OT("interviewLede"))}</p>${plan.map(q).join("")}
    <div class="oi-row"><button class="btn" type="submit">${esc(OT("saveAnswers"))}</button><span class="fine" id="obIMsg" role="status"></span></div></form>`;
}
// Onboarding v2: everything a new organisation's member gave, read in one go: the website (all its relevant pages, one
// reading), each uploaded document, then the most important documents the website links to (the statute unless one was
// uploaded, a registration paper, the latest annual report; at most three). One after another, each the same reading a
// member starts by hand, so every value is still only proposed. Stops when the member opens another organisation: a
// document is never sent for any organisation but the one it was given for.
const ALL = { cur: null };
function allInner() {
  const A = ALL.cur, st = (x) => (x.state === "ok" ? OT("allOk") + (x.note || "") : x.state === "busy" ? OT("allBusy") : x.state === "later" ? OT("allLater") : x.state === "failed" ? OT("allFailed", x.note || "") : OT("allWaiting"));
  const failed = A.items.some((x) => x.state === "failed"), later = A.items.some((x) => x.state === "later");
  return `<h2>${esc(OT("allTitle"))}</h2>${A.done ? "" : `<p class="fine">${esc(OT("allLede"))}</p>`}
    <ul class="st-list">${A.items.map((x) => `<li class="${x.state === "failed" ? "err" : ""}"><b>${esc(x.label)}</b> <span class="fine">${esc(st(x))}</span></li>`).join("")}</ul>
    ${A.done ? `<p class="note${failed || later ? " warn" : ""}">${esc(OT("allDone"))}${failed ? " " + esc(OT("allLeft")) : ""}${later ? " " + esc(OT("allLeftLater")) : ""}</p><p><a class="btn" href="#org/${A.orgId}/setup/review">${esc(OT("allGoReview"))} →</a></p>` : ""}`;
}
// the card is drawn into the Research step of its organisation; the page may have been drawn before the reading started
const allDraw = () => {
  if (!ALL.cur) return;
  let el = document.getElementById("obAll");
  if (!el && location.hash.startsWith(`#org/${ALL.cur.orgId}/setup`)) {
    const first = app().querySelector(".ob-steps");
    if (first) { el = document.createElement("div"); el.className = "oi-card"; el.id = "obAll"; (first.nextElementSibling || first).insertAdjacentElement("afterend", el); }
  }
  if (el) el.innerHTML = allInner();
};
// a document linked on the organisation's website, fetched for this browser (POST /website-document) and read like an
// upload; null when the organisation on screen is no longer the one it is for
async function siteDocJob(orgId, run, url, opts = {}) {
  const r = await fetch(`/api/orgs/${orgId}/website-document`, { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json", "x-requested-with": "eligiblecalls", "x-ec-client": CLIENT_VERSION }, body: JSON.stringify({ run, url }) });
  if (!r.ok) { let j = null; try { j = await r.json(); } catch {} throw Object.assign(new Error((j && j.error) || "document_unavailable"), { status: r.status }); }
  const name = decodeURIComponent(r.headers.get("x-ec-doc-name") || "document.pdf"), blob = await r.blob();
  if (!ST.org || ST.org.id !== orgId) return null;
  return await runDocJob(new File([blob], name, { type: blob.type }), opts);
}
// Quick setup v3 (December 2026): the reading fits the organisation's setup allowance (10 AI requests a day by default)
// and never spends the member's daily actions: the website (at most 3 requests), each uploaded document in one language
// and at most 3 parts, then the 2 most useful documents the website links to, at most 2 parts each. Before each document
// the allowance left is read again; a document that does not fit waits for tomorrow and is shown so.
const SETUP_PARTS = { upload: 3, site: 2 }, SETUP_SITE_DOCS = 2;
const setupLeft = () => (ST.org && ST.org.onboarding && ST.org.onboarding.active ? Math.max(0, +ST.org.onboarding.left || 0) : null);
async function runAll(orgId, a) {
  const A = ALL.cur = { orgId, items: [], done: false };
  const item = (label) => { const x = { label, state: "wait", note: "" }; A.items.push(x); return x; };
  const sameOrg = () => !!ST.org && ST.org.id === orgId;
  const web = a.url ? item(OT("allWebsiteBusy")) : null;
  const files = a.files.map((f) => ({ f, it: item(OT("allFile", f.name)) }));
  allDraw();
  let run = null;
  if (web) {
    web.state = "busy"; allDraw();
    try {
      run = await api("POST", `/orgs/${orgId}/research`, { url: a.url, setup: true });
      web.state = "ok"; web.label = OT("allWebsite", run.pages.length) + (run.notRead && run.notRead.length ? OT("allWebsiteLeft", run.notRead.length) : "");
    } catch (e) { if (e && e.message === "setup_allowance_used") { web.state = "later"; } else { web.state = "failed"; web.note = obErr(e); } }
    allDraw();
  }
  const fresh = async () => { if (sameOrg()) { try { await loadOrg(orgId, true); } catch { /* the last known allowance is used */ } } return setupLeft(); };
  const job = async (it, cap, start) => {
    if (!sameOrg()) { it.state = "failed"; it.note = OT("allLeftOrg"); allDraw(); return; }
    while (docJobBusy()) await sleep(1000);
    const left = await fresh();
    if (left === 0) { it.state = "later"; allDraw(); return; }
    const parts = left === null ? cap : Math.min(cap, left);
    it.state = "busy"; allDraw();
    try {
      const j = await start({ setup: true, oneLanguage: true, maxParts: parts });
      if (j && j.done) { it.state = "ok"; it.note = (j.lang ? OT("allOneLang", j.lang) : "") + (j.partsAll > (j.partsRead || 0) ? OT("allPartial", j.partsRead || 0, j.partsAll) : ""); }
      else if (j && j.later) it.state = "later";
      else { it.state = "failed"; it.note = j ? j.text || OT("docFail") : OT("allLeftOrg"); }
    } catch (e) { if (e && e.message === "setup_allowance_used") it.state = "later"; else { it.state = "failed"; it.note = obErr(e); } }
    allDraw();
  };
  for (const { f, it } of files) await job(it, SETUP_PARTS.upload, (o) => runDocJob({ name: f.name, text: f.text }, o));
  if (run && Array.isArray(run.documents)) {
    const statuteGiven = a.files.some((f) => /statut|statute|satzung|articles of association|statuten/i.test(f.name + " " + f.text.slice(0, 600)));
    const pick = [], kinds = new Set();
    for (const d of run.documents) {
      const r = +d.r || 0;
      if (r < 3 || kinds.has(r) || (r === 6 && statuteGiven) || /\/$/.test(new URL(d.u).pathname)) continue;   // a folder page is never a document
      kinds.add(r); pick.push(d);
      if (pick.length >= SETUP_SITE_DOCS) break;
    }
    const items = pick.map((d) => ({ d, it: item(OT("allSiteDoc", d.t || d.u)) }));
    allDraw();
    for (const { d, it } of items) await job(it, SETUP_PARTS.site, (o) => siteDocJob(orgId, run.id, d.u, o));
  }
  A.done = true; allDraw();
  if (sameOrg() && stillOpen(orgId)) { await loadOrg(orgId, true); if (!A.items.some((x) => x.state === "failed") && location.hash.startsWith(`#org/${orgId}/setup`)) go(`org/${orgId}/setup/review`); else refresh(); }
}
afterRender.setup = (arg) => {
  const org = ST.org, here = () => stillOpen(org.id);
  if (ST.autoAll && ST.autoAll.orgId === org.id && arg === "research") { const a = ST.autoAll; ST.autoAll = null; runAll(org.id, a); }
  // a reading in progress: its card on every drawing of the page (a page drawn again meanwhile has it too)
  else if (ALL.cur && ALL.cur.orgId === org.id) allDraw();
  // website reading (POST /research): a reading proposes values; nothing is applied
  const web = document.getElementById("obWeb");
  const read = async () => {
    const m = document.getElementById("obWebMsg"), url = document.getElementById("obUrl").value.trim();
    if (!url) return;
    opState(m, "researching", url);
    try {
      // a website the member typed here is the member's own value (profile save, member_declared)
      if (webHost(url) && webHost(url) !== webHost(ST.org.profile.website || "") && trustOfRecord((ST.org.profile._meta || {}).website) !== "legacy_unverified") {
        await api("PUT", `/orgs/${org.id}/profile`, { profile: { website: url }, baseVersion: ST.org.version });
      }
      const r = await api("POST", `/orgs/${org.id}/research`, { url, setup: true });
      if (!here()) return;
      opState(m, "completed", OT("readDone", r.pages.length));
      await loadOrg(org.id, true); if (!here()) return;
      refresh();
    } catch (e) { if (here()) { opState(m, "failed", obErr(e)); try { sessionStorage.setItem("konkursi.autoread." + org.id, "failed"); } catch {} } }
  };
  if (web) {
    web.addEventListener("submit", (ev) => { ev.preventDefault(); read(); });
    const sug = document.querySelector("[data-usesite]"); if (sug) sug.addEventListener("click", () => { document.getElementById("obUrl").value = sug.dataset.usesite; });
    // first visit after setting a website: read it automatically, once per browser session
    let auto = null; try { auto = sessionStorage.getItem("konkursi.autoread." + org.id); } catch {}
    if (arg === "research" && !auto && org.profile.website && !document.querySelector("[data-read]")) { try { sessionStorage.setItem("konkursi.autoread." + org.id, "started"); } catch {} read(); }
  }
  // a document linked on the website: fetched for this browser (POST /website-document), then read like an upload
  // The button is free again when the reading ends, whatever its outcome: after a failure the reason is shown and the
  // button reads "Try again" (the same document is fetched and read again; nothing of the failed reading was stored).
  document.querySelectorAll("[data-sitedoc]").forEach((b) => b.addEventListener("click", async () => {
    const msg = b.parentElement.querySelector("[data-dmsg]");
    const end = (text, label, failed) => { b.disabled = false; b.textContent = label; msg.textContent = " " + text; msg.classList.toggle("err", !!failed); };
    if (docJobBusy()) { msg.textContent = " " + T("jobBusy"); return; }
    b.disabled = true; msg.classList.remove("err"); msg.textContent = " " + OT("docReading");
    let job = null;
    try { job = await siteDocJob(org.id, b.dataset.run, b.dataset.sitedoc, { setup: true, oneLanguage: true, maxParts: SETUP_PARTS.upload }); }
    catch (e) { end(OT("docFailed", obErr(e)), OT("docRetry"), true); return; }
    if (job && job.done) end(OT("docDone"), OT("readDocAgain"), false);
    else end(OT("docFailed", (job && job.text) || OT("docFail")), OT("docRetry"), true);
  }));
  // upload (the existing document reading)
  const file = document.getElementById("oiFile");
  if (file) file.addEventListener("change", () => {
    const f = file.files[0]; file.value = ""; if (!f) return;
    if (docJobBusy()) { opState(document.getElementById("oiProg"), "failed", T("jobBusy")); return; }
    runDocJob(f);
  });
  jobDraw();
  // another name of the organisation, from a source's identity box: saved as the member's own value (Other names), then
  // a website is read again (the stored answer of the same pages: no AI action) so its values are checked with the name
  document.querySelectorAll("[data-addname]").forEach((b) => b.addEventListener("click", async () => {
    const box = b.closest("[data-decide], [data-group]"), msg = box.querySelector("[data-dmsg]");
    box.querySelectorAll("button").forEach((x) => { x.disabled = true; });
    try {
      const cur = splitNames(ST.org.profile.otherNames || "");
      await api("PUT", `/orgs/${org.id}/profile`, { profile: { otherNames: [...cur, b.dataset.addname].join("; ") }, baseVersion: ST.org.version });
      await loadOrg(org.id, true); if (!here()) return;
      msg.textContent = OT(b.dataset.kind === "web" && b.dataset.url ? "nameAdded" : "nameAddedDoc");
      if (b.dataset.kind === "web" && b.dataset.url) { await api("POST", `/orgs/${org.id}/research`, { url: b.dataset.url, setup: true }); await loadOrg(org.id, true); }
      if (here()) refresh();
    } catch (e) { box.querySelectorAll("button").forEach((x) => { x.disabled = false; }); msg.textContent = obErr(e); }
  }));
  // Quick setup v3: one answer for the sources that name the organisation as the profile does; it is sent as one
  // decision per source (the server records each), in order. A failure stops there and shows the reason; the sources
  // decided before it stay decided.
  document.querySelectorAll("[data-obgroup]").forEach((b) => b.addEventListener("click", async () => {
    const box = b.closest("[data-group]"), msg = box.querySelector("[data-dmsg]"), ids = JSON.parse(box.dataset.group || "[]");
    box.querySelectorAll("button").forEach((x) => { x.disabled = true; });
    try {
      for (const id of ids) await api("POST", `/orgs/${org.id}/extractions/${id}/identity`, { decision: "same" });
      msg.textContent = OT("groupDone"); await loadOrg(org.id, true); if (here()) refresh();
    } catch (e) { box.querySelectorAll("button").forEach((x) => { x.disabled = false; }); msg.textContent = obErr(e); await loadOrg(org.id, true).catch(() => {}); }
  }));
  document.querySelectorAll("[data-obeach]").forEach((b) => b.addEventListener("click", () => {
    const box = b.closest("[data-group]"); box.querySelector("[data-eachlist]").hidden = false; b.hidden = true;
  }));
  // source decisions, one source per action
  document.querySelectorAll("[data-obdec]").forEach((b) => b.addEventListener("click", async () => {
    const box = b.closest("[data-decide]"), msg = box.querySelector("[data-dmsg]");
    box.querySelectorAll("button").forEach((x) => { x.disabled = true; });
    try { await api("POST", `/orgs/${org.id}/extractions/${b.dataset.run}/identity`, { decision: b.dataset.obdec }); await loadOrg(org.id, true); if (here()) refresh(); }
    catch (e) { box.querySelectorAll("button").forEach((x) => { x.disabled = false; }); msg.textContent = obErr(e); }
  }));
  const item = (el) => { const box = el.closest("[data-item]"); return { box, fid: box.dataset.item, msg: box.querySelector("[data-imsg]"), it: ST.setup.model.items[box.dataset.item] }; };
  const after = async (x, text) => { x.msg.textContent = text; await loadOrg(org.id, true); ST.resultsKey = null; if (here()) refresh(); };
  // Confirm: ONE claim (POST /claims/confirm). A different value already in the profile is replaced only when the member
  // pressed the button that says so (replace: true), as on the Documents page.
  document.querySelectorAll("[data-obconfirm]").forEach((b) => b.addEventListener("click", async () => {
    const x = item(b), o = x.it.options.find((y) => y.hash === b.dataset.hash), c = o && o.confirmClaim;
    if (!c) return;
    b.disabled = true;
    try {
      await api("POST", `/orgs/${org.id}/claims/confirm`, { origin: c.origin === "assistant" ? "assistant" : "run", originId: c.originId, field: x.fid, valueHash: c.hash, baseVersion: ST.org.version, ...(b.dataset.replace === "1" ? { replace: true } : {}) });
      await after(x, OT("confirmed"));
    } catch (e) {
      b.disabled = false;
      if (e.message === "replace_required") { b.dataset.replace = "1"; b.textContent = OT("replace"); x.msg.textContent = OT("errs.replace_required"); }
      else { x.msg.textContent = obErr(e); if (e.message === "version_conflict") { await loadOrg(org.id, true); if (here()) refresh(); } }
    }
  }));
  // an older value, confirmed on its own (POST /profile/legacy-confirm)
  document.querySelectorAll("[data-oblegacy]").forEach((b) => b.addEventListener("click", async () => {
    const x = item(b); b.disabled = true;
    try { await api("POST", `/orgs/${org.id}/profile/legacy-confirm`, { field: x.fid, valueHash: await valueHash(FIELD[x.fid], ST.org.profile[x.fid]), baseVersion: ST.org.version }); await after(x, OT("confirmed")); }
    catch (e) { b.disabled = false; x.msg.textContent = obErr(e); if (e.message === "version_conflict") { await loadOrg(org.id, true); if (here()) refresh(); } }
  }));
  // Edit: the member's own value, saved through the profile save (member_declared). An older (legacy) value is replaced
  // only with the replace list, as the profile form does.
  document.querySelectorAll("[data-obedit]").forEach((b) => b.addEventListener("click", () => {
    const x = item(b), f = FIELD[x.fid], ed = x.box.querySelector(".ob-edit");
    const start = x.it.options.find((o) => !o.sameAsCurrent) || null;
    ed.hidden = false;
    ed.innerHTML = `<div class="fld${["long", "multi", "countries"].includes(f.kind) ? " wide" : ""}">${input(f, start ? start.value : x.it.current ? x.it.current.value : null)}</div><div class="oi-row"><button type="button" class="btn" data-obsave>${esc(OT("save"))}</button><button type="button" class="btn ghost" data-obcancel>${esc(OT("cancel"))}</button></div>`;
    ed.querySelector("[data-obcancel]").addEventListener("click", () => { ed.hidden = true; ed.innerHTML = ""; });
    ed.querySelector("[data-obsave]").addEventListener("click", async (ev) => {
      const v = readField(f); ev.target.disabled = true;
      const legacy = trustOfRecord((ST.org.profile._meta || {})[x.fid]) === "legacy_unverified" && ST.org.profile[x.fid] !== undefined;
      // A value left exactly as a source states it is that source's value: it is confirmed as that one claim
      // (member_confirmed, the source kept), not saved as typed by the member.
      const same = v !== null && x.it.options.find((o) => o.confirmClaim && obSame(o.value, v));
      try {
        if (same) {
          const c = same.confirmClaim, has = !!(x.it.current && x.it.current.value !== undefined);
          await api("POST", `/orgs/${org.id}/claims/confirm`, { origin: c.origin === "assistant" ? "assistant" : "run", originId: c.originId, field: x.fid, valueHash: c.hash, baseVersion: ST.org.version, ...(has ? { replace: true } : {}) });
          await after(x, OT("confirmed")); return;
        }
        await api("PUT", `/orgs/${org.id}/profile`, v === null ? { clear: [x.fid], baseVersion: ST.org.version, ...(legacy ? { replace: [x.fid] } : {}) } : { profile: { [x.fid]: v }, baseVersion: ST.org.version, ...(legacy ? { replace: [x.fid] } : {}) });
        const s = skippedOf(org.id); s.delete(x.fid); setSkipped(org.id, s);
        await after(x, OT("saved"));
      } catch (e) {
        ev.target.disabled = false; x.msg.textContent = obErr(e);
        // the profile changed meanwhile: the list is drawn again from the current profile; the member saves again
        if (e.message === "version_conflict") { await loadOrg(org.id, true); if (here()) refresh(); }
      }
    });
  }));
  document.querySelectorAll("[data-obskip],[data-obunskip]").forEach((b) => b.addEventListener("click", () => {
    const x = item(b), s = skippedOf(org.id);
    if (b.dataset.obskip) s.add(x.fid); else s.delete(x.fid);
    setSkipped(org.id, s); refresh();
  }));
  // the guided interview: answers are the member's own values (one profile save with the answered fields only)
  const form = document.getElementById("obInterview");
  if (form && !ST.quiet) focusField(form.querySelector("[data-q]"));
  if (form) form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const msg = document.getElementById("obIMsg"), out = {};
    for (const q of interviewPlan(ST.setup.model)) { const v = readField(FIELD[q.field]); if (v !== null && v !== undefined && !(Array.isArray(v) && !v.length)) out[q.field] = v; }
    if (!Object.keys(out).length) { go(`org/${org.id}/setup/review`); return; }
    const btn = form.querySelector('[type="submit"]'); btn.disabled = true;
    try { await api("PUT", `/orgs/${org.id}/profile`, { profile: out, baseVersion: ST.org.version }); msg.textContent = OT("answersSaved", Object.keys(out).length); await loadOrg(org.id, true); ST.resultsKey = null; if (here()) go(`org/${org.id}/setup/review`); }
    catch (e) { btn.disabled = false; msg.textContent = obErr(e); }
  });
};

/* ---------- matching ---------- */
// Per grant when the source states it; otherwise the topic budget, labelled as such.
function fundingText(c) {
  const f = c.funding || {}, cur = f.currency || "EUR";
  if (f.maxPerGrant) return (f.minPerGrant && f.minPerGrant !== f.maxPerGrant ? EC.money(f.minPerGrant, cur) + " – " : "") + EC.money(f.maxPerGrant, cur) + " " + T("perGrant");
  if (f.approxPerGrant) return "≈ " + EC.money(f.approxPerGrant, cur) + " " + T("perGrant");
  if (f.topicBudget) return EC.money(f.topicBudget, cur) + " " + T("topicBudget");
  return "";
}
function matchCard(r) {
  const c = r.call, id = ST.org.id, dl = EC.nextDl(c), fund = fundingText(c);
  const probs = r.checks.filter((x) => x.result !== "pass").slice(0, 3), n = mandatorySummary(r.checks);
  const href = `#org/${id}/match/${encodeURIComponent(c.key)}`;
  return `<article class="oi-card match-card">
    <div class="sc${r.status === "ineligible" ? " sc-off" : ""}"><span class="sc-k">${esc(T("compatK"))}</span>${scoreNum(r.score, r.status)}${scoreMeter(r.score, r.status)}<span class="fine">${esc(bandText(r.band, r.status))}</span></div>
    <div class="mc-main">
      <div class="mc-meta">${statusBadge(r.status, r.checks)}<span class="mc-req">${esc(T("mreq", n.pass, n.verify, n.fail))}</span>${roleLine(r.role)}</div>
      <h3><a href="${href}">${trs(c.title)}</a></h3>
      <div class="mc-sub"><span>${esc((EC.P[c.programme] || {}).short || c.programmeName || c.programme)}</span>${dl ? `<span>${esc(T("deadline"))}: <b>${esc(EC.fmtDate(dl))}</b> · <span data-dl="${esc(dl)}">${esc(EC.leftText(dl))}</span></span>` : ""}${fund ? `<span>${esc(fund)}</span>` : ""}</div>
      <div class="cols">${r.strengths.length ? `<div><h4>${esc(T("strengths"))}</h4><ul>${r.strengths.slice(0, 2).map((s) => `<li>${esc(codeText(s))}</li>`).join("")}</ul></div>` : ""}
        ${probs.length ? `<div><h4>${esc(T("problems"))}</h4><ul>${probs.map((x) => `<li><span class="res ${x.result}">${esc(T("resL." + x.result))}</span> ${esc(codeText(x).slice(0, 220))}</li>`).join("")}</ul></div>` : ""}
        ${r.missing.length ? `<div><h4>${esc(T("missing"))}</h4><p class="fine">${esc(listOf(r.missing.slice(0, 5), fieldName))}</p></div>` : ""}
        <div><h4>${esc(T("next"))}</h4><p class="fine">${esc(codeText(r.next[0]))}</p></div></div>
      <div class="oi-row"><a class="btn quiet" href="${href}">${esc(T("report"))}</a>${c.url ? `<a class="btn ext" href="${esc(c.url)}" target="_blank" rel="noopener">${esc(T("official"))} <span class="arr">↗</span></a>` : ""}</div>
    </div></article>`;
}
function filtered() {
  const F = ST.filters, now = Date.now();
  let list = results().filter((r) => (!F.status || r.status === F.status) && (!F.prog || r.call.programme === F.prog) && (!F.high || isHigh(r)));
  if (F.dl) list = list.filter((r) => { const d = EC.nextDl(r.call); return d && Date.parse(d.slice(0, 10)) - now <= +F.dl * 864e5; });
  if (F.sort === "deadline") list = [...list].sort((a, b) => (EC.nextDl(a.call) || "9").localeCompare(EC.nextDl(b.call) || "9"));
  return list;
}
function matchingHTML() {
  const F = ST.filters, all = results(), list = filtered();
  const progs = [...new Set(all.map((r) => r.call.programme))].sort();
  const sel = (id, opts, v, label) => `<div class="fld"><label for="${id}" class="sr-only">${esc(label)}</label><select id="${id}">${opts.map(([val, lb]) => `<option value="${val}"${String(v) === String(val) ? " selected" : ""}>${esc(lb)}</option>`).join("")}</select></div>`;
  const active = F.status || F.prog || F.dl || F.high || F.sort !== "score";
  return `<header class="m-head"><h1>${esc(T("matchTitle"))}</h1><p class="lede">${esc(T("matchLede", all.length, EC.fmtDate(EC.META.generated)))}</p>${untrustedHTML()}</header>
    <div class="m-explain">
      <section class="m-ex"><h2><span class="m-ex-ic" aria-hidden="true">✓</span>${esc(T("mxStatusT"))}</h2><p>${esc(T("mxStatus"))}</p></section>
      <section class="m-ex"><h2><span class="m-ex-ic" aria-hidden="true">%</span>${esc(T("mxScoreT"))}</h2><p>${esc(T("mxScore"))}</p>
        <div class="tier-legend" role="list" aria-label="${esc(T("scoreLegend"))}">${["high", "medium", "low"].map((k) => `<span role="listitem" class="sc-chip t-${k}"><b>${esc(T("legendL." + k))}</b>&nbsp;${esc(T("tierL." + k))}</span>`).join("")}</div></section>
    </div>
    <p class="note m-note"><span aria-hidden="true">i</span><span>${esc(T("notice"))}</span></p>
    <section class="oi-card m-tools" aria-label="${esc(T("filtersT"))}">
      <div class="oi-filters">${sel("ofStatus", [["", T("fStatus")], ...Object.keys(STATUS_ORDER).map((s) => [s, T("statusL." + s)])], F.status, T("fStatus"))}
        ${sel("ofProg", [["", T("fProg")], ...progs.map((p) => [p, (EC.P[p] || {}).short || p])], F.prog, T("fProg"))}
        ${sel("ofDl", [["", T("fDl")], ["30", T("dl30")], ["60", T("dl60")], ["120", T("dl120")]], F.dl, T("fDl"))}
        ${sel("ofSort", [["score", T("sortScore")], ["deadline", T("sortDl")]], F.sort, T("sortScore"))}
        <label class="tog"><input type="checkbox" id="ofHigh"${F.high ? " checked" : ""}> <span>${esc(T("onlyHigh"))}</span></label></div>
      <div class="m-count"><p class="fine" role="status">${esc(T("showing", Math.min(F.shown, list.length), list.length))}</p>${active ? `<button type="button" class="linkbtn" id="ofReset">${esc(T("resetF"))}</button>` : ""}</div>
    </section>
    <div class="match-list">${list.slice(0, F.shown).map(matchCard).join("")}</div>
    ${list.length > F.shown ? `<div><button class="btn ghost" id="ofMore">${esc(T("more"))}</button></div>` : ""}`;
}
// Filters re-render the list and keep it in view.
function bindMatching() {
  const F = ST.filters, re = () => { F.shown = 30; refresh(); };
  const on = (id, k, f = (e) => e.value) => { const el = document.getElementById(id); if (el) el.addEventListener("change", () => { F[k] = f(el); re(); }); };
  on("ofStatus", "status"); on("ofProg", "prog"); on("ofDl", "dl"); on("ofSort", "sort"); on("ofHigh", "high", (e) => e.checked);
  const rs = document.getElementById("ofReset"); if (rs) rs.addEventListener("click", () => { Object.assign(F, { status: "", prog: "", dl: "", high: false, sort: "score" }); re(); });
  const m = document.getElementById("ofMore"); if (m) m.addEventListener("click", () => { F.shown += 30; refresh(); });
  if (ST.keepList) { ST.keepList = false; const l = document.getElementById("oiMatches"); if (l) l.scrollIntoView({ block: "start" }); }
}

// One call's assessment as plain data: what a saved report keeps (codes and parameters, not rendered text,
// so a saved report reads in either language).
function snapshot(c, r) {
  const it = (x) => ({ code: x.code, params: x.params || {}, ...(x.result ? { result: x.result } : {}), ...(x.source ? { source: x.source } : {}) });
  return {
    call: { key: c.key, id: c.id, title: c.title, programme: c.programme, programmeName: (EC.P[c.programme] || {}).name || c.programmeName || "", url: c.url || "", deadline: EC.nextDl(c) || "", funding: fundingText(c) || "" },
    assessment: { score: r.score, band: r.band, status: r.status, capApplied: !!r.capApplied, ...(r.geoCap ? { geoCap: true, geoRegion: ((r.checks || []).find((y) => y.id === "geo") || { params: {} }).params.region } : {}), ...(r.role ? { role: r.role } : {}), checks: r.checks.map(it), strengths: r.strengths.map(it), gaps: r.gaps.map(it), next: r.next.map(it), missing: r.missing,
      dims: Object.fromEntries(Object.entries(r.dims).map(([k, v]) => [k, v.s])), weights: r.weights },
    dataGenerated: EC.META.generated,
  };
}
// Coordinator and partner role (rules.js roleOf); saved reports from before it have none.
const ROLE_RES = { yes: "pass", no: "fail", check: "unknown", na: "unknown" };
const roleLine = (ro) => (ro ? `<span class="mc-role">${esc(T("roleC"))}: <b>${esc(T("roleV." + ro.coordinator))}</b> · ${esc(T("roleP"))}: <b>${esc(T("roleV." + ro.partner))}</b></span>` : "");
const roleBlock = (ro) => (ro ? `<div class="rep-role"><h3>${esc(T("roleT"))}</h3><p><span class="res ${ROLE_RES[ro.coordinator]}">${esc(T("roleC"))}: ${esc(T("roleV." + ro.coordinator))}</span> <span class="res ${ROLE_RES[ro.partner]}">${esc(T("roleP"))}: ${esc(T("roleV." + ro.partner))}</span></p><p class="fine">${esc(codeText({ code: ro.code, params: {} }))}</p></div>` : "");
// Sections A-F of an eligibility report, from live or saved assessment data.
function reportSections(a, id) {
  const srcLabel = (s) => (s ? T("srcL." + s) : "");
  const n = mandatorySummary(a.checks);
  return `<section class="oi-card"><h2>${esc(T("repA"))}</h2>
      <div class="rep-dims"><div class="rep-dim"><h3>${esc(T("mandT"))}</h3><div class="oi-row">${statusBadge(a.status, a.checks)}</div><p class="fine">${esc(T("mreq", n.pass, n.verify, n.fail))}</p><p>${esc(T("explain." + a.status))}</p>${roleBlock(a.role)}</div>
        <div class="rep-dim"><h3>${esc(T("stratT"))}</h3><div class="oi-row"><span class="score">${scoreNum(a.score, a.status)} ${esc(bandText(a.band, a.status))}</span></div>${scoreMeter(a.score, a.status)}<p class="fine">${esc(T("stratWhat"))}</p>${a.status === "ineligible" ? `<p class="note warn">${esc(T("offNote"))}</p>` : ""}${a.capApplied ? `<p class="fine">${esc(T("capNote"))}</p>` : ""}${a.geoCap ? `<p class="fine">${esc(T("geoCapNote", regionName(a.geoRegion, L())))}</p>` : ""}</div></div>
      <p class="note">${esc(T("notice"))}</p></section>
    <section class="oi-card"><h2>${esc(T("repB"))}</h2><div class="tw"><table class="oi-t"><thead><tr><th>${esc(T("requirement"))}</th><th>${esc(T("result"))}</th><th>${esc(T("basis"))}</th></tr></thead><tbody>
      ${a.checks.map((x) => `<tr><td>${esc(codeText(x))}${x.params.quote ? `<p class="quote">${esc(x.params.quote)}</p>` : ""}${/^https:\/\//i.test(x.params.url || "") ? `<a class="fine" href="${esc(x.params.url)}" target="_blank" rel="noopener">${esc(x.params.title || "Programme Guide")} ↗</a>` : ""}</td><td><span class="res ${x.result}">${esc(x.code === "partnership.unspecified" ? T("notStated") : T("resL." + x.result))}</span></td><td class="fine">${esc(srcLabel(x.source))}</td></tr>`).join("")}
    </tbody></table></div>
    <h3>${esc(T("repB2"))}</h3><div class="dims">${Object.keys(DEFAULT_WEIGHTS).filter((k) => a.dims[k] !== undefined).map((k) => `<div class="dim"><span>${esc(T("dims." + k))}</span><span class="fine num">${esc(T("weight"))} ${a.weights[k]}%</span>${scoreMeter(Math.round(100 * a.dims[k]))}</div>`).join("")}</div></section>
    <section class="oi-card"><h2>${esc(T("repC"))}</h2>${a.strengths.length ? `<ul>${a.strengths.map((x) => `<li>${esc(codeText(x))}</li>`).join("")}</ul>` : `<p class="fine">${esc(T("none"))}</p>`}</section>
    <section class="oi-card"><h2>${esc(T("repD"))}</h2>${a.gaps.length ? `<ul>${a.gaps.map((x) => `<li><span class="res ${x.result}">${esc(T("resL." + x.result))}</span> ${esc(codeText(x))}</li>`).join("")}</ul>` : `<p class="fine">${esc(T("none"))}</p>`}</section>
    <section class="oi-card"><h2>${esc(T("repE"))}</h2>${a.missing.length ? `<p>${fieldLinks(a.missing, id)}</p><p><a href="#org/${id}/profile">${esc(T("fillProfile"))} →</a></p>` : `<p class="fine">${esc(T("missingCall"))}</p>`}</section>
    <section class="oi-card"><h2>${esc(T("repF"))}</h2><ol>${a.next.map((x) => `<li>${esc(codeText(x))}</li>`).join("")}</ol></section>`;
}
const callMeta = (c) => `<div class="oi-row"><span>${esc((EC.P[c.programme] || {}).name || c.programmeName || "")}</span>${c.deadline ? `<span>${esc(T("deadline"))}: <b>${esc(EC.fmtDate(c.deadline))}</b></span>` : ""}${c.funding ? `<span>${esc(T("funding"))}: ${esc(c.funding)}</span>` : ""}${c.url ? `<a href="${esc(c.url)}" target="_blank" rel="noopener">${esc(T("official"))} ↗</a>` : ""}${EC.BYKEY[c.key] ? ` · <a href="#c-${encodeURIComponent(c.key)}">Eligible Calls</a>` : ""}</div>`;
async function secReport(key) {
  const c = EC.BYKEY[decodeURIComponent(key)];
  if (!c) return `<p class="note err">${esc(T("errors.not_found"))}</p>`;
  const r = assess(matchProfile(), c, assessOpts());
  await loadForms(); await loadFormsIdx();
  const snap = snapshot(c, r), id = ST.org.id;
  ST.lastSnap = snap;
  return `<a class="back" href="#org/${id}/matching">← ${esc(T("matchTitle"))}</a>
    <h1>${trs(c.title)}</h1>${callMeta(snap.call)}
    ${canEdit() && r.status !== "ineligible" ? `<div class="oi-row gen-idea"><a class="btn cta" href="#org/${id}/ideas/gen/${encodeURIComponent(c.id)}">${esc(T("genIdea"))}</a><span class="fine">${esc(T("genIdeaNote"))}</span></div>` : ""}
    ${reportSections(snap.assessment, id)}
    ${officialHTML(c)}
    <section class="oi-card"><h2>${esc(T("repEval"))}</h2>${critHTML((await loadCriteria()).calls[c.id], c)}</section>
    ${canEdit() ? `<section class="oi-card rep-save"><h2>${esc(T("repSaveTitle"))}</h2><p class="fine">${esc(T("repSaveLede"))}</p>
      <div class="oi-row"><div class="fld grow"><label for="rsNote">${esc(T("repNote"))}</label><input type="text" id="rsNote" maxlength="1000" placeholder="${esc(T("repNotePh"))}"></div><button type="button" class="btn" id="rsSave">${esc(T("repSave"))}</button></div>
      <div role="status" id="rsMsg"></div></section>` : ""}
    <p class="fine">${esc(T("assessedAt", fmtTime(Date.now()), ST.org.version, EC.fmtDate(EC.META.generated)))}</p>`;
}
// The official pages and documents behind a call's report: its page, the text the conditions come from, the
// description of the award criteria and the application form, each once.
function sourcesHTML(c, e) {
  const forms = ST.forms && ST.forms.forms, names = (ST.forms && ST.forms.calls && ST.forms.calls[c.id] && ST.forms.calls[c.id].forms) || [];
  const crit = ST.crit && ST.crit.calls && ST.crit.calls[c.id];
  const rows = [["srcCall", c.url], ["srcRule", c.countrySource && c.countrySource.url], ["srcElig", e && e.docUrl], ["srcCrit", crit && crit.url], ...names.map((n) => ["srcForm", forms && forms[n] && forms[n].url, n])];
  const seen = new Set(), list = rows.filter(([, u]) => /^https?:\/\//.test(u || "") && !seen.has(u) && seen.add(u));
  return list.length ? `<h3>${esc(T("srcT"))}</h3><ul class="off-src">${list.map(([k, u, n]) => `<li><a href="${esc(u)}" target="_blank" rel="noopener">${esc(T(k))}${n ? " (" + esc(n) + ")" : ""} ↗</a></li>`).join("")}</ul>` : "";
}
// Where a call's mandatory conditions come from, and the AI check of the profile against that official text.
function officialHTML(c) {
  const e = ST.elig && ST.elig.calls ? ST.elig.calls[c.id] : null;
  const ok = e && e.status === "verified";
  const row = (k, v) => (v ? `<tr><th>${esc(T(k))}</th><td>${v}</td></tr>` : "");
  const src = ok ? `<table class="oi-t off-t"><tbody>${row("offPub", esc(e.publisher || ""))}${row("offDoc", `<a href="${esc(e.docUrl || c.url)}" target="_blank" rel="noopener">${esc(e.title || T("official"))}${e.heading ? " · " + esc(e.heading) : ""} ↗</a>`)}${row("offPublished", e.published ? esc(EC.fmtDate(e.published)) : "")}${row("offVerified", e.verified ? esc(EC.fmtDate(e.verified)) : "")}</tbody></table>`
    : `<p class="note warn">${esc(codeText({ code: "off.unverified", params: { status: (e && e.status) || "not_researched" } }))}</p>`;
  const chk = (ST.off || []).find((x) => x.callId === c.id);
  const state = chk ? checkState(chk, ST.org.profile, ST.org.version) : null, stale = !!chk && state !== "current";
  // The organisation's own country condition as the matching counts it (rules.js reconcileAiCountry): where the official
  // list of participating countries says the country is eligible, it replaces the AI's reading of it.
  const cc = (ST.org.profile || {}).country;
  const fix = chk ? reconcileAiCountry(chk.conditions, listEntry(c, cc, e), cc) : { conditions: [], corrected: 0 };
  const why = (x) => (x.basis ? `<div class="fine">${esc(T("aiFix", x.basis, ccName(cc), dataText(x.listReason), isEU(cc)))}</div>${x.reason ? `<div class="fine">${esc(T("aiWas", x.reason))}</div>` : ""}`
    : x.reason ? `<div class="fine">${esc(x.reason)}</div>` : "") + (x.appliesTo === "coordinator" && x.result === "fail" ? `<div class="fine">${esc(T("aiCoordOnly"))}</div>` : "");
  const res = chk ? `<ul class="off-list">${fix.conditions.map((x) => `<li><span class="res ${x.result}">${esc(T("resL." + x.result))}</span> <b>${esc(x.condition)}</b> <span class="fine">(${esc(T("aiApplies." + x.appliesTo))})</span>${why(x)}<p class="quote">${esc(x.quote)}</p></li>`).join("")}</ul>
      ${fix.corrected ? `<p class="fine">${esc(T("aiFixSummary"))}</p>` : chk.summary ? `<p>${esc(chk.summary)}</p>` : ""}<p class="fine">${esc(T("aiMade", fmtTime(chk.at)))} · ${chk.source.url ? `<a href="${esc(chk.source.url)}" target="_blank" rel="noopener">${esc(chk.source.title || T("official"))} ↗</a>` : esc(chk.source.title || "")}${stale ? "" : " · " + esc(T("aiCounts"))}</p>${stale ? `<p class="note warn">${esc(state === "version" ? T("aiStale", chk.profileVersion) : T("aiStalePolicy"))}</p>` : ""}` : "";
  const can = e && e.hasText;
  return `<section class="oi-card off"><h2>${esc(T("offT"))}</h2><p class="fine">${esc(T("offLede"))}</p>${src}${sourcesHTML(c, e)}
    <h3>${esc(T("aiT"))}</h3><p class="fine">${esc(T("aiLede"))}</p>${res}
    ${can ? (canEdit() ? `<div class="oi-row"><button type="button" class="btn cta" id="offRun" data-call="${esc(c.id)}"${!chk ? ` data-auto="${esc(c.id + ":" + ST.org.version)}" hidden` : ""}>${esc(T(chk ? "aiRerun" : "aiRun"))}</button></div><div class="op" id="offMsg" role="status" aria-live="polite"></div>` : "") : `<p class="fine">${esc(T("aiNoText"))}</p>`}</section>`;
}
afterRender.match = () => {
  const run = document.getElementById("offRun");
  const check = async () => {
    const m = document.getElementById("offMsg"), id = ST.org.id, route = location.hash;
    run.disabled = true; opState(m, "checking");
    try {
      await api("POST", `/orgs/${id}/official-checks`, { callId: run.dataset.call, lang: L() });
      await loadOfficial(id); ST.resultsKey = null;
      if (location.hash === route) refresh();
    } catch (e) { opState(m, "failed", errText(e)); run.hidden = false; run.disabled = false; }
  };
  if (run) run.addEventListener("click", check);
  // No check yet for this call and profile version: it starts on its own when an editor opens the report. Tried once
  // per call and version in this session, so a failure (limit, budget, model) is shown with the button, not repeated.
  const auto = run && run.dataset.auto;
  if (auto && !(ST.offTried || (ST.offTried = new Set())).has(auto)) { ST.offTried.add(auto); check(); }
  else if (auto) run.hidden = false;
  const b = document.getElementById("rsSave"); if (!b) return;
  const id = ST.org.id, m = document.getElementById("rsMsg");
  b.addEventListener("click", async () => {
    b.disabled = true; opState(m, "saving");
    try {
      const r = await api("POST", `/orgs/${id}/reports`, { ...ST.lastSnap, note: document.getElementById("rsNote").value });
      m.className = "note ok"; m.innerHTML = `${esc(T("repSaved"))} <a href="#org/${id}/reports/${esc(r.report.id)}">${esc(T("repOpenSaved"))} →</a>`;
    } catch (e) { m.className = "note err"; m.textContent = errText(e); b.disabled = false; }
  });
};

/* ---------- evaluation guidelines ---------- */
// Criteria per call (site/org/criteria.json, written by ingest/award_criteria.py) and the Erasmus+ Programme Guide of each call year
// (site/org/erasmus-<year>.json, written by ingest/erasmus_guide.py).
async function loadCriteria() {
  if (!ST.crit) { try { const r = await fetch("org/criteria.json", { cache: "no-cache" }); ST.crit = r.ok ? await r.json() : { calls: {}, frameworks: {} }; } catch { ST.crit = { calls: {}, frameworks: {} }; } }
  return ST.crit;
}
// Which official application form each call uses (site/org/forms-index.json, written by ingest/app_forms.py).
// The forms with their addresses (site/org/forms.json), for the links on a call's report and above an application.
async function loadForms() {
  if (ST.forms === undefined) { try { const r = await fetch("org/forms.json", { cache: "no-cache" }); ST.forms = r.ok ? await r.json() : null; } catch { ST.forms = null; } }
  return ST.forms;
}
async function loadFormsIdx() {
  if (ST.formsIdx === undefined) { try { const r = await fetch("org/forms-index.json", { cache: "no-cache" }); ST.formsIdx = r.ok ? await r.json() : null; } catch { ST.formsIdx = null; } }
  return ST.formsIdx;
}
// Erasmus+ Programme Guides by call year (site/org/erasmus-<year>.json, ingest/erasmus_guide.py). A year without a guide
// stays missing: the guide of another year is never used for a call (site/org/rubric.js).
async function loadGuides(idsOrYears) {
  const G = ST.guides || (ST.guides = {});
  for (const y of new Set((idsOrYears || []).map((x) => (typeof x === "number" ? x : erasmusYear(x))).filter(Boolean))) {
    if (y in G) continue;
    try { const r = await fetch(`org/erasmus-${y}.json`, { cache: "no-cache" }); G[y] = r.ok ? await r.json() : null; } catch { G[y] = null; }
  }
  return guidesNow();
}
const guidesNow = () => Object.fromEntries(Object.entries(ST.guides || {}).filter(([, g]) => g));
const latestGuide = () => Object.values(guidesNow()).sort((a, b) => b.guideYear - a.guideYear)[0] || null;
const ext = (url, label) => (url ? `<a href="${esc(url)}" target="_blank" rel="noopener">${esc(label)} ↗</a>` : "");
const pts = (n) => String(n).replace(/\.0$/, "");
// Official text, kept in its own language (English) and nesting
function textBlocks(blocks) {
  return `<div class="crit-text">${blocks.map((b) => b.head ? `<h4>${trs(b.text)}</h4>` : `<p class="lv${Math.min(b.level || 0, 4)}">${b.level ? "<span aria-hidden=\"true\">• </span>" : ""}${trs(b.text)}</p>`).join("")}</div>`;
}
function heRowHTML(fw, rowId, opts = {}) {
  const row = fw.rows[rowId];
  return `<div class="crit-list">${row.criteria.map((c) => `<div class="crit"><h3><span>${esc(crName(c.name))}</span><span class="fine num">${esc(T("scoreOf5"))}${opts.ia && c.name === "Impact" ? " · " + esc(T("iaWeight")) : ""}</span></h3>
    ${c.name === "Excellence" ? `<p class="fine">${trs(fw.excellenceNote)}</p>` : ""}
    <ul>${c.aspects.map((a) => `<li>${a.stage1 && opts.twoStage !== false ? `<span class="s1" title="${esc(T("stage1Mark"))}">${esc(T("stage1Short"))}</span> ` : ""}${trs(a.text)}</li>`).join("")}</ul></div>`).join("")}</div>
    ${row.note ? `<p class="fine">${trs(row.note)}</p>` : ""}`;
}
function heScoring(fw, e) {
  return `<div class="crit-sum"><span class="sc-chip t-medium">${esc(T("heThresholds"))}</span>${e && e.ia ? `<span class="sc-chip t-medium">${esc(T("iaWeight"))}</span>` : ""}${e && e.twoStage ? `<span class="sc-chip t-medium">${esc(T("twoStageChip"))}</span>` : ""}</div>`;
}
// On a Serbian page: the criteria are quoted as the source publishes them (in English).
const critLang = () => (L() === "sr" ? `<p class="fine">${esc(T("critLang"))}</p>` : "");
// One call: its criteria from the general annex, its call document, its funder's page, or where to find them
function critHTML(e, c) {
  const crit = ST.crit;
  if (!e) return `<p class="fine">${esc(T("critNone"))}</p>${c && c.url ? `<p>${ext(c.url, T("official"))}</p>` : ""}`;
  const note = e.note ? `<div class="crit-note"><span class="fine">${esc(T("fromCallPage"))}</span><p>${trs(L() === "sr" && globalThis.ECsr ? globalThis.ECsr.critNote(e.note) : e.note)}</p></div>` : "";
  if (e.kind === "framework") {
    const fw = crit.frameworks[e.framework];
    return `<p class="fine">${esc(T("critFromAnnex", trTitle(fw.rows[e.row].name)))} · ${ext(fw.url, T("heAnnex"))}</p>${critLang()}${heScoring(fw, e)}
      ${e.twoStage ? `<p class="fine">${esc(T("stage1Note"))}</p>` : ""}${heRowHTML(fw, e.row, { ia: e.ia, twoStage: e.twoStage })}${note}`;
  }
  if (e.kind === "document") {
    const t = e.table;
    return `<p class="fine">${esc(T("critFromDoc"))}${e.version ? " (" + esc(e.version) + ")" : ""} · ${ext(e.url, T("callDoc"))}${e.evalForm ? " · " + ext(e.evalForm, T("evalForm")) : ""}</p>${critLang()}
      ${t ? `<div class="tw"><table class="oi-t crit-t"><thead><tr><th>${esc(T("criterion"))}</th><th class="num">${esc(T("minPass"))}</th><th class="num">${esc(T("maxScore"))}</th></tr></thead><tbody>
        ${t.rows.map((r) => `<tr><td>${esc(crName(r.name))}</td><td class="num">${esc(/^n\/a$/i.test(r.min) ? "n/a" : /^-$/.test(r.min) ? "–" : r.min)}</td><td class="num">${esc(pts(r.max))}</td></tr>`).join("")}
        <tr class="tot"><td>${esc(t.total.name)}</td><td class="num">${esc(t.total.min)}</td><td class="num">${esc(pts(t.total.max))}</td></tr></tbody></table></div>${t.rows.some((r) => /^n\/a$/i.test(r.min)) ? `<p class="fine">${esc(T("evNoMin", t.rows.filter((r) => /^n\/a$/i.test(r.min)).map((r) => r.name).join(", ")))}</p>` : ""}` : ""}
      ${e.summary && e.summary.length ? `<ul class="crit-sumtext">${e.summary.map((x) => `<li>${trs(L() === "sr" && globalThis.ECsr ? globalThis.ECsr.critSum(x) : x)}</li>`).join("")}</ul>` : ""}
      <details class="crit-full"><summary>${esc(T("fullText"))}</summary>${textBlocks(e.blocks)}</details>${note}`;
  }
  if (e.kind === "page") {
    return `<p class="fine">${esc(T("critFromPage", e.source || ""))} · ${ext(e.url, T("official"))}</p>${critLang()}<details class="crit-full" open><summary>${trs(e.heading)}</summary>${textBlocks(e.blocks)}</details>`;
  }
  return `<p class="fine">${esc(T(e.note ? "critPointerNote" : "critPointer"))}</p>${note}<p>${ext(e.url || (c && c.url), T(e.url && /\.pdf($|\?)/i.test(e.url) ? "callDoc" : "official"))}${e.evalForm ? " · " + ext(e.evalForm, T("evalForm")) : ""}</p>`;
}
const KIND_ORDER = { framework: 0, document: 0, page: 0, erasmus: 0, pointer: 1 };
// An Erasmus+ topic's criteria from the Programme Guide of its year (site/org/rubric.js).
function erasmusCritHTML(rb) {
  return `<p class="fine">${esc(evTitle(rb))} · <a href="${esc(rb.url)}" target="_blank" rel="noopener">${esc(rb.sourceTitle)} ↗</a>${rb.pdf ? ` · <a href="${esc(rb.pdf.url)}#page=${rb.pdf.pages[0]}" target="_blank" rel="noopener">${esc(T("evPdf", rb.pdf.pages.join(", ")))} ↗</a>` : ""}</p>${critLang()}
    ${rb.region ? `<p class="fine">${esc(T("evRegion", rb.region.code, rb.region.name))}${rb.region.priorities ? ` · ${esc(T("evRegionPri"))}: <span lang="en">${esc(rb.region.priorities)}</span>` : ""}</p>` : ""}
    <p>${esc(T("totalMin", rb.total.threshold))}</p>
    <div class="crit-list">${rb.criteria.map((c) => `<div class="crit"><h3><span>${crBoth(c.name)}</span><span class="fine num">${esc(T("maxPts", c.max, c.min))}${c.page ? " · " + esc(T("evPage", c.page)) : ""}</span></h3><ul>${c.aspects.map((a) => `<li lang="en">${esc(a)}</li>`).join("")}</ul></div>`).join("")}</div>
    <ul class="fine ev-notes">${rb.notes.map((n) => `<li lang="en">${esc(n)}</li>`).join("")}</ul>`;
}
async function secEvaluation() {
  const crit = await loadCriteria();
  const tab = ST.evalTab || "calls", id = ST.org.id;
  const tabs = [["calls", T("evalTabCalls")], ["horizon", "Horizon Europe"], ["erasmus", "Erasmus+"]];
  const head = `<h1>${esc(T("evalTitle"))}</h1><p class="lede">${esc(T("evalLede"))}</p>
    <div class="etabs" role="tablist">${tabs.map(([k, l]) => `<button type="button" role="tab" class="etab${tab === k ? " on" : ""}" aria-selected="${tab === k}" data-etab="${k}">${esc(l)}</button>`).join("")}</div>
    <p class="fine">${esc(T("evalTabsNote"))}</p>`;
  if (tab === "horizon") {
    const fw = crit.frameworks["HE-GA-D"];
    if (!fw) return head + `<p class="note err">${esc(T("errors.data_unavailable"))}</p>`;
    const n = {}; for (const e of Object.values(crit.calls)) if (e.kind === "framework") n[e.row] = (n[e.row] || 0) + 1;
    return head + `<p class="fine">${ext(fw.url, fw.title)} · ${esc(T("retrieved", fw.retrieved))} · ${esc(T("critNotice"))}</p>
      <section class="oi-card"><h2>${esc(T("heScoringTitle"))}</h2><ul>${fw.scoring.map((x) => `<li>${trs(x)}</li>`).join("")}</ul>
        <h3>${esc(T("heTwoStageTitle"))}</h3><ul>${fw.twoStage.map((x) => `<li>${trs(x)}</li>`).join("")}</ul><p class="fine">${esc(T("stage1Note"))}</p></section>
      ${Object.keys(fw.rows).map((k) => `<section class="oi-card"><h2>${esc(trTitle(fw.rows[k].name))}</h2><p class="fine">${esc(T("openCallsUsing", n[k] || 0))}</p>${heRowHTML(fw, k, { twoStage: true })}</section>`).join("")}
      <p class="fine">${esc(T("heOwn"))}</p>`;
  }
  if (tab === "erasmus") {
    const years = [...new Set((EC.CALLS || []).map((c) => erasmusYear(c.id)).filter(Boolean))];
    await loadGuides(years.length ? years : [2026]);
    const g = latestGuide();
    if (!g) return head + `<p class="note err">${esc(T("errors.data_unavailable"))}</p>`;
    const critList = (cs) => `<div class="crit-list">${cs.map((c) => `<div class="crit"><h3><span>${crBoth(c.name)}</span><span class="fine num">${esc(T("maxPts", c.max, c.min))}${c.pdfPage ? " · " + esc(T("evPage", c.pdfPage)) : ""}</span></h3><ul>${(c.aspects ? c.aspects.map((a) => (a.strand ? `(Strand ${a.strand.join(", ")}) ` : "") + (a.label ? a.label + ": " : "") + a.text) : c.points).map((p) => `<li lang="en">${esc(p)}</li>`).join("")}</ul></div>`).join("")}</div>`;
    return head + `<p class="fine"><a href="${esc(g.guideUrl)}" target="_blank" rel="noopener">${esc(T("guide", g.guideYear, g.guideVersion))} ↗</a>${g.pdf && g.pdf.used ? ` · <a href="${esc(g.pdf.url)}" target="_blank" rel="noopener">PDF ↗</a>` : ""} · ${esc(T("guideNotice"))}</p>${critLang()}
    ${g.actions.map((a) => `<section class="oi-card"><h2>${esc(a.id)} · ${esc(nm(a.name))}</h2>
      <p class="fine">${esc(T("where"))} <a href="${esc(g.nationalAgenciesUrl)}" target="_blank" rel="noopener">${esc(T("na"))} ↗</a> · <a href="${esc(a.url)}" target="_blank" rel="noopener">Programme Guide ↗</a></p>
      <p>${esc(T("totalMin", a.threshold.total))}</p>${critList(a.criteria)}
      <h3>${esc(T("rounds"))}</h3><ul>${a.rounds.map((r) => `<li>${esc(r.deadline.slice(0, 10))} ${esc(r.deadline.slice(11, 16))} (Brussels)${r.kind === "optional" ? ", " + esc(T("optional")) : ""}</li>`).join("")}</ul></section>`).join("")}
    ${(g.centralised || []).map((a) => `<section class="oi-card"><h2>${esc(nm(a.name))}</h2><p class="fine"><a href="${esc(a.url)}" target="_blank" rel="noopener">Programme Guide ↗</a> · EACEA</p>
      ${a.sets.map((st) => `${a.sets.length > 1 && st.name ? `<h3>${esc(nm(st.name))}</h3>` : ""}<p class="fine">${st.pageTopicIds.map(esc).join(", ")}</p>
        <p>${esc(T("totalMin", st.threshold.total))}</p><details class="crit-full"><summary>${esc(T("fullText"))}</summary>${critList(st.criteria)}<p class="fine" lang="en">${esc(st.threshold.sentence)}</p></details>`).join("")}</section>`).join("")}
    ${(g.unavailable || []).length ? `<section class="oi-card"><h2>${esc(T("evDocsT"))}</h2><ul>${g.unavailable.map((u) => `<li>${esc(T("evWhy").action_unavailable(g.guideYear, nm(u.name), u.reason))} <a href="${esc(u.url)}" target="_blank" rel="noopener">↗</a></li>`).join("")}</ul></section>` : ""}`;
  }
  // By call: the organisation's open calls, most compatible first, with the criteria each one is scored against
  const EF = ST.evalF || (ST.evalF = { prog: "", all: false, shown: 20 });
  const res = results();
  const progs = [...new Set(res.map((r) => r.call.programme))].sort();
  const list = res.filter((r) => (EF.all || r.status !== "ineligible") && (!EF.prog || r.call.programme === EF.prog))
    .sort((a, b) => (KIND_ORDER[(crit.calls[a.callId] || {}).kind] ?? 1) - (KIND_ORDER[(crit.calls[b.callId] || {}).kind] ?? 1) || b.score - a.score);
  await loadGuides(list.map((r) => r.callId));
  const epOf = (cid) => { if (!erasmusYear(cid)) return null; const x = rubricStatus({ id: cid }, crit, guidesNow()); return x && x.rubric && x.rubric.kind === "erasmus" ? x.rubric : null; };
  const kindOf = (cid) => (epOf(cid) ? "erasmus" : (crit.calls[cid] || {}).kind || "pointer");
  list.sort((a, b) => (KIND_ORDER[kindOf(a.callId)] ?? 1) - (KIND_ORDER[kindOf(b.callId)] ?? 1) || b.score - a.score);
  const withCrit = list.filter((r) => kindOf(r.callId) !== "pointer").length;
  return head + `<p class="fine">${esc(T("evalCallsNote"))}</p>
    <div class="oi-row"><select id="evProg" aria-label="${esc(T("progL"))}"><option value="">${esc(T("fProg"))}</option>${progs.map((p) => `<option value="${esc(p)}"${EF.prog === p ? " selected" : ""}>${esc((EC.P[p] || {}).short || p)}</option>`).join("")}</select>
      <label class="opt"><input type="checkbox" id="evAll"${EF.all ? " checked" : ""}> ${esc(T("evalShowIneligible"))}</label></div>
    <p class="fine" role="status">${esc(T("evalCount", list.length, withCrit))}</p>
    <div class="match-list">${list.slice(0, EF.shown).map((r) => { const c = r.call, e = crit.calls[r.callId], dl = EC.nextDl(c);
      const ep = epOf(c.id), k = kindOf(c.id);
      return `<details class="oi-card eval-call"><summary><span class="eval-t">${trs(c.title)}</span><span class="oi-row fine"><span>${esc((EC.P[c.programme] || {}).short || c.programme)}</span>${dl ? `<span>${esc(EC.fmtDate(dl))}</span>` : ""}${scoreNum(r.score)}${statusBadge(r.status)}<span class="sc-chip ${k !== "pointer" ? "t-high" : "t-low"}">${esc(T("kindL." + k))}</span></span></summary>
        <div class="eval-body">${ep ? erasmusCritHTML(ep) : critHTML(e, c)}<p class="fine"><a href="#org/${id}/match/${encodeURIComponent(c.key)}">${esc(T("openReport"))} →</a></p></div></details>`; }).join("")}</div>
    ${list.length > EF.shown ? `<button type="button" class="btn ghost" id="evMore">${esc(T("more"))}</button>` : ""}`;
}
afterRender.evaluation = () => {
  document.querySelectorAll("[data-etab]").forEach((b) => b.addEventListener("click", () => { ST.evalTab = b.dataset.etab; refresh(); }));
  const EF = ST.evalF;
  const p = document.getElementById("evProg"); if (p) p.addEventListener("change", () => { EF.prog = p.value; EF.shown = 20; refresh(); });
  const a = document.getElementById("evAll"); if (a) a.addEventListener("change", () => { EF.all = a.checked; EF.shown = 20; refresh(); });
  const m = document.getElementById("evMore"); if (m) m.addEventListener("click", () => { EF.shown += 20; refresh(); });
};
/* ---------- project ideas ---------- */
const IDEA_CALLS = 6;
// Calls offered for ideas: open, not failing a mandatory check, score 50% or more, most compatible first; calls whose
// country condition nothing confirms only after those, so they are not preselected ahead of them.
const ideaCandidates = () => results().filter((r) => (r.status === "eligible" || r.status === "potential") && r.score >= 50).sort((a, b) => !!a.unconfirmed - !!b.unconfirmed).slice(0, 12);
const ideaReady = (p) => p.name && p.orgType && p.country && (p.description || p.objectives || p.mission);
const premium = () => !!(ST.me && ST.me.access && ST.me.access.active);
// Indicative evaluation of one idea against the award criteria of the call it targets (site/org/rubric.js):
// Horizon Europe General Annex D, the call document, the funder's assessment page, or the Erasmus+ Programme Guide.
// Serbian names of the award criteria and of the fixed scoring rules that the evaluations quote. The official documents
// are in English; on the Serbian page their names are shown in Serbian. Notes taken from a single call's document have
// no fixed wording and are shown as a quotation in English.
const CRIT_SR = {
  "Excellence": "Izvrsnost", "Impact": "Uticaj", "Quality and efficiency of the implementation": "Kvalitet i efikasnost sprovođenja",
  "Relevance": "Relevantnost", "Quality": "Kvalitet", "Quality of content and activities": "Kvalitet sadržaja i aktivnosti", "Project management": "Upravljanje projektom",
  "Dissemination": "Diseminacija", "Implementation": "Sprovođenje", "Relevance and Impact": "Relevantnost i uticaj", "Priority and urgency": "Prioritet i hitnost",
  "Maturity": "Zrelost", "Catalytic effect": "Katalitički efekat", "Effectiveness": "Delotvornost", "Efficiency": "Efikasnost", "Design": "Osmišljenost", "Sustainability": "Održivost",
  "Quality — Project design and implementation": "Kvalitet — osmišljavanje i sprovođenje projekta", "Quality Project design and implementation": "Kvalitet — osmišljavanje i sprovođenje projekta",
  "Quality — Project team and cooperation arrangements": "Kvalitet — projektni tim i aranžmani saradnje", "Quality — Partnership and cooperation arrangements": "Kvalitet — partnerstvo i aranžmani saradnje",
  "Partnership and cooperation arrangements": "Partnerstvo i aranžmani saradnje", "Quality of the project design and implementation": "Kvalitet osmišljavanja i sprovođenja projekta",
  "Quality of the partnership and cooperation arrangements": "Kvalitet partnerstva i aranžmana saradnje",
  "Relevance of the project": "Relevantnost projekta", "Quality of the partnership and the cooperation arrangements": "Kvalitet partnerstva i aranžmana saradnje",
  "Sustainability, impact and dissemination of the expected results": "Održivost, uticaj i diseminacija očekivanih rezultata",
};
const TITLE_SR = [
  ["Research and innovation actions (RIA), Innovation actions (IA)", "Istraživačke i inovacione akcije (RIA), inovacione akcije (IA)"],
  ["Coordination and support actions (CSA)", "Akcije koordinacije i podrške (CSA)"], ["Programme co-fund actions (CoFund)", "Akcije programskog sufinansiranja (CoFund)"],
  ["Pre-commercial procurement actions (PCP), Public procurement of innovative solutions actions (PPI)", "Predkomercijalne nabavke (PCP), javne nabavke inovativnih rešenja (PPI)"],
  ["Framework Partnership Agreements (FPA)", "Okvirni sporazumi o partnerstvu (FPA)"], ["first stage", "prva faza"],
  ["Award criteria of the call", "Kriterijumi za dodelu iz dokumenta poziva"], ["Assessment described by the funder", "Ocenjivanje kako ga opisuje finansijer"],
];
const NOTE_SR = {
  "Evaluation scores will be awarded for the criteria, and not for the different aspects listed in the table.": "Ocene se dodeljuju za kriterijume, a ne za pojedinačne aspekte navedene u tabeli.",
  "For full applications, each criterion will be scored out of 5. The threshold for individual criteria will be 3. The overall threshold, applying to the sum of the three individual scores, will be 10.": "Kod punih prijava svaki kriterijum se ocenjuje sa najviše 5 bodova. Prag za pojedinačni kriterijum je 3. Ukupni prag, koji se odnosi na zbir tri pojedinačne ocene, iznosi 10.",
  "To determine the ranking for ‘Innovation actions’, the score for ‘Impact’ will be given a weight of 1.5.": "Za rangiranje inovacionih akcija ocena za „Uticaj“ ima ponder 1,5.",
  "Impact has a weight of 1.5 for ranking innovation actions.": "Za rangiranje inovacionih akcija ocena za „Uticaj“ ima ponder 1,5.",
  "For the evaluation of first-stage applications under a two-stage submission procedure, only the ‘Excellence’ and ‘Impact’ criteria will be evaluated. Within these criteria, only the aspects in bold will be considered.": "Kod prijava za prvu fazu postupka u dve faze ocenjuju se samo kriterijumi „Izvrsnost“ i „Uticaj“, i to samo aspekti označeni podebljanim slovima.",
  "The threshold for both individual criteria will be 4.": "Prag za oba pojedinačna kriterijuma je 4.",
  "The threshold is expected normally to be set at 8 or 8.5.": "Ukupni prag se po pravilu postavlja na 8 ili 8,5.",
  "half of each maximum, rounded up": "polovina maksimuma za svaki kriterijum, zaokruženo naviše",
};
const crName = (n) => (L() === "sr" && CRIT_SR[n]) || n;
const trTitle = (t) => (L() === "sr" ? TITLE_SR.reduce((s, [en, sr]) => s.split(en).join(sr), String(t || "")) : t);
const noteText = (n) => (L() === "sr" ? NOTE_SR[n] || null : n);
const evTitle = (e) => (e.names && e.guideYear ? `Erasmus+ ${e.guideYear} · ${e.names[L()] || e.names.en}` : trTitle(e.title) || `Erasmus+ ${e.action} · ${nm(e.actionName)}`);
// The official criterion name stays visible next to its Serbian form.
const crBoth = (n) => (crName(n) !== n ? `${esc(crName(n))} <span class="fine" lang="en">(${esc(n)})</span>` : esc(n));
const evSource = (e) => e.sourceUrl ? `<a href="${esc(e.sourceUrl)}" target="_blank" rel="noopener">${esc(e.sourceTitle || T("evSourceDoc"))} ↗</a>` : e.guideUrl ? `<a href="${esc(e.guideUrl)}" target="_blank" rel="noopener">${esc(T("evGuide", e.guideYear, e.guideVersion))} ↗</a>` : esc(e.sourceTitle || "");
const evShort = (e, k) => (e.kind === "horizon" ? "Horizon Europe" : e.kind === "document" ? T("evShortDoc") : e.kind === "text" ? T("evShortText") : e.kind === "erasmus" && e.action ? "Erasmus+ " + e.action : k);
const ptsTxt = (n) => (n === null || n === undefined ? "–" : String(Math.round(n * 10) / 10));
// Criteria without an individual minimum, when the documentation does set thresholds elsewhere (CERV: only Relevance
// has one, Quality and Impact are "n/a" in the call document's table): said once, so "–" is not read as missing data.
const noMinNote = (e) => {
  const none = (e.criteria || []).filter((c) => c.min === null || c.min === undefined);
  const hasRule = e.threshold !== null && e.threshold !== undefined || (e.criteria || []).some((c) => c.min !== null && c.min !== undefined);
  return none.length && hasRule ? `<p class="fine">${esc(T("evNoMin", none.map((c) => crName(c.name)).join(", ")))}</p>` : "";
};
function evalHTML(e) {
  const pct = (a, b) => (b ? Math.round((100 * a) / b) : 0);
  const st = e.standing || (e.passed === true ? "meets" : e.passed === false ? "below" : null);
  const verdict = e.passed === true ? `<span class="st eligible">${esc(T("evPass"))}</span>` : e.passed === false ? `<span class="st ineligible">${esc(T("evFail"))}</span>`
    : st === "unverified" ? `<span class="st potential">${esc(T("evStanding.unverified").split(":")[0])}</span>` : `<span class="st potential">${esc(T("evNoThreshold"))}</span>`;
  const mark = (ok) => (ok === true ? " ✓" : ok === false ? " ✗" : "");
  const bar = (c) => `<span class="ev-bar" aria-hidden="true"><i class="${tierCls(pct(c.score, c.max))}" style="width:${pct(c.score, c.max)}%"></i>${c.min !== null && c.min !== undefined ? `<b style="left:${pct(c.min, c.max)}%"></b>` : ""}</span>`;
  const pages = e.criteriaPages || [];
  // Programme, action, region and strand, and the documents the criteria come from (Erasmus+)
  const ident = e.kind === "erasmus" && e.names ? `<div class="ev-id"><h4>${esc(T("evIdT"))}</h4><ul>
      <li><b>${esc(evTitle(e))}</b></li>
      ${e.region ? `<li>${esc(T("evRegion", e.region.code, e.region.name))}${e.region.priorities ? `<div class="fine">${esc(T("evRegionPri"))}: <span lang="en">${esc(e.region.priorities)}</span></div>` : ""}</li>` : ""}
      ${e.strand !== undefined && e.strand !== null ? `<li>${esc(T("evStrand", e.strand, ""))}</li>` : e.action === "CBHE" ? `<li>${esc(T("evStrandNone"))}</li>` : ""}
    </ul><h4>${esc(T("evDocsT"))}</h4><ul>
      <li>${e.sourceUrl ? `<a href="${esc(e.sourceUrl)}" target="_blank" rel="noopener">${esc(e.sourceTitle)} ↗</a>` : esc(e.sourceTitle || "")} · ${esc(T("evWeb"))}</li>
      ${e.pdf && e.pdf.url ? `<li><a href="${esc(e.pdf.url)}#page=${e.pdf.pages[0] || 1}" target="_blank" rel="noopener">${esc(T("evPdf", e.pdf.pages.join(", ")))} ↗</a></li>` : ""}
    </ul></div>` : "";
  const under = e.criteria.filter((c) => c.pass === false).map((c) => crName(c.name));
  const standingP = st ? `<div class="ev-standing ${st}"><h4>${esc(T("evCompetitive"))}</h4><p>${esc(T("evStanding." + st, ptsTxt(e.total), ptsTxt(e.threshold), ptsTxt(e.max), under, e.passesTotal === false))}</p></div>` : "";
  return `<div class="ev-res"><div class="oi-row"><b>${esc(evTitle(e))}</b><span class="sc-chip ${tierCls(pct(e.total, e.max))}">${ptsTxt(e.total)} / ${ptsTxt(e.max)}</span>${verdict}</div>
    <p class="fine">${esc(T("evBasis"))}: ${evSource(e)}${e.threshold !== null && e.threshold !== undefined ? " · " + esc(T("evThreshold", ptsTxt(e.threshold), ptsTxt(e.max))) : " · " + esc(T("evNoTotal"))}${e.kind === "text" ? " · " + esc(T("evTextScale")) : ""}${e.usedProposal ? " · " + esc(T("evUsedProposal")) : ""}</p>
    ${ident}
    <div class="tw"><table class="oi-t ev-t"><thead><tr><th>${esc(T("criterion"))}</th><th class="num">${esc(T("evScore"))}</th><th class="num">${esc(T("minPass"))}</th></tr></thead><tbody>
      ${e.criteria.map((c, i) => `<tr><td>${crBoth(c.name)}${pages[i] ? ` <span class="fine">· ${esc(T("evPage", pages[i]))}</span>` : ""}${c.quote ? `<div class="fine">“${esc(c.quote)}”</div>` : ""}${c.insufficient ? `<div class="fine warn">⚠ ${esc(T("evInsufficient").split(":")[0])}</div>` : ""}${bar(c)}</td><td class="num"><b class="scn ${tierCls(pct(c.score, c.max))}">${ptsTxt(c.score)} / ${ptsTxt(c.max)}</b></td><td class="num">${c.min === null || c.min === undefined ? "–" : ptsTxt(c.min) + mark(c.pass)}</td></tr>`).join("")}
      <tr class="tot"><td>${esc(T("evTotal"))}</td><td class="num"><b>${ptsTxt(e.total)} / ${ptsTxt(e.max)}</b></td><td class="num">${e.threshold === null || e.threshold === undefined ? "–" : ptsTxt(e.threshold) + mark(e.passesTotal)}</td></tr></tbody></table></div>
    ${standingP}
    ${(e.notes || []).length ? `<ul class="fine ev-notes">${e.notes.map((n) => { const t = noteText(n); return t ? `<li>${esc(t)}</li>` : `<li>${esc(T(e.kind === "erasmus" ? "evNoteQuotedGuide" : "evNoteQuoted"))} <i lang="en">“${esc(n)}”</i></li>`; }).join("")}</ul>` : ""}
    ${noMinNote(e)}
    ${e.criteria.map((c) => `<details class="ev-c"${c.insufficient ? " open" : ""}><summary>${esc(crName(c.name))}: ${ptsTxt(c.score)} / ${ptsTxt(c.max)}${c.insufficient ? " ⚠" : ""}</summary>
      ${c.insufficient ? `<p class="note warn">${esc(T("evInsufficient"))}</p>` : ""}<p>${esc(c.justification)}</p>
      ${(c.evidence || []).length ? `<h4>${esc(T("evEvidence"))}</h4><ul class="ev-evid">${c.evidence.map((x) => `<li>${x.part ? `<span class="fine">[${esc(x.part)}]</span> ` : ""}<q>${esc(x.quote)}</q></li>`).join("")}</ul>` : ""}
      ${[["strengths", "evStrengths"], ["weaknesses", "evWeak"], ["missing", "evMissing"], ["assumptions", "evAssume"], ["recommendations", "evRec"]].filter(([k]) => (c[k] || []).length).map(([k, l]) => `<h4>${esc(T(l))}</h4><ul>${c[k].map((y) => `<li>${esc(y)}</li>`).join("")}</ul>`).join("")}</details>`).join("")}
    ${e.summary ? `<p>${esc(e.summary)}</p>` : ""}${(e.priorityActions || []).length ? `<h4>${esc(T("evPriority"))}</h4><ol>${e.priorityActions.map((y) => `<li>${esc(y)}</li>`).join("")}</ol>` : ""}
    <p class="note">${esc(T("evDisclaimer"))}</p><p class="fine">${esc(T("evMade", fmtTime(e.at)))}</p></div>`;
}
// The rubric the next evaluation of this idea will use (null: the call's criteria are not in the data).
const ideaRubric = (x) => { const c = (EC.CALLS || []).find((y) => y.id === x.callId) || { id: x.callId }; return ST.crit ? rubricFor({ id: x.callId, programme: c.programme }, ST.crit, guidesNow()) : null; };
const ideaRubricWhy = (x) => (ST.crit ? rubricStatus({ id: x.callId }, ST.crit, guidesNow()) : null) || {};
// The evaluation that counts for an idea: the one made with the criteria its call uses now, otherwise the latest one.
const ideaEval = (x) => {
  const evs = x.evaluations || {}, rb = ideaRubric(x);
  if (rb && evs[rb.key]) return evs[rb.key];
  const all = Object.values(evs);
  return all.length ? all.reduce((a, b) => ((b.at || 0) > (a.at || 0) ? b : a)) : null;
};
// Text in another language than the page and no stored translation yet (the idea or one of its evaluations).
// On the Serbian page the most frequent ijekavian forms and Croatian words left in model text are corrected word by word
// before it is shown (no AI action); what that cannot fix is rewritten by the AI (autoTranslate).
const lexAll = (t) => Object.fromEntries(Object.entries(t).map(([k, v]) => [k, Array.isArray(v) ? v.map(serbianLexFix) : serbianLexFix(v)]));
const ideaIn = (x, lang) => { const it = ideaInRaw(x, lang); return it && lang === "sr" ? applyIdeaTexts(it, lexAll(ideaTexts(it))) : it; };
const evalIn = (e, lang) => { const v = evalInRaw(e, lang); return v && lang === "sr" ? applyEvalTexts(v, lexAll(evalTexts(v))) : v; };
const flatText = (t) => Object.values(t).flat().join(" ");
const srFix = (t) => L() === "sr" && !!nonStandardSerbian(flatText(t));   // Serbian with Croatian words or ijekavian forms
const otherLang = (x) => !ideaIn(x, L()) || Object.values(x.evaluations || {}).some((e) => !evalIn(e, L()))
  || srFix(ideaTexts(ideaIn(x, L()) || x.idea)) || Object.values(x.evaluations || {}).some((e) => evalIn(e, L()) && srFix(evalTexts(evalIn(e, L()))));
// Ideas and evaluations that are in the other language, or not in standard Serbian, get a copy in the page language on
// their own: one idea at a time, at most 6 per visit, each tried once per session (one AI action per idea).
async function autoTranslate() {
  if (ST.translating || !ST.org) return;
  const tried = ST.trTried || (ST.trTried = new Set()), lang = L();
  const todo = (ST.ideas || []).filter((x) => otherLang(x) && !tried.has(x.id + ":" + lang)).slice(0, 6);
  if (!todo.length) return;
  ST.translating = true;
  for (const x of todo) {
    tried.add(x.id + ":" + lang);
    const m = document.querySelector(`article.idea[data-idea="${CSS.escape(x.id)}"] [data-trmsg]`);
    if (m) opState(m, "analysing", T("trBusy"));
    try {
      Object.assign(x, (await api("POST", `/orgs/${ST.org.id}/ideas/${x.id}/translate`, { lang })).idea);
      if (L() === lang && /\/ideas/.test(location.hash)) await refresh();   // each idea is shown as soon as its copy is ready
    } catch (e) {
      const m2 = document.querySelector(`article.idea[data-idea="${CSS.escape(x.id)}"] [data-trmsg]`);
      if (m2) opState(m2, "failed", errText(e)); if (e && (e.status === 429 || e.status === 503)) break;
    }
  }
  ST.translating = false;
}
function evalBox(x) {
  const evs = x.evaluations || {}, keys = Object.keys(evs), rb = ideaRubric(x);
  const p = x.proposal && x.proposal.v === 2 ? x.proposal : null, complete = !!(p && p.total && p.written >= p.total);
  const sel = ST.evalSel[x.id] && evs[ST.evalSel[x.id]] ? ST.evalSel[x.id] : rb && evs[rb.key] ? rb.key : keys[keys.length - 1];
  const e = sel ? evs[sel] : null;
  const call = (EC.CALLS || []).find((y) => y.id === x.callId);
  const link = (ST.crit && ST.crit.calls[x.callId] && ST.crit.calls[x.callId].url) || (call && call.url);
  const why = rb ? null : ideaRubricWhy(x), whyLink = (why && why.url) || link;
  const basis = rb ? `<p class="fine">${esc(T("evWill"))} <b>${esc(evTitle(rb))}</b> · ${rb.url ? `<a href="${esc(rb.url)}" target="_blank" rel="noopener">${esc(rb.sourceTitle)} ↗</a>` : esc(rb.sourceTitle)}${rb.region ? ` · ${esc(T("evRegion", rb.region.code, rb.region.name))}` : ""}${rb.criteria ? ` · ${esc(T("evCritList", rb.criteria.map((c) => `${crName(c.name)} (${ptsTxt(c.max)})`).join(", ")))}` : ` · ${esc(T("evTextScale"))}`}</p>`
    : `<p class="note">${esc(why.reason === "guide_missing" ? T("evWhy").guide_missing(why.year, why.have) : why.reason === "action_unavailable" ? T("evWhy").action_unavailable(why.year, why.action ? nm(why.action) : "", why.detail) : why.reason === "documents_only" ? T("evWhy").documents_only : T("evWhy").no_entry)}${whyLink ? ` <a href="${esc(why.reason === "guide_missing" ? "https://erasmus-plus.ec.europa.eu/erasmus-programme-guide" : whyLink)}" target="_blank" rel="noopener">${esc(T("official"))} ↗</a>` : ""}</p>`;
  const gate = !rb ? "" : !p ? `<p class="note">${esc(T("evNeedApp"))}</p>` : !complete ? `<p class="note">${esc(T("evNeedParts", p.written || 0, p.total || "?"))}</p>` : "";
  const stale = !!(e && p && e.appHash && p.hash && e.appHash !== p.hash);
  const can = canEdit() && premium();
  return `<details class="ev-box" open><summary>${esc(T("evTitle"))}${keys.length ? ` · ${keys.map((k) => `${esc(evShort(evs[k], k))} ${ptsTxt(evs[k].total)}/${ptsTxt(evs[k].max)}`).join(" · ")}` : ""}</summary>
    <p class="fine">${esc(T("evLede"))}</p>${basis}${gate}
    ${keys.length > 1 ? `<div class="oi-row"><select data-evsel aria-label="${esc(T("evShown"))}">${keys.map((k) => `<option value="${esc(k)}"${sel === k ? " selected" : ""}>${esc(evTitle(evs[k]))}</option>`).join("")}</select></div>` : ""}
    ${canEdit() && rb && complete ? `<div class="oi-row"><button type="button" class="btn cta" data-act="evaluate"${premium() ? "" : " disabled"}>${esc(T(e ? "evRerun" : "evRun"))}${premium() ? "" : " · " + esc(T("premiumTag"))}</button><span class="op" role="status" data-evmsg></span></div>` : ""}
    ${stale ? `<p class="note warn">${esc(T("evStale"))}</p>` : ""}
    ${e ? evalHTML(evalIn(e, L()) || e) : ""}
    ${e && p && p.tbc ? `<p class="note">${esc(T("evTbc", p.tbc))}${can ? ` <button type="button" class="linkbtn" data-act="gotbc">${esc(T("app.tbcGo"))} →</button>` : ""}</p>` : ""}
    ${e && can && complete && !stale && e.total < e.max ? `<div class="ev-improve"><p class="fine">${esc(T("evImproveLede"))}</p><div class="oi-row"><button type="button" class="btn cta alt" data-act="evimprove">${esc(T("evImprove"))}</button><span class="op" role="status" data-evimsg></span></div></div>` : ""}
  </details>`;
}
// Why the concept received its fit estimate: written by the AI for this concept and this call, checked to name the
// concept's own elements (src/org/ideas.js cleanExplanation). Ideas without one can ask for it.
function fitExplainHTML(x, it = x.idea) {
  const ex = it.fit && it.fit.explanation;
  if (!ex) return canEdit() ? `<div class="fit-ex empty"><button type="button" class="linkbtn" data-act="explain">${esc(T("fitExplainRun"))}</button><span class="op" data-exmsg role="status"></span></div>` : "";
  const col = (k, l) => (ex[k] && ex[k].length ? `<div><h5>${esc(T(l))}</h5><ul>${ex[k].map((y) => `<li>${esc(y)}</li>`).join("")}</ul></div>` : "");
  return `<div class="fit-ex"><h4>${esc(T("fitExplainT"))}</h4><p>${esc(ex.summary)}</p><div class="fit-cols">${col("strengths", "fitStrengths")}${col("weaknesses", "fitWeak")}${col("improve", "fitImprove")}</div></div>`;
}
function ideaCard(x, res) {
  const org = ST.org, it = ideaIn(x, L()) || x.idea, live = res.find((r) => r.callId === x.callId);
  const other = otherLang(x);
  const call = live ? live.call : (EC.CALLS || []).find((c) => c.id === x.callId);
  const dl = call && EC.nextDl(call);
  const score = live ? live.score : x.match.score, status = live ? live.status : x.match.status;
  const fit = x.match && x.match.conceptFit;
  const sec = (k) => { const v = it[k]; if (!v || (Array.isArray(v) && !v.length)) return ""; return `<div><h4>${esc(T("ideaF." + k))}</h4>${Array.isArray(v) ? `<ul>${v.map((y) => `<li>${esc(y)}</li>`).join("")}</ul>` : `<p>${esc(v)}</p>`}</div>`; };
  const ratings = ["alignment", "priorities", "feasibility", "impact"].filter((k) => it.fit && it.fit[k]);
  return `<article class="oi-card idea" data-idea="${esc(x.id)}">
    <div class="oi-row">${x.status === "saved" ? `<span class="sc-chip t-high">★ ${esc(T("ideaSavedChip"))}</span>` : `<span class="fine">#${x.rank}</span>`}<span class="ai-tag">AI</span><span class="fine">${esc(T("ideasAi"))}</span></div>
    <h3>${esc(it.title)}</h3>
    ${x.idea.checks && x.idea.checks.region && REGION[x.idea.checks.region] ? `<p class="note warn">${esc(T("ideaRegion", regionName(x.idea.checks.region, L())))}</p>` : ""}
    ${x.idea.checks && (x.idea.checks.pastDates || []).length ? `<p class="note warn">${esc(T("ideaPast", [...new Set(x.idea.checks.pastDates.map((d) => d.date))].join(", ")))}</p>` : ""}
    ${other ? `<p class="note">${esc(T("trNeeded"))} <button type="button" class="linkbtn" data-act="translate">${esc(T("trRun"))}</button><span class="op" data-trmsg role="status"></span></p>` : ""}
    <p>${esc(it.concept)}</p>
    ${canEdit() && appTpl(x) ? `<div class="idea-next" role="group" aria-label="${esc(T("nextT"))}"><span class="fine">${esc(T("nextT"))}</span><button type="button" class="btn cta" data-act="goapp">${esc(T(x.proposal && x.proposal.v === 2 ? "app.open" : "app.start"))}${premium() || (x.proposal && x.proposal.v === 2) ? "" : ` <span class="lock">${esc(T("premiumTag"))}</span>`}</button><button type="button" class="btn cta alt" data-act="goeval">${esc(T("nextEval"))}</button></div>` : ""}
    ${it.previous ? `<p class="fine">${esc(T("revised", it.revisions || 1, ptsTxt(it.previous.evaluation && it.previous.evaluation.total), ptsTxt(it.previous.evaluation && it.previous.evaluation.max)))}</p>` : ""}
    <details class="idea-more"><summary><span class="t">${esc(T("ideaMore"))}</span><span class="s">${esc(T("ideaMoreHint"))}</span></summary>
      <div class="idea-body">${["problem", "solution", "objectives", "targetGroups", "activities", "methodology", "workPlan", "expectedResults", "impactPathway", "dissemination", "management", "potentialPartners", "whyItFits"].map(sec).join("")}
      ${ratings.length ? `<div><h4>${esc(T("fitTitle"))}</h4><ul>${ratings.map((k) => `<li>${esc(T("fitL." + k))}: ${it.fit[k]}/5</li>`).join("")}</ul>${it.fit.reasons ? `<p class="fine">${esc(it.fit.reasons)}</p>` : ""}</div>` : ""}</div>
      <p class="fine">${esc(T("ideaGen", fmtTime(x.createdAt), x.match.score))}</p></details>
    <div class="idea-call"><span class="fine">${esc(T("ideaCall"))}</span>
      ${call ? `<a href="#org/${org.id}/match/${encodeURIComponent(call.key)}">${trs(call.title)}</a>` : `<span>${trs(x.callTitle || x.callId)}</span>`}
      <div class="oi-row">${call ? `<span>${esc((EC.P[call.programme] || {}).short || call.programmeName || call.programme)}</span>` : ""}${dl ? `<span>${esc(T("deadline"))}: <b>${esc(EC.fmtDate(dl))}</b> · <span data-dl="${esc(dl)}">${esc(EC.leftText(dl))}</span></span>` : `<span class="note warn">${esc(T("ideaClosed"))}</span>`}${call && call.url ? `<a class="fine" href="${esc(call.url)}" target="_blank" rel="noopener">${esc(T("official"))} ↗</a>` : ""}</div></div>
    <div class="idea-scores">
      <div><span class="fine">${esc(T("compatRule"))}</span><div class="oi-row">${scoreNum(score, status)}${statusBadge(status, (live || x.match).checks)}</div>${scoreMeter(score, status)}</div>
      <div><span class="fine">${esc(T("conceptFitL"))}</span><div class="oi-row">${fit == null ? "<b>–</b>" : scoreNum(fit)}</div>${fit == null ? "" : scoreMeter(fit)}</div>
    </div>
    <p class="fine">${esc(T("conceptFitBasis"))}</p>
    ${fit == null ? "" : fitExplainHTML(x, it)}
    ${x.profileVersion !== ST.org.version ? `<p class="fine">${esc(T("ideaStale", x.profileVersion))}</p>` : ""}
    ${appTpl(x) ? appTools(x, appTpl(x)) : `<div class="idea-tools">
      <button type="button" class="btn pdf cta" data-act="pdf"${premium() || x.proposal ? "" : ` aria-describedby="pw-${esc(x.id)}"`}${x.proposal || (premium() && canEdit()) ? "" : " disabled"}><span class="pdf-ic" aria-hidden="true">PDF</span> ${esc(T(x.proposal ? "pdfDownload" : "pdfCreate"))}${premium() || x.proposal ? "" : ` <span class="lock">${esc(T("premiumTag"))}</span>`}</button>
      ${x.proposal && premium() && canEdit() ? `<button type="button" class="linkbtn" data-act="pdfnew">${esc(T("pdfRegenerate"))}</button>` : ""}
      ${premium() || x.proposal ? "" : `<span class="fine" id="pw-${esc(x.id)}">${esc(T("premiumNeeded"))}${canEdit() ? ` <a href="#oiPaywall" data-pw>${esc(T("premiumHow"))}</a>` : ""}</span>`}
      <span class="fine" role="status" data-pdfmsg></span>
    </div>`}
    ${appTpl(x) ? evalBox(x) : ""}
    ${canEdit() ? `<div class="idea-notes"><label for="n-${esc(x.id)}">${esc(T("ideaNotes"))}</label><textarea id="n-${esc(x.id)}" rows="2" maxlength="4000">${esc(x.notes || "")}</textarea></div>
    <div class="oi-row"><button type="button" class="btn quiet" data-act="save">${esc(T(x.status === "saved" ? "ideaUnsave" : "ideaSave"))}</button><button type="button" class="btn ghost" data-act="notes">${esc(T("ideaNotesSave"))}</button>
      <label class="opt"><input type="checkbox" data-act="compare"${ST.compare.has(x.id) ? " checked" : ""}> ${esc(T("ideaCompare"))}</label>${pg().fromIdeaButton()}<button type="button" class="linkbtn" data-act="del">${esc(T("ideaDelete"))}</button><span class="fine" role="status" data-msg></span></div>`
    : x.notes ? `<div class="idea-notes"><h4>${esc(T("ideaNotes"))}</h4><p>${esc(x.notes)}</p></div>` : `<label class="opt"><input type="checkbox" data-act="compare"${ST.compare.has(x.id) ? " checked" : ""}> ${esc(T("ideaCompare"))}</label>`}
  </article>`;
}
function compareHTML(ideas, res) {
  const pick = ideas.filter((x) => ST.compare.has(x.id)).slice(0, 3);
  if (pick.length < 2) return `<p class="fine">${esc(T("compareHint"))}</p>`;
  const cell = (x, k) => { const live = res.find((r) => r.callId === x.callId);
    if (k === "call") { const c = live && live.call; const dl = c && EC.nextDl(c); return `${esc(c ? c.title : x.callTitle)}${dl ? `<div class="fine">${esc(EC.fmtDate(dl))}</div>` : ""}`; }
    if (k === "compat") return live ? scoreNum(live.score, live.status) : scoreNum(x.match.score, x.match.status);
    if (k === "fit") return x.match.conceptFit == null ? "–" : scoreNum(x.match.conceptFit);
    if (k === "notes") return esc(x.notes || "–");
    const v = (ideaIn(x, L()) || x.idea)[k]; return Array.isArray(v) ? `<ul>${v.map((y) => `<li>${esc(y)}</li>`).join("")}</ul>` : esc(v || "–"); };
  const rows = [["title", T("ideasTitle")], ["call", T("ideaCall")], ["compat", T("compatRule")], ["fit", T("conceptFitL")], ["objectives", T("ideaF.objectives")], ["targetGroups", T("ideaF.targetGroups")], ["potentialPartners", T("ideaF.potentialPartners")], ["notes", T("ideaNotes")]];
  return `<div class="tw"><table class="oi-t cmp"><tbody>${rows.map(([k, l]) => `<tr><th scope="row">${esc(l)}</th>${pick.map((x) => `<td>${k === "title" ? `<b>${esc((ideaIn(x, L()) || x.idea).title)}</b>` : cell(x, k)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
}
// Proposal PDF, drawn in the browser with pdfmake from the stored proposal JSON. Roboto (bundled with pdfmake)
// covers Serbian Latin and Cyrillic, so nothing is uploaded and nothing is rasterised.
const PDFMAKE = "https://cdnjs.cloudflare.com/ajax/libs/pdfmake/0.2.10/pdfmake.min.js";
const PDFFONTS = "https://cdnjs.cloudflare.com/ajax/libs/pdfmake/0.2.10/vfs_fonts.min.js";
async function loadPdfMake() { if (!window.pdfMake || !window.pdfMake.vfs) { await EC.loadScript(PDFMAKE); await EC.loadScript(PDFFONTS); } return window.pdfMake; }
const fileSafe = (s) => String(s || "proposal").normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "-").slice(0, 60) || "proposal";
function proposalDoc(x, p, orgName) {
  const P = (k) => T("pdf." + k), n = { v: 0 };
  const H = (k) => ({ text: `${++n.v}. ${P(k)}`, style: "h2", tocItem: false });
  const para = (t) => (t ? { text: t, margin: [0, 0, 0, 6] } : { text: P("tbc"), italics: true, color: "#777", margin: [0, 0, 0, 6] });
  const ul = (a) => (a && a.length ? { ul: a, margin: [0, 0, 0, 6] } : para(""));
  const table = (head, rows, widths) => (rows.length ? { table: { headerRows: 1, widths, body: [head.map((h) => ({ text: h, style: "th" })), ...rows] }, layout: "lightHorizontalLines", margin: [0, 2, 0, 8] } : para(""));
  const it = x.idea, b = p.budget || {}, c = p.call || {};
  const money = (v) => new Intl.NumberFormat(L() === "sr" ? "sr-Latn-RS" : "en-GB", { maximumFractionDigits: 0 }).format(v);
  const content = [
    { text: p.title || it.title, style: "h1" },
    { text: [orgName ? `${P("applicant")}: ${orgName}\n` : "", `${P("call")}: ${c.title || x.callTitle || ""}${c.programme ? " (" + c.programme + ")" : ""}\n`,
      c.deadline ? `${P("deadline")}: ${EC.fmtDate(c.deadline)}\n` : "", p.durationMonths ? `${P("duration")}: ${p.durationMonths} ${P("months")}\n` : "",
      `${P("made")}: ${fmtTime(p.at)}`], style: "meta" },
    { text: P("disclaimer"), style: "note" },
    H("concept"), para(p.summary),
    H("problem"), para(p.problem),
    H("mainObjectives"), ul(p.mainObjectives),
    H("specificObjectives"), ul(p.specificObjectives),
    H("targetGroups"), table([P("group"), P("description"), P("reach")], (p.targetGroups || []).map((g) => [g.group, g.description || "", g.reach || ""]), ["28%", "*", "18%"]),
    H("workPackages"), ...(p.workPackages || []).flatMap((w) => [
      { text: `${w.id}: ${w.title}`, style: "h3" },
      { text: [w.months ? `${P("period")}: ${w.months}` : "", w.lead ? `   ${P("lead")}: ${w.lead}` : ""], style: "small" },
      { text: P("activities"), bold: true, margin: [0, 4, 0, 2] }, ul(w.activities),
      { text: P("deliverables"), bold: true, margin: [0, 0, 0, 2] }, ul(w.deliverables)]),
    H("methodology"), para(p.methodology),
    H("outputs"), table([P("output"), P("indicator"), P("target")], (p.outputs || []).map((o) => [o.output, o.indicator || "", o.target || ""]), ["38%", "*", "18%"]),
    H("impact"), para(p.impact),
    H("partnership"), para(p.partnership && p.partnership.structure),
    table([P("partnerProfile"), P("country"), P("role")], ((p.partnership && p.partnership.partners) || []).map((q) => [q.profile, q.country || "", q.role || ""]), ["32%", "16%", "*"]),
    H("timeline"), table([P("phase"), P("period"), P("milestones")], (p.timeline || []).map((t) => [t.phase, t.period || "", (t.milestones || []).join("\n")]), ["30%", "14%", "*"]),
    H("monitoring"), para(p.monitoring),
    H("sustainability"), para(p.sustainability),
    H("risks"), table([P("risk"), P("likelihood"), P("mitigation")], (p.risks || []).map((r) => [r.risk, P("lk." + r.likelihood), r.mitigation || ""]), ["36%", "14%", "*"]),
    H("alignment"), para(p.alignment),
    H("budget"),
    { text: b.requestedTotal ? `${P("requested")}: ${money(b.requestedTotal)} ${c.currency || "EUR"}${c.maxPerProject ? ` (${P("callMax")} ${money(c.maxPerProject)} ${c.currency || "EUR"})` : ""}` : P("noTotal"), margin: [0, 0, 0, 4] },
    b.basis ? para(b.basis) : "",
    table([P("category"), P("share"), P("indicative"), P("noteCol")], (b.categories || []).map((k) => [k.category, k.share + " %", b.requestedTotal ? money((b.requestedTotal * k.share) / 100) : "", k.note || ""]), ["30%", "10%", "16%", "*"]),
    b.considerations ? para(b.considerations) : "",
  ].filter(Boolean);
  return {
    info: { title: p.title || it.title, creator: "Eligible Calls" }, pageSize: "A4", pageMargins: [50, 56, 50, 56], content,
    footer: (cur, tot) => ({ columns: [{ text: "Eligible Calls · " + P("footer"), fontSize: 7, color: "#888" }, { text: `${cur} / ${tot}`, alignment: "right", fontSize: 7, color: "#888" }], margin: [50, 20, 50, 0] }),
    defaultStyle: { font: "Roboto", fontSize: 10, lineHeight: 1.25, fontFeatures: NO_LIGATURES },
    styles: { h1: { fontSize: 18, bold: true, margin: [0, 0, 0, 8] }, h2: { fontSize: 13, bold: true, color: "#1f4e79", margin: [0, 12, 0, 5] }, h3: { fontSize: 11, bold: true, margin: [0, 6, 0, 1] },
      meta: { fontSize: 9, color: "#444", margin: [0, 0, 0, 8] }, note: { fontSize: 8, italics: true, color: "#666", margin: [0, 0, 0, 6] }, small: { fontSize: 9, color: "#555" }, th: { bold: true, fontSize: 9 } },
  };
}
async function downloadProposal(x, p) {
  const pm = await loadPdfMake();
  await new Promise((res, rej) => { try { pm.createPdf(proposalDoc(x, p, ST.org && ST.org.profile && ST.org.profile.name)).download(fileSafe(p.title || x.idea.title) + ".pdf", res); } catch (e) { rej(e); } });
}
// ---------- Full application (v2): official template, written part by part (site/org/templates.js, src/org/proposal.js) ----------
const DOCXJS = "https://cdn.jsdelivr.net/npm/docx@9.5.1/dist/index.iife.js";
const appTpl = (x) => (ST.crit ? templateFor(x.callId, ST.crit, ST.formsIdx, ideaRubric(x)) : null);
const epRules = (tpl) => { const g = latestGuide(); const a = tpl && tpl.action && g && g.actions.find((y) => y.id === tpl.action); return a ? { ...a.rules, fields: a.fields } : null; };
const fmtInt = (n, lang) => new Intl.NumberFormat((lang || L()) === "sr" ? "sr-Latn-RS" : "en-GB", { maximumFractionDigits: 0 }).format(n);
const docL = (lang) => ({ ...S[lang === "sr" ? "sr" : "en"].app.doc, money: (n) => fmtInt(n, lang) });
if (!ST.drafts) ST.drafts = {};
if (!ST.appOpen) ST.appOpen = new Set();
const unitTitle = (u, d) => {
  if (u.n) {
    if (u.ref) { const w = (d.plan.workPackages || []).find((x) => x.id === u.ref); return `${u.n} ${u.ref}: ${w ? w.title : ""}`; }
    return `${u.n === "0" ? "" : u.n + " "}${cleanTitle(u.title)}${u.part ? " · " + u.part : ""}`;
  }
  let t = u.section + (u.sub ? " · " + u.sub : "") + (u.part ? " (" + u.part + ")" : "");
  if (u.ref) { const w = (d.plan.workPackages || []).find((x) => x.id === u.ref), a = (d.plan.activities || []).find((x) => x.id === u.ref); t += " · " + (w ? `${w.id}: ${w.title}` : a ? a.title : u.ref); }
  return t + (u.english ? " (English)" : "");
};
// How far the structure of an application follows the call's official form, said plainly, with the form to fill in.
function formNote(x, tpl) {
  const idx = ST.formsIdx && ST.formsIdx.calls && ST.formsIdx.calls[x.callId], files = (idx && idx.forms) || [];
  const url = (f) => ST.forms && ST.forms.forms && ST.forms.forms[f] && ST.forms.forms[f].url;
  const links = files.length <= 4 ? files.filter(url).map((f) => `<a href="${esc(url(f))}" target="_blank" rel="noopener">${esc(f)} ↗</a>`).join(" · ") : "";
  const call = (EC.CALLS || []).find((c) => c.id === x.callId);
  const page = call && call.url ? `<a href="${esc(call.url)}" target="_blank" rel="noopener">${esc(T("official"))} ↗</a>` : "";
  if (tpl.basis === "criteria" || tpl.basis === "general") return `<p class="note warn">${esc(T(files.length ? "app.formUnread" : "app.noForm"))} ${links || page}</p>`;
  return files.length > 1 && files.length <= 4 ? `<p class="note">${esc(T("app.formMany", files.length))} ${links}</p>` : "";
}
function appTools(x, tpl) {
  const p = x.proposal && x.proposal.v === 2 ? x.proposal : null, old = x.proposal && !x.proposal.v ? x.proposal : null;
  const can = premium() && canEdit(), src = tpl.source;
  return `<div class="idea-tools app-tools" data-app>
    <div class="app-head"><b>${esc(T("app.title"))}</b><span class="fine">${tpl.basis === "criteria" || tpl.basis === "general" ? esc(T(tpl.basis === "criteria" ? "app.basisCriteria" : "app.basisGeneral")) : `${esc(T("app.follows"))}: ${trs(tpl.name)} · ${trs(src.title)}${src.version ? ", " + esc(src.version) : ""}${src.date ? ` (${esc(src.date)})` : ""}`}${src.url ? ` <a href="${esc(src.url)}" target="_blank" rel="noopener">↗</a>` : ""}</span></div>
    <p class="fine">${esc(T("app.lede"))}</p>${formNote(x, tpl)}
    <div class="oi-row">
      ${p ? `<button type="button" class="btn pdf cta alt" data-act="appopen" aria-expanded="${ST.appOpen.has(x.id)}">${esc(T(ST.appOpen.has(x.id) ? "app.hide" : "app.open"))}</button><span class="fine">${esc(T("app.partsWritten", p.written || 0))}</span>`
        : `<button type="button" class="btn pdf cta" data-act="appstart"${can ? "" : " disabled"}>${esc(T("app.start"))}${premium() ? "" : ` <span class="lock">${esc(T("premiumTag"))}</span>`}</button>`}
      ${p && can ? `<button type="button" class="btn ghost" data-act="appagain">${esc(T("app.again"))}</button>` : ""}
      ${old ? `<button type="button" class="linkbtn" data-act="pdf">${esc(T("app.earlier"))}</button>` : ""}
      ${premium() ? "" : `<span class="fine">${esc(T("app.premium"))}${canEdit() ? ` <a href="#oiPaywall" data-pw>${esc(T("premiumHow"))}</a>` : ""}</span>`}
    </div>
    <span class="op" data-appmsg role="status"></span><span class="fine" role="status" data-pdfmsg></span>
    <div data-appbody></div>
  </div>`;
}
function factsForm(x, tpl, prev) {
  const ep = tpl.programme === "erasmus", r = epRules(tpl) || {}, id = esc(x.id);
  const call = (EC.CALLS || []).find((c) => c.id === x.callId), max = (call && call.funding && call.funding.maxPerGrant) || null;
  // First time: the platform's suggestions; writing again: what the applicant gave last time.
  // Remediation 12 (IA-01): the facts form is pre-filled from admitted profile values only (trustedProfile); a value no
  // member confirmed is never put into a field the member then submits as their own.
  const sg = prev ? null : suggestFacts({ tpl, call, idea: x.idea, profile: ST.org && trustedProfile(ST.org.profile), rules: epRules(tpl) });
  const f = prev || (sg ? sg.values : {});
  const why = (k) => (sg && sg.why[k] ? `<span class="fine sugg">${esc(T("app.sugg." + sg.why[k]))}</span>` : "");
  const lang = f.lang || (ep ? L() : "en"), min = ep ? r.minOrganisations || 2 : tpl.minParticipants || 1;
  const sel = (n, opts, v) => `<select id="${n}-${id}" name="${n}">${opts.map(([k, l]) => `<option value="${esc(k)}"${String(v ?? "") === String(k) ? " selected" : ""}>${esc(l)}</option>`).join("")}</select>`;
  const ta = (n, label, v, ph = "") => `<label class="app-f wide"><span>${esc(label)}</span><textarea name="${n}" rows="3" maxlength="3000"${ph ? ` placeholder="${esc(ph)}"` : ""}>${esc(v || "")}</textarea>${why(n)}</label>`;
  const trl = [["", "–"], ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => [n, "TRL " + n])];
  const warn = (n) => `<span class="fine warn" data-warn="${n}" role="status"></span>`;
  const partners = typeof f.partners === "string" ? f.partners : f.partners ? factsText(f) : "";
  return `<form class="app-form" data-appform>
    <h4>${esc(T("app.fTitle"))}</h4><p class="note">${esc(T("app.fNote"))}</p>${sg ? `<p class="note">${esc(T("app.suggNote"))}</p>` : ""}
    <div class="app-grid">
      <label class="app-f"><span>${esc(T("app.fLang"))}</span>${sel("lang", [["en", "English"], ["sr", "Srpski"]], lang)}<span class="fine">${esc(T(ep ? "app.fLangEp" : "app.fLangHe"))}</span></label>
      <label class="app-f"><span>${esc(T("app.fDur"))}</span><input type="number" name="durationMonths" min="${r.durationMonths ? r.durationMonths[0] : 3}" max="${r.durationMonths ? r.durationMonths[1] : 72}" value="${esc(f.durationMonths || "")}"${r.durationMonths ? ` placeholder="${r.durationMonths[0]}–${r.durationMonths[1]}"` : ""}>${why("durationMonths")}${warn("durationMonths")}</label>
      ${ep ? `<label class="app-f"><span>${esc(T("app.fLump"))}</span>${sel("amount", [["", T("app.fLumpPick")], ...(r.lumpSums || []).map((v) => [v, fmtInt(v)])], f.amount)}</label>
        <label class="app-f"><span>${esc(T("app.fField"))}</span>${sel("field", [["", T("app.fLumpPick")], ...(r.fields || Object.keys(ERASMUS_FIELDS)).map((k) => [k, T("app.fields." + k)])], f.field)}</label>`
      : `<label class="app-f"><span>${esc(T("app.fAmount"))}</span><input type="number" name="amount" min="0" step="1000"${max ? ` max="${max}"` : ""} value="${esc(f.amount || "")}">${max ? `<span class="fine">${esc(T("app.fAmountMax", fmtInt(max)))}</span>` : ""}${why("amount")}${warn("amount")}</label>
        <label class="app-f"><span>${esc(T("app.fRole"))}</span>${sel("role", [["coordinator", T("app.fCoord")], ["partner", T("app.fPartner")]], f.role)}</label>
        <label class="opt app-f wide"><input type="checkbox" name="lumpSumFunding"${f.lumpSumFunding ? " checked" : ""}><span>${esc(T("app.fLumpTopic"))} ${why("lumpSumFunding")}</span></label>
        ${tpl.key !== "HE-CSA" ? `<div class="app-f"><span>${esc(T("app.fTrl"))}</span><div class="oi-row">${esc(T("app.fTrlStart"))} ${sel("trlStart", trl, f.trl && f.trl.start)} ${esc(T("app.fTrlEnd"))} ${sel("trlEnd", trl, f.trl && f.trl.end)}</div>${sg && sg.trl ? `<span class="fine sugg">${esc(T("app.trlCall", sg.trl.text))}</span>` : ""}</div>` : ""}`}
      <label class="app-f wide"><span>${esc(T("app.fPartners"))}</span><textarea name="partners" rows="4" maxlength="6000" placeholder="${esc(T("app.fPartnersPh"))}">${esc(partners)}</textarea>${why("partners")}${min > 1 ? `<span class="fine">${esc(T("app.fPartnersHint", min))}</span>` : ""}</label>
      ${partnerFinderHTML(x, call)}
      ${ta("team", T("app.fTeam"), f.team)}${ta("track", T("app.fTrack"), f.track)}${ta("extra", T("app.fExtra"), f.extra)}
    </div>
    <div class="oi-row"><button type="submit" class="btn">${esc(T("app.fGo"))}</button><button type="button" class="btn ghost" data-act="appcancel">${esc(T("app.fCancel"))}</button></div>
  </form>`;
}
// Partner suggestions (src/org/partners.js): organisations from Horizon Europe projects in the countries the applicant
// picks among the call's eligible ones, ranked for this idea; "Add" writes a line into the partners field.
const PF_KINDS = ["", "university", "research", "company", "public", "other"];
function partnerFinderHTML(x, call) {
  const elig = call && call.eligibility ? Object.entries(call.eligibility).filter(([, e]) => e && (e[0] === "Y" || e[0] === "P")).map(([cc]) => cc) : [];
  const ccs = (elig.length ? elig : (EC.TAX.countries || []).map((c) => c.id)).map((cc) => [cc, ccName(cc)]).sort((a, b) => a[1].localeCompare(b[1]));
  const id = esc(x.id);
  return `<details class="app-f wide pf" data-pf><summary><b>${esc(T("app.pf.title"))}</b> <span class="fine">${esc(T("app.pf.lede"))}</span></summary>
    <div class="oi-row"><label>${esc(T("app.pf.country"))} <select data-pfcc id="pfcc-${id}" multiple size="4">${ccs.map(([cc, n]) => `<option value="${esc(cc)}">${esc(n)}</option>`).join("")}</select></label>
      <label>${esc(T("app.pf.kind"))} <select data-pfkind>${PF_KINDS.map((k) => `<option value="${k}">${esc(T("app.pf.kinds")[k || "any"])}</option>`).join("")}</select></label>
      <button type="button" class="btn quiet" data-pfgo>${esc(T("app.pf.go"))}</button><span class="fine" data-pfmsg role="status"></span></div>
    <p class="fine">${esc(T("app.pf.note"))}</p><ol class="pf-list" data-pflist></ol></details>`;
}
function bindPartnerFinder(form, x) {
  const box = form.querySelector("[data-pf]"); if (!box) return;
  const kindWord = (k) => T("app.pf.kinds")[k] || k;
  box.querySelector("[data-pfgo]").addEventListener("click", async (ev) => {
    const ccs = [...box.querySelector("[data-pfcc]").selectedOptions].map((o) => o.value).slice(0, 6), m = box.querySelector("[data-pfmsg]"), list = box.querySelector("[data-pflist]");
    if (!ccs.length) { m.textContent = T("app.pf.pick"); return; }
    const btn = ev.currentTarget; btn.disabled = true; m.textContent = T("app.pf.searching"); list.innerHTML = "";
    try {
      // the same search on this page is answered from the page, without a new request
      const q = `/orgs/${ST.org.id}/ideas/${x.id}/partners?country=${encodeURIComponent(ccs.slice().sort().join(","))}&kind=${encodeURIComponent(box.querySelector("[data-pfkind]").value)}`;
      const r = PF_SEEN.get(q) || await api("GET", q);
      PF_SEEN.set(q, r);
      m.textContent = r.partners.length ? T("app.pf.found", r.partners.length) : T("app.pf.none");
      list.innerHTML = r.partners.map((p, i) => `<li><b>${esc(p.name)}</b>${p.short ? ` (${esc(p.short)})` : ""} · ${esc(ccName(p.country))}${p.city ? ", " + esc(p.city) : ""} · ${esc(kindWord(p.kind))}${p.sme ? " · SME" : ""}
        <br><span class="fine">${esc(T("app.pf.exp", p.projects, p.coordinated))}${p.sameArea ? " · " + esc(T("app.pf.same", p.sameArea)) : ""}${p.matched.length ? " · " + esc(T("app.pf.words")) + ": " + esc(p.matched.join(", ")) : ""}</span>
        <br><span class="fine">${p.recent.map((q) => `<a href="${esc(q.link)}" target="_blank" rel="noopener">${esc(q.acronym || q.title)}</a> (${esc(q.year)}${q.coordinator ? ", " + esc(T("app.pf.coord")) : ""})`).join(" · ")}${p.url ? ` · <a href="${esc(p.url)}" target="_blank" rel="noopener">${esc(T("app.pf.site"))}</a>` : ""}</span>
        <br><button type="button" class="linkbtn" data-pfadd="${i}">${esc(T("app.pf.add"))}</button></li>`).join("");
      list.querySelectorAll("[data-pfadd]").forEach((b) => b.addEventListener("click", () => {
        const p = r.partners[+b.dataset.pfadd], ta = form.elements.partners;
        // an open place is filled only when the organisation meets every requirement it states; otherwise the
        // organisation gets a line of its own and the open places stay as they were (placePartner, templates.js)
        const c = (EC.TAX.countries || []).find((y) => y.id === p.country) || {};
        const res = placePartner(ta.value, p, { names: [c.en, c.sr, ccName(p.country)], kindWord, role: T("app.pf.role"), country: ccName(p.country) });
        ta.value = res.text;
        const why = res.why.map((w) => T("app.pf.why")[w] || w).join(", ");
        const note = res.filled ? T("app.pf.filled", res.place) : res.place ? T("app.pf.separate", res.place, why) : T("app.pf.added");
        b.replaceWith(Object.assign(document.createElement("span"), { className: "fine", textContent: note }));
      }));
    } catch (e) { m.textContent = errText(e); }
    btn.disabled = false;
  });
}
const PF_SEEN = new Map();
// Warnings under the duration and amount fields, updated while the applicant types.
function factsWarn(form, x, tpl) {
  const call = (EC.CALLS || []).find((c) => c.id === x.callId);
  const ws = factWarnings(readFacts(form), { tpl, call, rules: epRules(tpl) });
  form.querySelectorAll("[data-warn]").forEach((el) => { const w = ws.find((y) => y.field === el.dataset.warn); el.textContent = w ? T("app.warn." + w.key, ...w.args.map(numArg)) : ""; });
  return ws;
}
function readFacts(form) {
  const v = (n) => { const el = form.elements[n]; return el ? (el.type === "checkbox" ? el.checked : el.value) : undefined; };
  return { lang: v("lang"), durationMonths: v("durationMonths"), amount: v("amount"), field: v("field") || undefined, role: v("role"), lumpSumFunding: !!v("lumpSumFunding"),
    trl: { start: v("trlStart"), end: v("trlEnd") }, partners: v("partners"), team: v("team"), track: v("track"), extra: v("extra") };
}
const markTbc = (html, key, q) => { let i = 0; return html.replace(new RegExp(TBC_SRC, "gi"), (m) => `<mark class="tbc" id="tbc-${esc(key)}-${esc(q || "t")}-${i++}" data-tbcmark="${esc(key)}|${esc(q || "")}|${i - 1}" tabindex="0">${m}</mark>`); };
const viewText = (t, key, q, u) => markTbc(viewTextRaw(tidyText(t, u ? { title: cleanTitle(u.title), part: u.part } : {})), key, q);
const paraHTML = (t) => textParts(t).map((x) => (x.ul ? `<ul>${x.ul.map((li) => `<li>${esc(li)}</li>`).join("")}</ul>` : `<p>${esc(x.p)}</p>`)).join("");
const viewTextRaw = (t) => blocksOf(t).map((b) => (b.h ? `<strong class="sub">${esc(b.text)}</strong>` : b.table
  ? `<div class="tw"><table class="oi-t app-tt"><thead><tr>${b.table.head.map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead><tbody>${b.table.rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`
  : paraHTML(b.p))).join("");
function unitHTML(u, d, tpl, can) {
  const s = d.sections[u.key], chars = (t) => esc(T("app.chars", String(t || "").length));
  const body = tpl.kind === "form"
    ? u.questions.map((q) => { const a = (s && s.answers && s.answers[q.id]) || ""; return `<div class="app-q"><p class="q">${esc(q.q)}</p><div class="a" data-q="${esc(q.id)}">${a ? viewText(a, u.key, q.id, null) : `<span class="fine">${esc(T("app.unitMissing"))}</span>`}</div><div class="oi-row"><span class="fine num">${chars(a)}</span>${a ? `<button type="button" class="linkbtn" data-copy="${esc(q.id)}">${esc(T("app.copy"))}</button>` : ""}</div></div>`; }).join("")
    : `<div class="a">${s && s.text ? viewText(s.text, u.key, null, u) : `<span class="fine">${esc(T("app.unitMissing"))}</span>`}</div>`;
  return `<details class="app-unit" data-unit="${esc(u.key)}"><summary><span class="t">${esc(unitTitle(u, d))}</span><span class="fine">${s && s.text ? chars(s.text) : esc(T("app.unitMissing"))}${s && s.edited ? " · " + esc(T("app.edited")) : s && s.improved ? " · " + esc(T("app.improved")) : ""}</span></summary>
    <div class="app-u-body">${body}<div class="oi-row">${can && s && s.text ? `<button type="button" class="btn quiet" data-uact="edit">${esc(T("app.edit"))}</button>` : ""}${can ? `<button type="button" class="linkbtn" data-uact="rewrite">${esc(T(s && s.text ? "app.rewrite" : "app.cont"))}</button>` : ""}${tpl.kind !== "form" && s && s.text ? `<button type="button" class="linkbtn" data-uact="copy">${esc(T("app.copy"))}</button>` : ""}<span class="fine" data-umsg role="status"></span></div></div></details>`;
}
// The places marked "to be confirmed": each opens its part at the marker, and can be filled in from here.
function tbcListHTML(d, units, can) {
  const ps = tbcPlaces(d, units);
  if (!ps.length) return "";
  const title = (p) => { const u = units.find((y) => y.key === p.key); return u ? unitTitle(u, d) + (p.q && u.questions ? " · " + clip(((u.questions.find((x) => x.id === p.q) || {}).q || ""), 70) : "") : p.key; };
  const shut = ST.tbcShut && ST.tbcShut.has(d.at);
  return `<details class="app-tbc" id="tbc-list"${shut ? "" : " open"}><summary><b>${esc(T("app.tbcTitle", ps.length))}</b></summary><p class="fine">${esc(T("app.tbcLede"))}${ps.some((p) => p.partner) ? " " + esc(T("app.tbcPartner")) : ""}</p>
    <ol>${ps.map((p) => `<li data-place="${esc(p.key)}|${esc(p.q || "")}|${p.i}"><button type="button" class="linkbtn" data-tbcgo>${esc(title(p))}</button>${can ? ` <button type="button" class="linkbtn fine" data-tbcshow>${esc(T("app.tbcShow"))}</button>` : ""}
      <span class="ctx">${esc(p.before)}<mark class="tbc">${esc(p.marker)}</mark>${esc(p.after)}</span>
      ${can ? `<span class="tbc-fill"><input type="text" maxlength="400" placeholder="${esc(T("app.tbcPh"))}" aria-label="${esc(T("app.tbcPh"))}"><button type="button" class="btn cta alt" data-tbcsave>${esc(T("app.tbcFill"))}</button><span class="fine" data-tbcmsg role="status"></span></span>` : ""}</li>`).join("")}</ol></details>`;
}
const clip = (t, n) => (String(t).length > n ? String(t).slice(0, n - 1) + "…" : String(t));
const numArg = (a) => (Array.isArray(a) ? a.map(numArg) : typeof a === "number" && a >= 1000 ? fmtInt(a) : a);
// Consistency check (site/org/plancheck.js): the plan check before writing, the written parts against the plan and
// each other, and the call's requirements with the tasks that carry them out. Shown only; nothing is changed.
const QC_LEVEL = { contradiction: "bad", missing: "bad", unsupported: "warn", review: "warn" };
function qcHTML(d, tpl, units, can = false) {
  if ((d.pv || 0) < PV) return "";
  const lang = L(), title = (k) => { const u = units.find((y) => y.key === k); return u ? unitTitle(u, d) : k; };
  const planF = validatePlan(d, tpl), secF = checkSections(d, units);
  const item = (f) => `<li class="chk-${QC_LEVEL[f.cat]}"><b>${esc(catLabel(f.cat, lang))}</b> · ${esc(f.where === "plan" ? T("app.qc.plan") : title(f.where))}: ${esc(findingText(f, lang))}`
    + `${f.quote ? `<br><span class="fine">${esc(T("app.qc.statement"))}: “${esc(f.quote)}”</span>` : ""}${f.expected ? `<br><span class="fine">${esc(T("app.qc.expected"))}: ${esc(String(f.expected))}${f.source ? " · " + esc(T("app.qc.source")) + ": " + esc(f.source) : ""}</span>` : ""}</li>`;
  const block = (head, list) => `<p><b>${esc(head)}</b> · <span class="fine">${list.length ? esc(T("app.qc.counts", findingCounts(list))) : esc(T("app.qc.none"))}</span></p>${list.length ? `<ul class="app-checks">${sortFindings(list).map(item).join("")}</ul>` : ""}`;
  // "Fix this": one rewrite per part that corrects the items listed for it (1 AI action), with the text before kept
  const byUnit = units.filter((u) => d.sections[u.key] && d.sections[u.key].text).map((u) => [u, secF.filter((f) => f.where === u.key).length]).filter(([, n]) => n);
  const undoable = units.filter((u) => d.sections[u.key] && d.sections[u.key].prev && d.sections[u.key].fixed);
  const fixes = can && (byUnit.length || undoable.length) ? `<div class="app-qcfix"><p><b>${esc(T("app.qc.fixTitle"))}</b> <span class="fine">${esc(T("app.qc.fixLede"))}</span></p><ul>`
    + byUnit.map(([u, n]) => `<li data-qcunit="${esc(u.key)}">${esc(title(u.key))}: ${esc(T("app.qc.fixN", n))} <button type="button" class="btn quiet" data-qcfix="${esc(u.key)}">${esc(T("app.qc.fixBtn"))}</button> <span class="fine" data-qcmsg role="status"></span></li>`).join("")
    + undoable.filter((u) => !byUnit.some(([y]) => y.key === u.key)).map((u) => `<li data-qcunit="${esc(u.key)}">${esc(title(u.key))}: <span class="fine" data-qcmsg role="status">${esc(fixMessage(d.sections[u.key].fixed))}</span></li>`).join("")
    + `</ul>${undoable.length ? `<p class="fine">${undoable.map((u) => `<button type="button" class="linkbtn" data-qcundo="${esc(u.key)}">${esc(T("app.qc.undo", title(u.key)))}</button>`).join(" · ")}</p>` : ""}</div>` : "";
  const tm = traceMatrix(d, units), ps = d.participants || [];
  const trace = tm.length ? `<details class="app-trace"><summary><b>${esc(T("app.qc.trace"))}</b> <span class="fine">(${tm.filter((r) => r.covered).length}/${tm.length})</span></summary><div class="tw"><table class="oi-t app-tt"><thead><tr><th>${esc(T("app.qc.req"))}</th><th>${esc(T("app.qc.wp"))}</th><th>${esc(T("app.qc.tasks"))}</th><th>${esc(T("app.qc.who"))}</th><th>${esc(T("app.qc.outputs"))}</th><th>${esc(T("app.qc.parts"))}</th></tr></thead><tbody>`
    + tm.map((r) => `<tr><td><b>${esc(r.id)}</b> <span class="fine">${esc(T("app.qc.kinds")[r.kind] || r.kind)}</span><br>${esc(r.label)}</td><td>${esc(r.wps.join(", ") || "")}</td><td>${r.covered ? esc(r.tasks.join(", ")) : `<span class="chk-bad">${esc(T("app.qc.notCovered"))}</span>`}</td><td>${esc(r.partners.join(", "))}</td><td>${esc(r.outputs.join("; "))}</td><td>${esc(r.sections.map(title).join("; "))}</td></tr>`).join("")
    + `</tbody></table></div></details>` : "";
  return `<div class="app-qc"><h4>${esc(T("app.qc.title"))}</h4><p class="fine">${esc(T("app.qc.lede"))}</p>${d.planCheck && d.planCheck.repaired ? `<p class="fine">${esc(T("app.qc.repaired", d.planCheck.added || 0))}</p>` : ""}
    ${block(T("app.qc.plan"), planF)}${block(T("app.qc.sections"), secF)}${fixes}${trace}</div>`;
}
// One request before writing: the plan check's gaps that additions can close are sent back to the model once
// (src/org/proposal.js repairPlan). A per-minute limit is waited out like for a part; any other failure leaves the
// plan as it is (its gaps stay listed) and writing goes on.
async function planStep(x, d, msg) {
  if ((d.pv || 0) < PV || (d.planCheck && d.planCheck.repaired) || !((d.planCheck && d.planCheck.findings) || []).some((f) => f.fix)) return d;
  if (Object.values(d.sections || {}).some((s) => s && s.text)) return d;
  for (let attempt = 0, hic = 0; ; attempt++) {
    opState(msg, "generating", T("app.planFixing"));
    try { const r = await api("POST", `/orgs/${msg.orgId}/ideas/${x.id}/proposal/plan`, {}); ST.drafts[x.id] = r.proposal; return r.proposal; }
    catch (e) {
      if (e.message === "ai_busy" && attempt < 4) { for (let s2 = 30; s2 > 0; s2 -= 5) { opState(msg, "generating", T("app.busyWait", s2)); await sleep(5000); } continue; }
      if (serverHiccup(e) && ++hic <= 2) { await retryWait(msg, "generating", 0); continue; }
      opState(msg, "failed", T("app.planFixFail")); await sleep(1500); return d;
    }
  }
}
function viewerHTML(x, tpl, d) {
  const can = premium() && canEdit(), units = unitsOf(tpl, d.plan, d.facts.lang);
  const missing = units.filter((u) => !(d.sections[u.key] && d.sections[u.key].text)).length;
  const checks = checkDraft(d, { rules: epRules(tpl), callMax: d.call && d.call.maxPerProject });
  return `<div class="app-view">
    <div class="oi-row"><button type="button" class="btn cta" data-act="apppdf"><span class="pdf-ic" aria-hidden="true">PDF</span> ${esc(T("app.pdf"))}</button><button type="button" class="btn cta alt" data-act="appdocx">${esc(T("app.docx"))}</button>${missing && can ? `<button type="button" class="btn cta alt" data-act="appcont">${esc(T("app.cont"))}</button>` : ""}</div>
    <p class="note">${esc(tpl.kind === "partb" ? T("app.heNote") : T("app.declaration") + " " + T("app.formLimits"))}</p>
    <h4>${esc(T("app.checks"))}</h4><ul class="app-checks">${checks.map((c) => `<li class="chk-${c.level}">${esc(T("app.chk." + c.key, ...c.args.map(numArg)))}</li>`).join("")}</ul>
    ${qcHTML(d, tpl, units, can)}
    ${tbcListHTML(d, units, can)}
    <div class="app-units">${units.map((u) => unitHTML(u, d, tpl, can)).join("")}</div>
  </div>`;
}
async function loadDraft(x) {
  if (!ST.drafts[x.id]) ST.drafts[x.id] = (await api("GET", `/orgs/${ST.org.id}/ideas/${x.id}/proposal`)).proposal;
  return ST.drafts[x.id];
}
// Writes the parts still missing, one request at a time. A per-minute limit of the free AI tier is waited out (up to four
// times per part); any other error stops the run, and the written parts stay stored.
// The idea's summary of its application (parts written, fingerprint, places to confirm), kept in step with the draft.
function syncDraft(x, d, total) {
  x.proposal = { ...(x.proposal || {}), v: 2, written: Object.values(d.sections).filter((s) => s && s.text).length, hash: draftHash(d), tbc: tbcCount(d), ...(total ? { total } : {}) };
}
// A request the server did not finish (a fresh server instance can run over the free plan's CPU limit) is sent again
// after a short wait, at most twice; the part is written once either way.
const serverHiccup = (e) => !!e && (e.message === "server_error" || [500, 502, 503, 504].includes(e.status)) && !["ai_busy", "ai_unavailable", "ai_resting", "data_unavailable"].includes(e.message);
async function retryWait(msg, state, pct) { for (let s = 6; s > 0; s -= 2) { opState(msg, state, T("app.serverRetry", s), pct); await sleep(2000); } }
async function writeMissing(x, tpl, d, msg) {
  tpl = tplOf(d) || tpl;
  const units = unitsOf(tpl, d.plan, d.facts.lang);
  const todo = units.filter((u) => !(d.sections[u.key] && d.sections[u.key].text));
  let i = units.length - todo.length, hiccups = 0;
  for (const u of todo) {
    i++;
    for (let attempt = 0; ; attempt++) {
      opState(msg, "generating", T("app.writing", i, units.length, unitTitle(u, d)), (100 * (i - 1)) / units.length);
      try {
        const r = await api("POST", `/orgs/${msg.orgId}/ideas/${x.id}/proposal/section`, { key: u.key });
        d.sections[u.key] = r.section; syncDraft(x, d, units.length); hiccups = 0;
        break;
      } catch (e) {
        if (e.message === "ai_busy" && attempt < 4) {
          for (let s = 30; s > 0; s -= 5) { opState(msg, "generating", T("app.busyWait", s), (100 * (i - 1)) / units.length); await sleep(5000); }
          continue;
        }
        if (serverHiccup(e) && (hiccups = (hiccups || 0) + 1) <= 2) { await retryWait(msg, "generating", (100 * (i - 1)) / units.length); continue; }
        opState(msg, "failed", errText(e) + " " + T("app.stopped"));
        return false;
      }
    }
  }
  opState(msg, "completed", T("app.done"));
  return true;
}
function drawApp(card, x, tpl) {
  const body = card.querySelector("[data-appbody]"), d = ST.drafts[x.id];
  tpl = (d && tplOf(d)) || tpl;
  body.innerHTML = ST.appOpen.has(x.id) && d ? viewerHTML(x, tpl, d) : "";
  const ob = card.querySelector('[data-act="appopen"]');
  if (ob) { ob.textContent = T(ST.appOpen.has(x.id) ? "app.hide" : "app.open"); ob.setAttribute("aria-expanded", String(ST.appOpen.has(x.id))); }
  const pw = card.querySelector('[data-act="appopen"] + .fine'); if (pw && d) pw.textContent = T("app.partsWritten", Object.values(d.sections).filter((s) => s && s.text).length);
  if (!d || !ST.appOpen.has(x.id)) return;
  const pdfMsg = card.querySelector("[data-pdfmsg]");
  const dl = async (kind) => {
    opState(pdfMsg, "drawing", "");
    try { await (kind === "docx" ? downloadDocx(d) : downloadAppPdf(d)); opState(pdfMsg, "completed", ""); } catch (e) { opState(pdfMsg, "failed", (e && e.status ? errText(e) : T("pdfFail"))); }
  };
  body.querySelector('[data-act="apppdf"]').addEventListener("click", () => dl("pdf"));
  body.querySelector('[data-act="appdocx"]').addEventListener("click", () => dl("docx"));
  const cont = body.querySelector('[data-act="appcont"]');
  if (cont) cont.addEventListener("click", async () => {
    if (bgBusy("app:" + x.id)) return;
    const task = ideaTask("app", x, "[data-appmsg]"); cont.disabled = true;
    try { const d2 = await planStep(x, d, task); await writeMissing(x, tpl, d2, task); } catch (e) { opState(task, "failed", errText(e)); }
    bgEnd(task);
    drawApp(card, x, tpl); redrawEval(card, x); bgRefresh(card, task.orgId);
  });
  bindTbc(card, x, tpl, d, body);
  bindQcFix(card, x, tpl, d, body);
  body.querySelectorAll(".app-unit").forEach((det) => {
    const key = det.dataset.unit, u = unitsOf(tpl, d.plan, d.facts.lang).find((y) => y.key === key), um = det.querySelector("[data-umsg]");
    const redraw = () => { syncDraft(x, d); const n = document.createElement("div"); n.innerHTML = unitHTML(u, d, tpl, premium() && canEdit()); const fresh = n.firstElementChild; fresh.open = true; det.replaceWith(fresh); drawApp(card, x, tpl); redrawEval(card, x); const again = card.querySelector(`.app-unit[data-unit="${CSS.escape(key)}"]`); if (again) again.open = true; };
    const copy = async (t) => { try { await navigator.clipboard.writeText(t); um.textContent = T("app.copied"); } catch { um.textContent = ""; } };
    det.querySelectorAll("[data-copy]").forEach((b) => b.addEventListener("click", () => copy((d.sections[key].answers || {})[b.dataset.copy] || "")));
    const on = (a, fn) => { const b = det.querySelector(`[data-uact="${a}"]`); if (b) b.addEventListener("click", fn); };
    on("copy", () => copy(d.sections[key].text));
    on("rewrite", async (ev) => {
      const s = d.sections[key];
      if (s && s.text && !confirm(T("app.rewriteWarn"))) return;
      ev.currentTarget.disabled = true; opState(um, "generating", unitTitle(u, d));
      try { d.sections[key] = (await api("POST", `/orgs/${ST.org.id}/ideas/${x.id}/proposal/section`, { key, fresh: !!(s && s.text) })).section; redraw(); }
      catch (e) { opState(um, "failed", errText(e)); ev.currentTarget.disabled = false; }
    });
    on("edit", () => {
      const s = d.sections[key];
      if (tpl.kind === "form") det.querySelectorAll(".a[data-q]").forEach((a) => { a.innerHTML = `<textarea rows="8" data-qedit="${esc(a.dataset.q)}">${esc((s.answers || {})[a.dataset.q] || "")}</textarea>`; });
      else det.querySelector(".a").innerHTML = `<textarea rows="18" data-tedit>${esc(s.text)}</textarea>`;
      const row = det.querySelector('[data-uact="edit"]').parentElement;
      row.innerHTML = `<button type="button" class="btn" data-uact="save">${esc(T("app.save"))}</button><button type="button" class="btn ghost" data-uact="cancel">${esc(T("app.cancel"))}</button><span class="fine" data-umsg role="status"></span>`;
      row.querySelector('[data-uact="cancel"]').addEventListener("click", redraw);
      row.querySelector('[data-uact="save"]').addEventListener("click", async (ev) => {
        const body = tpl.kind === "form" ? { key, answers: Object.fromEntries([...det.querySelectorAll("[data-qedit]")].map((t) => [t.dataset.qedit, t.value])) } : { key, text: det.querySelector("[data-tedit]").value };
        ev.currentTarget.disabled = true;
        try { d.sections[key] = (await api("PATCH", `/orgs/${ST.org.id}/ideas/${x.id}/proposal`, body)).section; redraw(); }
        catch (e) { row.querySelector("[data-umsg]").textContent = errText(e); ev.currentTarget.disabled = false; }
      });
    });
  });
}
// The result of "Fix this" in one line: the counts, then what the guard did (src/org/fixguard.js).
function fixMessage(f) {
  if (!f) return "";
  const g = f.guard || f;
  return [T("app.qc.fixedN", f.before, f.after), g.reverted ? T("app.qc.fixReverted", g.reverted) : "", g.crossing ? T("app.qc.fixCrossing", g.crossing) : "",
    g.unlocated ? T("app.qc.fixUnlocated", g.unlocated) : "", g.introduced ? T("app.qc.fixIntroduced", g.introduced) : ""].filter(Boolean).join(" ");
}
// "Fix this" in the consistency check: one rewrite of a part that corrects the items listed for it, then the check again
// (src/org/proposal.js writeSection with fix). "Undo" puts back the text from before the correction.
function bindQcFix(card, x, tpl, d, body) {
  body.querySelectorAll("[data-qcfix]").forEach((b) => b.addEventListener("click", async () => {
    const key = b.dataset.qcfix, li = b.closest("li"), m = li.querySelector("[data-qcmsg]");
    body.querySelectorAll("[data-qcfix]").forEach((y) => { y.disabled = true; });
    for (let attempt = 0; ; attempt++) {
      opState(m, "generating", T("app.qc.fixing"));
      try {
        const r = await api("POST", `/orgs/${ST.org.id}/ideas/${x.id}/proposal/section`, { key, fix: true });
        d.sections[key] = r.section; syncDraft(x, d); drawApp(card, x, tpl); redrawEval(card, x);
        // a correction that was applied is shown by its own line (fixMessage); the other outcomes are said here once
        const nm = card.querySelector(`[data-qcunit="${CSS.escape(key)}"] [data-qcmsg]`);
        const say = r.notIsolated ? T("app.qc.fixNotFound") : r.skipped ? T("app.qc.fixNone") : r.unchanged ? T("app.qc.fixUnchanged") : "";
        if (nm && say) nm.textContent = say;
        return;
      } catch (e) {
        if (e.message === "ai_busy" && attempt < 4) { for (let s2 = 30; s2 > 0; s2 -= 5) { opState(m, "generating", T("app.busyWait", s2)); await sleep(5000); } continue; }
        if (serverHiccup(e) && attempt < 2) { await retryWait(m, "generating"); continue; }
        opState(m, "failed", errText(e)); body.querySelectorAll("[data-qcfix]").forEach((y) => { y.disabled = false; }); return;
      }
    }
  }));
  body.querySelectorAll("[data-qcundo]").forEach((b) => b.addEventListener("click", async () => {
    const key = b.dataset.qcundo, prev = d.sections[key] && d.sections[key].prev;
    if (!prev) return;
    b.disabled = true;
    try {
      // the server puts back the text it kept, exactly, and drops the correction's record (no Undo link afterwards)
      const r = await api("PATCH", `/orgs/${ST.org.id}/ideas/${x.id}/proposal`, { key, undo: true });
      d.sections[key] = r.section; syncDraft(x, d); drawApp(card, x, tpl); redrawEval(card, x);
    } catch (e) { b.disabled = false; b.textContent = errText(e); }
  }));
}
// The list of places to fill in: open a place in its part, fill it in, or jump from a marker in the text to the list.
function bindTbc(card, x, tpl, d, body) {
  const units = unitsOf(tpl, d.plan, d.facts.lang);
  const list = body.querySelector("#tbc-list");
  if (list) list.addEventListener("toggle", () => { ST.tbcShut = ST.tbcShut || new Set(); if (list.open) ST.tbcShut.delete(d.at); else ST.tbcShut.add(d.at); });
  const open = (key, q, i) => {
    const det = body.querySelector(`.app-unit[data-unit="${CSS.escape(key)}"]`); if (!det) return;
    det.open = true;
    const mk = det.querySelector(`#${CSS.escape(`tbc-${key}-${q || "t"}-${i}`)}`) || det;
    mk.scrollIntoView({ behavior: "smooth", block: "center" });
    mk.classList.remove("flash"); void mk.offsetWidth; mk.classList.add("flash");
  };
  body.querySelectorAll("#tbc-list li[data-place]").forEach((li) => {
    const [key, q, i] = li.dataset.place.split("|");
    const inp = li.querySelector("input"), btn = li.querySelector("[data-tbcsave]"), m = li.querySelector("[data-tbcmsg]");
    li.querySelector("[data-tbcgo]").addEventListener("click", () => (inp ? focusField(inp) : open(key, q, +i)));
    const show = li.querySelector("[data-tbcshow]"); if (show) show.addEventListener("click", () => open(key, q, +i));
    if (!btn) return;
    const save = async () => {
      const v = inp.value.trim();
      if (!v) { m.textContent = T("app.tbcEmpty"); inp.focus(); return; }
      const s = d.sections[key], u = units.find((y) => y.key === key);
      const payload = q && u && u.questions ? { key, answers: { ...(s.answers || {}), [q]: fillPlace((s.answers || {})[q], +i, v) } } : { key, text: fillPlace(s.text, +i, v) };
      btn.disabled = true; inp.disabled = true;
      try {
        d.sections[key] = (await api("PATCH", `/orgs/${ST.org.id}/ideas/${x.id}/proposal`, payload)).section;
        syncDraft(x, d);
        const keep = body.querySelector("#tbc-list") ? window.scrollY : null;
        drawApp(card, x, tpl); redrawEval(card, x);
        if (keep !== null) window.scrollTo({ top: keep });
        const next = card.querySelector("#tbc-list li input"); if (next) next.focus({ preventScroll: true });
        else { const msg = card.querySelector("[data-appmsg]"); if (msg) opState(msg, "completed", T("app.tbcDone")); }
      } catch (e) { m.textContent = errText(e); btn.disabled = false; inp.disabled = false; }
    };
    btn.addEventListener("click", save);
    inp.addEventListener("keydown", (ev) => { if (ev.key === "Enter") { ev.preventDefault(); save(); } });
  });
  // a marker in the text leads back to its row in the list
  body.querySelectorAll("mark[data-tbcmark]").forEach((mk) => {
    const go = () => { const li = body.querySelector(`#tbc-list li[data-place="${CSS.escape(mk.dataset.tbcmark)}"]`); if (!li) return; if (list) list.open = true; li.scrollIntoView({ behavior: "smooth", block: "center" }); const inp = li.querySelector("input"); if (inp) inp.focus({ preventScroll: true }); };
    mk.addEventListener("click", go); mk.addEventListener("keydown", (ev) => { if (ev.key === "Enter") go(); });
  });
}
function bindApp(card, x) {
  const tpl = appTpl(x), box = card.querySelector("[data-app]");
  if (!tpl || !box) return;
  const body = box.querySelector("[data-appbody]"), msg = box.querySelector("[data-appmsg]");
  const showForm = (prev) => {
    body.innerHTML = factsForm(x, tpl, prev);
    const form = body.querySelector("[data-appform]");
    body.querySelector('[data-act="appcancel"]').addEventListener("click", () => { body.innerHTML = ""; drawApp(card, x, tpl); });
    form.addEventListener("input", () => factsWarn(form, x, tpl));
    factsWarn(form, x, tpl);
    bindPartnerFinder(form, x);
    form.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const ws = factsWarn(form, x, tpl);
      if (ws.length && !confirm(T("app.warnConfirm", ws.map((w) => "- " + T("app.warn." + w.key, ...w.args.map(numArg))).join("\n")))) return;
      const btn = form.querySelector('[type="submit"]'); btn.disabled = true;
      const task = ideaTask("app", x, "[data-appmsg]");
      opState(task, "generating", T("app.planning"));
      try {
        const r = await api("POST", `/orgs/${task.orgId}/ideas/${x.id}/proposal`, { facts: readFacts(form), lang: L() });
        ST.drafts[x.id] = r.proposal; x.proposal = { v: 2, at: r.proposal.at, template: r.proposal.template, written: 0, total: (r.units || []).length, hash: draftHash(r.proposal), tbc: 0 };
        x.evaluations = {}; redrawEval(card, x);
        ST.appOpen.add(x.id);
        const head = box.querySelector('[data-act="appstart"]');
        if (head) head.outerHTML = `<button type="button" class="btn pdf cta alt" data-act="appopen" aria-expanded="true">${esc(T("app.hide"))}</button><span class="fine">${esc(T("app.partsWritten", 0))}</span>`;
        bindOpen();
        body.innerHTML = "";
        await planStep(x, ST.drafts[x.id], task);
        await writeMissing(x, tpl, ST.drafts[x.id], task);
        bgEnd(task);
        drawApp(card, x, tpl); redrawEval(card, x); bgRefresh(card, task.orgId);
      } catch (e) { opState(task, "failed", errText(e)); bgEnd(task); btn.disabled = false; }
    });
    form.scrollIntoView({ behavior: "smooth", block: "nearest" });
  };
  const start = box.querySelector('[data-act="appstart"]');
  if (start) start.addEventListener("click", () => showForm(null));
  const again = box.querySelector('[data-act="appagain"]');
  if (again) again.addEventListener("click", async () => {
    if (!confirm(T("app.againWarn"))) return;
    try { const d = await loadDraft(x); ST.appOpen.delete(x.id); drawApp(card, x, tpl); showForm(d.gp === GATE_POLICY_PAGE ? d.facts : null); } catch (e) { opState(msg, "failed", errText(e)); }
  });
  const bindOpen = () => {
    const ob = box.querySelector('[data-act="appopen"]');
    if (!ob || ob._bound) return; ob._bound = true;
    ob.addEventListener("click", async () => {
      if (ST.appOpen.has(x.id)) { ST.appOpen.delete(x.id); drawApp(card, x, tpl); return; }
      opState(msg, "reading", "");
      try { await loadDraft(x); ST.appOpen.add(x.id); opState(msg, "idle"); drawApp(card, x, tpl); } catch (e) { opState(msg, "failed", errText(e)); }
    });
  };
  bindOpen();
  if (ST.appOpen.has(x.id) && ST.drafts[x.id]) drawApp(card, x, tpl);
}

const appFile = (d, ext) => fileSafe((d.plan && (d.plan.acronym || d.plan.title)) || "application") + "-" + (d.template || "app") + "." + ext;
async function downloadAppPdf(d) {
  const pm = await loadPdfMake();
  await new Promise((res, rej) => { try { pm.createPdf(appPdfDoc(d, docL(d.facts.lang), fmtInt)).download(appFile(d, "pdf"), res); } catch (e) { rej(e); } });
}
async function downloadDocx(d) {
  if (!window.docx) await EC.loadScript(DOCXJS);
  const X = window.docx, L2 = docL(d.facts.lang), model = documentModel(d, L2), kids = [];
  const BLUE = "1F4E79", MUTED = "5B6573";
  const runs = (text, o = {}) => tbcSplit(String(text ?? "")).map((x) => new X.TextRun({ text: x.text, bold: o.bold || x.tbc, italics: o.italics, size: o.size, color: o.color, ...(x.tbc ? { highlight: "yellow" } : {}) }));
  const P = (text, o = {}) => new X.Paragraph({ children: runs(text, o), spacing: { after: o.after ?? 120, before: o.before }, heading: o.heading, ...(o.pageBreak ? { pageBreakBefore: true } : {}) });
  const pushText = (t) => { for (const x of textParts(t)) { if (x.ul) x.ul.forEach((li) => kids.push(new X.Paragraph({ children: runs(li), bullet: { level: 0 }, spacing: { after: 60 } }))); else kids.push(P(x.p)); } };
  const none = { style: X.BorderStyle.NONE, size: 0, color: "FFFFFF" }, thin = { style: X.BorderStyle.SINGLE, size: 4, color: "D5DCE6" };
  const tCell = (c, o = {}) => new X.TableCell({ children: [P(c && typeof c === "object" ? c.text : c, { size: o.size || 18, bold: o.bold, color: o.color, after: 40 })], columnSpan: c && typeof c === "object" && c.colSpan ? c.colSpan : undefined,
    shading: o.fill ? { fill: o.fill, type: X.ShadingType.CLEAR, color: "auto" } : undefined, margins: { top: 60, bottom: 60, left: 90, right: 90 } });
  const table = (b) => {
    const rows = [new X.TableRow({ tableHeader: true, children: b.table.head.map((h) => tCell(h, { bold: true, fill: BLUE, color: "FFFFFF" })) })];
    b.table.rows.forEach((r, ri) => { const cells = []; let skip = 0; for (const c of r) { if (skip) { skip--; continue; } if (c && typeof c === "object" && c.colSpan) skip = c.colSpan - 1; cells.push(tCell(c, ri % 2 ? { fill: "F3F6FA" } : {})); } rows.push(new X.TableRow({ children: cells, cantSplit: true })); });
    return new X.Table({ rows, width: { size: 100, type: X.WidthType.PERCENTAGE }, borders: { top: none, bottom: thin, left: none, right: none, insideHorizontal: thin, insideVertical: none } });
  };
  for (const b of model) {
    if (b.cover) {
      const c = b.cover;
      kids.push(P(c.kicker, { bold: true, color: BLUE, size: 20, after: 240 }));
      kids.push(new X.Paragraph({ children: [new X.TextRun({ text: c.title, bold: true, size: 48, color: "1D2430" })], spacing: { after: 200 } }));
      if (c.acronym) kids.push(new X.Paragraph({ children: [new X.TextRun({ text: " " + c.acronym + " ", bold: true, size: 24, color: "FFFFFF", shading: { fill: BLUE, type: X.ShadingType.CLEAR, color: "auto" } })], spacing: { after: 400 } }));
      kids.push(new X.Table({ rows: c.rows.map(([k, v]) => new X.TableRow({ children: [tCell(k, { bold: true, color: MUTED, size: 19 }), tCell(v, { size: 20 })] })), width: { size: 100, type: X.WidthType.PERCENTAGE },
        columnWidths: [2600, 6400], borders: { top: none, bottom: thin, left: none, right: none, insideHorizontal: thin, insideVertical: none } }));
      kids.push(P("", { after: 400 }), P(c.note, { italics: true, size: 18, color: MUTED }));
      kids.push(new X.Paragraph({ children: [new X.PageBreak()] }));
    } else if (b.h) {
      const lvl = [null, X.HeadingLevel.TITLE, X.HeadingLevel.HEADING_1, X.HeadingLevel.HEADING_2, X.HeadingLevel.HEADING_3, X.HeadingLevel.HEADING_4][b.h];
      kids.push(new X.Paragraph({ children: [new X.TextRun({ text: b.text })], heading: lvl, spacing: { before: b.h === 2 ? 360 : 200, after: 120 }, ...(b.h === 2 ? { border: { bottom: { style: X.BorderStyle.SINGLE, size: 8, color: BLUE, space: 4 } } } : {}) }));
    } else if (b.meta) b.meta.forEach((m) => kids.push(P(m, { size: 18, color: MUTED, after: 40 })));
    else if (b.note) kids.push(new X.Paragraph({ children: runs(b.note, { italics: true, size: 18, color: MUTED }), shading: { fill: "F6F2E7", type: X.ShadingType.CLEAR, color: "auto" }, border: { left: { style: X.BorderStyle.SINGLE, size: 18, color: "C9A227", space: 6 } }, spacing: { after: 160 } }));
    else if (b.p !== undefined) { if (b.missing) kids.push(P(b.p, { italics: true, color: "777777" })); else pushText(b.p); }
    else if (b.qa !== undefined) {
      kids.push(P(b.qa, { bold: true, size: 20, color: BLUE, after: 60, before: 120 }));
      if (b.text) pushText(b.text); else kids.push(P(L2.tbc, { italics: true, color: "777777" }));
      kids.push(P(`${fmtInt(String(b.text || "").length, d.facts.lang)} ${L2.characters}`, { size: 16, color: "8A929D", after: 200 }));
    } else if (b.table) kids.push(table(b), P(""));
    else if (b.gantt) {
      const cols = ganttCols(b.gantt.months);
      const rows = [new X.TableRow({ children: [tCell(""), ...cols.map((c) => tCell(c.label, { size: 12, color: MUTED }))] }), ...b.gantt.rows.map((r) => new X.TableRow({ children: [tCell(r.label, { bold: true, size: 16 }), ...cols.map((c) => tCell("", c.to >= r.start && c.from <= r.end ? { fill: BLUE } : {}))] }))];
      kids.push(new X.Table({ rows, width: { size: 100, type: X.WidthType.PERCENTAGE } }), P(""));
    }
  }
  const acr = (d.plan && d.plan.acronym) || "", callId = (d.call && d.call.id) || "";
  const doc = new X.Document({ creator: "Eligible Calls", title: toLatin((d.plan && d.plan.title) || "Application"),
    styles: { default: { document: { run: { font: "Calibri", size: 22, color: "1D2430" }, paragraph: { spacing: { line: 288 } } } },
      paragraphStyles: [1, 2, 3, 4].map((n) => ({ id: "Heading" + n, name: "Heading " + n, basedOn: "Normal", next: "Normal", quickFormat: true,
        run: { font: "Calibri", bold: true, size: [0, 30, 24, 21, 20][n], color: n === 2 ? "1D2430" : BLUE } })) },
    sections: [{ properties: { titlePage: true },
      headers: { default: new X.Header({ children: [new X.Paragraph({ children: [new X.TextRun({ text: acr || toLatin((d.plan && d.plan.title) || ""), bold: true, color: BLUE, size: 16 }), new X.TextRun({ text: "\t" + callId, color: MUTED, size: 16 })], tabStops: [{ type: X.TabStopType.RIGHT, position: 9000 }] })] }), first: new X.Header({ children: [] }) },
      footers: { default: new X.Footer({ children: [new X.Paragraph({ children: [new X.TextRun({ text: "Eligible Calls · " + L2.footer, color: "8A929D", size: 15 }), new X.TextRun({ children: ["\t", X.PageNumber.CURRENT, " / ", X.PageNumber.TOTAL_PAGES], color: "8A929D", size: 15 })], tabStops: [{ type: X.TabStopType.RIGHT, position: 9000 }] })] }) },
      children: kids }] });
  const blob = await X.Packer.toBlob(doc);
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = appFile(d, "docx"); document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
// Premium access card: what the user can do now, how to ask for access, and where the request stands.
function paywallHTML(a, set) {
  if (!a || a.active) return a && a.active && a.request && a.request.expiresAt ? `<p class="fine">${esc(T("premiumUntil", fmtTime(a.request.expiresAt)))}</p>` : "";
  const st = a.status, rq = a.request;
  const plans = (set && set.plans) || [];
  const open = st === "pending_payment" || st === "payment_submitted";
  let body = "";
  if (st === "payment_submitted") body = `<p class="note ok">${esc(T("pwPaid", fmtTime(rq.paidAt || rq.updatedAt)))}</p>`;
  else if (st === "pending_payment") body = `<p class="note">${esc(T("pwSent", fmtTime(rq.requestedAt)))}</p>
      ${set.paymentInstructions ? `<div class="pw-pay"><h3>${esc(T("pwHowPay"))}</h3><p>${esc(set.paymentInstructions)}</p></div>` : `<p class="fine">${esc(T("pwNoInstructions"))}</p>`}
      <form class="oi-row" id="pwPaid"><div class="fld"><label for="pwRef">${esc(T("pwRef"))}</label><input type="text" id="pwRef" maxlength="200"></div><button class="btn" type="submit">${esc(T("pwPaidBtn"))}</button></form>`;
  else body = `${["rejected", "revoked", "expired"].includes(st) ? `<p class="note warn">${esc(T("pwStatus." + st))}${rq && rq.adminNote ? ": " + esc(rq.adminNote) : ""}</p>` : ""}
      <div class="pw-plans">${plans.map((pl, i) => `<label class="pw-plan"><input type="radio" name="pwPlan" value="${esc(pl.id)}"${i === 0 ? " checked" : ""}><span><b>${esc(pl.name)}</b>${pl.price ? ` · ${esc(pl.price)}` : ""}${pl.description ? `<span class="fine">${esc(pl.description)}</span>` : ""}</span></label>`).join("")}</div>
      <div class="oi-row"><button class="btn" type="button" id="pwAsk">${esc(T("pwAsk"))}</button></div>`;
  return `<section class="oi-card paywall" id="oiPaywall"><h2>${esc(T(a.freeLeft > 0 ? "pwTitleFree" : "pwTitle"))}</h2>
    <p>${esc(a.freeLeft > 0 ? T("pwFreeLeft", a.freeLeft) : T("pwLede"))}</p>${open || a.freeLeft === 0 || ["rejected", "revoked", "expired"].includes(st) ? body : `<details><summary>${esc(T("pwAskEarly"))}</summary>${body}</details>`}
    <div role="status" id="pwMsg"></div></section>`;
}
// Project Generator (site/org/projects.js): "Develop my idea" and each project's workspace; made on first use, when
// every helper it is given exists.
let PG = null;
const pg = () => PG || (PG = makeProjects({ bgStart, bgEnd, bgBusy, ownOrgName, api, esc, L, ST, EC, assess, opState, errText, statusBadge, scoreNum, scoreMeter, roleLine, codeText, fmtTime, canEdit, refresh, go, readDocument, trs, matchProfile, assessOpts, activeCalls }));
async function secIdeas(arg) {
  if (arg === "mine") return `<h1>${esc(T("ideasTitle"))}</h1>${pg().modeTabs("own")}<p class="lede">${esc(pg().P("ownLede"))}</p>${await pg().listHTML()}`;
  if (arg && arg.startsWith("p/")) return await pg().workspaceHTML(arg.split("/")[1]);
  const org = ST.org, p = org.profile;
  let ideas = []; try { ideas = (await api("GET", `/orgs/${org.id}/ideas`)).ideas; } catch { /* shown empty */ }
  try { const a = await api("GET", "/access"); ST.me.access = a; ST.accessSet = a.settings; } catch { /* keeps the access from /me */ }
  const acc = ST.me.access || { active: false, freeLeft: 0, status: "none" };
  const canGen = acc.active || acc.freeLeft > 0;
  if (!stillOpen(org.id)) return "";
  ST.ideas = ideas;
  try { await loadCriteria(); await loadGuides(ideas.map((x) => x.callId)); } catch { /* the evaluation box says the criteria are unavailable */ }
  await loadFormsIdx(); await loadForms();
  ST.compare = new Set([...(ST.compare || [])].filter((id) => ideas.some((x) => x.id === id)));
  const res = results(); let cands = ideaCandidates();
  // "Generate project idea" on a call's page (#org/<id>/ideas/gen/<call id>): that call alone is selected, also when it
  // is not on the shortlist, and generation starts once the page is drawn (afterRender.ideas). An ineligible call is
  // not offered.
  const want = arg && arg.startsWith("gen/") ? arg.slice(4) : null;
  const wanted = want ? res.find((r) => r.callId === want && r.status !== "ineligible") : null;
  if (wanted && !cands.some((r) => r.callId === want)) cands = [wanted, ...cands];
  ST.autoGen = wanted && canEdit() ? want : null;
  ST.genNotOpen = !!want && !wanted;
  // Keep the member's choice while it still matches the shortlist; otherwise start from the most compatible calls.
  const weak = new Set();
  if (!stillOpen(org.id)) return "";
  const keep = ST.ideaPick && ST.ideaPickOrg === org.id ? [...ST.ideaPick].filter((id) => cands.some((r) => r.callId === id)) : [];
  ST.ideaPick = new Set(wanted ? [want] : keep.length ? keep : cands.filter((r) => !weak.has(r.callId)).slice(0, IDEA_CALLS).map((r) => r.callId)); ST.ideaPickOrg = org.id;
  ST.ideaCands = cands;
  // Ideas with a written proposal come first, then the latest suggestions, then saved ideas; the list of calls to
  // generate from follows them, so what was generated is never under it.
  const written = ideas.filter((x) => x.proposal);
  const sugg = ideas.filter((x) => !x.proposal && x.status !== "saved").sort((a, b) => a.rank - b.rank), saved = ideas.filter((x) => !x.proposal && x.status === "saved");
  const ready = ideaReady(p), note = ST.ideaNote && (!ST.ideaNote.orgId || ST.ideaNote.orgId === org.id), genMsg = '<div id="oiGenMsg" role="status"></div>';
  const list = (id, key, rows) => (rows.length ? `<h2 class="idea-h" id="${id}">${esc(T(key))} (${rows.length})</h2><div class="match-list">${rows.map((x) => ideaCard(x, res)).join("")}</div>` : "");
  return `<h1>${esc(T("ideasTitle"))}</h1>${pg().modeTabs("gen")}<p class="lede">${esc(T("ideasLede"))}</p>
    ${!canEdit() ? `<p class="note">${esc(T("ideasViewerNote"))}</p>` : ""}
    ${ST.genNotOpen ? `<p class="note warn">${esc(T("genIdeaNotOpen"))}</p>` : ""}
    ${note ? genMsg : ""}
    ${canEdit() && ideas.length ? `<p class="idea-jump"><button type="button" class="btn ghost" data-act="topick">${esc(T("ideasMore"))} ↓</button></p>` : ""}
    ${list("oiWritten", "ideasWritten", written)}
    ${list("oiNew", "ideasSuggested", sugg)}
    ${list("oiSaved", "ideasSaved", saved)}
    ${!ideas.length ? `<h2 class="idea-h">${esc(T("ideasSuggested"))}</h2><p class="fine">${esc(T("ideasNone"))}</p>` : ""}
    ${canEdit() ? `<section class="oi-card"><h2>${esc(T("ideasPick"))}</h2>
      ${!ready ? `<p class="note warn">${esc(T("ideasNeed"))} <a href="#org/${org.id}/profile">${esc(T("fillProfile"))}</a></p>` : ""}
      ${cands.length ? `<p class="fine">${esc(T("ideasPickNote", IDEA_CALLS))}</p><div class="idea-picks">${cands.map((r) => `<label class="opt"><input type="checkbox" data-pick="${esc(r.callId)}"${ST.ideaPick.has(r.callId) ? " checked" : ""}><span>${trs(r.call.title)} <span class="fine">· ${esc((EC.P[r.call.programme] || {}).short || r.call.programme)}</span>${weak.has(r.callId) ? ` <span class="fine warn">· ${esc(T("pickBelow"))}</span>` : ""}</span>${scoreNum(r.score)}</label>`).join("")}</div>
        <div class="oi-row"><button type="button" class="btn cta" id="oiGen"${ready && ST.ideaPick.size && canGen ? "" : " disabled"}>${esc(T(ideas.length ? "ideasRegenerate" : "ideasGenerate"))}</button><span class="fine">${esc(T("ideasUse"))}</span></div>${note ? "" : genMsg}<div id="oiEvalMsg" role="status"></div>`
        : `<p class="note">${esc(T("ideasNoCalls"))} <a href="#org/${org.id}/matching/all">${esc(T("openMatching"))} →</a></p>`}</section>` : ""}
    ${canEdit() ? paywallHTML(acc, ST.accessSet) : ""}
    ${ideas.length >= 2 ? `<section class="oi-card"><h2>${esc(T("compareTitle"))}</h2><div id="oiCmp">${compareHTML(ideas, res)}</div></section>` : ""}`;
}
// Evaluates the full application one award criterion at a time (one request each, so the text fits the free AI tier's
// per-minute limit); a per-minute limit is waited out. The server returns the whole evaluation with the last criterion.
async function runEvaluation(x, m) {
  const rb = ideaRubric(x), run = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const crits = rb && rb.criteria ? rb.criteria : [null];
  let r = null, cached = true;
  for (let i = 0; i < crits.length; i++) {
    const c = crits[i];
    for (let attempt = 0; ; attempt++) {
      opState(m, "analysing", c ? T("evCrit", i + 1, crits.length, crName(c.name)) : T("evBusy"), (100 * i) / crits.length);
      // fallback: after two waits for the main model, a weaker model may score the criterion (Erasmus+ evaluations wait first).
      try { r = await api("POST", `/orgs/${m.orgId}/ideas/${x.id}/evaluate`, { lang: L(), run, ...(c ? { criterion: c.id } : {}), ...(attempt >= 2 ? { fallback: true } : {}) }); break; }
      catch (e) {
        if (e.message === "ai_busy" && attempt < 4) { for (let s = 30; s > 0; s -= 5) { opState(m, "analysing", T("app.busyWait", s), (100 * i) / crits.length); await sleep(5000); } continue; }
        if (serverHiccup(e) && attempt < 2) { await retryWait(m, "analysing", (100 * i) / crits.length); continue; }
        throw e;
      }
    }
    if (!r.cached) cached = false;
  }
  if (!r || !r.evaluation) throw new Error("ai_bad_answer");
  x.evaluations = { ...(x.evaluations || {}), [r.evaluation.key]: r.evaluation }; ST.evalSel[x.id] = r.evaluation.key;
  r.evaluation._cached = cached;
  return r.evaluation;
}
// Rewrites the parts behind the criteria that lost points with the evaluator's comments (the server reads the stored
// evaluation), then the summary, then evaluates again.
async function improveApplication(card, x, m) {
  const d = await loadDraft(x), tpl = tplOf(d) || appTpl(x), before = ideaEval(x);
  const units = unitsOf(tpl, d.plan, d.facts.lang);
  const keys = new Set((before.criteria || []).filter((c) => c.score < c.max || (c.fixes || []).length).flatMap((c) => c.units || []));
  const todo = units.filter((u) => keys.has(u.key)).map((u) => [u, { improve: true }]);
  if (todo.length) for (const u of units.filter((y) => y.summary || y.english || y.id === "sum")) todo.push([u, { fresh: true }]);
  for (let i = 0; i < todo.length; i++) {
    const [u, flags] = todo[i];
    for (let attempt = 0; ; attempt++) {
      opState(m, "generating", T("evImproving", i + 1, todo.length, unitTitle(u, d)), (100 * i) / (todo.length + 1));
      try { const r = await api("POST", `/orgs/${m.orgId}/ideas/${x.id}/proposal/section`, { key: u.key, ...flags }); d.sections[u.key] = r.section; break; }
      catch (e) {
        if (e.message === "ai_busy" && attempt < 4) { for (let s = 30; s > 0; s -= 5) { opState(m, "generating", T("app.busyWait", s)); await sleep(5000); } continue; }
        if (serverHiccup(e) && attempt < 2) { await retryWait(m, "generating"); continue; }
        e.improveStop = true; throw e;
      }
    }
  }
  syncDraft(x, d);
  if (ST.appOpen.has(x.id)) drawApp(card, x, tpl);
  const after = await runEvaluation(x, m);
  return { before: before.total, after: after.total, max: after.max };
}
// Evaluation box of one idea card: switch between stored evaluations, evaluate, improve, redraw in place.
function redrawEval(card, x) {
  const box = card && card.querySelector(".ev-box"); if (!box) return;
  const open = box.open, nb = document.createElement("div"); nb.innerHTML = evalBox(x);
  const fresh = nb.firstElementChild; if (!fresh) return;
  fresh.open = open || fresh.open; box.replaceWith(fresh); bindEval(card, x);
}
function bindEval(card, x) {
  const id = x.id, box = card.querySelector(".ev-box"); if (!box) return;
  const sel = box.querySelector("[data-evsel]"), btn = box.querySelector('[data-act="evaluate"]'), m = box.querySelector("[data-evmsg]");
  const imp = box.querySelector('[data-act="evimprove"]'), im = box.querySelector("[data-evimsg]");
  if (sel) sel.addEventListener("change", () => { ST.evalSel[id] = sel.value; redrawEval(card, x); });
  const gt = box.querySelector('[data-act="gotbc"]');
  if (gt) gt.addEventListener("click", async () => {
    try { await loadDraft(x); } catch (e) { gt.textContent = errText(e); return; }
    ST.appOpen.add(x.id); drawApp(card, x, appTpl(x));
    const list = card.querySelector("#tbc-list"); if (list) { list.open = true; focusField(list.querySelector("li input") || list); }
  });
  const lock = (on) => { [btn, imp].forEach((b) => { if (b) b.disabled = on; }); };
  if (btn) btn.addEventListener("click", async () => {
    if (bgBusy("eval:" + id)) return;
    lock(true);
    const task = ideaTask("eval", x, "[data-evmsg]");
    try {
      const ev = await runEvaluation(x, task); opState(task, "completed", T(ev._cached ? "evSame" : "evDone")); bgEnd(task);
      redrawEval(card, x);
      const nm = card.querySelector("[data-evmsg]"); if (nm) { nm.className = "fine ok"; nm.textContent = T(ev._cached ? "evSame" : "evDone"); }
      bgRefresh(card, task.orgId);
    } catch (e) { opState(task, "failed", errText(e)); bgEnd(task); opState(m, "failed", errText(e)); lock(false); }
  });
  if (imp) imp.addEventListener("click", async () => {
    if (bgBusy("eval:" + id)) return;
    lock(true);
    const task = ideaTask("eval", x, "[data-evimsg]");
    try {
      const r = await improveApplication(card, x, task), done = T("evImproved", ptsTxt(r.before), ptsTxt(r.after), ptsTxt(r.max));
      opState(task, "completed", done); bgEnd(task); redrawEval(card, x);
      const nm = card.querySelector("[data-evmsg]"); if (nm) { nm.className = "fine ok"; nm.textContent = done; }
      bgRefresh(card, task.orgId);
    } catch (e) { const why = errText(e) + (e && e.improveStop ? " " + T("evImproveStop") : ""); opState(task, "failed", why); bgEnd(task); opState(im, "failed", why); lock(false); }
  });
}
afterRender.ideas = (arg) => {
  if (arg === "mine") return pg().bindList();
  if (arg && arg.startsWith("p/")) return pg().bindWorkspace(arg.split("/")[1], arg.split("/")[2] === "q");
  pg().bindFromIdea();
  const org = ST.org;
  document.querySelectorAll('[data-act="explain"]').forEach((b) => b.addEventListener("click", async () => {
    const card = b.closest("[data-idea]"), x = (ST.ideas || []).find((i) => i.id === card.dataset.idea), m = card.querySelector("[data-exmsg]");
    b.disabled = true; opState(m, "analysing");
    try {
      const r = await api("POST", `/orgs/${org.id}/ideas/${x.id}/fit-explanation`, { lang: L() });
      if (r.idea) Object.assign(x, r.idea); else x.idea.fit = { ...(x.idea.fit || {}), explanation: r.explanation };
      refresh();
    } catch (e) { opState(m, "failed", errText(e)); b.disabled = false; }
  }));
  document.querySelectorAll("[data-pick]").forEach((cb) => cb.addEventListener("change", () => {
    if (cb.checked && ST.ideaPick.size >= IDEA_CALLS) { cb.checked = false; return; }
    cb.checked ? ST.ideaPick.add(cb.dataset.pick) : ST.ideaPick.delete(cb.dataset.pick);
    const g = document.getElementById("oiGen"); if (g) g.disabled = !ST.ideaPick.size || !ideaReady(org.profile);
  }));
  const gen = document.getElementById("oiGen");
  if (gen) gen.addEventListener("click", async () => {
    const msg = document.getElementById("oiGenMsg");
    const cands = (ST.ideaCands || ideaCandidates()).filter((r) => ST.ideaPick.has(r.callId)).map((r) => ({ id: r.callId, score: r.score, status: r.status, band: r.band }));
    if (bgBusy("ideas:" + org.id)) return;
    gen.parentElement.after(msg); // progress shows beside the button that was pressed
    const task = bgStart("ideas:" + org.id, { orgId: org.id, orgName: ownOrgName(), name: T("ideasTitle"), href: `#org/${org.id}/ideas`, skel: cands.length,
      find: () => (location.hash === `#org/${org.id}/ideas` ? document.getElementById("oiGenMsg") : null),
      hold: () => {
        const m2 = document.getElementById("oiGenMsg");
        if (m2 && !document.querySelector(".skel-list")) m2.insertAdjacentHTML("afterend", ideaSkeletons(cands.length));
        return [document.getElementById("oiGen"), ...document.querySelectorAll("[data-pick]")];
      } });
    opState(task, "generating", T("ideasBusy"));
    try {
      // Remediation 12 (review F-13): the same request keeps its key until a definite answer, so a retry after a lost
      // answer or a server error returns the stored result instead of a second generation; another selection is another key.
      const sig = org.id + "|" + cands.map((c) => c.id).join(",") + "|" + L();
      if (!ST.ideasKey || ST.ideasKey.sig !== sig) ST.ideasKey = { sig, key: "ideas" + Math.random().toString(36).slice(2, 14) };
      let r;
      try { r = await api("POST", `/orgs/${org.id}/ideas`, { candidates: cands, lang: L(), requestKey: ST.ideasKey.key }); ST.ideasKey = null; }
      catch (e) { if (e.status && e.status < 500) ST.ideasKey = null; throw e; }
      const miss = (r.missing || []).map((x) => ({ title: x.title || x.callId, why: T("ideaWhy." + x.why) }));
      ST.ideaNote = { ok: r.generated > 0 && !miss.length, text: r.generated ? T("ideasDone", r.generated, cands.length - miss.length) : T("ideasZero"), miss };
      ST.ideaNote.orgId = org.id;
      opState(task, "completed", ST.ideaNote.text);
      await loadMe(true);
      ST.lastIdeaNote = null;
      document.querySelectorAll(".skel-list").forEach((el) => el.remove());
      const here = !!task.find(); ST.toNew = r.generated > 0; bgEnd(task);
      if (here) refresh();
    } catch (e) {
      opState(task, "failed", errText(e)); bgEnd(task);
      document.querySelectorAll(".skel-list").forEach((el) => el.remove());
      const g = document.getElementById("oiGen"); if (g) g.disabled = false;
    }
  });
  // Started from a call's page: the address becomes the plain Project Generator one first, so drawing the page again
  // after the ideas arrive does not start another run.
  if (ST.autoGen) {
    ST.autoGen = null;
    history.replaceState(null, "", `#org/${org.id}/ideas`);
    if (gen && !gen.disabled) { gen.scrollIntoView({ block: "center" }); gen.click(); }
  }
  if (ST.ideaNote && (!ST.ideaNote.orgId || ST.ideaNote.orgId === org.id)) {
    const m = document.getElementById("oiGenMsg"), n = ST.ideaNote;
    ST.lastIdeaNote = n;
    if (m) {
      m.className = n.ok ? "note ok" : "note warn";
      m.innerHTML = `<p>${esc(n.text)}</p>` + (n.miss.length ? `<p>${esc(T("ideasMissing"))}</p><ul>${n.miss.map((x) => `<li><b>${trs(x.title)}</b>: ${esc(x.why)}</li>`).join("")}</ul><p class="fine">${esc(T("ideasRetry"))}</p>` : "");
    }
    ST.ideaNote = null;
  }
  const pwMsg = document.getElementById("pwMsg");
  const pwDo = async (path, body) => {
    opState(pwMsg, "saving");
    try { const a = await api("POST", path, body); ST.me.access = a; ST.pwNote = T(path.endsWith("payment") ? "pwPaidDone" : "pwAskDone"); refresh(); }
    catch (e) { pwMsg.className = "note err"; pwMsg.textContent = errText(e); }
  };
  const ask = document.getElementById("pwAsk");
  if (ask) ask.addEventListener("click", () => { const pl = document.querySelector('input[name="pwPlan"]:checked'); pwDo("/access/request", { plan: pl ? pl.value : undefined, orgId: org.id }); });
  const paid = document.getElementById("pwPaid");
  if (paid) paid.addEventListener("submit", (ev) => { ev.preventDefault(); pwDo("/access/payment", { reference: document.getElementById("pwRef").value }); });
  if (ST.pwNote && pwMsg) { pwMsg.className = "note ok"; pwMsg.textContent = ST.pwNote; ST.pwNote = null; }
  document.querySelectorAll("[data-pw]").forEach((a) => a.addEventListener("click", (ev) => { ev.preventDefault(); const c = document.getElementById("oiPaywall"); if (c) { c.querySelectorAll("details").forEach((d) => (d.open = true)); c.scrollIntoView({ behavior: "smooth", block: "start" }); } }));
  if (arg === "saved") { const h = document.getElementById("oiSaved") || document.querySelector(".idea-h"); if (h) h.scrollIntoView({ block: "start" }); }
  const topick = document.querySelector('[data-act="topick"]');
  if (topick) topick.addEventListener("click", () => { const b = document.getElementById("oiGen") || document.querySelector("[data-pick]"); if (b) b.closest("section").scrollIntoView({ behavior: "smooth", block: "start" }); });
  // Where a finished generation or evaluation leaves the member: at the new ideas, or at the idea the running-task box named.
  const to = ST.toIdea ? ideaEl(ST.toIdea) : ST.toNew ? document.getElementById("oiNew") : null;
  ST.toIdea = null; ST.toNew = false;
  if (to) requestAnimationFrame(() => to.scrollIntoView({ block: "start" }));
  document.querySelectorAll("article.idea").forEach((card) => {
    const id = card.dataset.idea, x = ST.ideas.find((y) => y.id === id), msg = card.querySelector("[data-msg]");
    const on = (act, ev, fn) => { const el = card.querySelector(`[data-act="${act}"]`); if (el) el.addEventListener(ev, fn); };
    on("goapp", "click", () => {
      const box = card.querySelector("[data-app]"); if (!box) return;
      const b = box.querySelector('[data-act="appstart"], [data-act="appopen"][aria-expanded="false"]');
      if (b && !b.disabled) b.click();
      box.scrollIntoView({ behavior: "smooth", block: "start" });
    });
    on("goeval", "click", () => {
      const box = card.querySelector(".ev-box"); if (!box) return;
      box.open = true; box.scrollIntoView({ behavior: "smooth", block: "start" });
      const b = box.querySelector('[data-act="evaluate"]'); if (b) b.focus({ preventScroll: true });
    });
    on("save", "click", async () => { try { await api("PATCH", `/orgs/${org.id}/ideas/${id}`, { status: x.status === "saved" ? "suggested" : "saved" }); refresh(); } catch (e) { msg.textContent = errText(e); } });
    on("notes", "click", async () => { try { const v = card.querySelector("textarea").value; await api("PATCH", `/orgs/${org.id}/ideas/${id}`, { notes: v }); x.notes = v; msg.textContent = T("ideaNotesSaved"); const cmp = document.getElementById("oiCmp"); if (cmp) cmp.innerHTML = compareHTML(ST.ideas, results()); } catch (e) { msg.textContent = errText(e); } });
    on("del", "click", async () => { try { await api("DELETE", `/orgs/${org.id}/ideas/${id}`); ST.compare.delete(id); refresh(); } catch (e) { msg.textContent = errText(e); } });
    const pdfMsg = card.querySelector("[data-pdfmsg]");
    const makePdf = async (fresh, btn) => {
      btn.disabled = true; opState(pdfMsg, fresh || !x.proposal ? "generating" : "drawing", T(fresh || !x.proposal ? "pdfBusy" : "pdfDrawing"));
      try {
        let p;
        if (fresh || !x.proposal) { p = (await api("POST", `/orgs/${org.id}/ideas/${id}/proposal`, { lang: L() })).proposal; x.proposal = { at: p.at, model: p.model, lang: p.lang }; opState(pdfMsg, "drawing", T("pdfDrawing")); }
        else p = (await api("GET", `/orgs/${org.id}/ideas/${id}/proposal`)).proposal;
        await downloadProposal(x, p);
        opState(pdfMsg, "completed", T("pdfDone"));
        const b = card.querySelector('[data-act="pdf"]'); if (b) b.lastChild.textContent = " " + T("pdfDownload");
        if (!card.querySelector('[data-act="pdfnew"]') && canEdit()) { const r = document.createElement("button"); r.type = "button"; r.className = "linkbtn"; r.dataset.act = "pdfnew"; r.textContent = T("pdfRegenerate"); pdfMsg.before(r); r.addEventListener("click", () => makePdf(true, r)); }
      } catch (e) { opState(pdfMsg, "failed", e && e.status ? errText(e) : T("pdfFail")); }
      btn.disabled = false;
    };
    on("pdf", "click", (ev) => makePdf(false, ev.currentTarget));
    on("pdfnew", "click", (ev) => makePdf(true, ev.currentTarget));
    bindEval(card, x);
    bindApp(card, x);
    on("translate", "click", async (ev) => {
      const b = ev.currentTarget, m = card.querySelector("[data-trmsg]"); b.disabled = true; opState(m, "analysing", T("trBusy"));
      try { Object.assign(x, (await api("POST", `/orgs/${org.id}/ideas/${id}/translate`, { lang: L() })).idea); refresh(); } catch (e) { opState(m, "failed", errText(e)); b.disabled = false; }
    });
    on("compare", "change", (ev) => {
      if (ev.target.checked && ST.compare.size >= 3) { ev.target.checked = false; if (msg) msg.textContent = T("compareMax"); return; }
      ev.target.checked ? ST.compare.add(id) : ST.compare.delete(id);
      const cmp = document.getElementById("oiCmp"); if (cmp) cmp.innerHTML = compareHTML(ST.ideas, results());
    });
  });
  const evMsg = document.getElementById("oiEvalMsg");
  if (ST.evalNote && evMsg && ST.evalNote.text) { evMsg.className = ST.evalNote.ok ? "note ok" : "note warn"; evMsg.textContent = ST.evalNote.text; }
  ST.evalNote = null;
  autoTranslate();
};
/* ---------- saved reports ---------- */
// The live assessment of a saved report's call, if the call is still published.
const liveOf = (key) => { const c = EC.BYKEY[key]; return c ? assess(matchProfile(), c, assessOpts()) : null; };
function reportDoc(rep) {
  const d = rep.data, a = d.assessment, c = d.call;
  const ul = (xs) => (xs.length ? { ul: xs, margin: [0, 0, 0, 6] } : { text: T("none"), italics: true, color: "#777", margin: [0, 0, 0, 6] });
  return {
    info: { title: c.title, creator: "Eligible Calls" }, pageSize: "A4", pageMargins: [50, 56, 50, 56],
    content: [
      { text: T("reportsTitle"), style: "eyebrow" }, { text: c.title, style: "h1" },
      { text: [ST.org.name ? `${T("pdf.applicant")}: ${ST.org.name}\n` : "", c.programmeName ? `${c.programmeName}\n` : "", c.deadline ? `${T("deadline")}: ${EC.fmtDate(c.deadline)}\n` : "", c.funding ? `${T("funding")}: ${c.funding}\n` : "",
        T("repSavedAt", fmtTime(rep.createdAt)) + (rep.createdBy ? " · " + rep.createdBy : "") + "\n", T("repProfileV", rep.profileVersion) + (d.dataGenerated ? " · " + T("repDataDate", EC.fmtDate(d.dataGenerated)) : "") + "\n", c.url || ""], style: "meta" },
      ...(rep.note ? [{ text: `${T("repNote")}: ${rep.note}`, margin: [0, 0, 0, 8] }] : []),
      { text: T("repA"), style: "h2" }, { text: `${a.score}% · ${bandText(a.band, a.status)} · ${T("statusL." + a.status)}`, bold: true, margin: [0, 0, 0, 4] },
      { text: T("explain." + a.status), margin: [0, 0, 0, 4] }, { text: T("notice"), style: "note" },
      { text: T("repB"), style: "h2" },
      { table: { headerRows: 1, widths: ["*", "18%", "16%"], body: [[T("requirement"), T("result"), T("basis")].map((h) => ({ text: h, bold: true, fontSize: 9 })),
        ...a.checks.map((x) => [{ stack: [codeText(x), ...(x.params.quote ? [{ text: x.params.quote, italics: true, color: "#555", fontSize: 8 }] : [])] }, x.code === "partnership.unspecified" ? T("notStated") : T("resL." + x.result), x.source ? T("srcL." + x.source) : ""])] }, layout: "lightHorizontalLines", margin: [0, 2, 0, 6] },
      { text: T("repB2"), style: "h3" },
      { table: { widths: ["*", "16%", "16%"], body: Object.keys(DEFAULT_WEIGHTS).filter((k) => a.dims[k] !== undefined).map((k) => [T("dims." + k), `${Math.round(100 * a.dims[k])}%`, `${T("weight")} ${a.weights[k]}%`]) }, layout: "lightHorizontalLines", margin: [0, 2, 0, 6] },
      { text: T("repC"), style: "h2" }, ul(a.strengths.map(codeText)),
      { text: T("repD"), style: "h2" }, ul(a.gaps.map((x) => `${T("resL." + x.result)}: ${codeText(x)}`)),
      { text: T("repE"), style: "h2" }, a.missing.length ? { text: listOf(a.missing, fieldName), margin: [0, 0, 0, 6] } : { text: T("missingCall"), italics: true, color: "#777" },
      { text: T("repF"), style: "h2" }, a.next.length ? { ol: a.next.map(codeText) } : { text: T("none"), italics: true, color: "#777" },
    ],
    footer: (cur, tot) => ({ columns: [{ text: "Eligible Calls · " + T("repPdfFooter"), fontSize: 7, color: "#888" }, { text: `${cur} / ${tot}`, alignment: "right", fontSize: 7, color: "#888" }], margin: [50, 20, 50, 0] }),
    defaultStyle: { font: "Roboto", fontSize: 10, lineHeight: 1.25, fontFeatures: NO_LIGATURES },
    styles: { eyebrow: { fontSize: 8, color: "#888", margin: [0, 0, 0, 2] }, h1: { fontSize: 17, bold: true, margin: [0, 0, 0, 6] }, h2: { fontSize: 12.5, bold: true, color: "#1f4e79", margin: [0, 10, 0, 4] }, h3: { fontSize: 10.5, bold: true, margin: [0, 6, 0, 2] },
      meta: { fontSize: 9, color: "#444", margin: [0, 0, 0, 8] }, note: { fontSize: 8, italics: true, color: "#666", margin: [0, 0, 0, 4] } },
  };
}
async function downloadReport(rep) {
  const pm = await loadPdfMake();
  await new Promise((res, rej) => { try { pm.createPdf(reportDoc(rep)).download(fileSafe(rep.data.call.title) + "-" + new Date(rep.createdAt).toISOString().slice(0, 10) + ".pdf", res); } catch (e) { rej(e); } });
}
function downloadReportsCsv(list) {
  const q = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const head = ["saved_at", "call", "programme", "deadline", "score", "status", "profile_version", "score_now", "status_now", "note", "saved_by"];
  const rows = list.map((r) => { const now = liveOf(r.callKey); return [new Date(r.createdAt).toISOString(), r.callTitle, r.programme, r.deadline, r.score, r.status, r.profileVersion, now ? now.score : "", now ? now.status : "", r.note, r.createdBy]; });
  const blob = new Blob(["﻿" + [head, ...rows].map((r) => r.map(q).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `saved-reports-${new Date().toISOString().slice(0, 10)}.csv`; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
const nowCell = (r) => { const now = liveOf(r.callKey); if (!now) return `<span class="fine">${esc(T("repCallGone"))}</span>`; const d = now.score - r.score; return `${scoreNum(now.score, now.status)}${d ? ` <span class="fine delta ${d > 0 ? "up" : "down"}">${d > 0 ? "+" : ""}${d}</span>` : ""}${now.status !== r.status ? `<div>${statusBadge(now.status, now.checks)}</div>` : ""}`; };
async function secReports(arg) {
  const id = ST.org.id;
  await loadOrg(id, true);   // the comparison with today's assessment needs the latest profile
  if (arg) return await secSavedReport(arg);
  const list = (await api("GET", `/orgs/${id}/reports`)).reports;
  if (!stillOpen(id)) return "";
  ST.reportList = list;
  return `<h1>${esc(T("reportsTitle"))}</h1><p class="lede">${esc(T("reportsLede"))}</p>
    ${list.length ? `<div class="oi-row rep-tools"><div class="fld grow"><label for="rpSearch">${esc(T("reportsSearch"))}</label><input type="search" id="rpSearch" value="${esc(ST.reportQuery || "")}"></div><button type="button" class="btn quiet" id="rpCsv">${esc(T("repCsv"))}</button></div>
      <div class="tscroll"><table class="oi-t rep-t"><thead><tr><th>${esc(T("repColSaved"))}</th><th>${esc(T("repColCall"))}</th><th class="num">${esc(T("repColScore"))}</th><th>${esc(T("repColStatus"))}</th><th class="num">${esc(T("repColNow"))}</th><th></th></tr></thead><tbody>
      ${list.map((r) => `<tr data-q="${esc((r.callTitle + " " + r.programme + " " + r.note).toLowerCase())}"><td>${esc(fmtTime(r.createdAt))}<div class="fine">${esc(T("repProfileV", r.profileVersion))}</div></td>
        <td><a href="#org/${id}/reports/${esc(r.id)}">${trs(r.callTitle)}</a><div class="fine">${esc(r.programme)}${r.deadline ? " · " + esc(EC.fmtDate(r.deadline)) : ""}</div>${r.note ? `<div class="fine rep-note">“${esc(r.note)}”</div>` : ""}</td>
        <td class="num">${scoreNum(r.score, r.status)}</td><td>${statusBadge(r.status)}</td><td class="num">${nowCell(r)}</td>
        <td><div class="oi-row"><a class="btn ghost" href="#org/${id}/reports/${esc(r.id)}">${esc(T("open"))}</a><button type="button" class="btn ghost" data-rpdf="${esc(r.id)}">PDF</button></div></td></tr>`).join("")}
      </tbody></table></div><div role="status" id="rpMsg"></div>`
    : `<section class="oi-card"><p>${esc(T("reportsEmpty"))}</p><p><a class="btn quiet" href="#org/${id}/matching">${esc(T("openMatching"))} →</a></p></section>`}`;
}
afterRender.reports = (arg) => {
  if (arg) return bindSavedReport();
  const id = ST.org.id, q = document.getElementById("rpSearch");
  const filter = () => { const v = (q.value || "").trim().toLowerCase(); ST.reportQuery = v; document.querySelectorAll(".rep-t tbody tr").forEach((tr) => { tr.hidden = v && !tr.dataset.q.includes(v); }); };
  if (q) { q.addEventListener("input", filter); filter(); }
  const csv = document.getElementById("rpCsv"); if (csv) csv.addEventListener("click", () => downloadReportsCsv(ST.reportList || []));
  document.querySelectorAll("[data-rpdf]").forEach((b) => b.addEventListener("click", async () => {
    const m = document.getElementById("rpMsg"); b.disabled = true; opState(m, "drawing");
    try { await downloadReport((await api("GET", `/orgs/${id}/reports/${b.dataset.rpdf}`)).report); m.className = "fine ok"; m.textContent = T("pdfDone"); }
    catch (e) { m.className = "note err"; m.textContent = e && e.status ? errText(e) : T("pdfFail"); }
    b.disabled = false;
  }));
};
async function secSavedReport(rid) {
  const id = ST.org.id;
  const rep = (await api("GET", `/orgs/${id}/reports/${encodeURIComponent(rid)}`)).report;
  ST.openReport = rep;
  const d = rep.data, a = d.assessment, now = liveOf(rep.callKey);
  // What changed since the report was saved: score, status and every requirement whose result moved.
  let change = "";
  if (now) {
    const before = Object.fromEntries(a.checks.map((x) => [x.code, x.result]));
    const moved = now.checks.filter((x) => before[x.code] !== undefined && before[x.code] !== x.result);
    const added = now.checks.filter((x) => before[x.code] === undefined);
    const delta = now.score - a.score;
    change = `<section class="oi-card"><h2>${esc(T("repChange"))}</h2>
      <div class="oi-row rep-cmp"><div><span class="fine">${esc(T("repThen"))}</span><div>${scoreNum(a.score, a.status)} ${statusBadge(a.status, a.checks)}</div></div><span aria-hidden="true">→</span>
        <div><span class="fine">${esc(T("repNow"))}</span><div>${scoreNum(now.score, now.status)} ${statusBadge(now.status, now.checks)}${delta ? ` <span class="delta ${delta > 0 ? "up" : "down"}">${delta > 0 ? "+" : ""}${delta}</span>` : ""}</div></div></div>
      ${moved.length || added.length ? `<ul>${moved.map((x) => `<li>${esc(codeText(x))}: <span class="res ${before[x.code]}">${esc(T("resL." + before[x.code]))}</span> → <span class="res ${x.result}">${esc(T("resL." + x.result))}</span></li>`).join("")}${added.map((x) => `<li>${esc(codeText(x))}: <span class="res ${x.result}">${esc(T("resL." + x.result))}</span> <span class="fine">(${esc(T("repNewCheck"))})</span></li>`).join("")}</ul>` : `<p class="fine">${esc(T("repSameResult"))}</p>`}
      <p><a href="#org/${id}/match/${encodeURIComponent(rep.callKey)}">${esc(T("repOpenCurrent"))} →</a></p></section>`;
  } else change = `<p class="note warn">${esc(T("repCallGone"))}</p>`;
  return `<a class="back" href="#org/${id}/reports">← ${esc(T("reportsTitle"))}</a>
    <h1>${trs(d.call.title)}</h1>${callMeta(d.call)}
    <section class="oi-card rep-head"><p class="fine">${esc(T("repSavedAt", fmtTime(rep.createdAt)))}${rep.createdBy ? " · " + esc(rep.createdBy) : ""} · ${esc(T("repProfileV", rep.profileVersion))}${ST.org.version !== rep.profileVersion ? " " + esc(T("repProfileNow", ST.org.version)) : ""}${d.dataGenerated ? " · " + esc(T("repDataDate", EC.fmtDate(d.dataGenerated))) : ""}</p>
      ${canEdit() ? `<div class="oi-row"><div class="fld grow"><label for="rpNote">${esc(T("repNote"))}</label><input type="text" id="rpNote" maxlength="1000" value="${esc(rep.note)}" placeholder="${esc(T("repNotePh"))}"></div><button type="button" class="btn quiet" id="rpNoteSave">${esc(T("repNoteSave"))}</button></div>` : rep.note ? `<p>${esc(T("repNote"))}: ${esc(rep.note)}</p>` : ""}
      <div class="oi-row"><button type="button" class="btn" id="rpPdf"><span class="pdf-ic" aria-hidden="true">PDF</span> ${esc(T("repPdf"))}</button>${canEdit() ? `<button type="button" class="btn ghost" id="rpDel">${esc(T("repDelete"))}</button>` : ""}</div>
      <div role="status" id="rpMsg"></div></section>
    ${change}
    <h2 class="idea-h">${esc(T("repSavedVersion"))}</h2>
    ${reportSections(a, id)}`;
}
function bindSavedReport() {
  const id = ST.org.id, rep = ST.openReport, m = document.getElementById("rpMsg");
  const say = (cls, t) => { m.className = cls; m.textContent = t; };
  const pdf = document.getElementById("rpPdf");
  pdf.addEventListener("click", async () => { pdf.disabled = true; opState(m, "drawing"); try { await downloadReport(rep); say("fine ok", T("pdfDone")); } catch (e) { say("note err", T("pdfFail")); } pdf.disabled = false; });
  const ns = document.getElementById("rpNoteSave");
  if (ns) ns.addEventListener("click", async () => {
    ns.disabled = true; opState(m, "saving");
    try { const note = document.getElementById("rpNote").value; await api("PATCH", `/orgs/${id}/reports/${rep.id}`, { note }); rep.note = note; say("note ok", T("repNoteSaved")); } catch (e) { say("note err", errText(e)); }
    ns.disabled = false;
  });
  // Two clicks delete: the first one asks, the second one (within five seconds) deletes.
  const del = document.getElementById("rpDel");
  if (del) del.addEventListener("click", async () => {
    if (!del.dataset.armed) { del.dataset.armed = "1"; del.textContent = T("repDeleteConfirm"); del.classList.add("danger"); setTimeout(() => { if (del.isConnected) { delete del.dataset.armed; del.textContent = T("repDelete"); del.classList.remove("danger"); } }, 5000); return; }
    del.disabled = true; opState(m, "saving");
    // Remediation 12 final (independent audit FA-06): back to the list only while this report is still the open page
    try { await api("DELETE", `/orgs/${id}/reports/${rep.id}`); if (del.isConnected && routeOrg() === id) location.hash = `#org/${id}/reports`; } catch (e) { say("note err", errText(e)); del.disabled = false; }
  });
}

/* ---------- settings ---------- */
async function secSettings() {
  const org = ST.org, owner = org.role === "owner";
  const [mem, ver] = await Promise.all([api("GET", `/orgs/${org.id}/members`), api("GET", `/orgs/${org.id}/versions`)]);
  const roleSel = (uid, role) => owner ? `<select data-role="${uid}">${["owner", "editor", "viewer"].map((r) => `<option value="${r}"${r === role ? " selected" : ""}>${esc(T("roles." + r))}</option>`).join("")}</select>` : esc(T("roles." + role));
  return `<h1>${esc(T("settingsTitle"))}</h1>
    <section class="oi-card"><h2>${esc(T("members"))}</h2><table class="oi-t"><tbody>
      ${mem.members.map((m) => `<tr><td>${esc(m.email)}</td><td>${roleSel(m.id, m.role)}</td><td>${owner && m.id !== ST.me.user.id ? `<button class="linkbtn" data-rm="${m.id}">${esc(T("remove"))}</button>` : ""}</td></tr>`).join("")}
      ${mem.invites.map((i) => `<tr><td>${esc(i.email)} <span class="fine">${esc(T("invited"))}</span></td><td>${esc(T("roles." + i.role))}</td><td>${owner ? `<button class="linkbtn" data-rmi="${esc(i.email)}">${esc(T("remove"))}</button>` : ""}</td></tr>`).join("")}
    </tbody></table>
    ${owner ? `<form class="oi-row" id="oiInvite"><div class="fld"><label for="oiInvEmail">${esc(T("invite"))}</label><input type="email" id="oiInvEmail" required></div><div class="fld"><label for="oiInvRole">${esc(T("role"))}</label><select id="oiInvRole"><option value="editor">${esc(T("roles.editor"))}</option><option value="viewer">${esc(T("roles.viewer"))}</option><option value="owner">${esc(T("roles.owner"))}</option></select></div><button class="btn" type="submit">${esc(T("add"))}</button></form>` : ""}
    ${owner ? `<p class="fine">${esc(T("inviteNote"))}</p>` : ""}
    <p><button class="linkbtn" id="oiLeave">${esc(T("leave"))}</button></p><div id="oiMemMsg" role="status"></div></section>
    <section class="oi-card"><h2>${esc(T("versions"))}</h2><div class="tw"><table class="oi-t"><thead><tr><th>#</th><th></th><th>${esc(T("changedF"))}</th></tr></thead><tbody>
      ${ver.versions.map((v) => `<tr><td class="num">${v.version}</td><td>${esc(fmtTime(v.at))}<div class="fine">${esc(v.by || "")}${v.note ? " · " + esc(v.note) : ""}</div></td><td class="fine">${esc(listOf(v.changed, fieldName))}</td></tr>`).join("")}
    </tbody></table></div></section>
    <section class="oi-card"><h2>${esc(T("account"))}</h2><p class="fine">${esc(ST.me.user.email)}</p>
      <label class="tog"><input type="checkbox" id="oiNewsT"${ST.me.user.news ? " checked" : ""}> ${esc(T("newsToggle"))}</label>
      <p class="fine">${esc(T("deleteAccountNote"))}</p><div><button class="btn ghost" id="oiDelMe">${esc(T("deleteAccount"))}</button></div><div id="oiAccMsg" role="status"></div></section>
    ${owner ? `<section class="oi-card"><h2>${esc(T("deleteOrg"))}</h2><p class="fine">${esc(T("deleteOrgNote", org.name))}</p><div class="fld"><input type="text" id="oiDelName" aria-label="${esc(T("orgName"))}"></div><div><button class="btn ghost" id="oiDelOrg" disabled>${esc(T("confirmDel"))}</button></div></section>` : ""}`;
}
afterRender.settings = () => {
  const org = ST.org, msg = document.getElementById("oiMemMsg");
  const act = async (fn) => { try { await fn(); refresh(); } catch (e) { msg.innerHTML = `<p class="note err">${esc(errText(e))}</p>`; } };
  document.querySelectorAll("[data-role]").forEach((s) => {
    const before = s.value;
    s.addEventListener("change", async () => {
      try { await api("PATCH", `/orgs/${org.id}/members/${s.dataset.role}`, { role: s.value }); refresh(); }
      catch (e) { s.value = before; msg.innerHTML = `<p class="note err">${esc(errText(e))}</p>`; }
    });
  });
  document.querySelectorAll("[data-rm]").forEach((b) => b.addEventListener("click", () => act(() => api("DELETE", `/orgs/${org.id}/members/${b.dataset.rm}`))));
  document.querySelectorAll("[data-rmi]").forEach((b) => b.addEventListener("click", () => act(() => api("DELETE", `/orgs/${org.id}/members/invites/${encodeURIComponent(b.dataset.rmi)}`))));
  const inv = document.getElementById("oiInvite");
  if (inv) inv.addEventListener("submit", (ev) => { ev.preventDefault(); act(() => api("POST", `/orgs/${org.id}/members`, { email: document.getElementById("oiInvEmail").value, role: document.getElementById("oiInvRole").value, lang: L() })); });
  document.getElementById("oiLeave").addEventListener("click", async () => { try { await api("POST", `/orgs/${org.id}/leave`); ST.me = undefined; ST.org = null; go("org"); } catch (e) { msg.innerHTML = `<p class="note err">${esc(errText(e))}</p>`; } });
  document.getElementById("oiNewsT").addEventListener("change", (e) => api("PATCH", "/me", { news: e.target.checked }).then(() => { ST.me.user.news = e.target.checked; }).catch(() => {}));
  bindAccount();
  const dn = document.getElementById("oiDelName"), db = document.getElementById("oiDelOrg");
  if (dn) { dn.addEventListener("input", () => { db.disabled = dn.value.trim() !== org.name; }); db.addEventListener("click", async () => { await api("DELETE", `/orgs/${org.id}`); ST.me = undefined; ST.org = null; try { localStorage.removeItem("konkursi.org"); } catch {} go("org"); }); }
};

// The site's chat assistant (index.html) offers the same profile questions while a member who can edit is in an
// organisation's workspace; answers and "add to profile" go through the functions above, so both places share them.
const profileAssist = {
  available() {
    // PCFA-10: offered only for the organisation the address names (never for one loaded by an earlier page)
    if (!/^#org\//.test(location.hash) || !ST.org || routeOrg() !== ST.org.id || !ST.me || !ST.me.user || !canEdit()) return null;
    return { orgId: ST.org.id, name: (ST.org.profile && ST.org.profile.name) || ST.org.name, title: T("as.title"), fields: assistFields(ST.org.profile).map((f) => ({ id: f, q: ASSIST_FIELDS[f][L()] })) };
  },
  async ask({ field = null, question = "" }) {
    const a = await asAsk({ field, question });
    if (location.hash === `#org/${ST.org.id}/profile`) redrawAssist();
    return a;
  },
  html(a) {
    const f = a.field && FIELD[a.field];
    const src = a.sources.map((x) => (x.kind === "web" ? x.url.replace(/^https?:\/\//, "") : x.name)).join(" · ");
    if (!a.enough) return `<p>${esc(T("as.notEnough"))}${a.gaps ? " " + esc(a.gaps) : ""}</p><p class="fine">${esc(T("as.sources"))}: ${esc(src)}</p>`;
    return `${a.answer.split(/\n{2,}/).map((x) => `<p>${esc(x)}</p>`).join("")}${a.supported ? "" : `<p class="fine">${esc(T("as.unsupported"))}</p>`}
      <p class="fine">${esc(T("as.sources"))}: ${esc(src)} · ${esc(T("as.quotes", a.quotes.filter((q) => q.found).length, a.quotes.length))}</p>
      ${f ? `<p>${a.applied ? `<span class="fine">✓ ${esc(T("as.added"))}</span>` : `<button type="button" class="btn" data-pa-add="${a.id}">${esc(T("as.add", nm(f)))}</button>`} <a class="fine" href="#org/${ST.org.id}/profile">${esc(T("as.editFirst"))}</a></p>` : ""}`;
  },
  async apply(id) {
    const a = asList().find((x) => x.id === id);
    // PCFA-10 (AUD09-N11): an answer that is not in the open organisation's list (another organisation's) is not applied
    if (!a) throw Object.assign(new Error("org_changed"), { message: "org_changed" });
    const r = await asApply([a]);
    ST.me = undefined; await loadMe(); ST.resultsKey = null;
    await loadOrg(ST.org.id, true);
    if (location.hash.startsWith(`#org/${ST.org.id}`)) await refresh();
    ensureEnglish(document.getElementById("oiTrMsg"));
    return r.done.length ? T("as.saved", nm(FIELD[a.field])) : T("as.skipped", nm(FIELD[a.field]));
  },
  error: (e) => (e && e.message === "no_sources" ? T("as.noSources") : errText(e)),
};
// The public search starts from the organisation the member works in: its country and the applicant group of its type,
// taken from values a member typed or confirmed (schema.js trustedProfile). Asked only in a browser that has opened an
// organisation before, so a visitor without an account causes no request.
const APPLICANT_GROUP = (cats) => cats.includes("ngo") ? "a-ngo" : cats.includes("public") ? "a-public" : cats.includes("university") ? "a-uni" : cats.includes("sme") || cats.includes("startup") ? "a-biz" : "a-org";
async function searchDefaults() {
  let last = null; try { last = JSON.parse(localStorage.getItem("konkursi.org")); } catch { /* storage blocked */ }
  if (!last) return null;
  const me = await loadMe();
  if (!me.user || !me.orgs.length) return null;
  const id = me.orgs.some((o) => o.id === last) ? last : me.orgs[0].id;
  let org = ST.org && ST.org.id === id ? ST.org : null;
  if (!org) try { org = await api("GET", "/orgs/" + id); } catch { return null; }
  const tp = trustedProfile(org.profile || {}), type = ORG_TYPES.find((t) => t.id === tp.orgType);
  return { id, name: org.name, country: tp.country || "", group: type && type.cats.length ? APPLICANT_GROUP(type.cats) : "" };
}
window.ECOrg = { render, profileAssist, searchDefaults };
window.dispatchEvent(new Event("ecorg-ready"));
