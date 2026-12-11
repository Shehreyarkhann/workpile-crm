// v175: document readers — payment confirmation codes, cap/bounced/one-check,
// invoice verification.
import { test } from "node:test";
import assert from "node:assert";
import fs from "node:fs"; import os from "node:os"; import path from "node:path";
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lf-v175-"));
process.chdir(dir); process.env.LEADFLOW_DB = path.join(dir, "t.db");
await import("../server/index.ts");
const { app } = await import("../server/app.ts");
const { db } = await import("../server/db.ts");
const srv = app.listen(0); const base = `http://127.0.0.1:${(srv.address() as any).port}`;
class Jar { c = ""; async call(method: string, p: string, body?: any) { const r = await fetch(base + p, { method, headers: { "content-type": "application/json", cookie: this.c }, body: body === undefined ? undefined : JSON.stringify(body) }); const sc = r.headers.get("set-cookie"); if (sc) this.c = sc.split(";")[0]; const text = await r.text(); let j: any = null; try { j = JSON.parse(text); } catch { } return { status: r.status, j, text }; } }
const PW = ["v175", "pw", "1750"].join("-");
const jar = new Jar();
const reg = await jar.call("POST", "/api/auth/register", { name: "Doc Owner", email: "doc@v175.test", password: PW, business_name: "V175 Doc Co" });
const ws = reg.j.user.workspace_id;
const mkInv = (number: string, total: number) => { const id = "inv" + number; db.prepare("INSERT INTO invoices (id,workspace_id,number,status,total,paid_amount,issued_at,created_at) VALUES (?,?,?,'sent',?,0,'2026-10-01',datetime('now'))").run(id, ws, number, total); return id; };
mkInv("10412", 2400); mkInv("10413", 1800);

const SLIP = `REMITTANCE ADVICE
Date: 11/20/2026
Check Number: 5510
Invoice 10412    $2,400.00
Invoice 10413    $900.00
Check Total: $3,300.00`;

test("payment slip: full + partial counted with codes, apply records money", async () => {
  const r = await jar.call("POST", "/api/compliance/documents/read", { text: SLIP, source_label: "check stub" });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.j.kind, "payment");
  const items = r.j.items.filter((i: any) => i.kind === "payment");
  assert.equal(items.length, 2, JSON.stringify(r.j.items));
  assert.equal(items.find((i: any) => i.invoice_number === "10412").amount, 2400);
  const a = await jar.call("POST", `/api/compliance/documents/${r.j.id}/apply`, { accept: items.map((i: any) => i.id) });
  assert.equal(a.status, 200, a.text);
  const inv1 = db.prepare("SELECT * FROM invoices WHERE number='10412'").get() as any;
  assert.equal(inv1.paid_amount, 2400);
  assert.equal(inv1.status, "paid");
  (globalThis as any).__slip = SLIP;
});

test("same check read again is not counted twice", async () => {
  const r = await jar.call("POST", "/api/compliance/documents/read", { text: SLIP, source_label: "check stub again" });
  const items = r.j.items.filter((i: any) => i.kind === "payment" && i.amount > 0);
  const a = await jar.call("POST", `/api/compliance/documents/${r.j.id}/apply`, { accept: items.map((i: any) => i.id) });
  assert.equal(a.status, 200, a.text);
  assert.ok(a.j.skipped.length >= 1, JSON.stringify(a.j));
  const inv2 = db.prepare("SELECT * FROM invoices WHERE number='10413'").get() as any;
  assert.ok(inv2.paid_amount <= 900, "no double count: " + inv2.paid_amount);
});

test("bounced check never counts; invoice doc verifies total", async () => {
  const bounced = SLIP.replace("Check Number: 5510", "Check Number: 5511 BOUNCED");
  const r = await jar.call("POST", "/api/compliance/documents/read", { text: bounced });
  const items = r.j.items.filter((i: any) => i.kind === "payment");
  assert.ok(items.every((i: any) => i.amount === 0 && i.code === "b"), JSON.stringify(items));
  const invDoc = `V175 Doc Co\nINVOICE #10413\nDate: 10/01/2026\nBill To: Summit Ridge\nSump testing  $1,800.00\nTotal Due $1,800.00\nRemit to V175 Doc Co`;
  const v = await jar.call("POST", "/api/compliance/documents/read", { text: invDoc });
  assert.equal(v.j.kind, "invoice");
  const verify = v.j.items.find((i: any) => i.kind === "invoice_verify");
  assert.ok(verify && verify.match === true, JSON.stringify(v.j.items));
});
