// v120 (S4): Integrity Center scanner. Drift is scanned, not remembered:
// every check derives from the live facts, so resolving the underlying fact
// clears the hit with no dismissal bookkeeping. Check numbers follow the
// LIFECYCLE-INTEGRITY-SCOPE list; #8 (invoiced > contract) arrives with the
// S7 variance guards (P2) and is intentionally absent here.
import { db, now, uid } from "./db.ts";
import { closeReadiness, derivedStage, stageDrift, unallocatedPayments } from "./readiness.ts";
import { photoGateForWO } from "./work-orders.ts";
import { jobVariance } from "./variance.ts";

export const INTEGRITY_CHECKS: Record<number, { key: string; label: string }> = {
  1: { key: "signed_no_project", label: "Signed proposal, no project" },
  2: { key: "collected_not_closed", label: "Fully collected, not closed" },
  3: { key: "stage_drift", label: "Stage behind the facts" },
  4: { key: "wo_complete_uninvoiced", label: "Work complete, never invoiced" },
  5: { key: "sent_past_validity", label: "Sent quote past validity, unexpired" },
  6: { key: "sent_90_no_decision", label: "Sent quote 90+ days, no decision" },
  7: { key: "wo_photos_missing", label: "Work order completed, photos missing" },
  8: { key: "invoiced_over_contract", label: "Invoiced beyond the revised contract" },
  9: { key: "invoice_unpaid_no_followup", label: "Invoice 30+ days unpaid, no follow-up" },
  10: { key: "docs_missing_late_stage", label: "Required document missing at/past work completed" },
  11: { key: "lead_active_proposal_signed", label: "Lead still active, proposal signed" },
  12: { key: "payment_on_cancelled", label: "Payment on a void invoice or cancelled project" },
  13: { key: "payment_unallocated", label: "Payment recorded, never allocated" },
};

const days = (iso: any) => iso ? Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 86400000)) : 0;
const money = (n: number) => "$" + Math.round(n || 0).toLocaleString("en-US");

