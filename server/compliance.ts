// v137: Tank Compliance module — built into Workpile (no external API).
// Registry: client -> facility -> tank -> component -> obligation -> event.
// Obligations are generated from templates per component type; statuses are
// computed from due dates and recorded events, never typed in.
import { db, uid, now } from "./db.ts";

for (const sql of [
  `CREATE TABLE IF NOT EXISTS cmp_clients (id TEXT PRIMARY KEY, workspace_id TEXT, name TEXT, contact_name TEXT, email TEXT, phone TEXT, notes TEXT, status TEXT DEFAULT 'active', created_at TEXT)`,
  `CREATE TABLE IF NOT EXISTS cmp_facilities (id TEXT PRIMARY KEY, workspace_id TEXT, client_id TEXT, name TEXT, address TEXT, city TEXT, county TEXT, jurisdictions TEXT, pbs_id TEXT, notes TEXT, external_id TEXT, created_at TEXT)`,
  `CREATE TABLE IF NOT EXISTS cmp_tanks (id TEXT PRIMARY KEY, workspace_id TEXT, facility_id TEXT, label TEXT, tank_type TEXT, capacity_gal REAL, product TEXT, install_date TEXT, construction TEXT, status TEXT DEFAULT 'in_service', created_at TEXT)`,
  `CREATE TABLE IF NOT EXISTS cmp_components (id TEXT PRIMARY KEY, workspace_id TEXT, tank_id TEXT, comp_type TEXT, label TEXT, make_model TEXT, serial TEXT, qty INTEGER DEFAULT 1, install_date TEXT, notes TEXT, created_at TEXT)`,
  `CREATE TABLE IF NOT EXISTS cmp_obligations (id TEXT PRIMARY KEY, workspace_id TEXT, component_id TEXT, name TEXT, cycle_months INTEGER, citation TEXT, last_done TEXT, next_due TEXT, waived INTEGER DEFAULT 0, created_at TEXT)`,
  `CREATE TABLE IF NOT EXISTS cmp_events (id TEXT PRIMARY KEY, workspace_id TEXT, facility_id TEXT, tank_id TEXT, component_id TEXT, obligation_id TEXT, event_type TEXT, event_date TEXT, result TEXT, description TEXT, created_by TEXT, created_at TEXT)`,
]) { try { db.exec(sql); } catch { /* exists */ } }

export const COMP_TYPES: Record<string, string> = {
  tank: "Tank (vessel)", sump: "Sump", catch_basin: "Catch basin", atg: "ATG / tank monitoring", alld: "ALLD",
  spill_bucket: "Spill bucket", overfill: "Overfill device", cathodic: "Cathodic protection", sensor: "Interstitial sensor",
  piping: "Piping / lines", dispenser: "Dispenser", stp: "Submersible turbine pump", other: "Other component",
};
// Obligation templates per component type: name, cycle months, rule citation (seed values — editable per obligation).
export const OBL_TEMPLATES: Record<string, { name: string; months: number; citation: string }[]> = {
  tank: [{ name: "Tank tightness test", months: 60, citation: "6 NYCRR 613" }, { name: "Tank internal inspection", months: 120, citation: "6 NYCRR 613 / STI SP001" }],
  sump: [{ name: "Sump testing", months: 36, citation: "6 NYCRR 613" }],
  catch_basin: [{ name: "Catch basin inspection", months: 12, citation: "6 NYCRR 613" }],
  atg: [{ name: "ATG operability test", months: 12, citation: "6 NYCRR 613" }, { name: "Monthly monitoring review", months: 1, citation: "6 NYCRR 613" }],
  alld: [{ name: "ALLD line leak detector test", months: 12, citation: "6 NYCRR 613" }],
  spill_bucket: [{ name: "Spill bucket test", months: 36, citation: "6 NYCRR 613" }],
  overfill: [{ name: "Overfill device inspection", months: 36, citation: "6 NYCRR 613" }],
  cathodic: [{ name: "Cathodic protection test", months: 12, citation: "6 NYCRR 613" }, { name: "Rectifier 60-day check", months: 2, citation: "6 NYCRR 613" }],
  sensor: [{ name: "Interstitial sensor test", months: 12, citation: "6 NYCRR 613" }],
  piping: [{ name: "Line tightness test", months: 12, citation: "6 NYCRR 613" }],
  dispenser: [{ name: "Dispenser sump inspection", months: 12, citation: "6 NYCRR 613" }],
  stp: [{ name: "STP sump inspection", months: 12, citation: "6 NYCRR 613" }],
  other: [],
};
export const COUNTIES = ["Suffolk", "Nassau", "Queens", "Brooklyn", "Bronx", "Manhattan", "Staten Island", "Westchester"];
export const JURISDICTIONS = ["NYSDEC PBS", "FDNY", "Suffolk County DOH", "Nassau County DOH", "Westchester County DOH", "NYC DEP"];

