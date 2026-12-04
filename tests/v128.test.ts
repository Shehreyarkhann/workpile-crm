// v128: Field Near Me — geo columns, /api/field/nearby radius merge, check-ins.
import { test } from "node:test";
import assert from "node:assert";
import fs from "node:fs"; import os from "node:os"; import path from "node:path";
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lf-v128-"));
process.chdir(dir); process.env.LEADFLOW_DB = path.join(dir, "t.db");
await import("../server/index.ts");
const { app } = await import("../server/app.ts");
const { db } = await import("../server/db.ts");
const srv = app.listen(0); const base = `http://127.0.0.1:${(srv.address() as any).port}`;
class Jar { c = ""; async call(method: string, p: string, body?: any) { const r = await fetch(base + p, { method, headers: { "content-type": "application/json", cookie: this.c }, body: body === undefined ? undefined : JSON.stringify(body) }); const sc = r.headers.get("set-cookie"); if (sc) this.c = sc.split(";")[0]; const text = await r.text(); let j: any = null; try { j = JSON.parse(text); } catch { } return { status: r.status, j, text }; } }
const PW = ["v128", "pw", "1280"].join("-");
const jar = new Jar();
await jar.call("POST", "/api/auth/register", { name: "Field PM", email: "pm@v128.test", password: PW, business_name: "V128 Geo Co" });
const me = (await jar.call("GET", "/api/auth/me")).j.user;
const SITE = { lat: 40.7234, lng: -73.2454 }; // Bay Shore, NY
const proj = await jar.call("POST", "/api/projects/direct", { customer_name: "Harbor Point HOA", service_requested: "Mold remediation", value: 9000, stage: "IN_PROGRESS" });
const jobId = proj.j.id;
db.prepare("UPDATE jobs SET lat=?, lng=? WHERE id=?").run(SITE.lat, SITE.lng, jobId);
db.prepare("UPDATE leads SET lat=?, lng=? WHERE id=(SELECT lead_id FROM jobs WHERE id=?)").run(SITE.lat, SITE.lng, jobId);
const wo = await jar.call("POST", `/api/jobs/${jobId}/work-orders`, { title: "Containment setup", pm_id: me.id });
const insp = await jar.call("POST", `/api/work-orders/${wo.j.id}/inspections`, { title: "Visual clearance" });

test("WO and inspection inherit job coordinates at creation", () => {
  const w = db.prepare("SELECT lat, lng FROM work_orders WHERE id=?").get(wo.j.id) as any;
  assert.equal(w.lat, SITE.lat); assert.equal(w.lng, SITE.lng);
  const i = db.prepare("SELECT lat, lng FROM inspections WHERE job_id=?").get(jobId) as any;
  assert.ok(i, "inspection exists: " + insp.text);
  assert.equal(i.lat, SITE.lat);
});

test("nearby at the site returns WO + inspection + project, nearest first, mine flagged", async () => {
  const r = await jar.call("GET", `/api/field/nearby?lat=${SITE.lat}&lng=${SITE.lng}&radius_mi=1`);
  assert.equal(r.status, 200, r.text);
  const kinds = r.j.items.map((x: any) => x.kind);
  assert.ok(kinds.includes("inspection") && kinds.includes("project"), "kinds: " + kinds.join(","));
  assert.ok(r.j.items.filter((x: any) => x.kind === "work_order").length >= 1, "at least the created WO (plus the auto W01)");
  assert.ok(r.j.items.some((x: any) => x.kind === "work_order" && x.id === wo.j.id), "my WO present");
  assert.ok(r.j.items.every((x: any) => x.distance_mi <= 0.01));
  const woItem = r.j.items.find((x: any) => x.kind === "work_order");
  assert.equal(woItem.mine, true);
  assert.equal(woItem.customer, "Harbor Point HOA");
});

test("nearby from far away with a 1mi radius returns nothing; bad coords 400", async () => {
  const r = await jar.call("GET", `/api/field/nearby?lat=40.9&lng=-73.0&radius_mi=1`);
  assert.equal(r.j.count, 0);
  const bad = await jar.call("GET", `/api/field/nearby?lat=abc&lng=0`);
  assert.equal(bad.status, 400);
});

test("check-in lands on the work order; check-out follows", async () => {
  const ci = await jar.call("POST", "/api/field/checkin", { entity_type: "work_order", entity_id: wo.j.id, lat: SITE.lat, lng: SITE.lng });
  assert.equal(ci.status, 201, ci.text);
  assert.equal(ci.j.kind, "in");
  const det = await jar.call("GET", `/api/work-orders/${wo.j.id}`);
  assert.equal(det.j.checkins.length, 1);
  const co = await jar.call("POST", "/api/field/checkin", { entity_type: "work_order", entity_id: wo.j.id, kind: "out" });
  assert.equal(co.j.kind, "out");
  const det2 = await jar.call("GET", `/api/work-orders/${wo.j.id}`);
  assert.equal(det2.j.checkins[0].kind, "out");
  const missing = await jar.call("POST", "/api/field/checkin", { entity_type: "work_order", entity_id: "wo_nope" });
  assert.equal(missing.status, 404);
});
