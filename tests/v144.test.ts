import { test } from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "wp-v144-"));
process.chdir(tmp);
process.env.LEADFLOW_DB = path.join(tmp, "test.db");
process.env.NODE_ENV = "test";
await import("../server/index.ts");
const appMod = await import("../server/app.ts");
const cmp = await import("../server/compliance.ts");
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
const pw = ["v144", "pw", "1440"].join("-");
await jar.call("POST", "/api/auth/register", { name: "V144 Owner", email: "v144@x.test", password: pw, business_name: "V144 Loop LLC" });
const client = (await jar.call("POST", "/api/compliance/clients", { name: "Loop Plaza Inc", email: "ops@loop.example" })).j;
const fac = (await jar.call("POST", "/api/compliance/facilities", { client_id: client.id, name: "Loop — Main", county: "Suffolk", jurisdictions: "NYSDEC PBS" })).j;
await jar.call("POST", "/api/compliance/tanks", { facility_id: fac.id, label: "Tank 1 — Diesel", tank_type: "UST", capacity_gal: 10000, product: "Diesel", install_date: "2017-03-01", standard_set: true });
const tree = (await jar.call("GET", "/api/compliance/facilities/" + fac.id)).j;
const sump = tree.tanks[0].components.find((c: any) => c.comp_type === "sump");
const ob = sump.obligations[0];
await jar.call("POST", "/api/compliance/events", { component_id: sump.id, obligation_id: ob.id, event_type: "test", event_date: "2026-11-20", result: "fail", description: "Hydrostatic failed — liquid in sump." });
const prop = (await jar.call("POST", `/api/compliance/obligations/${ob.id}/propose`, {})).j;
const ws = (db.prepare("SELECT id FROM workspaces LIMIT 1").get() as any).id;
const nowIso = new Date().toISOString();

test("link tracks proposed -> won without recording early", async () => {
  const links = (await jar.call("GET", "/api/compliance/links")).j;
  assert.equal(links.length, 1);
  assert.equal(links[0].stage, "proposed");
  db.prepare("INSERT INTO jobs (id,workspace_id,lead_id,proposal_id,project_no,stage,created_at) VALUES ('jb_loop',?, ?, ?, 'P26-144-00', 'SCHEDULED', ?)").run(ws, prop.lead_id, prop.proposal_id, nowIso);
  db.prepare("INSERT INTO work_orders (id,workspace_id,job_id,seq,title,status,created_at) VALUES ('wo_loop',?, 'jb_loop', 1, 'Sump repair', 'planned', ?)").run(ws, nowIso);
  const r = cmp.syncComplianceLinks();
  assert.ok(r.advanced >= 1);
  const after = (await jar.call("GET", "/api/compliance/links")).j;
  assert.equal(after[0].stage, "in_progress");
  const failed = (await jar.call("GET", "/api/compliance/obligations?status=failed")).j;
  assert.ok(failed.some((o: any) => o.id === ob.id), "still failed until the work is actually done");
});

test("WO completion records the repair by itself and clears the failure", async () => {
  db.prepare("UPDATE work_orders SET status='completed', completed_at=? WHERE id='wo_loop'").run(nowIso);
  const r = cmp.syncComplianceLinks();
  assert.equal(r.recorded, 1);
  const links = (await jar.call("GET", "/api/compliance/links")).j;
  assert.equal(links[0].stage, "recorded");
  const failed = (await jar.call("GET", "/api/compliance/obligations?status=failed")).j;
  assert.ok(!failed.some((o: any) => o.id === ob.id), "failure cleared by the recorded repair");
  const tree2 = (await jar.call("GET", "/api/compliance/facilities/" + fac.id)).j;
  const evs = tree2.tanks[0].components.find((c: any) => c.id === sump.id).events;
  const auto = evs.find((e: any) => e.event_type === "repair" && String(e.description).includes("Recorded automatically"));
  assert.ok(auto, "auto-recorded repair event exists");
  assert.equal(auto.job_id, "jb_loop");
  const notif = db.prepare("SELECT COUNT(*) c FROM notifications WHERE type='compliance_fix_recorded'").get() as any;
  assert.ok(notif.c >= 1, "owners notified");
  const r2 = cmp.syncComplianceLinks();
  assert.equal(r2.recorded, 0, "sync is idempotent — never records twice");
});

test("a declined fix proposal reopens the item with a notification", async () => {
  const atg = tree.tanks[0].components.find((c: any) => c.comp_type === "atg");
  const ob2 = atg.obligations[0];
  const p2 = (await jar.call("POST", `/api/compliance/obligations/${ob2.id}/propose`, {})).j;
  db.prepare("UPDATE proposals SET status='declined' WHERE id=?").run(p2.proposal_id);
  cmp.syncComplianceLinks();
  const links = (await jar.call("GET", "/api/compliance/links")).j;
  const lost = links.find((l: any) => l.obligation_id === ob2.id);
  assert.equal(lost.stage, "lost");
  const notif = db.prepare("SELECT COUNT(*) c FROM notifications WHERE type='compliance_fix_lost'").get() as any;
  assert.ok(notif.c >= 1);
});
