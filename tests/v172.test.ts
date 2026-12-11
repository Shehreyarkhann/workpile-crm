// v172: inspection report intake — structured read, facility/tank matching,
// evidence rules, proposed writes, apply.
import { test } from "node:test";
import assert from "node:assert";
import fs from "node:fs"; import os from "node:os"; import path from "node:path";
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lf-v172-"));
process.chdir(dir); process.env.LEADFLOW_DB = path.join(dir, "t.db");
await import("../server/index.ts");
const { app } = await import("../server/app.ts");
const { db } = await import("../server/db.ts");
const srv = app.listen(0); const base = `http://127.0.0.1:${(srv.address() as any).port}`;
class Jar { c = ""; async call(method: string, p: string, body?: any) { const r = await fetch(base + p, { method, headers: { "content-type": "application/json", cookie: this.c }, body: body === undefined ? undefined : JSON.stringify(body) }); const sc = r.headers.get("set-cookie"); if (sc) this.c = sc.split(";")[0]; const text = await r.text(); let j: any = null; try { j = JSON.parse(text); } catch { } return { status: r.status, j, text }; } }
const PW = ["v172", "pw", "1720"].join("-");
const jar = new Jar();
await jar.call("POST", "/api/auth/register", { name: "Report Owner", email: "rep@v172.test", password: PW, business_name: "V172 Report Co" });
const client = (await jar.call("POST", "/api/compliance/clients", { name: "Northgate Warehousing", email: "yard@northgate.example" })).j;
const fac = (await jar.call("POST", "/api/compliance/facilities", { client_id: client.id, name: "Northgate — Industrial Pkwy Depot", address: "1200 Industrial Parkway", city: "Hauppauge", county: "Suffolk", jurisdictions: "NYSDEC PBS", pbs_id: "1-556210" })).j;
await jar.call("POST", "/api/compliance/tanks", { facility_id: fac.id, label: "Tank 1 — Fleet Diesel", tank_type: "UST", capacity_gal: 12000, product: "Diesel", install_date: "2014-03-01", standard_set: true });

const REPORT = `Property and Inspection Information
Inspection Number: 88412
Inspection Type: Containment Sump Test
Inspection Date: 11/18/2026
Site Name: Northgate Warehousing
Site Address: 1200 Industrial Pkwy, Hauppauge, NY 11788
PBS Number: 1-556210
Inspector: J. Alvarez
Overall Result: Fail
Tank Number: 1
Tank Type: UST
Capacity: 12,000 gallons
Product: Diesel
Construction: Double wall steel
Tank Monitor: Veeder-Root TLS-450
Result: Fail
Areas of Concern
Are there any leaks in the sump? Y
Is the sump sensor operational? N
Is the spill bucket present and installed? Y
Comments: Sump contains water and product sheen; sensor not operational, recommend repair.
Disclaimer: This report is based on conditions observed.`;

test("report read matches facility + tank and proposes structured writes", async () => {
  const r = await jar.call("POST", "/api/compliance/reports/read", { text: REPORT, source_label: "LIP sump report" });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.j.facility_id, fac.id, "matched by PBS/address: " + r.j.match_how);
  assert.equal(r.j.parsed.test, "sump");
  assert.equal(r.j.parsed.overallResult, "Fail");
  const ev = r.j.items.find((i: any) => i.kind === "test_event");
  assert.ok(ev && ev.result === "fail" && ev.obligation_name === "Sump testing", JSON.stringify(r.j.items.map((i: any) => i.label)));
  const findings = r.j.items.filter((i: any) => i.kind === "finding");
  assert.ok(findings.length >= 2, "Areas of Concern deficiencies extracted: " + findings.length);
  assert.ok(findings.some((f: any) => /leaks in the sump/i.test(f.detail)), "inverted negative question flagged");
  const facts = r.j.items.filter((i: any) => i.kind === "fact");
  assert.ok(facts.some((f: any) => f.fact_key === "walls" && f.fact_value === "double"), "double-wall fact captured");
  (globalThis as any).__read = r.j;
});

test("apply records the failed test, findings and facts", async () => {
  const read = (globalThis as any).__read;
  const ids = read.items.map((i: any) => i.id);
  const a = await jar.call("POST", `/api/compliance/reports/${read.id}/apply`, { accept: ids });
  assert.equal(a.status, 200, a.text);
  assert.ok(a.j.applied >= 4, JSON.stringify(a.j));
  const tree = (await jar.call("GET", "/api/compliance/facilities/" + fac.id)).j;
  const sump = tree.tanks[0].components.find((c: any) => c.comp_type === "sump");
  const ob = sump.obligations.find((o: any) => o.name === "Sump testing");
  assert.equal(ob.status, "failed", "sump obligation now failed: " + JSON.stringify(ob.status));
  const fact = db.prepare("SELECT * FROM cmp_tank_facts WHERE fact_key='walls'").get() as any;
  assert.ok(fact && fact.value === "double" && fact.source === "report", JSON.stringify(fact));
  const again = await jar.call("POST", `/api/compliance/reports/${read.id}/apply`, { accept: ids });
  assert.equal(again.status, 422, "double-apply refused");
});

test("unmatched report proposes a new tank and needs a facility pick", async () => {
  const orphan = REPORT.replace("1-556210", "9-999999").replace("1200 Industrial Pkwy, Hauppauge, NY 11788", "55 Nowhere Lane, Elsewhere, NY 10001").replace("Northgate Warehousing", "Unknown Site LLC");
  const r = await jar.call("POST", "/api/compliance/reports/read", { text: orphan });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.j.facility_id, null, r.j.match_how);
  const noFac = await jar.call("POST", `/api/compliance/reports/${r.j.id}/apply`, { accept: r.j.items.map((i: any) => i.id) });
  assert.equal(noFac.status, 422, "apply without facility refused");
  const withFac = await jar.call("POST", `/api/compliance/reports/${r.j.id}/apply`, { accept: r.j.items.map((i: any) => i.id), facility_id: fac.id });
  assert.equal(withFac.status, 200, withFac.text);
});