export function addMonths(iso: string, months: number): string {
  const d = new Date(iso + (iso.length === 10 ? "T12:00:00" : ""));
  d.setMonth(d.getMonth() + months);
  return d.toISOString().slice(0, 10);
}
export function ensureObligations(ws: string, comp: any) {
  const existing = db.prepare("SELECT COUNT(*) c FROM cmp_obligations WHERE component_id=?").get(comp.id) as any;
  if (existing.c > 0) return;
  const todayIso = new Date().toISOString().slice(0, 10);
  const base = comp.install_date || todayIso;
  for (const t of OBL_TEMPLATES[comp.comp_type] || []) {
    // Roll the cadence forward from install: the obligation sits on its regular
    // cycle, with the next occurrence strictly after today and the previous one
    // recorded as last_done. A brand-new install has nothing done yet.
    let next = addMonths(base, t.months);
    let last: string | null = base >= todayIso ? null : base;
    while (next <= todayIso) { last = next; next = addMonths(next, t.months); }
    db.prepare("INSERT INTO cmp_obligations (id,workspace_id,component_id,name,cycle_months,citation,last_done,next_due,created_at) VALUES (?,?,?,?,?,?,?,?,?)")
      .run(uid("cob"), ws, comp.id, t.name, t.months, t.citation, last, next, now());
  }
}
export function createComponent(ws: string, tankId: string, input: any): any {
  const id = uid("ccp");
  db.prepare("INSERT INTO cmp_components (id,workspace_id,tank_id,comp_type,label,make_model,serial,qty,install_date,notes,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)")
    .run(id, ws, tankId, String(input.comp_type || "other"), String(input.label || COMP_TYPES[input.comp_type] || "Component"), String(input.make_model || ""), String(input.serial || ""), Math.max(1, Number(input.qty || 1)), String(input.install_date || "") || null, String(input.notes || ""), now());
  const comp = db.prepare("SELECT * FROM cmp_components WHERE id=?").get(id);
  ensureObligations(ws, comp);
  return comp;
}
// Standard UST component set from the brief: 2 sumps, catch basin, ATG, ALLD (+ spill bucket + overfill).
export function addStandardSet(ws: string, tank: any): any[] {
  const made: any[] = [];
  made.push(createComponent(ws, tank.id, { comp_type: "sump", label: "Turbine sump", install_date: tank.install_date }));
  made.push(createComponent(ws, tank.id, { comp_type: "sump", label: "Dispenser sump", install_date: tank.install_date }));
  made.push(createComponent(ws, tank.id, { comp_type: "catch_basin", label: "Catch basin", install_date: tank.install_date }));
  made.push(createComponent(ws, tank.id, { comp_type: "atg", label: "ATG console", make_model: "Veeder-Root TLS-450PLUS", install_date: tank.install_date }));
  made.push(createComponent(ws, tank.id, { comp_type: "alld", label: "ALLD", make_model: "Veeder-Root PLLD", install_date: tank.install_date }));
  made.push(createComponent(ws, tank.id, { comp_type: "spill_bucket", label: "Spill bucket", install_date: tank.install_date }));
  made.push(createComponent(ws, tank.id, { comp_type: "overfill", label: "Overfill alarm", install_date: tank.install_date }));
  return made;
}
export function createTank(ws: string, facilityId: string, input: any): any {
  const id = uid("ctk");
  db.prepare("INSERT INTO cmp_tanks (id,workspace_id,facility_id,label,tank_type,capacity_gal,product,install_date,construction,status,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)")
    .run(id, ws, facilityId, String(input.label || "Tank"), String(input.tank_type || "UST"), Number(input.capacity_gal || 0), String(input.product || ""), String(input.install_date || "") || null, String(input.construction || ""), "in_service", now());
  const tank = db.prepare("SELECT * FROM cmp_tanks WHERE id=?").get(id);
  createComponent(ws, id, { comp_type: "tank", label: "Tank vessel", install_date: input.install_date });
  if (input.standard_set) addStandardSet(ws, tank);
  return tank;
}
// Status of one obligation, computed from its events + due date.
export function obligationStatus(ob: any, todayIso: string): string {
  if (ob.waived) return "waived";
  const lastFail = db.prepare("SELECT * FROM cmp_events WHERE obligation_id=? AND event_type IN ('test','inspection') AND result='fail' ORDER BY event_date DESC, created_at DESC LIMIT 1").get(ob.id) as any;
  if (lastFail) {
    const repair = db.prepare("SELECT id FROM cmp_events WHERE component_id=? AND event_type='repair' AND event_date>=? LIMIT 1").get(ob.component_id, lastFail.event_date) as any;
    const retest = db.prepare("SELECT id FROM cmp_events WHERE obligation_id=? AND event_type IN ('test','inspection') AND result='pass' AND event_date>? LIMIT 1").get(ob.id, lastFail.event_date) as any;
    if (!repair && !retest) return "failed";
  }
  if (!ob.next_due) return "compliant";
  if (ob.next_due < todayIso) return "overdue";
  const soon = addMonths(todayIso, 2);
  if (ob.next_due <= soon) return "due_soon";
  return "compliant";
}
export function obligationView(ob: any, todayIso: string): any {
  const comp = db.prepare("SELECT * FROM cmp_components WHERE id=?").get(ob.component_id) as any;
  const tank = comp ? db.prepare("SELECT * FROM cmp_tanks WHERE id=?").get(comp.tank_id) as any : null;
  const fac = tank ? db.prepare("SELECT * FROM cmp_facilities WHERE id=?").get(tank.facility_id) as any : null;
  const client = fac ? db.prepare("SELECT * FROM cmp_clients WHERE id=?").get(fac.client_id) as any : null;
  const lastEvent = db.prepare("SELECT * FROM cmp_events WHERE obligation_id=? ORDER BY event_date DESC, created_at DESC LIMIT 1").get(ob.id) as any;
  return { ...ob, status: obligationStatus(ob, todayIso), component_label: comp?.label, comp_type: comp?.comp_type, tank_label: tank?.label, tank_id: tank?.id, facility_name: fac?.name, facility_id: fac?.id, county: fac?.county, client_name: client?.name, client_id: client?.id, last_event: lastEvent || null };
}
export function facilityRollup(ws: string, fac: any, todayIso: string): any {
  const obs = db.prepare("SELECT o.* FROM cmp_obligations o JOIN cmp_components c ON c.id=o.component_id JOIN cmp_tanks t ON t.id=c.tank_id WHERE t.facility_id=? AND o.workspace_id=?").all(fac.id, ws) as any[];
  const counts: Record<string, number> = { compliant: 0, due_soon: 0, overdue: 0, failed: 0, waived: 0 };
  for (const o of obs) counts[obligationStatus(o, todayIso)]++;
  const total = obs.length;
  const pct = total ? Math.round(100 * (counts.compliant + counts.waived) / total) : 100;
  const repairs = db.prepare("SELECT COUNT(*) c FROM cmp_events e WHERE e.facility_id=? AND e.event_type='repair'").get(fac.id) as any;
  return { ...fac, obligations: total, counts, compliance_pct: pct, at_risk: counts.failed > 0 || counts.overdue > 0, repairs_logged: repairs.c };
}
export function complianceOverview(ws: string): any {
  const todayIso = new Date().toISOString().slice(0, 10);
  const obs = db.prepare("SELECT * FROM cmp_obligations WHERE workspace_id=?").all(ws) as any[];
  const views = obs.map(o => obligationView(o, todayIso));
  const counts: Record<string, number> = { compliant: 0, due_soon: 0, overdue: 0, failed: 0, waived: 0 };
  for (const v of views) counts[v.status]++;
  const total = views.length;
  const facilities = (db.prepare("SELECT * FROM cmp_facilities WHERE workspace_id=? ORDER BY name").all(ws) as any[]).map(f => ({ ...facilityRollup(ws, f, todayIso), client_name: (db.prepare("SELECT name FROM cmp_clients WHERE id=?").get(f.client_id) as any)?.name || "" }));
  const openRepairs = views.filter(v => v.status === "failed").length;
  const recentRepairs = db.prepare("SELECT e.*, c.label component_label, t.label tank_label, f.name facility_name FROM cmp_events e LEFT JOIN cmp_components c ON c.id=e.component_id LEFT JOIN cmp_tanks t ON t.id=e.tank_id LEFT JOIN cmp_facilities f ON f.id=e.facility_id WHERE e.workspace_id=? AND e.event_type='repair' ORDER BY e.event_date DESC LIMIT 10").all(ws) as any[];
  const by = (arr: any[]) => arr.sort((a, b) => String(a.next_due).localeCompare(String(b.next_due)));
  return {
    counts, total, compliance_pct: total ? Math.round(100 * (counts.compliant + counts.waived) / total) : 100,
    clients: (db.prepare("SELECT COUNT(*) c FROM cmp_clients WHERE workspace_id=?").get(ws) as any).c,
    facilities, open_repairs: openRepairs, recent_repairs: recentRepairs,
    overdue: by(views.filter(v => v.status === "overdue" || v.status === "failed")),
    due_soon: by(views.filter(v => v.status === "due_soon")),
    upcoming: by(views.filter(v => v.status === "compliant" && v.next_due).slice(0, 200)).slice(0, 10),
  };
}
export function facilityTree(ws: string, facId: string): any {
  const todayIso = new Date().toISOString().slice(0, 10);
  const fac = db.prepare("SELECT * FROM cmp_facilities WHERE id=? AND workspace_id=?").get(facId, ws) as any;
  if (!fac) return null;
  const client = db.prepare("SELECT * FROM cmp_clients WHERE id=?").get(fac.client_id);
  const tanks = (db.prepare("SELECT * FROM cmp_tanks WHERE facility_id=? ORDER BY label").all(facId) as any[]).map(t => {
    const comps = (db.prepare("SELECT * FROM cmp_components WHERE tank_id=? ORDER BY label").all(t.id) as any[]).map(c => {
      const obs = (db.prepare("SELECT * FROM cmp_obligations WHERE component_id=? ORDER BY next_due").all(c.id) as any[]).map(o => obligationView(o, todayIso));
      const events = db.prepare("SELECT * FROM cmp_events WHERE component_id=? ORDER BY event_date DESC, created_at DESC LIMIT 12").all(c.id) as any[];
      return { ...c, obligations: obs, events };
    });
    return { ...t, components: comps };
  });
  return { ...facilityRollup(ws, fac, todayIso), client, tanks };
}
// Sample dataset (the scope's Phase 0): 3 clients, 4 facilities, the 5-tank reference facility in mixed states.
export function seedComplianceDemo(ws: string, userId: string): any {
  const existing = db.prepare("SELECT COUNT(*) c FROM cmp_clients WHERE workspace_id=?").get(ws) as any;
  if (existing.c > 0) return { seeded: false, reason: "already_has_data" };
  const todayIso = new Date().toISOString().slice(0, 10);
  const mkClient = (name: string, contact: string) => { const id = uid("ccl"); db.prepare("INSERT INTO cmp_clients (id,workspace_id,name,contact_name,status,created_at) VALUES (?,?,?,?, 'active', ?)").run(id, ws, name, contact, now()); return id; };
  const mkFac = (clientId: string, name: string, city: string, county: string, jur: string, pbs: string) => { const id = uid("cfa"); db.prepare("INSERT INTO cmp_facilities (id,workspace_id,client_id,name,city,county,jurisdictions,pbs_id,created_at) VALUES (?,?,?,?,?,?,?,?,?)").run(id, ws, clientId, name, city, county, jur, pbs, now()); return db.prepare("SELECT * FROM cmp_facilities WHERE id=?").get(id); };
  const setOb = (tankLabel: string, facId: string, obName: string, lastDone: string | null, nextDue: string) => {
    const ob = db.prepare("SELECT o.id, o.component_id FROM cmp_obligations o JOIN cmp_components c ON c.id=o.component_id JOIN cmp_tanks t ON t.id=c.tank_id WHERE t.facility_id=? AND t.label=? AND o.name=?").get(facId, tankLabel, obName) as any;
    if (ob) db.prepare("UPDATE cmp_obligations SET last_done=?, next_due=? WHERE id=?").run(lastDone, nextDue, ob.id);
    return ob;
  };
  const ev = (facId: string, ob: any, type: string, date: string, result: string, desc: string) => { if (!ob) return; const comp = db.prepare("SELECT * FROM cmp_components WHERE id=?").get(ob.component_id) as any; db.prepare("INSERT INTO cmp_events (id,workspace_id,facility_id,tank_id,component_id,obligation_id,event_type,event_date,result,description,created_by,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)").run(uid("cev"), ws, facId, comp.tank_id, comp.id, ob.id, type, date, result, desc, userId, now()); };

  const c1 = mkClient("Harbor Point Fueling LLC", "Dana Whitaker");
  const f1: any = mkFac(c1, "Harbor Point — Main Yard", "Bay Shore", "Suffolk", "NYSDEC PBS, Suffolk County DOH", "1-234567");
  const specs: [string, string, number, string][] = [["Tank 1 — Gasoline", "UST", 10000, "Gasoline"], ["Tank 2 — Diesel", "UST", 10000, "Diesel"], ["Tank 3 — Diesel", "UST", 6000, "Diesel"], ["Tank 4 — #2 Oil", "AST", 5000, "#2 Fuel Oil"], ["Tank 5 — Waste Oil", "AST", 1000, "Waste Oil"]];
  for (const [label, type, cap, prod] of specs) createTank(ws, f1.id, { label, tank_type: type, capacity_gal: cap, product: prod, install_date: "2016-05-01", standard_set: true });
  // Mixed states on Tank 2: overdue ATG test; failed sump test with an open repair need + a completed earlier repair.
  const atg = setOb("Tank 2 — Diesel", f1.id, "ATG operability test", "2025-10-20", "2026-11-19");
  ev(f1.id, atg, "test", "2025-10-20", "pass", "ATG operability verified, all sensors reporting.");
  const sump = setOb("Tank 2 — Diesel", f1.id, "Sump testing", "2023-06-15", "2026-06-15");
  ev(f1.id, sump, "test", "2026-06-10", "fail", "Turbine sump hydrostatic test failed — liquid level dropped 0.4 in over 1 hour.");
  const sumpOld = setOb("Tank 1 — Gasoline", f1.id, "Sump testing", "2026-09-14", "2029-09-14");
  ev(f1.id, sumpOld, "test", "2026-09-14", "pass", "Both sumps passed hydrostatic testing.");
  const basin = setOb("Tank 3 — Diesel", f1.id, "Catch basin inspection", null, addMonths(todayIso, 1));
  ev(f1.id, null, "note", todayIso, "", "");
  // A completed repair on Tank 4's ATG sensor line (shows "last repair" data).
  const t4atg = db.prepare("SELECT o.id, o.component_id FROM cmp_obligations o JOIN cmp_components c ON c.id=o.component_id JOIN cmp_tanks t ON t.id=c.tank_id WHERE t.facility_id=? AND t.label='Tank 4 — #2 Oil' AND o.name='ATG operability test'").get(f1.id) as any;
  if (t4atg) { const comp = db.prepare("SELECT * FROM cmp_components WHERE id=?").get(t4atg.component_id) as any; db.prepare("INSERT INTO cmp_events (id,workspace_id,facility_id,tank_id,component_id,obligation_id,event_type,event_date,result,description,created_by,created_at) VALUES (?,?,?,?,?,?, 'repair', '2026-11-18', '', 'Replaced failed interstitial sensor and re-sealed conduit; ATG alarms cleared and verified.', ?, ?)").run(uid("cev"), ws, f1.id, comp.tank_id, comp.id, t4atg.id, userId, now()); }
  const c2 = mkClient("Metro Transit Authority Depot", "Marcus Reed");
  const f2: any = mkFac(c2, "Queens Village Depot", "Queens Village", "Queens", "NYSDEC PBS, FDNY", "2-345678");
  createTank(ws, f2.id, { label: "Tank 1 — Diesel", tank_type: "UST", capacity_gal: 15000, product: "Diesel", install_date: "2019-03-01", standard_set: true });
  createTank(ws, f2.id, { label: "Tank 2 — DEF", tank_type: "AST", capacity_gal: 2000, product: "DEF", install_date: "2021-01-15", standard_set: false });
  const c3 = mkClient("Westchester Medical Campus", "Elena Brooks");
  const f3: any = mkFac(c3, "Main Campus — Emergency Power", "Valhalla", "Westchester", "NYSDEC PBS, Westchester County DOH", "3-456789");
  createTank(ws, f3.id, { label: "Tank 1 — Generator Diesel", tank_type: "AST", capacity_gal: 8000, product: "Diesel", install_date: "2018-07-01", standard_set: true });
  return { seeded: true, clients: 3, facilities: 3 };
}

