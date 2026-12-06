import { test } from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "wp-v149-"));
process.chdir(tmp);
process.env.LEADFLOW_DB = path.join(tmp, "test.db");
process.env.NODE_ENV = "test";
await import("../server/index.ts");
const appMod = await import("../server/app.ts");
const { db } = await import("../server/db.ts");
const srv = appMod.app.listen(0);
const base = `http://127.0.0.1:${(srv.address() as any).port}`;

class Jar {
  cookies = new Map<string, string>();
  async call(method: string, p: string, body?: any) {
    const h: any = { "content-type": "application/json" };
    if (this.cookies.size) h.cookie = [...this.cookies.entries()].map(([k, v]) => `${k}=${v}`).join("; ");
    const r = await fetch(base + p, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body), redirect: "manual" });
    const sc = (r.headers as any).getSetCookie?.() || [];
    for (const c of sc) { const [pair] = c.split(";"); const i = pair.indexOf("="); this.cookies.set(pair.slice(0, i).trim(), pair.slice(i + 1).trim()); }
    const text = await r.text();
    let j: any = null; try { j = JSON.parse(text); } catch {}
    return { status: r.status, j, text } as any;
  }
}
const jar = new Jar();
const pw = ["v149", "pw", "1490"].join("-");
await jar.call("POST", "/api/auth/register", { name: "V149 Owner", email: "v149@x.test", password: pw, business_name: "V149 Transfer LLC" });
const clientA = (await jar.call("POST", "/api/compliance/clients", { name: "Harbor Fuel LLC", email: "a@x.example" })).j;
const clientB = (await jar.call("POST", "/api/compliance/clients", { name: "NewOwner Energy Inc", email: "b@x.example" })).j;
const fac = (await jar.call("POST", "/api/compliance/facilities", { client_id: clientA.id, name: "Harbor — Main Yard", county: "Suffolk", jurisdictions: "NYSDEC PBS" })).j;
await jar.call("POST", "/api/compliance/tanks", { facility_id: fac.id, label: "Tank 1 — Diesel", tank_type: "UST", capacity_gal: 10000, product: "Diesel", install_date: "2017-03-01", standard_set: true });
// A CRM lead under client A's name (work done while A held the facility).
db.prepare("INSERT INTO contacts (id,workspace_id,name,is_customer) VALUES ('ct_a', (SELECT id FROM workspaces LIMIT 1), 'Harbor Fuel LLC', 1)").run();
db.prepare("INSERT INTO leads (id,workspace_id,contact_id,service_requested,state,est_value,lead_no,created_at) VALUES ('lead_a', (SELECT id FROM workspaces LIMIT 1), 'ct_a', 'Sump repair quote', 'WON', 900, 'L26-0001', ?)").run(new Date().toISOString());

test("backfill: a new facility starts with one current history row", async () => {
  const tree = (await jar.call("GET", "/api/compliance/facilities/" + fac.id)).j;
  assert.equal(tree.client.id, clientA.id);
  assert.equal(tree.client_history.length, 1);
  assert.equal(tree.client_history[0].client_id, clientA.id);
  assert.equal(tree.client_history[0].current, true);
});

test("transfer: record stays whole, history closes/opens, sync keeps both clients' work", async () => {
  const bad = await jar.call("POST", `/api/compliance/facilities/${fac.id}/transfer`, { client_id: clientA.id });
  assert.equal(bad.status, 422);
  const r = await jar.call("POST", `/api/compliance/facilities/${fac.id}/transfer`, { client_id: clientB.id, date: "2026-12-01", note: "Property sold" });
  assert.equal(r.status, 200);
  assert.equal(r.j.client_name, "NewOwner Energy Inc");
  const tree = (await jar.call("GET", "/api/compliance/facilities/" + fac.id)).j;
  assert.equal(tree.client.id, clientB.id, "current client is B");
  assert.equal(tree.tanks.length, 1, "tanks did not move or split");
  assert.ok(tree.tanks[0].components.length >= 8, "components intact");
  assert.equal(tree.client_history.length, 2);
  const cur = tree.client_history.find((h: any) => h.current);
  const prev = tree.client_history.find((h: any) => !h.current);
  assert.equal(cur.client_id, clientB.id);
  assert.equal(cur.from_date, "2026-12-01");
  assert.equal(prev.client_id, clientA.id);
  assert.equal(prev.to_date, "2026-11-30");
  const rel = (await jar.call("GET", "/api/compliance/facilities/" + fac.id + "/related")).j;
  assert.ok(rel.leads.some((l: any) => l.id === "lead_a"), "work from the previous client's era still syncs to the facility");
  assert.ok(rel.timeline.some((t: any) => /transferred from Harbor Fuel LLC to NewOwner Energy Inc/.test(t.text)), "transfer is written into the facility timeline");
});

test("second transfer chains correctly", async () => {
  const r = await jar.call("POST", `/api/compliance/facilities/${fac.id}/transfer`, { client_id: clientA.id, date: "2027-02-15", note: "Bought back" });
  assert.equal(r.status, 200);
  const tree = (await jar.call("GET", "/api/compliance/facilities/" + fac.id)).j;
  assert.equal(tree.client.id, clientA.id);
  assert.equal(tree.client_history.length, 3);
  assert.equal(tree.client_history.filter((h: any) => h.current).length, 1, "exactly one current holder");
});
