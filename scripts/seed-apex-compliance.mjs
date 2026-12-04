// Seed the Tank Compliance portfolio into the Apex demo workspace, mapped to the
// SAME customers the CRM demo seed creates (St. Aurelia, Northgate, Riverside,
// Summit Ridge) so Related work, the scanner and the fix loop all light up.
// Includes: mixed obligation states, one FAILED item whose fix loop is COMPLETE
// (auto-recorded by the sync engine), one FAILED item with a fix IN FLIGHT, a
// sent 3-year compliance proposal, and a filed checklist run.
// Run ON the droplet (service stopped) AFTER seed-demo-account.mjs:
//   node scripts/seed-apex-compliance.mjs [dbPath]
import fs from "node:fs";
import { randomBytes } from "node:crypto";

let dbPath = process.argv[2];
if (!dbPath) {
  try {
    const env = fs.readFileSync("/opt/workpile/.env", "utf8");
    const m = env.match(/^LEADFLOW_DB=(.+)$/m);
    if (m) dbPath = m[1].trim();
  } catch { /* fall through */ }
  dbPath = dbPath || "/opt/workpile/data/leadflow.db";
}
process.env.LEADFLOW_DB = dbPath;
console.log("DB:", dbPath);

const { db } = await import("../server/db.ts");
const cmp = await import("../server/compliance.ts");

const wsRow = db.prepare("SELECT id FROM workspaces WHERE name='Apex Environmental Services'").get();
if (!wsRow) { console.error("ABORT: Apex workspace not found — run seed-demo-account.mjs first."); process.exit(1); }
const WS = wsRow.id;
const dana = db.prepare("SELECT id FROM users WHERE email='dana@apexenv.example'").get();
if (!dana) { console.error("ABORT: dana@apexenv.example not found."); process.exit(1); }
const DANA = dana.id;
const existing = db.prepare("SELECT COUNT(*) c FROM cmp_clients WHERE workspace_id=?").get(WS).c;
if (existing > 0) { console.error(`ABORT: compliance already seeded (${existing} clients) — refusing to double-seed.`); process.exit(1); }

const uid = (p) => p + "_" + randomBytes(9).toString("base64url");
const DAY = 86400000;
const d = (off) => new Date(Date.now() + off * DAY).toISOString().slice(0, 10);
const now = () => new Date().toISOString();

function mkClient(name, contact, email) {
  const id = uid("ccl");
  db.prepare("INSERT INTO cmp_clients (id,workspace_id,name,contact_name,email,phone,notes,status,created_at) VALUES (?,?,?,?,?,?,?, 'active', ?)").run(id, WS, name, contact, email, "", "", now());
  return id;
}
function mkFacility(clientId, name, city, county, jurisdictions, pbs) {
  const id = uid("cfa");
  db.prepare("INSERT INTO cmp_facilities (id,workspace_id,client_id,name,address,city,county,jurisdictions,pbs_id,notes,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)").run(id, WS, clientId, name, "", city, county, jurisdictions, pbs, "", now());
  const fac = db.prepare("SELECT * FROM cmp_facilities WHERE id=?").get(id);
  cmp.ensureFacilityObligations(WS, fac);
  return fac;
}
function comp(tankId, type, labelPart) {
  const rows = db.prepare("SELECT * FROM cmp_components WHERE tank_id=? AND comp_type=?").all(tankId, type);
  return labelPart ? rows.find(r => r.label.includes(labelPart)) : rows[0];
}
function ev(component, event_type, off, result, description) {
  const ob = db.prepare("SELECT * FROM cmp_obligations WHERE component_id=? ORDER BY created_at LIMIT 1").get(component.id);
  return cmp.recordCmpEvent(WS, { component_id: component.id, obligation_id: ob?.id || null, event_type, event_date: d(off), result, description }, DANA);
}

