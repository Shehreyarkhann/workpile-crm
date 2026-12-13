// v182: work orders list, scheduling/assignment, calendar = WOs only.
import { test } from "node:test";
import assert from "node:assert";
import fs from "node:fs"; import os from "node:os"; import path from "node:path";
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lf-v182-"));
process.chdir(dir); process.env.LEADFLOW_DB = path.join(dir, "t.db");
await import("../server/index.ts");
const { app } = await import("../server/app.ts");
const { db } = await import("../server/db.ts");
const srv = app.listen(0); const base = `http://127.0.0.1:${(srv.address() as any).port}`;
class Jar { c = ""; async call(method: string, p: string, body?: any) { const r = await fetch(base + p, { method, headers: { "content-type": "application/json", cookie: this.c }, body: body === undefined ? undefined : JSON.stringify(body) }); const sc = r.headers.get("set-cookie"); if (sc) this.c = sc.split(";")[0]; const text = await r.text(); let j: any = null; try { j = JSON.parse(text); } catch { } return { status: r.status, j, text }; } }
const PW = ["v182", "pw", "1820"].join("-");
const jar = new Jar();
const reg = await jar.call("POST", "/api/auth/register", { name: "WO Owner", email: "wo@v182.test", password: PW, business_name: "V182 WO Co" });
const proj = (await jar.call("POST", "/api/projects/direct", { customer_name: "Harbor Fuels", service_requested: "Tank testing", stage: "SCHEDULED", value: 10000 })).j;
const jobId = proj.id || proj.job?.id;
const today = new Date().toISOString().slice(0, 10);

test("work orders list carries project numbers and summary counts", async () => {
  const wo = (await jar.call("POST", `/api/jobs/${jobId}/work-orders`, { title: "Sump test", scheduled_start: today + "T09:00:00", scheduled_end: today + "T12:00:00" })).j;
  assert.ok(wo.id, JSON.stringify(wo));
  const list = (await jar.call("GET", "/api/work-orders")).j;
  const row = list.items.find((i: any) => i.id === wo.id);
  assert.ok(row, "wo listed");
  assert.match(row.display_no, /-00-W\d\d$/);
  assert.match(row.project_display, /-00$/);
  assert.equal(row.customer, "Harbor Fuels");
  assert.ok(list.summary.today >= 1);
  (globalThis as any).__woId = wo.id;
});

test("scheduling flips planned to scheduled; crew assignment sticks", async () => {
  const wo2 = (await jar.call("POST", `/api/jobs/${jobId}/work-orders`, { title: "Retest" })).j;
  let r = await jar.call("PATCH", `/api/work-orders/${wo2.id}`, { scheduled_start: today + "T13:00:00", scheduled_end: today + "T15:00:00" });
  assert.equal(r.j.status, "scheduled", r.text);
  r = await jar.call("PATCH", `/api/work-orders/${wo2.id}`, { scheduled_start: null, scheduled_end: null });
  assert.equal(r.j.status, "planned", r.text);
  const me = reg.j.user.id;
  r = await jar.call("PUT", `/api/work-orders/${wo2.id}/crew`, { crew: [{ user_id: me }] });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.j.crew.length, 1);
  assert.equal(r.j.crew[0].name, "WO Owner");
});

test("calendar shows work orders, never project term dates", async () => {
  await jar.call("PATCH", `/api/jobs/${jobId}`, { scheduled_start: today, scheduled_end: today });
  const cal = (await jar.call("GET", `/api/calendar?from=${today}&to=${today}`)).j;
  const kinds = (Array.isArray(cal) ? cal : []).map((e: any) => e.kind);
  assert.ok(!kinds.includes("job"), "no project events: " + kinds.join(","));
  const woEv = (Array.isArray(cal) ? cal : []).find((e: any) => e.kind === "work_order");
  assert.ok(woEv, "wo event present");
  assert.match(woEv.title, /-00-W\d\d/);
});