// ---------- v138: price book, three-year proposals, checklists, extraction ----------
for (const sql of [
  `CREATE TABLE IF NOT EXISTS cmp_price_book (id TEXT PRIMARY KEY, workspace_id TEXT, service_key TEXT, label TEXT, unit_price REAL, unit TEXT, kind TEXT DEFAULT 'required', updated_at TEXT)`,
  `CREATE TABLE IF NOT EXISTS cmp_proposals (id TEXT PRIMARY KEY, workspace_id TEXT, facility_id TEXT, title TEXT, status TEXT DEFAULT 'draft', term_years INTEGER DEFAULT 3, notes TEXT, created_by TEXT, created_at TEXT, sent_at TEXT)`,
  `CREATE TABLE IF NOT EXISTS cmp_proposal_lines (id TEXT PRIMARY KEY, workspace_id TEXT, proposal_id TEXT, section TEXT, service TEXT, scope TEXT, occurrences INTEGER DEFAULT 1, unit_price REAL DEFAULT 0, years TEXT, sort INTEGER DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS cmp_checklist_templates (id TEXT PRIMARY KEY, workspace_id TEXT, name TEXT, category TEXT, items TEXT, version INTEGER DEFAULT 1, created_at TEXT)`,
  `CREATE TABLE IF NOT EXISTS cmp_checklist_runs (id TEXT PRIMARY KEY, workspace_id TEXT, template_id TEXT, facility_id TEXT, tank_id TEXT, answers TEXT, result TEXT, failed_items INTEGER DEFAULT 0, completed_by TEXT, completed_at TEXT)`,
  `CREATE TABLE IF NOT EXISTS cmp_extractions (id TEXT PRIMARY KEY, workspace_id TEXT, source_label TEXT, raw_text TEXT, extracted TEXT, status TEXT DEFAULT 'pending', created_by TEXT, created_at TEXT)`,
]) { try { db.exec(sql); } catch { /* exists */ } }

