// v174: obligation scope/priority, renewals runway, data-to-fix checks.
import { test } from "node:test";
import assert from "node:assert";
import fs from "node:fs"; import os from "node:os"; import path from "node:path";
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lf-v174-"));
process.chdir(dir); process.env.LEADFLOW_DB = path.join(dir, "t.db");
await import("../server/index.ts");
const { app } = await import("../server/app.ts");
const srv = app.listen(0); const base = `http://127.0.0.1:${(srv.address() as any).port}`;
class Jar { c = ""; async call(method: string, p: string, body?: any) { const r = await fetch(base + p, { method, headers: { "content-type": "application/json", cookie: this.c }, body: body === undefined ? undefined : JSON.stringify(body) }); const sc = r.headers.get("set-cookie"); if (sc) this.c = sc.split(";")[0]; const text = await r.text(); let j: any = null; try { j = JSON.parse(text); } catch { } return { status: r.status, j, text }; } }
const PW = ["v174", "pw", "1740"].join("-");
const jar = new Jar();
await jar.call("POST", "/api/auth/register", { name: "Fix Owner", email: "fix@v174.test", password: PW, business_name: "V174 Fix Co" });
const client = (await jar.call("POST", "/api/compliance/clients", { name: "Summit Ridge Fuel" })).j;
// Facility deliberately missing PBS + address; tank missing capacity/product.
const fac = (await jar.call("POST", "/api/compliance/facilities", { client_id: client.id, name: "Summit Ridge — Route 110", county: "Suffolk", jurisdictions: "NYSDEC PBS" })).j;
await jar.call("POST", "/api/compliance/tanks", { facility_id: fac.id, label: "Tank 1", tank_type: "UST", capacity_gal: 0, product: "", install_date: "2015-01-01", standard_set: true });
const soon = new Date(Date.now() + 45 * 86400000).toISOString().slice(0, 10);
await jar.call("POST", "/api/compliance/contracts", { facility_id: fac.id, client_id: client.id, title: "Annual testing agreement", scope: "All testing", covers: ["sump", "atg"], starts_on: "2026-01-01", ends_on: soon, annual_value: 9600 });

test("scope + priority set and read back", async () => {
  const tree = (await jar.call("GET", "/api/compliance/facilities/" + fac.id)).j;
  const ob = tree.tanks[0].components[0].obligations[0];
  const r = await jar.call("PATCH", `/api/compliance/obligations/${ob.id}/scope`, { scope: "follow_up", priority: "P2" });
  assert.equal(r.status, 200, r.text);
  const bad = await jar.call("PATCH", `/api/compliance/obligations/${ob.id}/scope`, { scope: "theirs" });
  assert.equal(bad.status, 422);
  const tree2 = (await jar.call("GET", "/api/compliance/facilities/" + fac.id)).j;
  const ob2 = tree2.tanks[0].components.flatMap((c: any) => c.obligations).find((o: any) => o.id === ob.id);
  assert.equal(ob2.scope, "follow_up");
  assert.equal(ob2.priority, "P2");
});

test("renewals runway buckets the contract at 60 days", async () => {
  const r = await jar.call("GET", "/api/compliance/renewals");
  assert.equal(r.status, 200, r.text);
  const item = r.j.items.find((i: any) => i.kind === "contract");
  assert.ok(item, JSON.stringify(r.j));
  assert.equal(item.bucket, "60");
  assert.ok(item.notice_by < item.ends_on, "notice date before end");
});

test("data checks find the planted issues; resolve works", async () => {
  const run = await jar.call("POST", "/api/compliance/data-checks/run", {});
  assert.equal(run.status, 200, run.text);
  const issues = (await jar.call("GET", "/api/compliance/data-issues")).j;
  const codes = issues.map((i: any) => i.code);
  for (const code of ["facility_no_pbs", "facility_no_address", "tank_no_capacity", "tank_no_product"])
    assert.ok(codes.includes(code), code + " in " + codes.join(","));
  const first = issues[0];
  const res = await jar.call("POST", `/api/compliance/data-issues/${first.id}/resolve`, { status: "dismissed" });
  assert.equal(res.status, 200, res.text);
  const after = (await jar.call("GET", "/api/compliance/data-issues")).j;
  assert.equal(after.length, issues.length - 1);
});
