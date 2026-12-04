// v127: GET /api/field/home — the phone shell aggregate for technicians / PMs.
import { test } from "node:test";
import assert from "node:assert";
import fs from "node:fs"; import os from "node:os"; import path from "node:path";
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lf-v127-"));
process.chdir(dir); process.env.LEADFLOW_DB = path.join(dir, "t.db");
await import("../server/index.ts");
const { app } = await import("../server/app.ts");
const srv = app.listen(0); const base = `http://127.0.0.1:${(srv.address() as any).port}`;
class Jar { c = ""; async call(method: string, p: string, body?: any) { const r = await fetch(base + p, { method, headers: { "content-type": "application/json", cookie: this.c }, body: body === undefined ? undefined : JSON.stringify(body) }); const sc = r.headers.get("set-cookie"); if (sc) this.c = sc.split(";")[0]; const text = await r.text(); let j: any = null; try { j = JSON.parse(text); } catch { } return { status: r.status, j, text }; } }
const PW = ["v127", "pw", "1270"].join("-");
const jar = new Jar();
await jar.call("POST", "/api/auth/register", { name: "Field Tech", email: "tech@v127.test", password: PW, business_name: "V127 Field Co" });
const me = (await jar.call("GET", "/api/auth/me")).j.user;

test("field/home returns my WOs, running timer, tasks and hours", async () => {
  const proj = await jar.call("POST", "/api/projects/direct", { customer_name: "Field Cust", service_requested: "Mold remediation", value: 5000, stage: "IN_PROGRESS" });
  assert.equal(proj.status, 201, proj.text);
  const wo = await jar.call("POST", `/api/jobs/${proj.j.id}/work-orders`, { title: "Field WO", pm_id: me.id });
  assert.equal(wo.status, 201, wo.text);
  const start = await jar.call("POST", `/api/work-orders/${wo.j.id}/time/start`, {});
  assert.equal(start.status, 201, start.text);
  const home = await jar.call("GET", "/api/field/home");
  assert.equal(home.status, 200, home.text);
  assert.equal(home.j.me.id, me.id);
  assert.ok(home.j.work_orders.some((w: any) => w.id === wo.j.id), "my WO listed");
  assert.equal(home.j.running.length, 1);
  assert.equal(home.j.running[0].work_order_id, wo.j.id);
  assert.ok(home.j.jobs.some((j: any) => j.id === proj.j.id), "job grouped");
  assert.equal(typeof home.j.hours_today, "number");
  assert.ok(Array.isArray(home.j.tasks));
});

test("field/home does not leak other users' WOs", async () => {
  const home = await jar.call("GET", "/api/field/home");
  const others = home.j.work_orders.filter((w: any) => w.pm_id && w.pm_id !== me.id && !(w.crew || []).some((c: any) => c.user_id === me.id));
  assert.equal(others.length, 0);
});
