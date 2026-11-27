// v120 (S6): Reconciliation import. Money or work that legitimately lives
// outside first (accounting, a legacy tracker) comes in as CSV and is
// matched to projects by project number → customer + amount → fuzzy name.
// Output is three buckets — matched (applied only on approval), conflicting
// (a disagreement to review), no source (exists in one system only).
// Nothing fuzzy ever auto-applies; the exception list is the deliverable.
import { db, now, uid } from "./db.ts";
import { parseCsvRows } from "./inbox.ts";
import { onInvoicePaid } from "./lifecycle.ts";

const norm = (x: any) => String(x || "").toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
const r2 = (n: number) => Math.round(n * 100) / 100;

const ALIASES: Record<string, string[]> = {
  project_no: ["project_no", "project", "project_number", "projectno", "job", "job_no"],
  customer: ["customer", "client", "name", "customer_name", "client_name", "company"],
  amount: ["amount", "total", "payment", "paid", "value"],
  date: ["date", "received", "payment_date", "issued", "issued_at", "paid_date"],
  reference: ["reference", "ref", "check", "check_no", "check_number", "mo", "mo_number"],
  method: ["method", "payment_method", "type"],
  number: ["number", "invoice", "invoice_no", "invoice_number", "inv"],
  status: ["status", "state"],
};

export function parseReconCsv(text: string) {
  const rows = parseCsvRows(text).filter(r => r.some(c => String(c).trim() !== ""));
  if (rows.length < 2) return { records: [] as any[], error: "No data rows — include a header row and at least one record." };
  const head = rows[0].map(h => norm(h).replace(/ /g, "_"));
  const colFor = (canon: string) => { for (const a of ALIASES[canon]) { const i = head.indexOf(a); if (i >= 0) return i; } return -1; };
  const idx: Record<string, number> = {}; for (const k of Object.keys(ALIASES)) idx[k] = colFor(k);
  if (idx.amount < 0) return { records: [], error: "No amount column found (amount / total / payment)." };
  if (idx.project_no < 0 && idx.customer < 0) return { records: [], error: "No project or customer column found — matching needs at least one." };
  const records = rows.slice(1).map(r => {
    const o: any = {};
    for (const k of Object.keys(ALIASES)) o[k] = idx[k] >= 0 ? String(r[idx[k]] || "").trim() : "";
    o.amount_num = r2(Number(String(o.amount).replace(/[^0-9.\-]/g, "")) || 0);
    return o;
  }).filter(o => o.project_no || o.customer || o.amount_num > 0);
  return { records, error: null as string | null };
}

function openInvoices(ws: string, jobId: string) {
  return (db.prepare("SELECT * FROM invoices WHERE workspace_id=? AND job_id=? AND status IN ('sent','partially_paid') ORDER BY issued_at, created_at").all(ws, jobId) as any[])
    .map(i => ({ inv: i, balance: r2((i.total || 0) - (i.paid_amount || 0)) })).filter(x => x.balance > 0.001);
}
function jobByProjectNo(ws: string, pno: string) {
  if (!pno) return null;
  return db.prepare("SELECT * FROM jobs WHERE workspace_id=? AND LOWER(project_no)=LOWER(?)").get(ws, pno.trim()) as any || null;
}
function contactByName(ws: string, name: string, fuzzy: boolean) {
  const n = norm(name); if (!n) return null;
  const all = db.prepare("SELECT * FROM contacts WHERE workspace_id=?").all(ws) as any[];
  const exact = all.find(c => norm(c.name) === n);
  if (exact || !fuzzy) return exact || null;
  return all.find(c => { const cn = norm(c.name); return cn && (cn.includes(n) || n.includes(cn)); }) || null;
}
function jobsForContact(ws: string, contactId: string) {
  return db.prepare("SELECT j.* FROM jobs j JOIN leads l ON l.id=j.lead_id WHERE j.workspace_id=? AND l.contact_id=? AND j.stage<>'CANCELLED' ORDER BY j.created_at DESC").all(ws, contactId) as any[];
}

