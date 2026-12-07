// v160: document intelligence — uploaded PDF/DOCX/TXT reports are read, the
// compliance scanner mines them into the review queue with page-level proof,
// and approving a file-sourced signal writes the event onto the obligation.
import { test } from "node:test";
import assert from "node:assert";
import fs from "node:fs"; import os from "node:os"; import path from "node:path";
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lf-v160-"));
process.chdir(dir); process.env.LEADFLOW_DB = path.join(dir, "t.db");
await import("../server/index.ts");
const { app } = await import("../server/app.ts");
const srv = app.listen(0); const base = `http://127.0.0.1:${(srv.address() as any).port}`;
class Jar { c = ""; async call(method: string, p: string, body?: any) { const r = await fetch(base + p, { method, headers: { "content-type": "application/json", cookie: this.c }, body: body === undefined ? undefined : JSON.stringify(body) }); const sc = r.headers.get("set-cookie"); if (sc) this.c = sc.split(";")[0]; const text = await r.text(); let j: any = null; try { j = JSON.parse(text); } catch { } return { status: r.status, j, text }; } }
const PW = ["v160", "pw", "1600"].join("-");
const jar = new Jar();
await jar.call("POST", "/api/auth/register", { name: "Doc Owner", email: "doc@v160.test", password: PW, business_name: "V160 Docs Co" });

// compliance facility for the same customer the project belongs to
const client = (await jar.call("POST", "/api/compliance/clients", { name: "Loop Plaza Inc", email: "ops@loop.example" })).j;
const fac = (await jar.call("POST", "/api/compliance/facilities", { client_id: client.id, name: "Loop — Main", county: "Suffolk", jurisdictions: "NYSDEC PBS" })).j;
await jar.call("POST", "/api/compliance/tanks", { facility_id: fac.id, label: "Tank 2 — Diesel", tank_type: "UST", capacity_gal: 10000, product: "Diesel", install_date: "2017-03-01", standard_set: true });
const proj = await jar.call("POST", "/api/projects/direct", { customer_name: "Loop Plaza Inc", service_requested: "Annual testing", value: 3000, stage: "IN_PROGRESS" });
const jobId = proj.j.id;

function buildPdf(lines: string[]): Buffer {
  const content = "BT /F1 12 Tf 72 720 Td " + lines.map(l => `(${l.replace(/[()]/g, "")}) Tj 0 -18 Td `).join("") + "ET";
  const objs = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let pdf = "%PDF-1.4\n";
  objs.forEach((b, i) => { pdf += `${i + 1} 0 obj\n${b}\nendobj\n`; });
  pdf += "trailer << /Root 1 0 R >>\n%%EOF";
  return Buffer.from(pdf, "utf8");
}

test("PDF, DOCX and TXT uploads are read; the scan mines them with proof", async () => {
  const pdf = buildPdf(["ATG operability test FAILED on 12/02/2026 for Tank 2.", "Sump testing passed on 12/02/2026."]);
  const up1 = await jar.call("POST", "/api/attachments", { entity_type: "job", entity_id: jobId, name: "ATG-Report.pdf", mime: "application/pdf", data_base64: pdf.toString("base64") });
  assert.equal(up1.status, 201, up1.text);
  const { Document, Paragraph, Packer } = await import("docx");
  const docxBuf = await Packer.toBuffer(new Document({ sections: [{ children: [new Paragraph("Cathodic protection test passed on 11/15/2026. Recommend scheduling the next sump test within 30 days.")] }] }));
  const up2 = await jar.call("POST", "/api/attachments", { entity_type: "job", entity_id: jobId, name: "Field-Notes.docx", mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", data_base64: Buffer.from(docxBuf).toString("base64") });
  assert.equal(up2.status, 201, up2.text);
  const up3 = await jar.call("POST", "/api/attachments", { entity_type: "job", entity_id: jobId, name: "notes.txt", mime: "text/plain", data_base64: Buffer.from("ALLD line leak detector test FAILED on 12/01/2026 for Tank 2.").toString("base64") });
  assert.equal(up3.status, 201, up3.text);
  // extraction is async — poll until all three are read
  let atts: any[] = [];
  for (let i = 0; i < 40; i++) {
    atts = (await jar.call("GET", `/api/attachments?entity_type=job&entity_id=${jobId}`)).j;
    if (atts.length >= 3 && atts.every(a => a.extract_status === "ok")) break;
    await new Promise(r => setTimeout(r, 250));
  }
  assert.equal(atts.length, 3);
  assert.ok(atts.every(a => a.extract_status === "ok"), JSON.stringify(atts.map(a => [a.name, a.extract_status])));
  const pdfAtt = atts.find(a => a.name.includes("ATG-Report"));
  assert.equal(pdfAtt.extract_pages, 1);

  const scan = await jar.call("POST", "/api/compliance/scan", {});
  assert.ok(scan.j.files_read >= 3, JSON.stringify(scan.j));
  assert.ok(scan.j.found >= 3, JSON.stringify(scan.j));
  const exs = (await jar.call("GET", "/api/compliance/extractions")).j;
  const fileSignals = exs.filter((e: any) => e.extracted?.kind === "signal" && e.extracted?.source?.type === "file");
  assert.ok(fileSignals.length >= 3, JSON.stringify(fileSignals.map((f: any) => f.extracted.signal)));
  const atg = fileSignals.find((e: any) => e.extracted.signal === "ATG operability test");
  assert.ok(atg, "ATG signal mined from the PDF");
  assert.equal(atg.extracted.result, "fail");
  assert.equal(atg.extracted.date, "2026-12-02");
  assert.equal(atg.extracted.source.field, "file p.1");
  assert.ok(String(atg.extracted.snippet).includes("FAILED"), atg.extracted.snippet);

  const ap = await jar.call("POST", `/api/compliance/extractions/${atg.id}/approve`, {});
  assert.equal(ap.status, 200, ap.text);
  const failed = (await jar.call("GET", "/api/compliance/obligations?status=failed")).j;
  assert.ok(failed.some((o: any) => o.comp_type === "atg"), "the approved file fact failed the ATG obligation");
});
