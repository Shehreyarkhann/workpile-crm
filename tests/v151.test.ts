import { test } from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "wp-v151-"));
process.chdir(tmp);
process.env.LEADFLOW_DB = path.join(tmp, "test.db");
process.env.NODE_ENV = "test";
await import("../server/index.ts");
const appMod = await import("../server/app.ts");
const { db } = await import("../server/db.ts");
const srv = appMod.app.listen(0);
const base = `http://127.0.0.1:${(srv.address() as any).port}`;

class Jar {
  cookies = new Map<string, string>();
  async call(method: string, p: string, body?: any) {
    const h: any = { "content-type": "application/json" };
    if (this.cookies.size) h.cookie = [...this.cookies.entries()].map(([k, v]) => `${k}=${v}`).join("; ");
    const r = await fetch(base + p, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body), redirect: "manual" });
    const sc = (r.headers as any).getSetCookie?.() || [];
    for (const c of sc) { const [pair] = c.split(";"); const i = pair.indexOf("="); this.cookies.set(pair.slice(0, i).trim(), pair.slice(i + 1).trim()); }
    const text = await r.text();
    let j: any = null; try { j = JSON.parse(text); } catch {}
    return { status: r.status, j, text } as any;
  }
}
const jar = new Jar();
const pw = ["v151", "pw", "1510"].join("-");
await jar.call("POST", "/api/auth/register", { name: "V151 Owner", email: "v151@x.test", password: pw, business_name: "V151 Idle LLC" });
const ago = (h: number) => new Date(Date.now() - h * 3600 * 1000).toISOString();
const setIdle = (iso: string) => db.prepare("UPDATE sessions SET last_seen_at=?").run(iso);
const sessionCount = () => (db.prepare("SELECT COUNT(*) c FROM sessions").get() as any).c;

test("active session works; effective last-seen is fresh", async () => {
  const me = await jar.call("GET", "/api/auth/me");
  assert.equal(me.status, 200);
  const s = db.prepare("SELECT * FROM sessions LIMIT 1").get() as any;
  const eff = Date.parse(s.last_seen_at || s.created_at);
  assert.ok(Date.now() - eff < 120000, "created_at serves as the activity baseline until the first stamp");
});

test("7 hours idle is still signed in; the stamp refreshes", async () => {
  setIdle(ago(7));
  const me = await jar.call("GET", "/api/auth/me");
  assert.equal(me.status, 200);
  const s = db.prepare("SELECT * FROM sessions LIMIT 1").get() as any;
  assert.ok(Date.now() - Date.parse(s.last_seen_at) < 120000, "stamp refreshed after the request");
});

test("over 8 hours idle: session destroyed with idle_timeout", async () => {
  setIdle(ago(8.5));
  const me = await jar.call("GET", "/api/auth/me");
  assert.equal(me.status, 401);
  assert.equal(me.j.error.code, "idle_timeout");
  assert.equal(sessionCount(), 0, "session row deleted");
  const again = await jar.call("GET", "/api/auth/me");
  assert.equal(again.status, 401);
  assert.equal(again.j.error.code, "unauthorized", "after destruction it is a plain sign-in requirement");
});

test("signing back in after an idle timeout works", async () => {
  const r = await jar.call("POST", "/api/auth/login", { email: "v151@x.test", password: pw });
  assert.equal(r.status, 200);
  const me = await jar.call("GET", "/api/auth/me");
  assert.equal(me.status, 200);
});
