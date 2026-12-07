// v160: document intelligence — read the files people upload (PDF reports,
// Word docs, spreadsheets, text) into plain text so the compliance scanner
// can mine them for facts. Extraction is best-effort and honest: every
// attachment records extract_status (ok | empty | unsupported | error) and
// the text is capped; nothing here writes compliance data — the scanner
// proposes, a human approves (the standing §13B rule).
import { db } from "./db.ts";
import { storageGet } from "./storage.ts";

// Columns are ensured lazily: this module can be imported before initSchema
// has created the attachments table, so top-level ALTERs would be too early.
export function ensureDocTextColumns(): void {
  try { db.exec("ALTER TABLE attachments ADD COLUMN extracted_text TEXT"); } catch { /* exists */ }
  try { db.exec("ALTER TABLE attachments ADD COLUMN extract_status TEXT"); } catch { /* exists */ }
  try { db.exec("ALTER TABLE attachments ADD COLUMN extract_pages INTEGER"); } catch { /* exists */ }
  try { db.exec("ALTER TABLE attachments ADD COLUMN extract_method TEXT"); } catch { /* exists */ }
}

// ---- v161: OCR for scanned paper (image uploads + image-only PDFs) ----
// Fully offline: the English language pack is bundled at
// server/assets/tessdata/eng.traineddata.gz — no CDN fetch at runtime.
const TESSDATA = new URL("./assets/tessdata", import.meta.url).pathname;
let ocrWorker: any = null;
let ocrChain: Promise<any> = Promise.resolve();
async function getOcrWorker(): Promise<any> {
  if (ocrWorker) return ocrWorker;
  const fs = await import("node:fs");
  if (!fs.existsSync(TESSDATA + "/eng.traineddata.gz")) return null;
  const { createWorker } = await import("tesseract.js");
  ocrWorker = await createWorker("eng", 1, { langPath: TESSDATA, cacheMethod: "none" });
  return ocrWorker;
}
export function ocrImage(buf: Buffer): Promise<string> {
  const run = async () => {
    const w = await getOcrWorker();
    if (!w) return "";
    const r = await w.recognize(buf);
    return String(r?.data?.text || "");
  };
  const p = ocrChain.then(run, run);
  ocrChain = p.catch(() => {});
  return p;
}
async function pdfOcrText(buf: Buffer): Promise<{ text: string; pages: number }> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const { createCanvas } = await import("@napi-rs/canvas");
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buf) }).promise;
  const factory = {
    create(w: number, h: number) { const canvas = createCanvas(Math.max(1, Math.ceil(w)), Math.max(1, Math.ceil(h))); return { canvas, context: canvas.getContext("2d") }; },
    reset(cc: any, w: number, h: number) { cc.canvas.width = Math.ceil(w); cc.canvas.height = Math.ceil(h); },
    destroy(cc: any) { cc.canvas.width = 0; cc.canvas.height = 0; },
  };
  const parts: string[] = [];
  const n = Math.min(doc.numPages, 5);
  for (let p = 1; p <= n; p++) {
    const page = await doc.getPage(p);
    const viewport = page.getViewport({ scale: 2 });
    const cc = factory.create(viewport.width, viewport.height);
    await page.render({ canvasContext: cc.context, viewport, canvasFactory: factory } as any).promise;
    const png = (cc.canvas as any).toBuffer("image/png");
    const text = await ocrImage(png);
    parts.push(`${PAGE_SEP}${p}@@\n` + text.trim());
  }
  return { text: parts.join("\n").slice(0, CAP), pages: doc.numPages };
}

const CAP = 60000;
export const PAGE_SEP = "\n@@PAGE:";

async function pdfText(buf: Buffer): Promise<{ text: string; pages: number }> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buf) }).promise;
  const parts: string[] = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const tc = await page.getTextContent();
    let lastY: number | null = null; let line = "";
    const lines: string[] = [];
    for (const it of tc.items as any[]) {
      const y = Array.isArray(it.transform) ? it.transform[5] : null;
      if (lastY !== null && y !== null && Math.abs(y - lastY) > 2) { lines.push(line); line = ""; }
      line += (line && !line.endsWith(" ") ? " " : "") + String(it.str || "");
      lastY = y;
    }
    if (line) lines.push(line);
    parts.push(`${PAGE_SEP}${p}@@\n` + lines.join("\n"));
  }
  return { text: parts.join("\n").slice(0, CAP), pages: doc.numPages };
}

