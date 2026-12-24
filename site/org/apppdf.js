// The application PDF (pdfmake document definition), shared by the page (site/org/app.js) and the tests, which render
// it with pdfmake in Node and read the text back (test/proposal-quality.test.js, tools/render-app-pdf.mjs).
import { documentModel, tbcSplit, toLatin } from "./templates.js";

// pdfmake draws "fi", "fl", "ffi" as one ligature glyph by default (Roboto's OpenType features); some PDF readers and
// the Funding & Tenders Portal's copy and paste then lose the letters ("profle", "confrmed"). Every document is drawn
// with ligatures off, so each letter is its own glyph.
export const NO_LIGATURES = { liga: false, clig: false, dlig: false };
// Lines of one text block: "- " lines become a list, the rest stay paragraphs.
export function textParts(t) {
  const out = []; let list = null, brk = true;
  for (const line of String(t || "").split("\n")) {
    const m = line.match(/^\s*[-•]\s+(.*)$/);
    if (m) { if (!list) out.push((list = { ul: [] })); list.ul.push(m[1]); brk = true; }
    else if (!line.trim()) { list = null; brk = true; }
    else { list = null; const last = out[out.length - 1]; if (!brk && last && last.p !== undefined) last.p += " " + line.trim(); else out.push({ p: line.trim() }); brk = false; }
  }
  return out;
}
export const ganttCols = (months) => (months > 36 ? Array.from({ length: Math.ceil(months / 3) }, (_, i) => ({ label: "Q" + (i + 1), from: i * 3 + 1, to: i * 3 + 3 })) : Array.from({ length: months }, (_, i) => ({ label: String(i + 1), from: i + 1, to: i + 1 })));
// Places still to fill in stand out in the files: yellow background in the PDF, yellow highlight in Word.
const hlPdf = (t) => { const parts = tbcSplit(t); return parts.some((x) => x.tbc) ? parts.map((x) => (x.tbc ? { text: x.text, background: "#ffe066", bold: true } : x.text)) : t; };
// Colours and type of the exported application: dark blue headings and table heads, light rows, generous spacing.
export const DOC = { blue: "#1f4e79", ink: "#1d2430", muted: "#5b6573", line: "#d5dce6", zebra: "#f3f6fa", note: "#f6f2e7" };
const pdfTable = (b, small) => {
  const cell = (c) => (c && typeof c === "object" ? { text: hlPdf(String(c.text ?? "")), colSpan: c.colSpan } : { text: hlPdf(String(c ?? "")) });
  const rows = b.table.rows.map((r) => r.map((c, i) => (c === "" && i > 0 && r.slice(0, i).some((y) => y && y.colSpan && r.indexOf(y) + y.colSpan > i) ? {} : cell(c))));
  return { table: { headerRows: 1, keepWithHeaderRows: 1, dontBreakRows: true, widths: b.table.widths, body: [b.table.head.map((h) => ({ text: h, style: "th" })), ...rows] },
    layout: { fillColor: (ri) => (ri === 0 ? DOC.blue : ri % 2 === 0 ? DOC.zebra : null), hLineWidth: (i, node) => (i === 0 || i === node.table.body.length ? 0 : 0.5), vLineWidth: () => 0,
      hLineColor: () => DOC.line, paddingLeft: () => 5, paddingRight: () => 5, paddingTop: () => 4, paddingBottom: () => 4 },
    fontSize: small ? 8 : 8.5, margin: [0, 4, 0, 12] };
};
const noteBox = (text, o = {}) => ({ table: { widths: ["*"], body: [[{ text, fontSize: o.size || 8.5, italics: !!o.italics, color: DOC.muted, margin: [8, 6, 8, 6] }]] },
  layout: { fillColor: () => DOC.note, hLineWidth: () => 0, vLineWidth: (i) => (i === 0 ? 3 : 0), vLineColor: () => "#c9a227" }, margin: [0, 4, 0, 12] });