export function scanIntegrity(ws: string) {
  const hits: any[] = [];
  const push = (check: number, h: any) => hits.push({ check, key: INTEGRITY_CHECKS[check].key, label: INTEGRITY_CHECKS[check].label, id: INTEGRITY_CHECKS[check].key + ":" + (h.job_id || h.proposal_id || h.payment_id || h.wo_id || h.lead_id || h.invoice_id), ...h });
  const jobName = (j: any) => { const l = db.prepare("SELECT service_requested FROM leads WHERE id=?").get(j.lead_id) as any; const c = db.prepare("SELECT c.name FROM leads l LEFT JOIN contacts c ON c.id=l.contact_id WHERE l.id=?").get(j.lead_id) as any; return { service: l?.service_requested || "Project", customer: c?.name || "Customer" }; };

  // 1 — signed proposal with no project
  for (const p of db.prepare("SELECT p.* FROM proposals p WHERE p.workspace_id=? AND p.status='signed' AND NOT EXISTS (SELECT 1 FROM jobs j WHERE j.proposal_id=p.id)").all(ws) as any[]) {
    const c = db.prepare("SELECT c.name FROM leads l LEFT JOIN contacts c ON c.id=l.contact_id WHERE l.id=?").get(p.lead_id) as any;
    push(1, { proposal_id: p.id, lead_id: p.lead_id, title: `Signed proposal, no project — ${c?.name || "Customer"}`, evidence: `${p.quote_no || "Proposal"} signed ${days(p.signed_at)}d ago for ${money(p.total)}; no project carries it. The sign-to-project chain broke.`, age_days: days(p.signed_at), target: "lead" });
  }
  const openJobs = db.prepare("SELECT * FROM jobs WHERE workspace_id=? AND stage NOT IN ('CLOSED','CANCELLED')").all(ws) as any[];
  for (const j of openJobs) {
    const nm = jobName(j);
    // 2 — fully collected, not closed > 7 days
    const rd = closeReadiness(ws, j);
    if ((rd.money.revised || 0) > 0 && rd.money.invoiced >= rd.money.revised - 0.001 && rd.money.collected >= rd.money.invoiced - 0.001 && days(j.stage_changed_at || j.updated_at) > 7)
      push(2, { job_id: j.id, lead_id: j.lead_id, title: `Fully collected, not closed — ${nm.customer}`, evidence: `${j.project_no || "Project"} · ${nm.service}: invoiced ${money(rd.money.invoiced)}, collected ${money(rd.money.collected)}, stage unchanged for ${days(j.stage_changed_at || j.updated_at)}d.`, age_days: days(j.stage_changed_at || j.updated_at), fix: rd.ready ? "close_job" : null, target: "job" });
    // 3 — stage drift
    const drift = stageDrift(ws, j);
    if (drift) push(3, { job_id: j.id, lead_id: j.lead_id, title: `Stage behind the facts — ${nm.customer}`, evidence: `${j.project_no || "Project"} · ${nm.service}: board says ${drift.stored.replaceAll("_", " ").toLowerCase()}, the facts say ${drift.derived.replaceAll("_", " ").toLowerCase()} (${Math.max(1, Math.round(drift.hours / 24))}d).`, age_days: Math.floor(drift.hours / 24), fix: "advance_stage", fix_stage: drift.derived, target: "job" });
    // 4 — work complete, never invoiced > 14 days
    const woDone = db.prepare("SELECT MIN(completed_at) m FROM work_orders WHERE workspace_id=? AND job_id=? AND status='completed'").get(ws, j.id) as any;
    const invCount = (db.prepare("SELECT COUNT(*) c FROM invoices WHERE workspace_id=? AND job_id=? AND status<>'void'").get(ws, j.id) as any).c;
    if (woDone?.m && days(woDone.m) > 14 && invCount === 0)
      push(4, { job_id: j.id, lead_id: j.lead_id, title: `Work complete, never invoiced — ${nm.customer}`, evidence: `${j.project_no || "Project"} · ${nm.service}: first work order completed ${days(woDone.m)}d ago and no invoice exists.`, age_days: days(woDone.m), target: "job" });
    // 10 — required document missing at/past WORK_COMPLETED
    if (["WORK_COMPLETED", "DOCUMENTATION_PENDING", "READY_TO_INVOICE", "INVOICED"].includes(j.stage)) {
      const miss = (db.prepare("SELECT COUNT(*) c FROM documents WHERE workspace_id=? AND (job_id=? OR lead_id=?) AND required=1 AND status<>'received'").get(ws, j.id, j.lead_id) as any).c;
      if (miss > 0) push(10, { job_id: j.id, lead_id: j.lead_id, title: `Required paperwork missing — ${nm.customer}`, evidence: `${j.project_no || "Project"} · ${nm.service}: ${miss} required document(s) outstanding at stage ${j.stage.replaceAll("_", " ").toLowerCase()}.`, age_days: days(j.stage_changed_at || j.updated_at), target: "job" });
    }
  }
  // 8 — invoiced beyond the revised contract, no approved CO behind it (S7)
  for (const j of db.prepare("SELECT * FROM jobs WHERE workspace_id=? AND stage<>'CANCELLED'").all(ws) as any[]) {
    const v = jobVariance(ws, j);
    if (v.over_invoiced) { const nm = jobName(j); push(8, { job_id: j.id, lead_id: j.lead_id, title: `Invoiced beyond contract — ${nm.customer}`, evidence: `${j.project_no || "Project"} · ${nm.service}: invoiced ${money(v.over_invoiced.invoiced_net)} before tax against a revised contract of ${money(v.over_invoiced.revised)} — ${money(v.over_invoiced.over_by)} over, with no approved change order covering it. Approve a change order, void the excess, or record a variance note on the project.`, age_days: days(j.updated_at), target: "job" }); }
  }
  // 5 — sent proposal past validity, unexpired
  for (const p of db.prepare("SELECT * FROM proposals WHERE workspace_id=? AND status='sent' AND expires_at IS NOT NULL AND expires_at<?").all(ws, now()) as any[]) {
    const c = db.prepare("SELECT c.name FROM leads l LEFT JOIN contacts c ON c.id=l.contact_id WHERE l.id=?").get(p.lead_id) as any;
    push(5, { proposal_id: p.id, lead_id: p.lead_id, title: `Sent quote past validity — ${c?.name || "Customer"}`, evidence: `${p.quote_no || "Proposal"} (${money(p.total)}) passed its validity ${days(p.expires_at)}d ago and still reads Sent — the expiry sweep should have caught it.`, age_days: days(p.expires_at), fix: "expire_proposal", target: "proposals" });
  }
  // 6 — sent proposals in the 90+ bucket without a decision
  for (const p of db.prepare("SELECT * FROM proposals WHERE workspace_id=? AND status='sent' AND julianday('now') - julianday(sent_at) > 90").all(ws) as any[]) {
    const c = db.prepare("SELECT c.name FROM leads l LEFT JOIN contacts c ON c.id=l.contact_id WHERE l.id=?").get(p.lead_id) as any;
    push(6, { proposal_id: p.id, lead_id: p.lead_id, title: `Sent quote undecided at ${days(p.sent_at)} days — ${c?.name || "Customer"}`, evidence: `${p.quote_no || "Proposal"} (${money(p.total)}) sent ${days(p.sent_at)}d ago with no decision. Revive it with fresh validity or expire it — in bulk from Proposals if there are many.`, age_days: days(p.sent_at), target: "proposals" });
  }
  // 7 — completed WO with required photos missing
  for (const wo of db.prepare("SELECT * FROM work_orders WHERE workspace_id=? AND status='completed'").all(ws) as any[]) {
    const gate = photoGateForWO(ws, wo);
    if (gate.blocked) {
      const j = db.prepare("SELECT * FROM jobs WHERE id=?").get(wo.job_id) as any; if (!j) continue; const nm = jobName(j);
      push(7, { wo_id: wo.id, job_id: j.id, lead_id: j.lead_id, title: `Photos missing on completed work — ${nm.customer}`, evidence: `${j.project_no || "Project"}-W${String(wo.seq || 1).padStart(2, "0")} "${wo.title}" completed ${days(wo.completed_at)}d ago without its required ${gate.missing.join(" and ")} photo(s) (rule: ${gate.rule}).`, age_days: days(wo.completed_at), target: "job" });
    }
  }
  // 9 — invoice issued > 30 days, unpaid, no follow-up activity since issue
  for (const inv of db.prepare("SELECT * FROM invoices WHERE workspace_id=? AND status IN ('sent','partially_paid') AND issued_at IS NOT NULL AND julianday('now') - julianday(issued_at) > 30").all(ws) as any[]) {
    const bal = Math.round(((inv.total || 0) - (inv.paid_amount || 0)) * 100) / 100; if (bal <= 0) continue;
    const act = db.prepare("SELECT COUNT(*) c FROM activities WHERE workspace_id=? AND lead_id=? AND created_at>? AND type IN ('email_out','call','sms','followup','email')").get(ws, inv.lead_id, inv.issued_at) as any;
    if ((act?.c || 0) > 0) continue;
    const c = db.prepare("SELECT c.name FROM leads l LEFT JOIN contacts c ON c.id=l.contact_id WHERE l.id=?").get(inv.lead_id) as any;
    push(9, { invoice_id: inv.id, job_id: inv.job_id, lead_id: inv.lead_id, title: `Invoice unpaid ${days(inv.issued_at)} days, never chased — ${c?.name || "Customer"}`, evidence: `${inv.number || "Invoice"} · balance ${money(bal)} issued ${days(inv.issued_at)}d ago; no follow-up activity recorded since.`, age_days: days(inv.issued_at), target: "job" });
  }
  // 11 — lead in an active state whose proposal is signed
  for (const l of db.prepare("SELECT l.id, l.service_requested FROM leads l JOIN proposals p ON p.lead_id=l.id WHERE l.workspace_id=? AND p.status='signed' AND l.state NOT IN ('WON','LOST','NO_RESPONSE','UNSERVICEABLE','JUNK','DUPLICATE')").all(ws) as any[]) {
    const c = db.prepare("SELECT name FROM contacts WHERE id=(SELECT contact_id FROM leads WHERE id=?)").get(l.id) as any;
    push(11, { lead_id: l.id, title: `Lead still active, proposal signed — ${c?.name || "Customer"}`, evidence: `${l.service_requested || "Lead"} has a signed proposal but the lead never moved to Won — the chain disagrees with itself.`, age_days: 0, target: "lead" });
  }
  // 12 — payment recorded against a void invoice or a cancelled project
  for (const p of db.prepare("SELECT pay.*, i.number inv_no, i.status inv_status, j.stage job_stage, j.project_no FROM payments pay LEFT JOIN invoices i ON i.id=pay.invoice_id LEFT JOIN jobs j ON j.id=pay.job_id WHERE pay.workspace_id=? AND pay.status='paid' AND (i.status='void' OR j.stage='CANCELLED')").all(ws) as any[]) {
    push(12, { payment_id: p.id, job_id: p.job_id, lead_id: p.lead_id, title: `Payment on a ${p.inv_status === "void" ? "void invoice" : "cancelled project"}`, evidence: `${money(p.amount)} recorded ${days(p.created_at)}d ago against ${p.inv_no || p.project_no || "a cancelled record"} — money attached to a dead record.`, age_days: days(p.created_at), target: "job" });
  }
  // 13 — payment recorded but unallocated > 7 days
  for (const jr of db.prepare("SELECT DISTINCT job_id FROM payments WHERE workspace_id=? AND job_id IS NOT NULL AND kind='invoice_payment' AND status='paid'").all(ws) as any[]) {
    for (const u of unallocatedPayments(ws, jr.job_id)) {
      if (days(u.created_at) <= 7) continue;
      const j = db.prepare("SELECT * FROM jobs WHERE id=?").get(jr.job_id) as any; const nm = j ? jobName(j) : { service: "", customer: "Customer" };
      push(13, { payment_id: u.id, job_id: jr.job_id, lead_id: j?.lead_id, title: `Money in limbo — ${nm.customer}`, evidence: `${money(u.unallocated)} of a ${money(u.amount)} ${u.method || "payment"}${u.reference ? " #" + u.reference : ""} recorded ${days(u.created_at)}d ago was never allocated to an invoice.`, age_days: days(u.created_at), target: "job" });
    }
  }

  const counts: Record<string, number> = {};
  for (const h of hits) counts[h.key] = (counts[h.key] || 0) + 1;
  const checked = (db.prepare("SELECT (SELECT COUNT(*) FROM jobs WHERE workspace_id=?) + (SELECT COUNT(*) FROM proposals WHERE workspace_id=?) + (SELECT COUNT(*) FROM invoices WHERE workspace_id=?) + (SELECT COUNT(*) FROM payments WHERE workspace_id=?) + (SELECT COUNT(*) FROM work_orders WHERE workspace_id=?) c").get(ws, ws, ws, ws, ws) as any).c || 0;
  const score = checked > 0 ? Math.max(0, Math.round((1 - hits.length / checked) * 1000) / 10) : 100;
  return { hits, counts, total: hits.length, checked, score };
}

