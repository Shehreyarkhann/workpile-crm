// v132: notification coverage — payment received, WO completed, inspection failed,
// and unread alerts surfaced in /api/field/home.
import { test } from "node:test";
import assert from "node:assert";
import fs from "node:fs"; import os from "node:os"; import path from "node:path";
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lf-v132-"));
process.chdir(dir); process.env.LEADFLOW_DB = path.join(dir, "t.db");
await import("../server/index.ts");
const { app } = await import("../server/app.ts");
const { db, uid, now, hashPassword } = await import("../server/db.ts");
const srv = app.listen(0); const base = `http://127.0.0.1:${(srv.address() as any).port}`;
class Jar { c = ""; async call(method: string, p: string, body?: any) { const r = await fetch(base + p, { method, headers: { "content-type": "application/json", cookie: this.c }, body: body === undefined ? undefined : JSON.stringify(body) }); const sc = r.headers.get("set-cookie"); if (sc) this.c = sc.split(";")[0]; const text = await r.text(); let j: any = null; try { j = JSON.parse(text); } catch { } return { status: r.status, j, text }; } }
const PW = ["v132", "pw", "1320"].join("-");
const jarA = new Jar();
const reg = await jarA.call("POST", "/api/auth/register", { name: "Owner A", email: "a@v132.test", password: PW, business_name: "V132 Notify Co" });
const A = reg.j.user; const ws = A.workspace_id;
// second owner, inserted directly (same workspace)
const hash = hashPassword(PW);
db.prepare("INSERT INTO users (id, workspace_id, name, email, password_hash, role, active, created_at) VALUES (?,?,?,?,?,?,?,?)").run(uid("usr"), ws, "Owner B", "b@v132.test", hash, "OWNER", 1, now());
const jarB = new Jar();
const loginB = await jarB.call("POST", "/api/auth/login", { email: "b@v132.test", password: PW });
assert.equal(loginB.status, 200, loginB.text);
const notifsFor = (uidX: string) => db.prepare("SELECT * FROM notifications WHERE user_id=? ORDER BY created_at").all(uidX) as any[];
const proj = await jarA.call("POST", "/api/projects/direct", { customer_name: "Notify Estates", service_requested: "Asbestos survey", value: 8000, stage: "IN_PROGRESS" });
const jobId = proj.j.id;
const wo = await jarA.call("POST", `/api/jobs/${jobId}/work-orders`, { title: "Survey the attic", pm_id: A.id });

test("payment recorded by A notifies B (not A)", async () => {
  const inv = await jarA.call("POST", `/api/jobs/${jobId}/invoice`, {});
  assert.equal(inv.status, 201, inv.text);
  const pay = await jarA.call("POST", `/api/jobs/${jobId}/payments`, { amount: 2500, method: "check", reference: "1042" });
  assert.equal(pay.status, 201, pay.text);
  const bNotifs = notifsFor(loginB.j.user.id).filter(n => n.type === "payment.received");
  assert.equal(bNotifs.length, 1);
  assert.match(bNotifs[0].body, /2,500/);
  assert.equal(notifsFor(A.id).filter(n => n.type === "payment.received").length, 0);
});

test("WO completed by A notifies B; field/home carries B's unread alerts", async () => {
  const done = await jarA.call("PATCH", `/api/work-orders/${wo.j.id}`, { status: "completed", override_reason: "test" });
  assert.equal(done.status, 200, done.text);
  assert.equal(notifsFor(loginB.j.user.id).filter(n => n.type === "wo.completed").length, 1);
  const home = await jarB.call("GET", "/api/field/home");
  assert.equal(home.status, 200, home.text);
  const types = (home.j.alerts || []).map((a: any) => a.type);
  assert.ok(types.includes("payment.received") && types.includes("wo.completed"), "alerts: " + types.join(","));
});

test("failed inspection notifies the PM and owners", async () => {
  const wo2 = await jarA.call("POST", `/api/jobs/${jobId}/work-orders`, { title: "Containment check", pm_id: A.id });
  const insp = await jarA.call("POST", `/api/work-orders/${wo2.j.id}/inspections`, { title: "Visual clearance", inspector_id: A.id });
  await jarA.call("POST", `/api/inspections/${insp.j.id}/start`, {});
  const det = await jarA.call("GET", `/api/inspections/${insp.j.id}`);
  const reqItems = (det.j.sections || []).flatMap((x: any) => x.items || []).filter((i: any) => i.photo_required);
  const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
  for (const it of reqItems) await jarA.call("POST", "/api/attachments", { entity_type: "inspection", entity_id: insp.j.id, item_key: it.key, tag: "during", name: "req.png", mime: "image/png", data_base64: PNG, category: "photo_evidence" });
  const sub = await jarA.call("POST", `/api/inspections/${insp.j.id}/submit`, {});
  assert.equal(sub.status, 200, sub.text);
  const dec = await jarB.call("POST", `/api/inspections/${insp.j.id}/decide`, { result: "failed" });
  assert.equal(dec.status, 200, dec.text);
  assert.ok(notifsFor(A.id).some(n => n.type === "inspection_failed"), "PM A notified of the failure");
});
