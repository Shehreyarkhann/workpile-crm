// v166/v167: contract alerts + queue cards, coverage gaps, change
// notifications, and lifetime money per facility / tracked work per asset.
import { test } from "node:test";
import assert from "node:assert";
import fs from "node:fs"; import os from "node:os"; import path from "node:path";
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lf-v166-"));
process.chdir(dir); process.env.LEADFLOW_DB = path.join(dir, "t.db");
await import("../server/index.ts");
const { app } = await import("../server/app.ts");
const cmp = await import("../server/compliance.ts");
const { db } = await import("../server/db.ts");
const srv = app.listen(0); const base = `http://127.0.0.1:${(srv.address() as any).port}`;
class Jar { c = ""; async call(method: string, p: string, body?: any) { const r = await fetch(base + p, { method, headers: { "content-type": "application/json", cookie: this.c }, body: body === undefined ? undefined : JSON.stringify(body) }); const sc = r.headers.get("set-cookie"); if (sc) this.c = sc.split(";")[0]; const text = await r.text(); let j: any = null; try { j = JSON.parse(text); } catch { } return { status: r.status, j, text }; } }
const PW = ["v166", "pw", "1660"].join("-");
const jar = new Jar();
const me = (await jar.call("POST", "/api/auth/register", { name: "Alert Owner", email: "alert@v166.test", password: PW, business_name: "V166 Alerts Co" })).j.user;
const ws = db.prepare("SELECT workspace_id FROM users WHERE id=?").get(me.id) as any;
const client = (await jar.call("POST", "/api/compliance/clients", { name: "Loop Plaza Inc", email: "ops@loop.example" })).j;
const fac = (await jar.call("POST", "/api/compliance/facilities", { client_id: client.id, name: "Loop — Main", county: "Suffolk", jurisdictions: "NYSDEC PBS" })).j;
await jar.call("POST", "/api/compliance/tanks", { facility_id: fac.id, label: "Tank 1 — Diesel", tank_type: "UST", capacity_gal: 8000, product: "Diesel", install_date: "2018-04-01", standard_set: true });
const in20 = new Date(Date.now() + 20 * 86400000).toISOString().slice(0, 10);
await jar.call("POST", "/api/compliance/contracts", { facility_id: fac.id, client_id: client.id, title: "ATG monitoring plan", covers: ["atg"], starts_on: "2026-01-01", ends_on: in20, annual_value: 3000 });

test("contract alerts fire once, reach the owners' bell, and queue as cards", async () => {
  const r1 = cmp.processContractAlerts();
  assert.ok(r1.fired >= 1, JSON.stringify(r1));
  const r2 = cmp.processContractAlerts();
  assert.equal(r2.fired, 0, "deduped by bucket");
  const notif = db.prepare("SELECT * FROM notifications WHERE workspace_id=? AND type='compliance_contract'").get(ws.workspace_id) as any;
  assert.ok(notif && /expiring/i.test(notif.title), JSON.stringify(notif));
  const queue = await jar.call("GET", "/api/queue");
  const items = queue.j.items || queue.j.cards || [];
  const card = items.find((c: any) => c.type === "compliance_contract");
  assert.ok(card, "a contract card is in the work queue payload: " + JSON.stringify(items.map((c: any) => c.type)));
});

test("coverage gaps name the uncovered components per facility", async () => {
  const g = (await jar.call("GET", "/api/compliance/coverage-gaps")).j;
  assert.ok(g.totals.uncovered_components >= 5, JSON.stringify(g.totals));
  const row = g.facilities.find((f: any) => f.facility_id === fac.id);
  assert.ok(row.uncovered.some((u: any) => u.comp_type === "sump"), JSON.stringify(row.uncovered));
  assert.ok(!row.uncovered.some((u: any) => u.comp_type === "atg"), "ATG is covered by the plan");
  assert.equal(row.facility_covered, false);
});

test("deleting a tank notifies the owners", async () => {
  const tree = (await jar.call("GET", "/api/compliance/facilities/" + fac.id)).j;
  const tankId = tree.tanks[0].id;
  const before = (db.prepare("SELECT COUNT(*) n FROM notifications WHERE workspace_id=? AND type='compliance_change'").get(ws.workspace_id) as any).n;
  const del = await jar.call("DELETE", `/api/compliance/tanks/${tankId}`);
  assert.equal(del.status, 200, del.text);
  const after = db.prepare("SELECT * FROM notifications WHERE workspace_id=? AND type='compliance_change' ORDER BY created_at DESC").get(ws.workspace_id) as any;
  assert.ok(after && /removed/i.test(after.title), JSON.stringify(after));
  assert.ok(before >= 0);
});

test("v167: money — facility signed/invoiced/collected and tracked work per component", async () => {
  const proj = await jar.call("POST", "/api/projects/direct", { customer_name: "Loop Plaza Inc", service_requested: "Testing", value: 2000, stage: "IN_PROGRESS" });
  assert.equal(proj.status, 201, proj.text);
  const inv = await jar.call("POST", `/api/jobs/${proj.j.id}/invoice`, {});
  assert.ok([200, 201].includes(inv.status), inv.text);
  const rel = (await jar.call("GET", `/api/compliance/facilities/${fac.id}/related`)).j;
  assert.equal(rel.money.signed, 2000, JSON.stringify(rel.money));
  assert.equal(rel.money.invoiced, 2000, JSON.stringify(rel.money));
  // tracked work value: fail an obligation on a fresh tank, propose the fix
  const tank2 = (await jar.call("POST", "/api/compliance/tanks", { facility_id: fac.id, label: "Tank 2 — Gas", tank_type: "UST", capacity_gal: 6000, product: "Gasoline", install_date: "2019-05-01", standard_set: true })).j;
  const tree = (await jar.call("GET", "/api/compliance/facilities/" + fac.id)).j;
  const t2 = tree.tanks.find((t: any) => t.id === tank2.id);
  const atg = t2.components.find((c: any) => c.comp_type === "atg");
  const ob = atg.obligations.find((o: any) => o.name === "ATG operability test");
  await jar.call("POST", "/api/compliance/events", { component_id: atg.id, obligation_id: ob.id, event_type: "test", result: "fail", event_date: "2026-12-01", description: "ATG failed" });
  const prop = await jar.call("POST", `/api/compliance/obligations/${ob.id}/propose`, {});
  assert.equal(prop.status, 201, prop.text);
  const tree2 = (await jar.call("GET", "/api/compliance/facilities/" + fac.id)).j;
  const atg2 = tree2.tanks.find((t: any) => t.id === tank2.id).components.find((c: any) => c.comp_type === "atg");
  assert.ok(atg2.work.value > 0, "the fix proposal's value is tracked on the component: " + JSON.stringify(atg2.work));
});
