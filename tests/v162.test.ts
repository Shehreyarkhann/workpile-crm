// v162-v164: contracts & coverage, the asset change log with edit/delete
// routes, and the per-asset work + reports roll-up on the facility record.
import { test } from "node:test";
import assert from "node:assert";
import fs from "node:fs"; import os from "node:os"; import path from "node:path";
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lf-v162-"));
process.chdir(dir); process.env.LEADFLOW_DB = path.join(dir, "t.db");
await import("../server/index.ts");
const { app } = await import("../server/app.ts");
const srv = app.listen(0); const base = `http://127.0.0.1:${(srv.address() as any).port}`;
class Jar { c = ""; async call(method: string, p: string, body?: any) { const r = await fetch(base + p, { method, headers: { "content-type": "application/json", cookie: this.c }, body: body === undefined ? undefined : JSON.stringify(body) }); const sc = r.headers.get("set-cookie"); if (sc) this.c = sc.split(";")[0]; const text = await r.text(); let j: any = null; try { j = JSON.parse(text); } catch { } return { status: r.status, j, text }; } }
const PW = ["v162", "pw", "1620"].join("-");
const jar = new Jar();
await jar.call("POST", "/api/auth/register", { name: "Asset Owner", email: "asset@v162.test", password: PW, business_name: "V162 Assets Co" });
const client = (await jar.call("POST", "/api/compliance/clients", { name: "Loop Plaza Inc", email: "ops@loop.example" })).j;
const client2 = (await jar.call("POST", "/api/compliance/clients", { name: "Second Holder LLC" })).j;
const fac = (await jar.call("POST", "/api/compliance/facilities", { client_id: client.id, name: "Loop — Main", county: "Suffolk", jurisdictions: "NYSDEC PBS" })).j;
const tank = (await jar.call("POST", "/api/compliance/tanks", { facility_id: fac.id, label: "Tank 1 — Diesel", tank_type: "UST", capacity_gal: 8000, product: "Diesel", install_date: "2018-04-01", standard_set: true })).j;

test("v162: multiple contracts per facility, terms derived, coverage flows into the tree", async () => {
  const today = new Date().toISOString().slice(0, 10);
  const yr = new Date(Date.now() + 300 * 86400000).toISOString().slice(0, 10);
  const c1 = await jar.call("POST", "/api/compliance/contracts", { facility_id: fac.id, client_id: client.id, title: "Full-service compliance", scope: "All testing and monitoring", covers: ["atg", "sump", "facility"], starts_on: "2026-01-01", ends_on: yr, annual_value: 12000 });
  assert.equal(c1.status, 201, c1.text);
  assert.equal(c1.j.derived_status, "active");
  const c2 = await jar.call("POST", "/api/compliance/contracts", { facility_id: fac.id, client_id: client2.id, title: "Cathodic only", covers: ["cathodic"], starts_on: "2026-06-01", ends_on: "2026-01-01" });
  assert.equal(c2.status, 201, c2.text);
  assert.equal(c2.j.derived_status, "expired", "a second client can hold a different-scope contract on the same facility");
  const tree = (await jar.call("GET", "/api/compliance/facilities/" + fac.id)).j;
  assert.equal(tree.contracts.length, 2);
  const atg = tree.tanks[0].components.find((c: any) => c.comp_type === "atg");
  assert.equal(atg.covered, true);
  assert.deepEqual(atg.covered_by, ["Full-service compliance"]);
  const cath = tree.tanks[0].components.find((c: any) => c.comp_type === "cathodic");
  assert.equal(cath, undefined, "no cathodic component in the standard set — coverage only marks real assets");
  assert.deepEqual(tree.facility_covered_by, ["Full-service compliance"]);
  const ended = await jar.call("POST", `/api/compliance/contracts/${c1.j.id}/end`, {});
  assert.equal(ended.j.derived_status, "ended");
  const tree2 = (await jar.call("GET", "/api/compliance/facilities/" + fac.id)).j;
  const atg2 = tree2.tanks[0].components.find((c: any) => c.comp_type === "atg");
  assert.equal(atg2.covered, false, "ending the contract removes its coverage");
  assert.ok(today);
});

