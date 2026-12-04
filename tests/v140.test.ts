import { test } from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "wp-v140-"));
process.chdir(tmp);
process.env.LEADFLOW_DB = path.join(tmp, "test.db");
process.env.NODE_ENV = "test";
await import("../server/index.ts");
const appMod = await import("../server/app.ts");
const cmp = await import("../server/compliance.ts");
const { db } = await import("../server/db.ts");
const srv = appMod.app.listen(0);
const base = `http://127.0.0.1:${(srv.address() as any).port}`;

class Jar {
  cookies = new Map<string, string>();
  async call(method: string, p: string, body?: any, raw = false) {
    const h: any = { "content-type": "application/json" };
    if (this.cookies.size) h.cookie = [...this.cookies.entries()].map(([k, v]) => `${k}=${v}`).join("; ");
    const r = await fetch(base + p, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body), redirect: "manual" });
    const sc = (r.headers as any).getSetCookie?.() || [];
    for (const c of sc) { const [pair] = c.split(";"); const i = pair.indexOf("="); this.cookies.set(pair.slice(0, i).trim(), pair.slice(i + 1).trim()); }
    const text = await r.text();
    if (raw) return { status: r.status, text } as any;
    let j: any = null; try { j = JSON.parse(text); } catch {}
    return { status: r.status, j, text } as any;
  }
}
const jar = new Jar();
const pw = ["v140", "pw", "1400"].join("-");
await jar.call("POST", "/api/auth/register", { name: "V140 Owner", email: "v140@x.test", password: pw, business_name: "V140 Compliance LLC" });
await jar.call("POST", "/api/compliance/seed-demo");
const ov = (await jar.call("GET", "/api/compliance/overview")).j;

test("v139 facility-level obligations exist and roll up", async () => {
  const f1 = ov.facilities.find((f: any) => f.name.includes("Harbor"));
  const tree = (await jar.call("GET", "/api/compliance/facilities/" + f1.id)).j;
  assert.ok(tree.facility_obligations.length >= 1, "PBS renewal present");
  assert.ok(tree.facility_obligations.some((o: any) => o.name.includes("PBS facility registration")));
  assert.ok((tree.obligations || 0) >= 1);
});

test("v139 waive flips status; packet renders; template create works", async () => {
  const items = (await jar.call("GET", "/api/compliance/obligations")).j;
  const target = items.find((o: any) => o.status === "compliant");
  const w = await jar.call("PATCH", "/api/compliance/obligations/" + target.id, { waived: true, reason: "test waiver" });
  assert.equal(w.status, 200);
  const after = (await jar.call("GET", "/api/compliance/obligations?status=waived")).j;
  assert.ok(after.some((o: any) => o.id === target.id));
  const f1 = ov.facilities[0];
  const pkt = await jar.call("GET", "/api/compliance/facilities/" + f1.id + "/packet", undefined, true);
  assert.equal(pkt.status, 200);
  assert.match(pkt.text, /Compliance Audit Packet/);
  const tpl = await jar.call("POST", "/api/compliance/checklists/templates", { name: "Custom Site Audit", category: "Audit", items: "Walk the pad\nCheck labels" });
  assert.equal(tpl.status, 201);
  const tpls = (await jar.call("GET", "/api/compliance/checklists")).j.templates;
  assert.ok(tpls.some((t: any) => t.name === "Custom Site Audit" && t.items.length === 2));
});

test("v139 search finds items by facility name", async () => {
  const r = (await jar.call("GET", "/api/compliance/obligations?q=Harbor")).j;
  assert.ok(r.length > 0 && r.every((o: any) => /harbor/i.test(o.facility_name)));
});

test("v140 proposal document, send with public link, refresh", async () => {
  const f1 = ov.facilities.find((f: any) => f.name.includes("Harbor"));
  const gen = await jar.call("POST", "/api/compliance/proposals/generate", { facility_id: f1.id });
  assert.equal(gen.status, 201);
  const doc = await jar.call("GET", "/api/compliance/proposals/" + gen.j.id + "/document", undefined, true);
  assert.equal(doc.status, 200);
  assert.match(doc.text, /Required services/);
  const send = await jar.call("POST", "/api/compliance/proposals/" + gen.j.id + "/send", { email: "client@example.com" });
  assert.equal(send.status, 200);
  assert.ok(send.j.link.includes("/cmp-proposal/"));
  const token = send.j.link.split("/cmp-proposal/")[1];
  const pub = await fetch(base + "/cmp-proposal/" + token);
  assert.equal(pub.status, 200);
  const after = (await jar.call("GET", "/api/compliance/proposals")).j.find((p: any) => p.id === gen.j.id);
  assert.equal(after.status, "sent");
});

test("v140 CSV import builds the chain with obligations", async () => {
  const csv = "client,facility,city,county,pbs_id,tank_label,tank_type,capacity_gal,product,install_date\nImport Co,Import Main,Bay Shore,Suffolk,1-999999,Tank 1 — Diesel,UST,8000,Diesel,2019-04-01\nImport Co,Import Main,Bay Shore,Suffolk,1-999999,Tank 2 — Gas,UST,10000,Gasoline,2019-04-01";
  const r = await jar.call("POST", "/api/compliance/import", { csv });
  assert.equal(r.status, 200);
  assert.equal(r.j.tanks, 2);
  const items = (await jar.call("GET", "/api/compliance/obligations?q=Import")).j;
  assert.ok(items.length >= 10, `imported obligations: ${items.length}`);
});

test("v140 facility portal link renders client-safe page; alerts fire once", async () => {
  const f1 = ov.facilities[0];
  const link = await jar.call("POST", "/api/compliance/facilities/" + f1.id + "/portal-link", {});
  assert.equal(link.status, 200);
  const token = link.j.url.split("/cmp/")[1];
  const pub = await fetch(base + "/cmp/" + token);
  assert.equal(pub.status, 200);
  const html = await pub.text();
  assert.match(html, /Compliance status portal/);
  assert.ok(!html.includes("Unit"), "no pricing on the client portal");
  const a1 = cmp.processComplianceAlerts();
  assert.ok(a1.overdue >= 1, "seeded overdue items alerted");
  const a2 = cmp.processComplianceAlerts();
  assert.equal(a2.overdue, 0, "alerts dedupe on the second run");
  const notif = db.prepare("SELECT COUNT(*) c FROM notifications WHERE type='compliance_alert'").get() as any;
  assert.ok(notif.c >= 1);
});
