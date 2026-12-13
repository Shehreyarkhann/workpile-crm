// v181: change order = sub-project linked to master, money rolls up.
import { test } from "node:test";
import assert from "node:assert";
import fs from "node:fs"; import os from "node:os"; import path from "node:path";
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lf-v181-"));
process.chdir(dir); process.env.LEADFLOW_DB = path.join(dir, "t.db");
await import("../server/index.ts");
const { app } = await import("../server/app.ts");
const { db } = await import("../server/db.ts");
const srv = app.listen(0); const base = `http://127.0.0.1:${(srv.address() as any).port}`;
class Jar { c = ""; async call(method: string, p: string, body?: any) { const r = await fetch(base + p, { method, headers: { "content-type": "application/json", cookie: this.c }, body: body === undefined ? undefined : JSON.stringify(body) }); const sc = r.headers.get("set-cookie"); if (sc) this.c = sc.split(";")[0]; const text = await r.text(); let j: any = null; try { j = JSON.parse(text); } catch { } return { status: r.status, j, text }; } }
const PW = ["v181", "pw", "1810"].join("-");
const jar = new Jar();
const reg = await jar.call("POST", "/api/auth/register", { name: "CO Owner", email: "co@v181.test", password: PW, business_name: "V181 CO Co" });
const proj = (await jar.call("POST", "/api/projects/direct", { customer_name: "Harbor Fuels", service_requested: "Tank testing", stage: "SCHEDULED", value: 10000 })).j;
const jobId = proj.id || proj.job?.id;

test("approving a change order creates a linked sub-project -01 with own proposal", async () => {
  const co = (await jar.call("POST", `/api/jobs/${jobId}/change-orders`, { title: "Extra boring location", delta_scope: "One more boring at the north lot", delta_total: 2500 })).j;
  assert.ok(co.id, JSON.stringify(co));
  const r = await jar.call("POST", `/api/change-orders/${co.id}/status`, { status: "approved" });
  assert.equal(r.status, 200, r.text);
  const detail = (await jar.call("GET", `/api/jobs/${jobId}`)).j;
  const listed = detail.change_orders.find((c: any) => c.id === co.id);
  assert.ok(listed.child, "child linked");
  assert.equal(listed.child.project_iter, 1);
  const child = db.prepare("SELECT * FROM jobs WHERE id=?").get(listed.child.id) as any;
  assert.equal(child.parent_job_id, jobId);
  assert.equal(child.value, 2500);
  assert.equal(child.stage, "AWAITING_SCHEDULING");
  const prop = db.prepare("SELECT * FROM proposals WHERE id=?").get(child.proposal_id) as any;
  assert.ok(prop && prop.status === "draft" && prop.total === 2500, "own draft proposal");
  // master value NOT bumped; revised rolls the child up exactly once
  const master = db.prepare("SELECT * FROM jobs WHERE id=?").get(jobId) as any;
  assert.equal(master.value, 10000);
  assert.equal(detail.money.contract, 10000);
  assert.equal(detail.money.revised, 12500);
  (globalThis as any).__childId = child.id;
});

test("sub-project runs its own work orders/invoices; master totals follow", async () => {
  const childId = (globalThis as any).__childId;
  const today = new Date().toISOString().slice(0, 10);
  const wo = (await jar.call("POST", `/api/jobs/${childId}/work-orders`, { title: "Drill extra boring", scheduled_start: today + "T09:00:00" })).j;
  assert.ok(wo.id, JSON.stringify(wo));
  const inv = (await jar.call("POST", `/api/jobs/${childId}/invoice`, {})).j;
  const invId = inv.id || inv.invoice?.id;
  db.prepare("UPDATE invoices SET status='sent', total=2500, subtotal=2500 WHERE id=?").run(invId);
  const pay = await jar.call("POST", `/api/invoices/${invId}/payments`, { amount: 1000, method: "check", reference: "55" });
  assert.ok([200, 201].includes(pay.status), pay.text);
  const detail = (await jar.call("GET", `/api/jobs/${jobId}`)).j;
  assert.equal(detail.money.invoiced, 2500);
  assert.equal(detail.money.collected, 1000);
  const childDetail = (await jar.call("GET", `/api/jobs/${childId}`)).j;
  assert.equal(childDetail.parent_job.id, jobId);
  assert.equal(childDetail.money.contract, 2500);
  assert.equal(childDetail.money.invoiced, 2500);
});

test("second change order becomes -02; rejecting unstarted cancels child", async () => {
  const co2 = (await jar.call("POST", `/api/jobs/${jobId}/change-orders`, { title: "Extra sampling", delta_scope: "Two more samples", delta_total: 800 })).j;
  await jar.call("POST", `/api/change-orders/${co2.id}/status`, { status: "approved" });
  const detail = (await jar.call("GET", `/api/jobs/${jobId}`)).j;
  const listed = detail.change_orders.find((c: any) => c.id === co2.id);
  assert.equal(listed.child.project_iter, 2);
  assert.equal(detail.money.revised, 13300);
  await jar.call("POST", `/api/change-orders/${co2.id}/status`, { status: "rejected" });
  const child = db.prepare("SELECT stage FROM jobs WHERE id=?").get(listed.child.id) as any;
  assert.equal(child.stage, "CANCELLED");
  const after = (await jar.call("GET", `/api/jobs/${jobId}`)).j;
  assert.equal(after.money.revised, 12500);
});
