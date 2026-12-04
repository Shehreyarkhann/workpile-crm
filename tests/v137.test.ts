// v137: Tank Compliance module — registry, auto-generated obligations, computed
// statuses, fail -> repair flow, pass advances the cycle, filters.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.chdir(mkdtempSync(join(tmpdir(), "wp-v137-")));
const dbm = await import("../server/db.ts");
dbm.initSchema();
const { db } = dbm;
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
const PW = ["v137", "pw", "1370"].join("-");
const owner = new Jar();
await owner.call("POST", "/api/auth/register", { name: "Olivia Owner", email: "owner@v137.test", password: PW, business_name: "V137 Co" });

test("seed demo builds the reference portfolio with failed + overdue states computed", async () => {
  const seed = await owner.call("POST", "/api/compliance/seed-demo", {});
  assert.equal(seed.j.seeded, true, seed.text);
  const ov = await owner.call("GET", "/api/compliance/overview");
  assert.equal(ov.j.clients, 3);
  assert.equal(ov.j.facilities.length, 3);
  assert.ok(ov.j.counts.failed >= 1, "the failed Tank 2 sump test shows as failed");
  assert.ok(ov.j.counts.overdue >= 1, "the Tank 2 ATG test shows overdue");
  assert.ok(ov.j.compliance_pct < 100);
  const harbor = ov.j.facilities.find((f: any) => f.name.includes("Harbor Point"));
  assert.equal(harbor.at_risk, true);
  assert.ok(ov.j.recent_repairs.length >= 1, "the completed Tank 4 repair is listed");
});

test("registry: tank with the standard set auto-creates components and obligations", async () => {
  const cl = await owner.call("POST", "/api/compliance/clients", { name: "Test Client LLC" });
  const fac = await owner.call("POST", "/api/compliance/facilities", { client_id: cl.j.id, name: "Test Yard", county: "Nassau", jurisdictions: "NYSDEC PBS, Nassau County DOH", pbs_id: "1-999999" });
  const tank = await owner.call("POST", "/api/compliance/tanks", { facility_id: fac.j.id, label: "Tank 1 — Diesel", tank_type: "UST", capacity_gal: 8000, product: "Diesel", install_date: "2020-01-01", standard_set: true });
  assert.equal(tank.status, 201, tank.text);
  const comps = db.prepare("SELECT * FROM cmp_components WHERE tank_id=?").all(tank.j.id) as any[];
  assert.equal(comps.length, 8, "vessel + 2 sumps + catch basin + ATG + ALLD + spill bucket + overfill");
  const obs = db.prepare("SELECT * FROM cmp_obligations o JOIN cmp_components c ON c.id=o.component_id WHERE c.tank_id=?").all(tank.j.id) as any[];
  assert.ok(obs.length >= 10, "obligations generated from templates");
  assert.ok(obs.every((o: any) => o.next_due), "every obligation has a next due date");
});

test("fail marks the obligation failed; a logged repair clears it; a pass advances the cycle", async () => {
  const rows = (await owner.call("GET", "/api/compliance/obligations?county=Nassau")).j as any[];
  assert.ok(rows.length > 0 && rows.every((r: any) => r.county === "Nassau"));
  const atg = rows.find((r: any) => r.name === "ATG operability test");
  const fail = await owner.call("POST", "/api/compliance/events", { component_id: atg.component_id, obligation_id: atg.id, event_type: "test", event_date: "2026-12-01", result: "fail", description: "ATG probe fault." });
  assert.equal(fail.status, 201, fail.text);
  const afterFail = (await owner.call("GET", "/api/compliance/obligations?county=Nassau")).j.find((r: any) => r.id === atg.id);
  assert.equal(afterFail.status, "failed");
  const compId = db.prepare("SELECT component_id FROM cmp_obligations WHERE id=?").get(atg.id).component_id;
  const rep = await owner.call("POST", "/api/compliance/events", { component_id: compId, obligation_id: atg.id, event_type: "repair", event_date: "2026-12-03", description: "Replaced ATG probe and verified alarms." });
  assert.equal(rep.status, 201, rep.text);
  const afterRepair = (await owner.call("GET", "/api/compliance/obligations?county=Nassau")).j.find((r: any) => r.id === atg.id);
  assert.notEqual(afterRepair.status, "failed");
  const pass = await owner.call("POST", "/api/compliance/events", { component_id: compId, obligation_id: atg.id, event_type: "test", event_date: "2026-12-04", result: "pass", description: "Operability verified." });
  assert.equal(pass.status, 201, pass.text);
  const ob = db.prepare("SELECT * FROM cmp_obligations WHERE id=?").get(atg.id) as any;
  assert.equal(ob.last_done, "2026-12-04");
  assert.equal(ob.next_due, "2027-12-04");
});
