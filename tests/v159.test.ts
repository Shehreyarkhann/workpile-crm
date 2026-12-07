// v159: a failed inspection that is later passed on re-inspection must clear
// the close-readiness inspection gate; an unredeemed failure must keep blocking.
import { test } from "node:test";
import assert from "node:assert";
import fs from "node:fs"; import os from "node:os"; import path from "node:path";
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lf-v159-"));
process.chdir(dir); process.env.LEADFLOW_DB = path.join(dir, "t.db");
await import("../server/index.ts");
const { app } = await import("../server/app.ts");
const srv = app.listen(0); const base = `http://127.0.0.1:${(srv.address() as any).port}`;
class Jar { c = ""; async call(method: string, p: string, body?: any) { const r = await fetch(base + p, { method, headers: { "content-type": "application/json", cookie: this.c }, body: body === undefined ? undefined : JSON.stringify(body) }); const sc = r.headers.get("set-cookie"); if (sc) this.c = sc.split(";")[0]; const text = await r.text(); let j: any = null; try { j = JSON.parse(text); } catch { } return { status: r.status, j, text }; } }
const PW = ["v159", "pw", "1590"].join("-");
const jar = new Jar();
await jar.call("POST", "/api/auth/register", { name: "Gate Owner", email: "owner@v159.test", password: PW, business_name: "V159 Gate Co" });
const me = (await jar.call("GET", "/api/auth/me")).j.user;
const proj = await jar.call("POST", "/api/projects/direct", { customer_name: "Gate Plaza", service_requested: "Tank work", value: 5000, stage: "IN_PROGRESS" });
const jobId = proj.j.id;
const JPG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

async function runInspection(woId: string, failOne: boolean, reinspectOf?: string): Promise<string> {
  const body: any = { title: "Gate inspection", inspector_id: me.id };
  if (reinspectOf) { /* reinspection goes through its own route below */ }
  const insp = await jar.call("POST", `/api/work-orders/${woId}/inspections`, body);
  const id = insp.j.id;
  await jar.call("POST", `/api/inspections/${id}/start`, {});
  const det = (await jar.call("GET", `/api/inspections/${id}`)).j;
  const items = (det.sections || []).flatMap((s: any) => s.items || []).filter((i: any) => i.type === "passfail");
  for (let n = 0; n < items.length; n++) {
    const it = items[n];
    await jar.call("PATCH", `/api/inspections/${id}`, { answers: { [it.key]: { v: failOne && n === 0 ? "fail" : "pass" } } });
    if (it.photo_required) await jar.call("POST", "/api/attachments", { entity_type: "inspection", entity_id: id, item_key: it.key, name: "p.jpg", mime: "image/jpeg", data_base64: JPG, tag: "after" });
  }
  const sub = await jar.call("POST", `/api/inspections/${id}/submit`, {});
  assert.equal(sub.status, 200, sub.text);
  const dec = await jar.call("POST", `/api/inspections/${id}/decide`, { result: failOne ? "failed" : "passed" });
  assert.equal(dec.j?.result, failOne ? "failed" : "passed", dec.text);
  return id;
}
async function inspConditionMet(): Promise<boolean> {
  const d = (await jar.call("GET", `/api/jobs/${jobId}`)).j;
  return d.close_readiness.conditions.find((c: any) => c.key === "inspections").met;
}

test("failed inspection blocks; passing re-inspection clears the gate", async () => {
  const wo = await jar.call("POST", `/api/jobs/${jobId}/work-orders`, { title: "WO with inspection" });
  const inspId = await runInspection(wo.j.id, true);
  assert.equal(await inspConditionMet(), false, "failed inspection must block close readiness");
  const re = await jar.call("POST", `/api/inspections/${inspId}/reinspect`, {});
  assert.ok(re.j?.id, re.text);
  const reId = re.j.id;
  await jar.call("POST", `/api/inspections/${reId}/start`, {});
  const det = (await jar.call("GET", `/api/inspections/${reId}`)).j;
  const items = (det.sections || []).flatMap((s: any) => s.items || []).filter((i: any) => i.type === "passfail");
  for (const it of items) {
    await jar.call("PATCH", `/api/inspections/${reId}`, { answers: { [it.key]: { v: "pass" } } });
    if (it.photo_required) await jar.call("POST", "/api/attachments", { entity_type: "inspection", entity_id: reId, item_key: it.key, name: "p.jpg", mime: "image/jpeg", data_base64: JPG, tag: "after" });
  }
  await jar.call("POST", `/api/inspections/${reId}/submit`, {});
  const dec = await jar.call("POST", `/api/inspections/${reId}/decide`, { result: "passed" });
  assert.equal(dec.j?.result, "passed", dec.text);
  assert.equal(await inspConditionMet(), true, "passing re-inspection must clear the earlier failure");
});

test("an unredeemed failure on another WO still blocks", async () => {
  const wo = await jar.call("POST", `/api/jobs/${jobId}/work-orders`, { title: "WO still failing" });
  await runInspection(wo.j.id, true);
  assert.equal(await inspConditionMet(), false, "a failure with no passing re-inspection must keep blocking");
});