export function recordScan(ws: string) {
  const r = scanIntegrity(ws); const today = now().slice(0, 10);
  db.prepare("DELETE FROM integrity_scans WHERE workspace_id=? AND scan_date=?").run(ws, today);
  db.prepare("INSERT INTO integrity_scans (id, workspace_id, scan_date, counts, total_hits, checked_records, score, created_at) VALUES (?,?,?,?,?,?,?,?)").run(uid("iscan"), ws, today, JSON.stringify(r.counts), r.total, r.checked, r.score, now());
  return r;
}

export function makeDigest(ws: string) {
  const r = scanIntegrity(ws);
  const prev = db.prepare("SELECT * FROM integrity_digests WHERE workspace_id=? ORDER BY created_at DESC").get(ws) as any;
  const prevCounts = prev ? JSON.parse(prev.counts || "{}") : {};
  const trend: Record<string, number> = {};
  for (const k of new Set([...Object.keys(r.counts), ...Object.keys(prevCounts)])) trend[k] = (r.counts[k] || 0) - (prevCounts[k] || 0);
  const oldest = r.hits.reduce((m: number, h: any) => Math.max(m, h.age_days || 0), 0);
  const d = new Date(); const monday = new Date(d); monday.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  const row = { id: uid("idig"), workspace_id: ws, week_of: monday.toISOString().slice(0, 10), counts: JSON.stringify(r.counts), total_hits: r.total, oldest_days: oldest, trend: JSON.stringify(trend), score: r.score, created_at: now() };
  db.prepare("INSERT INTO integrity_digests (id, workspace_id, week_of, counts, total_hits, oldest_days, trend, score, created_at) VALUES (?,?,?,?,?,?,?,?,?)").run(row.id, row.workspace_id, row.week_of, row.counts, row.total_hits, row.oldest_days, row.trend, row.score, row.created_at);
  return row;
}

// Worker entry: one scan per workspace per day; one digest per week.
export function processIntegrity() {
  const today = now().slice(0, 10);
  for (const w of db.prepare("SELECT id FROM workspaces").all() as any[]) {
    try {
      const scanned = db.prepare("SELECT id FROM integrity_scans WHERE workspace_id=? AND scan_date=?").get(w.id, today);
      if (!scanned) recordScan(w.id);
      const lastDig = db.prepare("SELECT created_at FROM integrity_digests WHERE workspace_id=? ORDER BY created_at DESC").get(w.id) as any;
      if (!lastDig || (Date.now() - new Date(lastDig.created_at).getTime()) > 6.5 * 86400000) makeDigest(w.id);
    } catch { /* one workspace never blocks the rest */ }
  }
}
