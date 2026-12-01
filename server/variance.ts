// v121 (S7): financial variance guards. Money is computed, never entered —
// so when the computed facts disagree with the contract, the disagreement is
// surfaced, never silently absorbed:
//  - invoiced (net of tax) beyond the revised contract with no approved
//    change order behind it (approved COs are already inside `revised`),
//  - a signed proposal's deposit terms not yet collected.
// A job's invoice_variance_note is the human-approved explanation and
// suppresses the over-invoice flag.
import { db } from "./db.ts";
import { jobMoney, signedProposalFor } from "./money.ts";

const r2 = (n: number) => Math.round(n * 100) / 100;

export function jobVariance(ws: string, job: any) {
  const m = jobMoney(ws, job);
  const invoicedNet = r2(((db.prepare("SELECT COALESCE(SUM(total - COALESCE(tax_amount,0)),0) AS s FROM invoices WHERE workspace_id=? AND job_id=? AND status NOT IN ('draft','void')").get(ws, job.id) as any)?.s) || 0);
  const overBy = r2(invoicedNet - m.revised);
  const over_invoiced = overBy > 0.01 && !job.invoice_variance_note
    ? { invoiced_net: invoicedNet, revised: m.revised, over_by: overBy }
    : null;

  let deposit_short: any = null;
  const signed = job.lead_id ? signedProposalFor(ws, job.lead_id) : null;
  if (signed && !["CLOSED", "CANCELLED"].includes(job.stage)) {
    // Deposit terms = the workspace deposit % applied to the signed total —
    // exactly how deposit links are created (payments.ts). Proposals carry
    // no per-proposal deposit columns; the terms ride on the workspace.
    const wsr = db.prepare("SELECT deposit_pct FROM workspaces WHERE id=?").get(ws) as any;
    const pct = wsr?.deposit_pct ?? 25;
    const expected = r2((Number(signed.total || 0) * (Number(pct) || 0)) / 100);
    const collected = r2(((db.prepare("SELECT COALESCE(SUM(amount),0) AS s FROM payments WHERE workspace_id=? AND proposal_id=? AND kind='deposit' AND status='paid'").get(ws, signed.id) as any)?.s) || 0);
    if (expected > 0.01 && collected < expected - 0.01)
      deposit_short = { expected, collected, short_by: r2(expected - collected), pct };
  }
  return { over_invoiced, deposit_short };
}
