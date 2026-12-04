import { test } from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "wp-v141-"));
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
const pw = ["v141", "pw", "1410"].join("-");
await jar.call("POST", "/api/auth/register", { name: "V141 Owner", email: "v141@x.test", password: pw, business_name: "V141 Compliance LLC" });
await jar.call("POST", "/api/compliance/seed-demo");
const ov = (await jar.call("GET", "/api/compliance/overview")).j;
const ws = (db.prepare("SELECT id FROM workspaces LIMIT 1").get() as any).id;

test("v141 one-click proposal for additional work from a failed item", async () => {
  const failed = ov.items.find((o: any) => o.status === "failed");
  assert.ok(failed, "seed has a failed item");
  const r = await jar.call("POST", `/api/compliance/obligations/${failed.id}/propose`, {});
  assert.equal(r.status, 201);
  assert.ok(r.j.proposal_id && r.j.lead_id && r.j.number > 1000);
  const rel = (await jar.call("GET", "/api/compliance/facilities/" + failed.facility_id + "/related")).j;
  assert.ok(rel.proposals.some((p: any) => p.id === r.j.proposal_id), "proposal shows as connected work");
  const tree = (await jar.call("GET", "/api/compliance/facilities/" + failed.facility_id)).j;
  const notes = tree.tanks.flatMap((t: any) => t.components.flatMap((c: any) => c.events)).filter((e: any) => String(e.description || "").includes("Proposal #"));
  assert.ok(notes.length >= 1, "the proposal creation is written back onto the compliance record");
});

test("v141 scanner finds compliance facts in work orders — with proof — and approve records them", async () => {
  const nowIso = new Date().toISOString();
  db.prepare("INSERT INTO contacts (id,workspace_id,name,is_customer) VALUES ('ct_scan',?, 'Harbor Point Fueling LLC', 1)").run(ws);
  db.prepare("INSERT INTO leads (id,workspace_id,contact_id,service_requested,state,created_at) VALUES ('ld_scan',?, 'ct_scan', 'Tank service', 'WON', ?)").run(ws, nowIso);
  db.prepare("INSERT INTO jobs (id,workspace_id,lead_id,project_no,stage,created_at) VALUES ('jb_scan',?, 'ld_scan', 'P26-900-00', 'IN_PROGRESS', ?)").run(ws, nowIso);
  db.prepare("INSERT INTO work_orders (id,workspace_id,job_id,seq,title,description,status,created_at) VALUES ('wo_scan',?, 'jb_scan', 1, 'Annual testing', 'Tank 1 ATG operability test passed on 2026-09-14. Turbine sump hydrostatic test failed — water found in sump.', 'completed', ?)").run(ws, nowIso);
  const scan = await jar.call("POST", "/api/compliance/scan", {});
  assert.equal(scan.status, 200);
  assert.ok(scan.j.found >= 2, `found ${scan.j.found}`);
  const queue = (await jar.call("GET", "/api/compliance/extractions")).j.filter((x: any) => x.status === "pending" && x.extracted?.kind === "signal");
  assert.ok(queue.length >= 2);
  const atg = queue.find((x: any) => x.extracted.signal.includes("ATG"));
  assert.ok(atg, "ATG signal extracted");
  assert.match(atg.extracted.snippet, /ATG operability test passed/);
  assert.equal(atg.extracted.source.label.includes("P26-900-00"), true, "proof names the source project");
  assert.ok(atg.extracted.facility_id, "facility auto-matched from the project customer");
  const ap = await jar.call("POST", `/api/compliance/extractions/${atg.id}/approve`, {});
  assert.equal(ap.status, 200);
  const items = (await jar.call("GET", "/api/compliance/obligations?q=ATG")).j;
  const rolled = items.find((o: any) => o.next_due === "2027-09-14");
  assert.ok(rolled, "approving the extracted fact rolled the ATG due date forward from the proof date");
});

test("v141 scan dedupes on re-run", async () => {
  const scan2 = await jar.call("POST", "/api/compliance/scan", {});
  assert.equal(scan2.j.found, 0);
});