// ---------- St. Aurelia Medical Center — hospital, FDNY + PBS ----------
const cA = mkClient("St. Aurelia Medical Center", "Facilities Director", "facilities@staurelia.example");
const fA = mkFacility(cA, "St. Aurelia — Main Campus", "New Rochelle", "Westchester", "NYSDEC PBS, FDNY", "3-009911");
const aT1 = cmp.createTank(WS, fA.id, { label: "Tank 1 — Generator Diesel", tank_type: "AST", capacity_gal: 6000, product: "Diesel", install_date: "2012-05-01", standard_set: true });
const aT2 = cmp.createTank(WS, fA.id, { label: "Tank 2 — Heating Oil", tank_type: "UST", capacity_gal: 10000, product: "#2 Fuel Oil", install_date: "2008-09-01", standard_set: true });
ev(comp(aT1.id, "atg"), "test", -21, "pass", "ATG operability verified — inventory reconciles, all alarms clear.");
ev(comp(aT2.id, "tank"), "test", -140, "pass", "Precision tightness test passed — 0.00 gal/hr leak rate.");
ev(comp(aT2.id, "spill_bucket"), "inspection", -30, "pass", "Spill bucket integrity check — no cracks, drains freely.");

// ---------- Northgate Warehousing — fleet depot; fix loop COMPLETED ----------
const cB = mkClient("Northgate Warehousing", "Yard Manager", "yard@northgate.example");
const fB = mkFacility(cB, "Northgate — Industrial Pkwy Depot", "Hauppauge", "Suffolk", "NYSDEC PBS, Suffolk County DOH", "1-556210");
const bT1 = cmp.createTank(WS, fB.id, { label: "Tank 1 — Fleet Diesel", tank_type: "UST", capacity_gal: 12000, product: "Diesel", install_date: "2014-03-01", standard_set: true });
const bT2 = cmp.createTank(WS, fB.id, { label: "Tank 2 — Fleet Diesel", tank_type: "UST", capacity_gal: 12000, product: "Diesel", install_date: "2014-03-01", standard_set: true });
cmp.createTank(WS, fB.id, { label: "Tank 3 — Gasoline", tank_type: "UST", capacity_gal: 6000, product: "Gasoline", install_date: "2019-06-01", standard_set: true });
ev(comp(bT1.id, "atg"), "test", -12, "pass", "ATG operability verified.");
const bSump = comp(bT2.id, "sump", "Dispenser");
const bOb = db.prepare("SELECT * FROM cmp_obligations WHERE component_id=? ORDER BY created_at LIMIT 1").get(bSump.id);
ev(bSump, "test", -9, "fail", "Dispenser sump sensor test failed — sensor not responding, liquid present in sump.");
const fixDone = cmp.createWorkProposal(WS, DANA, bOb.id);
db.prepare("UPDATE proposals SET status='signed', signed_at=? WHERE id=?").run(now(), fixDone.proposal_id);
db.prepare("INSERT INTO jobs (id,workspace_id,lead_id,proposal_id,project_no,stage,created_at) VALUES (?,?,?,?,?, 'WORK_COMPLETED', ?)").run(uid("job"), WS, fixDone.lead_id, fixDone.proposal_id, "P26-0917-00", now());
const jobDone = db.prepare("SELECT id FROM jobs WHERE proposal_id=?").get(fixDone.proposal_id);
db.prepare("INSERT INTO work_orders (id,workspace_id,job_id,seq,title,status,created_at,completed_at) VALUES (?,?,?, 1, 'Dispenser sump sensor replacement & retest', 'completed', ?, ?)").run(uid("wo"), WS, jobDone.id, now(), d(-2));