export function matchReconRow(ws: string, kind: string, o: any) {
  const out: any = { bucket: "no_source", reason: "", match_job_id: null, match_invoice_id: null, proposal: null };
  if (!(o.amount_num > 0)) { out.reason = "Amount is missing or unreadable — nothing to reconcile."; return out; }
  let job = jobByProjectNo(ws, o.project_no);
  let viaFuzzy = false;
  if (!job && o.customer) {
    const exact = contactByName(ws, o.customer, false);
    if (exact) { const js = jobsForContact(ws, exact.id); if (js.length === 1) job = js[0]; else if (js.length > 1 && kind === "payments") job = js[0]; }
    if (!job) { const fz = contactByName(ws, o.customer, true); if (fz) viaFuzzy = true; }
  }
  if (kind === "payments") {
    if (job && !viaFuzzy) {
      const open = openInvoices(ws, job.id);
      const exactInv = open.find(x => Math.abs(x.balance - o.amount_num) < 0.005);
      if (exactInv) { out.bucket = "matched"; out.match_job_id = job.id; out.match_invoice_id = exactInv.inv.id; out.proposal = { action: "pay_invoice", invoice_id: exactInv.inv.id, invoice_no: exactInv.inv.number, amount: o.amount_num }; out.reason = `${job.project_no}: open invoice ${exactInv.inv.number || ""} has exactly this balance.`; return out; }
      const totalOpen = r2(open.reduce((s, x) => s + x.balance, 0));
      if (open.length && totalOpen >= o.amount_num - 0.001) { out.bucket = "matched"; out.match_job_id = job.id; out.proposal = { action: "pay_waterfall", job_id: job.id, amount: o.amount_num }; out.reason = `${job.project_no}: covers open invoices oldest-first (open balance ${totalOpen}).`; return out; }
      out.bucket = "conflicting"; out.match_job_id = job.id;
      out.reason = open.length ? `${job.project_no}: amount ${o.amount_num} exceeds the open balance ${totalOpen}.` : `${job.project_no}: no open invoice — the project reads settled, but this payment exists outside.`;
      return out;
    }
    if (viaFuzzy) { out.bucket = "conflicting"; out.reason = `Possible customer match for "${o.customer}" — fuzzy matches are review-only and never applied automatically.`; return out; }
    out.reason = "No project number and no exact customer match — this money exists only in the import.";
    return out;
  }
  // invoices
  if (job && !viaFuzzy) {
    const existing = db.prepare("SELECT * FROM invoices WHERE workspace_id=? AND job_id=? AND status<>'void'").all(ws, job.id) as any[];
    if (o.number && existing.some(i => norm(i.number) === norm(o.number))) { out.bucket = "conflicting"; out.match_job_id = job.id; out.reason = `${job.project_no}: invoice ${o.number} already exists on this project.`; return out; }
    if (existing.some(i => Math.abs((i.total || 0) - o.amount_num) < 0.005)) { out.bucket = "conflicting"; out.match_job_id = job.id; out.reason = `${job.project_no}: an invoice for ${o.amount_num} already exists — possible duplicate.`; return out; }
    out.bucket = "matched"; out.match_job_id = job.id;
    out.proposal = { action: "create_invoice", job_id: job.id, total: o.amount_num, number: o.number || null, paid: norm(o.status) === "paid" };
    out.reason = `${job.project_no}: no invoice like this exists — safe to create${norm(o.status) === "paid" ? " and mark paid" : ""}.`;
    return out;
  }
  if (viaFuzzy) { out.bucket = "conflicting"; out.reason = `Possible customer match for "${o.customer}" — fuzzy matches are review-only and never applied automatically.`; return out; }
  out.reason = "No project number and no exact customer match — this invoice exists only in the import.";
  return out;
}

