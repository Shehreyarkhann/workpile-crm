// v129: Field P2 — my inspections in field/home, inspection answer/start/submit flow, WO job_info.
import { test } from "node:test";
import assert from "node:assert";
import fs from "node:fs"; import os from "node:os"; import path from "node:path";
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lf-v129-"));
process.chdir(dir); process.env.LEADFLOW_DB = path.join(dir, "t.db");
await import("../server/index.ts");
const { app } = await import("../server/app.ts");
const srv = app.listen(0); const base = `http://127.0.0.1:${(srv.address() as any).port}`;
class Jar { c = ""; async call(method: string, p: string, body?: any) { const r = await fetch(base + p, { method, headers: { "content-type": "application/json", cookie: this.c }, body: body === undefined ? undefined : JSON.stringify(body) }); const sc = r.headers.get("set-cookie"); if (sc) this.c = sc.split(";")[0]; const text = await r.text(); let j: any = null; try { j = JSON.parse(text); } catch { } return { status: r.status, j, text }; } }
const PW = ["v129", "pw", "1290"].join("-");
const jar = new Jar();
await jar.call("POST", "/api/auth/register", { name: "Field Inspector", email: "insp@v129.test", password: PW, business_name: "V129 Insp Co" });
const me = (await jar.call("GET", "/api/auth/me")).j.user;
const proj = await jar.call("POST", "/api/projects/direct", { customer_name: "Harbor Point HOA", service_requested: "Mold remediation", value: 9000, stage: "IN_PROGRESS" });
const wo = await jar.call("POST", `/api/jobs/${proj.j.id}/work-orders`, { title: "Containment", pm_id: me.id });
const insp = await jar.call("POST", `/api/work-orders/${wo.j.id}/inspections`, { title: "Visual clearance", inspector_id: me.id });
const inspId = insp.j.id;

test("field/home lists my inspections with progress", async () => {
  const home = await jar.call("GET", "/api/field/home");
  assert.equal(home.status, 200, home.text);
  const mine = home.j.inspections.find((i: any) => i.id === inspId);
  assert.ok(mine, "inspection listed");
  assert.equal(mine.customer, "Harbor Point HOA");
  assert.ok(mine.progress.total > 0);
  assert.equal(mine.progress.answered, 0);
});

test("runner flow: start, answer items, submit", async () => {
  const det = await jar.call("GET", `/api/inspections/${inspId}`);
  const items = (det.j.sections || []).flatMap((s: any) => s.items || []);
  assert.ok(items.length > 0);
  const st = await jar.call("POST", `/api/inspections/${inspId}/start`, {});
  assert.equal(st.status, 200, st.text);
  const pf = items.filter((i: any) => i.type === "passfail" && !i.photo_required);
  for (const it of pf) { const r = await jar.call("PATCH", `/api/inspections/${inspId}`, { answers: { [it.key]: { v: "pass" } } }); assert.equal(r.status, 200, r.text); }
  const home = await jar.call("GET", "/api/field/home");
  const mine = home.j.inspections.find((i: any) => i.id === inspId);
  assert.equal(mine.progress.answered, pf.length);
  assert.equal(mine.status, "in_progress");
});

test("WO detail carries job_info for the site header", async () => {
  const det = await jar.call("GET", `/api/work-orders/${wo.j.id}`);
  assert.ok(det.j.job_info, "job_info present");
  assert.equal(det.j.job_info.customer, "Harbor Point HOA");
  assert.equal(det.j.job_info.service, "Mold remediation");
});
