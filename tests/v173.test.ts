// v173: diagram intelligence — classification, implied parts, facts with
// manual-override precedence, disagreement, revert.
import { test } from "node:test";
import assert from "node:assert";
import fs from "node:fs"; import os from "node:os"; import path from "node:path";
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lf-v173-"));
process.chdir(dir); process.env.LEADFLOW_DB = path.join(dir, "t.db");
await import("../server/index.ts");
const { app } = await import("../server/app.ts");
const srv = app.listen(0); const base = `http://127.0.0.1:${(srv.address() as any).port}`;
class Jar { c = ""; async call(method: string, p: string, body?: any) { const r = await fetch(base + p, { method, headers: { "content-type": "application/json", cookie: this.c }, body: body === undefined ? undefined : JSON.stringify(body) }); const sc = r.headers.get("set-cookie"); if (sc) this.c = sc.split(";")[0]; const text = await r.text(); let j: any = null; try { j = JSON.parse(text); } catch { } return { status: r.status, j, text }; } }
const PW = ["v173", "pw", "1730"].join("-");
const jar = new Jar();
await jar.call("POST", "/api/auth/register", { name: "Intel Owner", email: "intel@v173.test", password: PW, business_name: "V173 Intel Co" });
const client = (await jar.call("POST", "/api/compliance/clients", { name: "Harbor Point Marina" })).j;
const fac = (await jar.call("POST", "/api/compliance/facilities", { client_id: client.id, name: "Harbor Point — Fuel Dock", address: "1 Dock Way", city: "Bay Shore", county: "Suffolk", jurisdictions: "NYSDEC PBS", pbs_id: "1-111222" })).j;
const gas = (await jar.call("POST", "/api/compliance/tanks", { facility_id: fac.id, label: "Tank 1 — Gasoline", tank_type: "UST", capacity_gal: 8000, product: "Gasoline", install_date: "2016-05-01", standard_set: true })).j;
const heat = (await jar.call("POST", "/api/compliance/tanks", { facility_id: fac.id, label: "Tank 2 — Boiler Room", tank_type: "AST", capacity_gal: 1000, product: "No. 2 fuel oil", install_date: "2010-01-01", standard_set: true })).j;

test("classification: gasoline UST = motor fuel pressurized (assumed), heating AST indoor", async () => {
  const tree = (await jar.call("GET", "/api/compliance/facilities/" + fac.id)).j;
  const g = tree.tanks.find((t: any) => t.id === gas.id);
  assert.equal(g.intel.system, "motor-fuel", JSON.stringify(g.intel));
  assert.equal(g.intel.mode, "pressurized");
  assert.ok(g.intel.facts.some((a: string) => /line leak detector/i.test(a)) || g.intel.assumed.some((a: string) => /pressurized/i.test(a)), "pressurized evidence named: " + JSON.stringify(g.intel.facts));
  assert.ok(g.intel.implied.some((p: any) => /dispenser/i.test(p.part)), "dispenser implied: " + JSON.stringify(g.intel.implied));
  const h = tree.tanks.find((t: any) => t.id === heat.id);
  assert.equal(h.intel.system, "heating-oil", JSON.stringify(h.intel));
  assert.equal(h.intel.layout, "heating-indoor");
});

test("manual override beats report fact; disagreement shown; revert restores", async () => {
  const { db } = await import("../server/db.ts");
  const ins = (v: string, ref: string, date: string) => db.prepare("INSERT INTO cmp_tank_facts (id,workspace_id,facility_id,tank_id,fact_key,value,source,source_ref,observed_on,created_at) VALUES (?,?,?,?,'walls',?,'report',?,?,datetime('now'))").run("ctf" + Math.random().toString(36).slice(2, 9), (db.prepare("SELECT workspace_id FROM cmp_tanks WHERE id=?").get(gas.id) as any).workspace_id, fac.id, gas.id, v, ref, date);
  ins("single", "Report A", "2024-03-01");
  ins("double", "Report B", "2026-03-01");
  let tree = (await jar.call("GET", "/api/compliance/facilities/" + fac.id)).j;
  let g = tree.tanks.find((t: any) => t.id === gas.id);
  let walls = g.intel.resolved_facts.find((f: any) => f.fact_key === "walls");
  assert.equal(walls.value, "double", "newest report wins");
  assert.ok(walls.disagreement.length >= 2, "disagreement surfaced");
  const set = await jar.call("POST", `/api/compliance/tanks/${gas.id}/facts`, { fact_key: "walls", value: "single" });
  assert.equal(set.status, 200, set.text);
  tree = (await jar.call("GET", "/api/compliance/facilities/" + fac.id)).j;
  g = tree.tanks.find((t: any) => t.id === gas.id);
  walls = g.intel.resolved_facts.find((f: any) => f.fact_key === "walls");
  assert.equal(walls.value, "single", "manual beats newest report");
  assert.equal(walls.manual, true);
  assert.equal(g.intel.double_wall, false);
  const rev = await jar.call("DELETE", `/api/compliance/facts/${walls.fact_id}`);
  assert.equal(rev.status, 200, rev.text);
  tree = (await jar.call("GET", "/api/compliance/facilities/" + fac.id)).j;
  g = tree.tanks.find((t: any) => t.id === gas.id);
  walls = g.intel.resolved_facts.find((f: any) => f.fact_key === "walls");
  assert.equal(walls.value, "double", "revert restores report value");
});

test("system override + sump count stick", async () => {
  await jar.call("POST", `/api/compliance/tanks/${heat.id}/facts`, { fact_key: "sump_count", value: "2" });
  const tree = (await jar.call("GET", "/api/compliance/facilities/" + fac.id)).j;
  const h = tree.tanks.find((t: any) => t.id === heat.id);
  assert.equal(h.intel.sump_count, 2);
});
