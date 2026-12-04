// v136: project closing is restricted — can_close_projects permission (admins /
// operations directors by role; anyone else only via the Settings grant).
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.chdir(mkdtempSync(join(tmpdir(), "wp-v136-")));
const dbm = await import("../server/db.ts");
dbm.initSchema();
const { db, hashPassword } = dbm;
await import("../server/index.ts");
const { app } = await import("../server/app.ts");
const srv = app.listen(0);
const base = `http://127.0.0.1:${(srv.address() as any).port}`;

class Jar {
  cookie = "";
  async call(method: string, p: string, body?: any) {
    const r = await fetch(base + p, { method, headers: { "content-type": "application/json", cookie: this.cookie }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get("set-cookie"); if (sc) this.cookie = sc.split(";")[0];
    const text = await r.text(); let j: any = null; try { j = JSON.parse(text); } catch { }
    return { status: r.status, j, text };
  }
}
const PW = ["v136", "pw", "1360"].join("-");
const owner = new Jar();
const reg = await owner.call("POST", "/api/auth/register", { name: "Olivia Owner", email: "owner@v136.test", password: PW, business_name: "V136 Co" });
const wsId = reg.j.user.workspace_id;
db.prepare("INSERT INTO users (id, workspace_id, name, email, password_hash, role) VALUES ('u_pm136', ?, 'Pat PM', 'pm@v136.test', ?, 'PM')").run(wsId, hashPassword(PW));
const pm = new Jar(); await pm.call("POST", "/api/auth/login", { email: "pm@v136.test", password: PW });
const dp = await owner.call("POST", "/api/projects/direct", { customer_name: "Close Gate LLC", service_requested: "Abatement", value: 9000, stage: "IN_PROGRESS" });
const jobId = dp.j.id;

test("a PM without the grant cannot close a project (403), but can move other stages", async () => {
  const blocked = await pm.call("POST", `/api/jobs/${jobId}/stage`, { to: "CLOSED" });
  assert.equal(blocked.status, 403, blocked.text);
  assert.equal(blocked.j.error.code, "close_forbidden");
  const okMove = await pm.call("POST", `/api/jobs/${jobId}/stage`, { to: "ON_HOLD" });
  assert.equal(okMove.status, 200, okMove.text);
});

test("the owner passes the permission gate — readiness still applies, waive with reason closes", async () => {
  const notReady = await owner.call("POST", `/api/jobs/${jobId}/stage`, { to: "CLOSED" });
  assert.equal(notReady.status, 422, notReady.text);
  assert.equal(notReady.j.error.code, "not_ready");
  const waived = await owner.call("POST", `/api/jobs/${jobId}/stage`, { to: "CLOSED", waive: true, reason: "Verified complete with the client" });
  assert.equal(waived.status, 200, waived.text);
  assert.equal(db.prepare("SELECT stage FROM jobs WHERE id=?").get(jobId).stage, "CLOSED");
});

test("granting Close projects in Settings lets the PM close (and waive) too", async () => {
  await owner.call("POST", `/api/jobs/${jobId}/stage`, { to: "IN_PROGRESS" });
  const grant = await owner.call("PATCH", "/api/team/u_pm136", { permissions: { can_close_projects: true } });
  assert.equal(grant.status, 200, grant.text);
  assert.equal(grant.j.user.permissions.can_close_projects, true);
  const closed = await pm.call("POST", `/api/jobs/${jobId}/stage`, { to: "CLOSED", waive: true, reason: "Paperwork confirmed" });
  assert.equal(closed.status, 200, closed.text);
  assert.equal(db.prepare("SELECT stage FROM jobs WHERE id=?").get(jobId).stage, "CLOSED");
});
