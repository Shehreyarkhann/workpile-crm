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
  const tk = db.prepare("SELECT facility_id FROM cmp_tanks WHERE id=?").get(tankId) as any;
  const id = uid("ccp");
  db.prepare("INSERT INTO cmp_components (id,workspace_id,tank_id,comp_type,label,make_model,serial,qty,install_date,notes,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)")
    .run(id, ws, tankId, String(input.comp_type || "other"), String(input.label || COMP_TYPES[input.comp_type] || "Component"), String(input.make_model || ""), String(input.serial || ""), Math.max(1, Number(input.qty || 1)), String(input.install_date || "") || null, String(input.notes || ""), now());
  const comp = db.prepare("SELECT * FROM cmp_components WHERE id=?").get(id) as any;
  ensureObligations(ws, comp);
  if (tk) logChange(ws, tk.facility_id, "component", id, comp.label, "create", `Component added: ${comp.label} (${COMP_TYPES[comp.comp_type] || comp.comp_type})`);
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
  const tank = db.prepare("SELECT * FROM cmp_tanks WHERE id=?").get(id) as any;
  logChange(ws, facilityId, "tank", id, tank.label, "create", `Tank added: ${tank.label} (${tank.tank_type}, ${tank.capacity_gal || 0} gal ${tank.product || ""})`);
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
  const obs = db.prepare("SELECT o.* FROM cmp_obligations o LEFT JOIN cmp_components c ON c.id=o.component_id LEFT JOIN cmp_tanks t ON t.id=c.tank_id WHERE (t.facility_id=? OR o.facility_id=?) AND o.workspace_id=? AND (c.id IS NULL OR c.deleted_at IS NULL) AND (t.id IS NULL OR t.deleted_at IS NULL)").all(fac.id, fac.id, ws) as any[];
  const counts: Record<string, number> = { compliant: 0, due_soon: 0, overdue: 0, failed: 0, waived: 0 };
  for (const o of obs) counts[obligationStatus(o, todayIso)]++;
  const total = obs.length;
  const pct = total ? Math.round(100 * (counts.compliant + counts.waived) / total) : 100;
  const repairs = db.prepare("SELECT COUNT(*) c FROM cmp_events e WHERE e.facility_id=? AND e.event_type='repair'").get(fac.id) as any;
  return { ...fac, obligations: total, counts, compliance_pct: pct, at_risk: counts.failed > 0 || counts.overdue > 0, repairs_logged: repairs.c };
}
export function complianceOverview(ws: string): any {
  const todayIso = new Date().toISOString().slice(0, 10);
  const delComps = new Set((db.prepare("SELECT id FROM cmp_components WHERE workspace_id=? AND deleted_at IS NOT NULL").all(ws) as any[]).map(r => r.id));
  const delFacs = new Set((db.prepare("SELECT id FROM cmp_facilities WHERE workspace_id=? AND deleted_at IS NOT NULL").all(ws) as any[]).map(r => r.id));
  const obs = (db.prepare("SELECT * FROM cmp_obligations WHERE workspace_id=?").all(ws) as any[]).filter(o => !(o.component_id && delComps.has(o.component_id)) && !(o.facility_id && delFacs.has(o.facility_id)));
  const views = obs.map(o => obligationView2(o, todayIso));
  const counts: Record<string, number> = { compliant: 0, due_soon: 0, overdue: 0, failed: 0, waived: 0 };
  for (const v of views) counts[v.status]++;
  const total = views.length;
  const facilities = (db.prepare("SELECT * FROM cmp_facilities WHERE workspace_id=? AND deleted_at IS NULL ORDER BY name").all(ws) as any[]).map(f => ({ ...facilityRollup(ws, f, todayIso), client_name: (db.prepare("SELECT name FROM cmp_clients WHERE id=?").get(f.client_id) as any)?.name || "", tanks: (db.prepare("SELECT COUNT(*) c FROM cmp_tanks WHERE facility_id=? AND deleted_at IS NULL").get(f.id) as any).c }));
  const openRepairs = views.filter(v => v.status === "failed").length;
  const recentRepairs = db.prepare("SELECT e.*, c.label component_label, t.label tank_label, f.name facility_name FROM cmp_events e LEFT JOIN cmp_components c ON c.id=e.component_id LEFT JOIN cmp_tanks t ON t.id=e.tank_id LEFT JOIN cmp_facilities f ON f.id=e.facility_id WHERE e.workspace_id=? AND e.event_type='repair' ORDER BY e.event_date DESC LIMIT 10").all(ws) as any[];
  const by = (arr: any[]) => arr.sort((a, b) => String(a.next_due).localeCompare(String(b.next_due)));
  const propRows = db.prepare("SELECT id, status FROM cmp_proposals WHERE workspace_id=?").all(ws) as any[];
  const propViews = propRows.map(r => proposalView(ws, r.id)).filter(Boolean);
  const openProps = propViews.filter((p: any) => ["draft", "sent"].includes(p.status));
  const countyMap: Record<string, any> = {};
  for (const f of facilities) { const k = f.county || "—"; countyMap[k] = countyMap[k] || { county: k, facilities: 0, overdue: 0, failed: 0, pct_sum: 0 }; countyMap[k].facilities++; countyMap[k].overdue += f.counts.overdue; countyMap[k].failed += f.counts.failed; countyMap[k].pct_sum += f.compliance_pct; }
  const counties = Object.values(countyMap).map((c: any) => ({ ...c, compliance_pct: c.facilities ? Math.round(c.pct_sum / c.facilities) : 100 }));
  const activity = db.prepare("SELECT e.*, c.label component_label, t.label tank_label, f.name facility_name FROM cmp_events e LEFT JOIN cmp_components c ON c.id=e.component_id LEFT JOIN cmp_tanks t ON t.id=e.tank_id LEFT JOIN cmp_facilities f ON f.id=e.facility_id WHERE e.workspace_id=? ORDER BY e.event_date DESC, e.created_at DESC LIMIT 10").all(ws) as any[];
  const expiries = views.filter(v => v.comp_type === "facility" && v.next_due).sort((a, b) => String(a.next_due).localeCompare(String(b.next_due))).slice(0, 8);
  return {
    items: views,
    proposals_open: openProps.length, proposals_value: openProps.reduce((a: number, p: any) => a + (p.totals?.all || 0), 0), counties, activity, expiries,
    counts, total, compliance_pct: total ? Math.round(100 * (counts.compliant + counts.waived) / total) : 100,
    clients: (db.prepare("SELECT COUNT(*) c FROM cmp_clients WHERE workspace_id=?").get(ws) as any).c,
    facilities, open_repairs: openRepairs, recent_repairs: recentRepairs,
    overdue: by(views.filter(v => v.status === "overdue" || v.status === "failed")),
    due_soon: by(views.filter(v => v.status === "due_soon")),
    upcoming: by(views.filter(v => v.status === "compliant" && v.next_due).slice(0, 200)).slice(0, 10),
  };
}
// v147: diagram rollups — one glanceable status + plain-language action per component/tank.
const DG_RANK: Record<string, number> = { failed: 4, overdue: 3, due_soon: 2, compliant: 1, waived: 0 };
export function diagramRollup(obs: any[], events: any[]): { status: string; action: string; detail: string; last_repair: any } {
  const last_repair = events.find(e => e.event_type === "repair") || null;
  if (!obs.length) return { status: "compliant", action: "No scheduled requirements", detail: "", last_repair };
  const worst = obs.reduce((a, o) => (DG_RANK[o.status] > DG_RANK[a] ? o.status : a), "waived");
  const byDue = [...obs].sort((a, b) => String(a.next_due || "9999").localeCompare(String(b.next_due || "9999")));
  if (worst === "failed") { const o = byDue.find(x => x.status === "failed")!; return { status: worst, action: `${o.name} FAILED — repair needed`, detail: o.last_event?.description || "", last_repair }; }
  if (worst === "overdue") { const o = byDue.find(x => x.status === "overdue")!; return { status: worst, action: `${o.name} overdue — due ${o.next_due}`, detail: "", last_repair }; }
  if (worst === "due_soon") { const o = byDue.find(x => x.status === "due_soon")!; return { status: worst, action: `${o.name} due ${o.next_due}`, detail: "", last_repair }; }
  if (worst === "waived") return { status: worst, action: "Waived", detail: "", last_repair };
  const next = byDue.find(x => x.next_due);
  return { status: "compliant", action: next ? `Next: ${next.name} · ${next.next_due}` : "Nothing scheduled", detail: "", last_repair };
}
export function facilityTree(ws: string, facId: string): any {
  const todayIso = new Date().toISOString().slice(0, 10);
  const fac = db.prepare("SELECT * FROM cmp_facilities WHERE id=? AND workspace_id=?").get(facId, ws) as any;
  if (!fac) return null;
  const client = db.prepare("SELECT * FROM cmp_clients WHERE id=?").get(fac.client_id);
  const coverage = activeCoverage(ws, facId);
  const tanks = (db.prepare("SELECT * FROM cmp_tanks WHERE facility_id=? AND deleted_at IS NULL ORDER BY label").all(facId) as any[]).map(t => {
    const comps = (db.prepare("SELECT * FROM cmp_components WHERE tank_id=? AND deleted_at IS NULL ORDER BY label").all(t.id) as any[]).map(c => {
      const obs = (db.prepare("SELECT * FROM cmp_obligations WHERE component_id=? ORDER BY next_due").all(c.id) as any[]).map(o => obligationView(o, todayIso));
      const events = db.prepare("SELECT * FROM cmp_events WHERE component_id=? ORDER BY event_date DESC, created_at DESC LIMIT 12").all(c.id) as any[];
      const dg = diagramRollup(obs, events);
      const evCount = (db.prepare("SELECT COUNT(*) n FROM cmp_events WHERE component_id=?").get(c.id) as any).n;
      const fixes = (db.prepare("SELECT id, stage, job_id, proposal_id, updated_at FROM cmp_links WHERE component_id=? ORDER BY updated_at DESC").all(c.id) as any[]).map((l: any) => { const pr = l.proposal_id ? db.prepare("SELECT total FROM proposals WHERE id=?").get(l.proposal_id) as any : null; const jb = l.job_id ? db.prepare("SELECT value FROM jobs WHERE id=?").get(l.job_id) as any : null; return { ...l, value: Number(pr?.total || jb?.value || 0) }; });
      const lastAct = events.length ? events[0].event_date : null;
      return { ...c, obligations: obs, events, status: dg.status, action: dg.action, action_detail: dg.detail, last_repair: dg.last_repair, covered_by: coverage.get(c.comp_type) || [], covered: (coverage.get(c.comp_type) || []).length > 0, work: { events: evCount, fixes, last_activity: lastAct, value: fixes.reduce((a: number, l: any) => a + (l.value || 0), 0) } };
    });
    const allObs = comps.flatMap(c => c.obligations);
    const tStatus = comps.reduce((a: string, c: any) => (DG_RANK[c.status] > DG_RANK[a] ? c.status : a), "waived");
    const tTotal = allObs.length;
    const tOk = allObs.filter(o => o.status === "compliant" || o.status === "waived").length;
    return { ...t, components: comps, intel: tankIntel(ws, t, comps), layout: tankDiagramLayout(ws, t, comps), status: comps.length ? tStatus : "compliant", pct: tTotal ? Math.round(100 * tOk / tTotal) : 100, attention: comps.filter((c: any) => c.status === "failed" || c.status === "overdue").length };
  });
  const facObs = (db.prepare("SELECT * FROM cmp_obligations WHERE facility_id=? ORDER BY next_due").all(facId) as any[]).map(o => obligationView2(o, todayIso));
  let siteLayout: string[] = []; try { siteLayout = JSON.parse((fac as any).site_layout || "[]"); } catch { /* none */ }
  const deletedHere = deletedItems(ws).filter(d => d.facility_id === facId);
  return { ...facilityRollup(ws, fac, todayIso), client, tanks, facility_obligations: facObs, client_history: facilityClientHistory(ws, facId), contracts: contractsForFacility(ws, facId), changes: changesForFacility(ws, facId), facility_covered_by: coverage.get("facility") || [], deleted_items: deletedHere, site_layout: siteLayout };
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
  ensureFacilityObligations(ws, f1);
  const c2 = mkClient("Metro Transit Authority Depot", "Marcus Reed");
  const f2: any = mkFac(c2, "Queens Village Depot", "Queens Village", "Queens", "NYSDEC PBS, FDNY", "2-345678");
  createTank(ws, f2.id, { label: "Tank 1 — Diesel", tank_type: "UST", capacity_gal: 15000, product: "Diesel", install_date: "2019-03-01", standard_set: true });
  createTank(ws, f2.id, { label: "Tank 2 — DEF", tank_type: "AST", capacity_gal: 2000, product: "DEF", install_date: "2021-01-15", standard_set: false });
  ensureFacilityObligations(ws, f2);
  const c3 = mkClient("Westchester Medical Campus", "Elena Brooks");
  const f3: any = mkFac(c3, "Main Campus — Emergency Power", "Valhalla", "Westchester", "NYSDEC PBS, Westchester County DOH", "3-456789");
  createTank(ws, f3.id, { label: "Tank 1 — Generator Diesel", tank_type: "AST", capacity_gal: 8000, product: "Diesel", install_date: "2018-07-01", standard_set: true });
  ensureFacilityObligations(ws, f3);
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
  return { ...p, facility_name: fac?.name, county: fac?.county, client_name: client?.name, client_email: client?.email || "", lines, totals: { required: sum("required"), recommended: sum("recommended"), all: sum("required") + sum("recommended"), y1: yr("y1", "required") + yr("y1", "recommended"), y2: yr("y2", "required") + yr("y2", "recommended"), y3: yr("y3", "required") + yr("y3", "recommended") } };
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

// ---------- v139: facility-level obligations, waive, packet, overview extras ----------
try { db.exec("ALTER TABLE cmp_obligations ADD COLUMN facility_id TEXT"); } catch { /* exists */ }
try { db.exec("ALTER TABLE cmp_facilities ADD COLUMN portal_token TEXT"); } catch { /* exists */ }
try { db.exec("CREATE TABLE IF NOT EXISTS cmp_alerts (id TEXT PRIMARY KEY, workspace_id TEXT, obligation_id TEXT, kind TEXT, sent_at TEXT)"); } catch { /* exists */ }
try { db.exec("CREATE TABLE IF NOT EXISTS cmp_settings (workspace_id TEXT, key TEXT, value TEXT, PRIMARY KEY (workspace_id, key))"); } catch { /* exists */ }
export function cmpSetting(ws: string, key: string): string { const r = db.prepare("SELECT value FROM cmp_settings WHERE workspace_id=? AND key=?").get(ws, key) as any; return r?.value || ""; }
export function ensureFacilityObligations(ws: string, fac: any) {
  const existing = db.prepare("SELECT COUNT(*) c FROM cmp_obligations WHERE facility_id=?").get(fac.id) as any;
  if (existing.c > 0) return;
  const todayIso = new Date().toISOString().slice(0, 10);
  const mk = (name: string, months: number, citation: string, dueIn: number) => db.prepare("INSERT INTO cmp_obligations (id,workspace_id,component_id,facility_id,name,cycle_months,citation,last_done,next_due,created_at) VALUES (?,?,NULL,?,?,?,?,?,?,?)").run(uid("cob"), ws, fac.id, name, months, citation, null, addMonths(todayIso, dueIn), now());
  mk("PBS facility registration renewal", 60, "6 NYCRR 612", 24);
  if (String(fac.jurisdictions || "").includes("FDNY")) mk("FDNY permit renewal", 12, "FDNY", 9);
  if (/County DOH/.test(String(fac.jurisdictions || ""))) mk("County tank program filing", 12, "County DOH", 15);
}
export function obligationView2(ob: any, todayIso: string): any {
  if (!ob.component_id && ob.facility_id) {
    const fac = db.prepare("SELECT * FROM cmp_facilities WHERE id=?").get(ob.facility_id) as any;
    const client = fac ? db.prepare("SELECT * FROM cmp_clients WHERE id=?").get(fac.client_id) as any : null;
    return { ...ob, status: obligationStatus(ob, todayIso), component_label: "Facility", comp_type: "facility", tank_label: "—", tank_id: null, facility_name: fac?.name, facility_id: fac?.id, county: fac?.county, client_name: client?.name, client_id: client?.id, last_event: null };
  }
  return obligationView(ob, todayIso);
}
export function packetHtml(ws: string, facId: string): string | null {
  const tree = facilityTree(ws, facId);
  if (!tree) return null;
  const esc = (v: any) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const stW: Record<string, string> = { compliant: "Compliant", due_soon: "Due soon", overdue: "OVERDUE", failed: "FAILED — repair open", waived: "Waived" };
  let body = `<h1>${esc(tree.name)} — Compliance Audit Packet</h1><p>${esc(tree.client?.name || "")} · ${esc(tree.city || "")} ${esc(tree.county || "")} County · ${esc(tree.jurisdictions || "")} · PBS ${esc(tree.pbs_id || "—")}<br>Overall compliance: <b>${tree.compliance_pct}%</b> · Generated ${new Date().toLocaleDateString("en-US")}</p>`;
  for (const t of tree.tanks) {
    body += `<h2>${esc(t.label)} — ${esc(t.tank_type)} · ${esc(t.capacity_gal)} gal · ${esc(t.product || "")}</h2>`;
    for (const c of t.components) {
      body += `<h3>${esc(c.label)}${c.make_model ? " · " + esc(c.make_model) : ""}</h3><table><tr><th>Requirement</th><th>Citation</th><th>Last done</th><th>Next due</th><th>Status</th></tr>${c.obligations.map((o: any) => `<tr><td>${esc(o.name)}</td><td>${esc(o.citation)}</td><td>${esc(o.last_done || "—")}</td><td>${esc(o.next_due || "—")}</td><td>${stW[o.status] || o.status}</td></tr>`).join("")}</table>`;
      const reps = c.events.filter((e: any) => e.event_type === "repair");
      if (reps.length) body += `<p><b>Repairs:</b></p><ul>${reps.map((e: any) => `<li>${esc(e.event_date)} — ${esc(e.description)}</li>`).join("")}</ul>`;
    }
  }
  return `<!doctype html><html><head><meta charset="utf-8"><title>Compliance Audit Packet — ${esc(tree.name)}</title><style>body{font-family:Georgia,serif;max-width:820px;margin:32px auto;padding:0 20px;color:#101613}h1{font-size:24px}h2{font-size:17px;margin-top:26px;border-bottom:2px solid #083B25;padding-bottom:4px}h3{font-size:14px;margin:14px 0 4px}table{width:100%;border-collapse:collapse;font-size:13px}td,th{border:1px solid #ccc;padding:5px 7px;text-align:left}th{background:#f2f5f2}</style></head><body>${body}</body></html>`;
}

// ---------- v140: proposal document/send/refresh, alerts, followups, import, portal ----------
try { db.exec("ALTER TABLE cmp_proposals ADD COLUMN portal_token TEXT"); } catch { /* exists */ }
try { db.exec("ALTER TABLE cmp_proposals ADD COLUMN followup_count INTEGER DEFAULT 0"); } catch { /* exists */ }
try { db.exec("ALTER TABLE cmp_proposals ADD COLUMN last_followup_at TEXT"); } catch { /* exists */ }
import { notifyOwners, notify, queueMessage } from "./comms.ts";
export function proposalDocumentHtml(ws: string, pid: string): string | null {
  const p = proposalView(ws, pid);
  if (!p) return null;
  const esc = (v: any) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const money = (n: number) => "$" + Math.round(n || 0).toLocaleString();
  const cover = cmpSetting(ws, "cover_note") || "Thank you for the opportunity to manage your petroleum tank compliance program. This proposal covers every required test, inspection, and filing for the next three years, scheduled and tracked by G.C. Environmental.";
  const terms = cmpSetting(ws, "proposal_terms") || "Pricing is per occurrence at the rates shown and is valid for 30 days. Required services are driven by the regulations cited; recommended services are optional and may be accepted in whole or in part. Scheduling is coordinated with your site contact at least two weeks ahead of each due date.";
  const table = (sec: string, title: string) => { const ls = p.lines.filter((l: any) => l.section === sec); if (!ls.length) return ""; return `<h2>${title}</h2><table><tr><th>Service</th><th>Scope</th><th>Occurrences</th><th>Unit</th><th>Total</th></tr>${ls.map((l: any) => `<tr><td>${esc(l.service)}</td><td>${esc(l.scope)}</td><td>${l.occurrences} (Y1 ${l.years.y1 || 0} / Y2 ${l.years.y2 || 0} / Y3 ${l.years.y3 || 0})</td><td>${money(l.unit_price)}</td><td>${money(l.line_total)}</td></tr>`).join("")}<tr><td colspan="4"><b>Section total</b></td><td><b>${money(sec === "required" ? p.totals.required : p.totals.recommended)}</b></td></tr></table>`; };
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(p.title)}</title><style>body{font-family:Georgia,serif;max-width:820px;margin:32px auto;padding:0 20px;color:#101613}h1{font-size:23px;margin-bottom:2px}h2{font-size:16px;margin-top:26px;border-bottom:2px solid #083B25;padding-bottom:4px}table{width:100%;border-collapse:collapse;font-size:13px}td,th{border:1px solid #ccc;padding:5px 7px;text-align:left}th{background:#f2f5f2}.tot{font-size:15px}</style></head><body><div style="border-bottom:3px solid #083B25;padding-bottom:8px"><b style="font-size:19px">G.C. Environmental</b><div>Petroleum Tank Compliance Services · Long Island · NYC · Westchester</div></div><h1>${esc(p.title)}</h1><p>Prepared for <b>${esc(p.client_name || "")}</b> · ${esc(p.facility_name || "")} · ${esc(p.county || "")} County · ${new Date().toLocaleDateString("en-US")}</p><p>${esc(cover)}</p>${table("required", "Required services — regulation-driven")}${table("recommended", "Recommended services — optional")}<h2>Program totals</h2><p class="tot">Year 1: <b>${money(p.totals.y1)}</b> · Year 2: <b>${money(p.totals.y2)}</b> · Year 3: <b>${money(p.totals.y3)}</b><br>Three-year total (required + accepted recommended): <b>${money(p.totals.all)}</b></p><h2>Terms</h2><p>${esc(terms)}</p>${p.status === "sent" && p.portal_token ? `<div style="border:2px solid #083B25;padding:16px;margin-top:26px"><b>Accept this proposal</b><p style="font-size:13px">Accepting confirms the required program above; recommended items can be added any time. Type your name and accept — G.C. Environmental is notified immediately.</p><input id="accName" placeholder="Your name" style="padding:8px;width:260px;font-size:14px"> <button onclick="decide(true)" style="background:#083B25;color:#fff;border:0;padding:9px 18px;font-size:14px;cursor:pointer">Accept proposal</button> <button onclick="decide(false)" style="background:#fff;border:1px solid #999;padding:9px 14px;font-size:14px;cursor:pointer">Decline</button><p id="accMsg" style="font-size:13px"></p><script>async function decide(a){const n=document.getElementById('accName').value;const r=await fetch('/cmp-proposal/${p.portal_token}/accept',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({name:n,accept:a})});const j=await r.json();document.getElementById('accMsg').textContent=j.ok?'Thank you — your decision has been recorded. G.C. Environmental will be in touch.':(j.error==='not_open'?'This proposal has already been decided.':'Something went wrong — please call us.');}</script></div>` : ""}</body></html>`;
}
export function refreshProposal(ws: string, pid: string): any {
  const p = db.prepare("SELECT * FROM cmp_proposals WHERE id=? AND workspace_id=?").get(pid, ws) as any;
  if (!p || p.status !== "draft") return null;
  db.prepare("DELETE FROM cmp_proposal_lines WHERE proposal_id=? AND section='required'").run(pid);
  const todayIso = new Date().toISOString().slice(0, 10);
  const horizon = addMonths(todayIso, 36);
  const obs = db.prepare("SELECT o.*, c.label comp_label, t.label tank_label FROM cmp_obligations o JOIN cmp_components c ON c.id=o.component_id JOIN cmp_tanks t ON t.id=c.tank_id WHERE t.facility_id=? AND o.waived=0").all(p.facility_id) as any[];
  let sort = 0;
  for (const o of obs) {
    const years: Record<string, number> = { y1: 0, y2: 0, y3: 0 };
    let d = o.next_due || todayIso; let guard = 0;
    while (d <= horizon && guard++ < 60) { const yr = Math.floor((new Date(d + "T12:00:00").getTime() - new Date(todayIso + "T12:00:00").getTime()) / (365.25 * 86400000)); if (yr <= 0) years.y1++; else if (yr === 1) years.y2++; else years.y3++; d = addMonths(d, o.cycle_months); }
    const occ = years.y1 + years.y2 + years.y3;
    if (!occ) continue;
    db.prepare("INSERT INTO cmp_proposal_lines (id,workspace_id,proposal_id,section,service,scope,occurrences,unit_price,years,sort) VALUES (?,?,?,?,?,?,?,?,?,?)").run(uid("cpl"), ws, pid, "required", o.name, `${o.tank_label} · ${o.comp_label}`, occ, priceFor(ws, o.name), JSON.stringify(years), sort++);
  }
  return proposalView(ws, pid);
}
export function processComplianceAlerts(): { overdue: number; due7: number } {
  let overdue = 0, due7 = 0;
  const todayIso = new Date().toISOString().slice(0, 10);
  const wss = db.prepare("SELECT DISTINCT workspace_id FROM cmp_obligations").all() as any[];
  for (const w of wss) {
    const obs = db.prepare("SELECT * FROM cmp_obligations WHERE workspace_id=?").all(w.workspace_id) as any[];
    for (const o of obs) {
      const v = obligationView2(o, todayIso);
      const kind = v.status === "overdue" || v.status === "failed" ? "overdue" : (v.next_due && v.next_due <= addMonths(todayIso, 0) ? "" : "");
      const in7 = v.next_due && !v.waived && v.status === "due_soon" && v.next_due <= new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
      const fire = (k: string, title: string, body: string) => { const seen = db.prepare("SELECT id FROM cmp_alerts WHERE obligation_id=? AND kind=?").get(o.id, k); if (seen) return false; db.prepare("INSERT INTO cmp_alerts (id,workspace_id,obligation_id,kind,sent_at) VALUES (?,?,?,?,?)").run(uid("cal"), w.workspace_id, o.id, k, now()); notifyOwners(w.workspace_id, "compliance_alert", title, body); return true; };
      if (v.status === "overdue" || v.status === "failed") { if (fire("overdue", `Compliance overdue — ${v.name}`, `${v.client_name} · ${v.facility_name} · ${v.tank_label} · ${v.component_label}: due ${v.next_due}.`)) overdue++; }
      else if (in7) { if (fire("due7", `Compliance due this week — ${v.name}`, `${v.client_name} · ${v.facility_name} · ${v.tank_label}: due ${v.next_due}.`)) due7++; }
    }
  }
  return { overdue, due7 };
}
export function processComplianceFollowups(): number {
  let n = 0;
  const rows = db.prepare("SELECT * FROM cmp_proposals WHERE status='sent' AND sent_at IS NOT NULL").all() as any[];
  for (const p of rows) {
    const ageDays = Math.floor((Date.now() - new Date(p.sent_at).getTime()) / 86400000);
    const stage = ageDays >= 30 ? 3 : ageDays >= 14 ? 2 : ageDays >= 7 ? 1 : 0;
    if (stage > (p.followup_count || 0)) {
      const v = proposalView(p.workspace_id, p.id);
      notify(p.workspace_id, [p.created_by], "compliance_followup", `Proposal follow-up — ${p.title}`, `Sent ${ageDays} days ago to ${v?.client_name || "the client"} (${v ? "$" + Math.round(v.totals.all).toLocaleString() : ""}) with no decision yet. Time to follow up.`);
      db.prepare("UPDATE cmp_proposals SET followup_count=?, last_followup_at=? WHERE id=?").run(stage, now(), p.id);
      n++;
    }
  }
  return n;
}
export function sendComplianceProposal(ws: string, pid: string, baseUrl: string, toEmail?: string): any {
  const p = db.prepare("SELECT * FROM cmp_proposals WHERE id=? AND workspace_id=?").get(pid, ws) as any;
  if (!p) return null;
  let token = p.portal_token;
  if (!token) { token = uid("cpt") + uid(""); db.prepare("UPDATE cmp_proposals SET portal_token=? WHERE id=?").run(token, pid); }
  const v = proposalView(ws, pid);
  const fac = db.prepare("SELECT * FROM cmp_facilities WHERE id=?").get(p.facility_id) as any;
  const client = fac ? db.prepare("SELECT * FROM cmp_clients WHERE id=?").get(fac.client_id) as any : null;
  const to = toEmail || client?.email || "";
  const link = `${baseUrl}/cmp-proposal/${token}`;
  let queued = false;
  if (to) { queueMessage(ws, { channel: "email", to, subject: p.title, body: `Hello ${client?.contact_name || ""},\n\nYour three-year petroleum tank compliance proposal for ${fac?.name || ""} is ready to review:\n\n${link}\n\nIt separates the required, regulation-driven services from our recommended items, with pricing by year.\n\n— G.C. Environmental` }); queued = true; }
  db.prepare("UPDATE cmp_proposals SET status='sent', sent_at=? WHERE id=?").run(now(), pid);
  return { ok: true, link, queued, to };
}
export function parseCmpCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", inQ = false;
  for (let i = 0; i < text.length; i++) { const ch = text[i]; if (inQ) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else inQ = false; } else cell += ch; } else if (ch === '"') inQ = true; else if (ch === ",") { row.push(cell); cell = ""; } else if (ch === "\n" || ch === "\r") { if (cell || row.length) { row.push(cell); rows.push(row); row = []; cell = ""; } if (ch === "\r" && text[i + 1] === "\n") i++; } else cell += ch; }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  if (!rows.length) return [];
  const head = rows[0].map(h => h.trim().toLowerCase().replace(/\s+/g, "_"));
  return rows.slice(1).filter(r => r.some(c => c.trim())).map(r => { const o: Record<string, string> = {}; head.forEach((h, i) => o[h] = (r[i] || "").trim()); return o; });
}
export function importCmpRows(ws: string, rows: Record<string, string>[]): any {
  const out = { clients: 0, facilities: 0, tanks: 0, errors: [] as string[] };
  const clientCache = new Map<string, string>(); const facCache = new Map<string, string>();
  for (const [i, r] of rows.entries()) {
    try {
      const cname = r.client || r.client_name || ""; const fname = r.facility || r.facility_name || "";
      if (!cname || !fname) { out.errors.push(`Row ${i + 2}: client and facility are required`); continue; }
      let cid = clientCache.get(cname);
      if (!cid) { const ex = db.prepare("SELECT id FROM cmp_clients WHERE workspace_id=? AND name=?").get(ws, cname) as any; if (ex) cid = ex.id; else { cid = uid("ccl"); db.prepare("INSERT INTO cmp_clients (id,workspace_id,name,status,created_at) VALUES (?,?,?, 'active', ?)").run(cid, ws, cname, now()); out.clients++; } clientCache.set(cname, cid as string); }
      const fkey = cid + "|" + fname;
      let fid = facCache.get(fkey);
      if (!fid) { const ex = db.prepare("SELECT * FROM cmp_facilities WHERE workspace_id=? AND client_id=? AND name=?").get(ws, cid, fname) as any; if (ex) { fid = ex.id; } else { fid = uid("cfa"); db.prepare("INSERT INTO cmp_facilities (id,workspace_id,client_id,name,address,city,county,jurisdictions,pbs_id,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)").run(fid, ws, cid, fname, r.address || "", r.city || "", r.county || "", r.jurisdictions || "NYSDEC PBS", r.pbs_id || "", now()); const frow = db.prepare("SELECT * FROM cmp_facilities WHERE id=?").get(fid); ensureFacilityObligations(ws, frow); out.facilities++; } facCache.set(fkey, fid as string); }
      if (r.tank_label || r.tank) { createTank(ws, fid as string, { label: r.tank_label || r.tank, tank_type: r.tank_type || "UST", capacity_gal: Number(String(r.capacity_gal || r.capacity || "0").replace(/,/g, "")), product: r.product || "", install_date: r.install_date || "", standard_set: true }); out.tanks++; }
    } catch (e: any) { out.errors.push(`Row ${i + 2}: ${e.message}`); }
  }
  return out;
}
export function facilityPortalHtml(ws: string, fac: any): string {
  const tree = facilityTree(ws, fac.id);
  const esc = (v: any) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const stW: Record<string, string> = { compliant: "Compliant", due_soon: "Due soon", overdue: "Overdue", failed: "Action needed", waived: "Waived" };
  let body = `<h1>${esc(tree.name)}</h1><p>${esc(tree.client?.name || "")} · ${esc(tree.county || "")} County<br>Overall compliance: <b>${tree.compliance_pct}%</b></p>`;
  for (const t of tree.tanks) { body += `<h2>${esc(t.label)} — ${esc(t.tank_type)} · ${esc(t.capacity_gal)} gal · ${esc(t.product || "")}</h2><table><tr><th>Item</th><th>Requirement</th><th>Last done</th><th>Next due</th><th>Status</th></tr>${t.components.map((c: any) => c.obligations.map((o: any) => `<tr><td>${esc(c.label)}</td><td>${esc(o.name)}</td><td>${esc(o.last_done || "—")}</td><td>${esc(o.next_due || "—")}</td><td>${stW[o.status] || o.status}</td></tr>`).join("")).join("")}</table>`; }
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(tree.name)} — Compliance Status</title><style>body{font-family:Georgia,serif;max-width:820px;margin:32px auto;padding:0 20px;color:#101613}h1{font-size:23px}h2{font-size:16px;margin-top:24px;border-bottom:2px solid #083B25;padding-bottom:4px}table{width:100%;border-collapse:collapse;font-size:13px}td,th{border:1px solid #ccc;padding:5px 7px;text-align:left}th{background:#f2f5f2}</style></head><body><div style="border-bottom:3px solid #083B25;padding-bottom:8px"><b style="font-size:18px">G.C. Environmental</b><div>Compliance status portal</div></div>${body}<p style="color:#666;font-size:12px">Questions about any item — contact G.C. Environmental.</p></body></html>`;
}

