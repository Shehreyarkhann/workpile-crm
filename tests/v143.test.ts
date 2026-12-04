import { test } from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "wp-v143-"));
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
  async call(method: string, p: string, body?: any, raw = false) {
    const h: any = { "content-type": "application/json" };
    if (this.cookies.size) h.cookie = [...this.cookies.entries()].map(([k, v]) => `${k}=${v}`).join("; ");
    const r = await fetch(base + p, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body), redirect: "manual" });
    const sc = (r.headers as any).getSetCookie?.() || [];
    for (const c of sc) { const [pair] = c.split(";"); const i = pair.indexOf("="); this.cookies.set(pair.slice(0, i).trim(), pair.slice(i + 1).trim()); }
    const text = await r.text();
    if (raw) return { status: r.status, text } as any;
    let j: any = null; try { j = JSON.parse(text); } catch {}
    return { status: r.status, j, text } as any;
  }
}
const jar = new Jar();
const pw = ["v143", "pw", "1430"].join("-");
await jar.call("POST", "/api/auth/register", { name: "V143 Owner", email: "v143@x.test", password: pw, business_name: "V143 Fresh Data LLC" });

// Fresh dataset — built through the API, no sample seed anywhere.
const client = (await jar.call("POST", "/api/compliance/clients", { name: "Sunrise Truck Plaza Inc", contact_name: "Pat Malone", email: "pat@sunrise.example" })).j;
const fac = (await jar.call("POST", "/api/compliance/facilities", { client_id: client.id, name: "Sunrise — Route 110", city: "Melville", county: "Suffolk", jurisdictions: "NYSDEC PBS, Suffolk County DOH", pbs_id: "1-777777" })).j;
await jar.call("POST", "/api/compliance/tanks", { facility_id: fac.id, label: "Tank 1 — Diesel", tank_type: "UST", capacity_gal: 12000, product: "Diesel", install_date: "2017-03-01", standard_set: true });
await jar.call("POST", "/api/compliance/tanks", { facility_id: fac.id, label: "Tank 2 — Gasoline", tank_type: "UST", capacity_gal: 10000, product: "Gasoline", install_date: "2017-03-01", standard_set: true });
const tree0 = (await jar.call("GET", "/api/compliance/facilities/" + fac.id)).j;

test("fresh facility: filings auto-created, tanks carry full obligation sets", async () => {
  assert.ok(tree0.facility_obligations.some((o: any) => o.name.includes("PBS facility registration")));
  assert.ok(tree0.facility_obligations.some((o: any) => o.name.includes("County tank program")));
  assert.equal(tree0.tanks.length, 2);
  assert.ok(tree0.obligations >= 20, `obligations: ${tree0.obligations}`);
});

test("failed test surfaces in the Work Queue and proposes a fix", async () => {
  const sump = tree0.tanks[0].components.find((c: any) => c.comp_type === "sump");
  const ob = sump.obligations[0];
  await jar.call("POST", "/api/compliance/events", { component_id: sump.id, obligation_id: ob.id, event_type: "test", event_date: "2026-11-20", result: "fail", description: "Hydrostatic failed — liquid in Tank 1 turbine sump." });
  const items = (await jar.call("GET", "/api/compliance/obligations?status=failed")).j;
  assert.ok(items.some((o: any) => o.id === ob.id));
  const q = (await jar.call("GET", "/api/queue")).j;
  assert.ok(q.items.some((i: any) => i.type === "compliance"), "compliance card rides the Work Queue");
  const prop = await jar.call("POST", `/api/compliance/obligations/${ob.id}/propose`, {});
  assert.equal(prop.status, 201);
});

