// Partner suggestions: organisations that took part in Horizon Europe projects (CORDIS open data, ingest/partners.py),
// ranked for one project idea by how well the words of their projects match the idea and the call, and by experience in
// the same programme part. No AI is used; nothing about the member's organisation leaves the server.
import { HttpError, json } from "./http.js";
import { callData } from "./callfile.js";

// Country files stay in memory between requests of the same Worker, least recently used first out, within a budget
// of their size as JSON (parsed, about three times as much memory): the six largest countries (Spain, Germany, France,
// Italy, the Netherlands, Belgium) are about 12 MB as JSON. Only the countries a search names are read.
const FILES = new Map(), MAX_BYTES = 12e6;
let INDEX = null, BYTES = 0;
export const partnerCacheState = () => ({ files: [...FILES.keys()], bytes: BYTES });
async function asset(env, url, path) {
  try { const r = await env.ASSETS.fetch(new URL(path, url)); if (!r.ok) return null; const t = await r.text(); return { data: JSON.parse(t), bytes: t.length }; } catch { return null; }
}
async function indexOf(env, url) { if (!INDEX) { const a = await asset(env, url, "/org/partners/index.json"); INDEX = a ? a.data : null; } return INDEX; }
async function country(env, url, cc, keep = []) {
  if (FILES.has(cc)) { const hit = FILES.get(cc); FILES.delete(cc); FILES.set(cc, hit); return hit.data; }
  const a = await asset(env, url, `/org/partners/${cc}.json`);
  if (!a) return null;
  for (const k of [...FILES.keys()]) { if (BYTES + a.bytes <= MAX_BYTES) break; if (keep.includes(k)) continue; BYTES -= FILES.get(k).bytes; FILES.delete(k); }
  FILES.set(cc, a); BYTES += a.bytes;
  return a.data;
}
// after a search: back within the budget, the least recently used first
function trim() { for (const k of [...FILES.keys()]) { if (BYTES <= MAX_BYTES) break; BYTES -= FILES.get(k).bytes; FILES.delete(k); } }
export const _resetPartners = () => { FILES.clear(); INDEX = null; BYTES = 0; };

// The same words as ingest/partners.py: lower case, stop words out, a light stem.
const STOP = new Set(("a about above across after again against all also am an and any are as at be because been before being below between both but by can could did do does doing down during each few for from further had has have having he her here hers him his how i if in into is it its itself just me more most my no nor not now of off on once only or other our out over own same she should so some such than that the their them then there these they this those through to too under until up very was we were what when where which while who whom why will with would you your "
  + "project projects research innovation innovative new novel based approach approaches develop development developing use using used towards toward european europe eu horizon action actions activities activity work results result impact impacts objective objectives aim aims will well within one two three first second high level levels including include includes support supporting key main however thus via").split(" "));
const stem = (w) => { for (const s of ["ations", "ation", "ities", "ity", "ings", "ing", "ies", "es", "s"]) if (w.length > s.length + 3 && w.endsWith(s)) return w.slice(0, -s.length) + (s === "ies" ? "y" : ""); return w; };
export const termsOf = (t) => (String(t || "").toLowerCase().match(/[a-z][a-z-]{2,}/g) || []).map((w) => w.replace(/^-+|-+$/g, "")).filter((w) => w.length > 2 && !STOP.has(w)).map(stem);