export const PRICE_SEED: { key: string; label: string; price: number; unit: string }[] = [
  { key: "ATG operability test", label: "ATG operability test", price: 450, unit: "per test" },
  { key: "Monthly monitoring review", label: "Monthly monitoring review", price: 95, unit: "per month" },
  { key: "ALLD line leak detector test", label: "ALLD line leak detector test", price: 395, unit: "per test" },
  { key: "Sump testing", label: "Sump testing", price: 650, unit: "per sump" },
  { key: "Catch basin inspection", label: "Catch basin inspection", price: 275, unit: "per basin" },
  { key: "Spill bucket test", label: "Spill bucket test", price: 325, unit: "per bucket" },
  { key: "Overfill device inspection", label: "Overfill device inspection", price: 295, unit: "per device" },
  { key: "Cathodic protection test", label: "Cathodic protection test", price: 550, unit: "per system" },
  { key: "Rectifier 60-day check", label: "Rectifier 60-day check", price: 150, unit: "per check" },
  { key: "Interstitial sensor test", label: "Interstitial sensor test", price: 250, unit: "per sensor" },
  { key: "Line tightness test", label: "Line tightness test", price: 575, unit: "per line" },
  { key: "Tank tightness test", label: "Tank tightness test", price: 895, unit: "per tank" },
  { key: "Tank internal inspection", label: "Tank internal inspection", price: 2400, unit: "per tank" },
  { key: "Dispenser sump inspection", label: "Dispenser sump inspection", price: 225, unit: "per dispenser" },
  { key: "STP sump inspection", label: "STP sump inspection", price: 225, unit: "per sump" },
];
export const RECOMMENDED_SEED: { label: string; price: number; unit: string; per_year: number }[] = [
  { label: "Fuel quality testing & polishing assessment", price: 685, unit: "per tank / year", per_year: 1 },
  { label: "Quarterly preventive maintenance (PM) visit", price: 425, unit: "per visit", per_year: 4 },
  { label: "ATG remote monitoring & alarm response", price: 59, unit: "per month", per_year: 12 },
  { label: "Annual compliance file audit & PBS registration review", price: 350, unit: "per facility / year", per_year: 1 },
];
export function ensurePriceBook(ws: string) {
  const c = db.prepare("SELECT COUNT(*) c FROM cmp_price_book WHERE workspace_id=?").get(ws) as any;
  if (c.c > 0) return;
  for (const p of PRICE_SEED) db.prepare("INSERT INTO cmp_price_book (id,workspace_id,service_key,label,unit_price,unit,kind,updated_at) VALUES (?,?,?,?,?,?, 'required', ?)").run(uid("cpb"), ws, p.key, p.label, p.price, p.unit, now());
  for (const r of RECOMMENDED_SEED) db.prepare("INSERT INTO cmp_price_book (id,workspace_id,service_key,label,unit_price,unit,kind,updated_at) VALUES (?,?,?,?,?,?, 'recommended', ?)").run(uid("cpb"), ws, r.label, r.label, r.price, r.unit, now());
}
export function priceFor(ws: string, serviceName: string): number {
  const row = db.prepare("SELECT unit_price FROM cmp_price_book WHERE workspace_id=? AND service_key=?").get(ws, serviceName) as any;
  return row ? Number(row.unit_price) : 0;
}
// Generate a three-year compliance proposal from a facility's obligations.
export function generateProposal(ws: string, facilityId: string, userId: string): any {
  ensurePriceBook(ws);
  const fac = db.prepare("SELECT * FROM cmp_facilities WHERE id=? AND workspace_id=?").get(facilityId, ws) as any;
  if (!fac) return null;
  const todayIso = new Date().toISOString().slice(0, 10);
  const horizon = addMonths(todayIso, 36);
  const obs = db.prepare("SELECT o.*, c.label comp_label, c.comp_type, t.label tank_label FROM cmp_obligations o JOIN cmp_components c ON c.id=o.component_id JOIN cmp_tanks t ON t.id=c.tank_id WHERE t.facility_id=? AND o.waived=0").all(facilityId) as any[];
  const pid = uid("cpr");
  db.prepare("INSERT INTO cmp_proposals (id,workspace_id,facility_id,title,status,term_years,created_by,created_at) VALUES (?,?,?,?, 'draft', 3, ?, ?)").run(pid, ws, facilityId, `Three-Year Compliance Proposal — ${fac.name}`, userId, now());
  let sort = 0;
  for (const o of obs) {
    // Count occurrences of this obligation from its next due date through the horizon.
    const years: Record<string, number> = { y1: 0, y2: 0, y3: 0 };
    let d = o.next_due || todayIso; let guard = 0;
    while (d <= horizon && guard++ < 60) {
      const yr = Math.floor((new Date(d + "T12:00:00").getTime() - new Date(todayIso + "T12:00:00").getTime()) / (365.25 * 86400000));
      if (yr <= 0) years.y1++; else if (yr === 1) years.y2++; else years.y3++;
      d = addMonths(d, o.cycle_months);
    }
    const occ = years.y1 + years.y2 + years.y3;
    if (!occ) continue;
    db.prepare("INSERT INTO cmp_proposal_lines (id,workspace_id,proposal_id,section,service,scope,occurrences,unit_price,years,sort) VALUES (?,?,?,?,?,?,?,?,?,?)")
      .run(uid("cpl"), ws, pid, "required", o.name, `${o.tank_label} · ${o.comp_label}`, occ, priceFor(ws, o.name), JSON.stringify(years), sort++);
  }
  return proposalView(ws, pid);
}
export function proposalView(ws: string, pid: string): any {
  const p = db.prepare("SELECT * FROM cmp_proposals WHERE id=? AND workspace_id=?").get(pid, ws) as any;
  if (!p) return null;
  const fac = db.prepare("SELECT * FROM cmp_facilities WHERE id=?").get(p.facility_id) as any;
  const client = fac ? db.prepare("SELECT * FROM cmp_clients WHERE id=?").get(fac.client_id) as any : null;
  const lines = (db.prepare("SELECT * FROM cmp_proposal_lines WHERE proposal_id=? ORDER BY section DESC, sort").all(pid) as any[]).map(l => ({ ...l, years: JSON.parse(l.years || "{}"), line_total: Math.round(l.occurrences * l.unit_price * 100) / 100 }));
  const sum = (sec: string) => lines.filter(l => l.section === sec).reduce((a, l) => a + l.line_total, 0);
  const yr = (k: string, sec: string) => lines.filter(l => l.section === sec).reduce((a, l) => a + (l.years[k] || 0) * l.unit_price, 0);
  return { ...p, facility_name: fac?.name, county: fac?.county, client_name: client?.name, lines, totals: { required: sum("required"), recommended: sum("recommended"), all: sum("required") + sum("recommended"), y1: yr("y1", "required") + yr("y1", "recommended"), y2: yr("y2", "required") + yr("y2", "recommended"), y3: yr("y3", "required") + yr("y3", "recommended") } };
}
export const CHECKLIST_SEED: { name: string; category: string; items: string[] }[] = [
  { name: "PBS / UST Compliance Inspection", category: "Compliance", items: ["Registration certificate posted and current", "ATG console operational, no active alarms", "Interstitial monitoring records reviewed (12 months)", "Sumps dry and free of liquid/debris", "Spill buckets intact and empty", "Overfill device present and functional", "Cathodic protection rectifier reading logged", "Dispenser sumps dry, no sheen", "Piping visually sound, no leaks at joints", "Release detection records complete and filed"] },
  { name: "PBS / AST Compliance Inspection (SP001)", category: "Compliance", items: ["Tank shell free of visible corrosion/damage", "Secondary containment intact and drained of water", "Level gauge / high-level alarm functional", "Vents unobstructed, flame arresters sound", "Piping supports and coating in good condition", "Foundation and saddles sound", "Labels and product markings legible", "Spill kit stocked and accessible"] },
  { name: "PM Visit — Preventive Maintenance", category: "Maintenance", items: ["ATG sensors inspected and cleaned", "Sump pumps tested", "Filters inspected / replaced as needed", "Dispenser filters checked", "Hoses, nozzles and breakaways inspected", "Emergency shutoff tested", "Site housekeeping — containment areas clear"] },
  { name: "ATG Operability Test", category: "Testing", items: ["Console self-test passed", "Each probe responds to simulated level change", "Interstitial sensors alarm on test", "High-level alarm triggers at setpoint", "Alarm history reviewed and cleared", "Test results recorded with technician certification"] },
  { name: "Tank Cleaning & Internal Inspection", category: "Inspection", items: ["Tank emptied and gas-freed, atmosphere tested", "Confined-space entry permit in place", "Sludge and water removed and manifested", "Shell floor scanned / thickness readings taken", "Welds and seams visually inspected", "Internal coating condition documented with photos", "Tank returned to service, lines purged"] },
  { name: "Fuel Testing", category: "Testing", items: ["Samples drawn from tank bottom and mid-level", "Water finding paste check completed", "Sample labeled with tank ID and date", "Chain of custody form completed", "Lab submission logged", "Prior results reviewed for trend"] },
  { name: "Tank Closure — Temporary / Permanent", category: "Closure", items: ["Regulatory notifications filed (DEC/county)", "Product and sludge removed and manifested", "Lines drained, capped or removed per code", "Tank inerted / filled or removed per closure type", "Soil samples collected where required", "Closure report prepared with documentation"] },
];
export function ensureChecklists(ws: string) {
  const c = db.prepare("SELECT COUNT(*) c FROM cmp_checklist_templates WHERE workspace_id=?").get(ws) as any;
  if (c.c > 0) return;
  for (const t of CHECKLIST_SEED) db.prepare("INSERT INTO cmp_checklist_templates (id,workspace_id,name,category,items,version,created_at) VALUES (?,?,?,?,?,1,?)").run(uid("cct"), ws, t.name, t.category, JSON.stringify(t.items), now());
}
// Deterministic in-app extraction from pasted proposal / scope text (no external API).
export function extractFromText(text: string): any {
  const fields: any[] = [];
  const grab = (label: string, re: RegExp, conf: number) => { const m = text.match(re); if (m) fields.push({ field: label, value: m[1].trim(), confidence: conf, source: m[0].slice(0, 120) }); return m ? m[1].trim() : ""; };
  const client = grab("client_name", /(?:client|customer|prepared for)[:\-]\s*(.+)/i, 0.9);
  const facility = grab("facility_name", /(?:facility|site|location)[:\-]\s*(.+)/i, 0.85);
  const county = grab("county", /(Suffolk|Nassau|Queens|Brooklyn|Bronx|Manhattan|Staten Island|Westchester)\s+County/i, 0.95);
  const pbs = grab("pbs_id", /PBS\s*(?:ID|#|No\.?)?\s*[:\-]?\s*(\d-\d{6})/i, 0.95);
  const tanks: any[] = [];
  const tankRe = /Tank\s*(\d+)?\s*[—\-:]?\s*([A-Za-z#0-9 ]*?)\s*\(?\s*(UST|AST)\s*[,\s]\s*([\d,]+)\s*gal/gi;
  let tm: any; while ((tm = tankRe.exec(text)) !== null) tanks.push({ label: `Tank ${tm[1] || tanks.length + 1} — ${tm[2].trim() || "Tank"}`, tank_type: tm[3].toUpperCase(), capacity_gal: Number(String(tm[4]).replace(/,/g, "")) });
  if (tanks.length) fields.push({ field: "tanks", value: `${tanks.length} tank(s) found`, confidence: 0.8, source: tanks.map(t => t.label).join("; ") });
  const services: any[] = [];
  let section = "required";
  for (const line of text.split(/\n/)) {
    if (/recommended/i.test(line) && line.length < 60) section = "recommended";
    if (/required/i.test(line) && line.length < 60) section = "required";
    const sm = line.match(/^[\s•\-\*]*(.+?)\s*[—\-:]\s*\$([\d,]+(?:\.\d{2})?)/);
    if (sm && sm[1].length > 3 && sm[1].length < 90) services.push({ service: sm[1].trim(), price: Number(sm[2].replace(/,/g, "")), section });
  }
  if (services.length) fields.push({ field: "services", value: `${services.length} priced service line(s)`, confidence: 0.75, source: services.slice(0, 3).map(sv => `${sv.service} $${sv.price}`).join("; ") });
  return { client_name: client, facility_name: facility, county, pbs_id: pbs, tanks, services, fields };
}