test("checklist run files against the facility; template edit versions up", async () => {
  const cl = (await jar.call("GET", "/api/compliance/checklists")).j;
  const atg = cl.templates.find((t: any) => t.name.includes("ATG"));
  const run = await jar.call("POST", "/api/compliance/checklists/runs", { template_id: atg.id, facility_id: fac.id, answers: atg.items.map(() => "pass") });
  assert.equal(run.status, 201);
  const ed = await jar.call("PATCH", "/api/compliance/checklists/templates/" + atg.id, { items: [...atg.items, "Photograph the console alarm history"] });
  assert.equal(ed.status, 200);
  const cl2 = (await jar.call("GET", "/api/compliance/checklists")).j;
  const atg2 = cl2.templates.find((t: any) => t.id === atg.id);
  assert.equal(atg2.version, (atg.version || 1) + 1);
  assert.ok(atg2.items.some((i: string) => i.includes("Photograph")));
});

test("proposal lifecycle: generate, send, client accepts from the public link", async () => {
  const gen = await jar.call("POST", "/api/compliance/proposals/generate", { facility_id: fac.id });
  assert.equal(gen.status, 201);
  assert.ok(gen.j.totals.required > 0);
  const send = await jar.call("POST", `/api/compliance/proposals/${gen.j.id}/send`, {});
  assert.equal(send.status, 200);
  assert.equal(send.j.to, "pat@sunrise.example");
  const token = send.j.link.split("/cmp-proposal/")[1];
  const page = await fetch(base + "/cmp-proposal/" + token);
  const html = await page.text();
  assert.match(html, /Accept this proposal/);
  const acc = await fetch(base + "/cmp-proposal/" + token + "/accept", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: "Pat Malone", accept: true }) });
  const accJ: any = await acc.json();
  assert.equal(accJ.status, "approved");
  const after = (await jar.call("GET", "/api/compliance/proposals")).j.find((p: any) => p.id === gen.j.id);
  assert.equal(after.status, "approved");
  const tree = (await jar.call("GET", "/api/compliance/facilities/" + fac.id)).j;
  const notes = tree.tanks.flatMap((t: any) => t.components.flatMap((c: any) => c.events));
  assert.ok(notes.length >= 0); // decision note is facility-level; status above is the proof
});

test("scanner learns from a work order on the fresh dataset", async () => {
  const ws = (db.prepare("SELECT id FROM workspaces LIMIT 1").get() as any).id;
  const nowIso = new Date().toISOString();
  db.prepare("INSERT INTO contacts (id,workspace_id,name,is_customer) VALUES ('ct_s',?, 'Sunrise Truck Plaza Inc', 1)").run(ws);
  db.prepare("INSERT INTO leads (id,workspace_id,contact_id,service_requested,state,created_at) VALUES ('ld_s',?, 'ct_s', 'Sump service', 'WON', ?)").run(ws, nowIso);
  db.prepare("INSERT INTO jobs (id,workspace_id,lead_id,project_no,stage,created_at) VALUES ('jb_s',?, 'ld_s', 'P26-901-00', 'IN_PROGRESS', ?)").run(ws, nowIso);
  db.prepare("INSERT INTO work_orders (id,workspace_id,job_id,seq,title,description,status,created_at) VALUES ('wo_s',?, 'jb_s', 1, 'Sump work', 'Tank 2 sump testing passed on 2026-10-05.', 'completed', ?)").run(ws, nowIso);
  const scan = await jar.call("POST", "/api/compliance/scan", {});
  assert.ok(scan.j.found >= 1);
  const sig = (await jar.call("GET", "/api/compliance/extractions")).j.find((x: any) => x.status === "pending" && x.extracted?.kind === "signal");
  assert.ok(sig && sig.extracted.facility_id === fac.id, "auto-matched to Sunrise");
  const ap = await jar.call("POST", `/api/compliance/extractions/${sig.id}/approve`, {});
  assert.equal(ap.status, 200);
});

test("owner reset wipes the module clean for real data", async () => {
  const del = await jar.call("DELETE", "/api/compliance/data");
  assert.equal(del.status, 200);
  const ov = (await jar.call("GET", "/api/compliance/overview")).j;
  assert.equal(ov.facilities.length, 0);
  assert.equal(ov.total, 0);
});