// Apply one matched row. Returns a human line describing what changed.
export function applyReconRow(ws: string, actor: string, kind: string, row: any): string {
  const p = JSON.parse(row.proposal || "null"); if (!p) throw new Error("Row has no proposal to apply.");
  const raw = JSON.parse(row.raw || "{}");
  const when = raw.date && !isNaN(Date.parse(raw.date)) ? new Date(raw.date).toISOString() : now();
  const method = ["card", "check", "money_order", "cash", "ach", "other"].includes(norm(raw.method).replace(/ /g, "_")) ? norm(raw.method).replace(/ /g, "_") : (raw.reference ? "check" : "other");
  if (kind === "payments") {
    const pid = uid("pay");
    if (p.action === "pay_invoice") {
      const inv = db.prepare("SELECT * FROM invoices WHERE id=? AND workspace_id=?").get(p.invoice_id, ws) as any; if (!inv) throw new Error("Invoice no longer exists.");
      db.prepare("INSERT INTO payments (id,workspace_id,proposal_id,invoice_id,job_id,kind,amount,mode,method,reference,status,created_at,paid_at) VALUES (?,?,?,?,?,'invoice_payment',?,'test',?,?,'paid',?,?)").run(pid, ws, inv.proposal_id || null, inv.id, inv.job_id || null, p.amount, method, raw.reference || null, when, when);
      db.prepare("INSERT INTO payment_allocations (id, workspace_id, payment_id, invoice_id, amount, created_at) VALUES (?,?,?,?,?,?)").run(uid("alloc"), ws, pid, inv.id, p.amount, now());
      const paidAmt = r2((inv.paid_amount || 0) + p.amount); const status = paidAmt >= (inv.total || 0) - 0.001 ? "paid" : "partially_paid";
      db.prepare("UPDATE invoices SET paid_amount=?, status=? WHERE id=?").run(paidAmt, status, inv.id);
      if (status === "paid") onInvoicePaid(ws, inv.lead_id);
      return `Paid ${inv.number || "invoice"} ${p.amount} on ${inv.job_id ? (db.prepare("SELECT project_no FROM jobs WHERE id=?").get(inv.job_id) as any)?.project_no || "" : ""}`.trim();
    }
    // waterfall across the project's open invoices, oldest first
    const job = db.prepare("SELECT * FROM jobs WHERE id=? AND workspace_id=?").get(p.job_id, ws) as any; if (!job) throw new Error("Project no longer exists.");
    db.prepare("INSERT INTO payments (id,workspace_id,proposal_id,invoice_id,job_id,kind,amount,mode,method,reference,status,created_at,paid_at) VALUES (?,?,?,NULL,?,'invoice_payment',?,'test',?,?,'paid',?,?)").run(pid, ws, job.proposal_id || null, p.job_id, p.amount, method, raw.reference || null, when, when);
    let left = p.amount; const touched: string[] = [];
    for (const x of openInvoices(ws, job.id)) {
      if (left <= 0.001) break;
      const take = Math.min(left, x.balance);
      db.prepare("INSERT INTO payment_allocations (id, workspace_id, payment_id, invoice_id, amount, created_at) VALUES (?,?,?,?,?,?)").run(uid("alloc"), ws, pid, x.inv.id, take, now());
      const paidAmt = r2((x.inv.paid_amount || 0) + take); const status = paidAmt >= (x.inv.total || 0) - 0.001 ? "paid" : "partially_paid";
      db.prepare("UPDATE invoices SET paid_amount=?, status=? WHERE id=?").run(paidAmt, status, x.inv.id);
      if (status === "paid") onInvoicePaid(ws, x.inv.lead_id);
      touched.push(x.inv.number || "invoice"); left = r2(left - take);
    }
    return `Applied ${p.amount} across ${touched.join(", ")} on ${job.project_no}${left > 0.001 ? ` (${left} left unallocated)` : ""}`;
  }
  // invoices: create the invoice (and its payment when the CSV says paid)
  const job = db.prepare("SELECT * FROM jobs WHERE id=? AND workspace_id=?").get(p.job_id, ws) as any; if (!job) throw new Error("Project no longer exists.");
  const n = ((db.prepare("SELECT COUNT(*) c FROM invoices WHERE workspace_id=?").get(ws) as any).c || 0) + 1;
  const invId = uid("inv");
  db.prepare("INSERT INTO invoices (id,workspace_id,lead_id,job_id,number,status,lines,total,paid_amount,issued_at,created_at,project_iter) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)")
    .run(invId, ws, job.lead_id, job.id, p.number || ("INV-" + String(n).padStart(4, "0")), p.paid ? "paid" : "sent", JSON.stringify([{ description: "Reconciled import", qty: 1, unit_price: p.total, line_total: p.total }]), p.total, p.paid ? p.total : 0, when, now(), job.project_no ? Number(String(job.project_no).split("-").pop()) || 0 : 0);
  if (p.paid) {
    const pid = uid("pay");
    db.prepare("INSERT INTO payments (id,workspace_id,proposal_id,invoice_id,job_id,kind,amount,mode,method,reference,status,created_at,paid_at) VALUES (?,?,?,?,?,'invoice_payment',?,'test',?,?,'paid',?,?)").run(pid, ws, job.proposal_id || null, invId, job.id, p.total, method, raw.reference || null, when, when);
    db.prepare("INSERT INTO payment_allocations (id, workspace_id, payment_id, invoice_id, amount, created_at) VALUES (?,?,?,?,?,?)").run(uid("alloc"), ws, pid, invId, p.total, now());
    onInvoicePaid(ws, job.lead_id);
  }
  return `Created invoice ${p.number || ""} ${p.total} on ${job.project_no}${p.paid ? " (paid)" : ""}`.trim();
}