const KINDS = new Set(["university", "research", "company", "public", "other"]);
// score: the weight of each word the idea shares with the organisation's projects; then experience in the call's own
// programme part (same topic prefix) and in Horizon Europe as a whole.
// The idea's words count fully; the call's words (its title and text) count a third, since much of a call text is
// general wording that any project shares.
export function rankPartners(orgs, { query, extra = "", callId = "", kind = "", idf = {}, exclude = [], limit = 10 }) {
  const q = new Map();
  for (const w of termsOf(query)) q.set(w, Math.min(3, (q.get(w) || 0) + 1));
  for (const w of termsOf(extra)) q.set(w, Math.min(3, (q.get(w) || 0) + 1 / 3));
  const part = String(callId).split("-").slice(0, 2).join("-");   // HORIZON-CL5, CERV-2027 is not a Horizon part
  const out = [];
  for (const o of orgs) {
    if (kind && o.kind !== kind) continue;
    if (exclude.some((n) => n && o.name.toLowerCase() === n.toLowerCase())) continue;
    const ts = o.terms.split(" ");
    let s = 0;
    const hits = [];
    for (const w of ts) if (q.has(w)) { s += (idf[w] || 1) * q.get(w); hits.push(w); }
    if (!s) continue;
    const same = /^HORIZON-/.test(callId) ? o.projects.filter((p) => p.topic && p.topic.startsWith(part + "-")).length : 0;
    // experience multiplies the match: an organisation with many projects in the field is a surer partner
    s *= (1 + 0.15 * Math.log1p(o.n)) * (1 + 0.12 * same) * (o.coord ? 1.05 : 1);
    out.push({ o, s, hits, same });
  }
  out.sort((a, b) => b.s - a.s);
  return out.slice(0, limit);
}

// GET /api/orgs/:org/ideas/:id/partners?country=RS,HU&kind=university
export async function suggestPartners({ env, db, orgId, ideaId, url }) {
  const u = new URL(url);
  const row = await db.prepare("SELECT idea, call_id, call_title, proposal FROM project_ideas WHERE id = ? AND org_id = ?").bind(ideaId, orgId).first();
  if (!row) throw new HttpError(404, "not_found");
  const idx = await indexOf(env, url);
  if (!idx) throw new HttpError(503, "partners_unavailable");
  const kind = KINDS.has(u.searchParams.get("kind")) ? u.searchParams.get("kind") : "";
  const ccs = [...new Set(String(u.searchParams.get("country") || "").toUpperCase().split(",").map((x) => x.trim()).filter((x) => /^[A-Z]{2}$/.test(x) && idx.countries[x]))].slice(0, 6);
  if (!ccs.length) throw new HttpError(400, "country_required");
  const idea = (() => { try { return JSON.parse(row.idea || "{}"); } catch { return {}; } })();
  const draft = (() => { try { return row.proposal ? JSON.parse(row.proposal) : null; } catch { return null; } })();
  const cd = row.call_id ? await callData(env, url, row.call_id).catch(() => null) : null;
  const txt = (v) => (Array.isArray(v) ? v.map(txt).join(" ") : v && typeof v === "object" ? Object.values(v).map(txt).join(" ") : String(v || ""));
  // the idea says what the project does; the call (its title and text) what it must address
  const query = [idea.title, idea.title, idea.concept, idea.problem, idea.solution, idea.objectives, idea.activities, draft && draft.plan && draft.plan.summary].map(txt).join(" ");
  const extra = [row.call_title, cd && cd.text ? cd.text.slice(0, 3000) : ""].join(" ");
  const exclude = draft ? (draft.participants || []).map((p) => p.name) : [];
  const per = await Promise.all(ccs.map((cc) => country(env, url, cc, ccs)));
  const orgs = per.flatMap((f) => (f ? f.orgs.map((o) => ({ ...o, cc: f.country })) : []));
  const ranked = rankPartners(orgs, { query, extra, callId: row.call_id || "", kind, idf: idx.idf || {}, exclude, limit: 12 });
  trim();
  return json({
    source: idx.source, countries: ccs, kind: kind || null,
    partners: ranked.map(({ o, hits, same }) => ({ id: o.id, name: o.name, short: o.short || null, country: o.cc, city: o.city, kind: o.kind, sme: !!o.sme, url: o.url || null,
      projects: o.n, coordinated: o.coord, sameArea: same, matched: hits.slice(0, 8),
      recent: o.projects.slice(0, 4).map((p) => ({ acronym: p.a, title: p.t, topic: p.topic, year: p.y, coordinator: !!p.coord, link: `https://cordis.europa.eu/project/id/${p.id}` })) })),
  });
}
