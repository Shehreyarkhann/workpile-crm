// v178+v179: project start = WO start; auto stage sync; payment history/void.
import { test } from "node:test";
import assert from "node:assert";
import fs from "node:fs"; import os from "node:os"; import path from "node:path";
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lf-v178-"));
process.chdir(dir); process.env.LEADFLOW_DB = path.join(dir, "t.db");
await import("../server/index.ts");
const { app } = await import("../server/app.ts");
const { db } = await import("../server/db.ts");
const srv = app.listen(0); const base = `http://127.0.0.1:${(srv.address() as any).port}`;
class Jar { c = ""; async call(method: string, p: string, body?: any) { const r = await fetch(base + p, { method, headers: { "content-type": "application/json", cookie: this.c }, body: body === undefined ? undefined : JSON.stringify(body) }); const sc = r.headers.get("set-cookie"); if (sc) this.c = sc.split(";")[0]; const text = await r.text(); let j: any = null; try { j = JSON.parse(text); } catch { } return { status: r.status, j, text }; } }
const PW = ["v178", "pw", "1780"].join("-");
const jar = new Jar();
const reg = await jar.call("POST", "/api/auth/register", { name: "Start Owner", email: "start@v178.test", password: PW, business_name: "V178 Start Co" });
const ws = reg.j.user.workspace_id;
const proj = (await jar.call("POST", "/api/projects/direct", { customer_name: "Northgate Warehousing", service_requested: "Sump testing", stage: "SCHEDULED", value: 5000 })).j;
const jobId = proj.id || proj.job?.id;
const today = new Date().toISOString().slice(0, 10);
const wo1 = (await jar.call("POST", `/api/jobs/${jobId}/work-orders`, { title: "Mobilize + sump test", scheduled_start: today + "T09:00:00" })).j;
const wo2 = (await jar.call("POST", `/api/jobs/${jobId}/work-orders`, { title: "Retest + report", scheduled_start: today + "T13:00:00" })).j;

test("project cannot enter IN_PROGRESS without a started work order", async () => {
  const r = await jar.call("POST", `/api/jobs/${jobId}/stage`, { to: "IN_PROGRESS" });
  assert.equal(r.status, 422, r.text);
  assert.equal(r.j.error.code, "wo_not_started");
  assert.ok(r.j.error.candidates.length >= 2);
  assert.ok(r.j.error.candidates.filter((c: any) => c.scheduled_today).length >= 2);
});

test("start with multiple today WOs asks which; picking one starts project", async () => {
  const ask = await jar.call("POST", `/api/jobs/${jobId}/start`, {});
  assert.equal(ask.status, 409, ask.text);
  assert.equal(ask.j.error.code, "pick_work_order");
  const go = await jar.call("POST", `/api/jobs/${jobId}/start`, { work_order_ids: [wo1.id] });
  assert.equal(go.status, 200, go.text);
  assert.equal(go.j.stage, "IN_PROGRESS");
  const wo = db.prepare("SELECT status FROM work_orders WHERE id=?").get(wo1.id) as any;
  assert.equal(wo.status, "in_progress");
});

test("completing last WO auto-completes project; reopening reopens it", async () => {
  const early = await jar.call("POST", `/api/jobs/${jobId}/stage`, { to: "WORK_COMPLETED" });
  assert.equal(early.status, 422, "open WOs block manual completion");
  await jar.call("PATCH", `/api/work-orders/${wo1.id}`, { status: "completed", override_reason: "test" });
  let job = db.prepare("SELECT stage FROM jobs WHERE id=?").get(jobId) as any;
  assert.equal(job.stage, "IN_PROGRESS", "one WO still open");
  const done = await jar.call("PATCH", `/api/work-orders/${wo2.id}`, { status: "in_progress" });
  assert.equal(done.j.project_stage, "IN_PROGRESS");
  // direct project auto-created a third WO — complete everything else too
  for (const w of db.prepare("SELECT id FROM work_orders WHERE job_id=? AND status NOT IN ('completed','cancelled') AND id!=?").all(jobId, wo2.id) as any[])
    await jar.call("PATCH", `/api/work-orders/${w.id}`, { status: "completed", override_reason: "test" });
  const fin = await jar.call("PATCH", `/api/work-orders/${wo2.id}`, { status: "completed", override_reason: "test" });
  assert.equal(fin.j.project_stage, "WORK_COMPLETED");
  const reopen = await jar.call("PATCH", `/api/work-orders/${wo2.id}`, { status: "in_progress" });
  assert.equal(reopen.j.project_stage, "IN_PROGRESS");
  await jar.call("PATCH", `/api/work-orders/${wo2.id}`, { status: "completed", override_reason: "test" });
});

test("payment history, summary, and void restore balance exactly", async () => {
  const invId = "inv178a";
  db.prepare("INSERT INTO invoices (id,workspace_id,job_id,number,status,total,paid_amount,issued_at,due_at,created_at) VALUES (?,?,?,?,'sent',2400,0,'2026-11-01','2026-11-15',datetime('now'))").run(invId, ws, jobId, "10412");
  const pay = await jar.call("POST", `/api/invoices/${invId}/payments`, { amount: 1000, method: "check", reference: "5510", received_at: "2026-12-10", note: "Partial" });
  assert.equal(pay.status, 201, pay.text);
  const hist = (await jar.call("GET", `/api/invoices/${invId}/payments`)).j;
  assert.equal(hist.length, 1);
  assert.equal(hist[0].method, "check");
  assert.equal(hist[0].reference, "5510");
  assert.ok(String(hist[0].paid_at).startsWith("2026-12-10"), "backdated receipt kept");
  const sum = (await jar.call("GET", "/api/invoices/summary")).j;
  assert.equal(sum.outstanding, 1400);
  assert.equal(sum.overdue, 1400);
  const noReason = await jar.call("POST", `/api/payments/${hist[0].id}/void`, {});
  assert.equal(noReason.status, 422);
  const v = await jar.call("POST", `/api/payments/${hist[0].id}/void`, { reason: "Wrong invoice" });
  assert.equal(v.status, 200, v.text);
  const inv = db.prepare("SELECT paid_amount, status FROM invoices WHERE id=?").get(invId) as any;
  assert.equal(inv.paid_amount, 0);
  assert.equal(inv.status, "sent");
  const hist2 = (await jar.call("GET", `/api/invoices/${invId}/payments`)).j;
  assert.ok(hist2[0].voided_at && hist2[0].void_reason === "Wrong invoice", "void stays in history");
});
