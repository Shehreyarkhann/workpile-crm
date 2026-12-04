// v131: inbox operator actions — detection, and executing with an operator-chosen
// custom date + switched kind (the v131 card's contract with executeAction).
import { test } from "node:test";
import assert from "node:assert";
import fs from "node:fs"; import os from "node:os"; import path from "node:path";
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lf-v131-"));
process.chdir(dir); process.env.LEADFLOW_DB = path.join(dir, "t.db");
await import("../server/index.ts");
const { app } = await import("../server/app.ts");
const { db, uid, now } = await import("../server/db.ts");
const srv = app.listen(0); const base = `http://127.0.0.1:${(srv.address() as any).port}`;
class Jar { c = ""; async call(method: string, p: string, body?: any) { const r = await fetch(base + p, { method, headers: { "content-type": "application/json", cookie: this.c }, body: body === undefined ? undefined : JSON.stringify(body) }); const sc = r.headers.get("set-cookie"); if (sc) this.c = sc.split(";")[0]; const text = await r.text(); let j: any = null; try { j = JSON.parse(text); } catch { } return { status: r.status, j, text }; } }
const PW = ["v131", "pw", "1310"].join("-");
const jar = new Jar();
const reg = await jar.call("POST", "/api/auth/register", { name: "Ops User", email: "ops@v131.test", password: PW, business_name: "V131 Ops Co" });
const ws = reg.j.user.workspace_id;
const itemId = uid("inb");
db.prepare("INSERT INTO inbox_items (id, workspace_id, category, from_name, from_email, subject, body, status, created_at) VALUES (?,?,?,?,?,?,?,?,?)")
  .run(itemId, ws, "lead", "Pat Rivera", "pat@example.com", "Mold in the basement", "Hi — can someone come out for a site visit next Friday at 10am? Thanks, Pat", "open", now());

test("detection offers the visit at the email's date", async () => {
  const r = await jar.call("POST", `/api/inbox/${itemId}/actions`, { draft: "" });
  assert.equal(r.status, 200, r.text);
  const visit = (r.j.actions || []).find((a: any) => a.kind === "schedule_visit");
  assert.ok(visit, "visit action detected: " + r.text.slice(0, 200));
  assert.ok(visit.when && !isNaN(new Date(visit.when).getTime()));
});

test("execute honors a custom date and a switched kind (callback)", async () => {
  const det = await jar.call("POST", `/api/inbox/${itemId}/actions`, { draft: "" });
  const visit = (det.j.actions || []).find((a: any) => a.kind === "schedule_visit");
  const custom = new Date(Date.now() + 5 * 86400000); custom.setHours(15, 30, 0, 0);
  const r = await jar.call("POST", `/api/inbox/${itemId}/actions/execute`, { action: { ...visit, kind: "callback", when: custom.toISOString(), title: "Call back Pat Rivera", draft_line: "We'll call you then." } });
  assert.equal(r.status, 201, r.text);
  assert.equal(r.j.created_kind, "task");
  const t = db.prepare("SELECT * FROM tasks WHERE id=?").get(r.j.created_id) as any;
  assert.equal(t.type, "callback");
  assert.equal(t.due_at, custom.toISOString());
});

test("execute still books a site visit at the suggested date", async () => {
  const det = await jar.call("POST", `/api/inbox/${itemId}/actions`, { draft: "" });
  const visit = (det.j.actions || []).find((a: any) => a.kind === "schedule_visit");
  const r = await jar.call("POST", `/api/inbox/${itemId}/actions/execute`, { action: visit });
  assert.equal(r.status, 201, r.text);
  assert.equal(r.j.created_kind, "site_visit");
  const v = db.prepare("SELECT * FROM site_visits WHERE id=?").get(r.j.created_id) as any;
  assert.equal(v.scheduled_at, visit.when);
});
