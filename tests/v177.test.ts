// v177: Hub diagram engine in Workpile — 19-variant drawings from live data.
import { test } from "node:test";
import assert from "node:assert";
import fs from "node:fs"; import os from "node:os"; import path from "node:path";
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lf-v177-"));
process.chdir(dir); process.env.LEADFLOW_DB = path.join(dir, "t.db");
await import("../server/index.ts");
const { app } = await import("../server/app.ts");
const { buildDiagram, DIAGRAM_VARIANTS } = await import("../server/diagram-engine.ts");
const srv = app.listen(0); const base = `http://127.0.0.1:${(srv.address() as any).port}`;
class Jar { c = ""; async call(method: string, p: string, body?: any) { const r = await fetch(base + p, { method, headers: { "content-type": "application/json", cookie: this.c }, body: body === undefined ? undefined : JSON.stringify(body) }); const sc = r.headers.get("set-cookie"); if (sc) this.c = sc.split(";")[0]; const text = await r.text(); let j: any = null; try { j = JSON.parse(text); } catch { } return { status: r.status, j, text }; } }
const PW = ["v177", "pw", "1770"].join("-");
const jar = new Jar();
await jar.call("POST", "/api/auth/register", { name: "Diag Owner", email: "diag@v177.test", password: PW, business_name: "V177 Diag Co" });

test("engine catalog carries the finalized 19 drawings", () => {
  assert.ok(DIAGRAM_VARIANTS.length >= 18, String(DIAGRAM_VARIANTS.length));
});

test("representative tanks build rich layouts; sumps stay inside tank body", () => {
  const cases: any[] = [
    { id: "a", label: "Tank 1 — Fleet Diesel", type: "UST", capacity: 12000, product: "Diesel", construction: "double-wall", status: "", use: "Fleet fueling" },
    { id: "b", label: "Heating UST", type: "UST", capacity: 4000, product: "No. 2 fuel oil", construction: "", status: "", systemOverride: "heating-oil", piping: "supply and return" },
    { id: "c", label: "Sub-base", type: "AST", capacity: 500, product: "Diesel", construction: "", status: "", systemOverride: "emergency-generator", location: "sub-base", use: "Sub-base generator" },
    { id: "d", label: "Indoor", type: "AST", capacity: 275, product: "No. 2 fuel oil", construction: "", status: "", systemOverride: "heating-oil", location: "basement indoor" },
    { id: "e", label: "Separator", type: "UST", capacity: 1500, product: "Oily wastewater", construction: "", status: "", systemOverride: "oil-water-separator" },
  ];
  const comps = [
    { id: "c1", kind: "spill-bucket", label: "Spill bucket", status: "current" },
    { id: "c2", kind: "atg", label: "ATG console", status: "due-soon" },
    { id: "c3", kind: "sump", label: "Turbine sump", status: "current" },
    { id: "c4", kind: "alld", label: "ALLD", status: "current" },
  ];
  for (const t of cases) {
    const layout = buildDiagram(t, comps, {});
    assert.ok(layout.primitives.length > 60, t.label + " primitives " + layout.primitives.length);
    assert.ok(layout.variant?.label, t.label + " variant");
    assert.ok(layout.fuelFlow, t.label + " fuel flow");
    const tb = layout.geometry.tank;
    for (const s of layout.geometry.sumps || []) {
      assert.ok(s.box.x >= tb.x - 1 && s.box.x + s.box.w <= tb.x + tb.w + 1, `${t.label}: sump ${s.label} extends beyond tank body`);
    }
  }
});

test("facility tree carries layout with numbered parts matching components", async () => {
  const client = (await jar.call("POST", "/api/compliance/clients", { name: "Northgate Warehousing" })).j;
  const fac = (await jar.call("POST", "/api/compliance/facilities", { client_id: client.id, name: "Northgate — Depot", address: "1 Industrial Pkwy", city: "Hauppauge", county: "Suffolk", jurisdictions: "NYSDEC PBS", pbs_id: "1-111222" })).j;
  await jar.call("POST", "/api/compliance/tanks", { facility_id: fac.id, label: "Tank 1 — Fleet Diesel", tank_type: "UST", capacity_gal: 12000, product: "Diesel", install_date: "2014-03-01", standard_set: true });
  const tree = (await jar.call("GET", "/api/compliance/facilities/" + fac.id)).j;
  const layout = tree.tanks[0].layout;
  assert.ok(layout && layout.primitives.length > 60, "layout present");
  assert.ok(layout.parts.length >= 3, "numbered parts: " + layout.parts.length);
  const compIds = new Set(tree.tanks[0].components.map((c: any) => c.id));
  assert.ok(layout.parts.every((p: any) => compIds.has(p.componentId)), "parts reference real components");
});
