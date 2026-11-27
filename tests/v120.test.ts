// v120 — P1: photo evidence gates (S5), Integrity Center scanner (S4),
// reconciliation import (S6). Each scope acceptance criterion maps to a test.
import { test, before } from "node:test";
import assert from "node:assert";
import fs from "node:fs"; import os from "node:os"; import path from "node:path";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "lf-v120-"));
process.env.LEADFLOW_DB = path.join(tmp, "test.db");
process.env.PORT = String(20000 + Math.floor(Math.random() * 20000));
delete process.env.BASE_URL;
delete process.env.STRIPE_SECRET_KEY;
process.chdir(tmp);

const PW = ["v120", "pw", "1200"].join("-");
let B = ""; let dbm: any;
const jar = () => ({ cookie: "" });
async function call(c: any, method: string, p: string, body?: any) {
  const r = await fetch(B + p, { method, headers: { "content-type": "application/json", ...(c.cookie ? { cookie: c.cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const sc = r.headers.get("set-cookie"); if (sc) c.cookie = sc.split(";")[0];
  const t = await r.text(); let j: any = null; try { j = JSON.parse(t); } catch {}
  return { status: r.status, j, text: t };
}
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const daysAgo = (n: number) => new Date(Date.now() - n * 86400000).toISOString();
let A: any, wsId = "";
const db = () => dbm.db;

before(async () => {
  dbm = await import("../server/db.ts"); dbm.initSchema();
  await import("../server/index.ts");
  const appMod: any = await import("../server/app.ts");
  await new Promise<void>((res) => { const s = appMod.app.listen(0, () => { B = `http://127.0.0.1:${(s.address() as any).port}`; res(); }); });
  A = jar();
  const ra = await call(A, "POST", "/api/auth/register", { name: "Olivia Owner", email: "o@v120.co", password: PW, business_name: "V120 Co" });
  assert.equal(ra.status, 201, JSON.stringify(ra.j));
  const me = await call(A, "GET", "/api/auth/me"); wsId = me.j.user.workspace_id;
});

async function directProject(customer: string, value: number) {
  const r = await call(A, "POST", "/api/projects/direct", { customer_name: customer, service_requested: "Mold remediation", value });
  assert.equal(r.status, 201, JSON.stringify(r.j));
  return r.j;
}
async function firstWO(jobId: string) {
  const wos = await call(A, "GET", `/api/jobs/${jobId}/work-orders`);
  return wos.j[0];
}

test("S5: WO completion blocked without the required after photo; upload clears it", async () => {
  const job = await directProject("Photo Gate LLC", 1000);
  const wo = await firstWO(job.id);
  const blocked = await call(A, "PATCH", `/api/work-orders/${wo.id}`, { status: "completed" });
  assert.equal(blocked.status, 422, JSON.stringify(blocked.j));
  assert.equal(blocked.j.error.code, "photos_missing");
  assert.deepEqual(blocked.j.error.missing, ["after"]);
  const up = await call(A, "POST", "/api/attachments", { entity_type: "work_order", entity_id: wo.id, name: "after.jpg", mime: "image/jpeg", data_base64: PNG, tag: "after" });
  assert.equal(up.status, 201, JSON.stringify(up.j));
  const detail = await call(A, "GET", `/api/work-orders/${wo.id}`);
  assert.equal(detail.j.photo_gate.blocked, false);
  assert.equal(detail.j.photo_gate.after, 1);
  const done = await call(A, "PATCH", `/api/work-orders/${wo.id}`, { status: "completed" });
  assert.equal(done.status, 200, JSON.stringify(done.j));
});

test("S5: rule 'both' names the missing before photo; OWNER override with reason is audited", async () => {
  const rule = await call(A, "POST", "/api/integrity/photo-rule", { rule: "both" });
  assert.equal(rule.status, 200, JSON.stringify(rule.j));
  const job = await directProject("Both Rule Inc", 1000);
  const wo = await firstWO(job.id);
  await call(A, "POST", "/api/attachments", { entity_type: "work_order", entity_id: wo.id, name: "after.jpg", mime: "image/jpeg", data_base64: PNG, tag: "after" });
  const blocked = await call(A, "PATCH", `/api/work-orders/${wo.id}`, { status: "completed" });
  assert.equal(blocked.status, 422);
  assert.deepEqual(blocked.j.error.missing, ["before"]);
  const noReason = await call(A, "PATCH", `/api/work-orders/${wo.id}`, { status: "completed", override_reason: "" });
  assert.equal(noReason.status, 422);
  const ok = await call(A, "PATCH", `/api/work-orders/${wo.id}`, { status: "completed", override_reason: "Before shots are on the client's camera roll; verified on site" });
  assert.equal(ok.status, 200, JSON.stringify(ok.j));
  const audits = db().prepare("SELECT * FROM audit_log WHERE workspace_id=? AND action='wo_complete_override' AND entity_id=?").all(wsId, wo.id) as any[];
  assert.ok(audits.some(a => String(a.diff).includes("photos_missing")), "override audit carries the missing set");
  await call(A, "POST", "/api/integrity/photo-rule", { rule: "after" });
});

test("S4: scanner surfaces each seeded drift condition exactly once; fixes clear them", async () => {
  // check 13: pay 700 against a 500 invoice -> 200 unallocated, backdated 8d
  const job = await directProject("Limbo Money Co", 500);
  const inv = await call(A, "POST", `/api/jobs/${job.id}/invoice`, {});
  assert.equal(inv.status, 201, JSON.stringify(inv.j));
  const pay = await call(A, "POST", `/api/jobs/${job.id}/payments`, { amount: 700, method: "check", reference: "1042" });
  assert.equal(pay.status, 201, JSON.stringify(pay.j));
  assert.equal(pay.j.unallocated, 200);
  db().prepare("UPDATE payments SET created_at=? WHERE workspace_id=? AND job_id=?").run(daysAgo(8), wsId, job.id);
  // check 4 + 7: WO completed 15d ago by override (no photos), never invoiced
  const job4 = await directProject("Uninvoiced Works", 900);
  const wo4 = await firstWO(job4.id);
  const done = await call(A, "PATCH", `/api/work-orders/${wo4.id}`, { status: "completed", override_reason: "Paper sign-off in office" });
  assert.equal(done.status, 200, JSON.stringify(done.j));
  db().prepare("UPDATE work_orders SET completed_at=? WHERE id=?").run(daysAgo(15), wo4.id);
  // check 9: old unpaid invoice, never chased
  const job9 = await directProject("Never Chased LLC", 300);
  const inv9 = await call(A, "POST", `/api/jobs/${job9.id}/invoice`, {});
  db().prepare("UPDATE invoices SET issued_at=? WHERE id=?").run(daysAgo(31), inv9.j.id);
  // checks 5 + 6: proposals seeded directly (past validity; sent 95d ago)
  const lead = db().prepare("SELECT * FROM leads WHERE workspace_id=? LIMIT 1").get(wsId) as any;
  db().prepare("INSERT INTO proposals (id, workspace_id, lead_id, status, total, sent_at, expires_at, created_at) VALUES (?,?,?,?,?,?,?,?)").run("prop_exp", wsId, lead.id, "sent", 100, daysAgo(40), daysAgo(2), daysAgo(40));
  db().prepare("INSERT INTO proposals (id, workspace_id, lead_id, status, total, sent_at, expires_at, created_at) VALUES (?,?,?,?,?,?,?,?)").run("prop_old", wsId, lead.id, "sent", 200, daysAgo(95), daysAgo(60), daysAgo(95));

  const scan = await call(A, "GET", "/api/integrity");
  assert.equal(scan.status, 200, JSON.stringify(scan.j));
  const byCheck = (n: number) => scan.j.hits.filter((h: any) => h.check === n);
  assert.equal(byCheck(13).length, 1, "one unallocated-payment hit"); assert.equal(byCheck(13)[0].job_id, job.id);
  assert.equal(byCheck(4).length, 1, "one complete-uninvoiced hit"); assert.equal(byCheck(4)[0].job_id, job4.id);
  assert.equal(byCheck(7).length, 1, "one photos-missing hit"); assert.equal(byCheck(7)[0].wo_id, wo4.id);
  assert.equal(byCheck(9).length, 1, "one unpaid-unchased hit"); assert.equal(byCheck(9)[0].invoice_id, inv9.j.id);
  assert.equal(byCheck(5).length, 2, "both seeded proposals are past validity");
  assert.equal(byCheck(6).length, 1, "one 90+ hit");
  const q = await call(A, "GET", "/api/queue");
  const cards = q.j.items.filter((i: any) => i.type === "integrity" && i.job_id === job.id);
  assert.equal(cards.length, 1, "exactly one queue card for the limbo money");
  const fix = await call(A, "POST", "/api/integrity/fix", { check: 5, proposal_id: "prop_exp" });
  assert.equal(fix.status, 200, JSON.stringify(fix.j));
  const scan2 = await call(A, "GET", "/api/integrity");
  assert.equal(scan2.j.hits.filter((h: any) => h.check === 5).length, 1, "the fixed one cleared; the other remains");
});

test("S6: payments CSV buckets matched / conflicting / no-source; only matched applies", async () => {
  const job = await directProject("Harbor Point HOA", 800);
  const inv = await call(A, "POST", `/api/jobs/${job.id}/invoice`, {});
  const csv = ["project_no,customer,amount,date,reference,method",
    `${job.project_no},Harbor Point HOA,800,2026-11-20,1042,check`,
    `${job.project_no},Harbor Point HOA,99999,2026-11-20,1043,check`,
    `,Unknown Customer LLC,100,2026-11-20,1044,check`,
    `,Harbor Point,50,2026-11-20,1045,check`].join("\n");
  const imp = await call(A, "POST", "/api/recon/import", { kind: "payments", csv, filename: "qb.csv" });
  assert.equal(imp.status, 201, JSON.stringify(imp.j));
  assert.deepEqual(imp.j.summary, { matched: 1, conflicting: 2, no_source: 1 });
  const full = await call(A, "GET", `/api/recon/${imp.j.id}`);
  const matched = full.j.rows.find((r: any) => r.bucket === "matched");
  const conflicting = full.j.rows.find((r: any) => r.bucket === "conflicting" && String(r.reason).includes("exceeds"));
  const bad = await call(A, "POST", `/api/recon/${imp.j.id}/apply`, { row_ids: [conflicting.id] });
  assert.equal(bad.j.applied.length, 0); assert.equal(bad.j.failed.length, 1);
  const invMid = db().prepare("SELECT status FROM invoices WHERE job_id=?").get(job.id) as any;
  assert.equal(invMid.status, "sent");
  const ok = await call(A, "POST", `/api/recon/${imp.j.id}/apply`, { row_ids: [matched.id] });
  assert.equal(ok.j.applied.length, 1, JSON.stringify(ok.j));
  const invEnd = db().prepare("SELECT status, paid_amount FROM invoices WHERE job_id=?").get(job.id) as any;
  assert.equal(invEnd.status, "paid"); assert.equal(invEnd.paid_amount, 800);
  const allocs = db().prepare("SELECT COUNT(*) c FROM payment_allocations WHERE workspace_id=? AND invoice_id=?").get(wsId, inv.j.id) as any;
  assert.equal(allocs.c, 1);
});

test("S6: invoices CSV creates a matched invoice on approval; duplicates conflict", async () => {
  const job = await directProject("Invoice Import Co", 450);
  const csv = ["project_no,customer,amount,number,status", `${job.project_no},Invoice Import Co,450,INV-9001,sent`].join("\n");
  const imp = await call(A, "POST", "/api/recon/import", { kind: "invoices", csv });
  assert.equal(imp.status, 201, JSON.stringify(imp.j));
  assert.equal(imp.j.summary.matched, 1);
  const full = await call(A, "GET", `/api/recon/${imp.j.id}`);
  const ok = await call(A, "POST", `/api/recon/${imp.j.id}/apply`, { row_ids: [full.j.rows[0].id] });
  assert.equal(ok.j.applied.length, 1, JSON.stringify(ok.j));
  const invs = db().prepare("SELECT * FROM invoices WHERE job_id=?").all(job.id) as any[];
  assert.equal(invs.length, 1); assert.equal(invs[0].total, 450); assert.equal(invs[0].number, "INV-9001");
  const imp2 = await call(A, "POST", "/api/recon/import", { kind: "invoices", csv: ["project_no,amount,number", `${job.project_no},450,INV-9001`].join("\n") });
  assert.equal(imp2.j.summary.conflicting, 1);
});
