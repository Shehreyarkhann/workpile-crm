// v161: OCR — scanned paper (image uploads and image-only PDFs with no text
// layer) is read with the bundled offline Tesseract pack and mined by the
// compliance scanner like any other document.
import { test } from "node:test";
import assert from "node:assert";
import fs from "node:fs"; import os from "node:os"; import path from "node:path";
import zlib from "node:zlib";
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lf-v161-"));
process.chdir(dir); process.env.LEADFLOW_DB = path.join(dir, "t.db");
await import("../server/index.ts");
const { app } = await import("../server/app.ts");
const srv = app.listen(0); const base = `http://127.0.0.1:${(srv.address() as any).port}`;
class Jar { c = ""; async call(method: string, p: string, body?: any) { const r = await fetch(base + p, { method, headers: { "content-type": "application/json", cookie: this.c }, body: body === undefined ? undefined : JSON.stringify(body) }); const sc = r.headers.get("set-cookie"); if (sc) this.c = sc.split(";")[0]; const text = await r.text(); let j: any = null; try { j = JSON.parse(text); } catch { } return { status: r.status, j, text }; } }
const PW = ["v161", "pw", "1610"].join("-");
const jar = new Jar();
await jar.call("POST", "/api/auth/register", { name: "OCR Owner", email: "ocr@v161.test", password: PW, business_name: "V161 OCR Co" });
const client = (await jar.call("POST", "/api/compliance/clients", { name: "Loop Plaza Inc", email: "ops@loop.example" })).j;
const fac = (await jar.call("POST", "/api/compliance/facilities", { client_id: client.id, name: "Loop — Main", county: "Suffolk", jurisdictions: "NYSDEC PBS" })).j;
await jar.call("POST", "/api/compliance/tanks", { facility_id: fac.id, label: "Tank 2 — Diesel", tank_type: "UST", capacity_gal: 10000, product: "Diesel", install_date: "2017-03-01", standard_set: true });
const proj = await jar.call("POST", "/api/projects/direct", { customer_name: "Loop Plaza Inc", service_requested: "Annual testing", value: 3000, stage: "IN_PROGRESS" });
const jobId = proj.j.id;

async function renderReportPng(): Promise<Buffer> {
  const { createCanvas } = await import("@napi-rs/canvas");
  const cv = createCanvas(1275, 1650);
  const ctx = cv.getContext("2d");
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, 1275, 1650);
  ctx.fillStyle = "#000"; ctx.font = "34px sans-serif";
  ctx.fillText("ATG operability test FAILED on 12/02/2026 for Tank 2.", 90, 200);
  ctx.fillText("Sump testing passed on 12/02/2026.", 90, 280);
  return cv.toBuffer("image/png");
}
async function imageOnlyPdf(): Promise<Buffer> {
  const { createCanvas } = await import("@napi-rs/canvas");
  const W = 1275, H = 1650;
  const cv = createCanvas(W, H);
  const ctx = cv.getContext("2d");
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "#000"; ctx.font = "34px sans-serif";
  ctx.fillText("Cathodic protection test passed on 11/15/2026.", 90, 200);
  const img = ctx.getImageData(0, 0, W, H).data;
  const rgb = Buffer.alloc(W * H * 3);
  for (let i = 0, j = 0; i < img.length; i += 4, j += 3) { rgb[j] = img[i]; rgb[j + 1] = img[i + 1]; rgb[j + 2] = img[i + 2]; }
  const comp = zlib.deflateSync(rgb);
  const content = "q 612 0 0 792 0 0 cm /Im1 Do Q";
  const objs = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /XObject << /Im1 5 0 R >> >> >>",
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    `<< /Type /XObject /Subtype /Image /Width ${W} /Height ${H} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode /Length ${comp.length} >>\nstream\n${comp.toString("binary")}\nendstream`,
  ];
  let pdf = "%PDF-1.4\n";
  objs.forEach((b, i) => { pdf += `${i + 1} 0 obj\n${b}\nendobj\n`; });
  pdf += "trailer << /Root 1 0 R >>\n%%EOF";
  return Buffer.from(pdf, "binary");
}

test("scanned PNG and image-only PDF are OCR'd, scanned, and approve onto the obligation", async () => {
  const png = await renderReportPng();
  const up1 = await jar.call("POST", "/api/attachments", { entity_type: "job", entity_id: jobId, name: "Scanned-ATG-Report.png", mime: "image/png", data_base64: png.toString("base64") });
  assert.equal(up1.status, 201, up1.text);
  const pdf = await imageOnlyPdf();
  const up2 = await jar.call("POST", "/api/attachments", { entity_type: "job", entity_id: jobId, name: "Scanned-Cathodic.pdf", mime: "application/pdf", data_base64: pdf.toString("base64") });
  assert.equal(up2.status, 201, up2.text);
  let atts: any[] = [];
  for (let i = 0; i < 120; i++) {
    atts = (await jar.call("GET", `/api/attachments?entity_type=job&entity_id=${jobId}`)).j;
    if (atts.length >= 2 && atts.every(a => a.extract_status === "ok")) break;
    await new Promise(r => setTimeout(r, 500));
  }
  assert.equal(atts.length, 2, JSON.stringify(atts.map(a => [a.name, a.extract_status])));
  assert.ok(atts.every(a => a.extract_status === "ok" && a.extract_method === "ocr"), JSON.stringify(atts.map(a => [a.name, a.extract_status, a.extract_method])));
  const scan = await jar.call("POST", "/api/compliance/scan", {});
  assert.ok(scan.j.files_read >= 2, JSON.stringify(scan.j));
  const exs = (await jar.call("GET", "/api/compliance/extractions")).j;
  const atg = exs.find((e: any) => e.extracted?.kind === "signal" && e.extracted?.source?.type === "file" && e.extracted?.signal === "ATG operability test");
  assert.ok(atg, JSON.stringify(exs.map((e: any) => e.extracted?.signal)));
  assert.equal(atg.extracted.result, "fail");
  assert.equal(atg.extracted.date, "2026-12-02");
  const cath = exs.find((e: any) => e.extracted?.kind === "signal" && e.extracted?.source?.type === "file" && /Cathodic/.test(e.extracted?.signal || ""));
  assert.ok(cath, "cathodic signal mined from the image-only PDF");
  const ap = await jar.call("POST", `/api/compliance/extractions/${atg.id}/approve`, {});
  assert.equal(ap.status, 200, ap.text);
  const failed = (await jar.call("GET", "/api/compliance/obligations?status=failed")).j;
  assert.ok(failed.some((o: any) => o.comp_type === "atg"), "the OCR'd failure landed on the ATG obligation");
});
