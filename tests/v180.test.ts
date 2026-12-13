// v180: editable money — contract override, invoice lines, payment edit.
import { test } from "node:test";
import assert from "node:assert";
import fs from "node:fs"; import os from "node:os"; import path from "node:path";
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lf-v180-"));
process.chdir(dir); process.env.LEADFLOW_DB = path.join(dir, "t.db");
await import("../server/index.ts");
const { app } = await import("../server/app.ts");
const { db } = await import("../server/db.ts");
const srv = app.listen(0); const base = `http://127.0.0.1:${(srv.address() as any).port}`;
class Jar { c = ""; async call(method: string, p: string, body?: any) { const r = await fetch(base + p, { method, headers: { "content-type": "application/json", cookie: this.c }, body: body === undefined ? undefined : JSON.stringify(body) }); const sc = r.headers.get("set-cookie"); if (sc) this.c = sc.split(";")[0]; const text = await r.text(); let j: any = null; try { j = JSON.parse(text); } catch { } return { status: r.status, j, text }; } }
const PW = ["v180", "pw", "1800"].join("-");
const jar = new Jar();
const reg = await jar.call("POST", "/api/auth/register", { name: "Money Owner", email: "money@v180.test", password: PW, business_name: "V180 Money Co" });
const ws = reg.j.user.workspace_id;
const proj = (await jar.call("POST", "/api/projects/direct", { customer_name: "Harbor Fuels", service_requested: "Tank testing", stage: "SCHEDULED", value: 10000 })).j;
const jobId = proj.id || proj.job?.id;
const jobRow = () => db.prepare("SELECT * FROM jobs WHERE id=?").get(jobId) as any;

test("contract total is editable as an override and resets cleanly", async () => {
  let r = await jar.call("PATCH", `/api/jobs/${jobId}/contract`, { amount: 12500, reason: "negotiated" });
  assert.equal(r.status, 200, r.text);
  assert.equal(jobRow().contract_override, 12500);
  const detail = (await jar.call("GET", `/api/jobs/${jobId}`)).j;
  assert.equal(detail.money.contract, 12500);
  assert.equal(detail.money.contract_source, "edited");
  assert.equal(detail.money.contract_base, 10000);
  r = await jar.call("PATCH", `/api/jobs/${jobId}/contract`, { amount: null });
  assert.equal(r.status, 200, r.text);
  assert.equal(jobRow().contract_override, null);
});

test("invoice amount edits through lines; floor is what's collected", async () => {
  const inv = (await jar.call("POST", `/api/jobs/${jobId}/invoice`, {})).j;
  const invId = inv.id || inv.invoice?.id;
  assert.ok(invId, JSON.stringify(inv));
  db.prepare("UPDATE invoices SET status='sent', total=4000, subtotal=4000, lines=? WHERE id=?")
    .run(JSON.stringify([{ description: "Tank test", qty: 1, price: 4000 }]), invId);
  const pay = await jar.call("POST", `/api/invoices/${invId}/payments`, { amount: 1500, method: "check", reference: "101" });
  assert.ok([200, 201].includes(pay.status), pay.text);
  // below collected -> refused, naming the floor
  let r = await jar.call("PATCH", `/api/invoices/${invId}`, { lines: [{ description: "Tank test", qty: 1, price: 1000 }] });
  assert.equal(r.status, 422, r.text);
  assert.match(r.j.error.message, /already collected/);
  // raise it: total + balance recompute, still partially paid
  r = await jar.call("PATCH", `/api/invoices/${invId}`, { lines: [{ description: "Tank test", qty: 1, price: 4000 }, { description: "Retest", qty: 2, price: 250 }] });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.j.total, 4500);
  assert.equal(r.j.balance, 3000);
  assert.equal(r.j.status, "partially_paid");
  (globalThis as any).__invId = invId;
});

test("payment amount edit re-allocates and balances follow", async () => {
  const invId = (globalThis as any).__invId;
  const p = db.prepare("SELECT * FROM payments WHERE workspace_id=? AND kind='invoice_payment' ORDER BY created_at DESC").get(ws) as any;
  // raise 1500 -> 4500: invoice becomes paid in full
  let r = await jar.call("PATCH", `/api/payments/${p.id}`, { amount: 4500, reference: "101R" });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.j.unallocated, 0);
  let inv = db.prepare("SELECT * FROM invoices WHERE id=?").get(invId) as any;
  assert.equal(inv.paid_amount, 4500);
  assert.equal(inv.status, "paid");
  // lower to 2000: back to partially paid, exact balance
  r = await jar.call("PATCH", `/api/payments/${p.id}`, { amount: 2000 });
  assert.equal(r.status, 200, r.text);
  inv = db.prepare("SELECT * FROM invoices WHERE id=?").get(invId) as any;
  assert.equal(inv.paid_amount, 2000);
  assert.equal(inv.status, "partially_paid");
  // overshoot: capped at balance, remainder named unallocated
  r = await jar.call("PATCH", `/api/payments/${p.id}`, { amount: 9999 });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.j.unallocated, 5499);
  inv = db.prepare("SELECT * FROM invoices WHERE id=?").get(invId) as any;
  assert.equal(inv.paid_amount, 4500);
});
