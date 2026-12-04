// v138: compliance Phase 2 — three-year proposal generator, checklists,
// extraction review queue, CSV exports.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.chdir(mkdtempSync(join(tmpdir(), "wp-v138-")));
const dbm = await import("../server/db.ts");
dbm.initSchema();
await import("../server/index.ts");
const { app } = await import("../server/app.ts");
const srv = app.listen(0);
const base = `http://127.0.0.1:${(srv.address() as any).port}`;

class Jar {
  cookie = "";
  async call(method: string, p: string, body?: any) {
    const r = await fetch(base + p, { method, headers: { "content-type": "application/json", cookie: this.cookie }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get("set-cookie"); if (sc) this.cookie = sc.split(";")[0];
    const text = await r.text(); let j: any = null; try { j = JSON.parse(text); } catch { }
    return { status: r.status, j, text };
  }
}
const PW = ["v138", "pw", "1380"].join("-");
const owner = new Jar();
await owner.call("POST", "/api/auth/register", { name: "Olivia Owner", email: "owner@v138.test", password: PW, business_name: "V138 Co" });
await owner.call("POST", "/api/compliance/seed-demo", {});
const facs = (await owner.call("GET", "/api/compliance/facilities")).j as any[];
const harbor = facs.find((f: any) => f.name.includes("Harbor Point"));

test("three-year proposal generates priced required lines with year splits, recommended stays separate", async () => {
  const p = await owner.call("POST", "/api/compliance/proposals/generate", { facility_id: harbor.id });
  assert.equal(p.status, 201, p.text);
  assert.ok(p.j.lines.length >= 20, "every obligation due in 36 months became a line");
  assert.ok(p.j.lines.every((l: any) => l.section === "required"), "generated lines are all required");
  assert.ok(p.j.totals.required > 0, "priced from the price book");
  assert.ok(p.j.totals.y1 > 0 && p.j.totals.y3 > 0, "year split populated");
  const monthly = p.j.lines.find((l: any) => l.service === "Monthly monitoring review");
  assert.equal(monthly.occurrences, 36, "monthly review occurs 36 times in the term");
  assert.equal(monthly.unit_price, 95);
  const rec = await owner.call("POST", `/api/compliance/proposals/${p.j.id}/lines`, { section: "recommended", service: "Quarterly PM visit", scope: "Whole facility", occurrences: 12, unit_price: 425 });
  assert.equal(rec.j.totals.recommended, 12 * 425);
  assert.ok(rec.j.totals.all > rec.j.totals.required);
  const sent = await owner.call("PATCH", `/api/compliance/proposals/${p.j.id}`, { status: "sent" });
  assert.equal(sent.j.status, "sent");
});

test("checklist templates are seeded and a run with a failure records it", async () => {
  const data = await owner.call("GET", "/api/compliance/checklists");
  assert.equal(data.j.templates.length, 7);
  const atg = data.j.templates.find((t: any) => t.name.includes("ATG Operability"));
  assert.ok(atg.items.length >= 5);
  const run = await owner.call("POST", "/api/compliance/checklists/runs", { template_id: atg.id, facility_id: harbor.id, answers: { 0: "pass", 1: "fail", 2: "pass" } });
  assert.equal(run.j.result, "fail");
  assert.equal(run.j.failed_items, 1);
  const after = await owner.call("GET", "/api/compliance/checklists");
  assert.equal(after.j.runs.length, 1);
});

test("extraction parses a pasted proposal into the review queue; approval creates the records", async () => {
  const text = ["Client: Bayview Truck Stop Inc", "Facility: Bayview Main, Route 27, Suffolk County", "PBS ID: 1-555555", "Tank 1 — Gasoline (UST, 12,000 gal)", "Tank 2 — Diesel (UST, 8,000 gal)", "Required:", "ATG operability test — $450", "Sump testing — $650", "Recommended:", "Fuel quality testing — $685"].join("\n");
  const ex = await owner.call("POST", "/api/compliance/extract", { text });
  assert.equal(ex.status, 201, ex.text);
  assert.equal(ex.j.extracted.client_name, "Bayview Truck Stop Inc");
  assert.equal(ex.j.extracted.county, "Suffolk");
  assert.equal(ex.j.extracted.tanks.length, 2);
  assert.equal(ex.j.extracted.services.length, 3);
  assert.equal(ex.j.extracted.services[2].section, "recommended");
  const ap = await owner.call("POST", `/api/compliance/extractions/${ex.j.id}/approve`, {});
  assert.equal(ap.j.tanks, 2);
  const facs2 = (await owner.call("GET", "/api/compliance/facilities")).j as any[];
  assert.ok(facs2.some((f: any) => f.name.includes("Bayview")), "approved extraction created the facility");
});

test("CSV exports return the register with a header row", async () => {
  const r = await fetch(base + "/api/compliance/export?type=overdue", { headers: { cookie: owner.cookie } });
  assert.equal(r.status, 200);
  const csv = await r.text();
  assert.ok(csv.startsWith("Client,Facility,County"));
  assert.ok(csv.includes("overdue") || csv.includes("failed"));
});