test("v163: adds, updates, deletes and transfers all land in the change log", async () => {
  const tree = (await jar.call("GET", "/api/compliance/facilities/" + fac.id)).j;
  const acts = tree.changes.map((c: any) => `${c.entity_type}:${c.action}`);
  assert.ok(acts.includes("facility:create"), JSON.stringify(acts));
  assert.ok(acts.includes("tank:create"), JSON.stringify(acts));
  assert.ok(acts.includes("contract:create"), JSON.stringify(acts));
  assert.ok(acts.includes("contract:end"), JSON.stringify(acts));
  const comp = tree.tanks[0].components.find((c: any) => c.comp_type === "atg");
  const upd = await jar.call("PATCH", `/api/compliance/components/${comp.id}`, { serial: "SN-4471" });
  assert.equal(upd.status, 200, upd.text);
  assert.equal(upd.j.serial, "SN-4471");
  const del = await jar.call("DELETE", `/api/compliance/components/${comp.id}`);
  assert.equal(del.status, 200, del.text);
  const tree2 = (await jar.call("GET", "/api/compliance/facilities/" + fac.id)).j;
  assert.ok(!tree2.tanks[0].components.some((c: any) => c.id === comp.id), "component actually removed");
  const acts2 = tree2.changes.map((c: any) => `${c.entity_type}:${c.action}`);
  assert.ok(acts2.includes("component:update"), JSON.stringify(acts2));
  assert.ok(acts2.includes("component:delete"), "the delete is preserved in the log even though the asset is gone");
  const tr = await jar.call("POST", `/api/compliance/facilities/${fac.id}/transfer`, { client_id: client2.id, date: "2026-12-01", note: "Property sold" });
  assert.equal(tr.status, 200, tr.text);
  const tree3 = (await jar.call("GET", "/api/compliance/facilities/" + fac.id)).j;
  assert.ok(tree3.changes.some((c: any) => c.action === "transfer"), "transfer is in the change log");
  const recent = (await jar.call("GET", "/api/compliance/changes")).j;
  assert.ok(recent.length >= 5 && recent[0].facility_name === "Loop — Main", "workspace-level feed carries facility names");
  const delClient = await jar.call("DELETE", `/api/compliance/clients/${client2.id}`);
  assert.equal(delClient.status, 422, "a client still holding a facility cannot be deleted");
});

test("v164: component work counts and the facility reports roll-up", async () => {
  const tree = (await jar.call("GET", "/api/compliance/facilities/" + fac.id)).j;
  const sump = tree.tanks[0].components.find((c: any) => c.comp_type === "sump");
  assert.ok(sump.work && typeof sump.work.events === "number" && "last_activity" in sump.work, "work summary present on components");
  const proj = await jar.call("POST", "/api/projects/direct", { customer_name: "Second Holder LLC", service_requested: "Testing", value: 900, stage: "IN_PROGRESS" });
  assert.equal(proj.status, 201, proj.text);
  const up = await jar.call("POST", "/api/attachments", { entity_type: "job", entity_id: proj.j.id, name: "Field-Notes.txt", mime: "text/plain", data_base64: Buffer.from("Sump testing passed on 12/01/2026.").toString("base64") });
  assert.equal(up.status, 201, up.text);
  const rel = (await jar.call("GET", `/api/compliance/facilities/${fac.id}/related`)).j;
  assert.ok(Array.isArray(rel.files), "files roll-up present");
  assert.ok(rel.files.some((f: any) => /Field-Notes/.test(f.name) && f.via === "Project"), JSON.stringify(rel.files.map((f: any) => f.name)));
  assert.ok(Array.isArray(rel.checklist_runs));
});