// L2: the document's labels (app.js docL), fmtInt(n, lang): whole numbers in the document's language.
export function appPdfDoc(d, L2, fmtInt) {
  const model = documentModel(d, L2), content = [];
  const acr = (d.plan && d.plan.acronym) || "", callId = (d.call && d.call.id) || "";
  for (const b of model) {
    if (b.cover) {
      const c = b.cover;
      content.push({ canvas: [{ type: "rect", x: 0, y: 0, w: 505, h: 6, color: DOC.blue }], margin: [0, 0, 0, 30] });
      content.push({ text: c.kicker, fontSize: 10, color: DOC.blue, bold: true, characterSpacing: 0.3, margin: [0, 0, 0, 14] });
      content.push({ text: c.title, fontSize: 24, bold: true, color: DOC.ink, lineHeight: 1.15, margin: [0, 0, 0, 10] });
      if (c.acronym) content.push({ table: { body: [[{ text: c.acronym, color: "#fff", bold: true, fontSize: 11, margin: [8, 3, 8, 3] }]] }, layout: { fillColor: () => DOC.blue, hLineWidth: () => 0, vLineWidth: () => 0 }, margin: [0, 0, 0, 28] });
      content.push({ table: { widths: [130, "*"], body: c.rows.map(([k, v]) => [{ text: k, bold: true, color: DOC.muted, fontSize: 9.5 }, { text: v, fontSize: 10, color: DOC.ink }]) },
        layout: { hLineWidth: (i, node) => (i === 0 || i === node.table.body.length ? 0 : 0.5), vLineWidth: () => 0, hLineColor: () => DOC.line, paddingTop: () => 7, paddingBottom: () => 7, paddingLeft: () => 0 }, margin: [0, 0, 0, 30] });
      content.push(noteBox(c.note, { italics: true }));
      content.push({ text: "", pageBreak: "after" });
    } else if (b.h === 1) content.push({ text: b.text, style: "h1" });
    // headlineLevel: a heading never stays alone at the bottom of a page (pageBreakBefore below)
    else if (b.h === 2) content.push({ stack: [{ text: b.text, style: "h2" }, { canvas: [{ type: "line", x1: 0, y1: 0, x2: 505, y2: 0, lineWidth: 1, lineColor: DOC.blue }], margin: [0, 2, 0, 8] }], headlineLevel: 2 });
    else if (b.h === 3) content.push({ text: b.text, style: "h3", headlineLevel: 3 });
    else if (b.h === 4) content.push({ text: b.text, style: "h4", headlineLevel: 4 });
    else if (b.h === 5) content.push({ text: b.text, style: "h5", headlineLevel: 5 });
    else if (b.meta) content.push({ text: b.meta.join("\n"), style: "meta" });
    else if (b.note) content.push(noteBox(b.note));
    else if (b.p !== undefined) for (const x of textParts(b.p)) content.push(x.ul ? { ul: x.ul.map((li) => ({ text: hlPdf(li) })), margin: [0, 0, 0, 7] } : { text: hlPdf(x.p), margin: [0, 0, 0, 7], italics: !!b.missing, color: b.missing ? "#777" : undefined });
    else if (b.qa !== undefined) {
      content.push({ text: b.qa, style: "q" });
      if (b.text) for (const x of textParts(b.text)) content.push(x.ul ? { ul: x.ul.map((li) => ({ text: hlPdf(li) })), margin: [0, 0, 0, 5] } : { text: hlPdf(x.p), margin: [0, 0, 0, 5] });
      else content.push({ text: L2.tbc, italics: true, color: "#777" });
      content.push({ text: `${fmtInt(String(b.text || "").length, d.facts.lang)} ${L2.characters}`, style: "small", margin: [0, 0, 0, 10] });
    } else if (b.table) content.push(pdfTable(b, b.table.head.length > 6));
    else if (b.gantt) {
      const cols = ganttCols(b.gantt.months);
      content.push({ table: { headerRows: 1, widths: [34, ...cols.map(() => "*")], body: [[{ text: "", style: "th" }, ...cols.map((c) => ({ text: c.label, fontSize: 5.5, color: DOC.muted, alignment: "center" }))],
        ...b.gantt.rows.map((r) => [{ text: r.label, fontSize: 7.5, bold: true, color: DOC.ink }, ...cols.map((c) => (c.to >= r.start && c.from <= r.end ? { text: "", fillColor: DOC.blue } : { text: "" }))])] },
        layout: { hLineWidth: () => 0.4, vLineWidth: () => 0.4, hLineColor: () => DOC.line, vLineColor: () => DOC.line }, margin: [0, 4, 0, 12] });
    }
  }
  return { info: { title: (d.plan && toLatin(d.plan.title)) || "Application", creator: "Eligible Calls" }, pageSize: "A4", pageMargins: [45, 62, 45, 52], content,
    pageBreakBefore: (cur) => !!cur.headlineLevel && !!cur.startPosition && cur.startPosition.verticalRatio > 0.84,
    header: (cur) => (cur === 1 ? null : { columns: [{ text: acr || toLatin((d.plan && d.plan.title) || ""), bold: true, color: DOC.blue, fontSize: 8 }, { text: callId, alignment: "right", color: DOC.muted, fontSize: 8 }], margin: [45, 26, 45, 0] }),
    footer: (cur, tot) => ({ columns: [{ text: "Eligible Calls · " + L2.footer, fontSize: 7.5, color: "#8a929d" }, { text: `${cur} / ${tot}`, alignment: "right", fontSize: 7.5, color: "#8a929d" }], margin: [45, 20, 45, 0] }),
    defaultStyle: { font: "Roboto", fontSize: 10, lineHeight: 1.3, color: DOC.ink, fontFeatures: NO_LIGATURES },
    styles: { h1: { fontSize: 18, bold: true, margin: [0, 0, 0, 8] }, h2: { fontSize: 14, bold: true, color: DOC.blue, margin: [0, 16, 0, 0] }, h3: { fontSize: 11.5, bold: true, color: DOC.ink, margin: [0, 10, 0, 4] },
      h4: { fontSize: 10.5, bold: true, color: DOC.blue, margin: [0, 8, 0, 3] }, h5: { fontSize: 10, bold: true, color: DOC.ink, margin: [0, 6, 0, 2] },
      meta: { fontSize: 9, color: DOC.muted, margin: [0, 0, 0, 6] }, q: { fontSize: 9.5, bold: true, color: DOC.blue, margin: [0, 8, 0, 3] }, small: { fontSize: 7.5, color: "#8a929d" }, th: { bold: true, fontSize: 8, color: "#ffffff" } } };
}
