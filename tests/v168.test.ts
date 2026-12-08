// v168-v171: soft delete + restore, client hub, QR labels, contract
// reality, and the arrangeable site plan.
import { test } from "node:test";
import assert from "node:assert";
import fs from "node:fs"; import os from "node:os"; import path from "node:path";
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lf-v168-"));
process.chdir(dir); process.env.LEADFLOW_DB = path.join(dir, "t.db");
await import("../server/index.ts");
const { app } = await import("../server/app.ts");
const srv = app.listen(0); const base = `http://127.0.0.1:${(srv.address() as any).port}`;
class Jar { c = ""; async call(method: string, p: string, body?: any) { const r = await fetch(base + p, { method, headers: { "content-type": "application/json", cookie: this.c }, body: body === undefined ? undefined : JSON.stringify(body) }); const sc = r.headers.get("set-cookie"); if (sc) this.c = sc.split(";")[0]; const text = await r.text(); let j: any = null; try { j = JSON.parse(text); } catch { } return { status: r.status, j, text }; } }
const PW = ["v168", "pw", "1680"].join("-");
const jar = new Jar();
await jar.call("POST", "/api/auth/register", { name: "Bin Owner", email: "bin@v168.test", password: PW, business_name: "V168 Bin Co" });
const client = (await jar.call("POST", "/api/compliance/clients", { name: "Harbor Plaza Inc", email: "ops@harbor.example" })).j;
const fac = (await jar.call("POST", "/api/compliance/facilities", { client_id: client.id, name: "Harbor — Main", county: "Suffolk", jurisdictions: "NYSDEC PBS" })).j;
const tank = (await jar.call("POST", "/api/compliance/tanks", { facility_id: fac.id, label: "Tank 1 — Diesel", tank_type: "UST", capacity_gal: 8000, product: "Diesel", install_date: "2018-04-01", standard_set: true })).j;

test("soft delete hides the tank everywhere and restore brings it all back", async () => {
  const before = (await jar.call("GET", "/api/compliance/facilities/" + fac.id)).j;
  assert.equal(before.tanks.length, 1);
  const obCount = before.obligations;
  assert.ok(obCount > 5, "standard set obligations: " + obCount);
  const del = await jar.call("DELETE", `/api/compliance/tanks/${tank.id}`);
  assert.equal(del.status, 200, del.text);
  const gone = (await jar.call("GET", "/api/compliance/facilities/" + fac.id)).j;
  assert.equal(gone.tanks.length, 0, "tree excludes the deleted tank");
  assert.equal(gone.obligations, (before.facility_obligations || []).length, "only the facility-level filings still count — the tank's obligations stop counting");
  const bin = (await jar.call("GET", "/api/compliance/deleted")).j;
  assert.ok(bin.some((d: any) => d.entity_type === "tank" && d.id === tank.id), "the tank sits in Recently deleted");
  assert.ok(gone.deleted_items.some((d: any) => d.id === tank.id), "the facility record shows it too");
  const rs = await jar.call("POST", "/api/compliance/restore", { entity_type: "tank", id: tank.id });
  assert.equal(rs.status, 200, rs.text);
  const back = (await jar.call("GET", "/api/compliance/facilities/" + fac.id)).j;
  assert.equal(back.tanks.length, 1, "restored");
  assert.equal(back.tanks[0].components.length, before.tanks[0].components.length, "components restored with it");
  assert.equal(back.obligations, obCount, "obligations count again");
});

test("client hub aggregates facilities, contracts and money", async () => {
  const in20 = new Date(Date.now() + 200 * 86400000).toISOString().slice(0, 10);
  await jar.call("POST", "/api/compliance/contracts", { facility_id: fac.id, client_id: client.id, title: "Full service plan", covers: ["atg", "sump"], starts_on: "2026-01-01", ends_on: in20, annual_value: 12000 });
  const proj = await jar.call("POST", "/api/projects/direct", { customer_name: "Harbor Plaza Inc", service_requested: "Testing", value: 4000, stage: "IN_PROGRESS" });
  assert.equal(proj.status, 201, proj.text);
  const d = (await jar.call("GET", `/api/compliance/clients/${client.id}/detail`)).j;
  assert.equal(d.facilities.length, 1);
  assert.equal(d.contracts.length, 1);
  assert.equal(d.contracts[0].title, "Full service plan");
  assert.equal(d.money.signed, 4000, JSON.stringify(d.money));
});

test("contract reality counts service records on covered types in term", async () => {
  const tree = (await jar.call("GET", "/api/compliance/facilities/" + fac.id)).j;
  const atg = tree.tanks[0].components.find((c: any) => c.comp_type === "atg");
  const ob = atg.obligations[0];
  await jar.call("POST", "/api/compliance/events", { component_id: atg.id, obligation_id: ob.id, event_type: "test", result: "pass", event_date: "2026-06-15", description: "ATG check" });
  const tree2 = (await jar.call("GET", "/api/compliance/facilities/" + fac.id)).j;
  const plan = tree2.contracts.find((c: any) => c.title === "Full service plan");
  assert.ok(plan.service_records >= 1, "the in-term ATG record counts: " + JSON.stringify(plan));
});

test("QR labels render a printable sheet with real codes", async () => {
  const r = await jar.call("GET", `/api/compliance/facilities/${fac.id}/labels`);
  assert.equal(r.status, 200);
  assert.ok(r.text.includes("data:image/png"), "QR images embedded");
  assert.ok(r.text.includes("Tank 1 — Diesel"), "tank label present");
  const cards = (r.text.match(/class="lbl"/g) || []).length;
  const tree = (await jar.call("GET", "/api/compliance/facilities/" + fac.id)).j;
  const compCount = tree.tanks.reduce((a: number, t: any) => a + t.components.length, 0);
  assert.equal(cards, tree.tanks.length + compCount, "one label per tank and component");
  assert.ok(r.text.includes("ATG console"), "component labels present");
});

test("site plan arrangement persists", async () => {
  const tank2 = (await jar.call("POST", "/api/compliance/tanks", { facility_id: fac.id, label: "Tank 2 — Gas", tank_type: "AST", capacity_gal: 3000, product: "Gasoline", install_date: "2020-01-01", standard_set: false })).j;
  const p = await jar.call("PATCH", `/api/compliance/facilities/${fac.id}`, { site_layout: [tank2.id, tank.id] });
  assert.equal(p.status, 200, p.text);
  const tree = (await jar.call("GET", "/api/compliance/facilities/" + fac.id)).j;
  assert.deepEqual(tree.site_layout, [tank2.id, tank.id]);
});
