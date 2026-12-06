import { test } from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "wp-v147-"));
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
const pw = ["v147", "pw", "1470"].join("-");
const me = (await jar.call("POST", "/api/auth/register", { name: "V147 Owner", email: "v147@x.test", password: pw, business_name: "V147 Diagram LLC" })).j;
const client = (await jar.call("POST", "/api/compliance/clients", { name: "Sync Fuel Co", email: "ops@sync.example" })).j;
const fac = (await jar.call("POST", "/api/compliance/facilities", { client_id: client.id, name: "Sync — Main Yard", county: "Suffolk", jurisdictions: "NYSDEC PBS" })).j;
await jar.call("POST", "/api/compliance/tanks", { facility_id: fac.id, label: "Tank 1 — Diesel", tank_type: "UST", capacity_gal: 10000, product: "Diesel", install_date: "2017-03-01", standard_set: true });
let tree = (await jar.call("GET", "/api/compliance/facilities/" + fac.id)).j;
const sump = tree.tanks[0].components.find((c: any) => c.comp_type === "sump");
const ob = sump.obligations[0];
await jar.call("POST", "/api/compliance/events", { component_id: sump.id, obligation_id: ob.id, event_type: "test", event_date: "2026-11-20", result: "fail", description: "Hydrostatic failed — liquid in sump." });
const atg = tree.tanks[0].components.find((c: any) => c.comp_type === "atg");
await jar.call("POST", "/api/compliance/events", { component_id: atg.id, event_type: "repair", event_date: "2026-11-25", description: "Replaced failed interstitial sensor." });
// Propose fix creates the CRM contact + lead + proposal for this client.
const prop = (await jar.call("POST", `/api/compliance/obligations/${ob.id}/propose`, {})).j;
const ws = (db.prepare("SELECT id FROM workspaces LIMIT 1").get() as any).id;
const nowIso = new Date().toISOString();
db.prepare("INSERT INTO jobs (id,workspace_id,lead_id,proposal_id,project_no,stage,created_at) VALUES ('jb_dg',?, ?, ?, 'P26-147-00', 'SCHEDULED', ?)").run(ws, prop.lead_id, prop.proposal_id, nowIso);
db.prepare("INSERT INTO work_orders (id,workspace_id,job_id,seq,title,status,created_at) VALUES ('wo_dg',?, 'jb_dg', 1, 'Sump repair', 'planned', ?)").run(ws, nowIso);
db.prepare("INSERT INTO inspections (id,workspace_id,job_id,title,status,result,created_at) VALUES ('insp_dg',?, 'jb_dg', 'Sump integrity inspection', 'closed', 'failed', ?)").run(ws, nowIso);
db.prepare("INSERT INTO notes (id,workspace_id,entity_type,entity_id,user_id,title,body,created_at) VALUES ('note_dg',?, 'job', 'jb_dg', ?, 'Site call', 'Spoke with site manager — sump repair scheduled for Friday.', ?)").run(ws, me.user?.id || me.id || "u", nowIso);
db.prepare("INSERT INTO feed_posts (id,workspace_id,entity_type,entity_id,user_id,body,created_at) VALUES ('feed_dg',?, 'lead', ?, ?, 'Client asked for the repair quote in writing.', ?)").run(ws, prop.lead_id, me.user?.id || me.id || "u", nowIso);

test("diagram rollups: failed component and tank carry status, action and last repair", async () => {
  tree = (await jar.call("GET", "/api/compliance/facilities/" + fac.id)).j;
  const t = tree.tanks[0];
  assert.equal(t.status, "failed");
  assert.ok(t.attention >= 1);
  const s = t.components.find((c: any) => c.id === sump.id);
  assert.equal(s.status, "failed");
  assert.match(s.action, /FAILED — repair needed/);
  assert.match(s.action_detail, /Hydrostatic failed/);
  const a = t.components.find((c: any) => c.id === atg.id);
  assert.ok(a.last_repair, "ATG carries its last repair");
  assert.match(a.last_repair.description, /interstitial sensor/);
  const ok = t.components.find((c: any) => c.comp_type === "catch_basin");
  assert.equal(ok.status, "compliant");
  assert.match(ok.action, /^Next: /);
});

test("sync view: leads, proposals, project WOs + inspections, notes & comments, timeline", async () => {
  const rel = (await jar.call("GET", "/api/compliance/facilities/" + fac.id + "/related")).j;
  assert.ok(rel.leads.some((l: any) => l.id === prop.lead_id), "fix lead synced");
  assert.ok(rel.proposals.some((p: any) => p.id === prop.proposal_id), "fix proposal synced");
  const job = rel.jobs.find((j: any) => j.id === "jb_dg");
  assert.ok(job, "project synced");
  assert.equal(job.work_orders[0].title, "Sump repair");
  assert.equal(job.inspections[0].result, "failed");
  assert.ok(rel.notes.some((n: any) => String(n.body).includes("sump repair scheduled")), "job note synced");
  assert.ok(rel.notes.some((n: any) => n.kind === "comment"), "lead comment synced");
  assert.ok(rel.timeline.length >= 4, "timeline merges sources");
  assert.ok(rel.timeline.some((t: any) => t.kind === "fix"), "fix tracking in timeline");
  assert.ok(rel.timeline.some((t: any) => t.kind === "event" && t.tone === "bad"), "failed test in timeline as bad");
  const dates = rel.timeline.map((t: any) => t.date);
  assert.deepEqual(dates, [...dates].sort().reverse(), "timeline newest first");
});
