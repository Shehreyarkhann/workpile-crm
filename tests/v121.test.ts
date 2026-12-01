// v121 — S7 financial variance guards: invoiced-over-contract flag +
// integrity item, deposit-terms flag, manual value-edit audit, and the
// signed figure superseding a typed value.
import { test, before } from "node:test";
import assert from "node:assert";
import fs from "node:fs"; import os from "node:os"; import path from "node:path";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "lf-v121-"));
process.env.LEADFLOW_DB = path.join(tmp, "test.db");
process.env.PORT = String(20000 + Math.floor(Math.random() * 20000));
delete process.env.BASE_URL;
delete process.env.STRIPE_SECRET_KEY;
process.chdir(tmp);

const PW = ["v121", "pw", "1210"].join("-");
let B = ""; let dbm: any;
const jar = () => ({ cookie: "" });
async function call(c: any, method: string, p: string, body?: any) {
  const r = await fetch(B + p, { method, headers: { "content-type": "application/json", ...(c.cookie ? { cookie: c.cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const sc = r.headers.get("set-cookie"); if (sc) c.cookie = sc.split(";")[0];
  const t = await r.text(); let j: any = null; try { j = JSON.parse(t); } catch {}
  return { status: r.status, j, text: t };
}
let A: any, wsId = "";
const db = () => dbm.db;

before(async () => {
  dbm = await import("../server/db.ts"); dbm.initSchema();
  await import("../server/index.ts");
  const appMod: any = await import("../server/app.ts");
  await new Promise<void>((res) => { const s = appMod.app.listen(0, () => { B = `http://127.0.0.1:${(s.address() as any).port}`; res(); }); });
  A = jar();
  const ra = await call(A, "POST", "/api/auth/register", { name: "Olivia Owner", email: "o@v121.co", password: PW, business_name: "V121 Co" });
  assert.equal(ra.status, 201, JSON.stringify(ra.j));
  const me = await call(A, "GET", "/api/auth/me"); wsId = me.j.user.workspace_id;
});

async function directProject(customer: string, value: number) {
  const r = await call(A, "POST", "/api/projects/direct", { customer_name: customer, service_requested: "Mold remediation", value });
  assert.equal(r.status, 201, JSON.stringify(r.j));
  return r.j;
}

test("S7: invoicing past the revised contract flags the project and raises an integrity item; a variance note clears both", async () => {
  const job = await directProject("Over Billed LLC", 1000);
  const inv = await call(A, "POST", `/api/jobs/${job.id}/invoice`, {});
  assert.equal(inv.status, 201, JSON.stringify(inv.j));
  // a second invoice appears (created outside, e.g. in the accounting system) — 400 over
  db().prepare("INSERT INTO invoices (id,workspace_id,lead_id,job_id,number,status,lines,total,paid_amount,issued_at,created_at) VALUES (?,?,?,?,?,?,?,?,0,?,?)")
    .run("inv_over", wsId, job.lead_id, job.id, "INV-EXT-1", "sent", "[]", 400, new Date().toISOString(), new Date().toISOString());
  const detail = await call(A, "GET", `/api/jobs/${job.id}`);
  assert.ok(detail.j.variance.over_invoiced, "over-invoice flag present");
  assert.equal(detail.j.variance.over_invoiced.over_by, 400);
  assert.equal(detail.j.variance.over_invoiced.revised, 1000);
  const scan = await call(A, "GET", "/api/integrity");
  const hits = scan.j.hits.filter((h: any) => h.check === 8 && h.job_id === job.id);
  assert.equal(hits.length, 1, "exactly one check-8 integrity item");
  // recording the approved explanation (variance note) clears flag + item
  await call(A, "PATCH", `/api/jobs/${job.id}`, { invoice_variance_note: "Client approved the extra containment verbally 11/28; CO paperwork to follow" });
  const detail2 = await call(A, "GET", `/api/jobs/${job.id}`);
  assert.equal(detail2.j.variance.over_invoiced, null);
  const scan2 = await call(A, "GET", "/api/integrity");
  assert.equal(scan2.j.hits.filter((h: any) => h.check === 8 && h.job_id === job.id).length, 0);
});

test("S7: manual value edits are audit-logged with old and new; the typed value rules until signing", async () => {
  const job = await directProject("Typed Value Co", 1000);
  const patch = await call(A, "PATCH", `/api/jobs/${job.id}`, { value: 1750 });
  assert.equal(patch.status, 200, JSON.stringify(patch.j));
  const audits = db().prepare("SELECT * FROM audit_log WHERE workspace_id=? AND action='job.value_edit' AND entity_id=?").all(wsId, job.id) as any[];
  assert.equal(audits.length, 1);
  const diff = JSON.parse(audits[0].diff);
  assert.equal(diff.from, 1000); assert.equal(diff.to, 1750);
  const detail = await call(A, "GET", `/api/jobs/${job.id}`);
  assert.equal(detail.j.money.contract, 1750, "no signed proposal: the typed value is the contract");
});

test("S7: a signed proposal supersedes the typed value, and its deposit terms flag until collected", async () => {
  const job = await directProject("Signed Supersedes Inc", 1000);
  // the customer signs a $2,000 proposal with a 25% deposit due on signing
  db().prepare("INSERT INTO proposals (id, workspace_id, lead_id, status, total, signed_at, created_at) VALUES (?,?,?,?,?,?,?)")
    .run("prop_s7", wsId, job.lead_id, "signed", 2000, new Date().toISOString(), new Date().toISOString());
  db().prepare("UPDATE jobs SET proposal_id='prop_s7' WHERE id=?").run(job.id);
  const detail = await call(A, "GET", `/api/jobs/${job.id}`);
  assert.equal(detail.j.money.contract, 2000, "the signed figure, not the typed $1,000");
  assert.ok(detail.j.variance.deposit_short, "deposit flag present");
  assert.equal(detail.j.variance.deposit_short.expected, 500);
  assert.equal(detail.j.variance.deposit_short.short_by, 500);
  // collect the deposit -> flag clears
  db().prepare("INSERT INTO payments (id, workspace_id, proposal_id, kind, amount, mode, status, created_at, paid_at) VALUES (?,?,?, 'deposit', 500, 'test', 'paid', ?, ?)")
    .run("pay_dep_s7", wsId, "prop_s7", new Date().toISOString(), new Date().toISOString());
  const detail2 = await call(A, "GET", `/api/jobs/${job.id}`);
  assert.equal(detail2.j.variance.deposit_short, null);
});