async function docxText(buf: Buffer): Promise<{ text: string; pages: number }> {
  const mammoth = await import("mammoth");
  const r = await mammoth.extractRawText({ buffer: buf });
  return { text: String(r.value || "").slice(0, CAP), pages: 1 };
}

async function sheetText(buf: Buffer): Promise<{ text: string; pages: number }> {
  const XLSX = await import("xlsx");
  const wb = XLSX.read(buf, { type: "buffer" });
  const parts: string[] = [];
  for (const name of wb.SheetNames) {
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: false }) as any[][];
    parts.push(rows.map(r => (r || []).map(c => String(c ?? "")).join(" | ")).filter(s => s.replace(/\|/g, "").trim()).join("\n"));
  }
  return { text: parts.join("\n").slice(0, CAP), pages: wb.SheetNames.length };
}

export async function extractText(name: string, mime: string, buf: Buffer): Promise<{ text: string; pages: number; method?: string } | null> {
  const n = String(name || "").toLowerCase();
  const m = String(mime || "").toLowerCase();
  try {
    if ((m.startsWith("image/") && !m.includes("svg")) || /\.(png|jpe?g|webp|gif|bmp|tiff?)$/.test(n)) {
      const text = await ocrImage(buf);
      return { text: text.slice(0, CAP), pages: 1, method: "ocr" };
    }
    if (m.includes("pdf") || n.endsWith(".pdf")) {
      const r = await pdfText(buf);
      const meaningful = r.text.replace(/@@PAGE:\d+@@/g, "").trim().length;
      if (meaningful < 40) {
        try { const o = await pdfOcrText(buf); if (o.text.replace(/@@PAGE:\d+@@/g, "").trim().length > meaningful) return { ...o, method: "ocr" }; } catch { /* fall through to the (empty) text result */ }
      }
      return r;
    }
    if (n.endsWith(".docx") || m.includes("wordprocessingml")) return await docxText(buf);
    if (n.endsWith(".xlsx") || n.endsWith(".xls") || m.includes("spreadsheet") || m.includes("ms-excel")) return await sheetText(buf);
    if (m.startsWith("text/") || /\.(txt|md|csv|log)$/.test(n)) {
      let t = buf.toString("utf8");
      if (n.endsWith(".csv")) t = t.split(/\r?\n/).map(l => l.split(",").join(" | ")).join("\n");
      return { text: t.slice(0, CAP), pages: 1 };
    }
    if (m.includes("html") || n.endsWith(".html") || n.endsWith(".htm")) return { text: buf.toString("utf8").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").slice(0, CAP), pages: 1 };
    if (m.includes("json") || n.endsWith(".json")) return { text: buf.toString("utf8").slice(0, CAP), pages: 1 };
  } catch { return { text: "", pages: 0 }; }
  return null;
}

// Extract (or re-extract) one attachment's text from storage. Never throws.
export async function processAttachment(attId: string): Promise<string> {
  ensureDocTextColumns();
  const a = db.prepare("SELECT * FROM attachments WHERE id=?").get(attId) as any;
  if (!a) return "missing";
  const buf = a.storage_key ? storageGet(a.storage_key) : null;
  if (!buf) { db.prepare("UPDATE attachments SET extract_status='error' WHERE id=?").run(attId); return "error"; }
  const r = await extractText(a.orig_name || a.name || "", a.mime || "", buf);
  if (r === null) { db.prepare("UPDATE attachments SET extract_status='unsupported', extracted_text=NULL, extract_method=NULL WHERE id=?").run(attId); return "unsupported"; }
  const status = r.text.trim() ? "ok" : "empty";
  db.prepare("UPDATE attachments SET extract_status=?, extracted_text=?, extract_pages=?, extract_method=? WHERE id=?").run(status, r.text || null, r.pages || null, r.method || "text", attId);
  return status;
}