// ---------- Riverside Property Group — fix IN FLIGHT ----------
const cC = mkClient("Riverside Property Group", "Property Manager", "pm@riverside.example");
const fC = mkFacility(cC, "Riverside — Harbor Rd Fueling", "Bay Shore", "Suffolk", "NYSDEC PBS, Suffolk County DOH", "1-778120");
const cT1 = cmp.createTank(WS, fC.id, { label: "Tank 1 — Regular Gasoline", tank_type: "UST", capacity_gal: 10000, product: "Gasoline", install_date: "2016-07-01", standard_set: true });
cmp.createTank(WS, fC.id, { label: "Tank 2 — Diesel", tank_type: "UST", capacity_gal: 8000, product: "Diesel", install_date: "2016-07-01", standard_set: true });
const cSump = comp(cT1.id, "sump", "Turbine");
const cOb = db.prepare("SELECT * FROM cmp_obligations WHERE component_id=? ORDER BY created_at LIMIT 1").get(cSump.id);
ev(cSump, "test", -3, "fail", "Turbine sump hydrostatic test failed — level dropped 0.5 in over 1 hour; fuel sheen present.");
const fixFlight = cmp.createWorkProposal(WS, DANA, cOb.id);
db.prepare("UPDATE proposals SET status='signed', signed_at=? WHERE id=?").run(now(), fixFlight.proposal_id);
db.prepare("INSERT INTO jobs (id,workspace_id,lead_id,proposal_id,project_no,stage,created_at) VALUES (?,?,?,?,?, 'SCHEDULED', ?)").run(uid("job"), WS, fixFlight.lead_id, fixFlight.proposal_id, "P26-0921-00", now());
const jobFlight = db.prepare("SELECT id FROM jobs WHERE proposal_id=?").get(fixFlight.proposal_id);
db.prepare("INSERT INTO work_orders (id,workspace_id,job_id,seq,title,status,created_at) VALUES (?,?,?, 1, 'Turbine sump excavation, repair & retest', 'planned', ?)").run(uid("wo"), WS, jobFlight.id, now());

// ---------- Summit Ridge Schools — healthy site + sent 3-year proposal ----------
const cD = mkClient("Summit Ridge Schools", "Director of Facilities", "facilities@summitridge.example");
const fD = mkFacility(cD, "Summit Ridge — Bus Garage", "Yorktown Heights", "Westchester", "NYSDEC PBS", "3-664102");
const dT1 = cmp.createTank(WS, fD.id, { label: "Tank 1 — Bus Diesel", tank_type: "AST", capacity_gal: 8000, product: "Diesel", install_date: "2015-10-01", standard_set: true });
cmp.createTank(WS, fD.id, { label: "Tank 2 — Heating Oil", tank_type: "UST", capacity_gal: 5000, product: "#2 Fuel Oil", install_date: "2011-04-01", standard_set: true });
ev(comp(dT1.id, "atg"), "test", -18, "pass", "ATG operability verified — delivery logs reconcile.");
ev(comp(dT1.id, "catch_basin"), "inspection", -18, "pass", "Catch basin inspected — clean, no staining.");
const prop3 = cmp.generateProposal(WS, fD.id, DANA);
if (prop3?.id) db.prepare("UPDATE cmp_proposals SET status='sent', sent_at=? WHERE id=?").run(now(), prop3.id);

// ---------- a filed checklist run (Northgate monthly walkthrough) ----------
cmp.ensureChecklists(WS);
const tpl = db.prepare("SELECT * FROM cmp_checklist_templates WHERE workspace_id=? ORDER BY created_at LIMIT 1").get(WS);
if (tpl) {
  const items = JSON.parse(tpl.items || "[]");
  const answers = {}; for (const it of items) answers[it] = "pass";
  db.prepare("INSERT INTO cmp_checklist_runs (id,workspace_id,template_id,facility_id,tank_id,answers,result,failed_items,completed_by,completed_at) VALUES (?,?,?,?,?,?, 'pass', 0, ?, ?)").run(uid("ccr"), WS, tpl.id, fB.id, bT1.id, JSON.stringify(answers), DANA, now());
}

// ---------- run the sync engine + scanner so every state is current ----------
const sync = cmp.syncComplianceLinks();
const scan = cmp.scanWorkspace(WS, DANA);
const ov = cmp.complianceOverview(WS);
const links = cmp.complianceLinks(WS);
console.log(`SEEDED compliance: ${ov.facilities.length} facilities, ${ov.total} obligations, ${ov.compliance_pct}% compliant | counts ${JSON.stringify(ov.counts)}`);
console.log(`sync: ${JSON.stringify(sync)} | scan found: ${scan.found} signals | links: ${links.map(l => `${l.name} [${l.stage}]`).join(" · ")}`);
console.log("DONE — Apex compliance portfolio is live and mapped.");
