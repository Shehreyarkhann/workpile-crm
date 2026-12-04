// v130: Field P3 — completed_today / inspections_submitted_today in field/home; sign-off attachment category.
import { test } from "node:test";
import assert from "node:assert";
import fs from "node:fs"; import os from "node:os"; import path from "node:path";
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lf-v130-"));
process.chdir(dir); process.env.LEADFLOW_DB = path.join(dir, "t.db");
await import("../server/index.ts");
const { app } = await import("../server/app.ts");
const srv = app.listen(0); const base = `http://127.0.0.1:${(srv.address() as any).port}`;
class Jar { c = ""; async call(method: string, p: string, body?: any) { const r = await fetch(base + p, { method, headers: { "content-type": "application/json", cookie: this.c }, body: body === undefined ? undefined : JSON.stringify(body) }); const sc = r.headers.get("set-cookie"); if (sc) this.c = sc.split(";")[0]; const text = await r.text(); let j: any = null; try { j = JSON.parse(text); } catch { } return { status: r.status, j, text }; } }
const PW = ["v130", "pw", "1300"].join("-");
const jar = new Jar();
await jar.call("POST", "/api/auth/register", { name: "Field PM", email: "pm@v130.test", password: PW, business_name: "V130 Field Co" });
const me = (await jar.call("GET", "/api/auth/me")).j.user;
const proj = await jar.call("POST", "/api/projects/direct", { customer_name: "Bay School", service_requested: "Roof repair", value: 5000, stage: "IN_PROGRESS" });
const wo = await jar.call("POST", `/api/jobs/${proj.j.id}/work-orders`, { title: "Patch the gym roof", pm_id: me.id });

test("recap counters start at zero and count a completion", async () => {
  let home = await jar.call("GET", "/api/field/home");
  assert.equal(home.j.completed_today, 0);
  assert.equal(home.j.inspections_submitted_today, 0);
  const done = await jar.call("PATCH", `/api/work-orders/${wo.j.id}`, { status: "completed", override_reason: "field test" });
  assert.equal(done.status, 200, done.text);
  home = await jar.call("GET", "/api/field/home");
  assert.equal(home.j.completed_today, 1);
});

test("customer sign-off saves as a signoff attachment on the WO", async () => {
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]).toString("base64");
  const up = await jar.call("POST", "/api/attachments", { entity_type: "work_order", entity_id: wo.j.id, name: "Customer sign-off — J. Rivera.png", mime: "image/png", data_base64: png, category: "signoff" });
  assert.equal(up.status, 201, up.text);
  const det = await jar.call("GET", `/api/work-orders/${wo.j.id}`);
  const f = (det.j.files || []).find((x: any) => x.category === "signoff");
  assert.ok(f, "sign-off file listed on the WO");
});