// ---------- v141: links, work proposals, workspace scanner with proof ----------
try { db.exec("ALTER TABLE cmp_events ADD COLUMN job_id TEXT"); } catch { /* exists */ }
try { db.exec("ALTER TABLE cmp_events ADD COLUMN work_order_id TEXT"); } catch { /* exists */ }
export function recordCmpEvent(ws: string, input: { facility_id?: string | null; tank_id?: string | null; component_id?: string | null; obligation_id?: string | null; event_type: string; event_date: string; result?: string; description?: string; job_id?: string | null; work_order_id?: string | null }, userId?: string): string {
  const id = uid("cev");
  db.prepare("INSERT INTO cmp_events (id,workspace_id,facility_id,tank_id,component_id,obligation_id,event_type,event_date,result,description,created_by,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)").run(id, ws, input.facility_id || null, input.tank_id || null, input.component_id || null, input.obligation_id || null, input.event_type, input.event_date, input.result || "", String(input.description || "").slice(0, 2000), userId || null, now());
  try { db.prepare("UPDATE cmp_events SET job_id=?, work_order_id=? WHERE id=?").run(input.job_id || null, input.work_order_id || null, id); } catch { /* columns exist */ }
  if (input.obligation_id && (input.result === "pass" || input.result === "na") && ["test", "inspection"].includes(input.event_type)) {
    const ob = db.prepare("SELECT * FROM cmp_obligations WHERE id=?").get(input.obligation_id) as any;
    if (ob) db.prepare("UPDATE cmp_obligations SET last_done=?, next_due=? WHERE id=?").run(input.event_date, addMonths(input.event_date, ob.cycle_months), ob.id);
  }
  return id;
}
// v147: the facility's live sync view — everything the rest of the app knows about
// this client, read fresh on every load: leads, proposals, projects with their work
// orders and inspections, notes & comments, compliance events, and fix tracking,
// merged into one timeline. Nothing is copied; statuses are the app's own live rows.
export function relatedForFacility(ws: string, facId: string): any {
  const fac = db.prepare("SELECT * FROM cmp_facilities WHERE id=? AND workspace_id=?").get(facId, ws) as any;
  if (!fac) return null;
  const client = db.prepare("SELECT * FROM cmp_clients WHERE id=?").get(fac.client_id) as any;
  if (!client) return { jobs: [], proposals: [], leads: [], notes: [], timeline: [] };
  // v149: the facility's story covers every client who has held it — work done
  // under a previous client still belongs to this facility's record.
  const names = [...new Set([client.name, ...facilityClientHistory(ws, facId).map((h: any) => h.client_name).filter(Boolean)])] as string[];
  const inNames = names.map(() => "LOWER(?)").join(",");
  const leads = db.prepare(`SELECT l.id, l.lead_no, l.service_requested, l.state, l.est_value, l.next_action, l.next_action_due_at, l.created_at FROM leads l JOIN contacts c ON c.id=l.contact_id WHERE l.workspace_id=? AND LOWER(c.name) IN (${inNames}) ORDER BY l.created_at DESC LIMIT 12`).all(ws, ...names) as any[];
  const jobs = (db.prepare(`SELECT j.id, j.project_no, j.stage, j.value, j.created_at, l.service_requested, l.id lead_id FROM jobs j JOIN leads l ON l.id=j.lead_id LEFT JOIN contacts c ON c.id=l.contact_id WHERE j.workspace_id=? AND LOWER(c.name) IN (${inNames}) ORDER BY j.created_at DESC LIMIT 12`).all(ws, ...names) as any[]).map(j => ({
    ...j,
    work_orders: db.prepare("SELECT id, title, status FROM work_orders WHERE job_id=? ORDER BY created_at LIMIT 8").all(j.id) as any[],
    inspections: db.prepare("SELECT id, title, status, result FROM inspections WHERE job_id=? ORDER BY created_at DESC LIMIT 6").all(j.id) as any[],
  }));
  const proposals = db.prepare(`SELECT p.id, p.number, p.quote_no, p.total, p.status, p.lead_id, p.created_at FROM proposals p JOIN leads l ON l.id=p.lead_id LEFT JOIN contacts c ON c.id=l.contact_id WHERE p.workspace_id=? AND LOWER(c.name) IN (${inNames}) ORDER BY p.created_at DESC LIMIT 12`).all(ws, ...names) as any[];
  const entityIds = [...leads.map(l => l.id), ...jobs.map(j => j.id)];
  let notes: any[] = [];
  if (entityIds.length) {
    const ph = entityIds.map(() => "?").join(",");
    const n1 = db.prepare(`SELECT n.id, n.entity_type, n.entity_id, n.title, n.body, n.created_at, u.name user_name, 'note' kind FROM notes n LEFT JOIN users u ON u.id=n.user_id WHERE n.workspace_id=? AND n.entity_id IN (${ph}) ORDER BY n.created_at DESC LIMIT 15`).all(ws, ...entityIds) as any[];
    const n2 = db.prepare(`SELECT f.id, f.entity_type, f.entity_id, '' title, f.body, f.created_at, u.name user_name, 'comment' kind FROM feed_posts f LEFT JOIN users u ON u.id=f.user_id WHERE f.workspace_id=? AND f.entity_id IN (${ph}) ORDER BY f.created_at DESC LIMIT 15`).all(ws, ...entityIds) as any[];
    notes = [...n1, ...n2].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))).slice(0, 15);
  }
  const leadNo = new Map(leads.map(l => [l.id, l.lead_no]));
  const projNo = new Map(jobs.map(j => [j.id, j.project_no]));
  for (const n of notes) n.on_label = projNo.get(n.entity_id) || leadNo.get(n.entity_id) || n.entity_type;
  // Merged activity timeline: compliance events at this facility + notes/comments + proposals + fix stages.
  const tl: any[] = [];
  const evs = db.prepare("SELECT e.*, c.label component_label, t.label tank_label FROM cmp_events e LEFT JOIN cmp_components c ON c.id=e.component_id LEFT JOIN cmp_tanks t ON t.id=e.tank_id WHERE e.workspace_id=? AND e.facility_id=? ORDER BY e.event_date DESC, e.created_at DESC LIMIT 15").all(ws, facId) as any[];
  for (const e of evs) tl.push({ date: e.event_date, kind: "event", tone: e.result === "fail" ? "bad" : e.event_type === "repair" ? "ok" : "info", text: `${e.tank_label ? e.tank_label + " · " : ""}${e.component_label ? e.component_label + " — " : ""}${e.description || e.event_type}` });
  for (const n of notes) tl.push({ date: String(n.created_at || "").slice(0, 10), kind: n.kind, tone: "info", text: `${n.title ? n.title + " — " : ""}${String(n.body || "").slice(0, 220)}`, on_label: n.on_label, user_name: n.user_name });
  for (const p of proposals) tl.push({ date: String(p.created_at || "").slice(0, 10), kind: "proposal", tone: "info", text: `Proposal ${p.quote_no || "#" + p.number} — $${Math.round(p.total || 0).toLocaleString()} · ${p.status}` });
  for (const l of complianceLinks(ws).filter((x: any) => x.facility_id === facId)) tl.push({ date: String(l.created_at || "").slice(0, 10), kind: "fix", tone: l.stage === "recorded" ? "ok" : l.stage === "lost" ? "bad" : "warn", text: `Fix tracked — ${l.name}: ${String(l.stage).replaceAll("_", " ")}${l.project_no ? " · " + l.project_no : ""}` });
  tl.sort((a, b) => String(b.date).localeCompare(String(a.date)));
  // v164: every report & file for this facility in one place — its own uploads,
  // files on its projects, and files captured on its inspections.
  const jobIds = jobs.map((j: any) => j.id);
  const inspIds = jobs.flatMap((j: any) => (j.inspections || []).map((x: any) => x.id));
  const fileRows: any[] = [];
  const pushFiles = (rows: any[], via: string) => { for (const r of rows) fileRows.push({ id: r.id, name: r.name, size: r.size, mime: r.mime, created_at: r.created_at, extract_status: r.extract_status, extract_method: r.extract_method, via }); };
  try {
    pushFiles(db.prepare("SELECT id,name,size,mime,created_at,extract_status,extract_method FROM attachments WHERE workspace_id=? AND entity_type='cmp_facility' AND entity_id=? ORDER BY created_at DESC LIMIT 30").all(ws, facId) as any[], "Facility");
    if (jobIds.length) { const ph = jobIds.map(() => "?").join(","); pushFiles(db.prepare(`SELECT id,name,size,mime,created_at,extract_status,extract_method FROM attachments WHERE workspace_id=? AND entity_type='job' AND entity_id IN (${ph}) ORDER BY created_at DESC LIMIT 30`).all(ws, ...jobIds) as any[], "Project"); }
    if (inspIds.length) { const ph = inspIds.map(() => "?").join(","); pushFiles(db.prepare(`SELECT id,name,size,mime,created_at,extract_status,extract_method FROM attachments WHERE workspace_id=? AND entity_type='inspection' AND entity_id IN (${ph}) ORDER BY created_at DESC LIMIT 30`).all(ws, ...inspIds) as any[], "Inspection"); }
  } catch { /* attachments columns vary on very old DBs */ }
  fileRows.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  const runs = (() => { try { return db.prepare("SELECT id, template_id, result, failed_items, completed_at FROM cmp_checklist_runs WHERE workspace_id=? AND facility_id=? ORDER BY completed_at DESC LIMIT 10").all(ws, facId); } catch { return []; } })();
  const money = (() => {
    const ids = jobs.map((j: any) => j.id);
    if (!ids.length) return { signed: 0, invoiced: 0, collected: 0, jobs: 0 };
    const ph = ids.map(() => "?").join(",");
    const inv = db.prepare(`SELECT COALESCE(SUM(total),0) t, COALESCE(SUM(paid_amount),0) p FROM invoices WHERE workspace_id=? AND job_id IN (${ph}) AND status!='void'`).get(ws, ...ids) as any;
    return { signed: jobs.reduce((a: number, j: any) => a + Number(j.value || 0), 0), invoiced: Number(inv?.t || 0), collected: Number(inv?.p || 0), jobs: ids.length };
  })();
  return { jobs, proposals, leads, notes, timeline: tl.slice(0, 30), files: fileRows.slice(0, 40), checklist_runs: runs, money };
}
export function createWorkProposal(ws: string, userId: string, obligationId: string, opts: { title?: string; price?: number } = {}): any {
  const v = (() => { const o = db.prepare("SELECT * FROM cmp_obligations WHERE id=? AND workspace_id=?").get(obligationId, ws) as any; return o ? obligationView2(o, new Date().toISOString().slice(0, 10)) : null; })();
  if (!v) return null;
  ensurePriceBook(ws);
  const workTitle = opts.title || `Corrective work — ${v.name} (${v.tank_label} · ${v.component_label})`;
  const price = Number(opts.price ?? priceFor(ws, v.name)) || 0;
  // contact + lead for the compliance client
  let contact = db.prepare("SELECT * FROM contacts WHERE workspace_id=? AND LOWER(name)=LOWER(?)").get(ws, v.client_name || "") as any;
  if (!contact) { const cid = uid("ct"); db.prepare("INSERT INTO contacts (id,workspace_id,name,is_customer) VALUES (?,?,?,1)").run(cid, ws, v.client_name || "Compliance client"); contact = db.prepare("SELECT * FROM contacts WHERE id=?").get(cid); }
  const leadId = uid("lead");
  const lcount = (db.prepare("SELECT COUNT(*) c FROM leads WHERE workspace_id=?").get(ws) as any).c;
  try { db.prepare("INSERT INTO leads (id,workspace_id,contact_id,service_requested,state,est_value,lead_no,created_at) VALUES (?,?,?,?, 'NEW', ?, ?, ?)").run(leadId, ws, contact.id, workTitle, price, `L${new Date().getFullYear().toString().slice(2)}-${String(lcount + 1).padStart(4, "0")}`, now()); } catch { db.prepare("INSERT INTO leads (id,workspace_id,contact_id,service_requested,state,est_value,created_at) VALUES (?,?,?,?, 'NEW', ?, ?)").run(leadId, ws, contact.id, workTitle, price, now()); }
  // price book item (proposal lines must come from the price book)
  let pb = db.prepare("SELECT * FROM price_book_items WHERE workspace_id=? AND LOWER(name)=LOWER(?)").get(ws, workTitle) as any;
  if (!pb) { const pid = uid("pb"); db.prepare("INSERT INTO price_book_items (id,workspace_id,name,unit,standard_price,floor_price,cost) VALUES (?,?,?, 'job', ?, ?, 0)").run(pid, ws, workTitle, price, price); pb = db.prepare("SELECT * FROM price_book_items WHERE id=?").get(pid); }
  const items = [{ price_book_item_id: pb.id, name: pb.name, qty: 1, unit_price: price, cost: 0 }];
  const pnum = (db.prepare("SELECT COALESCE(MAX(number),1000) m FROM proposals WHERE workspace_id=?").get(ws) as any).m + 1;
  const propId = uid("prop");
  db.prepare("INSERT INTO proposals (id,workspace_id,lead_id,version,status,line_items,total,margin_band,win_prob_band,created_at,number) VALUES (?,?,?,1,'draft',?,?, 'in_band','standard',?,?)").run(propId, ws, leadId, JSON.stringify(items), price, now(), pnum);
  try { db.prepare("INSERT INTO cmp_links (id,workspace_id,obligation_id,component_id,facility_id,lead_id,proposal_id,stage,created_at,updated_at) VALUES (?,?,?,?,?,?,?, 'proposed', ?, ?)").run(uid("clk"), ws, v.id, v.component_id || null, v.facility_id || null, leadId, propId, now(), now()); } catch { /* links table optional */ }
  const failedNote = v.last_event?.description ? ` Found: ${v.last_event.description}` : "";
  recordCmpEvent(ws, { facility_id: v.facility_id, tank_id: v.tank_id, component_id: v.component_id, obligation_id: v.id, event_type: "note", event_date: new Date().toISOString().slice(0, 10), description: `Proposal #${pnum} created for additional work: ${workTitle} — $${Math.round(price).toLocaleString()}.${failedNote}` }, userId);
  return { proposal_id: propId, lead_id: leadId, number: pnum, total: price, title: workTitle };
}
const SCAN_KEYS: [RegExp, string, string][] = [
  [/\batg\b|automatic tank gauge|operability/i, "atg", "ATG operability test"],
  [/\bsump/i, "sump", "Sump testing"],
  [/tightness|precision test/i, "tank", "Tank tightness test"],
  [/alld|line leak/i, "alld", "ALLD annual test"],
  [/spill bucket/i, "spill_bucket", "Spill bucket test"],
  [/cathodic/i, "cathodic", "Cathodic protection test"],
  [/internal inspection/i, "tank", "Tank internal inspection"],
  [/monitoring review|monthly monitoring/i, "atg", "Monthly monitoring review"],
  [/overfill/i, "overfill", "Overfill device test"],
];
function normDate(raw: string): string | null {
  let m = raw.match(/(\d{4})-(\d{2})-(\d{2})/); if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = raw.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/); if (m) return `${m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`;
  return null;
}
export function scanWorkspace(ws: string, userId: string): { found: number; skipped: number; files_read: number } {
  const sources: { type: string; id: string; label: string; field: string; text: string; date: string; job_id?: string; client_name?: string }[] = [];
  const wos = db.prepare("SELECT w.*, j.project_no, c.name client_name FROM work_orders w JOIN jobs j ON j.id=w.job_id JOIN leads l ON l.id=j.lead_id LEFT JOIN contacts c ON c.id=l.contact_id WHERE w.workspace_id=?").all(ws) as any[];
  for (const w of wos) for (const f of ["title", "description", "notes"]) if (w[f]) sources.push({ type: "work_order", id: w.id, label: `${w.project_no} · WO: ${w.title}`, field: f, text: String(w[f]), date: String(w.completed_at || w.created_at || "").slice(0, 10), job_id: w.job_id, client_name: w.client_name });
  const notes = db.prepare("SELECT n.*, j.project_no, c.name client_name FROM notes n LEFT JOIN jobs j ON j.id=n.entity_id LEFT JOIN leads l ON l.id=j.lead_id LEFT JOIN contacts c ON c.id=l.contact_id WHERE n.workspace_id=?").all(ws) as any[];
  for (const n of notes) if (n.body) sources.push({ type: "note", id: n.id, label: n.project_no ? `${n.project_no} · note` : `Note (${n.entity_type})`, field: "body", text: String(n.body), date: String(n.created_at || "").slice(0, 10), client_name: n.client_name });
  const props = db.prepare("SELECT p.*, c.name client_name FROM proposals p JOIN leads l ON l.id=p.lead_id LEFT JOIN contacts c ON c.id=l.contact_id WHERE p.workspace_id=?").all(ws) as any[];
  for (const p of props) { const txt = (() => { try { return (JSON.parse(p.line_items || "[]") as any[]).map(i => i.name).join("; "); } catch { return ""; } })(); if (txt) sources.push({ type: "proposal", id: p.id, label: `Proposal #${p.number}`, field: "line_items", text: txt, date: String(p.created_at || "").slice(0, 10), client_name: p.client_name }); }
  // v160: uploaded files — the extracted text of every readable attachment
  // (PDF reports, Word docs, spreadsheets) becomes scannable evidence, one
  // source per page so the proof snippet names its page.
  let files_read = 0;
  const atts = db.prepare(`SELECT a.*, COALESCE(j.project_no, j2.project_no, j3.project_no) proj, c.name client_name, f.id fac_id, f.name fac_name FROM attachments a
    LEFT JOIN jobs j ON a.entity_type='job' AND j.id=a.entity_id
    LEFT JOIN work_orders w ON a.entity_type='work_order' AND w.id=a.entity_id LEFT JOIN jobs j2 ON j2.id=w.job_id
    LEFT JOIN inspections ins ON a.entity_type='inspection' AND ins.id=a.entity_id LEFT JOIN jobs j3 ON j3.id=ins.job_id
    LEFT JOIN leads l ON l.id=COALESCE(j.lead_id, j2.lead_id, j3.lead_id) LEFT JOIN contacts c ON c.id=l.contact_id
    LEFT JOIN cmp_facilities f ON a.entity_type='cmp_facility' AND f.id=a.entity_id
    WHERE a.workspace_id=? AND a.extracted_text IS NOT NULL AND a.extracted_text<>''`).all(ws) as any[];
  for (const a of atts) {
    files_read++;
    const base = a.proj ? `${a.proj} · File: ${a.orig_name || a.name}` : a.fac_name ? `${a.fac_name} · File: ${a.orig_name || a.name}` : `File: ${a.orig_name || a.name}`;
    const segs = String(a.extracted_text).split(/\n@@PAGE:(\d+)@@\n?/);
    if (segs.length === 1) sources.push({ type: "file", id: a.id, label: base, field: "file", text: segs[0], date: String(a.created_at || "").slice(0, 10), job_id: undefined, client_name: a.client_name, facility_id: a.fac_id || undefined } as any);
    else for (let i = 1; i < segs.length; i += 2) sources.push({ type: "file", id: `${a.id}#p${segs[i]}`, label: base, field: `file p.${segs[i]}`, text: segs[i + 1] || "", date: String(a.created_at || "").slice(0, 10), job_id: undefined, client_name: a.client_name, facility_id: a.fac_id || undefined } as any);
  }
  // v160: inspection findings — item results, notes and corrective actions
  // are compliance evidence too.
  const insps = db.prepare("SELECT i.*, j.project_no, c.name client_name FROM inspections i JOIN work_orders w ON w.id=i.work_order_id JOIN jobs j ON j.id=w.job_id JOIN leads l ON l.id=j.lead_id LEFT JOIN contacts c ON c.id=l.contact_id WHERE i.workspace_id=?").all(ws) as any[];
  for (const ins of insps) {
    const sents: string[] = [];
    if (ins.result) sents.push(`${ins.title} — inspection result: ${ins.result}.`);
    try {
      const snap = JSON.parse(ins.template_snapshot || "{}");
      const items = (snap.sections || []).flatMap((s: any) => s.items || []);
      const answers = JSON.parse(ins.answers || "{}");
      for (const it of items) { const a = answers[it.key]; if (a && a.v) sents.push(`${it.label} — ${a.v}${a.note ? ": " + a.note : ""}.`); }
    } catch { /* unparsed inspection — title/result still scanned */ }
    if (ins.review_note) sents.push(String(ins.review_note));
    if (sents.length) sources.push({ type: "inspection", id: ins.id, label: `${ins.project_no} · Inspection: ${ins.title}`, field: "findings", text: sents.join(" "), date: String(ins.decided_at || ins.created_at || "").slice(0, 10), job_id: ins.job_id, client_name: ins.client_name });
  }
  const acts = db.prepare("SELECT a.*, j.project_no, c.name client_name FROM inspection_actions a JOIN inspections i ON i.id=a.inspection_id JOIN work_orders w ON w.id=i.work_order_id JOIN jobs j ON j.id=w.job_id JOIN leads l ON l.id=j.lead_id LEFT JOIN contacts c ON c.id=l.contact_id WHERE a.workspace_id=?").all(ws) as any[];
  for (const a of acts) sources.push({ type: "inspection_action", id: a.id, label: `${a.project_no} · Corrective action`, field: "label", text: `${a.label}${a.note ? " — " + a.note : ""}`, date: String(a.created_at || "").slice(0, 10), job_id: a.job_id, client_name: a.client_name });
  let found = 0, skipped = 0;
  for (const src of sources) {
    const sentences = src.text.split(/(?<=[.!?])\s+|\n+/).map(x => x.trim()).filter(Boolean);
    for (const sent of sentences) {
      for (const [re, compType, label] of SCAN_KEYS) {
        if (!re.test(sent)) continue;
        const isRepair = /replac|repair|fixed|install(ed)? new/i.test(sent);
        const result = /fail/i.test(sent) ? "fail" : /pass|complet|done|ok\b/i.test(sent) ? "pass" : "";
        const date = normDate(sent) || src.date || new Date().toISOString().slice(0, 10);
        const tankM = sent.match(/tank\s*#?\s*(\d+)/i);
        const hash = Buffer.from(src.id + "|" + sent).toString("base64").slice(0, 40);
        const dup = (db.prepare("SELECT id, extracted FROM cmp_extractions WHERE workspace_id=?").all(ws) as any[]).some(x => { try { return JSON.parse(x.extracted || "{}").hash === hash; } catch { return false; } });
        if (dup) { skipped++; continue; }
        let facility_id: string | null = (src as any).facility_id || null;
        if (!facility_id && src.client_name) { const cl = db.prepare("SELECT id FROM cmp_clients WHERE workspace_id=? AND LOWER(name)=LOWER(?)").get(ws, src.client_name) as any; if (cl) { const facs = db.prepare("SELECT id FROM cmp_facilities WHERE client_id=?").all(cl.id) as any[]; if (facs.length === 1) facility_id = facs[0].id; } }
        const conf = (date ? 30 : 15) + (result ? 25 : 10) + (facility_id ? 30 : 10) + (tankM ? 15 : 5);
        const data = { kind: "signal", signal: label, comp_type: compType, tank_ref: tankM ? `Tank ${tankM[1]}` : "", event_type: isRepair ? "repair" : "test", result, date, facility_id, client_name: src.client_name || "", hash, source: { type: src.type, id: src.id, label: src.label, field: src.field }, snippet: sent.slice(0, 300) };
        db.prepare("INSERT INTO cmp_extractions (id,workspace_id,source_label,raw_text,extracted,status,created_by,created_at) VALUES (?,?,?,?,?,'pending',?,?)").run(uid("cex"), ws, `${src.label} — ${src.field}`, src.text.slice(0, 4000), JSON.stringify(data), userId, now());
        found++;
      }
    }
  }
  return { found, skipped, files_read };
}
export function approveSignal(ws: string, userId: string, extractionId: string, facilityId?: string): any {
  const ex = db.prepare("SELECT * FROM cmp_extractions WHERE id=? AND workspace_id=?").get(extractionId, ws) as any;
  if (!ex || ex.status !== "pending") return null;
  const d = JSON.parse(ex.extracted || "{}");
  const fid = facilityId || d.facility_id;
  if (!fid) return { error: "facility_required" };
  const fac = db.prepare("SELECT * FROM cmp_facilities WHERE id=? AND workspace_id=?").get(fid, ws) as any;
  if (!fac) return { error: "facility_not_found" };
  let tank: any = null;
  if (d.tank_ref) tank = (db.prepare("SELECT * FROM cmp_tanks WHERE facility_id=?").all(fid) as any[]).find(t => t.label.toLowerCase().includes(d.tank_ref.toLowerCase()));
  if (!tank) tank = (db.prepare("SELECT * FROM cmp_tanks WHERE facility_id=? ORDER BY created_at LIMIT 1").get(fid) as any);
  if (!tank) return { error: "no_tank" };
  const comps = db.prepare("SELECT * FROM cmp_components WHERE tank_id=?").all(tank.id) as any[];
  const comp = comps.find(c => c.comp_type === d.comp_type) || comps.find(c => c.comp_type === "tank") || comps[0];
  if (!comp) return { error: "no_component" };
  const obs = db.prepare("SELECT * FROM cmp_obligations WHERE component_id=?").all(comp.id) as any[];
  const ob = obs.find(o => o.name.toLowerCase().includes(String(d.signal || "").split(" ")[0].toLowerCase())) || obs[0];
  const evId = recordCmpEvent(ws, { facility_id: fid, tank_id: tank.id, component_id: comp.id, obligation_id: ob?.id || null, event_type: d.event_type || "test", event_date: d.date, result: d.result || "", description: `${d.signal} — extracted from ${d.source?.label || "workspace data"}: "${d.snippet}"` }, userId);
  db.prepare("UPDATE cmp_extractions SET status='approved' WHERE id=?").run(ex.id);
  return { ok: true, event_id: evId };
}

// ---------- v143: client e-accept, reset, queue cards ----------
try { db.exec("ALTER TABLE cmp_proposals ADD COLUMN decided_at TEXT"); } catch { /* exists */ }
try { db.exec("ALTER TABLE cmp_proposals ADD COLUMN decided_by TEXT"); } catch { /* exists */ }
export function decideComplianceProposal(token: string, name: string, accept: boolean): any {
  const p = db.prepare("SELECT * FROM cmp_proposals WHERE portal_token=?").get(token) as any;
  if (!p) return null;
  if (p.status !== "sent") return { error: "not_open", status: p.status };
  db.prepare("UPDATE cmp_proposals SET status=?, decided_at=?, decided_by=? WHERE id=?").run(accept ? "approved" : "declined", now(), String(name || "Client").slice(0, 120), p.id);
  recordCmpEvent(p.workspace_id, { facility_id: p.facility_id, event_type: "note", event_date: new Date().toISOString().slice(0, 10), description: `Client ${accept ? "ACCEPTED" : "declined"} the three-year compliance proposal "${p.title}" — recorded by ${String(name || "the client")}.` });
  notifyOwners(p.workspace_id, "compliance_decision", `Compliance proposal ${accept ? "accepted" : "declined"} — ${p.title}`, `${String(name || "The client")} ${accept ? "accepted" : "declined"} the proposal from the client link.`);
  return { ok: true, status: accept ? "approved" : "declined" };
}
export function resetComplianceData(ws: string): void {
  for (const t of ["cmp_events", "cmp_obligations", "cmp_components", "cmp_tanks", "cmp_proposal_lines", "cmp_proposals", "cmp_checklist_runs", "cmp_extractions", "cmp_alerts", "cmp_facilities", "cmp_clients"]) { try { db.prepare(`DELETE FROM ${t} WHERE workspace_id=?`).run(ws); } catch { /* table may not exist */ } }
}
export function queueComplianceCards(ws: string): any[] {
  const todayIso = new Date().toISOString().slice(0, 10);
  const obs = db.prepare("SELECT * FROM cmp_obligations WHERE workspace_id=?").all(ws) as any[];
  const views = obs.map(o => obligationView2(o, todayIso)).filter(v => v.status === "failed" || v.status === "overdue");
  views.sort((a, b) => (a.status === b.status ? String(a.next_due).localeCompare(String(b.next_due)) : a.status === "failed" ? -1 : 1));
  const cards = views.slice(0, 6).map(v => ({ id: "q_cmp_" + v.id, type: "compliance", score: v.status === "failed" ? 68 : 60, title: `${v.status === "failed" ? "Failed test — repair open" : "Compliance overdue"} — ${v.name}`, subtitle: `${v.client_name} · ${v.facility_name} · ${v.tank_label} · ${v.component_label} · due ${v.next_due}`, primary: { kind: "open_compliance", label: "Open compliance" } }));
  const cRows = db.prepare("SELECT * FROM cmp_contracts WHERE workspace_id=? AND status!='ended' AND ends_on IS NOT NULL").all(ws) as any[];
  const cCards = cRows.map(r => ({ r, v: contractView(r, todayIso) })).filter(x => x.v.derived_status === "expiring" || x.v.derived_status === "expired").sort((a, b) => (a.v.days_left ?? 0) - (b.v.days_left ?? 0)).slice(0, 3).map(({ r, v }) => {
    const fac = db.prepare("SELECT name FROM cmp_facilities WHERE id=?").get(r.facility_id) as any;
    const cli = db.prepare("SELECT name FROM cmp_clients WHERE id=?").get(r.client_id) as any;
    return { id: "q_cmpc_" + r.id, type: "compliance_contract", score: v.derived_status === "expired" ? 66 : 58, title: `${v.derived_status === "expired" ? "Contract expired" : "Contract expiring"} — ${r.title}`, subtitle: `${cli?.name || ""} · ${fac?.name || ""} · ${v.derived_status === "expired" ? "ended " + r.ends_on : v.days_left + " days left · ends " + r.ends_on}`, primary: { kind: "open_compliance", label: "Open compliance" } };
  });
  return [...cards, ...cCards];
}

// ---------- v144: closed-loop sync — compliance fix -> proposal -> project -> WO -> recorded ----------
try { db.exec(`CREATE TABLE IF NOT EXISTS cmp_links (id TEXT PRIMARY KEY, workspace_id TEXT, obligation_id TEXT, component_id TEXT, facility_id TEXT, lead_id TEXT, proposal_id TEXT, job_id TEXT, work_order_id TEXT, stage TEXT DEFAULT 'proposed', created_at TEXT, updated_at TEXT)`); } catch { /* exists */ }
export function linkStage(ws: string, link: any): { stage: string; job: any; proposal: any } {
  const proposal = link.proposal_id ? db.prepare("SELECT * FROM proposals WHERE id=?").get(link.proposal_id) as any : null;
  const job = db.prepare("SELECT * FROM jobs WHERE workspace_id=? AND proposal_id=? ORDER BY created_at LIMIT 1").get(ws, link.proposal_id) as any;
  if (link.stage === "recorded" || link.stage === "lost") return { stage: link.stage, job, proposal };
  if (proposal && ["declined", "expired"].includes(proposal.status)) return { stage: "lost", job, proposal };
  if (job) {
    const wos = db.prepare("SELECT * FROM work_orders WHERE job_id=?").all(job.id) as any[];
    const doneStages = ["WORK_COMPLETED", "DOCUMENTATION_PENDING", "READY_TO_INVOICE", "INVOICED", "CLOSED"];
    const allDone = wos.length > 0 && wos.every(w => ["completed", "cancelled"].includes(w.status));
    if (allDone || doneStages.includes(job.stage)) return { stage: "work_done", job, proposal };
    if (wos.some(w => w.status === "in_progress") || ["SCHEDULED", "IN_PROGRESS"].includes(job.stage)) return { stage: "in_progress", job, proposal };
    return { stage: "won", job, proposal };
  }
  if (proposal && proposal.status !== "draft") return { stage: "sent", job, proposal };
  return { stage: "proposed", job, proposal };
}
const STAGE_ORDER = ["proposed", "sent", "won", "in_progress", "work_done", "recorded"];
export function syncComplianceLinks(): { advanced: number; recorded: number } {
  let advanced = 0, recorded = 0;
  const links = db.prepare("SELECT * FROM cmp_links WHERE stage NOT IN ('recorded','lost')").all() as any[];
  for (const link of links) {
    const ws = link.workspace_id;
    const { stage, job, proposal } = linkStage(ws, link);
    if (stage === "lost") { db.prepare("UPDATE cmp_links SET stage='lost', updated_at=? WHERE id=?").run(now(), link.id); const v = link.obligation_id ? (() => { const o = db.prepare("SELECT * FROM cmp_obligations WHERE id=?").get(link.obligation_id) as any; return o ? obligationView2(o, new Date().toISOString().slice(0, 10)) : null; })() : null; notifyOwners(ws, "compliance_fix_lost", "Fix proposal lost — the compliance item is open again", `${v ? `${v.client_name} · ${v.facility_name} · ${v.name}` : "A compliance fix"} — the proposal was ${proposal?.status}, so the item needs a new plan.`); advanced++; continue; }
    if (stage === "work_done" && job) {
      const wos = db.prepare("SELECT * FROM work_orders WHERE job_id=? AND status='completed' ORDER BY completed_at DESC").all(job.id) as any[];
      const wo = wos[0];
      const ob = db.prepare("SELECT * FROM cmp_obligations WHERE id=?").get(link.obligation_id) as any;
      const comp = ob ? db.prepare("SELECT * FROM cmp_components WHERE id=?").get(ob.component_id) as any : null;
      const tank = comp ? db.prepare("SELECT * FROM cmp_tanks WHERE id=?").get(comp.tank_id) as any : null;
      const evId = recordCmpEvent(ws, { facility_id: link.facility_id || tank?.facility_id || null, tank_id: tank?.id || null, component_id: comp?.id || null, obligation_id: link.obligation_id, event_type: "repair", event_date: new Date().toISOString().slice(0, 10), description: `Corrective work completed — ${job.project_no}${wo ? ` · WO: ${wo.title}` : ""}. Recorded automatically from the completed project; the failure is cleared. A passing retest, when performed, records the same way.`, job_id: job.id, work_order_id: wo?.id || null });
      db.prepare("UPDATE cmp_links SET stage='recorded', job_id=?, work_order_id=?, updated_at=? WHERE id=?").run(job.id, wo?.id || null, now(), link.id);
      const v = ob ? obligationView2(ob, new Date().toISOString().slice(0, 10)) : null;
      notifyOwners(ws, "compliance_fix_recorded", "Compliance fix completed & recorded", `${v ? `${v.client_name} · ${v.facility_name} · ${v.name}` : "A compliance fix"} — the work is done (${job.project_no}) and the repair is on the compliance record. ${v && v.status === "overdue" ? "A retest is still outstanding — the item shows overdue until a passing result is recorded." : ""}`);
      recorded++; advanced++;
      continue;
    }
    if (STAGE_ORDER.indexOf(stage) > STAGE_ORDER.indexOf(link.stage)) {
      db.prepare("UPDATE cmp_links SET stage=?, job_id=?, updated_at=? WHERE id=?").run(stage, job?.id || link.job_id, now(), link.id);
      if (stage === "won" && job) { const ob = db.prepare("SELECT * FROM cmp_obligations WHERE id=?").get(link.obligation_id) as any; const v = ob ? obligationView2(ob, new Date().toISOString().slice(0, 10)) : null; notifyOwners(ws, "compliance_fix_won", "Compliance fix proposal won", `${v ? `${v.client_name} · ${v.facility_name} · ${v.name}` : "A compliance fix"} is now project ${job.project_no} — completion will record itself on the compliance record.`); }
      advanced++;
    }
  }
  return { advanced, recorded };
}
export function complianceLinks(ws: string): any[] {
  const links = db.prepare("SELECT * FROM cmp_links WHERE workspace_id=? ORDER BY created_at DESC LIMIT 30").all(ws) as any[];
  return links.map(l => {
    const { stage, job, proposal } = linkStage(ws, l);
    const ob = l.obligation_id ? db.prepare("SELECT * FROM cmp_obligations WHERE id=?").get(l.obligation_id) as any : null;
    const v = ob ? obligationView2(ob, new Date().toISOString().slice(0, 10)) : null;
    return { id: l.id, stage, stored_stage: l.stage, obligation_id: l.obligation_id, name: v?.name, client_name: v?.client_name, facility_name: v?.facility_name, facility_id: l.facility_id, tank_label: v?.tank_label, component_label: v?.component_label, obligation_status: v?.status, proposal_number: proposal?.number, proposal_status: proposal?.status, lead_id: l.lead_id, job_id: job?.id || l.job_id, project_no: job?.project_no, job_stage: job?.stage, created_at: l.created_at };
  });
}

// ---------- v149: facility client history — a facility is the durable record;
// clients hold it for a period. Transfers close one assignment and open the
// next; tanks, obligations, events and the diagram never move or split. ------
try { db.exec("CREATE TABLE IF NOT EXISTS cmp_facility_clients (id TEXT PRIMARY KEY, workspace_id TEXT, facility_id TEXT, client_id TEXT, from_date TEXT, to_date TEXT, note TEXT, created_by TEXT, created_at TEXT)"); } catch { /* exists */ }
try {
  const rows = db.prepare("SELECT f.id, f.workspace_id, f.client_id, f.created_at FROM cmp_facilities f WHERE NOT EXISTS (SELECT 1 FROM cmp_facility_clients h WHERE h.facility_id=f.id)").all() as any[];
  for (const f of rows) db.prepare("INSERT INTO cmp_facility_clients (id,workspace_id,facility_id,client_id,from_date,to_date,note,created_at) VALUES (?,?,?,?,?,NULL,'',?)").run(uid("cfc"), f.workspace_id, f.id, f.client_id, String(f.created_at || "").slice(0, 10) || new Date().toISOString().slice(0, 10), now());
} catch { /* backfill best-effort */ }
export function facilityClientHistory(ws: string, facId: string): any[] {
  // Facilities created before v149 (or by importers/seeds that insert directly)
  // get their opening history row on first read — the record starts with whoever
  // currently holds the facility, from the day the facility was created.
  const n = db.prepare("SELECT COUNT(*) c FROM cmp_facility_clients WHERE facility_id=?").get(facId) as any;
  if (!n.c) {
    const fac = db.prepare("SELECT * FROM cmp_facilities WHERE id=? AND workspace_id=?").get(facId, ws) as any;
    if (fac) { try { db.prepare("INSERT INTO cmp_facility_clients (id,workspace_id,facility_id,client_id,from_date,to_date,note,created_at) VALUES (?,?,?,?,?,NULL,'',?)").run(uid("cfc"), ws, facId, fac.client_id, String(fac.created_at || "").slice(0, 10) || new Date().toISOString().slice(0, 10), now()); } catch { /* race-safe */ } }
  }
  return (db.prepare("SELECT h.*, c.name client_name FROM cmp_facility_clients h LEFT JOIN cmp_clients c ON c.id=h.client_id WHERE h.facility_id=? AND h.workspace_id=? ORDER BY h.from_date DESC, h.created_at DESC").all(facId, ws) as any[]).map(h => ({ ...h, current: !h.to_date }));
}
export function transferFacility(ws: string, userId: string, facId: string, newClientId: string, date?: string, note?: string): any {
  const fac = db.prepare("SELECT * FROM cmp_facilities WHERE id=? AND workspace_id=?").get(facId, ws) as any;
  if (!fac) return null;
  const target = db.prepare("SELECT * FROM cmp_clients WHERE id=? AND workspace_id=?").get(newClientId, ws) as any;
  if (!target) return { error: "client_not_found" };
  if (fac.client_id === newClientId) return { error: "same_client" };
  const eff = (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) ? date : new Date().toISOString().slice(0, 10);
  const prev = db.prepare("SELECT * FROM cmp_clients WHERE id=?").get(fac.client_id) as any;
  const dayBefore = (() => { const d = new Date(eff + "T12:00:00"); d.setDate(d.getDate() - 1); return d.toISOString().slice(0, 10); })();
  db.prepare("UPDATE cmp_facility_clients SET to_date=? WHERE facility_id=? AND workspace_id=? AND to_date IS NULL").run(dayBefore, facId, ws);
  db.prepare("INSERT INTO cmp_facility_clients (id,workspace_id,facility_id,client_id,from_date,to_date,note,created_by,created_at) VALUES (?,?,?,?,?,NULL,?,?,?)").run(uid("cfc"), ws, facId, newClientId, eff, String(note || "").slice(0, 500), userId, now());
  db.prepare("UPDATE cmp_facilities SET client_id=? WHERE id=?").run(newClientId, facId);
  recordCmpEvent(ws, { facility_id: facId, event_type: "note", event_date: eff, description: `Facility transferred from ${prev?.name || "previous client"} to ${target.name} effective ${eff}.${note ? " " + String(note).slice(0, 300) : ""} The compliance record — tanks, components, due dates and history — continues unchanged under the new client.` }, userId);
  logChange(ws, facId, "facility", facId, fac.name, "transfer", `Client changed from ${prev?.name || "previous client"} to ${target.name} effective ${eff}`, userId);
  return { ok: true, facility_id: facId, client_id: newClientId, client_name: target.name, effective: eff };
}

// ============ v162/v163: contracts + asset change log ============
try { db.exec("CREATE TABLE IF NOT EXISTS cmp_contracts (id TEXT PRIMARY KEY, workspace_id TEXT, facility_id TEXT, client_id TEXT, title TEXT, scope TEXT, covers TEXT, starts_on TEXT, ends_on TEXT, annual_value REAL DEFAULT 0, status TEXT DEFAULT 'active', proposal_id TEXT, notes TEXT, created_by TEXT, created_at TEXT, updated_at TEXT)"); } catch { /* exists */ }
try { db.exec("CREATE TABLE IF NOT EXISTS cmp_changes (id TEXT PRIMARY KEY, workspace_id TEXT, facility_id TEXT, entity_type TEXT, entity_id TEXT, entity_label TEXT, action TEXT, summary TEXT, actor_id TEXT, created_at TEXT)"); } catch { /* exists */ }

export function logChange(ws: string, facilityId: string | null, entityType: string, entityId: string, label: string, action: string, summary: string, actorId?: string): void {
  try { db.prepare("INSERT INTO cmp_changes (id,workspace_id,facility_id,entity_type,entity_id,entity_label,action,summary,actor_id,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)").run(uid("chg"), ws, facilityId, entityType, entityId, label, action, summary, actorId || null, now()); } catch { /* log must never break the write */ }
  // v166: significant changes reach the owners' bell, not just the log.
  try {
    const facName = facilityId ? ((db.prepare("SELECT name FROM cmp_facilities WHERE id=?").get(facilityId) as any)?.name || "") : "";
    if (action === "delete" && ["tank", "component", "facility"].includes(entityType)) notifyOwners(ws, "compliance_change", `Asset removed — ${label}`, `${facName ? facName + " · " : ""}${summary}. The removal is preserved in the facility's change history.`);
    else if (entityType === "contract" && action === "end") notifyOwners(ws, "compliance_change", `Contract ended — ${label}`, `${facName ? facName + " · " : ""}Coverage from this contract has stopped.`);
    else if (action === "transfer") notifyOwners(ws, "compliance_change", `Facility transferred — ${label}`, summary);
  } catch { /* notifications are best-effort */ }
}

export function contractView(r: any, todayIso: string): any {
  let derived = "active"; let days_left: number | null = null;
  if (r.status === "ended") derived = "ended";
  else if (r.starts_on && todayIso < r.starts_on) derived = "scheduled";
  else if (r.ends_on) {
    days_left = Math.round((Date.parse(r.ends_on) - Date.parse(todayIso)) / 86400000);
    if (days_left < 0) derived = "expired";
    else if (days_left <= 60) derived = "expiring";
  }
  let covers: string[] = [];
  try { covers = JSON.parse(r.covers || "[]"); } catch { /* */ }
  return { ...r, covers, derived_status: derived, days_left };
}
export function contractsForFacility(ws: string, facId: string): any[] {
  const todayIso = new Date().toISOString().slice(0, 10);
  const rows = db.prepare("SELECT * FROM cmp_contracts WHERE workspace_id=? AND facility_id=? ORDER BY (status='ended') ASC, COALESCE(ends_on,'9999') ASC").all(ws, facId) as any[];
  return rows.map(r => ({ ...contractView(r, todayIso), client_name: (db.prepare("SELECT name FROM cmp_clients WHERE id=?").get(r.client_id) as any)?.name || "", ...contractReality(ws, facId, r) }));
}
export function activeCoverage(ws: string, facId: string): Map<string, string[]> {
  const todayIso = new Date().toISOString().slice(0, 10);
  const map = new Map<string, string[]>();
  for (const c of contractsForFacility(ws, facId)) {
    if (c.derived_status !== "active" && c.derived_status !== "expiring") continue;
    for (const k of c.covers || []) {
      if (!map.has(k)) map.set(k, []);
      map.get(k)!.push(c.title);
    }
  }
  return map;
}
export function createContract(ws: string, userId: string, b: any): any {
  const fac = db.prepare("SELECT * FROM cmp_facilities WHERE id=? AND workspace_id=?").get(String(b.facility_id || ""), ws) as any;
  if (!fac) return { error: "facility_not_found" };
  const clientId = String(b.client_id || fac.client_id);
  const client = db.prepare("SELECT id FROM cmp_clients WHERE id=? AND workspace_id=?").get(clientId, ws);
  if (!client) return { error: "client_not_found" };
  const id = uid("cct");
  const covers = Array.isArray(b.covers) ? b.covers.filter((k: string) => COMP_TYPES[k] || k === "facility") : [];
  db.prepare("INSERT INTO cmp_contracts (id,workspace_id,facility_id,client_id,title,scope,covers,starts_on,ends_on,annual_value,status,proposal_id,notes,created_by,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?, 'active', ?,?,?,?,?)")
    .run(id, ws, fac.id, clientId, String(b.title || "Service contract").slice(0, 160), String(b.scope || ""), JSON.stringify(covers), String(b.starts_on || "") || null, String(b.ends_on || "") || null, Number(b.annual_value || 0), String(b.proposal_id || "") || null, String(b.notes || ""), userId, now(), now());
  logChange(ws, fac.id, "contract", id, String(b.title || "Service contract"), "create", `Contract added under ${(db.prepare("SELECT name FROM cmp_clients WHERE id=?").get(clientId) as any)?.name || "client"}${b.starts_on ? ` · ${b.starts_on}` : ""}${b.ends_on ? ` → ${b.ends_on}` : ""}`, userId);
  return contractView(db.prepare("SELECT * FROM cmp_contracts WHERE id=?").get(id), new Date().toISOString().slice(0, 10));
}
export function updateContract(ws: string, userId: string, id: string, b: any): any {
  const r = db.prepare("SELECT * FROM cmp_contracts WHERE id=? AND workspace_id=?").get(id, ws) as any;
  if (!r) return null;
  const diffs: string[] = [];
  const F: [string, string][] = [["title", "title"], ["scope", "scope"], ["starts_on", "start"], ["ends_on", "end"], ["annual_value", "annual value"], ["notes", "notes"]];
  const vals: any = { ...r };
  for (const [k, lbl] of F) if (b[k] !== undefined && String(b[k] ?? "") !== String(r[k] ?? "")) { diffs.push(lbl); vals[k] = k === "annual_value" ? Number(b[k] || 0) : (String(b[k]) || null); }
  if (Array.isArray(b.covers)) { const c = b.covers.filter((k: string) => COMP_TYPES[k] || k === "facility"); if (JSON.stringify(c) !== (r.covers || "[]")) { diffs.push("coverage"); vals.covers = JSON.stringify(c); } else vals.covers = r.covers; } else vals.covers = r.covers;
  db.prepare("UPDATE cmp_contracts SET title=?, scope=?, covers=?, starts_on=?, ends_on=?, annual_value=?, notes=?, updated_at=? WHERE id=?").run(vals.title, vals.scope, vals.covers, vals.starts_on, vals.ends_on, vals.annual_value, vals.notes, now(), id);
  if (diffs.length) logChange(ws, r.facility_id, "contract", id, r.title, "update", `Updated: ${diffs.join(", ")}`, userId);
  return contractView(db.prepare("SELECT * FROM cmp_contracts WHERE id=?").get(id), new Date().toISOString().slice(0, 10));
}
export function endContract(ws: string, userId: string, id: string): any {
  const r = db.prepare("SELECT * FROM cmp_contracts WHERE id=? AND workspace_id=?").get(id, ws) as any;
  if (!r) return null;
  db.prepare("UPDATE cmp_contracts SET status='ended', updated_at=? WHERE id=?").run(now(), id);
  logChange(ws, r.facility_id, "contract", id, r.title, "end", "Contract ended", userId);
  return contractView(db.prepare("SELECT * FROM cmp_contracts WHERE id=?").get(id), new Date().toISOString().slice(0, 10));
}
export function changesForFacility(ws: string, facId: string, limit = 40): any[] {
  return (db.prepare("SELECT * FROM cmp_changes WHERE workspace_id=? AND facility_id=? ORDER BY created_at DESC LIMIT ?").all(ws, facId, limit) as any[]).map(c => ({ ...c, actor_name: c.actor_id ? ((db.prepare("SELECT name FROM users WHERE id=?").get(c.actor_id) as any)?.name || "") : "" }));
}
export function recentChanges(ws: string, limit = 12): any[] {
  return (db.prepare("SELECT ch.*, f.name AS facility_name FROM cmp_changes ch LEFT JOIN cmp_facilities f ON f.id=ch.facility_id WHERE ch.workspace_id=? ORDER BY ch.created_at DESC LIMIT ?").all(ws, limit) as any[]).map(c => ({ ...c, actor_name: c.actor_id ? ((db.prepare("SELECT name FROM users WHERE id=?").get(c.actor_id) as any)?.name || "") : "" }));
}

// ============ v166: contract alerts, coverage gaps, change notifications ============
export function processContractAlerts(): { fired: number } {
  let fired = 0;
  const todayIso = new Date().toISOString().slice(0, 10);
  const wss = db.prepare("SELECT DISTINCT workspace_id FROM cmp_contracts").all() as any[];
  for (const w of wss) {
    const rows = db.prepare("SELECT * FROM cmp_contracts WHERE workspace_id=? AND status!='ended' AND ends_on IS NOT NULL").all(w.workspace_id) as any[];
    for (const r of rows) {
      const v = contractView(r, todayIso);
      if (v.days_left == null) continue;
      const fac = db.prepare("SELECT name FROM cmp_facilities WHERE id=?").get(r.facility_id) as any;
      const cli = db.prepare("SELECT name FROM cmp_clients WHERE id=?").get(r.client_id) as any;
      const bucket = v.days_left < 0 ? "contract_expired" : v.days_left <= 7 ? "contract_7" : v.days_left <= 30 ? "contract_30" : v.days_left <= 60 ? "contract_60" : v.days_left <= 90 ? "contract_90" : v.days_left <= 180 ? "contract_180" : "";
      if (!bucket) continue;
      const seen = db.prepare("SELECT id FROM cmp_alerts WHERE obligation_id=? AND kind=?").get(r.id, bucket);
      if (seen) continue;
      db.prepare("INSERT INTO cmp_alerts (id,workspace_id,obligation_id,kind,sent_at) VALUES (?,?,?,?,?)").run(uid("cal"), w.workspace_id, r.id, bucket, now());
      notifyOwners(w.workspace_id, "compliance_contract", v.days_left < 0 ? `Contract expired — ${r.title}` : `Contract expiring — ${r.title}`, `${cli?.name || ""} · ${fac?.name || ""}: ${v.days_left < 0 ? `ended ${r.ends_on}` : `${v.days_left} days left (ends ${r.ends_on})`}. Coverage from this contract stops with it — renew or replace it to keep the facility covered.`);
      fired++;
    }
  }
  return { fired };
}
export function coverageGaps(ws: string): any {
  const facs = db.prepare("SELECT * FROM cmp_facilities WHERE workspace_id=? AND deleted_at IS NULL ORDER BY name").all(ws) as any[];
  const out: any[] = [];
  let totalUncovered = 0, facilitiesExposed = 0;
  for (const f of facs) {
    const coverage = activeCoverage(ws, f.id);
    const comps = db.prepare("SELECT c.comp_type, COUNT(*) n FROM cmp_components c JOIN cmp_tanks t ON t.id=c.tank_id WHERE t.facility_id=? AND c.deleted_at IS NULL AND t.deleted_at IS NULL GROUP BY c.comp_type").all(f.id) as any[];
    const uncovered = comps.filter(c => !coverage.has(c.comp_type)).map(c => ({ comp_type: c.comp_type, count: c.n }));
    const total = comps.reduce((a, c) => a + c.n, 0);
    const coveredCount = comps.filter(c => coverage.has(c.comp_type)).reduce((a, c) => a + c.n, 0);
    const facObs = (db.prepare("SELECT COUNT(*) n FROM cmp_obligations WHERE facility_id=?").get(f.id) as any).n;
    const facCovered = coverage.has("facility");
    if (uncovered.length || (facObs > 0 && !facCovered)) facilitiesExposed++;
    totalUncovered += uncovered.reduce((a, c) => a + c.count, 0);
    out.push({ facility_id: f.id, facility_name: f.name, client_name: (db.prepare("SELECT name FROM cmp_clients WHERE id=?").get(f.client_id) as any)?.name || "", total_components: total, covered_components: coveredCount, uncovered, facility_filings: facObs, facility_covered: facCovered, has_contract: contractsForFacility(ws, f.id).some(c => c.derived_status === "active" || c.derived_status === "expiring") });
  }
  out.sort((a, b) => (b.uncovered.reduce((x: number, c: any) => x + c.count, 0)) - (a.uncovered.reduce((x: number, c: any) => x + c.count, 0)));
  return { facilities: out, totals: { uncovered_components: totalUncovered, facilities_exposed: facilitiesExposed, facilities: facs.length } };
}

// ============ v168: soft delete + restore (recycle bin) ============
try { db.exec("ALTER TABLE cmp_tanks ADD COLUMN deleted_at TEXT"); } catch { /* exists */ }
try { db.exec("ALTER TABLE cmp_components ADD COLUMN deleted_at TEXT"); } catch { /* exists */ }
try { db.exec("ALTER TABLE cmp_facilities ADD COLUMN deleted_at TEXT"); } catch { /* exists */ }
export function deletedItems(ws: string): any[] {
  const out: any[] = [];
  for (const f of db.prepare("SELECT * FROM cmp_facilities WHERE workspace_id=? AND deleted_at IS NOT NULL ORDER BY deleted_at DESC").all(ws) as any[]) out.push({ entity_type: "facility", id: f.id, label: f.name, facility_id: f.id, facility_name: f.name, deleted_at: f.deleted_at });
  for (const t of db.prepare("SELECT t.*, f.name facility_name FROM cmp_tanks t LEFT JOIN cmp_facilities f ON f.id=t.facility_id WHERE t.workspace_id=? AND t.deleted_at IS NOT NULL ORDER BY t.deleted_at DESC").all(ws) as any[]) out.push({ entity_type: "tank", id: t.id, label: t.label, facility_id: t.facility_id, facility_name: t.facility_name, deleted_at: t.deleted_at });
  for (const c of db.prepare("SELECT c.*, t.facility_id, f.name facility_name FROM cmp_components c LEFT JOIN cmp_tanks t ON t.id=c.tank_id LEFT JOIN cmp_facilities f ON f.id=t.facility_id WHERE c.workspace_id=? AND c.deleted_at IS NOT NULL ORDER BY c.deleted_at DESC").all(ws) as any[]) out.push({ entity_type: "component", id: c.id, label: c.label, facility_id: c.facility_id, facility_name: c.facility_name, deleted_at: c.deleted_at });
  return out;
}
export function restoreItem(ws: string, userId: string, entityType: string, id: string): any {
  const stamp = now();
  if (entityType === "facility") {
    const r = db.prepare("SELECT * FROM cmp_facilities WHERE id=? AND workspace_id=?").get(id, ws) as any; if (!r) return null;
    db.prepare("UPDATE cmp_facilities SET deleted_at=NULL WHERE id=?").run(id);
    db.prepare("UPDATE cmp_tanks SET deleted_at=NULL WHERE facility_id=? AND deleted_at=?").run(id, r.deleted_at);
    db.prepare("UPDATE cmp_components SET deleted_at=NULL WHERE workspace_id=? AND deleted_at=?").run(ws, r.deleted_at);
    logChange(ws, id, "facility", id, r.name, "restore", "Facility restored from Recently deleted, with its tanks and components", userId);
    return { ok: true };
  }
  if (entityType === "tank") {
    const r = db.prepare("SELECT * FROM cmp_tanks WHERE id=? AND workspace_id=?").get(id, ws) as any; if (!r) return null;
    db.prepare("UPDATE cmp_tanks SET deleted_at=NULL WHERE id=?").run(id);
    db.prepare("UPDATE cmp_components SET deleted_at=NULL WHERE tank_id=? AND deleted_at=?").run(id, r.deleted_at);
    logChange(ws, r.facility_id, "tank", id, r.label, "restore", "Tank restored from Recently deleted, with its components", userId);
    return { ok: true };
  }
  if (entityType === "component") {
    const r = db.prepare("SELECT * FROM cmp_components WHERE id=? AND workspace_id=?").get(id, ws) as any; if (!r) return null;
    const tk = db.prepare("SELECT facility_id FROM cmp_tanks WHERE id=?").get(r.tank_id) as any;
    db.prepare("UPDATE cmp_components SET deleted_at=NULL WHERE id=?").run(id);
    if (tk) logChange(ws, tk.facility_id, "component", id, r.label, "restore", "Component restored from Recently deleted", userId);
    return { ok: true };
  }
  return null;
}

// ============ v169: client hub ============
export function clientDetail(ws: string, clientId: string): any {
  const client = db.prepare("SELECT * FROM cmp_clients WHERE id=? AND workspace_id=?").get(clientId, ws) as any;
  if (!client) return null;
  const todayIso = new Date().toISOString().slice(0, 10);
  const facs = (db.prepare("SELECT * FROM cmp_facilities WHERE workspace_id=? AND client_id=? AND deleted_at IS NULL ORDER BY name").all(ws, clientId) as any[]).map(f => {
    const roll = facilityRollup(ws, f, todayIso);
    const rel = relatedForFacility(ws, f.id);
    return { ...roll, tanks: (db.prepare("SELECT COUNT(*) c FROM cmp_tanks WHERE facility_id=? AND deleted_at IS NULL").get(f.id) as any).c, money: rel?.money || { signed: 0, invoiced: 0, collected: 0, jobs: 0 } };
  });
  // Facilities this client held in the past (transferred away) still belong to its story.
  const pastIds = (db.prepare("SELECT DISTINCT facility_id FROM cmp_facility_clients WHERE workspace_id=? AND client_id=?").all(ws, clientId) as any[]).map(r => r.facility_id).filter(id => !facs.some(f => f.id === id));
  const past = pastIds.map(id => db.prepare("SELECT * FROM cmp_facilities WHERE id=?").get(id) as any).filter(Boolean).map(f => ({ id: f.id, name: f.name, current_client: (db.prepare("SELECT name FROM cmp_clients WHERE id=?").get(f.client_id) as any)?.name || "" }));
  const contracts: any[] = [];
  for (const f of facs) for (const c of contractsForFacility(ws, f.id)) contracts.push({ ...c, facility_name: f.name, facility_id: f.id });
  const money = facs.reduce((a: any, f: any) => ({ signed: a.signed + (f.money?.signed || 0), invoiced: a.invoiced + (f.money?.invoiced || 0), collected: a.collected + (f.money?.collected || 0), jobs: a.jobs + (f.money?.jobs || 0) }), { signed: 0, invoiced: 0, collected: 0, jobs: 0 });
  const facIds = facs.map(f => f.id);
  const changes = facIds.length ? (db.prepare(`SELECT * FROM cmp_changes WHERE workspace_id=? AND facility_id IN (${facIds.map(() => "?").join(",")}) ORDER BY created_at DESC LIMIT 20`).all(ws, ...facIds) as any[]) : [];
  return { client, facilities: facs, past_facilities: past, contracts, money, changes };
}

// ============ v170/v171: QR labels, contract reality, site layout ============
try { db.exec("ALTER TABLE cmp_facilities ADD COLUMN site_layout TEXT"); } catch { /* exists */ }
export function contractReality(ws: string, facId: string, r: any): { billed_in_term: number; service_records: number } {
  const covers: string[] = (() => { try { return JSON.parse(r.covers || "[]"); } catch { return []; } })();
  const from = r.starts_on || "0000-01-01";
  const to = r.ends_on || new Date().toISOString().slice(0, 10);
  let ev = 0;
  if (covers.includes("facility")) ev = (db.prepare("SELECT COUNT(*) n FROM cmp_events WHERE facility_id=? AND event_date>=? AND event_date<=?").get(facId, from, to) as any).n;
  else if (covers.length) { const ph = covers.map(() => "?").join(","); ev = (db.prepare(`SELECT COUNT(*) n FROM cmp_events e JOIN cmp_components c ON c.id=e.component_id WHERE e.facility_id=? AND e.event_date>=? AND e.event_date<=? AND c.comp_type IN (${ph})`).get(facId, from, to, ...covers) as any).n; }
  const hist = db.prepare("SELECT DISTINCT client_id FROM cmp_facility_clients WHERE facility_id=?").all(facId) as any[];
  const names = hist.map(h => (db.prepare("SELECT name FROM cmp_clients WHERE id=?").get(h.client_id) as any)?.name).filter(Boolean);
  let billed = 0;
  if (names.length) {
    const inNames = names.map(() => "LOWER(?)").join(",");
    const jobs = (db.prepare(`SELECT j.id FROM jobs j JOIN leads l ON l.id=j.lead_id LEFT JOIN contacts c ON c.id=l.contact_id WHERE j.workspace_id=? AND LOWER(c.name) IN (${inNames})`).all(ws, ...names) as any[]).map(j => j.id);
    if (jobs.length) { const ph = jobs.map(() => "?").join(","); billed = Number((db.prepare(`SELECT COALESCE(SUM(total),0) t FROM invoices WHERE workspace_id=? AND job_id IN (${ph}) AND status!='void' AND substr(issued_at,1,10)>=? AND substr(issued_at,1,10)<=?`).get(ws, ...jobs, from, to) as any)?.t || 0); }
  }
  return { billed_in_term: billed, service_records: ev };
}

// ============ v172: inspection report intake ============
import { parseInspectionReport, tankTestRecord, addressScore, normalizeTankNumber } from "./report-reader.ts";
db.exec(`CREATE TABLE IF NOT EXISTS cmp_report_reads (id TEXT PRIMARY KEY, workspace_id TEXT, source_label TEXT, attachment_id TEXT, report_type TEXT, test_kind TEXT, report_date TEXT, facility_id TEXT, match_how TEXT, parsed TEXT, proposal TEXT, status TEXT DEFAULT 'pending', created_by TEXT, created_at TEXT, applied_at TEXT)`);
db.exec(`CREATE TABLE IF NOT EXISTS cmp_tank_facts (id TEXT PRIMARY KEY, workspace_id TEXT, facility_id TEXT, tank_id TEXT, fact_key TEXT, value TEXT, source TEXT, source_ref TEXT, observed_on TEXT, created_by TEXT, created_at TEXT)`);
const TEST_TO_OBL: Record<string, [string, string]> = {
  tight: ["tank", "Tank tightness test"], line: ["piping", "Line tightness test"],
  sump: ["sump", "Sump testing"], spill: ["spill_bucket", "Spill bucket test"],
  overfill: ["overfill", "Overfill device inspection"], alld: ["alld", "ALLD line leak detector test"],
  sensor: ["sensor", "Interstitial sensor test"], functionality: ["atg", "ATG operability test"],
};
const CLS_TO_COMP: Record<string, string> = {
  tank: "tank", atg: "atg", "interstitial-sensor": "sensor", "sump-sensor": "sensor",
  overfill: "overfill", "spill-bucket": "spill_bucket", sump: "sump", "dispenser-sump": "dispenser",
  "line-leak-detector": "alld", cathodic: "cathodic", dispenser: "dispenser", piping: "piping",
};
export function matchFacilityForReport(ws: string, parsed: any): { facility_id: string | null; how: string } {
  const facs = db.prepare("SELECT * FROM cmp_facilities WHERE workspace_id=? AND deleted_at IS NULL").all(ws) as any[];
  if (parsed.pbsNumber) {
    const byPbs = facs.find(f => f.pbs_id && String(f.pbs_id).replace(/\D/g, "") === String(parsed.pbsNumber).replace(/\D/g, "") && String(parsed.pbsNumber).replace(/\D/g, "").length >= 4);
    if (byPbs) return { facility_id: byPbs.id, how: `PBS number ${parsed.pbsNumber} matches ${byPbs.name}.` };
  }
  if (parsed.address) {
    const scored = facs.filter(f => f.address).map(f => ({ f, ...addressScore(parsed.address, f.address + (f.city ? ", " + f.city : "")) })).filter(x => x.score >= 2).sort((a, b) => b.score - a.score);
    if (scored.length) return { facility_id: scored[0].f.id, how: `Address match (score ${scored[0].score}: ${scored[0].how}) → ${scored[0].f.name}.` };
  }
  if (parsed.siteName) {
    const sn = String(parsed.siteName).toLowerCase();
    const byName = facs.find(f => f.name.toLowerCase().includes(sn) || sn.includes(f.name.toLowerCase().split("—")[0].trim()));
    if (byName) return { facility_id: byName.id, how: `Site name "${parsed.siteName}" matches ${byName.name}.` };
  }
  return { facility_id: null, how: "No facility matched by PBS, address, or name — pick the facility before applying." };
}
function matchTankForReport(ws: string, facilityId: string, pt: any): { tank: any | null; how: string } {
  const tanks = db.prepare("SELECT * FROM cmp_tanks WHERE facility_id=? AND deleted_at IS NULL").all(facilityId) as any[];
  if (!tanks.length) return { tank: null, how: "Facility has no tanks on record yet." };
  if (pt.number) {
    const byNum = tanks.filter(t => { const n = normalizeTankNumber(t.label).number; return n === pt.number || pt.aliases.includes(n || ""); });
    if (byNum.length === 1) {
      const capOk = !pt.capacity || !byNum[0].capacity_gal || Number(byNum[0].capacity_gal) === pt.capacity;
      return { tank: byNum[0], how: capOk ? `Tank ${pt.number} matches ${byNum[0].label}${pt.capacity ? " and capacity agrees" : ""}.` : `Tank ${pt.number} matches ${byNum[0].label} by number, but capacities differ (${pt.capacity} vs ${byNum[0].capacity_gal}) — check before applying.` };
    }
    if (byNum.length > 1) return { tank: null, how: `${byNum.length} tanks carry number ${pt.number} — ambiguous, not joined.` };
  }
  if (pt.capacity && pt.product) {
    const fits = tanks.filter(t => Number(t.capacity_gal) === pt.capacity && String(t.product || "").toLowerCase().includes(String(pt.product).toLowerCase().split(" ").pop() || ""));
    if (fits.length === 1) return { tank: fits[0], how: `Exactly one tank fits size + product (${fits[0].label}).` };
  }
  if (tanks.length === 1) return { tank: tanks[0], how: `Only tank at the facility (${tanks[0].label}).` };
  return { tank: null, how: "No tank matched by number, size, or product." };
}
export function readInspectionReport(ws: string, userId: string, input: { text: string; source_label?: string; attachment_id?: string; facility_id?: string }): any {
  const parsed = parseInspectionReport(input.text || "");
  const date = parsed.date || new Date().toISOString().slice(0, 10);
  let facilityId = input.facility_id || null;
  let matchHow = facilityId ? "Facility chosen by you." : "";
  if (!facilityId) { const m = matchFacilityForReport(ws, parsed); facilityId = m.facility_id; matchHow = m.how; }
  const items: any[] = [];
  let n = 0;
  const tankMatches: Record<string, any> = {};
  for (const pt of parsed.tanks) {
    const key = pt.number || "unnumbered";
    const m = facilityId ? matchTankForReport(ws, facilityId, pt) : { tank: null, how: "Facility not matched yet." };
    tankMatches[key] = { parsed: pt, tank_id: m.tank?.id || null, tank_label: m.tank?.label || null, how: m.how };
    const rec = tankTestRecord(parsed, pt);
    if (rec && TEST_TO_OBL[rec.test]) {
      const [compType, oblName] = TEST_TO_OBL[rec.test];
      items.push({ id: "i" + (++n), kind: "test_event", tank_key: key, tank_id: m.tank?.id || null, comp_type: compType, obligation_name: oblName, result: rec.result.toLowerCase(), date, label: `${oblName} — ${rec.result}`, detail: `${pt.number ? "Tank " + pt.number : "Tank"} · ${parsed.type || "inspection"} · ${date}. ${rec.how}`, proof: m.how });
    } else if (rec) {
      items.push({ id: "i" + (++n), kind: "note", tank_key: key, tank_id: m.tank?.id || null, date, label: `${parsed.type || "Inspection"} — ${rec.result}`, detail: `${pt.number ? "Tank " + pt.number : "Tank"} · ${date}. ${rec.how}`, proof: m.how });
    }
    // Diagram facts the report states about this tank.
    const facts: [string, string][] = [];
    if (pt.type) facts.push(["tank_type", pt.type]);
    if (pt.capacity) facts.push(["capacity", String(pt.capacity)]);
    if (pt.product) facts.push(["product", pt.product]);
    if (pt.construction) facts.push(["construction", pt.construction]);
    if (/double/i.test(pt.construction || "")) facts.push(["walls", "double"]);
    else if (/single/i.test(pt.construction || "")) facts.push(["walls", "single"]);
    if (pt.status) facts.push(["status", pt.status]);
    for (const part of pt.parts) facts.push(["part", part]);
    for (const [k, v] of facts) items.push({ id: "i" + (++n), kind: "fact", tank_key: key, tank_id: m.tank?.id || null, fact_key: k, fact_value: v, date, label: `Fact: ${k.replace(/_/g, " ")} = ${v}`, detail: `${pt.number ? "Tank " + pt.number : "Tank"} per report ${parsed.number || ""} (${date})`, proof: m.how });
    if (!m.tank && facilityId) items.push({ id: "i" + (++n), kind: "new_tank", tank_key: key, date, label: `Add tank${pt.number ? " " + pt.number : ""} to the facility`, detail: `${pt.type || "UST"} · ${pt.capacity ? pt.capacity.toLocaleString() + " gal" : "capacity unknown"} · ${pt.product || "product unknown"} — not on record yet.`, parsed_tank: pt, proof: m.how });
  }
  for (const f of parsed.findings) {
    const key = f.tankNumber || (parsed.tanks.length === 1 ? parsed.tanks[0].number || "unnumbered" : "unnumbered");
    const tm = tankMatches[key] || {};
    items.push({ id: "i" + (++n), kind: "finding", tank_key: key, tank_id: tm.tank_id || null, comp_type: CLS_TO_COMP[f.cls] || null, severity: f.severity, date, label: `Finding (${f.severity}): ${f.text.slice(0, 110)}`, detail: f.text, proof: tm.how || "" });
  }
  const id = uid("crr");
  const proposal = { facility_id: facilityId, match_how: matchHow, tank_matches: tankMatches, items };
  db.prepare("INSERT INTO cmp_report_reads (id,workspace_id,source_label,attachment_id,report_type,test_kind,report_date,facility_id,match_how,parsed,proposal,status,created_by,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,'pending',?,?)")
    .run(id, ws, input.source_label || "Pasted report", input.attachment_id || null, parsed.type || "", parsed.test, date, facilityId, matchHow, JSON.stringify(parsed), JSON.stringify(proposal), userId, now());
  return { id, parsed, ...proposal };
}
export function listReportReads(ws: string): any[] {
  return (db.prepare("SELECT id, source_label, report_type, test_kind, report_date, facility_id, match_how, status, created_at FROM cmp_report_reads WHERE workspace_id=? ORDER BY created_at DESC LIMIT 30").all(ws) as any[])
    .map(r => ({ ...r, facility_name: r.facility_id ? (db.prepare("SELECT name FROM cmp_facilities WHERE id=?").get(r.facility_id) as any)?.name || "" : "" }));
}
export function applyReportRead(ws: string, userId: string, readId: string, acceptIds: string[], facilityIdOverride?: string): any {
  const row = db.prepare("SELECT * FROM cmp_report_reads WHERE id=? AND workspace_id=?").get(readId, ws) as any;
  if (!row) return null;
  if (row.status === "applied") return { error: "already_applied" };
  const proposal = JSON.parse(row.proposal || "{}");
  const facilityId = facilityIdOverride || proposal.facility_id;
  if (!facilityId) return { error: "no_facility", message: "Pick the facility this report belongs to first." };
  const parsed = JSON.parse(row.parsed || "{}");
  const accept = new Set(acceptIds || []);
  const createdTanks: Record<string, string> = {};
  let applied = 0; const skipped: string[] = [];
  // New tanks first so their facts/events have somewhere to land.
  for (const item of proposal.items || []) {
    if (!accept.has(item.id) || item.kind !== "new_tank") continue;
    const pt = item.parsed_tank || {};
    const t = createTank(ws, facilityId, { label: `Tank ${pt.number || "?"}${pt.product ? " — " + pt.product : ""}`, tank_type: pt.type || "UST", capacity_gal: pt.capacity || 0, product: pt.product || "", standard_set: true });
    createdTanks[item.tank_key] = t.id; applied++;
  }
  const resolveTank = (item: any) => item.tank_id || createdTanks[item.tank_key] || null;
  for (const item of proposal.items || []) {
    if (!accept.has(item.id) || item.kind === "new_tank") continue;
    const tankId = resolveTank(item);
    if (item.kind === "test_event") {
      if (!tankId) { skipped.push(item.label + " (no tank matched)"); continue; }
      const comp = db.prepare("SELECT * FROM cmp_components WHERE tank_id=? AND comp_type=? AND deleted_at IS NULL ORDER BY label LIMIT 1").get(tankId, item.comp_type) as any;
      const ob = comp ? db.prepare("SELECT * FROM cmp_obligations WHERE component_id=? AND name=?").get(comp.id, item.obligation_name) as any : null;
      recordCmpEvent(ws, { facility_id: facilityId, tank_id: tankId, component_id: comp?.id || null, obligation_id: ob?.id || null, event_type: "test", event_date: item.date, result: item.result, description: `${item.label} — from inspection report${parsed.number ? " #" + parsed.number : ""} (${parsed.type || "inspection"}, ${item.date}). ${item.detail}` }, userId);
      applied++;
    } else if (item.kind === "finding") {
      const comp = tankId && item.comp_type ? db.prepare("SELECT * FROM cmp_components WHERE tank_id=? AND comp_type=? AND deleted_at IS NULL ORDER BY label LIMIT 1").get(tankId, item.comp_type) as any : null;
      recordCmpEvent(ws, { facility_id: facilityId, tank_id: tankId, component_id: comp?.id || null, event_type: "inspection", event_date: item.date, result: item.severity === "High" ? "fail" : "", description: `Finding (${item.severity}) from inspection report${parsed.number ? " #" + parsed.number : ""}: ${item.detail}` }, userId);
      applied++;
    } else if (item.kind === "fact") {
      if (!tankId) { skipped.push(item.label + " (no tank matched)"); continue; }
      db.prepare("INSERT INTO cmp_tank_facts (id,workspace_id,facility_id,tank_id,fact_key,value,source,source_ref,observed_on,created_by,created_at) VALUES (?,?,?,?,?,?,'report',?,?,?,?)")
        .run(uid("ctf"), ws, facilityId, tankId, item.fact_key, item.fact_value, `Report ${parsed.number || row.source_label}`, item.date, userId, now());
      applied++;
    } else if (item.kind === "note") {
      recordCmpEvent(ws, { facility_id: facilityId, tank_id: tankId, event_type: "inspection", event_date: item.date, result: "", description: `${item.label} — from inspection report${parsed.number ? " #" + parsed.number : ""}. ${item.detail}` }, userId);
      applied++;
    }
  }
  db.prepare("UPDATE cmp_report_reads SET status='applied', facility_id=?, applied_at=? WHERE id=?").run(facilityId, now(), readId);
  logChange(ws, facilityId, "facility", facilityId, (db.prepare("SELECT name FROM cmp_facilities WHERE id=?").get(facilityId) as any)?.name || "", "update", `Inspection report read and applied: ${applied} item(s) recorded${skipped.length ? `, ${skipped.length} skipped` : ""}`, userId);
  return { ok: true, applied, skipped };
}

// ============ v173: diagram intelligence wiring ============
import { classifySystem } from "./diagram-intel.ts";
export function resolveTankFacts(ws: string, tankId: string): any[] {
  let rows: any[] = [];
  try { rows = db.prepare("SELECT * FROM cmp_tank_facts WHERE workspace_id=? AND tank_id=? ORDER BY observed_on DESC, created_at DESC").all(ws, tankId) as any[]; } catch { return []; }
  const byKey = new Map<string, any[]>();
  for (const r of rows) { if (!byKey.has(r.fact_key)) byKey.set(r.fact_key, []); byKey.get(r.fact_key)!.push(r); }
  const out: any[] = [];
  for (const [key, list] of byKey) {
    if (key === "part") continue; // parts are a set, not a single value
    const manual = list.find(r => r.source === "manual");
    const reportRows = list.filter(r => r.source !== "manual");
    const values = [...new Set(reportRows.map(r => String(r.value).toLowerCase()))];
    const winner = manual || reportRows[0];
    out.push({
      fact_key: key, value: winner?.value ?? null, source: winner?.source || null,
      source_ref: winner?.source_ref || null, observed_on: winner?.observed_on || null,
      fact_id: winner?.id || null, manual: !!manual,
      disagreement: values.length > 1 ? reportRows.map(r => ({ value: r.value, source_ref: r.source_ref, observed_on: r.observed_on })) : [],
      history: list.map(r => ({ id: r.id, value: r.value, source: r.source, source_ref: r.source_ref, observed_on: r.observed_on })),
    });
  }
  const parts = [...new Set(rows.filter(r => r.fact_key === "part").map(r => r.value))];
  if (parts.length) out.push({ fact_key: "part", value: parts.join(", "), source: "report", manual: false, disagreement: [], history: [] });
  return out;
}
export function tankIntel(ws: string, tank: any, components: any[]): any {
  const resolved = resolveTankFacts(ws, tank.id);
  const factMap: Record<string, string> = {};
  for (const f of resolved) if (f.value != null) factMap[f.fact_key] = String(f.value);
  const decision = classifySystem(tank, components, factMap);
  return { ...decision, resolved_facts: resolved, sump_count: factMap.sump_count ? Number(factMap.sump_count) : null, closed: /closed|out of service|removed/i.test(String(factMap.status || tank.status || "")) };
}
export function setTankFact(ws: string, userId: string, tankId: string, factKey: string, value: string): any {
  const tank = db.prepare("SELECT * FROM cmp_tanks WHERE id=? AND workspace_id=?").get(tankId, ws) as any;
  if (!tank) return null;
  const allowed = ["tank_type", "walls", "capacity", "product", "use", "pump_type", "piping", "piping_walls", "overfill_device", "system", "sump_count", "location", "status", "construction"];
  if (!allowed.includes(factKey)) return { error: "bad_fact" };
  const id = uid("ctf");
  db.prepare("INSERT INTO cmp_tank_facts (id,workspace_id,facility_id,tank_id,fact_key,value,source,source_ref,observed_on,created_by,created_at) VALUES (?,?,?,?,?,?,'manual','Manual override',?,?,?)")
    .run(id, ws, tank.facility_id, tankId, factKey, String(value).slice(0, 120), new Date().toISOString().slice(0, 10), userId, now());
  logChange(ws, tank.facility_id, "tank", tankId, tank.label, "update", `Diagram fact override: ${factKey.replace(/_/g, " ")} = ${value} (manual beats report reads)`, userId);
  return { ok: true, id };
}
export function revertTankFact(ws: string, userId: string, factId: string): any {
  const row = db.prepare("SELECT * FROM cmp_tank_facts WHERE id=? AND workspace_id=? AND source='manual'").get(factId, ws) as any;
  if (!row) return null;
  db.prepare("DELETE FROM cmp_tank_facts WHERE id=?").run(factId);
  const tank = db.prepare("SELECT label FROM cmp_tanks WHERE id=?").get(row.tank_id) as any;
  logChange(ws, row.facility_id, "tank", row.tank_id, tank?.label || "", "update", `Diagram fact override reverted: ${row.fact_key.replace(/_/g, " ")} back to report value`, userId);
  return { ok: true };
}

// ============ v174: scope/priority, renewals runway, data-to-fix ============
try { db.exec("ALTER TABLE cmp_obligations ADD COLUMN scope TEXT DEFAULT 'ours'"); } catch { /* exists */ }
try { db.exec("ALTER TABLE cmp_obligations ADD COLUMN priority TEXT"); } catch { /* exists */ }
db.exec(`CREATE TABLE IF NOT EXISTS cmp_data_issues (id TEXT PRIMARY KEY, workspace_id TEXT, code TEXT, severity TEXT, facility_id TEXT, tank_id TEXT, component_id TEXT, obligation_id TEXT, title TEXT, detail TEXT, suggested_fix TEXT, status TEXT DEFAULT 'open', found_at TEXT, resolved_at TEXT, resolved_by TEXT)`);
export function derivedPriority(status: string): string {
  return status === "failed" ? "P1" : status === "overdue" ? "P2" : status === "due_soon" ? "P3" : "P4";
}
export function setObligationScope(ws: string, userId: string, obligationId: string, scope?: string, priority?: string): any {
  const ob = db.prepare("SELECT * FROM cmp_obligations WHERE id=? AND workspace_id=?").get(obligationId, ws) as any;
  if (!ob) return null;
  if (scope && !["ours", "follow_up", "not_ours"].includes(scope)) return { error: "bad_scope" };
  if (priority && !["P1", "P2", "P3", "P4"].includes(priority)) return { error: "bad_priority" };
  db.prepare("UPDATE cmp_obligations SET scope=COALESCE(?,scope), priority=COALESCE(?,priority) WHERE id=?").run(scope || null, priority || null, obligationId);
  const facId = ob.facility_id || (ob.component_id ? (db.prepare("SELECT t.facility_id fid FROM cmp_components c JOIN cmp_tanks t ON t.id=c.tank_id WHERE c.id=?").get(ob.component_id) as any)?.fid : null);
  logChangeUndoable(ws, facId, "obligation", obligationId, ob.name, `Scope/priority set: ${scope || ob.scope || "ours"}${priority ? " · " + priority : ""}`, { kind: "obligation_scope", obligation_id: obligationId, scope: ob.scope || "ours", priority: ob.priority || null }, userId);
  return { ok: true };
}
export function renewalsRunway(ws: string): any {
  const todayIso = new Date().toISOString().slice(0, 10);
  const items: any[] = [];
  const contracts = db.prepare("SELECT * FROM cmp_contracts WHERE workspace_id=? AND status!='ended' AND ends_on IS NOT NULL").all(ws) as any[];
  for (const r of contracts) {
    const v = contractView(r, todayIso);
    if (v.days_left == null || v.days_left > 365) continue;
    const fac = db.prepare("SELECT name FROM cmp_facilities WHERE id=?").get(r.facility_id) as any;
    const cli = db.prepare("SELECT name FROM cmp_clients WHERE id=?").get(r.client_id) as any;
    items.push({ kind: "contract", id: r.id, title: r.title, facility_id: r.facility_id, facility_name: fac?.name || "", client_name: cli?.name || "", ends_on: r.ends_on, days_left: v.days_left, annual_value: r.annual_value, bucket: v.days_left < 0 ? "lapsed" : v.days_left <= 30 ? "30" : v.days_left <= 60 ? "60" : v.days_left <= 90 ? "90" : v.days_left <= 180 ? "180" : "365", notice_by: addMonths(r.ends_on, -3) });
  }
  const filings = db.prepare("SELECT o.*, f.name fac_name, c.name client_name FROM cmp_obligations o JOIN cmp_facilities f ON f.id=o.facility_id JOIN cmp_clients c ON c.id=f.client_id WHERE o.workspace_id=? AND o.component_id IS NULL AND o.next_due IS NOT NULL AND f.deleted_at IS NULL").all(ws) as any[];
  for (const o of filings) {
    const days = Math.round((new Date(o.next_due).getTime() - new Date(todayIso).getTime()) / 86400000);
    if (days > 365) continue;
    items.push({ kind: "filing", id: o.id, title: o.name, facility_id: o.facility_id, facility_name: o.fac_name, client_name: o.client_name, ends_on: o.next_due, days_left: days, annual_value: null, bucket: days < 0 ? "lapsed" : days <= 30 ? "30" : days <= 60 ? "60" : days <= 90 ? "90" : days <= 180 ? "180" : "365", notice_by: addMonths(o.next_due, -3) });
  }
  items.sort((a, b) => a.days_left - b.days_left);
  const buckets: Record<string, number> = {};
  for (const i of items) buckets[i.bucket] = (buckets[i.bucket] || 0) + 1;
  return { items, buckets };
}
export function runDataChecks(ws: string): { found: number; open: number } {
  const todayIso = new Date().toISOString().slice(0, 10);
  const issues: any[] = [];
  const add = (code: string, severity: string, title: string, detail: string, fix: string, refs: any = {}) => issues.push({ code, severity, title, detail, suggested_fix: fix, ...refs });
  const facs = db.prepare("SELECT f.*, c.name client_name FROM cmp_facilities f JOIN cmp_clients c ON c.id=f.client_id WHERE f.workspace_id=? AND f.deleted_at IS NULL").all(ws) as any[];
  for (const f of facs) {
    if (!f.pbs_id) add("facility_no_pbs", "medium", `${f.name} has no PBS number`, "Reports can't be matched to this facility by PBS, and filings can't be tied to the registration.", "Add the PBS registration number from the certificate.", { facility_id: f.id });
    if (!f.address) add("facility_no_address", "medium", `${f.name} has no street address`, "Inspection reports match by address first — without one they need a manual pick every time.", "Add the street address as it appears on reports.", { facility_id: f.id });
    const tanks = db.prepare("SELECT * FROM cmp_tanks WHERE facility_id=? AND deleted_at IS NULL").all(f.id) as any[];
    const labels = new Map<string, number>();
    for (const t of tanks) labels.set(t.label.toLowerCase(), (labels.get(t.label.toLowerCase()) || 0) + 1);
    for (const t of tanks) {
      const refs = { facility_id: f.id, tank_id: t.id };
      if (!t.capacity_gal) add("tank_no_capacity", "medium", `${t.label} has no capacity`, "Capacity is how report tanks join to records when numbers are ambiguous.", "Set capacity from the PBS registration or a report.", refs);
      if (!t.product) add("tank_no_product", "low", `${t.label} has no product`, "Product drives system classification on the diagram.", "Set the stored product.", refs);
      if (!t.tank_type) add("tank_unknown_type", "high", `${t.label} type unknown (UST/AST)`, "Diagram layout and tightness rules depend on it.", "Confirm UST vs AST on site or from a report; set an override if reports disagree.", refs);
      if ((labels.get(t.label.toLowerCase()) || 0) > 1) add("duplicate_tank_label", "high", `Duplicate tank label "${t.label}" at ${f.name}`, "Two tanks share a label — report matching can join the wrong one.", "Rename one tank to its report number.", refs);
      const comps = db.prepare("SELECT * FROM cmp_components WHERE tank_id=? AND deleted_at IS NULL").all(t.id) as any[];
      for (const c of comps) {
        const crefs = { facility_id: f.id, tank_id: t.id, component_id: c.id };
        const obs = db.prepare("SELECT * FROM cmp_obligations WHERE component_id=?").all(c.id) as any[];
        if (!obs.length && (OBL_TEMPLATES[c.comp_type] || []).length) add("component_no_obligations", "high", `${c.label} has no obligations`, "A tracked component with no due dates is invisible to compliance.", "Re-add the component or check its type.", crefs);
        if (["atg", "alld"].includes(c.comp_type) && !c.serial) add("component_no_serial", "low", `${c.label} has no serial number`, "Serials prove which unit a test report belongs to.", "Record make/model + serial from the console.", crefs);
        for (const o of obs) {
          const status = obligationStatus(o, todayIso);
          const orefs = { ...crefs, obligation_id: o.id };
          if (!o.next_due && !o.waived) add("obligation_no_due_date", "medium", `${o.name} (${c.label}) has no due date`, "No record and no due date reads as compliant forever.", "Record the last test date or set the due date.", orefs);
          if (status === "failed") {
            const fix = db.prepare("SELECT id FROM cmp_links WHERE obligation_id=? AND stage NOT IN ('recorded','declined')").get(o.id);
            if (!fix) add("failed_no_fix", "high", `${o.name} failed with no fix in flight (${f.name})`, "A failed test with no corrective proposal is the highest-risk open item.", "Propose the fix from the facility record.", orefs);
          }
          if (status === "overdue" && (o.scope || "ours") === "ours") {
            const fix = db.prepare("SELECT id FROM cmp_links WHERE obligation_id=? AND stage NOT IN ('recorded','declined')").get(o.id);
            if (!fix) add("overdue_no_proposal", "medium", `${o.name} overdue with no proposal (${f.name})`, "Overdue work with nothing quoted tends to stay overdue.", "Add it to a proposal or mark scope follow-up/not-ours.", orefs);
          }
        }
      }
    }
    const contracts = db.prepare("SELECT * FROM cmp_contracts WHERE facility_id=? AND status!='ended'").all(f.id) as any[];
    for (const r of contracts) {
      if (!r.ends_on) add("contract_no_end_date", "medium", `Contract "${r.title}" has no end date`, "No end date means no expiry alert and no renewal runway.", "Set the term end from the signed agreement.", { facility_id: f.id });
      else if (r.ends_on < todayIso) add("contract_expired_still_active", "high", `Contract "${r.title}" ended ${r.ends_on} but is still active`, "Coverage shows as active when it has lapsed.", "Renew it or end it so coverage reads true.", { facility_id: f.id });
    }
  }
  const gaps = coverageGaps(ws);
  if (gaps.totals.uncovered_components > 0) add("uncovered_components", "medium", `${gaps.totals.uncovered_components} components have no contract behind them`, `Across ${gaps.totals.facilities_exposed} facilities — the upsell list.`, "Open the coverage-gaps widget and quote coverage.", {});
  const future = db.prepare("SELECT COUNT(*) c FROM cmp_events WHERE workspace_id=? AND event_date > ?").get(ws, todayIso) as any;
  if (future.c > 0) add("event_future_dated", "medium", `${future.c} compliance event(s) dated in the future`, "Future-dated tests push due dates out wrongly.", "Correct the event dates.", {});
  const staleReads = db.prepare("SELECT COUNT(*) c FROM cmp_report_reads WHERE workspace_id=? AND status='pending' AND created_at < datetime('now','-7 days')").get(ws) as any;
  if (staleReads.c > 0) add("report_read_stale", "low", `${staleReads.c} inspection report read(s) waiting over a week`, "Read but never applied — the record is missing those results.", "Apply or discard them in Extract & scan.", {});
  // Replace open issues with the fresh set; keep resolved history.
  db.prepare("DELETE FROM cmp_data_issues WHERE workspace_id=? AND status='open'").run(ws);
  for (const i of issues) db.prepare("INSERT INTO cmp_data_issues (id,workspace_id,code,severity,facility_id,tank_id,component_id,obligation_id,title,detail,suggested_fix,status,found_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,'open',?)")
    .run(uid("cdi"), ws, i.code, i.severity, i.facility_id || null, i.tank_id || null, i.component_id || null, i.obligation_id || null, i.title, i.detail, i.suggested_fix, now());
  return { found: issues.length, open: issues.length };
}
export function listDataIssues(ws: string): any[] {
  return db.prepare("SELECT * FROM cmp_data_issues WHERE workspace_id=? AND status='open' ORDER BY CASE severity WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END, found_at DESC").all(ws) as any[];
}
export function resolveDataIssue(ws: string, userId: string, id: string, status: string): any {
  const row = db.prepare("SELECT * FROM cmp_data_issues WHERE id=? AND workspace_id=?").get(id, ws) as any;
  if (!row) return null;
  db.prepare("UPDATE cmp_data_issues SET status=?, resolved_at=?, resolved_by=? WHERE id=?").run(status === "dismissed" ? "dismissed" : "fixed", now(), userId, id);
  return { ok: true };
}

// ============ v175: document readers integration ============
import { parseInvoiceDoc, parsePaymentSlip, classifyPayment, parseWorkOrderDoc, detectDocKind } from "./doc-readers.ts";
db.exec(`CREATE TABLE IF NOT EXISTS cmp_doc_reads (id TEXT PRIMARY KEY, workspace_id TEXT, source_label TEXT, attachment_id TEXT, doc_kind TEXT, parsed TEXT, proposal TEXT, status TEXT DEFAULT 'pending', created_by TEXT, created_at TEXT, applied_at TEXT)`);
export function readDocument(ws: string, userId: string, input: { text: string; source_label?: string; attachment_id?: string; kind?: string }): any {
  const text = input.text || "";
  const kind = input.kind && input.kind !== "auto" ? input.kind : detectDocKind(text, input.source_label || "");
  const wsRow = db.prepare("SELECT name FROM workspaces WHERE id=?").get(ws) as any;
  const items: any[] = []; let n = 0; let parsed: any = {};
  if (kind === "invoice") {
    parsed = parseInvoiceDoc(text, input.source_label || "", [wsRow?.name || ""]);
    const inv = parsed.number ? db.prepare("SELECT * FROM invoices WHERE workspace_id=? AND (number=? OR number LIKE ?) ORDER BY created_at DESC LIMIT 1").get(ws, parsed.number, "%" + parsed.number) as any : null;
    if (inv) {
      const match = parsed.total !== null && Math.abs(parsed.total - (inv.total || 0)) < 0.01;
      items.push({ id: "i" + (++n), kind: "invoice_verify", invoice_id: inv.id, label: `Invoice ${inv.number} — document ${match ? "matches" : "differs from"} the record`, detail: `Document total ${parsed.total !== null ? "$" + parsed.total.toFixed(2) : "unread"} vs recorded $${(inv.total || 0).toFixed(2)} · kind: ${parsed.kind} · ${parsed.evidence.join("; ")}`, match });
    } else items.push({ id: "i" + (++n), kind: "invoice_unmatched", label: `Invoice ${parsed.number || "(no number)"} — no matching record`, detail: `Kind: ${parsed.kind} · total ${parsed.total !== null ? "$" + parsed.total.toFixed(2) : "unread"}${parsed.project ? " · project " + parsed.project : ""}. ${parsed.evidence.join("; ")}. Nothing to write — check whether this invoice should exist in Workpile.` });
  } else if (kind === "payment") {
    const known = (db.prepare("SELECT number, COALESCE(issued_at, created_at) date FROM invoices WHERE workspace_id=?").all(ws) as any[]).map(i => ({ number: String(i.number || ""), date: String(i.date || "").slice(0, 10) }));
    parsed = parsePaymentSlip(text, input.source_label || "", known);
    // Oldest invoice first when one check covers several.
    const matched = parsed.invoiceNumbers.map((num: string) => db.prepare("SELECT * FROM invoices WHERE workspace_id=? AND (number=? OR number LIKE ?) ORDER BY issued_at, created_at LIMIT 1").get(ws, num, "%" + num) as any).filter(Boolean)
      .sort((a: any, b: any) => String(a.issued_at || a.created_at).localeCompare(String(b.issued_at || b.created_at)));
    let checkLeft = parsed.checkTotal;
    for (const inv of matched) {
      const balance = Math.round(((inv.total || 0) - (inv.paid_amount || 0)) * 100) / 100;
      const numKey = String(inv.number).replace(/\D/g, "");
      const c = classifyPayment(parsed, numKey, inv.total || 0, balance);
      let counted = c.counted;
      if (checkLeft !== null && counted > checkLeft) counted = Math.max(0, checkLeft);
      if (checkLeft !== null) checkLeft = Math.round((checkLeft - counted) * 100) / 100;
      items.push({ id: "i" + (++n), kind: "payment", invoice_id: inv.id, invoice_number: inv.number, amount: counted, code: c.code, label: `Invoice ${inv.number} — ${counted > 0 ? "count $" + counted.toFixed(2) : "do not count"} (code ${c.code})`, detail: `${c.reason} Balance before: $${balance.toFixed(2)} of $${(inv.total || 0).toFixed(2)}.${parsed.checkNumber ? " Check #" + parsed.checkNumber + "." : ""}${parsed.bounced ? " BOUNCED." : ""}` });
    }
    if (!matched.length) items.push({ id: "i" + (++n), kind: "payment_unmatched", label: "Payment slip — no invoice matched", detail: `Invoices named: ${parsed.invoiceNumbers.join(", ") || "none readable"} · check total ${parsed.checkTotal !== null ? "$" + parsed.checkTotal.toFixed(2) : "unread"}${parsed.bounced ? " · BOUNCED" : ""}. Nothing applied.` });
  } else if (kind === "work_order") {
    parsed = parseWorkOrderDoc(text);
    const job = parsed.project ? db.prepare("SELECT * FROM jobs WHERE workspace_id=? AND project_no=?").get(ws, parsed.project) as any : null;
    items.push({ id: "i" + (++n), kind: "wo_note", job_id: job?.id || null, label: `Work order${parsed.woNumber ? " " + parsed.woNumber : ""}${parsed.project ? " · " + parsed.project : ""} (${parsed.kind})`, detail: parsed.kind === "timesheet" ? "Timesheet — places nothing; kept as evidence only." : job ? `Ties to project ${parsed.project}. Applying records it on the project timeline.` : "No project matched — check the project number.", summary: parsed.summary, date: parsed.date });
  } else {
    parsed = { note: "Could not tell what this document is." };
    items.push({ id: "i" + (++n), kind: "unknown", label: "Unrecognized document", detail: "No invoice, payment, or work-order markers found. Try the inspection report reader or the workspace scan." });
  }
  const id = uid("cdr");
  const proposal = { kind, items };
  db.prepare("INSERT INTO cmp_doc_reads (id,workspace_id,source_label,attachment_id,doc_kind,parsed,proposal,status,created_by,created_at) VALUES (?,?,?,?,?,?,?,'pending',?,?)")
    .run(id, ws, input.source_label || "Pasted document", input.attachment_id || null, kind, JSON.stringify(parsed), JSON.stringify(proposal), userId, now());
  return { id, kind, parsed, items };
}
export function applyDocumentRead(ws: string, userId: string, readId: string, acceptIds: string[]): any {
  const row = db.prepare("SELECT * FROM cmp_doc_reads WHERE id=? AND workspace_id=?").get(readId, ws) as any;
  if (!row) return null;
  if (row.status === "applied") return { error: "already_applied" };
  const proposal = JSON.parse(row.proposal || "{}");
  const parsed = JSON.parse(row.parsed || "{}");
  const accept = new Set(acceptIds || []);
  let applied = 0; const skipped: string[] = [];
  for (const item of proposal.items || []) {
    if (!accept.has(item.id)) continue;
    if (item.kind === "payment" && item.amount > 0) {
      // One check counted once: same check reference already recorded → skip.
      if (parsed.checkNumber) {
        const dup = db.prepare("SELECT id FROM payments WHERE workspace_id=? AND reference=? AND status='paid'").get(ws, "Check #" + parsed.checkNumber);
        if (dup) { skipped.push(item.label + " (check already recorded)"); continue; }
      }
      const inv = db.prepare("SELECT * FROM invoices WHERE id=? AND workspace_id=?").get(item.invoice_id, ws) as any;
      if (!inv) { skipped.push(item.label + " (invoice gone)"); continue; }
      const balance = Math.round(((inv.total || 0) - (inv.paid_amount || 0)) * 100) / 100;
      const amount = Math.min(item.amount, balance);
      if (amount <= 0.001) { skipped.push(item.label + " (already paid in full)"); continue; }
      const pid = uid("pay");
      db.prepare("INSERT INTO payments (id,workspace_id,proposal_id,invoice_id,job_id,kind,amount,mode,method,reference,status,created_at,paid_at) VALUES (?,?,?,?,?,'invoice_payment',?,'live','check',?,'paid',?,?)")
        .run(pid, ws, inv.proposal_id || null, inv.id, inv.job_id || null, amount, parsed.checkNumber ? "Check #" + parsed.checkNumber : "Document read", now(), parsed.date ? parsed.date + "T12:00:00" : now());
      try { db.prepare("INSERT INTO payment_allocations (id,workspace_id,payment_id,invoice_id,amount,created_at) VALUES (?,?,?,?,?,?)").run(uid("pal"), ws, pid, inv.id, amount, now()); } catch { /* allocations optional */ }
      const newPaid = Math.round(((inv.paid_amount || 0) + amount) * 100) / 100;
      db.prepare("UPDATE invoices SET paid_amount=?, status=? WHERE id=?").run(newPaid, newPaid >= (inv.total || 0) - 0.001 ? "paid" : inv.status === "paid" ? "paid" : "partially_paid", inv.id);
      applied++;
    } else if (item.kind === "wo_note" && item.job_id) {
      try { db.prepare("INSERT INTO notes (id,workspace_id,entity_type,entity_id,body,created_by,created_at) VALUES (?,?, 'job', ?, ?, ?, ?)").run(uid("nte"), ws, item.job_id, `Work order document read${parsed.woNumber ? " (WO " + parsed.woNumber + ")" : ""}: ${item.summary || ""}`, userId, now()); applied++; }
      catch { skipped.push(item.label + " (could not record note)"); }
    } else if (item.kind === "invoice_verify") { applied++; }
    else skipped.push(item.label);
  }
  db.prepare("UPDATE cmp_doc_reads SET status='applied', applied_at=? WHERE id=?").run(now(), readId);
  return { ok: true, applied, skipped };
}

// ============ v176: approvals depth + compliance agents ============
try { db.exec("ALTER TABLE cmp_changes ADD COLUMN undo_json TEXT"); } catch { /* exists */ }
try { db.exec("ALTER TABLE cmp_changes ADD COLUMN undone_at TEXT"); } catch { /* exists */ }
export function logChangeUndoable(ws: string, facilityId: string | null, entityType: string, entityId: string, label: string, summary: string, undo: any, actorId?: string): void {
  try { db.prepare("INSERT INTO cmp_changes (id,workspace_id,facility_id,entity_type,entity_id,entity_label,action,summary,actor_id,created_at,undo_json) VALUES (?,?,?,?,?,?,'update',?,?,?,?)").run(uid("chg"), ws, facilityId, entityType, entityId, label, summary, actorId || null, now(), JSON.stringify(undo)); } catch { /* never break the write */ }
}
export function undoChange(ws: string, userId: string, changeId: string): any {
  const row = db.prepare("SELECT * FROM cmp_changes WHERE id=? AND workspace_id=?").get(changeId, ws) as any;
  if (!row || !row.undo_json) return null;
  if (row.undone_at) return { error: "already_undone" };
  const undo = JSON.parse(row.undo_json);
  if (undo.kind === "obligation_scope") {
    db.prepare("UPDATE cmp_obligations SET scope=?, priority=? WHERE id=? AND workspace_id=?").run(undo.scope, undo.priority, undo.obligation_id, ws);
  } else if (undo.kind === "tank_fact") {
    db.prepare("DELETE FROM cmp_tank_facts WHERE id=? AND workspace_id=?").run(undo.fact_id, ws);
  } else return { error: "not_undoable" };
  db.prepare("UPDATE cmp_changes SET undone_at=? WHERE id=?").run(now(), changeId);
  logChange(ws, row.facility_id, row.entity_type, row.entity_id, row.entity_label, "update", `Undid: ${row.summary}`, userId);
  return { ok: true };
}
export function editExtraction(ws: string, extractionId: string, patch: { date?: string; result?: string; signal?: string }): any {
  const row = db.prepare("SELECT * FROM cmp_extractions WHERE id=? AND workspace_id=? AND status='pending'").get(extractionId, ws) as any;
  if (!row) return null;
  const d = JSON.parse(row.extracted || "{}");
  if (patch.date && /^\d{4}-\d{2}-\d{2}$/.test(patch.date)) d.date = patch.date;
  if (patch.result && ["pass", "fail", ""].includes(patch.result)) d.result = patch.result;
  if (patch.signal) d.signal = String(patch.signal).slice(0, 160);
  d.edited = true;
  db.prepare("UPDATE cmp_extractions SET extracted=? WHERE id=?").run(JSON.stringify(d), extractionId);
  return { ok: true, extracted: d };
}
// Compliance agents: deterministic workers over live data (the Hub roster,
// adapted). Each run produces findings + queues proposals; nothing sends,
// pays, or writes outside the review queues.
export const COMPLIANCE_AGENTS = [
  { name: "obligations", label: "Obligations agent", does: "Failed/overdue/due-soon sweep with scope + priority; flags failed items with no fix in flight." },
  { name: "renewals", label: "Renewals agent", does: "Contracts and filings inside 180 days, notice dates, lapsed coverage." },
  { name: "integrity", label: "Integrity agent", does: "Runs every data check and queues what needs fixing, with suggested fixes." },
  { name: "coverage", label: "Coverage agent", does: "Components with no contract behind them — the upsell list, priced from the book." },
  { name: "diagram", label: "Diagram agent", does: "Tanks whose drawing rests on assumptions or disagreements — what to verify on site." },
];
export function runComplianceAgent(ws: string, userId: string, name: string): any {
  const todayIso = new Date().toISOString().slice(0, 10);
  if (name === "obligations") {
    const ov = complianceOverview(ws);
    const failed = ov.items.filter((o: any) => o.status === "failed");
    const overdue = ov.items.filter((o: any) => o.status === "overdue" && (o.scope || "ours") === "ours");
    const noFix = failed.filter((o: any) => !db.prepare("SELECT id FROM cmp_links WHERE obligation_id=? AND stage NOT IN ('recorded','declined')").get(o.id));
    return { agent: name, headline: `${failed.length} failed · ${overdue.length} overdue (ours) · ${noFix.length} failed with no fix in flight`, lines: [...noFix.slice(0, 6).map((o: any) => `P1 ${o.name} — ${o.facility_name} (${o.client_name}): failed, nothing proposed yet.`), ...overdue.slice(0, 4).map((o: any) => `P2 ${o.name} — ${o.facility_name}: overdue since ${o.next_due}.`)] };
  }
  if (name === "renewals") {
    const r = renewalsRunway(ws);
    return { agent: name, headline: `${r.items.length} renewals inside 12 months (${r.buckets.lapsed || 0} lapsed, ${(r.buckets["30"] || 0) + (r.buckets["60"] || 0)} inside 60 days)`, lines: r.items.slice(0, 8).map((i: any) => `${i.title} — ${i.facility_name}: ${i.days_left < 0 ? "lapsed " + (-i.days_left) + "d ago" : i.days_left + "d left"}, notice by ${i.notice_by}.`) };
  }
  if (name === "integrity") {
    const run = runDataChecks(ws);
    const issues = listDataIssues(ws);
    return { agent: name, headline: `${run.found} data issue(s) open (${issues.filter(i => i.severity === "high").length} high)`, lines: issues.slice(0, 8).map(i => `[${i.severity}] ${i.title} — ${i.suggested_fix}`) };
  }
  if (name === "coverage") {
    const gaps = coverageGaps(ws);
    return { agent: name, headline: `${gaps.totals.uncovered_components} uncovered components across ${gaps.totals.facilities_exposed} facilities`, lines: gaps.facilities.filter((f: any) => f.uncovered.length).slice(0, 8).map((f: any) => `${f.facility_name} (${f.client_name}): ${f.uncovered.map((u: any) => `${u.count}× ${u.comp_type.replace(/_/g, " ")}`).join(", ")} uncovered.`) };
  }
  if (name === "diagram") {
    const lines: string[] = []; let assumed = 0, disagreements = 0;
    const tanks = db.prepare("SELECT t.*, f.name fac_name FROM cmp_tanks t JOIN cmp_facilities f ON f.id=t.facility_id WHERE t.workspace_id=? AND t.deleted_at IS NULL AND f.deleted_at IS NULL").all(ws) as any[];
    for (const t of tanks) {
      const comps = db.prepare("SELECT * FROM cmp_components WHERE tank_id=? AND deleted_at IS NULL").all(t.id) as any[];
      const intel = tankIntel(ws, t, comps);
      if (intel.assumed.length) { assumed++; if (lines.length < 8) lines.push(`${t.label} (${t.fac_name}) — ${intel.system_label}: ${intel.assumed[0]}`); }
      const dis = (intel.resolved_facts || []).filter((f: any) => f.disagreement?.length);
      if (dis.length) { disagreements++; if (lines.length < 8) lines.push(`${t.label} (${t.fac_name}) — reports disagree on ${dis.map((d: any) => d.fact_key.replace(/_/g, " ")).join(", ")}; newest wins until overridden.`); }
    }
    return { agent: name, headline: `${assumed} tank drawing(s) rest on assumptions · ${disagreements} with report disagreements`, lines };
  }
  return null;
}

// ============ v177: Hub diagram engine adapter ============
import { buildDiagram } from "./diagram-engine.ts";
const KIND_MAP: Record<string, string> = {
  tank: "tank", sump: "sump", catch_basin: "catch-basin", atg: "atg", alld: "alld",
  spill_bucket: "spill-bucket", overfill: "overfill", cathodic: "cathodic",
  sensor: "sensor", piping: "piping", dispenser: "dispenser", stp: "stp", other: "other",
};
export function tankDiagramLayout(ws: string, tank: any, components: any[]): any {
  const resolved = resolveTankFacts(ws, tank.id);
  const parts = String(resolved.find((f: any) => f.fact_key === "part")?.value || "").split(", ").filter(Boolean);
  const fact = (k: string) => resolved.find((f: any) => f.fact_key === k)?.value;
  const sysFact = String(fact("system") || "").toLowerCase();
  const systemOverride = (["oil-water-separator", "used-oil", "emergency-generator", "motor-fuel", "heating-oil", "other"].includes(sysFact) ? sysFact : undefined) as any;
  const dt: any = {
    id: tank.id, label: tank.label,
    type: String(fact("tank_type") || tank.tank_type || "").toUpperCase() === "AST" ? "AST" : String(fact("tank_type") || tank.tank_type || "").toUpperCase() === "UST" ? "UST" : "",
    capacity: tank.capacity_gal || Number(fact("capacity")) || null,
    product: fact("product") || tank.product || "",
    construction: fact("construction") || tank.construction || "",
    status: String(fact("status") || "").toLowerCase() === "closed" ? "Closed" : "",
    location: fact("location") || "", use: fact("use") || tank.label || "",
    pumpType: fact("pump_type") || "", piping: fact("piping") || "", pipingWalls: fact("piping_walls") || "",
    overfillDevice: fact("overfill_device") || "",
    remoteFill: parts.some((p: string) => /remote fill/i.test(p)),
    alarm90: parts.some((p: string) => /90%|high.level alarm/i.test(p)),
    ventWhistle: parts.some((p: string) => /vent whistle/i.test(p)),
    installYear: tank.install_date ? Number(String(tank.install_date).slice(0, 4)) : undefined,
    systemOverride,
  };
  const dcomps = components.map((c: any) => {
    const obs = c.obligations || [];
    const worst = obs.some((o: any) => o.status === "failed") ? "failed"
      : obs.some((o: any) => o.status === "overdue") ? "overdue"
      : obs.some((o: any) => o.status === "due_soon") ? "due-soon"
      : obs.length ? "current" : "no-record";
    const lastWork = c.work?.last_activity;
    return {
      id: c.id, kind: /dispenser sump/i.test(c.label || "") ? "dispenser-sump" : (KIND_MAP[c.comp_type] || "other"),
      label: c.label, model: c.make_model || undefined, serial: c.serial || undefined,
      status: worst, recentWorkOrder: !!(lastWork && (Date.now() - Date.parse(lastWork)) < 365 * 86400000),
    };
  });
  const handChoices: Record<string, string> = {};
  const detailName: Record<string, string> = { tank_type: "tank type", walls: "walls", capacity: "capacity", product: "product", use: "use", pump_type: "pump type", piping_walls: "piping walls", overfill_device: "overfill device" };
  const reportDetails: any[] = [];
  for (const f of resolved) {
    const dn = detailName[f.fact_key]; if (!dn) continue;
    if (f.source === "manual") handChoices[dn] = f.value;
    for (const h of f.history || []) if (h.source === "report") reportDetails.push({ detail: dn, value: h.value, report: "Inspection report", date: h.observed_on || "" });
  }
  const sumpChoice = Number(fact("sump_count")) || null;
  try {
    const layout = buildDiagram(dt, dcomps, { reportDetails, handChoices, sump: { handChoice: sumpChoice } });
    return { ...layout, primitives: layout.primitives, parts: layout.parts, implied: layout.implied };
  } catch (e: any) {
    return null;
  }
}
