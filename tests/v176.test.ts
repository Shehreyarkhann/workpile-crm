// v176: edit-before-approve, undo hand changes, compliance agents.
import { test } from "node:test";
import assert from "node:assert";
import fs from "node:fs"; import os from "node:os"; import path from "node:path";
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lf-v176-"));
process.chdir(dir); process.env.LEADFLOW_DB = path.join(dir, "t.db");
await import("../server/index.ts");
const { app } = await import("../server/app.ts");
const { db } = await import("../server/db.ts");
const srv = app.listen(0); const base = `http://127.0.0.1:${(srv.address() as any).port}`;
class Jar { c = ""; async call(method: string, p: string, body?: any) { const r = await fetch(base + p, { method, headers: { "content-type": "application/json", cookie: this.c }, body: body === undefined ? undefined : JSON.stringify(body) }); const sc = r.headers.get("set-cookie"); if (sc) this.c = sc.split(";")[0]; const text = await r.text(); let j: any = null; try { j = JSON.parse(text); } catch { } return { status: r.status, j, text }; } }
const PW = ["v176", "pw", "1760"].join("-");
const jar = new Jar();
const reg = await jar.call("POST", "/api/auth/register", { name: "Agent Owner", email: "agent@v176.test", password: PW, business_name: "V176 Agent Co" });
const ws = reg.j.user.workspace_id;
const client = (await jar.call("POST", "/api/compliance/clients", { name: "Riverside Logistics" })).j;
const fac = (await jar.call("POST", "/api/compliance/facilities", { client_id: client.id, name: "Riverside — Bay 4", address: "9 Bay Street", city: "Farmingdale", county: "Suffolk", jurisdictions: "NYSDEC PBS", pbs_id: "1-222333" })).j;
await jar.call("POST", "/api/compliance/tanks", { facility_id: fac.id, label: "Tank 1 — Diesel", tank_type: "UST", capacity_gal: 10000, product: "Diesel", install_date: "2014-01-01", standard_set: true });

test("scope change is undoable from the change log", async () => {
  const tree = (await jar.call("GET", "/api/compliance/facilities/" + fac.id)).j;
  const ob = tree.tanks[0].components[0].obligations[0];
  await jar.call("PATCH", `/api/compliance/obligations/${ob.id}/scope`, { scope: "not_ours" });
  const changes = (await jar.call("GET", "/api/compliance/changes")).j;
  const undoable = changes.find((c: any) => c.undo_json && !c.undone_at);
  assert.ok(undoable, JSON.stringify(changes.slice(0, 3)));
  const r = await jar.call("POST", `/api/compliance/changes/${undoable.id}/undo`, {});
  assert.equal(r.status, 200, r.text);
  const tree2 = (await jar.call("GET", "/api/compliance/facilities/" + fac.id)).j;
  const ob2 = tree2.tanks[0].components.flatMap((c: any) => c.obligations).find((o: any) => o.id === ob.id);
  assert.equal(ob2.scope, "ours", "undo restored scope");
  const again = await jar.call("POST", `/api/compliance/changes/${undoable.id}/undo`, {});
  assert.equal(again.status, 422, "double undo refused");
});

test("extraction editable before approval", async () => {
  const id = "cex_test176";
  db.prepare("INSERT INTO cmp_extractions (id,workspace_id,source_label,raw_text,extracted,status,created_at) VALUES (?,?,?,'raw',?,'pending',datetime('now'))")
    .run(id, ws, "Field note", JSON.stringify({ kind: "signal", signal: "ATG operability test", result: "pass", date: "2026-01-01", event_type: "test", facility_id: fac.id }));
  const r = await jar.call("PATCH", `/api/compliance/extractions/${id}`, { date: "2026-11-02", result: "fail" });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.j.extracted.date, "2026-11-02");
  assert.equal(r.j.extracted.result, "fail");
  assert.equal(r.j.extracted.edited, true);
});

test("all five agents run on live data", async () => {
  const roster = (await jar.call("GET", "/api/compliance/agents")).j;
  assert.equal(roster.length, 5);
  for (const a of roster) {
    const r = await jar.call("POST", `/api/compliance/agents/${a.name}/run`, {});
    assert.equal(r.status, 200, a.name + " " + r.text);
    assert.ok(r.j.headline, a.name + " headline");
  }
  const bad = await jar.call("POST", "/api/compliance/agents/nope/run", {});
  assert.equal(bad.status, 404);
});
