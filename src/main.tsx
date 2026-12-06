import React, { useEffect, useState, useRef } from "react";
import { createRoot } from "react-dom/client";
import { createPortal } from "react-dom";
import "./styles.css";

// Topic bus (v59): every successful mutation publishes the data topics it touched;
// mounted surfaces subscribed via useLive/wp-refresh refetch in the same tick, so a
// change made anywhere is reflected everywhere the data is visible.
const TOPIC_ROUTES: [RegExp, string[]][] = [
  [/\/api\/leads/, ["leads", "home"]], [/\/api\/approvals/, ["approvals", "home"]],
  [/\/api\/proposals/, ["proposals", "money", "home"]], [/\/api\/invoices|\/api\/payments|\/pay\//, ["money", "home"]],
  [/\/api\/jobs/, ["jobs", "schedule", "home"]], [/\/api\/calendar|\/api\/site-visits|\/api\/schedule/, ["schedule", "home"]],
  [/\/api\/agent|\/api\/ai\//, ["agent", "home"]], [/\/api\/campaigns|\/api\/outreach/, ["campaigns", "home"]],
  [/\/api\/inbox/, ["inbox", "home"]], [/\/api\/settings|\/api\/onboarding/, ["home"]],
];
export const publishTopics = (path: string) => {
  try {
    const topics = new Set<string>(["home"]);
    for (const [re, ts] of TOPIC_ROUTES) if (re.test(path)) ts.forEach(t => topics.add(t));
    window.dispatchEvent(new CustomEvent("wp-topics", { detail: { topics: [...topics], path } }));
    window.dispatchEvent(new Event("wp-refresh"));
  } catch { /* bus is best-effort */ }
};
export const api = async (path: string, opts: any = {}) => {
  const r = await fetch(path, { method: opts.method || "GET", headers: { "Content-Type": "application/json" }, body: opts.body ? JSON.stringify(opts.body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error?.code || j.error?.message || `HTTP ${r.status}`);
  const method = (opts.method || "GET").toUpperCase();
  if (method !== "GET" && !path.startsWith("/api/home/layout") && !path.startsWith("/api/auth/")) publishTopics(path);
  return j;
};

// Offline field queue (§12.3): writes made with no signal are stored on-device and replayed in order.
export const offlineQueue = (): any[] => { try { return JSON.parse(localStorage.getItem("wp_offline_posts") || "[]"); } catch { return []; } };
export const offlinePost = async (url: string, body: any, label: string) => {
  try { return await api(url, { method: "POST", body }); }
  catch (e: any) {
    if (!navigator.onLine || /failed to fetch|networkerror|load failed/i.test(String(e?.message || e))) {
      const q = offlineQueue(); q.push({ url, body, label, at: new Date().toISOString() });
      localStorage.setItem("wp_offline_posts", JSON.stringify(q));
      return { __offline: true };
    }
    throw e;
  }
};
export const syncOffline = async () => {
  const q = offlineQueue(); if (!q.length) return;
  const left: any[] = [];
  for (const item of q) { try { await api(item.url, { method: "POST", body: item.body }); } catch { left.push(item); } }
  localStorage.setItem("wp_offline_posts", JSON.stringify(left));
  if (left.length < q.length) location.reload();
};
export // Live refresh (v27): refetch on window focus + every 30s while mounted, so
// views stay current without manual reloads. Cleanup is a proper function.
function useLive(fn: () => void, ms = 30000) { const ref = useRef(fn); ref.current = fn; useEffect(() => { const run = () => { try { ref.current(); } catch {} }; const onF = () => run(); window.addEventListener("focus", onF); window.addEventListener("wp-refresh", onF); const iv = setInterval(run, ms); return () => { window.removeEventListener("focus", onF); window.removeEventListener("wp-refresh", onF); clearInterval(iv); }; }, [ms]); }
const money = (n: any) => "$" + Number(n || 0).toLocaleString(undefined, { maximumFractionDigits: 0 });
// v122 design system: one monochrome line-icon set (feather-style, 1.8 stroke).
// Emoji are retired from product chrome — icons inherit currentColor.
const ICO_PATHS: Record<string, any> = {
  home: <><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /><polyline points="9 22 9 12 15 12 15 22" /></>,
  layers: <><polygon points="12 2 2 7 12 12 22 7 12 2" /><polyline points="2 17 12 22 22 17" /><polyline points="2 12 12 17 22 12" /></>,
  sun: <><circle cx="12" cy="12" r="4" /><line x1="12" y1="1" x2="12" y2="3" /><line x1="12" y1="21" x2="12" y2="23" /><line x1="4.22" y1="4.22" x2="5.64" y2="5.64" /><line x1="18.36" y1="18.36" x2="19.78" y2="19.78" /><line x1="1" y1="12" x2="3" y2="12" /><line x1="21" y1="12" x2="23" y2="12" /><line x1="4.22" y1="19.78" x2="5.64" y2="18.36" /><line x1="18.36" y1="5.64" x2="19.78" y2="4.22" /></>,
  chat: <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />,
  checksq: <><polyline points="9 11 12 14 22 4" /><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" /></>,
  target: <><circle cx="12" cy="12" r="10" /><circle cx="12" cy="12" r="6" /><circle cx="12" cy="12" r="2" /></>,
  users: <><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M23 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" /></>,
  file: <><path d="M13 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z" /><polyline points="13 2 13 9 20 9" /></>,
  pen: <path d="M17 3a2.83 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5z" />,
  briefcase: <><rect x="2" y="7" width="20" height="14" rx="2" /><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16" /></>,
  kanban: <><rect x="3" y="3" width="5.4" height="18" rx="1" /><rect x="9.6" y="3" width="5.4" height="11" rx="1" /><rect x="16.2" y="3" width="5.4" height="15" rx="1" /></>,
  calendar: <><rect x="3" y="4" width="18" height="18" rx="2" /><line x1="16" y1="2" x2="16" y2="6" /><line x1="8" y1="2" x2="8" y2="6" /><line x1="3" y1="10" x2="21" y2="10" /></>,
  monitor: <><rect x="2" y="3" width="20" height="14" rx="2" /><line x1="8" y1="21" x2="16" y2="21" /><line x1="12" y1="17" x2="12" y2="21" /></>,
  shield: <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />,
  zap: <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />,
  search: <><circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" /></>,
  chart: <><line x1="12" y1="20" x2="12" y2="10" /><line x1="18" y1="20" x2="18" y2="4" /><line x1="6" y1="20" x2="6" y2="16" /></>,
  repeat: <><polyline points="17 1 21 5 17 9" /><path d="M3 11V9a4 4 0 0 1 4-4h14" /><polyline points="7 23 3 19 7 15" /><path d="M21 13v2a4 4 0 0 1-4 4H3" /></>,
  book: <><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" /><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" /></>,
  download: <><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" y1="15" x2="12" y2="3" /></>,
  cpu: <><rect x="4" y="4" width="16" height="16" rx="2" /><rect x="9" y="9" width="6" height="6" /><line x1="9" y1="1" x2="9" y2="4" /><line x1="15" y1="1" x2="15" y2="4" /><line x1="9" y1="20" x2="9" y2="23" /><line x1="15" y1="20" x2="15" y2="23" /><line x1="20" y1="9" x2="23" y2="9" /><line x1="20" y1="14" x2="23" y2="14" /><line x1="1" y1="9" x2="4" y2="9" /><line x1="1" y1="14" x2="4" y2="14" /></>,
  sliders: <><line x1="4" y1="21" x2="4" y2="14" /><line x1="4" y1="10" x2="4" y2="3" /><line x1="12" y1="21" x2="12" y2="12" /><line x1="12" y1="8" x2="12" y2="3" /><line x1="20" y1="21" x2="20" y2="16" /><line x1="20" y1="12" x2="20" y2="3" /><line x1="1" y1="14" x2="7" y2="14" /><line x1="9" y1="8" x2="15" y2="8" /><line x1="17" y1="16" x2="23" y2="16" /></>,
  bell: <><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" /><path d="M13.73 21a2 2 0 0 1-3.46 0" /></>,
  moon: <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />,
  clock: <><circle cx="12" cy="12" r="10" /><polyline points="12 6 12 12 16 14" /></>,
  pin: <><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" /><circle cx="12" cy="10" r="3" /></>,
  square: <rect x="3" y="3" width="18" height="18" rx="3" />,
  phone: <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.79 19.79 0 0 1 2.12 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z" />,
  x: <><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></>,
  flag: <><path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z" /><line x1="4" y1="22" x2="4" y2="15" /></>,
};
function Ico({ n, s = 16 }: any) { return <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink: 0 }}>{ICO_PATHS[n] || null}</svg>; }
export const num = (n: any) => Number(n || 0).toLocaleString();
export const dt = (s: any) => s ? new Date(s).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "—";
export const dOnly = (s: any) => s ? new Date(s).toLocaleDateString() : "—";
export const Badge = ({ s }: any) => <span className={`badge b-${s}`}>{String(s || "").replaceAll("_", " ")}</span>;
export const STATES = ["NEW", "WORKING", "QUALIFIED", "PROPOSAL", "SENT", "FOLLOWUP", "WON", "LOST", "NO_RESPONSE", "UNSERVICEABLE", "JUNK", "DUPLICATE"];
export const FINALS = ["WON", "LOST", "NO_RESPONSE", "UNSERVICEABLE", "JUNK", "DUPLICATE"];
export const JOB_STAGES = ["AWAITING_SCHEDULING", "SCHEDULED", "IN_PROGRESS", "ON_HOLD", "WORK_COMPLETED", "DOCUMENTATION_PENDING", "READY_TO_INVOICE", "INVOICED", "CLOSED", "CANCELLED"];
export const BUCKETS: [string, string][] = [["new", "New"], ["working", "Working"], ["proposal", "Proposal"], ["won", "Won"], ["closed", "Closed"]];
export const BOARD_STAGES: [string, string][] = [["NEW", "New"], ["WORKING", "Working"], ["QUALIFIED", "Qualified"], ["PROPOSAL", "Proposal"], ["SENT", "Sent"], ["FOLLOWUP", "Follow-up"], ["WON", "Won"], ["CLOSED", "Closed"]];
type Nav = { view: string; leads?: any; leadId?: string };


function GoalGauge({ pct, target }: any) { const p = Math.max(0, Math.min(100, pct || 0)); const R = 74, C = Math.PI * R; const ticks = [0, 25, 50, 75, 100];
  return (<div className="gaugeWrap"><svg width="190" height="112" viewBox="0 0 190 112">
    {ticks.map(t => { const a = Math.PI * (1 - t / 100); const x1 = 95 + (R + 7) * Math.cos(a), y1 = 100 - (R + 7) * Math.sin(a), x2 = 95 + (R - 9) * Math.cos(a), y2 = 100 - (R - 9) * Math.sin(a); return <line key={t} x1={x1} y1={y1} x2={x2} y2={y2} stroke={t <= p ? "#16a34a" : "#e2e8f0"} strokeWidth="5" strokeLinecap="round" />; })}
    <path d={`M ${95 - R} 100 A ${R} ${R} 0 0 1 ${95 + R} 100`} fill="none" stroke="#eef2f7" strokeWidth="13" strokeLinecap="round" />
    <path d={`M ${95 - R} 100 A ${R} ${R} 0 0 1 ${95 + R} 100`} fill="none" stroke="#16a34a" strokeWidth="13" strokeLinecap="round" strokeDasharray={`${C * p / 100} ${C}`} style={{ transition: "stroke-dasharray 1s cubic-bezier(.22,.9,.3,1)" }} />
    <text x="95" y="82" textAnchor="middle" fontSize="30" fontWeight="800" fill="#1b1b1a">{pct === null || pct === undefined ? "—" : pct + "%"}</text>
    <text x="95" y="100" textAnchor="middle" fontSize="11.5" fill="#94a3b8">of {target}% target</text>
  </svg></div>); }
function useCountUp(target: number, dur = 750) {
  const [v, setV] = useState(0);
  useEffect(() => { let raf = 0; const t0 = performance.now(); const step = (t: number) => { const p = Math.min(1, (t - t0) / dur); setV(Math.round(target * (1 - Math.pow(1 - p, 3)))); if (p < 1) raf = requestAnimationFrame(step); }; raf = requestAnimationFrame(step); return () => cancelAnimationFrame(raf); }, [target]);
  return v;
}

export function absInvLink(inv: any): string { if (!inv?.link) return ""; return inv.link.startsWith("http") ? inv.link : location.origin + inv.link; }
let __qbStatus: Promise<any> | null = null;
function qbStatusOnce() { if (!__qbStatus) __qbStatus = api("/api/quickbooks/status").catch(() => null); return __qbStatus; }
function QbPush({ inv, onDone }: any) {
  const [conn, setConn] = useState(false);
  useEffect(() => { qbStatusOnce().then((s: any) => setConn(!!s?.connection)); }, []);
  if (!conn) return null;
  if (inv.qb_id) return <span className="tinyBadge" title={"Synced " + (inv.qb_synced_at || "")}>QBO #{inv.qb_id}</span>;
  return <button className="btn ghost small" onClick={async () => { const r: any = await api(`/api/invoices/${inv.id}/quickbooks`, { method: "POST", body: {} }); if (r?.qb_id) { toast("Pushed to QuickBooks (#" + r.qb_id + ")"); onDone && onDone(); } else toast("" + (r?.error?.message || "QuickBooks push failed")); }}>Push to QuickBooks</button>;
}
function InvoiceActions({ inv, onDone }: any) {
  const [msg, setMsg] = useState("");
  if (!inv || inv.status === "void") return null;
  const url = absInvLink(inv);
  return (<span className="rowflex" style={{ flexWrap: "wrap" }}>
    {url && <a className="btn ghost small" href={url} target="_blank" rel="noreferrer">View / pay page</a>}
    {url && <button className="btn ghost small" onClick={async () => { try { await navigator.clipboard.writeText(url); toast("Pay link copied ✓"); } catch { toast(url); } }}>Copy link</button>}
    <a className="btn ghost small" href={`/api/invoices/${inv.id}/document`}>⬇ DOCX</a>
    <button className="btn ghost small" onClick={async () => { try { const r = await api(`/api/invoices/${inv.id}/send`, { method: "POST", body: {} }); toast(r.test_mode ? "Invoice sent (test mode — recorded, not delivered) ✓" : "Invoice sent ✓"); onDone && onDone(); } catch (e: any) { setMsg(e.message); toast(e.message); } }}>Send to customer</button>
    <QbPush inv={inv} onDone={onDone} />
    {inv.sent_at && <span className="muted">sent {new Date(inv.sent_at).toLocaleDateString()}</span>}
    {msg && <span className="err">{msg}</span>}
  </span>);
}

// V39: every agenda row can be completed where it sits. The server's
// /api/calendar/complete dispatcher writes back to the master record and
// advances its workflow (visit → gate cleared, crew day → visit too,
// invoice → real payment, job → next stage, follow-up → next step).
function AgendaComplete({ u, onDone }: any) {
  const [busy, setBusy] = useState(false);
  if (!u?.ref_id && !u?.task_id) return null;
  if (u.kind === "schedule" && u.done) return <span className="tiny" style={{ color: "#157347", fontWeight: 700 }}>Done</span>;
  const LABELS: Record<string, string> = { task: "Done", callback: "Done", visit: "Visit done", schedule: "Day done", followup: "Step done", invoice: "Paid in full", doc: "Renewed", expiry: "Extend +14d" };
  let label = LABELS[u.kind] || "";
  if (u.kind === "job") label = u.stage === "SCHEDULED" ? "▶ Start work" : u.stage === "IN_PROGRESS" ? "Work done" : "";
  if (!label) return null;
  return (<button className="btn small upDone" disabled={busy} onClick={async (e) => { e.stopPropagation(); setBusy(true); try { const r = await api("/api/calendar/complete", { method: "POST", body: { kind: u.kind, ref_id: u.ref_id || u.task_id } }); toast(r.message || "Done ✓"); onDone && onDone(); } catch (err: any) { toast(err.message || "Could not complete that"); setBusy(false); } }}>{busy ? "…" : label}</button>);
}

// v75: an agenda item must explain itself. Anything booked from the inbox
// carries its source email; this detail view shows what the item is FOR
// (one-line why), the original thread, and one-tap jumps to the lead, the
// job, or the email itself — alongside the same Done action as the row.
export function openAgendaDetail(u: any) { window.dispatchEvent(new CustomEvent("wp-agenda", { detail: u })); }
function AgendaDetailModal({ u, close }: any) {
  const w = window as any;
  const whenTxt = u.date ? new Date(u.date + "T" + (u.time && u.time !== "00:00" ? u.time : "12:00") + ":00").toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: u.time && u.time !== "00:00" ? "numeric" : undefined, minute: u.time && u.time !== "00:00" ? "2-digit" : undefined }) : "";
  return (<div className="modalWrap" onClick={close}><div className="modal" style={{ maxWidth: 560 }} onClick={e => e.stopPropagation()}>
    <div className="rowflex" style={{ justifyContent: "space-between", alignItems: "flex-start" }}><h3 style={{ margin: 0, flex: 1 }}>{u.title}</h3><button className="btn ghost small" onClick={close}>✕</button></div>
    <p className="muted" style={{ margin: "6px 0 0", fontSize: 13 }}>{whenTxt}{u.sub ? ` · ${u.sub}` : ""}{u.assignee_name ? ` · with ${u.assignee_name}` : ""}</p>
    {u.why && <div style={{ background: "#f2fbf5", border: "1px solid #cdeeda", borderRadius: 10, padding: "9px 12px", marginTop: 12, fontSize: 13.5, lineHeight: 1.5 }}><b>What it's for:</b> {u.why}</div>}
    {u.thread && <div style={{ border: "1px solid #e2e8f0", borderRadius: 10, marginTop: 12, overflow: "hidden" }}>
      <div style={{ background: "#f8fafc", padding: "8px 12px", fontSize: 12.5 }} className="muted">Original email — <b style={{ color: "#334155" }}>{u.thread.from_name || u.thread.from_email}</b>{u.thread.from_email ? ` <${u.thread.from_email}>` : ""}{u.thread.received_at ? ` · ${new Date(u.thread.received_at).toLocaleString()}` : ""}</div>
      <div style={{ padding: "10px 12px" }}><b style={{ fontSize: 13.5 }}>{u.thread.subject || "(no subject)"}</b><div style={{ whiteSpace: "pre-wrap", fontSize: 13, lineHeight: 1.55, marginTop: 6, maxHeight: 260, overflowY: "auto" }}>{u.thread.body || "(no body)"}</div></div>
    </div>}
    <div className="rowflex" style={{ marginTop: 14, gap: 8, flexWrap: "wrap" }}>
      {u.lead_id && <button className="btn small" onClick={() => { w.wpOpenLead?.(u.lead_id); close(); }}>Open lead</button>}
      {u.job_id && <button className="btn small" onClick={() => { w.wpOpenJob?.(u.job_id); close(); }}>Open job</button>}
      {u.inbox_item_id && <button className="btn ghost small" onClick={() => { w.wpOpenInboxItem?.(u.inbox_item_id); close(); }}>Open email</button>}
      <span style={{ flex: 1 }} />
      <AgendaComplete u={u} onDone={close} />
    </div>
  </div></div>);
}

function FinancesStrip({ f, openLead }: any) {
  const [drillKey, setDrillKey] = useState("");
  if (!f) return null;
  // The money journey, in order — six steps from estimate to cash in hand,
  // then the two "owed to you" figures. Never blended, each one a real card
  // in the brand system, each opening its own records.
  const CARDS: [string, string, string, any, string][] = [
    ["estimated_pipeline", "target", "Estimated pipeline", f.estimated_pipeline, "Step 1 · Estimate"],
    ["proposal_value_outstanding", "file", "Proposals out", f.proposal_value_outstanding, "Step 2 · Asked"],
    ["approved_proposal_value", "checksq", "Approved", f.approved_proposal_value, "Step 3 · Approved"],
    ["signed_contract_value", "pen", "Signed contracts", f.signed_contract_value, "Step 4 · Signed"],
    ["invoiced_value", "file", "Invoiced", f.invoiced_value, "Step 5 · Billed"],
    ["collected_cash", "chart", "Collected cash", f.collected_cash, "Step 6 · In hand"],
    ["outstanding_receivables", "clock", "Receivables open", f.outstanding_receivables, "Owed to you"],
    ["overdue_receivables", "bell", "Overdue", f.overdue_receivables, "Owed · late"],
  ];
  return (<div style={{ marginTop: 14 }}>
    <div className="rowflex" style={{ justifyContent: "space-between", alignItems: "baseline", marginBottom: 10 }}>
      <h3 style={{ margin: 0, fontSize: 17 }}>Money — kept separate, on purpose</h3>
      <span className="tiny muted">Estimates are not revenue. Click any card to see the records behind it.</span>
    </div>
    <div className="finGrid">
      {CARDS.map(([key, icon, label, x, stage]) => {
        const hot = key === "overdue_receivables" && (x?.value || 0) > 0;
        const win = key === "collected_cash" && (x?.value || 0) > 0;
        return (<div key={key} className={"finCard" + (hot ? " hot" : win ? " win" : "")} role="button" tabIndex={0} title={(x?.definition || "") + " — click to see the records"} onClick={() => setDrillKey(key)} onKeyDown={e => { if (e.key === "Enter") setDrillKey(key); }}>
          <div className="finTop"><span className="finIc"><Ico n={icon} s={16} /></span><span className="finStage">{stage}</span></div>
          <div className="finLab">{label}</div>
          <div className="finVal">{money(x?.value || 0)}</div>
          <div className="finDef">{x?.definition || ""}</div>
          <div className="finGo">View records <span>→</span></div>
        </div>);
      })}
    </div>
    {drillKey && <MoneyDrill dkey={drillKey} close={() => setDrillKey("")} openLead={openLead} />}
  </div>);
}
function MoneyDrill({ dkey, close, openLead }: any) {
  const [d, setD] = useState<any>(null); const [err, setErr] = useState("");
  useEffect(() => { api("/api/finances/drill/" + dkey).then(setD).catch((e: any) => setErr(e.message)); }, [dkey]);
  const openRow = (r: any) => { if (r.kind === "job" || (r.kind !== "lead" && r.job_id)) { (window as any).wpOpenJob?.(r.job_id); close(); } else if (r.lead_id) { openLead ? openLead(r.lead_id) : (window as any).wpOpenLead?.(r.lead_id); close(); } };
  return (<div className="modalWrap" style={{ zIndex: 70 }}><div className="modal" style={{ maxWidth: 620 }}>
    <div className="rowflex" style={{ justifyContent: "space-between" }}><h3 style={{ margin: 0 }}>{d ? d.title : "Loading…"}</h3><button className="btn ghost small" onClick={close}>✕</button></div>
    {err && <div className="err" style={{ marginTop: 10 }}>{err}</div>}
    {d && <><p className="muted" style={{ margin: "6px 0" }}>{d.definition}</p>
      <div className="rowflex" style={{ margin: "4px 0 8px" }}><span style={{ fontSize: 20, fontWeight: 800 }}>{money(d.total)}</span><span className="muted">across {d.count} record{d.count === 1 ? "" : "s"} — this list is the figure, record for record.</span></div>
      {d.rows.length === 0 && <p className="muted">Nothing here yet — when a record lands in this bucket, it will appear in this list.</p>}
      <div style={{ maxHeight: 380, overflow: "auto" }}>{d.rows.map((r: any, i: number) => <div key={i} className="rowflex" onClick={() => openRow(r)} style={{ padding: "8px 6px", borderTop: "1px solid #eef2f7", cursor: (r.job_id || r.lead_id) ? "pointer" : "default", alignItems: "baseline" }}>
        <span style={{ flex: 1 }}><b>{r.title}</b><br /><span className="muted" style={{ fontSize: 12.5 }}>{r.sub}</span></span>
        <b>{money(r.amount)}</b>
        {r.kind === "invoice" && r.link && <a className="btn ghost small" href={r.link.startsWith("http") ? r.link : location.origin + r.link} target="_blank" rel="noreferrer" onClick={e => e.stopPropagation()}>Invoice</a>}
        {(r.job_id || r.lead_id) && <span className="muted">→</span>}
      </div>)}</div>
      <p className="tiny muted" style={{ marginTop: 8 }}>Click a row to open the {d.rows[0]?.kind === "invoice" ? "job" : "record"} behind it.</p></>}
  </div></div>);
}
function OnboardingCard({ go }: any) {
  const [ob, setOb] = useState<any>(null); const [hide, setHide] = useState(localStorage.getItem("wp_ob_hide") === "1");
  useEffect(() => { api("/api/onboarding").then(setOb).catch(() => {}); }, []);
  if (!ob || ob.complete || hide) return null;
  const next = ob.steps.find((x: any) => !x.done);
  return (<div className="card" style={{ borderLeft: "4px solid #0b6e3f", marginBottom: 12 }}>
    <div className="rowflex" style={{ justifyContent: "space-between" }}><b style={{ display: "inline-flex", alignItems: "center", gap: 7 }}><span style={{ color: "var(--ds-pine)", display: "inline-flex" }}><Ico n="zap" s={15} /></span>Get set up — {ob.done_count} of {ob.total} done</b><button className="btn ghost small" onClick={() => { localStorage.setItem("wp_ob_hide", "1"); setHide(true); }}>Dismiss</button></div>
    <div style={{ height: 8, background: "#e2e8f0", borderRadius: 6, margin: "8px 0" }}><div style={{ height: 8, width: Math.round(ob.done_count / ob.total * 100) + "%", background: "#0b6e3f", borderRadius: 6 }} /></div>
    {ob.steps.map((x: any) => <div key={x.key} className="rowflex" style={{ padding: "5px 0", opacity: x.done ? .65 : 1 }}><span style={{ display: "inline-flex", color: x.done ? "var(--ds-pine)" : "#b6c2b9" }}><Ico n={x.done ? "checksq" : "square"} s={15} /></span><div style={{ flex: 1 }}><b style={{ fontSize: 13.5 }}>{x.label}</b> <span className="muted" style={{ fontSize: 12 }}>— {x.hint}</span></div>{!x.done && next && x.key === next.key && <button className="btn small" onClick={() => go({ view: x.view })}>Do it →</button>}</div>)}
    <p className="muted" style={{ fontSize: 12, margin: "6px 0 0" }}>Built around one thing: your first sent proposal. Everything else can wait.</p></div>);
}

// ================= Custom Home (v59) =================
// Widget registry: every Home component declares its sizes once. New components
// register here and appear in every user's gallery without touching saved layouts.
type WSet = { key: string; label: string; options: { v: string; label: string }[]; def: string };
type WDef = { id: string; icon: string; title: string; blurb: string; defW: number; minW: number; maxW: number; group: string; multi?: boolean; settings?: WSet[] };
const ZONES: { v: string; label: string }[] = [{ v: "workspace", label: "Workspace" }, { v: "America/New_York", label: "New York" }, { v: "America/Chicago", label: "Chicago" }, { v: "America/Denver", label: "Denver" }, { v: "America/Los_Angeles", label: "Los Angeles" }, { v: "UTC", label: "UTC" }, { v: "Europe/London", label: "London" }, { v: "Asia/Karachi", label: "Karachi" }];
const GROUP_ORDER = ["Home", "Work Queue", "Leads", "Proposals", "Jobs", "Schedule & Ops", "Finances", "Inbox", "Campaigns", "Reports"];
const WIDGET_DEFS: WDef[] = [
  { id: "onboarding", icon: "zap", title: "Get set up", blurb: "Your go-live checklist with the next step. Hides itself when you're done.", defW: 12, minW: 6, maxW: 12, group: "Home" },
  { id: "setup", icon: "target", title: "Setup checklist", blurb: "The remaining setup steps that unlock the machine. Hides itself when complete.", defW: 8, minW: 4, maxW: 12, group: "Home" },
  { id: "stat_pipeline", icon: "chart", title: "Open pipeline", blurb: "Qualified → sent pipeline value, straight from your live leads.", defW: 3, minW: 2, maxW: 6, group: "Home" },
  { id: "stat_proposals", icon: "file", title: "Proposals this week", blurb: "Sent vs built this week — the North Star, with test-mode honesty.", defW: 3, minW: 2, maxW: 6, group: "Home" },
  { id: "stat_fpar", icon: "checksq", title: "First-pass approval", blurb: "Your approval rate against the 90% target.", defW: 3, minW: 2, maxW: 6, group: "Home" },
  { id: "stat_won", icon: "target", title: "Won value", blurb: "Lifetime won value and deal count.", defW: 3, minW: 2, maxW: 6, group: "Home" },
  { id: "finances", icon: "chart", title: "Money — five figures", blurb: "Pipeline, proposals, signed, invoiced, collected — never blended, every figure drills in.", defW: 8, minW: 4, maxW: 12, group: "Home" },
  { id: "goal", icon: "target", title: "Goal — first-pass approval", blurb: "The gauge: approvals without changes against the 90% goal.", defW: 4, minW: 3, maxW: 8, group: "Home" },
  { id: "agent", icon: "cpu", title: "Workpile Agent", blurb: "What the agent did, what's armed, and one-tap triage of untouched leads.", defW: 8, minW: 4, maxW: 12, group: "Home" },
  { id: "calendar", icon: "calendar", title: "Calendar", blurb: "Visits, crew, tasks, callbacks and due dates with one-tap completion.", defW: 4, minW: 3, maxW: 8, group: "Home" },
  { id: "activity", icon: "chart", title: "Activity", blurb: "Every action the team and the agent took, per day — 14 or 30 days.", defW: 8, minW: 4, maxW: 12, group: "Home" },
  { id: "quicklinks", icon: "zap", title: "Quick links", blurb: "Today's plan, follow-ups, the backlog, approvals and reports.", defW: 4, minW: 3, maxW: 8, group: "Home" },
  { id: "recent", icon: "users", title: "Recently assigned", blurb: "The newest leads, their owners and AI scores.", defW: 8, minW: 4, maxW: 12, group: "Home" },
  { id: "periods", icon: "chart", title: "This week vs last week", blurb: "Leads, proposals, wins, jobs and signed value — this week against last.", defW: 4, minW: 3, maxW: 12, group: "Home" },
  { id: "clock", icon: "clock", title: "Clock", blurb: "Time in three styles — Analog Pine, Digital Paper, Digital Midnight. Add several: one per timezone your team works in.", defW: 3, minW: 3, maxW: 6, group: "Home", multi: true, settings: [{ key: "style", label: "Style", def: "analog", options: [{ v: "analog", label: "Analog" }, { v: "paper", label: "Paper" }, { v: "midnight", label: "Midnight" }] }, { key: "zone", label: "Zone", def: "workspace", options: ZONES }] },
  { id: "wq_queue", icon: "zap", title: "Queue — worst first", blurb: "The Work Queue's top items right here: failed handoffs, expiring docs, approvals, callbacks — worst first.", defW: 8, minW: 4, maxW: 12, group: "Work Queue", multi: true, settings: [{ key: "contains", label: "Show", def: "all", options: [{ v: "all", label: "Everything" }, { v: "approval", label: "Approvals" }, { v: "handoff_failed", label: "Failed handoffs" }, { v: "lead_untouched", label: "Untouched leads" }, { v: "paperwork", label: "Paperwork & docs" }] }] },
  { id: "wq_approvals", icon: "checksq", title: "Approvals inbox", blurb: "Proposals waiting on a decision — approve them from Home, exactly like the Approvals page.", defW: 8, minW: 4, maxW: 12, group: "Work Queue" },
  { id: "leads_pipeline", icon: "chart", title: "Pipeline by stage", blurb: "Lead counts and value at every stage, live from the same metrics as Reports.", defW: 4, minW: 3, maxW: 8, group: "Leads" },
  { id: "leads_recent", icon: "users", title: "Recent leads", blurb: "The newest leads across the whole pipeline — tap one to open it.", defW: 8, minW: 4, maxW: 12, group: "Leads", multi: true, settings: [{ key: "bucket", label: "Bucket", def: "all", options: [{ v: "all", label: "All leads" }, { v: "new", label: "New" }, { v: "working", label: "Working" }, { v: "proposal", label: "Proposal" }, { v: "won", label: "Won" }, { v: "closed", label: "Closed" }] }] },
  { id: "leads_dupes", icon: "repeat", title: "Duplicates waiting", blurb: "Possible duplicate leads the de-dupe found, waiting for a merge decision.", defW: 4, minW: 3, maxW: 6, group: "Leads" },
  { id: "prop_awaiting", icon: "file", title: "Awaiting signature", blurb: "Proposals sent and waiting on the customer's signature, oldest first.", defW: 8, minW: 4, maxW: 12, group: "Proposals" },
  { id: "jobs_active", icon: "kanban", title: "Active jobs", blurb: "Jobs in flight with their stage and value — tap to open the job.", defW: 8, minW: 4, maxW: 12, group: "Jobs", multi: true, settings: [{ key: "stage", label: "Stage", def: "all", options: [{ v: "all", label: "All active" }, { v: "scheduled", label: "Scheduled" }, { v: "active", label: "In progress" }, { v: "finishing", label: "Finishing" }] }] },
  { id: "inspections_kpi", icon: "search", title: "Inspections", blurb: "Today's inspections, reviews waiting, overdue, open corrective actions and the 30-day pass rate.", defW: 6, minW: 4, maxW: 12, group: "Jobs" },
  { id: "sched_agenda", icon: "calendar", title: "Today's agenda", blurb: "Everything scheduled for today — visits, crew, tasks, callbacks, due dates.", defW: 4, minW: 3, maxW: 8, group: "Schedule & Ops", multi: true, settings: [{ key: "day", label: "Day", def: "today", options: [{ v: "today", label: "Today" }, { v: "tomorrow", label: "Tomorrow" }] }] },
  { id: "ops_visits", icon: "pin", title: "Site visits — upcoming", blurb: "The next scheduled site visits, straight from the one shared visit record.", defW: 4, minW: 3, maxW: 8, group: "Schedule & Ops" },
  { id: "fin_overdue", icon: "bell", title: "Overdue receivables", blurb: "Invoices past due with the exact open balance — the same figures as Money.", defW: 8, minW: 4, maxW: 12, group: "Finances" },
  { id: "fin_ar", icon: "chart", title: "Receivables open", blurb: "Every open invoice balance, oldest due first.", defW: 8, minW: 4, maxW: 12, group: "Finances" },
  { id: "fin_payments", icon: "chart", title: "Recent payments", blurb: "The latest money in — deposits, invoice payments and refunds, netted honestly.", defW: 8, minW: 4, maxW: 12, group: "Finances" },
  { id: "inbox_recent", icon: "chat", title: "Inbox — needs attention", blurb: "The Inbox's priority order: urgent and overdue first, replies already labeled.", defW: 8, minW: 4, maxW: 12, group: "Inbox", multi: true, settings: [{ key: "show", label: "Show", def: "all", options: [{ v: "all", label: "Everything" }, { v: "overdue", label: "Overdue only" }] }] },
  { id: "camp_perf", icon: "zap", title: "Campaign performance", blurb: "Campaigns with their leads, wins, pipeline and revenue.", defW: 8, minW: 4, maxW: 12, group: "Campaigns" },
  { id: "demand_gap", icon: "search", title: "Demand gap", blurb: "Services customers ask for that you don't sell yet — and what they're worth.", defW: 4, minW: 3, maxW: 8, group: "Reports" },
  { id: "dash_insights", icon: "cpu", title: "AI insights", blurb: "The AI's top observations from your live data — dupes, stale leads, leaks.", defW: 12, minW: 6, maxW: 12, group: "Home" },
  { id: "dash_funnel", icon: "chart", title: "Pipeline funnel", blurb: "Lead counts at every stage with click-through to the filtered list.", defW: 6, minW: 3, maxW: 12, group: "Reports" },
  { id: "dash_approvals", icon: "pen", title: "Approvals waiting", blurb: "What's sitting in the approvals inbox right now, with tier and age.", defW: 6, minW: 3, maxW: 12, group: "Reports" },
  { id: "dash_series", icon: "chart", title: "Last 14 days — new vs won", blurb: "Daily new leads against wins for the last two weeks.", defW: 6, minW: 4, maxW: 12, group: "Reports" },
  { id: "dash_service", icon: "kanban", title: "By service", blurb: "Leads, wins and value per service line — click through to the list.", defW: 6, minW: 4, maxW: 12, group: "Reports" },
  { id: "dash_team", icon: "target", title: "Team leaderboard", blurb: "Active, won and lost per owner, plus field-report compliance.", defW: 6, minW: 4, maxW: 12, group: "Reports" },
  { id: "dash_events", icon: "zap", title: "Recent activity", blurb: "The latest events across every lead — stage moves, wins, submissions.", defW: 6, minW: 4, maxW: 12, group: "Reports" },
];
const DEF_BY_ID = new Map(WIDGET_DEFS.map(d => [d.id, d]));
// ---- Coordinate grid engine (v64) ----
// Free placement on a 12-column grid: every item carries x/y/w plus a height
// in row units (1 unit = 10px row + 16px gap = 26px pitch). Heights seed from
// DEF_H estimates and are corrected by live measurement; vertical compaction
// (gravity) pulls every component up into the space beneath shorter ones, so
// no dead space survives next to a tall neighbour.
const DEF_H: Record<string, number> = { onboarding: 15, setup: 13, stat_pipeline: 6, stat_proposals: 6, stat_fpar: 6, stat_won: 6, finances: 14, goal: 12, agent: 13, calendar: 19, activity: 10, quicklinks: 11, recent: 15, periods: 10, clock: 11, wq_queue: 14, wq_approvals: 13, leads_pipeline: 13, leads_recent: 14, leads_dupes: 8, prop_awaiting: 14, jobs_active: 14, sched_agenda: 14, ops_visits: 12, fin_overdue: 14, fin_ar: 14, fin_payments: 14, inbox_recent: 14, camp_perf: 12, demand_gap: 11, dash_insights: 10, dash_funnel: 16, dash_approvals: 10, dash_series: 10, dash_service: 13, dash_team: 12, dash_events: 14, inspections_kpi: 15 };
const hFromPx = (px: number) => Math.max(2, Math.ceil((px + 16) / 26));
const rectOverlap = (a: any, b: any) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
function compactLayout(list: any[], lockIid?: string): any[] {
  const placed: any[] = [];
  const locked = lockIid ? list.filter(i => i.iid === lockIid).map(i => ({ ...i })) : [];
  placed.push(...locked);
  const rest = list.filter(i => i.iid !== lockIid).map(i => ({ ...i })).sort((a, b) => (a.y - b.y) || (a.x - b.x));
  for (const it of rest) { let y = 0; while (placed.some(p => rectOverlap({ ...it, y }, p))) y++; it.y = y; placed.push(it); }
  const byIid = new Map(placed.map(p => [p.iid, p]));
  return list.map(it => byIid.get(it.iid) || it);
}
function packLayout(list: any[]): any[] {
  const placed: any[] = []; const out: any[] = [];
  for (const raw of list) {
    const it = { ...raw, h: raw.h || DEF_H[raw.wid] || 10 };
    let done = false;
    for (let y = 0; !done; y++) for (let x = 0; x + it.w <= 12 && !done; x++) { const cand = { ...it, x, y }; if (!placed.some(p => rectOverlap(cand, p))) { placed.push(cand); out.push(cand); done = true; } }
  }
  return out;
}
const ensureCoords = (list: any[]): any[] => list.every(it => typeof it.x === "number" && typeof it.y === "number") ? list.map(it => ({ ...it, h: it.h || DEF_H[it.wid] || 10 })) : packLayout(list);
// The default layout IS today's Home — same components, same order. Customization is opt-in.
const DEFAULT_LAYOUT: any[] = [
  { wid: "onboarding", w: 12 }, { wid: "stat_pipeline", w: 3 }, { wid: "stat_proposals", w: 3 }, { wid: "stat_fpar", w: 3 }, { wid: "stat_won", w: 3 },
  { wid: "setup", w: 8 }, { wid: "goal", w: 4 }, { wid: "finances", w: 8 }, { wid: "calendar", w: 4 },
  { wid: "agent", w: 8 }, { wid: "quicklinks", w: 4 }, { wid: "activity", w: 8 }, { wid: "periods", w: 4 }, { wid: "recent", w: 8 },
  { wid: "dash_insights", w: 12 }, { wid: "dash_funnel", w: 6 }, { wid: "dash_approvals", w: 6 }, { wid: "dash_series", w: 6 },
  { wid: "dash_service", w: 6 }, { wid: "dash_team", w: 6 }, { wid: "dash_events", w: 6 },
].map(x => ({ ...x, iid: x.wid }));
const healLayout = (raw: any): any[] => {
  if (!Array.isArray(raw)) return DEFAULT_LAYOUT.map(x => ({ ...x }));
  const out: any[] = []; const widCount = new Map<string, number>(); const seenIid = new Set<string>();
  for (const it of raw) {
    if (!it || typeof it !== "object") continue;
    const def = DEF_BY_ID.get(String(it.wid || ""));
    if (!def) continue;
    const n = (widCount.get(def.id) || 0) + 1;
    if (!def.multi && n > 1) continue; // singletons: first instance wins, as v59/v60
    widCount.set(def.id, n);
    let iid = typeof it.iid === "string" && /^[A-Za-z0-9_#-]{1,80}$/.test(it.iid) ? it.iid : "";
    if (!iid || seenIid.has(iid)) iid = n === 1 ? def.id : `${def.id}#${n}`;
    while (seenIid.has(iid)) iid = iid + "x";
    seenIid.add(iid);
    const w = Math.max(def.minW, Math.min(def.maxW, Math.round(Number(it.w) || def.defW)));
    const cx = Math.round(Number(it.x)), cy = Math.round(Number(it.y)), ch = Math.round(Number(it.h));
    const coords = Number.isFinite(cx) && Number.isFinite(cy) && cx >= 0 && cx <= 11 && cy >= 0 ? { x: Math.min(cx, 12 - w), y: cy, ...(Number.isFinite(ch) && ch >= 2 ? { h: ch } : {}) } : {};
    out.push({ iid, wid: def.id, w, ...coords, ...(it.settings && typeof it.settings === "object" ? { settings: it.settings } : {}) });
  }
  return out;
};

function ClockWidget({ settings, tz }: any) {
  const style = (settings && settings.style) || "analog";
  const [nowT, setNowT] = useState(() => new Date());
  useEffect(() => { const iv = setInterval(() => { setNowT(new Date()); }, 1000); return () => clearInterval(iv); }, []);
  const zone = (settings && settings.zone && settings.zone !== "workspace") ? settings.zone : (tz || (typeof Intl !== "undefined" ? Intl.DateTimeFormat().resolvedOptions().timeZone : "UTC") || "UTC");
  const parts: Record<string, string> = {};
  try { for (const p of new Intl.DateTimeFormat("en-US", { timeZone: zone, hour12: false, hour: "numeric", minute: "numeric", second: "numeric" }).formatToParts(nowT)) parts[p.type] = p.value; } catch { /* bad tz falls back below */ }
  const hh = Number(parts.hour || nowT.getHours()) % 24, mm = Number(parts.minute || nowT.getMinutes()), ss = Number(parts.second || nowT.getSeconds());
  const city = zone.split("/").pop()?.replaceAll("_", " ") || zone;
  const dateLine = (() => { try { return new Intl.DateTimeFormat("en-US", { timeZone: zone, weekday: "short", month: "short", day: "numeric" }).format(nowT); } catch { return nowT.toDateString(); } })();
  const dig = `${((hh + 11) % 12) + 1}:${String(mm).padStart(2, "0")}:${String(ss).padStart(2, "0")} ${hh >= 12 ? "PM" : "AM"}`;
  const hA = (hh % 12) * 30 + mm * 0.5, mA = mm * 6 + ss * 0.1, sA = ss * 6;
  return (<div className={"card clockW" + (style === "midnight" ? " dark" : "")} style={{ height: "100%", display: "flex", flexDirection: "column" }}>
    <h4 className="clockH">Local time · {city}</h4>
    {style === "analog" ? (<div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "6px 0 2px" }}>
      <svg width="104" height="104" viewBox="0 0 104 104"><circle cx="52" cy="52" r="48" fill="#0E5C3A" /><circle cx="52" cy="52" r="44" fill="#fff" /><g stroke="#101613" strokeWidth="2.5"><line x1="52" y1="10" x2="52" y2="16" /><line x1="52" y1="88" x2="52" y2="94" /><line x1="10" y1="52" x2="16" y2="52" /><line x1="88" y1="52" x2="94" y2="52" /></g><g transform={`rotate(${hA} 52 52)`}><line x1="52" y1="52" x2="52" y2="31" stroke="#101613" strokeWidth="4.5" strokeLinecap="round" /></g><g transform={`rotate(${mA} 52 52)`}><line x1="52" y1="52" x2="52" y2="22" stroke="#101613" strokeWidth="3.2" strokeLinecap="round" /></g><g transform={`rotate(${sA} 52 52)`}><line x1="52" y1="58" x2="52" y2="18" stroke="#22C55E" strokeWidth="1.8" strokeLinecap="round" /></g><circle cx="52" cy="52" r="3.6" fill="#0E5C3A" /></svg>
      <div className="clockD">{dateLine}</div></div>)
    : (<div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "10px 0 4px" }}>
      <div className="clockDig">{dig}</div><div className="clockD">{dateLine} · {city}</div></div>)}
  </div>);
}

// ---- Cross-module widgets (v60, Phase 2) ----
// Each widget fetches the SAME endpoint its module page uses and acts through
// the SAME routes — the topic bus (api() -> wp-refresh) keeps Home and the
// module in lock-step. A 403 from the endpoint hides the widget for that user:
// arrangement never widens access.
function useWData(path: string, onForbidden?: () => void) {
  const [data, setData] = useState<any>(null); const [err, setErr] = useState("");
  const fbRef = useRef(onForbidden); fbRef.current = onForbidden;
  const load = () => { api(path).then((r: any) => { setData(r); setErr(""); }).catch((e: any) => { const msg = String(e?.message || e); if (msg === "money_denied" || msg === "forbidden" || msg === "module_denied" || msg === "HTTP 403") fbRef.current?.(); setErr(msg); }); };
  useEffect(() => { load(); }, [path]);
  useLive(load);
  return { data, err, load };
}
const WShell = ({ icon, title, sub, onAll, children }: any) => (<div className="card" style={{ height: "100%" }}><h3 style={{ marginTop: 0, fontSize: 15, display: "flex", alignItems: "center", gap: 7 }}><span style={{ color: "var(--ds-pine)", display: "inline-flex" }}><Ico n={icon} s={15} /></span>{title}{onAll && <span className="more" onClick={onAll}>View all →</span>}</h3>{sub && <p className="muted" style={{ fontSize: 12.5, margin: "-6px 0 6px" }}>{sub}</p>}{children}</div>);
const WLoad = () => <p className="muted" style={{ fontSize: 13 }}>Loading…</p>;
const WErr = () => <p className="muted" style={{ fontSize: 13 }}>Couldn't load just now — it retries automatically on the next refresh.</p>;
const asArr = (r: any): any[] => Array.isArray(r) ? r : (r?.items || r?.rows || []);

function WQueue({ go, openLead, onForbidden, settings }: any) {
  const { data, err } = useWData("/api/queue", onForbidden);
  const contains = (settings && settings.contains) || "all";
  const matchQ = (q: any) => contains === "all" ? true : contains === "paperwork" ? ["paperwork", "doc_expiring"].includes(q.type) : q.type === contains;
  const matched = asArr(data).filter(matchQ);
  const items = matched.slice(0, 6);
  return (<WShell icon="zap" title="Queue — worst first" sub={contains !== "all" ? "Showing: " + contains.replaceAll("_", " ") : undefined} onAll={() => go({ view: "queue" })}>
    {!data && !err && <WLoad />}{err && <WErr />}
    {data && items.length === 0 && <p className="muted" style={{ fontSize: 13 }}>{contains === "all" ? "Queue is clear — nothing needs attention." : "Nothing of this kind in the queue right now."}</p>}
    {items.map((q: any) => <div className="wRow" key={q.id} onClick={() => q.type === "approval" ? go({ view: "approvals" }) : q.lead_id ? openLead(q.lead_id) : go({ view: "queue" })}><span className="wScore">{Math.round(q.score || 0)}</span><span style={{ flex: 1, minWidth: 0 }}><b style={{ fontSize: 13.5 }}>{q.title}</b><div className="muted" style={{ fontSize: 12 }}>{q.subtitle}</div></span><span className="muted" style={{ fontSize: 12 }}>{q.age_hours ? q.age_hours + "h" : ""}</span></div>)}
    {data && contains === "all" && (data.total || 0) > 6 && <p className="muted" style={{ fontSize: 12, marginTop: 6 }}>+{data.total - 6} more in the Queue →</p>}
    {data && contains !== "all" && matched.length > 6 && <p className="muted" style={{ fontSize: 12, marginTop: 6 }}>+{matched.length - 6} more like this in the Queue →</p>}
  </WShell>);
}
function WApprovals({ go, openLead, toast, onForbidden }: any) {
  const { data, err, load } = useWData("/api/approvals", onForbidden);
  const rows = asArr(data).slice(0, 5);
  const decide = async (a: any) => { try { await api(`/api/approvals/${a.id}/decide`, { method: "POST", body: { decision: "approved" } }); toast("Approved — " + (a.contact_name || "proposal")); load(); } catch (e: any) { toast(String(e?.message || e)); } };
  return (<WShell icon="checksq" title="Approvals inbox" onAll={() => go({ view: "approvals" })}>
    {!data && !err && <WLoad />}{err && <WErr />}
    {data && rows.length === 0 && <p className="muted" style={{ fontSize: 13 }}>Nothing waiting — approvals land here the moment the agent or the team submits one.</p>}
    {rows.map((a: any) => <div className="wRow" key={a.id}><span style={{ flex: 1, minWidth: 0, cursor: "pointer" }} onClick={() => a.lead_id && openLead(a.lead_id)}><b style={{ fontSize: 13.5 }}>{a.contact_name || "Lead"}</b><div className="muted" style={{ fontSize: 12 }}>{a.service_requested} · {money(a.proposal?.total ?? a.est_value)}{a.ready === false ? " · checks missing" : ""}</div></span><button className="btn small" onClick={() => decide(a)}>Approve</button><button className="btn ghost small" onClick={() => go({ view: "approvals" })}>Review</button></div>)}
  </WShell>);
}
function WLeadsPipeline({ d, go }: any) {
  const funnel = (d && d.funnel) || [];
  const maxV = Math.max(1, ...funnel.map((f: any) => f.value || 0));
  return (<WShell icon="chart" title="Pipeline by stage" onAll={() => go({ view: "leads" })}>
    {funnel.length === 0 && <WLoad />}
    {funnel.map((f: any) => <div className="wRow" key={f.state} onClick={() => go({ view: "leads" })}><span style={{ width: 86, fontSize: 12.5, fontWeight: 600 }}>{String(f.state).replaceAll("_", " ")}</span><span className="wBar2"><span style={{ width: Math.max(3, Math.round(100 * (f.value || 0) / maxV)) + "%" }} /></span><span style={{ fontSize: 12.5 }}><b>{f.count}</b> · {money(f.value)}</span></div>)}
  </WShell>);
}
function WLeadsRecent({ go, openLead, onForbidden, settings }: any) {
  const { data, err } = useWData("/api/leads", onForbidden);
  const bucket = (settings && settings.bucket) || "all";
  const BST: Record<string, string[]> = { new: ["NEW"], working: ["WORKING", "QUALIFIED"], proposal: ["PROPOSAL", "SENT", "FOLLOWUP"], won: ["WON"], closed: ["LOST", "NO_RESPONSE", "UNSERVICEABLE", "JUNK", "DUPLICATE"] };
  const rows = asArr(data).filter((l: any) => bucket === "all" || (BST[bucket] || []).includes(l.state)).slice(0, 6);
  return (<WShell icon="users" title="Recent leads" sub={bucket !== "all" ? "Bucket: " + bucket : undefined} onAll={() => go({ view: "leads" })}>
    {!data && !err && <WLoad />}{err && <WErr />}
    {data && rows.length === 0 && <p className="muted" style={{ fontSize: 13 }}>{bucket === "all" ? "No leads yet." : "No " + bucket + " leads right now."}</p>}
    {rows.map((l: any) => <div className="wRow" key={l.id} onClick={() => openLead(l.id)}><span style={{ flex: 1, minWidth: 0 }}><b style={{ fontSize: 13.5 }}>{l.contact_name || "—"}</b><div className="muted" style={{ fontSize: 12 }}>{l.service_requested} · {money(l.est_value)}</div></span><span className="st info">{String(l.state || "").replaceAll("_", " ")}</span></div>)}
  </WShell>);
}
function WLeadsDupes({ go, onForbidden }: any) {
  const { data, err } = useWData("/api/leads?state=DUPLICATE", onForbidden);
  const n = asArr(data).length;
  return (<WShell icon="repeat" title="Duplicates waiting">
    {!data && !err && <WLoad />}{err && <WErr />}
    {data && (n === 0 ? <p className="muted" style={{ fontSize: 13 }}>No duplicates waiting — the pipeline is clean.</p> : <div style={{ cursor: "pointer" }} onClick={() => go({ view: "leads", leads: { bucket: "closed" } })}><div style={{ fontSize: 30, fontWeight: 800 }}>{n}</div><p className="muted" style={{ fontSize: 12.5 }}>possible duplicate{n === 1 ? "" : "s"} found by de-dupe — review and merge →</p></div>)}
  </WShell>);
}
function WPropAwaiting({ go, openLead, onForbidden }: any) {
  const { data, err } = useWData("/api/proposals", onForbidden);
  const rows = asArr(data).filter((p: any) => p.status === "sent").slice(0, 6);
  return (<WShell icon="file" title="Awaiting signature" onAll={() => go({ view: "proposals" })}>
    {!data && !err && <WLoad />}{err && <WErr />}
    {data && rows.length === 0 && <p className="muted" style={{ fontSize: 13 }}>Nothing out for signature right now.</p>}
    {rows.map((p: any) => <div className="wRow" key={p.id} onClick={() => p.lead_id && openLead(p.lead_id)}><span style={{ flex: 1, minWidth: 0 }}><b style={{ fontSize: 13.5 }}>{p.contact_name || "Customer"}</b><div className="muted" style={{ fontSize: 12 }}>{p.quote_no ? p.quote_no + " · " : p.number ? "PROP-" + p.number + " · " : ""}{p.service_requested} · sent {String(p.sent_at || p.created_at || "").slice(0, 10)}</div></span><b style={{ fontSize: 13.5 }}>{money(p.total)}</b></div>)}
  </WShell>);
}
function WJobsActive({ go, onForbidden, settings }: any) {
  const { data, err } = useWData("/api/jobs", onForbidden);
  const stage = (settings && settings.stage) || "all";
  const SG: Record<string, string[]> = { scheduled: ["AWAITING_SCHEDULING", "SCHEDULED"], active: ["IN_PROGRESS", "ON_HOLD"], finishing: ["WORK_COMPLETED", "DOCUMENTATION_PENDING", "READY_TO_INVOICE", "INVOICED"] };
  const rows = asArr(data).filter((j: any) => !["CLOSED", "CANCELLED"].includes(j.stage)).filter((j: any) => stage === "all" || (SG[stage] || []).includes(j.stage)).slice(0, 6);
  const open = (j: any) => { const w = window as any; if (w.wpOpenJob) w.wpOpenJob(j.id); else go({ view: "projects" }); };
  return (<WShell icon="kanban" title="Active jobs" sub={stage !== "all" ? "Stage: " + stage : undefined} onAll={() => go({ view: "projects" })}>
    {!data && !err && <WLoad />}{err && <WErr />}
    {data && rows.length === 0 && <p className="muted" style={{ fontSize: 13 }}>{stage === "all" ? "No active jobs — won proposals become jobs automatically." : "No jobs at this stage right now."}</p>}
    {rows.map((j: any) => <div className="wRow" key={j.id} onClick={() => open(j)}><span style={{ flex: 1, minWidth: 0 }}><b style={{ fontSize: 13.5 }}>{j.contact_name || j.service_requested || "Job"}</b><div className="muted" style={{ fontSize: 12 }}>{j.service_requested || ""}</div></span><span className="st info">{String(j.stage || "").replaceAll("_", " ")}</span><b style={{ fontSize: 13 }}>{money(j.value)}</b></div>)}
  </WShell>);
}
function WSchedAgenda({ go, openLead, onForbidden, settings }: any) {
  const day = (settings && settings.day) || "today";
  const d0 = new Date(); if (day === "tomorrow") d0.setDate(d0.getDate() + 1);
  const dstr = d0.toISOString().slice(0, 10);
  const { data, err } = useWData(`/api/calendar?from=${dstr}&to=${dstr}`, onForbidden);
  const evs = asArr(data?.events || data).filter((e: any) => e.date === dstr).slice(0, 7);
  return (<WShell icon="calendar" title={day === "tomorrow" ? "Tomorrow's agenda" : "Today's agenda"} onAll={() => (window as any).wpGoTab?.("planner", "calendar")}>
    {!data && !err && <WLoad />}{err && <WErr />}
    {data && evs.length === 0 && <p className="muted" style={{ fontSize: 13 }}>{day === "tomorrow" ? "Nothing scheduled tomorrow." : "Nothing scheduled today."}</p>}
    {evs.map((e: any, i: number) => <div className="wRow" key={i} onClick={() => (e.why || e.thread) ? openAgendaDetail(e) : (e.lead_id && openLead(e.lead_id))}><span className="muted" style={{ fontSize: 12, width: 42 }}>{e.time && e.time !== "00:00" ? e.time : "—"}</span><span style={{ flex: 1, minWidth: 0 }}><b style={{ fontSize: 13.5 }}>{e.title}</b>{e.why && <div className="agWhyLine">{e.why}</div>}<div className="muted" style={{ fontSize: 12 }}>{e.sub}</div></span></div>)}
  </WShell>);
}
function WOpsVisits({ go, openLead, onForbidden }: any) {
  const { data, err } = useWData("/api/ops", onForbidden);
  const rows = asArr(data?.site_visits).slice(0, 6);
  return (<WShell icon="pin" title="Site visits — upcoming" onAll={() => go({ view: "ops" })}>
    {!data && !err && <WLoad />}{err && <WErr />}
    {data && rows.length === 0 && <p className="muted" style={{ fontSize: 13 }}>No visits scheduled.</p>}
    {rows.map((v: any) => <div className="wRow" key={v.id} onClick={() => v.lead_id && openLead(v.lead_id)}><span style={{ flex: 1, minWidth: 0 }}><b style={{ fontSize: 13.5 }}>{v.service_requested || "Site visit"}</b><div className="muted" style={{ fontSize: 12 }}>{dt(v.scheduled_at)}{v.address ? " · " + v.address : ""}</div></span><span className="st warn">scheduled</span></div>)}
  </WShell>);
}
function WFinDrill({ dkey, icon, title, go, openLead, onForbidden }: any) {
  const { data, err } = useWData(`/api/finances/drill/${dkey}`, onForbidden);
  const rows = asArr(data?.rows).slice(0, 6);
  return (<WShell icon={icon} title={title} onAll={() => go({ view: "finances" })}>
    {!data && !err && <WLoad />}{err && <WErr />}
    {data && (<>
      <div style={{ display: "flex", alignItems: "baseline", gap: 8, marginBottom: 4 }}><span style={{ fontSize: 24, fontWeight: 800 }}>{money(data.total)}</span><span className="muted" style={{ fontSize: 12.5 }}>{data.count} open · {data.definition || ""}</span></div>
      {rows.length === 0 && <p className="muted" style={{ fontSize: 13 }}>All clear — nothing here.</p>}
      {rows.map((r: any, i: number) => <div className="wRow" key={i} onClick={() => r.lead_id && openLead(r.lead_id)}><span style={{ flex: 1, minWidth: 0 }}><b style={{ fontSize: 13.5 }}>{r.title}</b><div className="muted" style={{ fontSize: 12 }}>{r.sub}</div></span><b style={{ fontSize: 13 }}>{money(r.amount)}</b></div>)}
    </>)}
  </WShell>);
}
function WInboxRecent({ go, openLead, onForbidden, settings }: any) {
  const { data, err } = useWData("/api/inbox", onForbidden);
  const show = (settings && settings.show) || "all";
  const rows = asArr(data).filter((r: any) => (r.status || "open") === "open").filter((r: any) => show === "all" || r.overdue).slice(0, 6);
  return (<WShell icon="chat" title="Inbox — needs attention" sub={show === "overdue" ? "Overdue only" : undefined} onAll={() => go({ view: "inbox" })}>
    {!data && !err && <WLoad />}{err && <WErr />}
    {data && rows.length === 0 && <p className="muted" style={{ fontSize: 13 }}>{show === "overdue" ? "Nothing overdue — inbox is healthy." : "Inbox zero."}</p>}
    {rows.map((r: any) => <div className="wRow" key={r.id} onClick={() => r.lead_id ? openLead(r.lead_id) : go({ view: "inbox" })}><span style={{ flex: 1, minWidth: 0 }}><b style={{ fontSize: 13.5 }}>{r.subject || r.from_name || r.from_email || "Message"}</b><div className="muted" style={{ fontSize: 12 }}>{r.from_name || r.from_email || ""}{r.snippet ? " · " + String(r.snippet).slice(0, 60) : ""}</div></span>{r.reply_label && <span className="tinyBadge" style={{ background: "#e7f6ec", color: "#0E5C3A" }}>{String(r.reply_label).replaceAll("_", " ")}</span>}{r.overdue && <span className="tinyBadge" style={{ background: "#fde8e8", color: "#b3261e" }}>overdue</span>}</div>)}
  </WShell>);
}
function WCampaigns({ go, onForbidden }: any) {
  const { data, err } = useWData("/api/campaigns", onForbidden);
  const rows = asArr(data).slice(0, 5);
  return (<WShell icon="zap" title="Campaign performance" onAll={() => go({ view: "campaigns" })}>
    {!data && !err && <WLoad />}{err && <WErr />}
    {data && rows.length === 0 && <p className="muted" style={{ fontSize: 13 }}>No campaigns yet — playbooks create them automatically.</p>}
    {rows.map((c: any) => { const st = c.stats || {}; return (<div className="wRow" key={c.id} onClick={() => go({ view: "campaigns" })}><span style={{ flex: 1, minWidth: 0 }}><b style={{ fontSize: 13.5 }}>{c.name}</b><div className="muted" style={{ fontSize: 12 }}>{st.leads ?? st.members ?? 0} leads · {st.won ?? 0} won{st.revenue ? " · " + money(st.revenue) + " revenue" : ""}</div></span><span className="muted" style={{ fontSize: 12 }}>{c.status}</span></div>); })}
  </WShell>);
}
function WDemandGap({ go, onForbidden }: any) {
  const { data, err } = useWData("/api/demand-gap", onForbidden);
  const rows = asArr(data).slice(0, 5);
  return (<WShell icon="search" title="Demand gap" sub="Asked for, not in your catalog" onAll={() => go({ view: "demand" })}>
    {!data && !err && <WLoad />}{err && <WErr />}
    {data && rows.length === 0 && <p className="muted" style={{ fontSize: 13 }}>No unmet demand detected — every ask maps to your catalog.</p>}
    {rows.map((r: any, i: number) => <div className="wRow" key={i} onClick={() => go({ view: "demand" })}><span style={{ flex: 1, minWidth: 0 }}><b style={{ fontSize: 13.5 }}>{r.service}</b><div className="muted" style={{ fontSize: 12 }}>{r.count ?? r.leads?.length ?? r.items?.length ?? ""} requests</div></span><b style={{ fontSize: 13 }}>{r.est_revenue ? money(r.est_revenue) : ""}</b></div>)}
  </WShell>);
}

function HomeDash({ go, openLead, m, d }: any) {
  const [home, setHome] = useState<any>(null); const [ins, setIns] = useState<any[]>([]);
  const reloadHome = () => { api("/api/home").then(setHome).catch(() => {}); };
  const [runOpen, setRunOpen] = useState(false); const [toasts, setToasts] = useState<any[]>([]); const [actRange, setActRange] = useState(30);
  const [calDay, setCalDay] = useState(new Date().toISOString().slice(0, 10)); const [calDone, setCalDone] = useState<Set<string>>(new Set());
  useEffect(() => { api("/api/home").then(setHome).catch(() => {}); api("/api/ai/insights").then(setIns).catch(() => {}); }, []);
  // Custom Home state (v59)
  const [layout, setLayout] = useState<any[] | null>(null);
  const [editing, setEditing] = useState(false); const [gallery, setGallery] = useState(false);
  const [savedFlash, setSavedFlash] = useState(""); const [removed, setRemoved] = useState<any>(null);
  const [obDone, setObDone] = useState(false); const [setupDone, setSetupDone] = useState(false);
  const [dragId, setDragId] = useState<string | null>(null);
  const [dragPos, setDragPos] = useState<any>(null); const dragPosRef = useRef<any>(null);
  const [rszPos, setRszPos] = useState<any>(null); const rszPosRef = useRef<any>(null);
  const [forbidden, setForbidden] = useState<Set<string>>(new Set()); const forbid = (wid: string) => setForbidden(prev => prev.has(wid) ? prev : new Set(prev).add(wid));
  const gridRef = useRef<any>(null); const saveTimer = useRef<any>(null); const dragRef = useRef<any>(null); const rszRef = useRef<any>(null);
  // Measured-height machinery (v64) — ALL hooks live above the !home early
  // return (the v18 rule: a hook below it crashes Home the moment data loads).
  const [hAdj, setHAdj] = useState<Record<string, number>>({}); const hAdjRef = useRef(hAdj); hAdjRef.current = hAdj;
  const cellEls = useRef(new Map<string, any>()); const roRef = useRef<any>(null); const rafRef = useRef<any>(null); const dispRef = useRef<any[]>([]);
  useEffect(() => {
    if (!roRef.current) roRef.current = new ResizeObserver(() => { cancelAnimationFrame(rafRef.current); rafRef.current = requestAnimationFrame(() => {
      const upd: Record<string, number> = {}; let any = false;
      for (const it of dispRef.current) { const el = cellEls.current.get(it.iid); if (!el) continue; const h = hFromPx(el.offsetHeight); if (h !== (hAdjRef.current[it.iid] || it.h)) { upd[it.iid] = h; any = true; } }
      if (any) setHAdj(prev => ({ ...prev, ...upd }));
    }); });
    for (const el of cellEls.current.values()) roRef.current.observe(el);
  });
  useEffect(() => { api("/api/home/layout").then(r => { if (Array.isArray(r.layout)) setLayout(ensureCoords(healLayout(r.layout))); }).catch(() => {}); api("/api/onboarding").then(r => setObDone(!!r.complete || localStorage.getItem("wp_ob_hide") === "1")).catch(() => {}); api("/api/onboarding/status").then(r => setSetupDone(!!r.complete || localStorage.getItem("wp_setup_hide") === "1")).catch(() => {}); }, []);
  useLive(() => { reloadHome(); api("/api/ai/insights").then(setIns).catch(() => {}); });
  useEffect(() => { if (!removed) return; const t = setTimeout(() => setRemoved(null), 8000); return () => clearTimeout(t); }, [removed]);
  const persist = (next: any[]) => { setLayout(next); if (saveTimer.current) clearTimeout(saveTimer.current); saveTimer.current = setTimeout(() => { api("/api/home/layout", { method: "PUT", body: { items: next } }).then(() => { setSavedFlash("Saved \u2713"); setTimeout(() => setSavedFlash(""), 2200); }).catch(() => { try { localStorage.setItem("wp_home_layout_mirror", JSON.stringify(next)); } catch { /* ignore */ } toast("Couldn't save your layout \u2014 kept on this device, will retry."); }); }, 600); };
  const toast = (text: string) => { const id = Date.now() + Math.random(); setToasts(t => [...t, { id, text }]); setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), 5200); };
  const pipe = useCountUp(Math.round(m.pipeline_open_value || 0)); const wonM = useCountUp(Math.round(d.won_value || 0));
  if (!home) return <div className="card animIn"><p className="muted">Assembling your command center…</p></div>;
  const maxA = Math.max(1, ...home.activity_series.map((s: any) => s.count));
  const auto = home.agent.automations || {};
  const autoNames: [string, string][] = [["auto_score", "Scoring"], ["auto_assign", "Assignment"], ["auto_dedupe", "De-dupe"], ["auto_reactivate", "Reactivation"]];
  const todayStr = localDateStr(new Date());
  const KINDC: Record<string, [string, string]> = { callback: ["#f6f9f6", "phone"], visit: ["#f6f9f6", "pin"], schedule: ["#f6f9f6", "users"], task: ["#f6f9f6", "checksq"], followup: ["#f6f9f6", "repeat"], invoice: ["#f6f9f6", "file"], doc: ["#f6f9f6", "file"], expiry: ["#f6f9f6", "clock"], job: ["#f6f9f6", "kanban"] };
  const week: any[] = [...Array(7)].map((_, i) => { const dt = new Date(Date.now() + i * 86400000); return { key: dt.toISOString().slice(0, 10), dow: dt.toLocaleDateString(undefined, { weekday: "narrow" }), num: dt.getDate(), has: home.upcoming.some((u: any) => u.date === dt.toISOString().slice(0, 10)) }; });
  const byDay = new Map<string, any[]>(); for (const u of home.upcoming) { if (!byDay.has(u.date)) byDay.set(u.date, []); byDay.get(u.date)!.push(u); }
  const STC: Record<string, string> = { NEW: "info", WORKING: "warn", QUALIFIED: "info", PROPOSAL: "warn", SENT: "info", FOLLOWUP: "warn", WON: "pass", LOST: "fail", NO_RESPONSE: "warn", CLOSED: "info", JUNK: "fail" };
  // ---- Custom Home rendering (v59) ----
  const items: any[] = layout === null ? ensureCoords(DEFAULT_LAYOUT.map(x => ({ ...x }))) : layout;
  const hiddenNow = (wid: string) => (wid === "onboarding" && obDone) || (wid === "setup" && setupDone);
  const visItems = items.filter(it => DEF_BY_ID.has(it.wid) && (editing || (!hiddenNow(it.wid) && !forbidden.has(it.wid))));
  // Display list (v64): stored layout + measured-height corrections, run
  // through vertical compaction so every component floats up into free space.
  const dispItems = compactLayout(visItems.map(it => ({ ...it, h: hAdj[it.iid] || it.h || DEF_H[it.wid] || 10 })));
  dispRef.current = dispItems;
  const commit = (nextDisp: any[]) => { const byIid = new Map(nextDisp.map(x => [x.iid, { ...x, h: hAdj[x.iid] || x.h }])); const known = new Set(items.map(i => i.iid)); const base = items.map(it => byIid.get(it.iid) || it); for (const nd of nextDisp) if (!known.has(nd.iid)) base.push(byIid.get(nd.iid)); persist(base); };
  const WIDGET_RENDER: Record<string, () => any> = {
    onboarding: () => <OnboardingCard go={go} />,
    inspections_kpi: () => <InspectionsKpiWidget go={go} />,
    setup: () => <SetupCard go={go} />,
    stat_pipeline: () => (<div className="statCard animIn" style={{ animationDelay: "0ms", ["--glow" as any]: "#22c55e" }} onClick={() => go({ view: "leads", leads: { bucket: "proposal" } })}><div className="ic" style={{ background: "#eef3ef", color: "var(--ds-pine)" }}><Ico n="chart" s={17} /></div><div className="v">${num(pipe)}</div><div className="l">Open pipeline — qualified → sent</div></div>),
    stat_proposals: () => (<div className="statCard animIn" style={{ animationDelay: "60ms", ["--glow" as any]: "#f59e0b" }} onClick={() => go({ view: "leads", leads: { bucket: "proposal" } })}><div className="ic" style={{ background: "#eef3ef", color: "var(--ds-pine)" }}><Ico n="file" s={17} /></div><div className="v">{home.proposals_sent_week}<span style={{ fontSize: 14, color: "#94a3b8" }}> / {home.proposals_built_week} built</span></div><div className="l">Proposals sent this week North Star{home.proposals_test_week > 0 ? ` — ${home.proposals_test_week} in test mode (not delivered)` : ""}</div></div>),
    stat_fpar: () => (<div className="statCard animIn" style={{ animationDelay: "120ms", ["--glow" as any]: "#38bdf8" }} onClick={() => go({ view: "approvals" })}><div className="ic" style={{ background: "#eef3ef", color: "var(--ds-pine)" }}><Ico n="checksq" s={17} /></div><div className="v">{m.first_pass_approval_rate !== null && m.first_pass_approval_rate !== undefined ? m.first_pass_approval_rate + "%" : "—"}</div><div className="l">First-pass approval · target 90%</div></div>),
    stat_won: () => (<div className="statCard animIn" style={{ animationDelay: "180ms", ["--glow" as any]: "#e879f9" }} onClick={() => go({ view: "leads", leads: { bucket: "won" } })}><div className="ic" style={{ background: "#eef3ef", color: "var(--ds-pine)" }}><Ico n="target" s={17} /></div><div className="v">${num(wonM)}</div><div className="l">Won value — {num(m.won)} deals all time</div></div>),
    finances: () => <FinancesStrip f={home.finances} openLead={openLead} />,
    periods: () => <PeriodsStrip />,
    agent: () => (<div className="agentCard animIn" style={{ animationDelay: "120ms" }}>
          <div className="rowflex" style={{ justifyContent: "space-between" }}><b style={{ fontSize: 16 }}>Workpile Agent</b><span style={{ fontSize: 12.5, display: "flex", gap: 7, alignItems: "center" }}>{home.agent.active_count > 0 ? `Armed — ${home.agent.active_count} of 4 automations on${home.agent.runs?.[0] ? ` · last ran ${(() => { const h = Math.max(0, Math.round((Date.now() - new Date(home.agent.runs[0].created_at).getTime()) / 3600000)); return h < 1 ? "under an hour ago" : h < 24 ? `${h}h ago` : `${Math.round(h / 24)}d ago`; })()}` : ""}` : "Paused — all automations off"}</span></div>
          <p style={{ opacity: .85, fontSize: 13, margin: "6px 0 10px" }}>The agent works the backlog between your logins — scoring, assigning, de-duping, reactivating — inside your guardrails: nothing customer-facing sends without approval, prices only ever come from the price book. {auto.last_automation_at ? `Last run ${dt(auto.last_automation_at)}.` : "It hasn't run yet."}</p>
          <div className="rowflex" style={{ marginBottom: 10 }}>{autoNames.map(([k, l]) => <span key={k} className="tinyBadge" style={{ background: auto[k] ? "#22c55e" : "rgba(255,255,255,.18)", color: "#fff", border: 0 }}>{auto[k] ? "✓" : "○"} {l}</span>)}
            {(home.untouched_count || 0) > 0 && <button className="btn small" style={{ background: "#fde047", color: "#713f12", position: "relative", zIndex: 1, fontWeight: 700 }} onClick={async () => { const r = await api("/api/agent/triage-untouched", { method: "POST", body: {} }).catch(() => null); if (r) window.dispatchEvent(new CustomEvent("wp-agent", { detail: { executionId: r.id } })); }}>Handle {home.untouched_count} untouched — AI does the work, you approve the sends</button>}
            <button className="btn small" style={{ background: "#fff", color: "#14532d", position: "relative", zIndex: 1 }} onClick={() => setRunOpen(true)}>▶ Run agent now</button>
            <button className="btn ghost small" style={{ color: "#fff", borderColor: "rgba(255,255,255,.45)", background: "transparent", position: "relative", zIndex: 1 }} onClick={() => go({ view: "ai" })}>Open AI Assistant</button></div>
          {home.agent.runs.length > 0 && <div style={{ display: "flex", flexDirection: "column", gap: 6, position: "relative", zIndex: 1 }}>{home.agent.runs.slice(0, 3).map((r: any, i: number) => <div className="agentRun" key={i}><b>{r.agent}</b> — {r.summary} <span style={{ opacity: .7 }}>· {dt(r.created_at)}</span></div>)}</div>}
          {ins.length > 0 && <div style={{ marginTop: 10, position: "relative", zIndex: 1 }}>{ins.slice(0, 2).map((i: any, k: number) => <div key={k} style={{ fontSize: 13, padding: "5px 0", borderTop: "1px solid rgba(255,255,255,.15)" }}>{i.icon} <b>{i.title}</b> — <span style={{ opacity: .85 }}>{i.detail}</span></div>)}</div>}
        </div>),
    activity: () => (<div className="card animIn" style={{ animationDelay: "200ms" }}><h3 style={{ marginTop: 0 }}>Activity <span className="muted" style={{ fontWeight: 400, fontSize: 12.5 }}>every action the team + agent took, per day</span><span style={{ float: "right" }} className="segPills"><button className={actRange === 14 ? "on" : ""} onClick={() => setActRange(14)}>14 days</button><button className={actRange === 30 ? "on" : ""} onClick={() => setActRange(30)}>30 days</button></span></h3>
          <div className="actBars">{home.activity_series.slice(30 - actRange).map((s: any, i: number) => <div key={i} className={`ab ${s.day === todayStr ? "today" : ""}`} title={`${s.label}: ${s.count} actions`} style={{ height: `${Math.max(3, 100 * s.count / Math.max(1, ...home.activity_series.slice(30 - actRange).map((x: any) => x.count)))}%`, transitionDelay: `${i * 18}ms` }} />)}</div>
          <div className="rowflex" style={{ justifyContent: "space-between" }}><span className="muted" style={{ fontSize: 11.5 }}>{home.activity_series[30 - actRange]?.label}</span><span className="muted" style={{ fontSize: 11.5 }}>{home.activity_series[29]?.label} · today ●</span></div>
        </div>),
    recent: () => (<div className="card animIn" style={{ animationDelay: "260ms" }}><h3 style={{ marginTop: 0 }}>Recently assigned <span className="more" onClick={() => go({ view: "leads" })}>View all →</span></h3>
          {home.recently_assigned.map((l: any, i: number) => <div className="recentRow animIn" key={l.id} style={{ animationDelay: `${i * 55}ms` }} onClick={() => openLead(l.id)}>
            <div className="avatar">{(l.contact_name || "?").split(" ").map((x: string) => x[0]).slice(0, 2).join("")}</div>
            <div style={{ flex: 1, minWidth: 0 }}><b>{l.contact_name || "—"}</b><div className="muted" style={{ fontSize: 12.5 }}>{l.service_requested} · {money(l.est_value)}{l.ai_score ? ` · AI score ${l.ai_score}` : ""}</div></div>
            <span className="muted" style={{ fontSize: 12.5 }}>{relTime(l.created_at)}<br />{l.owner_name || "Unassigned"}</span>
            <span className={`st ${STC[l.state] || "info"}`}>{l.state.replaceAll("_", " ")}</span>
          </div>)}
          {home.recently_assigned.length === 0 && <p className="muted">No leads yet — import a CSV or connect a source and the agent starts working.</p>}
        </div>),
    goal: () => (<div className="card animIn" style={{ animationDelay: "200ms" }}><h3 style={{ marginTop: 0 }}>Goal — first-pass approval <span className="seeAll" onClick={() => go({ view: "approvals" })}>Approvals ↗</span></h3>
          <GoalGauge pct={m.first_pass_approval_rate} target={90} />
          <p className="muted" style={{ textAlign: "center", fontSize: 12.5, margin: "2px 0 4px" }}>{m.first_pass_approval_rate >= 90 ? "Target beaten — the agent's drafts are landing first try." : "Proposals approved without changes ÷ decided. The agent's drafting quality drives this."}</p>
        </div>),
    calendar: () => (<div className="card animIn" style={{ animationDelay: "150ms" }}><h3 style={{ marginTop: 0 }}>Calendar <span style={{ float: "right", display: "flex", gap: 4 }}><button className="btn ghost small" onClick={() => { const d = new Date(calDay + "T12:00:00"); d.setDate(d.getDate() - 7); setCalDay(d.toISOString().slice(0, 10)); }}>‹ Week</button><button className="btn ghost small" onClick={() => setCalDay(todayStr)}>Today</button><button className="btn ghost small" onClick={() => { const d = new Date(calDay + "T12:00:00"); d.setDate(d.getDate() + 7); setCalDay(d.toISOString().slice(0, 10)); }}>Week ›</button></span></h3>
          {(() => { const monday = new Date(calDay + "T12:00:00"); monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7)); const days = [...Array(7)].map((_, i) => { const d = new Date(monday); d.setDate(d.getDate() + i); const key = d.toISOString().slice(0, 10); return { key, dow: d.toLocaleDateString(undefined, { weekday: "narrow" }), num: d.getDate(), n: home.upcoming.filter((u: any) => u.date === key).length }; });
            const dayItems = home.upcoming.filter((u: any) => u.date === calDay);
            const rowKey = (u: any) => u.kind + ":" + (u.ref_id || u.task_id || u.title);
            const overdue = calDay === todayStr ? home.upcoming.filter((u: any) => u.date < todayStr && !calDone.has(rowKey(u))) : [];
            const row = (u: any, i: number) => <div className="upCard" key={(u.task_id || u.kind + u.date + u.title) + i} style={{ background: (KINDC[u.kind] || ["#f1f5f9"])[0], animationDelay: `${i * 40}ms`, opacity: calDone.has(rowKey(u)) ? .45 : 1 }} onClick={() => (u.why || u.thread) ? openAgendaDetail(u) : (u.lead_id && openLead(u.lead_id))}><span className="upIc"><Ico n={(KINDC[u.kind] || ["", "flag"])[1]} s={15} /></span><span className="upMain"><b>{u.title}</b>{u.why && <span className="agWhyLine">{u.why}</span>}<span className="upSub">{u.sub}{u.time && u.time !== "00:00" ? ` · ${u.time}` : ""}</span></span><span className="upAct">{!calDone.has(rowKey(u)) ? <AgendaComplete u={u} onDone={() => { setCalDone(prev => new Set(prev).add(rowKey(u))); reloadHome(); }} /> : null}{calDone.has(rowKey(u)) ? <span className="tiny" style={{ color: "#157347", fontWeight: 700 }}>Done</span> : (u.time && u.time !== "00:00" ? <span className="upTime">{u.time}</span> : null)}</span></div>;
            return (<>
              <div className="weekStrip">{days.map(wd => <div key={wd.key} onClick={() => setCalDay(wd.key)} style={{ cursor: "pointer" }}><div className="wd">{wd.dow}</div><div className={`wn ${wd.key === todayStr ? "today" : ""} ${wd.n ? "has" : ""}`} style={wd.key === calDay ? { outline: "2.5px solid #166534", outlineOffset: 1 } : undefined}>{wd.num}</div>{wd.n > 0 && <div style={{ fontSize: 10, textAlign: "center", color: "#64748b" }}>{wd.n} item{wd.n === 1 ? "" : "s"}</div>}</div>)}</div>
              {overdue.length > 0 && <div style={{ marginTop: 6 }}><div className="muted" style={{ fontSize: 12, fontWeight: 700, color: "#b3261e" }}>Overdue ({overdue.length})</div>{overdue.slice(0, 5).map(row)}{overdue.length > 5 && <p className="muted" style={{ fontSize: 12 }}>+{overdue.length - 5} more overdue — work them in the Queue.</p>}</div>}
              <div className="muted" style={{ fontSize: 12, fontWeight: 700, margin: "10px 0 6px" }}>{calDay === todayStr ? "Today" : new Date(calDay + "T12:00:00").toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" })}</div>
              {dayItems.map(row)}
              {dayItems.length === 0 && <p className="muted">Nothing scheduled this day — visits, crew days, tasks, follow-ups, callbacks, invoice due dates and expiries all land here.</p>}
            </>); })()}
          <button className="btn ghost small" style={{ marginTop: 4 }} onClick={() => (window as any).wpGoTab?.("planner", "calendar")}>Open full calendar →</button>
        </div>),
    quicklinks: () => (<div className="card animIn" style={{ animationDelay: "220ms" }}><h3 style={{ marginTop: 0 }}>Quick links</h3>
          <div className="qlRow" onClick={() => go({ view: "myday" })}>Today's plan <span style={{ marginLeft: "auto" }}>›</span></div>
          <div className="qlRow" onClick={() => (window as any).wpGoTab?.("planner", "tasks")}>Follow-ups & tasks <span style={{ marginLeft: "auto" }}>›</span></div>
          <div className="qlRow" onClick={() => go({ view: "queue" })}>Work the backlog <span style={{ marginLeft: "auto" }}>›</span></div>
          <div className="qlRow" onClick={() => go({ view: "approvals" })}>Approvals inbox <span style={{ marginLeft: "auto" }}>›</span></div>
          <div className="qlRow" onClick={() => go({ view: "reports" })}>Monthly target & reports <span style={{ marginLeft: "auto" }}>›</span></div>
        </div>),
  };
  const moveItem = (arr: any[], from: number, to: number) => { const a = [...arr]; const [x] = a.splice(from, 1); a.splice(Math.max(0, Math.min(a.length, to)), 0, x); return a; };
  const removeItem = (it: any) => { const idx = items.findIndex(x => x.iid === it.iid); setRemoved({ item: it, idx }); persist(items.filter(x => x.iid !== it.iid)); };
  const undoRemove = () => { if (!removed) return; const next = [...items]; next.splice(Math.max(0, Math.min(next.length, removed.idx)), 0, removed.item); setRemoved(null); persist(next); };
  const updateSetting = (it: any, skey: string, val: string) => { persist(items.map(x => x.iid === it.iid ? { ...x, settings: { ...(x.settings || {}), [skey]: val } } : x)); };
  const settingsSummary = (it: any): string => { const def = DEF_BY_ID.get(it.wid); if (!def || !def.settings) return ""; return def.settings.map(sd => { const cur = (it.settings && it.settings[sd.key]) || sd.def; return (sd.options.find(o => o.v === cur) || sd.options[0]).label; }).join(" · "); };
  const dragStart = (e: any, it: any) => { if ((e.target as any).closest(".wBtn")) return; e.preventDefault(); try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* noop */ } const grid = gridRef.current; dragRef.current = { iid: it.iid, startX: e.clientX, startY: e.clientY, x0: it.x || 0, y0: it.y || 0, w: it.w, pitchX: grid ? grid.clientWidth / 12 : 100 }; dragPosRef.current = { iid: it.iid, x: it.x || 0, y: it.y || 0 }; setDragId(it.iid); setDragPos(dragPosRef.current); };
  const dragMove = (e: any) => { const dr = dragRef.current; if (!dr) return; const nx = Math.max(0, Math.min(12 - dr.w, dr.x0 + Math.round((e.clientX - dr.startX) / dr.pitchX))); const ny = Math.max(0, dr.y0 + Math.round((e.clientY - dr.startY) / 26)); if (!dragPosRef.current || dragPosRef.current.x !== nx || dragPosRef.current.y !== ny) { dragPosRef.current = { iid: dr.iid, x: nx, y: ny }; setDragPos(dragPosRef.current); } };
  const dragEnd = () => { const dr = dragRef.current; dragRef.current = null; setDragId(null); if (dr && dragPosRef.current) { const dp = dragPosRef.current; commit(compactLayout(dispItems.map(it => it.iid === dr.iid ? { ...it, x: dp.x, y: dp.y } : it), dr.iid)); } dragPosRef.current = null; setDragPos(null); };
  const resizeStart = (e: any, it: any) => { e.preventDefault(); e.stopPropagation(); try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* noop */ } const grid = gridRef.current; rszRef.current = { iid: it.iid, startX: e.clientX, w0: it.w, pitchX: grid ? grid.clientWidth / 12 : 100 }; rszPosRef.current = { iid: it.iid, w: it.w }; setRszPos(rszPosRef.current); };
  const resizeMove = (e: any) => { const rz = rszRef.current; if (!rz) return; const cur = dispItems.find(x => x.iid === rz.iid); const def = cur && DEF_BY_ID.get(cur.wid); if (!def) return; const nw = Math.max(def.minW, Math.min(def.maxW, rz.w0 + Math.round((e.clientX - rz.startX) / rz.pitchX))); if (!rszPosRef.current || rszPosRef.current.w !== nw) { rszPosRef.current = { iid: rz.iid, w: nw }; setRszPos(rszPosRef.current); } };
  const resizeEnd = () => { const rz = rszRef.current; rszRef.current = null; if (rz && rszPosRef.current) { const w = rszPosRef.current.w; commit(compactLayout(dispItems.map(it => it.iid === rz.iid ? { ...it, w } : it))); } rszPosRef.current = null; setRszPos(null); };
  const cellKeys = (e: any, it: any) => { if (!editing) return; const cur = dispItems.find(x => x.iid === it.iid); if (!cur) return; const mv = (dx: number, dy: number) => commit(compactLayout(dispItems.map(x => x.iid === it.iid ? { ...x, x: Math.max(0, Math.min(12 - x.w, x.x + dx)), y: Math.max(0, x.y + dy) } : x), it.iid));
    if (e.key === "ArrowRight") { e.preventDefault(); mv(1, 0); } if (e.key === "ArrowLeft") { e.preventDefault(); mv(-1, 0); } if (e.key === "ArrowDown") { e.preventDefault(); mv(0, 1); } if (e.key === "ArrowUp") { e.preventDefault(); mv(0, -1); } if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); removeItem(cur); } };
  const renderBody = (it: any) => {
    if (hiddenNow(it.wid) || forbidden.has(it.wid)) return <div className="card" style={{ padding: 16, height: "100%" }}><b style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><Ico n={DEF_BY_ID.get(it.wid)?.icon} s={14} /> {DEF_BY_ID.get(it.wid)?.title}</b><p className="muted" style={{ fontSize: 12.5, marginTop: 4 }}>Not shown on your Home right now — it's complete, dismissed, or not part of your role's access. It stays in your layout; remove it if you never want it back.</p></div>;
    const FB = () => forbid(it.wid);
    if (it.wid === "wq_queue") return <WQueue go={go} openLead={openLead} onForbidden={FB} settings={it.settings} />;
    if (it.wid === "wq_approvals") return <WApprovals go={go} openLead={openLead} toast={toast} onForbidden={FB} />;
    if (it.wid === "leads_pipeline") return <WLeadsPipeline d={d} go={go} />;
    if (it.wid === "leads_recent") return <WLeadsRecent go={go} openLead={openLead} onForbidden={FB} settings={it.settings} />;
    if (it.wid === "leads_dupes") return <WLeadsDupes go={go} onForbidden={FB} />;
    if (it.wid === "prop_awaiting") return <WPropAwaiting go={go} openLead={openLead} onForbidden={FB} />;
    if (it.wid === "jobs_active") return <WJobsActive go={go} onForbidden={FB} settings={it.settings} />;
    if (it.wid === "sched_agenda") return <WSchedAgenda go={go} openLead={openLead} onForbidden={FB} settings={it.settings} />;
    if (it.wid === "ops_visits") return <WOpsVisits go={go} openLead={openLead} onForbidden={FB} />;
    if (it.wid === "fin_overdue") return <WFinDrill dkey="overdue_receivables" icon="bell" title="Overdue receivables" go={go} openLead={openLead} onForbidden={FB} />;
    if (it.wid === "fin_ar") return <WFinDrill dkey="outstanding_receivables" icon="chart" title="Receivables open" go={go} openLead={openLead} onForbidden={FB} />;
    if (it.wid === "fin_payments") return <WFinDrill dkey="collected_cash" icon="chart" title="Recent payments" go={go} openLead={openLead} onForbidden={FB} />;
    if (it.wid === "inbox_recent") return <WInboxRecent go={go} openLead={openLead} onForbidden={FB} settings={it.settings} />;
    if (it.wid === "camp_perf") return <WCampaigns go={go} onForbidden={FB} />;
    if (it.wid === "demand_gap") return <WDemandGap go={go} onForbidden={FB} />;
    if (it.wid === "dash_insights") return (<div className="card"><h3 style={{ marginTop: 0, display: "flex", alignItems: "center", gap: 7 }}><span style={{ color: "var(--ds-pine)", display: "inline-flex" }}><Ico n="cpu" s={15} /></span>AI insights <span className="more" onClick={() => go({ view: "ai" })}>Open AI Assistant →</span></h3>{ins.length === 0 && <p className="muted" style={{ fontSize: 13 }}>Insights appear as the agent finds duplicates, stale leads and leaks.</p>}{ins.slice(0, 3).map((i: any, k: number) => <div key={k} style={{ fontSize: 13, padding: "6px 0", borderTop: k ? "1px solid #eef1ee" : undefined }}>{i.icon} <b>{i.title}</b> — <span className="muted">{i.detail}</span></div>)}</div>);
    if (it.wid === "dash_funnel") { const maxF = Math.max(1, ...(d?.funnel || []).map((f: any) => f.count)); return (<div className="card funnel"><h3 style={{ marginTop: 0 }}>Pipeline funnel <span className="more" onClick={() => go({ view: "leads" })}>Open leads →</span></h3>{(d?.funnel || []).map((f: any) => <div className="row" key={f.state} onClick={() => go({ view: "leads", leads: { state: f.state } })}><div className="fl">{String(f.state).replaceAll("_", " ")}</div><div className="bar" style={{ width: `${Math.max(2, 100 * f.count / maxF)}%` }} /><div style={{ fontSize: 12.5, whiteSpace: "nowrap" }}><b>{f.count}</b> · {money(f.value)}</div></div>)}</div>); }
    if (it.wid === "dash_approvals") return (<div className="card"><h3 style={{ marginTop: 0 }}>Approvals waiting <span className="more" onClick={() => go({ view: "approvals" })}>Inbox →</span></h3>{(d?.approvals_pending || []).length === 0 && <p className="muted">Inbox zero. Nothing waiting on you.</p>}{(d?.approvals_pending || []).map((a: any) => <div className="feed" key={a.id}><div className="ev"><b>{a.service_requested}</b> · {money(a.est_value)}<br /><span>{a.tier} tier · submitted {dt(a.submitted_at)}</span></div></div>)}</div>);
    if (it.wid === "dash_series") { const maxS = Math.max(1, ...(d?.series || []).map((x: any) => x.created + x.won)); return (<div className="card"><h3 style={{ marginTop: 0 }}>Last 14 days — new vs won</h3><div className="bars">{(d?.series || []).map((x: any) => <div className="col" key={x.day}><div className="stk" style={{ height: `${Math.max(3, 100 * (x.created + x.won) / maxS)}px`, background: "#22c55e" }}><div className="c2" style={{ height: `${100 * x.created / Math.max(1, x.created + x.won)}%` }} /></div><div className="dl">{String(x.day).slice(5)}</div></div>)}</div><p className="muted" style={{ fontSize: 12 }}><span style={{ color: "#0ea5e9" }}>■</span> new leads · <span style={{ color: "#22c55e" }}>■</span> won</p></div>); }
    if (it.wid === "dash_service") return (<div className="card"><h3 style={{ marginTop: 0 }}>By service <span className="more" onClick={() => go({ view: "demand" })}>Demand gap →</span></h3><table><thead><tr><th>Service</th><th>Leads</th><th>Won</th><th>Value</th></tr></thead><tbody>{(d?.by_service || []).map((x: any) => <tr className="clickable" key={x.service} onClick={() => go({ view: "leads", leads: { service: x.service } })}><td>{x.service}</td><td>{num(x.leads)}</td><td>{num(x.won)}</td><td>{money(x.value)}</td></tr>)}</tbody></table></div>);
    if (it.wid === "dash_team") return (<div className="card"><h3 style={{ marginTop: 0 }}>Team leaderboard</h3><table><thead><tr><th>Owner</th><th>Active</th><th>Won</th><th>Lost</th></tr></thead><tbody>{(m?.by_owner || []).map((o: any, i: number) => <tr key={i}><td>{o.name || "Unassigned"}</td><td>{num(o.active)}</td><td>{num(o.won)}</td><td>{num(o.lost)}</td></tr>)}</tbody></table><p className="muted" style={{ fontSize: 12.5 }}>Field-report compliance: {m?.field_report_compliance_pct ?? "—"}%</p></div>);
    if (it.wid === "dash_events") return (<div className="card"><h3 style={{ marginTop: 0 }}>Recent activity</h3><div className="feed">{(d?.recent_events || []).map((e: any) => <div className="ev" key={e.id}><b>{e.contact_name || e.service_requested || "Lead"}</b> — {String(e.type).replaceAll("_", " ")}{e.to_state ? ` → ${e.to_state}` : ""}<br /><span>{dt(e.created_at)}</span></div>)}</div></div>);
    if (it.wid === "clock") return <ClockWidget settings={it.settings} tz={home.tz} />;
    const r = WIDGET_RENDER[it.wid]; return r ? r() : null;
  };
  const cell = (it: any, idx: number) => {
    const def = DEF_BY_ID.get(it.wid) as any;
    const cx = dragPos && dragPos.iid === it.iid ? dragPos.x : (it.x || 0);
    const cy = dragPos && dragPos.iid === it.iid ? dragPos.y : (it.y || 0);
    const cw2 = rszPos && rszPos.iid === it.iid ? rszPos.w : it.w;
    const place: any = { gridColumn: `${cx + 1} / span ${cw2}`, gridRow: `${cy + 1} / span ${it.h || DEF_H[it.wid] || 10}`, alignSelf: "start", minWidth: 0 };
    const regRef = (el: any) => { if (el) cellEls.current.set(it.iid, el); else cellEls.current.delete(it.iid); };
    if (!editing) return <div key={it.iid} ref={regRef} style={place}>{renderBody(it)}</div>;
    const summary = settingsSummary(it);
    return (<div key={it.iid} ref={regRef} data-iid={it.iid} tabIndex={0} onKeyDown={e => cellKeys(e, it)} className={"wCell" + (dragId === it.iid ? " dragging" : "")} style={place}>
      <div className="wBar" onPointerDown={e => dragStart(e, it)} onPointerMove={dragMove} onPointerUp={dragEnd} title="Drag to move">
        <span className="wGrip">⠿</span><span className="wTitle"><Ico n={def.icon} s={14} /> {def.title}{summary ? " · " + summary : ""}</span>
        <span className="wBtns">
          {(def.settings || []).map((sd: any) => { const cur = (it.settings && it.settings[sd.key]) || sd.def; const opt = sd.options.find((o: any) => o.v === cur) || sd.options[0]; const nxt = sd.options[(sd.options.indexOf(opt) + 1) % sd.options.length]; return <button key={sd.key} className="wBtn" onPointerDown={e => e.stopPropagation()} onClick={() => updateSetting(it, sd.key, nxt.v)} title={sd.label + " — tap to change"}>{sd.label}: {opt.label}</button>; })}
          <button className="wBtn danger" onPointerDown={e => e.stopPropagation()} onClick={() => removeItem(it)} title="Remove from Home">✕</button>
        </span>
      </div>
      <div className="wBody">{renderBody(it)}</div>
      <div className="wRsz" onPointerDown={e => resizeStart(e, it)} onPointerMove={resizeMove} onPointerUp={resizeEnd} title="Drag to resize">◢</div>
    </div>);
  };
  const placedIds = new Set(items.map(x => x.wid));
  const addWidget = (d: any) => { const used = new Set(items.map(x => x.iid)); let iid = d.id; if (used.has(iid)) { let n = 2; while (used.has(`${d.id}#${n}`)) n++; iid = `${d.id}#${n}`; } const settings = d.settings ? Object.fromEntries(d.settings.map((sd: any) => [sd.key, sd.def])) : undefined; const ni: any = { iid, wid: d.id, w: d.defW, h: DEF_H[d.id] || 10, ...(settings ? { settings } : {}) };
    let placedNew: any = null; for (let y = 0; !placedNew; y++) for (let x = 0; x + ni.w <= 12 && !placedNew; x++) { const cand = { ...ni, x, y }; if (!dispItems.some(p => rectOverlap(cand, p))) placedNew = cand; }
    commit([...dispItems, placedNew]); toast(d.title + " added to your Home ✓"); };
  return (<div>
{!editing && <div style={{ display: "flex", justifyContent: "flex-end", alignItems: "center", gap: 10, marginBottom: 10 }}>{savedFlash && <span style={{ fontSize: 12.5, color: "#157347", fontWeight: 600 }}>{savedFlash}</span>}<button className="btn ghost small" onClick={() => setEditing(true)}>Customize</button></div>}
    {editing && <div className="editBar"><b>Editing your Home</b><span style={{ opacity: .75 }}>Drag the top bar to move · drag ◢ to resize · changes save automatically</span><span style={{ flex: 1 }} />{savedFlash && <span style={{ color: "#7ED492", fontWeight: 600 }}>{savedFlash}</span>}<button className="btn ghost small" onClick={() => setGallery(true)}>+ Add components</button><button className="btn ghost small" onClick={async () => { await api("/api/home/layout", { method: "DELETE" }).catch(() => {}); setLayout(ensureCoords(DEFAULT_LAYOUT.map(x => ({ ...x })))); toast("Default layout restored"); }}>Reset</button><button className="btn small" onClick={() => setEditing(false)}>Done</button></div>}
    <div className={"dashGrid" + (editing ? " editing" : "")} ref={gridRef}>
      {dispItems.map((it, i) => cell(it, i))}
    </div>
    {visItems.length === 0 && <div className="card" style={{ textAlign: "center", padding: 34 }}><h3 style={{ marginTop: 0 }}>Your Home is clear</h3><p className="muted">Every component was removed — nothing was deleted, they all live in the gallery.</p><button className="btn" onClick={() => { setEditing(true); setGallery(true); }}>+ Add components</button></div>}
    {gallery && <div className="galOverlay" onClick={() => setGallery(false)}><div className="galPanel" onClick={e => e.stopPropagation()}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}><h3 style={{ margin: 0 }}>Add components</h3><button className="btn ghost small" onClick={() => setGallery(false)}>Close</button></div>
      <p className="muted" style={{ fontSize: 13 }}>Every component from across the app, grouped by module. Anything you pin here is the module's real component — live data, same actions, same permissions. Approve it here and it's approved everywhere.</p>
      {GROUP_ORDER.map(g => { const ds = WIDGET_DEFS.filter(d => d.group === g && !forbidden.has(d.id) && (d.id !== "onboarding" || !obDone) && (d.id !== "setup" || !setupDone)); if (!ds.length) return null; return (<div key={g}><h4 className="galGroupH">{g}</h4><div className="galGrid">{ds.map(d => (<div className="galCard" key={d.id}><div style={{ color: "var(--ds-pine)" }}><Ico n={d.icon} s={22} /></div><b style={{ display: "block", marginTop: 4 }}>{d.title}</b><p className="muted" style={{ fontSize: 12.5, margin: "4px 0 10px", lineHeight: 1.5 }}>{d.blurb}</p>{placedIds.has(d.id) && !d.multi ? <span className="tinyBadge" style={{ background: "#e7f6ec", color: "#0E5C3A" }}>On your Home ✓</span> : <button className="btn small" onClick={() => addWidget(d)}>{placedIds.has(d.id) ? "+ Add another" : "+ Add"}</button>}</div>))}</div></div>); })}
      <p className="muted" style={{ fontSize: 12.5, marginTop: 14 }}>Excluded on purpose: platform-admin console, API keys, role editors and billing internals — security-sensitive surfaces don't belong on a glanceable wall.</p>
    </div></div>}
    {removed && <div className="undoBar"><span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><Ico n={DEF_BY_ID.get(removed.item.wid)?.icon} s={14} /> {DEF_BY_ID.get(removed.item.wid)?.title} removed</span><button className="btn small" onClick={undoRemove}>Undo</button><button className="wBtn" onClick={() => setRemoved(null)}>✕</button></div>}
    {runOpen && <AgentRunModal close={() => setRunOpen(false)} done={(msg: string) => { setRunOpen(false); toast(msg); api("/api/home").then(setHome).catch(() => {}); }} />}
    <div className="toastBox">{toasts.map(t => <div className="toast" key={t.id}>{t.text}</div>)}</div>
  </div>);
}

function AgentRunModal({ close, done }: any) {
  const [phase, setPhase] = useState(0); const [result, setResult] = useState<any>(null); const [err, setErr] = useState("");
  const stepsRef = useRef<any[]>([]);
  useEffect(() => { (async () => {
    const auto = await api("/api/ai/automations").catch(() => ({}));
    const plan: any[] = [];
    if (auto.auto_score) plan.push(["score", "target", "Scoring every lead", "scored", "leads scored"]);
    if (auto.auto_assign) plan.push(["assign", "users", "Assigning unowned leads", "assigned", "leads assigned"]);
    if (auto.auto_dedupe) plan.push(["dedupe", "repeat", "Merging duplicates", "archived_duplicates", "duplicates archived"]);
    if (auto.auto_reactivate) plan.push(["reactivate", "repeat", "Reactivating stale leads", "reactivation_tasks", "follow-up tasks created"]);
    stepsRef.current = plan;
    if (!plan.length) { setErr("All four automations are off — the agent has nothing it's allowed to do. Turn them on in AI Assistant → Auto-pilot, or below."); return; }
    const r = await api("/api/ai/automations/run", { method: "POST", body: {} }).catch((e: any) => ({ error: e.message }));
    if ((r as any).error) { setErr((r as any).error); return; }
    setResult(r.result || {});
    for (let i = 0; i <= plan.length; i++) { setPhase(i); await new Promise(res => setTimeout(res, 650)); }
  })(); }, []);
  const plan = stepsRef.current;
  const summary = result ? [["scored", "scored"], ["assigned", "assigned"], ["archived_duplicates", "duplicates archived"], ["reactivation_tasks", "reactivation tasks"]].filter(([k]) => result[k] > 0).map(([k, l]) => `${result[k]} ${l}`).join(" · ") : "";
  return (<div className="modalWrap" onClick={close}><div className="modal" style={{ maxWidth: 520 }} onClick={e => e.stopPropagation()}>
    <h3 style={{ marginTop: 0 }}>Agent run</h3>
    <p className="muted" style={{ marginTop: 0 }}>Controlled autonomy: the agent executes the steps you've switched on, logs every action, and stops at your approval gates.</p>
    {err && <><div className="err">{err}</div><div className="rowflex" style={{ marginTop: 10 }}><button className="btn small" onClick={async () => { await api("/api/ai/automations", { method: "POST", body: { auto_score: true, auto_assign: true, auto_dedupe: true, auto_reactivate: true } }); done("All automations switched on — run the agent again any time"); }}>Switch all four on</button><button className="btn ghost small" onClick={close}>Close</button></div></>}
    {!err && plan.map((s: any, i: number) => <div className="stepRow" key={s[0]}>{phase > i ? <span style={{ color: "var(--ds-pine)", display: "inline-flex" }}><Ico n="checksq" s={17} /></span> : phase === i ? <span className="stepSpin" /> : <span style={{ opacity: .45, display: "inline-flex" }}><Ico n={s[1]} s={17} /></span>}<span style={{ flex: 1, opacity: phase >= i ? 1 : .45 }}>{s[2]}</span>{phase > i && result && <b>{result[s[3]] ?? 0} {s[4]}</b>}</div>)}
    {!err && result && phase > plan.length - 1 && <div style={{ marginTop: 12 }}><div className="ok">Run complete — {summary || "everything was already clean; no changes needed"}.</div><div className="rowflex" style={{ marginTop: 10 }}><button className="btn" onClick={() => done(`Agent run complete — ${summary || "no changes needed"}`)}>Done</button></div></div>}
    {!err && !result && <p className="muted">Starting…</p>}
  </div></div>);
}

function Dashboard({ go, openLead }: any) {
  const [d, setD] = useState<any>(null); const [brief, setBrief] = useState<any>(null);
  const loadDash = () => { api("/api/dashboard").then(setD).catch(() => {}); api("/api/brief").then(setBrief).catch(() => {}); };
  useEffect(() => { loadDash(); }, []);
  // The brief, the KPIs and everything HomeDash renders from these props stay
  // live on the same bus as the widgets (v61): a mutation anywhere — including
  // approving from a Home widget — refreshes them in the same tick.
  useLive(loadDash);
  if (!d) return <p className="muted">Loading dashboard…</p>;
  const m = d.metrics;
  const K = ({ lab, val, hint, onClick, cls }: any) => <div className="kpi" onClick={onClick}><div className="lab">{lab}</div><div className="val">{val}</div><div className="hint">{hint}</div></div>;
  return (<div>
    <h2 className="pt">Dashboard</h2>
    {brief && <div className="briefCard"><div style={{ flex: 1 }}><div className="briefTag">MORNING BRIEF — {dOnly(brief.generated_at)}</div><div className="briefHead">{brief.headline}</div>
      <div className="chipRow" style={{ marginTop: 10 }}>
        {brief.pending_approvals > 0 && <button className="chip on" onClick={() => go({ view: "approvals" })}>{brief.pending_approvals} approvals waiting →</button>}
        {brief.undelivered_finals > 0 && <button className="chip" onClick={() => go({ view: "handoffs" })}>{brief.undelivered_finals} finals not yet picked up →</button>}
        {brief.backlog_remaining > 0 && <button className="chip" onClick={() => go({ view: "leads", leads: { bucket: "new" } })}>{brief.backlog_remaining} in backlog →</button>}
        <button className="chip" onClick={() => go({ view: "ai" })}><span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><Ico n="cpu" s={13} /> AI insights →</span></button></div></div>
      <div className="briefSide">{(brief.stuck || []).slice(0, 3).map((t: any, i: number) => <div key={i}>{t.service_requested} — {t.state.replaceAll("_", " ").toLowerCase()}, overdue</div>)}</div></div>}
    <HomeDash go={go} openLead={openLead} m={m} d={d} />
    <DashboardPins />
  </div>);
}

function Leads({ initial, openLead, users, me }: any) {
  const [sel, setSel] = useState<Set<string>>(new Set()); const [bulkMsg, setBulkMsg] = useState("");
  const bulk = async (action: string, extra: any = {}) => { const r = await api("/api/leads/bulk", { method: "POST", body: { ids: [...sel], action, ...extra } }).catch((e: any) => ({ error: e.message })); if ((r as any).error) { setBulkMsg("Error: " + (r as any).error); return; } setBulkMsg(`Done: ${r.ok} updated, ${r.skipped} skipped${r.details?.length ? " — " + r.details.slice(0, 2).map((d: any) => d.reason).join("; ") : ""}`); setSel(new Set()); setTickFix(t => t + 1); };
  const [syncOpen, setSyncOpen] = useState(false);
  const [mode, setMode] = useState<"table" | "board" | "dupes">(initial?.mode === "dupes" ? "dupes" : "table");
  useEffect(() => { if (initial?.mode === "dupes") setMode("dupes"); }, [initial]);
  const [f, setF] = useState<any>(initial || {});
  const [data, setData] = useState<any>({ items: [], total: 0, page: 1, pages: 1 });
  const [board, setBoard] = useState<Record<string, any>>({});
  const [tickFix, setTickFix] = useState(0);
  const load = () => { const qs = new URLSearchParams({ paged: "1", page: String(f.page || 1), page_size: "50", sort: f.sort || "recent" }); for (const k of ["state", "bucket", "q", "service", "owner_id", "overdue", "min_value", "unassigned"]) if (f[k]) qs.set(k, f[k]); api("/api/leads?" + qs).then(setData).catch(() => {}); };
  useEffect(load, [JSON.stringify(f), tickFix]);
  const [bstats, setBstats] = useState<any>(null); const [dragId, setDragId] = useState(""); const [overCol, setOverCol] = useState("");
  const loadBoard = () => { const o: any = {}; Promise.all(BOARD_STAGES.map(([st]) => api(st === "CLOSED" ? `/api/leads?paged=1&bucket=closed&page=1&page_size=25` : `/api/leads?paged=1&state=${st}&page=1&page_size=25`).then(r => { o[st] = r; }))).then(() => setBoard({ ...o })); api("/api/board-stats").then(setBstats).catch(() => {}); };
  useEffect(() => { if (mode === "board") loadBoard(); }, [mode, tickFix]);
  const dropStage = async (st: string) => { if (!dragId || st === "CLOSED") return; try { await api(`/api/leads/${dragId}/stage`, { method: "POST", body: { to: st } }); } catch (e: any) { if (e.message === "won_needs_confirmation" && confirm("No signed proposal on this lead. Mark WON as a verbal/legacy win and create the job?")) { await api(`/api/leads/${dragId}/stage`, { method: "POST", body: { to: st, confirm_no_proposal: true } }).catch(() => {}); } else if (e.message === "proposal_required") { toast("No proposal yet — draft it from the Work Queue; a lead can\u2019t sit in Sent without one."); } else if (e.message === "proposal_not_approved") { toast("Proposal not approved yet — it can\u2019t move to Sent until an approver signs off."); } else if (e.message === "reason_required") { const r = prompt("Reason for closing (price, timing, competitor, unresponsive…):"); if (r) await api(`/api/leads/${dragId}/stage`, { method: "POST", body: { to: "LOST", lost_reason: r } }).catch(() => {}); } }
    setDragId(""); loadBoard(); setTickFix(t => t + 1); };
  const Pager = () => <div className="pager"><span>{num(data.total)} leads · page {data.page} of {num(data.pages)}</span><button className="btn ghost small" disabled={data.page <= 1} onClick={() => setF({ ...f, page: data.page - 1 })}>← Prev</button><button className="btn ghost small" disabled={data.page >= data.pages} onClick={() => setF({ ...f, page: data.page + 1 })}>Next →</button></div>;
  return (<div>
    <h2 className="pt">Leads <button className="btn" style={{ float: "right" }} onClick={() => setSyncOpen(true)}>Sync leads</button></h2><p className="sub">Click any row to open the full record.</p>
    {syncOpen && <SyncModal close={() => setSyncOpen(false)} done={() => setTickFix(t => t + 1)} />}
    <div className="rowflex">
      <div style={{ flex: 1, minWidth: 220 }}><Typeahead kinds={["customers", "services"]} placeholder="Search name, phone, email, service, notes…" value={f.q || ""} onChange={v => setF({ ...f, q: v, page: 1 })} /></div>
      <select style={{ width: 180 }} value={f.sort || "recent"} onChange={e => setF({ ...f, sort: e.target.value })}><option value="recent">Newest first</option><option value="value">Highest value</option></select>
      <select style={{ width: 190 }} value={f.owner_id || ""} onChange={e => setF({ ...f, owner_id: e.target.value, page: 1 })}><option value="">All owners</option>{users.map((u: any) => <option key={u.id} value={u.id}>{u.name}</option>)}</select>
      <div className="tabs" style={{ border: 0, margin: 0 }}><button className={mode === "table" ? "on" : ""} onClick={() => setMode("table")}>Table</button><button className={mode === "board" ? "on" : ""} onClick={() => setMode("board")}>Board</button><button className={mode === "dupes" ? "on" : ""} onClick={() => setMode("dupes")}>Duplicates</button></div>
    </div>
    <div className="chips">
      <span className="muted" style={{ alignSelf: "center", fontWeight: 700, fontSize: 12 }}>SAVED VIEWS:</span>
      <button className="chip" onClick={() => setF({ page: 1 })}>All leads</button>
      <button className="chip" onClick={() => setF({ page: 1, owner_id: me?.id })}>My leads</button>
      <button className="chip" onClick={() => setF({ page: 1, overdue: "1" })}>Overdue next steps</button>
      <button className="chip" onClick={() => setF({ page: 1, min_value: "10000", sort: "value" })}>High value $10k+</button>
      <button className="chip" onClick={() => setF({ page: 1, unassigned: "1" })}>Unassigned</button>
    </div>
    {sel.size > 0 && <div className="ok" style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}><b>{sel.size} selected</b>
      <select id="bulkOwner" style={{ width: 170 }} defaultValue=""><option value="">Assign to…</option>{users.map((u: any) => <option key={u.id} value={u.id}>{u.name}</option>)}</select>
      <button className="btn small" onClick={() => { const v = (document.getElementById("bulkOwner") as HTMLSelectElement).value; if (v) bulk("assign", { owner_id: v }); }}>Assign</button>
      <button className="btn small" onClick={() => bulk("advance")}>Advance stage →</button>
      <button className="btn small ghost" onClick={() => bulk("snooze", { days: 7 })}>Snooze 7 days</button>
      <button className="btn small danger" onClick={() => bulk("archive_junk")}>Archive as junk</button>
      <button className="btn small ghost" onClick={() => setSel(new Set())}>Clear</button>{bulkMsg && <span>{bulkMsg}</span>}</div>}
    {bulkMsg && sel.size === 0 && <p className="muted">{bulkMsg}</p>}
    <div className="chips">
      <button className={`chip ${!f.bucket && !f.state ? "on" : ""}`} onClick={() => setF({ ...f, bucket: "", state: "", page: 1 })}>All</button>
      {BUCKETS.map(([b, lab]) => <button key={b} className={`chip ${f.bucket === b ? "on" : ""}`} onClick={() => setF({ ...f, bucket: b, state: "", page: 1 })}>{lab}</button>)}
      <select style={{ width: 200 }} value={f.state || ""} onChange={e => setF({ ...f, state: e.target.value, bucket: "", page: 1 })}><option value="">Any exact state…</option>{STATES.map(s => <option key={s} value={s}>{s.replaceAll("_", " ")}</option>)}</select>
      {f.service && <button className="chip on" onClick={() => setF({ ...f, service: "" })}>Service: {f.service} ✕</button>}
    </div>
    {mode === "dupes" ? <DuplicatesView embedded /> : mode === "table" ? (<div className="card" style={{ padding: 6 }}><table><thead><tr><th style={{ width: 30 }}><input type="checkbox" style={{ width: "auto" }} checked={data.items.length > 0 && data.items.every((l: any) => sel.has(l.id))} onChange={e => setSel(e.target.checked ? new Set(data.items.map((l: any) => l.id)) : new Set())} /></th><th>Contact</th><th>Service</th><th>AI Score</th><th>State</th><th>Value</th><th>Owner</th><th>Next step</th><th>Created</th></tr></thead><tbody>
      {data.items.map((l: any) => <tr className="clickable" key={l.id} onClick={() => openLead(l.id)}><td onClick={e => e.stopPropagation()}><input type="checkbox" style={{ width: "auto" }} checked={sel.has(l.id)} onChange={() => { const n = new Set(sel); n.has(l.id) ? n.delete(l.id) : n.add(l.id); setSel(n); }} /></td><td><b>{l.contact_name}</b><br /><span className="muted">{l.contact_phone || l.contact_email || ""}</span></td><td>{l.service_requested}</td><td>{l.ai_score !== null && l.ai_score !== undefined ? <span className={`score ${JSON.parse(l.ai_flags || "{}").temperature || "cold"}`}>{l.ai_score}</span> : <span className="muted">—</span>}</td><td onClick={e => e.stopPropagation()}><select value={l.state} style={{ width: 118, padding: "3px 5px", fontSize: 12.5 }} onChange={async e => { const to = e.target.value; try { await api(`/api/leads/${l.id}/stage`, { method: "POST", body: { to } }); setData({ ...data, items: data.items.map((x: any) => x.id === l.id ? { ...x, state: to } : x) }); } catch (err: any) { alert(err.message === "won_needs_confirmation" || err.message === "reason_required" ? "That close needs the record — click the row to finish it with a reason/confirmation." : err.message); } }}>{STATES.map(st => <option key={st} value={st}>{st.replaceAll("_", " ")}</option>)}</select></td><td>{money(l.est_value)}</td><td onClick={e => e.stopPropagation()}><select value={l.owner_id || ""} style={{ width: 130, padding: "3px 5px", fontSize: 12.5 }} onChange={async e => { await api(`/api/leads/${l.id}`, { method: "PATCH", body: { owner_id: e.target.value || null } }); setData({ ...data, items: data.items.map((x: any) => x.id === l.id ? { ...x, owner_id: e.target.value, owner_name: users.find((u: any) => u.id === e.target.value)?.name } : x) }); }}><option value="">Unassigned</option>{users.map((u: any) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></td><td>{l.next_action || "—"}<br /><span className="muted">{dOnly(l.next_action_due_at)}</span></td><td>{dOnly(l.created_at)}</td></tr>)}
      {data.items.length === 0 && <tr><td colSpan={7} className="muted">No leads match these filters.</td></tr>}
    </tbody></table><Pager /></div>) : (
      <div>
      {(() => { const W: Record<string, number> = { NEW: 0.05, WORKING: 0.15, QUALIFIED: 0.35, PROPOSAL: 0.55, SENT: 0.75, FOLLOWUP: 0.45, WON: 1 }; const open = BOARD_STAGES.filter(([s]) => s !== "CLOSED" && s !== "WON"); const totV = open.reduce((a, [s]) => a + (bstats?.stages?.[s]?.value || 0), 0); const totN = open.reduce((a, [s]) => a + (board[s]?.total || 0), 0); const weighted = open.reduce((a, [s]) => a + (bstats?.stages?.[s]?.value || 0) * (W[s] || 0), 0); const rotting = open.reduce((a, [s]) => a + (bstats?.stages?.[s]?.rotting || 0), 0); return <div className="card" style={{ marginBottom: 12, padding: "14px 16px" }}>
        <div className="rowflex" style={{ justifyContent: "space-between", flexWrap: "wrap" }}><b style={{ fontSize: 16 }}>Pipeline — {money(totV)} open across {num(totN)} leads</b><span className="muted">Probability-weighted: <b style={{ color: "#0E5C3A" }}>{money(weighted)}</b>{rotting ? <span style={{ color: "#b91c1c", fontWeight: 700 }}> · {num(rotting)} rotting</span> : ""}</span></div>
        <div className="pipeFlow" style={{ marginTop: 10 }}>{BOARD_STAGES.filter(([s]) => s !== "CLOSED").map(([s, lab]) => { const v = bstats?.stages?.[s]?.value || 0; const pct = Math.max(3, Math.round(100 * v / Math.max(1, totV + (bstats?.stages?.WON?.value || 0)))); return <button key={s} className={"pipeSeg seg-" + s} style={{ flex: pct }} title={`${lab}: ${money(v)}`} onClick={() => document.getElementById("pcol-" + s)?.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" })}>{lab} · {money(v)}</button>; })}</div>
        <p className="tiny muted" style={{ margin: "8px 0 0" }}>The weighted figure applies each stage's historical close probability — it is a planning estimate, not revenue. Signed contract value lives on Home's money cards.</p>
      </div>; })()}
      <div className="kanban">{BOARD_STAGES.map(([st, lab]) => { const bs = bstats?.stages?.[st]; const COLC: Record<string, string> = { NEW: "#64748B", WORKING: "#0284C7", QUALIFIED: "#0D9488", PROPOSAL: "#D97706", SENT: "#7C3AED", FOLLOWUP: "#EA580C", WON: "#0E5C3A", CLOSED: "#94A3B8" }; return <div className={"pcol" + (overCol === st && st !== "CLOSED" ? " over" : "")} id={"pcol-" + st} key={st} onDragOver={e => { e.preventDefault(); if (st !== "CLOSED") setOverCol(st); }} onDragLeave={() => setOverCol("")} onDrop={() => { dropStage(st); setOverCol(""); }} style={st === "CLOSED" ? { opacity: 0.8 } : {}}>
        <div className="pcolHead"><span className="pdot" style={{ background: COLC[st] }}></span><b>{lab}</b><span className="pcount">{num(board[st]?.total ?? 0)}</span></div>
        {bs && st !== "CLOSED" && <div className="pcolSub">{money(bs.value)} · median {bs.median_age_days}d{bs.rotting ? <span style={{ color: "#b91c1c", fontWeight: 700 }}> · {bs.rotting} rotting</span> : ""}</div>}
        {(board[st]?.items || []).map((l: any) => { const owner = users.find((u: any) => u.id === l.owner_id); const ageD = Math.max(0, Math.floor((Date.now() - new Date(l.created_at).getTime()) / 86400000)); const overdueNext = l.next_action_due_at && new Date(l.next_action_due_at) < new Date() && st !== "WON"; return <div className="pcard" key={l.id} draggable onDragStart={() => setDragId(l.id)} onClick={() => openLead(l.id)} style={l.hold_flag ? { borderLeft: "4px solid #D97706" } : {}}>
          <div className="rowflex" style={{ justifyContent: "space-between", alignItems: "baseline" }}><b className="pcust">{l.contact_name || "—"}</b><span className="pval">{money(l.est_value)}</span></div>
          <div className="psvc">{l.service_requested}</div>
          <div className="pfoot"><span className="pown" title={owner ? owner.name : "Unassigned"}>{owner ? <span className="pava">{owner.name.split(" ").map((x: string) => x[0]).slice(0, 2).join("")}</span> : <span className="punassigned">Unassigned</span>}</span>
          {(l.ai_score || 0) >= 70 && <span className="phot">{l.ai_score}</span>}
          <span className="page">{ageD}d</span>
          {!!l.hold_flag && <span className="phot" style={{ background: "#FEF3C7", color: "#92400E" }}>Hold</span>}</div>
          {l.next_action && <div className="pnext" style={overdueNext ? { color: "#b91c1c", fontWeight: 700 } : {}}>→ {l.next_action}{l.next_action_due_at ? " · " + dOnly(l.next_action_due_at) : ""}{overdueNext ? " overdue" : ""}</div>}
        </div>; })}
        {(board[st]?.items || []).length === 0 && <div className="pempty">Nothing here{st !== "CLOSED" ? " — drag a card in" : ""}.</div>}
        {(board[st]?.total || 0) > 25 && <p className="muted" style={{ fontSize: 12 }}>+ {num(board[st].total - 25)} more — use Table view to page through all</p>}
      </div>; })}</div>
      </div>)}
    {mode === "board" && <p className="muted" style={{ fontSize: 12.5 }}>Drag cards between stages — backward, forward, skip: all allowed. Dropping on Won asks for confirmation when there's no signed proposal; Closed is display-only (close from the record, with a reason).</p>}
  </div>);
}


function MessagesPanel({ lead }: any) {
  const [msgs, setMsgs] = useState<any[]>([]); const [ch, setCh] = useState("email"); const [subject, setSubject] = useState(""); const [body, setBody] = useState(""); const [note, setNote] = useState("");
  const [fups, setFups] = useState<any[]>([]);
  const loadF = () => { api(`/api/leads/${lead.id}/followups`).then(setFups).catch(() => {}); };
  useEffect(loadF, []);
  const load = () => { api(`/api/leads/${lead.id}/messages`).then(setMsgs).catch(() => {}); };
  useEffect(load, []);
  const [att, setAtt] = useState<any[]>([]);
  const send = async () => { const r = await api(`/api/leads/${lead.id}/message`, { method: "POST", body: { channel: ch, subject, body, attachments: ch === "email" ? att.map((x: any) => ({ kind: x.kind, id: x.id })) : [] } }).catch((e: any) => ({ error: e.message })); if (r.error) { setNote("Not sent: " + r.error); return; } setNote(`Queued via ${ch} → status: ${r.status}${r.status === "test_mode" ? " (test mode — recorded in the outbox, not actually sent until provider keys are set)" : ""}`); setBody(""); setSubject(""); setAtt([]); load(); };
  const activeFup = fups.find((f: any) => f.status === "active");
  return <div className="card"><h3 style={{ marginTop: 0 }}>Messages to {lead.contact_name || "customer"}</h3>
    {activeFup && <div className="ok" style={{ marginBottom: 10 }}>Automatic follow-ups running — step {(activeFup.step_idx || 0) + 1}, next nudge {dt(activeFup.next_due_at)}. Stops on signature or final outcome. <button className="btn ghost small" onClick={async () => { await api(`/api/leads/${lead.id}/followups/stop`, { method: "POST", body: {} }); loadF(); }}>Stop sequence</button></div>}
    <div className="chipRow"><button className={`chip ${ch === "email" ? "on" : ""}`} onClick={() => setCh("email")}>Email {lead.contact_email || "(none on file)"}</button><button className={`chip ${ch === "sms" ? "on" : ""}`} onClick={() => setCh("sms")}>SMS {lead.contact_phone || "(none)"}{lead.consent_contact_ok ? "" : " · no consent"}</button></div>
    {ch === "email" && <input placeholder="Subject" value={subject} onChange={e => setSubject(e.target.value)} style={{ marginBottom: 8 }} />}
    <textarea placeholder={ch === "sms" ? "Text message…" : "Message…"} value={body} onChange={e => setBody(e.target.value)} rows={4} style={{ width: "100%" }} />
    {ch === "email" && <AttachPicker leadId={lead.id} value={att} onChange={setAtt} />}
    <div className="rowflex" style={{ marginTop: 8 }}><button className="btn" disabled={!body.trim()} onClick={send}>Send {ch === "sms" ? "text" : "email"}{att.length && ch === "email" ? ` (${att.length} attached)` : ""}</button><EnhanceBtn text={body} onText={setBody} purpose="customer message" />{note && <span className="muted">{note}</span>}</div>
    <h4 style={{ marginBottom: 6 }}>History</h4>
    {msgs.length === 0 && <p className="muted">Nothing sent yet.</p>}
    {msgs.map((m: any) => <p key={m.id} style={{ margin: "6px 0", borderBottom: "1px solid #eef2f7", paddingBottom: 6, ...(m.direction === "in" ? { background: "#f0f9ff", borderRadius: 8, padding: 8 } : {}) }}><b>{m.direction === "in" ? "↩ Customer reply" : m.channel === "sms" ? "💬" : "✉"} {m.direction === "in" ? "" : m.to_addr}</b> · <span className="tinyBadge">{m.status}</span> <span className="muted">{dt(m.created_at)}</span>{m.subject ? <><br /><b>{m.subject}</b></> : ""}<br /><span className="muted">{m.body.slice(0, 220)}</span></p>)}
  </div>;
}

function CrewTime({ lead, users, reloadLead }: any) {
  const [lab, setLab] = useState<any>(null); const [msg, setMsg] = useState("");
  const [form, setForm] = useState<any>({ worker_name: "", entry_date: new Date().toISOString().slice(0, 10), hours: "", note: "" });
  const [addUser, setAddUser] = useState(""); const [roster, setRoster] = useState<any[]>([]);
  useEffect(() => { api("/api/workers").then(setRoster).catch(() => {}); }, []);
  const load = () => { api("/api/leads/" + lead.id + "/labor").then(setLab).catch(() => {}); };
  useEffect(load, [lead.id]);
  if (!lab) return <p className="muted">Loading crew & time…</p>;
  const sector = lead.sector || "private";
  const setLeadField = async (patch: any, ok: string) => { await api("/api/leads/" + lead.id, { method: "PATCH", body: patch }); setMsg(ok); reloadLead && reloadLead(); };
  const logTime = async () => { if (!form.worker_name.trim() || !(Number(form.hours) > 0)) return setMsg("Type a worker name and hours first — a name is all a worker needs, no account required."); const r = await offlinePost(`/api/leads/${lead.id}/time`, { worker_name: form.worker_name.trim(), entry_date: form.entry_date, hours: Number(form.hours), note: form.note }, "time entry"); if ((r as any).__offline) { setMsg("No signal — time saved on this device and queued to sync when you are back."); setForm({ ...form, hours: "", note: "" }); return; } setMsg(r.rated ? `Logged ${r.entry.hours}h for ${r.worker.name} at ${money(r.entry.rate)}/hr (${r.entry.class_name}, ${sector} rate) ✓` : `Logged for ${r.worker.name} — but they have NO rate class, so it costed $0. Set their class in Settings → Workers.`); setForm({ ...form, hours: "", note: "" }); load(); };
  const crewIds = new Set(lab.crew.map((c: any) => c.worker_id || c.user_id));
  const margin = lead.est_value > 0 ? Math.round((lab.cost / lead.est_value) * 100) : null;
  return (<div>
    <div className="grid2">
      <div className="card" style={{ margin: 0 }}><h4 style={{ marginTop: 0 }}>Project setup</h4>
        <label className="f">Sector — decides which rate column applies</label>
        <select value={sector} onChange={e => setLeadField({ sector: e.target.value }, "Sector saved ✓")}><option value="private">Private — standard rates</option><option value="government">Government — prevailing-wage rates</option></select>
        <label className="f">Project manager</label>
        <select value={lead.pm_id || ""} onChange={e => setLeadField({ pm_id: e.target.value || null }, "Project manager saved ✓")}><option value="">— Unassigned —</option>{users.map((u: any) => <option key={u.id} value={u.id}>{u.name} ({u.role})</option>)}</select>
        <p className="muted">The PM owns this job day-to-day; the crew below is who actually works (and gets costed) on it.</p></div>
      <div className="card" style={{ margin: 0 }}><h4 style={{ marginTop: 0 }}>Labor on this job</h4>
        <div className="kpis" style={{ gridTemplateColumns: "1fr 1fr 1fr" }}>
          <div className="kpi"><div className="lab">Hours</div><div className="val">{lab.hours}</div><div className="hint">logged to date</div></div>
          <div className="kpi"><div className="lab">Labor cost</div><div className="val">{money(lab.cost)}</div><div className="hint">{margin !== null ? `${margin}% of ${money(lead.est_value)} job value` : "costed at logged rates"}</div></div>
          <div className="kpi"><div className="lab">Crew</div><div className="val">{lab.crew.length}</div><div className="hint">assigned workers</div></div>
        </div>
        {lab.unrated_hours > 0 && <p className="st fail" style={{ display: "inline-block" }}>{lab.unrated_hours}h logged with no rate class — costed $0. Fix in Settings → Labor & Rates.</p>}
      </div>
    </div>
    {msg && <div className="ok" style={{ marginTop: 10 }}>{msg}</div>}
    <h4>Crew</h4>
    <div className="chipRow">{lab.crew.map((c: any) => <span key={c.id} className="chip on">{c.name} · {c.class_name || "no class"}<button className="btn ghost small" style={{ marginLeft: 6, padding: "0 6px" }} onClick={async () => { const r = await api(`/api/leads/${lead.id}/crew/${c.worker_id || c.user_id}`, { method: "DELETE" }); setLab(r); }}>✕</button></span>)}{lab.crew.length === 0 && <span className="muted">No crew yet — type a name below, or just log time and they're added automatically.</span>}</div>
    <div className="rowflex" style={{ marginTop: 8 }}><input list="rosterNames" placeholder="Add a worker by name…" value={addUser} onChange={e => setAddUser(e.target.value)} style={{ minWidth: 220 }} /><button className="btn ghost small" disabled={!addUser.trim()} onClick={async () => { const r = await api(`/api/leads/${lead.id}/crew`, { method: "POST", body: { worker_name: addUser.trim() } }); setLab(r); setAddUser(""); }}>Add to crew</button><span className="muted">Workers are a roster — names only, no logins, no seats used.</span></div>
    <h4>Log time against this job</h4>
    <div className="rowflex">
      <input list="rosterNames" placeholder="Worker name — type a new one to add them" value={form.worker_name} onChange={e => setForm({ ...form, worker_name: e.target.value })} style={{ minWidth: 240 }} /><datalist id="rosterNames">{roster.filter((w: any) => w.active).map((w: any) => <option key={w.id} value={w.name}>{w.class_name || "no class"}{w.linked_user_id ? " · team" : ""}</option>)}</datalist>
      <input type="date" value={form.entry_date} onChange={e => setForm({ ...form, entry_date: e.target.value })} />
      <input type="number" min="0" step="0.25" placeholder="Hours" style={{ width: 90 }} value={form.hours} onChange={e => setForm({ ...form, hours: e.target.value })} />
      <input placeholder="Note (phase, task…)" value={form.note} onChange={e => setForm({ ...form, note: e.target.value })} style={{ flex: 1 }} />
      <button className="btn small" onClick={logTime}>Log time</button>
    </div>
    <table style={{ marginTop: 10 }}><thead><tr><th>Date</th><th>Worker</th><th>Class</th><th>Hours</th><th>Rate</th><th>Cost</th><th>Note</th><th></th></tr></thead><tbody>
      {lab.entries.map((e: any) => <tr key={e.id}><td>{e.entry_date}</td><td>{e.worker}</td><td>{e.class_name || <span className="st fail">unrated</span>}</td><td>{e.hours}</td><td>{e.rate > 0 ? money(e.rate) : "—"}</td><td><b>{money(e.amount)}</b></td><td className="muted">{e.note}</td><td><button className="btn ghost small" onClick={async () => { const r = await api("/api/time-entries/" + e.id, { method: "DELETE" }); setLab(r); }}>✕</button></td></tr>)}
      {lab.entries.length === 0 && <tr><td colSpan={8} className="muted">No time logged yet. Every entry snapshots the worker's {sector} rate, so the job's true labor cost is always known — and later rate changes never rewrite history.</td></tr>}
    </tbody></table>
  </div>);
}

// v77: the numbered chain — Lead L… → Quote Q… → Project P… — visible from every link.
function ChainLine({ leadNo, quoteNo, projectNo, onLead, onJob }: any) {
  if (!leadNo && !quoteNo && !projectNo) return null;
  const chip = { background: "#E7F2EB", color: "#0E5C3A", border: "1px solid #BFE3CE", borderRadius: 999, padding: "2px 9px", fontSize: 12, fontWeight: 700 } as any;
  return <div className="rowflex" style={{ gap: 6, margin: "6px 0", flexWrap: "wrap" }}>
    <span className="muted" style={{ fontSize: 12 }}>Chain:</span>
    {leadNo && <span style={chip} {...(onLead ? { onClick: onLead, className: "clickable" } : {})}>{leadNo}</span>}
    {quoteNo && <>{leadNo && <span className="muted">→</span>}<span style={chip} {...(onLead ? { onClick: onLead, className: "clickable" } : {})}>{quoteNo}</span></>}
    {projectNo && <>{(leadNo || quoteNo) && <span className="muted">→</span>}<span style={chip} {...(onJob ? { onClick: onJob, className: "clickable" } : {})}>{projectNo}</span></>}
  </div>;
}

function LeadDetail({ id, users, priceBook, close, refresh, openJob, openApprovals }: any) {
  const [d, setD] = useState<any>(null); const [edit, setEdit] = useState<any>(null); const [msg, setMsg] = useState("");
  const [act, setAct] = useState<any>({ type: "call", body: "", outcome: "" }); const [sug, setSug] = useState<any>(null);
  useEffect(() => { api("/api/ai/suggest/" + id).then(setSug).catch(() => {}); }, [id, d?.lead?.state]);
  const [items, setItems] = useState<any[]>([]); const [check, setCheck] = useState<any>(null); const [tab, setTab] = useState("details"); const [overrideReason, setOverrideReason] = useState("");
  const [finalPick, setFinalPick] = useState<any>(null); // {to, reason, confirm}
  const [validDays, setValidDays] = useState(30); const [useOpts, setUseOpts] = useState(false); const [optB, setOptB] = useState<any[]>([]); const [optC, setOptC] = useState<any[]>([]);
  const [docTpls, setDocTpls] = useState<any[]>([]); const [docTpl, setDocTpl] = useState(""); const [tplTouched, setTplTouched] = useState(false);
  useEffect(() => { api("/api/doc-templates").then((l: any[]) => setDocTpls(l)).catch(() => {}); }, []);
  // Smart picker (v33): preselect the template mapped to this lead's service;
  // the workspace default otherwise. A manual change is never overridden.
  useEffect(() => { if (tplTouched || !docTpls.length) return; const norm = (s: any) => String(s || "").toLowerCase().trim().replace(/\s+/g, " "); const svc = norm(d?.lead?.service_requested); const pick = (svc && docTpls.find((t: any) => t.applies_to && norm(t.applies_to) === svc)) || docTpls.find((t: any) => t.is_default) || docTpls[0]; if (pick) setDocTpl(pick.id); }, [docTpls, d?.lead?.service_requested, tplTouched]);
  const load = () => { api("/api/leads/" + id).then(r => { setD(r); setEdit({ ...r.lead }); }).catch(e => setMsg(e.message)); };
  useEffect(load, [id]);
  useEffect(() => { api(`/api/leads/${id}/touch`, { method: "POST", body: { kind: "open" } }).catch(() => {}); }, [id]);
  useEffect(() => { const h = (e: KeyboardEvent) => { if (e.key === "Escape") close(); }; window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h); }, []);
  if (!d) return <div className="modalWrap"><div className="modal">Loading… {msg}</div></div>;
  const l = d.lead;
  const PATH = ["NEW", "WORKING", "QUALIFIED", "PROPOSAL", "SENT", "FOLLOWUP", "WON"];
  const pathIdx = PATH.indexOf(l.state);
  const save = async () => { try { await api("/api/leads/" + id, { method: "PATCH", body: { service_requested: edit.service_requested, est_value: Number(edit.est_value) || 0, urgency: edit.urgency, owner_id: edit.owner_id, pm_id: edit.pm_id || null, approver_id: edit.approver_id || null, next_action: edit.next_action, notes: edit.notes, location: edit.location, contact: { name: edit.contact_name, phone: edit.contact_phone, email: edit.contact_email } } }); setMsg("Saved ✓"); load(); refresh && refresh(); } catch (e: any) { setMsg(e.message); } };
  const transit = async (to: string, extra: any = {}) => { try { await api(`/api/leads/${id}/transition`, { method: "POST", body: { to_state: to, ...extra } }); setMsg("Moved ✓"); load(); refresh && refresh(); } catch (e: any) { setMsg(e.message); } };
  const stageTo = async (to: string, extra: any = {}) => { try { await api(`/api/leads/${id}/stage`, { method: "POST", body: { to, ...extra } }); setMsg(`Moved to ${to.replaceAll("_", " ")} ✓`); toast(`Moved to ${to.replaceAll("_", " ")} ✓`); setFinalPick(null); load(); refresh && refresh(); } catch (e: any) { if (e.message === "reason_required") { setFinalPick({ to, reason: "", confirm: false }); setMsg(`${to.replaceAll("_", " ")} needs a reason — pick one below.`); } else if (e.message === "won_needs_confirmation") { setFinalPick({ to: "WON", reason: "", confirm: false }); setMsg("No signed proposal on this lead — confirm below if this is a verbal/legacy win."); } else setMsg(e.message); } };
  const applyFinal = async () => { if (!finalPick) return; const extra: any = {}; if (finalPick.reason) extra.lost_reason = finalPick.reason; if (finalPick.to === "WON" && finalPick.confirm) extra.confirm_no_proposal = true; await stageTo(finalPick.to, extra); };
  const buildProposal = async () => { try { const clean = items.filter(i => i.price_book_item_id); if (!clean.length) return setMsg("Add at least one price-book line item"); const body: any = { line_items: clean.map(i => ({ price_book_item_id: i.price_book_item_id, qty: Number(i.qty) || 1, unit_price: i.unit_price !== undefined && i.unit_price !== "" ? Number(i.unit_price) : undefined, template_id: docTpl || undefined, override_reason: overrideReason || undefined })), valid_days: validDays || undefined, override_reason: overrideReason || undefined };
    if (useOpts) { const mk = (arr: any[]) => arr.filter(i => i.price_book_item_id).map(i => ({ price_book_item_id: i.price_book_item_id, qty: Number(i.qty) || 1 })); const b2 = mk(optB), c2 = mk(optC); if (!b2.length && !c2.length) return setMsg("Options need at least one priced option with line items"); body.options = [{ name: "Essential", line_items: body.line_items }, ...(b2.length ? [{ name: "Recommended", line_items: b2 }] : []), ...(c2.length ? [{ name: "Complete", line_items: c2 }] : [])]; }
    await api(`/api/leads/${id}/proposals`, { method: "POST", body }); setMsg(useOpts ? "Proposal drafted with options — the customer picks one on the sign page" : "Proposal drafted from price book ✓"); setItems([]); setOptB([]); setOptC([]); load(); } catch (e: any) { setMsg(e.message); } };
  const optEditor = (arr: any[], setArr: any, label: string) => <div style={{ border: "1px dashed #cbd5e1", borderRadius: 8, padding: 8, marginTop: 6 }}><b style={{ fontSize: 13 }}>{label}</b>{arr.map((it: any, i: number) => <div className="rowflex" key={i} style={{ marginTop: 4 }}><select style={{ flex: 2 }} value={it.price_book_item_id || ""} onChange={e => { const n = [...arr]; n[i] = { ...n[i], price_book_item_id: e.target.value }; setArr(n); }}><option value="">Choose item…</option>{priceBook.map((pb: any) => <option key={pb.id} value={pb.id}>{pb.name} — {money(pb.standard_price)}</option>)}</select><input style={{ width: 60 }} type="number" value={it.qty || 1} onChange={e => { const n = [...arr]; n[i] = { ...n[i], qty: e.target.value }; setArr(n); }} /><button className="btn ghost small" onClick={() => setArr(arr.filter((_: any, x: number) => x !== i))}>✕</button></div>)}<button className="btn ghost small" style={{ marginTop: 4 }} onClick={() => setArr([...arr, { qty: 1 }])}>+ Line</button></div>;
  return (<div className="modalWrap"><div className="modal">
    <div className="rowflex" style={{ justifyContent: "space-between" }}><h3 style={{ margin: 0 }}>{l.lead_no ? l.lead_no + " · " : ""}{l.service_requested} — {l.contact_name}</h3><button className="btn ghost small" onClick={close}>Close</button></div>
    <p className="muted" style={{ margin: "6px 0" }}>{l.contact_phone || ""} {l.contact_email ? "· " + l.contact_email : ""} · {l.location || ""} · created {dt(l.created_at)}</p>
    <LeadLabels leadId={id} />
    <ChainLine leadNo={l.lead_no} quoteNo={(d.proposals || []).filter((p: any) => p.status === "signed").slice(-1)[0]?.quote_no || (d.proposals || []).slice(-1)[0]?.quote_no} projectNo={d.job_project_no} onJob={d.job_id && openJob ? () => openJob(d.job_id) : undefined} />
    <div className="rowflex"><Badge s={l.state} /><b>{money(l.est_value)}</b><span className="muted">Owner: {l.owner_name || "—"} · PM: {l.pm_id ? "assigned" : "none"} · Next: {l.next_action || "—"} ({dOnly(l.next_action_due_at)})</span>
      <button className="btn ghost small" title="Favorite" onClick={async () => { await api("/api/favorites", { method: "POST", body: { entity_type: "lead", entity_id: id } }); setMsg("Favorite toggled ⭐"); }}>⭐</button>
      {!l.converted_at && <button className="btn ghost small" onClick={async () => { const r = await api(`/api/leads/${id}/convert`, { method: "POST", body: {} }); setMsg(`Converted — customer: ${r.account?.name || ""}`); load(); }}>⇄ Convert to customer</button>}
      {l.converted_at && <span className="tinyBadge" style={{ background: "#dcfce7", color: "#166534" }}>Converted customer</span>}</div>
    {pathIdx >= 0 ? <div className="path">{PATH.map((st, i) => <div key={st} className={`stage ${i < pathIdx ? "done" : i === pathIdx ? "cur" : ""}`} title={st} onClick={() => { if (st === l.state) return; if (st === "WON") setFinalPick({ to: "WON", reason: "", confirm: false }); else stageTo(st); }}>{st.replaceAll("_", " ")}</div>)}</div>
      : <div className="pathFinal" style={{ background: "#fee2e2", color: "#991b1b" }}>Closed: {l.state.replaceAll("_", " ")}{l.lost_reason ? " · " + l.lost_reason : ""} <button className="btn small" style={{ marginLeft: 10 }} onClick={async () => { await api(`/api/leads/${id}/reopen`, { method: "POST", body: {} }); setMsg("Reopened — the outcome record was superseded, not deleted"); load(); refresh && refresh(); }}>↩ Reopen this lead</button></div>}
    <p className="muted" style={{ fontSize: 12, margin: "2px 0 6px" }}>Stages move freely — forward, back, skip. Nothing here is a dead end; every move is on the timeline. {l.hold_flag ? <span className="st fail">On hold: {l.hold_reason || ""}{l.hold_until ? " until " + dOnly(l.hold_until) : ""} <button className="btn ghost small" onClick={async () => { await api(`/api/leads/${id}/hold`, { method: "POST", body: { clear: true } }); load(); }}>Clear hold</button></span> : <button className="btn ghost small" onClick={async () => { const reason = prompt("Hold reason (e.g. waiting on site access)"); if (reason === null) return; const until = prompt("Wake date (YYYY-MM-DD, blank = none)") || undefined; await api(`/api/leads/${id}/hold`, { method: "POST", body: { reason, until } }); load(); }}>Put on hold</button>}</p>
    {finalPick && <div className="card" style={{ margin: "8px 0", borderLeft: "4px solid #b45309" }}><b>Close as {finalPick.to.replaceAll("_", " ")}</b>
      {(finalPick.to === "LOST" || finalPick.to === "NO_RESPONSE") && <div style={{ marginTop: 8 }}><label className="f">Reason — this is what the loss data learns from</label><select value={finalPick.reason} onChange={e => setFinalPick({ ...finalPick, reason: e.target.value })}><option value="">Pick a reason…</option>{["price", "timing", "competitor", "no_budget", "unresponsive", "went_diy", "not_a_fit", "other"].map(r => <option key={r} value={r}>{r.replaceAll("_", " ")}</option>)}</select></div>}
      {finalPick.to === "WON" && <label className="check" style={{ marginTop: 8 }}><input type="checkbox" style={{ width: "auto" }} checked={finalPick.confirm} onChange={e => setFinalPick({ ...finalPick, confirm: e.target.checked })} /><span>No signed proposal — this is a verbal / legacy win, create the job anyway</span></label>}
      <div className="rowflex" style={{ marginTop: 10 }}><button className="btn small" disabled={(finalPick.to === "LOST" || finalPick.to === "NO_RESPONSE") && !finalPick.reason} onClick={applyFinal}>Confirm — close as {finalPick.to.replaceAll("_", " ")}</button><button className="btn ghost small" onClick={() => setFinalPick(null)}>Cancel</button></div></div>}
    {msg && <div className={msg.includes("✓") ? "ok" : "err"}>{msg}</div>}
    {sug && <div className="card" style={{ margin: "10px 0", padding: "10px 14px", display: "flex", gap: 12, alignItems: "center", background: "#f6f9f6" }}><span style={{ color: sug.temperature === "hot" ? "#b91c1c" : sug.temperature === "warm" ? "#b45309" : "#64748b", display: "inline-flex" }}><Ico n="flag" s={18} /></span><div style={{ flex: 1 }}><b>AI · {sug.score}/100 ({sug.temperature}) — {sug.suggestion.label}</b><br /><span className="muted">{sug.suggestion.detail}</span>{(sug.flags || []).length > 0 && <span className="muted"> · flags: {sug.flags.join(", ").replaceAll("_", " ")}</span>}</div>
      {sug.suggestion.kind === "nudge" && <button className="btn small" onClick={async () => { const r = await api("/api/ai/nudge", { method: "POST", body: { lead_id: id } }); setMsg(`Nudge sent by ${r.channel} (${String(r.status).replaceAll("_", " ")}) ✓`); }}>Nudge now</button>}
      {sug.suggestion.kind === "fix_step" && <button className="btn small" onClick={async () => { await api("/api/leads/" + id, { method: "PATCH", body: { next_action: "Follow up", next_action_due_at: new Date(Date.now() + 86400000).toISOString() } }); setMsg("Next step set for tomorrow ✓"); load(); }}>Set for tomorrow</button>}
    </div>}
    {d.next_step && d.next_step.kind !== "closed" && <div className="nextbar"><div style={{ flex: 1 }}><b>▶ Next step: {d.next_step.label}</b><br /><span style={{ opacity: .85, fontSize: 12.5 }}>{d.next_step.detail}</span></div>
      {(() => { const k = d.next_step.kind; const goTab = (t: string, label: string) => <button className="btn small" style={{ background: "#fff", color: "#14532d" }} onClick={() => setTab(t)}>{label}</button>;
        const act = async (fn: () => Promise<any>, ok: string) => { try { await fn(); toast(ok); load(); } catch (e: any) { setMsg(e.message); } };
        if (k === "call") return <span style={{ display: "inline-flex", gap: 6 }}><button className="btn small" style={{ background: "#fff", color: "#14532d" }} onClick={() => act(() => api(`/api/leads/${id}/contact`, { method: "POST", body: { type: "call", body: "First contact call — logged from Next step", outcome: "contacted" } }), "Call logged — first contact recorded ✓")}>Log the call</button>{goTab("messages", "Message instead →")}</span>;
        if (k === "nudge") return <button className="btn small" style={{ background: "#fff", color: "#14532d" }} onClick={() => act(async () => { const r = await api("/api/ai/nudge", { method: "POST", body: { lead_id: id } }); if (r.status === "suppressed") throw new Error("Suppressed — on the do-not-contact list"); }, "Nudge sent ✓")}>Send the nudge</button>;
        if (k === "reactivate") return <button className="btn small" style={{ background: "#fff", color: "#14532d" }} onClick={() => act(() => api("/api/tasks", { method: "POST", body: { lead_id: id, type: "follow_up", title: "Reactivation: call today — decide if this is pipeline or history" } }), "Follow-up task created ✓")}>Create follow-up task</button>;
        if (k === "approve") return <button className="btn small" style={{ background: "#fff", color: "#14532d" }} onClick={() => { if (openApprovals) openApprovals(); else setTab("proposals"); }}>Open the approval →</button>;
        if (k === "fix_step") return <button className="btn small" style={{ background: "#fff", color: "#14532d" }} onClick={() => act(() => api("/api/leads/" + id, { method: "PATCH", body: { next_action: "Follow up", next_action_due_at: new Date(Date.now() + 86400000).toISOString() } }), "Next step set for tomorrow ✓")}>Set next step: tomorrow</button>;
        if (k === "assign") return <select defaultValue="" style={{ width: 190, background: "#fff", color: "#14532d", fontWeight: 600 }} onChange={e => { const v = e.target.value; if (v) act(() => api("/api/leads/" + id, { method: "PATCH", body: { owner_id: v } }), "Owner assigned ✓"); }}><option value="">Assign owner…</option>{users.map((u: any) => <option key={u.id} value={u.id}>{u.name} ({u.role})</option>)}</select>;
        if (k === "job") return <button className="btn small" style={{ background: "#fff", color: "#14532d" }} onClick={async () => { if (d.job_id && openJob) { openJob(d.job_id); } else { const r = await api("/api/jobs", { method: "POST", body: { lead_id: id } }).catch((e: any) => ({ error: e.message })); if (r.error) setMsg(r.error); else { toast("Job created ✓"); if (r.id && openJob) openJob(r.id); else load(); } } }}>{d.job_id ? "Open the job →" : "Create the job →"}</button>;
        if (["call", "nudge", "reactivate", "work"].includes(k)) return goTab("messages", "Open messages →");
        return null; })()}
    </div>}
    {d.next_step && d.next_step.kind === "closed" && <div className="card" style={{ margin: "10px 0", padding: "10px 14px", background: "#f8fafc" }}><b>{d.next_step.label}</b> <span className="muted">{d.next_step.detail}</span></div>}
    <div className="tabs"><button className={tab === "details" ? "on" : ""} onClick={() => setTab("details")}>Details</button><button className={tab === "activity" ? "on" : ""} onClick={() => setTab("activity")}>Activity & Tasks</button><button className={tab === "proposals" ? "on" : ""} onClick={() => setTab("proposals")}>Proposals & Files ({d.proposals.length})</button><button className={tab === "messages" ? "on" : ""} onClick={() => setTab("messages")}>Messages</button><button className={tab === "crew" ? "on" : ""} onClick={() => setTab("crew")}>Crew & Time</button><button className={tab === "feed" ? "on" : ""} onClick={() => setTab("feed")}>Feed & Notes</button></div>
    {tab === "feed" && <div><FeedPanel type="lead" id={id} /><div style={{ marginTop: 16 }}><NotesPanel type="lead" id={id} /></div></div>}
    {tab === "details" && <div>
      <div className="formgrid">
        <div><label className="f">Contact name</label><input value={edit.contact_name || ""} onChange={e => setEdit({ ...edit, contact_name: e.target.value })} /></div>
        <div><label className="f">Phone</label><input value={edit.contact_phone || ""} onChange={e => setEdit({ ...edit, contact_phone: e.target.value })} /></div>
        <div><label className="f">Email</label><input value={edit.contact_email || ""} onChange={e => setEdit({ ...edit, contact_email: e.target.value })} /></div>
        <div><label className="f">Service</label><input value={edit.service_requested || ""} onChange={e => setEdit({ ...edit, service_requested: e.target.value })} /></div>
        <div><label className="f">Estimated value ($)</label><input type="number" value={edit.est_value ?? 0} onChange={e => setEdit({ ...edit, est_value: e.target.value })} /></div>
        <div><label className="f">Urgency</label><select value={edit.urgency || ""} onChange={e => setEdit({ ...edit, urgency: e.target.value })}><option value="emergency">Emergency</option><option value="this_week">This week</option><option value="flexible">Flexible</option></select></div>
        <div><label className="f">Owner</label><select value={edit.owner_id || ""} onChange={e => setEdit({ ...edit, owner_id: e.target.value })}><option value="">— unassigned —</option>{users.map((u: any) => <option key={u.id} value={u.id}>{u.name} ({u.role})</option>)}</select></div>
        <div><label className="f">Project manager</label><select value={edit.pm_id || ""} onChange={e => setEdit({ ...edit, pm_id: e.target.value })}><option value="">— none —</option>{users.map((u: any) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></div>
        <div className="full"><label className="f">Next action</label><input value={edit.next_action || ""} onChange={e => setEdit({ ...edit, next_action: e.target.value })} /></div>
        <div className="full"><label className="f">Notes / job details</label><textarea rows={3} value={edit.notes || ""} onChange={e => setEdit({ ...edit, notes: e.target.value })} /></div>
      </div>
      <div className="rowflex" style={{ marginTop: 12 }}><button className="btn" onClick={save}>Save changes</button>
        <select style={{ width: 220 }} defaultValue="" onChange={e => { const v = e.target.value; e.target.value = ""; if (!v) return; if (FINALS.includes(v)) setFinalPick({ to: v, reason: "", confirm: false }); else stageTo(v); }}><option value="">Move to any stage…</option>{STATES.filter(s => s !== l.state).map(s => <option key={s} value={s}>{s.replaceAll("_", " ")}</option>)}</select>
        <button className="btn ghost" onClick={async () => setCheck(await api(`/api/leads/${id}/packet-check`, { method: "POST", body: {} }))}>Run readiness check</button></div>
      {check && <div className="card" style={{ marginTop: 12 }}><h3>Readiness — {check.complete ? "Everything in place" : "Gaps below (warnings, not walls — you can still move and send)"} · score {check.score}/100</h3>
        {["contact name", "contact phone or email", "service requested", "service location", "scope notes", "project manager", "proposal", "proposal line items from price book"].map((label: string) => { const okc = !(check.missing || []).includes(label); return <div className="check" key={label}><span className={`st ${okc ? "pass" : "fail"}`}>{okc ? "✓" : "✗"}</span><span>{label}{okc ? "" : " — missing"}</span></div>; })}
        {(check.flags || []).map((fl: string, i: number) => <p className="muted" key={i}>{fl}</p>)}</div>}
      <CustomFieldsSection objectType="lead" entityId={id} custom={(() => { try { return JSON.parse(l.custom || "{}"); } catch { return {}; } })()} reload={load} />
    </div>}
    {tab === "activity" && <div>
      <div className="card"><h3>Log contact (20 seconds)</h3>
        <div className="rowflex"><select style={{ width: 110 }} value={act.type} onChange={e => setAct({ ...act, type: e.target.value })}><option>call</option><option>text</option><option>email</option><option>visit</option></select><input style={{ flex: 1 }} placeholder="What happened?" value={act.body} onChange={e => setAct({ ...act, body: e.target.value })} /><button className="btn small" onClick={async () => { await api(`/api/leads/${id}/contact`, { method: "POST", body: act }); setAct({ type: "call", body: "", outcome: "" }); load(); }}>Log</button></div>
        <div className="feed" style={{ marginTop: 10 }}>{d.activities.map((a: any) => <div className="ev" key={a.id}><b>{a.type}</b> — {a.body} <span>· {a.user_name || ""} · {dt(a.created_at)}</span></div>)}{d.activities.length === 0 && <p className="muted">No activity logged yet.</p>}</div></div>
      <div className="card"><h3>Schedule a callback</h3><CallbackForm leadId={id} done={load} /></div>
      <div className="card"><h3>Tasks ({d.tasks.filter((t: any) => t.status === "open").length} open)</h3>
        {d.tasks.map((t: any) => <div className="check" key={t.id}><span className={`st ${t.status === "done" ? "pass" : ""}`}>{t.status === "done" ? "✓" : "○"}</span><span style={{ flex: 1 }}>{t.title} <span className="muted">due {dOnly(t.due_at)}</span></span>{t.status === "open" && <button className="btn ghost small" onClick={async () => { await api(`/api/tasks/${t.id}/complete`, { method: "POST", body: {} }); load(); }}>Done</button>}</div>)}
        <div className="feed" style={{ marginTop: 12 }}><h3>Timeline</h3>{d.events.map((e: any) => <div className="ev" key={e.id}><span className="chip" style={{ marginRight: 6 }}>{e.actor === "ai-automation" ? "agent" : e.actor === "system" ? "system" : "human"}</span>{e.type.replaceAll("_", " ")}{e.to_state ? ` → ${e.to_state}` : ""} <span>· {dt(e.created_at)}</span></div>)}</div></div>
    </div>}
    {tab === "messages" && <MessagesPanel lead={d.lead} />}
    {tab === "crew" && <CrewTime lead={l} users={users} reloadLead={load} />}
    {tab === "proposals" && <div>
      <AttachmentsPanel entityType="lead" entityId={id} />
      <div className="card"><h3>Proposals</h3>
        {d.proposals.map((p: any) => <div key={p.id} style={{ borderBottom: "1px solid #eef2f7", padding: "8px 0" }}><b>{p.quote_no ? p.quote_no + " · " : ""}v{p.version} · {money(p.total)}</b> · {p.status}{p.signed_at ? " · signed" : ""} · payment {p.payment_status || "—"}{(() => { const pm = (d as any).can_margin ? propMargin(p) : null; return pm ? <span className="tinyBadge" style={{ background: "#EEF2EF", color: "#334155", marginLeft: 6 }}>internal margin {money(pm.margin)} ({pm.pct}%)</span> : null; })()}{p.approval_state === "pending" ? <span className="tinyBadge" style={{ background: "#FEF3C7", color: "#92400E", marginLeft: 6 }}>Awaiting approval{p.approver_name ? " — " + p.approver_name : ""}</span> : p.approval_state === "approved" ? <span className="tinyBadge" style={{ background: "#DCFCE7", color: "#166534", marginLeft: 6 }}>Approved{p.approver_name ? " by " + p.approver_name : ""}</span> : (p.approval_state === "changes" || p.approval_state === "rejected") ? <span className="tinyBadge" style={{ background: "#FEE2E2", color: "#991B1B", marginLeft: 6 }}>{p.approval_state === "changes" ? "↩ Changes requested" : "Rejected"}{p.approver_name ? " by " + p.approver_name : ""}</span> : null}{p.view_count ? ` · viewed ${p.view_count}× (first ${dt(p.first_viewed_at)})` : " · not viewed yet"}{p.expires_at ? (new Date(p.expires_at) < new Date() && !p.signed_at ? ` · expired ${dOnly(p.expires_at)}` : ` · valid until ${dOnly(p.expires_at)}`) : ""}{p.options ? (() => { try { const o = JSON.parse(p.options); return ` · options: ${o.map((x: any) => `${x.name} ${money(x.total)}`).join(" / ")}${p.selected_option ? " → picked: " + p.selected_option : ""}`; } catch { return ""; } })() : ""}<br />
          <span className="rowflex" style={{ marginTop: 5 }}><button className="btn ghost small" onClick={async () => { const r = await api(`/api/proposals/${p.id}/sign-link`, { method: "POST", body: {} }); navigator.clipboard && navigator.clipboard.writeText(location.origin + "/sign/" + r.token); setMsg("Sign link copied: /sign/" + r.token); }}>Copy sign link</button>
          <button className="btn ghost small" onClick={async () => { const r = await api(`/api/proposals/${p.id}/deposit`, { method: "POST", body: {} }).catch((e: any) => ({ error: e.message })); if ((r as any).error) { setMsg("Deposit link failed: " + (r as any).error); return; } const link = (r as any).payment?.link || ""; if (navigator.clipboard) navigator.clipboard.writeText(link); setMsg(`Deposit link (${(r as any).mode} mode) copied: ${link}`); }}>Deposit link</button>
          <a className="btn ghost small" style={{ textDecoration: "none" }} href={`/api/proposals/${p.id}/docx`}>DOCX</a>
          <a className="btn ghost small" style={{ textDecoration: "none" }} href={`/print/proposal/${p.id}`} target="_blank" rel="noreferrer">Print / PDF</a>
          <button className="btn ghost small" onClick={async () => { const r = await api(`/api/proposals/${p.id}/clone`, { method: "POST", body: {} }); setMsg(`Cloned as v${r.version} (draft) ✓`); load(); }}>⧉ Clone</button>
          {p.status !== "signed" && p.status !== "withdrawn" && <button className="btn ghost small" onClick={async () => { if (!confirm("Withdraw this proposal? Its sign link stops working immediately.")) return; await api(`/api/proposals/${p.id}/withdraw`, { method: "POST", body: {} }); setMsg("Proposal withdrawn — its sign link no longer accepts a signature."); load(); }}>Withdraw</button>}
          <button className="btn ghost small" onClick={() => stageTo("SENT")}>Mark sent</button>
          {(p.approval_state === "none" || p.approval_state === "changes" || p.approval_state === "rejected") && !p.signed_at && <button className="btn ghost small" style={{ borderColor: "#92400E", color: "#92400E" }} onClick={async () => { const r = await api(`/api/proposals/${p.id}/submit`, { method: "POST", body: {} }).catch((e: any) => ({ error: e.message })); if (r.error) setMsg("Submit failed: " + r.error); else if (!r.required) setMsg(r.note || "No approval needed — you can send."); else setMsg(`✋ Submitted for approval — waiting on ${r.approver_name || "the approver"}. They've been notified.`); load(); }}>Submit for approval</button>}
          {p.approval_state === "pending" ? <button className="btn small" disabled title="This proposal is waiting for approval — it can only send after the owner or ops director approves it">Awaiting approval</button> : <button className="btn small" onClick={async () => { const r = await api(`/api/proposals/${p.id}/send`, { method: "POST", body: { channel: "email" } }).catch((e: any) => ({ error: e.message })); setMsg(r.error ? "Send failed: " + r.error : `Proposal emailed to customer — delivery status: ${r.status}${r.status === "test_mode" ? " (test mode: recorded, not sent — add RESEND_API_KEY to go live)" : ""}`); load(); }}>Send to customer</button>}
          <button className="btn ghost small" onClick={async () => { const r = await api(`/api/proposals/${p.id}/send`, { method: "POST", body: { channel: "sms" } }).catch((e: any) => ({ error: e.message })); setMsg(r.error ? "SMS failed: " + r.error : `Proposal texted — status: ${r.status}`); load(); }}>Text it</button></span></div>)}
        <label className="f">Build proposal — price book only</label>
        {items.map((it, i) => { const pb = priceBook.find((p: any) => p.id === it.price_book_item_id); const overridden = pb && it.unit_price !== undefined && it.unit_price !== "" && Number(it.unit_price) !== Number(pb.standard_price); return <div className="rowflex" key={i}><select style={{ flex: 2 }} value={it.price_book_item_id || ""} onChange={e => { const n = [...items]; n[i] = { ...n[i], price_book_item_id: e.target.value }; setItems(n); }}><option value="">Choose item…</option>{priceBook.map((pb2: any) => <option key={pb2.id} value={pb2.id}>{pb2.name} — {money(pb2.standard_price)}</option>)}</select><input style={{ width: 70 }} type="number" value={it.qty || 1} onChange={e => { const n = [...items]; n[i] = { ...n[i], qty: e.target.value }; setItems(n); }} title="Qty" /><input style={{ width: 95, borderColor: overridden ? "#d97706" : undefined, background: overridden ? "#fffbeb" : undefined }} type="number" placeholder={pb ? "Book " + money(pb.standard_price) : "Price"} value={it.unit_price ?? ""} onChange={e => { const n = [...items]; n[i] = { ...n[i], unit_price: e.target.value }; setItems(n); }} title="Unit price — change only with a reason (override is audited)" /><button className="btn ghost small" onClick={() => setItems(items.filter((_, x) => x !== i))}>✕</button></div>; })}
        {(() => { const chosen = items.filter(it => it.price_book_item_id); if (!chosen.length) return null; const tot = chosen.reduce((sum: number, it: any) => { const pb = priceBook.find((p: any) => p.id === it.price_book_item_id); return sum + (Number(it.qty) || 1) * (it.unit_price !== undefined && it.unit_price !== "" ? Number(it.unit_price) : Number(pb?.standard_price || 0)); }, 0); const cst = chosen.reduce((sum: number, it: any) => { const pb = priceBook.find((p: any) => p.id === it.price_book_item_id); return sum + (Number(it.qty) || 1) * Number(pb?.cost || 0); }, 0); const mg = tot - cst; return <p className="muted" style={{ fontSize: 12.5, margin: "6px 0 0" }}>Total {money(tot)} · est. cost {money(cst)}{(d as any).can_margin ? <> · est. margin <b style={{ color: mg < 0 ? "#B91C1C" : "#0E5C3A" }}>{money(mg)}{tot ? ` (${Math.round((mg / tot) * 1000) / 10}%)` : ""}</b></> : null}</p>; })()}
        {items.some(it => { const pb = priceBook.find((p: any) => p.id === it.price_book_item_id); return pb && it.unit_price !== undefined && it.unit_price !== "" && Number(it.unit_price) !== Number(pb.standard_price); }) && <div className="rowflex" style={{ marginTop: 6 }}><span className="chip" style={{ background: "#fffbeb", color: "#92400e", fontWeight: 700 }}>Price override</span><input style={{ flex: 1 }} placeholder="Reason for changing a price-book price (required — recorded in the audit trail)" value={overrideReason} onChange={e => setOverrideReason(e.target.value)} /></div>}
        {useOpts && <div>{optEditor(optB, setOptB, "Option B — Recommended")}{optEditor(optC, setOptC, "Option C — Complete")}<p className="muted" style={{ fontSize: 12 }}>Option A “Essential” = the lines above. The customer picks one option when signing; the job is priced from their pick.</p></div>}
        <div className="rowflex" style={{ marginTop: 8 }}><button className="btn ghost small" onClick={() => setItems([...items, { qty: 1 }])}>+ Line item</button><label className="muted" style={{ fontSize: 12.5 }}>Valid <input type="number" style={{ width: 60 }} value={validDays} onChange={e => setValidDays(Number(e.target.value) || 0)} /> days</label><label className="muted" style={{ fontSize: 12.5 }}><input type="checkbox" style={{ width: "auto" }} checked={useOpts} onChange={e => setUseOpts(e.target.checked)} /> Offer options (Good / Better / Best)</label>{docTpls.length > 0 && <label className="muted" style={{ fontSize: 12.5 }}>Template <select style={{ width: 190 }} value={docTpl} onChange={e => { setDocTpl(e.target.value); setTplTouched(true); }}>{docTpls.map(t => <option key={t.id} value={t.id}>{t.name}{t.is_default ? " ⭐" : ""}</option>)}</select>{!tplTouched && docTpls.find(t => t.id === docTpl)?.applies_to ? " auto for " + docTpls.find(t => t.id === docTpl).applies_to : ""}</label>}<button className="btn small" onClick={buildProposal}>Draft proposal</button></div></div>
      <div className="card"><h3>Documents & visits</h3>
        {d.documents.map((doc: any) => <div className="check" key={doc.id}><span className={`st ${doc.status === "received" ? "pass" : "fail"}`}>{doc.status === "received" ? "✓" : "✗"}</span><span style={{ flex: 1 }}>{doc.name}{doc.expires_at && <span className="chip" style={{ marginLeft: 8, background: (new Date(doc.expires_at).getTime() - Date.now()) < 14 * 86400000 ? "#fde8e8" : "#eef2f7", color: (new Date(doc.expires_at).getTime() - Date.now()) < 0 ? "#b3261e" : "#5b6b62" }}>{(new Date(doc.expires_at).getTime() - Date.now()) < 0 ? "expired " : "expires "}{dOnly(doc.expires_at)}</span>}</span><label className="tiny muted">expires <input type="date" style={{ width: 128, padding: 2 }} defaultValue={doc.expires_at ? String(doc.expires_at).slice(0, 10) : ""} onChange={async e => { await api(`/api/documents/${doc.id}`, { method: "PATCH", body: { expires_at: e.target.value || null } }); load(); }} /></label>{doc.status !== "received" && <button className="btn ghost small" onClick={async () => { await api(`/api/documents/${doc.id}`, { method: "PATCH", body: { status: "received" } }); load(); }}>Mark received</button>}</div>)}
        {d.site_visits.map((v: any) => <p key={v.id} className="muted" style={{ margin: "4px 0" }}>Visit {dt(v.scheduled_at)} — {v.status}</p>)}
        {d.approvals?.length > 0 && <div style={{ marginTop: 10 }}><h3>Approval history</h3>{d.approvals.map((a: any) => <p key={a.id} className="muted" style={{ margin: "4px 0" }}>{a.tier} · {a.decision || "pending"}{a.reason_code ? " · " + a.reason_code : ""} · {dt(a.submitted_at)}</p>)}</div>}
      </div>
    </div>}
  </div></div>);
}

function Approvals({ openLead }: any) {
  const [rows, setRows] = useState<any[]>([]); const [reason, setReason] = useState<Record<string, string>>({});
  const load = () => { api("/api/approvals").then(setRows).catch(() => {}); };
  useEffect(load, []);
  const decide = async (a: any, decision: string) => { try { await api(`/api/approvals/${a.id}/decide`, { method: "POST", body: { decision, reason_code: reason[a.id] || undefined } }); load(); } catch (e: any) { alert(e.message === "reason_required" ? "Rejections need a reason — pick one first." : e.message); } };
  return (<div><h2 className="pt">Approval Inbox</h2><p className="sub">Complete packets only — the Gate already verified contact, scope, visit, PM and price-book pricing. Target: approve in under 10 seconds.</p>
    {rows.length === 0 && <div className="card" style={{ textAlign: "center", padding: 34 }}><b>Inbox zero.</b><p className="muted">Nothing is waiting on an approver. Every packet that needed a decision got one — this is what a cleared pile looks like. New submissions land here the second they pass the Completeness Gate.</p></div>}
    {rows.map(a => <div className="card" key={a.id}>
      <div className="rowflex" style={{ justifyContent: "space-between" }}><div><b style={{ fontSize: 16 }}>{a.service_requested}</b> <span className="muted">for {a.contact_name}</span><br /><span className="muted">{money(a.est_value)} · {a.tier} tier · submitted {dt(a.submitted_at)} · age {a.age_hours}h</span></div>
      <button className="btn ghost small" onClick={() => openLead(a.lead_id)}>Open full record →</button></div>
      {a.proposal?.line_items && <table style={{ marginTop: 10 }}><thead><tr><th>Line item</th><th>Qty</th><th>Unit</th><th>Amount</th></tr></thead><tbody>{a.proposal.line_items.map((li: any, i: number) => <tr key={i}><td>{li.name}</td><td>{li.qty}</td><td>{money(li.unit_price)}</td><td>{money(li.qty * li.unit_price)}</td></tr>)}<tr><td colSpan={3}><b>Total</b></td><td><b>{money(a.proposal.total)}</b></td></tr></tbody></table>}
      <div style={{ marginTop: 10 }}>{(a.checks || []).map((c: any, i: number) => <div className="check" key={i}><span className={`st ${c.ok ? "pass" : "fail"}`}>{c.ok ? "✓" : "✗"}</span><span>{c.label || c.name}</span></div>)}</div>
      <div className="rowflex" style={{ marginTop: 12 }}><button className="btn" onClick={() => decide(a, "approved")}>Approve</button>
        <select style={{ width: 210 }} value={reason[a.id] || ""} onChange={e => setReason({ ...reason, [a.id]: e.target.value })}><option value="">Rejection reason…</option><option value="PRICE_TOO_HIGH">Price too high</option><option value="PRICE_TOO_LOW">Price too low</option><option value="INCOMPLETE_SCOPE">Incomplete scope</option><option value="MISSING_INFO">Missing info</option><option value="TIMING">Timing</option><option value="OTHER">Other</option></select>
        <button className="btn danger" onClick={() => decide(a, "rejected")}>Reject</button></div>
    </div>)}
  </div>);
}

function Imports() {
  const [csv, setCsv] = useState("name,phone,email,service,value,location\nPat Lee,+15165550199,pat@example.com,Roofing quote,3200,Bay Shore NY");
  const [format, setFormat] = useState("generic");
  const [res, setRes] = useState<any>(null); const [hist, setHist] = useState<any[]>([]); const [msg, setMsg] = useState("");
  const load = () => { api("/api/imports").then(setHist).catch(() => {}); };
  useEffect(load, []);
  const run = async () => { try { const r = await api("/api/imports/csv", { method: "POST", body: { csv, filename: "web-import.csv", format } }); setRes(r); load(); } catch (e: any) { setMsg(e.message); } };
  const onFile = (f: File) => f.text().then(t => setCsv(t));
  const [xFile, setXFile] = useState<any>(null); const [xPlan, setXPlan] = useState<any>(null); const [xRes, setXRes] = useState<any>(null); const [xBusy, setXBusy] = useState(false);
  const onSheet = (f: File) => { const rd = new FileReader(); rd.onload = async () => { const b64 = String(rd.result || "").split(",")[1] || ""; setXFile({ name: f.name, b64 }); setXRes(null); setXPlan(null); setXBusy(true); try { setXPlan(await api("/api/imports/spreadsheet", { method: "POST", body: { filename: f.name, data_base64: b64, dry_run: true } })); } catch (e: any) { setMsg(e.message); } setXBusy(false); }; rd.readAsDataURL(f); };
  const runSheet = async () => { if (!xFile) return; setXBusy(true); try { const r = await api("/api/imports/spreadsheet", { method: "POST", body: { filename: xFile.name, data_base64: xFile.b64 } }); setXRes(r); setXPlan(null); load(); } catch (e: any) { setMsg(e.message); } setXBusy(false); };
  const [eFmt, setEFmt] = useState("mbox"); const [eContent, setEContent] = useState(""); const [eRes, setERes] = useState<any>(null); const [eBusy, setEBusy] = useState(false);
  const [bands, setBands] = useState<any>(null); const [cPrev, setCPrev] = useState<any>(null); const [cActs, setCActs] = useState<any>({ dedupe: true, spam: true, score: true, assign: false }); const [cRes, setCRes] = useState<any>(null);
  const loadBands = () => { api("/api/backlog/bands").then(setBands).catch(() => {}); };
  useEffect(loadBands, []);
  const cScan = async () => { setCPrev(await api("/api/ai/cleanup/preview", { method: "POST", body: {} })); setCRes(null); };
  const cApply = async () => { const chosen = Object.entries(cActs).filter(([, v]) => v).map(([k]) => k); const r = await api("/api/ai/cleanup/apply", { method: "POST", body: { actions: chosen } }); setCRes(r); setCPrev(null); loadBands(); };
  const runEmail = async () => { setEBusy(true); try { const r = await api("/api/imports/email", { method: "POST", body: { format: eFmt, content: eContent, filename: "email-backlog." + eFmt } }); setERes(r); load(); } catch (e: any) { setMsg(e.message); } setEBusy(false); };
  return (<div><h2 className="pt">Import Leads</h2><p className="sub">Bring the backlog in — CSV from any source. Columns are auto-mapped (name, phone, email, service, value, location); duplicates are detected by phone/email and skipped, never double-created.</p>
    {msg && <div className="err">{msg}</div>}
    <div className="card"><h3 style={{ marginTop: 0 }}>0 · Where are your leads? Pick your source</h3>
      <details className="srcGuide"><summary>WordPress site</summary><ol><li>In Settings → Integrations → REST API, generate an API key (shown once — copy it).</li><li>Easiest path: add the Website Form Embed script to your site footer (Settings → Integrations → Website Form Embed has the exact tag) — no plugin needed, consent captured automatically.</li><li>Or keep your form plugin (Contact Form 7 / WPForms / Gravity): add its webhook add-on → POST to <span className="mono">{location.origin}/v1/leads</span> with header <span className="mono">Authorization: Bearer YOUR_KEY</span> and JSON <span className="mono">{"{ contact: { name, email, phone }, service_requested, message }"}</span>.</li><li>Submit one test entry — it lands in Leads within seconds, deduped by phone/email.</li></ol></details>
      <details className="srcGuide"><summary>React / Next / any custom website</summary><ol><li>Generate an API key in Settings → Integrations → REST API.</li><li>From your form handler (server-side, so the key stays secret) POST the payload in the REST API guide — same endpoint as WordPress. For purely public forms, use the Embed script instead so no key ships to browsers.</li><li>Retries are safe: the endpoint dedupes by phone/email.</li></ol></details>
      <details className="srcGuide"><summary>Another CRM (Salesforce, HubSpot, Jobber…)</summary><ol><li>One-time move: export everything to CSV there, import it below (vendor presets included — no column surgery).</li><li>Staying in both systems? Use Lead Sync (Settings → Integrations) to pull nightly, or Zapier/Make to push new records in live.</li><li>Won outcomes flow back out through the same API/webhooks, so the old system stays the record if you want it to be.</li></ol></details>
      <details className="srcGuide"><summary>Company email (@yourcompany.com)</summary><ol><li>History: export the mailbox (Gmail Takeout .mbox / Outlook export) and drop it in step 2 below — every message is triaged into leads and owned inbox items.</li><li>Live sync that works today: a Zapier/Make automation — Trigger: new email in the company inbox → Action: Webhooks POST to <span className="mono">{location.origin}/v1/inbox</span> with your API key (full recipe in Settings → Integrations → Gmail + Outlook).</li><li>Once mail flows, prioritization is automatic: proposal and active-job mail is HOT, urgent language or overdue follow-ups are URGENT, and hot mail that waits too long ESCALATES to the owners with a bell alert.</li><li>One-click native Gmail/Outlook connect is built but waiting on platform app registration — the status in Integrations says so honestly rather than faking a connection.</li></ol></details>
      <details className="srcGuide"><summary>Just a spreadsheet / CSV file</summary><ol><li>Use step 1 below — headers auto-map (name, phone, email, service, value, location).</li><li>Test with 10 rows first, verify created/duplicates, then run the full file.</li><li>Then run Backlog health (bottom of this page) to score and clean the pile.</li></ol></details>
    </div>
    <div className="card"><h3 style={{ marginTop: 0 }}>1 · Client spreadsheet (Excel / CSV) — stages mapped for you</h3>
      <input type="file" accept=".xlsx,.xls,.csv" onChange={e => e.target.files && e.target.files[0] && onSheet(e.target.files[0])} />
      {xBusy && <p className="muted">Reading the sheet…</p>}
      {xPlan && <div style={{ marginTop: 10 }}>
        <p style={{ margin: "4px 0" }}><b>{xPlan.total_rows} rows</b> in <b>{xFile?.name}</b> — they'll land in these stages:</p>
        <div className="rowflex">{Object.entries(xPlan.by_stage).map(([k, v]: any) => <span className="st info" key={k}>{k}: {v}</span>)}</div>
        <table style={{ marginTop: 8 }}><thead><tr><th>Client</th><th>Service</th><th>Status in sheet → stage</th><th>Assigned</th><th>Follow-up</th></tr></thead><tbody>
          {xPlan.sample.map((r: any, i: number) => <tr key={i}><td>{r.client_name || "—"}</td><td>{r.service || "—"}</td><td>{r.stage_raw || "—"} → <b>{r.stage}</b></td><td>{r.assignee_raw || "—"}{r.assignee_raw && !r.assignee_id ? " (no match)" : ""}</td><td>{r.follow_due ? dt(r.follow_due) : "—"}</td></tr>)}
        </tbody></table>
        {xPlan.unmapped_statuses.length > 0 && <p className="muted">Unrecognized statuses land as <b>New</b> leads (nothing is dropped): {xPlan.unmapped_statuses.map((u: any) => `${u.value} × ${u.count}`).join(" · ")}</p>}
        {xPlan.unmatched_assignees.length > 0 && <p className="muted">Assignees with no team match (they'll import unassigned — add them in Settings → Team, or the name must match exactly): {xPlan.unmatched_assignees.map((u: any) => `${u.name} × ${u.count}`).join(" · ")}</p>}
        <div className="rowflex" style={{ marginTop: 8 }}><button className="btn" disabled={xBusy} onClick={runSheet}>Import {xPlan.total_rows} rows</button><button className="btn ghost" onClick={() => { setXPlan(null); setXFile(null); }}>Cancel</button></div>
      </div>}
      {xRes && <p className="ok">Imported {xRes.created} leads · {xRes.duplicates} duplicates skipped — by stage: {Object.entries(xRes.by_stage).map(([k, v]: any) => `${k} ${v}`).join(" · ")}</p>}
    </div>
    <div className="card"><h3>1b · …or paste CSV</h3>
      <div className="rowflex" style={{ marginBottom: 8 }}><label className="f" style={{ margin: 0 }}>This export came from</label><select style={{ width: 230 }} value={format} onChange={e => setFormat(e.target.value)}><option value="generic">Generic CSV</option><option value="jobber">Jobber</option><option value="housecallpro">Housecall Pro</option><option value="servicetitan">ServiceTitan</option><option value="salesforce">Salesforce</option></select><span className="muted">Vendor exports import as-is — no column surgery in Excel first.</span></div>
      <input type="file" accept=".csv" onChange={e => e.target.files && onFile(e.target.files[0])} />
      <textarea rows={9} style={{ marginTop: 10 }} value={csv} onChange={e => setCsv(e.target.value)} />
      <div className="rowflex" style={{ marginTop: 10 }}><button className="btn" onClick={run}>Import {csv.split("\n").filter(Boolean).length - 1 > 0 ? `(${csv.split("\n").filter(Boolean).length - 1} rows)` : ""}</button>
      {res && <span className="ok" style={{ margin: 0 }}>Created {res.created} · duplicates skipped {res.duplicates}</span>}</div>
      <p className="muted">Every imported lead lands owned, with a first-contact task and a 4-hour SLA — nothing enters unowned.</p></div>
    <div className="card"><h3>2 · Email backlog — import the whole inbox, auto-triaged</h3>
      <p className="muted">Export the pile once and drop it here: a <b>Gmail Takeout .mbox</b>, an email CSV, or JSON. Every message is triaged on arrival — quote requests become leads (deduped by phone/email), and proposals, field reports, active-job mail, vendor, finance, and admin each land as owned inbox items with a next step. Nothing needs reading one-by-one first.</p>
      <div className="rowflex" style={{ marginBottom: 8 }}><label className="f" style={{ margin: 0 }}>Format</label><select style={{ width: 230 }} value={eFmt} onChange={e => setEFmt(e.target.value)}><option value="mbox">Gmail Takeout (.mbox)</option><option value="csv">Email CSV</option><option value="json">JSON</option></select>
      <input type="file" accept=".mbox,.csv,.txt,.json" onChange={e => e.target.files && e.target.files[0].text().then(t => setEContent(t))} /></div>
      <textarea rows={5} placeholder={eFmt === "mbox" ? "…or paste the .mbox contents here" : eFmt === "csv" ? "from_email,from_name,subject,body,date\n…" : "[{\"from_email\": \"…\", \"subject\": \"…\", \"body\": \"…\"}]"} value={eContent} onChange={e => setEContent(e.target.value)} />
      <div className="rowflex" style={{ marginTop: 10 }}><button className="btn" disabled={eBusy || !eContent.trim()} onClick={runEmail}>{eBusy ? "Triaging…" : "Import & triage email backlog"}</button>
      {eRes && <span className="ok" style={{ margin: 0 }}>{eRes.received} messages → {eRes.leads_created} new leads · {eRes.duplicates} duplicates skipped</span>}</div>
      {eRes && <div className="rowflex" style={{ marginTop: 8 }}>{Object.entries(eRes.by_category).map(([k, v]: any) => <span className="st info" key={k}>{k.replaceAll("_", " ")}: {v}</span>)}</div>}
    </div>
    <div className="card"><h3>3 · Backlog health — what to work, what to park</h3>
      <p className="muted">Every lead is scored 0–100 (contact info, service fit, value, recency). Hot leads get worked first; the low band is <b>kept, not deleted</b> — it still feeds Reports and Demand Gap, because turned-away demand is how you spot your next service line.</p>
      {bands && <div className="rdyRow" style={{ margin: "8px 0" }}><span className="rdy ok">Hot ≥70 · {num(bands.hot)}</span><span className="rdy">Warm 40–69 · {num(bands.warm)}</span><span className="rdy warn">Low &lt;40 · {num(bands.low)}</span><span className="rdy">{bands.unscored > 0 ? `❔ Unscored · ${num(bands.unscored)}` : "All scored"}</span><span className="rdy">{num(bands.total_all)} leads total</span></div>}
      <div className="rowflex"><button className="btn ghost" onClick={cScan}>Scan the pile</button>{bands && bands.hot > 0 && <button className="btn" onClick={async () => { const r = await api("/api/agent/triage-untouched", { method: "POST", body: {} }).catch(() => null); if (r && r.id) window.dispatchEvent(new CustomEvent("wp-agent", { detail: r.id })); }}>Work the untouched pile — agent drafts, you approve</button>}</div>
      {cPrev && <div style={{ marginTop: 10 }}><p style={{ margin: "4px 0" }}>Found: <b>{cPrev.duplicate_count}</b> duplicates · <b>{cPrev.spam_count}</b> spam/junk · <b>{cPrev.unassigned_count}</b> unassigned · <b>{cPrev.unscored_count}</b> unscored — of {num(cPrev.total_leads)} leads.</p>
        <div className="rowflex">{[["dedupe", "Archive duplicates (kept, reversible)"], ["spam", "Mark spam as junk"], ["score", "Score / re-score everything"], ["assign", "Auto-assign unassigned round-robin"]].map(([k, l]: any) => <label key={k} style={{ display: "inline-flex", gap: 6, alignItems: "center", fontSize: 13 }}><input type="checkbox" style={{ width: "auto" }} checked={!!cActs[k]} onChange={e => setCActs({ ...cActs, [k]: e.target.checked })} />{l}</label>)}</div>
        <div className="rowflex" style={{ marginTop: 8 }}><button className="btn" onClick={cApply}>Apply cleanup</button><button className="btn ghost" onClick={() => setCPrev(null)}>Not now</button></div></div>}
      {cRes && <p className="ok">Cleanup done — {cRes.scored ? `${cRes.scored} scored · ` : ""}{cRes.archived_duplicates ? `${cRes.archived_duplicates} duplicates archived · ` : ""}{cRes.marked_spam ? `${cRes.marked_spam} spam junked · ` : ""}{cRes.assigned ? `${cRes.assigned} assigned` : ""} ✓</p>}
    </div>
    <div className="card"><h3>Import history</h3><table><thead><tr><th>File</th><th>When</th><th>Created</th><th>Duplicates</th><th>Status</th></tr></thead><tbody>
      {hist.map(h => { let t: any = {}; try { t = JSON.parse(h.totals || "{}"); } catch { t = {}; } return <tr key={h.id}><td>{h.filename}</td><td>{dt(h.created_at)}</td><td>{t.created ?? "—"}</td><td>{t.dupes ?? "—"}</td><td>{h.status}</td></tr>; })}
      {hist.length === 0 && <tr><td colSpan={5} className="muted">No imports yet.</td></tr>}</tbody></table></div>
  </div>);
}

function Demand({ openLead }: any) {
  const [rows, setRows] = useState<any[]>([]);
  const [sel, setSel] = useState<any>(null); const [leads, setLeads] = useState<any[]>([]);
  const [q, setQ] = useState(""); const [stF, setStF] = useState(""); const [sort, setSort] = useState("new");
  const [full, setFull] = useState<any>(null);
  useEffect(() => { api("/api/demand-gap").then(setRows).catch(() => {}); api("/api/demand-gap/full").then(setFull).catch(() => {}); }, []);
  useEffect(() => { if (sel) api("/api/demand-gap/leads?service=" + encodeURIComponent(sel.service)).then(setLeads).catch(() => setLeads([])); }, [sel?.service]);
  const recColor = (r: string) => r === "Launch" ? { background: "#dcfce7", color: "#166534" } : r === "Partner" ? { background: "#fef9c3", color: "#854d0e" } : {};
  if (sel) {
    let view = leads.filter(l => (!stF || l.state === stF) && (!q || JSON.stringify(l).toLowerCase().includes(q.toLowerCase())));
    view = [...view].sort((a, b) => sort === "value" ? (b.est_value || 0) - (a.est_value || 0) : String(b.created_at).localeCompare(String(a.created_at)));
    return (<div><button className="btn ghost small" onClick={() => setSel(null)}>← All clusters</button>
      <h2 className="pt" style={{ marginTop: 10 }}>{sel.service}</h2>
      <p className="sub">{num(sel.lead_count)} customers asked for this and were turned away · est. {money(sel.est_revenue)} (estimate · {sel.est_basis}) · <span className="tinyBadge" style={recColor(sel.recommendation)}>{sel.recommendation}</span> · Opportunity score {sel.opportunity_score}</p>
      <div className="rowflex" style={{ marginBottom: 10 }}>
        <input type="search" style={{ flex: 1, minWidth: 200 }} placeholder="Filter by name, phone, email, location…" value={q} onChange={e => setQ(e.target.value)} />
        <select style={{ width: 180 }} value={stF} onChange={e => setStF(e.target.value)}><option value="">All closure types</option><option value="UNSERVICEABLE">Unserviceable</option><option value="LOST">Lost</option></select>
        <select style={{ width: 170 }} value={sort} onChange={e => setSort(e.target.value)}><option value="new">Newest first</option><option value="value">Highest value</option></select>
        <span className="muted">{view.length} of {leads.length} shown</span>
      </div>
      <div className="card" style={{ padding: "4px 14px" }}><table><thead><tr><th>Contact</th><th>Phone</th><th>Email</th><th>Location</th><th>Asked</th><th>Value</th><th>Closed as</th><th>Reason</th></tr></thead><tbody>
        {view.map((l: any) => <tr className="clickable" key={l.id} onClick={() => openLead(l.id)}><td><b>{l.contact_name}</b></td><td>{l.contact_phone || "—"}</td><td>{l.contact_email || "—"}</td><td>{l.location || "—"}</td><td>{dOnly(l.created_at)}</td><td>{money(l.est_value)}</td><td><Badge s={l.state} /></td><td>{(l.lost_reason || "—").replaceAll("_", " ")}</td></tr>)}
        {view.length === 0 && <tr><td colSpan={8} className="muted">No leads match these filters.</td></tr>}
      </tbody></table></div>
      <p className="muted">Click any row to open the full lead record.</p>
    </div>);
  }
  return (<div><h2 className="pt">Demand Gap</h2><p className="sub">Services customers keep asking for that you don't sell yet — clustered from leads turned away because the service isn't offered. Price losses, no-responses, out-of-area and competitor losses are <b>not</b> counted here. Estimates are labeled estimates, never presented as booked revenue.</p>
    {rows.map((r, i) => <div className="card clickable" key={i} onClick={() => setSel(r)} style={{ cursor: "pointer" }}><div className="rowflex" style={{ justifyContent: "space-between" }}><b style={{ fontSize: 16 }}>{r.service}</b><span style={{ display: "inline-flex", gap: 6 }}><span className="tinyBadge" style={recColor(r.recommendation)}>{r.recommendation}</span><span className="badge b-READY_FOR_APPROVAL">Opportunity score {r.opportunity_score}</span></span></div>
      <p className="muted" style={{ margin: "8px 0 4px" }}>{num(r.lead_count)} leads asked · est. {money(r.est_revenue)} turned away (estimate) · basis: {r.est_basis}</p>
      <p style={{ margin: "4px 0" }}>{r.recommendation === "Launch" ? "Enough repeated demand to price it, staff it, and add it to the catalog." : r.recommendation === "Partner" ? "Real demand, thin volume — refer it to a partner for a cut instead of staffing it." : "Watch it — demand exists but is too thin to act on yet."}</p>
      <p style={{ margin: "4px 0" }}><span className="muted">Click to see all {num(r.lead_count)} leads →</span></p></div>)}
    {rows.length === 0 && <div className="card"><b>No genuine unmet-demand clusters.</b><p className="muted" style={{ margin: "6px 0 0" }}>Every turned-away request so far was either for a service already in your catalog ({full ? full.catalog_size : "—"} services) or closed for price, timing, coverage or no-response — the analysis below shows that wider picture. When customers start asking for something you don't sell, it will cluster here with a launch recommendation.</p></div>}
    {full && <><h3 style={{ margin: "18px 0 8px" }}>Why work turned away — all {num(full.turned_away.total)} closed-lost / unserviceable ({money(full.turned_away.value)} of pipeline)</h3>
      <div className="card" style={{ padding: "10px 16px" }}>{full.turned_away.by_reason.map((r: any) => <div key={r.reason} className="rowflex" style={{ padding: "5px 0", borderTop: "1px solid #eef2f7" }}><span style={{ flex: 1 }}><b>{r.label}</b></span><span style={{ width: 220, background: "#eef2f7", borderRadius: 6, height: 10, overflow: "hidden" }}><span style={{ display: "block", height: "100%", width: Math.max(4, Math.round(100 * r.count / Math.max(1, full.turned_away.total))) + "%", background: "#0E5C3A" }} /></span><span style={{ width: 130, textAlign: "right" }}>{num(r.count)} leads · {money(r.value)}</span></div>)}{full.turned_away.total === 0 && <p className="muted">Nothing has been turned away yet.</p>}</div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(300px,1fr))", gap: 12, marginTop: 12 }}>
        <div className="card"><h3 style={{ marginTop: 0 }}>Asked for — not in your catalog</h3>{full.not_offered.map((s: any) => <p key={s.service} style={{ margin: "6px 0", fontSize: 13.5 }}><b>{s.service}</b> <span className="muted">· {num(s.count)} requests · {num(s.open)} still open · {num(s.won)} won ad-hoc · {money(s.value)}</span></p>)}{full.not_offered.length === 0 && <p className="muted">Every requested service is in your catalog.</p>}<p className="tiny muted">Requests you serve anyway (or lose) without a catalog entry — no price book, no template, no tracking. Adding the repeat ones is the cheapest growth there is.</p></div>
        <div className="card"><h3 style={{ marginTop: 0 }}>Where you're turning work away</h3>{full.coverage.map((c: any) => <p key={c.area} style={{ margin: "6px 0", fontSize: 13.5 }}><b>{c.area}</b> <span className="muted">· {num(c.count)} turned away (unserviceable / out of area)</span></p>)}{full.coverage.length === 0 && <p className="muted">No coverage-driven turn-aways recorded.</p>}<p className="tiny muted">Clusters here are expansion signals — a partner or a second crew in that area converts them.</p></div>
      </div></>}
  </div>);
}

function Handoffs() {
  const [rows, setRows] = useState<any[]>([]); const [outbox, setOutbox] = useState<any[]>([]); const [flt, setFlt] = useState("");
  const load = () => { api("/api/handoffs").then(setRows).catch(() => {}); api("/api/outbox").then(setOutbox).catch(() => {}); };
  useEffect(load, []);
  const shown = rows.filter(r => !flt || r.last_status === flt || r.outcome === flt);
  return (<div><h2 className="pt">Handoff Monitor</h2><p className="sub">Every final outcome — won, lost, no-response, N/A — delivered into the customer's own system. A delivery only reads "delivered" after a real 2xx from their endpoint; "acknowledged" means their system confirmed the ID.</p>
    <div className="chips">{["", "acknowledged", "delivered", "pending", "dead_letter", "won", "lost", "na_unserviceable"].map(s => <button key={s || "all"} className={`chip ${flt === s ? "on" : ""}`} onClick={() => setFlt(s)}>{s || "All"} </button>)}</div>
    <div className="card" style={{ padding: 6 }}><table><thead><tr><th>Outcome</th><th>Status</th><th>Attempts</th><th>Their ID</th><th>Delivered</th><th></th></tr></thead><tbody>
      {shown.slice(0, 100).map(r => <tr key={r.id}><td><b>{r.outcome}</b></td><td>{r.last_status}</td><td>{r.attempts}</td><td>{r.external_id || "—"}</td><td>{dt(r.delivered_at)}</td><td>{["pending", "failed", "dead_letter"].includes(r.last_status) && <button className="btn ghost small" onClick={async () => { await api(`/api/handoffs/${r.id}/replay`, { method: "POST", body: {} }); load(); }}>Replay</button>}</td></tr>)}
    </tbody></table>{shown.length > 100 && <p className="muted" style={{ padding: 10 }}>Showing first 100 of {num(shown.length)}.</p>}</div>
    <div className="card"><h3>Outbox (last 100)</h3>{outbox.slice(0, 12).map((o: any) => <p key={o.id} className="muted" style={{ margin: "4px 0" }}>{o.kind} · {o.status} · attempts {o.attempts} · {dt(o.created_at)}{o.last_error ? " · " + o.last_error : ""}</p>)}</div>
  </div>);
}

function EnhanceBtn({ text, onText, purpose }: any) {
  const [busy, setBusy] = useState(false); const [note, setNote] = useState("");
  const go = async () => { if (!String(text || "").trim() || busy) return; setBusy(true); setNote(""); const r = await api("/api/ai/enhance", { method: "POST", body: { text, purpose: purpose || "business message" } }).catch((e: any) => ({ source: "none", note: e.message })); if (r.source === "ai") { onText(r.text); setNote("Enhanced by AI — review before sending"); } else setNote(r.note || "No AI provider connected yet."); setBusy(false); };
  return <span style={{ display: "inline-flex", gap: 8, alignItems: "center" }}><button className="btn ghost small" disabled={!String(text || "").trim() || busy} onClick={go}>{busy ? "Enhancing…" : "Enhance with AI"}</button>{note && <span className="muted" style={{ fontSize: 12 }}>{note}</span>}</span>;
}

function AttachPicker({ leadId, value, onChange }: any) {
  const [open, setOpen] = useState(false); const [groups, setGroups] = useState<any>(null);
  useEffect(() => { if (open && !groups) { api("/api/attachables" + (leadId ? "?lead_id=" + leadId : "")).then(setGroups).catch(() => {}); } }, [open ]);
  const add = (x: any) => { if (!value.some((v: any) => v.kind === x.kind && v.id === x.id)) onChange([...value, { kind: x.kind, id: x.id, label: x.label, why: x.why }]); };
  const upload = async (f: File) => { const buf = await f.arrayBuffer(); const bytes = new Uint8Array(buf); let bin = ""; for (let i = 0; i < bytes.length; i += 8192) bin += String.fromCharCode(...bytes.subarray(i, i + 8192)); const b64 = btoa(bin);
    let et = "workspace", eid = ""; if (leadId) { et = "lead"; eid = leadId; } else { const w = await api("/api/workspaces"); eid = w.current; }
    const r = await api("/api/attachments", { method: "POST", body: { entity_type: et, entity_id: eid, name: f.name, mime: f.type || "application/octet-stream", data_base64: b64 } });
    add({ kind: "attachment", id: r.id, label: f.name }); setGroups(null); toast("File attached ✓"); };
  const grp = (title: string, rows: any[]) => rows && rows.length ? <div style={{ marginTop: 8 }}><div className="muted" style={{ fontSize: 11.5, fontWeight: 700, letterSpacing: ".05em" }}>{title}</div>{rows.map((x: any) => <div key={x.kind + x.id} className="rowflex" style={{ padding: "3px 0" }}><button className="btn ghost small" onClick={() => add(x)}>+ {x.label}</button><span className="muted">{x.detail || ""}</span></div>)}</div> : null;
  return (<div style={{ marginTop: 8 }}>
    <div className="rowflex">{value.map((v: any) => <span key={v.kind + v.id} className="chip on" title={v.why || ""} style={{ cursor: "default" }}>{v.label}{v.why ? " · AI" : ""} <b style={{ cursor: "pointer" }} onClick={() => onChange(value.filter((x: any) => !(x.kind === v.kind && x.id === v.id)))}>×</b></span>)}
      <button className="btn ghost small" onClick={() => setOpen(o => !o)}>Attach</button></div>
    {open && <div className="card" style={{ marginTop: 8, padding: "10px 14px" }}>
      <label className="btn ghost small" style={{ cursor: "pointer" }}>⬆ Upload a file<input type="file" style={{ display: "none" }} onChange={e => { const f = e.target.files?.[0]; if (f) upload(f); e.target.value = ""; }} /></label>
      {!groups && <p className="muted">Loading documents…</p>}
      {groups && <>{grp("COMPANY DOCUMENTS", groups.company)}{grp("FILES ON THIS RECORD", groups.files)}{grp("PROPOSALS", groups.proposals)}{grp("INVOICES", groups.invoices)}</>}
      <p className="muted" style={{ marginTop: 8 }}>Pick from this record or the company vault — the file is attached to the email when you send. AI-suggested attachments are marked "AI" with the reason on hover.</p>
    </div>}
  </div>);
}

function LabelChip({ l }: any) {
  if (!l) return null;
  return <span className="badge" style={{ background: (l.color || "#5B6B62") + "22", color: l.color || "#5B6B62", border: `1px solid ${(l.color || "#5B6B62")}55` }}>{l.name}</span>;
}

function LeadLabels({ leadId }: any) {
  const [mine, setMine] = useState<any[]>([]); const [all, setAll] = useState<any[]>([]);
  const load = () => { api("/api/leads/" + leadId + "/labels").then(setMine).catch(() => {}); };
  useEffect(() => { load(); api("/api/labels").then(setAll).catch(() => {}); }, [leadId]);
  const avail = all.filter(l => !mine.some(m => m.label_id === l.id));
  return (<div className="rowflex" style={{ margin: "2px 0 8px" }}><span className="muted" style={{ fontSize: 12.5 }}>Labels</span>
    {mine.map(m => <span key={m.id} className="badge" style={{ background: (m.color || "#5B6B62") + "22", color: m.color || "#5B6B62", border: `1px solid ${(m.color || "#5B6B62")}55` }}>{m.name}{m.source === "ai_rules" ? " · AI" : ""} <span style={{ cursor: "pointer" }} title="Remove label" onClick={async () => { await api("/api/lead-labels/" + m.id, { method: "DELETE" }); load(); }}>✕</span></span>)}
    {avail.length > 0 && <select style={{ width: 170 }} defaultValue="" onChange={async e => { if (!e.target.value) return; await api("/api/leads/" + leadId + "/labels", { method: "POST", body: { key: e.target.value } }); e.target.value = ""; load(); }}><option value="">+ Add label…</option>{avail.map(l => <option key={l.id} value={l.key}>{l.name}</option>)}</select>}
    {mine.length === 0 && <span className="muted" style={{ fontSize: 12 }}>Replies get labeled automatically; positive labels open an Opportunity.</span>}
  </div>);
}

function LabelsPanel({ close }: any) {
  const [labels, setLabels] = useState<any[]>([]); const [rules, setRules] = useState<any[]>([]); const [camps, setCamps] = useState<any[]>([]);
  const [name, setName] = useState(""); const [pos, setPos] = useState(false); const [msg, setMsg] = useState("");
  const [rule, setRule] = useState<any>({ label_id: "", action: "enroll_campaign", campaign_id: "" });
  const load = () => { api("/api/labels").then(setLabels).catch(() => {}); api("/api/label-rules").then(setRules).catch(() => {}); api("/api/campaigns").then((r: any[]) => setCamps((r || []).filter(c => c.kind === "outreach"))).catch(() => {}); };
  useEffect(load, []);
  return (<div className="card" style={{ marginBottom: 12, borderLeft: "4px solid var(--pine)" }}>
    <div className="rowflex" style={{ justifyContent: "space-between" }}><b>Labels & label rules</b><button className="btn ghost small" onClick={close}>Close</button></div>
    <p className="muted" style={{ fontSize: 12.5 }}>Replies are classified automatically (Interested, Out of Office, Wrong Person…). Positive labels open an Opportunity; Unsubscribe suppresses the contact and stops every sequence; Out of Office pauses sequences for ~5 days. Rules add your own follow-through — a label can enroll the lead into another campaign (a subsequence), stop sequences, create a task, or notify the owners.</p>
    {msg && <div className="ok">{msg}</div>}
    <div className="rowflex">{labels.map(l => <span key={l.id} className="badge" style={{ background: (l.color || "#5B6B62") + "22", color: l.color || "#5B6B62" }}>{l.name} · {l.leads} leads{l.positive ? " · ⭐ positive" : ""}{!l.builtin && <span style={{ cursor: "pointer" }} title="Delete label" onClick={async () => { await api("/api/labels/" + l.id, { method: "DELETE" }); load(); }}> ✕</span>}</span>)}</div>
    <div className="rowflex" style={{ marginTop: 8 }}><input placeholder="New custom label (e.g. Price shopper)" value={name} onChange={e => setName(e.target.value)} style={{ flex: 1 }} /><label className="muted" style={{ fontSize: 12.5 }}><input type="checkbox" style={{ width: "auto" }} checked={pos} onChange={e => setPos(e.target.checked)} /> Positive (opens an Opportunity)</label><button className="btn small" disabled={!name.trim()} onClick={async () => { await api("/api/labels", { method: "POST", body: { name, positive: pos } }); setName(""); setPos(false); load(); }}>Add label</button></div>
    <h4 style={{ margin: "14px 0 6px" }}>Label rules — subsequences & follow-through</h4>
    {rules.map(r => <div key={r.id} className="rowflex" style={{ padding: "4px 0", borderBottom: "1px solid #eef2f7" }}><span style={{ flex: 1, fontSize: 13 }}>When labeled <b>{r.label_name}</b> → {r.action === "enroll_campaign" ? `enroll in campaign “${r.campaign_name || "?"}”` : r.action.replaceAll("_", " ")}</span><span className="tinyBadge">{r.active ? "active" : "off"}</span><button className="btn ghost small" onClick={async () => { await api("/api/label-rules/" + r.id, { method: "PATCH", body: { active: !r.active } }); load(); }}>{r.active ? "Disable" : "Enable"}</button><button className="btn ghost small" onClick={async () => { await api("/api/label-rules/" + r.id, { method: "DELETE" }); load(); }}>Delete</button></div>)}
    <div className="rowflex" style={{ marginTop: 8 }}><select style={{ width: 190 }} value={rule.label_id} onChange={e => setRule({ ...rule, label_id: e.target.value })}><option value="">When labeled…</option>{labels.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}</select>
      <select style={{ width: 190 }} value={rule.action} onChange={e => setRule({ ...rule, action: e.target.value })}><option value="enroll_campaign">Enroll in a campaign (subsequence)</option><option value="stop_sequences">Stop all sequences</option><option value="create_task">Create a follow-up task</option><option value="notify">Notify the owners</option></select>
      {rule.action === "enroll_campaign" && <select style={{ flex: 1 }} value={rule.campaign_id} onChange={e => setRule({ ...rule, campaign_id: e.target.value })}><option value="">Pick the follow-up campaign…</option>{camps.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select>}
      <button className="btn small" disabled={!rule.label_id || (rule.action === "enroll_campaign" && !rule.campaign_id)} onClick={async () => { const r: any = await api("/api/label-rules", { method: "POST", body: rule }); if (r?.error) setMsg("" + (r.error.message || "could not save — rules need Automations edit access")); else { setMsg("Rule added ✓"); load(); } }}>Add rule</button></div>
  </div>);
}

function OpportunitiesBoard({ openLead }: any) {
  const [data, setData] = useState<any>(null); const [leads, setLeads] = useState<any[]>([]); const [pick, setPick] = useState("");
  const load = () => { api("/api/opportunities").then(setData).catch(() => {}); };
  useEffect(() => { load(); api("/api/leads?paged=1&page=1&page_size=100&sort=recent").then(r => setLeads(r.items || [])).catch(() => {}); }, []);
  const STAGES: [string, string][] = [["interested", "Interested"], ["meeting_booked", "Meeting Booked"], ["proposal", "Proposal Out"], ["won", "Won"], ["lost", "Lost"]];
  if (!data) return <div><h2 className="pt">Opportunities</h2><div className="card">Loading…</div></div>;
  const rows = data.rows || []; const openVal = ["interested", "meeting_booked", "proposal"].reduce((a, s) => a + (data.totals?.[s]?.value || 0), 0);
  const move = async (o: any, dir: number) => { const idx = STAGES.findIndex(([s]) => s === o.stage); const nx = STAGES[Math.max(0, Math.min(STAGES.length - 1, idx + dir))][0]; if (nx !== o.stage) { await api("/api/opportunities/" + o.id, { method: "PATCH", body: { stage: nx } }); load(); } };
  return (<div><h2 className="pt">Opportunities</h2><p className="sub">Where interest becomes revenue. A positive reply label (Interested, Meeting Booked) opens an opportunity automatically — one open opportunity per lead, valued from the lead until you set a real number.</p>
    <div className="finGrid" style={{ marginBottom: 12 }}>
      <div className="finCard"><div className="finLab">Open pipeline</div><div className="finVal">{money(openVal)}</div><div className="finDef">{["interested", "meeting_booked", "proposal"].reduce((a, s) => a + (data.totals?.[s]?.count || 0), 0)} open opportunities</div></div>
      <div className="finCard win"><div className="finLab">Won</div><div className="finVal">{money(data.totals?.won?.value || 0)}</div><div className="finDef">{data.totals?.won?.count || 0} opportunities</div></div>
      <div className="finCard"><div className="finLab">Meetings booked</div><div className="finVal">{data.totals?.meeting_booked?.count || 0}</div><div className="finDef">{money(data.totals?.meeting_booked?.value || 0)} in value</div></div>
      <div className="finCard"><div className="finLab">Proposals out</div><div className="finVal">{data.totals?.proposal?.count || 0}</div><div className="finDef">{money(data.totals?.proposal?.value || 0)} in value</div></div>
    </div>
    <div className="rowflex" style={{ marginBottom: 12 }}><select style={{ flex: 1 }} value={pick} onChange={e => setPick(e.target.value)}><option value="">Open an opportunity for a lead…</option>{leads.map((l: any) => <option key={l.id} value={l.id}>{l.contact_name} — {l.service_requested} ({l.state})</option>)}</select><button className="btn" disabled={!pick} onClick={async () => { await api("/api/opportunities", { method: "POST", body: { lead_id: pick } }); setPick(""); load(); }}>+ New opportunity</button></div>
    <div style={{ display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: 10, alignItems: "start" }}>
      {STAGES.map(([s, L]) => <div key={s} style={{ background: "#f7f8f6", borderRadius: 12, padding: 10, minHeight: 120 }}><div className="rowflex" style={{ justifyContent: "space-between", marginBottom: 8 }}><b style={{ fontSize: 13 }}>{L}</b><span className="tinyBadge">{data.totals?.[s]?.count || 0} · {money(data.totals?.[s]?.value || 0)}</span></div>
        {rows.filter((o: any) => o.stage === s).map((o: any) => <div key={o.id} className="card" style={{ marginBottom: 8, padding: "9px 11px" }}><div className="clickable" onClick={() => openLead(o.lead_id)}><b style={{ fontSize: 13.5 }}>{o.contact_name || o.title}</b><br /><span className="muted" style={{ fontSize: 12 }}>{o.service_requested || o.title}</span></div>
          <div className="rowflex" style={{ justifyContent: "space-between", marginTop: 6 }}><b style={{ color: "var(--pine)" }}>{money(o.value || 0)}</b>{o.source_label && o.source_label !== "manual" ? <span className="tinyBadge">{o.source_label.replaceAll("_", " ")}</span> : null}</div>
          <div className="rowflex" style={{ marginTop: 6 }}><button className="btn ghost small" onClick={() => move(o, -1)}>‹</button><button className="btn ghost small" onClick={() => move(o, 1)}>Move ›</button><button className="btn ghost small" title="Delete" onClick={async () => { await api("/api/opportunities/" + o.id, { method: "DELETE" }); load(); }}>✕</button></div></div>)}
        {rows.filter((o: any) => o.stage === s).length === 0 && <div className="muted" style={{ fontSize: 12.5 }}>Nothing here</div>}
      </div>)}
    </div>
  </div>);
}

function InboxQueue({ inbox, reload }: any) {
  const [cat, setCat] = useState("all"); const [openId, setOpenId] = useState(""); const [sug, setSug] = useState<any>(null); const [draft, setDraft] = useState(""); const [msg, setMsg] = useState(""); const [att, setAtt] = useState<any[]>([]);
  const [labels, setLabels] = useState<any[]>([]); const [labF, setLabF] = useState("all"); const [showLab, setShowLab] = useState(false);
  useEffect(() => { api("/api/labels").then(setLabels).catch(() => {}); }, []);
  const labOf = (key: string) => labels.find((l: any) => l.key === key);
  const cats = ["all", "client_active_job", "proposal", "field", "vendor", "finance", "admin"];
  const counts: Record<string, number> = {}; for (const i of inbox) if ((i.status || "open") === "open") counts[i.category] = (counts[i.category] || 0) + 1;
  const openCount = inbox.filter((i: any) => (i.status || "open") === "open").length;
  const shown = inbox.filter((i: any) => (cat === "all" || i.category === cat) && (labF === "all" || i.reply_label === labF));
  const [comments, setComments] = useState<any[]>([]); const [canned, setCanned] = useState<any[]>([]); const [cText, setCText] = useState("");
  useEffect(() => { api("/api/canned-replies").then(setCanned).catch(() => {}); }, []);
  const expand = async (i: any) => { if (openId === i.id) { setOpenId(""); return; } setOpenId(i.id); setSug(null); setAtt([]); const r = await api("/api/inbox/" + i.id + "/suggestion").catch(() => null); setSug(r); if (r) { setDraft(r.draft_body); setAtt((r.attachments || []).map((x: any) => ({ kind: x.kind, id: x.id, label: x.label, why: x.why }))); } api("/api/inbox/" + i.id + "/claim", { method: "POST", body: {} }).catch(() => {}); api("/api/inbox/" + i.id + "/comments").then(setComments).catch(() => {}); };
  useEffect(() => { let id: string | null = null; try { id = localStorage.getItem("wp_open_inbox"); } catch {} if (!id) return; const it = (inbox || []).find((x: any) => x.id === id); if (it) { try { localStorage.removeItem("wp_open_inbox"); } catch {} expand(it); } }, [inbox]);
  const act = async (fn: () => Promise<any>, okMsg: string) => { const r = await fn().catch((e: any) => ({ error: e.message })); setMsg(r?.error ? "Failed: " + r.error : okMsg); reload(); };
  return (<div className="card"><h3>Inbox queue — everything that isn't a lead, worked like a queue</h3>
    <p className="muted">Triaged on arrival, each with an owner, a due date, and an AI-suggested next action with a ready-to-send reply. {openCount} open.</p>
    {msg && <div className="ok">{msg}</div>}
    <div className="rowflex" style={{ marginBottom: 10 }}>{cats.map(c => <button key={c} className={"btn small " + (cat === c ? "" : "ghost")} onClick={() => setCat(c)}>{c === "all" ? `All (${openCount} open)` : `${c.replaceAll("_", " ")}${counts[c] ? ` (${counts[c]})` : ""}`}</button>)}</div>
    <div className="rowflex" style={{ marginBottom: 10 }}><button className={"btn small " + (labF === "all" ? "" : "ghost")} onClick={() => setLabF("all")}>All labels</button>{labels.filter(l => inbox.some((i: any) => i.reply_label === l.key)).map(l => <button key={l.id} className={"btn small " + (labF === l.key ? "" : "ghost")} onClick={() => setLabF(l.key)}>{l.name} ({inbox.filter((i: any) => i.reply_label === l.key).length})</button>)}<button className="btn ghost small" style={{ marginLeft: "auto" }} onClick={() => setShowLab(!showLab)}>Labels & rules</button></div>
    {showLab && <LabelsPanel close={() => setShowLab(false)} />}
    {shown.map((i: any) => { const doneIt = (i.status || "open") === "done"; return <div key={i.id} style={{ borderBottom: "1px solid #eef2f7", padding: "9px 0", opacity: doneIt ? 0.55 : 1 }}>
      <div className="rowflex" style={{ cursor: "pointer" }} onClick={() => expand(i)}><span className="badge b-TRIAGED">{i.category.replaceAll("_", " ")}</span>{i.reply_label && labOf(i.reply_label) ? <LabelChip l={labOf(i.reply_label)} /> : null}{i.priority?.tier === "urgent" && <span className="badge" style={{ background: "#fee2e2", color: "#991b1b" }}>URGENT</span>}{i.priority?.tier === "hot" && <span className="badge" style={{ background: "#fef3c7", color: "#92400e" }}>HOT</span>}{i.priority?.escalated && <span className="badge" style={{ background: "#7f1d1d", color: "#fff" }}>ESCALATED</span>}<b>{i.from_name || i.from_email}</b><span style={{ flex: 1 }}>{i.subject}</span>
        {i.overdue && !doneIt && <span className="st fail">overdue</span>}{doneIt ? <span className="st pass">done</span> : <span className="muted">due {dOnly(i.next_action_due_at)} · {i.owner_name || "unassigned"}</span>}</div>{i.identity && (i.identity.is_customer || i.identity.job || i.identity.lead_id) && <div style={{ marginTop: 3 }}><IdentityChips identity={i.identity} /></div>}
      {openId === i.id && <div style={{ margin: "10px 0 4px", padding: 12, background: "#f8fafc", borderRadius: 10 }}>
        <div className="origMail"><div className="origHead"><b>Original email</b><span className="muted">From {i.from_name || ""} &lt;{i.from_email || ""}&gt; · {dt(i.received_at || i.created_at)}</span></div><div className="origBody">{String(i.body || "(no body captured)")}</div></div>
        <div className="rowflex" style={{ margin: "8px 0" }}><span className="muted" style={{ fontSize: 12.5 }}>Label this reply:</span>{labels.map(l => <button key={l.id} className={"chip" + (i.reply_label === l.key ? " on" : "")} style={i.reply_label === l.key ? { background: (l.color || "#5B6B62") + "22", borderColor: l.color } : {}} onClick={async () => { await api("/api/inbox/" + i.id + "/label", { method: "POST", body: { key: l.key } }); reload(); }}>{l.name}</button>)}{!i.lead_id && <span className="muted" style={{ fontSize: 12 }}>(labels fire their follow-through once this mail is linked to a lead)</span>}</div>
        {sug ? <div><p style={{ margin: "0 0 4px" }}><b>Suggested: {sug.action}</b> {sug.source === "ai" ? <span className="tinyBadge" style={{ background: "#e7f6ec", color: "#14532d" }}>AI draft — written from this email{sug.model ? " · " + sug.model : ""}</span> : <span className="tinyBadge" style={{ background: "#fef9c3", color: "#854d0e" }}>Template draft — add an AI key in Automations for drafts written from the actual email</span>}<button className="btn ghost small" style={{ marginLeft: 8 }} onClick={async () => { const r = await api("/api/inbox/" + i.id + "/suggestion/regenerate", { method: "POST", body: {} }).catch(() => null); if (r) { setSug(r); setDraft(r.draft_body); if (r.source !== "ai") setMsg("No AI provider connected yet — add a key in Automations → AI provider and this button writes the reply from the email itself."); } }}>{sug.source === "ai" ? "↻ Regenerate" : "Enhance with AI"}</button></p><p className="muted" style={{ margin: "0 0 8px" }}>{sug.why}</p>
          <label className="f">Reply — edit freely, sends from your workspace</label>
          <textarea rows={7} value={draft} onChange={e => setDraft(e.target.value)} />
          <OperatorStrip inboxId={i.id} draft={draft} setDraft={setDraft} />
          <div className="rowflex"><select style={{ width: 230 }} defaultValue="" onChange={e => { const c = canned.find((x: any) => x.id === e.target.value); if (c) setDraft(c.body); e.target.value = ""; }}><option value="">Insert a canned reply…</option>{canned.map((c: any) => <option key={c.id} value={c.id}>{c.title}</option>)}</select><EnhanceBtn text={draft} onText={setDraft} purpose="email reply" />{i.claimed_by && <span className="tinyBadge">being handled</span>}</div>
          <AttachPicker leadId={i.lead_id || null} value={att} onChange={setAtt} />
          {att.some((x: any) => x.why) && <p className="muted" style={{ margin: "4px 0 0" }}>AI pre-attached {att.filter((x: any) => x.why).map((x: any) => `${x.label} (${x.why.toLowerCase()})`).join("; ")} — review before sending; remove anything you don't want sent.</p>}
          <div className="rowflex" style={{ marginTop: 8 }}>
            <button className="btn small" onClick={() => act(async () => { const r = await api("/api/inbox/" + i.id + "/reply", { method: "POST", body: { body: draft, attachments: att.map((x: any) => ({ kind: x.kind, id: x.id })) } }); return r; }, "Reply queued/sent — item closed")}>Send reply & close{att.length ? ` (${att.length} attached)` : ""}</button>
            {!doneIt ? <button className="btn ghost small" onClick={() => act(() => api("/api/inbox/" + i.id, { method: "PATCH", body: { status: "done" } }), "Marked done ✓")}>Mark done</button> : <button className="btn ghost small" onClick={() => act(() => api("/api/inbox/" + i.id, { method: "PATCH", body: { status: "open" } }), "Reopened ✓")}>Reopen</button>}
            <button className="btn ghost small" onClick={() => act(() => api("/api/inbox/" + i.id, { method: "PATCH", body: { snooze_days: 1 } }), "Snoozed to tomorrow ✓")}>Snooze 1d</button>
            <button className="btn ghost small" onClick={() => act(() => api("/api/inbox/" + i.id + "/convert-task", { method: "POST", body: {} }), "Task created for the owner ✓")}>Make task</button>
            <button className="btn ghost small" onClick={() => act(() => api("/api/inbox/" + i.id + "/convert-lead", { method: "POST", body: {} }), "Converted to a lead ✓")}>Convert to lead</button>
          </div>
          <div style={{ marginTop: 12, borderTop: "1px solid #e5e7eb", paddingTop: 8 }}><b style={{ fontSize: 13 }}>Team discussion — on this email, not in a hallway</b>
            {comments.map((c: any) => <p key={c.id} style={{ margin: "5px 0", fontSize: 13 }}><b>{c.user_name || "Teammate"}</b> <span className="muted">{dt(c.created_at)}</span><br />{c.body}</p>)}
            <div className="rowflex"><input placeholder="Add a comment for the team…" value={cText} onChange={e => setCText(e.target.value)} style={{ flex: 1 }} /><button className="btn ghost small" disabled={!cText.trim()} onClick={async () => { await api("/api/inbox/" + i.id + "/comments", { method: "POST", body: { body: cText.trim() } }); setCText(""); api("/api/inbox/" + i.id + "/comments").then(setComments).catch(() => {}); }}>Comment</button></div></div></div> : <p className="muted">Loading suggestion…</p>}
      </div>}
    </div>; })}
    {shown.length === 0 && <p className="muted">Nothing here — this category is clear.</p>}
  </div>);
}


function Ops() {
  function FieldReportsCard() {
  const today = new Date().toLocaleDateString("en-CA");
  const [date, setDate] = useState(today); const [data, setData] = useState<any>(null);
  const [subId, setSubId] = useState(""); const [notes, setNotes] = useState(""); const [jobId, setJobId] = useState("");
  const [jobs, setJobs] = useState<any[]>([]); const [msg, setMsg] = useState("");
  const load = () => { api("/api/field-reports?date=" + date).then(setData).catch(() => {}); };
  useEffect(load, [date]);
  useEffect(() => { api("/api/schedule/jobs").then(setJobs).catch(() => {}); }, []);
  const shift = (n: number) => { const d = new Date(date + "T12:00:00"); d.setDate(d.getDate() + n); setDate(d.toLocaleDateString("en-CA")); };
  const submit = async (r: any) => { const res: any = await offlinePost(`/api/field-reports/${r.id}/submit`, { notes, lead_id: jobId || undefined }, "field report"); setSubId(""); setNotes(""); setJobId(""); if (res?.__offline) { setMsg("No signal — report saved on this device and queued to sync."); return; } setMsg(`Report filed for ${r.manager} ✓`); load(); };
  const chase = async (r: any) => { const out = await api(`/api/field-reports/${r.id}/chase`, { method: "POST", body: {} }); setMsg(out.message || "Chase recorded"); load(); };
  const chaseAll = async () => { if (!data) return; const miss = data.rows.filter((x: any) => x.status === "missing"); let emailed = 0, test = 0, recorded = 0; for (const r of miss) { const out = await api(`/api/field-reports/${r.id}/chase`, { method: "POST", body: {} }).catch(() => ({ delivery: "recorded" })); if (out.delivery === "emailed") emailed++; else if (out.delivery === "test_mode") test++; else recorded++; } setMsg(`Chased ${miss.length}: ${emailed} emailed${test ? `, ${test} recorded in test mode (not delivered)` : ""}${recorded ? `, ${recorded} recorded — no email on file` : ""}`); load(); };
  return (<div className="card"><h3>Field reports — daily, expected, chased</h3>
    <div className="rowflex" style={{ marginBottom: 8 }}><button className="btn ghost small" onClick={() => shift(-1)}>← Prev day</button><b>{date}</b><button className="btn ghost small" onClick={() => shift(1)}>Next day →</button><button className="btn ghost small" onClick={() => setDate(today)}>Today</button>
      <span style={{ flex: 1 }} /><button className="btn ghost small" onClick={chaseAll}>Chase all missing</button></div>
    {msg && <div className="ok">{msg}</div>}
    {!data && <p className="muted">Loading…</p>}
    {data && <><p className="muted" style={{ marginTop: 0 }}>{data.summary.submitted} of {data.rows.length} filed · {data.summary.missing} missing. A report is expected from every field manager, every day — missing ones past their day are chased automatically, once.</p>
    <table><thead><tr><th>Manager</th><th>Status</th><th>Job</th><th>Notes</th><th></th></tr></thead><tbody>
      {data.rows.map((r: any) => <tr key={r.id}><td>{r.manager}</td><td>{r.status === "submitted" ? <span className="st pass">filed</span> : r.overdue ? <span className="st fail">missing · overdue</span> : <span className="st warn">missing</span>}{r.chased_at ? <span className="muted"> · chased {dOnly(r.chased_at)}</span> : ""}</td><td>{r.job_service ? `${r.job_service} — ${r.job_customer || ""}` : <span className="muted">—</span>}</td><td className="muted">{r.notes ? String(r.notes).slice(0, 60) : ""}</td>
        <td><span className="rowflex">{r.status === "missing" && <button className="btn ghost small" onClick={() => chase(r)}>Chase</button>}<button className="btn ghost small" onClick={() => { setSubId(subId === r.id ? "" : r.id); setNotes(r.notes || ""); }}>{r.status === "submitted" ? "Edit" : "File report"}</button></span>
        {subId === r.id && <div style={{ marginTop: 8 }}><textarea rows={3} placeholder="What got done, what's blocked, what's needed tomorrow…" value={notes} onChange={e => setNotes(e.target.value)} />
          <select value={jobId} onChange={e => setJobId(e.target.value)} style={{ marginTop: 6 }}><option value="">Attach to a job (optional)…</option>{jobs.map((j: any) => <option key={j.id} value={j.id}>{j.service_requested} — {j.contact_name}</option>)}</select>
          <div className="rowflex" style={{ marginTop: 6 }}><button className="btn small" onClick={() => submit(r)}>Submit report</button><button className="btn ghost small" onClick={() => setSubId("")}>Cancel</button></div></div>}</td></tr>)}
      {data.rows.length === 0 && <tr><td colSpan={5} className="muted">No field managers (PM / Lead Owner roles) in this workspace yet.</td></tr>}
    </tbody></table></>}
  </div>);
}

function ScheduleCard() {
  const [users, setUsers] = useState<any[]>([]);
  useEffect(() => { api("/api/users").then(setUsers).catch(() => {}); }, []);
  const mondayOf = (d: Date) => { const x = new Date(d); const day = (x.getDay() + 6) % 7; x.setDate(x.getDate() - day); x.setHours(0, 0, 0, 0); return x.toISOString().slice(0, 10); };
  const [week, setWeek] = useState(mondayOf(new Date())); const [data, setData] = useState<any>(null);
  const [jobs, setJobs] = useState<any[]>([]); const [sel, setSel] = useState<any>(null); const [jobId, setJobId] = useState(""); const [note, setNote] = useState(""); const [msg, setMsg] = useState("");
  const load = () => { api("/api/schedule?week=" + week).then(setData).catch(() => {}); };
  useEffect(load, [week]);
  useEffect(() => { api("/api/schedule/jobs").then(setJobs).catch(() => {}); }, []);
  const shift = (n: number) => { const d = new Date(week + "T12:00:00"); d.setDate(d.getDate() + n * 7); setWeek(mondayOf(d)); };
  const days = [0, 1, 2, 3, 4, 5, 6].map(i => { const d = new Date(week + "T12:00:00"); d.setDate(d.getDate() + i); return { iso: d.toISOString().slice(0, 10), lab: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][i] + " " + (d.getMonth() + 1) + "/" + d.getDate() }; });
  const crew = users.filter((u: any) => ["PM", "LEAD_OWNER", "OPS_ADMIN"].includes(u.role) || (data?.rows || []).some((r: any) => r.user_id === u.id));
  const cell = (uid2: string, iso: string) => (data?.rows || []).filter((r: any) => r.user_id === uid2 && r.work_date === iso);
  const visitsFor = (uid2: string | null, iso: string) => (data?.visits || []).filter((v: any) => (uid2 ? v.assigned_to === uid2 : !v.assigned_to) && v.work_date === iso);
  const visitChip = (v: any) => <div key={"v" + v.id} className="schedChip" style={{ background: "#FEF3C7", borderColor: "#F59E0B", color: "#92400E" }}><span style={{ flex: 1, cursor: "pointer" }} onClick={() => (window as any).wpOpenLead?.(v.lead_id)}>{v.time} {v.service_requested} — {v.contact_name}</span><button className="btn ghost small" style={{ padding: "0 4px" }} title="Cancel this site visit — removes it from the schedule, Ops Console and the job" onClick={async () => { await api("/api/site-visits/" + v.id, { method: "PATCH", body: { status: "cancelled" } }); load(); window.dispatchEvent(new Event("wp-ops")); }}>✕</button></div>;
  const hasUnassignedVisits = (data?.visits || []).some((v: any) => !v.assigned_to);
  const assign = async () => { if (!sel || !jobId) return; const r = await api("/api/schedule", { method: "POST", body: { user_id: sel.user_id, lead_id: jobId, work_date: sel.date, note } }).catch((e: any) => ({ error: e.message })); if ((r as any).error) setMsg("Couldn't assign: " + (r as any).error); else { setMsg("Scheduled — they've been notified"); setSel(null); setJobId(""); setNote(""); load(); window.dispatchEvent(new Event("wp-ops")); } };
  return (<div className="card"><h3>Crew schedule — who's on which job, this week</h3>
    <div className="rowflex" style={{ marginBottom: 8 }}><button className="btn ghost small" onClick={() => shift(-1)}>← Prev week</button><b>Week of {week}</b><button className="btn ghost small" onClick={() => shift(1)}>Next week →</button><button className="btn ghost small" onClick={() => setWeek(mondayOf(new Date()))}>This week</button></div>
    {(data?.jobs || []).length > 0 && <div style={{ marginBottom: 8 }}><b style={{ fontSize: 13 }}>Jobs starting this week</b><div className="rowflex" style={{ marginTop: 4 }}>{(data?.jobs || []).map((jb: any) => <span key={jb.id} className="schedChip" style={{ cursor: "pointer" }} onClick={() => (window as any).wpOpenJob?.(jb.id)}>{String(jb.scheduled_start).slice(5, 10)} · {String(jb.scheduled_start).slice(11, 16)} — {jb.service_requested} · {jb.contact_name}</span>)}</div></div>}
    {msg && <div className="ok">{msg}</div>}
    <div style={{ overflowX: "auto" }}><table><thead><tr><th>Worker</th>{days.map(d => <th key={d.iso}>{d.lab}</th>)}</tr></thead><tbody>
      {crew.map((u: any) => <tr key={u.id}><td><b>{u.name}</b><br /><span className="muted">{u.role}</span></td>{days.map(d => <td key={d.iso} style={{ minWidth: 118, verticalAlign: "top" }}>{cell(u.id, d.iso).map((e: any) => <div key={e.id} className={"schedChip" + (e.conflict ? " warn" : "")}><span style={{ flex: 1 }}>{e.conflict ? "" : ""}{e.service_requested} — {e.contact_name}</span><button className="btn ghost small" style={{ padding: "0 4px" }} onClick={async () => { await api("/api/schedule/" + e.id, { method: "DELETE" }); load(); window.dispatchEvent(new Event("wp-ops")); }}>✕</button></div>)}{visitsFor(u.id, d.iso).map(visitChip)}<button className="btn ghost small" onClick={() => setSel({ user_id: u.id, date: d.iso })}>+ Assign</button></td>)}</tr>)}
      {hasUnassignedVisits && <tr><td><b>Site visits</b><br /><span className="muted">unassigned</span></td>{days.map(d => <td key={d.iso} style={{ minWidth: 118, verticalAlign: "top" }}>{visitsFor(null, d.iso).map(visitChip)}</td>)}</tr>}
      {crew.length === 0 && <tr><td colSpan={8} className="muted">No crew members yet.</td></tr>}
    </tbody></table></div>
    <p className="muted">marks a double-booking — same person, two jobs, one day. Assigning notifies the worker.</p>
    {sel && <div className="card" style={{ marginTop: 10, background: "#f8fafc" }}><b>Assign {users.find((u: any) => u.id === sel.user_id)?.name} — {sel.date}</b>
      <div className="rowflex" style={{ marginTop: 8 }}><select value={jobId} onChange={e => setJobId(e.target.value)} style={{ flex: 1 }}><option value="">Pick a job (approved / sent / won)…</option>{jobs.map((j: any) => <option key={j.id} value={j.id}>{j.service_requested} — {j.contact_name} ({j.state})</option>)}</select>
      <input placeholder="Note (arrival time, phase…)" value={note} onChange={e => setNote(e.target.value)} style={{ flex: 1 }} />
      <button className="btn small" disabled={!jobId} onClick={assign}>Assign</button><button className="btn ghost small" onClick={() => setSel(null)}>Cancel</button></div></div>}
  </div>);

}

function TimesheetsCard() {
  const mondayOf = (d: Date) => { const x = new Date(d); const day = (x.getDay() + 6) % 7; x.setDate(x.getDate() - day); x.setHours(0, 0, 0, 0); return x.toISOString().slice(0, 10); };
  const [week, setWeek] = useState(mondayOf(new Date())); const [data, setData] = useState<any>(null);
  const [editId, setEditId] = useState(""); const [days, setDays] = useState<any>({}); const [notes, setNotes] = useState(""); const [msg, setMsg] = useState("");
  const load = () => { api("/api/timesheets?week=" + week).then(setData).catch(() => {}); };
  useEffect(load, [week]);
  useEffect(() => { const h = () => load(); window.addEventListener("wp-ops", h); return () => window.removeEventListener("wp-ops", h); });
  const shift = (n: number) => { const d = new Date(week + "T12:00:00"); d.setDate(d.getDate() + n * 7); setWeek(mondayOf(d)); };
  const startEdit = (r: any) => { setEditId(r.id); setDays(r.days || {}); setNotes(r.notes || ""); };
  const save = async (r: any) => { await api("/api/timesheets", { method: "POST", body: { ...(r.worker_row ? { worker_id: r.worker_row } : { manager_id: r.manager_id }), week_of: week, days, notes } }); setEditId(""); setMsg(`Timesheet saved for ${r.manager} ✓`); load(); };
  const chase = async (r: any) => { const out = await api(`/api/timesheets/${r.id}/chase`, { method: "POST", body: {} }); setMsg(out.message || "Chase recorded"); load(); };
  const chaseAll = async () => { if (!data) return; const miss = data.rows.filter((x: any) => x.status === "missing"); let emailed = 0, test = 0, recorded = 0; for (const r of miss) { const out = await api(`/api/timesheets/${r.id}/chase`, { method: "POST", body: {} }).catch(() => ({ delivery: "recorded" })); if (out.delivery === "emailed") emailed++; else if (out.delivery === "test_mode") test++; else recorded++; } setMsg(`Chased ${miss.length}: ${emailed} emailed${test ? `, ${test} recorded in test mode (not delivered)` : ""}${recorded ? `, ${recorded} recorded — no email on file` : ""}`); load(); };
  const dayNames = [["mon", "Mon"], ["tue", "Tue"], ["wed", "Wed"], ["thu", "Thu"], ["fri", "Fri"], ["sat", "Sat"], ["sun", "Sun"]];
  return (<div className="card"><h3>Timesheets — logged, chased, payroll-ready</h3>
    <div className="rowflex" style={{ marginBottom: 8 }}><button className="btn ghost small" onClick={() => shift(-1)}>← Prev week</button><b>Week of {week}</b><button className="btn ghost small" onClick={() => shift(1)}>Next week →</button><button className="btn ghost small" onClick={() => setWeek(mondayOf(new Date()))}>This week</button>
      <span style={{ flex: 1 }} />
      <button className="btn ghost small" onClick={chaseAll}>Chase all missing</button>
      <a className="btn ghost small" style={{ textDecoration: "none" }} href={`/api/timesheets/export?week=${week}`}>⬇ Payroll CSV</a></div>
    {msg && <div className="ok">{msg}</div>}
    {!data && <p className="muted">Loading…</p>}
    {data && <><p className="muted" style={{ marginTop: 0 }}>{data.summary.submitted} of {data.rows.length} submitted · {data.summary.total_hours} grid hours · {data.summary.job_hours || 0} job hours ({money(data.summary.job_cost || 0)} labor) · {data.summary.missing} missing. Expected sheets are created automatically for every field manager; missing ones past their week get chased automatically (and you can chase any time).</p>
    <table><thead><tr><th>Manager</th><th>Status</th><th>Grid hrs</th><th>Job hrs</th><th>Labor $</th><th></th></tr></thead><tbody>
      {data.rows.map((r: any) => <tr key={r.id}><td>{r.manager}</td><td>{r.status === "submitted" ? <span className="st warn">submitted</span> : r.status === "reviewed" ? <span className="st warn">reviewed</span> : r.status === "approved" ? <span className="st pass">approved ✓</span> : r.status === "rejected" ? <span className="st fail">rejected{r.rejection_reason ? " — " + r.rejection_reason : ""}</span> : r.status === "exported" ? <span className="st pass">exported</span> : r.overdue ? <span className="st fail">missing · overdue</span> : <span className="st warn">missing</span>}{r.chased_at ? <span className="muted"> · chased {dOnly(r.chased_at)}</span> : ""}</td><td>{r.hours ?? "—"}</td><td>{r.job_hours || "—"}</td><td>{r.job_cost ? money(r.job_cost) : "—"}</td>
        <td><span className="rowflex">{r.status === "missing" && <button className="btn ghost small" onClick={() => chase(r)}>Chase</button>}{(r.status === "submitted") && <><button className="btn ghost small" onClick={async () => { await api(`/api/timesheets/${r.id}/review`, { method: "POST", body: {} }); load(); }}>Review</button><button className="btn ghost small" onClick={async () => { await api(`/api/timesheets/${r.id}/approve`, { method: "POST", body: {} }); setMsg(`Timesheet approved for ${r.manager} — it can now be exported to payroll`); load(); }}>Approve</button><button className="btn ghost small" onClick={async () => { const reason = prompt("Reject this timesheet — reason (goes back to the submitter):"); if (!reason) return; await api(`/api/timesheets/${r.id}/reject`, { method: "POST", body: { reason } }); load(); }}>Reject</button></>}{(r.status === "reviewed") && <><button className="btn ghost small" onClick={async () => { await api(`/api/timesheets/${r.id}/approve`, { method: "POST", body: {} }); setMsg(`Timesheet approved for ${r.manager} ✓`); load(); }}>Approve</button><button className="btn ghost small" onClick={async () => { const reason = prompt("Reject this timesheet — reason:"); if (!reason) return; await api(`/api/timesheets/${r.id}/reject`, { method: "POST", body: { reason } }); load(); }}>Reject</button></>}<button className="btn ghost small" onClick={() => startEdit(r)}>{["submitted", "reviewed"].includes(r.status) ? "Edit" : "Log hours"}</button></span>
        {editId === r.id && <div style={{ marginTop: 8 }}><div className="rowflex">{dayNames.map(([k, lab]) => <label key={k} style={{ fontSize: 12 }}>{lab}<input type="number" min="0" max="24" style={{ width: 58, display: "block" }} value={days[k] ?? ""} onChange={e => setDays({ ...days, [k]: e.target.value === "" ? "" : Number(e.target.value) })} /></label>)}<b style={{ alignSelf: "end", paddingBottom: 8 }}>Σ {dayNames.reduce((a, [k]) => a + (Number(days[k]) || 0), 0)}h</b></div>
          <input placeholder="Notes (jobs covered, PTO, etc.)" value={notes} onChange={e => setNotes(e.target.value)} style={{ marginTop: 6 }} />
          <div className="rowflex" style={{ marginTop: 6 }}><button className="btn small" onClick={() => save(r)}>Save timesheet</button><button className="btn ghost small" onClick={() => setEditId("")}>Cancel</button></div></div>}</td></tr>)}
      {data.rows.length === 0 && <tr><td colSpan={6} className="muted">No field managers (PM / Lead Owner roles) in this workspace yet.</td></tr>}
    </tbody></table></>}
  </div>);
}

const [d, setD] = useState<any>(null); const [inbox, setInbox] = useState<any[]>([]);
  const load = () => { api("/api/ops").then(setD).catch(() => {}); api("/api/inbox").then(setInbox).catch(() => {}); };
  useEffect(load, []);
  if (!d) return <p className="muted">Loading ops…</p>;
  const chase = async (kind: string, id: string) => { await api(`/api/${kind}/${id}/submit`, { method: "POST", body: {} }); load(); };
  return (<div><h2 className="pt">Ops Console</h2><p className="sub">Field reports, timesheets, site visits and paperwork.</p>
    <div className="grid2">
      {/* field reports moved below as full-width card */}
      {/* timesheets moved below as full-width card */}
    </div>
    <div className="grid2">
      <div className="card"><h3>Site visits</h3>{d.site_visits.map((v: any) => <p key={v.id} style={{ margin: "6px 0" }}>{v.service_requested} — {dt(v.scheduled_at)} · {v.status}</p>)}{d.site_visits.length === 0 && <p className="muted">None scheduled.</p>}</div>
      <div className="card"><h3>Documents tracker</h3>{d.documents.map((doc: any) => <div className="check" key={doc.id}><span className={`st ${doc.status === "received" ? "pass" : "fail"}`}>{doc.status === "received" ? "✓" : "✗"}</span><span>{doc.name} — {doc.status}{doc.required ? " (required)" : ""}</span></div>)}</div>
    </div>
    <FieldReportsCard />
    <ScheduleCard />
    <TimesheetsCard />
    <TimeGridCard />
    <InboxQueue inbox={inbox} reload={load} />
  </div>);

}

function AccessModal({ member, close, done }: any) {
  const [p, setP] = useState<any>({ ...member.permissions }); const [limit, setLimit] = useState(member.approval_limit || 0); const [err, setErr] = useState("");
  const T2 = ({ k, label, hint }: any) => <label className="check" style={{ display: "flex", gap: 8, alignItems: "flex-start", padding: "7px 0", borderBottom: "1px solid #eef2f7" }}><input type="checkbox" style={{ width: "auto", marginTop: 2 }} checked={!!p[k]} onChange={e => setP({ ...p, [k]: e.target.checked })} /><span><b>{label}</b><br /><span className="muted">{hint}</span></span></label>;
  const save = async () => { try { await api(`/api/team/${member.id}`, { method: "PATCH", body: { permissions: p, approval_limit: Number(limit) || 0 } }); done(); } catch (e: any) { setErr(e.message); } };
  return (<div className="modalWrap"><div className="modal" style={{ maxWidth: 520 }}>
    <div className="rowflex" style={{ justifyContent: "space-between" }}><h3 style={{ margin: 0 }}>Access — {member.name}</h3><button className="btn ghost small" onClick={close}>Close</button></div>
    <p className="muted">Role: {member.role}. These restrictions apply on top of the role and are enforced by the server — not just hidden in the interface.</p>
    {err && <div className="err">{err}</div>}
    <label className="f">Which leads can they see?</label>
    <select value={p.leads_scope || "own"} onChange={e => setP({ ...p, leads_scope: e.target.value })}><option value="all">All leads in the business</option><option value="own">Only leads they own or PM</option></select>
    <div style={{ marginTop: 10 }}>
      <T2 k="can_approve" label="Can approve proposals" hint="Decide approval packets (still bounded by their approval limit below)." />
      <T2 k="can_billing" label="Can see billing" hint="Subscription, plan and invoices. Money screens stay owner-only unless this is on." />
      <T2 k="can_settings" label="Can change settings" hint="Workspace settings, price book, templates, services and integrations." />
      <T2 k="can_export" label="Can export reports" hint="Download CSV exports from Reports." />
      <T2 k="can_manage_team" label="Can manage team access" hint="Change other members' roles and restrictions. Powerful — grant sparingly." />
    </div>
    <label className="f" style={{ marginTop: 12 }}>Approval limit ($) — proposals above this need a higher approver</label>
    <input type="number" value={limit} onChange={e => setLimit(e.target.value)} />
    <div className="rowflex" style={{ marginTop: 14 }}><button className="btn" onClick={save}>Save access</button>
      <button className="btn ghost" onClick={async () => { try { await api(`/api/team/${member.id}`, { method: "PATCH", body: { permissions: {} } }); done(); } catch (e: any) { setErr(e.message); } }}>Reset to role defaults</button></div>
  </div></div>);
}

function RatesTab({ users, refreshUsers }: any) {
  const [classes, setClasses] = useState<any[]>([]); const [msg, setMsg] = useState("");
  const [nc, setNc] = useState<any>({ name: "", private_rate: "", govt_rate: "" });
  const load = () => { api("/api/labor-classes").then(setClasses).catch(() => {}); };
  useEffect(load, []);
  const saveRow = async (c: any) => { await api("/api/labor-classes/" + c.id, { method: "PATCH", body: { name: c.name, private_rate: Number(c.private_rate) || 0, govt_rate: Number(c.govt_rate) || 0 } }); setMsg(`Saved ${c.name} ✓`); load(); };
  return (<div className="card"><h3 style={{ marginTop: 0 }}>Labor rates — private vs government (prevailing wage)</h3>
    <p className="muted">Each worker belongs to a class. When time is logged on a job, the rate comes from the class — the <b>private</b> column for private jobs, the <b>government</b> column for government/prevailing-wage jobs (set per job on its Crew & Time tab). Rates snapshot onto each entry, so raising rates later never changes old jobs' costs.</p>
    {msg && <div className="ok">{msg}</div>}
    {classes.length === 0 && <button className="btn" onClick={async () => { const r = await api("/api/labor-classes/seed-defaults", { method: "POST", body: {} }); setClasses(r); setMsg("Standard classes loaded — adjust the numbers to your payroll ✓"); }}>Load standard classes (Laborer / Technician / Foreman / PM)</button>}
    <table><thead><tr><th>Class</th><th>Private $/hr</th><th>Government $/hr</th><th></th></tr></thead><tbody>
      {classes.map((c: any, i: number) => <tr key={c.id}><td><input value={c.name} onChange={e => { const n = [...classes]; n[i] = { ...c, name: e.target.value }; setClasses(n); }} /></td>
        <td><input type="number" min="0" step="0.5" style={{ width: 100 }} value={c.private_rate} onChange={e => { const n = [...classes]; n[i] = { ...c, private_rate: e.target.value }; setClasses(n); }} /></td>
        <td><input type="number" min="0" step="0.5" style={{ width: 100 }} value={c.govt_rate} onChange={e => { const n = [...classes]; n[i] = { ...c, govt_rate: e.target.value }; setClasses(n); }} /></td>
        <td><span className="rowflex"><button className="btn ghost small" onClick={() => saveRow(c)}>Save</button><button className="btn ghost small" onClick={async () => { await api("/api/labor-classes/" + c.id, { method: "DELETE" }); load(); refreshUsers(); }}>Delete</button></span></td></tr>)}
    </tbody></table>
    <div className="rowflex" style={{ marginTop: 8 }}><input placeholder="New class name" value={nc.name} onChange={e => setNc({ ...nc, name: e.target.value })} /><input type="number" placeholder="Private $/hr" style={{ width: 110 }} value={nc.private_rate} onChange={e => setNc({ ...nc, private_rate: e.target.value })} /><input type="number" placeholder="Govt $/hr" style={{ width: 110 }} value={nc.govt_rate} onChange={e => setNc({ ...nc, govt_rate: e.target.value })} /><button className="btn ghost small" onClick={async () => { if (!nc.name) return; await api("/api/labor-classes", { method: "POST", body: { name: nc.name, private_rate: Number(nc.private_rate) || 0, govt_rate: Number(nc.govt_rate) || 0 } }); setNc({ name: "", private_rate: "", govt_rate: "" }); load(); }}>Add class</button></div>
    <h4 style={{ marginTop: 18 }}>Who belongs to which class</h4>
    <table><thead><tr><th>Team member</th><th>Role</th><th>Labor class</th></tr></thead><tbody>
      {users.map((u: any) => <tr key={u.id}><td>{u.name}</td><td>{u.role}</td><td><select value={u.labor_class_id || ""} onChange={async e => { await api("/api/team/" + u.id, { method: "PATCH", body: { labor_class_id: e.target.value || null } }); setMsg(`Class updated for ${u.name} ✓`); refreshUsers(); }}><option value="">— No class (time costs $0) —</option>{classes.map((c: any) => <option key={c.id} value={c.id}>{c.name} ({money(c.private_rate)} priv · {money(c.govt_rate)} govt)</option>)}</select></td></tr>)}
    </tbody></table>
  </div>);
}

function ServicesConsole({ svcs, reload }: any) {
  const [stats, setStats] = useState<any[]>([]);
  const [recs, setRecs] = useState<any[]>([]);
  useEffect(() => { api("/api/recurrences").then(setRecs).catch(() => {}); }, [svcs]);
  useEffect(() => { api("/api/services/stats").then(setStats).catch(() => {}); }, [svcs]);
  const byId: Record<string, any> = {}; for (const s of stats) byId[s.id] = s;
  const tot = stats.reduce((a: any, s: any) => ({ leads: a.leads + (s.leads || 0), won: a.won + (s.won || 0), pipe: a.pipe + (s.pipeline || 0), wonv: a.wonv + (s.won_value || 0) }), { leads: 0, won: 0, pipe: 0, wonv: 0 });
  return (<div>
    <div className="kpis" style={{ marginBottom: 12 }}>
      <div className="kpi"><div className="lab">Catalog services</div><div className="val">{num(svcs.length)}</div><div className="hint">{num(svcs.filter((s: any) => s.active).length)} active</div></div>
      <div className="kpi"><div className="lab">Leads served</div><div className="val">{num(tot.leads)}</div><div className="hint">matched by requested service</div></div>
      <div className="kpi"><div className="lab">Won</div><div className="val">{num(tot.won)}</div><div className="hint">{money(tot.wonv)} won value</div></div>
      <div className="kpi"><div className="lab">Open pipeline</div><div className="val">{money(tot.pipe)}</div><div className="hint">across all services</div></div>
    </div>
    <div className="card" style={{ padding: 6, overflowX: "auto" }}><table><thead><tr><th>Service</th><th>Leads</th><th>Won</th><th>Win rate</th><th>Open pipeline</th><th>Won value</th><th>Avg won</th><th>Jobs</th><th>Price book</th><th>Recurs</th><th></th></tr></thead><tbody>
      {svcs.map((sv: any) => { const s = byId[sv.id] || {}; const priced = (s.price_items || 0) > 0 ? Math.round(100 * (s.price_priced || 0) / s.price_items) : null; return <tr key={sv.id} style={sv.active ? {} : { opacity: 0.55 }}><td><b>{sv.name}</b>{sv.is_catalog ? "" : <span className="tinyBadge" style={{ marginLeft: 6 }}>not in catalog</span>}<br /><span className="muted tiny">{sv.active ? "Active" : "Deactivated"}</span></td><td>{num(s.leads || 0)}</td><td>{num(s.won || 0)}</td><td>{s.win_rate === null || s.win_rate === undefined ? "—" : s.win_rate + "%"}</td><td>{money(s.pipeline || 0)}</td><td>{money(s.won_value || 0)}</td><td>{s.avg_won ? money(s.avg_won) : "—"}</td><td>{num(s.jobs || 0)}</td><td>{(s.price_items || 0) === 0 ? <span style={{ color: "#B91C1C", fontWeight: 700 }}>No items</span> : <span>{num(s.price_priced || 0)}/{num(s.price_items)} priced{priced !== null && priced < 100 ? ` (${priced}%)` : ""}</span>}</td><td><select defaultValue={sv.cycle_months || 0} title="When a job for this service completes, the next due date is booked automatically" onChange={async e => { await api(`/api/services/${sv.id}`, { method: "PATCH", body: { cycle_months: Number(e.target.value) } }); reload(); }}><option value={0}>Never</option><option value={3}>Every 3 mo</option><option value={6}>Every 6 mo</option><option value={12}>Yearly</option><option value={24}>Every 2 yrs</option></select></td><td><button className="btn ghost small" onClick={async () => { await api(`/api/services/${sv.id}`, { method: "PATCH", body: { active: !sv.active } }); reload(); }}>{sv.active ? "Deactivate" : "Activate"}</button></td></tr>; })}
      {svcs.length === 0 && <tr><td colSpan={10} className="muted">No services yet — add your first below.</td></tr>}
    </tbody></table></div>
    {recs.length > 0 && <div className="card" style={{ marginTop: 10 }}><b>Recurring services coming due</b>{recs.slice(0, 8).map((r: any) => <div key={r.id} className="muted" style={{ fontSize: 13, padding: "3px 0" }}>{r.contact_name || "Customer"} — {r.service} due {r.due_date} · {r.status === "actioned" ? "opportunity opened ✓" : "scheduled"}</div>)}<p className="tiny muted" style={{ marginTop: 4 }}>Completing a job for a recurring service books the next due date; 30 days out, an opportunity opens and the owner is notified.</p></div>}
    <p className="tiny muted">Win rate = won ÷ (won + lost/no-response/unserviceable) for leads requesting that service. "No items" in the price book means proposals for this service have nothing priced to build from — add items in the Price Book tab.</p>
    <div className="card"><div className="rowflex"><input style={{ flex: 1 }} placeholder="New service name" id="nsvc" /><button className="btn" onClick={async () => { const el = document.getElementById("nsvc") as HTMLInputElement; if (!el.value.trim()) return; await api("/api/services", { method: "POST", body: { name: el.value } }); el.value = ""; reload(); }}>Add service</button></div></div>
  </div>);
}

const MOD_LABELS: Record<string, string> = { home: "Home dashboard", queue: "Work Queue", myday: "My Day", inbox: "Inbox", tasks: "Tasks", leads: "Leads / Pipeline", customers: "Customers", proposals: "Proposals", approvals: "Approvals", jobs: "Jobs", schedule: "Schedule & Calendar", ops: "Ops Console", compliance: "Tank Compliance", campaigns: "Campaigns", opportunities: "Opportunities", demand: "Demand Gap", pulse: "Pulse", handoffs: "Handoffs", library: "Library & Files", import: "Import", reports: "Reports & Analytics", automations: "Automations & Agent", copilot: "Copilot", settings: "Settings" };
const PERM_TOGGLES: [string, string, string][] = [["can_approve", "Approve proposals", "Decide approvals routed to them"], ["can_money", "See margin", "Margin and projected margin (all other numbers are visible to everyone)"], ["can_review_inspections", "Review inspections", "Record pass / fail results on submitted inspections"], ["can_close_projects", "Close projects", "Move a project to Closed — restricted to admins, operations directors, and anyone granted here"], ["can_complete_others", "Complete others' work", "Mark anyone's tasks, visits and schedule items done"], ["can_export", "Export data", "CSV exports and report downloads"], ["can_billing", "Billing & plan", "Subscription, invoices from Workpile, plan changes"], ["can_settings", "Workspace settings", "Business profile, templates, integrations"], ["can_manage_team", "Manage team", "Invite people, change roles and access"]];
function PermEditor({ draft, setDraft }: any) {
  const seg = (mod: string) => (<span className="rowflex" style={{ gap: 4 }}>{(["none", "view", "edit"] as const).map(lvl => <button key={lvl} className={"chip" + (draft.modules?.[mod] === lvl ? " on" : "")} style={draft.modules?.[mod] === lvl ? { background: lvl === "none" ? "#991B1B" : "#0E5C3A", color: "#fff", borderColor: "transparent" } : {}} onClick={() => setDraft({ ...draft, modules: { ...draft.modules, [mod]: lvl } })}>{lvl === "none" ? "Hidden" : lvl === "view" ? "View" : "View + Edit"}</button>)}</span>);
  return (<div>
    <div className="formgrid" style={{ marginBottom: 12 }}>
      <div><label className="f">Leads data — whose leads can they see?</label><select value={draft.leads_scope} onChange={e => setDraft({ ...draft, leads_scope: e.target.value })}><option value="all">All leads in the business</option><option value="own">Only leads they own / PM</option></select></div>
      <div><label className="f">Jobs data — whose jobs can they see?</label><select value={draft.jobs_scope} onChange={e => setDraft({ ...draft, jobs_scope: e.target.value })}><option value="all">All jobs</option><option value="assigned">Jobs they're assigned to (crew, schedule, or their leads)</option><option value="own">Only jobs on their own leads</option></select></div>
      <div><label className="f">Schedule & calendar — whose items show up?</label><select value={draft.schedule_scope} onChange={e => setDraft({ ...draft, schedule_scope: e.target.value })}><option value="all">Everyone's schedule</option><option value="mine">Only their own items</option></select></div>
    </div>
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(230px,1fr))", gap: 8, marginBottom: 14 }}>
      {PERM_TOGGLES.map(([k, label, hint]) => (<label key={k} className="card" style={{ padding: "9px 11px", display: "flex", gap: 9, alignItems: "flex-start", cursor: "pointer", margin: 0 }}><input type="checkbox" checked={!!draft[k]} onChange={e => setDraft({ ...draft, [k]: e.target.checked })} style={{ marginTop: 3 }} /><span><b style={{ fontSize: 13 }}>{label}</b><br /><span className="mut" style={{ fontSize: 11.5 }}>{hint}</span></span></label>))}
    </div>
    <div className="lab" style={{ marginBottom: 6 }}>Modules — what appears in their sidebar, and what they can do in it</div>
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(300px,1fr))", gap: 6 }}>
      {Object.keys(MOD_LABELS).map(mod => (<div key={mod} className="rowflex" style={{ justifyContent: "space-between", border: "1px solid var(--line)", borderRadius: 10, padding: "6px 9px" }}><span style={{ fontSize: 13, fontWeight: 600 }}>{MOD_LABELS[mod]}</span>{seg(mod)}</div>))}
    </div>
  </div>);
}
function AccessRoles({ me }: any) {
  const [roles, setRoles] = useState<any[]>([]); const [users, setUsers] = useState<any[]>([]);
  const [mode, setMode] = useState<string>("role"); const [selRole, setSelRole] = useState("PM"); const [selUser, setSelUser] = useState("");
  const [draft, setDraft] = useState<any>(null); const [msg, setMsg] = useState("");
  const [newRole, setNewRole] = useState<any>({ name: "", title: "", base_role: "LEAD_OWNER" }); const [rename, setRename] = useState<any>({ name: "", title: "" });
  const labelOf = (r: any) => !r ? "" : r.is_custom ? `${r.name}${r.title ? " — " + r.title : ""}` : String(r.role).replaceAll("_", " ");
  const load = async () => { const r = await api("/api/roles").catch(() => null); if (r?.roles) setRoles(r.roles); const u = await api("/api/users").catch(() => null); if (Array.isArray(u)) setUsers(u); };
  useEffect(() => { load(); }, []);
  const roleEntry = roles.find(r => r.role === selRole);
  useEffect(() => { if (roleEntry?.is_custom) setRename({ name: roleEntry.name || "", title: roleEntry.title || "" }); }, [selRole, roles.length]);
  const userEntry = users.find((u: any) => u.id === selUser);
  useEffect(() => { if (mode === "role" && roleEntry) setDraft(JSON.parse(JSON.stringify(roleEntry.effective))); }, [mode, selRole, roles.length]);
  useEffect(() => { if (mode === "user" && userEntry) setDraft(JSON.parse(JSON.stringify(userEntry.permissions))); }, [mode, selUser, users.length]);
  const saveRole = async () => { const r = await api("/api/roles/" + selRole, { method: "PUT", body: { perms: draft } }).catch(() => null); if (r && !r.error) { setMsg("Role template saved — everyone with the " + selRole + " role now gets this access (their personal overrides still apply on top)."); load(); } else setMsg("" + (r?.error?.message || "Only the owner can change role templates.")); };
  const resetRole = async () => { await api("/api/roles/" + selRole, { method: "DELETE" }); setMsg("Role reset to the product defaults."); load(); };
  const saveUser = async () => { if (!userEntry) return; const base = (roles.find(r => r.role === userEntry.role)?.effective) || {}; const diff: any = {}; for (const k of ["leads_scope", "jobs_scope", "schedule_scope", "can_approve", "can_billing", "can_settings", "can_export", "can_manage_team", "can_money", "can_complete_others", "can_review_inspections"]) if (draft[k] !== base[k]) diff[k] = draft[k]; const mm: any = {}; for (const mod of Object.keys(MOD_LABELS)) if (draft.modules?.[mod] !== base.modules?.[mod]) mm[mod] = draft.modules?.[mod]; if (Object.keys(mm).length) diff.modules = mm; const had = userEntry.has_overrides; const r = await api("/api/team/" + selUser, { method: "PATCH", body: { permissions: Object.keys(diff).length ? diff : (had ? {} : diff) } }).catch(() => null); if (r && !r.error) { setMsg(Object.keys(diff).length ? "Personal access saved for " + userEntry.name + " — it takes effect on their next page load." : "" + userEntry.name + " is back on pure role defaults."); load(); } else setMsg("" + (r?.error?.message || "Could not save.")); };
  const resetUser = async () => { await api("/api/team/" + selUser, { method: "PATCH", body: { permissions: {} } }); setMsg("Personal overrides cleared — role defaults apply."); load(); };
  const isOwner = me?.role === "OWNER";
  return (<div className="card"><h3 style={{ marginTop: 0 }}>Access & Roles — who can see and do what</h3>
    <p className="mut" style={{ marginTop: 0 }}>Two layers, both enforced on the server (not just hidden buttons): <b>role templates</b> set the default access for everyone with that role, and <b>personal overrides</b> adjust one person on top of their role. The OWNER always has full access and can't be restricted. Changes apply on the person's next page load.</p>
    {msg && <div className="ok" style={{ marginBottom: 10 }}>{msg}</div>}
    <div className="tabs"><button className={mode === "role" ? "on" : ""} onClick={() => setMode("role")}>Role templates</button><button className={mode === "user" ? "on" : ""} onClick={() => setMode("user")}>Per-person overrides</button></div>
    {mode === "role" && <div>
      <div className="rowflex" style={{ margin: "10px 0" }}><label className="f" style={{ margin: 0 }}>Role</label><select value={selRole} onChange={e => setSelRole(e.target.value)}>{roles.filter(r => r.role !== "OWNER").map(r => <option key={r.role} value={r.role}>{labelOf(r)}{r.is_custom ? " · custom role" : r.template ? " · customized" : ""}</option>)}</select>{roleEntry?.template && !roleEntry?.is_custom && <span className="chip">Customized template</span>}<span className="mut">OWNER is always full access.</span></div>
      {isOwner && <div className="card" style={{ background: "#f8fafc", padding: 10, marginBottom: 10 }}><b style={{ fontSize: 13 }}>+ New custom role</b><div className="rowflex" style={{ marginTop: 6 }}><input style={{ flex: 1 }} placeholder="Role name — e.g. Estimator" value={newRole.name} onChange={e => setNewRole({ ...newRole, name: e.target.value })} /><input style={{ flex: 1 }} placeholder="Title — e.g. Preconstruction Lead" value={newRole.title} onChange={e => setNewRole({ ...newRole, title: e.target.value })} /><label className="mut" style={{ fontSize: 12.5 }}>Start from<select value={newRole.base_role} onChange={e => setNewRole({ ...newRole, base_role: e.target.value })}>{["LEAD_OWNER", "PM", "APPROVER", "OPS_ADMIN", "ADMIN"].map(r => <option key={r} value={r}>{r.replaceAll("_", " ")}</option>)}</select></label><button className="btn small" onClick={async () => { if (!newRole.name.trim()) return setMsg("Give the role a name first."); const r = await api("/api/roles/custom", { method: "POST", body: newRole }).catch(() => null); if (r?.role) { setMsg("Role \"" + r.name + "\" created from " + r.base_role.replaceAll("_", " ") + " — tune its access below, then assign it in the Team tab."); setNewRole({ name: "", title: "", base_role: "LEAD_OWNER" }); await load(); setSelRole(r.role); } else setMsg("Could not create the role (duplicate name?)."); }}>Create role</button></div></div>}
      {roleEntry?.is_custom && isOwner && <div className="rowflex" style={{ margin: "0 0 10px" }}><label className="f" style={{ margin: 0 }}>Name<input value={rename.name} onChange={e => setRename({ ...rename, name: e.target.value })} /></label><label className="f" style={{ margin: 0, flex: 1 }}>Title<input value={rename.title} onChange={e => setRename({ ...rename, title: e.target.value })} /></label><button className="btn ghost small" onClick={async () => { const r = await api("/api/roles/custom/" + selRole, { method: "PATCH", body: rename }).catch(() => null); if (r && !r.error) { setMsg("Role renamed."); load(); } else setMsg("Rename failed."); }}>Save name & title</button><button className="btn ghost small" onClick={async () => { if (!confirm(`Delete the custom role "${roleEntry.name}"? It must not be assigned to anyone.`)) return; const r = await api("/api/roles/custom/" + selRole, { method: "DELETE" }).catch(() => null); if (r?.ok) { setMsg("Role deleted."); setSelRole("PM"); load(); } else setMsg("" + (r?.error?.message || "Delete failed — the role may still be assigned.")); }}>Delete role</button><span className="mut">Started from {roleEntry.base_role?.replaceAll("_", " ")} — Reset restores those defaults.</span></div>}
      {draft && <PermEditor draft={draft} setDraft={setDraft} />}
      <div className="rowflex" style={{ marginTop: 12 }}>{isOwner ? <><button className="btn" onClick={saveRole}>Save role template</button>{roleEntry?.template && <button className="btn ghost" onClick={resetRole}>Reset to product defaults</button>}</> : <span className="mut">Only the business owner can change role templates — you can view them here.</span>}</div>
    </div>}
    {mode === "user" && <div>
      <div className="rowflex" style={{ margin: "10px 0" }}><label className="f" style={{ margin: 0 }}>Person</label><select value={selUser} onChange={e => setSelUser(e.target.value)}><option value="">Choose a team member…</option>{users.filter((u: any) => u.role !== "OWNER").map((u: any) => <option key={u.id} value={u.id}>{u.name} — {labelOf(roles.find(r => r.role === u.role) || { role: u.role })}{u.has_overrides ? " · custom access" : ""}</option>)}</select>{userEntry?.has_overrides && <span className="chip">Has personal overrides</span>}</div>
      {userEntry && draft && <><PermEditor draft={draft} setDraft={setDraft} /><div className="rowflex" style={{ marginTop: 12 }}><button className="btn" onClick={saveUser}>Save personal access</button>{userEntry.has_overrides && <button className="btn ghost" onClick={resetUser}>Reset to role defaults</button>}<span className="mut">Only the differences from the {labelOf(roles.find(r => r.role === userEntry.role) || { role: userEntry.role })} template are stored as overrides.</span></div></>}
      {!userEntry && <p className="mut">Pick a person to see their effective access and adjust it. New hires get their role's template automatically — create them in the Team tab, then fine-tune them here.</p>}
    </div>}
  </div>);
}
function MailSyncCard() {
  const [st, setSt] = useState<any>(null); const [msg, setMsg] = useState("");
  const load = () => { api("/api/oauth/status").then(setSt).catch(() => {}); };
  useEffect(load, []);
  if (!st) return null;
  const connect = async (p: string) => { const r: any = await api(`/api/oauth/${p}/start`); if (r?.url) { location.href = r.url; } else setMsg("" + (r?.error?.message || "That provider's app isn't registered on this deployment yet — the setup guide lists the two env keys it needs.")); };
  return (<div className="card"><h3 style={{ marginTop: 0 }}>Mailbox sync — Gmail & Outlook</h3>
    <p className="muted" style={{ fontSize: 12.5 }}>Connect the mailbox your customers already write to. New mail lands in the Workpile Inbox within a minute — triaged, prioritized and linked to leads, same as the email-in API. Read-only access; Workpile never sends as your mailbox.</p>
    {msg && <p style={{ fontSize: 13 }}>{msg}</p>}
    {(st.connections || []).map((c: any) => <div key={c.id} className="rowflex" style={{ padding: "5px 0", borderBottom: "1px solid #eef2f7" }}><span style={{ flex: 1 }}><b>{c.provider === "google" ? "Gmail" : "Outlook"}</b> · {c.account_email} <span className="tinyBadge" style={c.status === "connected" ? { background: "#dcfce7", color: "#166534" } : {}}>{c.status}</span>{c.last_poll_at ? <span className="muted"> · last sync {new Date(c.last_poll_at).toLocaleString()}</span> : null}{c.last_error ? <span style={{ color: "#B91C1C" }}> · {c.last_error}</span> : null}</span>{c.status === "connected" && <button className="btn ghost small" onClick={async () => { await api("/api/oauth/connections/" + c.id, { method: "DELETE" }); load(); }}>Disconnect</button>}</div>)}
    <div className="rowflex" style={{ marginTop: 8 }}>
      <button className="btn" onClick={() => connect("google")}>Connect Gmail{st.google?.configured ? "" : " (setup needed)"}</button>
      <button className="btn" onClick={() => connect("microsoft")}>Connect Outlook{st.microsoft?.configured ? "" : " (setup needed)"}</button>
      <span className="muted" style={{ fontSize: 12 }}>{st.google?.configured || st.microsoft?.configured ? "You'll approve read-only access on the provider's own screen." : "Not live yet on this deployment: it needs the provider apps registered (GOOGLE_CLIENT_ID/SECRET, MS_CLIENT_ID/SECRET) — a one-time founder setup, guided in the Integrations catalog."}</span>
    </div></div>);
}
function StripeConnectCard() {
  const [st, setSt] = useState<any>(null); const [msg, setMsg] = useState("");
  const load = () => { api("/api/stripe/connect/status").then(setSt).catch(() => {}); };
  useEffect(load, []);
  if (!st) return null;
  const c = st.connection;
  return (<div className="card" style={{ marginBottom: 12 }}><h3 style={{ marginTop: 0 }}>Client payments — Stripe</h3>
    <p className="muted" style={{ fontSize: 12.5 }}>Clients pay deposits and invoices straight into YOUR Stripe account — Workpile never holds the money. Every payment is recorded on its invoice automatically, and paid invoices sync to QuickBooks.</p>
    {msg && <p style={{ fontSize: 13 }}>{msg}</p>}
    {!st.configured ? <p style={{ fontSize: 13 }}>Stripe isn't configured on this deployment yet (platform key missing) — payments run in labeled test mode until it is.</p>
      : !c ? <div className="rowflex"><span style={{ flex: 1, fontSize: 13.5 }}>Not connected — clients currently pay through the shared checkout.</span><button className="btn" onClick={async () => { const r: any = await api("/api/stripe/connect/start", { method: "POST", body: {} }); if (r?.url) location.href = r.url; else setMsg("" + (r?.error?.message || "Could not start Stripe setup")); }}>Connect your Stripe account</button></div>
      : c.charges_enabled ? <div className="rowflex"><span style={{ flex: 1, fontSize: 13.5 }}>Connected · account <b>…{String(c.account_id).slice(-6)}</b> · card payments on{c.payouts_enabled ? " · payouts on" : " · payouts pending"}</span><button className="btn ghost" onClick={async () => { const r: any = await api("/api/stripe/connect/dashboard", { method: "POST", body: {} }); if (r?.url) window.open(r.url, "_blank"); else setMsg("" + (r?.error?.message || "Dashboard link failed")); }}>Open Stripe dashboard</button><button className="btn ghost" onClick={async () => { await api("/api/stripe/connect/refresh-status", { method: "POST", body: {} }); load(); }}>Refresh status</button></div>
      : <div className="rowflex"><span style={{ flex: 1, fontSize: 13.5 }}>Setup started (account …{String(c.account_id).slice(-6)}) — Stripe still needs your business and bank details before clients can pay you.</span><button className="btn" onClick={async () => { const r: any = await api("/api/stripe/connect/start", { method: "POST", body: {} }); if (r?.url) location.href = r.url; else setMsg("" + (r?.error?.message || "Could not resume Stripe setup")); }}>Continue Stripe setup</button></div>}
  </div>);
}
function QuickBooksCard() {
  const [st, setSt] = useState<any>(null); const [msg, setMsg] = useState("");
  const load = () => { api("/api/quickbooks/status").then(setSt).catch(() => {}); };
  useEffect(load, []);
  if (!st) return null;
  return (<div className="card"><h3 style={{ marginTop: 0 }}>QuickBooks Online</h3>
    <p className="muted" style={{ fontSize: 12.5 }}>Invoices push to QuickBooks from the job (the customer is created there if needed), and every payment and deposit syncs there automatically, linked to its invoice — no more double entry at 9pm.</p>
    {msg && <p style={{ fontSize: 13 }}>{msg}</p>}
    {st.connection ? <div className="rowflex"><span style={{ flex: 1 }}>Connected · company <b>{st.connection.realm_id}</b> since {new Date(st.connection.created_at).toLocaleDateString()}</span><button className="btn ghost small" onClick={async () => { await api("/api/quickbooks", { method: "DELETE" }); load(); }}>Disconnect</button></div>
      : <div className="rowflex"><button className="btn" onClick={async () => { const r: any = await api("/api/quickbooks/start"); if (r?.url) location.href = r.url; else setMsg("" + (r?.error?.message || "The Intuit app isn't registered on this deployment yet (INTUIT_CLIENT_ID/SECRET).")); }}>Connect QuickBooks{st.configured ? "" : " (setup needed)"}</button><span className="muted" style={{ fontSize: 12 }}>{st.configured ? "You'll approve access on Intuit's own screen." : "Needs the Intuit app registered on this deployment first — a one-time founder setup."}</span></div>}
    {st.connection && st.payments && <div className="rowflex" style={{ marginTop: 10, borderTop: "1px solid #E3E8E3", paddingTop: 10 }}><span style={{ flex: 1, fontSize: 13.5 }}>Payments → QuickBooks: <b>{st.payments.synced}</b> synced · <b>{st.payments.pending}</b> pending{st.payments.failed ? <> · <b style={{ color: "#B91C1C" }}>{st.payments.failed} failed</b></> : null}</span><button className="btn ghost small" onClick={async () => { const r: any = await api("/api/quickbooks/sync-payments", { method: "POST", body: {} }); setMsg(r?.ok ? `Payment sync ran — ${r.synced} synced, ${r.deferred} waiting on an invoice, ${r.failed} failed.` : "" + (r?.error?.message || "Sync failed")); load(); }}>Sync payments now</button></div>}
  </div>);
}
function SetupCard({ go }: any) {
  const [st, setSt] = useState<any>(null); const [hide, setHide] = useState(() => { try { return localStorage.getItem("wp_setup_hide") === "1"; } catch { return false; } });
  useEffect(() => { api("/api/onboarding/status").then(setSt).catch(() => {}); }, []);
  if (!st || st.complete || hide) return null;
  const next = st.steps.find((s: any) => !s.done);
  return (<div className="card" style={{ borderLeft: "4px solid #0E5C3A", marginBottom: 12 }}><div className="rowflex" style={{ justifyContent: "space-between" }}><b>Finish setting up Workpile — {st.done} of {st.total} done</b><button className="btn ghost small" onClick={() => { setHide(true); try { localStorage.setItem("wp_setup_hide", "1"); } catch {} }}>Dismiss</button></div>
    <div style={{ height: 8, background: "#e7efe9", borderRadius: 6, margin: "8px 0" }}><div style={{ height: 8, width: st.pct + "%", background: "#22C55E", borderRadius: 6 }} /></div>
    {st.steps.map((s: any) => <div key={s.key} className="rowflex" style={{ padding: "3px 0", fontSize: 13.5 }}><span style={{ flex: 1, display: "inline-flex", alignItems: "center", gap: 7 }}><span style={{ display: "inline-flex", color: s.done ? "var(--ds-pine)" : "#b6c2b9" }}><Ico n={s.done ? "checksq" : "square"} s={15} /></span>{s.label}{!s.done && next?.key === s.key ? <span className="tinyBadge" style={{ marginLeft: 6 }}>next</span> : null}</span>{!s.done && <button className="btn ghost small" onClick={() => go({ view: s.view })}>Do it →</button>}</div>)}
    <p className="muted" style={{ fontSize: 12, marginTop: 6 }}>Each step unlocks a piece of the machine: priced services make proposals instant, the review link powers the playbooks, a connected mailbox feeds the Inbox.</p></div>);
}

function DeliverabilityPanel() {
  const [d, setD] = useState<any>(null); const [form, setForm] = useState({ name: "", email: "", daily_limit: 30 }); const [msg, setMsg] = useState("");
  const load = () => { api("/api/deliverability").then(setD).catch(() => {}); };
  useEffect(load, []);
  if (!d) return <div className="card"><h3 style={{ marginTop: 0 }}>Deliverability & senders</h3><p className="muted">Loading…</p></div>;
  const icon = (s: string) => s === "pass" ? "checksq" : s === "warn" ? "flag" : s === "fail" ? "x" : "clock";
  const f = d.failures_30d || { sent: 0, failed: 0, failure_rate: null };
  return (<div className="card"><h3 style={{ marginTop: 0 }}>Deliverability & senders</h3>
    <p className="muted" style={{ fontSize: 12.5 }}>Campaigns send from your sender identities — add more addresses on your verified sending domain and campaigns can rotate across them, each with its own daily limit. New senders warm up gradually (guidance based on sender age; Workpile has no warmup pool — limits and pacing do the work). Campaigns auto-pause if delivery failures pass 5% over 7 days.</p>
    {msg && <div className="ok">{msg}</div>}
    <div className="finGrid" style={{ margin: "8px 0" }}>
      <div className="finCard"><div className="finLab">Campaign sends · 30d</div><div className="finVal">{f.sent}</div><div className="finDef">delivered or test-mode</div></div>
      <div className={"finCard" + (f.failure_rate !== null && f.failure_rate > 5 ? " hot" : "")}><div className="finLab">Failure rate · 30d</div><div className="finVal">{f.failure_rate === null ? "—" : f.failure_rate + "%"}</div><div className="finDef">{f.failed} failed of {f.sent + f.failed} attempts</div></div>
      <div className="finCard"><div className="finLab">Sender identities</div><div className="finVal">{(d.identities || []).filter((i: any) => i.active).length}</div><div className="finDef">active of {(d.identities || []).length}</div></div>
      <div className="finCard"><div className="finLab">Sending domain</div><div className="finVal" style={{ fontSize: 17 }}>{d.domain || "not set"}</div><div className="finDef">{d.from_email || "set your From email in Workspace settings"}</div></div>
    </div>
    {d.domain && <div style={{ margin: "8px 0" }}><b style={{ fontSize: 13.5 }}>Domain authentication — live DNS checks</b>{d.checks.map((c: any) => <div key={c.key} className="rowflex" style={{ padding: "4px 0", borderBottom: "1px solid #eef2f7", fontSize: 13 }}><span style={{ display: "inline-flex", color: c.status === "pass" ? "var(--ds-pine)" : c.status === "fail" ? "#b91c1c" : "#b45309" }}><Ico n={icon(c.status)} s={14} /></span><span style={{ minWidth: 300 }}><b>{c.label}</b></span><span className="muted" style={{ flex: 1 }}>{c.detail}</span></div>)}</div>}
    <div style={{ marginTop: 10 }}><b style={{ fontSize: 13.5 }}>Sender identities</b>
      {(d.identities || []).map((i: any) => <div key={i.id} className="rowflex" style={{ padding: "6px 0", borderBottom: "1px solid #eef2f7" }}><span style={{ flex: 1, minWidth: 0 }}><b>{i.name}</b> <span className="muted">{i.email}</span> {i.is_default ? <span className="tinyBadge">default</span> : null} {!i.active ? <span className="tinyBadge">inactive</span> : null}<br /><span className="muted" style={{ fontSize: 12 }}>{i.sent_today}/{i.effective_limit} sent today{i.warmup_recommended ? ` · warming up (recommended ≤${i.warmup_recommended}/day)` : " · warmed up"}{i.warmup_override ? " · warmup overridden" : ""}</span></span>
        <label className="muted" style={{ fontSize: 12 }}>limit <input type="number" min={1} style={{ width: 62 }} defaultValue={i.daily_limit} onBlur={async e => { await api("/api/sender-identities/" + i.id, { method: "PATCH", body: { daily_limit: Number(e.target.value) || 30 } }); load(); }} /></label>
        <button className="btn ghost small" onClick={async () => { await api("/api/sender-identities/" + i.id, { method: "PATCH", body: { warmup_override: i.warmup_override ? 0 : 1 } }); load(); }}>{i.warmup_override ? "Respect warmup" : "Skip warmup"}</button>
        {!i.is_default && <button className="btn ghost small" onClick={async () => { await api("/api/sender-identities/" + i.id, { method: "PATCH", body: { is_default: 1 } }); load(); }}>Make default</button>}
        <button className="btn ghost small" onClick={async () => { await api("/api/sender-identities/" + i.id, { method: "PATCH", body: { active: i.active ? 0 : 1 } }); load(); }}>{i.active ? "Deactivate" : "Activate"}</button>
        <button className="btn ghost small" onClick={async () => { await api("/api/sender-identities/" + i.id, { method: "DELETE" }); load(); }}>Delete</button></div>)}
      <div className="rowflex" style={{ marginTop: 8 }}><input placeholder="Sender name (e.g. Outreach)" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} style={{ width: 190 }} /><input placeholder="name@your-sending-domain.com" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} style={{ flex: 1 }} /><input type="number" min={1} style={{ width: 80 }} value={form.daily_limit} onChange={e => setForm({ ...form, daily_limit: Number(e.target.value) })} /><button className="btn small" disabled={!form.email.includes("@")} onClick={async () => { const r: any = await api("/api/sender-identities", { method: "POST", body: form }); if (r?.error) setMsg("" + (r.error.message || "could not add")); else { setMsg("Sender added — it starts in warmup (10/day) unless you skip it."); setForm({ name: "", email: "", daily_limit: 30 }); load(); } }}>Add sender</button></div>
      <p className="muted" style={{ fontSize: 12 }}>Senders must be addresses at a domain verified with your email provider (Resend) — sends from unverified domains are rejected by the provider and counted as failures here.</p>
    </div>
  </div>);
}

function Settings({ users, setUsers, priceBook, setPriceBook, onJump, me }: any) {
  const myPerms = me?.permissions; const canSettings = !myPerms || myPerms.can_settings; const canTeam = !myPerms || myPerms.can_manage_team;
  const [accessFor, setAccessFor] = useState<any>(null);
  const [tab, setTab] = useState("workspace");
  const [s, setS] = useState<any>(null); const [msg, setMsg] = useState("");
  const [tpls, setTpls] = useState<any[]>([]); const [svcs, setSvcs] = useState<any[]>([]);
  const [keys, setKeys] = useState<any[]>([]); const [newKey, setNewKey] = useState(""); const [hooks, setHooks] = useState<any[]>([]); const [flags, setFlags] = useState<any>({}); const [oauth, setOauth] = useState<any>(null); const [catalog, setCatalog] = useState<any[]>([]); const [cfg, setCfg] = useState<string | null>(null); const [cfgMsg, setCfgMsg] = useState(""); const [syncRange, setSyncRange] = useState("30");
  useEffect(() => { api("/api/integrations").then(r => setCatalog(r.integrations)).catch(() => {}); }, []);
  const [nb, setNb] = useState<any>({ name: "", unit: "job", standard_price: "", floor_price: "", cost: "" });
  const [pb, setPb] = useState<any[]>([]); useEffect(() => { setPb(priceBook); }, [priceBook]);
  const [tplEdit, setTplEdit] = useState<any>(null);
  const [nt, setNt] = useState<any>({ name: "", body: "" }); const [nu, setNu] = useState<any>({ name: "", email: "", role: "LEAD_OWNER", password: "" }); const [nh, setNh] = useState("");
  const [roleOpts, setRoleOpts] = useState<any[]>([]);
  useEffect(() => { if (tab === "team" || tab === "access") api("/api/roles").then((r: any) => setRoleOpts(r?.roles || [])).catch(() => {}); }, [tab]);
  const loadAll = () => { api("/api/roles").then((r: any) => setRoleOpts(r?.roles || [])).catch(() => {}); api("/api/settings").then(setS).catch(() => {}); api("/api/templates").then(setTpls).catch(() => {}); api("/api/services").then(setSvcs).catch(() => {}); api("/api/api-keys").then(setKeys).catch(() => {}); api("/api/webhooks").then(setHooks).catch(() => {}); api("/api/flags").then(setFlags).catch(() => {}); api("/api/oauth/status").then(setOauth).catch(() => {}); api("/api/users").then(setUsers).catch(() => {}); api("/api/price-book").then(setPriceBook).catch(() => {}); };
  useEffect(loadAll, []);
  const T = ({ id, children }: any) => <button className={tab === id ? "on" : ""} onClick={() => setTab(id)}>{children}</button>;
  return (<div><h2 className="pt">Settings</h2><p className="sub">Workspace, team, billing and integrations.</p>
    {msg && <div className="ok">{msg}</div>}
    <div className="tabs">{canSettings && <><T id="workspace">Workspace</T><T id="pricebook">Price Book</T><T id="templates">Templates</T><T id="services">Services</T></>}{canTeam && <T id="team">Team</T>}{canTeam && <T id="access">Access & Roles</T>}{canSettings && <T id="workers">Workers</T>}{canSettings && <T id="rates">Labor & Rates</T>}{canSettings && <T id="rules">Inbox Rules</T>}{canSettings && <T id="cfields">Custom Fields</T>}{canSettings && <T id="assign">Assignment</T>}{canSettings && <T id="integrations">Integrations</T>}{me?.permissions?.can_billing && <T id="billing">Billing</T>}</div>
    {tab === "billing" && <Billing />}
    {!canSettings && !canTeam && <div className="card">Your access doesn't include settings or team management. Ask an owner or admin if you need something changed.</div>}
    {tab === "workspace" && canSettings && s && <div className="card"><div className="formgrid">
      <div><label className="f">Business name</label><input value={s.workspace.name || ""} onChange={e => setS({ ...s, workspace: { ...s.workspace, name: e.target.value } })} /></div>
      <div><label className="f">Vertical</label><input value={s.workspace.vertical || ""} onChange={e => setS({ ...s, workspace: { ...s.workspace, vertical: e.target.value } })} /></div>
      <div><label className="f">Timezone</label><input value={s.workspace.timezone || ""} onChange={e => setS({ ...s, workspace: { ...s.workspace, timezone: e.target.value } })} /></div>
      <div><label className="f">Margin visibility</label><select value={s.workspace.margin_public ? "all" : "money"} onChange={e => setS({ ...s, workspace: { ...s.workspace, margin_public: e.target.value === "all" ? 1 : 0 } })}><option value="money">Money roles only (default)</option><option value="all">Everyone</option></select></div>
      <div><label className="f">Inspection reviews</label><select value={s.workspace.insp_sod ? "distinct" : "same"} onChange={e => setS({ ...s, workspace: { ...s.workspace, insp_sod: e.target.value === "distinct" ? 1 : 0 } })}><option value="same">Reviewer may be the inspector</option><option value="distinct">Reviewer must differ from the inspector</option></select></div>
      <div><label className="f">Navigation layout</label><select value={s.workspace.nav_layout || "sidebar"} onChange={e => setS({ ...s, workspace: { ...s.workspace, nav_layout: e.target.value } })}><option value="sidebar">Sidebar (left)</option><option value="topbar">Top bar — fixed, category dropdowns</option></select></div>
      <div><label className="f">Deposit % on signed proposals</label><input type="number" value={s.workspace.deposit_pct ?? 25} onChange={e => setS({ ...s, workspace: { ...s.workspace, deposit_pct: Number(e.target.value) } })} /></div>
      <div><label className="f">Autonomy level (1 draft-only · 2 bulk-approve · 3 scoped auto)</label><select value={s.workspace.autonomy_level ?? 1} onChange={e => setS({ ...s, workspace: { ...s.workspace, autonomy_level: Number(e.target.value) } })}><option value={1}>1 — draft only</option><option value={2}>2 — bulk approve</option><option value={3}>3 — scoped auto-approval</option></select></div>
      <div><label className="f">Proposal approval policy</label><select value={s.workspace.approval_policy || "always"} onChange={e => setS({ ...s, workspace: { ...s.workspace, approval_policy: e.target.value } })}><option value="off">Off — send freely, no approvals</option><option value="amount">By amount — approve only above the threshold</option><option value="always">Always — every proposal needs approval before sending</option></select></div>
      <div><label className="f">Approval threshold ($)</label><input type="number" value={s.workspace.approval_threshold ?? 25000} onChange={e => setS({ ...s, workspace: { ...s.workspace, approval_threshold: Number(e.target.value) } })} /></div>
      <div><label className="f">Counts</label><p className="muted">{num(s.counts.leads)} leads · {num(s.counts.users)} users · {num(s.counts.price_items)} price items</p></div>
      <div><label className="f">Lead source API URL (for Sync)</label><input value={s.workspace.source_api_url || ""} placeholder="Leave blank to use the built-in demo source" onChange={e => setS({ ...s, workspace: { ...s.workspace, source_api_url: e.target.value } })} /></div>
      <div><label className="f">Sender name (outgoing email)</label><input value={s.workspace.from_name || ""} placeholder="Your business name" onChange={e => setS({ ...s, workspace: { ...s.workspace, from_name: e.target.value } })} /></div>
      <div><label className="f">Sender email (outgoing email)</label><input value={s.workspace.from_email || ""} placeholder="you@yourbusiness.com" onChange={e => setS({ ...s, workspace: { ...s.workspace, from_email: e.target.value } })} /></div>
      <div><label className="f">Slack webhook URL (new-lead + approval alerts)</label><input value={s.workspace.slack_webhook_url || ""} placeholder="https://hooks.slack.com/services/…" onChange={e => setS({ ...s, workspace: { ...s.workspace, slack_webhook_url: e.target.value } })} /></div>
      <div><label className="f">Lead source API key (if required)</label><input value={s.workspace.source_api_key || ""} placeholder="Bearer key for your source system" onChange={e => setS({ ...s, workspace: { ...s.workspace, source_api_key: e.target.value } })} /></div>
    </div><button className="btn" style={{ marginTop: 14 }} onClick={async () => { await api("/api/settings", { method: "PATCH", body: s.workspace }); if ((s.workspace.nav_layout || "sidebar") !== ((me as any)?.nav_layout || "sidebar")) { setMsg("Navigation layout saved — reloading…"); setTimeout(() => location.reload(), 500); } else setMsg("Workspace settings saved ✓"); }}>Save workspace</button><MfaCard /><WorkspaceDataCard /></div>}
    {tab === "workspace" && canSettings && s && <FollowupSettings key={s.workspace.id} ws={s.workspace} />}
    {tab === "workspace" && <div className="card"><h3 style={{ marginTop: 0 }}>Help & shortcuts</h3><p className="muted" style={{ margin: "4px 0" }}>⌘K — jump anywhere · J/K — move in the Work Queue · Enter — open · The free Backlog Audit lives at <a href="/audit" target="_blank" rel="noreferrer">/audit</a> (share it with prospects). Support: reply to any Workpile email or write to the workspace owner. Every number in this app traces to a record — click through instead of screenshotting.</p></div>}
    {tab === "workspace" && canSettings && s && <BookingSettings key={"bk" + s.workspace.id} ws={s.workspace} />}
    {tab === "pricebook" && canSettings && <div className="card"><table><thead><tr><th>Item</th><th>Unit</th><th>Standard</th><th>Floor</th><th>Cost (internal)</th><th></th></tr></thead><tbody>
      {pb.map((p: any, i: number) => <tr key={p.id}><td>{p.name}</td><td>{p.unit}</td><td><input type="number" min="0" step="0.5" style={{ width: 110 }} value={p.standard_price} onChange={e => { const n = [...pb]; n[i] = { ...p, standard_price: e.target.value }; setPb(n); }} /></td><td><input type="number" min="0" step="0.5" style={{ width: 110 }} value={p.floor_price} onChange={e => { const n = [...pb]; n[i] = { ...p, floor_price: e.target.value }; setPb(n); }} /></td><td><input type="number" min="0" step="0.5" style={{ width: 110 }} value={p.cost ?? 0} onChange={e => { const n = [...pb]; n[i] = { ...p, cost: e.target.value }; setPb(n); }} /></td><td><button className="btn ghost small" onClick={async () => { await api(`/api/price-book/${p.id}`, { method: "PATCH", body: { standard_price: Number(p.standard_price) || 0, floor_price: Number(p.floor_price) || 0, cost: Number(p.cost) || 0 } }); setMsg("Price saved ✓"); loadAll(); }}>Save</button> <button className="btn ghost small" onClick={async () => { await api(`/api/price-book/${p.id}`, { method: "DELETE" }); loadAll(); }}>Delete</button></td></tr>)}
    </tbody></table>
      <div className="rowflex" style={{ marginTop: 12 }}><input style={{ flex: 2 }} placeholder="New item name" value={nb.name} onChange={e => setNb({ ...nb, name: e.target.value })} /><input style={{ width: 90 }} placeholder="unit" value={nb.unit} onChange={e => setNb({ ...nb, unit: e.target.value })} /><input style={{ width: 120 }} type="number" placeholder="standard $" value={nb.standard_price} onChange={e => setNb({ ...nb, standard_price: e.target.value })} /><input style={{ width: 120 }} type="number" placeholder="floor $" value={nb.floor_price} onChange={e => setNb({ ...nb, floor_price: e.target.value })} /><input style={{ width: 120 }} type="number" placeholder="cost $" value={nb.cost} onChange={e => setNb({ ...nb, cost: e.target.value })} /><button className="btn" onClick={async () => { await api("/api/price-book", { method: "POST", body: { ...nb, standard_price: Number(nb.standard_price) || 0, floor_price: Number(nb.floor_price) || 0, cost: Number(nb.cost) || 0 } }); setNb({ name: "", unit: "job", standard_price: "", floor_price: "", cost: "" }); loadAll(); }}>Add item</button></div><TaxRatesEditor />
      <p className="muted">Proposals can only price from this book — the floor is the margin guardrail the Approval Gate enforces.</p></div>}
    {tab === "templates" && canSettings && <div className="card"><VerticalPacksCard /><DocTemplatesEditor /><SectionLibraryManager /><InspectionTemplatesEditor /><WOTemplatesEditor /><ReportTemplatesEditor /><h3>Message templates</h3>{tpls.map(t => <div key={t.id} style={{ borderBottom: "1px solid #eef2f7", padding: "10px 0" }}><b>{t.name}</b> <span className="muted">· {t.kind} · v{t.version} · {t.active ? "active" : "inactive"}</span>{tplEdit?.id === t.id ? <><textarea rows={5} value={tplEdit.body} onChange={e => setTplEdit({ ...tplEdit, body: e.target.value })} /><span className="rowflex" style={{ marginTop: 6 }}><button className="btn small" onClick={async () => { await api(`/api/templates/${t.id}`, { method: "PATCH", body: { body: tplEdit.body } }); setTplEdit(null); loadAll(); }}>Save</button><button className="btn ghost small" onClick={() => setTplEdit(null)}>Cancel</button></span></> : <><p className="muted" style={{ whiteSpace: "pre-wrap" }}>{t.body}</p><button className="btn ghost small" onClick={() => setTplEdit({ id: t.id, body: t.body })}>Edit</button></>} <button className="btn ghost small" onClick={async () => { await api(`/api/templates/${t.id}`, { method: "DELETE" }); loadAll(); }}>Delete</button></div>)}
      <div className="formgrid" style={{ marginTop: 12 }}><div><label className="f">New template name</label><input value={nt.name} onChange={e => setNt({ ...nt, name: e.target.value })} /></div><div className="full"><label className="f">Body (merge fields: {"{{contact_name}} {{service}} {{total}}"})</label><textarea rows={4} value={nt.body} onChange={e => setNt({ ...nt, body: e.target.value })} /></div></div>
      <button className="btn" style={{ marginTop: 10 }} onClick={async () => { await api("/api/templates", { method: "POST", body: nt }); setNt({ name: "", body: "" }); loadAll(); }}>Add template</button></div>}
    {tab === "services" && canSettings && <ServicesConsole svcs={svcs} reload={loadAll} />}
    {tab === "access" && canTeam && <AccessRoles me={me} />}
    {tab === "team" && canTeam && <div className="card"><table><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Approval limit</th><th></th></tr></thead><tbody>
      {users.map((u: any) => <tr key={u.id}><td>{u.name}{u.has_overrides ? <span className="tinyBadge" style={{ marginLeft: 6, background: "#fef9c3", color: "#854d0e" }}>custom access</span> : null}</td><td>{u.email}</td><td><select value={u.role} onChange={async e => { await api(`/api/team/${u.id}`, { method: "PATCH", body: { role: e.target.value } }); loadAll(); }}><option>OWNER</option><option>APPROVER</option><option>OPS_ADMIN</option><option>LEAD_OWNER</option><option>PM</option><option>ADMIN</option>{roleOpts.filter((r: any) => r.is_custom).map((r: any) => <option key={r.role} value={r.role}>{r.name}{r.title ? " — " + r.title : ""}</option>)}</select></td><td>{u.role === "OWNER" ? <b style={{ color: "#14532d" }}>Unlimited</b> : money(u.approval_limit)}</td><td>{u.role === "OWNER" ? <span className="muted">Full access</span> : <button className="btn ghost small" onClick={() => setAccessFor(u)}>Access…</button>}</td></tr>)}
    </tbody></table>
      <div className="rowflex" style={{ marginTop: 12 }}><input style={{ flex: 1 }} placeholder="Name" value={nu.name} onChange={e => setNu({ ...nu, name: e.target.value })} /><input style={{ flex: 1 }} placeholder="Email" value={nu.email} onChange={e => setNu({ ...nu, email: e.target.value })} /><input style={{ flex: 1 }} placeholder="Temp password" value={nu.password} onChange={e => setNu({ ...nu, password: e.target.value })} /><select style={{ width: 190 }} value={nu.role} onChange={e => setNu({ ...nu, role: e.target.value })}><option>LEAD_OWNER</option><option>PM</option><option>APPROVER</option><option>OPS_ADMIN</option>{roleOpts.filter((r: any) => r.is_custom).map((r: any) => <option key={r.role} value={r.role}>{r.name}</option>)}</select><button className="btn" onClick={async () => { await api("/api/users", { method: "POST", body: nu }); setNu({ name: "", email: "", role: "LEAD_OWNER", password: "" }); loadAll(); setMsg("Team member added ✓"); }}>Add member</button></div>
      {accessFor && <AccessModal member={accessFor} close={() => setAccessFor(null)} done={() => { setAccessFor(null); loadAll(); setMsg("Access updated ✓"); }} />}</div>}
    {tab === "rates" && canSettings && <RatesTab users={users} refreshUsers={loadAll} />}
    {tab === "workers" && canSettings && <WorkersTab />}
    {tab === "rules" && canSettings && <InboxRulesTab users={users} />}
    {tab === "cfields" && canSettings && <CustomFieldsTab />}
    {tab === "assign" && canSettings && <AssignmentRulesTab users={users} />}
    {tab === "integrations" && canSettings && <div>
      <DeliverabilityPanel />
      <MailSyncCard />
      <StripeConnectCard />
      <QuickBooksCard />
      <div className="card"><h3 style={{ marginTop: 0 }}>Integration catalog — every way data moves in and out</h3>
      <div className="featGrid">{catalog.map((c: any) => <div className="feat clickable" key={c.id} onClick={() => { setCfg(c.id); setCfgMsg(""); }}><div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}><b>{c.name}</b><span className="tinyBadge" style={c.status === "connected" ? { background: "#dcfce7", color: "#166534" } : c.status === "test_mode" || c.status === "demo_source" ? { background: "#fef9c3", color: "#854d0e" } : {}}>{c.status.replaceAll("_", " ")}</span></div><p>{c.detail}</p><span className="cfgHint">Configure →</span></div>)}</div></div>
      <div className="card"><h3>API keys</h3>{keys.map(k => <p key={k.id} className="muted" style={{ margin: "6px 0" }}>{k.label} · scopes {k.scopes} · {k.revoked_at ? "revoked" : "active"} {k.revoked_at ? "" : <button className="btn ghost small" onClick={async () => { await api(`/api/api-keys/${k.id}`, { method: "DELETE" }); loadAll(); }}>Revoke</button>}</p>)}
        <button className="btn" onClick={async () => { const r = await api("/api/api-keys", { method: "POST", body: { label: "Integration key" } }); setNewKey(r.key); loadAll(); }}>Generate new key</button>
        {newKey && <p className="mono ok">New key (shown once): {newKey}</p>}
        <p className="muted">Your system pulls finals from <span className="mono">GET /v1/outcomes</span> and acknowledges with <span className="mono">POST /v1/outcomes/:id/ack</span>. Push alternative: webhooks below.</p></div>
      <div className="card"><h3>Webhook endpoints (signed, HMAC)</h3>{hooks.map(h => <p key={h.id} className="muted" style={{ margin: "6px 0" }}><span className="mono">{h.url}</span> · {h.events} · {h.active ? "active" : "off"} <button className="btn ghost small" onClick={async () => { await api(`/api/webhooks/${h.id}`, { method: "DELETE" }); loadAll(); }}>Disable</button></p>)}
        <div className="rowflex"><input style={{ flex: 1 }} placeholder="https://your-system.example/webhooks/workpile" value={nh} onChange={e => setNh(e.target.value)} /><input style={{ flex: 1 }} placeholder="Events (comma list or *)" id="nhev" defaultValue="lead.created,lead.state_changed,approval.decided,proposal.signed,deposit.paid,outcome.final" /><button className="btn" onClick={async () => { await api("/api/webhooks", { method: "POST", body: { url: nh, events: (document.getElementById("nhev") as HTMLInputElement).value } }); setNh(""); loadAll(); }}>Add endpoint</button></div></div>
      <div className="card"><h3 style={{ marginTop: 0 }}>API quick reference — {location.origin}</h3>
      <div className="tableWrap"><table><thead><tr><th>Method</th><th>Endpoint</th><th>What it does</th><th>Scope</th></tr></thead><tbody>
      {[["POST", "/v1/leads", "Create a lead — idempotent, deduped by phone/email", "leads:write"], ["GET", "/v1/leads", "List leads (filter by state)", "leads:read"], ["GET", "/v1/leads/:id", "Read one lead", "leads:read"], ["POST", "/v1/leads/:id/outcome", "Push a final outcome BACK into Workpile", "outcomes:write"], ["POST", "/v1/inbox", "Send an email/message for AI triage", "leads:write"], ["GET", "/v1/outcomes", "Pull final outcomes for your system", "outcomes:read"], ["POST", "/v1/outcomes/:id/ack", "Acknowledge with your system's ID", "outcomes:read"], ["GET", "/v1/projects/:leadId", "Won lead's full project package", "projects:read"]].map(r => <tr key={r[1] + r[0]}><td><b>{r[0]}</b></td><td><code>{r[1]}</code></td><td>{r[2]}</td><td>{r[3]}</td></tr>)}
      </tbody></table></div>
      <p className="muted">Full machine-readable spec: <a href="/openapi.json" target="_blank">{location.host}/openapi.json</a> · Webhooks are HMAC-signed (<code>X-Workpile-Signature</code>) and only marked delivered on a real 2xx from your endpoint. Zapier, Make, and n8n connect through this same API + webhooks today.</p></div>
      <div className="card"><h3>Inbox connections</h3><p className="muted">Gmail: {oauth?.google?.configured ? "app configured" : "not configured on this deployment"} · Outlook: {oauth?.microsoft?.configured ? "app configured" : "not configured"}. Manual/API/CSV ingestion works regardless.</p>
        <h3 style={{ marginTop: 16 }}>Feature flags (canary)</h3>{Object.entries(flags).map(([k, v]: any) => <div className="check" key={k}><span className={`st ${v ? "pass" : "fail"}`}>{v ? "✓" : "✗"}</span><span style={{ flex: 1 }}>{k.replaceAll("_", " ")}</span><button className="btn ghost small" onClick={async () => { await api("/api/flags", { method: "POST", body: { flag: k, enabled: !v } }); loadAll(); }}>{v ? "Turn off" : "Turn on"}</button></div>)}
        <h3 style={{ marginTop: 16 }}>Website form embed (captures TCPA consent automatically)</h3><p className="mono">&lt;script src="{location.origin}/embed/v1.js" data-workspace="YOUR_WORKSPACE" data-form="#lead-form"&gt;&lt;/script&gt;</p></div>
    </div>}
    {cfg && s && <IntegrationConfig id={cfg} s={s} setS={setS} keys={keys} hooks={hooks} oauth={oauth} loadAll={loadAll} onJump={onJump} msg={cfgMsg} setMsg={setCfgMsg} syncRange={syncRange} setSyncRange={setSyncRange} close={() => setCfg(null)} />}
  </div>);
}


const GUIDES: Record<string, { steps: string[]; code?: string }> = {
  email_sending: { steps: [
    "Set your sender name and email below — use an address on YOUR domain (e.g. proposals@yourcompany.com). Every email the app sends then comes from you, not from Workpile.",
    "Your domain must be verified with the email provider (Resend) before live delivery: tell Workpile support the domain and we add it to the sending account, then hand you 3 DNS records (DKIM + SPF/return-path).",
    "Paste those records at your domain registrar (GoDaddy, Cloudflare, Namecheap — wherever DNS lives). Records are one-time, take ~5 minutes, and verify within minutes to a few hours.",
    "Add a DMARC record too (TXT _dmarc → v=DMARC1; p=none;) — it is what keeps your mail out of spam folders at Gmail/Outlook.",
    "Until the domain verifies, sends run in TEST MODE: composed, recorded, honestly labeled — never silently 'sent'. Once verified, the same screens send live with no other change.",
    "Custom sending domains are a Pro-plan feature. Replies land in your real mailbox because the From address is yours — also set your company inbox up in the Inbox guides so replies get triaged here."] },
  slack: { steps: [
    "In Slack, go to api.slack.com/apps → Create New App → From scratch. Name it 'Workpile' and pick your workspace.",
    "In the app settings open 'Incoming Webhooks' and switch it ON.",
    "Click 'Add New Webhook to Workspace', choose the channel that should get alerts (e.g. #new-leads), and Allow.",
    "Copy the webhook URL — it looks like https://hooks.slack.com/services/T…/B…/…",
    "Paste it into the field below, click Save, then 'Send test message'. A Workpile test post should appear in the channel within seconds.",
    "Alerts fire on new leads and approval decisions. If the test 404s, the webhook was deleted or regenerated in Slack — create a fresh one and re-paste."] },
  quickbooks: { steps: [
    "Honest status: a native one-click QuickBooks connect is NOT live yet. It needs Workpile's Intuit developer app approved (a platform task on our side) — we will not show you a fake Connect button.",
    "What works today — option 1, Zapier/Make: create a Zap 'Webhooks by Zapier (Catch Hook) → QuickBooks Online: Create Customer / Create Invoice'. In Settings → Integrations → Webhooks, point an endpoint at your Zap URL with events proposal.signed and deposit.paid.",
    "Option 2, CSV: Reports exports invoices and payments as CSV; QuickBooks imports them via Settings → Import Data. Five minutes a week for most shops.",
    "Everything QuickBooks would receive already exists here as real data: invoices with numbers, balances, and payments (Jobs → Invoices), so the day native connect lands, history syncs cleanly."] },
  rest_api: { steps: [
    "Generate an API key below (or in the API keys card). It is shown ONCE — store it in your system's secret manager.",
    "WordPress: either drop the Website Form Embed script into your theme footer (no plugin needed), or keep your form plugin (Contact Form 7 / WPForms / Gravity Forms) and add its webhook add-on pointed at the endpoint below with header 'Authorization: Bearer YOUR_KEY'.",
    "React / Next / any website: send the fetch call below from your form handler — server-side is best so the key never ships to browsers; for public forms use the Embed instead.",
    "Payloads are idempotent and deduped by phone/email, so retries and double-submits never create twins.",
    "Test it: submit one real form entry, then check Leads — it should appear within seconds with source = your system."],
    code: 'POST ORIGIN/v1/leads\nAuthorization: Bearer YOUR_API_KEY\nContent-Type: application/json\n\n{ "contact": { "name": "Pat Lee", "email": "pat@example.com", "phone": "+15165550199" },\n  "service_requested": "Roofing quote", "est_value": 3200, "message": "From the website form" }' },
  sync: { steps: [
    "In your current system (CRM, lead provider, spreadsheet app), find its API or export endpoint that returns leads as a JSON array.",
    "Paste that URL below as the Source API URL, plus its API key if it needs one (sent as a Bearer token).",
    "Click Run sync (7/30/90 days) — Workpile pulls, dedupes by phone/email, and reports fetched / created / duplicates.",
    "Happy with the result? Tick 'Daily auto-sync' and it repeats every night. Your old system stays untouched — this is read-only pull."] },
  csv: { steps: [
    "Export from anywhere — Excel, Google Sheets, Jobber, Housecall Pro, ServiceTitan, Salesforce — as a .csv file.",
    "Keep the header row: name, phone, email, service, value, location are auto-mapped; vendor exports import as-is using the preset on the Import page (no Excel surgery).",
    "Import 10 test rows first and check the created/duplicates counts before doing the full file.",
    "Bulk imports skip duplicates by phone/email instead of overwriting — existing customers are never clobbered.",
    "After the import, open Import → Backlog health: score everything, archive duplicate/spam rows, and let the agent start working the hot band."] },
  embed: { steps: [
    "Copy the script tag in the Inbox connections card below and paste it just before </body> on the pages with your lead form (WordPress: a header/footer plugin or your theme).",
    "Set data-workspace to your workspace ID (shown in Settings → Workspace) and data-form to your form's CSS selector, e.g. #lead-form or form.quote.",
    "Submissions post straight into Workpile with the TCPA consent text captured on the record — required for legal texting later.",
    "Submit a test entry and watch it land in Leads. No key is exposed: the embed is public-safe by design."] },
  email_in: { steps: [
    "Any system that can send an HTTP POST can put mail in this inbox: POST to the endpoint below with your API key; every message is AI-triaged into a lead or an owned item.",
    "For a company mailbox (Gmail / Outlook / any IMAP inbox), the live-sync recipe that works TODAY is in the Gmail + Outlook guide — a Zapier/Make automation that forwards each new email here.",
    "Historical mail: use Import → Email backlog (step 2 on the Import page) with an .mbox export — thousands of messages triaged in one drop."],
    code: 'POST ORIGIN/v1/inbox\nAuthorization: Bearer YOUR_API_KEY\nContent-Type: application/json\n\n{ "from_email": "customer@example.com", "from_name": "Pat Lee",\n  "subject": "Quote request", "body": "…the email text…" }' },
  gmail_outlook: { steps: [
    "Where it stands, honestly: the one-click OAuth connect flow is built, but two platform pieces remain — Workpile must register its Google/Microsoft apps, and the mailbox poller activates with them. Until then the Connect button reports 'not configured' instead of pretending.",
    "Live sync that works TODAY (10 minutes, any company mailbox): in Zapier or Make, create: Trigger = Gmail (or Outlook) 'New Email' on your company inbox → Action = Webhooks 'POST' to the Email-In endpoint (see the Email-In API guide for the exact payload) with your Workpile API key.",
    "Every new company email then lands in the Inbox here within a minute or two — triaged, prioritized (hot/urgent rules), and assigned. Replies you send go out from your own domain via the Email Sending guide.",
    "History: Import page → Email backlog takes a full Gmail Takeout .mbox or Outlook export for everything already sitting in the mailbox.",
    "Prioritization is automatic once mail flows: proposal and active-job mail is HOT, urgent language or overdue follow-ups become URGENT, and anything hot waiting too long ESCALATES to the owners with a bell alert."] },
  zapier_make: { steps: [
    "Inbound (anything → Workpile): Zapier/Make trigger of your choice → Webhooks action → POST to the REST API endpoint with your API key (exact payload in the REST API guide).",
    "Outbound (Workpile → anything): add a Webhook endpoint below pointing at a Zapier 'Catch Hook' URL; pick events like lead.created, proposal.signed, deposit.paid.",
    "QuickBooks, Google Sheets, HubSpot, Mailchimp — all reachable through this bridge today, no waiting on native connectors.",
    "Verify signatures on inbound Workpile webhooks: events are HMAC-signed (X-Workpile-Signature / -V2 headers) — check them before acting on a payload."] },
  stripe: { steps: [
    "Stripe is platform-managed in Workpile: customer deposits (on signed proposals) and your Workpile subscription run through it — there is nothing for a workspace admin to configure.",
    "The status above shows test_mode until the deployment's live Stripe keys are in; the app labels every payment honestly (test vs live) everywhere it appears.",
    "Set your deposit percentage in Settings → Workspace. Payment links ride on the proposal the customer signs."] },
  webhooks: { steps: [
    "Add an endpoint URL below (HTTPS, must return a 2xx within a few seconds — anything else counts as not delivered and is retried honestly).",
    "List the events you want (comma separated, or * for all): lead.created, lead.state_changed, approval.decided, proposal.signed, deposit.paid, outcome.final.",
    "Verify the HMAC signature headers on every delivery before trusting the payload; the timestamped V2 signature is the current scheme.",
    "Deliveries are only marked delivered on a real 2xx from your server — check the endpoint's own logs if events seem missing."] },
  handoff: { steps: [
    "When a lead is Won, its full project package (scope, signed proposal, documents) is delivered to your system of record — via the REST API pull (GET /v1/projects/:leadId) or pushed by webhook.",
    "Your system acknowledges with POST /v1/outcomes/:id/ack carrying YOUR project ID, so both sides agree on identity.",
    "Lost and no-response finals are delivered the same way — the loop closes on every lead, not just wins."] },
};
function IntegrationConfig({ id, s, setS, keys, hooks, oauth, loadAll, onJump, msg, setMsg, syncRange, setSyncRange, close }: any) {
  if (!id) return null;
  const ws = s?.workspace || {};
  const saveSettings = async (patch: any) => { await api("/api/settings", { method: "PATCH", body: patch }); setMsg("Saved."); loadAll(); };
  const runSync = async (days: number) => { const to = new Date(); const from = new Date(Date.now() - days * 86400000); setMsg("Syncing…"); const r = await api("/api/sync/run", { method: "POST", body: { from: from.toISOString(), to: to.toISOString() } }); setMsg(`Sync done: ${r.fetched} fetched · ${r.created} created · ${r.duplicates} duplicates skipped.`); };
  const T: Record<string, string> = { rest_api: "REST API (two-way)", webhooks: "Event Webhooks", sync: "Lead Sync (pull)", csv: "CSV Import / Export", embed: "Website Form Embed", email_in: "Email-In API", gmail_outlook: "Gmail + Outlook", slack: "Slack Notifications", stripe: "Stripe", zapier_make: "Zapier / Make / n8n", handoff: "Final Outcome Handoff", email_sending: "Email Sending (your domain)", quickbooks: "QuickBooks" };
  return <div className="modalOverlay" onClick={close}><div className="modal" onClick={e => e.stopPropagation()}>
    <div className="modalHead"><h3 style={{ margin: 0 }}>Configure — {T[id] || id}</h3><button className="btn ghost small" onClick={close}>✕</button></div>
    {msg && <p className="ok">{msg}</p>}
    {GUIDES[id] && <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 10, padding: "10px 14px", marginBottom: 12 }}><b>Step-by-step setup</b><ol style={{ margin: "8px 0 4px", paddingLeft: 20, fontSize: 13.5, lineHeight: 1.55 }}>{GUIDES[id].steps.map((st: string, k: number) => <li key={k} style={{ margin: "3px 0" }}>{st}</li>)}</ol>{GUIDES[id].code && <pre style={{ background: "#0f172a", color: "#e2e8f0", borderRadius: 8, padding: "10px 12px", fontSize: 12, overflowX: "auto", whiteSpace: "pre-wrap" }}>{GUIDES[id].code!.replaceAll("ORIGIN", location.origin)}</pre>}</div>}
    {id === "email_sending" && <div><label className="f">Sender name (the "from" name customers see)</label><input value={ws.from_name || ""} placeholder={ws.name || "Your Company"} onChange={e => setS({ ...s, workspace: { ...ws, from_name: e.target.value } })} /><label className="f">Sender email — must be on your own domain</label><input value={ws.from_email || ""} placeholder="proposals@yourcompany.com" onChange={e => setS({ ...s, workspace: { ...ws, from_email: e.target.value } })} /><label className="f">Reply-to (optional) — where customer replies should land</label><input value={ws.reply_email || ""} placeholder="info@yourcompany.com" onChange={e => setS({ ...s, workspace: { ...ws, reply_email: e.target.value } })} /><p className="muted">Sending from a subdomain (e.g. proposals@send.yourcompany.com)? Set Reply-to to your real inbox so replies reach your mailbox, not the subdomain.</p><div className="rowflex" style={{ marginTop: 8 }}><button className="btn" onClick={() => saveSettings({ from_name: ws.from_name || "", from_email: ws.from_email || "", reply_email: ws.reply_email || "" })}>Save sender identity</button></div><p className="muted" style={{ marginTop: 8 }}>Status: {ws.from_email ? "sender set — live delivery starts the moment your domain verifies with the provider (steps above); until then sends are recorded as test mode, never faked." : "not set — mail currently goes out under the Workpile sender."}</p></div>}
    {id === "quickbooks" && <div><p className="muted">No fields here yet — deliberately. When the native connect ships, this panel becomes the OAuth connect + company picker. Until then the Zapier bridge (guide above) moves signed proposals and deposits into QuickBooks Online, and Reports CSV export covers the rest.</p></div>}
    {id === "rest_api" && <div><p className="muted">API keys authenticate your systems. Scopes: leads:write, leads:read, outcomes:read, outcomes:write, projects:read. Full spec: <a href="/openapi.json" target="_blank">/openapi.json</a></p>
      {keys.map((k: any) => <p key={k.id} className="muted" style={{ margin: "6px 0" }}>{k.label} · {k.scopes} · {k.revoked_at ? "revoked" : "active"} {k.revoked_at ? "" : <button className="btn ghost small" onClick={async () => { await api(`/api/api-keys/${k.id}`, { method: "DELETE" }); loadAll(); }}>Revoke</button>}</p>)}
      <button className="btn" onClick={async () => { const r = await api("/api/api-keys", { method: "POST", body: { label: "integration", scopes: "leads:write,leads:read,outcomes:read,outcomes:write,projects:read" } }); setMsg("New key (shown once): " + (r.key || r.raw_key || JSON.stringify(r))); loadAll(); }}>Generate new key</button></div>}
    {id === "webhooks" && <div><p className="muted">Endpoints receive HMAC-signed events (header <span className="mono">X-Workpile-Signature</span>). A delivery counts only on a real 2xx from your server.</p>
      {hooks.map((h: any) => <p key={h.id} className="muted" style={{ margin: "6px 0" }}>{h.url} · events: {h.events || "outcome.final"} · {h.active ? "active" : "paused"} <button className="btn ghost small" onClick={async () => { await api(`/api/webhooks/${h.id}`, { method: "DELETE" }); loadAll(); }}>Remove</button></p>)}
      <div className="rowflex"><input id="cfgHookUrl" style={{ flex: 1 }} placeholder="https://your-system.example/webhooks/workpile" /><input id="cfgHookEvents" style={{ flex: 1 }} defaultValue="lead.created,lead.state_changed,approval.decided,proposal.signed,deposit.paid,outcome.final" /></div>
      <button className="btn" style={{ marginTop: 8 }} onClick={async () => { await api("/api/webhooks", { method: "POST", body: { url: (document.getElementById("cfgHookUrl") as HTMLInputElement).value, events: (document.getElementById("cfgHookEvents") as HTMLInputElement).value } }); setMsg("Endpoint added."); loadAll(); }}>Add endpoint</button></div>}
    {id === "sync" && <div><p className="muted">Workpile pulls leads from your lead system's API by date range. Leave the URL empty to use the built-in demo source.</p>
      <label className="f">Source API URL</label><input value={ws.source_api_url || ""} placeholder="https://your-crm.example/api/leads" onChange={e => setS({ ...s, workspace: { ...ws, source_api_url: e.target.value } })} />
      <label className="f">Source API key (Bearer, if required)</label><input value={ws.source_api_key || ""} onChange={e => setS({ ...s, workspace: { ...ws, source_api_key: e.target.value } })} />
      <label style={{ display: "flex", gap: 8, alignItems: "center", margin: "10px 0" }}><input type="checkbox" checked={!!ws.sync_enabled} onChange={e => setS({ ...s, workspace: { ...ws, sync_enabled: e.target.checked ? 1 : 0 } })} /> Daily auto-sync</label>
      <div className="rowflex" style={{ marginTop: 8 }}><button className="btn" onClick={() => saveSettings({ source_api_url: ws.source_api_url || "", source_api_key: ws.source_api_key || "", sync_enabled: !!ws.sync_enabled })}>Save sync settings</button></div>
      <label className="f">Run a sync now</label><div className="rowflex">{[["Today", 1], ["7 days", 7], ["30 days", 30], ["90 days", 90]].map(([label, d]: any) => <button key={label} className="btn ghost small" onClick={() => runSync(d)}>{label}</button>)}<span className="muted">{ws.last_sync_at ? "Last sync: " + ws.last_sync_at : "Never synced"}</span></div></div>}
    {id === "csv" && <div><p className="muted">Import a backlog CSV (name, phone, email, service, message, created date) — deduped by phone/email on the way in. Exports live in Reports.</p><button className="btn" onClick={() => onJump && onJump("imports")}>Open CSV Import →</button></div>}
    {id === "embed" && <div><p className="muted">Paste this on any website with a lead form. Consent (TCPA) is captured automatically with each submission.</p><p className="mono" style={{ wordBreak: "break-all" }}>{`<script src="${location.origin}/embed/v1.js" data-workspace="${ws.id || "YOUR_WORKSPACE"}" data-form="#lead-form"></script>`}</p><button className="btn" onClick={() => { navigator.clipboard?.writeText(`<script src="${location.origin}/embed/v1.js" data-workspace="${ws.id || ""}" data-form="#lead-form"></script>`); setMsg("Snippet copied."); }}>Copy snippet</button></div>}
    {id === "email_in" && <div><p className="muted">Send any email-shaped payload and the triage agent files it as a lead (with phone extraction) or an owned inbox item.</p><p className="mono">POST /v1/inbox · scope leads:write<br />{"{ from_name, from_email, subject, body, received_at }"}</p><p className="muted">Mailbox forwarding and Gmail/Outlook polling feed this same endpoint.</p></div>}
    {id === "gmail_outlook" && <div><p className="muted">Gmail: {oauth?.google?.configured ? "app configured" : "platform app credentials not set on this deployment"} · Outlook: {oauth?.microsoft?.configured ? "app configured" : "not configured"}</p><p className="muted">When the platform OAuth apps are configured, each workspace connects its mailbox here and polling feeds the Email-In triage pipeline. Until then, API/CSV/manual ingestion works fully.</p>{oauth?.google?.configured && <a className="btn" href="/api/oauth/google/start">Connect Gmail</a>} {oauth?.microsoft?.configured && <a className="btn" href="/api/oauth/microsoft/start">Connect Outlook</a>}</div>}
    {id === "slack" && <div><label className="f">Slack incoming webhook URL</label><input value={ws.slack_webhook_url || ""} placeholder="https://hooks.slack.com/services/…" onChange={e => setS({ ...s, workspace: { ...ws, slack_webhook_url: e.target.value } })} /><p className="muted">Fires on new leads and approval decisions.</p><div className="rowflex"><button className="btn" onClick={() => saveSettings({ slack_webhook_url: ws.slack_webhook_url || "" })}>Save</button><button className="btn ghost" onClick={async () => { const r = await api("/api/integrations/slack/test", { method: "POST", body: {} }).catch((e: any) => ({ error: e.message })); setMsg(r.ok ? "Test message sent to Slack ✓" : "Test failed — save the URL first, then check it."); }}>Send test message</button></div></div>}
    {id === "stripe" && <div><p className="muted">Status: {typeof window !== "undefined" ? "" : ""}keys are a deployment-level secret (STRIPE_SECRET_KEY) — until set, deposits run in explicit test mode.</p><label className="f">Deposit % required on signature</label><input type="number" value={ws.deposit_pct ?? 25} onChange={e => setS({ ...s, workspace: { ...ws, deposit_pct: Number(e.target.value) } })} /><div style={{ marginTop: 8 }}><button className="btn" onClick={() => saveSettings({ deposit_pct: ws.deposit_pct ?? 25 })}>Save deposit %</button></div><p className="muted">Workpile's own subscriptions are managed in Billing.</p></div>}
    {id === "zapier_make" && <div><p className="muted">No separate app needed — both platforms speak REST + webhooks:</p><p>1. Generate an API key (REST API card).<br />2. In Zapier/Make, use <b>Webhooks by Zapier / HTTP</b> actions against https://workpile.io/v1/… with that key as a Bearer header.<br />3. For triggers, register a webhook endpoint above and point your Zap/Scenario at the same events.</p></div>}
    {id === "handoff" && <div><p className="muted">Every final — won, lost, no response, N/A, junk, duplicate — is delivered to the customer's own platform two ways:</p><p>· <b>Pull:</b> <span className="mono">GET /v1/outcomes</span>, then <span className="mono">POST /v1/outcomes/:id/ack</span> with their system ID. Won leads include the full project package (<span className="mono">GET /v1/projects/:leadId</span>).<br />· <b>Push:</b> the <span className="mono">outcome.final</span> webhook event (configure under Event Webhooks).</p><button className="btn" onClick={() => onJump && onJump("handoffs")}>Open Handoff Monitor →</button></div>}
  </div></div>;
}

const PLANS_FALLBACK: any[] = [
  { key: "starter", name: "Starter", users: 2, active_requests: 150, list_price: 49, annual_price: 39, save_pct: 20, blurb: "For the small office getting its pile under control.", highlights: ["Price book, proposals, e-sign + deposits", "Email follow-ups + cadences", "Work Queue + AI agent (rules mode)", "Field crew always free"] },
  { key: "pro", name: "Pro", users: 5, active_requests: 750, list_price: 149, annual_price: 119, save_pct: 20, blurb: "The full execution system for a working office.", highlights: ["Everything in Starter", "SMS follow-ups", "API, webhooks + QuickBooks", "Gmail + Outlook inbox sync", "Approval policies in full"] },
  { key: "business", name: "Business", users: 15, active_requests: 3000, list_price: 349, annual_price: 299, save_pct: 14, blurb: "For multi-crew operations that run on the numbers.", highlights: ["Everything in Pro", "Full audit log + activity history", "Advanced permissions", "Scheduled reports + full data export"] },
  { key: "enterprise", name: "Enterprise", users: 0, active_requests: 1000000, list_price: 0, annual_price: 0, save_pct: 0, custom: true, blurb: "Priced to your operation.", highlights: ["Everything in Business", "Unlimited active requests", "Custom agreement", "Multi-workspace operations"] },
];
function PlanCards({ onAction, currentKey }: any) {
  const [period, setPeriod] = useState<"monthly" | "annual">("annual");
  const [plans, setPlans] = useState<any[]>(PLANS_FALLBACK);
  useEffect(() => { api("/api/plans").then(r => { if (r.plans?.length) setPlans(r.plans); }).catch(() => {}); }, []);
  const maxSave = Math.max(...plans.filter(p => !p.custom).map(p => p.save_pct || 0));
  return (<div>
    <div className="rowflex" style={{ justifyContent: "center", margin: "4px 0 2px" }}>
      <div className="billtoggle">
        <button className={period === "monthly" ? "on" : ""} onClick={() => setPeriod("monthly")}>Monthly</button>
        <button className={period === "annual" ? "on" : ""} onClick={() => setPeriod("annual")}>Yearly<span className="saveTag">Save up to {maxSave}%</span></button>
      </div>
    </div>
    {period === "annual" && <div className="salebar"><span className="tag">SALE</span><span>Yearly billing is on sale — up to {maxSave}% off the regular monthly price, locked in when you subscribe.</span></div>}
    <div className="planGrid">{plans.map((p: any) => <div className={"planCard" + (p.key === "pro" ? " pop" : "")} key={p.key} style={currentKey === p.key ? { outline: "2px solid #22c55e", outlineOffset: 2 } : {}}>
      {p.key === "pro" && <span className="popTag">MOST POPULAR</span>}
      <div className="pcHead"><span className="pcName">{p.name}</span>{p.users ? <span className="pcUsers">{p.users} office users included</span> : <span className="pcUsers">Custom terms</span>}</div>
      {p.custom ? <div className="pcPriceRow"><span className="pcPrice">Custom</span></div> : period === "annual"
        ? <div className="pcPriceRow"><span className="pcPrice">{px(p.annual_price)}</span><span className="pcPer">/mo</span></div>
        : <div className="pcPriceRow"><span className="pcPrice">{px(p.list_price)}</span><span className="pcPer">/mo</span></div>}
      <div className="pcBill">{p.custom ? "Scoped to your operation" : period === "annual" ? <><s className="pcWas">{px(p.list_price)}</s> Billed annually · {px(p.annual_price * 12)}/yr <span className="savePill">SAVE {p.save_pct}%</span></> : `Billed monthly · or ${px(p.annual_price)}/mo yearly`}</div>
      <p className="pcBlurb">{p.blurb}</p>
      <ul className="pcFeat">{(p.highlights || []).map((h: string) => <li key={h}><span className="pcTick">✓</span>{h}</li>)}</ul>
      {!p.custom && <div className="pcMeter">Up to <b>{num(p.active_requests)}</b> active requests · overage never blocks intake</div>}
      <button className={"btn pcBtn" + (p.key === "pro" ? " popBtn" : "")} disabled={currentKey === p.key} onClick={() => onAction && onAction(p.key, period)}>{currentKey === p.key ? "Current plan" : p.custom ? "Talk to us" : currentKey ? `Switch to ${p.name}` : "Start free"}</button>
    </div>)}</div>
  </div>);
}

const px = (n: number) => "$" + Number(n).toFixed(2);
function Billing() {
  const [b, setB] = useState<any>(null);
  useEffect(() => { api("/api/billing").then(setB).catch(() => {}); }, []);
  if (!b) return <p className="muted">Loading billing…</p>;
  return (<div><h2 className="pt">Billing</h2><p className="sub">Your Workpile subscription — plan, trial, and live usage against your caps.</p>
    <div className="kpis">
      <div className="kpi"><div className="lab">Plan</div><div className="val">{b.plan.name}</div><div className="hint">{b.plan.custom ? "Custom pricing" : <><s className="muted">{px(b.plan.list_price)}</s> <b>{px(b.plan.annual_price)}/mo</b> billed annually</>}</div></div>
      <div className="kpi"><div className="lab">Office users</div><div className="val">{b.usage.users_used ?? b.usage.seats_used}{(b.usage.users_limit ?? b.usage.seats_limit) ? ` / ${b.usage.users_limit ?? b.usage.seats_limit}` : ""}</div><div className="hint">{(b.usage.users_limit ?? b.usage.seats_limit) ? "logins included in this plan — roster crew never count" : "unlimited"}</div></div>
      <div className="kpi"><div className="lab">Status</div><div className="val" style={{ fontSize: 20 }}>{b.subscription.status}</div><div className="hint">{b.trial_days_left !== null ? `${b.trial_days_left} trial days left` : "—"}</div></div>
      <div className="kpi"><div className="lab">Active requests</div><div className="val">{num(b.usage.active_requests || 0)}</div><div className="hint">of {num(b.usage.active_allowance || 0)} included ({b.usage.active_pct || 0}%) — overage never blocks intake</div></div>
      <div className="kpi"><div className="lab">AI actions</div><div className="val">{num(b.usage.ai_actions_this_month)}</div><div className="hint">of {num(b.usage.ai_limit)}</div></div>
    </div>
    {b.usage.leads_pct >= 80 && <div className="err">You're at {b.usage.leads_pct}% of your monthly lead cap — ingestion pauses at 100%, approvals never do.</div>}
    <div className="card"><h3>Plans — per workspace; yearly is on sale</h3><PlanCards currentKey={b.plan.key} onAction={async (k: string, period: string) => { const r = await api("/api/billing/checkout", { method: "POST", body: { plan: k, period } }); if (r.url) location.href = r.url; else alert(r.message || "Recorded — checkout opens when Stripe is configured."); }} /></div>
  </div>);
}

const stPill = (s: string) => { const map: any = { trialing: ["Trialing", "#92400e", "#fef3c7"], active: ["● Active", "#166534", "#dcfce7"], past_due: ["Past due", "#991b1b", "#fee2e2"], canceled: ["Canceled", "#475569", "#e2e8f0"], none: ["No subscription", "#475569", "#e2e8f0"] }; const [label, fg, bg] = map[s] || [s, "#334155", "#e2e8f0"]; return <span style={{ background: bg, color: fg, borderRadius: 999, padding: "2px 9px", fontSize: 11.5, fontWeight: 700, whiteSpace: "nowrap" }}>{label}</span>; };

function Admin() {
  const [tab, setTab] = useState("customers"); const [ov, setOv] = useState<any>(null);
  useEffect(() => { api("/api/admin/overview").then(setOv).catch(() => {}); }, []);
  return (<div><h2 className="pt">Platform Console</h2><p className="sub">Master view across every customer on this deployment — plans, trials, access and data. Every action here is written to the platform audit log.</p>
    {ov && <div className="kpis" style={{ marginBottom: 14 }}>
      <div className="kpi"><div className="lab">Workspaces</div><div className="val">{ov.workspaces}</div><div className="hint">{ov.signups_30d} new in 30 days</div></div>
      <div className="kpi"><div className="lab">Paying</div><div className="val">{ov.paying}</div><div className="hint">{ov.past_due} past due</div></div>
      <div className="kpi"><div className="lab">On trial</div><div className="val">{ov.trialing}</div><div className="hint">{ov.trials_expiring_7d} expiring within 7 days</div></div>
      <div className="kpi"><div className="lab">Est. MRR</div><div className="val">${Number(ov.mrr_estimate).toLocaleString()}</div><div className="hint">active plans, annual ÷ 12</div></div>
      <div className="kpi"><div className="lab">Users</div><div className="val">{ov.users}</div><div className="hint">{ov.disabled_users} disabled · {ov.suspended} suspended ws</div></div>
    </div>}
    <div className="rowflex" style={{ marginBottom: 12 }}>{[["customers", "Customers"], ["users", "Users"], ["subs", "Subscriptions"], ["activity", "Activity"], ["system", "System"]].map(([k, l]) => <button key={k} className={"chip" + (tab === k ? " on" : "")} onClick={() => setTab(k)}>{l}</button>)}</div>
    {tab === "customers" && <AdminCustomers />}
    {tab === "users" && <AdminUsers />}
    {tab === "subs" && <AdminSubs />}
    {tab === "activity" && <AdminActivity />}
    {tab === "system" && <AdminSystem />}
  </div>);
}

function AdminCustomers() {
  const [rows, setRows] = useState<any[]>([]); const [q, setQ] = useState(""); const [f, setF] = useState("all"); const [sel, setSel] = useState("");
  const load = () => { api("/api/admin/customers" + (q ? "?q=" + encodeURIComponent(q) : "")).then(setRows).catch(() => {}); };
  useEffect(() => { load(); }, [q]);
  const shown = rows.filter(r => f === "all" ? true : f === "suspended" ? r.suspended : r.sub_status === f);
  return (<div>
    <div className="rowflex" style={{ marginBottom: 10 }}><input type="search" placeholder="Search workspace, owner name or email…" value={q} onChange={e => setQ(e.target.value)} style={{ maxWidth: 340 }} />
      {[["all", "All"], ["trialing", "Trialing"], ["active", "Paying"], ["past_due", "Past due"], ["suspended", "Suspended"]].map(([k, l]) => <button key={k} className={"chip" + (f === k ? " on" : "")} onClick={() => setF(k)}>{l}</button>)}</div>
    <div className="card" style={{ padding: 6, overflowX: "auto" }}><table><thead><tr><th>Workspace</th><th>Plan</th><th>Status</th><th>Trial / period ends</th><th>Users</th><th>Leads</th><th>Signed</th><th>Last activity</th><th>Joined</th></tr></thead><tbody>
      {shown.map(w => <tr key={w.id} onClick={() => setSel(w.id)} style={{ cursor: "pointer", opacity: w.suspended ? 0.62 : 1 }}><td><b>{w.name}</b>{w.suspended && <span style={{ color: "#991b1b", fontWeight: 700 }}> · SUSPENDED</span>}<br /><span className="muted">{w.owner ? `${w.owner.name} · ${w.owner.email}` : "no owner"}</span></td><td style={{ textTransform: "capitalize" }}>{w.plan}</td><td>{stPill(w.sub_status)}</td><td>{w.current_period_end ? new Date(w.current_period_end).toLocaleDateString() : "—"}</td><td>{num(w.users)}</td><td>{num(w.leads)}</td><td>{money(w.signed_value)}</td><td>{w.last_activity ? new Date(w.last_activity).toLocaleDateString() : "—"}</td><td>{new Date(w.created_at).toLocaleDateString()}</td></tr>)}
      {shown.length === 0 && <tr><td colSpan={9} className="muted" style={{ padding: 16 }}>No customers match.</td></tr>}
    </tbody></table></div>
    {sel && <AdminCustomerDrawer id={sel} close={() => setSel("")} changed={load} />}
  </div>);
}

function AdminCustomerDrawer({ id, close, changed }: any) {
  const [d, setD] = useState<any>(null); const [plan, setPlan] = useState("pro"); const [delName, setDelName] = useState(""); const [busy, setBusy] = useState("");
  const load = () => { api("/api/admin/customers/" + id).then((r: any) => { setD(r); setPlan(r.plan); }).catch(() => {}); };
  useEffect(() => { load(); }, [id]);
  if (!d) return <div className="adminDrawer"><p className="muted">Loading…</p></div>;
  const act = async (label: string, fn: () => Promise<any>) => { setBusy(label); try { await fn(); toast(label + " ✓"); load(); changed && changed(); } catch (e: any) { toast(e.message || "Failed"); } setBusy(""); };
  return (<div className="adminDrawer"><div className="rowflex" style={{ justifyContent: "space-between" }}><h3 style={{ margin: 0 }}>{d.name}</h3><button className="btn ghost small" onClick={close}>✕</button></div>
    <p className="muted" style={{ margin: "4px 0 10px" }}>{d.owner ? `${d.owner.name} · ${d.owner.email}` : "no owner"} · joined {new Date(d.created_at).toLocaleDateString()} · {d.users.length} users · {num(d.leads)} leads · {num(d.jobs)} jobs · {money(d.signed_value)} signed</p>
    <div className="rowflex">{stPill(d.sub_status)}{d.suspended && <span style={{ background: "#fee2e2", color: "#991b1b", borderRadius: 999, padding: "2px 9px", fontSize: 11.5, fontWeight: 700 }}>SUSPENDED</span>}<span className="muted">via {d.source || "—"}{d.current_period_end ? ` · period ends ${new Date(d.current_period_end).toLocaleDateString()}` : ""}</span></div>
    <h4 className="pcH">Plan & trial</h4>
    <div className="rowflex"><select value={plan} onChange={e => setPlan(e.target.value)} style={{ width: 150 }}>{["starter", "pro", "business", "enterprise"].map(p => <option key={p} value={p}>{p[0].toUpperCase() + p.slice(1)}</option>)}</select>
      <button className="btn small" disabled={busy !== ""} onClick={() => act("Plan set to " + plan, () => api(`/api/admin/customers/${id}/plan`, { method: "POST", body: { plan } }))}>Set plan</button>
      <button className="btn ghost small" disabled={busy !== ""} onClick={() => act("Trial extended 7 days", () => api(`/api/admin/customers/${id}/trial`, { method: "POST", body: { days: 7 } }))}>Trial +7d</button>
      <button className="btn ghost small" disabled={busy !== ""} onClick={() => act("Trial extended 30 days", () => api(`/api/admin/customers/${id}/trial`, { method: "POST", body: { days: 30 } }))}>Trial +30d</button></div>
    <p className="muted">Setting a plan without a Stripe subscription comps the workspace (recorded as a manual plan). Stripe ids: {d.stripe_customer_id || "—"} / {d.stripe_subscription_id || "—"}</p>
    <h4 className="pcH">Users ({d.users.length})</h4>
    <table><thead><tr><th>User</th><th>Role</th><th></th></tr></thead><tbody>{d.users.map((u: any) => <tr key={u.id} style={{ opacity: u.disabled ? 0.55 : 1 }}><td><b>{u.name}</b>{!!u.is_platform_admin && <span className="tinyBadge" style={{ marginLeft: 6 }}>Platform admin</span>}<br /><span className="muted">{u.email}</span></td>
      <td><select style={{ width: 126 }} value={u.role} onChange={e => act("Role updated", () => api(`/api/admin/users/${u.id}/role`, { method: "POST", body: { role: e.target.value, workspace_id: id } }))}>{["OWNER", "APPROVER", "OPS_ADMIN", "LEAD_OWNER", "PM"].map(r => <option key={r} value={r}>{r}</option>)}</select></td>
      <td><div className="rowflex"><button className="btn ghost small" onClick={async () => { await api("/api/admin/impersonate", { method: "POST", body: { user_id: u.id } }); location.reload(); }}>Impersonate</button>
      <button className="btn ghost small" onClick={() => act(u.disabled ? "User enabled" : "User disabled", () => api(`/api/admin/users/${u.id}/disable`, { method: "POST", body: { disabled: !u.disabled } }))}>{u.disabled ? "Enable" : "Disable"}</button></div></td></tr>)}</tbody></table>
    <h4 className="pcH">Access</h4>
    <div className="rowflex">{d.suspended
      ? <button className="btn" disabled={busy !== ""} onClick={() => act("Workspace reactivated", () => api(`/api/admin/customers/${id}/suspend`, { method: "POST", body: { suspended: false } }))}>▶ Reactivate workspace</button>
      : <button className="btn ghost" disabled={busy !== ""} onClick={() => { if (confirm(`Suspend ${d.name}? Its team is locked out until you reactivate. Data is kept.`)) act("Workspace suspended", () => api(`/api/admin/customers/${id}/suspend`, { method: "POST", body: { suspended: true } })); }}>Suspend workspace</button>}</div>
    <h4 className="pcH" style={{ color: "#991b1b" }}>Danger zone</h4>
    <p className="muted">Delete this workspace and ALL its data (leads, proposals, jobs, files metadata, users who belong only here). This cannot be undone. Type the workspace name to confirm.</p>
    <div className="rowflex"><input placeholder={d.name} value={delName} onChange={e => setDelName(e.target.value)} style={{ maxWidth: 220 }} />
      <button className="btn" style={{ background: "#991b1b" }} disabled={delName !== d.name || busy !== ""} onClick={() => act("Workspace deleted", async () => { await api(`/api/admin/customers/${id}`, { method: "DELETE" }); close(); })}>Delete workspace</button></div>
    {d.admin_actions?.length > 0 && <><h4 className="pcH">Operator actions</h4>{d.admin_actions.map((x: any, i: number) => <p key={i} className="muted" style={{ margin: "3px 0" }}>{new Date(x.created_at).toLocaleString()} · {x.admin_email} · {x.action}</p>)}</>}
    {d.activity?.length > 0 && <><h4 className="pcH">Recent workspace activity</h4>{d.activity.map((x: any, i: number) => <p key={i} className="muted" style={{ margin: "3px 0" }}>{new Date(x.created_at).toLocaleString()} · {x.action} · {x.entity}</p>)}</>}
  </div>);
}

function AdminUsers() {
  const [rows, setRows] = useState<any[]>([]); const [q, setQ] = useState("");
  const load = () => { api("/api/admin/users" + (q ? "?q=" + encodeURIComponent(q) : "")).then(setRows).catch(() => {}); };
  useEffect(() => { load(); }, [q]);
  const act = async (label: string, fn: () => Promise<any>) => { try { await fn(); toast(label + " ✓"); load(); } catch (e: any) { toast(e.message || "Failed"); } };
  return (<div>
    <input type="search" placeholder="Search name or email…" value={q} onChange={e => setQ(e.target.value)} style={{ maxWidth: 340, marginBottom: 10 }} />
    <div className="card" style={{ padding: 6, overflowX: "auto" }}><table><thead><tr><th>User</th><th>Current workspace</th><th>Role</th><th>Access</th><th></th></tr></thead><tbody>
      {rows.map(u => <tr key={u.id} style={{ opacity: u.disabled ? 0.55 : 1 }}><td><b>{u.name}</b>{u.is_platform_admin && <span className="tinyBadge" style={{ marginLeft: 6 }}>Platform admin</span>}<br /><span className="muted">{u.email} · member of {u.workspaces}</span></td><td>{u.workspace_name || "—"}</td><td>{u.role}</td>
        <td>{u.disabled ? <span style={{ color: "#991b1b", fontWeight: 700 }}>Disabled</span> : "Active"}{u.is_platform_admin && <span className="muted"> · platform admin</span>}</td>
        <td><div className="rowflex"><button className="btn ghost small" onClick={async () => { await api("/api/admin/impersonate", { method: "POST", body: { user_id: u.id } }); location.reload(); }}>Impersonate</button>
          <button className="btn ghost small" onClick={() => act(u.disabled ? "Enabled" : "Disabled", () => api(`/api/admin/users/${u.id}/disable`, { method: "POST", body: { disabled: !u.disabled } }))}>{u.disabled ? "Enable" : "Disable"}</button>
          <button className="btn ghost small" onClick={() => { if (confirm((u.is_platform_admin ? "Revoke platform admin from " : "Grant platform admin to ") + u.email + "?")) act("Admin access updated", () => api(`/api/admin/users/${u.id}/platform-admin`, { method: "POST", body: { on: !u.is_platform_admin } })); }}>{u.is_platform_admin ? "Revoke admin" : "Make admin"}</button>
          <button className="btn ghost small" onClick={() => { if (confirm(`Delete the account ${u.email}? Their authored work stays; their access ends.`)) act("User deleted", () => api(`/api/admin/users/${u.id}`, { method: "DELETE" })); }}>Delete</button></div></td></tr>)}
      {rows.length === 0 && <tr><td colSpan={5} className="muted" style={{ padding: 16 }}>No users match.</td></tr>}
    </tbody></table></div></div>);
}

function AdminSubs() {
  const [rows, setRows] = useState<any[]>([]);
  useEffect(() => { api("/api/admin/subscriptions").then(setRows).catch(() => {}); }, []);
  return (<div className="card" style={{ padding: 6, overflowX: "auto" }}><table><thead><tr><th>Workspace</th><th>Plan</th><th>Status</th><th>Source</th><th>Started</th><th>Period ends</th><th>Monthly value</th><th>Stripe sub</th></tr></thead><tbody>
    {rows.map(s => <tr key={s.id}><td><b>{s.workspace_name}</b></td><td style={{ textTransform: "capitalize" }}>{s.plan}</td><td>{stPill(s.status)}</td><td>{s.source || (s.stripe_subscription_id ? "stripe" : "—")}</td><td>{new Date(s.created_at).toLocaleDateString()}</td><td>{s.current_period_end ? new Date(s.current_period_end).toLocaleDateString() : "—"}</td><td>{s.monthly_value ? money(s.monthly_value) : "—"}</td><td className="muted">{s.stripe_subscription_id || "—"}</td></tr>)}
    {rows.length === 0 && <tr><td colSpan={8} className="muted" style={{ padding: 16 }}>No subscriptions yet.</td></tr>}
  </tbody></table></div>);
}

function AdminActivity() {
  const [rows, setRows] = useState<any[]>([]);
  useEffect(() => { api("/api/admin/audit").then(setRows).catch(() => {}); }, []);
  return (<div className="card"><h3 style={{ marginTop: 0 }}>Platform audit log</h3>
    {rows.map(x => <p key={x.id} style={{ margin: "6px 0", borderBottom: "1px solid #eef1ee", paddingBottom: 6 }}><b>{x.action}</b> <span className="muted">· {x.admin_email} · {new Date(x.created_at).toLocaleString()}{x.workspace_id ? ` · ws ${String(x.workspace_id).slice(0, 10)}…` : ""}</span><br /><span className="muted">{String(x.detail || "").slice(0, 160)}</span></p>)}
    {rows.length === 0 && <p className="muted">No operator actions recorded yet — plan changes, suspensions, deletions and access changes land here.</p>}</div>);
}

function AdminSystem() {
  const [ws, setWs] = useState<any[]>([]); const [syn, setSyn] = useState<any>(null); const [dlq, setDlq] = useState<any[]>([]);
  useEffect(() => { api("/api/admin/workspaces").then(setWs).catch(() => {}); api("/api/admin/dlq").then(setDlq).catch(() => {}); }, []);
  return (<div><ActivationCard />
    <div className="card" style={{ padding: 6 }}><table><thead><tr><th>Workspace</th><th>Leads</th><th>Users</th><th>Pending approvals</th><th>Dead letters</th></tr></thead><tbody>{ws.map((w: any) => <tr key={w.id}><td>{w.name}</td><td>{num(w.leads)}</td><td>{num(w.users)}</td><td>{num(w.pending_approvals)}</td><td>{num(w.dead_letters)}</td></tr>)}</tbody></table></div>
    <div className="card"><h3>Dead-letter queue ({dlq.length})</h3>{dlq.map((d: any) => <p key={d.id} className="muted">{d.outcome} · lead {String(d.lead_id).slice(0, 14)}… · {d.last_error || ""}</p>)}{dlq.length === 0 && <p className="muted">Empty — every delivery either landed or is still retrying.</p>}
      <button className="btn" onClick={async () => setSyn(await api("/api/admin/synthetics"))}>Run SLO synthetics</button>
      {syn && <pre className="mono" style={{ marginTop: 10 }}>{JSON.stringify(syn, null, 1).slice(0, 900)}</pre>}</div>
  </div>);
}

// v119: shared typeahead — as you type, existing records surface so forms
// link to what exists instead of duplicating it. Remote mode fetches
// /api/suggest (kind or kinds); local mode filters an items array in memory
// (search boxes over already-loaded rows).
function Typeahead({ value, onChange, onPick, kind, kinds, items, placeholder, style, className }: any) {
  const [open, setOpen] = useState(false); const [list, setList] = useState<any[]>([]); const [hi, setHi] = useState(0); const tRef = useRef<any>(null);
  const load = (q: string) => {
    if (items) { const t = q.trim().toLowerCase(); setList((t ? items.filter((i: any) => (i.label + " " + (i.sub || "")).toLowerCase().includes(t)) : items).slice(0, 8)); setHi(0); return; }
    const ks = kinds || (kind ? [kind] : []); if (!ks.length) return;
    clearTimeout(tRef.current);
    tRef.current = setTimeout(() => { Promise.all(ks.map((k: string) => api(`/api/suggest?kind=${k}&q=${encodeURIComponent(q)}`).catch(() => ({ items: [] })))).then((rs: any[]) => { const seen = new Set<string>(); const merged: any[] = []; for (const r of rs) for (const it of (r.items || [])) { const key = String(it.label).toLowerCase(); if (!seen.has(key)) { seen.add(key); merged.push(it); } } setList(merged.slice(0, 8)); setHi(0); }).catch(() => setList([])); }, 160);
  };
  const pick = (it: any) => { if (!it) return; setOpen(false); if (onPick) onPick(it); else onChange(it.label); };
  return <div className="taWrap" style={style}>
    <input className={className} placeholder={placeholder} value={value} autoComplete="off"
      onChange={e => { onChange(e.target.value); setOpen(true); load(e.target.value); }}
      onFocus={() => { setOpen(true); load(value || ""); }}
      onBlur={() => setTimeout(() => setOpen(false), 150)}
      onKeyDown={e => { if (e.key === "ArrowDown") { e.preventDefault(); setHi(h => Math.min(list.length - 1, h + 1)); } else if (e.key === "ArrowUp") { e.preventDefault(); setHi(h => Math.max(0, h - 1)); } else if (e.key === "Enter" && open && list[hi]) { e.preventDefault(); pick(list[hi]); } else if (e.key === "Escape") setOpen(false); }} />
    {open && list.length > 0 && <div className="taMenu">{list.map((it: any, i: number) => <div key={i} className={`taItem ${i === hi ? "on" : ""}`} onMouseEnter={() => setHi(i)} onMouseDown={e => { e.preventDefault(); pick(it); }}><b>{it.label}</b>{it.sub ? <span>{it.sub}</span> : null}</div>)}</div>}
  </div>;
}

function CreateLead({ users, done }: any) {
  const [f, setF] = useState<any>({ contact: { name: "", phone: "", email: "" }, service_requested: "", est_value: "", message: "", location: "" }); const [msg, setMsg] = useState("");
  return (<div className="modalWrap"><div className="modal" style={{ maxWidth: 560 }}><h3 style={{ marginTop: 0 }}>New lead</h3>{msg && <div className="err">{msg}</div>}
    <div className="formgrid">
      <div><label className="f">Contact name *</label><Typeahead kind="customers" value={f.contact.name} onChange={v => setF({ ...f, contact_id: undefined, contact: { ...f.contact, name: v } })} onPick={it => setF({ ...f, contact_id: it.id, contact: { name: it.label, phone: it.phone || f.contact.phone, email: it.email || f.contact.email } })} /></div>
      <div><label className="f">Phone *</label><input value={f.contact.phone} onChange={e => setF({ ...f, contact: { ...f.contact, phone: e.target.value } })} /></div>
      <div><label className="f">Email</label><input value={f.contact.email} onChange={e => setF({ ...f, contact: { ...f.contact, email: e.target.value } })} /></div>
      <div><label className="f">Service requested</label><Typeahead kind="services" value={f.service_requested} onChange={v => setF({ ...f, service_requested: v })} /></div>
      <div><label className="f">Estimated value ($)</label><input type="number" value={f.est_value} onChange={e => setF({ ...f, est_value: e.target.value })} /></div>
      <div><label className="f">Location</label><Typeahead kind="locations" value={f.location} onChange={v => setF({ ...f, location: v })} /></div>
      <div className="full"><label className="f">What happened / notes</label><textarea rows={3} value={f.message} onChange={e => setF({ ...f, message: e.target.value })} /></div>
    </div>
    <div className="rowflex" style={{ marginTop: 14 }}><button className="btn" onClick={async () => { try { const r = await api("/api/leads", { method: "POST", body: { ...f, est_value: Number(f.est_value) || 0, source: "manual" } }); done(r.lead?.id); } catch (e: any) { setMsg(e.message); } }}>Create lead</button><button className="btn ghost" onClick={() => done(null)}>Cancel</button></div>
  </div></div>);
}

function WeeklyReportCard() {
  const mondayOf = (d: Date) => { const x = new Date(d); const day = (x.getDay() + 6) % 7; x.setDate(x.getDate() - day); x.setHours(0, 0, 0, 0); return x.toISOString().slice(0, 10); };
  const [week, setWeek] = useState(mondayOf(new Date())); const [r, setR] = useState<any>(null); const [copied, setCopied] = useState(false);
  useEffect(() => { api("/api/status-report?week=" + week).then(setR).catch(() => {}); }, [week]);
  const shift = (n: number) => { const d = new Date(week + "T12:00:00"); d.setDate(d.getDate() + n * 7); setWeek(mondayOf(d)); };
  return (<div className="card" style={{ borderLeft: "4px solid #166534" }}><div className="rowflex" style={{ justifyContent: "space-between" }}><h3 style={{ margin: 0 }}>Weekly Status Report — the owner's one-pager</h3>
    <span className="rowflex"><button className="btn ghost small" onClick={() => shift(-1)}>← Prev</button><b>Week of {week}</b><button className="btn ghost small" onClick={() => shift(1)}>Next →</button>
    <a className="btn ghost small" style={{ textDecoration: "none" }} href={`/print/status-report?week=${week}`} target="_blank" rel="noreferrer">Print / PDF</a>
    <button className="btn small" onClick={async () => { if (r?.text) { await navigator.clipboard.writeText(r.text).catch(() => {}); setCopied(true); setTimeout(() => setCopied(false), 2000); } }}>{copied ? "Copied ✓" : "Copy summary"}</button></span></div>
    {!r && <p className="muted">Building your week…</p>}
    {r && <div className="kpis" style={{ marginTop: 12, gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))" }}>
      <div className="kpi"><div className="lab">New leads</div><div className="val">{r.new_leads}</div><div className="hint">Backlog open: {r.backlog.open} ({money(r.backlog.pipeline_value)})</div></div>
      <div className="kpi"><div className="lab">Won</div><div className="val">{r.won.count}</div><div className="hint">{money(r.won.value)} · Lost {r.lost.count} · No response {r.no_response}</div></div>
      <div className="kpi"><div className="lab">Proposals</div><div className="val">{r.proposals.count}</div><div className="hint">{money(r.proposals.value)} created this week</div></div>
      <div className="kpi"><div className="lab">Approvals</div><div className="val">{r.approvals.rate ?? "—"}{r.approvals.rate !== null && r.approvals.rate !== undefined ? "%" : ""}</div><div className="hint">{r.approvals.decided} decided · {r.approvals.pending} waiting</div></div>
      <div className="kpi"><div className="lab">Field reports</div><div className="val">{r.field_reports.pct ?? "—"}{r.field_reports.pct !== null && r.field_reports.pct !== undefined ? "%" : ""}</div><div className="hint">{r.field_reports.filed}/{r.field_reports.expected} filed</div></div>
      <div className="kpi"><div className="lab">Timesheets</div><div className="val">{r.timesheets.pct ?? "—"}{r.timesheets.pct !== null && r.timesheets.pct !== undefined ? "%" : ""}</div><div className="hint">{r.timesheets.submitted}/{r.timesheets.expected} submitted</div></div>
      <div className="kpi"><div className="lab">Labor</div><div className="val">{r.labor.hours}h</div><div className="hint">{money(r.labor.cost)} across {r.labor.jobs} jobs</div></div>
      <div className="kpi"><div className="lab">Inbox</div><div className="val">{r.inbox.cleared}</div><div className="hint">cleared · {r.inbox.open_now} still open</div></div>
    </div>}
    {r && r.top_jobs?.length > 0 && <p className="muted" style={{ marginBottom: 0 }}>Top jobs by labor: {r.top_jobs.map((j: any) => `${j.service_requested} (${j.customer || "—"}) — ${j.h}h / ${money(j.a)}`).join(" · ")}</p>}
  </div>);
}

function InvoicesCard() {
  const [invs, setInvs] = useState<any[]>([]); const [msg, setMsg] = useState("");
  const load = () => { api("/api/invoices").then(setInvs).catch(() => {}); };
  useEffect(load, []);
  const open = invs.filter(i => ["sent", "partially_paid"].includes(i.status));
  return (<div className="card" style={{ marginBottom: 14 }}><h3 style={{ marginTop: 0 }}>Invoices & receivables</h3>
    <p className="sub" style={{ marginTop: 0 }}>{money(open.reduce((a, i) => a + (i.balance || 0), 0))} outstanding across {open.length} open invoice{open.length === 1 ? "" : "s"}{open.some(i => i.overdue) ? ` · ${money(open.filter(i => i.overdue).reduce((a, i) => a + i.balance, 0))} overdue` : ""}. Every number on Home drills into its records — click a figure there, or work the invoices here.</p>
    {invs.slice(0, 12).map(i => <div key={i.id} className="rowflex" style={{ padding: "5px 0", borderTop: "1px solid #eef2f7", flexWrap: "wrap" }}><span style={{ flex: 1 }}><b>{i.number}</b> · {i.service_requested || "Job"} · {money(i.total)} · {i.status}{i.overdue ? " · overdue" : ""}{i.job_id ? <> · <a href="#" onClick={e => { e.preventDefault(); (window as any).wpOpenJob?.(i.job_id); }}>open job →</a></> : ""}{i.deposit_credit > 0 ? <span> · deposit applied {money(i.deposit_credit)}{i.deposits_taken_total ? ` of ${money(i.deposits_taken_total)} collected` : ""} · remaining {money(i.balance)}</span> : ""}</span><InvoiceActions inv={i} onDone={load} />
      {i.balance > 0 && i.status !== "void" && <span className="rowflex"><input id={"pay-" + i.id} type="number" placeholder="Amount" style={{ width: 100 }} /><button className="btn ghost small" onClick={async () => { const v = Number((document.getElementById("pay-" + i.id) as HTMLInputElement).value); if (!(v > 0)) return; try { await api(`/api/invoices/${i.id}/payments`, { method: "POST", body: { amount: v } }); toast(`Payment of ${money(v)} recorded ✓`); load(); } catch (e: any) { setMsg(e.message); } }}>Record payment</button></span>}
    </div>)}
    {invs.length === 0 && <p className="muted">No invoices yet — create one from a job that's ready to bill.</p>}
    {msg && <div className="err">{msg}</div>}
    <button className="btn ghost small" style={{ marginTop: 8 }} onClick={async () => { const r = await api("/api/invoices/backfill", { method: "POST", body: {} }); setMsg(`Backfill created ${r.made} invoice records from previously flagged jobs.`); load(); }}>Backfill invoices for already-flagged jobs</button>
  </div>);
}

function Analytics() {
  const [period, setPeriod] = useState("month");
  const [a, setA] = useState<any>(null);
  useEffect(() => { api("/api/analytics?period=" + period).then(setA).catch(() => {}); }, [period]);
  const Delta = ({ k }: any) => k.delta_pct === null || k.delta_pct === undefined ? <span /> : <span style={{ color: k.delta_pct > 0 ? "#0E5C3A" : k.delta_pct < 0 ? "#B91C1C" : "#64748B", fontWeight: 700 }}> {k.delta_pct > 0 ? "▲" : k.delta_pct < 0 ? "▼" : "—"} {Math.abs(k.delta_pct)}%</span>;
  const maxTrend = a ? Math.max(1, ...a.trend.map((t: any) => t.leads)) : 1;
  const maxSigned = a ? Math.max(1, ...a.trend.map((t: any) => t.signed_value)) : 1;
  const tbl = (rows: any[], first: string) => <div className="card" style={{ padding: 6, overflowX: "auto" }}><table><thead><tr><th>{first}</th><th>Leads</th><th>Won</th><th>Win rate</th><th>Signed value</th></tr></thead><tbody>{rows.map((r: any) => <tr key={r.name}><td><b>{r.name}</b></td><td>{num(r.leads)}</td><td>{num(r.won)}</td><td>{r.win_rate === null ? "—" : r.win_rate + "%"}</td><td>{money(r.signed_value)}</td></tr>)}{rows.length === 0 && <tr><td colSpan={5} className="muted">No data in this period yet.</td></tr>}</tbody></table></div>;
  return (<div style={{ marginBottom: 18 }}>
    <div className="rowflex" style={{ justifyContent: "space-between" }}><h3 style={{ margin: "4px 0" }}>Analytics — KPIs, insights & the future</h3>
      <div className="tabs" style={{ border: 0, margin: 0 }}>{[["week", "This week"], ["month", "This month"], ["year", "This year"]].map(([p, lab]) => <button key={p} className={period === p ? "on" : ""} onClick={() => setPeriod(p)}>{lab}</button>)}</div></div>
    {!a && <p className="muted">Loading analytics…</p>}
    {a && <>
      <div className="kpis">
        <div className="kpi"><div className="lab">New leads</div><div className="val">{num(a.kpis.new_leads.now)}<Delta k={a.kpis.new_leads} /></div><div className="hint">vs {num(a.kpis.new_leads.prev)} in the previous {a.days} days</div></div>
        <div className="kpi"><div className="lab">Proposals signed</div><div className="val">{num(a.kpis.proposals_signed.now)}<Delta k={a.kpis.proposals_signed} /></div><div className="hint">{money(a.kpis.signed_value.now)} signed value<Delta k={a.kpis.signed_value} /></div></div>
        <div className="kpi"><div className="lab">Collected cash</div><div className="val">{money(a.kpis.collected.now)}<Delta k={a.kpis.collected} /></div><div className="hint">{money(a.kpis.invoiced.now)} invoiced in period</div></div>
        <div className="kpi"><div className="lab">Avg first touch</div><div className="val">{a.kpis.avg_touch_hours.now ? a.kpis.avg_touch_hours.now + "h" : "—"}</div><div className="hint">from lead creation to a human picking it up</div></div>
        <div className="kpi"><div className="lab">First-pass approvals</div><div className="val">{a.kpis.fpar.now ? a.kpis.fpar.now + "%" : "—"}</div><div className="hint">of decided approvals in period</div></div>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(320px,1fr))", gap: 12 }}>
        <div className="card"><h3 style={{ marginTop: 0 }}>Conversion funnel — this period's leads</h3>
          {a.funnel.map((f: any, i: number) => <div key={f.stage} className="rowflex" style={{ padding: "4px 0" }}><span style={{ width: 110, fontSize: 13 }}><b>{f.stage}</b></span><span style={{ flex: 1, background: "#EEF2EE", borderRadius: 7, height: 18, overflow: "hidden" }}><span style={{ display: "block", height: "100%", width: Math.max(2, Math.round(100 * f.n / Math.max(1, a.funnel[0].n))) + "%", background: ["#C4CFC6", "#9DB8A6", "#6FA287", "#3E8261", "#0E5C3A"][i] }} /></span><span style={{ width: 90, textAlign: "right", fontSize: 13 }}>{num(f.n)}{i > 0 && a.funnel[i - 1].n > 0 ? <span className="muted"> · {Math.round(100 * f.n / a.funnel[i - 1].n)}%</span> : ""}</span></div>)}
          <p className="tiny muted">Each bar is the same cohort of leads, so the % is the true step conversion — where the funnel leaks is where the money is.</p></div>
        <div className="card"><h3 style={{ marginTop: 0 }}>Trend — new leads (bars) & signed value</h3>
          <div style={{ display: "flex", alignItems: "flex-end", gap: 4, height: 120 }}>{a.trend.map((t: any, i: number) => <div key={i} style={{ flex: 1, textAlign: "center" }} title={`${t.label}: ${t.leads} leads · ${money(t.signed_value)} signed`}><div style={{ fontSize: 10, color: "#0E5C3A", fontWeight: 700 }}>{t.signed_value ? money(t.signed_value) : ""}</div><div style={{ background: "#0E5C3A", borderRadius: "5px 5px 0 0", height: Math.max(3, Math.round(100 * t.leads / maxTrend)) + "px", opacity: 0.35 + 0.65 * (t.signed_value / maxSigned) }}></div><div style={{ fontSize: 10, color: "#64748B" }}>{t.label}</div><div style={{ fontSize: 10, fontWeight: 700 }}>{t.leads}</div></div>)}</div>
          <p className="tiny muted">Bar height = leads in; darker = more signed value. Hover a bar for exact figures.</p></div>
      </div>
      {a.insights.length > 0 && <div className="card" style={{ marginTop: 12, background: "#F7FBF7", borderLeft: "4px solid #0E5C3A" }}><h3 style={{ marginTop: 0 }}>Deep insights</h3>{a.insights.map((s: string, i: number) => <p key={i} style={{ margin: "7px 0", fontSize: 14 }}>{s}</p>)}</div>}
      <div className="card" style={{ marginTop: 12 }}><h3 style={{ marginTop: 0 }}>Looking ahead — the next 30 days</h3>
        <div className="rowflex" style={{ flexWrap: "wrap", gap: 18 }}>
          <span>Weighted pipeline <b>{money(a.forecast.weighted_pipeline)}</b></span>
          <span>Proposals out awaiting decision <b>{num(a.forecast.proposals_out)} · {money(a.forecast.proposals_out_value)}</b></span>
          <span>Expected signings {a.forecast.expected_signings_value !== null ? <b>{money(a.forecast.expected_signings_value)}</b> : <b>—</b>}{a.forecast.sent_close_rate !== null && <span className="muted"> (at your {a.forecast.sent_close_rate}% sent→signed rate)</span>}</span>
          <span>Receivables due ≤30d <b>{money(a.forecast.receivables_due_30d)}</b></span>
          <span>Projected collections {a.forecast.projected_collected_30d !== null ? <b>{money(a.forecast.projected_collected_30d)}</b> : <b>—</b>}{a.forecast.collection_rate !== null && <span className="muted"> (at your {a.forecast.collection_rate}% collection rate)</span>}</span>
        </div>
        <p className="tiny muted">Projections use YOUR OWN historical rates — no industry benchmarks, no invented numbers. Where history is too thin, the figure is shown as — rather than guessed.</p></div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(320px,1fr))", gap: 12, marginTop: 12 }}>
        <div><h4 style={{ margin: "0 0 6px" }}>By service</h4>{tbl(a.by_service, "Service")}</div>
        <div><h4 style={{ margin: "0 0 6px" }}>By source</h4>{tbl(a.by_source, "Source")}</div>
        <div><h4 style={{ margin: "0 0 6px" }}>By owner</h4>{tbl(a.by_owner, "Owner")}</div>
      </div>
    </>}
  </div>);
}

function Reports() {
  const [fc, setFc] = useState<any>(null);
  useEffect(() => { api("/api/forecast").then(setFc).catch(() => {}); }, []);
  const [ds, setDs] = useState("by_owner"); const [rows, setRows] = useState<any[]>([]);
  useEffect(() => { api("/api/reports?dataset=" + ds).then(r => setRows(r.rows)).catch(() => {}); }, [ds]);
  const tot = rows.reduce((a, r) => ({ leads: a.leads + (r.leads || 0), won: a.won + (r.won || 0), lost: a.lost + (r.lost || 0), value: a.value + (r.value || 0), won_value: a.won_value + (r.won_value || 0) }), { leads: 0, won: 0, lost: 0, value: 0, won_value: 0 });
  return (<div><h2 className="pt">Reports</h2><Analytics /><InvoicesCard /><p className="sub">Tabular reports over your live data — the Salesforce Reports equivalent, without the report-builder maze. Export anything to CSV.</p>
    <ReportBuilder />
    <WeeklyReportCard />
    {fc && <><div className="kpis">
      <div className="kpi"><div className="lab">Weighted forecast</div><div className="val">{money(fc.weighted_pipeline)}</div><div className="hint">of {money(fc.raw_pipeline)} raw pipeline, probability-weighted by stage</div></div>
      <div className="kpi"><div className="lab">Win rate (30d)</div><div className="val">{fc.intel.win_rate_30d === null ? "—" : fc.intel.win_rate_30d + "%"}</div><div className="hint">{num(fc.intel.decided_30d)} decided in the last 30 days</div></div>
      <div className="kpi"><div className="lab">Best source</div><div className="val" style={{ fontSize: 20 }}>{fc.intel.best_source?.name || "—"}</div><div className="hint">{fc.intel.best_source ? money(fc.intel.best_source.won_value) + " won all-time" : "No wins yet"}</div></div>
      <div className="kpi"><div className="lab">Top loss reason</div><div className="val" style={{ fontSize: 20 }}>{fc.intel.top_lost_reason?.reason?.replaceAll("_", " ") || "—"}</div><div className="hint">{fc.intel.top_lost_reason ? num(fc.intel.top_lost_reason.count) + " losses in 30 days" : "No losses logged"}</div></div>
    </div>
    {fc.at_risk.length > 0 && <div className="card" style={{ marginBottom: 12 }}><h3 style={{ marginTop: 0 }}>Proposals going cold</h3>{fc.at_risk.map((r: any) => <p key={r.lead_id} style={{ margin: "6px 0" }}><b>{r.contact_name}</b> <span className="muted">· {r.service_requested} · {money(r.total)} · waiting {r.days_waiting} days</span></p>)}<p className="muted">Sent 4+ days ago, still unsigned. The follow-up cadence is nudging; a human call beats a third email.</p></div>}</>}
    <div className="chips">{[["by_owner", "By owner"], ["by_service", "By service"], ["by_stage", "By stage"], ["by_source", "By source"], ["lost_reasons", "Lost reasons"]].map(([k, lab]) => <button key={k} className={`chip ${ds === k ? "on" : ""}`} onClick={() => setDs(k)}>{lab}</button>)}
      <a className="btn small" style={{ textDecoration: "none" }} href={`/api/reports/export?dataset=${ds}`}>⬇ Export CSV</a></div>
    <div className="card" style={{ padding: 6 }}><table><thead><tr><th>{ds.replaceAll("_", " ")}</th><th>Leads</th><th>Won</th><th>Lost</th>{ds === "by_source" && <th>Win rate</th>}<th>Pipeline value</th><th>Won value</th></tr></thead><tbody>
      {rows.map((r, i) => <tr key={i}><td><b>{r.label}</b></td><td>{num(r.leads)}</td><td>{num(r.won || 0)}</td><td>{num(r.lost || 0)}</td>{ds === "by_source" && <td>{r.leads ? Math.round(100 * (r.won || 0) / r.leads) + "%" : "—"}</td>}<td>{money(r.value)}</td><td>{money(r.won_value || 0)}</td></tr>)}
      <tr style={{ background: "#f8fafc" }}><td><b>Total</b></td><td><b>{num(tot.leads)}</b></td><td><b>{num(tot.won)}</b></td><td><b>{num(tot.lost)}</b></td>{ds === "by_source" && <td><b>{tot.leads ? Math.round(100 * tot.won / tot.leads) + "%" : "—"}</b></td>}<td><b>{money(tot.value)}</b></td><td><b>{money(tot.won_value)}</b></td></tr>
    </tbody></table></div></div>);
}

class EB extends React.Component<any, any> { state = { err: "" }; static getDerivedStateFromError(e: any) { return { err: String(e && e.message || e) }; } componentDidCatch(e: any, info: any) { console.error("EB-CATCH:", e.message, (info.componentStack || "").slice(0, 900)); } render() { return this.state.err ? <div className="card" style={{ maxWidth: 560, margin: "40px auto", textAlign: "center", padding: 28 }}><h3 style={{ margin: "8px 0" }}>This screen hit a snag</h3><p className="muted">The rest of Workpile is fine — your other tabs still work. This view failed to render:</p><p className="err" style={{ textAlign: "left" }}>{this.state.err}</p><button className="btn" onClick={() => this.setState({ err: "" })}>Try this view again</button></div> : this.props.children; } }

function LogoMark({ size = 30 }: any) { return (<svg width={size} height={size} viewBox="0 0 64 64" aria-label="Workpile" style={{ flex: "none", display: "block" }}><rect width="64" height="64" rx="14" fill="#0e5c3a"/><rect x="12" y="41" width="40" height="9" rx="4.5" fill="#ffffff"/><rect x="17" y="29.5" width="30" height="9" rx="4.5" fill="#ffffff" opacity="0.92"/><rect x="22" y="18" width="20" height="9" rx="4.5" fill="#4ade80"/></svg>); }
function Logo({ light }: any) { return <span className="logo" style={light ? { color: "#fff" } : {}}><LogoMark size={30} /><span className="ltxt">Workpile</span></span>; }

function JobFiles({ jobId }: any) {
  const [files, setFiles] = useState<any[]>([]); const [msg, setMsg] = useState("");
  const load = () => { api(`/api/attachments?entity_type=job&entity_id=${jobId}`).then(setFiles).catch(() => {}); };
  useEffect(load, [jobId]);
  useLive(load);
  const upload = (f: File) => { const r = new FileReader(); r.onload = async () => { try { const b64 = String(r.result || "").split(",")[1] || ""; await api("/api/attachments", { method: "POST", body: { entity_type: "job", entity_id: jobId, name: f.name, mime: f.type || "application/octet-stream", data_base64: b64 } }); setMsg("Uploaded ✓"); load(); } catch (e: any) { setMsg(e.message); } }; r.readAsDataURL(f); };
  const del = async (id: string) => { await api(`/api/attachments/${id}`, { method: "DELETE" }).catch(() => {}); load(); };
  const photos = files.filter(f => String(f.mime || "").startsWith("image/"));
  const assets = files.filter(f => !String(f.mime || "").startsWith("image/"));
  return (<div>
    <h4 style={{ marginTop: 16 }}>Job photos <span className="muted" style={{ fontWeight: 400, fontSize: 12 }}>from the field — before, during, after</span></h4>
    {photos.length === 0 ? <p className="muted" style={{ margin: "4px 0" }}>No photos yet — site conditions, completed work, readings: if it matters, it's photographed and filed here.</p> :
      <div className="photoGrid">{photos.map(f => <figure key={f.id} className="photoCell"><a href={`/api/attachments/${f.id}/download?inline=1`} target="_blank" rel="noreferrer"><img src={`/api/attachments/${f.id}/download?inline=1`} alt={f.name} loading="lazy" /></a><figcaption><span className="photoName">{f.name}</span><button className="btn ghost small" style={{ padding: "0 5px" }} onClick={() => del(f.id)}>✕</button></figcaption></figure>)}</div>}
    <div className="rowflex"><label className="btn ghost small" style={{ cursor: "pointer" }}>Add photo<input type="file" accept="image/*" style={{ display: "none" }} onChange={e => { const f = e.target.files?.[0]; if (f) upload(f); e.target.value = ""; }} /></label></div>
    <h4 style={{ marginTop: 16 }}>Job assets <span className="muted" style={{ fontWeight: 400, fontSize: 12 }}>permits, manifests, equipment docs, signed paperwork</span></h4>
    {assets.map(f => <div key={f.id} className="rowflex" style={{ padding: "4px 0" }}><a href={`/api/attachments/${f.id}/download`}>{f.name}</a><span className="muted">{Math.max(1, Math.round(f.size / 1024))} KB · {dt(f.created_at)}</span><span style={{ flex: 1 }} /><button className="btn ghost small" onClick={() => del(f.id)}>Delete</button></div>)}
    {assets.length === 0 && <p className="muted" style={{ margin: "4px 0" }}>No files yet.</p>}
    <div className="rowflex"><label className="btn ghost small" style={{ cursor: "pointer" }}>Add file<input type="file" style={{ display: "none" }} onChange={e => { const f = e.target.files?.[0]; if (f) upload(f); e.target.value = ""; }} /></label>{msg && <span className="ok">{msg}</span>}</div>
  </div>);
}

function AttachmentsPanel({ entityType, entityId }: any) {
  const [files, setFiles] = useState<any[]>([]); const [msg, setMsg] = useState("");
  const load = () => { api(`/api/attachments?entity_type=${entityType}&entity_id=${entityId}`).then(setFiles).catch(() => {}); };
  useEffect(load, [entityId]);
  const upload = (f: File) => { const r = new FileReader(); r.onload = async () => { try { const b64 = String(r.result || "").split(",")[1] || ""; await api("/api/attachments", { method: "POST", body: { entity_type: entityType, entity_id: entityId, name: f.name, mime: f.type || "application/octet-stream", data_base64: b64 } }); setMsg("Uploaded ✓"); load(); } catch (e: any) { setMsg(e.message); } }; r.readAsDataURL(f); };
  return (<div className="card" style={{ marginTop: 12 }}><h3 style={{ marginTop: 0 }}>Attachments</h3>
    {files.map(f => <div key={f.id} className="rowflex" style={{ padding: "4px 0" }}><a href={`/api/attachments/${f.id}/download`}>{f.name}</a><span className="muted">{Math.max(1, Math.round(f.size / 1024))} KB · {dt(f.created_at)}</span><span style={{ flex: 1 }} /><button className="btn ghost small" onClick={async () => { await api(`/api/attachments/${f.id}`, { method: "DELETE" }); load(); }}>Delete</button></div>)}
    {files.length === 0 && <p className="muted" style={{ margin: "4px 0" }}>No files yet — permits, manifests, photos from the field live here (object storage, not email threads).</p>}
    <div className="rowflex"><label className="btn ghost small" style={{ cursor: "pointer" }}>+ Upload file<input type="file" style={{ display: "none" }} onChange={e => { const f = e.target.files?.[0]; if (f) upload(f); e.target.value = ""; }} /></label>{msg && <span className="ok">{msg}</span>}</div></div>);
}

function ProposalsView({ openLead }: any) {
  const [rows, setRows] = useState<any[]>([]); const [tab, setTab] = useState("list");
  const [aging, setAging] = useState<any>(null);
  const loadAging = () => { api("/api/proposals").then(setRows).catch(() => {}); api("/api/proposals/aging").then(setAging).catch(() => {}); };
  useEffect(loadAging, []);
  const counts = (st: string) => rows.filter(r => r.status === st).length;
  const outValue = rows.filter(r => r.status === "sent").reduce((a, r) => a + (r.total || 0), 0);
  const signedValue = rows.filter(r => r.status === "signed").reduce((a, r) => a + (r.total || 0), 0);
  if (tab === "approvals") return (<div><h2 className="pt">Proposals</h2><div className="tabs"><button onClick={() => setTab("list")}>All proposals</button><button className="on">Approvals</button></div><Approvals openLead={openLead} embedded /></div>);
  return (<div><h2 className="pt">Proposals</h2><p className="sub">Priced from the book, gated by policy, tracked to signature.</p>
    <div className="tabs"><button className="on">All proposals</button><button onClick={() => setTab("approvals")}>Approvals</button></div>
    <div className="ds-kpis" style={{ margin: "12px 0" }}><div className="ds-kpi"><b>{rows.length}</b><span>Total proposals</span></div><div className="ds-kpi"><b>{counts("draft")}</b><span>Drafts</span></div><div className="ds-kpi"><b>{money(outValue)}</b><span>Out for signature · {counts("sent")}</span></div><div className="ds-kpi"><b>{money(signedValue)}</b><span>Signed · {counts("signed")}</span></div></div>
    {aging && (aging.d31_60.count + aging.d61_90.count + aging.over_90.count + aging.expired.count) > 0 && <div className="card" style={{ padding: "10px 14px", marginBottom: 10 }}><div className="rowflex"><b>Sent-quote aging</b><span className="chip">≤30d · {aging.current.count} · {money(aging.current.total)}</span><span className="chip">31–60d · {aging.d31_60.count} · {money(aging.d31_60.total)}</span><span className="chip">61–90d · {aging.d61_90.count} · {money(aging.d61_90.total)}</span><span className="chip" style={aging.over_90.count ? { background: "#FEF3C7" } : undefined}>90d+ · {aging.over_90.count} · {money(aging.over_90.total)}</span>{aging.expired.count > 0 && <span className="chip">Expired · {aging.expired.count}</span>}{aging.over_90.count > 0 && <button className="btn ghost small" onClick={async () => { if (!window.confirm(`Expire ${aging.over_90.count} proposal(s) sent over 90 days ago? Follow-ups stop; they can be revived.`)) return; await api("/api/proposals/bulk-expire", { method: "POST", body: { ids: aging.over_90.ids } }); loadAging(); }}>Expire the 90d+ set</button>}</div></div>}
    {rows.map(r => <div key={r.id} className="card" style={{ padding: "10px 14px", marginBottom: 7, display: "flex", gap: 10, alignItems: "center" }}><div style={{ flex: 1 }}><b>{r.contact_name || "Customer"}</b> — {r.service_requested || ""} <span className="muted">· v{r.version} · {dt(r.created_at)}{r.sent_at ? " · sent " + dt(r.sent_at) : ""}{r.signed_at ? " · signed " + dt(r.signed_at) : ""}{r.status === "sent" && r.expires_at ? " · valid until " + dt(r.expires_at) : ""}</span></div><b>{money(r.total)}</b><span className={`st ${r.status === "signed" ? "pass" : r.status === "sent" ? "warn" : r.status === "expired" ? "fail" : ""}`}>{r.status}</span><button className="btn ghost small" onClick={() => openLead(r.lead_id)}>Open lead →</button>{r.status === "expired" && <button className="btn ghost small" onClick={async () => { await api(`/api/proposals/${r.id}/revive`, { method: "POST", body: {} }); loadAging(); }}>Revive</button>}</div>)}
    {rows.length === 0 && <div className="card" style={{ textAlign: "center", padding: 26 }}>No proposals yet — build the first one from any lead.</div>}
  </div>);
}

function InboxPage() {
  const [inbox, setInbox] = useState<any[]>([]);
  const [tab, setTab] = useState("inbox");
  const [scanMsg, setScanMsg] = useState("");
  const load = () => { api("/api/inbox").then(setInbox).catch(() => {}); };
  useEffect(load, []);
  useLive(load);
  const scan = async () => { setScanMsg("Scanning…"); const r: any = await api("/api/ai/scan", { method: "POST", body: {} }).catch((e: any) => ({ error: e.message })); if (r?.error) { setScanMsg("Scan failed: " + r.error); return; } setScanMsg(`Scan done — ${r.scanned} open emails: ${r.linked} newly linked to records, ${r.jobs_attached} attached to jobs${r.provider ? `, ${r.drafts} replies drafted by AI` : " (add the AI key for AI-drafted replies)"}.`); load(); };
  return (<div><h2 className="pt">Inbox</h2><p className="sub">Triaged, with a suggested action on every thread.</p>
    <div className="rowflex" style={{ marginBottom: 12 }}><button className={"btn small " + (tab === "inbox" ? "" : "ghost")} onClick={() => setTab("inbox")}>Inbox</button><button className={"btn small " + (tab === "sent" ? "" : "ghost")} onClick={() => setTab("sent")}>Sent</button><span style={{ flex: 1 }} /><button className="btn ghost small" onClick={scan}>AI scan — link senders · attach jobs · draft replies</button></div>
    {scanMsg && <div className="ok" style={{ marginBottom: 10 }}>{scanMsg}</div>}
    {tab === "sent" ? <SentList /> : <InboxQueue inbox={inbox} reload={load} />}</div>);
}

function SentList() {
  const [rows, setRows] = useState<any[]>([]); const [openId, setOpenId] = useState("");
  const load = () => { api("/api/inbox/sent").then(setRows).catch(() => {}); };
  useEffect(load, []); useLive(load);
  return (<div className="card"><h3 style={{ marginTop: 0 }}>Sent — every email that left this workspace</h3>{rows.length === 0 && <p className="muted">Nothing sent yet — replies you send from the Inbox land here.</p>}{rows.map((m: any) => <div key={m.id} style={{ borderBottom: "1px solid #eef2f7", padding: "8px 0" }}><div className="rowflex" style={{ cursor: "pointer" }} onClick={() => setOpenId(openId === m.id ? "" : m.id)}><b>{m.subject || "(no subject)"}</b><span className="muted">to {m.lead_name || m.to_addr} · {dt(m.sent_at || m.created_at)}</span><span className="chip">{m.status === "test_mode" ? "test mode" : m.status}</span>{m.lead_id && <button className="btn ghost small" onClick={(e) => { e.stopPropagation(); (window as any).wpOpenLead?.(m.lead_id); }}>Open record →</button>}</div>{openId === m.id && <div className="muted" style={{ fontSize: 13, whiteSpace: "pre-wrap", marginTop: 6 }}>{m.body}</div>}</div>)}</div>);
}

function VerticalPacksCard() {
  const [packs, setPacks] = useState<any[]>([]); const [msg, setMsg] = useState("");
  useEffect(() => { api("/api/templates/verticals").then(setPacks).catch(() => {}); }, []);
  if (!packs.length) return null;
  const apply = async (id: string) => { try { const r = await api(`/api/templates/verticals/${id}/apply`, { method: "POST", body: {} }); setMsg(`${r.pack}: +${r.added.services} services, +${r.added.price_book_items} price-book items, +${r.added.custom_fields} fields. ${r.note}`); } catch (e: any) { setMsg(e.message); } };
  return (<div style={{ marginBottom: 16 }}><h3>Vertical starter packs</h3><p className="muted" style={{ marginTop: 0 }}>Start from your trade's shape: services, a price-book skeleton (prices at $0 — yours to set), and lead fields. Applying twice adds nothing twice.</p>
    {packs.map(p => <div key={p.id} className="rowflex" style={{ padding: "6px 0", borderBottom: "1px solid #eef2f7" }}><b>{p.name}</b><span className="muted">{p.services} services · {p.fields} fields</span><span style={{ flex: 1 }} /><button className="btn ghost small" onClick={() => apply(p.id)}>Apply pack</button></div>)}
    {msg && <div className="ok" style={{ marginTop: 8 }}>{msg}</div>}</div>);
}

function ActivationCard() {
  const [a, setA] = useState<any>(null);
  useEffect(() => { api("/api/admin/activation").then(setA).catch(() => {}); }, []);
  if (!a) return null;
  const labels: any = { has_leads: "Has leads", has_proposals: "Has proposals", has_decided_approval: "Approval decided", has_jobs: "Has jobs", has_won: "Has won work", has_team: "Team of 2+" };
  return (<div className="card"><h3 style={{ marginTop: 0 }}>Activation funnel — % of workspaces reaching each milestone</h3><div className="rowflex" style={{ gap: 18, flexWrap: "wrap" }}>{Object.entries(a.milestone_pct).map(([k, v]: any) => <span key={k}><b style={{ fontSize: 20 }}>{v}%</b><br /><span className="muted">{labels[k] || k}</span></span>)}</div></div>);
}

function SuppressionsCard() {
  const [list, setList] = useState<any[]>([]); const [kind, setKind] = useState("email"); const [value, setValue] = useState(""); const [reason, setReason] = useState(""); const [msg, setMsg] = useState("");
  const load = () => { api("/api/suppressions").then(setList).catch(() => {}); };
  useEffect(load, []);
  const add = async () => { try { await api("/api/suppressions", { method: "POST", body: { kind, value, reason } }); setValue(""); setReason(""); setMsg("Added — sends to this address stop everywhere, cadences included."); load(); } catch (e: any) { setMsg(e.message); } };
  return (<div className="card"><h3>Suppression list</h3><p className="muted" style={{ marginTop: 0 }}>Unsubscribes and do-not-contacts. Every send — manual, cadence, first touch — checks this list at the door; suppressed sends are recorded as <b>suppressed</b>, never as sent, and an active cadence stops with reason <i>suppressed</i>.</p>
    {list.map(x => <div key={x.id} className="rowflex" style={{ padding: "5px 0", borderBottom: "1px solid #eef2f7" }}><span className="chip">{x.kind}</span><b>{x.value}</b><span className="muted">{x.reason || x.source} · {dt(x.created_at)}</span><span style={{ flex: 1 }} /><button className="btn ghost small" onClick={async () => { await api(`/api/suppressions/${x.id}`, { method: "DELETE" }); load(); }}>Remove</button></div>)}
    {list.length === 0 && <p className="muted">Nobody is suppressed yet.</p>}
    <div className="rowflex"><select value={kind} onChange={e => setKind(e.target.value)} style={{ width: 100 }}><option value="email">Email</option><option value="phone">Phone</option></select><input placeholder={kind === "email" ? "person@company.com" : "(631) 555-0100"} value={value} onChange={e => setValue(e.target.value)} style={{ flex: 1 }} /><input placeholder="Reason (unsubscribed, wrong number…)" value={reason} onChange={e => setReason(e.target.value)} style={{ flex: 1 }} /><button className="btn small" disabled={!value.trim()} onClick={add}>Suppress</button></div>
    {msg && <div className="ok" style={{ marginTop: 8 }}>{msg}</div>}</div>);
}

function PeriodsStrip() {
  const [p, setP] = useState<any>(null);
  useEffect(() => { api("/api/metrics/periods").then(setP).catch(() => {}); }, []);
  if (!p) return null;
  const cell = (label: string, k: string, fmt: (n: number) => string) => { const a = p.this_week[k] || 0, b = p.last_week[k] || 0; const d = a - b; return (<span key={k}><b style={{ fontSize: 17 }}>{fmt(a)}</b> <span className="muted">{label}</span> <span style={{ color: d > 0 ? "#157347" : d < 0 ? "#b3261e" : "#5b6b62" }}>{d > 0 ? `▲ ${fmt(d)}` : d < 0 ? `▼ ${fmt(-d)}` : "—"} vs last wk</span></span>); };
  return (<div className="card" style={{ marginTop: 12 }}><b>This week vs last week</b><div className="rowflex" style={{ gap: 22, flexWrap: "wrap", marginTop: 8 }}>{cell("new leads", "leads_created", n => String(n))}{cell("proposals sent", "proposals_sent", n => String(n))}{cell("won", "won", n => String(n))}{cell("jobs created", "jobs_created", n => String(n))}{cell("signed value", "signed_value", n => money(n))}</div></div>);
}

function PlaybookCard() {
  const [cfg, setCfg] = useState<any>(null); const [rules, setRules] = useState(""); const [note, setNote] = useState(""); const [open, setOpen] = useState(false);
  useEffect(() => { api("/api/agent/config").then((r: any) => { setCfg(r); setRules(r.custom_instructions || ""); }).catch(() => {}); }, []);
  if (!cfg) return null;
  const CB2: Record<string, string> = { read: "#e0f2fe", draft: "#fef9c3", execute: "#dcfce7", approval: "#fee2e2" };
  return (<div className="card" style={{ marginTop: 14 }}><h3 style={{ marginTop: 0 }}>Agent playbook <span className="muted" style={{ fontWeight: 400, fontSize: 13 }}>— exactly what the agent is told, and the full locked tool list. Nothing hidden.</span></h3>
    <button className="btn ghost small" onClick={() => setOpen(!open)}>{open ? "Hide" : "Show"} system prompt + {cfg.tools.length} tools</button>
    {open && <div style={{ marginTop: 10 }}><pre style={{ whiteSpace: "pre-wrap", background: "#f8fafc", borderRadius: 8, padding: 10, fontSize: 12.5, margin: 0 }}>{cfg.system_prompt}</pre>
    <table style={{ marginTop: 10 }}><thead><tr><th>Tool</th><th>Control</th><th>Trust (your decisions)</th><th>What it does</th></tr></thead><tbody>{cfg.tools.map((t: any) => { const tr = (cfg.trust || []).find((x: any) => x.tool === t.name); return <tr key={t.name}><td><b>{t.name}</b></td><td><span className="tinyBadge" style={{ background: CB2[t.control] || "#e2e8f0" }}>{t.control}</span></td><td style={{ fontSize: 12.5 }}>{tr && tr.decided ? <>{tr.rate}% approved · {tr.approved}/{tr.decided}{tr.adjustment === "earned" ? <span className="tinyBadge" style={{ background: "#dcfce7", color: "#166534", marginLeft: 6 }}>earned — auto at L{tr.required}</span> : tr.adjustment === "demoted" ? <span className="tinyBadge" style={{ background: "#fee2e2", color: "#991b1b", marginLeft: 6 }}>⬇ trust reduced — needs L{tr.required}</span> : tr.required !== null ? <span className="muted"> · needs L{tr.required}</span> : <span className="muted"> · always you</span>}</> : <span className="muted">no decisions yet</span>}</td><td className="muted" style={{ fontSize: 12.5 }}>{t.description}</td></tr>; })}</tbody></table>
    <p className="muted" style={{ fontSize: 12.5, marginTop: 8 }}>Trust is earned from your decisions, not set by hand: a tool approved ≥95% across 25+ decisions starts running one level earlier; one approved under 70% needs an extra level. Customer-facing sends and payments always need you — that never promotes.</p></div>}
    <h4 style={{ margin: "14px 0 4px" }}>House rules <span className="muted" style={{ fontWeight: 400, fontSize: 12.5 }}>— your standing instructions; appended to the agent's prompt when a provider is connected</span></h4>
    <textarea rows={3} style={{ width: "100%" }} value={rules} onChange={e => setRules(e.target.value)} placeholder="e.g. Always offer a site visit before quoting tank work. Never schedule on Sundays. Escalate anything over $25k to Gregory." />
    <div className="rowflex" style={{ marginTop: 6 }}><button className="btn small" onClick={async () => { await api("/api/agent/config", { method: "PATCH", body: { custom_instructions: rules } }); setNote("Saved — applies to the next agent run."); }}>Save house rules</button>{note && <span className="ok">{note}</span>}</div>
  </div>);
}

function ProviderCard() {
  const [st, setSt] = useState<any>(null); const [kind, setKind] = useState("anthropic"); const [model, setModel] = useState(""); const [key, setKey] = useState(""); const [msg, setMsg] = useState(""); const [wsId, setWsId] = useState("");
  const load = () => { api("/api/ai/provider").then((r: any) => { setSt(r); if (r.model) setModel(r.model); if (r.kind && r.kind !== "rules") setKind(r.kind); setWsId(r.anthropic_workspace_id || ""); }).catch(() => {}); };
  useEffect(load, []);
  const save = async () => { const r = await api("/api/ai/provider", { method: "PATCH", body: { provider: kind, model: model || undefined, api_key: key === "" ? undefined : key, workspace_id: kind === "anthropic" ? wsId.trim() : undefined } }); setSt(r); setKey(""); setMsg("Provider settings saved ✓"); };
  const test = async () => { setMsg("Testing…"); const r = await api("/api/ai/provider/test", { method: "POST", body: {} }).catch((e: any) => ({ ok: false, error: e.message })); setMsg(r.ok ? (r.mode === "rules" ? r.message : `Connected ${r.model} responded in ${r.latency_ms}ms`) : "Failed: " + (r.error || "unknown")); };
  return (<div className="card" style={{ marginBottom: 14 }}><h3 style={{ marginTop: 0 }}>AI provider</h3>
    <p className="sub" style={{ marginTop: 0 }}>{st ? (st.configured ? <>Connected: <b>{st.label}</b>. The agent plans with the model; Workpile's policy engine still decides what may execute.</> : <>No provider connected — the agent runs on the deterministic rules planner and labels its output as such. Add a key to enable generative planning and drafting.</>) : "…"}</p>
    <div className="grid2"><label>Provider<select value={kind} onChange={e => setKind(e.target.value)}><option value="anthropic">Anthropic (Claude)</option><option value="openai">OpenAI</option></select></label>
    <label>Model<input value={model} onChange={e => setModel(e.target.value)} placeholder={kind === "anthropic" ? "claude-sonnet-5-5" : "gpt-5"} /></label>
    <label>API key<input type="password" value={key} onChange={e => setKey(e.target.value)} placeholder={st?.source === "workspace" ? "•••••••• (saved — leave blank to keep)" : "sk-…"} /></label>
    {kind === "anthropic" && <label>Anthropic workspace ID<input value={wsId} onChange={e => setWsId(e.target.value)} placeholder="wrkspc_… (needed for personal sk-ant-usr- keys)" /></label>}</div>
    <div className="rowflex" style={{ marginTop: 10 }}><button className="btn small" onClick={save}>Save provider</button><button className="btn ghost small" onClick={test}>Test connection</button>{st?.source === "workspace" && <button className="btn ghost small" onClick={async () => { await api("/api/ai/provider", { method: "PATCH", body: { api_key: "" } }); load(); setMsg("Workspace key removed."); }}>Remove workspace key</button>}{msg && <span className="muted">{msg}</span>}</div>
  </div>);
}

function AutonomyCard() {
  const [a, setA] = useState<any>(null); const [msg, setMsg] = useState("");
  const load = () => { api("/api/ai/autonomy").then(setA).catch(() => {}); };
  useEffect(load, []);
  if (!a) return null;
  const pick = async (lvl: number) => { try { const r = await api("/api/ai/autonomy", { method: "PATCH", body: { level: lvl } }); setMsg(`Level set — L${r.level} ${r.level_name}`); load(); } catch (e: any) { setMsg(e.message); } };
  return (<div className="card"><h3>Agent autonomy — L{a.level} · {a.level_name}</h3><p className="muted" style={{ marginTop: 0 }}>How far the agent may go on its own in this workspace{a.explicit ? "" : " (default level — set one to make it explicit)"}. The armed automations decide <i>what</i> it works on; this decides <i>how far</i> it goes. Every run is logged either way.</p>
    {a.levels.map((l: any) => <label key={l.level} className="check" style={{ display: "flex", gap: 8, padding: "6px 0", borderBottom: "1px solid #eef2f7", cursor: "pointer" }}><input type="radio" style={{ width: "auto", marginTop: 2 }} name="autonomy" checked={a.level === l.level} onChange={() => pick(l.level)} /><span><b>L{l.level} — {l.name}</b><br /><span className="muted">{l.summary}</span></span></label>)}
    {msg && <div className="ok" style={{ marginTop: 8 }}>{msg}</div>}</div>);
}

function AgentMetricsCard() {
  const [m, setM] = useState<any>(null);
  useEffect(() => { api("/api/ai/metrics").then(setM).catch(() => {}); }, []);
  if (!m) return null;
  const runs = Object.values(m.runs_30d || {}).reduce((a: number, b: any) => a + Number(b || 0), 0) as number;
  return (<div className="card"><h3>Agent acceptance — last 30 days</h3>
    <div className="rowflex" style={{ gap: 18, flexWrap: "wrap" }}>
      <span><b style={{ fontSize: 20 }}>{runs}</b><br /><span className="muted">agent runs</span></span>
      <span><b style={{ fontSize: 20 }}>{m.actions_applied_30d}</b><br /><span className="muted">actions applied</span></span>
      <span><b style={{ fontSize: 20 }}>{m.fpar === null ? "—" : m.fpar + "%"}</b><br /><span className="muted">first-pass approval ({m.approvals_decided} decided)</span></span>
      <span><b style={{ fontSize: 20 }}>{m.merges_30d}</b><br /><span className="muted">duplicate merges</span></span>
      <span><b style={{ fontSize: 20 }}>~{m.est_minutes_saved_30d} min</b><br /><span className="muted">time saved</span></span>
    </div>
    <p className="muted" style={{ marginBottom: 0, fontSize: 12 }}>{m.time_saved_basis}</p></div>);
}

function QuietHoursCard() {
  const [q, setQ] = useState<any>(null); const [msg, setMsg] = useState("");
  useEffect(() => { api("/api/settings/cadence").then(setQ).catch(() => {}); }, []);
  if (!q) return null;
  const save = async () => { await api("/api/settings/cadence", { method: "PATCH", body: { quiet_start: q.quiet_start === "" ? null : q.quiet_start, quiet_end: q.quiet_end === "" ? null : q.quiet_end, tz: q.tz } }); setMsg("Saved — follow-ups will pause inside the window"); };
  return (<div className="card"><h3>Follow-up quiet hours</h3><p className="muted" style={{ marginTop: 0 }}>Automated follow-ups never send inside this window (workspace time). Sends defer — they are never dropped. Leave blank to disable.</p>
    <div className="rowflex"><label>From hour <input type="number" min={0} max={23} style={{ width: 70 }} value={q.quiet_start ?? ""} onChange={e => setQ({ ...q, quiet_start: e.target.value === "" ? null : Number(e.target.value) })} placeholder="21" /></label><label>To hour <input type="number" min={0} max={23} style={{ width: 70 }} value={q.quiet_end ?? ""} onChange={e => setQ({ ...q, quiet_end: e.target.value === "" ? null : Number(e.target.value) })} placeholder="7" /></label><label>Timezone <input style={{ width: 180 }} value={q.tz || ""} onChange={e => setQ({ ...q, tz: e.target.value })} /></label><button className="btn small" onClick={save}>Save</button>{msg && <span className="ok">{msg}</span>}</div></div>);
}

function HeroMock() {
  const [tab, setTab] = useState("queue");
  const rows: any = {
    queue: [["✋", "Approval waiting", "Harbor Point HOA — Mold Testing · $1,450", "Decide", "#DCFCE7"], ["⏰", "Overdue first contact", "Daniel Reyes — Phase I ESA · $3,200", "Work it", "#FEF3C7"], ["📞", "Missed call → text-back sent", "Auto-replied in 38 seconds · callback booked 2:30 PM", "View", "#E0F2FE"], ["⭐", "Review request scheduled", "Goes out when the Johnson invoice clears", "Queued", "#F3E8FF"]],
    agent: [["✓", "Qualify & assign 16 untouched leads", "Scored, deduped, routed to the right owner", "Done", "#DCFCE7"], ["✓", "Draft first-touch emails", "Written from your price book & voice — awaiting approval", "Review", "#FEF3C7"], ["✦", "Proposal packets built", "3 complete packets, nothing half-empty reaches you", "Approve", "#DCFCE7"], ["↻", "Stale leads reactivated", "9 quiet leads re-entered into follow-up", "Running", "#E0F2FE"]],
    money: [["▦", "Pipeline", "$48,290 across 23 open opportunities", "View", "#E0F2FE"], ["✎", "Proposals out", "$21,750 awaiting signature — 2 signed today", "View", "#F3E8FF"], ["✦", "Collected this month", "$36,410 — every dollar drills to its invoice", "Drill in", "#DCFCE7"], ["📗", "Invoice INV-1042", "Pushed to QuickBooks · QBO #881", "Synced", "#DCFCE7"]],
  };
  return (<div className="hmWrap">
    <div className="hmTabs">{[["queue", "📥 Work Queue"], ["agent", "✦ AI Agent"], ["money", "💰 Money"]].map(([k, l]) => <button key={k} className={"hmTab" + (tab === k ? " on" : "")} onClick={() => setTab(k)}>{l}</button>)}</div>
    <div className="hmWin">
      <div className="hmBar"><span className="hmDot" style={{ background: "#F87171" }} /><span className="hmDot" style={{ background: "#FBBF24" }} /><span className="hmDot" style={{ background: "#34D399" }} /><span className="hmUrl">workpile.app — Summit Field Services</span><span className="hmLive">● Live</span></div>
      <div className="hmBody">
        <div className="hmSide">{["Home", "Work Queue", "Leads", "Proposals", "Jobs", "Schedule", "Campaigns", "Reports"].map(s => <span key={s} className={"hmNav" + ((tab === "queue" && s === "Work Queue") || (tab === "agent" && s === "Campaigns") || (tab === "money" && s === "Reports") ? " on" : "")}>{s}</span>)}</div>
        <div className="hmMain">
          <div className="hmHead"><b>{tab === "queue" ? "Everything that needs a human — worst-first" : tab === "agent" ? "“Handle all untouched leads”" : "Five figures. Five meanings. Never blended."}</b><span className="hmPill">{tab === "queue" ? "All (24)" : tab === "agent" ? "Planner · rules-v1" : "November"}</span></div>
          {rows[tab].map(([ic, t, d, btn, bg]: any, i: number) => <div className="hmRow" key={t} style={{ animationDelay: (i * 90) + "ms" }}><span className="hmIc" style={{ background: bg }}>{ic}</span><span className="hmTx"><b>{t}</b><i>{d}</i></span><span className="hmBtn">{btn}</span></div>)}
          {tab === "agent" && <div className="hmApprove">✋ Nothing sends without your approval — <b>Approve plan</b></div>}
        </div>
      </div>
    </div>
    <span className="hmChip hmC1">✦ Proposal approved — $9,500</span>
    <span className="hmChip hmC2">📞 Missed call → text-back in 38s</span>
    <span className="hmChip hmC3">⭐ New 5-star review</span>
    <span className="hmChip hmC4">📗 Synced to QuickBooks</span>
  </div>);
}
function SnapShell({ title, pill, children }: any) {
  return (<div className="nwSnap"><div className="nwSnapHead"><b>{title}</b>{pill ? <span className="nwSnapPill">{pill}</span> : null}</div><div className="nwSnapBody">{children}</div></div>);
}
function SnapQueue() {
  const rows: [string, string, string, string][] = [
    ["✋", "Approval waiting", "Harbor Point HOA — Mold Testing · $1,450", "Decide"],
    ["📍", "Site visit tomorrow, 9:00 AM", "Tank Removal — Retail Plaza · crew assigned", "View"],
    ["file", "Invoice overdue 6 days", "Groundwater Study · $3,280 · reminder drafted", "Review"],
    ["⚠️", "Inspection failed — action open", "AHERA Survey — Office Complex · corrective action", "Open"],
  ];
  return (<SnapShell title="Work Queue" pill="24 open · 3 overdue">{rows.map((r, i) => (<div className="nwRow" key={i}><span className="nwRowIc">{r[0]}</span><span className="nwRowTx"><b>{r[1]}</b><span>{r[2]}</span></span><span className="nwRowBtn">{r[3]}</span></div>))}<p className="nwSnapFoot">Everything that needs a human — worst first. Nothing sits without an owner, a next step, and a due time.</p></SnapShell>);
}
function SnapAgent() {
  return (<SnapShell title="Copilot" pill="✦ Agent"><div className="nwChat"><div className="nwBubble me">Chase every proposal from last week that went quiet.</div><div className="nwBubble ai">Done. I drafted six follow-ups from your templates and your price book — two are ready for your approval, four already went out on your standing rules.</div></div><div className="nwApprove"><div><b>Follow-up — Harbor Point HOA</b><span>Proposal Q26-0142 · $1,450 · drafted from your template</span></div><div className="nwApproveBtns"><span className="nwBtnSolid">Approve</span><span className="nwBtnGhost">Edit</span></div></div><p className="nwSnapFoot">It does the work — drafts, chases, books, files. Nothing customer-facing sends without your approval.</p></SnapShell>);
}
function SnapProposal() {
  const lines: [string, string][] = [["Mold remediation — containment + HEPA", "$3,150"], ["Air scrubber rental — 3 days", "$450"], ["Clearance testing — third party", "$1,200"]];
  return (<SnapShell title="Proposal Q26-0142" pill="Signed ✓"><div className="nwDoc"><b className="nwDocT">Mold Remediation — Harbor Point HOA</b>{lines.map((l, i) => (<div className="nwDocRow" key={i}><span>{l[0]}</span><b>{l[1]}</b></div>))}<div className="nwDocRow tot"><span>Total</span><b>$4,800</b></div></div><div className="nwDocMeta"><span className="nwTagOk">E-signed · certificate on file</span><span className="nwTagInfo">Deposit requested — $1,200</span></div><p className="nwSnapFoot">Built from your price book and your sections — never an invented number.</p></SnapShell>);
}
function SnapInspect() {
  const items: [string, string][] = [["Visual inspection — all areas", "Pass"], ["Bulk samples collected + logged", "Pass"], ["Photo evidence — 6 attached", "Pass"], ["Clearance criteria verified", "Review"]];
  return (<SnapShell title="AHERA Survey — Inspection" pill="86% complete"><div className="nwBar"><span style={{ width: "86%" }} /></div>{items.map((it, i) => (<div className="nwRow" key={i}><span className="nwRowTx"><b>{it[0]}</b></span><span className={it[1] === "Pass" ? "nwPass" : "nwReview"}>{it[1]}</span></div>))}<p className="nwSnapFoot">13 inspection standards built in — AHERA, NESHAP, ICR 56, lead, mold, tanks. The report generates from the record.</p></SnapShell>);
}
function SnapMoney() {
  const tiles: [string, string][] = [["Pipeline", "$86,200"], ["Proposed", "$41,500"], ["Contracted", "$128,400"], ["Invoiced", "$97,350"], ["Collected", "$88,900"]];
  return (<SnapShell title="Money" pill="Live"><div className="nwMoney">{tiles.map((t, i) => (<div className="nwTile" key={i}><b>{t[1]}</b><span>{t[0]}</span></div>))}</div><p className="nwSnapFoot">Five views of your money — never blended into one lying number. Click any figure and see the exact records behind it.</p></SnapShell>);
}
function SnapPhone() {
  return (<div className="nwPhone"><div className="nwPhoneNotch" /><div className="nwPhoneHead"><b>Today</b><span>Tuesday · Crew view</span></div>
    <div className="nwPhoneJob"><b>AHERA Survey — Office Complex</b><span>9:00 AM · 440 Industrial Pkwy</span><span className="nwPhoneBtn">Start inspection</span></div>
    <div className="nwPhoneRow"><span>🕐 Clocked in</span><b>7:42 AM</b></div>
    <div className="nwPhoneRow"><span>📸 Site photos</span><b>6 saved offline</b></div>
    <div className="nwPhoneRow"><span>✓ Checklist</span><b>4 of 6 done</b></div>
    <div className="nwPhoneRow"><span>📍 Next: Tank Removal</span><b>1:30 PM</b></div>
    <p className="nwPhoneFoot">No signal in the basement? Work saves on the phone and syncs itself later.</p></div>);
}
function HeroField() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current; if (!cv) return;
    const ctx = cv.getContext("2d"); if (!ctx) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let w = 0, h = 0, raf = 0, run = true, mx = -9999, my = -9999;
    let pts: { x: number; y: number; vx: number; vy: number }[] = [];
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const size = () => { const r = cv.parentElement!.getBoundingClientRect(); w = r.width; h = r.height; cv.width = w * dpr; cv.height = h * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); const n = Math.min(85, Math.floor(w / 16)); pts = Array.from({ length: n }, () => ({ x: Math.random() * w, y: Math.random() * h, vx: (Math.random() - .5) * .22, vy: (Math.random() - .5) * .22 })); };
    const draw = () => {
      ctx.clearRect(0, 0, w, h);
      for (const p of pts) {
        p.x += p.vx; p.y += p.vy;
        if (p.x < 0 || p.x > w) p.vx *= -1; if (p.y < 0 || p.y > h) p.vy *= -1;
        const dm = Math.hypot(p.x - mx, p.y - my); if (dm < 110 && dm > 1) { p.x += (p.x - mx) / dm * .5; p.y += (p.y - my) / dm * .5; }
      }
      for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) { const a = pts[i], b = pts[j]; const d = Math.hypot(a.x - b.x, a.y - b.y); if (d < 118) { ctx.strokeStyle = "rgba(14,92,58," + ((1 - d / 118) * .13).toFixed(3) + ")"; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); } }
      for (const p of pts) { ctx.fillStyle = "rgba(14,92,58,.34)"; ctx.beginPath(); ctx.arc(p.x, p.y, 1.6, 0, 7); ctx.fill(); }
      if (run && !reduced) raf = requestAnimationFrame(draw);
    };
    const onMove = (e: MouseEvent) => { const r = cv.getBoundingClientRect(); mx = e.clientX - r.left; my = e.clientY - r.top; };
    size(); draw();
    window.addEventListener("resize", size);
    window.addEventListener("mousemove", onMove);
    const io = new IntersectionObserver(es => { const vis = es[0].isIntersecting; if (vis && !run && !reduced) { run = true; draw(); } if (!vis) { run = false; cancelAnimationFrame(raf); } });
    io.observe(cv);
    return () => { run = false; cancelAnimationFrame(raf); window.removeEventListener("resize", size); window.removeEventListener("mousemove", onMove); io.disconnect(); };
  }, []);
  return (<canvas ref={ref} className="heroField" aria-hidden="true" />);
}

const FID_GROUPS: [string, [string, string][]][] = [
  ["Win the work", [["Lead capture, built in", "Website forms and an API drop new requests straight into the queue — no retyping, no middleman."], ["Spreadsheet importer", "Your existing tracker imports in its own language — Lead, Quote, Sent, Survey land where they belong."], ["Smart mail triage", "Spam, marketing and auto-mail never become leads. Real requests always do."], ["Demand-gap insights", "See what customers keep asking for that you don't sell yet — your next service line, evidenced."]]],
  ["Run the work", [["Projects & work orders", "Every job is a real object: time, materials, dependencies, photos — not a row in a sheet."], ["Crew scheduling", "Who is where, today and this week. Site visits live inside the job, not in a group text."], ["Inspections", "13 standards built in — AHERA, NESHAP, ICR 56, lead, mold, tanks. The report generates from the record."], ["Files & report cards", "Photos, documents and inspection reports, named so anyone can find them in seconds."]]],
  ["Get paid", [["Invoicing & deposits", "Milestone billing and sales tax handled; the deposit is requested the moment a proposal is signed."], ["Card payments", "Customers pay invoices into your own Stripe account — Workpile never touches the money."], ["QuickBooks sync", "Every payment and deposit lands in QuickBooks, matched to its invoice."], ["Expenses & margin", "Receipts flow into true job cost. Margin stays visible to exactly the roles you choose."]]],
  ["Stay in control", [["Custom roles", "Your titles and your access rules — not a vendor's template with your name on it."], ["Two-factor sign-in", "TOTP two-factor available on every account, enforced where you want it."], ["Full audit log", "Every action recorded, in order. Nothing happens off the books."], ["Reports & full export", "Scheduled Word reports computed from your real numbers — and your entire dataset exports whenever you ask."]]],
];

function SiteHome({ onLogin, onRegister, onEmail }: any) {
  const [email, setEmail] = useState(""); const [annual, setAnnual] = useState(true); const [tab, setTab] = useState(0);
  const [calc, setCalc] = useState({ leads: 40, job: 2800, rate: 25 });
  const rootRef = useRef<HTMLDivElement>(null);
  const tourRef = useRef<HTMLElement>(null);
  const tiltRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = rootRef.current; if (!root || !("IntersectionObserver" in window)) return;
    const els = root.querySelectorAll(".nwSec, .nwField, .nwCta, .swOp, .nwProbCard, .nwPrice, .nwStep, .nwTrust");
    els.forEach(el => el.classList.add("rvPre"));
    const io = new IntersectionObserver(es => { es.forEach(e => { if (e.isIntersecting) { e.target.classList.add("rvIn"); io.unobserve(e.target); } }); }, { threshold: 0.1 });
    els.forEach(el => io.observe(el));
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    const onScroll = () => {
      const el = tourRef.current; if (!el || window.innerWidth < 901) return;
      const r = el.getBoundingClientRect(); const total = r.height - window.innerHeight; if (total <= 0) return;
      const p = Math.min(1, Math.max(0, -r.top / total)); const idx = Math.min(4, Math.floor(p * 5));
      setTab(prev => (prev === idx ? prev : idx));
    };
    window.addEventListener("scroll", onScroll, { passive: true }); onScroll();
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  const tours: [string, string, string, string[], any][] = [
    ["The Work Queue", "Everything that needs a human — worst first.", "Your day, sorted. Approvals, overdue invoices, failed inspections, visits to book — one queue that works to zero instead of an inbox that works to chaos.", ["Every request gets an owner, a next step, and a due time", "Overdue and at-risk work surfaces itself", "Clear the queue and the day is done — visibly"], <SnapQueue key="q" />],
    ["Copilot", "An operator that does the work. Not a chatbot that talks about it.", "Tell it the outcome. Copilot drafts the follow-ups, chases the quiet proposals, books the visits, and files the paperwork — then waits for your word on anything a customer will see.", ["Multi-step work, executed end to end", "Approval-gated: nothing sends behind your back", "It learns how your shop runs"], <SnapAgent key="a" />],
    ["Proposals", "Out the same day. Priced off your book.", "Proposals built from your price book and your own sections — never an invented number — approved from your phone, e-signed with a certificate, deposit requested the moment they sign.", ["Below-floor pricing flags itself before it sends", "Revisions keep the chain: L → Q → P", "Deposit lands before the crew rolls"], <SnapProposal key="p" />],
    ["Inspections", "Field work the standard would approve of.", "Your crew runs inspections from their phones — photos, readings, pass/fail — against the standards your work is judged by. Reviewers sign off, corrective actions open and close, and the client report writes itself from the record.", ["13 standards built in: AHERA, NESHAP, ICR 56, lead, mold", "A failed inspection can't hide — it blocks the job", "Reports your clients can actually read"], <SnapInspect key="i" />],
    ["Money", "Every dollar, accounted for.", "Pipeline is not proposals, proposals are not contracts, and contracts are not cash. Workpile keeps all five separate — and every figure drills down to the records that make it up.", ["Deposits, milestones, and tax handled in the flow", "Payments sync to QuickBooks automatically", "Margin visible to the roles you choose"], <SnapMoney key="m" />],
  ];
  const plans: [string, string, number, number, string[]][] = [
    ["Starter", "For a tight crew getting the backlog under control", 39, 49, ["150 active requests", "2 office users included — crew always free", "Work Queue, pipeline & proposals with e-sign", "Jobs, scheduling & timesheets", "Email campaigns & the review playbook", "CSV import, form embed, booking page"]],
    ["Pro", "The full revenue engine for a growing shop", 119, 149, ["750 active requests", "5 office users included", "Everything in Starter, plus:", "Outreach sequences, A/B testing & labels", "Playbooks: reviews, referrals, reactivation", "SMS + missed-call text-back", "Gmail / Outlook sync & QuickBooks push", "AI agent drafts & the setup wizard"]],
    ["Business", "Multiple crews, heavier volume, full controls", 299, 349, ["3,000 active requests", "15 office users included", "Everything in Pro, plus:", "Full audit log & activity history", "Advanced access templates per role", "Scheduled reports & full data export", "Custom roles & permissions"]],
  ];
  const faqs: [string, string][] = [
    ["Do I have to replace QuickBooks or my mailbox?", "No — Workpile connects to both. Invoices and payments sync to QuickBooks Online, and Gmail or Outlook sync read-only, so your history and your books stay where they are."],
    ["Will the AI ever send something I didn't approve?", "No. Anything a customer sees — proposals, follow-ups, invoices — waits for your approval or follows standing rules you set. The agent drafts and organizes; you decide."],
    ["How long does setup actually take?", "One afternoon. Connect your mailbox, import your backlog from a spreadsheet, set your price book — the setup wizard walks it with you, and the queue is working the next morning."],
    ["What happens when I hit my plan's request limit?", "Nothing bad. New leads are never blocked — the limit is a billing conversation, not a wall in front of your customers."],
    ["Can I get my data out?", "Anytime. Full workspace export — leads, jobs, proposals, files — in open formats. Your data is yours; leaving should be boring."],
  ];
  return (<div className="nw" ref={rootRef}>
    <header className="nwNav"><Logo /><nav className="nwLinks"><a href="#tour">Product</a><a href="#how">How it works</a><a href="#pricing">Pricing</a><a href="#faq">FAQ</a></nav><div className="nwNavCtas"><button className="nwBtnGhost" onClick={onLogin}>Sign in</button><button className="nwBtnSolid lg" onClick={onRegister}>Start free</button></div></header>
    <section className="nwHero swHero">
      <HeroField />
      <div className="swHeroGrid">
        <div className="swHeroL">
          <span className="swBadge"><i></i>Built for field services &amp; SMBs</span>
          <h1><span className="swLight">Every lead worked.</span><br />Every dollar accounted for.</h1>
          <p className="nwLede">Every unanswered lead is a job your competitor books. Workpile works your whole backlog — leads answered in minutes, proposals out the same day, every dollar tracked to collected — while you approve the steps that matter.</p>
          <div className="swBtns"><button className="nwBtnSolid lg" onClick={onRegister}>Start free</button><a className="nwBtnGhost lg" href="#tour"><span className="swPlay">▶</span>Watch it work</a></div>
          <p className="nwMicro">Free 30 days on Pro · No card · Set up in an afternoon · Cancel anytime</p>
        </div>
        <div className="swHeroR" ref={tiltRef} onMouseMove={e => { const el = tiltRef.current; if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return; const r = el.getBoundingClientRect(); const px = (e.clientX - r.left) / r.width - .5; const py = (e.clientY - r.top) / r.height - .5; el.style.transform = "rotateY(" + (px * 5).toFixed(2) + "deg) rotateX(" + (-py * 5).toFixed(2) + "deg)"; }} onMouseLeave={() => { const el = tiltRef.current; if (el) el.style.transform = ""; }}><HeroMock /></div>
      </div>
      <div className="fpWorks"><span>Works with</span><b>Gmail</b><b>Outlook</b><b>QuickBooks</b><b>Stripe</b><b>Twilio</b><b>Slack</b></div>
    </section>
    
        <div className="mqWrap" aria-hidden="true"><div className="mqTrack">{[0, 1].map(k => (<div className="mqSet" key={k}>{["Lead capture", "AI drafting", "Same-day proposals", "E-signatures", "Inspections", "Crew scheduling", "Invoicing", "QuickBooks sync", "Customer portal", "Full audit log"].map(t => (<span className="mqItem" key={t}>{t}<i>✦</i></span>))}</div>))}</div></div>
<section className="nwSec fpFeatSec"><div className="fpCard">
      <div className="fpCardHead"><div><p className="nwKick left">Why it exists</p><h2 className="nwH2 left">Built for the way shops actually run</h2></div><p className="fpCardSub">Four leaks drain a service business: the inbox nobody owns, the proposals written at midnight, the paperwork that never closes, and money nobody can trace. Workpile plugs all four.</p></div>
      <div className="nwProb">
        <div className="nwProbCard"><span className="nwProbIco">📥</span><b>The inbox is where leads go to die</b><p>Requests land in a shared inbox nobody owns and age quietly into lost jobs. Workpile gives every one an owner, a next step, and a due time — and the agent drafts the first reply in minutes.</p></div>
        <div className="nwProbCard"><span className="nwProbIco">🌙</span><b>The 11pm proposal problem</b><p>If proposals wait for your evening, they go out late — or never. Workpile builds them from your price book and your sections, ready for one-tap approval from your phone. The deposit is requested the moment one is signed.</p></div>
        <div className="nwProbCard"><span className="nwProbIco">📋</span><b>Done jobs with open paperwork don't pay</b><p>The work is finished; the inspection report, the invoice, and the review ask are still open. Workpile closes the loop — you approve the steps that matter.</p></div><div className="nwProbCard"><span className="nwProbIco">🧾</span><b>Money you can't trace</b><p>When the numbers live in three spreadsheets and somebody's head, every job's profit is a guess — and the guess is always wrong in the same direction.</p></div>
      </div>
      </div></section>
    <section className="nwSec alt" id="tour" ref={tourRef}>
      <p className="nwKick">The product</p>
      <h2 className="nwH2">One system. Every step of the money.</h2><p className="swSub">Each tool replaces a spreadsheet, a sticky note, or an 11pm scramble.</p>
      <div className="swTabs">
        <div className="swTabList">
          {tours.map((t, i) => (<div className={"swTab" + (tab === i ? " on" : "")} key={i} onClick={() => setTab(i)}><b>{t[0]}</b>{tab === i ? (<><h3>{t[1]}</h3><p>{t[2]}</p><ul>{t[3].map((b, j) => (<li key={j}>✓ {b}</li>))}</ul></>) : null}</div>))}
        </div>
        <div className="swTabPane" key={tab}>{tours[tab][4]}</div>
      </div>
    </section>
    <section className="nwSec fidxSec">
      <h2 className="nwH2">Everything else, included</h2>
      <p className="swSub">Most platforms sell half of this as add-ons. In Workpile there are no modules to unlock — the whole system is the product.</p>
      <div className="fidxGrid">
        {FID_GROUPS.map(([g, items]) => (<div className="fidxCol" key={g}><h3>{g}</h3>{items.map(([n, d]) => (<div className="fidxItem" key={n}><b>{n}</b><p>{d}</p></div>))}</div>))}
      </div>
    </section>
    <section className="nwSec nwAgentSec">
      <div className="nwAgent">
        <div className="agTx">
          <p className="agKick">Copilot — the operator</p>
          <h2>It doesn't chat about the work. It does the work.</h2>
          <p>Give Copilot an outcome. It plans the steps, drafts from your templates and your price book, and executes — asking first wherever a customer or a dollar is involved. Every run is logged, line by line.</p>
          <div className="agLadder">
            <span className="agRung">L0<b>Observe</b></span>
            <span className="agRung">L1<b>Draft only</b></span>
            <span className="agRung on">L2<b>Act with approval</b></span>
            <span className="agRung">L3<b>Act on your rules</b></span>
            <span className="agRung">L4<b>Auto, guardrails on</b></span>
          </div>
          <p className="agNote">Most shops run at L2. You set the level per workspace — and sends and payments never outrun your approval rules, at any level.</p>
        </div>
        <div className="agRun">
          <div className="agRunHead"><b>Run — Tuesday, 7:12 AM</b><span className="agLive">● Completed</span></div>
          <div className="agStep"><span className="agDot done" /><div><b>Goal received</b><p>"Chase every proposal from last week that went quiet."</p></div><span className="agTime">7:12</span></div>
          <div className="agStep"><span className="agDot done" /><div><b>Plan drafted</b><p>6 quiet proposals found · follow-ups drafted from your templates · every figure priced from your book</p></div><span className="agTime">7:12</span></div>
          <div className="agStep"><span className="agDot wait" /><div><b>Approval requested</b><p>2 drafts need a human eye — the other 4 match your standing rules</p></div><span className="agPill">Approve 2</span></div>
          <div className="agStep"><span className="agDot done" /><div><b>Sent &amp; booked</b><p>6 follow-ups out · 1 site visit booked · every action logged to its record</p></div><span className="agTime">7:14</span></div>
          <div className="agFoot">The full run history lives in Automations — every step, every draft, every send.</div>
        </div>
      </div>
    </section>
    <section className="nwField"><div className="nwFieldIn">
      <div className="nwFieldTx"><p className="nwKick light">In the field</p><h2>Built for the field, not the desk.</h2><p>Your crew doesn't sit at a CRM. They stand in basements, on roofs, and next to tanks — often with no signal. Workpile was built for their hands first.</p><ul><li>✓ Inspections from the phone — photos, readings, pass/fail</li><li>✓ Offline by default: work saves on the device and syncs later</li><li>✓ Timesheets and clock-ins from the job, not from memory</li></ul></div>
      <SnapPhone />
    </div></section>
    <section className="nwSec">
      <p className="nwKick">Integrations</p>
      <h2 className="nwH2">Your stack, finally working as one</h2>
      <p className="nwSub">Mailbox, accounting, payments, messaging — Workpile plugs into what you already pay for and makes it move like a single system.</p>
      <div className="nwIntGrid">{[
        ["G", "#4285F4", "Gmail", "OAuth connect", "Your real mailbox, synced read-only. New mail lands in the Inbox in about a minute — triaged, deduped, and owned."],
        ["O", "#0072C6", "Microsoft Outlook", "OAuth connect", "Microsoft 365 mailboxes sync exactly the same way. One business inbox, whatever your team runs."],
        ["qb", "#2CA01C", "Intuit QuickBooks", "Sync", "Invoices and payments land in QuickBooks Online automatically — the customer is created if needed."],
        ["S", "#635BFF", "Stripe", "Payments", "Deposits and invoice payments online. With Connect, client money lands in the client's own account."],
        ["T", "#E01E37", "Twilio", "SMS", "Text follow-ups and missed-call text-back — a customer who can't reach you gets a text in seconds."],
        ["R", "#101613", "Resend", "Email", "Proposals, invoices, and reminders sent on infrastructure that actually lands in the inbox."],
        ["#", "#611F69", "Slack", "Notifications", "Approvals and queue alerts where your team already talks — nothing important buried in email."],
        ["</>", "#0E5C3A", "Webhooks + REST API", "Developers", "Signed event webhooks and a full API. Won jobs hand off to your platform with acknowledgment tracking."],
            ].map((c, i) => (<div className="nwInt" key={i}><div className="nwIntTop"><span className="nwIntGlyph" style={{ background: c[1] }}>{c[0]}</span><span className="nwIntStatus">{c[3]}</span></div><b>{c[2]}</b><p>{c[4]}</p></div>))}</div>
    </section>
    <section className="nwSec" id="how">
      <p className="nwKick">How it works</p>
      <h2 className="nwH2">Live in one afternoon</h2>
      <div className="nwSteps">
        <div className="nwStep"><span>1</span><b>Connect your mailbox</b><p>Gmail or Outlook, read-only. Years of buried requests surface in minutes — triaged, deduped, and scored before you've finished your coffee.</p></div>
        <div className="nwStep"><span>2</span><b>Bring the backlog</b><p>Import the spreadsheet, set your price book, pick your templates. The queue lines everything up: owner, next step, due time.</p></div>
        <div className="nwStep"><span>3</span><b>Approve from your phone</b><p>The agent drafts, chases, and organizes. You approve what customers see — and watch the backlog hit zero.</p></div>
      </div>
    </section>
    <section className="nwSec" id="compare">
      <p className="nwKick">Compare</p>
      <h2 className="nwH2">Built for the business Salesforce forgot</h2><p className="swSub">No six-month implementation. No per-seat tax on the crew doing the work.</p>
      <div className="nwCmp"><table>
        <thead><tr><th>Capability</th><th>Workpile</th><th>Salesforce</th><th>Spreadsheets + inbox</th></tr></thead>
        <tbody>{[
          ["Price for a 5-person office", "$119/mo, everything in", "$400+/mo before add-ons", "\"Free\" — paid in lost leads"],
          ["Live in", "One afternoon, guided", "Weeks + a consultant", "Never quite"],
          ["AI that works the backlog", "Included, approval-gated", "Einstein — enterprise tier", "You, at 11pm"],
          ["Proposals from your price book", "Built in", "CPQ add-on $$$$", "Word docs & hope"],
          ["Missed-call text-back", "Built in", "Integration project", "Missed"],
          ["Inspections with real standards", "13 built in", "Custom build", "Paper forms in a truck"],
        ].map((r, i) => (<tr key={i}><td><b>{r[0]}</b></td><td className="me">{r[1]}</td><td>{r[2]}</td><td>{r[3]}</td></tr>))}</tbody>
      </table></div>
    </section>
    <section className="nwSec calcSec">
      <h2 className="nwH2">Do the math on your backlog</h2>
      <p className="swSub">Your numbers, one conservative assumption: a third of the leads that never got a real follow-up were winnable.</p>
      <div className="calcCard">
        <div className="calcSliders">
          <div className="calcRow"><label>New leads a month <output>{calc.leads}</output></label><input type="range" min={5} max={200} step={5} value={calc.leads} onChange={e => setCalc({ ...calc, leads: +e.target.value })} /></div>
          <div className="calcRow"><label>Average job value <output>${calc.job.toLocaleString()}</output></label><input type="range" min={300} max={15000} step={100} value={calc.job} onChange={e => setCalc({ ...calc, job: +e.target.value })} /></div>
          <div className="calcRow"><label>Your close rate <output>{calc.rate}%</output></label><input type="range" min={5} max={60} step={1} value={calc.rate} onChange={e => setCalc({ ...calc, rate: +e.target.value })} /></div>
          <p className="calcAssume">Slow follow-up is the leak this measures — the first responder wins the job most of the time. Drag the sliders to your real numbers.</p>
        </div>
        <div className="calcOut">
          <span>Walking out the door</span>
          <b>${Math.round(calc.leads / 3 * (calc.rate / 100) * calc.job).toLocaleString()}/mo</b>
          <p>That's ${Math.round(calc.leads / 3 * (calc.rate / 100) * calc.job * 12).toLocaleString()} a year in winnable work that never got a follow-up. Pro is $119/mo — a single saved job (${calc.job.toLocaleString()}) covers about {Math.max(1, Math.round(calc.job / 119))} months of it.</p>
        </div>
      </div>
    </section>
    <section className="nwSec alt" id="pricing">
      <p className="nwKick">Pricing</p>
      <h2 className="nwH2">Per workspace. 30 days free. No card.</h2>
      <p className="nwSub">Trials start on Pro. Field crew on the roster never cost a seat, and hitting your request allowance never blocks a new lead from coming in.</p>
      <div className="nwToggle"><button className={annual ? "on" : ""} onClick={() => setAnnual(true)}>Billed annually — save ~20%</button><button className={!annual ? "on" : ""} onClick={() => setAnnual(false)}>Monthly</button></div>
      <div className="nwPriceGrid">{plans.map((p, i) => (<div className={"nwPrice" + (i === 1 ? " hot" : "")} key={i}>{i === 1 ? <span className="nwPop">Most popular</span> : null}<b className="nwPriceName">{p[0]}</b><span className="nwPriceTag">{p[1]}</span><div className="nwAmt">${annual ? p[2] : p[3]}<span>/mo, billed {annual ? "annually" : "monthly"}</span></div><ul>{p[4].map((f, j) => (<li key={j}>{f}</li>))}</ul><button className={i === 1 ? "nwBtnSolid lg full" : "nwBtnGhost lg full"} onClick={onRegister}>Start free</button></div>))}</div>
      <p className="nwNote">Need more — multiple locations, custom limits, a DPA review? <b>Enterprise</b> is a conversation, not a checkout. Every plan: cancel anytime, export everything.</p>
    </section>
    <section className="nwTrust"><div className="nwTrustIn">
      <div><b>✦ Approval-gated AI</b><span>Nothing a customer sees sends without your OK or your standing rules.</span></div>
      <div><b>👁 Read-only mailbox sync</b><span>We read and organize. We never write to, move, or delete your mail.</span></div>
      <div><b>📤 Your data stays yours</b><span>Full workspace export in open formats, anytime — leaving should be boring.</span></div>
      <div><b>✕ No hostage pricing</b><span>Cancel anytime. No per-seat tax on the crew doing the actual work.</span></div>
    </div></section>
    <section className="nwSec" id="faq">
      <p className="nwKick">FAQ</p>
      <h2 className="nwH2">Straight answers</h2><p className="swSub">The things owners actually ask before they trust a system with their backlog.</p>
      <div className="nwFaqs">{faqs.map((f, i) => (<div className="nwFaq" key={i}><b>{f[0]}</b><p>{f[1]}</p></div>))}</div>
    </section>
    <section className="nwCta"><div className="fpCtaGrid"><div className="fpCtaTx"><h2>Your backlog is costing you jobs tonight.</h2><p>Start the free Pro trial, finish setup with the wizard, and wake up to a queue that's already moving.</p><button className="nwBtnPaper lg" onClick={onRegister}>Get started ↗</button><div className="swCtaStats"><span><b>0</b>leads left behind</span><span><b>Same day</b>proposals out</span><span><b>30 days</b>free on Pro</span></div></div></div></section>
    <footer className="nwFoot"><div className="nwFootIn"><Logo /><p>Turn every opportunity into accountable work.</p><div className="nwNavCtas"><button className="nwBtnGhost" onClick={onLogin}>Sign in</button><button className="nwBtnSolid" onClick={onRegister}>Start free</button></div></div><div className="nwFootCols"><div><b>Product</b><a href="#tour">Work Queue</a><a href="#tour">Copilot</a><a href="#tour">Proposals</a><a href="#tour">Inspections</a><a href="#pricing">Pricing</a></div><div><b>Company</b><a href="#how">How it works</a><a href="#compare">Compare</a><a href="#faq">FAQ</a></div><div><b>Legal</b><a href="/terms">Terms</a><a href="/privacy">Privacy</a><a href="/dpa">DPA</a></div></div><div className="nwFootBar"><span>© 2026 Workpile</span><span>Every lead worked. Every dollar accounted for.</span></div></footer>
  </div>);
}

function Landing({ onAuth }: any) {
  const qs = new URLSearchParams(location.search);
  const [mode, setMode] = useState<"home" | "login" | "register" | "forgot" | "reset">(qs.get("reset") ? "reset" : "home");
  const [resetToken] = useState(qs.get("reset") || ""); const [authNote, setAuthNote] = useState("");
  useEffect(() => { const v = qs.get("verify"); if (v) { api("/api/auth/verify", { method: "POST", body: { token: v } }).then(() => { setAuthNote("Email verified \u2713 \u2014 sign in to continue."); setMode("login"); }).catch(() => { setAuthNote("That verification link is invalid or expired."); setMode("login"); }); } }, []);
  const [social, setSocial] = useState<any>(null);
  useEffect(() => { api("/api/auth/social/status").then(setSocial).catch(() => {}); }, []);
  useEffect(() => { const ae = qs.get("auth_error"); if (ae) { setMode("login"); setErr(({ state_mismatch: "That sign-in attempt expired or didn't match — please try again.", email_unverified: "Your provider didn't verify that email address, so it can't be used to sign in.", cancelled: "Sign-in was cancelled.", account_disabled: "This account has been disabled.", not_configured: "That sign-in option isn't set up yet — use your email and password.", unknown_provider: "Unknown sign-in option." } as any)[ae] || "Social sign-in didn't complete — use your email and password."); history.replaceState({}, "", "/app"); } }, []);
  const [f, setF] = useState<any>({ name: "", email: "", password: "", business_name: "" });
  const [err, setErr] = useState("");
  const [showPw, setShowPw] = useState(false); const [remember, setRemember] = useState(true); const [mfa, setMfa] = useState<any>(null); const [mfaCode, setMfaCode] = useState("");
  const pwScore = Math.min(4, (f.password.length >= 8 ? 1 : 0) + (/[a-z]/.test(f.password) && /[A-Z]/.test(f.password) ? 1 : 0) + (/\d/.test(f.password) ? 1 : 0) + (/[^A-Za-z0-9]/.test(f.password) ? 1 : 0)); const pwLabel = ["Too short", "Weak", "Fair", "Good", "Strong"][pwScore];
  const submit = async () => { try { setErr(""); const r = mode === "register" ? await api("/api/auth/register", { method: "POST", body: f }) : await api("/api/auth/login", { method: "POST", body: { email: f.email, password: f.password } }); if (r && r.mfa_required) { setMfa(r); return; } onAuth(r.user); } catch (e: any) { setErr(e.message); } };
  if (mode !== "home") return (<div className="a2Stage"><div className="a2Card">
    <div className="a2Left">
      <div className="a2Logo" onClick={() => setMode("home")} title="Back to site"><Logo /></div>
      <div className="a2Body">
      {mode === "forgot" && <><h1 className="a2H1">Reset your password</h1><p className="a2Sub">We'll email you a one-hour reset link.</p>{authNote && <div className="ok" style={{ margin: "18px 0 0" }}>{authNote}</div>}
        <div style={{ marginTop: 26 }}><label className="a2Lbl">Work email</label><input value={f.email} onChange={e => setF({ ...f, email: e.target.value })} placeholder="you@company.com" />
        <button className="btn a2Cta" onClick={async () => { const r = await api("/api/auth/forgot", { method: "POST", body: { email: f.email } }).catch((e: any) => ({ error: e.message })); if (r.reset_url) setAuthNote("Test mode (no email provider configured): use this link \u2014 " + r.reset_url); else setAuthNote(r.error ? r.error : "If that email has an account, a reset link is on its way."); }}>Send reset link \u2192</button>
        <p className="a2Switch"><a href="#" onClick={e => { e.preventDefault(); setMode("login"); }}>Back to sign in</a></p></div></>}
      {mode === "reset" && <><h1 className="a2H1">Choose a new password</h1><p className="a2Sub">Make it at least 8 characters.</p>{authNote && <div className="ok" style={{ margin: "18px 0 0" }}>{authNote}</div>}{err && <div className="err" style={{ marginTop: 14 }}>{err}</div>}
        <div style={{ marginTop: 26 }}><label className="a2Lbl">New password</label><div className="a2Field"><input type={showPw ? "text" : "password"} value={f.password} onChange={e => setF({ ...f, password: e.target.value })} placeholder={mode === "register" || mode === "reset" ? "8+ characters" : "Your password"} /><span className="a2Eye" onClick={() => setShowPw(!showPw)}>{showPw ? "Hide" : "Show"}</span></div>{f.password && <div className="a2Str">{[1, 2, 3, 4].map(i => <i key={i} className={pwScore >= i ? "on" : ""} />)}<em>{pwLabel}</em></div>}
        <button className="btn a2Cta" onClick={async () => { try { await api("/api/auth/reset", { method: "POST", body: { token: resetToken, password: f.password } }); setAuthNote("Password updated \u2014 sign in with it now."); setMode("login"); history.replaceState({}, "", "/app"); } catch (e: any) { setErr(e.message); } }}>Update password</button></div></>}
      {mfa && <><h1 className="a2H1">Two-factor check</h1>
      <p className="a2Sub">Enter the 6-digit code from your authenticator app.</p>
      {err && <div className="err" style={{ marginTop: 14 }}>{err}</div>}
      <div style={{ marginTop: 26 }}><label className="a2Lbl">Authenticator code</label><input value={mfaCode} onChange={e => setMfaCode(e.target.value)} placeholder="123456" inputMode="numeric" autoFocus /></div>
      <button className="btn a2Cta" onClick={async () => { try { setErr(""); const r = await api("/api/auth/mfa/verify", { method: "POST", body: { pending: mfa.pending, code: mfaCode } }); onAuth(r.user); } catch (e: any) { setErr(e.message); } }}>Verify & sign in →</button>
      <p className="a2Sub" style={{ marginTop: 12 }}><a href="#" onClick={e => { e.preventDefault(); setMfa(null); setMfaCode(""); }}>← Back to sign in</a></p></>}
      {mode !== "forgot" && mode !== "reset" && !mfa && <><h1 className="a2H1">{mode === "register" ? "Create Account" : "Welcome Back"}</h1>
      <p className="a2Sub">{mode === "register" ? "Start your 30-day free trial. No card required." : "Enter your email and password to access your account."}</p>{authNote && mode === "login" && <div className="ok" style={{ margin: "18px 0 0" }}>{authNote}</div>}
      {err && <div className="err" style={{ marginTop: 14 }}>{err}</div>}
      <div style={{ marginTop: 26 }}>
      {mode === "register" && <><label className="a2Lbl">Your name</label><input value={f.name} onChange={e => setF({ ...f, name: e.target.value })} placeholder="Jordan Ellis" /></>}
        <label className="a2Lbl">Work email</label><input value={f.email} onChange={e => setF({ ...f, email: e.target.value })} placeholder="you@company.com" />
      <label className="a2Lbl">Password</label><div className="a2Field"><input type={showPw ? "text" : "password"} value={f.password} onChange={e => setF({ ...f, password: e.target.value })} placeholder={mode === "register" || mode === "reset" ? "8+ characters" : "Your password"} /><span className="a2Eye" onClick={() => setShowPw(!showPw)}>{showPw ? "Hide" : "Show"}</span></div>
      {mode === "register" && f.password && <div className="a2Str">{[1, 2, 3, 4].map(i => <i key={i} className={pwScore >= i ? "on" : ""} />)}<em>{pwLabel}</em></div>}
      {mode === "login" && <div className="a2Row"><span className="a2Check" onClick={() => setRemember(!remember)}><span className="a2Box">{remember ? "\u2713" : ""}</span> Remember me</span><a href="#" onClick={e => { e.preventDefault(); setMode("forgot"); }}>Forgot your password?</a></div>}
      <button className="btn a2Cta" onClick={submit}>{mode === "register" ? "Create my workspace \u2192" : "Sign in \u2192"}</button>
      {social && (social.google || social.microsoft) && <>
        <div className="a2Div"><i /><span>Or continue with</span><i /></div>
        <div style={{ display: "flex", gap: 10 }}>
          {social.google && <a style={{ flex: 1, height: 48, display: "flex", alignItems: "center", justifyContent: "center", gap: 10, background: "#1A73E8", border: "1px solid #1A73E8", borderRadius: 10, color: "#fff", fontWeight: 600, fontSize: 14.5, textDecoration: "none", boxSizing: "border-box" }} href="/api/auth/social/google/start"><span style={{ width: 28, height: 28, borderRadius: 7, background: "#fff", display: "inline-flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}><svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.1H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 8 3l5.7-5.7C34.3 6.1 29.3 4 24 4 13 4 4 13 4 24s9 20 20 20 20-9 20-20c0-1.3-.1-2.6-.4-3.9z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 8 3l5.7-5.7C34.3 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.1H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C36.9 39.2 44 34 44 24c0-1.3-.1-2.6-.4-3.9z"/></svg></span>Google</a>}
          {social.microsoft && <a style={{ flex: 1, height: 48, display: "flex", alignItems: "center", justifyContent: "center", gap: 10, background: "#2F2F2F", border: "1px solid #2F2F2F", borderRadius: 10, color: "#fff", fontWeight: 600, fontSize: 14.5, textDecoration: "none", boxSizing: "border-box" }} href="/api/auth/social/microsoft/start"><span style={{ width: 28, height: 28, borderRadius: 7, background: "#fff", display: "inline-flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}><svg width="17" height="17" viewBox="0 0 23 23" aria-hidden="true"><path fill="#f35325" d="M1 1h10v10H1z"/><path fill="#81bc06" d="M12 1h10v10H12z"/><path fill="#05a6f0" d="M1 12h10v10H1z"/><path fill="#ffba08" d="M12 12h10v10H12z"/></svg></span>Microsoft</a>}
        </div>
      </>}
      <p className="a2Switch">{mode === "register" ? <>Already have an account? <a href="#" onClick={e => { e.preventDefault(); setMode("login"); }}>Sign in</a></> : <>Don't have an account? <a href="#" onClick={e => { e.preventDefault(); setMode("register"); }}>Register now</a></>}</p>
      </div></>}
      </div>
        <div className="a2Foot"><span>Copyright &copy; 2026 Workpile</span><span className="a2FootR">Privacy Policy&nbsp;&nbsp;&middot;&nbsp;&nbsp;Terms</span></div>
</div>
    {mode === "register" ? <div className="a2Panel"><h2>Your backlog, working itself down from day one.</h2><p className="a2Lede">Import the pile you already have. Workpile triages, prices and drafts — you approve, it executes.</p>
      <div className="a2Collage"><div className="a2Ui a2Main"><div className="a2UiHead"><span>Getting started</span><b>4 of 5</b></div>
      {[["Business profile & sender email", "Done", ""], ["Services & price book", "Done", ""], ["Connect Gmail or Outlook", "Done", ""], ["Import your first leads", "Up next", "wait"]].map(([t, p, w]) => <div className="a2UiRow" key={t}><span className={"a2Dot" + (w ? " amber" : "")} />{t}<span className={"a2Pill" + (w ? " wait" : "")} style={{ marginLeft: "auto" }}>{p}</span></div>)}
      </div><div className="a2Ui a2Float"><div className="a2UiHead"><span>This week</span></div><div className="a2RingRow"><svg width="58" height="58" viewBox="0 0 58 58"><circle cx="29" cy="29" r="24" fill="none" stroke="#E4EAE5" strokeWidth="7" /><circle cx="29" cy="29" r="24" fill="none" stroke="#22C55E" strokeWidth="7" strokeLinecap="round" strokeDasharray="150.8" strokeDashoffset="40" transform="rotate(-90 29 29)" /></svg><div className="a2RingTx"><b>27 hrs</b><span>saved by automation, weekly</span></div></div><div className="a2Mini"><i className="ap">See brief</i><i className="rv">Queue</i></div></div>
      <div className="a2Toast" style={{ marginTop: 16 }}><span className="a2Tic" style={{ background: "#DCFCE7" }}>✍</span><div><b>Proposal signed — deposit received</b><span>E-signed online · $500 deposit paid by card</span></div><time>2m</time></div>
      <div className="a2Toast a2T2"><span className="a2Tic" style={{ background: "#F3E8FF" }}>⭐</span><div><b>New 5-star review</b><span>Requested automatically when the invoice cleared</span></div><time>1h</time></div>
      </div></div> : <div className="a2Panel"><h2>Effortlessly run your team and operations.</h2><p className="a2Lede">Sign in to your Revenue Execution OS — every lead, proposal and job in one accountable queue.</p>
      <div className="a2Collage"><div className="a2Ui a2Main"><div className="a2UiHead"><span>Open pipeline</span><b>$218,400</b></div>
      {[["Asbestos Survey — Office Complex", "Approved", "", "$12,400"], ["Tank Removal — Retail Plaza", "Signed", "", "$38,750"], ["Groundwater Study — Municipal Site", "In review", "wait", "$21,900"], ["Tank Cleaning — Industrial Facility", "Approved", "", "$9,860"]].map(([t, p, w, a]) => <div className="a2UiRow" key={t}><span className={"a2Dot" + (w ? " amber" : "")} />{t}<span className={"a2Pill" + (w ? " wait" : "")}>{p}</span><span className="a2Amt">{a}</span></div>)}
      </div><div className="a2Ui a2Float"><div className="a2UiHead"><span>Approvals</span></div><div className="a2RingRow"><svg width="58" height="58" viewBox="0 0 58 58"><circle cx="29" cy="29" r="24" fill="none" stroke="#E4EAE5" strokeWidth="7" /><circle cx="29" cy="29" r="24" fill="none" stroke="#0E5C3A" strokeWidth="7" strokeLinecap="round" strokeDasharray="150.8" strokeDashoffset="12.5" transform="rotate(-90 29 29)" /></svg><div className="a2RingTx"><b>91.7%</b><span>first-pass approval rate</span></div></div><div className="a2Mini"><i className="ap">Approve</i><i className="rv">Review</i></div></div>
      <div className="a2Toast" style={{ marginTop: 16 }}><span className="a2Tic" style={{ background: "#E0F2FE" }}>📞</span><div><b>Missed call — text-back sent</b><span>Auto-replied in 38 seconds · callback booked 2:30 PM</span></div><time>now</time></div>
      <div className="a2Toast a2T2"><span className="a2Tic" style={{ background: "#FEF3C7" }}>📍</span><div><b>Site visit — tomorrow 9:00 AM</b><span>Crew assigned · readiness checklist complete</span></div><time>9:00</time></div>
      </div></div>}
  </div></div>);
  const FEATS: [string, string, string][] = [
    ["🧹", "Backlog Clear", "Import or sync years of piled-up leads. AI triages, dedupes, scores, and buckets them hot / warm / stale with a projected clear date."],
    ["✅", "One-Tap Approvals", "Only complete packets reach you — contact, scope, site visit, PM, price-book pricing verified by the Completeness Gate. Approve in 10 seconds."],
    ["📄", "Generative Proposals", "Proposals drafted from your templates and your price book. Never an invented number; below-floor pricing flags itself."],
    ["🤖", "AI Operations", "Lead scoring, duplicate archiving, spam filtering, round-robin auto-assignment, stale-lead reactivation, and a 6 AM Morning Brief."],
    ["🔁", "Final Outcome Handoff", "Won becomes a project in your own platform — pull API, signed webhooks, acknowledgment tracking. Lost, no-response, and N/A delivered too."],
    ["📈", "Demand Gap", "See the services customers keep asking for that you don't sell yet, clustered and valued from your own lost leads."],
    ["✍", "E-Sign + Deposits", "Signed proposal links with ESIGN evidence certificates, and deposit collection via Stripe the moment they sign."],
    ["🏢", "Multi-Business Ready", "Multiple workspaces under one login, per-business price books, teams, and roles. Owners see everything; staff see their work."],
  ];
  return (<SiteHome onLogin={() => setMode("login")} onRegister={() => setMode("register")} onEmail={(em: string) => { setF({ ...f, email: em }); setMode("register"); }} />);
}

function RichText({ value, onChange, minH }: any) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { if (ref.current && ref.current.innerHTML !== value) ref.current.innerHTML = value || ""; }, []);
  const cmd = (c: string, v?: string) => { document.execCommand(c, false, v); ref.current?.focus(); };
  const insert = (t: string) => { document.execCommand("insertText", false, t); ref.current?.focus(); };
  return (<div>
    <div className="rowflex" style={{ gap: 4, marginBottom: 4 }}>
      <button type="button" className="btn ghost small" onClick={() => cmd("bold")}><b>B</b></button>
      <button type="button" className="btn ghost small" onClick={() => cmd("italic")}><i>I</i></button>
      <button type="button" className="btn ghost small" onClick={() => cmd("underline")}><u>U</u></button>
      <button type="button" className="btn ghost small" onClick={() => cmd("formatBlock", "h3")}>Heading</button>
      <button type="button" className="btn ghost small" onClick={() => cmd("insertUnorderedList")}>• List</button>
      <button type="button" className="btn ghost small" onClick={() => { const u = prompt("Image URL (https://…)"); if (u) { cmd("insertHTML", `<img src="${u.replaceAll('"', "")}" style="max-width:100%">`); onChange(ref.current?.innerHTML || ""); } }}>URL</button>
      <button type="button" className="btn ghost small" onClick={() => { const inp = document.createElement("input"); inp.type = "file"; inp.accept = "image/*"; inp.onchange = () => { const f = inp.files?.[0]; if (!f) return; const img = new Image(); img.onload = () => { const c = document.createElement("canvas"); const sc = Math.min(1, 900 / img.width); c.width = Math.round(img.width * sc); c.height = Math.round(img.height * sc); c.getContext("2d")?.drawImage(img, 0, 0, c.width, c.height); cmd("insertHTML", `<img src="${c.toDataURL("image/jpeg", 0.82)}" style="max-width:100%">`); onChange(ref.current?.innerHTML || ""); }; img.src = URL.createObjectURL(f); }; inp.click(); }}>Upload</button>
      <span className="muted" style={{ marginLeft: 6 }}>Insert:</span>
      {["{customer}", "{service}", "{total}", "{date}", "{ref}", "{business}", "{location}"].map(f => <button type="button" key={f} className="btn ghost small" onClick={() => insert(f)}>{f}</button>)}
    </div>
    <div ref={ref} contentEditable suppressContentEditableWarning className="richtext" style={{ minHeight: minH || 110 }} onBlur={() => onChange(ref.current?.innerHTML || "")} />
  </div>);
}

// v79 — the numbered proposal section library: templates compose these by number.
function SectionLibraryManager() {
  const [lib, setLib] = useState<any[]>([]); const [editId, setEditId] = useState(""); const [draft, setDraft] = useState<any>(null); const [msg, setMsg] = useState("");
  const load = () => { api("/api/template-sections").then((l: any) => setLib(Array.isArray(l) ? l : [])).catch(() => {}); };
  useEffect(load, []);
  const save = async () => { if (!draft) return; try { if (draft.id) await api("/api/template-sections/" + draft.id, { method: "PATCH", body: draft }); else await api("/api/template-sections", { method: "POST", body: draft }); setEditId(""); setDraft(null); setMsg("Section saved ✓"); load(); } catch (e: any) { setMsg(e.message); } };
  return <div style={{ marginTop: 22 }}><h3>Proposal section library</h3>
    <p className="muted">Your numbered building blocks. Each template picks the sections it needs — by number — in the order they should print: header → line items → your sections → terms → footer. Edit the words once here and every NEW proposal uses them; proposals already issued keep the sections they were built with.</p>
    {msg && <div className="ok">{msg}</div>}
    {lib.map((sec: any) => <div key={sec.id} style={{ borderBottom: "1px solid #eef2f7", padding: "8px 0" }}>
      <div className="rowflex"><b style={{ color: "#0E5C3A", minWidth: 86 }}>Section {sec.number}</b><b style={{ flex: 1 }}>{sec.title}</b>
      <button className="btn ghost small" onClick={() => { setEditId(sec.id); setDraft({ id: sec.id, number: sec.number, title: sec.title, body_html: sec.body_html || "" }); }}>Edit</button>
      <button className="btn ghost small" onClick={async () => { if (!confirm(`Delete Section ${sec.number} — ${sec.title}? Templates that use it will simply skip it.`)) return; await api("/api/template-sections/" + sec.id, { method: "DELETE" }); load(); }}>Delete</button></div>
      {editId === sec.id && draft && <div style={{ marginTop: 8 }}>
        <div className="rowflex"><label className="f" style={{ width: 110 }}>Number<input type="number" value={draft.number} onChange={e => setDraft({ ...draft, number: Number(e.target.value) || 0 })} /></label>
        <label className="f" style={{ flex: 1 }}>Title<input value={draft.title} onChange={e => setDraft({ ...draft, title: e.target.value })} /></label></div>
        <RichText value={draft.body_html} onChange={(v: string) => setDraft({ ...draft, body_html: v })} />
        <div className="rowflex" style={{ marginTop: 6 }}><button className="btn small" onClick={save}>Save section</button><button className="btn ghost small" onClick={() => { setEditId(""); setDraft(null); }}>Cancel</button></div>
      </div>}
    </div>)}
    {editId === "new" && draft ? <div style={{ marginTop: 10 }}>
      <div className="rowflex"><label className="f" style={{ width: 110 }}>Number<input type="number" value={draft.number} onChange={e => setDraft({ ...draft, number: Number(e.target.value) || 0 })} /></label>
      <label className="f" style={{ flex: 1 }}>Title<input value={draft.title} onChange={e => setDraft({ ...draft, title: e.target.value })} /></label></div>
      <RichText value={draft.body_html} onChange={(v: string) => setDraft({ ...draft, body_html: v })} />
      <div className="rowflex" style={{ marginTop: 6 }}><button className="btn small" onClick={save}>Add section</button><button className="btn ghost small" onClick={() => { setEditId(""); setDraft(null); }}>Cancel</button></div>
    </div> : <button className="btn ghost small" style={{ marginTop: 10 }} onClick={() => { const next = (lib.reduce((m: number, x: any) => Math.max(m, x.number || 0), 0) || 0) + 1; setEditId("new"); setDraft({ number: next, title: "", body_html: "" }); }}>+ Add section</button>}
  </div>;
}
function DocTemplatesEditor() {
  const [list, setList] = useState<any[]>([]); const [selId, setSelId] = useState(""); const [form, setForm] = useState<any>(null);
  const [head, setHead] = useState<any>(null); const [msg, setMsg] = useState(""); const [showPrev, setShowPrev] = useState(false);
  const [kind, setKind] = useState("proposal");
  const formOf = (t: any) => ({ name: t.name, intro_html: t.intro_html, terms_html: t.terms_html, footer: t.footer, include_logo: !!t.include_logo, applies_to: t.applies_to || "", sections: (() => { try { const v = JSON.parse(t.sections || "[]"); return Array.isArray(v) ? v : []; } catch { return []; } })() });
  const load = async (keep?: string, k?: string) => { const l = await api("/api/doc-templates").catch(() => []); setList(l); const kk = k || kind; const fl = l.filter((t: any) => (t.kind || "proposal") === kk); const pick = fl.find((t: any) => t.id === (keep || selId)) || fl.find((t: any) => t.is_default) || fl[0]; if (pick) { setSelId(pick.id); setForm(formOf(pick)); } };
  const switchKind = (k: string) => { setKind(k); const fl = list.filter((t: any) => (t.kind || "proposal") === k); const pick = fl.find((t: any) => t.is_default) || fl[0]; if (pick) { setSelId(pick.id); setForm(formOf(pick)); } };
  const [svcs, setSvcs] = useState<any[]>([]);
  const [lib, setLib] = useState<any[]>([]); const [addPick, setAddPick] = useState("");
  useEffect(() => { load(); api("/api/proposal-template").then(setHead).catch(() => {}); api("/api/services").then(setSvcs).catch(() => {}); api("/api/template-sections").then((l: any) => setLib(Array.isArray(l) ? l : [])).catch(() => {}); }, []);
  const sel = list.find(t => t.id === selId);
  const sample = (h: string) => String(h || "").replaceAll("{customer}", "Angela Ruiz").replaceAll("{service}", "Mold remediation").replaceAll("{total}", "$4,800.00").replaceAll("{date}", "Nov 10, 2026").replaceAll("{ref}", "PROP-1001").replaceAll("{business}", head?.company || "Your Company").replaceAll("{location}", "Bay Shore, NY");
  const pickFile = (cb: (d: string) => void, maxW = 480) => { const inp = document.createElement("input"); inp.type = "file"; inp.accept = "image/*"; inp.onchange = () => { const f = inp.files?.[0]; if (!f) return; const img = new Image(); img.onload = () => { const c = document.createElement("canvas"); const sc = Math.min(1, maxW / img.width); c.width = Math.round(img.width * sc); c.height = Math.round(img.height * sc); c.getContext("2d")?.drawImage(img, 0, 0, c.width, c.height); cb(c.toDataURL("image/png")); }; img.src = URL.createObjectURL(f); }; inp.click(); };
  if (!form || !head) return <p className="muted">Loading templates…</p>;
  return (<div>
    <h3 style={{ marginTop: 0 }}>Document templates — proposals & invoices</h3>
    <div className="rowflex" style={{ marginBottom: 10 }}><button className={`chip ${kind === "proposal" ? "on" : ""}`} onClick={() => switchKind("proposal")}>Proposal templates</button><button className={`chip ${kind === "invoice" ? "on" : ""}`} onClick={() => switchKind("invoice")}>Invoice templates</button><span className="muted">{kind === "invoice" ? "The default invoice template renders on every invoice — the pay page, the DOCX and the packet bundle." : "Proposals pick a template when they're built; the default preselects."}</span></div>
    <p className="muted">Every proposal picks a template when it's built — different words for a homeowner, a school district, or a government bid. The header (company, logo) is shared; intro, terms, and footer live on each template. Printouts, DOCX, and the customer's sign page all render the chosen template.</p>
    {msg && <div className="ok">{msg}</div>}
    <div className="card" style={{ background: "#f8fafc" }}><b>Company header & logo (shared by all templates)</b>
      <div className="formgrid" style={{ marginTop: 8 }}>
        <div><label className="f">Company name</label><input value={head.company || ""} onChange={e => setHead({ ...head, company: e.target.value })} /></div>
        <div><label className="f">Tagline</label><input value={head.tagline || ""} onChange={e => setHead({ ...head, tagline: e.target.value })} /></div>
        <div><label className="f">Contact line</label><input value={head.contact_line || ""} onChange={e => setHead({ ...head, contact_line: e.target.value })} /></div>
        <div><label className="f">Address line</label><input value={head.address || ""} onChange={e => setHead({ ...head, address: e.target.value })} /></div>
      </div>
      <div className="rowflex" style={{ marginTop: 10 }}>{head.logo ? <img src={head.logo} alt="logo" style={{ maxHeight: 54, maxWidth: 200, border: "1px solid #e5e7eb", borderRadius: 6, padding: 4, background: "#fff" }} /> : <span className="muted">No logo yet</span>}
        <button className="btn ghost small" onClick={() => pickFile(d => setHead({ ...head, logo: d }))}>{head.logo ? "Replace logo" : "Upload logo"}</button>
        {head.logo && <button className="btn ghost small" onClick={() => setHead({ ...head, logo: null })}>Remove</button>}
        <button className="btn small" onClick={async () => { const r = await api("/api/proposal-template", { method: "PUT", body: { company: head.company, tagline: head.tagline, contact_line: head.contact_line, address: head.address, intro_html: head.intro_html || "", terms_html: head.terms_html || "", footer: head.footer || "", logo_data: head.logo ?? null } }); setHead(r); setMsg("Header & logo saved ✓"); }}>Save header & logo</button></div>
    </div>
    <div className="rowflex" style={{ margin: "14px 0 8px" }}>
      {list.filter((t: any) => (t.kind || "proposal") === kind).map(t => <button key={t.id} className={`chip ${selId === t.id ? "on" : ""}`} onClick={() => { setSelId(t.id); setForm(formOf(t)); }}>{t.name}{t.is_default ? " ⭐ default" : ""}</button>)}
      <button className="btn ghost small" onClick={async () => { const t = await api("/api/doc-templates", { method: "POST", body: { name: kind === "invoice" ? "New invoice template" : "New template", kind } }); await load(t.id, kind); setMsg("Template added — make it yours and save"); }}>+ New</button>
      <button className="btn ghost small" onClick={async () => { const t = await api("/api/doc-templates", { method: "POST", body: { from_id: selId } }); await load(t.id); setMsg("Duplicated ✓"); }}>Duplicate</button>
      {list.length > 1 && <button className="btn ghost small" onClick={async () => { if (!confirm(`Delete "${sel?.name}"? Proposals already built keep the template they were built with in their history.`)) return; await api("/api/doc-templates/" + selId, { method: "DELETE" }); setSelId(""); await load(""); setMsg("Deleted ✓"); }}>Delete</button>}
    </div>
    <div className="formgrid">
      <div><label className="f">Template name</label><input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /></div>
      {kind === "proposal" && <div><label className="f">Auto-use for service (smart picker)</label><select value={form.applies_to || ""} onChange={e => setForm({ ...form, applies_to: e.target.value })}><option value="">— No auto-match (default / manual only)</option>{svcs.map((s: any) => <option key={s.id} value={s.name}>{s.name}</option>)}</select><p className="muted" style={{ marginTop: 4 }}>When a lead requests this service, this template is preselected in the proposal builder — and used by the AI drafter. Anyone can still pick a different template while composing.</p></div>}
      <div><label className="f">Logo on this template</label><label className="check" style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 8 }}><input type="checkbox" style={{ width: "auto" }} checked={!!form.include_logo} onChange={e => setForm({ ...form, include_logo: e.target.checked })} /> Print the company logo at the top</label></div>
      <div className="full"><label className="f">Intro — above the line items</label><RichText value={form.intro_html} onChange={(v: string) => setForm({ ...form, intro_html: v })} /></div>
      <div className="full"><label className="f">Terms & conditions — below the total</label><RichText value={form.terms_html} onChange={(v: string) => setForm({ ...form, terms_html: v })} /></div>
      {kind === "proposal" && <div className="full"><label className="f">Sections in this template — printed between the line items and the terms, in this order</label>
        {(form.sections || []).length === 0 && <p className="muted" style={{ margin: "2px 0 6px" }}>No sections yet — this template prints header, line items, terms, footer only. Add the numbered sections it should carry:</p>}
        {(form.sections || []).map((sid: string, ix: number) => { const sec = lib.find((x: any) => x.id === sid); return <div key={sid + ix} className="rowflex" style={{ padding: "4px 0", borderBottom: "1px dashed #E3EAE5" }}><b style={{ color: "#0E5C3A", minWidth: 86 }}>Section {sec?.number ?? "?"}</b><span style={{ flex: 1 }}>{sec?.title || "(deleted from library)"}</span>
          <button className="btn ghost small" disabled={ix === 0} onClick={() => { const arr = [...form.sections]; [arr[ix - 1], arr[ix]] = [arr[ix], arr[ix - 1]]; setForm({ ...form, sections: arr }); }}>↑</button>
          <button className="btn ghost small" disabled={ix === form.sections.length - 1} onClick={() => { const arr = [...form.sections]; [arr[ix + 1], arr[ix]] = [arr[ix], arr[ix + 1]]; setForm({ ...form, sections: arr }); }}>↓</button>
          <button className="btn ghost small" onClick={() => setForm({ ...form, sections: form.sections.filter((_: string, i: number) => i !== ix) })}>✕</button></div>; })}
        <div className="rowflex" style={{ marginTop: 6 }}><select value={addPick} onChange={e => setAddPick(e.target.value)}><option value="">Add a section…</option>{lib.filter((x: any) => !(form.sections || []).includes(x.id)).map((x: any) => <option key={x.id} value={x.id}>Section {x.number} — {x.title}</option>)}</select>
        <button className="btn ghost small" onClick={() => { if (!addPick) return; setForm({ ...form, sections: [...(form.sections || []), addPick] }); setAddPick(""); }}>+ Add</button>
        <span className="muted" style={{ fontSize: 12 }}>Manage the words in the Section library below ↓</span></div>
      </div>}
      <div className="full"><label className="f">Footer</label><input value={form.footer} onChange={e => setForm({ ...form, footer: e.target.value })} /></div>
    </div>
    <div className="rowflex" style={{ marginTop: 10 }}>
      <button className="btn" onClick={async () => { const t = await api("/api/doc-templates/" + selId, { method: "PATCH", body: form }); await load(t.id, kind); setMsg(kind === "invoice" ? "Template saved — it renders on invoices wherever this template is the default" : "Template saved — pick it when building a proposal"); }}>Save template</button>
      {!sel?.is_default && <button className="btn ghost" onClick={async () => { await api("/api/doc-templates/" + selId, { method: "PATCH", body: { is_default: true } }); await load(selId, kind); setMsg(kind === "invoice" ? "Set as THE default invoice template — every invoice now renders with it" : "Set as the default — new proposals preselect it"); }}>⭐ Make default</button>}
      <button className="btn ghost" onClick={() => setShowPrev(!showPrev)}>{showPrev ? "Hide preview" : "Preview with sample data"}</button>
    </div>
    {showPrev && <div className="printdoc" style={{ marginTop: 14, border: "1px solid #dbe4ee" }}>
      <div className="pd-head">{form.include_logo && head.logo && <img src={head.logo} alt="" style={{ maxHeight: 60, maxWidth: 220, marginBottom: 6 }} />}<div className="pd-company">{head.company}</div>{head.tagline && <div className="pd-tag">{head.tagline}</div>}{head.contact_line && <div className="pd-meta">{head.contact_line}</div>}{head.address && <div className="pd-meta">{head.address}</div>}</div>
      <h2>{kind === "invoice" ? "Invoice — Mold Testing · INV-0001" : "Proposal — Mold remediation · Q26-0001"}</h2>
      <p className="pd-meta">Prepared for: Angela Ruiz · Bay Shore, NY · Nov 10, 2026 · Template: {form.name}</p>
      <div dangerouslySetInnerHTML={{ __html: sample(form.intro_html) }} />
      <table className="pd-table"><thead><tr><th>Item</th><th>Qty</th><th>Unit price</th><th>Amount</th></tr></thead><tbody><tr><td>Mold remediation — primary bath</td><td>1</td><td>$3,900.00</td><td>$3,900.00</td></tr><tr><td>HEPA air scrubber (per day)</td><td>3</td><td>$300.00</td><td>$900.00</td></tr></tbody></table>
      <p className="pd-total">Total: $4,800.00</p>
      <h3>Terms & Conditions</h3><div dangerouslySetInnerHTML={{ __html: sample(form.terms_html) }} />
      <p className="pd-sign">Signature: ______________________________&nbsp;&nbsp;Name (print): ______________________________&nbsp;&nbsp;Date: ______________</p>
      <div className="pd-foot">{sample(form.footer)}</div>
    </div>}
  </div>);
}
function PrintStatusReport() {
  const [r, setR] = useState<any>(null); const [ws, setWs] = useState<any>(null);
  useEffect(() => { const wk = new URLSearchParams(location.search).get("week") || ""; api("/api/status-report" + (wk ? "?week=" + wk : "")).then(setR).catch(() => {}); api("/api/settings").then(x => setWs(x.workspace)).catch(() => {}); }, []);
  useEffect(() => { if (r) { const t = setTimeout(() => window.print(), 600); return () => clearTimeout(t); } }, [r]);
  if (!r) return <div className="printdoc">Loading report…</div>;
  const Row = ({ k, v }: any) => <div className="pd-row"><span>{k}</span><b>{v}</b></div>;
  return (<div className="printdoc">
    <div className="pd-head"><div><h1>{ws?.name || "Weekly Status Report"}</h1><p>Weekly Status Report — week of {r.week_of} to {r.week_to}</p></div></div>
    <h3>Pipeline</h3>
    <Row k="New leads in" v={r.new_leads} /><Row k="Backlog still open" v={`${r.backlog.open} (${money(r.backlog.pipeline_value)} in pipeline)`} />
    <Row k="Proposals created" v={`${r.proposals.count} (${money(r.proposals.value)})`} /><Row k="Won" v={`${r.won.count} (${money(r.won.value)})`} />
    <Row k="Lost / No response" v={`${r.lost.count} / ${r.no_response}`} /><Row k="Approvals" v={`${r.approvals.decided} decided · ${r.approvals.rate ?? "—"}% approved · ${r.approvals.pending} waiting`} />
    <h3>Field & Labor</h3>
    <Row k="Field reports filed" v={`${r.field_reports.filed}/${r.field_reports.expected} (${r.field_reports.pct ?? "—"}%)`} />
    <Row k="Timesheets submitted" v={`${r.timesheets.submitted}/${r.timesheets.expected} (${r.timesheets.pct ?? "—"}%)`} />
    <Row k="Labor" v={`${r.labor.hours} hours · ${money(r.labor.cost)} across ${r.labor.jobs} jobs`} />
    <Row k="Crew assignments" v={r.scheduled.assignments} />
    {(r.top_jobs || []).map((j: any, i: number) => <Row key={i} k={`· ${j.service_requested} — ${j.customer || ""}`} v={`${j.h}h / ${money(j.a)}`} />)}
    <h3>Office</h3>
    <Row k="Inbox received / cleared" v={`${r.inbox.received} / ${r.inbox.cleared} (${r.inbox.open_now} still open)`} />
    <Row k="Final outcomes undelivered" v={r.handoffs_undelivered} />
    <p className="pd-foot">Generated by Workpile from live data — no hand-kept spreadsheet.</p>
  </div>);
}

function PrintProposal({ id }: any) {
  const [d, setD] = useState<any>(null); const [err, setErr] = useState("");
  useEffect(() => { api("/api/proposals/" + id + "/document").then((r: any) => { setD(r); setTimeout(() => window.print(), 600); }).catch((e: any) => setErr(e.message || "Could not load — sign in first, then reopen this page.")); }, [id]);
  if (err) return <div style={{ padding: 40 }}><h2>Proposal</h2><p>{err}</p><p><a href="/app">Go to Workpile</a></p></div>;
  if (!d) return <div style={{ padding: 40 }}>Loading proposal…</div>;
  const t = d.template;
  return (<div className="printdoc">
    <div className="noprint" style={{ marginBottom: 16 }}><button className="btn" onClick={() => window.print()}>Print / Save as PDF</button> <button className="btn ghost" onClick={() => window.close()}>Close</button></div>
    <div className="pd-head">{t.logo && <img src={t.logo} alt="" style={{ maxHeight: 64, maxWidth: 240, marginBottom: 6 }} />}<div className="pd-company">{t.company}</div>{t.tagline && <div className="pd-tag">{t.tagline}</div>}{t.contact_line && <div className="pd-meta">{t.contact_line}</div>}{t.address && <div className="pd-meta">{t.address}</div>}</div>
    <h2>Proposal — {d.lead.service_requested} · {d.ref}</h2>{t.name && <p className="pd-meta">Template: {t.name}</p>}
    <p className="pd-meta">Prepared for: {d.contact.name} ({d.contact.email || ""} {d.contact.phone || ""}) · Location: {d.lead.location || ""} · Date: {new Date(d.proposal.created_at).toLocaleDateString()} · Version {d.proposal.version}</p>
    <div dangerouslySetInnerHTML={{ __html: t.intro_html }} />
    {d.lead.notes && <><h3>Scope</h3><p style={{ whiteSpace: "pre-wrap" }}>{d.lead.notes}</p></>}
    <table className="pd-table"><thead><tr><th>Item</th><th>Qty</th><th>Unit price</th><th>Amount</th></tr></thead><tbody>
      {d.items.map((i: any, k: number) => <tr key={k}><td>{i.name}</td><td>{i.qty || 1}</td><td>${Number(i.unit_price).toFixed(2)}</td><td>${(i.unit_price * (i.qty || 1)).toFixed(2)}</td></tr>)}
    </tbody></table>
    <p className="pd-total">Total: ${Number(d.proposal.total).toFixed(2)}</p>
    <h3>Terms & Conditions</h3><div dangerouslySetInnerHTML={{ __html: t.terms_html }} />
    <p className="pd-sign">Signature: ______________________________&nbsp;&nbsp;Name (print): ______________________________&nbsp;&nbsp;Date: ______________</p>
    <div className="pd-foot">{t.footer}</div>
  </div>);
}


// v76: the Automations tab no longer has its own bot. One AI — the loop —
// powers the navbar agent and Copilot alike; this card hands off to the
// full-window chat, and the learned card shows what that AI has picked up
// from the business on its own (it reads these facts at every run's start).
function CopilotLauncher({ go }: any) {
  const jump = (seed?: string) => { if (seed) localStorage.setItem("wp_copilot_seed", seed); go({ view: "copilot" }); };
  return (<div className="card" style={{ borderLeft: "4px solid #14532d", marginBottom: 14 }}>
    <h3 style={{ marginTop: 0 }}>Workpile Copilot — one AI, everywhere</h3>
    <p className="sub" style={{ marginTop: 0 }}>The old command box here ran on fixed rules. It's retired: the navbar agent and Copilot are the <b>same AI</b> — it plans in turns, uses every tool, remembers the conversation, learns from finished work, and can generate reports and documents as real files.</p>
    <div className="rowflex" style={{ flexWrap: "wrap" }}><button className="btn" onClick={() => jump()}>Open Copilot →</button><button className="btn ghost small" onClick={() => jump("Generate the weekly status report as a file")}>Weekly status report</button><button className="btn ghost small" onClick={() => jump("Brief me — what needs my attention today?")}>Brief me</button></div>
  </div>);
}
function LearnedCard() {
  const [facts, setFacts] = useState<any[]>([]);
  const load = () => { api("/api/agent/memories").then(setFacts).catch(() => {}); };
  useEffect(load, []);
  const SRC: Record<string, string> = { taught: "Taught by you", learned: "Learned from work", patterns: "From the data", remember_fact: "Learned from work" };
  return (<div className="card"><h3>What the agent has learned</h3>
    <p className="muted" style={{ marginTop: 0, fontSize: 13 }}>Picked up on its own — from finished runs and a daily pass over the data. The agent reads these at the start of every run. Remove anything wrong and it stops shaping the work.</p>
    {facts.length === 0 && <p className="muted">Nothing yet — facts appear here as runs finish and the daily patterns pass finds them.</p>}
    {facts.map(f => <div key={f.id} className="rowflex" style={{ padding: "6px 0", borderTop: "1px solid #eef2f7", alignItems: "flex-start" }}><span className="tinyBadge">{SRC[f.source] || f.source}</span><span style={{ flex: 1, fontSize: 13.5 }}>{f.content}</span><span className="muted" style={{ fontSize: 12 }}>{relTime(f.created_at)}</span><button className="btn ghost small" title="Forget this" onClick={async () => { await api(`/api/agent/memories/${f.id}`, { method: "DELETE" }).catch(() => {}); load(); }}>✕</button></div>)}
  </div>);
}

function AIAssistant({ go, openLead, openJob }: any) {
  const [ins, setIns] = useState<any[]>([]); const [prev, setPrev] = useState<any>(null); const [acts, setActs] = useState<any>({ dedupe: true, spam: true, score: true, assign: false });
  const [result, setResult] = useState<any>(null); const [msg, setMsg] = useState("");
  const [auto, setAuto] = useState<any>(null); const [runs, setRuns] = useState<any[]>([]);
  const loadIns = () => { api("/api/ai/insights").then(setIns).catch(() => {}); api("/api/ai/runs").then(setRuns).catch(() => {}); };
  useEffect(() => { loadIns(); api("/api/ai/automations").then(setAuto).catch(() => {}); }, []);
  const scan = async () => { setPrev(await api("/api/ai/cleanup/preview", { method: "POST", body: {} })); setResult(null); };
  const apply = async () => { const chosen = Object.entries(acts).filter(([, v]) => v).map(([k]) => k); const r = await api("/api/ai/cleanup/apply", { method: "POST", body: { actions: chosen } }); setResult(r); setPrev(null); loadIns(); };
  const actFor = (i: any) => {
    if (i.kind === "cleanup") return <button className="btn ghost small" onClick={scan}>Run cleanup scan</button>;
    if (i.kind === "assign") return <button className="btn ghost small" onClick={async () => { const r = await api("/api/ai/cleanup/apply", { method: "POST", body: { actions: ["assign"] } }); setMsg(`Auto-assigned ${r.assigned} leads round-robin ✓`); loadIns(); }}>Auto-assign now</button>;
    if (i.kind === "stale") return <button className="btn ghost small" onClick={async () => { const r = await api("/api/ai/reactivate", { method: "POST", body: {} }); setMsg(`Reactivation tasks created: ${r.tasks_created} ✓`); }}>Create tasks</button>;
    if (i.kind === "hot") return <button className="btn ghost small" onClick={() => go({ view: "leads", leads: { sort: "value" } })}>View leads</button>;
    if (i.kind === "nextstep") return <button className="btn ghost small" onClick={async () => { const r = await api("/api/ai/autofix-next-steps", { method: "POST", body: {} }); setMsg(`Next steps auto-scheduled on ${r.fixed} leads ✓`); loadIns(); }}>Auto-schedule next steps</button>;
    if (i.kind === "approvals") return <button className="btn ghost small" onClick={() => go({ view: "approvals" })}>Review approvals</button>;
    if (i.kind === "cold") return <button className="btn ghost small" onClick={async () => { const r = await api("/api/ai/nudge", { method: "POST", body: { lead_id: i.lead_id } }); setMsg(`Nudge sent by ${r.channel} (${String(r.status).replaceAll("_", " ")}) ✓`); }}>Nudge the oldest now</button>;
    return null;
  };
  const setAutoKey = async (k: string, v: boolean) => { const r = await api("/api/ai/automations", { method: "POST", body: { [k]: v } }); setAuto(r); };
  const agentLabel: Record<string, string> = { triage: "Triage", automation: "Auto-pilot", nudge: "Nudge", packet_check: "Packet check" };
  return (<div>
    <CopilotLauncher go={go} /><h2 className="pt">AI Assistant</h2><p className="sub">Agents do the chasing, sorting, and scoring — nothing customer-facing ever sends without your approval. Every action here is preview first, apply second; auto-pilot actions are logged below.</p>
    {msg && <div className="ok">{msg}</div>}
    <div className="card"><h3>Insights — what needs you today</h3>
      {ins.map((i: any, k: number) => <div className="insight" key={k}><div className="ic">{i.icon}</div><div style={{ flex: 1 }}><b>{i.title}</b><p>{i.detail}</p></div>{actFor(i)}</div>)}
      {ins.length === 0 && <p className="muted">All clear — no duplicates, no unassigned leads, nothing stale, nothing going cold. The AI is watching.</p>}</div>
    <div className="card"><h3>Auto-pilot — runs every few hours, even while you sleep</h3>
      {!auto && <p className="muted">Loading…</p>}
      {auto && <div>
        {[["auto_score", "Keep every lead scored", "Hot / warm / cold stays current as leads age and change."], ["auto_assign", "Auto-assign unassigned leads", "Round-robin to lead owners the moment a lead sits unowned."], ["auto_dedupe", "Auto-archive duplicates", "Exact phone/email matches and same-week name+service repeats — original kept, merge recorded."], ["auto_reactivate", "Auto-create reactivation tasks", "Any open lead untouched for 14+ days gets a call task for its owner."]].map(([k, lab, hint]) => <label className="check" key={k} style={{ display: "flex", gap: 8, padding: "7px 0", borderBottom: "1px solid #eef2f7" }}><input type="checkbox" style={{ width: "auto", marginTop: 2 }} checked={!!auto[k]} onChange={e => setAutoKey(k, e.target.checked)} /><span><b>{lab}</b><br /><span className="muted">{hint}</span></span></label>)}
        <div className="rowflex" style={{ marginTop: 10 }}><button className="btn ghost small" onClick={async () => { const r = await api("/api/ai/automations/run", { method: "POST", body: {} }); setMsg("Auto-pilot ran — " + JSON.stringify(r.result)); loadIns(); api("/api/ai/automations").then(setAuto).catch(() => {}); }}>Run auto-pilot now</button><span className="muted">{auto.last_automation_at ? "Last ran " + dt(auto.last_automation_at) : "Has not run yet"}</span></div>
      </div>}
    </div>
    <AutonomyCard />
    <ProviderCard />
    <PlaybookCard />
    <LearnedCard />
    <SchedulesCard />
    <AgentMetricsCard />
    <QuietHoursCard />
    <SuppressionsCard />
    <div className="card"><h3>AI Cleanup — duplicates, spam, scoring, assignment</h3>
      {!prev && !result && <button className="btn" onClick={scan}>Run cleanup scan</button>}
      {prev && <div><p><b>{prev.duplicate_count}</b> duplicates · <b>{prev.spam_count}</b> spam/invalid · <b>{prev.unassigned_count}</b> unassigned · <b>{prev.unscored_count}</b> unscored — of {num(prev.total_leads)} leads</p>
        {prev.duplicates.slice(0, 6).map((d: any) => <p className="muted" key={d.id} style={{ margin: "3px 0" }}>Duplicate: {d.name} — {d.service} (original kept)</p>)}
        {prev.spam.slice(0, 4).map((d: any) => <p className="muted" key={d.id} style={{ margin: "3px 0" }}>Spam/invalid: {d.name || "—"} — {d.service}</p>)}
        <div style={{ margin: "12px 0" }}>{[["dedupe", "Archive duplicates (original kept, merge recorded)"], ["spam", "Mark spam/invalid as Junk"], ["score", "Score every lead (hot / warm / cold)"], ["assign", "Auto-assign unassigned leads round-robin"]].map(([k, lab]) => <label className="check" key={k}><input type="checkbox" style={{ width: "auto" }} checked={acts[k]} onChange={e => setActs({ ...acts, [k]: e.target.checked })} /><span>{lab}</span></label>)}</div>
        <div className="rowflex"><button className="btn" onClick={apply}>Apply cleanup</button><button className="btn ghost" onClick={() => setPrev(null)}>Cancel</button></div></div>}
      {result && <div className="ok">Cleanup applied — {result.archived_duplicates} duplicates archived · {result.marked_spam} spam marked · {result.scored} leads scored · {result.assigned} auto-assigned. <button className="btn ghost small" onClick={scan}>Scan again</button></div>}
    </div>
    <div className="card"><h3>Recent agent activity</h3>
      {runs.map((r: any) => <p key={r.id} style={{ margin: "6px 0", borderBottom: "1px solid #eef2f7", paddingBottom: 6 }}><b>{agentLabel[r.agent] || r.agent}</b> <span className="muted">· {dt(r.created_at)}</span><br /><span className="muted">{String(r.output || "").slice(0, 220)}</span></p>)}
      {runs.length === 0 && <p className="muted">No agent runs logged yet — triage, nudges, and auto-pilot runs will appear here.</p>}</div>
    <div className="card"><h3>How the agents work</h3><p className="muted" style={{ lineHeight: 1.6 }}>Triage classifies every incoming lead (service, urgency, value band, spam) the second it lands. Scoring ranks the pile so humans call hot leads first, and every lead record carries a plain-English next-best-action from the same engine. Cleanup keeps the data honest. Auto-pilot repeats the safe chores on a timer. The Completeness Gate is the bouncer: no packet reaches an approver missing contact, scope, visit, PM, or price-book pricing. Agents never invent prices and never send anything customer-facing on their own — that line is enforced in code, not policy.</p></div>
  </div>);
}

function SyncModal({ close, done }: any) {
  const [preset, setPreset] = useState("30"); const [from, setFrom] = useState(""); const [to, setTo] = useState("");
  const [cfg, setCfg] = useState<any>(null); const [res, setRes] = useState<any>(null); const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  useEffect(() => { api("/api/settings").then(r => setCfg(r.workspace)).catch(() => {}); }, []);
  const range = () => { const days = Number(preset); if (preset === "custom") return { from: new Date(from).toISOString(), to: new Date(to).toISOString() }; const end = new Date(); const start = new Date(Date.now() - (days - 1) * 86400000); start.setHours(0, 0, 0, 0); return { from: start.toISOString(), to: end.toISOString() }; };
  const run = async () => { setBusy(true); setErr(""); try { const r = await api("/api/sync/run", { method: "POST", body: range() }); setRes(r); } catch (e: any) { setErr(e.message); } setBusy(false); };
  return (<div className="modalWrap"><div className="modal" style={{ maxWidth: 560 }}><h3 style={{ marginTop: 0 }}>Sync leads from your source system</h3>
    <p className="muted">Pulls leads created in the selected window and imports them — duplicates are detected by phone/email and skipped, never double-created. Source: <b>{cfg?.source_api_url ? cfg.source_api_url : "Demo source (built-in sample system)"}</b>{cfg?.last_sync_at ? <> · last sync {dt(cfg.last_sync_at)}</> : ""}</p>
    {err && <div className="err">{err}</div>}
    <label className="f">How far back?</label>
    <div className="chipRow">{[["1", "Today"], ["7", "Last 7 days"], ["30", "Last 30 days"], ["90", "Last 90 days"], ["custom", "Custom range"]].map(([k, lab]) => <button key={k} className={`chip ${preset === k ? "on" : ""}`} onClick={() => setPreset(k)}>{lab}</button>)}</div>
    {preset === "custom" && <div className="formgrid"><div><label className="f">From</label><input type="date" value={from} onChange={e => setFrom(e.target.value)} /></div><div><label className="f">To</label><input type="date" value={to} onChange={e => setTo(e.target.value)} /></div></div>}
    <label className="check" style={{ marginTop: 12 }}><input type="checkbox" style={{ width: "auto" }} checked={!!cfg?.sync_enabled} onChange={async e => { await api("/api/settings", { method: "PATCH", body: { sync_enabled: e.target.checked } }); setCfg({ ...cfg, sync_enabled: e.target.checked ? 1 : 0 }); }} /><span><b>Daily auto-sync</b> — pull yesterday's leads every morning automatically</span></label>
    {res && <div className="ok">Sync complete — fetched {res.fetched} · created {res.created} · duplicates skipped {res.duplicates} · errors {res.errors}</div>}
    <div className="rowflex" style={{ marginTop: 14 }}><button className="btn" disabled={busy} onClick={run}>{busy ? "Syncing…" : "⇅ Run sync"}</button><button className="btn ghost" onClick={() => { close(); if (res) done(); }}>Close</button></div>
    <p className="muted" style={{ fontSize: 12.5 }}>Prefer a file? Use Import CSV — same dedupe, same ownership rules. Point the source at your real system in Settings → Workspace (Source API URL).</p>
  </div></div>);
}


const relTime = (s: any) => { if (!s) return ""; const m = Math.max(1, Math.round((Date.now() - new Date(s).getTime()) / 60000)); if (m < 60) return m + "m ago"; const h = Math.round(m / 60); if (h < 24) return h + "h ago"; return Math.round(h / 24) + "d ago"; };
const EV_ICON: Record<string, string> = { created: "zap", state_changed: "repeat", proposal_created: "file", proposal_sent: "file", message_email: "chat", message_sms: "chat", task: "checksq", note: "pen", approval_requested: "users", approval_decided: "sliders", signed: "pen" };
function MyDay({ user, openLead, go }: any) {
  const [d, setD] = useState<any>(null); const [tickL, setTickL] = useState(0);
  useEffect(() => { api("/api/myday").then(setD).catch(() => {}); }, [tickL]);
  const hour = new Date().getHours(); const greet = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const first = (user?.name || "").split(" ")[0];
  if (!d) return <p className="muted">Loading your day…</p>;
  const done = async (tid: string) => { await api(`/api/tasks/${tid}/complete`, { method: "POST", body: {} }); setTickL(t => t + 1); };
  const TaskRow = ({ t, late }: any) => <div className="pulseRow" style={{ cursor: "default" }}><span className="pulseIco">{late ? "⏰" : "checksq"}</span><div style={{ flex: 1 }} onClick={() => openLead(t.lead_id)}><b>{t.title}</b> <span className="muted">· {t.contact_name || ""} — {t.service_requested || ""}</span><br /><span className={late ? "" : "muted"} style={late ? { color: "#b91c1c", fontWeight: 600 } : {}}>{late ? "Overdue — " : "Due "}{dOnly(t.due_at)}</span></div><button className="btn ghost small" onClick={() => done(t.id)}>Done</button></div>;
  const nothing = d.overdue_tasks.length + d.today_tasks.length + d.my_leads_due.length + d.approvals_waiting.length === 0;
  return (<div><h2 className="pt">{greet}, {first}.</h2><p className="sub">{new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })} — your personal queue. The business dashboard is one click over; this page is just yours.</p>
    {d.timesheet_alert && <div className="card" style={{ marginBottom: 14, borderLeft: "4px solid #b45309" }}><b>Your timesheet for the week of {d.timesheet_alert.week_of} is missing.</b> <span className="muted">Log the total here, or open Ops Console → Timesheets for the per-day grid.</span>
      <span className="rowflex" style={{ marginLeft: 10 }}><input type="number" min="0" placeholder="Total hours" style={{ width: 110 }} id="tsquick" /><button className="btn small" onClick={async () => { const v = (document.getElementById("tsquick") as HTMLInputElement).value; await api("/api/timesheets", { method: "POST", body: { week_of: d.timesheet_alert.week_of, hours: Number(v) || 0 } }); setTickL(t => t + 1); }}>Log it</button></span></div>}
    {d.field_alert && <div className="card" style={{ marginBottom: 14, borderLeft: "4px solid #b45309" }}><b>Your field report for {d.field_alert.report_date} is missing.</b> <span className="muted">File the short version here, or open Ops Console → Field reports to attach it to a job.</span>
      <span className="rowflex" style={{ marginLeft: 10 }}><input placeholder="What got done yesterday…" style={{ width: 260 }} id="frquick" /><button className="btn small" onClick={async () => { const v = (document.getElementById("frquick") as HTMLInputElement).value; await api(`/api/field-reports/${d.field_alert.id}/submit`, { method: "POST", body: { notes: v } }); setTickL(t => t + 1); }}>File report</button></span></div>}
    <div className="kpis" style={{ marginBottom: 14 }}>
      <div className="kpi"><div className="lab">Overdue tasks</div><div className="val" style={{ color: d.overdue_tasks.length ? "#b91c1c" : undefined }}>{num(d.overdue_tasks.length)}</div><div className="hint">Assigned to you, past due</div></div>
      <div className="kpi" onClick={() => (window as any).wpLogTime?.()} style={{ cursor: "pointer" }}><div className="lab">Log time</div><div className="val">10-sec</div><div className="hint">Any worker, any job — a name is enough</div></div>
      <div className="kpi" onClick={() => go({ view: "ops" })} style={{ cursor: "pointer" }}><div className="lab">Inbox waiting</div><div className="val" style={{ color: d.inbox_count ? "#b45309" : undefined }}>{num(d.inbox_count || 0)}</div><div className="hint">Client mail & more — not leads</div></div>
      <div className="kpi"><div className="lab">Due today</div><div className="val">{num(d.today_tasks.length + d.my_leads_due.length)}</div><div className="hint">Tasks + lead next steps</div></div>
      <div className="kpi" onClick={() => go({ view: "approvals" })}><div className="lab">Approvals waiting</div><div className="val">{num(d.approvals_count)}</div><div className="hint">Packets needing a decision</div></div>
      <div className="kpi"><div className="lab">Wins this week</div><div className="val">{num(d.wins_week.count)} · {money(d.wins_week.value)}</div><div className="hint">Closed across the business</div></div>
    </div>
    {nothing && <div className="card" style={{ textAlign: "center", padding: 30 }}><b>Your queue is clear.</b><p className="muted">No overdue tasks, nothing due today, no approvals waiting on you. Check Pulse for what the team is moving.</p></div>}
    {(d.overdue_tasks.length > 0 || d.today_tasks.length > 0) && <div className="card" style={{ padding: "6px 14px", marginBottom: 12 }}><h3 style={{ margin: "10px 0 4px" }}>Your tasks</h3>{d.overdue_tasks.map((t: any) => <TaskRow key={t.id} t={t} late />)}{d.today_tasks.map((t: any) => <TaskRow key={t.id} t={t} />)}</div>}
    {d.my_leads_due.length > 0 && <div className="card" style={{ padding: "6px 14px", marginBottom: 12 }}><h3 style={{ margin: "10px 0 4px" }}>Your leads need a next step</h3>{d.my_leads_due.map((l: any) => <div key={l.id} className="pulseRow" onClick={() => openLead(l.id)}><span className="pulseIco"><Ico n="target" s={15} /></span><div style={{ flex: 1 }}><b>{l.contact_name}</b> <span className="muted">· {l.service_requested}</span><br /><span>{l.next_action || "Follow up"} — due {dOnly(l.next_action_due_at)}</span></div><Badge s={l.state} /></div>)}</div>}
    {d.approvals_waiting.length > 0 && <div className="card" style={{ padding: "6px 14px", marginBottom: 12 }}><h3 style={{ margin: "10px 0 4px" }}>Waiting on your approval</h3>{d.approvals_waiting.map((a: any) => <div key={a.id} className="pulseRow" onClick={() => go({ view: "approvals" })}><span className="pulseIco">⚖</span><div style={{ flex: 1 }}><b>{a.contact_name}</b> <span className="muted">· {a.service_requested}</span><br /><span>{money(a.est_value)} · {a.tier} tier · submitted {dt(a.submitted_at)}</span></div><span className="muted">Decide →</span></div>)}</div>}
    {d.followups_due.length > 0 && <div className="card" style={{ padding: "6px 14px" }}><h3 style={{ margin: "10px 0 4px" }}>Follow-ups firing by tomorrow</h3>{d.followups_due.map((f: any) => <div key={f.id} className="pulseRow" onClick={() => openLead(f.lead_id)}><span className="pulseIco"><Ico n="chat" s={15} /></span><div style={{ flex: 1 }}><b>{f.contact_name}</b> <span className="muted">· {f.service_requested}</span><br /><span>Step {(f.step_idx || 0) + 1} nudge — {dt(f.next_due_at)}</span></div></div>)}</div>}
  </div>);
}

function Pulse({ openLead }: any) {
  const [evs, setEvs] = useState<any[]>([]);
  useEffect(() => { api("/api/activity").then(r => setEvs(r.events)).catch(() => {}); }, []);
  return (<div><h2 className="pt">Pulse</h2><p className="sub">Everything happening in the business, as it happens — every lead, proposal, signature and decision in one stream.</p>
    <div className="card" style={{ padding: "6px 14px" }}>{evs.length === 0 && <p className="muted">No activity yet.</p>}
      {evs.map((e: any) => <div key={e.id} className="pulseRow" onClick={() => openLead(e.lead_id)}><span className="pulseIco"><Ico n={EV_ICON[e.event_type] || "flag"} s={15} /></span><div style={{ flex: 1 }}><b>{e.contact_name || "Lead"}</b> <span className="muted">· {e.service_requested || ""}</span><br /><span>{e.event_type.replaceAll("_", " ")}{e.from_state ? ` ${e.from_state.replaceAll("_", " ")} → ${e.to_state.replaceAll("_", " ")}` : ""}</span> <span className="muted">— {e.actor_name || "system"}</span></div><span className="muted" style={{ fontSize: 12, whiteSpace: "nowrap" }}>{relTime(e.created_at)}</span></div>)}
    </div></div>);
}

function CommandPalette({ close, go, openLead, newLead }: any) {
  const [q, setQ] = useState(""); const [leads, setLeads] = useState<any[]>([]); const [recents, setRecents] = useState<any[]>([]); const [idx, setIdx] = useState(0);
  const ACTIONS = [
    { label: "Work Queue", hint: "G then Q", run: () => go({ view: "queue" }) },
    { label: "Projects", hint: "G then J", run: () => go({ view: "projects" }) },
    { label: "Log time", hint: "T", run: () => (window as any).wpLogTime?.() },
    { label: "Customers", hint: "", run: () => go({ view: "customers" }) },
    { label: "People", hint: "", run: () => (window as any).wpGoTab?.("customers", "people") },
    { label: "Campaigns", hint: "", run: () => go({ view: "campaigns" }) },
    { label: "Tasks", hint: "", run: () => (window as any).wpGoTab?.("planner", "tasks") },
    { label: "Calendar", hint: "", run: () => (window as any).wpGoTab?.("planner", "calendar") },
    { label: "Notes", hint: "", run: () => (window as any).wpGoTab?.("library", "notes") },
    { label: "Files & Documents", hint: "", run: () => (window as any).wpGoTab?.("library", "files") },
    { label: "Duplicates", hint: "", run: () => go({ view: "leads", leads: { mode: "dupes" } }) },
    { label: "My Day", hint: "G then M", run: () => go({ view: "myday" }) },
    { label: "Dashboard", hint: "G then D", run: () => go({ view: "dashboard" }) },
    { label: "Pulse — activity stream", hint: "G then P", run: () => go({ view: "pulse" }) },
    { label: "Leads", hint: "G then L", run: () => go({ view: "leads" }) },
    { label: "Approvals", hint: "G then A", run: () => go({ view: "approvals" }) },
    { label: "Reports", hint: "G then R", run: () => go({ view: "reports" }) },
    { label: "AI Assistant", hint: "", run: () => go({ view: "ai" }) },
    { label: "Import CSV", hint: "", run: () => go({ view: "imports" }) },
    { label: "Demand Gap", hint: "", run: () => go({ view: "demand" }) },
    { label: "Handoffs", hint: "", run: () => go({ view: "handoffs" }) },
    { label: "Ops Console", hint: "", run: () => go({ view: "ops" }) },
    { label: "Settings", hint: "G then S", run: () => go({ view: "settings" }) },
    { label: "Billing", hint: "", run: () => go({ view: "billing" }) },
    { label: "＋ New lead", hint: "N", run: () => newLead() },
  ];
  useEffect(() => { const ids: string[] = JSON.parse(localStorage.getItem("wp_recent") || "[]"); Promise.all(ids.slice(0, 5).map(id => api(`/api/leads/${id}`).then(r => r.lead || r).catch(() => null))).then(rs => setRecents(rs.filter(Boolean))); }, []);
  const [gs, setGs] = useState<any>(null);
  useEffect(() => { if (!q.trim()) { setLeads([]); return; } const t = setTimeout(() => { api(`/api/leads?paged=1&page=1&page_size=6&q=${encodeURIComponent(q)}`).then(r => setLeads(r.items || [])).catch(() => {}); api(`/api/search?q=${encodeURIComponent(q)}`).then(setGs).catch(() => {}); }, 160); return () => clearTimeout(t); }, [q]);
  const acts = ACTIONS.filter(a => a.label.toLowerCase().includes(q.toLowerCase()));
  const items: any[] = [...(q ? [] : recents.map((l: any) => ({ label: `${l.contact_name || "Lead"} — ${l.service_requested || ""}`, sub: "Recent", run: () => openLead(l.id) }))), ...acts.map(a => ({ ...a, sub: "Go / do" })), ...leads.map((l: any) => ({ label: `${l.contact_name || "Lead"} — ${l.service_requested || ""}`, sub: "Lead · " + l.state, run: () => openLead(l.id) })),
    ...((gs?.jobs || []).map((j: any) => ({ label: `${j.contact_name || "Job"} — ${j.title}`, sub: "Job · " + j.sub, run: () => (window as any).wpOpenJob?.(j.id) }))),
    ...((gs?.accounts || []).map((a: any) => ({ label: a.title, sub: "Customer", run: () => (window as any).wpOpenAccount?.(a.id) }))),
    ...((gs?.people || []).map((p: any) => ({ label: p.title, sub: "Person", run: () => (window as any).wpGoTab?.("customers", "people") }))),
    ...((gs?.campaigns || []).map((c: any) => ({ label: c.title, sub: "Campaign", run: () => go({ view: "campaigns" }) }))),
    ...((gs?.invoices || []).map((iv: any) => ({ label: `${iv.title} — $${Math.round(iv.total || 0).toLocaleString()}`, sub: "Invoice · " + iv.sub, run: () => iv.job_id ? (window as any).wpOpenJob?.(iv.job_id) : openLead(iv.lead_id) }))),
    ...((gs?.proposals || []).map((p: any) => ({ label: p.title, sub: "Proposal · " + p.sub, run: () => openLead(p.lead_id) })))];
  useEffect(() => { setIdx(0); }, [q]);
  const pick = (it: any) => { if (it) { close(); it.run(); } };
  return (<div className="modalWrap" onClick={close}><div className="palette" onClick={e => e.stopPropagation()}>
    <input autoFocus placeholder="Search leads, jump to a view, run an action…" value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => { if (e.key === "ArrowDown") { e.preventDefault(); setIdx(i => Math.min(items.length - 1, i + 1)); } if (e.key === "ArrowUp") { e.preventDefault(); setIdx(i => Math.max(0, i - 1)); } if (e.key === "Enter") pick(items[idx]); if (e.key === "Escape") close(); }} />
    <div className="palList">{items.length === 0 && <p className="muted" style={{ padding: "10px 12px" }}>No matches.</p>}
      {items.map((it, i) => <div key={i} className={`palItem ${i === idx ? "on" : ""}`} onMouseEnter={() => setIdx(i)} onClick={() => pick(it)}><span style={{ flex: 1 }}>{it.label}</span><span className="muted" style={{ fontSize: 12 }}>{it.sub}{it.hint ? ` · ${it.hint}` : ""}</span></div>)}
    </div>
    <div className="palFoot">↑↓ navigate · Enter open · Esc close</div>
  </div></div>);
}

const DEF_STEPS = [
  { day: 2, channel: "email", template: "Hi {name}, just floating your proposal from {business} back to the top of your inbox — total {total}. Review & sign here: {link}" },
  { day: 5, channel: "sms", template: "{business}: your proposal ({total}) is waiting — review & sign: {link}" },
  { day: 10, channel: "email", template: "Hi {name}, last nudge from {business} — your proposal ({total}) is still open here: {link}" },
];
function BookingSettings({ ws }: any) {
  const [on, setOn] = useState(!!ws.booking_enabled); const [note, setNote] = useState("");
  const url = `${location.origin}/book/${ws.booking_slug || ""}`;
  return (<div className="card" style={{ marginTop: 14 }}><h3 style={{ marginTop: 0 }}>Online booking page</h3>
    <label className="check" style={{ display: "flex", gap: 8, alignItems: "center" }}><input type="checkbox" checked={on} onChange={async e => { setOn(e.target.checked); await api("/api/settings", { method: "PATCH", body: { booking_enabled: e.target.checked } }); setNote(e.target.checked ? "Live ✓" : "Off"); }} style={{ width: "auto" }} /> Let customers book site visits from a public page</label>
    <p className="muted">Your page: <a href={url} target="_blank" rel="noreferrer">{url}</a> — every booking lands as an owned lead with the visit already scheduled, and owners get notified. Put it on your website, Google profile, and email signature.{note && <> · {note}</>}</p></div>);
}

function FollowupSettings({ ws }: any) {
  const initSteps = (() => { try { const p = JSON.parse(ws.followup_steps || "null"); if (Array.isArray(p) && p.length) return p; } catch {} return DEF_STEPS; })();
  const [on, setOn] = useState(!!ws.followup_enabled); const [steps, setSteps] = useState<any[]>(initSteps);
  const [revOn, setRevOn] = useState(!!ws.review_on_won); const [revUrl, setRevUrl] = useState(ws.review_url || ""); const [note, setNote] = useState("");
  const [mcText, setMcText] = useState(ws.missed_call_text || "");
  const save = async () => { await api("/api/settings", { method: "PATCH", body: { followup_enabled: on, followup_steps: steps, review_on_won: revOn, review_url: revUrl, missed_call_text: mcText } }); setNote("Saved ✓"); };
  return (<div className="card" style={{ marginTop: 14 }}><h3 style={{ marginTop: 0 }}>Follow-up cadence <span className="muted" style={{ fontWeight: 400, fontSize: 13 }}>— automatic nudges while a proposal waits (the follow-up machine every field-service CRM runs)</span></h3>
    <label className="check" style={{ display: "flex", gap: 8, alignItems: "center" }}><input type="checkbox" checked={on} onChange={e => setOn(e.target.checked)} style={{ width: "auto" }} /> Turn on automatic follow-ups for sent proposals</label>
    {steps.map((st, i) => <div className="rowflex" key={i} style={{ marginTop: 8 }}><span className="muted">Day</span><input type="number" style={{ width: 70 }} value={st.day} onChange={e => { const c = [...steps]; c[i] = { ...c[i], day: Number(e.target.value) }; setSteps(c); }} /><select style={{ width: 110 }} value={st.channel} onChange={e => { const c = [...steps]; c[i] = { ...c[i], channel: e.target.value }; setSteps(c); }}><option value="email">Email</option><option value="sms">SMS</option></select><input style={{ flex: 1 }} value={st.template} onChange={e => { const c = [...steps]; c[i] = { ...c[i], template: e.target.value }; setSteps(c); }} /></div>)}
    <p className="muted">Merge fields: {"{name} {business} {total} {link}"}. Stops automatically on signature, final outcome, or a manual stop on the lead. SMS steps need the lead's texting consent (TCPA).</p>
    <h3>⭐ Reviews & referrals</h3>
    <label className="check" style={{ display: "flex", gap: 8, alignItems: "center" }}><input type="checkbox" checked={revOn} onChange={e => setRevOn(e.target.checked)} style={{ width: "auto" }} /> When a lead is Won, email the customer a review request</label>
    <div style={{ marginTop: 8 }}><label className="f">Google review link</label><input value={revUrl} placeholder="https://g.page/r/…" onChange={e => setRevUrl(e.target.value)} /></div>
    <h3>Missed-call text-back</h3>
    <p className="muted" style={{ fontSize: 12.5 }}>Point your phone system (or Twilio voice webhook / CallRail) at <code>{location.origin}/api/webhooks/missed-call</code> with your workspace API key (Settings → Integrations) and the JSON <code>{"{ phone, name }"}</code> — the caller instantly gets this text, a lead is created or matched, and a callback task lands on the board. At most once per number per day.</p>
    <div style={{ marginTop: 6 }}><label className="f">Text-back message ({"{first}"} and {"{business}"} merge in)</label><input value={mcText} placeholder="Hi{first}, this is {business} — sorry we missed your call! Tell us what you need…" onChange={e => setMcText(e.target.value)} /></div>
    <div className="rowflex" style={{ marginTop: 12 }}><button className="btn" onClick={save}>Save follow-ups & reviews</button>{note && <span className="muted">{note}</span>}</div>
  </div>);
}

// ---------- v3 components (slices 29-36) ----------
function CallbackForm({ leadId, done }: any) {
  const [when, setWhen] = useState(""); const [note, setNote] = useState(""); const [msg, setMsg] = useState("");
  return (<div><div className="rowflex"><input type="datetime-local" value={when} onChange={e => setWhen(e.target.value)} /><input placeholder="Note — e.g. 'call me Thursday, gate code 4417'" value={note} onChange={e => setNote(e.target.value)} style={{ flex: 1 }} />
    <button className="btn small" disabled={!when} onClick={async () => { await api(`/api/leads/${leadId}/callback`, { method: "POST", body: { due_at: new Date(when).toISOString(), note } }); setMsg("Callback set — it resurfaces in the Work Queue at that time"); setNote(""); done && done(); }}>Set callback</button></div>
    {msg && <p className="muted" style={{ marginTop: 6 }}>{msg}</p>}<p className="muted" style={{ fontSize: 12.5 }}>"Call me Thursday" is a promise — it lands in the queue when it's due, with your note attached.</p></div>);
}


// Handle an inbox item without leaving the Work Queue (v65): the full
// original email, the same suggestion/draft machinery as the Inbox page,
// reply & close, mark-done, snooze — the queue is worked to zero in place.
function IdentityChips({ identity }: any) {
  if (!identity) return null;
  return (<span className="rowflex" style={{ gap: 6, display: "inline-flex" }}>
    {identity.is_customer ? <span className="tinyBadge" style={{ background: "#dcfce7", color: "#166534" }}>Customer{identity.company ? ` — ${identity.company}` : ""}</span> : identity.known ? <span className="tinyBadge">Known contact{identity.lead_state ? ` — ${String(identity.lead_state).replaceAll("_", " ")}` : ""}</span> : <span className="tinyBadge">New sender</span>}
    {identity.job && <button className="tinyBadge" style={{ border: "none", cursor: "pointer", background: "#e0e7ff", color: "#3730a3" }} onClick={(e) => { e.stopPropagation(); (window as any).wpOpenJob?.(identity.job.id); }}>Job: {identity.job.service || "Job"} · {String(identity.job.stage).replaceAll("_", " ")}</button>}
    {!identity.job && identity.lead_id && <button className="tinyBadge" style={{ border: "none", cursor: "pointer" }} onClick={(e) => { e.stopPropagation(); (window as any).wpOpenLead?.(identity.lead_id); }}>Open record →</button>}
  </span>);
}

const OP_KINDS: { id: string; label: string; icon: string }[] = [
  { id: "schedule_visit", label: "Site visit", icon: "pin" },
  { id: "schedule_task", label: "Meeting", icon: "calendar" },
  { id: "callback", label: "Call back", icon: "chat" },
];
const opWhenTxt = (iso: string) => { const d = new Date(iso); if (isNaN(d.getTime())) return ""; const day = d.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" }); const time = d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }); return `${day} · ${time}`; };
const opLocalInput = (iso: string) => { const d = new Date(iso); if (isNaN(d.getTime())) return ""; const p = (n: number) => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };
const opDraftLine = (kind: string, iso: string, firstName: string) => { const wt = opWhenTxt(iso).replace(" · ", " at "); if (kind === "callback") return `We'll call you on ${wt}.`; if (kind === "schedule_visit") return `We've scheduled your visit for ${wt}${firstName ? ` — ${firstName} will be there` : ""}.`; return `We've scheduled our meeting for ${wt}${firstName ? ` — ${firstName} will be there` : ""}.`; };

function OpActionCard({ a, people, onBook, onDismiss, busy }: any) {
  const [kind, setKind] = useState(a.kind);
  const [whenLocal, setWhenLocal] = useState(opLocalInput(a.when));
  const [who, setWho] = useState<string>(a.assignee_id || (a.person_mention ? "" : "none"));
  const changed = kind !== a.kind || whenLocal !== opLocalInput(a.when);
  const whenIso = whenLocal ? new Date(whenLocal).toISOString() : a.when;
  const whoName = who && who !== "none" ? (people.find((p: any) => p.id === who)?.name || a.assignee_name || "") : "";
  const firstName = whoName ? whoName.split(/\s+/)[0] : "";
  const suffix = a.title && a.title.includes("—") ? a.title.split("—").slice(1).join("—").trim() : "";
  const title = kind === a.kind ? (a.title || OP_KINDS.find(k => k.id === kind)?.label) : `${OP_KINDS.find(k => k.id === kind)?.label}${suffix ? " — " + suffix : ""}`;
  const book = () => onBook({ ...a, kind, when: whenIso, title, assignee_id: who === "none" ? null : who, assignee_name: whoName || null, draft_line: opDraftLine(kind, whenIso, firstName) });
  return (<div className="opCard">
    <div className="rowflex" style={{ gap: 8, alignItems: "flex-start" }}>
      <b style={{ flex: 1, fontSize: 14 }}>{title}</b>
      <button className="btn ghost small" title="Remove this suggestion" onClick={onDismiss} style={{ flex: "none" }}>Remove ✕</button>
    </div>
    <div className="opKinds" role="tablist">{OP_KINDS.map(k => <button key={k.id} className={kind === k.id ? "on" : ""} onClick={() => setKind(k.id)}><Ico n={k.icon} s={14} /> {k.label}</button>)}</div>
    <div className="rowflex" style={{ gap: 6, flexWrap: "wrap" }}>
      <input type="datetime-local" value={whenLocal} onChange={e => setWhenLocal(e.target.value)} style={{ fontSize: 13.5, padding: "6px 8px", flex: "1 1 210px" }} />
      <select value={who} onChange={e => setWho(e.target.value)} style={{ fontSize: 13, padding: "6px 8px", flex: "1 1 170px", ...(who === "" ? { borderColor: "#d97706", background: "#fffbeb" } : {}) }}>
        {a.person_mention && <option value="">Who is “{a.person_mention}”? Pick the right person…</option>}
        {people.map((p: any) => <option key={p.id} value={p.id}>{p.name}</option>)}
        <option value="none">— No specific person —</option>
      </select>
      <button className="btn" disabled={busy || who === "" || !whenLocal} onClick={book} style={{ flex: "none" }}>{busy ? "Booking…" : `Book ${OP_KINDS.find(k => k.id === kind)?.label.toLowerCase()}`}</button>
    </div>
    <p className="muted" style={{ margin: "6px 0 0", fontSize: 12.5 }}>{changed ? "Adjusted — " : "Suggested from the email — "}{opWhenTxt(whenIso)}{whoName ? ` · with ${whoName}` : ""}. Booking adds the line to your reply.</p>
    {a.person_mention && who === "" && <p style={{ fontSize: 12, color: "#b45309", margin: "4px 0 0" }}>The email names someone I could not match — pick who it is above.</p>}
  </div>);
}

function OperatorStrip({ inboxId, draft, setDraft, onMsg }: any) {
  const [acts, setActs] = useState<any[]>([]); const [actSrc, setActSrc] = useState(""); const [doneActs, setDoneActs] = useState<Set<string>>(new Set()); const [actBusy, setActBusy] = useState("");
  const [people, setPeople] = useState<any[]>([]); const [doneInfo, setDoneInfo] = useState<Record<string, any>>({}); const [dismissed, setDismissed] = useState<Set<string>>(new Set()); const [err, setErr] = useState("");
  useEffect(() => { const t = setTimeout(() => { api("/api/inbox/" + inboxId + "/actions", { method: "POST", body: { draft } }).then((r: any) => { setActs(r?.actions || []); setActSrc(r?.source || ""); setPeople(r?.people || []); }).catch(() => {}); }, 700); return () => clearTimeout(t); }, [draft, inboxId]);
  const runAct = async (a: any) => {
    setActBusy(a.key);
    const r: any = await api("/api/inbox/" + inboxId + "/actions/execute", { method: "POST", body: { action: a } }).catch((e: any) => ({ error: e.message }));
    setActBusy("");
    if (r?.error) { const m = "Action failed: " + (r.error?.code || r.error); setErr(m); onMsg && onMsg(m); return; }
    setErr("");
    const doneKey = a.kind + ":" + a.when;
    setDoneActs(prev => new Set(prev).add(doneKey));
    setDoneInfo(prev => ({ ...prev, [doneKey]: { label: `${OP_KINDS.find(k => k.id === a.kind)?.label || "Booked"} — ${opWhenTxt(a.when)}`, who: a.assignee_name || "" } }));
    toast(a.kind === "callback" ? "Callback booked ✓" : r.record_created ? "Booked — record created for the sender" : "Booked — on the schedule now");
    if (r.draft_line && !draft.toLowerCase().includes(r.draft_line.slice(0, 24).toLowerCase())) setDraft((d: string) => (d.trim() ? d.replace(/\s+$/, "") + "\n\n" + r.draft_line : r.draft_line));
  };
  const live = acts.filter((a: any) => !dismissed.has(a.key) && !doneActs.has(a.kind + ":" + a.when));
  const doneShown = Object.entries(doneInfo).filter(([k]) => !dismissed.has("done:" + k));
  if (!live.length && !doneShown.length && !err) return null;
  return (<div style={{ marginTop: 10, border: "1px dashed var(--line)", borderRadius: 10, padding: "10px 12px" }}><p style={{ margin: "0 0 8px", fontSize: 12.5 }}><b>Operator</b> {actSrc === "ai" ? <span className="tinyBadge" style={{ background: "#dcfce7", color: "#166534" }}>AI operator</span> : <span className="tinyBadge">Smart rules — full AI understanding needs the AI key (Settings)</span>} <span className="muted">detected from the email + your reply — keep the suggested time, pick your own, switch it to a call back, or remove it:</span></p>{acts.some((a: any) => a.needs_record) && <p className="muted" style={{ margin: "0 0 8px", fontSize: 12.5 }}>No record for this sender yet — booking creates one and logs this email + the booking to it.</p>}<div style={{ display: "grid", gap: 8 }}>{live.map((a: any) => <OpActionCard key={a.key} a={a} people={people} busy={actBusy === a.key} onDismiss={() => setDismissed(prev => new Set(prev).add(a.key))} onBook={runAct} />)}{doneShown.map(([k, v]: any) => <div key={k} className="rowflex" style={{ gap: 6 }}><span className="chip on" style={{ justifySelf: "start" }}>✓ {v.label}{v.who ? ` · ${v.who}` : ""}</span><button className="btn ghost small" title="Hide" onClick={() => setDismissed(prev => new Set(prev).add("done:" + k))}>✕</button></div>)}</div>{err && <p style={{ color: "#b45309", fontSize: 12.5, margin: "6px 0 0" }}>{err}</p>}</div>);
}

function InboxHandleModal({ item, onClose, onDone, openLead, go }: any) {
  const [full, setFull] = useState<any>(null); const [sug, setSug] = useState<any>(null);
  const [draft, setDraft] = useState(""); const [att, setAtt] = useState<any[]>([]);
  const [msg, setMsg] = useState(""); const [busy, setBusy] = useState("");
  const loadAll = () => { api("/api/inbox").then(rows => { const it = (rows || []).find((r: any) => r.id === item.inbox_id); if (it) setFull(it); }).catch(() => {}); api("/api/inbox/" + item.inbox_id + "/suggestion").then(r => { if (r) { setSug(r); setDraft(r.draft_body || ""); setAtt((r.attachments || []).map((x: any) => ({ kind: x.kind, id: x.id, label: x.label, why: x.why }))); } }).catch(() => {}); };
  useEffect(loadAll, [item.inbox_id]);
  useEffect(() => { const h = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); }; window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h); }, []);
  const send = async () => { setBusy("send"); const r = await api("/api/inbox/" + item.inbox_id + "/reply", { method: "POST", body: { body: draft, attachments: att.map(x => ({ kind: x.kind, id: x.id })) } }).catch((e: any) => ({ error: e.message })); setBusy(""); if ((r as any).error) { setMsg("Failed: " + (r as any).error); return; } toast(r.status === "test_mode" ? "Reply recorded (test mode — sending is off until a provider is connected) — item closed ✓" : "Reply sent — item closed"); onDone(); };
  const doneOnly = async () => { setBusy("done"); await api("/api/inbox/" + item.inbox_id, { method: "PATCH", body: { status: "done" } }).catch(() => {}); setBusy(""); toast("Marked done ✓"); onDone(); };
  const snooze = async () => { setBusy("snooze"); await api("/api/inbox/" + item.inbox_id, { method: "PATCH", body: { snooze_days: 1 } }).catch(() => {}); setBusy(""); toast("Snoozed 1 day ✓"); onDone(); };
  const regen = async () => { const r = await api("/api/inbox/" + item.inbox_id + "/suggestion/regenerate", { method: "POST", body: {} }).catch(() => null); if (r) { setSug(r); setDraft(r.draft_body || ""); if (r.source !== "ai") setMsg("No AI provider connected yet — add a key in Automations → AI provider and this writes the reply from the email itself."); } };
  return (<div className="modalOverlay" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
    <div className="card" style={{ maxWidth: 780, width: "100%", maxHeight: "88vh", overflowY: "auto", padding: "18px 20px" }}>
      <div className="rowflex" style={{ alignItems: "flex-start" }}><div style={{ flex: 1 }}><span className="badge b-TRIAGED">{String(full?.category || "inbox").replaceAll("_", " ")}</span> <b style={{ fontSize: 16 }}>{full?.subject || item.title}</b><div className="muted" style={{ fontSize: 12.5, marginTop: 2 }}>From {full?.from_name || ""} &lt;{full?.from_email || ""}&gt; · {full ? dt(full.received_at || full.created_at) : ""} — handle it here, without leaving the Queue.</div>{(full?.identity || item.identity) && <div style={{ marginTop: 5 }}><IdentityChips identity={full?.identity || item.identity} /></div>}</div><button className="btn ghost small" onClick={onClose}>Close</button></div>
      {full ? <div className="origMail" style={{ marginTop: 10 }}><div className="origHead"><b>Original email</b></div><div style={{ whiteSpace: "pre-wrap", fontSize: 13.5, lineHeight: 1.55, padding: "4px 2px" }}>{full.body || "(no body)"}</div></div> : <p className="muted" style={{ marginTop: 10 }}>Loading the email…</p>}
      {sug ? <div style={{ marginTop: 10 }}><p style={{ margin: "0 0 4px" }}><b>Suggested: {sug.action}</b> {sug.source === "ai" ? <span className="tinyBadge" style={{ background: "#e7f6ec", color: "#14532d" }}>AI draft — written from this email{sug.model ? " · " + sug.model : ""}</span> : <span className="tinyBadge" style={{ background: "#fef9c3", color: "#854d0e" }}>Template draft — add an AI key in Automations for drafts written from the actual email</span>}<button className="btn ghost small" style={{ marginLeft: 8 }} onClick={regen}>{sug.source === "ai" ? "↻ Regenerate" : "Enhance with AI"}</button></p>
        <p className="muted" style={{ margin: "0 0 8px", fontSize: 12.5 }}>{sug.why}</p>
        <label className="f">Reply — edit freely, sends from your workspace</label>
        <textarea rows={7} value={draft} onChange={e => setDraft(e.target.value)} />
        {att.length > 0 && <div className="rowflex" style={{ marginTop: 6 }}>{att.map((x: any, ix: number) => <span key={ix} className="chip on">{x.label}{x.why ? ` (${String(x.why).toLowerCase()})` : ""} <button className="wBtn" title="Remove attachment" onClick={() => setAtt(att.filter((_, j) => j !== ix))}>✕</button></span>)}</div>}
        <OperatorStrip inboxId={item.inbox_id} draft={draft} setDraft={setDraft} onMsg={setMsg} />
      </div> : <p className="muted" style={{ marginTop: 10 }}>Loading suggestion…</p>}
      {msg && <div className="note" style={{ marginTop: 8 }}>{msg}</div>}
      <div className="rowflex" style={{ marginTop: 12 }}>
        <button className="btn" disabled={busy === "send" || !draft.trim()} onClick={send}>Send reply & close{att.length ? ` (${att.length} attached)` : ""}</button>
        <button className="btn ghost" disabled={!!busy} onClick={doneOnly}>Mark done — no reply</button>
        <button className="btn ghost" disabled={!!busy} onClick={snooze}>Snooze 1d</button>
        {item.lead_id && <button className="btn ghost" onClick={() => { onClose(); openLead(item.lead_id); }}>Open lead →</button>}
        <button className="btn ghost" onClick={() => { onClose(); go({ view: "inbox" }); }}>Open in Inbox →</button>
      </div>
    </div>
  </div>);
}


// Work an overdue next step without leaving the Work Queue (v66): see the
// lead, mark the step done and schedule the next one (which is exactly what
// removes the item — the queue lists leads whose next_action_due_at passed),
// nudge a sent proposal, or snooze. Stage defaults mirror the server's
// per-state next-action map.
// The step that should follow when the overdue one is completed: the NEXT
// stage's canonical action (completing "First contact" on a NEW lead should
// schedule "Qualify the request", not another first contact).
const STAGE_NEXT: Record<string, string> = { NEW: "Qualify the request", WORKING: "Book the site visit", QUALIFIED: "Send the proposal", PROPOSAL: "Proposal follow-up", SENT: "Proposal follow-up", FOLLOWUP: "Proposal follow-up" };
function OverdueHandleModal({ item, onClose, onDone, openLead }: any) {
  const [lead, setLead] = useState<any>(null); const [nextLabel, setNextLabel] = useState(""); const [days, setDays] = useState(1);
  const [msg, setMsg] = useState(""); const [busy, setBusy] = useState("");
  const loadLead = () => { api("/api/leads/" + item.lead_id).then(r => { if (r && !r.error) { const L = r.lead || r; setLead({ ...L, proposals: r.proposals || [], activities: r.activities || [] }); setNextLabel(STAGE_NEXT[L.state] || "Follow up"); } }).catch(() => {}); };
  useEffect(loadLead, [item.lead_id]);
  useEffect(() => { const h = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); }; window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h); }, []);
  const patchStep = async (label: string, d: number) => { const r = await api("/api/leads/" + item.lead_id, { method: "PATCH", body: { next_action: label, next_action_due_at: new Date(Date.now() + d * 86400000).toISOString() } }).catch((e: any) => ({ error: e.message })); return r; };
  const complete = async () => { setBusy("done"); const r = await patchStep(nextLabel.trim() || "Follow up", days); setBusy(""); if ((r as any)?.error) { setMsg("Failed: " + (r as any).error); return; } toast(`Done — next step "${nextLabel.trim() || "Follow up"}" in ${days} day${days === 1 ? "" : "s"}`); onDone(); };
  const snooze = async (d: number) => { setBusy("snooze"); const cur = lead?.next_action || String(item.title || "").split(" — ")[1] || "Follow up"; const r = await patchStep(cur, d); setBusy(""); if ((r as any)?.error) { setMsg("Failed: " + (r as any).error); return; } toast(`Snoozed ${d} day${d === 1 ? "" : "s"} ✓`); onDone(); };
  const sentProp = (lead?.proposals || []).find((p: any) => p.sent_at);
  const nudge = async () => { setBusy("nudge"); const r = await api("/api/ai/nudge", { method: "POST", body: { lead_id: item.lead_id } }).catch((e: any) => ({ error: e.message })); if ((r as any)?.error) { setBusy(""); setMsg("Failed: " + (r as any).error); return; } await patchStep("Proposal follow-up", 3); setBusy(""); toast(r.test_mode ? "Nudge recorded (test mode — sending is off until a provider is connected) · next step in 3 days ✓" : `Nudge sent by ${r.channel} · next step in 3 days`); onDone(); };
  const acts = (lead?.activities || []).slice(0, 3);
  return (<div className="modalOverlay" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
    <div className="card" style={{ maxWidth: 720, width: "100%", maxHeight: "88vh", overflowY: "auto", padding: "18px 20px" }}>
      <div className="rowflex" style={{ alignItems: "flex-start" }}><div style={{ flex: 1 }}><span className="badge" style={{ background: "#fee2e2", color: "#991b1b" }}>Overdue {item.age_hours}h</span> <b style={{ fontSize: 16 }}>{item.title}</b><div className="muted" style={{ fontSize: 12.5, marginTop: 2 }}>{item.subtitle}{lead ? ` · stage ${String(lead.state || "").replaceAll("_", " ")}` : ""} — work it here; it leaves the list the moment the next step is scheduled forward.</div></div><button className="btn ghost small" onClick={onClose}>Close</button></div>
      {acts.length > 0 && <div style={{ marginTop: 10 }}><div className="muted" style={{ fontSize: 12, marginBottom: 4 }}>Latest activity</div>{acts.map((a: any, ix: number) => <div key={ix} style={{ fontSize: 13, padding: "3px 0", borderTop: ix ? "1px solid #eef1ee" : undefined }}><b>{String(a.type || "event").replaceAll("_", " ")}</b> <span className="muted">· {dt(a.created_at)}{a.user_name ? ` · ${a.user_name}` : ""}</span>{a.note ? <div className="muted" style={{ fontSize: 12.5 }}>{a.note}</div> : null}</div>)}</div>}
      <div style={{ marginTop: 12, background: "#f8fafc", borderRadius: 10, padding: "10px 12px" }}>
        <label className="f">When this step is done, what's next?</label>
        <div className="rowflex"><input value={nextLabel} onChange={e => setNextLabel(e.target.value)} style={{ flex: 1 }} placeholder="Next step…" />{[1, 3, 7].map(d => <button key={d} className={"chip" + (days === d ? " on" : "")} onClick={() => setDays(d)}>{d === 1 ? "Tomorrow" : d === 3 ? "+3 days" : "Next week"}</button>)}</div>
        <div className="rowflex" style={{ marginTop: 10 }}>
          <button className="btn" disabled={!!busy} onClick={complete}>Done — schedule the next step</button>
          {sentProp && <button className="btn ghost" disabled={!!busy} onClick={nudge}>Send proposal nudge</button>}
          <button className="btn ghost" disabled={!!busy} onClick={() => snooze(1)}>Snooze 1d</button>
          <button className="btn ghost" disabled={!!busy} onClick={() => snooze(3)}>Snooze 3d</button>
          <button className="btn ghost" onClick={() => { onClose(); openLead(item.lead_id); }}>Open lead →</button>
        </div>
        {sentProp && <p className="muted" style={{ fontSize: 12, margin: "8px 0 0" }}>A proposal is out with this customer ({money(sentProp.total)}). The nudge re-sends the follow-up template with the sign link and moves the next step 3 days out.</p>}
      </div>
      {msg && <div className="note" style={{ marginTop: 8 }}>{msg}</div>}
    </div>
  </div>);
}

function ProposalHandleModal({ item, onClose, onDone, openLead }: any) {
  const [d, setD] = useState<any>(null); const [busy, setBusy] = useState(""); const [note, setNote] = useState(""); const [mode, setMode] = useState(item.type);
  const load = () => { api(`/api/leads/${item.lead_id}`).then(setD).catch(() => {}); };
  useEffect(() => { load(); }, []);
  const lead = d?.lead; const proposals = d?.proposals || [];
  const p = proposals.length ? [...proposals].sort((a: any, b: any) => (b.version || 0) - (a.version || 0))[0] : null;
  let lines: any[] = []; try { lines = JSON.parse(p?.line_items || "[]"); } catch { lines = []; }
  const draft = async () => { setBusy("draft"); const r: any = await api(`/api/leads/${item.lead_id}/proposals/auto-draft`, { method: "POST", body: {} }).catch((e: any) => ({ error: e.message })); setBusy(""); if (r?.error) { setNote("Draft failed: " + r.error); return; } toast(r.priced === "price_book" ? "Drafted from the price book ✓" : "Drafted — review the prices in the lead before sending"); setMode("proposal_review"); load(); };
  const submit = async () => { if (!p) return; setBusy("submit"); const r: any = await api(`/api/proposals/${p.id}/submit`, { method: "POST", body: {} }).catch((e: any) => ({ error: e.message })); setBusy(""); if (r?.error) { setNote("Submit failed: " + r.error); return; } if (r.state === "not_required") { toast("No approval needed for this one — ready to send"); setMode("proposal_send"); return; } toast("Submitted — the approver was notified ✓"); onDone(); };
  const send = async () => { if (!p) return; setBusy("send"); const r: any = await api(`/api/proposals/${p.id}/send`, { method: "POST", body: { channel: "email" } }).catch((e: any) => ({ error: e.message })); setBusy(""); if (r?.error) { setNote("Send failed: " + r.error); return; } toast(r.status === "test_mode" ? "Proposal sent (test mode — no live provider yet)" : `Proposal sent to ${r.to} ✓`); onDone(); };
  return (<div className="modalOverlay" onClick={onClose}><div className="card modalCard" style={{ maxWidth: 640 }} onClick={e => e.stopPropagation()}>
    <div className="rowflex"><h3 style={{ margin: 0 }}>Proposal — {lead?.contact_name || "Lead"}</h3><span className="spacer" /><button className="btn ghost small" onClick={onClose}>✕</button></div>
    {!d ? <p className="muted">Loading…</p> : (<>
      <p className="muted" style={{ fontSize: 13 }}>{lead?.service_requested || ""}{lead?.est_value ? ` · est. ${money(lead.est_value)}` : ""} · stage: Proposal — nothing moves to Sent until this is approved and sent.</p>
      {!p && (<><p style={{ fontSize: 13.5 }}>No proposal exists yet. Draft one from the price book — you can fine-tune the lines in the lead before it goes anywhere.</p>
        <div className="rowflex"><button className="btn" disabled={busy === "draft"} onClick={draft}>{busy === "draft" ? "Drafting…" : "Draft from price book"}</button>
        <button className="btn ghost" onClick={() => { onClose(); openLead(item.lead_id); }}>Open lead</button></div></>)}
      {p && (<>
        <div style={{ border: "1px solid var(--line)", borderRadius: 10, padding: "10px 12px", margin: "8px 0" }}>
          {lines.length === 0 ? <p className="muted" style={{ margin: 0 }}>No line items.</p> : lines.map((li: any, ix: number) => <div key={ix} className="rowflex" style={{ fontSize: 13.5, padding: "3px 0" }}><span>{li.description}</span><span className="spacer" /><span className="muted">×{li.qty ?? 1}</span><b>{money(li.line_total ?? (li.unit_price || 0) * (li.qty || 1))}</b></div>)}
          <div className="rowflex" style={{ borderTop: "1px solid var(--line)", marginTop: 6, paddingTop: 6 }}><b>Total</b><span className="spacer" /><b>{money(p.total)}</b></div>
        </div>
        {p.approval_state === "pending" && <p className="muted" style={{ fontSize: 13 }}>Waiting on approval{p.approver_name ? ` — ${p.approver_name}` : ""}. The lead stays in Proposal until they decide; you'll get a notification.</p>}
        {p.approval_state === "approved" && <p style={{ fontSize: 13 }}>Approved{p.approver_name ? ` by ${p.approver_name}` : ""} — ready to send.</p>}
        {(p.approval_state === "changes" || p.approval_state === "rejected") && <p style={{ fontSize: 13 }}>↩ The approver sent this back ({p.approval_state}). Revise the lines in the lead, then submit again.</p>}
        <div className="rowflex">
          {mode === "proposal_review" && p.approval_state !== "pending" && p.approval_state !== "approved" && <button className="btn" disabled={busy === "submit"} onClick={submit}>{busy === "submit" ? "Submitting…" : "Submit for approval"}</button>}
          {(mode === "proposal_send" || p.approval_state === "approved") && p.approval_state !== "pending" && <button className="btn" disabled={busy === "send"} onClick={send}>{busy === "send" ? "Sending…" : "Send proposal"}</button>}
          <button className="btn ghost" onClick={() => { onClose(); openLead(item.lead_id); }}>Open lead</button>
        </div>
      </>)}
      {note && <p style={{ color: "var(--risk)", fontSize: 13 }}>{note}</p>}
    </>)}
  </div></div>);
}

function WorkQueue({ openLead, openJob, go, me }: any) {
  const [q, setQ] = useState<any>(null); const [typeF, setTypeF] = useState("all"); const [focus, setFocus] = useState(0); const [handling, setHandling] = useState<any>(null); const [handlingOver, setHandlingOver] = useState<any>(null); const [handlingProp, setHandlingProp] = useState<any>(null);
  const [sel, setSel] = useState<Set<string>>(new Set()); const [team, setTeam] = useState<any[]>([]); const [bulkMsg, setBulkMsg] = useState("");
  useEffect(() => { api("/api/users").then(setTeam).catch(() => {}); }, []);
  const [keysOn, setKeysOn] = useState(() => { try { return localStorage.getItem("wp_keys") !== "off"; } catch { return true; } });
  const toggleSel = (id: string) => setSel(prev => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const selItems = (q?.items || []).filter((i: any) => sel.has(i.id) && i.lead_id);
  const bulk = async (action: string, extra: any = {}) => { if (!selItems.length) return; const r = await api("/api/queue/bulk", { method: "POST", body: { lead_ids: selItems.map((i: any) => i.lead_id), action, ...extra } }).catch((e: any) => ({ error: e.message })); if ((r as any).error) { setBulkMsg((r as any).error); return; } setBulkMsg(`${action === "assign" ? "Assigned" : action === "snooze" ? "Snoozed" : "Tasks created for"} ${r.affected} lead${r.affected === 1 ? "" : "s"} ✓`); toast(`Bulk ${action}: ${r.affected} leads ✓`); setSel(new Set()); load(); };
  const load = () => { api("/api/queue").then(setQ).catch(() => {}); };
  useEffect(load, []);
  useLive(load);
  const items = (q?.items || []).filter((i: any) => typeF === "all" || i.type === typeF);
  useEffect(() => { const h = (e: KeyboardEvent) => { if (!keysOn) return; const t = e.target as HTMLElement; if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT")) return;
    if (e.key.toLowerCase() === "j") setFocus(f => Math.min(items.length - 1, f + 1));
    if (e.key.toLowerCase() === "k") setFocus(f => Math.max(0, f - 1));
    if (e.key === "Enter" && items[focus]) act(items[focus]); };
    window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h); }, [items, focus, keysOn]);
  const act = (i: any) => { if (i.type === "compliance") go({ view: "compliance" }); else if (i.type === "approval") go({ view: "approvals" }); else if (i.type === "inbox") setHandling(i); else if (i.type === "followup_overdue") setHandlingOver(i); else if (i.type === "proposal_draft" || i.type === "proposal_review" || i.type === "proposal_send") setHandlingProp(i); else if (i.job_id && i.type !== "followup_overdue" && i.type !== "lead_untouched" && i.type !== "proposal_cold" && i.type !== "proposal_viewed") openJob(i.job_id); else if (i.type === "field_report" || i.type === "timesheet") go({ view: "ops" }); else if (i.lead_id) openLead(i.lead_id); };
  const doneQuick = async (i: any) => { if (i.type === "callback") await api(`/api/callbacks/${i.callback_id}/done`, { method: "POST", body: {} }); load(); };
  const assignMine = async (i: any) => { if (!me?.id || !i.lead_id) return; await api("/api/queue/bulk", { method: "POST", body: { lead_ids: [i.lead_id], action: "assign", assignee_id: me.id } }); setQ((prev: any) => prev ? { ...prev, items: prev.items.filter((x: any) => x.id !== i.id), total: Math.max(0, prev.total - 1) } : prev); toast("Assigned to you — it's off the untouched pile ✓"); };
  if (!q) return <p className="muted">Loading your pile…</p>;
  const LBL: Record<string, string> = { proposal_draft: "Proposal", proposal_review: "Proposal approval", proposal_send: "Proposal ready", handoff_failed: "Handoff failed", approval: "Approval", compliance: "Compliance", ready_to_close: "Ready to close", doc_expiring: "Document expiring", integrity: "Integrity", stage_drift: "Stage drift", inspection_no_report: "Inspection — no report", inspection_overdue: "Inspection overdue", inspection_review: "Inspection review", waiting_customer: "Waiting on customer", callback: "Callback", followup_overdue: "Overdue", lead_untouched: "Untouched", proposal_viewed: "Viewed, unsigned", inbox: "Inbox", proposal_cold: "Going cold", job_crew: "Needs crew", paperwork: "Paperwork", field_report: "Field report", timesheet: "Timesheet" };
  return (<div><h2 className="pt">Work Queue</h2><p className="sub">Worst first. <span className="muted">Keys: J/K move · Enter open</span></p>
    {selItems.length > 0 && <div className="card" style={{ padding: "10px 14px", marginBottom: 10, display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", background: "#f0fdf4" }}><b>{selItems.length} selected</b><select id="bulkAssign" style={{ width: 180 }} defaultValue=""><option value="">Assign to…</option>{team.filter((u: any) => u.permissions?.leads_scope !== "none").map((u: any) => <option key={u.id} value={u.id}>{u.name}</option>)}</select><button className="btn small" onClick={() => { const v = (document.getElementById("bulkAssign") as HTMLSelectElement).value; if (v) bulk("assign", { assignee_id: v }); else setBulkMsg("Pick a person to assign to first."); }}>Assign</button><button className="btn ghost small" onClick={() => bulk("snooze", { days: 1 })}>Snooze 1d</button><button className="btn ghost small" onClick={() => bulk("snooze", { days: 3 })}>Snooze 3d</button><button className="btn ghost small" onClick={() => bulk("task", { title: "Follow up (bulk from queue)" })}>+ Follow-up task</button><button className="btn ghost small" onClick={() => setSel(new Set())}>Clear</button>{bulkMsg && <span className="muted">{bulkMsg}</span>}</div>}
    <div className="rowflex" style={{ marginBottom: 10 }}><button className={`chip ${typeF === "all" ? "on" : ""}`} onClick={() => setTypeF("all")}>All ({q.total})</button>{Object.entries(q.by_type || {}).map(([t, c]: any) => <button key={t} className={`chip ${typeF === t ? "on" : ""}`} onClick={() => setTypeF(t)}>{LBL[t] || t} ({c})</button>)}<button className="btn ghost small" onClick={load}>↻ Refresh</button><button className="chip" title="Single-key shortcuts in the queue (WCAG 2.1.4 — turn them off any time)" onClick={() => { const v = !keysOn; setKeysOn(v); try { localStorage.setItem("wp_keys", v ? "on" : "off"); } catch { /* private mode */ } }}>J/K shortcuts: {keysOn ? "on" : "off"}</button></div>
    {items.length === 0 && <div className="card" style={{ textAlign: "center", padding: 34 }}><h3 style={{ margin: "8px 0 4px" }}>Zero. The pile is clear.</h3><p className="muted">Nothing is waiting on anyone. New leads, mail, and due follow-ups land here the moment they exist.</p></div>}
    {items.map((i: any, ix: number) => <div key={i.id} className="card qRow" style={{ ...(ix === focus ? { outline: "2px solid #166534" } : {}) }}>
      <span className="qCheck">{i.lead_id && i.type !== "approval" ? <input type="checkbox" checked={sel.has(i.id)} onChange={() => toggleSel(i.id)} onClick={e => e.stopPropagation()} style={{ width: 17, height: 17 }} /> : null}</span>
      <span className="tinyBadge qBadge">{LBL[i.type] || i.type}</span>
      <div className="qTitle"><b>{i.title}</b><span className="muted">{i.subtitle}</span></div>
      <span className="qQuick">{i.type === "callback" ? <button className="btn ghost small qDoneBtn" onClick={() => doneQuick(i)}>Done</button> : i.type === "lead_untouched" ? <button className="btn ghost small qDoneBtn" style={{ whiteSpace: "nowrap" }} title="Assign this lead to you — it leaves the untouched pile" onClick={() => assignMine(i)}>Assign to me</button> : null}</span>
      <button className="btn small qBtn" onClick={() => act(i)}>{i.primary?.label || "Open"}</button></div>)}
    {handling && <InboxHandleModal key={handling.id} item={handling} onClose={() => setHandling(null)} onDone={() => { setHandling(null); load(); }} openLead={openLead} go={go} />}
    {handlingOver && <OverdueHandleModal item={handlingOver} onClose={() => setHandlingOver(null)} onDone={() => { setHandlingOver(null); load(); }} openLead={openLead} />}
    {handlingProp && <ProposalHandleModal item={handlingProp} onClose={() => setHandlingProp(null)} onDone={() => { setHandlingProp(null); load(); }} openLead={openLead} />}
  </div>);
}

function Avatar({ u, size = 30 }: any) {
  if (u?.avatar_url) return <img className="avatar" style={{ width: size, height: size }} src={u.avatar_url} alt={u?.name || ""} />;
  const ini = String(u?.name || "?").trim().split(/\s+/).map((w: string) => w[0]).slice(0, 2).join("").toUpperCase();
  return <span className="avatar avatarIni" style={{ width: size, height: size, fontSize: Math.max(10, size * 0.4) }}>{ini}</span>;
}

function JobChat({ jobId, me, users }: any) {
  const [msgs, setMsgs] = useState<any[]>([]); const [draft, setDraft] = useState(""); const [mids, setMids] = useState<string[]>([]);
  const [query, setQuery] = useState<string | null>(null); const boxRef = useRef<any>(null);
  const load = () => { api("/api/jobs/" + jobId + "/messages").then(r => setMsgs(r.messages || [])).catch(() => {}); };
  useEffect(load, [jobId]);
  useEffect(() => { const el = boxRef.current; if (el) el.scrollTop = el.scrollHeight; }, [msgs.length]);
  const team = (users || []).filter((u: any) => u.active !== 0);
  const candidates = query === null ? [] : team.filter((u: any) => u.id !== me?.id && u.name.toLowerCase().includes(query.toLowerCase())).slice(0, 6);
  const onType = (v: string) => { setDraft(v); const mm = v.match(/@([\w ]*)$/); setQuery(mm ? mm[1] : null); };
  const pick = (u: any) => { setDraft(d => d.replace(/@([\w ]*)$/, "@" + u.name + " ")); setMids(x => [...new Set([...x, u.id])]); setQuery(null); };
  const send = async () => { if (!draft.trim()) return; const r = await api("/api/jobs/" + jobId + "/messages", { method: "POST", body: { body: draft, mention_ids: mids } }); setMsgs(x => [...x, r.message]); setDraft(""); setMids([]); setQuery(null); };
  const renderBody = (msg: any) => {
    let parts: any[] = [msg.body]; let mentions: string[] = []; try { mentions = JSON.parse(msg.mentions || "[]"); } catch {}
    for (const mid of mentions) { const u = team.find((t: any) => t.id === mid); if (!u) continue; const tag = "@" + u.name; const next: any[] = []; for (const p of parts) { if (typeof p !== "string") { next.push(p); continue; } const segs = p.split(tag); segs.forEach((s: string, i: number) => { if (i > 0) next.push(<b className="mention" key={mid + i}>@{u.name}</b>); if (s) next.push(s); }); } parts = next; }
    return parts;
  };
  return (<div className="chatBox">
    <div className="chatMsgs" ref={boxRef}>{msgs.length === 0 && <p className="muted" style={{ margin: 4 }}>No team messages yet. Coordinate the crew here — type @ to tag someone; they'll get a bell notification.</p>}
      {msgs.map((msg: any) => <div className="chatMsg" key={msg.id}><Avatar u={{ name: msg.user_name, avatar_url: msg.user_avatar }} size={28} /><div className="chatMain"><div className="chatHead"><b>{msg.user_name}</b><span className="muted">{dt(msg.created_at)}</span></div><div className="chatBody">{renderBody(msg)}</div></div></div>)}
    </div>
    <div className="chatComposer">
      {query !== null && candidates.length > 0 && <div className="mentionPicker">{candidates.map((u: any) => <button key={u.id} onClick={() => pick(u)}><Avatar u={u} size={22} /> {u.name} <span className="muted">{u.role}</span></button>)}</div>}
      <input value={draft} onChange={e => onType(e.target.value)} onKeyDown={e => { if (e.key === "Enter") send(); }} placeholder="Message the team on this job… type @ to tag" />
      <button className="btn" onClick={send}>Send</button>
    </div>
  </div>);
}

function ProfileModal({ user, close, onSaved }: any) {
  const [name, setName] = useState(user.name || ""); const [avatar, setAvatar] = useState<string | null>(user.avatar_url || null);
  const [cur, setCur] = useState(""); const [next, setNext] = useState(""); const [msg, setMsg] = useState(""); const [err, setErr] = useState("");
  const onPhoto = (f: File) => { const rd = new FileReader(); rd.onload = () => { const img = new Image(); img.onload = () => { const c = document.createElement("canvas"); c.width = c.height = 160; const x = c.getContext("2d")!; const s = Math.min(img.width, img.height); x.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, 160, 160); setAvatar(c.toDataURL("image/jpeg", 0.85)); }; img.src = String(rd.result); }; rd.readAsDataURL(f); };
  const save = async () => { setErr(""); try { const r = await api("/api/users/me", { method: "PATCH", body: { name, avatar_url: avatar } }); onSaved(r.user); setMsg("Profile saved ✓"); } catch (e: any) { setErr(e.message); } };
  const savePw = async () => { setErr(""); try { await api("/api/users/me/password", { method: "POST", body: { current: cur, next } }); setCur(""); setNext(""); setMsg("Password changed ✓"); } catch (e: any) { setErr(e.message); } };
  return (<div className="modalWrap"><div className="modal" style={{ maxWidth: 460 }}>
    <div className="rowflex" style={{ justifyContent: "space-between" }}><h3 style={{ margin: 0 }}>Your profile</h3><button className="btn ghost small" onClick={close}>Close</button></div>
    {err && <div className="err">{err}</div>}{msg && <div className="okbox">{msg}</div>}
    <div className="rowflex" style={{ gap: 14, marginTop: 12 }}><Avatar u={{ name, avatar_url: avatar }} size={64} /><div><label className="btn ghost small" style={{ cursor: "pointer" }}>Change photo<input type="file" accept="image/*" hidden onChange={e => e.target.files?.[0] && onPhoto(e.target.files[0])} /></label>{avatar && <button className="btn ghost small" onClick={() => setAvatar(null)}>Remove</button>}<p className="muted" style={{ margin: "6px 0 0", fontSize: 12 }}>Square-cropped automatically. Shows next to your name everywhere — chat, approvals, activity.</p></div></div>
    <label className="f">Your name</label><input value={name} onChange={e => setName(e.target.value)} />
    <label className="f">Email</label><input value={user.email} disabled />
    <div className="rowflex" style={{ gap: 10, marginTop: 10 }}><span className="tinyBadge" style={{ background: "#e7f6ec", color: "#14532d" }}>{user.role}</span><span className="muted">{user.workspace_name}</span><span style={{ flex: 1 }} /><span className="muted">Approval limit: <b>{user.role === "OWNER" ? "Unlimited (owner)" : (user.approval_limit > 0 ? money(user.approval_limit) : "Set by role policy")}</b></span></div>
    <div className="rowflex" style={{ marginTop: 14 }}><button className="btn" onClick={save}>Save profile</button><span style={{ flex: 1 }} /><button className="btn ghost" onClick={async () => { await fetch("/api/auth/logout", { method: "POST" }).catch(() => {}); location.reload(); }}>Sign out</button></div>
    <h4 style={{ marginTop: 20 }}>Change password</h4>
    <label className="f">Current password</label><input type="password" value={cur} onChange={e => setCur(e.target.value)} />
    <label className="f">New password (8+ characters)</label><input type="password" value={next} onChange={e => setNext(e.target.value)} />
    <button className="btn ghost" style={{ marginTop: 10 }} onClick={savePw}>Change password</button>
  </div></div>);
}

function JobTimeSheet({ leadId, close, onLogged }: any) {
  const [roster, setRoster] = useState<any[]>([]); const [entries, setEntries] = useState<any[]>([]); const [msg, setMsg] = useState("");
  const [f, setF] = useState<any>({ worker_name: "", entry_date: new Date().toISOString().slice(0, 10), hours: "", note: "" });
  const loadE = () => { api(`/api/leads/${leadId}/labor`).then((l: any) => setEntries(l.entries || [])).catch(() => {}); };
  useEffect(() => { api("/api/workers").then(setRoster).catch(() => {}); loadE(); }, []);
  const save = async () => { if (!f.worker_name.trim() || !(Number(f.hours) > 0)) { setMsg("Pick or type a worker name and the hours first."); return; }
    try { const r = await api(`/api/leads/${leadId}/time`, { method: "POST", body: { worker_name: f.worker_name.trim(), entry_date: f.entry_date, hours: Number(f.hours), note: f.note } });
      toast(r.rated ? `Logged ${r.entry.hours}h for ${r.worker.name} ✓` : `Logged for ${r.worker.name} — no rate class set, costed $0 (Settings → Workers)`);
      setF({ ...f, hours: "", note: "" }); loadE(); onLogged && onLogged();
    } catch (e: any) { setMsg("Not saved: " + e.message); } };
  return (<div className="modalWrap" style={{ zIndex: 70 }}><div className="modal" style={{ maxWidth: 480 }}>
    <div className="rowflex" style={{ justifyContent: "space-between" }}><h3 style={{ margin: 0 }}>Log time on this job</h3><button className="btn ghost small" onClick={close}>✕</button></div>
    <p className="muted" style={{ margin: "6px 0 10px" }}>A name is all a worker needs — no account, no seat. Hours land on the job's timesheet and labor cost immediately.</p>
    <label className="f">Worker</label>
    <input list="jobRosterNames" placeholder="Worker name — type a new one to add them" value={f.worker_name} onChange={e => setF({ ...f, worker_name: e.target.value })} />
    <datalist id="jobRosterNames">{roster.filter((w: any) => w.active).map((w: any) => <option key={w.id} value={w.name}>{w.class_name || "no class"}</option>)}</datalist>
    <div className="formgrid" style={{ marginTop: 10 }}><div><label className="f">Date</label><input type="date" value={f.entry_date} onChange={e => setF({ ...f, entry_date: e.target.value })} /></div>
    <div><label className="f">Hours</label><input type="number" step="0.25" min="0" placeholder="e.g. 6.5" value={f.hours} onChange={e => setF({ ...f, hours: e.target.value })} /></div></div>
    <div className="rowflex" style={{ marginTop: 8 }}>{[2, 4, 6, 8].map(h => <button key={h} className="btn ghost small" onClick={() => setF({ ...f, hours: String(h) })}>{h}h</button>)}</div>
    <label className="f" style={{ marginTop: 10 }}>Note (optional)</label>
    <input placeholder="What got done…" value={f.note} onChange={e => setF({ ...f, note: e.target.value })} />
    {msg && <div className="err" style={{ marginTop: 10 }}>{msg}</div>}
    <div className="rowflex" style={{ marginTop: 14 }}><button className="btn" onClick={save}>Log time</button><button className="btn ghost" onClick={close}>Done</button></div>
    {entries.length > 0 && <div style={{ marginTop: 16 }}><h4 style={{ margin: "0 0 6px" }}>Recent entries on this job</h4>{entries.slice(0, 6).map((e: any) => <p key={e.id} className="muted" style={{ margin: "3px 0" }}>• {e.worker || e.worker_name || ""} — {e.hours}h · {String(e.entry_date || e.created_at || "").slice(0, 10)}{e.amount ? " · " + money(e.amount) : ""}</p>)}</div>}
  </div></div>);
}

function PacketModal({ jobId, close, onSent }: any) {
  const [pv, setPv] = useState<any>(null); const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  useEffect(() => { api(`/api/jobs/${jobId}/packet/preview`, { method: "POST", body: {} }).then(setPv).catch((e: any) => setErr(e.message)); }, []);
  const sendApp = async () => { setBusy(true); const r = await api(`/api/jobs/${jobId}/packet`, { method: "POST", body: {} }).catch((e: any) => ({ error: e.message })); setBusy(false);
    if (r.error) { toast("Packet not sent: " + r.error); return; }
    toast(r.status === "test_mode" ? "Packet recorded — email is in test mode, so it was NOT delivered. Download it and send it from your own email if it has to go today." : "Job packet sent to the customer ✓"); onSent && onSent(); close(); };
  return (<div className="modalWrap" style={{ zIndex: 70 }}><div className="modal" style={{ maxWidth: 560 }}>
    <div className="rowflex" style={{ justifyContent: "space-between" }}><h3 style={{ margin: 0 }}>Job packet</h3><button className="btn ghost small" onClick={close}>✕</button></div>
    {err && <div className="err" style={{ marginTop: 10 }}>{err} You can still download the packet below and send it yourself.</div>}
    {!pv && !err && <p className="muted">Preparing the packet…</p>}
    {pv && <><p className="muted" style={{ margin: "8px 0 2px" }}>To: <b>{pv.to_name} &lt;{pv.to}&gt;</b></p>
      <p style={{ margin: "2px 0" }}><b>{pv.subject}</b></p>
      <pre style={{ whiteSpace: "pre-wrap", background: "#f7f8f6", border: "1px solid #e3e8e3", borderRadius: 10, padding: 12, fontSize: 13, maxHeight: 220, overflow: "auto" }}>{pv.body}</pre>
      <p style={{ margin: "8px 0 2px" }}><b>The download includes:</b></p>
      <div className="rowflex">{pv.includes.map((i: any, k: number) => <span key={k} className="chip">{i.name}</span>)}</div>
      {pv.email_test_mode && <p className="muted" style={{ marginTop: 10 }}>Sending from the app is in <b>test mode</b> until the email provider is connected — the packet is recorded but not delivered. Downloading and sending from your own email works today.</p>}
      <div className="rowflex" style={{ marginTop: 14 }}>
        <button className="btn" disabled={busy} onClick={sendApp}>Send from Workpile</button>
        <a className="btn ghost" href={`/api/jobs/${jobId}/packet/download`} onClick={() => { toast("Packet downloaded — send it from your own email"); onSent && onSent(); }}>⬇ Download packet (.zip)</a>
        <button className="btn ghost" onClick={close}>Cancel</button>
      </div></>}
    {err && <div className="rowflex" style={{ marginTop: 14 }}><a className="btn" href={`/api/jobs/${jobId}/packet/download`} onClick={() => { toast("Packet downloaded — send it from your own email"); onSent && onSent(); }}>⬇ Download packet (.zip)</a><button className="btn ghost" onClick={close}>Cancel</button></div>}
  </div></div>);
}

// v78 — Work orders inside a project + the dedicated Projects tab (docs/CHAIN-MODEL.md).
const WO_STATUSES: [string, string][] = [["planned", "Planned"], ["scheduled", "Scheduled"], ["in_progress", "In progress"], ["on_hold", "On hold"], ["completed", "Completed"], ["cancelled", "Cancelled"]];
const woPill = (st: string) => ({ planned: "#E2E8F0|#334155", scheduled: "#DBEAFE|#1E40AF", in_progress: "#DCFCE7|#166534", on_hold: "#FEF3C7|#92400E", completed: "#0E5C3A|#FFFFFF", cancelled: "#FEE2E2|#991B1B" } as any)[st] || "#E2E8F0|#334155";
function WOCosts({ wo, users, workers, siblings, onPatch, refresh }: any) {
  const [classes, setClasses] = useState<any[]>([]);
  const [tf, setTf] = useState<any>({ person: "", hours: "", work_date: new Date().toISOString().slice(0, 10), labor_class_id: "", note: "" });
  const [mf, setMf] = useState<any>({ description: "", qty: 1, unit_cost: "", supplier: "" });
  const [chkLabel, setChkLabel] = useState("");
  const [msg, setMsg] = useState("");
  useEffect(() => { api("/api/labor-classes").then((c: any) => setClasses(Array.isArray(c) ? c : [])).catch(() => {}); }, []);
  const money = (n: any) => "$" + Number(n || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const post = async (path: string, body: any, method = "POST") => { setMsg(""); try { await api(path, { method, body }); refresh(); } catch (e: any) { setMsg(e.message); } };
  const personOpts = [...(users || []).map((u: any) => ({ v: "u:" + u.id, l: u.name })), ...(workers || []).map((w: any) => ({ v: "w:" + w.id, l: w.name + " (roster)" }))];
  const addTime = () => { if (!tf.person || !tf.hours) return setMsg("Pick a person and hours"); const [kind, pid] = tf.person.split(":"); post(`/api/work-orders/${wo.id}/time`, { user_id: kind === "u" ? pid : undefined, worker_id: kind === "w" ? pid : undefined, hours: Number(tf.hours), work_date: tf.work_date, labor_class_id: tf.labor_class_id || undefined, note: tf.note }); setTf({ ...tf, hours: "", note: "" }); };
  const startTimer = () => { if (!tf.person) return setMsg("Pick a person to start their timer"); const [kind, pid] = tf.person.split(":"); if (kind !== "u") return setMsg("Timers run for team members — roster workers log hours manually"); post(`/api/work-orders/${wo.id}/time/start`, { user_id: pid, labor_class_id: tf.labor_class_id || undefined }); };
  return <div style={{ marginTop: 10 }}>
    {msg && <p className="muted" style={{ color: "#991B1B" }}>{msg}</p>}
    <div className="rowflex" style={{ flexWrap: "wrap" }}>
      <label className="f" style={{ flex: 1, minWidth: 110 }}>Est. hours<input type="number" defaultValue={wo.est_hours ?? ""} onBlur={e => onPatch(wo.id, { est_hours: e.target.value === "" ? null : Number(e.target.value) })} /></label>
      <label className="f" style={{ flex: 1, minWidth: 110 }}>Progress %<input type="number" min={0} max={100} defaultValue={wo.percent_complete ?? 0} onBlur={e => onPatch(wo.id, { percent_complete: Number(e.target.value) })} /></label>
      <label className="f" style={{ flex: 2, minWidth: 160 }}>Depends on (must finish first)<select value={wo.depends_on_id || ""} onChange={e => onPatch(wo.id, { depends_on_id: e.target.value || null })}><option value="">— none —</option>{(siblings || []).filter((x: any) => x.id !== wo.id).map((x: any) => <option key={x.id} value={x.id}>{x.display_no} — {x.title}</option>)}</select></label>
    </div>
    <div className="muted" style={{ fontSize: 12.5 }}>{wo.time?.actual_hours ?? 0}h logged{wo.est_hours ? ` of ${wo.est_hours}h est.` : ""} · Labor {money(wo.time?.labor_cost)} · Materials {money(wo.materials?.cost)} · <b>Total cost {money(wo.cost_total)}</b></div>
    <div style={{ marginTop: 8 }}><b style={{ fontSize: 13 }}>Time</b>
      {(wo.time_entries || []).map((e: any) => <div key={e.id} className="rowflex" style={{ fontSize: 12.5, gap: 6 }}>
        <span style={{ flex: 1 }}>{e.person_name || "—"} · {e.work_date || String(e.started_at || "").slice(0, 10)}{e.note ? " · " + e.note : ""}</span>
        {e.started_at && !e.ended_at ? <><span className="tinyBadge" style={{ background: "#E0EFFF", color: "#1D4ED8" }}>timer running</span><button className="btn ghost small" onClick={() => post(`/api/time-entries/${e.id}/stop`, {})}>Stop</button></>
        : <span>{e.hours}h{e.rate ? ` × $${e.rate} = ${money(e.cost)}` : ""}</span>}
        <button className="btn ghost small" style={{ padding: "0 4px" }} onClick={() => post(`/api/time-entries/${e.id}`, undefined, "DELETE")}>✕</button>
      </div>)}
      <div className="rowflex" style={{ marginTop: 5, flexWrap: "wrap", gap: 5 }}>
        <select value={tf.person} onChange={e => setTf({ ...tf, person: e.target.value })} style={{ width: "auto" }}><option value="">Person…</option>{personOpts.map(o => <option key={o.v} value={o.v}>{o.l}</option>)}</select>
        <select value={tf.labor_class_id} onChange={e => setTf({ ...tf, labor_class_id: e.target.value })} style={{ width: "auto" }}><option value="">Labor class…</option>{classes.map((c: any) => <option key={c.id} value={c.id}>{c.name} (${c.private_rate}/h)</option>)}</select>
        <input type="number" placeholder="Hours" style={{ width: 76 }} value={tf.hours} onChange={e => setTf({ ...tf, hours: e.target.value })} />
        <input type="date" style={{ width: 140 }} value={tf.work_date} onChange={e => setTf({ ...tf, work_date: e.target.value })} />
        <input placeholder="Note" style={{ flex: 1, minWidth: 100 }} value={tf.note} onChange={e => setTf({ ...tf, note: e.target.value })} />
        <button className="btn ghost small" onClick={addTime}>+ Log time</button>
        <button className="btn ghost small" onClick={startTimer}>▶ Start timer</button>
      </div>
    </div>
    <div style={{ marginTop: 8 }}><b style={{ fontSize: 13 }}>Materials ({(wo.materials_list || []).length})</b>
      {(wo.materials_list || []).map((m: any) => <div key={m.id} className="rowflex" style={{ fontSize: 12.5, gap: 6 }}><span style={{ flex: 1 }}>{m.description}{m.supplier ? " · " + m.supplier : ""}</span><span>{m.qty} × ${m.unit_cost} = {money(m.qty * m.unit_cost)}</span><MatFiles matId={m.id} /><button className="btn ghost small" style={{ padding: "0 4px" }} onClick={() => post(`/api/materials/${m.id}`, undefined, "DELETE")}>✕</button></div>)}
      <div className="rowflex" style={{ marginTop: 5, flexWrap: "wrap", gap: 5 }}>
        <input placeholder="Description — e.g. 6-mil poly sheeting" style={{ flex: 2, minWidth: 150 }} value={mf.description} onChange={e => setMf({ ...mf, description: e.target.value })} />
        <input type="number" placeholder="Qty" style={{ width: 64 }} value={mf.qty} onChange={e => setMf({ ...mf, qty: e.target.value })} />
        <input type="number" placeholder="Unit $" style={{ width: 84 }} value={mf.unit_cost} onChange={e => setMf({ ...mf, unit_cost: e.target.value })} />
        <input placeholder="Supplier" style={{ flex: 1, minWidth: 100 }} value={mf.supplier} onChange={e => setMf({ ...mf, supplier: e.target.value })} />
        <button className="btn ghost small" onClick={() => { if (!mf.description.trim()) return setMsg("Describe the material"); post(`/api/work-orders/${wo.id}/materials`, { description: mf.description, qty: Number(mf.qty) || 1, unit_cost: Number(mf.unit_cost) || 0, supplier: mf.supplier }); setMf({ description: "", qty: 1, unit_cost: "", supplier: "" }); }}>+ Add</button>
      </div>
    </div>
    <div style={{ marginTop: 8 }}><b style={{ fontSize: 13 }}>Checklist ({wo.checklist?.done ?? 0}/{(wo.checklist_items || []).length})</b>
      {(wo.checklist_items || []).map((c: any) => <div key={c.id} className="rowflex" style={{ fontSize: 12.5, gap: 6 }}>
        <input type="checkbox" checked={!!c.done} onChange={e => post(`/api/wo-checklist/${c.id}`, { done: e.target.checked }, "PATCH")} />
        <span style={{ flex: 1, textDecoration: c.done ? "line-through" : "none", color: c.done ? "#5B6B62" : "inherit" }}>{c.label}</span>
        <button className="btn ghost small" style={{ padding: "0 4px" }} onClick={() => post(`/api/wo-checklist/${c.id}`, undefined, "DELETE")}>✕</button>
      </div>)}
      <div className="rowflex" style={{ marginTop: 5, gap: 5 }}>
        <input placeholder="Add a checklist item — e.g. Waste manifest signed" style={{ flex: 1 }} value={chkLabel} onChange={e => setChkLabel(e.target.value)} />
        <button className="btn ghost small" onClick={() => { if (!chkLabel.trim()) return; post(`/api/work-orders/${wo.id}/checklist`, { label: chkLabel }); setChkLabel(""); }}>+ Add</button>
      </div>
    </div>
  </div>;
}
function WOTemplatesEditor() {
  const [tpls, setTpls] = useState<any[]>([]); const [edit, setEdit] = useState<any>(null); const [msg, setMsg] = useState("");
  const load = () => { api("/api/wo-templates").then((t: any) => setTpls(Array.isArray(t) ? t : [])).catch(() => {}); };
  useEffect(load, []);
  const save = async () => { try { if (edit.id) await api("/api/wo-templates/" + edit.id, { method: "PATCH", body: edit }); else await api("/api/wo-templates", { method: "POST", body: edit }); setEdit(null); setMsg("Saved."); load(); } catch (e: any) { setMsg(e.message); } };
  return <div style={{ marginTop: 18 }}>
    <h3>Work order templates</h3>
    <p className="muted" style={{ fontSize: 12.5 }}>Standard splits applied to a project in one click — the work orders are created in order, each depending on the one before it.</p>
    {msg && <p className="muted">{msg}</p>}
    {tpls.map(t => <div key={t.id} className="rowflex" style={{ padding: "6px 0", borderBottom: "1px solid #EEF2EF" }}><span style={{ flex: 1 }}><b>{t.name}</b> <span className="muted">· {(t.items || []).length} work orders</span></span><button className="btn ghost small" onClick={() => setEdit(JSON.parse(JSON.stringify(t)))}>Edit</button></div>)}
    {!edit && <button className="btn ghost small" style={{ marginTop: 8 }} onClick={() => setEdit({ id: "", name: "", items: [{ title: "", description: "", est_hours: "" }] })}>+ New template</button>}
    {edit && <div className="card" style={{ padding: 10, marginTop: 8 }}>
      <label className="f">Name<input value={edit.name} onChange={e => setEdit({ ...edit, name: e.target.value })} /></label>
      {(edit.items || []).map((it: any, ii: number) => <div key={ii} className="rowflex" style={{ gap: 5, marginTop: 5, flexWrap: "wrap" }}>
        <input style={{ flex: 2, minWidth: 150 }} placeholder="Work order title" value={it.title} onChange={e => { const items = [...edit.items]; items[ii] = { ...items[ii], title: e.target.value }; setEdit({ ...edit, items }); }} />
        <input type="number" style={{ width: 84 }} placeholder="Est. hrs" value={it.est_hours ?? ""} onChange={e => { const items = [...edit.items]; items[ii] = { ...items[ii], est_hours: e.target.value }; setEdit({ ...edit, items }); }} />
        <input style={{ flex: 2, minWidth: 150 }} placeholder="Scope / description" value={it.description || ""} onChange={e => { const items = [...edit.items]; items[ii] = { ...items[ii], description: e.target.value }; setEdit({ ...edit, items }); }} />
        <button className="btn ghost small" onClick={() => setEdit({ ...edit, items: edit.items.filter((_: any, j: number) => j !== ii) })}>✕</button>
      </div>)}
      <div className="rowflex" style={{ marginTop: 8 }}><button className="btn ghost small" onClick={() => setEdit({ ...edit, items: [...edit.items, { title: "", description: "", est_hours: "" }] })}>+ Work order</button><span style={{ flex: 1 }} /><button className="btn small" onClick={save}>Save template</button><button className="btn ghost small" onClick={() => setEdit(null)}>Cancel</button></div>
    </div>}
  </div>;
}
function MatFiles({ matId }: any) {
  const [files, setFiles] = useState<any[] | null>(null); const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  const load = () => { api(`/api/attachments?entity_type=wo_material&entity_id=${matId}`).then((f: any) => setFiles(Array.isArray(f) ? f : [])).catch(() => setFiles([])); };
  const upload = (e: any) => { const f = e.target.files?.[0]; if (!f) return; setBusy(true); setErr(""); const r = new FileReader(); r.onload = async () => { try { await api("/api/attachments", { method: "POST", body: { entity_type: "wo_material", entity_id: matId, name: f.name, mime: f.type || "application/octet-stream", data_base64: String(r.result).split(",")[1] } }); load(); } catch (er: any) { setErr(er.message); } setBusy(false); }; r.readAsDataURL(f); };
  return <span style={{ display: "inline-flex", gap: 4, alignItems: "center" }}>
    <button className="btn ghost small" style={{ padding: "0 5px" }} onClick={() => files === null ? load() : setFiles(null)}>Files{files !== null ? ` (${files.length})` : ""}</button>
    <label className="btn ghost small" style={{ padding: "0 5px", cursor: "pointer" }}>{busy ? "…" : "＋ file"}<input type="file" accept="image/*,.pdf,.doc,.docx" style={{ display: "none" }} onChange={upload} /></label>
    {err && <span style={{ color: "#991B1B" }}>{err}</span>}
    {files !== null && files.length > 0 && <span style={{ display: "block", width: "100%" }}>{files.map(f => <a key={f.id} href={`/api/attachments/${f.id}/download`} target="_blank" rel="noreferrer" style={{ display: "block", fontSize: 11.5 }}>{f.name} <span className="muted">({f.category || "file"})</span></a>)}</span>}
  </span>;
}
function ProjectFiles({ jobId }: any) {
  const [files, setFiles] = useState<any[]>([]); const [cat, setCat] = useState(""); const [q, setQ] = useState("");
  useEffect(() => { api(`/api/jobs/${jobId}/files`).then((f: any) => setFiles(Array.isArray(f) ? f : [])).catch(() => {}); }, [jobId]);
  const cats = [...new Set(files.map(f => f.category || "other"))];
  const shown = files.filter(f => (!cat || (f.category || "other") === cat) && (!q || (f.name + " " + (f.caption || "")).toLowerCase().includes(q.toLowerCase())));
  return <div className="card" style={{ padding: 12, marginTop: 10 }}>
    <div className="rowflex"><b>Project files ({files.length})</b><span style={{ flex: 1 }} />
      <select value={cat} onChange={e => setCat(e.target.value)} style={{ width: "auto" }}><option value="">All categories</option>{cats.map(c => <option key={c} value={c}>{c}</option>)}</select>
      <Typeahead placeholder="Search files…" style={{ width: 170 }} value={q} onChange={setQ} items={files.map((x: any) => ({ label: x.name, sub: x.category || "" }))} /></div>
    {shown.length === 0 && <p className="muted" style={{ fontSize: 12.5, marginTop: 6 }}>No files match. Uploads on work orders, inspections and materials land here automatically, organized by category.</p>}
    <div style={{ marginTop: 6 }}>{shown.map(f => <div key={f.id} className="rowflex" style={{ fontSize: 12.5, padding: "4px 0", borderBottom: "1px solid #F0F3F0" }}>
      <a href={`/api/attachments/${f.id}/download`} target="_blank" rel="noreferrer" style={{ flex: 1 }}><Ico n="file" s={13} /> {f.name}</a>
      <span className="tinyBadge">{f.category || "other"}</span><span className="muted">via {f.via}</span><span className="muted">{String(f.created_at || "").slice(0, 10)}</span>
    </div>)}</div>
  </div>;
}
function InspReports({ insp, photos }: any) {
  const [tpls, setTpls] = useState<any[]>([]); const [tpl, setTpl] = useState(""); const [reports, setReports] = useState<any[]>([]);
  const [review, setReview] = useState(false); const [summary, setSummary] = useState(""); const [cover, setCover] = useState(""); const [excl, setExcl] = useState<string[]>([]);
  const [msg, setMsg] = useState(""); const [busy, setBusy] = useState(false);
  const loadReports = () => { api(`/api/inspections/${insp.id}/reports`).then((r: any) => setReports(Array.isArray(r) ? r : [])).catch(() => {}); };
  useEffect(() => { api("/api/report-templates").then((t: any) => { setTpls(Array.isArray(t) ? t : []); if (Array.isArray(t) && t[0]) setTpl(t[0].id); }).catch(() => {}); loadReports(); }, []);
  const generate = async () => { setBusy(true); setMsg(""); try { await api(`/api/inspections/${insp.id}/reports`, { method: "POST", body: { template_id: tpl || undefined, overrides: { summary: summary || undefined, cover_photo_id: cover || undefined, exclude_photo_ids: excl } } }); setReview(false); loadReports(); setMsg("Report generated."); } catch (e: any) { setMsg(e.message + " — close the inspection first (record a result) if it is still open."); } setBusy(false); };
  const imgPhotos = (photos || []).filter((p: any) => (p.mime || "").startsWith("image/"));
  return <div style={{ marginTop: 12 }}>
    <b style={{ fontSize: 13 }}>Reports</b>
    {msg && <p className="muted" style={{ fontSize: 12.5 }}>{msg}</p>}
    <div className="rowflex" style={{ marginTop: 5, flexWrap: "wrap", gap: 5 }}>
      <select value={tpl} onChange={e => setTpl(e.target.value)} style={{ width: "auto" }}>{tpls.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
      <a className="btn ghost small" href={`/api/inspections/${insp.id}/report-preview${tpl ? `?template_id=${tpl}` : ""}`} target="_blank" rel="noreferrer">Preview</a>
      <button className="btn small" disabled={insp.status !== "closed"} title={insp.status !== "closed" ? "Close the inspection first" : ""} onClick={() => { setSummary(insp.summary || ""); setExcl([]); setCover(""); setReview(true); }}>Generate report</button>
      {insp.status !== "closed" && <span className="muted" style={{ fontSize: 12 }}>Available once the inspection is closed with a result.</span>}
    </div>
    {reports.map(r => <div key={r.id} className="rowflex" style={{ fontSize: 12.5, padding: "4px 0", borderBottom: "1px solid #F0F3F0" }}>
      <span style={{ flex: 1 }}>{r.number} · v{r.version} <span className="tinyBadge">{r.format === "pdf" ? "PDF" : "HTML"}</span> <span className="muted">{String(r.created_at || "").slice(0, 10)}</span></span>
      <a className="btn ghost small" href={`/api/reports/${r.id}/download`} target="_blank" rel="noreferrer">Download</a>
      <button className="btn ghost small" onClick={() => { navigator.clipboard?.writeText(`${location.origin}/report/${r.share_token}`); setMsg("Share link copied."); }}>Copy share link</button>
      <a className="btn ghost small" href={`/api/reports/${r.id}/docx`}>DOCX</a>
      <button className="btn ghost small" onClick={async () => { try { const out: any = await api(`/api/reports/${r.id}/send`, { method: "POST", body: {} }); setMsg(`Report sent to ${out.to} ✓`); } catch (e: any) { setMsg(e.message); } }}>Send to client</button>
    </div>)}
    {review && <div className="modalWrap" onClick={() => setReview(false)}><div className="modal" style={{ maxWidth: 640 }} onClick={e => e.stopPropagation()}>
      <h3 style={{ marginTop: 0 }}>Review before generating</h3>
      <label className="f">Executive summary (report-only edit)<textarea rows={3} value={summary} onChange={e => setSummary(e.target.value)} /></label>
      <label className="f">Cover photo<select value={cover} onChange={e => setCover(e.target.value)}><option value="">First included photo</option>{imgPhotos.map((p: any) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
      {imgPhotos.length > 0 && <><b style={{ fontSize: 12.5 }}>Photos in this report</b>
      <div style={{ maxHeight: 180, overflowY: "auto", marginTop: 4 }}>{imgPhotos.map((p: any) => <label key={p.id} className="rowflex" style={{ fontSize: 12.5, gap: 6 }}><input type="checkbox" checked={!excl.includes(p.id)} onChange={e => setExcl(x => e.target.checked ? x.filter(i => i !== p.id) : [...x, p.id])} /><span style={{ flex: 1 }}>{p.name}</span><span className="muted">{p.tag || ""}</span></label>)}</div></>}
      <div className="rowflex" style={{ marginTop: 12 }}><span style={{ flex: 1 }} /><button className="btn ghost" onClick={() => setReview(false)}>Cancel</button><button className="btn" disabled={busy} onClick={generate}>{busy ? "Generating…" : "Generate PDF"}</button></div>
    </div></div>}
  </div>;
}
function ReportTemplatesEditor() {
  const [tpls, setTpls] = useState<any[]>([]); const [edit, setEdit] = useState<any>(null); const [msg, setMsg] = useState("");
  const [focusKey, setFocusKey] = useState("");
  const load = () => { api("/api/report-templates?all=1").then((t: any) => setTpls(Array.isArray(t) ? t : [])).catch(() => {}); };
  useEffect(load, []);
  const BLOCK_LABELS: Record<string, string> = { cover: "Cover page", letter: "Transmittal letter", toc: "Table of contents", summary: "Executive summary", details: "Inspection details", scope: "Scope of work", work_done: "Work done", results: "Results (full checklist)", findings: "Findings & recommendations", photos: "Photo appendix", notes: "Notes", limitations: "Limitations & exclusions", signoff: "Sign-offs", appendix_docs: "Appendix — documents", static: "Custom section (rich text)", pagebreak: "Page break" };
  const FIELDS = ["client", "site_address", "project_no", "work_order_no", "inspection_no", "inspector", "license_no", "date", "result", "company", "summary"];
  const save = async () => { try { if (edit.id) await api("/api/report-templates/" + edit.id, { method: "PATCH", body: edit }); else await api("/api/report-templates", { method: "POST", body: edit }); setEdit(null); setMsg("Saved."); load(); } catch (e: any) { setMsg(e.message); } };
  const move = (i: number, d: number) => { const blocks = [...edit.blocks]; const j = i + d; if (j < 0 || j >= blocks.length) return; [blocks[i], blocks[j]] = [blocks[j], blocks[i]]; setEdit({ ...edit, blocks }); };
  const setBlock = (i: number, settings: any) => { const blocks = [...edit.blocks]; blocks[i] = { ...blocks[i], settings: { ...(blocks[i].settings || {}), ...settings } }; setEdit({ ...edit, blocks }); };
  const insertField = (f: string) => {
    if (!edit) return; const token = `{{${f}}}`;
    if (focusKey === "footer") { setEdit({ ...edit, branding: { ...edit.branding, footer_text: (edit.branding.footer_text || "") + token } }); return; }
    const m = focusKey.match(/^(\w+):(\d+)$/); if (!m) { setMsg("Click into a text field first, then tap a merge field to insert it."); return; }
    const i = Number(m[2]); setBlock(i, { text: ((edit.blocks[i].settings || {}).text || "") + token });
  };
  return <div style={{ marginTop: 18 }}>
    <h3>Report templates</h3>
    <p className="muted" style={{ fontSize: 12.5 }}>What a generated inspection report looks like — blocks, order, branding. Reports already generated never change when a template is edited.</p>
    {msg && <p className="muted">{msg}</p>}
    {tpls.map(t => <div key={t.id} className="rowflex" style={{ padding: "6px 0", borderBottom: "1px solid #EEF2EF" }}>
      <span style={{ flex: 1 }}><b>{t.name}</b> <span className="muted">· {(t.blocks || []).length} blocks</span> {!t.active && <span className="tinyBadge">inactive</span>}</span>
      <a className="btn ghost small" href={`/api/report-templates/${t.id}/sample-preview`} target="_blank" rel="noreferrer">Preview</a>
      <button className="btn ghost small" onClick={() => setEdit(JSON.parse(JSON.stringify(t)))}>Edit</button>
      <button className="btn ghost small" onClick={async () => { await api("/api/report-templates/" + t.id, { method: "PATCH", body: { active: !t.active } }); load(); }}>{t.active ? "Deactivate" : "Activate"}</button>
    </div>)}
    {!edit && <button className="btn ghost small" style={{ marginTop: 8 }} onClick={() => { const std = tpls.find(t => t.name === "Standard Inspection Report"); setEdit({ id: "", name: "New report template", blocks: std ? JSON.parse(JSON.stringify(std.blocks)) : [], branding: std ? JSON.parse(JSON.stringify(std.branding)) : { accent: "#0E5C3A", footer: true, footer_text: "" } }); }}>+ New template (starts as a copy of Standard)</button>}
    {edit && <div className="card" style={{ padding: 12, marginTop: 8 }}>
      <label className="f">Name<input value={edit.name} onChange={e => setEdit({ ...edit, name: e.target.value })} /></label>
      <div className="rowflex" style={{ flexWrap: "wrap", gap: 8 }}>
        <label className="f" style={{ flex: 1, minWidth: 130 }}>Accent color<input type="color" value={edit.branding.accent || "#0E5C3A"} onChange={e => setEdit({ ...edit, branding: { ...edit.branding, accent: e.target.value } })} /></label>
        <label className="f" style={{ flex: 2, minWidth: 200 }}>Client logo URL (cover, optional)<input value={edit.branding.client_logo_url || ""} onChange={e => setEdit({ ...edit, branding: { ...edit.branding, client_logo_url: e.target.value } })} placeholder="https://…" /></label>
        <label className="f" style={{ flex: 2, minWidth: 200 }}>Footer text<input value={edit.branding.footer_text || ""} onFocus={() => setFocusKey("footer")} onChange={e => setEdit({ ...edit, branding: { ...edit.branding, footer_text: e.target.value } })} /></label>
        <label className="f" style={{ minWidth: 110 }}>Footer on reports<input type="checkbox" checked={edit.branding.footer !== false} onChange={e => setEdit({ ...edit, branding: { ...edit.branding, footer: e.target.checked } })} /></label>
      </div>
      <div className="rowflex" style={{ flexWrap: "wrap", gap: 4, margin: "6px 0" }}><span className="muted" style={{ fontSize: 12 }}>Merge fields:</span>{FIELDS.map(f => <button key={f} className="btn ghost small" onClick={() => insertField(f)}>{`{{${f}}}`}</button>)}</div>
      {(edit.blocks || []).map((b: any, i: number) => <div key={i} className="card" style={{ padding: 8, marginTop: 6 }}>
        <div className="rowflex"><b style={{ fontSize: 13, flex: 1 }}>{i + 1}. {BLOCK_LABELS[b.type] || b.type}</b>
          <button className="btn ghost small" onClick={() => move(i, -1)}>↑</button>
          <button className="btn ghost small" onClick={() => move(i, 1)}>↓</button>
          <button className="btn ghost small" onClick={() => setEdit({ ...edit, blocks: [...edit.blocks.slice(0, i + 1), JSON.parse(JSON.stringify(b)), ...edit.blocks.slice(i + 1)] })}>Duplicate</button>
          <button className="btn ghost small" onClick={() => setEdit({ ...edit, blocks: edit.blocks.filter((_: any, j: number) => j !== i) })}>✕</button></div>
        {b.type === "cover" && <label className="f">Hero photo on cover<input type="checkbox" checked={b.settings?.hero !== false} onChange={e => setBlock(i, { hero: e.target.checked })} /></label>}
        {b.type === "summary" && <label className="f">Counts dashboard<input type="checkbox" checked={b.settings?.counts !== false} onChange={e => setBlock(i, { counts: e.target.checked })} /></label>}
        {b.type === "results" && <label className="f">Show unanswered / N-A items<input type="checkbox" checked={b.settings?.show_na !== false} onChange={e => setBlock(i, { show_na: e.target.checked })} /></label>}
        {b.type === "photos" && <label className="f">Photos per row<select value={b.settings?.layout || 2} onChange={e => setBlock(i, { layout: Number(e.target.value) })}><option value={2}>2</option><option value={3}>3</option></select></label>}
        {b.type === "limitations" && <label className="f">Text<textarea rows={3} value={b.settings?.text || ""} onFocus={() => setFocusKey(`limitations:${i}`)} onChange={e => setBlock(i, { text: e.target.value })} /></label>}
        {b.type === "letter" && <label className="f">Letter text<textarea rows={4} value={b.settings?.text || ""} onFocus={() => setFocusKey(`letter:${i}`)} onChange={e => setBlock(i, { text: e.target.value })} placeholder={"Dear {{client}}, …"} /></label>}
        {b.type === "static" && <><label className="f">Section title<input value={b.settings?.title || ""} onChange={e => setBlock(i, { title: e.target.value })} /></label><label className="f">Text<textarea rows={4} value={b.settings?.text || ""} onFocus={() => setFocusKey(`static:${i}`)} onChange={e => setBlock(i, { text: e.target.value })} /></label></>}
      </div>)}
      <div className="rowflex" style={{ marginTop: 8, flexWrap: "wrap", gap: 5 }}>
        <select id="rtpl-add" style={{ width: "auto" }}>{Object.entries(BLOCK_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        <button className="btn ghost small" onClick={() => { const sel = document.getElementById("rtpl-add") as HTMLSelectElement; setEdit({ ...edit, blocks: [...edit.blocks, { type: sel.value, settings: {} }] }); }}>+ Add block</button>
        <span style={{ flex: 1 }} />
        <button className="btn small" onClick={save}>Save template</button>
        <button className="btn ghost small" onClick={() => setEdit(null)}>Cancel</button>
      </div>
    </div>}
  </div>;
}
function propMargin(p: any) {
  let lines: any[] = [];
  try { lines = Array.isArray(p.line_items) ? p.line_items : JSON.parse(p.line_items || "[]"); } catch { lines = []; }
  if (!lines.length || !lines.some((l: any) => Number(l.cost) > 0)) return null;
  const cost = lines.reduce((s: number, l: any) => s + (Number(l.qty) || 1) * (Number(l.cost) || 0), 0);
  const margin = (Number(p.total) || 0) - cost;
  return { cost, margin, pct: p.total ? Math.round((margin / Number(p.total)) * 1000) / 10 : 0 };
}
function MoneyStrip({ m, jobId, onSaved }: any) {
  const [budget, setBudget] = useState("");
  if (!m) return null;
  let ti = 0;
  const tile = (label: string, val: any, color?: string) => <div style={{ flex: "1 1 0", minWidth: 0, borderLeft: ti++ === 0 ? "none" : "1px solid #E5EAE6", padding: "8px 12px", display: "flex", flexDirection: "column", justifyContent: "center" }}><div className="muted" style={{ fontSize: 10.5, textTransform: "uppercase", letterSpacing: ".05em", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{label}</div><div style={{ fontWeight: 800, fontSize: 15, color: color || "inherit", whiteSpace: "nowrap" }}>{val}</div></div>;
  const mColor = m.margin < 0 ? "#B91C1C" : "#0E5C3A";
  return <div className="card" style={{ padding: 12, marginTop: 10 }}>
    <div className="rowflex"><b>Project control</b><span style={{ flex: 1 }} />
      <span className="muted" style={{ fontSize: 12 }}>Budget cost</span>
      <input type="number" style={{ width: 110 }} placeholder={m.budget_cost != null ? String(m.budget_cost) : "—"} value={budget} onChange={e => setBudget(e.target.value)} />
      <button className="btn ghost small" onClick={async () => { await api(`/api/jobs/${jobId}`, { method: "PATCH", body: { budget_cost: budget === "" ? null : Number(budget) } }); setBudget(""); onSaved && onSaved(); }}>Set</button></div>
    <div style={{ display: "flex", gap: 0, marginTop: 8, alignItems: "stretch", border: "1px solid #E5EAE6", borderRadius: 10, overflow: "hidden" }}>
      {tile("Contract", money(m.contract))}
      {tile("Changes", money(m.change_orders))}
      {tile("Revised", money(m.revised))}
      {tile("Invoiced", money(m.invoiced))}
      {tile("Collected", money(m.collected))}
      {tile("Cost", money(m.actual_cost))}
      {m.margin !== undefined && tile("Margin", money(m.margin), mColor)}
      {m.margin !== undefined && tile("Projected", m.projected_margin != null ? money(m.projected_margin) : "—", m.projected_margin != null && m.projected_margin < 0 ? "#B91C1C" : undefined)}
    </div>
    {(m.cost_by_wo || []).length > 0 && <table style={{ marginTop: 8, width: "100%" }}><thead><tr><th>Work order</th><th>Status</th><th>Progress</th><th>Labor</th><th>Materials</th><th>Cost</th></tr></thead><tbody>
      {m.cost_by_wo.map((w: any) => <tr key={w.id}><td>{w.display_no} — {w.title}</td><td>{w.status}</td><td>{w.percent_complete}%</td><td>{money(w.labor)}</td><td>{money(w.materials)}</td><td><b>{money(w.cost_total)}</b></td></tr>)}
    </tbody></table>}
  </div>;
}
function InspActions({ inspId, actions, findings, users, onDone }: any) {
  const [label, setLabel] = useState(""); const [assignee, setAssignee] = useState(""); const [due, setDue] = useState("");
  const open = (actions || []).filter((a: any) => a.status === "open");
  const create = async (lbl: string, itemKey?: string) => { if (!lbl.trim()) return; await api("/api/inspections/" + inspId + "/actions", { method: "POST", body: { label: lbl.trim(), item_key: itemKey || null, assignee_id: assignee || null, due_at: due || null } }); setLabel(""); onDone && onDone(); };
  return <div style={{ marginTop: 14 }}>
    <b style={{ fontSize: 13 }}>Corrective actions ({open.length} open)</b>
    {(actions || []).map((a: any) => <div key={a.id} className="rowflex" style={{ padding: "4px 0", fontSize: 13, borderBottom: "1px solid #F0F3F0" }}>
      <span style={{ flex: 1 }}>{a.status === "done" ? "" : "⬜ "}{a.label}{a.assignee_name ? ` · ${a.assignee_name}` : ""}{a.due_at ? ` · due ${String(a.due_at).slice(0, 10)}` : ""}</span>
      <button className="btn ghost small" onClick={async () => { await api("/api/inspection-actions/" + a.id, { method: "PATCH", body: { status: a.status === "done" ? "open" : "done" } }); onDone && onDone(); }}>{a.status === "done" ? "Reopen" : "Mark done"}</button>
    </div>)}
    {(findings || []).filter((f: any) => !(actions || []).some((a: any) => a.item_key === f.key)).map((f: any) => <div key={f.key} className="rowflex" style={{ padding: "3px 0", fontSize: 12.5 }}>
      <span style={{ flex: 1, color: "#991B1B" }}>Finding: {f.label}</span>
      <button className="btn ghost small" onClick={() => create("Corrective action: " + f.label, f.key)}>+ Create action</button>
    </div>)}
    <div className="rowflex" style={{ marginTop: 6 }}>
      <input style={{ flex: 2 }} placeholder="New corrective action" value={label} onChange={e => setLabel(e.target.value)} />
      <select style={{ flex: 1 }} value={assignee} onChange={e => setAssignee(e.target.value)}><option value="">Assignee</option>{(users || []).map((u: any) => <option key={u.id} value={u.id}>{u.name}</option>)}</select>
      <input style={{ width: 150 }} type="date" value={due} onChange={e => setDue(e.target.value)} />
      <button className="btn small" onClick={() => create(label)}>Add</button>
    </div>
    {open.length > 0 && <p className="muted" style={{ fontSize: 12, marginTop: 4 }}>Open corrective actions block work-order completion (owner/ops override still applies).</p>}
  </div>;
}
function TaxRatesEditor() {
  const [rates, setRates] = useState<any[]>([]); const [nb, setNb] = useState<any>({ name: "", rate: "", is_default: false }); const [msg, setMsg] = useState("");
  const load = () => { api("/api/tax-rates").then((r: any) => setRates(Array.isArray(r) ? r : [])).catch(() => {}); };
  useEffect(load, []);
  return <div style={{ marginTop: 18 }}>
    <h3>Tax rates</h3>
    {msg && <p className="muted">{msg}</p>}
    {rates.map(r => <div key={r.id} className="rowflex" style={{ padding: "5px 0", borderBottom: "1px solid #EEF2EF" }}>
      <span style={{ flex: 1 }}><b>{r.name}</b> · {r.rate}% {r.is_default ? <span className="tinyBadge">default</span> : null} {!r.active ? <span className="tinyBadge">inactive</span> : null}</span>
      {!r.is_default && <button className="btn ghost small" onClick={async () => { await api("/api/tax-rates/" + r.id, { method: "PATCH", body: { is_default: true } }); load(); }}>Make default</button>}
      <button className="btn ghost small" onClick={async () => { await api("/api/tax-rates/" + r.id, { method: "DELETE" }); load(); }}>Delete</button>
    </div>)}
    <div className="rowflex" style={{ marginTop: 10 }}>
      <input style={{ flex: 2 }} placeholder="Rate name — e.g. NY sales tax" value={nb.name} onChange={e => setNb({ ...nb, name: e.target.value })} />
      <input style={{ width: 110 }} type="number" step="0.001" placeholder="Rate %" value={nb.rate} onChange={e => setNb({ ...nb, rate: e.target.value })} />
      <label className="muted" style={{ fontSize: 12.5 }}><input type="checkbox" style={{ width: "auto" }} checked={nb.is_default} onChange={e => setNb({ ...nb, is_default: e.target.checked })} /> Default</label>
      <button className="btn" onClick={async () => { if (!nb.name || nb.rate === "") return setMsg("Name and rate required."); await api("/api/tax-rates", { method: "POST", body: { name: nb.name, rate: Number(nb.rate) || 0, is_default: nb.is_default } }); setNb({ name: "", rate: "", is_default: false }); setMsg(""); load(); }}>Add rate</button>
    </div>
  </div>;
}
function JobBilling({ jobId, job, invoices, onDone }: any) {
  const [rates, setRates] = useState<any[]>([]);
  const [rows, setRows] = useState<any[]>([]);
  const [msg, setMsg] = useState("");
  useEffect(() => { api("/api/tax-rates").then((r: any) => setRates((Array.isArray(r) ? r : []).filter((x: any) => x.active))).catch(() => {}); }, []);
  useEffect(() => { try { setRows(JSON.parse(job.payment_plan || "[]")); } catch { setRows([]); } }, [job.id, job.payment_plan]);
  let saved: any[] = []; try { saved = JSON.parse(job.payment_plan || "[]"); } catch { saved = []; }
  const totalPct = rows.reduce((s: number, r: any) => s + (Number(r.pct) || 0), 0);
  const invFor = (i: number) => (invoices || []).find((x: any) => x.plan_item === i && x.status !== "void");
  return <div style={{ margin: "4px 0 10px" }}>
    <div className="rowflex">
      <label className="f" style={{ minWidth: 240 }}>Sales tax<select value={job.tax_rate_id || ""} onChange={async e => { await api(`/api/jobs/${jobId}`, { method: "PATCH", body: { tax_rate_id: e.target.value || null } }); onDone && onDone(); }}>
        <option value="">Workspace default</option>
        {rates.map((r: any) => <option key={r.id} value={r.id}>{r.name} — {r.rate}%{r.is_default ? " (default)" : ""}</option>)}
      </select></label>
    </div>
    {saved.length > 0 && <div style={{ marginTop: 6 }}>
      {saved.map((it: any, i: number) => { const inv = invFor(i); return <div key={i} className="rowflex" style={{ padding: "4px 0", fontSize: 13 }}>
        <span style={{ flex: 1 }}><b>{it.label}</b> · {it.pct}% of contract</span>
        {inv ? <span className="tinyBadge">Invoiced · {inv.number}</span> : <button className="btn ghost small" onClick={async () => { try { await api(`/api/jobs/${jobId}/invoice`, { method: "POST", body: { plan_item: i } }); setMsg(""); onDone && onDone(); } catch (e: any) { setMsg(e.message); } }}>Invoice this milestone</button>}
      </div>; })}
    </div>}
    <div style={{ marginTop: 8 }}>
      <b style={{ fontSize: 13 }}>Payment plan</b> <span className="muted" style={{ fontSize: 12 }}>— total {totalPct}%{totalPct !== 100 ? " (should be 100%)" : ""}</span>
      {rows.map((r: any, i: number) => <div key={i} className="rowflex" style={{ marginTop: 4 }}>
        <input style={{ flex: 2 }} placeholder="Milestone — e.g. On completion" value={r.label} onChange={e => { const n = [...rows]; n[i] = { ...r, label: e.target.value }; setRows(n); }} />
        <input style={{ width: 90 }} type="number" placeholder="%" value={r.pct} onChange={e => { const n = [...rows]; n[i] = { ...r, pct: e.target.value }; setRows(n); }} />
        <button className="btn ghost small" onClick={() => setRows(rows.filter((_: any, j: number) => j !== i))}>✕</button>
      </div>)}
      <div className="rowflex" style={{ marginTop: 6 }}>
        <button className="btn ghost small" onClick={() => setRows([...rows, { label: "", pct: "" }])}>+ Add milestone</button>
        <button className="btn ghost small" onClick={async () => { const clean = rows.filter((r: any) => r.label && Number(r.pct) > 0).map((r: any) => ({ label: r.label, pct: Number(r.pct) })); await api(`/api/jobs/${jobId}`, { method: "PATCH", body: { payment_plan: JSON.stringify(clean) } }); setMsg("Plan saved."); onDone && onDone(); }}>Save plan</button>
        {msg && <span className="muted" style={{ fontSize: 12.5 }}>{msg}</span>}
      </div>
    </div>
  </div>;
}
function MfaCard() {
  const [enabled, setEnabled] = useState<boolean | null>(null); const [setup, setSetup] = useState<any>(null); const [code, setCode] = useState(""); const [pw, setPw] = useState(""); const [msg, setMsg] = useState("");
  const load = () => { api("/api/auth/mfa/status").then((r: any) => setEnabled(!!r.enabled)).catch(() => setEnabled(false)); };
  useEffect(load, []);
  if (enabled === null) return null;
  return <div className="card" style={{ marginTop: 16 }}><h3 style={{ marginTop: 0 }}>Your two-factor authentication</h3>
    {msg && <p className="muted">{msg}</p>}
    {enabled ? <><p className="muted">Two-factor authentication is <b>on</b> for your account — sign-in asks for a 6-digit authenticator code after your password.</p>
      <div className="rowflex"><input type="password" placeholder="Your password to turn it off" value={pw} onChange={e => setPw(e.target.value)} style={{ flex: 1 }} />
      <button className="btn ghost" onClick={async () => { try { await api("/api/auth/mfa/disable", { method: "POST", body: { password: pw } }); setPw(""); setMsg("Two-factor authentication turned off."); load(); } catch (e: any) { setMsg(e.message); } }}>Turn off</button></div></>
    : setup ? <><p className="muted">Add this secret to your authenticator app (or open the link), then enter the 6-digit code it shows:</p>
      <p style={{ fontFamily: "monospace", fontSize: 15, letterSpacing: 1 }}>{setup.secret}</p>
      <p className="muted" style={{ fontSize: 12, wordBreak: "break-all" }}>{setup.otpauth_url}</p>
      <div className="rowflex"><input placeholder="6-digit code" value={code} onChange={e => setCode(e.target.value)} style={{ width: 160 }} />
      <button className="btn" onClick={async () => { try { await api("/api/auth/mfa/enable", { method: "POST", body: { code } }); setSetup(null); setCode(""); setMsg("Two-factor authentication is on ✓"); load(); } catch (e: any) { setMsg(e.message); } }}>Enable</button>
      <button className="btn ghost" onClick={() => setSetup(null)}>Cancel</button></div></>
    : <><p className="muted">Add an authenticator-app code as a second step at sign-in. Recommended for owners and approvers.</p>
      <button className="btn" onClick={async () => { try { const r = await api("/api/auth/mfa/setup", { method: "POST", body: {} }); setSetup(r); setMsg(""); } catch (e: any) { setMsg(e.message); } }}>Set up two-factor authentication</button></>}
  </div>;
}
function WorkspaceDataCard() {
  const [msg, setMsg] = useState(""); const [storage, setStorage] = useState<any>(null);
  useEffect(() => { api("/api/settings").then((r: any) => setStorage(r.counts || null)).catch(() => {}); }, []);
  return <div className="card" style={{ marginTop: 16 }}><h3 style={{ marginTop: 0 }}>Your data</h3>
    {msg && <p className="muted">{msg}</p>}
    <div className="rowflex">
      <a className="btn ghost" href="/api/export">Download data export (JSON)</a>
      <button className="btn ghost" onClick={async () => { try { const r = await api("/api/onboarding/sample", { method: "POST", body: {} }); setMsg(`Sample data loaded — ${r.loaded} sample leads added.`); } catch (e: any) { setMsg(e.message); } }}>Load sample data</button>
    </div>
    {storage && <p className="muted" style={{ fontSize: 12.5, marginTop: 8 }}>Storage used: <b>{((storage.storage_bytes || 0) / 1048576).toFixed(1)} MB</b> across {storage.storage_files || 0} files.</p>}
    <p className="muted" style={{ fontSize: 12.5, marginTop: 8 }}>The export contains everything this workspace owns. Sample data loads only into an empty workspace and is clearly labeled “Sample —”.</p>
  </div>;
}
function PortalCard({ accountId }: any) {
  const [link, setLink] = useState<any>(null); const [msg, setMsg] = useState("");
  const get = async (regenerate = false) => { try { const r = await api(`/api/accounts/${accountId}/portal-link`, { method: "POST", body: { regenerate } }); setLink(r); setMsg(""); } catch (e: any) { setMsg(e.message); } };
  return <div style={{ marginTop: 14, border: "1px solid #E3E8E3", borderRadius: 12, padding: 12 }}>
    <b style={{ fontSize: 13.5 }}>Client portal</b>
    {msg && <p className="muted" style={{ fontSize: 12.5 }}>{msg}</p>}
    {!link ? <p className="muted" style={{ fontSize: 12.5, margin: "6px 0" }}>One link where this customer sees their projects, proposals to sign, invoices, and inspection reports.<br /><button className="btn small" style={{ marginTop: 6 }} onClick={() => get(false)}>Get portal link</button></p>
    : <><p style={{ fontSize: 12.5, wordBreak: "break-all", margin: "6px 0" }}>{location.origin}{link.url}</p>
      <div className="rowflex">
        <button className="btn ghost small" onClick={() => { navigator.clipboard?.writeText(location.origin + link.url); setMsg("Portal link copied."); }}>Copy link</button>
        <a className="btn ghost small" href={link.url} target="_blank" rel="noreferrer">Open portal</a>
        <button className="btn ghost small" onClick={() => get(true)}>Regenerate</button>
      </div>
      {!link.portal_enabled && <p className="muted" style={{ fontSize: 12.5, marginTop: 6 }}>The portal is currently <b>off</b> for your business — the link will not open until it is turned on. <button className="btn ghost small" onClick={async () => { try { await api("/api/settings/portal", { method: "POST", body: { enabled: true } }); setMsg("Portal turned on — the link works now."); get(false); } catch (e: any) { setMsg(e.message + " (owner only)"); } }}>Turn portal on</button></p>}
    </>}
  </div>;
}
function JobExpenses({ jobId, onDone }: any) {
  const [rows, setRows] = useState<any[]>([]); const [total, setTotal] = useState(0); const [wos, setWos] = useState<any[]>([]);
  const [f, setF] = useState<any>({ vendor: "", description: "", category: "materials", amount: "", spent_on: new Date().toISOString().slice(0, 10), work_order_id: "" });
  const [msg, setMsg] = useState("");
  const load = () => { api(`/api/jobs/${jobId}/expenses`).then((r: any) => { setRows(r.expenses || []); setTotal(r.total || 0); }).catch(() => {}); };
  useEffect(load, [jobId]);
  useEffect(() => { api(`/api/jobs/${jobId}/work-orders`).then((r: any) => setWos(Array.isArray(r) ? r : [])).catch(() => {}); }, [jobId]);
  const add = async () => { try { await api(`/api/jobs/${jobId}/expenses`, { method: "POST", body: { ...f, amount: Number(f.amount) } }); setF({ vendor: "", description: "", category: "materials", amount: "", spent_on: new Date().toISOString().slice(0, 10), work_order_id: "" }); setMsg(""); load(); onDone && onDone(); } catch (e: any) { setMsg(e.message); } };
  const attach = async (expenseId: string, file: File) => { const buf = await file.arrayBuffer(); let bin = ""; const bytes = new Uint8Array(buf); for (let i = 0; i < bytes.length; i += 8192) bin += String.fromCharCode(...bytes.subarray(i, i + 8192)); try { const att: any = await api("/api/attachments", { method: "POST", body: { entity_type: "expense", entity_id: expenseId, name: file.name, mime: file.type || "application/octet-stream", data_base64: btoa(bin), category: "receipt" } }); await api(`/api/expenses/${expenseId}`, { method: "PATCH", body: { receipt_id: att.id } }); load(); } catch (e: any) { setMsg(e.message); } };
  return <div style={{ marginTop: 16 }}>
    <h4 style={{ margin: "0 0 6px" }}>Expenses <span className="muted" style={{ fontWeight: 400, fontSize: 12.5 }}>— count into actual job cost · total {money(total)}</span></h4>
    {msg && <p className="muted" style={{ fontSize: 12.5 }}>{msg}</p>}
    {rows.map(r => <div key={r.id} className="rowflex" style={{ fontSize: 12.5, padding: "4px 0", borderBottom: "1px solid #F0F3F0" }}>
      <span style={{ flex: 1 }}><b>{money(r.amount)}</b> · {r.vendor || r.description || r.category} <span className="muted">{r.description && r.vendor ? "— " + r.description : ""} · {r.category} · {r.spent_on || ""}{r.wo_seq ? ` · W${String(r.wo_seq).padStart(2, "0")}` : ""}</span></span>
      {r.receipt_id ? <a className="btn ghost small" href={`/api/attachments/${r.receipt_id}/download`}>Receipt</a> : <label className="btn ghost small" style={{ cursor: "pointer" }}>Attach receipt<input type="file" style={{ display: "none" }} onChange={e => { const fl = e.target.files && e.target.files[0]; if (fl) attach(r.id, fl); }} /></label>}
      <button className="btn ghost small" onClick={async () => { await api(`/api/expenses/${r.id}`, { method: "DELETE" }); load(); onDone && onDone(); }}>Delete</button>
    </div>)}
    <div className="rowflex" style={{ marginTop: 8, flexWrap: "wrap" }}>
      <input placeholder="Vendor" value={f.vendor} onChange={e => setF({ ...f, vendor: e.target.value })} style={{ width: 150 }} />
      <input placeholder="What for" value={f.description} onChange={e => setF({ ...f, description: e.target.value })} style={{ width: 170 }} />
      <select value={f.category} onChange={e => setF({ ...f, category: e.target.value })} style={{ width: "auto" }}>{["materials", "fuel", "disposal", "subcontractor", "equipment", "lodging", "permits", "other"].map(c => <option key={c} value={c}>{c}</option>)}</select>
      <input type="number" placeholder="Amount" value={f.amount} onChange={e => setF({ ...f, amount: e.target.value })} style={{ width: 100 }} />
      <input type="date" value={f.spent_on} onChange={e => setF({ ...f, spent_on: e.target.value })} style={{ width: 140 }} />
      <select value={f.work_order_id} onChange={e => setF({ ...f, work_order_id: e.target.value })} style={{ width: "auto" }}><option value="">Whole job</option>{wos.map((w: any) => <option key={w.id} value={w.id}>{w.display_no || ("W" + String(w.seq).padStart(2, "0"))}</option>)}</select>
      <button className="btn small" onClick={add}>Add expense</button>
    </div>
  </div>;
}
function SchedulesCard() {
  const [kind, setKind] = useState("weekly_status");
  const [all, setAll] = useState<any[]>([]);
  const [f, setF] = useState<any>({ weekday: 1, hour: 8, recipients: "", enabled: false });
  const [msg, setMsg] = useState("");
  const load = () => { api("/api/report-schedules").then((r: any) => setAll(Array.isArray(r) ? r : [])).catch(() => {}); };
  useEffect(load, []);
  useEffect(() => { const s = all.find((x: any) => x.kind === kind); setF(s ? { weekday: s.weekday, hour: s.hour, recipients: s.recipients || "", enabled: !!s.enabled } : { weekday: 1, hour: 8, recipients: "", enabled: false }); }, [kind, all]);
  const cur = all.find((x: any) => x.kind === kind);
  const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  return <div className="card" style={{ marginTop: 16 }}>
    <h3 style={{ marginTop: 0 }}>Scheduled reports</h3>
    {msg && <p className="muted">{msg}</p>}
    <div className="rowflex" style={{ flexWrap: "wrap" }}>
      <select value={kind} onChange={e => setKind(e.target.value)} style={{ width: "auto" }}><option value="weekly_status">Weekly status report</option><option value="business_snapshot">Business snapshot</option></select>
      <label className="rowflex" style={{ gap: 6 }}><input type="checkbox" checked={!!f.enabled} onChange={e => setF({ ...f, enabled: e.target.checked })} /> Send automatically</label>
      <select value={f.weekday} onChange={e => setF({ ...f, weekday: Number(e.target.value) })} style={{ width: "auto" }}>{DAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}</select>
      <select value={f.hour} onChange={e => setF({ ...f, hour: Number(e.target.value) })} style={{ width: "auto" }}>{Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{h === 0 ? "12 AM" : h < 12 ? `${h} AM` : h === 12 ? "12 PM" : `${h - 12} PM`}</option>)}</select>
    </div>
    <label className="f" style={{ marginTop: 8 }}>Recipients (emails, comma-separated)<input value={f.recipients} onChange={e => setF({ ...f, recipients: e.target.value })} placeholder="owner@company.com, ops@company.com" /></label>
    <div className="rowflex" style={{ marginTop: 8 }}>
      <button className="btn" onClick={async () => { try { await api(`/api/report-schedules/${kind}`, { method: "PUT", body: f }); setMsg("Schedule saved ✓"); load(); } catch (e: any) { setMsg(e.message); } }}>Save schedule</button>
      <button className="btn ghost" onClick={async () => { try { const r: any = await api(`/api/report-schedules/${kind}/send-now`, { method: "POST", body: {} }); setMsg(`Sent now to ${r.sent_to.join(", ")} ✓`); load(); } catch (e: any) { setMsg(e.message); } }}>Send now</button>
      {cur?.last_sent_at && <span className="muted" style={{ fontSize: 12.5 }}>Last sent {String(cur.last_sent_at).slice(0, 16).replace("T", " ")}</span>}
    </div>
    <p className="muted" style={{ fontSize: 12.5, marginTop: 8 }}>The report is generated from live data at send time — the same figures the Copilot produces — and emailed as a Word document.</p>
  </div>;
}
function InspectionsKpiWidget({ go }: any) {
  const [d, setD] = useState<any>(null);
  useEffect(() => { api("/api/inspections/summary").then(setD).catch(() => {}); }, []);
  if (!d) return <div className="muted" style={{ fontSize: 12.5, padding: 6 }}>Loading inspections…</div>;
  const N = { glow: "#CBD5E1", bg: "#F1F5F9" };
  const G = { glow: "#22C55E", bg: "#dcfce7" };
  const P = { glow: "#0E5C3A", bg: "#E7F6EC" };
  const A = { glow: "#F59E0B", bg: "#FEF3C7" };
  const R = { glow: "#DC2626", bg: "#FEE2E2" };
  const tile = (icon: string, label: string, value: any, tone: any) => (
    <div className="kpiTile" style={{ ["--glow" as any]: tone.glow }} onClick={() => go && go({ view: "projects" })} title="Open Projects">
      <div className="kpiIc" style={{ background: "#eef3ef", color: "var(--ds-pine)" }}><Ico n={icon} s={16} /></div>
      <div className="kpiV">{value}</div>
      <div className="kpiL">{label}</div>
    </div>);
  return <div>
    <div className="kpiHead"><span className="kpiHeadIc" style={{ color: "var(--ds-pine)", display: "inline-flex" }}><Ico n="search" s={16} /></span><span className="kpiHeadT">Inspections</span><span className="muted" style={{ fontSize: 11.5, marginLeft: "auto" }}>live</span></div>
    <div className="kpiGrid">
      {tile("calendar", "Scheduled today", d.scheduled_today, G)}
      {tile("kanban", "In progress", d.in_progress, P)}
      {tile("search", "Awaiting review", d.awaiting_review, d.awaiting_review > 0 ? A : N)}
      {tile("clock", "Overdue", d.overdue, d.overdue > 0 ? R : N)}
      {tile("kanban", "Open actions", d.open_actions, d.open_actions > 0 ? A : N)}
      {tile("file", "Reports pending", d.reports_pending, d.reports_pending > 0 ? A : N)}
      {tile("checksq", "Closed · 30 days", d.closed_30d, P)}
      {tile("target", "Pass rate · 30 days", d.pass_rate_30d == null ? "—" : d.pass_rate_30d + "%", G)}
    </div>
  </div>;
}
function inspChip(i: any): [string, string, string] {
  if (i.status === "closed") return i.result === "passed" ? ["Passed", "#E7F2EB", "#0E5C3A"] : i.result === "failed" ? ["Failed", "#FDECEC", "#991B1B"] : ["Passed w/ conditions", "#FEF3C7", "#92400E"];
  return i.status === "submitted" ? ["Awaiting decision", "#FEF3C7", "#92400E"] : i.status === "in_progress" ? ["In progress", "#E0EFFF", "#1D4ED8"] : ["Scheduled", "#EEF2EF", "#5B6B62"];
}
function InspectionView({ id, users, onBack, onSwitch }: any) {
  const [d, setD] = useState<any>(null); const [tab, setTab] = useState("overview"); const [msg, setMsg] = useState("");
  const [answers, setAnswers] = useState<any>({}); const [noteText, setNoteText] = useState(""); const [cmtText, setCmtText] = useState(""); const [cmtVis, setCmtVis] = useState(false);
  const [decide, setDecide] = useState<any>({ result: "passed", note: "" }); const [tag, setTag] = useState("during");
  const [ov, setOv] = useState<any>({});
  const load = () => { api("/api/inspections/" + id).then((r: any) => { setD(r); try { setAnswers(JSON.parse(r.inspection.answers || "{}")); } catch { setAnswers({}); } setOv({ inspector_id: r.inspection.inspector_id || "", license_no: r.inspection.license_no || "", scheduled_start: r.inspection.scheduled_start ? String(r.inspection.scheduled_start).slice(0, 16) : "", scheduled_end: r.inspection.scheduled_end ? String(r.inspection.scheduled_end).slice(0, 16) : "", conditions: r.inspection.conditions || "", summary: r.inspection.summary || "" }); }).catch(() => {}); };
  useEffect(load, [id]);
  if (!d) return <div className="muted" style={{ padding: 8 }}>Loading inspection…</div>;
  const insp = d.inspection; const [chipLabel, chipBg, chipFg] = inspChip(insp);
  const items: any[] = []; (d.sections || []).forEach((s: any) => (s.items || []).forEach((it: any) => items.push({ ...it, section: s.title })));
  const answered = items.filter(it => answers[it.key] && answers[it.key].v !== undefined && answers[it.key].v !== "").length;
  const pct = items.length ? Math.round((answered / items.length) * 100) : 0;
  const oor = (it: any) => { const a = answers[it.key]; if (!a || it.type !== "reading" || a.v === "" || a.v === undefined) return false; const n = Number(a.v); if (Number.isNaN(n)) return false; return (it.min !== undefined && it.min !== null && it.min !== "" && n < Number(it.min)) || (it.max !== undefined && it.max !== null && it.max !== "" && n > Number(it.max)); };
  const itemPhotos = (key: string) => (d.photos || []).filter((p: any) => p.item_key === key);
  const missingPhotos = items.filter(it => it.photo_required && itemPhotos(it.key).length === 0);
  const saveAnswer = async (key: string, patchA: any) => { const next = { ...(answers[key] || {}), ...patchA }; const all = { ...answers, [key]: next }; setAnswers(all); try { await api("/api/inspections/" + id, { method: "PATCH", body: { answers: { [key]: next } } }); } catch (e: any) { setMsg(e.message); } };
  const act = async (path: string, body?: any) => { setMsg(""); try { await api("/api/inspections/" + id + path, { method: "POST", body: body || {} }); load(); } catch (e: any) { setMsg(e.message); } };
  const submit = () => { if (missingPhotos.length) { setMsg("Photos required before submitting: " + missingPhotos.map((i: any) => i.label).join("; ")); return; } act("/submit"); };
  const uploadPhoto = (f: File, itemKey?: string) => { const r = new FileReader(); r.onload = async () => { try { const b64 = String(r.result || "").split(",")[1] || ""; await api("/api/attachments", { method: "POST", body: { entity_type: "inspection", entity_id: id, name: f.name, mime: f.type || "application/octet-stream", data_base64: b64, item_key: itemKey || null, tag: itemKey ? undefined : tag } }); load(); } catch (e: any) { setMsg(e.message); } }; r.readAsDataURL(f); };
  const saveOverview = async () => { try { await api("/api/inspections/" + id, { method: "PATCH", body: { inspector_id: ov.inspector_id || null, license_no: ov.license_no || null, scheduled_start: ov.scheduled_start ? new Date(ov.scheduled_start).toISOString() : null, scheduled_end: ov.scheduled_end ? new Date(ov.scheduled_end).toISOString() : null, conditions: ov.conditions, summary: ov.summary } }); setMsg("Saved."); load(); } catch (e: any) { setMsg(e.message); } };
  const TABS = [["overview", "Overview"], ["checklist", "Checklist"], ["photos", `Photos (${(d.photos || []).length})`], ["notes", `Notes (${(d.notes || []).length})`], ["comments", `Comments (${(d.comments || []).length})`], ["progress", "Progress"]];
  return <div style={{ border: "1px solid #CFE0D4", borderRadius: 10, padding: 10, marginTop: 8, background: "#FBFCFB" }}>
    <div className="rowflex" style={{ gap: 8, flexWrap: "wrap" }}>
      <button className="btn ghost small" onClick={onBack}>← Work order</button>
      <b style={{ color: "#0E5C3A" }}>{insp.display_no}</b><span style={{ flex: 1, minWidth: 120 }}>{insp.title}</span>
      <span className="tinyBadge" style={{ background: chipBg, color: chipFg }}>{chipLabel}</span>
      <span className="muted" style={{ fontSize: 12 }}>{pct}% complete</span>
    </div>
    {msg && <p className="muted" style={{ color: "#991B1B" }}>{msg}</p>}
    <div className="rowflex" style={{ gap: 6, marginTop: 8, flexWrap: "wrap" }}>
      {insp.status === "scheduled" && <button className="btn small" onClick={() => act("/start")}>▶ Start inspection</button>}
      {(insp.status === "scheduled" || insp.status === "in_progress") && <button className="btn small" onClick={submit}>Submit for decision</button>}
      {insp.status === "submitted" && <span className="rowflex" style={{ gap: 6 }}>
        <select value={decide.result} onChange={e => setDecide({ ...decide, result: e.target.value })} style={{ width: "auto" }}><option value="passed">Passed</option><option value="passed_with_conditions">Passed w/ conditions</option><option value="failed">Failed</option></select>
        <input placeholder="Decision note" value={decide.note} onChange={e => setDecide({ ...decide, note: e.target.value })} style={{ width: 180 }} />
        <button className="btn small" onClick={() => act("/decide", decide)}>Record result</button></span>}
      {insp.status === "closed" && insp.result === "failed" && <button className="btn small" onClick={async () => { try { const c = await api("/api/inspections/" + id + "/reinspect", { method: "POST", body: {} }); if (c?.id && onSwitch) onSwitch(c.id); else onBack(); } catch (e: any) { setMsg(e.message); } }}>↻ Schedule re-inspection</button>}
    </div>
    <div className="rowflex" style={{ gap: 4, marginTop: 10, flexWrap: "wrap" }}>{TABS.map(([k, l]) => <button key={k} className={`chip ${tab === k ? "on" : ""}`} onClick={() => setTab(k)}>{l}</button>)}</div>
    {tab === "overview" && <div style={{ marginTop: 10 }}>
      <div className="rowflex"><label className="f" style={{ flex: 1 }}>Inspector<select value={ov.inspector_id} onChange={e => setOv({ ...ov, inspector_id: e.target.value })}><option value="">—</option>{(users || []).map((u: any) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></label>
      <label className="f" style={{ flex: 1 }}>License / cert no.<input value={ov.license_no} onChange={e => setOv({ ...ov, license_no: e.target.value })} /></label></div>
      <div className="rowflex"><label className="f" style={{ flex: 1 }}>Scheduled start<input type="datetime-local" value={ov.scheduled_start} onChange={e => setOv({ ...ov, scheduled_start: e.target.value })} /></label>
      <label className="f" style={{ flex: 1 }}>Scheduled end<input type="datetime-local" value={ov.scheduled_end} onChange={e => setOv({ ...ov, scheduled_end: e.target.value })} /></label></div>
      <label className="f">Conditions observed<textarea rows={2} value={ov.conditions} onChange={e => setOv({ ...ov, conditions: e.target.value })} /></label>
      <label className="f">Inspector's summary / conclusion<textarea rows={3} value={ov.summary} onChange={e => setOv({ ...ov, summary: e.target.value })} /></label>
      <button className="btn small" onClick={saveOverview}>Save overview</button>
      <InspReports insp={d.inspection} photos={d.photos || []} />
      <InspActions inspId={id} actions={d.actions || []} findings={items.filter((it: any) => (answers[it.key] && answers[it.key].v === "fail") || oor(it)).map((it: any) => ({ key: it.key, label: it.label }))} users={users} onDone={load} />
      {(insp.started_at || insp.submitted_at || insp.decided_at) && <p className="muted" style={{ fontSize: 12, marginTop: 8 }}>{insp.started_at ? "Started " + String(insp.started_at).slice(0, 16).replace("T", " ") + " · " : ""}{insp.submitted_at ? "Submitted " + String(insp.submitted_at).slice(0, 16).replace("T", " ") + " · " : ""}{insp.decided_at ? "Decided " + String(insp.decided_at).slice(0, 16).replace("T", " ") : ""}{insp.review_note ? " — " + insp.review_note : ""}</p>}
    </div>}
    {tab === "checklist" && <div style={{ marginTop: 10 }}>
      {(d.sections || []).map((s: any, si: number) => <div key={si} style={{ marginBottom: 12 }}>
        <b style={{ fontSize: 13 }}>{s.title}</b>
        {(s.items || []).map((it: any) => { const a = answers[it.key] || {}; const out = oor(it); return <div key={it.key} style={{ borderLeft: `3px solid ${a.v === "fail" ? "#DC2626" : a.v !== undefined && a.v !== "" ? "#22C55E" : "#E3EAE5"}`, padding: "6px 8px", margin: "6px 0", background: "#fff", borderRadius: 6 }}>
          <div className="rowflex" style={{ gap: 6, flexWrap: "wrap" }}><span style={{ flex: 1, minWidth: 160, fontSize: 13 }}>{it.label}{it.critical ? <span className="tinyBadge" style={{ background: "#FDECEC", color: "#991B1B", marginLeft: 6 }}>critical</span> : null}{it.photo_required ? <span className="tinyBadge" style={{ background: "#FEF3C7", color: "#92400E", marginLeft: 4 }}>required</span> : null}</span>
          {it.type === "passfail" && <span className="rowflex" style={{ gap: 4 }}>{[["pass", "Pass"], ["fail", "Fail"], ["na", "N/A"]].map(([v, l]) => <button key={v} className={`chip ${a.v === v ? "on" : ""}`} onClick={() => saveAnswer(it.key, { v })}>{l}</button>)}</span>}
          {it.type === "yesno" && <span className="rowflex" style={{ gap: 4 }}>{[["yes", "Yes"], ["no", "No"], ["na", "N/A"]].map(([v, l]) => <button key={v} className={`chip ${a.v === v ? "on" : ""}`} onClick={() => saveAnswer(it.key, { v })}>{l}</button>)}</span>}
          {it.type === "reading" && <span className="rowflex" style={{ gap: 4 }}><input type="number" style={{ width: 110 }} defaultValue={a.v ?? ""} onBlur={e => saveAnswer(it.key, { v: e.target.value })} placeholder="Reading" /><span className="muted" style={{ fontSize: 12 }}>{it.unit || ""}{(it.min !== undefined && it.min !== "" && it.min !== null) || (it.max !== undefined && it.max !== "" && it.max !== null) ? ` · acceptable ${it.min ?? "…"} – ${it.max ?? "…"}` : ""}</span>{out ? <span className="tinyBadge" style={{ background: "#FDECEC", color: "#991B1B" }}>out of range</span> : null}</span>}
          {it.type === "text" && <input style={{ flex: 1, minWidth: 160 }} defaultValue={a.v ?? ""} onBlur={e => saveAnswer(it.key, { v: e.target.value })} placeholder="Record…" />}
          </div>
          <div className="rowflex" style={{ gap: 6, marginTop: 4 }}>
            <input style={{ flex: 1, fontSize: 12 }} defaultValue={a.note || ""} onBlur={e => saveAnswer(it.key, { note: e.target.value })} placeholder="Item note (optional)" />
            <span className="muted" style={{ fontSize: 12 }}>{itemPhotos(it.key).length}</span>
            <label className="btn ghost small">+ Photo<input type="file" accept="image/*" style={{ display: "none" }} onChange={e => { const f = e.target.files?.[0]; if (f) uploadPhoto(f, it.key); e.target.value = ""; }} /></label>
          </div>
        </div>; })}
      </div>)}
      {items.length === 0 && <p className="muted">This template has no checklist items.</p>}
    </div>}
    {tab === "photos" && <div style={{ marginTop: 10 }}>
      <div className="rowflex" style={{ gap: 6 }}>
        <select value={tag} onChange={e => setTag(e.target.value)} style={{ width: "auto" }}><option value="before">Before</option><option value="during">During</option><option value="after">After</option></select>
        <label className="btn small">+ Upload photo<input type="file" accept="image/*" style={{ display: "none" }} onChange={e => { const f = e.target.files?.[0]; if (f) uploadPhoto(f); e.target.value = ""; }} /></label>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(130px,1fr))", gap: 8, marginTop: 10 }}>
        {(d.photos || []).map((p: any) => <div key={p.id} style={{ border: "1px solid #E3EAE5", borderRadius: 8, overflow: "hidden" }}>
          {String(p.mime || "").startsWith("image/") ? <img src={`/api/attachments/${p.id}/download?inline=1`} alt={p.name} style={{ width: "100%", height: 92, objectFit: "cover", display: "block" }} /> : <div style={{ height: 92, display: "flex", alignItems: "center", justifyContent: "center" }}><Ico n="file" s={22} /></div>}
          <div style={{ padding: "4px 6px", fontSize: 11 }}><div style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{p.name}</div><span className="muted">{p.tag || (p.item_key ? "checklist" : "—")} · {String(p.created_at).slice(0, 10)}</span> <a href={`/api/attachments/${p.id}/download`} target="_blank" rel="noreferrer">Open</a></div>
        </div>)}
      </div>
      {(d.photos || []).length === 0 && <p className="muted">No photos yet.</p>}
    </div>}
    {tab === "notes" && <div style={{ marginTop: 10 }}>
      {(d.notes || []).map((n: any) => <div key={n.id} style={{ borderBottom: "1px solid #EEF2EF", padding: "6px 0" }}><span style={{ fontSize: 13 }}>{n.body}</span><div className="muted" style={{ fontSize: 11 }}>{n.user_name || ""} · {String(n.created_at).slice(0, 16).replace("T", " ")}</div></div>)}
      <div className="rowflex" style={{ marginTop: 8 }}><input style={{ flex: 1 }} placeholder="Add a field note…" value={noteText} onChange={e => setNoteText(e.target.value)} /><button className="btn small" onClick={async () => { if (!noteText.trim()) return; await api("/api/inspections/" + id + "/notes", { method: "POST", body: { body: noteText } }); setNoteText(""); load(); }}>Add note</button></div>
    </div>}
    {tab === "comments" && <div style={{ marginTop: 10 }}>
      {(d.comments || []).map((c: any) => <div key={c.id} style={{ borderBottom: "1px solid #EEF2EF", padding: "6px 0" }}><span style={{ fontSize: 13 }}>{c.body}</span>{c.client_visible ? <span className="tinyBadge" style={{ background: "#E7F2EB", color: "#0E5C3A", marginLeft: 6 }}>client-visible</span> : null}<div className="muted" style={{ fontSize: 11 }}>{c.user_name || ""} · {String(c.created_at).slice(0, 16).replace("T", " ")}</div></div>)}
      <div className="rowflex" style={{ marginTop: 8 }}><input style={{ flex: 1 }} placeholder="Comment for the team…" value={cmtText} onChange={e => setCmtText(e.target.value)} /><label className="muted" style={{ fontSize: 12 }}><input type="checkbox" checked={cmtVis} onChange={e => setCmtVis(e.target.checked)} /> client-visible</label><button className="btn small" onClick={async () => { if (!cmtText.trim()) return; await api("/api/inspections/" + id + "/comments", { method: "POST", body: { body: cmtText, client_visible: cmtVis } }); setCmtText(""); load(); }}>Comment</button></div>
    </div>}
    {tab === "progress" && <div style={{ marginTop: 10 }}>
      <div style={{ background: "#EEF2EF", borderRadius: 999, height: 10, overflow: "hidden" }}><div style={{ width: pct + "%", background: "#22C55E", height: "100%" }} /></div>
      <p className="muted" style={{ fontSize: 12 }}>{answered} of {items.length} items answered · {items.filter(it => answers[it.key]?.v === "fail").length} failed · {items.filter(it => oor(it)).length} readings out of range · {(d.photos || []).length} photos</p>
      {(d.events || []).map((ev: any) => <div key={ev.id} className="rowflex" style={{ gap: 8, padding: "5px 0", borderBottom: "1px solid #EEF2EF", fontSize: 12.5 }}><span className="tinyBadge" style={{ background: "#EEF2EF", color: "#334155" }}>{ev.kind}</span><span style={{ flex: 1 }}>{ev.detail || ""}</span><span className="muted">{ev.user_name || ""} · {String(ev.created_at).slice(0, 16).replace("T", " ")}</span></div>)}
    </div>}
  </div>;
}
// CONCEPT (v108 exploration, local branch only) — inspection as its own
// field-first modal: one section per step, 52px+ controls, sticky action
// bar, review before submit. Same API contract as InspectionView.
function InspectionModal({ id, users, woLabel, onClose }: any) {
  const [d, setD] = useState<any>(null); const [step, setStep] = useState(0); const [msg, setMsg] = useState("");
  const [answers, setAnswers] = useState<any>({}); const [ov, setOv] = useState<any>({});
  const [decide, setDecide] = useState<any>({ result: "passed", note: "" }); const [noteText, setNoteText] = useState("");
  const load = () => { api("/api/inspections/" + id).then((r: any) => { setD(r); try { setAnswers(JSON.parse(r.inspection.answers || "{}")); } catch { setAnswers({}); } setOv({ inspector_id: r.inspection.inspector_id || "", license_no: r.inspection.license_no || "", scheduled_start: r.inspection.scheduled_start ? String(r.inspection.scheduled_start).slice(0, 16) : "", scheduled_end: r.inspection.scheduled_end ? String(r.inspection.scheduled_end).slice(0, 16) : "", conditions: r.inspection.conditions || "", summary: r.inspection.summary || "" }); }).catch((e: any) => setMsg(e.message)); };
  useEffect(load, [id]);
  if (!d) return createPortal(<div className="cx-mscrim"><div className="cx-modal" style={{ padding: 26 }}><span className="muted">Loading inspection…</span></div></div>, document.body);
  const insp = d.inspection; const [chipLabel, chipBg, chipFg] = inspChip(insp);
  const sections: any[] = d.sections || [];
  const items: any[] = []; sections.forEach((s: any) => (s.items || []).forEach((it: any) => items.push({ ...it, section: s.title })));
  const answered = items.filter(it => answers[it.key] && answers[it.key].v !== undefined && answers[it.key].v !== "").length;
  const pct = items.length ? Math.round((answered / items.length) * 100) : 0;
  const oor = (it: any) => { const a = answers[it.key]; if (!a || it.type !== "reading" || a.v === "" || a.v === undefined) return false; const n = Number(a.v); if (Number.isNaN(n)) return false; return (it.min != null && n < it.min) || (it.max != null && n > it.max); };
  const itemPhotos = (key: string) => (d.photos || []).filter((p: any) => p.item_key === key);
  const missingPhotos = items.filter(it => it.photo_required && itemPhotos(it.key).length === 0);
  const fails = items.filter(it => answers[it.key]?.v === "fail" || oor(it));
  const saveAnswer = async (key: string, patchA: any) => { const next = { ...(answers[key] || {}), ...patchA }; const all = { ...answers, [key]: next }; setAnswers(all); try { await api("/api/inspections/" + id, { method: "PATCH", body: { answers: { [key]: next } } }); } catch (e: any) { setMsg(e.message); } };
  const act = async (path: string, body?: any) => { setMsg(""); try { await api("/api/inspections/" + id + path, { method: "POST", body: body || {} }); load(); } catch (e: any) { setMsg(e.message); } };
  const submit = () => { if (missingPhotos.length) { setMsg("Photos required before submitting: " + missingPhotos.map((i: any) => i.label).join("; ")); return; } act("/submit"); };
  const uploadPhoto = (f: File, itemKey?: string) => { const r = new FileReader(); r.onload = async () => { try { const b64 = String(r.result || "").split(",")[1] || ""; await api("/api/attachments", { method: "POST", body: { entity_type: "inspection", entity_id: id, name: f.name, mime: f.type || "application/octet-stream", data_base64: b64, item_key: itemKey || null, tag: itemKey ? undefined : "during" } }); load(); } catch (e: any) { setMsg(e.message); } }; r.readAsDataURL(f); };
  const saveOverview = async () => { try { await api("/api/inspections/" + id, { method: "PATCH", body: { inspector_id: ov.inspector_id || null, license_no: ov.license_no || null, scheduled_start: ov.scheduled_start ? new Date(ov.scheduled_start).toISOString() : null, scheduled_end: ov.scheduled_end ? new Date(ov.scheduled_end).toISOString() : null, conditions: ov.conditions || null, summary: ov.summary || null } }); load(); } catch (e: any) { setMsg(e.message); } };
  const totalSteps = sections.length + 2; const isReview = step === totalSteps - 1; const sec = step >= 1 && step <= sections.length ? sections[step - 1] : null;
  const segBtn = (it: any, v: string, l: string) => { const a = answers[it.key] || {}; const cls = a.v === v ? (v === "fail" || v === "no" ? "on-fail" : v === "na" ? "on-na" : "on-pass") : ""; return <button key={v} className={cls} onClick={() => saveAnswer(it.key, { v })}>{l}</button>; };
  return createPortal(<div className="cx-mscrim" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
    <div className="cx-modal">
      <div className="cx-mhead">
        <div className="rowflex" style={{ gap: 10 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 12, fontWeight: 800, color: "#0E5C3A", letterSpacing: ".04em" }}>{insp.display_no} · INSPECTION</div>
            <div style={{ fontSize: 18, fontWeight: 800, lineHeight: 1.2, marginTop: 2 }}>{insp.title}</div>
            {woLabel ? <div className="muted" style={{ fontSize: 12.5, marginTop: 2 }}>on {woLabel}</div> : null}
          </div>
          <span className="tinyBadge" style={{ background: chipBg, color: chipFg, fontSize: 12, padding: "5px 11px" }}>{chipLabel}</span>
          <button className="cx-x" onClick={onClose} aria-label="Close">✕</button>
        </div>
        <div className="cx-steps">{Array.from({ length: totalSteps }, (_, i) => <i key={i} className={i < step ? "done" : i === step ? "cur" : ""} />)}</div>
        <div className="muted" style={{ fontSize: 12.5, marginTop: 7 }}>{step === 0 ? "Details" : isReview ? "Review & submit" : `Section ${step} of ${sections.length} — ${sec?.title}`} · {answered} of {items.length} items · {pct}%</div>
      </div>
      <div className="cx-mbody">
        {msg && <p style={{ color: "#991B1B", fontSize: 13.5, background: "#FEF2F2", border: "1px solid #FECACA", borderRadius: 10, padding: "9px 12px" }}>{msg}</p>}
        {insp.status === "submitted" && <div style={{ background: "#FFFBEB", border: "1px solid #FDE68A", borderRadius: 12, padding: 12, marginBottom: 12 }}>
          <b style={{ fontSize: 13.5 }}>Awaiting decision</b>
          <div className="rowflex" style={{ gap: 8, marginTop: 8, flexWrap: "wrap" }}><select value={decide.result} onChange={e => setDecide({ ...decide, result: e.target.value })} style={{ minHeight: 44 }}><option value="passed">Passed</option><option value="passed_with_conditions">Passed with conditions</option><option value="failed">Failed</option></select>
          <input placeholder="Decision note" value={decide.note} onChange={e => setDecide({ ...decide, note: e.target.value })} style={{ flex: 1, minWidth: 150, minHeight: 44 }} />
          <button className="cx-openbtn" onClick={() => act("/decide", decide)}>Record result</button></div>
        </div>}
        {insp.status === "closed" && <div style={{ background: insp.result === "failed" ? "#FEF2F2" : "#F0FDF4", border: `1px solid ${insp.result === "failed" ? "#FECACA" : "#BBF7D0"}`, borderRadius: 12, padding: 12, marginBottom: 12 }}>
          <b style={{ fontSize: 13.5 }}>{insp.result === "failed" ? "Result: FAILED" : "Result: " + String(insp.result || "closed").replaceAll("_", " ")}</b>
          {insp.result === "failed" && <button className="cx-openbtn ghost" style={{ marginLeft: 10 }} onClick={async () => { try { await api("/api/inspections/" + id + "/reinspect", { method: "POST", body: {} }); onClose(); } catch (e: any) { setMsg(e.message); } }}>Schedule re-inspection</button>}
          <InspReports insp={d.inspection} photos={d.photos || []} />
        </div>}
        {step === 0 && <div>
          <div className="cx-secttl">Inspection details</div>
          <div className="cx-field"><label>Inspector</label><select value={ov.inspector_id} onChange={e => setOv({ ...ov, inspector_id: e.target.value })}><option value="">— Unassigned —</option>{(users || []).map((u: any) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></div>
          <div className="cx-field"><label>License / cert no.</label><input value={ov.license_no} onChange={e => setOv({ ...ov, license_no: e.target.value })} /></div>
          <div className="rowflex" style={{ gap: 10 }}><div className="cx-field" style={{ flex: 1 }}><label>Scheduled start</label><input type="datetime-local" value={ov.scheduled_start} onChange={e => setOv({ ...ov, scheduled_start: e.target.value })} /></div>
          <div className="cx-field" style={{ flex: 1 }}><label>Scheduled end</label><input type="datetime-local" value={ov.scheduled_end} onChange={e => setOv({ ...ov, scheduled_end: e.target.value })} /></div></div>
          <div className="cx-field"><label>Conditions observed</label><textarea rows={2} value={ov.conditions} onChange={e => setOv({ ...ov, conditions: e.target.value })} placeholder="Weather, access, containment state…" /></div>
          <div className="cx-field"><label>Inspector's summary</label><textarea rows={3} value={ov.summary} onChange={e => setOv({ ...ov, summary: e.target.value })} placeholder="Conclusion the client report will carry…" /></div>
          <button className="cx-openbtn ghost" onClick={saveOverview}>Save details</button>
        </div>}
        {sec && <div>
          <div className="cx-secttl">{sec.title}</div>
          {(sec.items || []).map((it: any, ix: number) => { const a = answers[it.key] || {}; const out = oor(it); const photos = itemPhotos(it.key); const isDone = a.v !== undefined && a.v !== ""; return <div key={it.key} className={`cx-item ${a.v === "fail" || out ? "fail" : ""} ${isDone && a.v !== "fail" && !out ? "done" : ""}`}>
            <div className="rowflex" style={{ gap: 8, alignItems: "flex-start" }}><span className="idx">{step}.{ix + 1}</span><span className="cx-item-lab" style={{ flex: 1 }}>{it.label}</span>{isDone && <span className="answered">Answered</span>}{it.critical && <span className="cx-crit">Critical</span>}{it.photo_required && <span className="cx-crit" style={{ color: "#B45309", background: "#FEF3C7" }}>Photo req.</span>}</div>
            {it.type === "passfail" && <div className="cx-seg">{segBtn(it, "pass", "Pass")}{segBtn(it, "fail", "Fail")}{segBtn(it, "na", "N/A")}</div>}
            {it.type === "yesno" && <div className="cx-seg">{segBtn(it, "yes", "Yes")}{segBtn(it, "no", "No")}{segBtn(it, "na", "N/A")}</div>}
            {it.type === "reading" && <><div className="cx-reading"><input type="number" inputMode="decimal" defaultValue={a.v ?? ""} onBlur={e => saveAnswer(it.key, { v: e.target.value })} placeholder="0.00" /><span className="unit">{it.unit || ""}{it.min != null || it.max != null ? ` · acceptable ${it.min ?? "—"} to ${it.max ?? "—"}` : ""}</span></div>{out && <div className="cx-oor">Reading is outside the acceptable range</div>}</>}
            {it.type === "text" && <input className="cx-notein" style={{ minHeight: 52, fontSize: 15 }} defaultValue={a.v ?? ""} onBlur={e => saveAnswer(it.key, { v: e.target.value })} placeholder="Record…" />}
            <div className="cx-photorow">
              <span className="cx-thumbs">{photos.map((p: any) => <img key={p.id} src={`/api/attachments/${p.id}/download?inline=1`} alt={p.name} />)}</span>
              <label className={`cx-photobtn ${it.photo_required && photos.length === 0 ? "req" : ""}`}>{photos.length ? `${photos.length} photo${photos.length > 1 ? "s" : ""} · Add` : it.photo_required ? "Add photo — required" : "Add photo"}<input type="file" accept="image/*" style={{ display: "none" }} onChange={e => { const f = e.target.files?.[0]; if (f) uploadPhoto(f, it.key); e.target.value = ""; }} /></label>
            </div>
            <input className="cx-notein" defaultValue={a.note || ""} onBlur={e => saveAnswer(it.key, { note: e.target.value })} placeholder="Item note (optional)" />
          </div>; })}
          {(sec.items || []).length === 0 && <p className="muted">This section has no items.</p>}
        </div>}
        {isReview && <div>
          <div className="cx-secttl">Review before submitting</div>
          <div className="cx-reviewrow"><span>Items answered</span><b>{answered} of {items.length}</b></div>
          <div className="cx-reviewrow"><span>Failed / out of range</span><b style={{ color: fails.length ? "#B91C1C" : undefined }}>{fails.length}</b></div>
          <div className="cx-reviewrow"><span>Photos attached</span><b>{(d.photos || []).length}</b></div>
          <div className="cx-reviewrow"><span>Required photos missing</span><b style={{ color: missingPhotos.length ? "#B45309" : undefined }}>{missingPhotos.length}</b></div>
          {fails.length > 0 && <div style={{ marginTop: 12 }}><b style={{ fontSize: 13.5 }}>Findings</b>{fails.map((it: any) => <div key={it.key} style={{ fontSize: 13.5, padding: "6px 0", borderBottom: "1px solid #EDF1EE" }}>{it.label} <span className="muted">· {it.section}</span></div>)}</div>}
          {(d.notes || []).length > 0 && <div style={{ marginTop: 12 }}><b style={{ fontSize: 13.5 }}>Field notes</b>{(d.notes || []).map((n: any) => <div key={n.id} style={{ fontSize: 13.5, padding: "5px 0", borderBottom: "1px solid #EDF1EE" }}>{n.body}</div>)}</div>}
          <div style={{ marginTop: 14 }}><b style={{ fontSize: 13.5 }}>By section</b>
            {sections.map((s2: any, si: number) => { const its = s2.items || []; const ans = its.filter((it: any) => answers[it.key]?.v !== undefined && answers[it.key]?.v !== "").length; const fl = its.filter((it: any) => answers[it.key]?.v === "fail" || oor(it)).length; return <div key={si} className="cx-revsec"><span style={{ flex: 1 }}>{si + 1}. {s2.title}</span><span className="muted">{ans} of {its.length} answered</span>{fl > 0 && <b style={{ color: "#B91C1C" }}>{fl} finding{fl > 1 ? "s" : ""}</b>}<button className="btn ghost small" onClick={() => setStep(si + 1)}>Open</button></div>; })}
          </div>
          <div className="cx-signoff"><b>Inspector sign-off</b><div className="muted" style={{ marginTop: 3 }}>{(users || []).find((u: any) => u.id === insp.inspector_id)?.name || "Unassigned inspector"}{insp.license_no ? ` · License ${insp.license_no}` : ""}{insp.started_at ? ` · Started ${String(insp.started_at).slice(0, 16).replace("T", " ")}` : ""}</div><div className="muted" style={{ marginTop: 3 }}>Submitting sends this inspection to a reviewer. Answers and photos are already saved — nothing is lost if you close this now.</div></div>
          <div className="rowflex" style={{ marginTop: 12, gap: 8 }}><input style={{ flex: 1, minHeight: 48 }} placeholder="Add a field note…" value={noteText} onChange={e => setNoteText(e.target.value)} /><button className="cx-openbtn ghost" onClick={async () => { if (!noteText.trim()) return; try { await api("/api/inspections/" + id + "/notes", { method: "POST", body: { body: noteText } }); setNoteText(""); load(); } catch (e: any) { setMsg(e.message); } }}>Add note</button></div>
          <InspActions inspId={id} actions={d.actions || []} findings={fails.map((it: any) => ({ key: it.key, label: it.label }))} users={users} onDone={load} />
        </div>}
      </div>
      <div className="cx-mfoot">
        {step > 0 && <button className="cx-bigbtn ghost" onClick={() => setStep(step - 1)}>← Back</button>}
        <span className="muted" style={{ flex: 1, fontSize: 12.5 }}>{pct}% complete{missingPhotos.length ? ` · ${missingPhotos.length} required photo${missingPhotos.length > 1 ? "s" : ""} missing` : ""}</span>
        {insp.status === "scheduled" && step === 0 && <button className="cx-bigbtn" onClick={() => act("/start")}>▶ Start inspection</button>}
        {!isReview && <button className="cx-bigbtn" onClick={() => setStep(step + 1)}>Continue →</button>}
        {isReview && (insp.status === "in_progress" || insp.status === "scheduled") && <button className="cx-bigbtn" disabled={missingPhotos.length > 0} onClick={submit}>Submit for review</button>}
        {isReview && insp.status === "submitted" && <span style={{ fontSize: 13.5, fontWeight: 700, color: "#B45309" }}>Submitted — awaiting a reviewer's decision above</span>}
        {isReview && insp.status === "closed" && <span style={{ fontSize: 13.5, fontWeight: 700, color: "#0E5C3A" }}>Closed — report available in the banner above</span>}
      </div>
    </div>
  </div>, document.body);
}

// CONCEPT — inspections attached to a work order: designed cards, the
// inspection itself opens as the field-first modal.
function InspectionTemplatesEditor() {
  const [tpls, setTpls] = useState<any[]>([]); const [edit, setEdit] = useState<any>(null); const [msg, setMsg] = useState("");
  const load = () => { api("/api/inspection-templates").then((t: any) => setTpls(Array.isArray(t) ? t : [])).catch(() => {}); };
  useEffect(load, []);
  const startEdit = (t: any) => setEdit(JSON.parse(JSON.stringify({ id: t.id || "", name: t.name || "", standard_ref: t.standard_ref || "", sections: t.sections || [] })));
  const save = async () => { try { if (edit.id) await api("/api/inspection-templates/" + edit.id, { method: "PATCH", body: edit }); else await api("/api/inspection-templates", { method: "POST", body: edit }); setEdit(null); setMsg("Saved."); load(); } catch (e: any) { setMsg(e.message); } };
  const updItem = (si: number, ii: number, patchI: any) => { const s = [...edit.sections]; s[si] = { ...s[si], items: s[si].items.map((it: any, j: number) => j === ii ? { ...it, ...patchI } : it) }; setEdit({ ...edit, sections: s }); };
  return <div style={{ marginTop: 18 }}>
    <h3>Inspection templates</h3>
    <p className="muted" style={{ fontSize: 12.5 }}>Checklists that inspections run against. An inspection freezes its template when created — edits here never rewrite an issued inspection.</p>
    {msg && <p className="muted">{msg}</p>}
    {tpls.map(t => <div key={t.id} className="rowflex" style={{ padding: "6px 0", borderBottom: "1px solid #EEF2EF" }}><span style={{ flex: 1 }}><b>{t.name}</b> <span className="muted">· {(t.sections || []).reduce((n: number, s: any) => n + (s.items || []).length, 0)} items{t.standard_ref ? " · " + t.standard_ref : ""}</span></span><button className="btn ghost small" onClick={() => startEdit(t)}>Edit</button></div>)}
    {!edit && <button className="btn ghost small" style={{ marginTop: 8 }} onClick={() => setEdit({ id: "", name: "", standard_ref: "", sections: [{ title: "Section 1", items: [] }] })}>+ New template</button>}
    {edit && <div className="card" style={{ padding: 10, marginTop: 8 }}>
      <div className="rowflex"><label className="f" style={{ flex: 1 }}>Name<input value={edit.name} onChange={e => setEdit({ ...edit, name: e.target.value })} /></label>
      <label className="f" style={{ flex: 1 }}>Standard / reference<input value={edit.standard_ref} onChange={e => setEdit({ ...edit, standard_ref: e.target.value })} placeholder="e.g. OSHA 29 CFR 1926.1101" /></label></div>
      {edit.sections.map((s: any, si: number) => <div key={si} style={{ border: "1px solid #E3EAE5", borderRadius: 8, padding: 8, marginTop: 8 }}>
        <div className="rowflex"><input style={{ flex: 1, fontWeight: 700 }} value={s.title} onChange={e => { const ss = [...edit.sections]; ss[si] = { ...ss[si], title: e.target.value }; setEdit({ ...edit, sections: ss }); }} /><button className="btn ghost small" onClick={() => setEdit({ ...edit, sections: edit.sections.filter((_: any, j: number) => j !== si) })}>section</button></div>
        {(s.items || []).map((it: any, ii: number) => <div key={ii} className="rowflex" style={{ gap: 5, marginTop: 5, flexWrap: "wrap" }}>
          <input style={{ flex: 2, minWidth: 170 }} value={it.label} placeholder="Checklist item" onChange={e => updItem(si, ii, { label: e.target.value, key: it.key || ("item_" + si + "_" + ii) })} />
          <select style={{ width: "auto" }} value={it.type || "passfail"} onChange={e => updItem(si, ii, { type: e.target.value })}><option value="passfail">Pass/Fail</option><option value="yesno">Yes/No</option><option value="reading">Reading</option><option value="text">Text</option></select>
          {it.type === "reading" && <><input style={{ width: 64 }} placeholder="Unit" value={it.unit || ""} onChange={e => updItem(si, ii, { unit: e.target.value })} /><input style={{ width: 64 }} placeholder="Min" value={it.min ?? ""} onChange={e => updItem(si, ii, { min: e.target.value })} /><input style={{ width: 64 }} placeholder="Max" value={it.max ?? ""} onChange={e => updItem(si, ii, { max: e.target.value })} /></>}
          <label className="muted" style={{ fontSize: 12 }}><input type="checkbox" checked={!!it.critical} onChange={e => updItem(si, ii, { critical: e.target.checked })} /> critical</label>
          <label className="muted" style={{ fontSize: 12 }}><input type="checkbox" checked={!!it.photo_required} onChange={e => updItem(si, ii, { photo_required: e.target.checked })} /> req</label>
          <button className="btn ghost small" onClick={() => { const ss = [...edit.sections]; ss[si] = { ...ss[si], items: ss[si].items.filter((_: any, j: number) => j !== ii) }; setEdit({ ...edit, sections: ss }); }}>✕</button>
        </div>)}
        <button className="btn ghost small" style={{ marginTop: 6 }} onClick={() => { const ss = [...edit.sections]; ss[si] = { ...ss[si], items: [...(ss[si].items || []), { key: "item_" + si + "_" + (ss[si].items || []).length + "_" + Math.floor(Math.random() * 9999), label: "", type: "passfail" }] }; setEdit({ ...edit, sections: ss }); }}>+ Item</button>
      </div>)}
      <div className="rowflex" style={{ marginTop: 8 }}><button className="btn ghost small" onClick={() => setEdit({ ...edit, sections: [...edit.sections, { title: "New section", items: [] }] })}>+ Section</button><span style={{ flex: 1 }} /><button className="btn small" onClick={save}>Save template</button><button className="btn ghost small" onClick={() => setEdit(null)}>Cancel</button></div>
    </div>}
  </div>;
}

function InspList({ woId, users, onOpen }: any) {
  const [list, setList] = useState<any[]>([]); const [tpls, setTpls] = useState<any[]>([]); const [msg, setMsg] = useState("");
  const [form, setForm] = useState<any>({ template_id: "", title: "", inspector_id: "" });
  const load = () => { api("/api/work-orders/" + woId + "/inspections").then(setList).catch(() => {}); };
  useEffect(load, [woId]);
  useEffect(() => { api("/api/inspection-templates").then((t: any) => { setTpls(Array.isArray(t) ? t : []); if (Array.isArray(t) && t[0]) setForm((f: any) => ({ ...f, template_id: f.template_id || t[0].id })); }).catch(() => {}); }, []);
  const create = async () => { try { const c = await api("/api/work-orders/" + woId + "/inspections", { method: "POST", body: { template_id: form.template_id || undefined, title: form.title || undefined, inspector_id: form.inspector_id || undefined } }); setForm({ ...form, title: "" }); load(); if (c?.id) onOpen(c.id); } catch (e: any) { setMsg(e.message); } };
  const groups: [string, any[]][] = [["Needs attention", list.filter(i => i.status === "closed" && i.result === "failed")], ["In progress", list.filter(i => i.status === "in_progress" || i.status === "submitted")], ["Scheduled", list.filter(i => i.status === "scheduled")], ["Closed", list.filter(i => i.status === "closed" && i.result !== "failed")]];
  return <div>
    {msg && <p style={{ color: "#991B1B", fontSize: 13 }}>{msg}</p>}
    {list.length > 0 && <p className="muted" style={{ fontSize: 13, margin: "0 0 10px" }}>{list.length} inspection{list.length > 1 ? "s" : ""} on this work order · {list.filter(i => i.status === "closed").length} closed · {list.filter(i => i.status === "closed" && i.result === "failed").length} failed</p>}
    {groups.filter(([, gs]) => gs.length > 0).map(([gname, gs]) => <div key={gname}><div className="cx-grouphd" style={gname === "Needs attention" ? { color: "#B91C1C" } : undefined}>{gname}</div>
    {gs.map((i: any) => { const [l, bg, fg] = inspChip(i); const p = i.progress?.pct ?? 0; return <div key={i.id} className="cx-inspcard">
      <span className="cx-ring" style={{ "--p": p } as any}><b>{p}%</b></span>
      <span className="grow"><b style={{ color: "#0E5C3A", fontSize: 12.5 }}>{i.display_no}</b> <b style={{ fontSize: 14 }}>{i.title}</b>
        <div className="muted" style={{ fontSize: 12.5, marginTop: 2 }}>{i.photo_count} photos{i.inspector_name ? ` · ${i.inspector_name}` : ""}{i.scheduled_start ? ` · ${String(i.scheduled_start).slice(0, 10)}` : ""}</div>
        <span className="tinyBadge" style={{ background: bg, color: fg, marginTop: 5, display: "inline-block" }}>{l}</span></span>
      <button className="cx-openbtn" onClick={() => onOpen(i.id)}>{i.status === "in_progress" ? "Continue" : i.status === "scheduled" ? "Open" : "View"}</button>
    </div>; })}
    </div>)}
    {list.length === 0 && <p className="muted" style={{ fontSize: 13.5 }}>No inspections on this work order yet. Add the one the job requires — clearance, visual, air sampling — and it rides with the work order from here.</p>}
    <div style={{ border: "1.5px dashed #C9D6CC", borderRadius: 14, padding: 12, marginTop: 6 }}>
      <div className="cx-secttl" style={{ margin: "0 0 8px" }}>Add an inspection</div>
      <div className="rowflex" style={{ gap: 8, flexWrap: "wrap" }}>
        <select value={form.template_id} onChange={e => setForm({ ...form, template_id: e.target.value })} style={{ minHeight: 44, flex: 1, minWidth: 170 }}>{tpls.map((t: any) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
        <select value={form.inspector_id} onChange={e => setForm({ ...form, inspector_id: e.target.value })} style={{ minHeight: 44 }}><option value="">Inspector…</option>{(users || []).map((u: any) => <option key={u.id} value={u.id}>{u.name}</option>)}</select>
      </div>
      <div className="rowflex" style={{ gap: 8, marginTop: 8 }}><input placeholder="Title (optional)" value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} style={{ flex: 1, minHeight: 44 }} /><button className="cx-openbtn" onClick={create}>+ Add</button></div>
    </div>
  </div>;
}

function JobWorkOrders({ jobId, users }: any) {
  const [list, setList] = useState<any[]>([]); const [workers, setWorkers] = useState<any[]>([]); const [openId, setOpenId] = useState<string>("");
  const [detail, setDetail] = useState<any>(null); const [creating, setCreating] = useState(false); const [msg, setMsg] = useState("");
  const [form, setForm] = useState<any>({ title: "", description: "", pm_id: "", scheduled_start: "", scheduled_end: "", location: "" });
  const [crewPick, setCrewPick] = useState<any>({ user_id: "", worker_id: "" });
  const [woTpls, setWoTpls] = useState<any[]>([]); const [tplPick, setTplPick] = useState(""); const [sheetTab, setSheetTab] = useState("overview"); const [inspId, setInspId] = useState("");
  useEffect(() => { api("/api/wo-templates").then((t: any) => { setWoTpls(Array.isArray(t) ? t : []); if (Array.isArray(t) && t[0]) setTplPick(t[0].id); }).catch(() => {}); }, []);
  const load = () => { api("/api/jobs/" + jobId + "/work-orders").then(setList).catch(() => {}); };
  useEffect(load, [jobId]);
  useEffect(() => { api("/api/workers").then(setRosterSafe).catch(() => {}); }, []);
  const setRosterSafe = (r: any) => setWorkers(Array.isArray(r) ? r : r?.workers || []);
  const openWO = async (id: string) => { if (openId === id) { setOpenId(""); setDetail(null); return; } setOpenId(id); try { setDetail(await api("/api/work-orders/" + id)); } catch { setDetail(null); } };
  const patch = async (id: string, body: any) => {
    const wo = list.find((x: any) => x.id === id);
    if (body.status === "in_progress" && wo?.depends_on && !["completed", "cancelled"].includes(wo.depends_on.status) && !body.force) {
      if (!window.confirm(`${wo.depends_on.display_no} must be completed first. Start this work order anyway?`)) return;
      body = { ...body, force: true };
    }
    try { await api("/api/work-orders/" + id, { method: "PATCH", body }); load(); if (openId === id) setDetail(await api("/api/work-orders/" + id)); }
    catch (e: any) { setMsg(body.status === "completed" ? (String(e.message || "").includes("photo") ? e.message : "Completion blocked — this work order has open or failed inspections, unfinished checklist items, or missing required photos. Open it to see what is outstanding.") : e.message); }
  };
  const create = async () => { if (!form.title.trim()) return setMsg("Give the work order a title"); try { const wo = await api("/api/jobs/" + jobId + "/work-orders", { method: "POST", body: { ...form, scheduled_start: form.scheduled_start ? new Date(form.scheduled_start).toISOString() : null, scheduled_end: form.scheduled_end ? new Date(form.scheduled_end).toISOString() : null } }); setCreating(false); setForm({ title: "", description: "", pm_id: "", scheduled_start: "", scheduled_end: "", location: "" }); load(); setMsg(""); if (wo?.id) openWO(wo.id); } catch (e: any) { setMsg(e.message); } };
  const upload = (woId: string, f: File, tag?: string) => { const r = new FileReader(); r.onload = async () => { try { const b64 = String(r.result || "").split(",")[1] || ""; await api("/api/attachments", { method: "POST", body: { entity_type: "work_order", entity_id: woId, name: f.name, mime: f.type || "application/octet-stream", data_base64: b64, ...(tag ? { tag } : {}) } }); setDetail(await api("/api/work-orders/" + woId)); load(); } catch (e: any) { setMsg(e.message); } }; r.readAsDataURL(f); };
  const woStatusPill = (st: string) => ({ planned: ["#F1F5F2", "#475569"], scheduled: ["#E0EAFF", "#1D4ED8"], in_progress: ["#E7F6EC", "#0E5C3A"], on_hold: ["#FEF3C7", "#B45309"], completed: ["#0E5C3A", "#FFFFFF"], cancelled: ["#F1F5F2", "#94A3B8"] } as any)[st] || ["#F1F5F2", "#475569"];
  const openDetail = detail && openId ? detail : null;
  return <div>
    <div className="rowflex" style={{ justifyContent: "space-between", margin: "4px 0 10px" }}><b style={{ fontSize: 15 }}>Work orders ({list.length})</b><span className="rowflex" style={{ gap: 6 }}><select value={tplPick} onChange={e => setTplPick(e.target.value)} style={{ width: "auto" }}>{woTpls.map((t: any) => <option key={t.id} value={t.id}>{t.name}</option>)}</select><button className="btn ghost small" onClick={async () => { if (!tplPick) return; try { await api(`/api/jobs/${jobId}/work-orders/from-template`, { method: "POST", body: { template_id: tplPick } }); load(); } catch (e: any) { setMsg(e.message); } }}>+ From template</button><button className="btn small" onClick={() => setCreating(!creating)}>+ New work order</button></span></div>
    {msg && <p className="muted" style={{ color: "#991B1B" }}>{msg}</p>}
    {creating && <div className="card" style={{ padding: 12, marginBottom: 10 }}>
      <input placeholder="Title — e.g. Phase 1: containment & removal" value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} />
      <textarea placeholder="Scope / description" value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} rows={2} />
      <div className="rowflex"><label className="f" style={{ flex: 1 }}>Project manager<select value={form.pm_id} onChange={e => setForm({ ...form, pm_id: e.target.value })}><option value="">—</option>{(users || []).map((u: any) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></label>
      <label className="f" style={{ flex: 1 }}>Location<input value={form.location} onChange={e => setForm({ ...form, location: e.target.value })} /></label></div>
      <div className="rowflex"><label className="f" style={{ flex: 1 }}>Starts<input type="datetime-local" value={form.scheduled_start} onChange={e => setForm({ ...form, scheduled_start: e.target.value })} /></label>
      <label className="f" style={{ flex: 1 }}>Ends<input type="datetime-local" value={form.scheduled_end} onChange={e => setForm({ ...form, scheduled_end: e.target.value })} /></label></div>
      <button className="btn small" onClick={create}>Create work order</button>
    </div>}
    {list.length === 0 && <p className="muted">No work orders yet — every project opens with a full-scope W01; split it as the work gets planned.</p>}
    {list.map((wo: any) => { const [bg, fg] = woStatusPill(wo.status); const insp = wo.inspections || {}; return <div key={wo.id} className="cx-wo" onClick={() => { setSheetTab("overview"); openWO(wo.id); }}>
      <div className="cx-wo-top"><span className="cx-wo-no">{wo.display_no}</span><span className="cx-wo-title">{wo.title}</span><span className="cx-status" style={{ background: bg, color: fg }}>{String(wo.status).replaceAll("_", " ")}</span></div>
      <div className="cx-wo-meta">
        {wo.pm_name && <span>PM · {wo.pm_name}</span>}
        {wo.scheduled_start && <span>{String(wo.scheduled_start).slice(0, 10)}{wo.scheduled_end ? " → " + String(wo.scheduled_end).slice(0, 10) : ""}</span>}
        {wo.location && <span>{wo.location}</span>}
        {wo.scheduled_start && ["planned", "scheduled", "in_progress"].includes(wo.status) && String(wo.scheduled_start).slice(0, 10) < new Date().toISOString().slice(0, 10) && <span className="cx-health warn">● Past start</span>}
        <span style={{ flex: 1 }} />
        {insp.total > 0 && <span className={`cx-wo-insp ${insp.failed ? "bad" : insp.open === 0 ? "ok" : ""}`}>{(insp.total || 0) - (insp.open || 0)}/{insp.total} inspections{insp.failed ? ` · ${insp.failed} failed` : ""}</span>}
        <span>Progress · {wo.percent_complete ?? 0}%</span>
      </div>
      <div className="cx-prog" style={{ width: "100%", marginTop: 9 }}><i style={{ width: (wo.percent_complete ?? 0) + "%" }} /></div>
    </div>; })}
    {openDetail && createPortal(<div className="cx-scrim" onClick={e => { if (e.target === e.currentTarget) { setOpenId(""); setDetail(null); } }}>
      <div className="cx-sheet">
        <div className="cx-sheet-head">
          <div className="rowflex" style={{ gap: 10 }}>
            <div style={{ flex: 1, minWidth: 0 }}><div style={{ fontSize: 12, fontWeight: 800, color: "#0E5C3A", letterSpacing: ".04em" }}>{openDetail.display_no} · WORK ORDER</div>
            <div style={{ fontSize: 19, fontWeight: 800, lineHeight: 1.25, marginTop: 2 }}>{openDetail.title}</div></div>
            <button className="cx-x" onClick={() => { setOpenId(""); setDetail(null); load(); }}>✕</button>
          </div>
          <div className="cx-tabs">{[["overview", "Overview"], ["inspections", "Inspections"], ["costs", "Time & costs"], ["files", "Files & crew"]].map(([k, l]) => <button key={k} className={sheetTab === k ? "on" : ""} onClick={() => setSheetTab(k)}>{l}</button>)}</div>
        </div>
        <div className="cx-sheet-body">
          {sheetTab === "overview" && <div>
            <div className="cx-card">
              <div className="cx-card-h">Status & progress</div>
              <div className="rowflex" style={{ gap: 8 }}><select value={openDetail.status} onChange={e => patch(openDetail.id, { status: e.target.value })} style={{ minHeight: 46, fontWeight: 700, flex: 1 }}>{["planned", "scheduled", "in_progress", "on_hold", "completed", "cancelled"].map(st => <option key={st} value={st}>{st.replaceAll("_", " ")}</option>)}</select>
              {(openDetail.status === "planned" || openDetail.status === "scheduled") && <button className="cx-openbtn" onClick={() => patch(openDetail.id, { status: "in_progress" })}>▶ Start work</button>}
              {openDetail.status === "in_progress" && <button className="cx-openbtn" onClick={() => patch(openDetail.id, { status: "completed" })}>Mark complete</button>}</div>
              <div className="rowflex" style={{ gap: 12, marginTop: 14 }}><span className="cx-stepper"><button onClick={() => patch(openDetail.id, { percent_complete: Math.max(0, (openDetail.percent_complete || 0) - 10) })}>−</button><span className="val">{openDetail.percent_complete ?? 0}%</span><button onClick={() => patch(openDetail.id, { percent_complete: Math.min(100, (openDetail.percent_complete || 0) + 10) })}>+</button></span>
              <div style={{ flex: 1 }}><div className="cx-prog" style={{ width: "100%" }}><i style={{ width: (openDetail.percent_complete ?? 0) + "%" }} /></div></div></div>
            </div>
            <div className="cx-card">
              <div className="cx-card-h">At a glance</div>
              <div className="cx-glance">
                <div><div className="k">Cost so far</div><div className="v">{money(openDetail.cost_total || 0)}</div></div>
                <div><div className="k">Time logged</div><div className="v">{openDetail.time?.actual_hours ?? 0}h</div></div>
                <div><div className="k">Checklist</div><div className="v">{openDetail.checklist?.done ?? 0} of {openDetail.checklist?.total ?? 0}</div></div>
                <div><div className="k">Inspections</div><div className="v">{(openDetail.inspections?.total || 0) - (openDetail.inspections?.open || 0)} of {openDetail.inspections?.total || 0} closed</div></div>
              </div>
              <div className="cx-meta" style={{ marginBottom: 0 }}>
                <div><div className="k">Project manager</div><div className="v">{openDetail.pm_name || "—"}</div></div>
                <div><div className="k">Location</div><div className="v">{openDetail.location || "—"}</div></div>
                <div><div className="k">Scheduled</div><div className="v">{openDetail.scheduled_start ? String(openDetail.scheduled_start).slice(0, 10) : "—"}{openDetail.scheduled_end ? " → " + String(openDetail.scheduled_end).slice(0, 10) : ""}</div></div>
                <div><div className="k">Estimated</div><div className="v">{openDetail.est_hours ?? 0}h</div></div>
              </div>
            </div>
            <div className="cx-card">
              <div className="cx-card-h">Details</div>
              <div className="rowflex"><label className="f" style={{ flex: 1 }}>Scope / description<textarea defaultValue={openDetail.description || ""} rows={2} onBlur={e => patch(openDetail.id, { description: e.target.value })} /></label>
              <label className="f" style={{ flex: 1 }}>Notes<textarea defaultValue={openDetail.notes || ""} rows={2} onBlur={e => patch(openDetail.id, { notes: e.target.value })} /></label></div>
              <div className="rowflex"><label className="f" style={{ flex: 1 }}>Project manager<select value={openDetail.pm_id || ""} onChange={e => patch(openDetail.id, { pm_id: e.target.value || null })}><option value="">—</option>{(users || []).map((u: any) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></label>
              <label className="f" style={{ flex: 1 }}>Location<input defaultValue={openDetail.location || ""} onBlur={e => patch(openDetail.id, { location: e.target.value })} /></label></div>
              <div className="rowflex"><label className="f" style={{ flex: 1 }}>Starts<input type="datetime-local" defaultValue={openDetail.scheduled_start ? String(openDetail.scheduled_start).slice(0, 16) : ""} onBlur={e => patch(openDetail.id, { scheduled_start: e.target.value ? new Date(e.target.value).toISOString() : null })} /></label>
              <label className="f" style={{ flex: 1 }}>Ends<input type="datetime-local" defaultValue={openDetail.scheduled_end ? String(openDetail.scheduled_end).slice(0, 16) : ""} onBlur={e => patch(openDetail.id, { scheduled_end: e.target.value ? new Date(e.target.value).toISOString() : null })} /></label></div>
            </div>
          </div>}
          {sheetTab === "inspections" && <InspList woId={openDetail.id} users={users} onOpen={(iid: string) => setInspId(iid)} />}
          {sheetTab === "costs" && <WOCosts wo={openDetail} users={users} workers={workers} siblings={list} onPatch={patch} refresh={async () => { try { setDetail(await api("/api/work-orders/" + openDetail.id)); } catch { /* noop */ } load(); }} />}
          {sheetTab === "files" && <div>
            <b style={{ fontSize: 13.5 }}>Crew</b>
            <div className="rowflex" style={{ flexWrap: "wrap", gap: 6, marginTop: 6 }}>{(openDetail.crew || []).map((c: any) => <span key={c.id} className="tinyBadge" style={{ background: "#E7F2EA", color: "#0E5C3A", fontSize: 12.5, padding: "5px 10px" }}>{c.name}</span>)}{(openDetail.crew || []).length === 0 && <span className="muted" style={{ fontSize: 13 }}>No crew assigned yet.</span>}</div>
            <div className="rowflex" style={{ marginTop: 8, gap: 6 }}>
              <select value={crewPick.user_id} onChange={e => setCrewPick({ user_id: e.target.value, worker_id: "" })} style={{ minHeight: 44 }}><option value="">Team member…</option>{(users || []).map((u: any) => <option key={u.id} value={u.id}>{u.name}</option>)}</select>
              <select value={crewPick.worker_id} onChange={e => setCrewPick({ worker_id: e.target.value, user_id: "" })} style={{ minHeight: 44 }}><option value="">Roster worker…</option>{workers.map((w: any) => <option key={w.id} value={w.id}>{w.name}</option>)}</select>
              <button className="cx-openbtn ghost" onClick={async () => { if (!crewPick.user_id && !crewPick.worker_id) return; await api(`/api/work-orders/${openDetail.id}/crew`, { method: "POST", body: crewPick }); setCrewPick({ user_id: "", worker_id: "" }); setDetail(await api("/api/work-orders/" + openDetail.id)); }}>Add</button>
            </div>
            {openDetail.photo_gate && openDetail.photo_gate.rule !== "none" && <div style={{ marginTop: 16, padding: "10px 12px", borderRadius: 10, background: openDetail.photo_gate.blocked ? "#FFFBEB" : "#E7F6EC", border: `1px solid ${openDetail.photo_gate.blocked ? "#F59E0B" : "#BFE3CC"}` }}>
              <b style={{ fontSize: 13 }}>Photo evidence — {openDetail.photo_gate.rule === "both" ? "before + after required" : openDetail.photo_gate.rule + " photo required"}</b>
              <div className="muted" style={{ fontSize: 12.5, marginTop: 3 }}>{openDetail.photo_gate.blocked ? `Missing: ${openDetail.photo_gate.missing.join(" and ")} — completion is blocked until ${openDetail.photo_gate.missing.length > 1 ? "they are" : "it is"} uploaded (an owner can override with a reason).` : `On file: ${openDetail.photo_gate.before} before · ${openDetail.photo_gate.after} after.`}</div>
              <div className="rowflex" style={{ gap: 6, marginTop: 8 }}>
                <label className="cx-photobtn">Before photo<input type="file" accept="image/*" style={{ display: "none" }} onChange={e => { const f = e.target.files?.[0]; if (f) upload(openDetail.id, f, "before"); e.target.value = ""; }} /></label>
                <label className="cx-photobtn">After photo<input type="file" accept="image/*" style={{ display: "none" }} onChange={e => { const f = e.target.files?.[0]; if (f) upload(openDetail.id, f, "after"); e.target.value = ""; }} /></label>
              </div>
            </div>}
            <b style={{ fontSize: 13.5, display: "block", marginTop: 18 }}>Photos & files ({(openDetail.files || []).length})</b>
            {(openDetail.files || []).map((f: any) => { const isImg = String(f.mime || "").startsWith("image/"); const late = isImg && openDetail.completed_at && f.created_at ? Math.floor((new Date(f.created_at).getTime() - new Date(openDetail.completed_at).getTime()) / 86400000) : 0; return <div key={f.id} className="rowflex" style={{ fontSize: 13, padding: "5px 0", borderBottom: "1px solid #EDF1EE" }}><span style={{ flex: 1 }}>{f.name}{isImg && <span className="muted" style={{ fontSize: 12 }}> · {f.tag ? f.tag + " · " : ""}uploaded {String(f.created_at || "").slice(0, 10)}{openDetail.status === "completed" && openDetail.completed_at ? (late > 0 ? ` · ${late}d after completion` : " · same day as completion") : ""}</span>}</span><a href={`/api/attachments/${f.id}/download`}>Download</a></div>; })}
            <label className="cx-photobtn" style={{ marginTop: 10 }}>+ Upload file<input type="file" style={{ display: "none" }} onChange={e => { const f = e.target.files?.[0]; if (f) upload(openDetail.id, f); e.target.value = ""; }} /></label>
          </div>}
        </div>
      </div>
    </div>, document.body)}
        {inspId && <InspectionModal id={inspId} users={users} woLabel={openDetail ? `${openDetail.display_no} · ${openDetail.title}` : ""} onClose={() => { setInspId(""); load(); }} />}
  </div>;
}

function ProjectsPage({ openJob }: any) {
  const [rows, setRows] = useState<any[]>([]); const [users, setUsers] = useState<any[]>([]); const [stage, setStage] = useState("all");
  const [dpOpen, setDpOpen] = useState(false); const [dp, setDp] = useState<any>({ stage: "AWAITING_SCHEDULING" }); const [dpMsg, setDpMsg] = useState("");
  const [view, setView] = useState("table"); const [q, setQ] = useState("");
  const [dragId, setDragId] = useState(""); const [hideEmpty, setHideEmpty] = useState(() => { try { return localStorage.getItem("wp_proj_hide_empty") === "1"; } catch { return false; } });
  const moveStage = async (id: string, to: string) => { const r = rows.find((x: any) => x.id === id); setDragId(""); if (!r || r.stage === to) return; await api(`/api/jobs/${id}/stage`, { method: "POST", body: { to } }).catch(() => {}); load(); };
  const load = () => { api("/api/projects").then(setRows).catch(() => {}); };
  useEffect(load, []); useLive(load);
  useEffect(() => { api("/api/users").then((u: any) => setUsers(Array.isArray(u) ? u : [])).catch(() => {}); }, []);
  const uname = (id: any) => users.find((u: any) => u.id === id)?.name || "";
  const initials = (n: string) => n.split(" ").map(w => w[0]).slice(0, 2).join("").toUpperCase();
  const active = rows.filter(r => !["CLOSED", "CANCELLED"].includes(r.stage));
  const today = new Date().toISOString().slice(0, 10);
  const matches = (r: any) => !q || `${r.project_no} ${r.service_requested} ${r.contact_name} ${r.location}`.toLowerCase().includes(q.toLowerCase());
  const shown = rows.filter(r => (stage === "all" || r.stage === stage) && matches(r));
  const stageTone = (st: string) => st === "IN_PROGRESS" ? "" : ["AWAITING_SCHEDULING", "ON_HOLD", "DOCUMENTATION_PENDING"].includes(st) ? "warn" : ["WORK_COMPLETED", "READY_TO_INVOICE", "INVOICED", "CLOSED"].includes(st) ? "done" : "mut";
  const stageLabel = (st: string) => st.replaceAll("_", " ").toLowerCase().replace(/^\w/, c => c.toUpperCase());
  const pipeStages = JOB_STAGES.filter(st => rows.some(r => r.stage === st));
  const health = (r: any) => r.insp_failed > 0 ? <span className="cx-health bad">● Inspection failed</span> : (r.wo_next && String(r.wo_next).slice(0, 10) < today && !["CLOSED", "CANCELLED", "INVOICED"].includes(r.stage)) ? <span className="cx-health warn">● Overdue</span> : null;
  const woCell = (r: any) => { const done = (r.wo_total || 0) - (r.wo_open || 0); const pct = r.wo_total ? Math.round((done / r.wo_total) * 100) : 0; return <><div className="cx-prog"><i style={{ width: pct + "%" }} /></div><div className="muted" style={{ fontSize: 12, marginTop: 3 }}>{done} of {r.wo_total || 0} complete</div></>; };
  return <div><div className="ds-head"><div><h2 className="pt">Projects</h2><p className="sub">{active.length} active · {money(active.reduce((a, r) => a + (r.contract ?? r.value ?? 0), 0))} in flight · {rows.length} total</p></div></div>
    <div className="ds-kpis"><div className="ds-kpi"><b>{active.length}</b><span>Active projects</span></div><div className="ds-kpi"><b>{rows.filter(r => r.stage === "IN_PROGRESS").length}</b><span>In progress</span></div><div className="ds-kpi"><b>{rows.filter(r => r.stage === "AWAITING_SCHEDULING").length}</b><span>Awaiting scheduling</span></div><div className="ds-kpi"><b>{rows.reduce((a, r) => a + (r.insp_open || 0), 0)}</b><span>Open inspections</span></div></div>
    <div className="ds-pipe"><button className={stage === "all" ? "on" : ""} onClick={() => setStage("all")}><span className="t">All stages</span><span className="n">{rows.length} projects</span><span className="amt">{money(rows.reduce((a, r) => a + (r.contract ?? r.value ?? 0), 0))}</span></button>{pipeStages.map(st => { const rs = rows.filter(r => r.stage === st); return <button key={st} className={stage === st ? "on" : ""} onClick={() => setStage(stage === st ? "all" : st)}><span className="t">{{ AWAITING_SCHEDULING: "Awaiting", SCHEDULED: "Scheduled", IN_PROGRESS: "In progress", ON_HOLD: "On hold", WORK_COMPLETED: "Work done", DOCUMENTATION_PENDING: "Docs pending", READY_TO_INVOICE: "Ready to invoice", INVOICED: "Invoiced", CLOSED: "Closed", CANCELLED: "Cancelled" }[st] || stageLabel(st)}</span><span className="n">{rs.length} project{rs.length === 1 ? "" : "s"}</span><span className="amt">{money(rs.reduce((a, r) => a + (r.contract ?? r.value ?? 0), 0))}</span></button>; })}</div>
    <div className="cx-viewbar">
      <Typeahead className="cx-search" placeholder="Search projects, clients, locations…" style={{ flex: 1 }} value={q} onChange={setQ} items={[...new Map(rows.flatMap((r: any) => [{ label: r.project_no, sub: r.service_requested }, { label: r.contact_name, sub: "Client" }, { label: r.service_requested, sub: "Service" }, ...(r.location ? [{ label: r.location, sub: "Location" }] : [])]).filter((i: any) => i.label).map((i: any) => [String(i.label).toLowerCase(), i])).values()]} />
      <button className="btn small" onClick={() => setDpOpen(!dpOpen)}>＋ Direct project</button>
      <div className="cx-vtoggle"><button className={view === "table" ? "on" : ""} onClick={() => setView("table")}>Table</button><button className={view === "board" ? "on" : ""} onClick={() => setView("board")}>Board</button></div>
      {view === "board" && <label className="muted" style={{ fontSize: 12.5, display: "inline-flex", gap: 6, alignItems: "center" }}><input type="checkbox" style={{ width: "auto" }} checked={hideEmpty} onChange={e => { setHideEmpty(e.target.checked); try { localStorage.setItem("wp_proj_hide_empty", e.target.checked ? "1" : "0"); } catch {} }} /> Hide empty stages</label>}
      {view === "board" && <span className="muted" style={{ fontSize: 12.5 }}>Drag a card to move it between stages.</span>}
    </div>
    {dpOpen && <div className="card" style={{ padding: "14px 16px", marginBottom: 12 }}><b>Direct project — no funnel</b><p className="muted" style={{ margin: "4px 0 10px", fontSize: 12.5 }}>For walk-in or assigned work. Opens immediately with a project number; invoicing, work orders and close-readiness work as usual. It is badged Direct so funnel reporting stays honest.</p><div className="rowflex"><Typeahead kind="customers" placeholder="Customer name" style={{ flex: 1 }} value={dp.customer_name || ""} onChange={v => setDp({ ...dp, customer_name: v, contact_id: undefined })} onPick={it => setDp({ ...dp, customer_name: it.label, contact_id: it.id, location: dp.location || it.address || "" })} /><Typeahead kind="services" placeholder="Service — e.g. Emergency mold remediation" style={{ flex: 2 }} value={dp.service_requested || ""} onChange={v => setDp({ ...dp, service_requested: v })} /></div><div className="rowflex" style={{ marginTop: 8 }}><Typeahead kind="locations" placeholder="Site / location" style={{ flex: 2 }} value={dp.location || ""} onChange={v => setDp({ ...dp, location: v })} /><input type="number" placeholder="Contract $ (optional)" style={{ width: 170 }} value={dp.value || ""} onChange={e => setDp({ ...dp, value: e.target.value })} /><select style={{ width: 200 }} value={dp.stage} onChange={e => setDp({ ...dp, stage: e.target.value })}><option value="AWAITING_SCHEDULING">Awaiting scheduling</option><option value="SCHEDULED">Scheduled</option><option value="IN_PROGRESS">In progress</option></select></div><textarea placeholder="Special instructions — gate codes, who to call, billing notes, access rules. These ride on the project, its work orders and the job packet." style={{ width: "100%", minHeight: 64, marginTop: 8 }} value={dp.special_instructions || ""} onChange={e => setDp({ ...dp, special_instructions: e.target.value })} />{dpMsg && <p style={{ color: "#B91C1C", margin: "6px 0 0" }}>{dpMsg}</p>}<div className="rowflex" style={{ marginTop: 8 }}><button className="btn small" onClick={async () => { try { const r: any = await api("/api/projects/direct", { method: "POST", body: { ...dp, value: Number(dp.value || 0) } }); setDpOpen(false); setDp({ stage: "AWAITING_SCHEDULING" }); setDpMsg(""); load(); openJob(r.id); } catch (e: any) { setDpMsg(e.message); } }}>Create project</button><button className="btn ghost small" onClick={() => setDpOpen(false)}>Cancel</button></div></div>}
    {shown.length === 0 && <div className="card" style={{ textAlign: "center", padding: 30 }}><h3 style={{ margin: "4px 0" }}>No projects here</h3><p className="muted">Nothing matches this stage and search. Projects are born the moment a proposal is signed — or create one directly with the button above.</p></div>}
    {view === "table" && shown.length > 0 && <div className="cx-tablewrap"><table className="cx-table"><thead><tr><th>Project</th><th>Client</th><th>Stage</th><th>Work orders</th><th>Inspections</th><th>PM</th><th style={{ textAlign: "right" }}>Contract</th><th>Next</th></tr></thead><tbody>
      {shown.map((r: any) => <tr key={r.id} onClick={() => openJob(r.id)}>
        <td><span className="cx-pno">{r.project_no || "Project"}</span>{r.created_from === "direct" ? <span className="tinyBadge" style={{ marginLeft: 6 }}>Direct</span> : null}<div style={{ fontWeight: 650, marginTop: 1 }}>{r.service_requested}</div>{health(r)}</td>
        <td>{r.contact_name || "Customer"}{r.location ? <div className="muted" style={{ fontSize: 12 }}>{r.location}</div> : null}</td>
        <td><span className={`cx-stage ${stageTone(r.stage)}`}><i />{stageLabel(r.stage)}</span></td>
        <td>{woCell(r)}</td>
        <td>{r.insp_total ? <span style={{ fontSize: 12.5 }}>{r.insp_open ? `${r.insp_open} open` : "All closed"}{r.insp_failed ? <div style={{ color: "#B91C1C", fontWeight: 700 }}>{r.insp_failed} failed</div> : null}</span> : <span className="muted">—</span>}</td>
        <td>{r.pm_id ? <span className="cx-avatars"><span>{initials(uname(r.pm_id) || "?")}</span></span> : <span className="muted">—</span>}</td>
        <td style={{ textAlign: "right" }}><b>{money(r.contract ?? r.value)}</b>{(r.collected ?? 0) > 0 && <div style={{ fontSize: 11.5, color: "#0E5C3A" }}>{money(r.collected)} collected</div>}{r.margin !== undefined && <div style={{ fontSize: 11.5, color: r.margin < 0 ? "#B91C1C" : "#0E5C3A" }}>margin {money(r.margin)}</div>}</td>
        <td className="muted" style={{ fontSize: 12.5, whiteSpace: "nowrap" }}>{r.wo_next ? String(r.wo_next).slice(0, 10) : r.scheduled_start ? String(r.scheduled_start).slice(0, 10) : "—"}</td>
      </tr>)}
    </tbody></table></div>}
    {view === "board" && shown.length > 0 && <div className="cx-board">{JOB_STAGES.filter(st => (stage === "all" || stage === st) && (!hideEmpty || dragId || shown.some(r => r.stage === st))).map(st => <div key={st} className={`cx-bcol ${dragId ? "candrop" : ""}`} onDragOver={e => e.preventDefault()} onDrop={() => dragId && moveStage(dragId, st)}><h4>{stageLabel(st)}<span>{shown.filter(r => r.stage === st).length}</span></h4>
      {shown.filter(r => r.stage === st).map((r: any) => <div key={r.id} className="cx-bcard" draggable onDragStart={() => setDragId(r.id)} onDragEnd={() => setDragId("")} onClick={() => openJob(r.id)}>
        <span className="cx-pno">{r.project_no}</span><div style={{ fontWeight: 700, fontSize: 14, margin: "2px 0" }}>{r.service_requested}</div>
        <div className="muted" style={{ fontSize: 12.5 }}>{r.contact_name}{r.location ? " · " + r.location : ""}</div>
        <div style={{ margin: "9px 0 4px" }}>{woCell(r)}</div>
        <div className="rowflex" style={{ justifyContent: "space-between", marginTop: 7 }}><b style={{ fontSize: 13.5 }}>{money(r.contract ?? r.value)}</b>{r.insp_failed > 0 ? <span className="cx-health bad">● {r.insp_failed} failed</span> : r.insp_open > 0 ? <span className="muted" style={{ fontSize: 12 }}>{r.insp_open} insp. open</span> : null}</div>
      </div>)}
      {shown.filter(r => r.stage === st).length === 0 && <p className="muted" style={{ fontSize: 12.5, padding: "0 4px" }}>No projects in this stage.</p>}
    </div>)}</div>}
  </div>;
}

function JobDetail({ id, users, me, priceBook, close, refresh, openLead }: any) {
  const [d, setD] = useState<any>(null); const [tab, setTab] = useState("overview"); const [msg, setMsg] = useState(""); const [timeSheet, setTimeSheet] = useState(false); const [packetOpen, setPacketOpen] = useState(false); const tabsRef = useRef<any>(null);
  const goTab = (t: string) => { setTab(t); setTimeout(() => { try { tabsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }); } catch {} }, 60); };
  const [co, setCo] = useState<any>({ delta_scope: "", delta_total: "" }); const [sched, setSched] = useState<any>({ worker_name: "", work_date: new Date().toISOString().slice(0, 10), note: "" }); const [schedPick, setSchedPick] = useState<any>(null); const [visitPick, setVisitPick] = useState<any>(null); const [gateOff, setGateOff] = useState(false); const kbRef = useRef<any>(null);
  useEffect(() => { const h = (e: KeyboardEvent) => { const t = e.target as HTMLElement; if (t && t.closest("input,textarea,select,[contenteditable]")) return; kbRef.current && kbRef.current(e.key); }; window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h); }, []);
  const load = () => { api("/api/jobs/" + id).then(setD).catch(e => setMsg(e.message)); };
  useEffect(load, [id]);
  useLive(load);
  useEffect(() => { const h = (e: KeyboardEvent) => { if (e.key === "Escape") close(); }; window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h); }, []);
  if (!d) return <div className="modalWrap"><div className="modal cxJob">Loading job… {msg}</div></div>;
  const j = d.job;
  const visitGateOn = !!(j as any).requires_site_visit && !gateOff && !(d.site_visits || []).some((v: any) => ["scheduled", "completed"].includes(v.status));
  const stageTo = async (st: string) => { if (st === "CLOSED" && !(me as any)?.permissions?.can_close_projects) { setMsg("Closing is restricted — only an admin, the operations director, or a user granted Close projects access in Settings → Access can close a project."); return; } if (st === "SCHEDULED" && visitGateOn) { const tmr = new Date(Date.now() + 86400000); setVisitPick({ date: tmr.toISOString().slice(0, 10), time: "09:00", assigned_to: "", notes: "" }); toast("This job needs a site visit first — book it below (or schedule the job anyway)."); return; } if (st === "SCHEDULED" && !j.scheduled_start) { const tmr = new Date(Date.now() + 86400000); setSchedPick({ date: tmr.toISOString().slice(0, 10), time: "09:00" }); return; } await api(`/api/jobs/${id}/stage`, { method: "POST", body: { to: st } }); toast(`Job moved to ${st.replaceAll("_", " ")} ✓`); load(); refresh && refresh(); };
  const JPATH = JOB_STAGES.filter(st => st !== "ON_HOLD" && st !== "CANCELLED"); const JEFF = j.stage === "ON_HOLD" ? "IN_PROGRESS" : j.stage; const JCI = JPATH.indexOf(JEFF); const JPREV = JCI > 0 ? JPATH[JCI - 1] : null; const JNEXT = JCI >= 0 && JCI < JPATH.length - 1 ? JPATH[JCI + 1] : null;
  kbRef.current = (key: string) => { if (key === "ArrowRight" && JNEXT) stageTo(JNEXT); else if (key === "ArrowLeft" && JPREV) stageTo(JPREV); else if (["1", "2", "3", "4"].includes(key)) setTab(["overview", "crew", "schedule", "feed"][Number(key) - 1]); };
  const stageToForce = async () => { if (!j.scheduled_start) { const tmr = new Date(Date.now() + 86400000); setSchedPick({ date: tmr.toISOString().slice(0, 10), time: "09:00" }); return; } await api(`/api/jobs/${id}/stage`, { method: "POST", body: { to: "SCHEDULED" } }); toast("Job moved to SCHEDULED ✓"); load(); refresh && refresh(); };
  const doSchedule = async () => { if (!schedPick) return; const r = await api(`/api/jobs/${id}/stage`, { method: "POST", body: { to: "SCHEDULED", scheduled_start: `${schedPick.date}T${schedPick.time}:00` } }); setSchedPick(null); toast(`🗓 Scheduled for ${schedPick.date} at ${schedPick.time} — crew synced to the Ops schedule${r.scheduling?.crew_scheduled ? ` (${r.scheduling.crew_scheduled} crew)` : ""}, timesheets ready for that week`); load(); refresh && refresh(); };
  return (<div className="modalWrap"><div className="modal cxJob">
    <div className="rowflex" style={{ justifyContent: "space-between" }}><h3 style={{ margin: 0 }}>{j.project_no ? j.project_no + " · " : ""}{j.service_requested}</h3><button className="btn ghost small" onClick={close}>Close</button></div>
    <p className="muted" style={{ margin: "6px 0", fontSize: 13 }}>{[j.contact_name, j.contact_phone, j.contact_email, j.location].filter(Boolean).join(" · ")}{(j.contact_name || j.contact_phone || j.contact_email || j.location) ? " · " : ""}job value <b style={{ color: "#14532d" }}>{money(j.value)}</b> · labor {money(j.labor_cost)} ({j.labor_pct ?? 0}% of value){j.created_from === "direct" ? <span className="tinyBadge" style={{ marginLeft: 8 }}>Direct — no proposal</span> : null}</p>
    {d.origin && <div className="crumbs"><span className="clickable" onClick={() => openLead && openLead(d.origin.lead_id)}>{d.origin.lead_no || "Lead"}: {d.origin.service_requested || "originating lead"}</span>{d.origin.proposal_id ? <span className="clickable" onClick={() => openLead && openLead(d.origin.lead_id)}>→ {d.origin.quote_no || "Proposal"} · {money(d.origin.proposal_total)} · {d.origin.proposal_status}</span> : <span className="muted">→ no signed proposal (manual / legacy win)</span>}<span>→ {j.project_no || "This project"}</span></div>}
    {j.special_instructions ? <div className="card" style={{ borderLeft: "4px solid #F59E0B", padding: "10px 14px", margin: "10px 0" }}><div className="rowflex"><b>Special instructions</b><span style={{ flex: 1 }} /><button className="btn ghost small" onClick={() => { const el = document.getElementById("instr-edit-" + id); if (el) el.style.display = el.style.display === "none" ? "" : "none"; }}>Edit</button></div><div style={{ whiteSpace: "pre-wrap", marginTop: 4 }}>{j.special_instructions}</div><div id={"instr-edit-" + id} style={{ display: "none", marginTop: 8 }}><textarea id={"instr-text-" + id} defaultValue={j.special_instructions} style={{ width: "100%", minHeight: 70 }} /><button className="btn small" style={{ marginTop: 6 }} onClick={async () => { const v = (document.getElementById("instr-text-" + id) as HTMLTextAreaElement).value; await api(`/api/jobs/${id}`, { method: "PATCH", body: { special_instructions: v } }); toast("Instructions saved ✓"); load(); }}>Save instructions</button></div></div> : null}
    {(() => { const PATH = JOB_STAGES.filter(st => st !== "ON_HOLD" && st !== "CANCELLED"); const eff = j.stage === "ON_HOLD" ? "IN_PROGRESS" : j.stage; const ci = PATH.indexOf(eff); const prev = ci > 0 ? PATH[ci - 1] : null; const next = ci >= 0 && ci < PATH.length - 1 ? PATH[ci + 1] : null; return (<>
    <div className="path">{PATH.map((st, i) => <div key={st} className={`stage ${i < ci ? "done" : ""} ${st === eff ? "cur" : ""}`} onClick={() => stageTo(st)}>{i < ci ? "" : ""}{st.replaceAll("_", " ")}</div>)}</div>
    <div className="rowflex" style={{ margin: "2px 0 6px" }}><span>{j.stage === "ON_HOLD" && <button className="btn ghost small" onClick={() => stageTo("IN_PROGRESS")}>▶ Resume work</button>}</span><span style={{ flex: 1 }} />{prev && <button className="btn ghost small" onClick={() => stageTo(prev)}>← Back: {prev.replaceAll("_", " ")}</button>}{next && <button className="btn small" onClick={() => stageTo(next)}>Next: {next.replaceAll("_", " ")} →</button>}{j.stage !== "ON_HOLD" && j.stage !== "CLOSED" && j.stage !== "CANCELLED" && <button className="btn ghost small" onClick={() => stageTo("ON_HOLD")}>Put on hold</button>}</div></>); })()}
    {(() => { const openInv = (d.invoices || []).find((x: any) => ["sent", "partially_paid"].includes(x.status)); const paidInv = (d.invoices || []).find((x: any) => x.status === "paid"); const docsMissing = (d.documents || []).filter((x: any) => x.status !== "received").length; const visits = d.site_visits || []; const vNext = visits.find((v: any) => v.status === "scheduled"); const vDone = visits.some((v: any) => v.status === "completed"); const openVisit = () => { const tmr = new Date(Date.now() + 86400000); setVisitPick({ date: tmr.toISOString().slice(0, 10), time: "09:00", assigned_to: "", notes: "" }); };
      const chips: any[] = [];
      if ((j as any).requires_site_visit || visits.length) chips.push(<span key="v" className={`rdy ${visitGateOn ? "warn" : "ok"}`}>{visitGateOn ? "Visit not booked" : vDone ? "Visit done" : vNext ? `Visit ${dt(vNext.scheduled_at)}` : "Visit —"}</span>);
      chips.push(<span key="s" className={`rdy ${j.scheduled_start ? "ok" : ["AWAITING_SCHEDULING", "SCHEDULED"].includes(j.stage) ? "warn" : ""}`}>{j.scheduled_start ? `${String(j.scheduled_start).slice(0, 10)} ${String(j.scheduled_start).slice(11, 16)}` : "No slot yet"}</span>);
      chips.push(<span key="d" className={`rdy ${docsMissing === 0 && (j as any).docs_total > 0 ? "ok" : docsMissing > 0 ? "warn" : ""}`}>Docs {(j as any).docs_received}/{(j as any).docs_total}{docsMissing > 0 ? ` · ${docsMissing} missing` : ""}</span>);
      if (openInv) chips.push(<span key="i" className="rdy warn">{openInv.number} · {money(openInv.balance)} due</span>); else if (paidInv) chips.push(<span key="i" className="rdy ok">{paidInv.number} paid ✓</span>);
      let title = "", hint = ""; const acts: any[] = [];
      const A = (label: string, fn: () => void, primary = false) => acts.push(<button key={label} className={primary ? "btn" : "btn ghost small"} onClick={fn}>{label}</button>);
      if (j.stage === "AWAITING_SCHEDULING") { title = "Get this job on the calendar"; hint = visitGateOn ? "A site visit is required first." : ""; if (visitGateOn) A("Book the site visit", openVisit, true); else { A("Pick the work slot", () => stageTo("SCHEDULED"), true); A("Book a visit", openVisit); } A("Assign crew", () => setTab("crew")); }
      else if (j.stage === "SCHEDULED") { title = "Ready to roll"; hint = j.scheduled_start ? `Slot: ${String(j.scheduled_start).slice(0, 10)} · ${String(j.scheduled_start).slice(11, 16)}. Crew is on the Ops schedule for that day.` : "Slot set — crew synced."; A("▶ Start work", () => stageTo("IN_PROGRESS"), true); A("Reschedule", async () => { const cur = j.scheduled_start ? String(j.scheduled_start) : new Date(Date.now() + 86400000).toISOString(); await api(`/api/jobs/${id}`, { method: "PATCH", body: { scheduled_start: null } }); setSchedPick({ date: cur.slice(0, 10), time: cur.slice(11, 16) || "09:00" }); load(); }); A("Crew & time", () => goTab("crew")); A("Log time", () => setTimeSheet(true)); A(j.packet_sent_at ? "Packet sent — resend" : "Send job packet", () => setPacketOpen(true)); }
      else if (j.stage === "IN_PROGRESS") { title = "Work is underway"; hint = ""; A("Mark work completed", () => stageTo("WORK_COMPLETED"), true); A("Log time", () => setTimeSheet(true)); A("Crew", () => goTab("crew")); A("Photos & files", () => goTab("overview")); }
      else if (j.stage === "WORK_COMPLETED") { title = "Work done — paper it"; hint = docsMissing > 0 ? `${docsMissing} document(s) still outstanding. Chase them now while the job is fresh.` : "All paperwork is in. Move to documentation review."; A("Go to paperwork", () => stageTo("DOCUMENTATION_PENDING"), true); A("Log time", () => setTimeSheet(true)); A("Review docs", () => goTab("overview")); A("Final photos", () => goTab("overview")); }
      else if (j.stage === "DOCUMENTATION_PENDING") { title = "Documentation check"; hint = docsMissing > 0 ? `${docsMissing} of ${(j as any).docs_total} documents still missing — receive them in Overview & Paperwork.` : "Paperwork complete. This job is ready to bill."; if (docsMissing > 0) { A("Receive paperwork", () => goTab("overview"), true); A("Ready anyway", () => stageTo("READY_TO_INVOICE")); } else A("Ready to invoice", () => stageTo("READY_TO_INVOICE"), true); A("Log time", () => setTimeSheet(true)); }
      else if (j.stage === "READY_TO_INVOICE") { title = "Time to bill"; hint = openInv ? `${openInv.number} is already open — mark the job invoiced.` : ""; if (openInv) A("Mark invoiced", () => stageTo("INVOICED"), true); else A(`Create invoice (${money(j.value)})`, async () => { try { await api(`/api/jobs/${j.id}/invoice`, { method: "POST", body: {} }); toast("Invoice created ✓"); load(); } catch (e: any) { setMsg(e.message); } }, true); A("Log time", () => setTimeSheet(true)); }
      else if (j.stage === "INVOICED") { title = openInv ? `Collect ${money(openInv.balance)}` : "Invoiced"; hint = openInv ? `${openInv.number} · balance ${money(openInv.balance)}${openInv.due_at ? " · due " + new Date(openInv.due_at).toLocaleDateString() : ""}. Record payments in Overview & Paperwork.` : "No open balance on this job."; if (openInv) A("Record a payment", () => goTab("overview"), true); else A("Close the job", () => stageTo("CLOSED"), true); A("Log time", () => setTimeSheet(true)); }
      else if (j.stage === "ON_HOLD") { title = "On hold"; hint = ""; A("▶ Resume work", () => stageTo("IN_PROGRESS"), true); }
      else if (j.stage === "CLOSED") { title = "Closed"; hint = ""; }
      else if (j.stage === "CANCELLED") { title = "Cancelled"; hint = "This job was cancelled."; }
      return (<div className="deck"><div className="rdyRow">{chips}</div><div className="deckMain"><div style={{ flex: 1, minWidth: 220 }}><b style={{ fontSize: 15 }}>{title}</b><p className="muted" style={{ margin: "3px 0 0", fontSize: 12.5 }}>{hint}</p></div><div className="rowflex">{acts}</div></div></div>); })()}
    {timeSheet && <JobTimeSheet leadId={j.lead_id} close={() => setTimeSheet(false)} onLogged={load} />}
    {packetOpen && <PacketModal jobId={id} close={() => setPacketOpen(false)} onSent={load} />}
    {schedPick && <div className="card" style={{ background: "#f0fdf4", margin: "6px 0 10px" }}><b>Schedule this job</b><div className="rowflex" style={{ marginTop: 8 }}><input type="date" value={schedPick.date} onChange={e => setSchedPick({ ...schedPick, date: e.target.value })} /><input type="time" value={schedPick.time} onChange={e => setSchedPick({ ...schedPick, time: e.target.value })} /><button className="btn small" onClick={doSchedule}>Schedule it →</button><button className="btn ghost small" onClick={() => setSchedPick(null)}>Cancel</button></div></div>}
    {msg && <div className="ok">{msg}</div>}
    {d.pending_approval && <div className="card" style={{ margin: "6px 0 10px", background: "#fffbeb", borderLeft: "4px solid #D97706" }}><b>Proposal waiting on approval</b> — a {money(d.pending_approval.proposal_total || 0)} proposal for this customer is with <b>{d.pending_approval.approver_name || "the approver"}</b> (owner / ops director). It cannot be sent to the customer until they approve it. <button className="btn ghost small" onClick={() => (window as any).wpGoTab && (window as any).wpGoTab("approvals")}>Open Approvals →</button></div>}
    <div className="card" style={{ margin: "6px 0 10px", background: visitGateOn ? "#fffbeb" : "#f8fafc" }}>
      <div className="rowflex" style={{ justifyContent: "space-between" }}><b>Site visit</b><label className="muted" style={{ fontSize: 12.5, display: "flex", gap: 6, alignItems: "center" }}><input type="checkbox" style={{ width: "auto" }} checked={!!(j as any).requires_site_visit} onChange={async e => { await api(`/api/jobs/${id}`, { method: "PATCH", body: { requires_site_visit: e.target.checked ? 1 : 0 } }); load(); }} /> Required before work is scheduled</label></div>
      {(d.site_visits || []).length === 0 ? <p className="muted" style={{ margin: "6px 0", fontSize: 13 }}>{(j as any).requires_site_visit ? "Not booked — required before work is scheduled." : "Not booked."}</p> :
        (d.site_visits || []).map((v: any) => <p key={v.id} style={{ margin: "5px 0", fontSize: 13.5 }}><b>{dt(v.scheduled_at)}</b> · {v.status}{v.assignee_name ? " · " + v.assignee_name : ""}{v.notes ? " · " + v.notes : ""} {v.status === "scheduled" && <button className="btn ghost small" onClick={async () => { await api(`/api/site-visits/${v.id}`, { method: "PATCH", body: { status: "completed" } }); toast("Site visit completed ✓"); load(); }}>Mark complete</button>} {v.status === "scheduled" && <button className="btn ghost small" onClick={async () => { await api(`/api/site-visits/${v.id}`, { method: "PATCH", body: { status: "cancelled" } }); toast("Site visit cancelled — removed from the crew schedule, Ops Console and this job"); load(); }}>Cancel visit</button>}</p>)}
      {visitPick ? <div className="rowflex" style={{ marginTop: 8 }}><input type="date" value={visitPick.date} onChange={e => setVisitPick({ ...visitPick, date: e.target.value })} /><input type="time" value={visitPick.time} onChange={e => setVisitPick({ ...visitPick, time: e.target.value })} /><select value={visitPick.assigned_to} onChange={e => setVisitPick({ ...visitPick, assigned_to: e.target.value })} style={{ width: 180 }}><option value="">Assign to…</option>{(users || []).filter((u: any) => u.active !== 0).map((u: any) => <option key={u.id} value={u.id}>{u.name}</option>)}</select><input placeholder="Notes (access, gate code…)" value={visitPick.notes} onChange={e => setVisitPick({ ...visitPick, notes: e.target.value })} style={{ flex: 1 }} /><button className="btn small" onClick={async () => { await api(`/api/leads/${j.lead_id}/visits`, { method: "POST", body: { scheduled_at: `${visitPick.date}T${visitPick.time}:00`, assigned_to: visitPick.assigned_to || undefined, notes: visitPick.notes } }); setVisitPick(null); toast("Site visit booked — it's in Site Visits and on the crew schedule"); load(); refresh && refresh(); }}>Book visit</button><button className="btn ghost small" onClick={() => setVisitPick(null)}>Cancel</button></div> :
        <div className="rowflex" style={{ marginTop: 6 }}><button className="btn ghost small" onClick={() => { const tmr = new Date(Date.now() + 86400000); setVisitPick({ date: tmr.toISOString().slice(0, 10), time: "09:00", assigned_to: "", notes: "" }); }}>Book a site visit</button>{visitGateOn && <button className="btn ghost small" onClick={() => { setGateOff(true); toast("Gate noted — pick the work slot next."); stageToForce(); }}>Schedule the job anyway →</button>}</div>}
    </div>
    <div className="tabs" ref={tabsRef}><button className={tab === "overview" ? "on" : ""} onClick={() => setTab("overview")}>Overview & Paperwork</button><button className={tab === "workorders" ? "on" : ""} onClick={() => setTab("workorders")}>Work Orders</button><button className={tab === "crew" ? "on" : ""} onClick={() => setTab("crew")}>Crew & Time</button><button className={tab === "schedule" ? "on" : ""} onClick={() => setTab("schedule")}>Schedule ({d.schedule.length})</button><button className={tab === "feed" ? "on" : ""} onClick={() => setTab("feed")}>Feed & Notes</button></div>
    {tab === "workorders" && <JobWorkOrders jobId={id} users={users} />}
    {tab === "overview" && <div>
      <div className="rowflex"><button className="btn small" onClick={() => setPacketOpen(true)}>Job packet — preview, send or download{j.packet_sent_at ? ` — last sent ${new Date(j.packet_sent_at).toLocaleDateString()}` : ""}</button>
        <select value={j.invoice_status} onChange={async e => { await api(`/api/jobs/${id}`, { method: "PATCH", body: { invoice_status: e.target.value } }); load(); }} style={{ width: 200 }}><option value="not_ready">Invoice: not ready</option><option value="ready">Invoice: ready to send</option><option value="sent">Invoice: sent</option><option value="paid">Invoice: paid</option></select>
</div>
      <MoneyStrip m={d.money} jobId={id} onSaved={load} />
      {d.variance && (d.variance.over_invoiced || d.variance.deposit_short) && <div style={{ marginTop: 12, display: "grid", gap: 8 }}>{d.variance.over_invoiced && <div style={{ padding: "10px 12px", borderRadius: 10, background: "#FEF2F2", border: "1px solid #FECACA", fontSize: 13 }}><b>Invoiced beyond the contract</b> — {money(d.variance.over_invoiced.invoiced_net)} invoiced before tax against a revised contract of {money(d.variance.over_invoiced.revised)}: <b>{money(d.variance.over_invoiced.over_by)} over</b>, with no approved change order covering it. Approve a change order, void the excess, or record a variance note.</div>}{d.variance.deposit_short && <div style={{ padding: "10px 12px", borderRadius: 10, background: "#FFFBEB", border: "1px solid #F59E0B", fontSize: 13 }}><b>Deposit short</b> — the signed proposal calls for {money(d.variance.deposit_short.expected)}{d.variance.deposit_short.pct ? ` (${d.variance.deposit_short.pct}%)` : ""}; {money(d.variance.deposit_short.collected)} collected so far, <b>{money(d.variance.deposit_short.short_by)} still due</b>.</div>}</div>}
      {d.close_readiness && <div className="card" style={{ marginTop: 12, padding: "12px 14px" }}><div className="rowflex"><b>Close readiness</b>{d.derived_stage && d.derived_stage.stage !== j.stage && <span className="chip">Facts say: {d.derived_stage.stage.replaceAll("_", " ").toLowerCase()}</span>}{d.close_readiness.ready ? <span className="st pass">Ready to close</span> : <span className="st warn">{d.close_readiness.conditions.filter((c: any) => !c.met).length} condition(s) open</span>}</div>{d.close_readiness.conditions.map((c: any) => <div className="check" key={c.key}><span className={`st ${c.met ? "pass" : "fail"}`}>{c.met ? "✓" : "✗"}</span><span style={{ flex: 1 }}>{c.label}</span><span className="muted">{c.detail}</span></div>)}{d.close_readiness.ready && j.stage !== "CLOSED" && <button className="btn small" style={{ marginTop: 8 }} onClick={() => stageTo("CLOSED")}>Close this project</button>}</div>}
      <h4>Paperwork checklist</h4>
      {d.documents.map((doc: any) => <div className="check" key={doc.id}><span className={`st ${doc.status === "received" ? "pass" : "fail"}`}>{doc.status === "received" ? "✓" : "✗"}</span><span style={{ flex: 1 }}>{doc.name}{doc.required ? " (required)" : ""}</span>{doc.status !== "received" && <><button className="btn ghost small" onClick={async () => { const r = await api(`/api/documents/${doc.id}/chase`, { method: "POST", body: {} }).catch((e: any) => ({ error: e.message })); setMsg(r.error ? "Chase failed: " + r.error : `Chase email queued — status: ${r.status}`); }}>Chase it</button><button className="btn ghost small" onClick={async () => { await api(`/api/documents/${doc.id}`, { method: "PATCH", body: { status: "received" } }); load(); }}>Mark received</button></>}</div>)}
      {d.documents.length === 0 && <p className="muted">No documents tracked for this job yet.</p>}
      <h4 style={{ marginTop: 16 }}>Team chat <span className="muted" style={{ fontWeight: 400, fontSize: 12 }}>internal — customers never see this · @ tags notify</span></h4>
      <JobChat jobId={id} me={me} users={users} />
      {(d.emails || []).length > 0 && <div className="card" style={{ marginTop: 12 }}><h3 style={{ marginTop: 0 }}>Client emails on this job</h3>{(d.emails || []).map((e: any) => <div key={e.id} style={{ padding: "6px 0", borderBottom: "1px solid #eef2f7" }}><b>{e.subject || "(no subject)"}</b> <span className="muted">· {e.from_name || e.from_email} · {dt(e.created_at)}</span><div className="muted" style={{ fontSize: 12.5 }}>{String(e.body || "").slice(0, 220)}</div></div>)}</div>}
      <JobFiles jobId={id} />
      <ProjectFiles jobId={id} />
      <h4 style={{ marginTop: 16 }}>Invoices</h4>
      <JobBilling jobId={id} job={j} invoices={d.invoices} onDone={load} />
      <JobExpenses jobId={id} onDone={load} />
      {d.deposits && d.deposits.taken > 0 && <p className="muted" style={{ margin: "2px 0 8px" }}>Deposits on this project: <b>{money(d.deposits.taken)}</b> collected · {money(d.deposits.applied)} applied to invoices{d.deposits.available > 0 ? <> · <b>{money(d.deposits.available)}</b> still available as credit</> : ""}</p>}
      {(d.invoices || []).map((inv: any) => <div className="check" key={inv.id}><span style={{ flex: 1 }}><b>{inv.number}</b> · {money(inv.total)} · {inv.status} · balance {money(inv.balance)}{inv.plan_label ? ` · ${inv.plan_label}` : ""}{(inv.tax_amount || 0) > 0 ? ` · incl. ${money(inv.tax_amount)} ${inv.tax_name || "tax"}` : ""}{inv.deposit_credit > 0 ? ` · deposit applied ${money(inv.deposit_credit)}` : ""}{inv.due_at ? ` · due ${new Date(inv.due_at).toLocaleDateString()}` : ""}</span>{inv.balance > 0 && inv.status !== "void" && <><input id={"jpay-" + inv.id} type="number" placeholder="$" style={{ width: 90 }} /><button className="btn ghost small" onClick={async () => { const v = Number((document.getElementById("jpay-" + inv.id) as HTMLInputElement).value); if (!(v > 0)) return; try { await api(`/api/invoices/${inv.id}/payments`, { method: "POST", body: { amount: v } }); toast("Payment recorded ✓"); load(); } catch (e: any) { setMsg(e.message); } }}>Record payment</button></>}
      <div style={{ width: "100%", marginTop: 4 }}><InvoiceActions inv={inv} onDone={load} /></div></div>)}
      {(d.invoices || []).some((x: any) => x.balance > 0 && x.status !== "void") && <div className="card" style={{ padding: "10px 14px", marginTop: 8 }}><b>Record a payment on this project</b><p className="muted" style={{ margin: "4px 0 8px", fontSize: 12.5 }}>For checks and money orders: enter the instrument once — it applies to the oldest open invoice first, splitting across invoices when it covers more than one.</p><div className="rowflex"><input id="pp-amt" type="number" placeholder="Amount $" style={{ width: 120 }} /><select id="pp-method" style={{ width: 150 }}><option value="check">Check</option><option value="money_order">Money order</option><option value="cash">Cash</option><option value="ach">ACH / transfer</option><option value="card">Card</option><option value="other">Other</option></select><input id="pp-ref" placeholder="Check / MO number" style={{ width: 170 }} /><button className="btn small" onClick={async () => { const amt = Number((document.getElementById("pp-amt") as HTMLInputElement).value); if (!(amt > 0)) return; const method = (document.getElementById("pp-method") as HTMLSelectElement).value; const reference = (document.getElementById("pp-ref") as HTMLInputElement).value; try { const r: any = await api(`/api/jobs/${id}/payments`, { method: "POST", body: { amount: amt, method, reference } }); toast(`Payment recorded — applied to ${r.applied.map((a: any) => a.number).join(", ") || "no open invoice"}${r.unallocated > 0 ? ` · ${money(r.unallocated)} unallocated` : ""}`); load(); } catch (e: any) { setMsg(e.message); } }}>Record payment</button></div></div>}
      {!(d.invoices || []).some((x: any) => ["sent", "partially_paid"].includes(x.status)) && j.stage !== "CANCELLED" && <button className="btn ghost small" onClick={async () => { try { await api(`/api/jobs/${j.id}/invoice`, { method: "POST", body: {} }); toast("Invoice created ✓"); load(); } catch (e: any) { setMsg(e.message); } }}>Create invoice ({money(j.value)})</button>}
      <p className="muted" style={{ margin: "12px 0 2px" }}>Project <b>{j.project_no || "—"}</b> · revision <b>-{String(j.project_iter ?? 0).padStart(2, "0")}</b> — the original contract is -00; every approved change order advances the revision.</p>
      <h4>Change orders</h4>
      {d.change_orders.map((c: any) => <p key={c.id} style={{ margin: "5px 0" }}><b>{money(c.delta_total)}</b> — {c.delta_scope} · <span className="tinyBadge">{c.status}</span>{c.status === "approved" && c.project_iter != null ? <span className="tinyBadge">rev -{String(c.project_iter).padStart(2, "0")}</span> : ""} {c.status === "draft" && <button className="btn ghost small" onClick={async () => { await api(`/api/change-orders/${c.id}/status`, { method: "POST", body: { status: "approved" } }); setMsg("Change order approved — added to the job value ✓"); load(); }}>Approve (adds to job value)</button>}</p>)}
      <div className="rowflex"><input placeholder="Scope change — e.g. extra boring location" value={co.delta_scope} onChange={e => setCo({ ...co, delta_scope: e.target.value })} style={{ flex: 1 }} /><input type="number" placeholder="$ delta" style={{ width: 110 }} value={co.delta_total} onChange={e => setCo({ ...co, delta_total: e.target.value })} /><button className="btn ghost small" disabled={!co.delta_scope} onClick={async () => { await api(`/api/jobs/${id}/change-orders`, { method: "POST", body: { delta_scope: co.delta_scope, delta_total: Number(co.delta_total) || 0 } }); setCo({ delta_scope: "", delta_total: "" }); load(); }}>Add change order</button></div>
      {d.field_reports.length > 0 && <><h4>Recent field reports</h4>{d.field_reports.slice(0, 5).map((f: any) => <p key={f.id} className="muted" style={{ margin: "4px 0" }}>{f.report_date} — {f.manager || "worker"} · {f.status}</p>)}</>}
    </div>}
    {tab === "feed" && <div><FeedPanel type="job" id={id} /><div style={{ marginTop: 16 }}><NotesPanel type="job" id={id} /></div></div>}
    {tab === "crew" && <CrewTime lead={{ id: j.lead_id, sector: j.sector, est_value: j.value, pm_id: j.pm_id }} users={users} reloadLead={load} />}
    {tab === "schedule" && <div>
      <h4 style={{ margin: "2px 0 6px" }}>Site visits</h4>
      {(d.site_visits || []).map((v: any) => <p key={v.id} style={{ margin: "5px 0" }}>{dt(v.scheduled_at)} — <b>{v.assignee_name || "unassigned"}</b> · {v.status}{v.notes ? " · " + v.notes : ""}</p>)}
      {(d.site_visits || []).length === 0 && <p className="muted">No site visits booked — use the Site visit card above.</p>}
      <h4 style={{ margin: "14px 0 6px" }}>Crew schedule <span className="muted" style={{ fontWeight: 400, fontSize: 12 }}>who is on site, which day — site visits booked above appear here too</span></h4>
      {d.schedule.map((s2: any) => <p key={s2.id} style={{ margin: "5px 0" }}>{s2.work_date} — <b>{s2.worker}</b>{s2.note ? " · " + s2.note : ""}</p>)}
      {d.schedule.length === 0 && <p className="muted">Nothing scheduled yet.</p>}
      <div className="rowflex" style={{ marginTop: 8 }}><input list="rosterNames2" placeholder="Worker name (roster — no account needed)" value={sched.worker_name} onChange={e => setSched({ ...sched, worker_name: e.target.value })} style={{ minWidth: 240 }} /><input type="date" value={sched.work_date} onChange={e => setSched({ ...sched, work_date: e.target.value })} /><input placeholder="Note" value={sched.note} onChange={e => setSched({ ...sched, note: e.target.value })} style={{ flex: 1 }} /><button className="btn small" disabled={!sched.worker_name.trim()} onClick={async () => { const r = await api("/api/schedule", { method: "POST", body: { lead_id: j.lead_id, worker_name: sched.worker_name.trim(), work_date: sched.work_date, note: sched.note } }).catch((e: any) => ({ error: e.message })); if (r.error) setMsg("Schedule failed: " + r.error); else { setSched({ ...sched, worker_name: "", note: "" }); load(); } }}>Schedule</button></div>
    </div>}
  </div></div>);
}

function LogTimeModal({ close, done }: any) {
  const [leads, setLeads] = useState<any[]>([]); const [roster, setRoster] = useState<any[]>([]); const [msg, setMsg] = useState("");
  const [f, setF] = useState<any>({ lead_id: "", worker_name: "", entry_date: new Date().toISOString().slice(0, 10), hours: "", note: "" });
  useEffect(() => { api("/api/leads?paged=1&page=1&page_size=100&sort=recent").then(r => setLeads(r.items || [])).catch(() => {}); api("/api/workers").then(setRoster).catch(() => {}); }, []);
  const save = async () => { if (!f.lead_id || !f.worker_name.trim() || !(Number(f.hours) > 0)) return setMsg("Pick the job, type the worker's name, enter hours."); const r = await api("/api/time", { method: "POST", body: { lead_id: f.lead_id, worker_name: f.worker_name.trim(), entry_date: f.entry_date, hours: Number(f.hours), note: f.note } }).catch((e: any) => ({ error: e.message })); if (r.error) return setMsg("Failed: " + r.error); setMsg(`Logged ${r.entry.hours}h for ${r.worker.name} — ${money(r.entry.amount)}${r.rated ? "" : " (no rate class — costed $0)"} ✓`); setF({ ...f, hours: "", note: "" }); done && done(); };
  return (<div className="modalWrap"><div className="modal" style={{ maxWidth: 520 }}>
    <div className="rowflex" style={{ justifyContent: "space-between" }}><h3 style={{ margin: 0 }}>Log time — 10 seconds</h3><button className="btn ghost small" onClick={close}>Close</button></div>
    <p className="muted">Worker = a name. If they're new, they're added to the roster as you type — no account, no seat.</p>
    {msg && <div className={msg.includes("✓") ? "ok" : "err"}>{msg}</div>}
    <label className="f">Job / lead</label>
    <select value={f.lead_id} onChange={e => setF({ ...f, lead_id: e.target.value })}><option value="">Choose the job…</option>{leads.map((l: any) => <option key={l.id} value={l.id}>{l.service_requested} — {l.contact_name} ({l.state.replaceAll("_", " ")})</option>)}</select>
    <label className="f">Worker</label>
    <input list="rosterNamesG" placeholder="Type a name — new names join the roster" value={f.worker_name} onChange={e => setF({ ...f, worker_name: e.target.value })} /><datalist id="rosterNamesG">{roster.filter((w: any) => w.active).map((w: any) => <option key={w.id} value={w.name}>{w.class_name || ""}</option>)}</datalist>
    <div className="rowflex"><span><label className="f">Date</label><input type="date" value={f.entry_date} onChange={e => setF({ ...f, entry_date: e.target.value })} /></span>
      <span><label className="f">Hours</label><input type="number" min="0" step="0.25" value={f.hours} onChange={e => setF({ ...f, hours: e.target.value })} style={{ width: 100 }} /></span>
      <span style={{ flex: 1 }}><label className="f">Note</label><input value={f.note} onChange={e => setF({ ...f, note: e.target.value })} placeholder="Phase, task…" /></span></div>
    <div className="rowflex" style={{ marginTop: 12 }}>{[2, 4, 8].map(h => <button key={h} className="btn ghost small" onClick={() => setF({ ...f, hours: String(h) })}>{h}h</button>)}<button className="btn" onClick={save}>Log time</button></div>
  </div></div>);
}

function WorkersTab() {
  const [workers, setWorkers] = useState<any[]>([]); const [classes, setClasses] = useState<any[]>([]); const [msg, setMsg] = useState("");
  const [nw, setNw] = useState<any>({ name: "", phone: "", labor_class_id: "" }); const [bulk, setBulk] = useState("");
  const load = () => { api("/api/workers").then(setWorkers).catch(() => {}); api("/api/labor-classes").then(setClasses).catch(() => {}); };
  useEffect(load, []);
  return (<div className="card"><h3 style={{ marginTop: 0 }}>Workers — the roster</h3>
    <p className="muted">Everyone who works jobs, by name. Roster workers <b>never need logins and never use seats</b> — seats are only for people who sign in. Team members appear here automatically (linked). Give each worker a labor class so their hours cost correctly.</p>
    {msg && <div className="ok">{msg}</div>}
    <table><thead><tr><th>Name</th><th>Phone</th><th>Labor class</th><th>Type</th><th>Active</th><th></th></tr></thead><tbody>
      {workers.map((w: any) => <tr key={w.id}><td><b>{w.name}</b></td><td>{w.phone || <span className="muted">—</span>}</td>
        <td><select value={w.labor_class_id || ""} onChange={async e => { await api("/api/workers/" + w.id, { method: "PATCH", body: { labor_class_id: e.target.value || null } }); setMsg(`Class set for ${w.name} ✓`); load(); }}><option value="">— No class (hours cost $0) —</option>{classes.map((c: any) => <option key={c.id} value={c.id}>{c.name} ({money(c.private_rate)} priv · {money(c.govt_rate)} govt)</option>)}</select></td>
        <td>{w.linked_user_id ? <span className="tinyBadge">team login</span> : <span className="tinyBadge" style={{ background: "#fef9c3", color: "#854d0e" }}>roster only</span>}</td>
        <td>{w.active ? "✓" : "—"}</td>
        <td><button className="btn ghost small" onClick={async () => { await api("/api/workers/" + w.id, { method: "PATCH", body: { active: !w.active } }); load(); }}>{w.active ? "Deactivate" : "Reactivate"}</button></td></tr>)}
    </tbody></table>
    <div className="rowflex" style={{ marginTop: 12 }}><input placeholder="Worker name — e.g. Mike Torres" value={nw.name} onChange={e => setNw({ ...nw, name: e.target.value })} style={{ flex: 1 }} /><input placeholder="Phone (optional)" value={nw.phone} onChange={e => setNw({ ...nw, phone: e.target.value })} /><select value={nw.labor_class_id} onChange={e => setNw({ ...nw, labor_class_id: e.target.value })}><option value="">Class…</option>{classes.map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}</select><button className="btn" disabled={!nw.name.trim()} onClick={async () => { await api("/api/workers", { method: "POST", body: { name: nw.name.trim(), phone: nw.phone, labor_class_id: nw.labor_class_id || undefined } }); setNw({ name: "", phone: "", labor_class_id: "" }); setMsg("Worker added ✓"); load(); }}>Add worker</button></div>
    <label className="f" style={{ marginTop: 14 }}>Bulk add — paste names, one per line</label>
    <textarea rows={3} value={bulk} onChange={e => setBulk(e.target.value)} placeholder={"Carlos M.\nDerek W.\nSam R."} />
    <button className="btn ghost small" style={{ marginTop: 6 }} disabled={!bulk.trim()} onClick={async () => { const r = await api("/api/workers/bulk", { method: "POST", body: { text: bulk } }); setBulk(""); setMsg(`${r.created_or_found} workers on the roster ✓`); load(); }}>Add all names</button>
  </div>);
}

function InboxRulesTab({ users }: any) {
  const [rules, setRules] = useState<any[]>([]); const [msg, setMsg] = useState("");
  const [nr, setNr] = useState<any>({ name: "", match_field: "sender", match_value: "", action: "assign", action_value: "" });
  const load = () => { api("/api/inbox-rules").then(setRules).catch(() => {}); };
  useEffect(load, []);
  return (<div className="card"><h3 style={{ marginTop: 0 }}>Inbox rules — route the pile before it piles up</h3>
    <p className="muted">When mail matches, the rule applies immediately — including to the backlog already sitting there. Example: sender contains <span className="mono">dec.ny.gov</span> → assign to you, because regulatory mail can't wait.</p>
    {msg && <div className="ok">{msg}</div>}
    {rules.map((r: any) => <div className="check" key={r.id}><span className="st pass">✓</span><span style={{ flex: 1 }}><b>{r.name}</b> — when {r.match_field} contains “{r.match_value}” → {r.action.replaceAll("_", " ")}{r.action === "assign" ? " to " + (users.find((u: any) => u.id === r.action_value)?.name || "—") : r.action === "snooze_days" ? " " + r.action_value + "d" : ""}</span><button className="btn ghost small" onClick={async () => { await api("/api/inbox-rules/" + r.id, { method: "DELETE" }); load(); }}>Delete</button></div>)}
    {rules.length === 0 && <p className="muted">No rules yet.</p>}
    <div className="formgrid" style={{ marginTop: 12 }}>
      <div><label className="f">Rule name</label><input value={nr.name} onChange={e => setNr({ ...nr, name: e.target.value })} placeholder="DEC mail to me" /></div>
      <div><label className="f">Match field</label><select value={nr.match_field} onChange={e => setNr({ ...nr, match_field: e.target.value })}><option value="sender">Sender (name or email)</option><option value="subject">Subject</option><option value="body">Subject or body</option><option value="category">Category</option></select></div>
      <div><label className="f">Contains</label><input value={nr.match_value} onChange={e => setNr({ ...nr, match_value: e.target.value })} placeholder="dec.ny.gov" /></div>
      <div><label className="f">Then</label><select value={nr.action} onChange={e => setNr({ ...nr, action: e.target.value })}><option value="assign">Assign to…</option><option value="mark_done">Mark done (noise)</option><option value="snooze_days">Snooze (days)</option></select></div>
      {nr.action === "assign" && <div><label className="f">Assign to</label><select value={nr.action_value} onChange={e => setNr({ ...nr, action_value: e.target.value })}><option value="">Pick a person…</option>{users.map((u: any) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></div>}
      {nr.action === "snooze_days" && <div><label className="f">Days</label><input type="number" value={nr.action_value} onChange={e => setNr({ ...nr, action_value: e.target.value })} /></div>}
    </div>
    <button className="btn" style={{ marginTop: 10 }} disabled={!nr.match_value || (nr.action === "assign" && !nr.action_value)} onClick={async () => { const r = await api("/api/inbox-rules", { method: "POST", body: nr }); setMsg(`Rule saved — applied to ${r.applied_now} open item(s) right away`); setNr({ name: "", match_field: "sender", match_value: "", action: "assign", action_value: "" }); load(); }}>Save rule</button>
  </div>);
}

function TimeGridCard() {
  const [g, setG] = useState<any>(null); const [week, setWeek] = useState(""); const [edits, setEdits] = useState<Record<string, string>>({}); const [msg, setMsg] = useState("");
  const load = (w?: string) => { api("/api/time/grid" + (w ? "?week=" + w : "")).then(r => { setG(r); setWeek(r.week_of); }).catch(() => {}); };
  useEffect(() => { load(); }, []);
  useEffect(() => { const h = () => load(); window.addEventListener("wp-ops", h); return () => window.removeEventListener("wp-ops", h); });
  if (!g) return null;
  const days = [...Array(7)].map((_, i) => new Date(new Date(g.week_of + "T12:00:00").getTime() + i * 86400000).toISOString().slice(0, 10));
  const cellVal = (workerId: string, leadId: string, date: string) => { const key = `${workerId}|${leadId}|${date}`; if (edits[key] !== undefined) return edits[key]; const es = g.entries.filter((e: any) => e.worker_id === workerId && e.lead_id === leadId && e.entry_date === date); return es.length ? String(es.reduce((a: number, e: any) => a + e.hours, 0)) : ""; };
  const jobIds: string[] = [...new Set(g.entries.map((e: any) => e.lead_id))] as string[];
  const save = async () => { const rows: any[] = []; for (const [key, v] of Object.entries(edits)) { const [worker_id, lead_id, entry_date] = key.split("|"); const hrs = Number(v); const existing = g.entries.filter((e: any) => e.worker_id === worker_id && e.lead_id === lead_id && e.entry_date === entry_date).reduce((a: number, e: any) => a + e.hours, 0); if (hrs > existing) rows.push({ lead_id, worker_id, entry_date, hours: hrs - existing }); } if (!rows.length) return setMsg("No new hours to save (the grid only adds — delete entries from the job to correct)."); const r = await api("/api/time/grid", { method: "POST", body: { rows } }); setMsg(`Saved ${r.saved} entries ✓`); setEdits({}); load(week); };
  return (<div className="card"><h3>Weekly time grid — office entry for the whole crew</h3>
    <p className="muted">Week of <input type="date" value={week} onChange={e => load(e.target.value)} style={{ width: 160 }} /> · Rows = workers with hours this week, per job. Type hours into a cell and save — Friday entry for everyone in one pass.</p>
    {msg && <div className="ok">{msg}</div>}
    {jobIds.length === 0 && <p className="muted">No time logged this week yet — log from a job, the Queue, or the Log time button, and the grid fills in.</p>}
    {jobIds.map(jid => { const job = g.jobs.find((x: any) => x.lead_id === jid); return <div key={jid} style={{ marginBottom: 14 }}><b>{job?.service_requested || "Job"} — {job?.contact_name || ""}</b>
      <table><thead><tr><th>Worker</th>{days.map(d => <th key={d}>{d.slice(5)}</th>)}<th>Total</th></tr></thead><tbody>
        {g.workers.filter((w: any) => g.entries.some((e: any) => e.lead_id === jid && e.worker_id === w.id)).map((w: any) => <tr key={w.id}><td>{w.name}</td>{days.map(d => <td key={d}><input type="number" min="0" step="0.25" style={{ width: 62 }} value={cellVal(w.id, jid, d)} onChange={e => setEdits({ ...edits, [`${w.id}|${jid}|${d}`]: e.target.value })} /></td>)}<td><b>{days.reduce((a, d) => a + (Number(cellVal(w.id, jid, d)) || 0), 0)}</b></td></tr>)}
      </tbody></table></div>; })}
    {jobIds.length > 0 && <button className="btn" onClick={save}>Save grid additions</button>}
  </div>);
}


// ---------- v4 components (slices 37-46, Salesforce parity) ----------
function FeedPanel({ type, id }: any) {
  const [d, setD] = useState<any>(null); const [text, setText] = useState("");
  const load = () => { api(`/api/feed/${type}/${id}`).then(setD).catch(() => {}); };
  useEffect(load, [type, id]);
  if (!d) return <p className="muted">Loading feed…</p>;
  return (<div>
    <div className="rowflex" style={{ justifyContent: "space-between" }}><b>Team feed — talk about this record, on the record</b>
      <button className="btn ghost small" onClick={async () => { const r = await api(`/api/follow/${type}/${id}`, { method: "POST", body: {} }); setD({ ...d, following: r.following }); }}>{d.following ? "Following" : "Follow"}</button></div>
    <p className="muted" style={{ fontSize: 12.5 }}>Followers and anyone you @mention (type @FirstName) get notified. This replaces the hallway conversation — it's on the record forever.</p>
    {(d.posts || []).map((p: any) => <div key={p.id} style={{ borderBottom: "1px solid #eef2f7", padding: "8px 0" }}><b>{p.user_name || "Teammate"}</b> <span className="muted" style={{ fontSize: 12 }}>{dt(p.created_at)}</span><p style={{ margin: "3px 0", whiteSpace: "pre-wrap" }}>{p.body}</p></div>)}
    {(!d.posts || d.posts.length === 0) && <p className="muted">No posts yet.</p>}
    <div className="rowflex" style={{ marginTop: 8 }}><input placeholder="Post an update… @mention to pull someone in" value={text} onChange={e => setText(e.target.value)} style={{ flex: 1 }} onKeyDown={e => { if (e.key === "Enter" && text.trim()) (async () => { const r = await api(`/api/feed/${type}/${id}`, { method: "POST", body: { body: text.trim() } }); setText(""); setD({ ...d, posts: r.posts }); })(); }} />
      <button className="btn small" disabled={!text.trim()} onClick={async () => { const r = await api(`/api/feed/${type}/${id}`, { method: "POST", body: { body: text.trim() } }); setText(""); setD({ ...d, posts: r.posts }); }}>Post</button></div>
  </div>);
}

function NotesPanel({ type, id }: any) {
  const [notes, setNotes] = useState<any[]>([]); const [body, setBody] = useState("");
  const load = () => { api(`/api/notes?entity_type=${type}&entity_id=${id}`).then(setNotes).catch(() => {}); };
  useEffect(load, [type, id]);
  return (<div><b>Notes</b>
    {notes.map((n: any) => <div key={n.id} style={{ borderBottom: "1px solid #eef2f7", padding: "7px 0" }}><b>{n.title || "Note"}</b> <span className="muted" style={{ fontSize: 12 }}>· {n.user_name || ""} · {dt(n.created_at)}</span><p style={{ margin: "3px 0", whiteSpace: "pre-wrap" }}>{n.body}</p></div>)}
    {notes.length === 0 && <p className="muted">No notes yet — gate codes, access quirks, who to ask for. Future-you says thanks.</p>}
    <div className="rowflex"><input placeholder="Add a note…" value={body} onChange={e => setBody(e.target.value)} style={{ flex: 1 }} /><button className="btn ghost small" disabled={!body.trim()} onClick={async () => { await api("/api/notes", { method: "POST", body: { entity_type: type, entity_id: id, body: body.trim() } }); setBody(""); load(); }}>Add note</button></div>
  </div>);
}

function CustomFieldsSection({ objectType, entityId, custom, reload }: any) {
  const [defs, setDefs] = useState<any[]>([]); const [vals, setVals] = useState<any>({}); const [msg, setMsg] = useState("");
  useEffect(() => { api(`/api/custom-fields?object=${objectType}`).then((d: any[]) => { setDefs(d); setVals(Object.fromEntries(d.map((f: any) => [f.key, (custom || {})[f.key] ?? ""]))); }).catch(() => {}); }, [objectType, entityId]);
  if (!defs.length) return null;
  return (<div style={{ marginTop: 14 }}><b>Custom fields</b><div className="formgrid" style={{ marginTop: 8 }}>
    {defs.map((f: any) => <div key={f.id}><label className="f">{f.label}</label>
      {f.field_type === "select" ? <select value={vals[f.key] ?? ""} onChange={e => setVals({ ...vals, [f.key]: e.target.value })}><option value="">—</option>{(JSON.parse(f.options || "[]") as string[]).map(o => <option key={o} value={o}>{o}</option>)}</select>
      : f.field_type === "date" ? <input type="date" value={vals[f.key] ?? ""} onChange={e => setVals({ ...vals, [f.key]: e.target.value })} />
      : f.field_type === "number" ? <input type="number" value={vals[f.key] ?? ""} onChange={e => setVals({ ...vals, [f.key]: e.target.value })} />
      : <input value={vals[f.key] ?? ""} onChange={e => setVals({ ...vals, [f.key]: e.target.value })} />}</div>)}
    </div><button className="btn ghost small" style={{ marginTop: 8 }} onClick={async () => { await api("/api/custom-values", { method: "POST", body: { object_type: objectType, entity_id: entityId, values: vals } }); setMsg("Custom fields saved ✓"); reload && reload(); }}>Save custom fields</button>{msg && <span className="muted" style={{ marginLeft: 8 }}>{msg}</span>}</div>);
}

function Planner({ openLead, tabSignal }: any) {
  const [tab, setTab] = useState("tasks");
  useEffect(() => { if (tabSignal?.view === "planner" && tabSignal.tab) setTab(tabSignal.tab); }, [tabSignal]);
  return (<div><h2 className="pt">Planner</h2><p className="sub">Tasks and calendar together — what needs doing, and when. Click a day in the calendar to see its full agenda.</p>
    <div className="tabs"><button className={tab === "tasks" ? "on" : ""} onClick={() => setTab("tasks")}>Tasks</button><button className={tab === "calendar" ? "on" : ""} onClick={() => setTab("calendar")}>Calendar</button></div>
    {tab === "tasks" ? <TasksApp openLead={openLead} embedded /> : <CalendarView openLead={openLead} embedded />}
  </div>);
}

function CompanyDocsCard() {
  const [docs, setDocs] = useState<any[]>([]); const [wsId, setWsId] = useState(""); const [pending, setPending] = useState<any>(null); const [editId, setEditId] = useState(""); const [editName, setEditName] = useState("");
  const load = () => { api("/api/workspaces").then((w: any) => { setWsId(w.current); return api(`/api/attachments?entity_type=workspace&entity_id=${w.current}`); }).then(setDocs).catch(() => {}); };
  useEffect(() => { load(); }, []);
  const DTYPES = [["w9", "W-9"], ["insurance", "Insurance certificate"], ["license", "License"], ["other", "Other document"]];
  const savePending = async () => { const f: File = pending.file; const buf = await f.arrayBuffer(); const bytes = new Uint8Array(buf); let bin = ""; for (let i = 0; i < bytes.length; i += 8192) bin += String.fromCharCode(...bytes.subarray(i, i + 8192)); await api("/api/attachments", { method: "POST", body: { entity_type: "workspace", entity_id: wsId, name: pending.name || f.name, mime: f.type || "application/octet-stream", doc_type: pending.type, data_base64: btoa(bin) } }); setPending(null); toast("Company document saved ✓"); load(); };
  const patch = async (id: string, body: any) => { await api("/api/attachments/" + id, { method: "PATCH", body }); load(); };
  return (<div className="card" style={{ marginBottom: 14 }}><h3 style={{ marginTop: 0 }}>Company documents — the vault</h3>
    <p className="muted">Your W-9, insurance certificate, licenses and any document customers ask for. <b>Every document gets a clear name and a type</b> — that is how the AI finds the right one when an email asks for it, and how anyone on the team identifies it later. A badly named file ("scan001.pdf") only works once it's classified here.</p>
    {docs.map(d => <div key={d.id} className="rowflex" style={{ padding: "4px 0", borderTop: "1px solid #eef2f7" }}><span style={{ flex: 1 }}>{editId === d.id ? <span className="rowflex"><input value={editName} onChange={e => setEditName(e.target.value)} style={{ width: 260 }} /><button className="btn small" onClick={async () => { await patch(d.id, { name: editName }); setEditId(""); }}>Save name</button></span> : <><b>{d.name}</b> <button className="btn ghost small" title="Rename" onClick={() => { setEditId(d.id); setEditName(d.name); }}>✎</button></>} <span className="muted">· {Math.max(1, Math.round((d.size || 0) / 1024))} KB · {new Date(d.created_at).toLocaleDateString()}</span></span>
      <select value={d.doc_type || "other"} onChange={e => patch(d.id, { doc_type: e.target.value })} style={{ width: 180 }}>{DTYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
      <a className="btn ghost small" href={`/api/attachments/${d.id}/download`}>⬇ Download</a><button className="btn ghost small" onClick={async () => { if (confirm("Remove " + d.name + " from the vault?")) { await api("/api/attachments/" + d.id, { method: "DELETE" }); load(); } }}>Remove</button></div>)}
    {docs.length === 0 && !pending && <p className="muted">Nothing here yet — upload your W-9 first; it's the document customers ask for most.</p>}
    {pending ? <div className="card" style={{ marginTop: 10, padding: "10px 14px", background: "#f6f8f6" }}><b>Name it + classify it</b><div className="rowflex" style={{ marginTop: 8 }}><input value={pending.name} onChange={e => setPending({ ...pending, name: e.target.value })} style={{ flex: 1 }} placeholder="Document name — e.g. Form W-9 (2026)" /><select value={pending.type} onChange={e => setPending({ ...pending, type: e.target.value })} style={{ width: 200 }}>{DTYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select><button className="btn" onClick={savePending}>Save to vault</button><button className="btn ghost" onClick={() => setPending(null)}>Cancel</button></div></div>
    : <label className="btn" style={{ cursor: "pointer", marginTop: 8, display: "inline-block" }}>⬆ Upload a company document<input type="file" style={{ display: "none" }} onChange={e => { const f = e.target.files?.[0]; if (f) setPending({ file: f, name: f.name.replace(/\.[a-z0-9]+$/i, ""), type: /w-?9/i.test(f.name) ? "w9" : /insur|coi/i.test(f.name) ? "insurance" : /licen/i.test(f.name) ? "license" : "other" }); e.target.value = ""; }} /></label>}
  </div>);
}

function Library({ openLead, openJob, openCustomer, tabSignal }: any) {
  const [tab, setTab] = useState("notes");
  useEffect(() => { if (tabSignal?.view === "library" && tabSignal.tab) setTab(tabSignal.tab); }, [tabSignal]);
  return (<div><h2 className="pt">Library</h2><p className="sub">Notes and files from every record, in one place.</p>
    <CompanyDocsCard />
    <div className="tabs"><button className={tab === "notes" ? "on" : ""} onClick={() => setTab("notes")}>Notes</button><button className={tab === "files" ? "on" : ""} onClick={() => setTab("files")}>Files & Documents</button></div>
    {tab === "notes" ? <NotesApp openLead={openLead} openJob={openJob} openCustomer={openCustomer} embedded /> : <FilesApp openLead={openLead} openJob={openJob} embedded />}
  </div>);
}

function Customers({ openCustomer, tabSignal }: any) {
  const [ctab, setCtab] = useState("customers");
  useEffect(() => { if (tabSignal?.view === "customers" && tabSignal.tab) setCtab(tabSignal.tab); }, [tabSignal]);
  const [rows, setRows] = useState<any[]>([]); const [q, setQ] = useState(""); const [form, setForm] = useState<any>({ name: "", phone: "", email: "" });
  const load = () => { api("/api/accounts").then(setRows).catch(() => {}); };
  useEffect(load, []);
  const list = rows.filter(a => !q || (a.name + a.email).toLowerCase().includes(q.toLowerCase()));
  if (ctab === "people") return (<div><h2 className="pt">Customers & People</h2><div className="tabs"><button className="" onClick={() => setCtab("customers")}>Customers</button><button className="on" onClick={() => setCtab("people")}>People</button></div><People embedded /></div>);
  return (<div><h2 className="pt">Customers & People</h2><div className="tabs"><button className="on" onClick={() => setCtab("customers")}>Customers</button><button className="" onClick={() => setCtab("people")}>People</button></div><p className="sub">Every company you've won (or are building a relationship with) — leads convert into customers automatically when they sign. Lifetime value is real job value, not estimates.</p>
    <div className="rowflex" style={{ marginBottom: 10 }}><Typeahead placeholder="Search customers…" value={q} onChange={setQ} style={{ maxWidth: 300 }} items={list.map((x: any) => ({ label: x.name, sub: [x.email, x.phone].filter(Boolean).join(" · ") }))} /><span className="muted">{list.length} customers{list.some(x => x.lifetime_value !== undefined) ? ` · ${money(list.reduce((a, x) => a + (x.lifetime_value || 0), 0))} lifetime value` : ""}</span></div>
    <div className="card" style={{ padding: 6 }}><table><thead><tr><th>Customer</th><th>People</th><th>Leads</th><th>Jobs</th><th>Lifetime value</th><th>Since</th></tr></thead><tbody>
      {list.map(a => <tr key={a.id} className="clickable" onClick={() => openCustomer(a.id)}><td><b>{a.name}</b><br /><span className="muted">{a.email || a.phone || ""}</span></td><td>{a.people_count}</td><td>{a.leads_count}</td><td>{a.jobs_count}</td><td><b>{a.lifetime_value !== undefined ? money(a.lifetime_value) : "—"}</b></td><td>{dOnly(a.created_at)}</td></tr>)}
      {list.length === 0 && <tr><td colSpan={6} className="muted">No customers yet — win a lead and it converts here automatically, or add one below.</td></tr>}
    </tbody></table></div>
    <div className="card"><h3 style={{ marginTop: 0 }}>Add a customer manually</h3><div className="rowflex"><Typeahead kind="customers" placeholder="Company / customer name" value={form.name} onChange={v => setForm({ ...form, name: v })} onPick={it => setForm({ name: it.label, phone: it.phone || form.phone, email: it.email || form.email })} style={{ flex: 1 }} /><input placeholder="Phone" value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} /><input placeholder="Email" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} /><button className="btn" disabled={!form.name.trim()} onClick={async () => { await api("/api/accounts", { method: "POST", body: form }); setForm({ name: "", phone: "", email: "" }); load(); }}>Add customer</button></div></div>
  </div>);
}

function CustomerDetail({ id, close, openLead, openJob }: any) {
  const [d, setD] = useState<any>(null);
  const load = () => { api("/api/accounts/" + id).then(setD).catch(() => {}); };
  useEffect(load, [id]);
  useEffect(() => { const h = (e: KeyboardEvent) => { if (e.key === "Escape") close(); }; window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h); }, []);
  if (!d) return <div className="modalWrap"><div className="modal">Loading customer…</div></div>;
  const a = d.account;
  return (<div className="modalWrap"><div className="modal">
    <div className="rowflex" style={{ justifyContent: "space-between" }}><h3 style={{ margin: 0 }}>{a.name}</h3><span className="rowflex"><button className="btn small" onClick={() => window.open("/api/accounts/" + id + "/dossier", "_blank")}>Client file — print / download</button><button className="btn ghost small" onClick={close}>Close</button></span></div>
    <p className="muted" style={{ margin: "4px 0 0" }}>The client file is the complete, linked record for this customer — every lead, job, site visit, proposal, invoice, payment, document and file — arranged for printing or saving as PDF when you need proof (W-9 requests, old invoices, job disputes).</p>
    <p className="muted" style={{ margin: "6px 0" }}>{a.phone || ""} {a.email ? "· " + a.email : ""} {a.address ? "· " + a.address : ""} · customer since {dOnly(a.created_at)} {d.lifetime_value != null && <> · <b style={{ color: "#14532d" }}>lifetime value {money(d.lifetime_value)}</b></>}</p>
    <div className="formgrid"><div><label className="f">Phone</label><input defaultValue={a.phone || ""} id="ca_phone" /></div><div><label className="f">Email</label><input defaultValue={a.email || ""} id="ca_email" /></div><div><label className="f">Industry / type</label><input defaultValue={a.industry || ""} id="ca_ind" /></div><div><label className="f">Website</label><input defaultValue={a.website || ""} id="ca_web" /></div></div>
    <button className="btn ghost small" style={{ marginTop: 8 }} onClick={async () => { await api("/api/accounts/" + id, { method: "PATCH", body: { phone: (document.getElementById("ca_phone") as HTMLInputElement).value, email: (document.getElementById("ca_email") as HTMLInputElement).value, industry: (document.getElementById("ca_ind") as HTMLInputElement).value, website: (document.getElementById("ca_web") as HTMLInputElement).value } }); load(); }}>Save customer details</button>
    <PortalCard accountId={id} />
    <h4>People at this customer ({d.contacts.length})</h4>
    {d.contacts.map((c: any) => <p key={c.id} style={{ margin: "4px 0" }}><b>{c.name}</b> {c.title ? "· " + c.title : ""} <span className="muted">{c.phone || ""} {c.email || ""}</span></p>)}
    <h4>Jobs ({d.jobs.length})</h4>
    {d.jobs.map((j: any) => <p key={j.id} style={{ margin: "4px 0" }} className="clickable" onClick={() => openJob(j.id)}><b>{j.service_requested}</b> — {money(j.value)} · <span className="tinyBadge">{j.stage.replaceAll("_", " ")}</span></p>)}
    {d.jobs.length === 0 && <p className="muted">No jobs yet.</p>}
    <h4>Lead history ({d.leads.length})</h4>
    {d.leads.map((l: any) => <p key={l.id} style={{ margin: "4px 0" }} className="clickable" onClick={() => openLead(l.id)}><b>{l.service_requested}</b> — {money(l.est_value)} · <Badge s={l.state} /></p>)}
    {(d.timeline || []).length > 0 && <><h4>History — the whole relationship</h4><div style={{ maxHeight: 300, overflowY: "auto" }}>{(d.timeline || []).map((t: any, i: number) => <p key={i} style={{ margin: "4px 0", fontSize: 13 }} className={t.lead_id ? "clickable" : ""} onClick={() => { if (t.job_id && openJob) openJob(t.job_id); else if (t.lead_id) openLead(t.lead_id); }}>{t.icon} {t.text} <span className="muted">· {new Date(t.at).toLocaleDateString()}</span></p>)}</div></>}
    <h4>Proposals ({(d.proposals || []).length}){d.money360 ? <> · {money(d.money360.proposals_value || 0)} proposed (current versions) · {money(d.money360.signed_value || 0)} signed · {money(d.money360.outstanding || 0)} uncollected contract value</> : null}</h4>
    {(d.proposals || []).map((p: any) => <p key={p.id} style={{ margin: "4px 0" }} className="clickable" onClick={() => openLead(p.lead_id)}><b>{p.service_requested}</b> — {money(p.total)} · <span className="tinyBadge">{p.status}</span>{p.sent_at ? " · sent " + dOnly(p.sent_at) : ""}{p.signed_at ? " · signed " + dOnly(p.signed_at) : ""} →</p>)}
    {(d.proposals || []).length === 0 && <p className="muted">No proposals yet.</p>}
    {(d.invoices || []).length > 0 && <><h4>Invoices ({(d.invoices || []).length}){d.money360 ? <> · {money(d.money360.invoiced || 0)} invoiced · {money(d.money360.ar_outstanding || 0)} receivable{d.money360.ar_overdue > 0 ? ` · ${money(d.money360.ar_overdue)} OVERDUE` : ""}</> : null}</h4>{(d.invoices || []).map((i: any) => <div key={i.id} className="rowflex" style={{ margin: "4px 0", fontSize: 13, flexWrap: "wrap" }}><span style={{ flex: 1 }}>{i.number} · {money(i.total)} · {i.status}{i.paid_amount > 0 ? ` · ${money(i.paid_amount)} paid` : ""}{i.due_at ? ` · due ${new Date(i.due_at).toLocaleDateString()}` : ""}</span><InvoiceActions inv={i} onDone={load} /></div>)}</>}
    <h4>Payments{d.money360 ? <> · {money(d.money360.collected || 0)} collected{d.money360.refunded ? " · " + money(d.money360.refunded) + " refunded" : ""} · net {money(d.money360.net_collected || 0)}</> : null}</h4>
    {(d.payments || []).map((p: any) => <p key={p.id} style={{ margin: "4px 0" }} className="clickable" onClick={() => p.lead_id && openLead(p.lead_id)}>{money(p.amount)} · {p.kind} · <span className="tinyBadge">{p.status}</span> · {dOnly(p.created_at)} →</p>)}
    {(d.payments || []).length === 0 && <p className="muted">No payments recorded.</p>}
    <h4>Documents ({(d.documents || []).length})</h4>
    {(d.documents || []).map((doc: any) => <p key={doc.id} style={{ margin: "4px 0" }} className="clickable" onClick={() => { if (doc.job_id && openJob) openJob(doc.job_id); else if (doc.lead_id) openLead(doc.lead_id); }}>{doc.name} · <span className="tinyBadge">{doc.status}</span>{doc.expires_at ? " · expires " + dOnly(doc.expires_at) : ""} →</p>)}
    {(d.documents || []).length === 0 && <p className="muted">No documents on file.</p>}
    <div style={{ marginTop: 14 }}><FeedPanel type="account" id={id} /></div>
    <CustomFieldsSection objectType="account" entityId={id} custom={a.custom} reload={load} />
  </div></div>);
}

function People({ embedded }: any) {
  const [rows, setRows] = useState<any[]>([]); const [accounts, setAccounts] = useState<any[]>([]); const [q, setQ] = useState(""); const [form, setForm] = useState<any>({ name: "", phone: "", email: "", title: "", account_id: "" });
  const load = () => { api("/api/people").then(setRows).catch(() => {}); api("/api/accounts").then(setAccounts).catch(() => {}); };
  useEffect(load, []);
  const list = rows.filter(p => !q || (p.name + p.email + (p.account_name || "")).toLowerCase().includes(q.toLowerCase()));
  return (<div>{!embedded && <><h2 className="pt">People</h2><p className="sub">Every contact across customers and leads — the person behind the company.</p></>}
    <Typeahead placeholder="Search people…" value={q} onChange={setQ} style={{ maxWidth: 300, marginBottom: 10 }} items={rows.map((p: any) => ({ label: p.name, sub: [p.account_name, p.email].filter(Boolean).join(" · ") }))} />
    <div className="card" style={{ padding: 6 }}><table><thead><tr><th>Name</th><th>Title</th><th>Customer</th><th>Phone</th><th>Email</th><th>Leads</th></tr></thead><tbody>
      {list.map(p => <tr key={p.id}><td><b>{p.name}</b>{p.is_customer ? " ⭐" : ""}</td><td>{p.title || "—"}</td><td>{p.account_name || <span className="muted">—</span>}</td><td>{p.phone || "—"}</td><td>{p.email || "—"}</td><td>{p.leads_count}</td></tr>)}
      {list.length === 0 && <tr><td colSpan={6} className="muted">No people match.</td></tr>}
    </tbody></table></div>
    <div className="card"><h3 style={{ marginTop: 0 }}>Add a person</h3><div className="rowflex"><input placeholder="Name" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /><input placeholder="Title (Facilities Director…)" value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} /><input placeholder="Phone" value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} /><input placeholder="Email" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} /><select value={form.account_id} onChange={e => setForm({ ...form, account_id: e.target.value })}><option value="">Customer…</option>{accounts.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</select><button className="btn" disabled={!form.name.trim()} onClick={async () => { await api("/api/people", { method: "POST", body: { ...form, account_id: form.account_id || undefined } }); setForm({ name: "", phone: "", email: "", title: "", account_id: "" }); load(); }}>Add</button></div></div>
  </div>);
}

const SPAM_WORDS = ["free", "guarantee", "guaranteed", "act now", "limited time", "urgent", "winner", "cash", "prize", "risk-free", "no obligation", "buy now", "order now", "click here", "dear friend", "make money", "earn money", "100%", "amazing", "incredible deal", "cheap", "discount", "offer expires", "call now", "apply now", "credit", "loan", "casino", "viagra", "crypto", "bitcoin", "investment opportunity", "work from home", "congratulations"];
function StepEditor({ step, idx, campId, onSaved, onDeleted }: any) {
  const initVariants = (() => { try { return JSON.parse(step.variants || "[]"); } catch { return []; } })();
  const [channel, setChannel] = useState(step.channel || "email");
  const [delay, setDelay] = useState(step.delay_days ?? 2);
  const [base, setBase] = useState({ subject: step.subject || "", body: step.body || "" });
  const [variants, setVariants] = useState<any[]>(initVariants);
  const [vtab, setVtab] = useState(0);
  const [pv, setPv] = useState<any>(null);
  const [saved, setSaved] = useState(false);
  const cur = vtab === 0 ? base : (variants[vtab - 1] || { subject: "", body: "" });
  const setCur = (patch: any) => { if (vtab === 0) setBase({ ...base, ...patch }); else { const v = [...variants]; v[vtab - 1] = { ...(v[vtab - 1] || { subject: "", body: "" }), ...patch }; setVariants(v); } setSaved(false); };
  const VARS = ["first_name", "name", "company", "service", "business", "city"];
  return (<div className="card" style={{ marginBottom: 10, borderLeft: "4px solid var(--pine)" }}>
    <div className="rowflex" style={{ justifyContent: "space-between" }}><b>Step {idx + 1}</b>
      <span className="rowflex"><select value={channel} onChange={e => { setChannel(e.target.value); setSaved(false); }} style={{ width: 104 }}><option value="email">Email</option><option value="sms">SMS</option></select>
      <label className="muted" style={{ fontSize: 12.5 }}>after <input type="number" min={0} style={{ width: 58 }} value={delay} onChange={e => { setDelay(Number(e.target.value)); setSaved(false); }} /> business days</label>
      <button className="btn ghost small" onClick={async () => { await api("/api/campaign-steps/" + step.id, { method: "DELETE" }); onDeleted(); }}>Delete step</button></span></div>
    <div className="rowflex" style={{ marginTop: 8 }}>{["A", "B", "C", "D", "E", "F"].slice(0, variants.length + 1).map((L, vi) => <button key={vi} className={`chip ${vtab === vi ? "on" : ""}`} onClick={() => setVtab(vi)}>Variant {L}</button>)}
      {variants.length < 5 && <button className="chip" onClick={() => { setVariants([...variants, { subject: "", body: "" }]); setVtab(variants.length + 1); setSaved(false); }}>+ A/B variant</button>}
      {vtab > 0 && <button className="chip" onClick={() => { const v = variants.filter((_: any, i: number) => i !== vtab - 1); setVariants(v); setVtab(0); setSaved(false); }}>Remove variant {["A", "B", "C", "D", "E", "F"][vtab]}</button>}</div>
    {channel === "email" && <input placeholder="Subject — e.g. Quick question, {{first_name}}" value={cur.subject} onChange={e => setCur({ subject: e.target.value })} style={{ width: "100%", marginTop: 8 }} />}
    <textarea rows={5} placeholder={"Body — write like a person. Use {{first_name}}, {{company | your home}} for fallbacks, {{RANDOM | Hi | Hello | Hey}} for spintax."} value={cur.body} onChange={e => setCur({ body: e.target.value })} style={{ width: "100%", marginTop: 8 }} />
    <div className="rowflex" style={{ marginTop: 6 }}><span className="muted" style={{ fontSize: 12 }}>Insert:</span>{VARS.map(v => <button key={v} className="chip" onClick={() => setCur({ body: (cur.body || "") + `{{${v}}}` })}>{`{{${v}}}`}</button>)}
      <button className="chip" onClick={() => setCur({ body: (cur.body || "") + "{{RANDOM | Hi | Hello | Hey}} " })}>spintax</button></div>
    <div className="rowflex" style={{ marginTop: 8 }}>
      <button className="btn small" onClick={async () => { await api("/api/campaign-steps/" + step.id, { method: "PATCH", body: { channel, delay_days: delay, subject: base.subject, body: base.body, variants } }); setSaved(true); onSaved(); }}>{saved ? "Saved ✓" : "Save step"}</button>
      <button className="btn ghost small" onClick={async () => { const r = await api(`/api/campaigns/${campId}/preview`, { method: "POST", body: { step_idx: idx, variant: vtab } }).catch(() => null); setPv(r); }}>Preview</button>
      {(() => { const text = ((cur.subject || "") + " " + (cur.body || "")).toLowerCase(); const hits = SPAM_WORDS.filter(w => text.includes(w)); return hits.length ? <span className="tinyBadge" style={{ background: "#fef3c7", color: "#92400e" }} title="Common spam-trigger words — they don't block sending, but consider softening them">spam-check: {hits.join(", ")}</span> : null; })()}
      <span className="muted" style={{ fontSize: 12 }}>Each lead is assigned one variant per step and keeps it — replies are measured per variant.</span></div>
    {pv && <div style={{ background: "#f4f8f5", border: "1px solid #dcebe2", borderRadius: 10, padding: "10px 12px", marginTop: 8 }}><div className="muted" style={{ fontSize: 12 }}>{pv.sample ? "Rendered with sample data" : "Rendered with a real audience member"} · Variant {["A", "B", "C", "D", "E", "F"][pv.variant]}{pv.unresolved?.length ? ` · unresolved: ${pv.unresolved.join(", ")}` : ""}</div>{pv.subject ? <div><b>{pv.subject}</b></div> : null}<div style={{ whiteSpace: "pre-wrap" }}>{pv.body}</div></div>}
  </div>);
}

function OutreachBuilder({ detail, reloadDetail, openLead }: any) {
  const camp = detail.campaign;
  const [enr, setEnr] = useState<any[]>([]);
  const [msg, setMsg] = useState("");
  const [st, setSt] = useState<any>({ daily_cap: camp.daily_cap ?? 50, ramp_start: camp.ramp_start ?? "", ramp_step: camp.ramp_step ?? 10, window_start: camp.window_start ?? 9, window_end: camp.window_end ?? 17, stop_on_reply: camp.stop_on_reply !== 0, send_days: String(camp.send_days || "1,2,3,4,5") });
  const [idents, setIdents] = useState<any[]>([]);
  useEffect(() => { api("/api/sender-identities").then(setIdents).catch(() => {}); }, []);
  const loadEnr = () => { api("/api/campaigns/" + camp.id + "/enrollments").then(setEnr).catch(() => {}); };
  useEffect(() => { loadEnr(); }, [camp.id, detail]);
  const o = detail.outreach || { total_sent: 0, replies: 0, reply_rate: null, enrollments: {}, steps: [] };
  const DAYS: [number, string][] = [[1, "Mon"], [2, "Tue"], [3, "Wed"], [4, "Thu"], [5, "Fri"], [6, "Sat"], [0, "Sun"]];
  const daySet = new Set(st.send_days.split(",").map((s: string) => Number(s)));
  const launched = !!camp.launched_at;
  const act = async (path: string) => { const r: any = await api(`/api/campaigns/${camp.id}/${path}`, { method: "POST", body: {} }).catch((e: any) => ({ error: e })); if (r?.error) setMsg("" + (r.error.message || JSON.stringify(r.error))); else { setMsg(path === "launch" ? `Launched — ${r.enrolled} lead(s) enrolled, first sends inside the sending window.` : "Done ✓"); reloadDetail(); loadEnr(); } };
  return (<div style={{ marginTop: 12, borderTop: "2px dashed #dcebe2", paddingTop: 12 }}>
    <div className="rowflex" style={{ justifyContent: "space-between" }}><h3 style={{ margin: 0 }}>Outreach sequence</h3>
      <span className="rowflex">{!launched && <button className="btn" onClick={() => act("launch")}>Launch campaign</button>}
        {launched && camp.status === "active" && <button className="btn ghost" onClick={() => act("pause")}>Pause</button>}
        {launched && camp.status === "paused" && <button className="btn" onClick={() => act("resume")}>▶ Resume</button>}</span></div>
    {msg && <p style={{ fontSize: 13 }}>{msg}</p>}
    <p className="muted" style={{ fontSize: 12.5, marginTop: 4 }}>Launching is the approval: the steps below send automatically to the audience, inside the window and caps you set. Every send honors consent, suppressions and quiet hours, and a reply stops that lead's sequence.</p>
    <div className="finGrid" style={{ margin: "10px 0" }}>
      <div className="finCard"><div className="finLab">Sent</div><div className="finVal">{o.total_sent}</div><div className="finDef">across all steps</div></div>
      <div className="finCard"><div className="finLab">Replies</div><div className="finVal">{o.replies}</div><div className="finDef">{o.reply_rate !== null && o.reply_rate !== undefined ? o.reply_rate + "% of sends" : "no sends yet"}</div></div>
      <div className="finCard"><div className="finLab">Opens</div><div className="finVal">{o.opens || 0}</div><div className="finDef">{o.open_rate ? o.open_rate + "% of sends" : "tracked on real sends"}</div></div>
      <div className="finCard"><div className="finLab">Clicks</div><div className="finVal">{o.clicks || 0}</div><div className="finDef">{o.click_rate ? o.click_rate + "% of sends" : "links in campaign email"}</div></div>
      <div className="finCard"><div className="finLab">Enrolled</div><div className="finVal">{Object.values(o.enrollments || {}).reduce((a: any, b: any) => a + b, 0)}</div><div className="finDef">{Object.entries(o.enrollments || {}).map(([k, v]: any) => `${k} ${v}`).join(" · ") || "none yet"}</div></div>
      <div className="finCard"><div className="finLab">Daily cap</div><div className="finVal">{camp.daily_cap ?? 50}</div><div className="finDef">{camp.ramp_start ? `ramping from ${camp.ramp_start} (+${camp.ramp_step}/day)` : "no ramp"}</div></div>
    </div>
    {(o.steps || []).some((s: any) => s.sent > 0) && <div className="card" style={{ marginBottom: 10 }}><b>Step performance</b>{o.steps.map((s: any) => <div key={s.step_idx} className="muted" style={{ fontSize: 13, padding: "3px 0" }}>Step {s.step_idx + 1} ({s.channel}) — {s.sent} sent · {s.variants.map((v: any) => `${["A", "B", "C", "D", "E", "F"][v.variant]}: ${v.sent} sent${v.replies ? ` · ${v.replies} replies (${v.reply_rate}%)` : ""}${v.winner ? " auto-preferred" : ""}`).join(" · ")}</div>)}</div>}
    <div className="card" style={{ marginBottom: 10 }}><b>Sending settings</b>
      <div className="rowflex" style={{ marginTop: 8 }}><label className="muted" style={{ fontSize: 12.5 }}>Daily cap <input type="number" min={1} style={{ width: 70 }} value={st.daily_cap} onChange={e => setSt({ ...st, daily_cap: e.target.value })} /></label>
        <label className="muted" style={{ fontSize: 12.5 }}>Slow ramp from <input type="number" placeholder="off" style={{ width: 70 }} value={st.ramp_start} onChange={e => setSt({ ...st, ramp_start: e.target.value })} /></label>
        <label className="muted" style={{ fontSize: 12.5 }}>+ per day <input type="number" style={{ width: 60 }} value={st.ramp_step} onChange={e => setSt({ ...st, ramp_step: e.target.value })} /></label>
        <label className="muted" style={{ fontSize: 12.5 }}>Window <input type="number" min={0} max={23} style={{ width: 56 }} value={st.window_start} onChange={e => setSt({ ...st, window_start: e.target.value })} /> – <input type="number" min={1} max={24} style={{ width: 56 }} value={st.window_end} onChange={e => setSt({ ...st, window_end: e.target.value })} /></label>
        <label className="muted" style={{ fontSize: 12.5 }}><input type="checkbox" style={{ width: "auto" }} checked={st.stop_on_reply} onChange={e => setSt({ ...st, stop_on_reply: e.target.checked })} /> Stop on reply</label></div>
      <div className="rowflex" style={{ marginTop: 8 }}><span className="muted" style={{ fontSize: 12.5 }}>Send days:</span>{DAYS.map(([d, L]) => <button key={d} className={`chip ${daySet.has(d) ? "on" : ""}`} onClick={() => { const s = new Set(daySet); if (s.has(d)) s.delete(d); else s.add(d); setSt({ ...st, send_days: [...s].join(",") }); }}>{L}</button>)}
        <button className="btn small" onClick={async () => { await api("/api/campaigns/" + camp.id, { method: "PATCH", body: { daily_cap: Number(st.daily_cap) || 50, ramp_start: st.ramp_start === "" ? null : Number(st.ramp_start), ramp_step: Number(st.ramp_step) || 10, window_start: Number(st.window_start), window_end: Number(st.window_end), stop_on_reply: st.stop_on_reply ? 1 : 0, send_days: st.send_days, sender_mode: st.sender_mode || camp.sender_mode || "default", sender_id: st.sender_id ?? camp.sender_id ?? null, auto_trigger: st.auto_trigger ?? camp.auto_trigger ?? "none" } }); setMsg("Settings saved ✓"); reloadDetail(); }}>Save settings</button></div>
      <div className="rowflex" style={{ marginTop: 8 }}><span className="muted" style={{ fontSize: 12.5 }}>Send from:</span><select style={{ width: 210 }} value={st.sender_mode || camp.sender_mode || "default"} onChange={e => setSt({ ...st, sender_mode: e.target.value })}><option value="default">Workspace default sender</option><option value="rotate">Rotate across all senders</option><option value="specific">One specific sender</option></select>
        {(st.sender_mode || camp.sender_mode) === "specific" && <select style={{ flex: 1 }} value={st.sender_id || camp.sender_id || ""} onChange={e => setSt({ ...st, sender_id: e.target.value })}><option value="">Pick a sender…</option>{idents.filter((i: any) => i.active).map((i: any) => <option key={i.id} value={i.id}>{i.name} — {i.email} ({i.sent_today}/{i.effective_limit} today)</option>)}</select>}
        <span className="muted" style={{ fontSize: 12 }}>{idents.length > 1 ? `${idents.filter((i: any) => i.active).length} active senders — rotation spreads volume so no single address burns out.` : "Add more senders under Settings → Integrations → Deliverability to rotate volume."}</span></div>
      <div className="rowflex" style={{ marginTop: 8 }}><span className="muted" style={{ fontSize: 12.5 }}>Auto-enroll:</span><select style={{ width: 260 }} value={st.auto_trigger ?? camp.auto_trigger ?? "none"} onChange={e => setSt({ ...st, auto_trigger: e.target.value })}><option value="none">Never — I add people manually</option><option value="job_completed">⭐ When a job completes (review asks)</option><option value="invoice_paid">When an invoice is paid (referral asks)</option></select><span className="muted" style={{ fontSize: 12 }}>Customers enroll themselves by finishing work with you — the retention loop runs on its own once this campaign is launched.</span></div>
    </div>
    {(detail.steps || []).map((s: any, i: number) => <StepEditor key={s.id} step={s} idx={i} campId={camp.id} onSaved={reloadDetail} onDeleted={reloadDetail} />)}
    <button className="btn ghost" onClick={async () => { await api(`/api/campaigns/${camp.id}/steps`, { method: "POST", body: { channel: "email", delay_days: (detail.steps || []).length ? 3 : 0, subject: "", body: "" } }); reloadDetail(); }}>+ Add step</button>
    {enr.length > 0 && <div style={{ marginTop: 14 }}><b>Enrollments</b>{enr.map((e: any) => <div key={e.id} style={{ display: "flex", gap: 8, alignItems: "center", padding: "5px 0", borderBottom: "1px solid #eef2f7" }}><span style={{ flex: 1, minWidth: 0 }} className="clickable" onClick={() => openLead(e.lead_id)}><b>{e.contact_name || e.lead_id}</b> — step {e.step_idx + 1} · {e.sent_count} sent{e.stop_reason ? ` · ${e.stop_reason}` : ""}</span><span className="tinyBadge">{e.status}</span><span className="muted" style={{ fontSize: 12 }}>{e.status === "active" ? "next " + dOnly(e.next_due_at) : ""}</span>
      {e.status === "active" && <button className="btn ghost small" onClick={async () => { await api("/api/campaign-enrollments/" + e.id, { method: "PATCH", body: { status: "paused" } }); loadEnr(); }}>Pause</button>}
      {e.status === "paused" && <button className="btn ghost small" onClick={async () => { await api("/api/campaign-enrollments/" + e.id, { method: "PATCH", body: { status: "active" } }); loadEnr(); }}>Resume</button>}
      {(e.status === "active" || e.status === "paused") && <button className="btn ghost small" onClick={async () => { await api("/api/campaign-enrollments/" + e.id, { method: "PATCH", body: { status: "stopped" } }); loadEnr(); }}>Stop</button>}</div>)}</div>}
  </div>);
}

function Campaigns({ openLead }: any) {
  const [rows, setRows] = useState<any[]>([]); const [openId, setOpenId] = useState(""); const [detail, setDetail] = useState<any>(null); const [leads, setLeads] = useState<any[]>([]); const [pick, setPick] = useState<string[]>([]);
  const [form, setForm] = useState<any>({ name: "", type: "outreach", cost: "", kind: "tracker" });
  const load = () => { api("/api/campaigns").then(setRows).catch(() => {}); };
  useEffect(() => { load(); api("/api/leads?paged=1&page=1&page_size=100&sort=recent").then(r => setLeads(r.items || [])).catch(() => {}); }, []);
  const reloadDetail = async (id?: string) => { const cid = id || openId; if (!cid) return; setDetail(await api("/api/campaigns/" + cid).catch(() => null)); load(); };
  const expand = async (c: any) => { if (openId === c.id) { setOpenId(""); return; } setOpenId(c.id); setDetail(await api("/api/campaigns/" + c.id).catch(() => null)); };
  return (<div><h2 className="pt">Campaigns</h2><p className="sub">Two kinds: <b>trackers</b> measure where leads came from and what they returned; <b>outreach sequences</b> actually send — multi-step email/SMS with A/B variants, spintax, sending windows and daily caps, stopping the moment a lead replies.</p>
    {rows.map(c => <div className="card" key={c.id} style={{ marginBottom: 10 }}><div className="rowflex" style={{ justifyContent: "space-between" }}><div><b style={{ fontSize: 16 }}>{c.name}</b> <span className="tinyBadge">{c.kind === "outreach" ? "outreach" : c.type}</span> <span className="tinyBadge">{c.status}</span>{c.kind === "outreach" && c.launched_at ? <span className="tinyBadge">launched</span> : null}<br /><span className="muted">{c.stats.members} members · {c.stats.leads} leads · {c.stats.won} won · pipeline {money(c.stats.pipeline)} · revenue {money(c.stats.revenue)} · cost {money(c.cost)}{c.stats.roi_pct !== null ? ` · ROI ${c.stats.roi_pct}%` : ""}</span></div>
      <button className="btn ghost small" onClick={() => expand(c)}>{openId === c.id ? "Hide" : (c.kind === "outreach" ? "Open builder" : "Members")}</button></div>
      {openId === c.id && detail && <div style={{ marginTop: 10 }}>
        {detail.members.map((m: any) => <div key={m.id} style={{ display: "flex", alignItems: "center", gap: 8, padding: "5px 0", borderBottom: "1px solid #eef2f7" }}><span style={{ flex: 1, minWidth: 0 }} className="clickable" onClick={() => openLead(m.lead_id)}><b>{m.contact_name}</b> — {m.service_requested} · {money(m.est_value)} · <Badge s={m.state} /></span>
          <select style={{ width: 148 }} value={m.status} onChange={async e => { await api("/api/campaign-members/" + m.id, { method: "PATCH", body: { status: e.target.value } }); setDetail(await api("/api/campaigns/" + c.id)); }}><option value="member">member</option><option value="responded">responded</option><option value="engaged">engaged</option><option value="converted">converted</option></select>
          <button className="btn ghost small" onClick={async () => { await api("/api/campaign-members/" + m.id, { method: "DELETE" }); setDetail(await api("/api/campaigns/" + c.id)); load(); }}>Remove</button></div>)}
        <div className="rowflex" style={{ marginTop: 10 }}><select multiple size={4} style={{ flex: 1 }} value={pick} onChange={e => setPick([...e.target.selectedOptions].map(o => o.value))}>{leads.filter(l => !detail.members.some((m: any) => m.lead_id === l.id)).map((l: any) => <option key={l.id} value={l.id}>{l.contact_name} — {l.service_requested} ({l.state})</option>)}</select>
          <button className="btn small" disabled={!pick.length} onClick={async () => { await api(`/api/campaigns/${c.id}/members`, { method: "POST", body: { lead_ids: pick } }); setPick([]); setDetail(await api("/api/campaigns/" + c.id)); load(); }}>Add {pick.length || ""} leads</button></div>
        <p className="muted" style={{ fontSize: 12 }}>Tip: leads created through the API with a campaign_id join automatically.{c.kind === "outreach" && c.launched_at ? " This campaign is live — added leads are enrolled immediately." : ""}</p>
        {detail.campaign.kind === "outreach"
          ? <OutreachBuilder detail={detail} reloadDetail={() => reloadDetail(c.id)} openLead={openLead} />
          : <div style={{ marginTop: 10 }}><button className="btn ghost" onClick={async () => { await api("/api/campaigns/" + c.id, { method: "PATCH", body: { kind: "outreach" } }); reloadDetail(c.id); }}>Turn this into an outreach sequence</button></div>}
      </div>}
    </div>)}
    {rows.length === 0 && <div className="card">No campaigns yet — create the first one below (e.g. “Lapsed clients — fall reactivation”, “Google Ads — tank removals”).</div>}
    <div className="card"><h3 style={{ marginTop: 0 }}>Playbooks — the retention campaigns, pre-written</h3><p className="muted" style={{ fontSize: 12.5 }}>One click creates the full sequence as a draft. Review it, add your audience (or let the auto-enroll trigger do it), then launch — launching is the approval.</p><div className="rowflex">
      <button className="btn ghost" onClick={async () => { const r: any = await api("/api/campaigns/playbook", { method: "POST", body: { kind: "review" } }); if (r?.id) { load(); setDetail(r.id); } }}>⭐ Review requests</button>
      <button className="btn ghost" onClick={async () => { const r: any = await api("/api/campaigns/playbook", { method: "POST", body: { kind: "referral" } }); if (r?.id) { load(); setDetail(r.id); } }}>Referral asks</button>
      <button className="btn ghost" onClick={async () => { const r: any = await api("/api/campaigns/playbook", { method: "POST", body: { kind: "reactivation" } }); if (r?.id) { load(); setDetail(r.id); } }}>Reactivation</button>
      <span className="muted" style={{ fontSize: 12 }}>Reviews arm on job completion · referrals on payment · reactivation is yours to aim at past customers.</span></div></div>
    <div className="card"><h3 style={{ marginTop: 0 }}>New campaign</h3><div className="rowflex"><input placeholder="Campaign name" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} style={{ flex: 1 }} /><select value={form.kind} onChange={e => setForm({ ...form, kind: e.target.value })}><option value="tracker">Tracker (measure a source)</option><option value="outreach">Outreach sequence (sends)</option></select><select value={form.type} onChange={e => setForm({ ...form, type: e.target.value })}><option>outreach</option><option>ads</option><option>referral</option><option>event</option><option>email</option><option>reactivation</option></select><input type="number" placeholder="Cost $" value={form.cost} onChange={e => setForm({ ...form, cost: e.target.value })} style={{ width: 120 }} /><button className="btn" disabled={!form.name.trim()} onClick={async () => { const nc: any = await api("/api/campaigns", { method: "POST", body: { name: form.name, type: form.type, cost: Number(form.cost) || 0 } }); if (form.kind === "outreach" && nc?.id) await api("/api/campaigns/" + nc.id, { method: "PATCH", body: { kind: "outreach", status: "draft" } }); setForm({ name: "", type: "outreach", cost: "", kind: "tracker" }); load(); }}>Create campaign</button></div></div>
  </div>);
}
function TasksApp({ openLead, embedded }: any) {
  const [f, setF] = useState("open"); const [rows, setRows] = useState<any[]>([]);
  const load = () => { api(`/api/tasks-all?filter=${f}`).then(setRows).catch(() => {}); };
  useEffect(load, [f]);
  return (<div>{!embedded && <><h2 className="pt">Tasks</h2><p className="sub">Every open promise across every record — not buried inside leads.</p></>}
    <div className="rowflex" style={{ marginBottom: 10 }}>{[["mine", "Mine"], ["open", "All open"], ["overdue", "Overdue"], ["done", "Done"]].map(([k, l]) => <button key={k} className={`chip ${f === k ? "on" : ""}`} onClick={() => setF(k)}>{l}</button>)}</div>
    {rows.map(t => <div key={t.id} className="card" style={{ padding: "9px 14px", marginBottom: 7, display: "flex", gap: 10, alignItems: "center" }}><div style={{ flex: 1 }} className="clickable" onClick={() => t.lead_id && openLead(t.lead_id)}><b>{t.title}</b><br /><span className="muted">{t.contact_name || ""} — {t.service_requested || ""} · {t.assignee_name || "unassigned"} · due {dOnly(t.due_at)}{t.due_at && t.due_at < new Date().toISOString() && t.status === "open" ? " · overdue" : ""}</span></div>
      {t.status === "open" && <><button className="btn ghost small" onClick={async () => { const r = prompt("Snooze until tomorrow — why? (recorded on the task)"); if (r === null) return; await api(`/api/tasks/${t.id}/snooze`, { method: "POST", body: { reason: r } }); load(); }}>Snooze</button><button className="btn ghost small" onClick={async () => { await api(`/api/tasks/${t.id}/complete`, { method: "POST", body: {} }); load(); }}>Done</button></>}
      {t.status === "done" && t.completion_reason ? <span className="tiny muted">reason: {t.completion_reason}</span> : null}</div>)}
    {rows.length === 0 && <div className="card" style={{ textAlign: "center", padding: 26 }}>Nothing here.</div>}
  </div>);
}

const fmtTime = (t: string) => { if (!t) return ""; const [h, m] = t.split(":").map(Number); if (isNaN(h)) return t; const ap = h >= 12 ? "PM" : "AM"; const hh = h % 12 === 0 ? 12 : h % 12; return `${hh}:${String(m || 0).padStart(2, "0")} ${ap}`; };
const localDateStr = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
function CalendarView({ openLead, embedded }: any) {
  const [cur, setCur] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const [evs, setEvs] = useState<any[]>([]);
  const [sel, setSel] = useState(() => localDateStr(new Date()));
  const [kindF, setKindF] = useState("all");
  const [showDone, setShowDone] = useState(true);
  useEffect(() => { const from = localDateStr(new Date(cur.getFullYear(), cur.getMonth(), 1)); const to = localDateStr(new Date(cur.getFullYear(), cur.getMonth() + 1, 0)); api(`/api/calendar?from=${from}&to=${to}&done=1`).then(setEvs).catch(() => {}); }, [cur]);
  const y = cur.getFullYear(), m = cur.getMonth(); const first = new Date(y, m, 1).getDay(); const days = new Date(y, m + 1, 0).getDate();
  const cells: any[] = [...Array(first).fill(null), ...[...Array(days)].map((_, i) => i + 1)];
  const dstr = (d: number) => `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  const KINDS: Record<string, [string, string]> = { task: ["checksq", "Task"], task_done: ["checksq", "Task done"], callback: ["phone", "Callback"], schedule: ["users", "Crew on site"], followup: ["repeat", "Follow-up"], visit: ["pin", "Site visit"], job: ["kanban", "Job starts"], work_order: ["kanban", "Work order"] };
  const visible = evs.filter(e => (showDone || e.kind !== "task_done") && (kindF === "all" || e.kind === kindF || (kindF === "task" && e.kind === "task_done")));
  const byDay = (d: number) => visible.filter(e => e.date === dstr(d));
  const dayList = visible.filter(e => e.date === sel).sort((a, b) => (a.time || "99:99").localeCompare(b.time || "99:99") || (KINDS[a.kind]?.[1] || "").localeCompare(KINDS[b.kind]?.[1] || ""));
  const todayStr = new Date().toISOString().slice(0, 10);
  const counts = (k: string) => evs.filter(e => k === "all" || e.kind === k || (k === "task" && e.kind === "task_done")).length;
  return (<div>{!embedded && <><h2 className="pt">Calendar</h2><p className="sub">Everything dated in the business — tasks, callbacks, crew schedule, follow-ups, site visits. <b>Click a day to see its full agenda</b>; open records from the agenda, never by accident.</p></>}
    <div className="rowflex" style={{ marginBottom: 8 }}><button className="btn ghost small" onClick={() => setCur(new Date(y, m - 1, 1))}>← Prev</button><b style={{ fontSize: 16 }}>{cur.toLocaleDateString(undefined, { month: "long", year: "numeric" })}</b><button className="btn ghost small" onClick={() => setCur(new Date(y, m + 1, 1))}>Next →</button><button className="btn ghost small" onClick={() => { const t = new Date(); setCur(new Date(t.getFullYear(), t.getMonth(), 1)); setSel(todayStr); }}>Today</button><span className="muted">{visible.length} items shown</span>
      <label className="muted" style={{ fontSize: 12.5 }}><input type="checkbox" style={{ width: "auto" }} checked={showDone} onChange={e => setShowDone(e.target.checked)} /> Show completed</label></div>
    <div className="rowflex" style={{ marginBottom: 10 }}>{[["all", "All"], ["task", "Tasks"], ["callback", "Callbacks"], ["schedule", "Crew"], ["followup", "Follow-ups"], ["visit", "Visits"], ["job", "Jobs"], ["work_order", "Work orders"]].map(([k, l]) => <button key={k} className={`chip ${kindF === k ? "on" : ""}`} onClick={() => setKindF(k)}>{l} ({counts(k)})</button>)}</div>
    <div style={{ display: "grid", gridTemplateColumns: "repeat(7,1fr)", gap: 6 }}>{["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map(d => <div key={d} className="muted" style={{ fontSize: 12, textAlign: "center" }}>{d}</div>)}
      {cells.map((d, i) => <div key={i} onClick={() => d && setSel(dstr(d))} style={{ minHeight: 92, background: d ? (sel === dstr(d) ? "#f0fdf4" : "#fff") : "transparent", border: d ? "1px solid #e5e7eb" : "none", borderRadius: 8, padding: 5, cursor: d ? "pointer" : "default", outline: d && sel === dstr(d) ? "2px solid #166534" : d && dstr(d) === todayStr ? "2px solid #94a3b8" : "none" }}>{d && <><b style={{ fontSize: 12 }}>{d}{dstr(d) === todayStr ? " · today" : ""}</b>{byDay(d).slice(0, 3).map(e => <div key={e.id} style={{ fontSize: 11, background: e.kind === "task_done" ? "#f1f5f9" : "#f0fdf4", color: e.kind === "task_done" ? "#64748b" : "inherit", textDecoration: e.kind === "task_done" ? "line-through" : "none", borderRadius: 5, padding: "2px 4px", marginTop: 3, overflow: "hidden", whiteSpace: "nowrap", textOverflow: "ellipsis" }} title={e.title + " — " + e.sub}>{e.time ? fmtTime(e.time) + " " : ""}{e.title}</div>)}{byDay(d).length > 3 && <div className="muted" style={{ fontSize: 11 }}>+{byDay(d).length - 3} more — click the day</div>}</>}</div>)}
    </div>
    <div className="card" style={{ marginTop: 14 }}><h3 style={{ marginTop: 0 }}>Agenda — {new Date(sel + "T12:00:00").toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })} ({dayList.length})</h3>
      {dayList.map(e => <div key={e.id} style={{ display: "flex", gap: 10, alignItems: "center", padding: "8px 0", borderBottom: "1px solid #eef2f7" }}><span className="calIc"><Ico n={KINDS[e.kind]?.[0] || "flag"} s={15} /></span><div style={{ flex: 1, minWidth: 0, cursor: (e.why || e.thread) ? "pointer" : "default" }} onClick={() => { if (e.why || e.thread) openAgendaDetail(e); }}><b style={{ textDecoration: e.kind === "task_done" ? "line-through" : "none" }}>{e.title}</b> <span className="tinyBadge">{KINDS[e.kind]?.[1] || e.kind}</span>{e.time ? <span className="tinyBadge" style={{ background: "#E7F2EB", color: "#0E5C3A", marginLeft: 4 }}>{fmtTime(e.time)}</span> : null}{e.assignee_name ? <span className="muted" style={{ fontSize: 12 }}> · with {e.assignee_name}</span> : null}<br /><span className="muted">{e.sub}</span>{e.why && <span className="agWhyLine">{e.why}</span>}</div>
        <span className="calAct">{e.kind !== "task_done" && <AgendaComplete u={e} onDone={() => { const from = localDateStr(new Date(cur.getFullYear(), cur.getMonth(), 1)); const to = localDateStr(new Date(cur.getFullYear(), cur.getMonth() + 1, 0)); api(`/api/calendar?from=${from}&to=${to}&done=1`).then(setEvs).catch(() => {}); }} />}
        {e.lead_id && <button className="btn small" onClick={() => openLead(e.lead_id)}>Open record →</button>}</span></div>)}
      {dayList.length === 0 && <p className="muted">Nothing scheduled this day{kindF !== "all" ? " for this filter" : ""}. Click any other day to see its agenda.</p>}
    </div></div>);
}
function NotesApp({ openLead, openJob, openCustomer, embedded }: any) {
  const [rows, setRows] = useState<any[]>([]);
  const load = () => { api("/api/notes").then(setRows).catch(() => {}); };
  useEffect(load, []);
  const open = (n: any) => { if (!n.entity_id) return; if (n.entity_type === "lead") openLead(n.entity_id); else if (n.entity_type === "job") openJob(n.entity_id); else if (n.entity_type === "account") openCustomer(n.entity_id); };
  return (<div>{!embedded && <><h2 className="pt">Notes</h2><p className="sub">Every note on every record, in one place.</p></>}
    {rows.map(n => <div key={n.id} className="card" style={{ padding: "10px 14px", marginBottom: 8 }}><div className="rowflex" style={{ justifyContent: "space-between" }}><b>{n.title || "Note"}</b><span className="muted" style={{ fontSize: 12 }}>{n.user_name || ""} · {dt(n.created_at)}</span></div>
      <p style={{ margin: "4px 0", whiteSpace: "pre-wrap" }}>{n.body}</p>
      {n.entity_id && <button className="btn ghost small" onClick={() => open(n)}>Open: {n.entity_label}</button>}
      <button className="btn ghost small" onClick={async () => { await api("/api/notes/" + n.id, { method: "DELETE" }); load(); }}>Delete</button></div>)}
    {rows.length === 0 && <div className="card">No notes yet — add them from any record's Feed tab.</div>}
  </div>);
}

function FilesApp({ openLead, openJob, embedded }: any) {
  const [rows, setRows] = useState<any[]>([]); const [f, setF] = useState("all");
  useEffect(() => { api("/api/files").then(setRows).catch(() => {}); }, []);
  const list = rows.filter(x => f === "all" || x.status === f);
  return (<div>{!embedded && <><h2 className="pt">Files & Documents</h2><p className="sub">Paperwork across every lead and job — what's in, what's missing, in one list.</p></>}
    <div className="rowflex" style={{ marginBottom: 10 }}>{[["all", "All"], ["missing", "Missing"], ["received", "Received"]].map(([k, l]) => <button key={k} className={`chip ${f === k ? "on" : ""}`} onClick={() => setF(k)}>{l} ({k === "all" ? rows.length : rows.filter(x => x.status === k).length})</button>)}</div>
    <div className="card" style={{ padding: 6 }}><table><thead><tr><th>Document</th><th>For</th><th>Kind</th><th>Status</th><th></th></tr></thead><tbody>
      {list.map(x => <tr key={x.id + x.kind}><td><b>{x.name}</b>{x.required ? " (required)" : ""}</td><td>{x.contact_name || ""} — {x.service_requested || ""}</td><td>{x.kind}</td><td><span className={`st ${x.status === "received" ? "pass" : "fail"}`}>{x.status}</span></td><td>{x.job_id ? <button className="btn ghost small" onClick={() => openJob(x.job_id)}>Open job</button> : x.lead_id ? <button className="btn ghost small" onClick={() => openLead(x.lead_id)}>Open lead</button> : null}</td></tr>)}
      {list.length === 0 && <tr><td colSpan={5} className="muted">Nothing here.</td></tr>}
    </tbody></table></div></div>);
}

function MergesHistory({ load }: any) {
  const [merges, setMerges] = useState<any[]>([]); const [msg, setMsg] = useState("");
  const loadM = () => { api("/api/duplicates/merges").then(setMerges).catch(() => {}); };
  useEffect(loadM, []);
  if (!merges.length) return null;
  return (<div className="card"><h3 style={{ marginTop: 0 }}>Recent merges — reversible</h3>
    {merges.map(m => <div key={m.id} className="rowflex" style={{ padding: "5px 0", borderBottom: "1px solid #eef2f7" }}><span>Merged into <b>{m.survivor_name || "survivor"}</b> · {dt(m.created_at)}</span>{m.reversed_at ? <span className="chip">reversed {dt(m.reversed_at)}</span> : <button className="btn ghost small" onClick={async () => { if (!confirm("Reverse this merge? The duplicate lead comes back in its pre-merge state; anything moved after the merge stays with the survivor.")) return; const r = await api(`/api/duplicates/merges/${m.id}/reverse`, { method: "POST", body: {} }); setMsg(r.note); loadM(); load(); }}>Reverse merge</button>}</div>)}
    {msg && <div className="ok" style={{ marginTop: 8 }}>{msg}</div>}</div>);
}

function DuplicatesView({ embedded }: any) {
  const [groups, setGroups] = useState<any[]>([]); const [msg, setMsg] = useState("");
  const load = () => { api("/api/duplicates").then(setGroups).catch(() => {}); };
  useEffect(load, []);
  return (<div>{!embedded && <><h2 className="pt">Duplicates</h2><p className="sub">Same phone or email on more than one lead. Merge keeps the oldest record as the survivor and moves everything — tasks, proposals, documents, time, history — onto it. The duplicate closes as DUPLICATE and disappears from lists (Salesforce-style).</p></>}
    {msg && <div className="ok">{msg}</div>}
    {groups.map(g => <div className="card" key={g.key} style={{ marginBottom: 10 }}><b>{g.count} leads</b> <span className="chip" style={{ background: g.match_type === "exact" ? "#e7f6ec" : "#fdf3e0", color: g.match_type === "exact" ? "#157347" : "#9a6a00", fontWeight: 700 }}>{g.match_type === "exact" ? "Exact identity" : "Candidate"} · {Math.round((g.confidence ?? 0.99) * 100)}% match</span> <span className="tiny muted">{(g.signals || ["shared key"]).join(", ")}</span>
      {g.leads.map((l: any, i: number) => <div key={l.id} className="rowflex" style={{ padding: "6px 0", borderBottom: "1px solid #eef2f7" }}><span style={{ flex: 1 }}><b>{l.contact_name}</b> — {l.service_requested} · {money(l.est_value)} · <Badge s={l.state} /> · since {dOnly(l.created_at)}{i === 0 ? " · ⭐ survivor (oldest)" : ""}<br /><span className="tiny muted">{l.contact_phone || "—"} · {l.contact_email || "—"}{l.location ? ` · ${l.location}` : ""}</span></span>
        {i > 0 && <button className="btn small" onClick={async () => { if (!confirm(`Merge this lead into "${g.leads[0].contact_name} — ${g.leads[0].service_requested}"? Everything moves; this copy closes as a duplicate.`)) return; await api(`/api/leads/${l.id}/merge`, { method: "POST", body: { into_id: g.leads[0].id } }); setMsg("Merged — history consolidated on the survivor"); load(); }}>Merge into survivor</button>}</div>)}
    </div>)}
    <MergesHistory load={load} />
    {groups.length === 0 && <div className="card" style={{ textAlign: "center", padding: 26 }}>No duplicate groups. The database is clean.</div>}
  </div>);
}

function ReportBuilder() {
  const [cfg, setCfg] = useState<any>({ object_type: "leads", group_by: "state", metric: "count" }); const [rows, setRows] = useState<any[]>([]); const [ran, setRan] = useState(false);
  const run = async (c = cfg) => { const r = await api("/api/reports/build", { method: "POST", body: c }); setRows(r.rows || []); setRan(true); };
  useEffect(() => { run(); }, []);
  const max = Math.max(1, ...rows.map(r => cfg.metric === "value" ? r.value : r.count));
  return (<div className="card"><h3 style={{ marginTop: 0 }}>Report builder — group anything, pin it to the Dashboard</h3>
    <div className="rowflex"><select value={cfg.object_type} onChange={e => { const c = { ...cfg, object_type: e.target.value }; setCfg(c); run(c); }}><option value="leads">Leads</option><option value="jobs">Jobs</option></select>
      <select value={cfg.group_by} onChange={e => { const c = { ...cfg, group_by: e.target.value }; setCfg(c); run(c); }}><option value="state">Group: stage</option><option value="source">Group: source</option><option value="owner">Group: owner</option><option value="service">Group: service</option><option value="month">Group: month created</option><option value="job_stage">Group: job stage</option><option value="sector">Group: sector</option></select>
      <select value={cfg.metric} onChange={e => setCfg({ ...cfg, metric: e.target.value })}><option value="count">Metric: count</option><option value="value">Metric: $ value</option></select>
      <button className="btn small" onClick={() => run()}>Run</button>
      <button className="btn ghost small" onClick={async () => { const t = prompt("Name this dashboard widget", `${cfg.object_type} by ${cfg.group_by}`); if (!t) return; await api("/api/dashboard-pins", { method: "POST", body: { title: t, ...cfg } }); alert("Pinned to the Dashboard ✓"); }}>Pin to Dashboard</button></div>
    {ran && rows.map(r => <div key={r.key} style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 7 }}><span style={{ width: 190, fontSize: 13 }}>{r.key.replaceAll("_", " ")}</span><div style={{ flex: 1, background: "#eef2f7", borderRadius: 6, height: 18 }}><div style={{ width: `${Math.max(3, ((cfg.metric === "value" ? r.value : r.count) / max) * 100)}%`, background: "#166534", height: 18, borderRadius: 6 }} /></div><b style={{ width: 130, textAlign: "right", fontSize: 13 }}>{cfg.metric === "value" ? money(r.value) : `${num(r.count)} · ${money(r.value)}`}</b></div>)}
    {ran && rows.length === 0 && <p className="muted">No data for that grouping yet.</p>}
  </div>);
}

function DashboardPins() {
  const [pins, setPins] = useState<any[]>([]); const [data, setData] = useState<Record<string, any[]>>({});
  useEffect(() => { api("/api/dashboard-pins").then(async (ps: any[]) => { setPins(ps); const d: Record<string, any[]> = {}; for (const p of ps) { const r = await api("/api/reports/build", { method: "POST", body: { object_type: p.object_type, group_by: p.group_by, metric: p.metric } }).catch(() => ({ rows: [] })); d[p.id] = r.rows || []; } setData(d); }).catch(() => {}); }, []);
  if (!pins.length) return null;
  return (<div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(280px,1fr))", gap: 12, marginBottom: 14 }}>{pins.map(p => { const rows = (data[p.id] || []).slice(0, 6); const max = Math.max(1, ...rows.map(r => p.metric === "value" ? r.value : r.count)); return <div className="card" key={p.id} style={{ margin: 0 }}><div className="rowflex" style={{ justifyContent: "space-between" }}><b>{p.title}</b><button className="btn ghost small" onClick={async () => { await api("/api/dashboard-pins/" + p.id, { method: "DELETE" }); setPins(pins.filter(x => x.id !== p.id)); }}>✕</button></div>
    {rows.map(r => <div key={r.key} style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 5 }}><span style={{ width: 110, fontSize: 12 }}>{String(r.key).replaceAll("_", " ")}</span><div style={{ flex: 1, background: "#eef2f7", borderRadius: 5, height: 13 }}><div style={{ width: `${Math.max(3, ((p.metric === "value" ? r.value : r.count) / max) * 100)}%`, background: "#166534", height: 13, borderRadius: 5 }} /></div><b style={{ fontSize: 12 }}>{p.metric === "value" ? money(r.value) : num(r.count)}</b></div>)}
    {rows.length === 0 && <p className="muted" style={{ fontSize: 12 }}>No data yet.</p>}</div>; })}</div>);
}

function CustomFieldsTab() {
  const [obj, setObj] = useState("lead"); const [defs, setDefs] = useState<any[]>([]); const [form, setForm] = useState<any>({ label: "", field_type: "text", options: "" }); const [msg, setMsg] = useState("");
  const load = () => { api(`/api/custom-fields?object=${obj}`).then(setDefs).catch(() => {}); };
  useEffect(load, [obj]);
  return (<div className="card"><h3 style={{ marginTop: 0 }}>Custom fields — your fields, on your records</h3>
    <p className="muted">Add the fields your business actually runs on (DEC case numbers, permit IDs, tank sizes…). They appear on the record form immediately and save as real data.</p>
    {msg && <div className="ok">{msg}</div>}
    <div className="rowflex">{[["lead", "Leads"], ["job", "Jobs"], ["account", "Customers"]].map(([k, l]) => <button key={k} className={`chip ${obj === k ? "on" : ""}`} onClick={() => setObj(k)}>{l}</button>)}</div>
    {defs.map(f => <div className="check" key={f.id}><span className="st pass">✓</span><span style={{ flex: 1 }}><b>{f.label}</b> <span className="muted">· {f.field_type} · key {f.key}</span></span><button className="btn ghost small" onClick={async () => { await api("/api/custom-fields/" + f.id, { method: "DELETE" }); load(); }}>Remove</button></div>)}
    {defs.length === 0 && <p className="muted">No custom fields on {obj}s yet.</p>}
    <div className="rowflex" style={{ marginTop: 10 }}><input placeholder="Field label — e.g. DEC Case Number" value={form.label} onChange={e => setForm({ ...form, label: e.target.value })} style={{ flex: 1 }} />
      <select value={form.field_type} onChange={e => setForm({ ...form, field_type: e.target.value })}><option value="text">Text</option><option value="number">Number</option><option value="date">Date</option><option value="select">Picklist</option></select>
      {form.field_type === "select" && <input placeholder="Options, comma separated" value={form.options} onChange={e => setForm({ ...form, options: e.target.value })} style={{ flex: 1 }} />}
      <button className="btn" disabled={!form.label.trim()} onClick={async () => { await api("/api/custom-fields", { method: "POST", body: { object_type: obj, label: form.label, field_type: form.field_type, options: form.options ? form.options.split(",").map((x: string) => x.trim()).filter(Boolean) : [] } }); setForm({ label: "", field_type: "text", options: "" }); setMsg("Field added — it's live on the record form"); load(); }}>Add field</button></div>
  </div>);
}

function AssignmentRulesTab({ users }: any) {
  const [rules, setRules] = useState<any[]>([]); const [msg, setMsg] = useState("");
  const [form, setForm] = useState<any>({ name: "", field: "service", op: "contains", value: "", assign_mode: "user", assign_user_id: "", pool: [] as string[] });
  const load = () => { api("/api/assignment-rules").then(setRules).catch(() => {}); };
  useEffect(load, []);
  return (<div className="card"><h3 style={{ marginTop: 0 }}>Lead assignment rules — route new leads automatically</h3>
    <p className="muted">Rules run top-to-bottom on every new lead (form, import, API). First match wins. Round-robin hands the lead to the pool member with the fewest open leads. With no rule matched, the default owner applies.</p>
    {msg && <div className="ok">{msg}</div>}
    {rules.map(r => <div className="check" key={r.id}><span className={`st ${r.active ? "pass" : "fail"}`}>{r.active ? "✓" : "✗"}</span><span style={{ flex: 1 }}><b>{r.name}</b> — when {r.field} {r.op} “{r.value}” → {r.assign_mode === "round_robin" ? "round-robin pool (" + (JSON.parse(r.pool || "[]") as string[]).length + " people)" : "assign to " + (users.find((u: any) => u.id === r.assign_user_id)?.name || "—")}</span>
      <button className="btn ghost small" onClick={async () => { await api("/api/assignment-rules/" + r.id, { method: "PATCH", body: { active: !r.active } }); load(); }}>{r.active ? "Pause" : "Activate"}</button>
      <button className="btn ghost small" onClick={async () => { await api("/api/assignment-rules/" + r.id, { method: "DELETE" }); load(); }}>Delete</button></div>)}
    {rules.length === 0 && <p className="muted">No rules yet.</p>}
    <div className="formgrid" style={{ marginTop: 12 }}>
      <div><label className="f">Rule name</label><input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="Tank work to the tank team" /></div>
      <div><label className="f">When field</label><select value={form.field} onChange={e => setForm({ ...form, field: e.target.value })}><option value="service">Service requested</option><option value="source">Source</option><option value="urgency">Urgency</option><option value="value">Est. value ($)</option></select></div>
      <div><label className="f">Condition</label><select value={form.op} onChange={e => setForm({ ...form, op: e.target.value })}>{form.field === "value" ? <><option value="gte">is at least</option><option value="lte">is at most</option><option value="equals">equals</option></> : <><option value="contains">contains</option><option value="equals">equals</option></>}</select></div>
      <div><label className="f">Value</label><input value={form.value} onChange={e => setForm({ ...form, value: e.target.value })} placeholder={form.field === "service" ? "tank" : form.field === "value" ? "25000" : ""} /></div>
      <div><label className="f">Assign</label><select value={form.assign_mode} onChange={e => setForm({ ...form, assign_mode: e.target.value })}><option value="user">To one person</option><option value="round_robin">Round-robin pool</option></select></div>
      {form.assign_mode === "user" ? <div><label className="f">Person</label><select value={form.assign_user_id} onChange={e => setForm({ ...form, assign_user_id: e.target.value })}><option value="">Pick…</option>{users.map((u: any) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></div>
      : <div><label className="f">Pool (click to toggle)</label><div className="rowflex">{users.map((u: any) => <button key={u.id} className={`chip ${form.pool.includes(u.id) ? "on" : ""}`} onClick={() => setForm({ ...form, pool: form.pool.includes(u.id) ? form.pool.filter((x: string) => x !== u.id) : [...form.pool, u.id] })}>{u.name}</button>)}</div></div>}
    </div>
    <button className="btn" style={{ marginTop: 10 }} disabled={!form.value || (form.assign_mode === "user" ? !form.assign_user_id : !form.pool.length)} onClick={async () => { await api("/api/assignment-rules", { method: "POST", body: { ...form, name: form.name || "Rule" } }); setForm({ name: "", field: "service", op: "contains", value: "", assign_mode: "user", assign_user_id: "", pool: [] }); setMsg("Rule live — it applies to the next lead created"); load(); }}>Add rule</button>
  </div>);
}


// ---- Toasts: one feedback pattern everywhere (UX acceptance: Feedback) ----
function toast(msg: string) { window.dispatchEvent(new CustomEvent("wp-toast", { detail: msg })); }
function ToastHost() {
  const [items, setItems] = useState<any[]>([]);
  useEffect(() => { const h = (e: any) => { const id = Math.random().toString(36).slice(2); setItems(x => [...x, { id, msg: e.detail }]); setTimeout(() => setItems(x => x.filter(t => t.id !== id)), 4200); }; window.addEventListener("wp-toast", h); return () => window.removeEventListener("wp-toast", h); }, []);
  return <div className="toastHost">{items.map(t => <div key={t.id} className="toast">{t.msg}</div>)}</div>;
}

function OnlinePill() {
  const [on, setOn] = useState(typeof navigator !== "undefined" ? navigator.onLine : true); const [queued, setQueued] = useState(0);
  useEffect(() => { const read = () => { setOn(navigator.onLine); try { setQueued((JSON.parse(localStorage.getItem("wp_offline_posts") || "[]") as any[]).length); } catch { setQueued(0); } }; read(); const iv = setInterval(read, 4000); window.addEventListener("online", read); window.addEventListener("offline", read); return () => { clearInterval(iv); window.removeEventListener("online", read); window.removeEventListener("offline", read); }; }, []);
  return <span className="tinyBadge" title={on ? "Connected — changes save to the server" : "You're offline — work keeps queuing on this device and sends when you're back"} style={{ background: on ? "#dcfce7" : "#fee2e2", fontSize: 12, padding: "5px 9px" }}>{on ? "Online" : "Offline"}{queued > 0 ? ` · ${queued} queued` : ""}</span>;
}

// v72: agent results are navigable — every record a step touched becomes a
// chip that opens it (lead / job / inbox item), and drafts expand in place.
export function refChips(s: any): { kind: string; id: string; label: string }[] {
  const out: { kind: string; id: string; label: string }[] = []; const seen = new Set<string>();
  const push = (kind: string, id: any, label: string) => { if (!id || typeof id !== "string") return; const k = kind + ":" + id; if (seen.has(k)) return; seen.add(k); out.push({ kind, id, label }); };
  const r = s?.refs || {}; const a = s?.args || {};
  // refs are tool-shaped: a key that is a list in one tool can be a NUMBER in
  // another (list_tasks' overdue = count; get_ar_snapshot's overdue = list).
  // An unguarded .forEach on the number white-screened the app (v73.1).
  const arr = (v: any): any[] => Array.isArray(v) ? v : [];
  push("lead", r.lead_id || a.lead_id, "Open lead");
  arr(r.lead_ids).forEach((id: string) => push("lead", id, "Lead"));
  arr(r.items).forEach((it: any) => { push("inbox", it.id, "" + String(it.subject || "Inbox item").slice(0, 26)); if (it.lead_id) push("lead", it.lead_id, "Lead"); if (it.job_id) push("job", it.job_id, "Job"); });
  arr(r.jobs).forEach((j: any) => push("job", j.id, "Job"));
  push("job", r.job_id, "Open job"); arr(r.job_ids).forEach((id: string) => push("job", id, "Job"));
  arr(r.invoices).forEach((iv: any) => { if (iv.lead_id) push("lead", iv.lead_id, "" + (iv.number || "Invoice")); });
  arr(r.overdue).forEach((o: any) => { if (o && typeof o === "object") push("lead", r.lead_id || a.lead_id, "" + (o.number || "Invoice")); });
  if (r.proposal) push("lead", r.lead_id || a.lead_id, "Proposal " + (r.proposal.quote_no || (r.proposal.number ? "PROP-" + r.proposal.number : "")));
  push("inbox", r.item_id || a.item_id, "Open inbox item");
  return out.slice(0, 6);
}
export function goRef(c: { kind: string; id: string }) { const w = window as any; if (c.kind === "lead") w.wpOpenLead?.(c.id); else if (c.kind === "job") w.wpOpenJob?.(c.id); else if (c.kind === "inbox") w.wpOpenInboxItem?.(c.id); }
function RefChips({ s }: any) { const [showDraft, setShowDraft] = useState(false); const chips = refChips(s); const draft = s?.refs?.draft_body || s?.refs?.draft; if (!chips.length && !draft) return null;
  return (<div className="rowflex" style={{ marginTop: 4, gap: 6, flexWrap: "wrap" }}>{chips.map(c => <button key={c.kind + c.id} className="btn ghost small" style={{ fontSize: 11.5, padding: "2px 8px" }} onClick={() => goRef(c)}>{c.label} →</button>)}{draft && <button className="btn ghost small" style={{ fontSize: 11.5, padding: "2px 8px" }} onClick={() => setShowDraft(v => !v)}>{showDraft ? "Hide draft" : "View draft"}</button>}{showDraft && draft && <div style={{ flexBasis: "100%", background: "#f8fafc", borderRadius: 8, padding: 8, fontSize: 12.5, whiteSpace: "pre-wrap" }}>{draft}</div>}</div>); }

const AG_STATUS: Record<string, { label: string; bg: string; fg: string }> = {
  planning: { label: "Planning…", bg: "#e0f2fe", fg: "#075985" },
  executing: { label: "Working…", bg: "#e0f2fe", fg: "#075985" },
  awaiting_approval: { label: "Waiting for your approval", bg: "#fef3c7", fg: "#92400e" },
  completed: { label: "Completed", bg: "#dcfce7", fg: "#166534" },
  failed: { label: "Failed", bg: "#fee2e2", fg: "#991b1b" },
  rejected: { label: "Rejected", bg: "#f1f5f9", fg: "#475569" },
  cancelled: { label: "Cancelled", bg: "#f1f5f9", fg: "#475569" },
};
function richLine(text: string) { const parts = text.split("**"); return <>{parts.map((part, i) => i % 2 ? <b key={i}>{part}</b> : <span key={i}>{part}</span>)}</>; }
// v76: files generated during a run (reports, documents) ride the step refs —
// render them as download chips wherever steps render.
function FileChips({ s }: any) {
  const f = s?.refs?.file_id ? { id: s.refs.file_id, name: s.refs.filename || "Download file", title: s.refs.file_title || "" } : null;
  if (!f) return null;
  return (<div style={{ marginTop: 6 }}><a className="btn small" style={{ textDecoration: "none", display: "inline-flex", gap: 6, alignItems: "center" }} href={`/api/agent/files/${f.id}/download`}>{f.name}</a>{f.title ? <span className="muted" style={{ fontSize: 12, marginLeft: 8 }}>{f.title} · Word document</span> : null}</div>);
}
function SummaryText({ text }: any) {
  const lines = String(text || "").split("\n");
  return (<div>{lines.map((ln: string, i: number) => {
    const s = ln.trim();
    if (!s) return <div key={i} style={{ height: 6 }} />;
    if (s === "—" || s === "---") return <hr key={i} style={{ border: "none", borderTop: "1px solid #cfe6d4", margin: "8px 0" }} />;
    if (/^\*\*.+\*\*:?$/.test(s) && s.length < 90) return <div key={i} style={{ fontWeight: 800, margin: "10px 0 3px", color: "#083B25", fontSize: 13.5 }}>{s.replaceAll("**", "")}</div>;
    if (s.startsWith("")) return <div key={i} style={{ display: "flex", gap: 7, margin: "3px 0" }}><span style={{ color: "#15803d", fontWeight: 800 }}>✓</span><span>{richLine(s.slice(2))}</span></div>;
    if (s.startsWith("")) return <div key={i} style={{ display: "flex", gap: 7, margin: "3px 0" }}><span style={{ color: "#dc2626", fontWeight: 800 }}>✗</span><span>{richLine(s.slice(2))}</span></div>;
    if (s.startsWith("- ") || s.startsWith("• ")) return <div key={i} style={{ display: "flex", gap: 7, margin: "3px 0" }}><span style={{ color: "#0E5C3A" }}>•</span><span>{richLine(s.slice(2))}</span></div>;
    return <div key={i} style={{ margin: "3px 0" }}>{richLine(s)}</div>;
  })}</div>);
}
function AgentStep({ s, sel, onToggle, CB }: any) {
  const [open, setOpen] = useState(false);
  const meta: Record<string, { icon: string; color: string }> = { done: { icon: "✓", color: "#15803d" }, failed: { icon: "✗", color: "#dc2626" }, running: { icon: "◌", color: "#0E5C3A" }, pending: { icon: "⏸", color: "#b45309" }, approved: { icon: "➜", color: "#0E5C3A" }, rejected: { icon: "—", color: "#94a3b8" }, skipped: { icon: "—", color: "#94a3b8" } };
  const m = meta[s.status] || { icon: "•", color: "#64748b" };
  const long = (s.result || "").length > 320;
  return (<div style={{ display: "flex", gap: 10, alignItems: "flex-start", padding: "8px 0", borderTop: "1px solid #eef2f7" }}>
    {s.status === "pending" ? <input type="checkbox" checked={sel.has(s.id)} onChange={onToggle} style={{ width: 16, height: 16, marginTop: 3 }} /> : <span className={s.status === "running" ? "agPulseWrap" : ""} style={{ width: 20, height: 20, borderRadius: "50%", background: m.color + "1a", color: m.color, display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: 12, fontWeight: 800, flexShrink: 0, marginTop: 1 }}>{m.icon}</span>}
    <div style={{ flex: 1, minWidth: 0 }}>
      <span className="tinyBadge" style={{ background: CB[s.control] || "#e2e8f0" }}>{s.control}{s.needs_approval ? " · approval" : ""}</span> <b style={{ fontSize: 13.5 }}>{s.label}</b>
      {s.result && <div className="muted" style={{ fontSize: 12.5, marginTop: 3, lineHeight: 1.55 }}>{long && !open ? s.result.slice(0, 320) + "…" : s.result}{long && <button className="btn ghost small" style={{ fontSize: 11, padding: "0 4px", marginLeft: 4 }} onClick={() => setOpen(v => !v)}>{open ? "Show less" : "Show more"}</button>}</div>}
      <RefChips s={s} />
      <FileChips s={s} />
    </div>
  </div>);
}


// v76 Copilot: the SAME agent as the navbar panel — same loop, same tools,
// same approvals — as a full-window chat. Threads persist server-side
// (executions carry thread_id) and earlier turns ride into each new run's
// context, so the conversation actually continues. It can also produce real
// files (generate_report / draft_document) that download from the run.
const COP_CB: Record<string, string> = { read: "#e0f2fe", draft: "#fef9c3", execute: "#dcfce7", approval: "#fee2e2" };
const COP_STATUS: Record<string, [string, string]> = { planning: ["Planning…", "#fef9c3"], executing: ["Working…", "#dbeafe"], awaiting_approval: ["Waiting for your approval", "#fee2e2"], completed: ["Completed", "#dcfce7"], failed: ["Failed", "#fee2e2"], rejected: ["Rejected", "#f1f5f9"], cancelled: ["Cancelled", "#f1f5f9"] };
function CopilotChat() {
  const [threads, setThreads] = useState<any[]>([]);
  const [tid, setTid] = useState("");
  const [turns, setTurns] = useState<any[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [prov, setProv] = useState<any>(null);
  const [selMap, setSelMap] = useState<Record<string, Set<string>>>({});
  const pollRef = useRef<any>(null); const watchIdRef = useRef<string>("");
  const scrollRef = useRef<any>(null);
  const TERM = ["completed", "failed", "rejected", "cancelled"];
  const loadThreads = () => { api("/api/agent/threads").then(setThreads).catch(() => {}); };
  const stopWatch = () => { if (pollRef.current) { clearTimeout(pollRef.current); pollRef.current = null; } };
  const replaceTurn = (e: any) => setTurns(prev => prev.map(x => x.id === e.id ? e : x));
  const watch = (id: string) => { stopWatch(); watchIdRef.current = id; const tick = async () => { if (watchIdRef.current !== id) return; try { const e = await api(`/api/agent/executions/${id}`); if (watchIdRef.current !== id) return; replaceTurn(e); if (TERM.includes(e.status) || e.status === "awaiting_approval") { setBusy(false); loadThreads(); return; } } catch { /* transient */ } if (watchIdRef.current === id) pollRef.current = setTimeout(tick, 1500); }; pollRef.current = setTimeout(tick, 900); };
  const openThread = async (id: string) => { stopWatch(); setTid(id); setSelMap({}); try { const rows = await api(`/api/agent/threads/${id}`); setTurns(rows || []); const live = (rows || []).find((r: any) => !TERM.includes(r.status) && r.status !== "awaiting_approval"); if (live) { setBusy(true); watch(live.id); } } catch { setTurns([]); } };
  const newChat = () => { stopWatch(); setTid(""); setTurns([]); setText(""); setBusy(false); setSelMap({}); };
  const send = async (raw?: string) => { const instruction = (raw ?? text).trim(); if (!instruction || busy) return; setBusy(true); let thread = tid; if (!thread) { thread = "thr_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); setTid(thread); } try { const r = await api("/api/agent/execute?async=1", { method: "POST", body: { instruction, thread_id: thread } }); setTurns(prev => [...prev, r]); setText(""); loadThreads(); if (r && r.id && !TERM.includes(r.status) && r.status !== "awaiting_approval") watch(r.id); else setBusy(false); } catch (e: any) { toast(e.message || "Could not start that run"); setBusy(false); } };
  const decide = async (ex: any, mode: "approve" | "reject") => { const sel = selMap[ex.id]; if (!sel || !sel.size) return; setBusy(true); try { const r = await api(`/api/agent/executions/${ex.id}/decide?async=1`, { method: "POST", body: mode === "approve" ? { approve: [...sel] } : { reject: [...sel] } }); replaceTurn(r); setSelMap(prev => ({ ...prev, [ex.id]: new Set() })); loadThreads(); if (r && !TERM.includes(r.status) && r.status !== "awaiting_approval") watch(r.id); else setBusy(false); } catch (e: any) { toast(e.message || "Decision failed"); setBusy(false); } };
  const toggle = (exId: string, stepId: string) => setSelMap(prev => { const s = new Set(prev[exId] || []); s.has(stepId) ? s.delete(stepId) : s.add(stepId); return { ...prev, [exId]: s }; });
  useEffect(() => { api("/api/ai/provider").then(setProv).catch(() => {}); loadThreads(); const seed = localStorage.getItem("wp_copilot_seed"); if (seed) { localStorage.removeItem("wp_copilot_seed"); setTimeout(() => send(seed), 350); } return () => stopWatch(); }, []);
  useEffect(() => { const el = scrollRef.current; if (el && el.scrollHeight - el.scrollTop - el.clientHeight < 300) el.scrollTop = el.scrollHeight; }, [turns]);
  const SUGGEST = ["Brief me — what needs my attention today?", "Generate the weekly status report as a file", "Generate a business snapshot as a file", "Work my inbox — draft replies and file the rest", "Which invoices are overdue, and draft the chases"];
  return (<div>
    <div className="rowflex" style={{ alignItems: "center", gap: 10, marginBottom: 12 }}><h2 className="pt" style={{ margin: 0 }}>Copilot</h2><span style={{ flex: 1 }} />{prov && <span className="st">{prov.configured ? `Connected · ${prov.label}${prov.model ? " · " + prov.model : ""}` : "Rules mode — no AI provider connected"}</span>}</div>
    <div className="copGrid">
      <div className="copRail">
        <button className="btn" style={{ width: "100%" }} onClick={newChat}>+ New chat</button>
        <div style={{ marginTop: 10, display: "grid", gap: 4 }}>
          {threads.map(th => <button key={th.thread_id} className={`copThread ${th.thread_id === tid ? "on" : ""}`} onClick={() => openThread(th.thread_id)}><b>{String(th.title || "Conversation").slice(0, 44)}</b><span>{th.turns} turn{th.turns === 1 ? "" : "s"} · {relTime(th.updated_at)}</span></button>)}
          {threads.length === 0 && <p className="muted" style={{ fontSize: 12.5 }}>No conversations yet — ask for a brief, a report, or the inbox, and it will show up here.</p>}
        </div>
      </div>
      <div className="copMain">
        <div className="copScroll" ref={scrollRef}>
          {turns.length === 0 && <div className="copEmpty"><p style={{ margin: 0, fontSize: 11, fontWeight: 700, letterSpacing: ".06em", textTransform: "uppercase", color: "var(--ds-mut, #5B6B62)" }}>Start a run</p><p className="muted" style={{ margin: 0, fontSize: 13 }}>Copilot plans the work, runs the tools, and pauses for your approval before anything sends.</p><div className="copSugg">{SUGGEST.map(s => <button key={s} onClick={() => send(s)}><Ico n="zap" s={15} /><span style={{ flex: 1 }}>{s}</span><span className="arr">→</span></button>)}</div>{!prov?.configured && prov && <p className="muted" style={{ margin: 0, fontSize: 12.5 }}>Running on built-in rules. Connect an AI provider in Settings → AI provider for full understanding.</p>}</div>}
          {turns.map(ex => { const st = COP_STATUS[ex.status] || ["…", "#f1f5f9"]; const pending = (ex.plan || []).filter((s: any) => s.status === "pending"); const sel = selMap[ex.id] || new Set(); return (<div key={ex.id} className="copTurn">
            <div className="copUser"><div>{ex.instruction}</div></div>
            <div className="copAgent">
              <div className="rowflex" style={{ justifyContent: "space-between" }}><span className="tinyBadge" style={{ background: st[1], fontWeight: 700 }}>{st[0]}</span>{ex.planner ? <span className="muted" style={{ fontSize: 11.5 }}>{ex.planner}</span> : null}</div>
              {(ex.status === "planning" || ex.status === "executing") && <div className="agLiveBar" style={{ marginTop: 8 }}><span className="agPulse"></span> Live — steps appear here as Copilot works. You can switch tabs; the run keeps going.</div>}
              <div>{(ex.plan || []).map((s: any) => <AgentStep key={s.id} s={s} sel={sel} onToggle={() => toggle(ex.id, s.id)} CB={COP_CB} />)}</div>
              {ex.status === "awaiting_approval" && pending.length > 0 && <div className="rowflex" style={{ marginTop: 10, padding: "10px 12px", background: "#fff7ed", border: "1px solid #fed7aa", borderRadius: 10 }}><span style={{ fontSize: 13 }}><b>{pending.length} step{pending.length === 1 ? "" : "s"}</b> waiting — tick the ones to run, the rest are rejected.</span><span style={{ flex: 1 }} /><button className="btn small" disabled={!sel.size || busy} onClick={() => decide(ex, "approve")}>Approve selected ({sel.size})</button><button className="btn ghost small" disabled={!sel.size || busy} onClick={() => decide(ex, "reject")}>Reject selected</button></div>}
              {ex.summary && !["planning", "executing"].includes(ex.status) && <div style={{ marginTop: 10 }}><SummaryText text={ex.summary} /></div>}
            </div>
          </div>); })}
        </div>
        <div className="copComposer">
          <div style={{ display: "flex", gap: 8, alignItems: "flex-end" }}>
            <textarea value={text} onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }} placeholder="Tell Copilot what to do — e.g. 'Draft a follow-up document for the Johnson job from its record'" rows={2} style={{ flex: 1, resize: "vertical" }} />
            <button className="btn" disabled={busy || !text.trim()} onClick={() => send()}>{busy ? "Working…" : "Send →"}</button>
          </div>
        </div>
      </div>
    </div>
  </div>);
}

function AgentPanel({ close, focusId }: any) {
  const [prov, setProv] = useState<any>(null); const [text, setText] = useState(""); const [ex, setEx] = useState<any>(null); const [hist, setHist] = useState<any[]>([]); const [sel, setSel] = useState<Set<string>>(new Set()); const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  const loadHist = () => { api("/api/agent/executions").then(setHist).catch(() => {}); };
  const AG_TERMINAL = ["completed", "failed", "rejected", "cancelled"];
  const pollRef = useRef<any>(null); const watchIdRef = useRef<string>("");
  const stopWatch = () => { if (pollRef.current) { clearTimeout(pollRef.current); pollRef.current = null; } };
  // v74: runs execute server-side and persist every step — the panel polls
  // and renders the work live instead of holding one request open.
  const watch = (id: string) => { stopWatch(); watchIdRef.current = id; const tick = async () => { if (watchIdRef.current !== id) return; try { const e = await api(`/api/agent/executions/${id}`); if (watchIdRef.current !== id) return; setEx(e); if (AG_TERMINAL.includes(e.status) || e.status === "awaiting_approval") { setBusy(false); loadHist(); return; } } catch { /* transient — the run lives server-side; keep watching */ } if (watchIdRef.current === id) pollRef.current = setTimeout(tick, 1500); }; pollRef.current = setTimeout(tick, 900); };
  useEffect(() => { api("/api/ai/provider").then(setProv).catch(() => {}); loadHist(); return () => stopWatch(); }, []);
  useEffect(() => { if (focusId) api(`/api/agent/executions/${focusId}`).then((r: any) => { setEx(r); setSel(new Set()); if (r && !AG_TERMINAL.includes(r.status) && r.status !== "awaiting_approval") { setBusy(true); watch(r.id); } }).catch(() => {}); }, [focusId]);
  const triage = async () => { if (busy) return; setBusy(true); setErr(""); try { const r = await api("/api/agent/triage-untouched", { method: "POST", body: {} }); setEx(r); setSel(new Set()); loadHist(); } catch (e: any) { setErr(e.message); } setBusy(false); };
  const run = async (instruction: string, parent?: string) => { if (!instruction.trim() || busy) return; setBusy(true); setErr(""); try { const r = await api("/api/agent/execute?async=1", { method: "POST", body: { instruction, parent_id: parent || undefined } }); setEx(r); setSel(new Set()); setText(""); loadHist(); if (r && r.id && !AG_TERMINAL.includes(r.status) && r.status !== "awaiting_approval") watch(r.id); else setBusy(false); } catch (e: any) { setErr(e.message); setBusy(false); } };
  const decide = async (mode: "approve" | "reject") => { if (!ex || !sel.size) return; setBusy(true); try { const r = await api(`/api/agent/executions/${ex.id}/decide?async=1`, { method: "POST", body: mode === "approve" ? { approve: [...sel] } : { reject: [...sel] } }); setEx(r); setSel(new Set()); loadHist(); if (r && r.id && !AG_TERMINAL.includes(r.status) && r.status !== "awaiting_approval") watch(r.id); else setBusy(false); } catch (e: any) { setErr(e.message); setBusy(false); } };
  const cancel = async () => { if (!ex) return; stopWatch(); const r = await api(`/api/agent/executions/${ex.id}/cancel`, { method: "POST", body: {} }); setEx(r); setBusy(false); loadHist(); };
  const CB: Record<string, string> = { read: "#e0f2fe", draft: "#fef9c3", execute: "#dcfce7", approval: "#fee2e2" };
  const followParent = ex && ex.status !== "awaiting_approval" ? ex.id : undefined;
  return (<div style={{ position: "fixed", top: 0, right: 0, bottom: 0, width: 430, maxWidth: "94vw", background: "#fff", boxShadow: "-8px 0 30px rgba(15,40,25,.18)", zIndex: 60, display: "flex", flexDirection: "column" }}>
    <div style={{ padding: "14px 16px", borderBottom: "1px solid #e2e8f0", display: "flex", alignItems: "center", gap: 8 }}><h3 style={{ margin: 0, flex: 1 }}>Workpile Agent</h3><button className="btn ghost small" onClick={close}>Close</button></div>
    <div style={{ padding: "10px 16px", borderBottom: "1px solid #eef2f7", fontSize: 12.5 }} className="muted">{prov ? (prov.configured ? <>Connected: <b>{prov.label}</b>{prov.model ? ` · ${prov.model}` : ""}</> : <>Deterministic mode — <b>no AI provider connected</b>. The agent plans with rules; connect a provider in Automations for generative planning.</>) : "…"}</div>
    <div style={{ padding: 16, overflowY: "auto", flex: 1 }}>
      <div className="rowflex"><input style={{ flex: 1 }} placeholder="Tell the agent what to do…" value={text} onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === "Enter") run(text, followParent); }} /><button className="btn" disabled={busy} onClick={() => run(text, followParent)}>{busy ? "Working…" : followParent ? "Follow up" : "Run"}</button></div>
      <div className="chipRow" style={{ marginTop: 8 }}>{["Review my new leads, qualify and assign the best ones", "Prepare proposals for qualified leads", "Recover customers who haven't responded", "Find jobs with missing documents", "How is the business doing?"].map(x => <button key={x} className="chip" onClick={() => run(x)}>{x}</button>)}<button className="chip" style={{ background: "#dcfce7", fontWeight: 700 }} onClick={() => run("Brief me for today: what is waiting on me, money overdue, emails that need answers, jobs stuck or not scheduled yet, and tasks due or overdue. Plain words, short.")}>Brief me</button><button className="chip" style={{ background: "#dcfce7", fontWeight: 700 }} onClick={triage}>Handle all untouched leads</button><button className="chip" style={{ background: "#dcfce7", fontWeight: 700 }} onClick={() => run("Work my inbox")}>Work my inbox</button></div>
      {err && <div className="err">{err}</div>}
      {ex && <div style={{ marginTop: 14 }}>
        <p style={{ margin: "0 0 4px" }}><b>“{ex.instruction}”</b></p>
        <p className="muted" style={{ margin: "0 0 4px", fontSize: 12 }}>Run by {ex.creator_name || "a teammate"} · {new Date(ex.created_at).toLocaleString()}{ex.decided_by_name ? ` · decided by ${ex.decided_by_name}` : ""}</p>
        <div className="rowflex" style={{ gap: 8, alignItems: "center", margin: "0 0 10px", flexWrap: "wrap" }}><span style={{ background: (AG_STATUS[ex.status] || AG_STATUS.planning).bg, color: (AG_STATUS[ex.status] || AG_STATUS.planning).fg, fontSize: 12, fontWeight: 700, borderRadius: 999, padding: "3px 11px" }}>{(AG_STATUS[ex.status] || AG_STATUS.planning).label}</span><span className="muted" style={{ fontSize: 12 }}>{ex.planner || ""}{(ex.tokens_in || ex.tokens_out) ? ` · tokens ${ex.tokens_in}/${ex.tokens_out}` : ""}</span></div>
        {busy && ["planning", "executing"].includes(ex.status) && <div className="agLiveBar"><span className="agPulse" /><span>Live — steps appear here as the agent works. You can close this panel; the run keeps going and waits under Previous runs.</span></div>}
        {(ex.plan || []).map((s: any) => <AgentStep key={s.id} s={s} CB={CB} sel={sel} onToggle={() => setSel((prev: any) => { const n = new Set(prev); if (n.has(s.id)) n.delete(s.id); else n.add(s.id); return n; })} />)}
        {ex.status === "awaiting_approval" && <div className="rowflex" style={{ marginTop: 10 }}>{(() => { const pend = (ex.plan || []).filter((s: any) => s.status === "pending"); const allSel = pend.length > 0 && pend.every((s: any) => sel.has(s.id)); return <button className="btn ghost small" onClick={() => setSel(allSel ? new Set() : new Set(pend.map((s: any) => s.id)))}>{allSel ? "Clear selection" : `Select all ${pend.length} pending`}</button>; })()}<button className="btn small" disabled={!sel.size || busy} onClick={() => decide("approve")}>Approve selected ({sel.size})</button><button className="btn ghost small" disabled={!sel.size || busy} onClick={() => decide("reject")}>Reject selected</button><button className="btn ghost small" onClick={cancel}>Cancel run</button></div>}
        {ex.summary && !["executing", "planning"].includes(ex.status) && <div style={{ background: "linear-gradient(180deg,#f2fbf5,#eaf7ee)", border: "1px solid #cdeeda", borderRadius: 12, padding: "12px 14px", marginTop: 12, fontSize: 13, lineHeight: 1.55, color: "#14301f" }}><div style={{ fontSize: 11, fontWeight: 800, letterSpacing: ".08em", textTransform: "uppercase", color: "#0E5C3A", marginBottom: 6 }}>Summary</div><SummaryText text={ex.summary} /></div>}
        {ex.summary && !["executing", "planning"].includes(ex.status) && (() => { const all: any[] = []; const seen = new Set<string>(); for (const st of ex.plan || []) for (const c of refChips(st)) { const k = c.kind + ":" + c.id; if (!seen.has(k)) { seen.add(k); all.push(c); } } if (!all.length) return null; return <div className="rowflex" style={{ marginTop: 8, gap: 6, flexWrap: "wrap" }}><span className="muted" style={{ fontSize: 12 }}>Jump to:</span>{all.slice(0, 8).map(c => <button key={c.kind + c.id} className="btn ghost small" style={{ fontSize: 11.5, padding: "2px 8px" }} onClick={() => goRef(c)}>{c.label} →</button>)}</div>; })()}
      </div>}
      {hist.length > 0 && <div style={{ marginTop: 18 }}><h4 style={{ margin: "0 0 6px" }}>Previous runs</h4>{hist.slice(0, 8).map((h: any) => <p key={h.id} className="clickable" style={{ margin: "5px 0", fontSize: 13 }} onClick={() => { setEx(h); setSel(new Set()); if (!AG_TERMINAL.includes(h.status) && h.status !== "awaiting_approval") { setBusy(true); watch(h.id); } }}>“{h.instruction}” <span className="muted">· {String(h.status).replaceAll("_", " ")} · {new Date(h.created_at).toLocaleString()}</span></p>)}</div>}
    </div>
  </div>);
}

// ---------- v120: Integrity Center (S4 + S5 config + S6) ----------
function IntegrityCenter({ openJob, openLead }: any) {
  const [d, setD] = useState<any>(null); const [msg, setMsg] = useState("");
  const [kind, setKind] = useState("payments"); const [csv, setCsv] = useState("");
  const [imp, setImp] = useState<any>(null); const [picked, setPicked] = useState<Record<string, boolean>>({});
  const load = () => { api("/api/integrity").then(setD).catch(() => {}); };
  useEffect(load, []);
  const fix = async (h: any) => { try { await api("/api/integrity/fix", { method: "POST", body: { check: h.check, job_id: h.job_id, proposal_id: h.proposal_id } }); setMsg("Fixed — the record now matches its facts."); load(); } catch (e: any) { setMsg(e.message); } };
  const doImport = async () => { if (!csv.trim()) return setMsg("Paste a CSV (or choose a file) first."); try { const r = await api("/api/recon/import", { method: "POST", body: { kind, csv, filename: "import.csv" } }); const full = await api("/api/recon/" + r.id); setImp(full); const pk: Record<string, boolean> = {}; for (const row of full.rows || []) if (row.bucket === "matched") pk[row.id] = true; setPicked(pk); setMsg(`Imported — ${r.summary.matched} matched · ${r.summary.conflicting} conflicting · ${r.summary.no_source} no source.`); load(); } catch (e: any) { setMsg(e.message); } };
  const apply = async () => { const ids = Object.keys(picked).filter(k => picked[k]); if (!ids.length) return setMsg("No matched rows selected."); try { const r = await api(`/api/recon/${imp.id}/apply`, { method: "POST", body: { row_ids: ids } }); setMsg(`Applied ${r.applied.length} row(s).${r.failed.length ? " " + r.failed.length + " could not be applied." : ""} ` + r.applied.join(" · ")); setImp(await api("/api/recon/" + imp.id)); load(); } catch (e: any) { setMsg(e.message); } };
  if (!d) return <div><h2 className="pt">Integrity Center</h2><p className="sub">Scanning…</p></div>;
  const groups: Record<string, any[]> = {};
  for (const h of d.hits || []) (groups[h.label] = groups[h.label] || []).push(h);
  const dig = d.digest;
  const bucketCol = (name: string, color: string, rows: any[]) => <div style={{ flex: 1, minWidth: 240 }}>
    <b style={{ fontSize: 13.5, color }}>{name} ({rows.length})</b>
    {rows.map((r: any) => <div key={r.id} style={{ padding: "8px 0", borderBottom: "1px solid var(--line)", fontSize: 12.5 }}>
      {name === "Matched" && !r.applied && <label style={{ display: "block", marginBottom: 3 }}><input type="checkbox" checked={!!picked[r.id]} onChange={e => setPicked({ ...picked, [r.id]: e.target.checked })} /> Apply</label>}
      {r.applied ? <span className="tinyBadge" style={{ background: "#E7F6EC", color: "#0E5C3A" }}>applied</span> : null}
      <div><b>{r.raw?.project_no || r.raw?.customer || "Row"}</b>{r.raw?.amount ? ` · ${r.raw.amount}` : ""}{r.raw?.reference ? ` · #${r.raw.reference}` : ""}</div>
      <div className="muted">{r.reason}</div>
    </div>)}
    {rows.length === 0 && <p className="muted" style={{ fontSize: 12.5 }}>None.</p>}
  </div>;
  return <div>
    <div className="rowflex" style={{ justifyContent: "space-between" }}><h2 className="pt">Integrity Center</h2><button className="btn ghost small" onClick={async () => { await api("/api/integrity/scan", { method: "POST", body: {} }); load(); }}>Scan now</button></div>
    <p className="sub">Drift is scanned, not remembered — every item below is a place where the records disagree with the facts. Fix the fact and the item clears itself.</p>
    {msg && <p className="ok" style={{ marginBottom: 10 }}>{msg}</p>}
    <div className="rowflex" style={{ gap: 12, flexWrap: "wrap", marginBottom: 14 }}>
      <div className="card" style={{ padding: 14, minWidth: 170 }}><div className="muted" style={{ fontSize: 12 }}>Open items</div><b style={{ fontSize: 26 }}>{d.total}</b></div>
      <div className="card" style={{ padding: 14, minWidth: 170 }}><div className="muted" style={{ fontSize: 12 }}>Records checked</div><b style={{ fontSize: 26 }}>{d.checked}</b></div>
      <div className="card" style={{ padding: 14, minWidth: 220, flex: 1 }}><div className="muted" style={{ fontSize: 12 }}>Photo evidence rule (work orders)</div>
        <select value={d.photo_rule} onChange={async e => { try { await api("/api/integrity/photo-rule", { method: "POST", body: { rule: e.target.value } }); load(); } catch (err: any) { setMsg(err.message); } }} style={{ marginTop: 4 }}>
          <option value="after">After photos required</option><option value="before">Before photos required</option><option value="both">Before + after required</option><option value="none">No photo requirement</option>
        </select></div>
    </div>
    {dig && <div className="card" style={{ padding: 14, marginBottom: 14 }}><b style={{ fontSize: 14 }}>Weekly digest — week of {dig.week_of}</b>
      <div className="muted" style={{ fontSize: 13, marginTop: 4 }}>Integrity score <b style={{ color: "var(--ink)" }}>{dig.score}%</b> · {dig.total_hits} open item(s) · oldest {dig.oldest_days}d.{Object.entries(dig.trend || {}).filter(([, v]: any) => v !== 0).length ? " Trend vs last week: " + Object.entries(dig.trend).filter(([, v]: any) => v !== 0).map(([k, v]: any) => `${k.replaceAll("_", " ")} ${v > 0 ? "+" : ""}${v}`).join(" · ") : " No change vs last week."}</div>
      <div className="rowflex" style={{ gap: 6, flexWrap: "wrap", marginTop: 8 }}>{Object.entries(dig.counts || {}).map(([k, v]: any) => <span key={k} className="tinyBadge" style={{ background: "#F1F5F2", color: "#374151" }}>{k.replaceAll("_", " ")}: {v}</span>)}</div>
    </div>}
    {Object.keys(groups).length === 0 && <div className="card" style={{ padding: 18, textAlign: "center" }}><b>Nothing drifting.</b><p className="muted" style={{ margin: "4px 0 0" }}>Every record agrees with its facts right now.</p></div>}
    {Object.entries(groups).map(([label, hs]) => <div key={label} style={{ marginBottom: 16 }}>
      <b style={{ fontSize: 14.5 }}>{label} ({hs.length})</b>
      {hs.map((h: any) => <div key={h.id} className="card" style={{ padding: 12, marginTop: 8 }}>
        <div className="rowflex" style={{ justifyContent: "space-between", gap: 10 }}><b style={{ fontSize: 13.5, flex: 1 }}>{h.title}</b>
          <span className="rowflex" style={{ gap: 6 }}>
            {h.fix && <button className="btn small" onClick={() => fix(h)}>{h.fix === "close_job" ? "Close it" : h.fix === "advance_stage" ? "Advance stage" : "Expire it"}</button>}
            {h.job_id && <button className="btn ghost small" onClick={() => openJob(h.job_id)}>Open project</button>}
            {!h.job_id && h.lead_id && <button className="btn ghost small" onClick={() => openLead(h.lead_id)}>Open lead</button>}
          </span></div>
        <div className="muted" style={{ fontSize: 12.5, marginTop: 3 }}>{h.evidence}</div>
      </div>)}
    </div>)}
    <div className="card" style={{ padding: 14, marginTop: 20 }}>
      <b style={{ fontSize: 14.5 }}>Reconcile outside money & invoices</b>
      <p className="muted" style={{ fontSize: 12.5, margin: "4px 0 10px" }}>Import a CSV from your accounting system or legacy tracker. Rows match by project number, then customer + amount; fuzzy name matches are review-only and never applied. Columns: project_no, customer, amount, date, reference, method (invoices also: number, status).</p>
      <div className="rowflex" style={{ gap: 8, flexWrap: "wrap" }}>
        <select value={kind} onChange={e => setKind(e.target.value)} style={{ width: "auto" }}><option value="payments">Payments CSV</option><option value="invoices">Invoices CSV</option></select>
        <label className="btn ghost small" style={{ cursor: "pointer" }}>Choose CSV file<input type="file" accept=".csv,text/csv" style={{ display: "none" }} onChange={e => { const f = e.target.files?.[0]; if (f) f.text().then(setCsv); e.target.value = ""; }} /></label>
        <button className="btn small" onClick={doImport}>Import & match</button>
      </div>
      <textarea value={csv} onChange={e => setCsv(e.target.value)} rows={4} placeholder={"project_no,customer,amount,date,reference,method\nP26-0001-00,Harbor Point HOA,1200,2026-11-20,1042,check"} style={{ marginTop: 10, fontFamily: "monospace", fontSize: 12.5 }} />
      {imp && <div>
        <div className="rowflex" style={{ gap: 18, flexWrap: "wrap", marginTop: 14, alignItems: "flex-start" }}>
          {bucketCol("Matched", "#0E5C3A", (imp.rows || []).filter((r: any) => r.bucket === "matched"))}
          {bucketCol("Conflicting", "#B45309", (imp.rows || []).filter((r: any) => r.bucket === "conflicting"))}
          {bucketCol("No source", "#991B1B", (imp.rows || []).filter((r: any) => r.bucket === "no_source"))}
        </div>
        {(imp.rows || []).some((r: any) => r.bucket === "matched" && !r.applied) && <button className="btn" style={{ marginTop: 12 }} onClick={apply}>Apply selected matched rows</button>}
      </div>}
    </div>
  </div>;
}

// ---------- Field mode (v127): phone shell for technicians & PMs ----------
const FD_GATE_MSG: Record<string, string> = {
  photos_missing: "This work order needs its required photos before it can be completed. Add them under Photos below.",
  checklist_open: "Some checklist items are still open. Finish them above, then complete.",
  inspections_open: "Open inspections are blocking completion. Your PM needs to close them first.",
  blocked_by: "Another work order on this job has to be finished first.",
  timer_running: "A timer is already running for this work order.",
  not_running: "That timer is not running anymore.",
};
const fdGateText = (e: any) => FD_GATE_MSG[String(e?.message || "")] || "Something blocked that. Check the items on this page and try again.";
function useNow(stepMs = 30000) { const [n, setN] = useState(Date.now()); useEffect(() => { const t = setInterval(() => setN(Date.now()), stepMs); return () => clearInterval(t); }, [stepMs]); return n; }
function fdElapsed(startedAt: string, nowMs: number) { const s = Math.max(0, Math.floor((nowMs - new Date(startedAt).getTime()) / 1000)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60); return h > 0 ? `${h}h ${String(m).padStart(2, "0")}m` : `${m}m`; }
const fdStatusWord = (s: string) => ({ planned: "Planned", scheduled: "Scheduled", in_progress: "In progress", completed: "Completed", cancelled: "Cancelled" } as any)[s] || s;


// Field offline queue for PATCH writes (the shared offlinePost covers POST only).
const fdQueue = (): any[] => { try { return JSON.parse(localStorage.getItem("wp_fd_queue") || "[]"); } catch { return []; } };
const fdSend = async (method: string, url: string, body: any, label: string) => {
  try { return await api(url, { method, body }); }
  catch (e: any) {
    if (!navigator.onLine || /failed to fetch|networkerror|load failed/i.test(String(e?.message || e))) {
      const q = fdQueue(); q.push({ method, url, body, label, at: Date.now() });
      try { localStorage.setItem("wp_fd_queue", JSON.stringify(q)); } catch { throw e; }
      return { queued: true };
    }
    throw e;
  }
};
const fdFlush = async () => {
  const q = fdQueue(); if (!q.length || !navigator.onLine) return;
  const left: any[] = [];
  for (const it of q) { try { await api(it.url, { method: it.method, body: it.body }); } catch { left.push(it); } }
  try { localStorage.setItem("wp_fd_queue", JSON.stringify(left)); } catch { }
  if (q.length && !left.length) toast("Offline changes synced");
};
const fdCompress = async (f: File): Promise<{ blob: Blob, name: string }> => {
  try {
    const bmp = await createImageBitmap(f);
    const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    if (scale >= 1 && f.size < 1500000) return { blob: f, name: f.name };
    const c = document.createElement("canvas"); c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
    c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise<Blob | null>(r => c.toBlob(r, "image/jpeg", 0.82));
    if (blob) return { blob, name: f.name.replace(/\.[^.]+$/, "") + ".jpg" };
  } catch { }
  return { blob: f, name: f.name };
};
const fdB64 = async (blob: Blob): Promise<string> => { const buf = await blob.arrayBuffer(); const bytes = new Uint8Array(buf); let bin = ""; for (let i = 0; i < bytes.length; i += 8192) bin += String.fromCharCode(...bytes.subarray(i, i + 8192)); return btoa(bin); };

function useGeo() {
  const [geo, setGeo] = useState<any>(null);
  useEffect(() => {
    if (!("geolocation" in navigator)) return;
    let wid: any = null;
    try {
      navigator.geolocation.getCurrentPosition(p => setGeo({ lat: p.coords.latitude, lng: p.coords.longitude }), () => {}, { enableHighAccuracy: true, timeout: 8000 });
      wid = navigator.geolocation.watchPosition(p => setGeo({ lat: p.coords.latitude, lng: p.coords.longitude }), () => {}, { enableHighAccuracy: true, maximumAge: 30000 });
    } catch { /* denied or unavailable */ }
    return () => { if (wid != null) try { navigator.geolocation.clearWatch(wid); } catch { } };
  }, []);
  return geo;
}


const fdPinHash = async (pin: string) => { try { const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("wp-field-" + pin)); return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join(""); } catch { let h = 0; const str = "wp-field-" + pin; for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) | 0; return "f" + h; } };

function FieldLock({ onUnlock, onExit }: any) {
  const [pin, setPin] = useState(""); const [err, setErr] = useState("");
  const tap = async (d: string) => {
    if (pin.length >= 4) return;
    const next = pin + d; setPin(next);
    if (next.length === 4) { const h = await fdPinHash(next); if (h === localStorage.getItem("wp_fd_pin")) { setPin(""); setErr(""); onUnlock(); } else { setErr("Wrong PIN — try again"); setPin(""); } }
  };
  return (<div className="fdLock">
    <span className="fdLockMark"><Ico n="box" s={26} /></span>
    <h2>Workpile Field</h2>
    <p className="muted">Enter your PIN to continue</p>
    <div className="fdDots">{[0, 1, 2, 3].map(i => <span key={i} className={pin.length > i ? "on" : ""} />)}</div>
    {err && <p className="fdLockErr">{err}</p>}
    <div className="fdPad">{["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "del"].map((d, i) => d === "" ? <span key={i} /> : <button key={i} onClick={() => d === "del" ? setPin(pin.slice(0, -1)) : tap(d)}>{d === "del" ? "⌫" : d}</button>)}</div>
    <button className="btn ghost" onClick={() => onExit()}>Use the full app instead</button>
  </div>);
}

function FieldSummary({ sum, home, openWO, goToday }: any) {
  const others = (home?.work_orders || []).filter((w: any) => w.id !== sum.woId && w.status !== "completed");
  const next = [...others].sort((a: any, b: any) => (a.distance_mi ?? 1e9) - (b.distance_mi ?? 1e9))[0];
  return (<div>
    <div className="fdCard" style={{ textAlign: "center", padding: 26 }}>
      <span style={{ color: "var(--ds-pine)", display: "inline-flex" }}><Ico n="checksq" s={36} /></span>
      <h3 style={{ margin: "10px 0 2px" }}>Job done</h3>
      <p className="muted" style={{ margin: "0 0 14px" }}>{sum.display_no} · {sum.title}</p>
      <div className="fdSumRow">
        <span><b>{sum.hours}</b><small>logged</small></span>
        <span><b>{sum.photos}</b><small>photos</small></span>
        <span><b>{sum.checklist}</b><small>checklist</small></span>
      </div>
    </div>
    {next ? <div className="fdCard">
      <span className="fdArriveK">Next stop</span>
      <b style={{ fontSize: 16.5 }}>{next.title}</b>
      <p className="muted" style={{ margin: "2px 0 10px", fontSize: 13.5 }}>{next.job?.customer || ""}{next.distance_mi != null ? " · " + next.distance_mi.toFixed(1) + " mi away" : ""}</p>
      <button className="btn fdBig" style={{ width: "100%" }} onClick={() => openWO(next.id)}>Go to next stop</button>
    </div> : <div className="fdCard" style={{ textAlign: "center" }}><b>That was the last one on your list.</b></div>}
    <button className="btn ghost" style={{ width: "100%", minHeight: 48 }} onClick={goToday}>Back to today</button>
  </div>);
}

function FieldShell({ user, onExit }: any) {
  const [tab, setTab] = useState("today");
  const [woId, setWoId] = useState("");
  const [home, setHome] = useState<any>(null);
  const [err, setErr] = useState("");
  const geo = useGeo();
  const [inspId, setInspId] = useState("");
  const [summary, setSummary] = useState<any>(null);
  const [locked, setLocked] = useState(false);
  useEffect(() => { let hid = 0; const vis = () => { if (document.hidden) hid = Date.now(); else if (hid && Date.now() - hid > 15 * 60000 && localStorage.getItem("wp_fd_pin")) setLocked(true); }; document.addEventListener("visibilitychange", vis); return () => document.removeEventListener("visibilitychange", vis); }, []);
  const [queuedN, setQueuedN] = useState(0);
  useEffect(() => { const f = () => { fdFlush().then(() => setQueuedN(fdQueue().length)); }; f(); window.addEventListener("online", f); return () => window.removeEventListener("online", f); }, []);
  const openInsp = (iid: string) => { setInspId(iid); setTab("insp"); };
  const geoRef = useRef<any>(null); geoRef.current = geo;
  const load = () => { const g = geoRef.current; api("/api/field/home" + (g ? `?lat=${g.lat}&lng=${g.lng}` : "")).then(setHome).catch((e: any) => setErr(String(e?.message || e))); };
  useEffect(load, []);
  useEffect(() => { if (geo) load(); }, [geo ? Math.round(geo.lat * 1000) + ":" + Math.round(geo.lng * 1000) : ""]);
  const openWO = (id: string) => { setWoId(id); setTab("wo"); };
  const tabs: [string, string, string][] = [["today", "home", "Today"], ["jobs", "kanban", "Jobs"], ["near", "pin", "Near"], ["time", "clock", "Time"], ["report", "file", "Report"], ["more", "sliders", "More"]];
  return (<div className="fdWrap">
    <div className="fdHead"><span className="fdHeadName"><Avatar u={user} size={30} /><span><b>{user.name}</b><span className="muted" style={{ display: "block", fontSize: 12 }}>{user.workspace_name || "Field mode"}</span></span></span>{queuedN > 0 && <span className="fdPill" title="Waiting for signal">{queuedN} queued</span>}<button className="btn ghost small" onClick={() => onExit()}>Full app</button></div>
    {err && <div className="err" style={{ marginBottom: 10 }}>Could not load your day ({err}). Pull to retry by reopening the app.</div>}
    {!home && !err && <p className="muted" style={{ padding: 12 }}>Loading your day…</p>}
    {home && tab === "today" && <FieldToday home={home} openWO={openWO} openInsp={openInsp} goTab={setTab} reload={load} geo={geo} />}
    {home && tab === "jobs" && <FieldJobs home={home} openWO={openWO} />}
    {tab === "wo" && woId && <FieldWO id={woId} geo={geo} back={() => { setTab("jobs"); load(); }} onCompleted={(sum: any) => { setSummary(sum); setTab("done"); load(); }} />}
    {tab === "done" && summary && <FieldSummary sum={summary} home={home} openWO={openWO} goToday={() => setTab("today")} />}
    {tab === "near" && <FieldNear geo={geo} openWO={openWO} openInsp={openInsp} />}
    {tab === "insp" && inspId && <FieldInsp id={inspId} back={() => { setTab("today"); load(); }} />}
    {home && tab === "time" && <FieldTime home={home} reload={load} openWO={openWO} />}
    {home && tab === "report" && <FieldReport home={home} reload={load} />}
    {tab === "more" && <FieldMore user={user} onExit={onExit} lockNow={() => setLocked(true)} />}
    {locked && <FieldLock onUnlock={() => setLocked(false)} onExit={onExit} />}
    <nav className="fdNav">{tabs.map(([k, ic, lab]) => <button key={k} className={(tab === k || (k === "jobs" && tab === "wo")) ? "on" : ""} onClick={() => setTab(k)}><Ico n={ic} s={21} /><span>{lab}</span></button>)}</nav>
  </div>);
}

function FieldToday({ home, openWO, openInsp, goTab, reload, geo }: any) {
  const [checkedIn, setCheckedIn] = useState<Set<string>>(new Set());
  const [myAlerts, setMyAlerts] = useState<any[]>([]);
  useEffect(() => { setMyAlerts(home.alerts || []); }, [home]);
  const dismissAlert = async (a: any) => { setMyAlerts(p => p.filter(x => x.id !== a.id)); await api(`/api/notifications/${a.id}/read`, { method: "POST", body: {} }).catch(() => {}); };
  const arrivals = (() => { const seen = new Set<string>(); return (home.work_orders || []).filter((w: any) => { if (w.distance_mi == null || w.distance_mi > 0.1 || checkedIn.has(w.id)) return false; const k = w.job_id || w.id; if (seen.has(k)) return false; seen.add(k); return true; }); })();
  const nowMs = useNow();
  const first = String(home.me.name || "").split(" ")[0];
  const hour = new Date().getHours();
  const greet = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const runningH = (home.running || []).reduce((a: number, e: any) => a + (nowMs - new Date(e.started_at).getTime()) / 3600000, 0);
  const hasDist = (home.work_orders || []).some((w: any) => w.distance_mi != null);
  const orderedWOs = hasDist ? [...(home.work_orders || [])].sort((a: any, b: any) => (a.distance_mi ?? 1e9) - (b.distance_mi ?? 1e9)) : (home.work_orders || []);
  const nextStop = orderedWOs.find((w: any) => w.status !== "completed");
  const doneTask = async (t: any) => { await offlinePost(`/api/tasks/${t.id}/complete`, {}, "Task done"); toast("Task done"); reload(); };
  return (<div>
    <h2 className="fdTitle">{greet}, {first}</h2>
    <p className="fdSub">{new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}</p>
    {(home.running || []).map((e: any) => <div key={e.id} className="fdCard fdRun"><div style={{ flex: 1, minWidth: 0 }}><b>On the clock — {e.wo_no}</b><span className="muted" style={{ display: "block", fontSize: 13 }}>{e.wo_title} · started {new Date(e.started_at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</span></div><b className="fdElapsed">{fdElapsed(e.started_at, nowMs)}</b><button className="btn danger" onClick={async () => { await api(`/api/time-entries/${e.id}/stop`, { method: "POST", body: {} }); toast("Timer stopped"); reload(); }}>Stop</button></div>)}
    {home.report_yesterday_missing && <button className="fdCard fdWarn" onClick={() => goTab("report")}><b>Yesterday's field report is missing</b><span>Tap to file it from the Report tab.</span></button>}
    {arrivals.map((w: any) => <div key={"arr" + w.id} className="fdCard fdArrive"><div style={{ flex: 1, minWidth: 0 }}><b>You're at {w.job?.customer || "the site"}</b><span className="muted" style={{ display: "block", fontSize: 13 }}>{w.display_no} — {w.title}</span></div><button className="btn" onClick={async () => { await api("/api/field/checkin", { method: "POST", body: { entity_type: "work_order", entity_id: w.id, lat: geo?.lat, lng: geo?.lng } }); setCheckedIn(prev => new Set(prev).add(w.id)); toast("Checked in"); }}>Check in</button></div>)}
    {myAlerts.map((a: any) => <div key={a.id} className="fdCard fdAlert"><span className="alertIc"><Ico n={NOTIF_ICON[a.type] || "bell"} s={16} /></span><div style={{ flex: 1, minWidth: 0 }}><b style={{ fontSize: 14 }}>{a.title}</b><p style={{ margin: "2px 0 0", fontSize: 13 }} className="muted">{a.body}</p></div><button className="btn ghost small" onClick={() => dismissAlert(a)}>Dismiss</button></div>)}
    <div className="fdStats"><div className="fdStat"><span>Hours today</span><b>{(Number(home.hours_today || 0) + runningH).toFixed(1)}h</b></div><div className="fdStat"><span>Hours this week</span><b>{(Number(home.hours_week || 0) + runningH).toFixed(1)}h</b></div><div className="fdStat"><span>Open work orders</span><b>{(home.work_orders || []).length}</b></div></div>
    {hasDist && nextStop && <div className="fdCard fdArrive"><div style={{ flex: 1, minWidth: 0 }}><span className="fdArriveK">Next stop</span><b>{nextStop.title}</b><span className="muted" style={{ display: "block", fontSize: 13.5 }}>{nextStop.job?.customer || ""} · {nextStop.distance_mi != null ? nextStop.distance_mi.toFixed(1) + " mi" : ""}</span></div>{nextStop.site_lat != null && <a className="btn ghost small" style={{ textDecoration: "none" }} href={`https://www.google.com/maps/dir/?api=1&destination=${nextStop.site_lat},${nextStop.site_lng}`} target="_blank" rel="noreferrer">Navigate</a>}<button className="btn small" onClick={() => openWO(nextStop.id)}>Open</button></div>}
    <h3 className="fdH">My work orders{hasDist ? " · nearest first" : ""}</h3>
    {(home.work_orders || []).length === 0 && <div className="fdCard muted">{home.completed_today > 0 ? `All caught up — ${home.completed_today} job${home.completed_today > 1 ? "s" : ""} finished today.` : "Nothing assigned to you right now. New work orders from your PM will show up here."}</div>}
    {orderedWOs.map((w: any, idx: number) => <FieldWOCard key={w.id} w={w} seq={hasDist ? idx + 1 : 0} openWO={openWO} />)}
    {(home.inspections || []).length > 0 && <><h3 className="fdH">My inspections</h3>{home.inspections.map((i: any) => <button key={i.id} className="fdCard fdWOCard" onClick={() => openInsp(i.id)}><span className="fdWOMain"><b>{i.title}</b><span className="muted">{i.customer || ""} · {i.project_no || ""}</span>{i.scheduled_start ? <span className="muted">{new Date(i.scheduled_start).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</span> : null}</span><span className="fdWOSide"><span className={`fdPill ${i.status}`}>{i.status === "in_progress" ? "In progress" : "Scheduled"}</span><span className="muted" style={{ fontSize: 12 }}>{i.progress?.answered || 0}/{i.progress?.total || 0} answered</span></span></button>)}</>}
    {(home.tasks || []).length > 0 && <><h3 className="fdH">My tasks</h3>{home.tasks.map((t: any) => <div key={t.id} className="fdCard fdTask"><button className="fdCheck" aria-label="Mark done" onClick={() => doneTask(t)} /><div style={{ flex: 1, minWidth: 0 }}><b>{t.title}</b><span className="muted" style={{ display: "block", fontSize: 13 }}>{t.contact_name || ""}{t.service_requested ? " · " + t.service_requested : ""}{t.due_at ? " · due " + new Date(t.due_at).toLocaleDateString() : ""}</span></div></div>)}</>}
  </div>);
}

function FieldWOCard({ w, openWO, seq }: any) {
  const chk = w.checklist || { t: 0, d: 0 };
  return (<button className="fdCard fdWOCard" onClick={() => openWO(w.id)}>
    {seq ? <span className="fdSeq">{seq}</span> : null}
    <span className="fdWOMain"><b>{w.display_no} — {w.title}</b><span className="muted">{w.job ? `${w.job.customer || ""} · ${w.job.service_requested || ""}` : ""}</span>{w.location ? <span className="muted">{w.location}</span> : null}{w.scheduled_start ? <span className="muted">{new Date(w.scheduled_start).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</span> : null}{w.distance_mi != null ? <span className="muted">{w.distance_mi < 0.1 ? "Here" : w.distance_mi.toFixed(1) + " mi away"}</span> : null}</span>
    <span className="fdWOSide"><span className={`fdPill ${w.status}`}>{fdStatusWord(w.status)}</span>{chk.t > 0 && <span className="muted" style={{ fontSize: 12 }}>{chk.d}/{chk.t} checks</span>}{w.photo_count > 0 && <span className="muted" style={{ fontSize: 12 }}>{w.photo_count} photos</span>}</span>
  </button>);
}

function FieldJobs({ home, openWO }: any) {
  const byJob = new Map<string, any[]>();
  for (const w of home.work_orders || []) { const k = w.job?.id || "none"; if (!byJob.has(k)) byJob.set(k, []); byJob.get(k)!.push(w); }
  return (<div>
    <h2 className="fdTitle">My jobs</h2>
    <p className="fdSub">Projects you are PM or crew on, with open work orders.</p>
    {[...byJob.entries()].map(([k, wos]) => { const j = wos[0].job; return (<div key={k} style={{ marginBottom: 14 }}>
      <div className="fdJobHead"><b>{j ? `${j.project_no || ""} ${j.customer || ""}` : "No project"}</b><span className="muted">{j?.service_requested || ""}</span></div>
      {wos.map((w: any) => <FieldWOCard key={w.id} w={w} openWO={openWO} />)}
    </div>); })}
    {(home.work_orders || []).length === 0 && <div className="fdCard muted">No open work orders assigned to you.</div>}
  </div>);
}

function FieldWO({ id, back, geo, onCompleted }: any) {
  const [d, setD] = useState<any>(null);
  const [gate, setGate] = useState("");
  const [done, setDone] = useState(false);
  const [notes, setNotes] = useState<string | null>(null);
  const [newChk, setNewChk] = useState("");
  const [hrs, setHrs] = useState(""); const [hrsNote, setHrsNote] = useState("");
  const [mat, setMat] = useState({ description: "", qty: "1", unit_cost: "" });
  const [busy, setBusy] = useState("");
  const sigRef = useRef<HTMLCanvasElement>(null); const sigDraw = useRef(false); const sigLast = useRef<any>(null); const sigTouched = useRef(false);
  const [signer, setSigner] = useState(""); const [sigSaved, setSigSaved] = useState(false);
  const nowMs = useNow();
  const load = () => { api(`/api/work-orders/${id}`).then((r: any) => { setD(r); }).catch(() => {}); };
  useEffect(load, [id]);
  if (!d) return <p className="muted" style={{ padding: 12 }}>Loading work order…</p>;
  const myRunning = (d.time_entries || []).find((e: any) => e.started_at && !e.ended_at);
  const patch = async (body: any) => { setBusy("s"); try { await api(`/api/work-orders/${id}`, { method: "PATCH", body }); setGate(""); load(); } catch (e: any) { setGate(fdGateText(e)); } setBusy(""); };
  const complete = async () => { setBusy("c"); try { await api(`/api/work-orders/${id}`, { method: "PATCH", body: { status: "completed" } });
    if (onCompleted) { const mins = (d.time_entries || []).reduce((a: number, e: any) => a + (e.duration_min || 0), 0); const chk = d.checklist_items || []; onCompleted({ woId: id, title: d.title, display_no: d.display_no, hours: mins >= 60 ? (Math.round(mins / 6) / 10) + "h" : mins + "m", photos: (d.files || []).filter((f: any) => String(f.mime || "").startsWith("image/")).length, checklist: chk.length ? chk.filter((c: any) => c.done).length + "/" + chk.length : "—" }); return; }
    setDone(true); } catch (e: any) { setGate(fdGateText(e)); } setBusy(""); };
  const upload = async (f: File, tag?: string) => {
    setBusy("u");
    try {
      const isImg = String(f.type || "").startsWith("image/");
      const { blob, name } = isImg ? await fdCompress(f) : { blob: f as Blob, name: f.name };
      const b64 = await fdB64(blob);
      const r: any = await fdSend("POST", "/api/attachments", { entity_type: "work_order", entity_id: id, name, mime: isImg ? "image/jpeg" : (f.type || "application/octet-stream"), data_base64: b64, tag: tag || undefined, category: "photo_evidence" }, "Photo");
      toast(r?.queued ? "No signal — photo queued, will upload when you're back" : "Uploaded"); load();
    } catch { toast("Upload failed — check signal and retry"); }
    setBusy("");
  };
  const sigCtx = () => { const c = sigRef.current; if (!c) return null; if (!c.dataset.init) { const r = c.getBoundingClientRect(); const dpr = window.devicePixelRatio || 1; c.width = Math.max(280, r.width) * dpr; c.height = 150 * dpr; const x = c.getContext("2d"); if (!x) return null; x.scale(dpr, dpr); x.strokeStyle = "#083B25"; x.lineWidth = 2.5; x.lineCap = "round"; x.lineJoin = "round"; c.dataset.init = "1"; } return c.getContext("2d"); };
  const sigPos = (e: any) => { const c = sigRef.current!; const r = c.getBoundingClientRect(); const t = e.touches ? e.touches[0] : e; return { x: t.clientX - r.left, y: t.clientY - r.top }; };
  const sigDown = (e: any) => { e.preventDefault(); const x = sigCtx(); if (!x) return; sigDraw.current = true; sigTouched.current = true; sigLast.current = sigPos(e); };
  const sigMove = (e: any) => { if (!sigDraw.current) return; e.preventDefault(); const x = sigCtx(); if (!x) return; const p = sigPos(e); x.beginPath(); x.moveTo(sigLast.current.x, sigLast.current.y); x.lineTo(p.x, p.y); x.stroke(); sigLast.current = p; };
  const sigClear = () => { const c = sigRef.current; const x = sigCtx(); if (c && x) x.clearRect(0, 0, c.width, c.height); sigTouched.current = false; setSigSaved(false); };
  const sigSave = async () => { const c = sigRef.current; if (!c || !sigTouched.current) return toast("Ask the customer to sign first"); setBusy("sig"); try { const blob = await new Promise<Blob | null>(r => c.toBlob(r, "image/png")); if (!blob) throw new Error("x"); const b64 = await fdB64(blob); const r: any = await fdSend("POST", "/api/attachments", { entity_type: "work_order", entity_id: id, name: "Customer sign-off" + (signer.trim() ? " — " + signer.trim() : "") + ".png", mime: "image/png", data_base64: b64, category: "signoff" }, "Sign-off"); setSigSaved(true); toast(r?.queued ? "Sign-off queued — will upload with signal" : "Sign-off saved"); load(); } catch { toast("Couldn't save the sign-off"); } setBusy(""); };
  const photos = (d.files || []).filter((f: any) => String(f.mime || "").startsWith("image/"));
  const otherFiles = (d.files || []).filter((f: any) => !String(f.mime || "").startsWith("image/"));
  if (done) return (<div className="fdCard" style={{ textAlign: "center", padding: 28 }}><span style={{ color: "var(--ds-pine)", display: "inline-flex" }}><Ico n="checksq" s={34} /></span><h3 style={{ margin: "10px 0 4px" }}>Work order completed</h3><p className="muted">{d.display_no} is done. Your PM can see the photos, notes and time.</p><button className="btn fdBig" style={{ width: "100%" }} onClick={back}>Back to my jobs</button></div>);
  return (<div>
    <button className="btn ghost small" onClick={back}>← My jobs</button>
    <h2 className="fdTitle" style={{ marginTop: 8 }}>{d.display_no}</h2>
    <p className="fdSub">{d.title}{d.location ? " · " + d.location : ""}</p>
    {d.description ? <div className="fdCard">{d.description}</div> : null}
    {d.job_info && (d.job_info.special_instructions || d.job_info.address || d.job_info.phone) ? <div className="fdCard">
      {d.job_info.special_instructions ? <p style={{ margin: "0 0 8px" }}><b>Site access:</b> {d.job_info.special_instructions}</p> : null}
      {d.job_info.address ? <p className="muted" style={{ margin: "0 0 8px", fontSize: 13.5 }}>{d.job_info.address}</p> : null}
      <div className="fdUpRow">
        {d.job_info.lat != null && <a className="btn ghost" style={{ textDecoration: "none" }} href={`https://www.google.com/maps/dir/?api=1&destination=${d.job_info.lat},${d.job_info.lng}`} target="_blank" rel="noreferrer">Navigate</a>}
        {d.job_info.phone && <a className="btn ghost" style={{ textDecoration: "none" }} href={`tel:${d.job_info.phone}`}>Call customer</a>}
        {d.job_info.phone && <a className="btn ghost" style={{ textDecoration: "none" }} href={`sms:${d.job_info.phone}`}>Text</a>}
      </div>
    </div> : null}
    {(() => { const last = (d.checkins || [])[0]; const inNow = last && last.kind === "in"; return <div className="fdCard fdRow" style={{ justifyContent: "space-between" }}><span>{inNow ? <><b>Checked in</b> <span className="muted">{new Date(last.created_at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</span></> : <span className="muted">Not checked in at this site</span>}</span><button className="btn small" onClick={async () => { await api("/api/field/checkin", { method: "POST", body: { entity_type: "work_order", entity_id: id, kind: inNow ? "out" : "in", lat: geo?.lat, lng: geo?.lng } }); toast(inNow ? "Checked out" : "Checked in"); load(); }}>{inNow ? "Check out" : "Check in"}</button></div>; })()}
    {gate && <div className="fdCard fdGate"><b>Can't complete yet</b><span>{gate}</span></div>}
    <div className="fdCard">
      <div className="fdRow"><span className={`fdPill ${d.status}`}>{fdStatusWord(d.status)}</span>{d.scheduled_start && <span className="muted" style={{ fontSize: 13 }}>{new Date(d.scheduled_start).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</span>}<span className="muted" style={{ fontSize: 13 }}>{d.percent_complete || 0}% done</span></div>
      {myRunning ? <div className="fdRunIn"><b>Timer running — {fdElapsed(myRunning.started_at, nowMs)}</b><button className="btn danger" onClick={async () => { await api(`/api/time-entries/${myRunning.id}/stop`, { method: "POST", body: {} }); toast("Timer stopped"); load(); }}>Stop timer</button></div>
        : <button className="btn fdBig" style={{ width: "100%" }} disabled={busy === "s"} onClick={async () => { try { await api(`/api/work-orders/${id}/time/start`, { method: "POST", body: {} }); toast("Timer started"); load(); } catch (e: any) { setGate(fdGateText(e)); } }}>Start timer</button>}
      {d.status !== "in_progress" && d.status !== "completed" && <button className="btn fdBig" style={{ width: "100%", marginTop: 8 }} disabled={busy === "s"} onClick={() => patch({ status: "in_progress" })}>Start work</button>}
      {d.status === "in_progress" && <div className="fdSeg">{[0, 25, 50, 75].map(p => <button key={p} className={(d.percent_complete || 0) === p ? "on" : ""} onClick={() => patch({ percent_complete: p })}>{p}%</button>)}<button className={(d.percent_complete || 0) === 100 ? "on" : ""} onClick={() => patch({ percent_complete: 100 })}>100%</button></div>}
      {d.status !== "completed" && <div className="fdCard">
      <h3 className="fdCardH">Customer sign-off <span className="muted" style={{ fontWeight: 500, fontSize: 12.5 }}>optional</span></h3>
      {sigSaved ? <p style={{ margin: 0 }}><b>Signed and saved.</b> <span className="muted">It is attached to this work order.</span></p> : <>
        <canvas ref={sigRef} className="fdSig" style={{ touchAction: "none" }} onPointerDown={sigDown} onPointerMove={sigMove} onPointerUp={() => { sigDraw.current = false; }} onPointerLeave={() => { sigDraw.current = false; }} />
        <input placeholder="Customer name (optional)" value={signer} onChange={e => setSigner(e.target.value)} style={{ marginTop: 8 }} />
        <div className="fdUpRow" style={{ marginTop: 8 }}><button className="btn ghost" onClick={sigClear}>Clear</button><button className="btn" disabled={busy === "sig"} onClick={sigSave}>Save sign-off</button></div>
      </>}
    </div>}
    {d.status !== "completed" && <button className="btn fdBig fdComplete" disabled={busy === "c"} onClick={complete}>Complete work order</button>}
    </div>
    <h3 className="fdH">Checklist</h3>
    <div className="fdCard" style={{ padding: 6 }}>
      {(d.checklist_items || []).map((c: any) => <div key={c.id} className="fdChk"><button className={`fdBox ${c.done ? "on" : ""}`} aria-label="Toggle checklist item" onClick={async () => { try { await api(`/api/wo-checklist/${c.id}`, { method: "PATCH", body: { done: !c.done } }); } catch { toast("No signal — try again"); } load(); }}>{c.done ? <Ico n="checksq" s={18} /> : <Ico n="square" s={18} />}</button><span style={{ flex: 1, textDecoration: c.done ? "line-through" : "none" }}>{c.label}</span></div>)}
      {(d.checklist_items || []).length === 0 && <p className="muted" style={{ padding: 8 }}>No checklist items. Add the first one below.</p>}
      <div className="fdAddRow"><input placeholder="Add checklist item" value={newChk} onChange={e => setNewChk(e.target.value)} /><button className="btn small" onClick={async () => { if (!newChk.trim()) return; await api(`/api/work-orders/${id}/checklist`, { method: "POST", body: { label: newChk.trim() } }); setNewChk(""); load(); }}>Add</button></div>
    </div>
    <h3 className="fdH">Photos</h3>
    <div className="fdCard">
      {d.photo_gate && d.photo_gate.rule !== "none" && <p className="muted" style={{ marginTop: 0, fontSize: 13 }}>This job requires {d.photo_gate.rule === "both" ? "before AND after" : d.photo_gate.rule} photos to complete.</p>}
      <div className="fdPhotos">{photos.map((f: any) => <a key={f.id} href={`/api/attachments/${f.id}/download?inline=1`} target="_blank" rel="noreferrer"><img src={`/api/attachments/${f.id}/download?inline=1`} alt={f.name} />{f.tag && <span className="fdTag">{f.tag}</span>}</a>)}{photos.length === 0 && <span className="muted" style={{ fontSize: 13 }}>No photos yet.</span>}</div>
      <div className="fdUpRow">
        <label className="btn">Before photo<input type="file" accept="image/*" capture="environment" style={{ display: "none" }} onChange={e => { const f = e.target.files?.[0]; if (f) upload(f, "before"); e.target.value = ""; }} /></label>
        <label className="btn">After photo<input type="file" accept="image/*" capture="environment" style={{ display: "none" }} onChange={e => { const f = e.target.files?.[0]; if (f) upload(f, "after"); e.target.value = ""; }} /></label>
        <label className="btn ghost">Any photo<input type="file" accept="image/*" style={{ display: "none" }} onChange={e => { const f = e.target.files?.[0]; if (f) upload(f); e.target.value = ""; }} /></label>
      </div>
      {busy === "u" && <p className="muted" style={{ fontSize: 13 }}>Uploading…</p>}
    </div>
    <h3 className="fdH">Files</h3>
    <div className="fdCard">
      {otherFiles.map((f: any) => <a key={f.id} className="fdFile" href={`/api/attachments/${f.id}/download`} target="_blank" rel="noreferrer"><Ico n="file" s={16} /> {f.name}</a>)}
      {otherFiles.length === 0 && <p className="muted" style={{ marginTop: 0, fontSize: 13 }}>No files attached.</p>}
      <label className="btn ghost" style={{ width: "100%" }}>Attach a file<input type="file" style={{ display: "none" }} onChange={e => { const f = e.target.files?.[0]; if (f) upload(f); e.target.value = ""; }} /></label>
    </div>
    <h3 className="fdH">Completion notes</h3>
    <div className="fdCard">
      <textarea rows={4} placeholder="What was done, what's left, anything the office should know…" value={notes ?? d.notes ?? ""} onChange={e => setNotes(e.target.value)} />
      <button className="btn fdBig" style={{ width: "100%", marginTop: 8 }} onClick={async () => { try { await api(`/api/work-orders/${id}`, { method: "PATCH", body: { notes: notes ?? d.notes ?? "" } }); toast("Notes saved"); } catch { toast("No signal — notes not saved"); } load(); }}>Save notes</button>
    </div>
    <h3 className="fdH">Time on this job</h3>
    <div className="fdCard">
      {(d.time_entries || []).slice(0, 6).map((e: any) => <div key={e.id} className="fdRow" style={{ padding: "5px 0" }}><span>{e.person_name || "Crew"}</span><span className="muted">{e.work_date || ""}</span><b>{e.hours ? e.hours + "h" : e.started_at && !e.ended_at ? "running" : "—"}</b></div>)}
      {(d.time_entries || []).length === 0 && <p className="muted" style={{ marginTop: 0, fontSize: 13 }}>No time logged yet. Use the timer above, or add hours:</p>}
      <div className="fdAddRow"><input type="number" inputMode="decimal" placeholder="Hours" style={{ maxWidth: 96 }} value={hrs} onChange={e => setHrs(e.target.value)} /><input placeholder="Note (optional)" value={hrsNote} onChange={e => setHrsNote(e.target.value)} /><button className="btn small" onClick={async () => { if (!(Number(hrs) > 0)) return; await offlinePost(`/api/work-orders/${id}/time`, { hours: Number(hrs), note: hrsNote }, "Time"); setHrs(""); setHrsNote(""); toast("Time logged"); load(); }}>Log</button></div>
    </div>
    <h3 className="fdH">Materials</h3>
    <div className="fdCard">
      {(d.materials_list || []).map((m: any) => <div key={m.id} className="fdRow" style={{ padding: "5px 0" }}><span>{m.description}</span><span className="muted">×{m.qty}</span><b>{money(m.qty * (m.unit_cost || 0))}</b></div>)}
      <div className="fdAddRow"><input placeholder="Material used" value={mat.description} onChange={e => setMat({ ...mat, description: e.target.value })} /><input type="number" inputMode="decimal" placeholder="Qty" style={{ maxWidth: 70 }} value={mat.qty} onChange={e => setMat({ ...mat, qty: e.target.value })} /><input type="number" inputMode="decimal" placeholder="$ ea" style={{ maxWidth: 80 }} value={mat.unit_cost} onChange={e => setMat({ ...mat, unit_cost: e.target.value })} /></div>
      <button className="btn ghost" style={{ width: "100%", marginTop: 8 }} onClick={async () => { if (!mat.description.trim()) return; await api(`/api/work-orders/${id}/materials`, { method: "POST", body: { description: mat.description.trim(), qty: Number(mat.qty) || 1, unit_cost: Number(mat.unit_cost) || 0 } }); setMat({ description: "", qty: "1", unit_cost: "" }); load(); }}>Add material</button>
    </div>
  </div>);
}



function FieldInsp({ id, back }: any) {
  const [d, setD] = useState<any>(null);
  const [answers, setAnswers] = useState<any>({});
  const [gate, setGate] = useState("");
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState("");
  const load = () => { api(`/api/inspections/${id}`).then((r: any) => { setD(r); try { setAnswers(JSON.parse(r.inspection.answers || "{}")); } catch { setAnswers({}); } }).catch(() => {}); };
  useEffect(load, [id]);
  if (!d) return <p className="muted" style={{ padding: 12 }}>Loading inspection…</p>;
  const insp = d.inspection;
  const sections = d.sections || [];
  const items = sections.flatMap((sec: any) => (sec.items || []).map((it: any) => ({ ...it, section: sec.title })));
  const answered = items.filter((it: any) => answers[it.key] && answers[it.key].v !== undefined && answers[it.key].v !== "").length;
  const photos = d.photos || [];
  const photosFor = (key: string) => photos.filter((p: any) => p.item_key === key);
  const missingPhoto = items.filter((it: any) => it.photo_required && photosFor(it.key).length === 0);
  const save = async (key: string, patchA: any) => {
    const next = { ...(answers[key] || {}), ...patchA };
    setAnswers((a: any) => ({ ...a, [key]: next }));
    try { const r: any = await fdSend("PATCH", `/api/inspections/${id}`, { answers: { [key]: next } }, "Inspection answer"); if (r?.queued) toast("Saved on device — will sync"); } catch { toast("Couldn't save — check signal"); }
  };
  const photoFor = async (key: string, f: File) => {
    setBusy(key);
    try {
      const { blob, name } = await fdCompress(f);
      const b64 = await fdB64(blob);
      const r: any = await fdSend("POST", "/api/attachments", { entity_type: "inspection", entity_id: id, item_key: key, tag: "during", name, mime: "image/jpeg", data_base64: b64, category: "photo_evidence" }, "Inspection photo");
      toast(r?.queued ? "Photo queued — will upload with signal" : "Photo saved");
      if (!answers[key]?.v) save(key, { v: "photo" });
      load();
    } catch { toast("Photo couldn't be queued — retake when you have signal"); }
    setBusy("");
  };
  const submit = async () => {
    setBusy("submit");
    if (missingPhoto.length) { setGate(`Photos are required for ${missingPhoto.length} item${missingPhoto.length > 1 ? "s" : ""}: ${missingPhoto.map((i: any) => i.label).slice(0, 3).join("; ")}${missingPhoto.length > 3 ? "…" : ""}`); setBusy(""); return; }
    try { await api(`/api/inspections/${id}/submit`, { method: "POST", body: {} }); setDone(true); }
    catch (e: any) { setGate(fdGateText(e)); }
    setBusy("");
  };
  if (done || insp.status === "submitted") return (<div className="fdCard" style={{ textAlign: "center", padding: 28 }}><span style={{ color: "var(--ds-pine)", display: "inline-flex" }}><Ico n="checksq" s={34} /></span><h3 style={{ margin: "10px 0 4px" }}>Inspection submitted</h3><p className="muted">{insp.title} is with the reviewer now.</p><button className="btn fdBig" style={{ width: "100%" }} onClick={back}>Back to today</button></div>);
  const editable = insp.status === "scheduled" || insp.status === "in_progress";
  return (<div>
    <button className="btn ghost small" onClick={back}>← Back</button>
    <h2 className="fdTitle" style={{ marginTop: 8 }}>{insp.title}</h2>
    <p className="fdSub">{insp.display_no || ""}{insp.work_order_title ? " · " + insp.work_order_title : ""} · {answered} of {items.length} answered</p>
    <div className="fdProg"><span style={{ width: (items.length ? Math.round(answered / items.length * 100) : 0) + "%" }} /></div>
    {gate && <div className="fdCard fdGate"><b>Can't submit yet</b><span>{gate}</span></div>}
    {insp.status === "scheduled" && <button className="btn fdBig" style={{ width: "100%", marginBottom: 10 }} onClick={async () => { await api(`/api/inspections/${id}/start`, { method: "POST", body: {} }); load(); }}>Start inspection</button>}
    {sections.map((sec: any) => (<div key={sec.title}>
      <h3 className="fdH">{sec.title}</h3>
      {(sec.items || []).map((it: any) => { const a = answers[it.key] || {}; const mine = photosFor(it.key); return (<div key={it.key} className="fdCard">
        <b style={{ fontSize: 15 }}>{it.label}</b>
        <div className="fdRow" style={{ marginTop: 4 }}>{it.critical ? <span className="fdPill" style={{ background: "#FEF2F2", color: "#B91C1C" }}>Critical</span> : null}{it.photo_required ? <span className="fdPill">Photo required</span> : null}{mine.length > 0 ? <span className="muted" style={{ fontSize: 12.5 }}>{mine.length} photo{mine.length > 1 ? "s" : ""}</span> : null}</div>
        {it.type === "passfail" && <div className="fdSeg">{[["pass", "Pass"], ["fail", "Fail"], ["na", "N/A"]].map(([v, lab]) => <button key={v} className={a.v === v ? "on" : ""} disabled={!editable} onClick={() => save(it.key, { v })}>{lab}</button>)}</div>}
        {it.type === "yesno" && <div className="fdSeg">{[["yes", "Yes"], ["no", "No"]].map(([v, lab]) => <button key={v} className={a.v === v ? "on" : ""} disabled={!editable} onClick={() => save(it.key, { v })}>{lab}</button>)}</div>}
        {it.type === "reading" && <div className="fdAddRow" style={{ padding: "8px 0 0" }}><input type="number" inputMode="decimal" placeholder={it.unit ? `Reading (${it.unit})` : "Reading"} defaultValue={a.v || ""} onBlur={e => { if (e.target.value !== String(a.v || "")) save(it.key, { v: e.target.value }); }} />{it.min != null || it.max != null ? <span className="muted" style={{ fontSize: 12.5, alignSelf: "center" }}>{it.min ?? "…"}–{it.max ?? "…"}</span> : null}</div>}
        {(it.type === "text" || !["passfail", "yesno", "reading"].includes(it.type)) && <div style={{ marginTop: 8 }}><input placeholder="Type the finding…" defaultValue={a.v && a.v !== "photo" ? a.v : ""} onBlur={e => { if (e.target.value !== (a.v || "")) save(it.key, { v: e.target.value }); }} /></div>}
        {a.v === "fail" && <div style={{ marginTop: 8 }}><input placeholder="What needs correcting?" defaultValue={a.note || ""} onBlur={e => { if (e.target.value !== (a.note || "")) save(it.key, { note: e.target.value }); }} /></div>}
        {editable && <label className="btn ghost" style={{ width: "100%", marginTop: 10, minHeight: 46 }}>{busy === it.key ? "Uploading…" : mine.length ? "Add another photo" : "Take photo"}<input type="file" accept="image/*" capture="environment" style={{ display: "none" }} onChange={e => { const f = e.target.files?.[0]; if (f) photoFor(it.key, f); e.target.value = ""; }} /></label>}
        {mine.length > 0 && <div className="fdPhotos" style={{ marginTop: 10, marginBottom: 0 }}>{mine.map((p: any) => <a key={p.id} href={`/api/attachments/${p.id}/download?inline=1`} target="_blank" rel="noreferrer"><img src={`/api/attachments/${p.id}/download?inline=1`} alt={p.name} /></a>)}</div>}
      </div>); })}
    </div>))}
    {editable && <button className="btn fdBig fdComplete" disabled={busy === "submit"} onClick={submit}>Submit inspection</button>}
    <p className="muted" style={{ fontSize: 13, textAlign: "center" }}>Answers save as you go — even with no signal, they queue on this phone and sync later.</p>
  </div>);
}


const FD_KIND: Record<string, string> = { work_order: "Work order", inspection: "Inspection", project: "Project" };
const fdStageWord = (s: string) => ({ AWAITING_SCHEDULING: "Awaiting scheduling", SCHEDULED: "Scheduled", IN_PROGRESS: "In progress", WORK_COMPLETED: "Work done", DOCUMENTATION_PENDING: "Docs pending", READY_TO_INVOICE: "Ready to invoice", READY_TO_CLOSE: "Ready to close", INVOICED: "Invoiced", CLOSED: "Closed" } as any)[s] || String(s || "").replace(/_/g, " ");
function FieldNear({ geo, openWO, openInsp }: any) {
  const [radius, setRadius] = useState(1);
  const [data, setData] = useState<any>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    if (!geo) return;
    setErr("");
    api(`/api/field/nearby?lat=${geo.lat}&lng=${geo.lng}&radius_mi=${radius}`).then(setData).catch((e: any) => setErr(String(e?.message || e)));
  }, [geo ? Math.round(geo.lat * 1000) + ":" + Math.round(geo.lng * 1000) : "", radius]);
  if (!geo) return (<div><h2 className="fdTitle">Near me</h2><div className="fdCard muted">Location is off for this app. Allow location in your browser settings and this page will show every work order, inspection and project within a mile of where you're standing.</div></div>);
  const sites = new Map<string, any[]>();
  for (const it of data?.items || []) { const k = it.job_id || it.id; if (!sites.has(k)) sites.set(k, []); sites.get(k)!.push(it); }
  return (<div>
    <h2 className="fdTitle">Near me</h2>
    <p className="fdSub">Work within {radius} mile{radius !== 1 ? "s" : ""} of you, nearest first.</p>
    <div className="fdSeg" style={{ margin: "0 0 12px" }}>{[0.5, 1, 5].map(r => <button key={r} className={radius === r ? "on" : ""} onClick={() => setRadius(r)}>{r} mi</button>)}</div>
    {err && <div className="fdCard fdGate"><b>Couldn't load nearby work</b><span>{err}</span></div>}
    {!data && !err && <p className="muted" style={{ padding: 8 }}>Finding work near you…</p>}
    {data && data.items.length === 0 && <div className="fdCard muted">Nothing within {radius} mile{radius !== 1 ? "s" : ""}. Widen the radius above to see further work.</div>}
    {[...sites.entries()].map(([k, items]) => { const head = items[0]; return (<div key={k} style={{ marginBottom: 14 }}>
      <div className="fdJobHead"><b>{head.project_no || ""} {head.customer || ""}</b><span className="muted">{head.address || head.service || ""} · {head.distance_mi < 0.1 ? "you are here" : head.distance_mi.toFixed(1) + " mi"}</span></div>
      {items.map((it: any) => <div key={it.kind + it.id} className="fdCard fdWOCard" onClick={() => { if (it.kind === "work_order") openWO(it.id); else if (it.kind === "inspection") openInsp(it.id); }} style={{ cursor: it.kind === "project" ? "default" : "pointer" }}>
        <span className="fdWOMain"><b>{it.kind === "work_order" ? `${it.display_no} — ` : ""}{it.title}</b><span className="muted">{FD_KIND[it.kind]}{it.scheduled_start ? " · " + new Date(it.scheduled_start).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : ""}</span></span>
        <span className="fdWOSide">{it.mine && <span className="fdPill in_progress">Mine</span>}<span className="fdPill">{it.kind === "project" ? fdStageWord(it.status) : (fdStatusWord(it.status) || it.status)}</span></span>
      </div>)}
      <a className="btn ghost fdBig" style={{ width: "100%", textDecoration: "none" }} href={`https://www.google.com/maps/dir/?api=1&destination=${head.lat},${head.lng}`} target="_blank" rel="noreferrer">Navigate to site</a>
    </div>); })}
  </div>);
}

function FieldTime({ home, reload, openWO }: any) {
  const nowMs = useNow();
  const [woId, setWoId] = useState(""); const [hrs, setHrs] = useState(""); const [note, setNote] = useState("");
  const runningH = (home.running || []).reduce((a: number, e: any) => a + (nowMs - new Date(e.started_at).getTime()) / 3600000, 0);
  return (<div>
    <h2 className="fdTitle">Time</h2>
    <p className="fdSub">Timers run per work order — start one from the job, or log hours here.</p>
    <div className="fdStats"><div className="fdStat"><span>Today</span><b>{(Number(home.hours_today || 0) + runningH).toFixed(1)}h</b></div><div className="fdStat"><span>This week</span><b>{(Number(home.hours_week || 0) + runningH).toFixed(1)}h</b></div></div>
    {(home.running || []).map((e: any) => <div key={e.id} className="fdCard fdRun"><div style={{ flex: 1, minWidth: 0 }}><b>{e.wo_no} — {e.wo_title}</b><span className="muted" style={{ display: "block", fontSize: 13 }}>Tap to open the work order</span></div><b className="fdElapsed">{fdElapsed(e.started_at, nowMs)}</b><button className="btn danger" onClick={async () => { await api(`/api/time-entries/${e.id}/stop`, { method: "POST", body: {} }); toast("Timer stopped"); reload(); }}>Stop</button></div>)}
    {(home.running || []).length === 0 && <div className="fdCard muted">No timer running. Open a work order and tap Start timer to clock in on it.</div>}
    <h3 className="fdH">Log hours manually</h3>
    <div className="fdCard">
      <label className="fdLab">Work order</label>
      <select value={woId} onChange={e => setWoId(e.target.value)}><option value="">Choose…</option>{(home.work_orders || []).map((w: any) => <option key={w.id} value={w.id}>{w.display_no} — {w.title}</option>)}</select>
      <label className="fdLab">Hours</label>
      <input type="number" inputMode="decimal" placeholder="e.g. 2.5" value={hrs} onChange={e => setHrs(e.target.value)} />
      <label className="fdLab">Note</label>
      <input placeholder="What was done (optional)" value={note} onChange={e => setNote(e.target.value)} />
      <button className="btn fdBig" style={{ width: "100%", marginTop: 10 }} onClick={async () => { if (!woId || !(Number(hrs) > 0)) { toast("Pick a work order and hours"); return; } await offlinePost(`/api/work-orders/${woId}/time`, { hours: Number(hrs), note }, "Time"); setHrs(""); setNote(""); toast("Time logged"); reload(); }}>Log time</button>
    </div>
    <p className="muted" style={{ fontSize: 13, padding: "0 2px" }}>Your timesheet is built from these entries — your PM reviews and submits it weekly in the full app.</p>
  </div>);
}

function FieldReport({ home, reload }: any) {
  const r = home.report_today;
  const [notes, setNotes] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const filedR = sent || r?.status === "submitted";
  const recapCard = (home.completed_today > 0 || home.inspections_submitted_today > 0 || filedR) ? (<div className="fdCard"><h3 style={{ margin: "0 0 8px", fontSize: 16 }}>Today's recap</h3><div className="fdSumRow"><span><b>{home.completed_today || 0}</b><small>jobs done</small></span><span><b>{home.inspections_submitted_today || 0}</b><small>inspections in</small></span><span><b>{Number(home.hours_today || 0).toFixed(1)}h</b><small>hours logged</small></span><span><b>{filedR ? "Filed" : "Open"}</b><small>report</small></span></div>{filedR && (home.work_orders || []).length === 0 && <p style={{ margin: "10px 0 0" }}><b>You're done for today.</b> <span className="muted">Everything is filed.</span></p>}</div>) : null;
  if (!r) return (<div><h2 className="fdTitle">Daily report</h2>{recapCard}<div className="fdCard muted">No daily field report is expected for your role. Reports are tracked for PMs and lead owners.</div></div>);
  const submitted = r.status === "submitted" || sent;
  return (<div>
    <h2 className="fdTitle">Daily report</h2>
    <p className="fdSub">{home.today} · {submitted ? "Submitted" : "Not filed yet"}</p>
    {recapCard}
    {home.report_yesterday_missing && <div className="fdCard fdWarn" style={{ marginBottom: 10 }}><b>Yesterday's report is still missing</b><span>Your PM can see that. File today's now, and mention yesterday in the notes.</span></div>}
    <div className="fdCard">
      <label className="fdLab">What got done today</label>
      <textarea rows={7} placeholder="Jobs worked, progress, problems, what's next…" value={notes ?? r.notes ?? ""} onChange={e => setNotes(e.target.value)} />
      <button className="btn fdBig" style={{ width: "100%", marginTop: 10 }} onClick={async () => { await offlinePost(`/api/field-reports/${r.id}/submit`, { notes: notes ?? r.notes ?? "" }, "Field report"); setSent(true); toast("Report submitted"); reload(); }}>{submitted ? "Update report" : "Submit report"}</button>
      {submitted && <p className="muted" style={{ fontSize: 13, textAlign: "center", marginBottom: 0 }}>Filed. You can update it any time today.</p>}
    </div>
  </div>);
}

function FieldMore({ user, onExit, lockNow }: any) {
  const [pinSet, setPinSet] = useState(!!localStorage.getItem("wp_fd_pin"));
  const [p1, setP1] = useState(""); const [p2, setP2] = useState("");
  const savePin = async () => { if (p1.length !== 4) return toast("PIN must be 4 digits"); if (p1 !== p2) return toast("PINs don't match"); localStorage.setItem("wp_fd_pin", await fdPinHash(p1)); setPinSet(true); setP1(""); setP2(""); toast("PIN set — the app locks after 15 minutes away"); };
  const out = async () => { await fetch("/api/auth/logout", { method: "POST" }).catch(() => {}); location.reload(); };
  const link = (lab: string, ic: string, view?: string) => <button className="fdCard fdLink" onClick={() => onExit(view)}><Ico n={ic} s={19} /><span style={{ flex: 1, textAlign: "left" }}>{lab}</span><span className="muted">›</span></button>;
  return (<div>
    <h2 className="fdTitle">More</h2>
    <div className="fdCard" style={{ display: "flex", gap: 10, alignItems: "center" }}><Avatar u={user} size={38} /><div><b>{user.name}</b><span className="muted" style={{ display: "block", fontSize: 13 }}>{user.role} · {user.workspace_name || ""}</span></div></div>
    {link("Full app (desktop view)", "monitor")}
    {link("Work Queue", "layers", "queue")}
    {link("Schedule", "calendar", "planner")}
    {link("Inbox", "chat", "inbox")}
    {link("Projects", "kanban", "projects")}
    <h3 className="fdH">App lock</h3>
    <div className="fdCard">
      {pinSet ? <><p style={{ margin: "0 0 10px" }}>A PIN is set. Field mode locks itself after 15 minutes in the background.</p><div className="fdUpRow"><button className="btn ghost" onClick={lockNow}>Lock now</button><button className="btn ghost" onClick={() => { localStorage.removeItem("wp_fd_pin"); setPinSet(false); toast("PIN removed"); }}>Remove PIN</button></div></>
      : <><p className="muted" style={{ margin: "0 0 10px", fontSize: 13.5 }}>Set a 4-digit PIN for quick re-entry when you come back to the app.</p><div className="fdAddRow" style={{ padding: 0 }}><input type="password" inputMode="numeric" maxLength={4} placeholder="New PIN" value={p1} onChange={e => setP1(e.target.value.replace(/\D/g, ""))} /><input type="password" inputMode="numeric" maxLength={4} placeholder="Repeat PIN" value={p2} onChange={e => setP2(e.target.value.replace(/\D/g, ""))} /></div><button className="btn" style={{ width: "100%", marginTop: 10, minHeight: 46 }} onClick={savePin}>Set PIN</button></>}
    </div>
    <button className="fdCard fdLink" onClick={out}><Ico n="x" s={19} /><span style={{ flex: 1, textAlign: "left" }}>Sign out</span></button>
  </div>);
}



const NOTIF_ICON: Record<string, string> = { "approval.requested": "pen", "approval.decided": "checksq", "lead.created": "target", "message.reply": "chat", "job.mention": "chat", inspection_review: "shield", inspection_failed: "shield", field_report_missing: "file", timesheet_missing: "clock", "payment.received": "chart", "proposal.signed": "pen", "wo.completed": "checksq", scheduled: "calendar", "feed.post": "layers", agent_note: "zap", inbox_important: "bell" };
const NOTIF_IMPORTANT = new Set(["approval.requested", "approval.decided", "lead.created", "message.reply", "inspection_review", "inspection_failed", "field_report_missing", "timesheet_missing", "job.mention", "payment.received", "proposal.signed", "wo.completed", "inbox_important"]);
const timeAgo = (iso: string) => { const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000); if (s < 60) return "just now"; if (s < 3600) return Math.floor(s / 60) + "m ago"; if (s < 86400) return Math.floor(s / 3600) + "h ago"; return Math.floor(s / 86400) + "d ago"; };
function AlertPop({ n, onOpen, onClose }: any) {
  useEffect(() => { const t = setTimeout(onClose, 14000); return () => clearTimeout(t); }, []);
  return (<div className="alertPop"><span className="alertIc"><Ico n={NOTIF_ICON[n.type] || "bell"} s={17} /></span><div style={{ flex: 1, minWidth: 0 }}><b style={{ fontSize: 13.5 }}>{n.title}</b><p style={{ margin: "2px 0", fontSize: 12.5, color: "var(--ds-mut, #5B6B62)" }}>{n.body}</p><span className="muted" style={{ fontSize: 11.5 }}>{timeAgo(n.created_at)}</span></div><div className="alertActs"><button className="btn small" onClick={() => onOpen(n)}>View</button><button className="btn ghost small" aria-label="Dismiss" onClick={onClose}>✕</button></div></div>);
}


// ---------- Tank Compliance module (v137–v142) ----------
const CMP_ST: Record<string, { w: string; c: string }> = { compliant: { w: "Compliant", c: "#0E5C3A" }, due_soon: { w: "Due soon", c: "#B45309" }, overdue: { w: "Overdue", c: "#B91C1C" }, failed: { w: "Failed — repair open", c: "#B91C1C" }, waived: { w: "Waived", c: "#5B6B62" } };
const cmpD = (d: any) => d ? new Date(String(d).slice(0, 10) + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "—";
const CMP_MONEY = (n: number) => "$" + Math.round(n || 0).toLocaleString();
function CmpChip({ status }: any) { const s = CMP_ST[status] || CMP_ST.compliant; return <span className="cmpPill" data-s={status}><i />{s.w}</span>; }
function CmpScore({ pct, size }: any) { const r = 25, c = 2 * Math.PI * r, col = pct >= 95 ? "#0E5C3A" : pct >= 80 ? "#B45309" : "#B91C1C"; const sz = size || 60; return (<span style={{ display: "inline-flex", alignItems: "center", gap: 10 }}><svg width={sz} height={sz} viewBox="0 0 60 60"><circle cx={30} cy={30} r={r} fill="none" stroke="#E3EAE4" strokeWidth={5} /><circle cx={30} cy={30} r={r} fill="none" stroke={col} strokeWidth={5} strokeLinecap="round" strokeDasharray={`${(pct / 100) * c} ${c}`} transform="rotate(-90 30 30)" /><text x={30} y={34.5} textAnchor="middle" fontSize={14} fontWeight={800} fill="#101613">{pct}%</text></svg></span>); }
function CmpBar({ pct }: any) { return <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}><span style={{ width: 72, height: 6, borderRadius: 99, background: "var(--ds-line)", display: "inline-block", overflow: "hidden" }}><span style={{ display: "block", height: "100%", width: pct + "%", background: pct >= 95 ? "#0E5C3A" : pct >= 80 ? "#B45309" : "#B91C1C" }} /></span><b style={{ fontSize: 13 }}>{pct}%</b></span>; }

function CompliancePage({ me }: any) {
  const [tab, setTab] = useState("dash");
  const [msg, setMsg] = useState("");
  const [facSel, setFacSel] = useState<string | null>(null);
  const [ov, setOv] = useState<any>(null);
  const canEdit = !!(me?.permissions?.can_edit ?? true);
  const loadOv = async () => setOv(await api("/api/compliance/overview"));
  useEffect(() => { loadOv().catch(() => {}); }, []);
  const goFac = (fid: string) => { setFacSel(fid); setTab("facilities"); };
  const tabs: [string, string][] = [["dash", "Dashboard"], ["facilities", "Facilities"], ["items", "Compliance items"], ["proposals", "Proposals"], ["checklists", "Checklists"], ["extract", "Extract & scan"]];
  return (<div>
    <div className="rowflex" style={{ justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
      <div><h2 style={{ margin: 0, fontSize: 22, fontWeight: 800, letterSpacing: "-0.022em" }}>Tank Compliance</h2><div className="muted" style={{ fontSize: 13, marginTop: 3 }}>Petroleum tank testing, inspections & filings — every site, every due date, one place.</div></div>
      {ov && <div className="rowflex" style={{ gap: 12, alignItems: "center" }}><CmpScore pct={ov.compliance_pct} /><div><div style={{ fontSize: 13, fontWeight: 700 }}>Portfolio health</div><div className="muted" style={{ fontSize: 12 }}>{ov.total} requirements · {ov.facilities.length} facilities · {ov.clients} clients</div></div></div>}
    </div>
    {ov && <div className="cmpKpis" style={{ display: "flex", borderTop: "1px solid var(--ds-line)", borderBottom: "1px solid var(--ds-line)", marginTop: 16, overflowX: "auto" }}>
      {[[`${ov.counts.overdue}`, "Overdue", ov.counts.overdue ? "#B91C1C" : undefined], [`${ov.counts.failed}`, "Failed — repair open", ov.counts.failed ? "#B91C1C" : undefined], [`${ov.counts.due_soon}`, "Due in 60 days", undefined], [`${ov.facilities.length}`, "Facilities", undefined], [`${ov.proposals_open}`, "Open proposals", undefined], [CMP_MONEY(ov.proposals_value || 0), "Proposal pipeline", undefined]].map(([v, l, c]: any, i) => <div key={i} style={{ padding: "11px 18px 11px 0", marginRight: 18, borderRight: i < 5 ? "1px solid var(--ds-line)" : undefined, minWidth: 92 }}><div style={{ fontSize: 20, fontWeight: 800, color: c || "inherit", fontVariantNumeric: "tabular-nums" }}>{v}</div><div className="muted cxKpiLabel" style={{ whiteSpace: "nowrap", marginTop: 1 }}>{l}</div></div>)}
    </div>}
    <div className="cxTabs">{tabs.map(([k, l]) => <button key={k} className={"cxTab" + (tab === k ? " on" : "")} onClick={() => setTab(k)}>{l}</button>)}</div>
    {msg && <div style={{ marginTop: 10, fontSize: 13, background: "#EEF6F0", border: "1px solid var(--ds-line)", borderRadius: 8, padding: "8px 12px" }}>{msg}</div>}
    {tab === "dash" && <CmpDash ov={ov} setMsg={setMsg} goFac={goFac} canEdit={canEdit} reload={loadOv} setTab={setTab} />}
    {tab === "facilities" && <CmpFacilities setMsg={setMsg} canEdit={canEdit} sel={facSel} setSel={setFacSel} isOwner={me?.role === "OWNER"} />}
    {tab === "items" && <CmpItems goFac={goFac} />}
    {tab === "proposals" && <CmpProposals setMsg={setMsg} canEdit={canEdit} />}
    {tab === "checklists" && <CmpChecklists setMsg={setMsg} canEdit={canEdit} />}
    {tab === "extract" && <CmpExtract setMsg={setMsg} canEdit={canEdit} />}
  </div>);
}


const CMP_STAGES: [string, string][] = [["proposed", "Proposed"], ["sent", "Sent"], ["won", "Won"], ["in_progress", "In progress"], ["work_done", "Work done"], ["recorded", "Recorded"]];
function CmpStageLine({ stage }: any) {
  if (stage === "lost") return <span style={{ color: "#B91C1C", fontWeight: 700, fontSize: 12 }}>Proposal lost — item open again</span>;
  const ix = CMP_STAGES.findIndex(([k]) => k === stage);
  return (<span className="rowflex" style={{ gap: 4, flexWrap: "wrap" }}>{CMP_STAGES.map(([k, l], i) => <span key={k} style={{ fontSize: 11, fontWeight: i === ix ? 800 : 500, padding: "2px 7px", borderRadius: 99, background: i < ix ? "#E3EAE4" : i === ix ? "#083B25" : "transparent", color: i === ix ? "#fff" : i < ix ? "#0E5C3A" : "#85958A", border: "1px solid var(--ds-line)" }}>{l}</span>)}</span>);
}
function CmpFixes({ goFac, setMsg, reload }: any) {
  const [links, setLinks] = useState<any[]>([]);
  const load = async () => setLinks(await api("/api/compliance/links"));
  useEffect(() => { load().catch(() => {}); }, []);
  const open = links.filter(l => !["recorded"].includes(l.stage));
  return (<div className="cxCard"><div className="cxCardH"><div className="secLabel">Fixes in flight — tracked to the record</div><button className="btn ghost small" onClick={async () => { const r = await api("/api/compliance/sync", { method: "POST", body: {} }); setMsg(`Sync ran — ${r.advanced} update${r.advanced === 1 ? "" : "s"}, ${r.recorded} fix${r.recorded === 1 ? "" : "es"} recorded automatically.`); load(); reload(); }}>Sync now</button></div>
    {open.length ? open.map(l => <div key={l.id} style={{ padding: "8px 0", borderBottom: "1px solid var(--ds-line)" }}><div className="rowflex" style={{ justifyContent: "space-between", gap: 8 }}><span style={{ fontSize: 13.5, fontWeight: 600, cursor: "pointer" }} onClick={() => l.facility_id && goFac(l.facility_id)}>{l.name} <span className="muted" style={{ fontWeight: 400 }}>· {l.client_name} · {l.facility_name} · {l.tank_label}</span></span>{l.job_id && <span style={{ fontSize: 12.5, color: "#0E5C3A", fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap" }} onClick={() => (window as any).wpOpenJob?.(l.job_id)}>{l.project_no} ↗</span>}</div><div style={{ marginTop: 5 }}><CmpStageLine stage={l.stage} /></div></div>) : <div className="muted" style={{ fontSize: 13 }}>No fixes in flight — when you propose a fix for a failed or overdue item, it is tracked here through proposal, project and work order until the result records itself.</div>}
    {links.some(l => l.stage === "recorded") && <div className="muted" style={{ fontSize: 12.5, marginTop: 8 }}>{links.filter(l => l.stage === "recorded").length} fix(es) completed and recorded automatically.</div>}
  </div>);
}
function CmpObRow({ o, goFac, canEdit, setMsg, after }: any) {
  const [busy, setBusy] = useState(false);
  const propose = async () => { setBusy(true); try { const r = await api(`/api/compliance/obligations/${o.id}/propose`, { method: "POST", body: {} }); setMsg(`Proposal #${r.number} drafted for the additional work (${CMP_MONEY(r.total)}) — it's on the lead for ${o.client_name}, ready to review and send.`); if (after) after(); } finally { setBusy(false); } };
  const rail = o.status === "failed" || o.status === "overdue" ? "#B91C1C" : o.status === "due_soon" ? "#B45309" : "#0E5C3A";
  return (<div className="cxSev">
    <span className="cxSevRail" style={{ background: rail }} />
    <div style={{ minWidth: 0, cursor: goFac ? "pointer" : undefined }} onClick={() => goFac && o.facility_id && goFac(o.facility_id)}>
      <div style={{ fontSize: 13.5, fontWeight: 650 }}>{o.name} <span style={{ fontWeight: 500, color: o.status === "failed" || o.status === "overdue" ? "#B91C1C" : "var(--ds-mut)" }}>· due {cmpD(o.next_due)}</span></div>
      <div className="muted" style={{ fontSize: 12.5, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{o.client_name} · {o.facility_name} · {o.tank_label} · {o.component_label}{o.last_event?.description ? ` — ${o.last_event.description}` : ""}</div>
    </div>
    <span className="rowflex" style={{ gap: 8, flexShrink: 0 }}><CmpChip status={o.status} />{(o.status === "failed" || o.status === "overdue") && canEdit && <button className="btn small" disabled={busy} onClick={propose}>{busy ? "…" : "Propose fix"}</button>}</span>
  </div>);
}

function CmpDash({ ov, setMsg, goFac, canEdit, reload, setTab }: any) {
  const [widgets, setWidgets] = useState<string[]>(() => { try { return JSON.parse(localStorage.getItem("wp_cmp_widgets") || "null") || ["attention", "fixes", "due", "facilities", "proposals", "counties", "repairs", "activity", "expiries"]; } catch { return ["attention", "fixes", "due", "facilities", "proposals", "counties", "repairs", "activity", "expiries"]; } });
  const [custom, setCustom] = useState(false);
  const WDEF: [string, string][] = [["attention", "Needs attention"], ["fixes", "Fixes in flight"], ["due", "Due in 60 days"], ["facilities", "Facilities"], ["proposals", "Open proposals"], ["counties", "County board"], ["repairs", "Repairs"], ["activity", "Recent activity"], ["expiries", "Filings & expiries"]];
  const toggleW = (k: string) => { const n = widgets.includes(k) ? widgets.filter(x => x !== k) : [...widgets, k]; setWidgets(n); localStorage.setItem("wp_cmp_widgets", JSON.stringify(n)); };
  if (!ov) return <div className="card" style={{ marginTop: 14 }}>Loading…</div>;
  if (!ov.facilities.length) return (<div className="card" style={{ marginTop: 14 }}><b>No compliance data yet.</b><p className="muted" style={{ fontSize: 13 }}>Load the sample portfolio to see the module working, or add your first client and facility in the Facilities tab.</p><button className="btn primary" onClick={async () => { await api("/api/compliance/seed-demo", { method: "POST", body: {} }); setMsg("Sample portfolio loaded."); reload(); }}>Load sample data</button></div>);
  const attention = [...ov.items.filter((o: any) => o.status === "failed"), ...ov.items.filter((o: any) => o.status === "overdue")];
  return (<div>
    <div className="rowflex" style={{ justifyContent: "flex-end", marginTop: 12 }}><button className="btn ghost small" onClick={() => setCustom(!custom)}>{custom ? "Done" : "Customize dashboard"}</button></div>
    {custom && <div className="cxCard" style={{ marginBottom: 12 }}><div className="secLabel">Show on this dashboard</div><div className="rowflex" style={{ gap: 14, flexWrap: "wrap", marginTop: 6 }}>{WDEF.map(([k, l]) => <label key={k} style={{ display: "inline-flex", gap: 6, alignItems: "center", fontSize: 13 }}><input type="checkbox" style={{ width: 16, height: 16 }} checked={widgets.includes(k)} onChange={() => toggleW(k)} />{l}</label>)}</div></div>}
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(380px,100%),1fr))", gap: 12, alignItems: "start" }}>
      {widgets.includes("attention") && <div className="cxCard" style={{ gridColumn: "1 / -1" }}><div className="cxCardH"><div className="secLabel" style={{ color: attention.length ? "#B91C1C" : undefined }}>Needs attention</div><span className="cmpPill" data-s={attention.length ? "failed" : "compliant"}><i />{attention.length} open</span></div>{attention.length ? attention.slice(0, 8).map((o: any) => <CmpObRow key={o.id} o={o} goFac={goFac} canEdit={canEdit} setMsg={setMsg} after={reload} />) : <div className="cxEmpty">Nothing overdue, nothing failed. Clean board.</div>}</div>}
      {widgets.includes("fixes") && <CmpFixes goFac={goFac} setMsg={setMsg} reload={reload} />}
      {widgets.includes("due") && <div className="cxCard"><div className="cxCardH"><div className="secLabel">Due in the next 60 days</div><span className="muted" style={{ fontSize: 12 }}>{ov.items.filter((o: any) => o.status === "due_soon").length} items</span></div>{ov.items.filter((o: any) => o.status === "due_soon").length ? ov.items.filter((o: any) => o.status === "due_soon").slice(0, 8).map((o: any) => <CmpObRow key={o.id} o={o} goFac={goFac} canEdit={canEdit} setMsg={setMsg} after={reload} />) : <div className="cxEmpty">Nothing coming due in 60 days.</div>}</div>}
      {widgets.includes("proposals") && <div className="cxCard"><div className="cxCardH"><div className="secLabel">Open proposals</div><button className="btn ghost small" onClick={() => setTab("proposals")}>View all</button></div><div className="cxStatRow" style={{ borderTop: 0, marginTop: 2 }}><span className="cxStat"><b>{ov.proposals_open}</b><span>Open</span></span><span className="cxStat"><b>{CMP_MONEY(ov.proposals_value || 0)}</b><span>Pipeline value</span></span></div></div>}
      {widgets.includes("counties") && <div className="cxCard"><div className="cxCardH"><div className="secLabel">Counties</div></div>{(ov.counties || []).map((c: any) => <div key={c.county} className="cxRow rowflex" style={{ justifyContent: "space-between", fontSize: 13 }}><span><b>{c.county}</b> <span className="muted">· {c.facilities} facilit{c.facilities === 1 ? "y" : "ies"}</span></span><span className="rowflex" style={{ gap: 10 }}><b style={{ fontVariantNumeric: "tabular-nums" }}>{c.compliance_pct}%</b>{c.overdue + c.failed > 0 && <span className="cmpPill" data-s="failed"><i />{c.overdue + c.failed} open</span>}</span></div>)}</div>}
      {widgets.includes("repairs") && <div className="cxCard"><div className="cxCardH"><div className="secLabel">Latest repairs</div></div>{ov.recent_repairs.length ? ov.recent_repairs.slice(0, 6).map((e: any) => <div key={e.id} className="cxRow" style={{ fontSize: 13, cursor: "pointer" }} onClick={() => goFac(e.facility_id)}><b>{cmpD(e.event_date)}</b> · {e.facility_name} · {e.tank_label} — {e.component_label}<div className="muted">{e.description}</div></div>) : <div className="cxEmpty">No repairs logged yet.</div>}</div>}
      {widgets.includes("expiries") && <div className="cxCard"><div className="cxCardH"><div className="secLabel">Registration & permit expiries</div></div>{(ov.expiries || []).length ? ov.expiries.map((o: any) => <CmpObRow key={o.id} o={o} goFac={goFac} canEdit={canEdit} setMsg={setMsg} after={reload} />) : <div className="cxEmpty">No facility filings on file.</div>}</div>}
      {widgets.includes("activity") && <div className="cxCard"><div className="cxCardH"><div className="secLabel">Recent activity</div></div>{(ov.activity || []).map((e: any) => <div key={e.id} className="cxRow" style={{ fontSize: 13, cursor: "pointer" }} onClick={() => e.facility_id && goFac(e.facility_id)}><b>{cmpD(e.event_date)}</b> · {e.facility_name} · {e.tank_label || ""} {e.component_label || ""} — <span style={{ textTransform: "capitalize" }}>{e.event_type}</span>{e.result ? ` (${e.result})` : ""}<div className="muted">{e.description}</div></div>)}</div>}
    </div>
    {widgets.includes("facilities") && <div className="cxCard" style={{ marginTop: 12, padding: "16px 10px" }}><div className="cxCardH" style={{ padding: "0 8px" }}><div className="secLabel">Facilities</div><span className="muted" style={{ fontSize: 12 }}>{ov.facilities.length} sites</span></div><div style={{ overflowX: "auto" }}><table className="cxTable"><thead><tr><th>Facility</th><th>Client</th><th>County</th><th style={{ textAlign: "center" }}>Tanks</th><th>Compliance</th><th>Status</th></tr></thead><tbody>{ov.facilities.map((f: any) => <tr key={f.id} onClick={() => goFac(f.id)} style={{ cursor: "pointer" }}><td><b>{f.name}</b><div className="muted" style={{ fontSize: 12 }}>{f.city}</div></td><td>{f.client_name}</td><td>{f.county}</td><td style={{ textAlign: "center", fontVariantNumeric: "tabular-nums" }}>{f.tanks}</td><td><CmpBar pct={f.compliance_pct} /></td><td>{f.counts.failed ? <span className="cmpPill" data-s="failed"><i />{f.counts.failed} failed</span> : f.counts.overdue ? <span className="cmpPill" data-s="overdue"><i />{f.counts.overdue} overdue</span> : f.counts.due_soon ? <span className="cmpPill" data-s="due_soon"><i />{f.counts.due_soon} due soon</span> : <span className="cmpPill" data-s="compliant"><i />On track</span>}</td></tr>)}</tbody></table></div></div>}
  </div>);
}

function CmpRecordForm({ title, onSave }: any) {
  const [f, setF] = useState<any>({ event_date: new Date().toISOString().slice(0, 10), result: "pass" });
  return (<div style={{ background: "var(--ds-hover)", borderRadius: 8, padding: 10, margin: "8px 0" }}><div style={{ fontSize: 12.5, fontWeight: 700, marginBottom: 6 }}>{title}</div><div className="rowflex" style={{ gap: 8, flexWrap: "wrap" }}>
    <select style={{ width: 130 }} value={f.result} onChange={e => setF({ ...f, result: e.target.value })}><option value="pass">Passed</option><option value="fail">Failed</option><option value="na">Completed (n/a)</option></select>
    <input type="date" style={{ width: 150 }} value={f.event_date} onChange={e => setF({ ...f, event_date: e.target.value })} />
    <input placeholder="Note — what was done, readings, findings…" style={{ flex: 1, minWidth: 200 }} value={f.description || ""} onChange={e => setF({ ...f, description: e.target.value })} />
    <button className="btn primary small" onClick={() => onSave(f)}>Save</button>
  </div></div>);
}

function CmpFacilities({ setMsg, canEdit, sel, setSel, isOwner }: any) {
  const [clients, setClients] = useState<any[]>([]);
  const [facs, setFacs] = useState<any[]>([]);
  const [q, setQ] = useState("");
  const reload = async () => { const ov = await api("/api/compliance/overview"); setFacs(ov.facilities); setClients(await api("/api/compliance/clients")); };
  useEffect(() => { reload().catch(() => {}); }, []);
  const shown = facs.filter(f => !q || (f.name + f.client_name + f.county).toLowerCase().includes(q.toLowerCase()));
  return (<div style={{ display: "grid", gridTemplateColumns: "290px 1fr", gap: 14, marginTop: 14, alignItems: "start" }} className="cmpGrid">
    <div>
      <input placeholder="Search facilities…" value={q} onChange={e => setQ(e.target.value)} style={{ marginBottom: 8 }} />
      <div className="cxCard" style={{ padding: 6 }}>
        <div className="secLabel" style={{ padding: "6px 8px 2px" }}>Facilities · {shown.length}</div>
        {shown.map(f => <div key={f.id} onClick={() => setSel(f.id)} className={"cxRailItem" + (sel === f.id ? " on" : "")}>
          <div className="rowflex" style={{ justifyContent: "space-between", gap: 8 }}><span className="rowflex" style={{ gap: 7, minWidth: 0 }}><span style={{ width: 8, height: 8, borderRadius: 99, flexShrink: 0, background: f.counts.failed || f.counts.overdue ? "#B91C1C" : f.counts.due_soon ? "#B45309" : "#0E5C3A" }} /><b style={{ fontSize: 13.5, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{f.name}</b></span><b style={{ fontSize: 13, fontVariantNumeric: "tabular-nums", color: f.compliance_pct >= 95 ? "#0E5C3A" : f.compliance_pct >= 80 ? "#B45309" : "#B91C1C" }}>{f.compliance_pct}%</b></div>
          <div className="muted" style={{ fontSize: 12, paddingLeft: 15 }}>{f.client_name} · {f.county} · {f.tanks} tank{f.tanks === 1 ? "" : "s"}{f.counts.failed + f.counts.overdue > 0 ? <span style={{ color: "#B91C1C", fontWeight: 700 }}> · {f.counts.failed + f.counts.overdue} need attention</span> : ""}</div>
        </div>)}
        {!shown.length && <div className="muted" style={{ padding: 10, fontSize: 13 }}>No facilities match.</div>}
      </div>
      {canEdit && <CmpAddFacility clients={clients} setMsg={setMsg} reload={reload} />}
      {canEdit && <CmpImport setMsg={setMsg} reload={reload} />}
      {isOwner && <div className="card" style={{ marginTop: 12, borderColor: "#F3C2C2" }}><div className="secLabel" style={{ color: "#B91C1C" }}>Danger zone</div><p className="muted" style={{ fontSize: 12.5 }}>Remove ALL compliance data from this workspace — clients, facilities, tanks, obligations, proposals, checklists on file. Use it to clear out sample data before loading real sites. Projects, leads and proposals in the rest of Workpile are not touched.</p><button className="btn small" style={{ background: "#B91C1C", color: "#fff" }} onClick={async () => { if (!confirm("Clear ALL compliance data in this workspace? This cannot be undone.")) return; if (!confirm("Really clear it? Sample and real compliance records alike will be deleted.")) return; await api("/api/compliance/data", { method: "DELETE" }); setMsg("Compliance data cleared — the module is empty and ready for real data."); setSel(null); reload(); }}>Clear all compliance data</button></div>}
    </div>
    <div>{sel ? <CmpFacilityDetail key={sel} facId={sel} setMsg={setMsg} canEdit={canEdit} /> : <div className="card"><b>Pick a facility</b><p className="muted" style={{ fontSize: 13 }}>Choose a site on the left to see its tanks, components, every test and filing, repairs, documents, and the projects and proposals connected to it.</p></div>}</div>
  </div>);
}

function CmpAddFacility({ clients, setMsg, reload }: any) {
  const [cf, setCf] = useState<any>({}); const [ff, setFf] = useState<any>({});
  return (<div className="card" style={{ marginTop: 12 }}><div className="secLabel">Add client / facility</div>
    <div className="rowflex" style={{ gap: 6, marginTop: 6 }}><input placeholder="New client name" value={cf.name || ""} onChange={e => setCf({ name: e.target.value })} /><button className="btn small" onClick={async () => { if (!cf.name) return; await api("/api/compliance/clients", { method: "POST", body: cf }); setMsg("Client added."); setCf({}); reload(); }}>Add</button></div>
    <div style={{ display: "grid", gap: 6, marginTop: 10 }}>
      <select value={ff.client_id || ""} onChange={e => setFf({ ...ff, client_id: e.target.value })}><option value="">Client…</option>{clients.map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
      <input placeholder="Facility name" value={ff.name || ""} onChange={e => setFf({ ...ff, name: e.target.value })} />
      <div className="rowflex" style={{ gap: 6 }}><input placeholder="City" value={ff.city || ""} onChange={e => setFf({ ...ff, city: e.target.value })} /><input placeholder="County" value={ff.county || ""} onChange={e => setFf({ ...ff, county: e.target.value })} /></div>
      <input placeholder="Jurisdictions (NYSDEC PBS, FDNY, County DOH…)" value={ff.jurisdictions || ""} onChange={e => setFf({ ...ff, jurisdictions: e.target.value })} />
      <input placeholder="PBS ID" value={ff.pbs_id || ""} onChange={e => setFf({ ...ff, pbs_id: e.target.value })} />
      <button className="btn primary small" onClick={async () => { if (!ff.client_id || !ff.name) return; await api("/api/compliance/facilities", { method: "POST", body: ff }); setMsg("Facility added — its registration renewals were created automatically."); setFf({}); reload(); }}>Add facility</button>
    </div></div>);
}

function CmpImport({ setMsg, reload }: any) {
  const [csv, setCsv] = useState(""); const [busy, setBusy] = useState(false); const [open, setOpen] = useState(false);
  if (!open) return <div className="card" style={{ marginTop: 12 }}><button className="btn ghost small" onClick={() => setOpen(true)}>Import tracker (CSV)…</button></div>;
  return (<div className="card" style={{ marginTop: 12 }}><div className="secLabel">Import from the current tracker (CSV)</div><p className="muted" style={{ fontSize: 12.5, margin: "2px 0 8px" }}>Columns: client, facility, city, county, jurisdictions, pbs_id, tank_label, tank_type, capacity_gal, product, install_date. One row per tank; clients and facilities match by name; every tank gets the standard component set with its obligations.</p><textarea rows={5} value={csv} onChange={e => setCsv(e.target.value)} placeholder={"client,facility,city,county,pbs_id,tank_label,tank_type,capacity_gal,product,install_date"} style={{ width: "100%" }} /><div className="rowflex" style={{ gap: 8, marginTop: 8 }}><button className="btn primary small" disabled={busy || csv.trim().length < 30} onClick={async () => { setBusy(true); try { const r = await api("/api/compliance/import", { method: "POST", body: { csv } }); setMsg(`Import done — ${r.clients} new client(s), ${r.facilities} new facilities, ${r.tanks} tank(s).${r.errors.length ? " Issues: " + r.errors.slice(0, 3).join("; ") : ""}`); setCsv(""); setOpen(false); reload(); } finally { setBusy(false); } }}>Import CSV</button><button className="btn ghost small" onClick={() => setOpen(false)}>Cancel</button></div></div>);
}

function CmpDocs({ facId, canEdit }: any) {
  const [docs, setDocs] = useState<any[]>([]);
  const load = async () => { const r = await api("/api/attachments?entity_type=cmp_facility&entity_id=" + facId); setDocs(Array.isArray(r) ? r : []); };
  useEffect(() => { load().catch(() => {}); }, [facId]);
  const up = (f: File) => { const r = new FileReader(); r.onload = async () => { const b64 = String(r.result || "").split(",")[1] || ""; await api("/api/attachments", { method: "POST", body: { entity_type: "cmp_facility", entity_id: facId, name: f.name, mime: f.type || "application/octet-stream", data_base64: b64, category: "report" } }); load(); }; r.readAsDataURL(f); };
  return (<div style={{ borderTop: "1px solid var(--ds-line)", marginTop: 14, paddingTop: 12 }}><div className="rowflex" style={{ justifyContent: "space-between" }}><div className="secLabel">Documents</div>{canEdit && <label className="btn ghost small" style={{ cursor: "pointer" }}>Upload<input type="file" style={{ display: "none" }} onChange={e => { const f = e.target.files?.[0]; if (f) up(f); }} /></label>}</div>
    {docs.length ? docs.map(d => <div key={d.id} className="rowflex" style={{ justifyContent: "space-between", padding: "5px 0", fontSize: 13 }}><span>{d.name}</span><span className="muted" style={{ fontSize: 12 }}>{cmpD(String(d.created_at).slice(0, 10))}</span></div>) : <div className="muted" style={{ fontSize: 12.5 }}>Registrations, test reports and permits live here.</div>}
  </div>);
}

// v147/v148: the facility diagram — an engineering cross-section per tank.
// USTs are drawn buried below grade, ASTs on a pad inside containment. Every
// component sits at its physical location with a numbered pin in its status
// color; the numbered schedule under the drawing is the engineer's parts list:
// status, what is due, what needs repair, and the last repair — no digging.
const DG_WORD: Record<string, string> = { failed: "Repair needed", overdue: "Overdue", due_soon: "Due soon", compliant: "All OK", waived: "Waived" };
const DG_ORDER = ["spill_bucket", "overfill", "atg", "sump", "stp", "alld", "piping", "dispenser", "sensor", "cathodic", "catch_basin", "tank", "other"];
function dgSlot(c: any, used: Set<string>): string {
  let slot = c.comp_type || "other";
  if (slot === "sump") slot = /dispenser/i.test(c.label || "") ? "dispenser_sump" : "sump_turbine";
  if (used.has(slot)) slot = slot === "sump_turbine" ? "sump_alt" : "other";
  used.add(slot);
  return slot;
}
const DG_POS_UST: Record<string, [number, number]> = { spill_bucket: [190, 76], overfill: [224, 138], atg: [62, 32], sump_turbine: [352, 102], sump_alt: [318, 102], stp: [384, 118], alld: [470, 98], piping: [522, 98], dispenser: [620, 48], dispenser_sump: [620, 106], sensor: [330, 214], cathodic: [94, 212], catch_basin: [548, 78], tank: [432, 206], other: [250, 248] };
const DG_POS_AST: Record<string, [number, number]> = { spill_bucket: [176, 196], overfill: [198, 102], atg: [62, 56], sump_turbine: [352, 232], sump_alt: [318, 232], stp: [384, 232], alld: [470, 244], piping: [522, 244], dispenser: [620, 192], dispenser_sump: [620, 236], sensor: [330, 212], cathodic: [94, 260], catch_basin: [556, 236], tank: [432, 198], other: [250, 272] };
function CmpTankDrawing({ tank, pins }: any) {
  const col = (s: string) => (CMP_ST[s] || CMP_ST.compliant).c;
  const ast = String(tank.tank_type || "UST").toUpperCase() === "AST";
  const L = "#85958A", M = "#5B6B62";
  const pin = (p: any) => (<g key={p.c.id} onClick={p.go} style={{ cursor: "pointer" }}>
    <circle cx={p.x} cy={p.y} r={13} fill={col(p.c.status)} stroke="#fff" strokeWidth={2.5} />
    <text x={p.x} y={p.y + 4} textAnchor="middle" fontSize={11.5} fontWeight={800} fill="#fff" style={{ pointerEvents: "none" }}>{p.n}</text>
  </g>);
  return (<svg className="dgSvg" viewBox="0 0 720 300" role="img" aria-label={(ast ? "Above-ground" : "Underground") + " tank diagram"}>
    {!ast && (<>
      <line x1={8} y1={84} x2={712} y2={84} stroke={M} strokeWidth={2} />
      {Array.from({ length: 24 }, (_, i) => <line key={i} x1={14 + i * 30} y1={84} x2={4 + i * 30} y2={96} stroke={L} strokeWidth={1.4} />)}
      <rect x={150} y={130} width={350} height={95} rx={47} fill="#EAF3EE" stroke={M} strokeWidth={2} />
      <rect x={157} y={137} width={336} height={81} rx={40} fill="none" stroke={L} strokeWidth={1} strokeDasharray="4 3" />
      <clipPath id={"dgf" + tank.id}><rect x={150} y={130} width={350} height={95} rx={47} /></clipPath>
      <rect x={150} y={180} width={350} height={45} fill="#0E5C3A" fillOpacity={0.16} clipPath={"url(#dgf" + tank.id + ")"} />
      <rect x={182} y={84} width={16} height={50} fill="#fff" stroke={M} strokeWidth={1.6} />
      <rect x={172} y={72} width={36} height={13} rx={3} fill="#fff" stroke={M} strokeWidth={1.6} />
      <rect x={452} y={38} width={9} height={96} fill="#fff" stroke={M} strokeWidth={1.6} />
      <path d="M 448 38 a 8.5 8.5 0 0 1 17 0 Z" fill="#fff" stroke={M} strokeWidth={1.6} />
      <rect x={38} y={12} width={48} height={38} rx={4} fill="#fff" stroke={M} strokeWidth={1.8} />
      <line x1={86} y1={30} x2={238} y2={30} stroke={L} strokeWidth={1.2} strokeDasharray="4 3" />
      <line x1={238} y1={30} x2={238} y2={130} stroke={L} strokeWidth={1.2} strokeDasharray="4 3" />
      <rect x={322} y={92} width={62} height={42} fill="#fff" stroke={M} strokeWidth={1.8} />
      <circle cx={353} cy={116} r={10} fill="none" stroke={M} strokeWidth={1.6} />
      <path d="M 384 104 H 606" stroke={M} strokeWidth={3} fill="none" />
      <rect x={592} y={96} width={56} height={30} fill="#fff" stroke={M} strokeWidth={1.8} />
      <rect x={598} y={22} width={44} height={62} rx={4} fill="#fff" stroke={M} strokeWidth={1.8} />
      <line x1={606} y1={40} x2={634} y2={40} stroke={L} strokeWidth={1.4} />
      <rect x={532} y={76} width={32} height={8} fill="#fff" stroke={M} strokeWidth={1.4} />
      {tank.components.some((c: any) => c.comp_type === "cathodic") && (<><ellipse cx={94} cy={212} rx={16} ry={10} fill="#fff" stroke={M} strokeWidth={1.6} /><path d="M 110 208 C 128 200, 138 196, 152 190" stroke={L} strokeWidth={1.2} strokeDasharray="4 3" fill="none" /></>)}
    </>)}
    {ast && (<>
      <path d="M 92 262 V 238 H 560 V 262" fill="none" stroke={M} strokeWidth={2} />
      <line x1={8} y1={262} x2={712} y2={262} stroke={M} strokeWidth={2} />
      {Array.from({ length: 24 }, (_, i) => <line key={i} x1={14 + i * 30} y1={262} x2={4 + i * 30} y2={274} stroke={L} strokeWidth={1.4} />)}
      <rect x={150} y={92} width={350} height={128} rx={14} fill="#EAF3EE" stroke={M} strokeWidth={2} />
      <clipPath id={"dgfa" + tank.id}><rect x={150} y={92} width={350} height={128} rx={14} /></clipPath>
      <rect x={150} y={172} width={350} height={48} fill="#0E5C3A" fillOpacity={0.16} clipPath={"url(#dgfa" + tank.id + ")"} />
      <rect x={196} y={220} width={26} height={16} fill="#fff" stroke={M} strokeWidth={1.6} />
      <rect x={428} y={220} width={26} height={16} fill="#fff" stroke={M} strokeWidth={1.6} />
      <rect x={182} y={58} width={15} height={36} fill="#fff" stroke={M} strokeWidth={1.6} />
      <rect x={162} y={186} width={40} height={34} rx={3} fill="#fff" stroke={M} strokeWidth={1.6} />
      <rect x={452} y={46} width={9} height={48} fill="#fff" stroke={M} strokeWidth={1.6} />
      <path d="M 448 46 a 8.5 8.5 0 0 1 17 0 Z" fill="#fff" stroke={M} strokeWidth={1.6} />
      <rect x={38} y={36} width={48} height={38} rx={4} fill="#fff" stroke={M} strokeWidth={1.8} />
      <line x1={62} y1={74} x2={62} y2={238} stroke={L} strokeWidth={1.2} strokeDasharray="4 3" />
      <line x1={62} y1={238} x2={238} y2={238} stroke={L} strokeWidth={1.2} strokeDasharray="4 3" />
      <line x1={238} y1={238} x2={238} y2={220} stroke={L} strokeWidth={1.2} strokeDasharray="4 3" />
      <rect x={322} y={224} width={62} height={16} fill="#fff" stroke={M} strokeWidth={1.8} />
      <path d="M 384 246 H 606" stroke={M} strokeWidth={3} fill="none" />
      <rect x={592} y={228} width={56} height={18} fill="#fff" stroke={M} strokeWidth={1.8} />
      <rect x={598} y={168} width={44} height={58} rx={4} fill="#fff" stroke={M} strokeWidth={1.8} />
      {tank.components.some((c: any) => c.comp_type === "cathodic") && <ellipse cx={94} cy={260} rx={16} ry={9} fill="#fff" stroke={M} strokeWidth={1.6} />}
    </>)}
    {pins.map(pin)}
  </svg>);
}
function CmpDiagram({ tree, openTanks, onToggleTank, onJump }: any) {
  const counts = tree.counts || {};
  const go = (tid: string, cid: string) => onJump(tid, cid);
  const col = (s: string) => (CMP_ST[s] || CMP_ST.compliant).c;
  return (<div style={{ borderTop: "1px solid var(--ds-line)", marginTop: 12, paddingTop: 10 }}>
    <div className="rowflex" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
      <div className="secLabel">Facility diagram — every tank & component at this site</div>
      <div className="rowflex" style={{ gap: 12, fontSize: 12, flexWrap: "wrap" }}>
        {[["failed", counts.failed || 0], ["overdue", counts.overdue || 0], ["due_soon", counts.due_soon || 0], ["compliant", counts.compliant || 0]].map(([s, n]: any) => <span key={s} style={{ display: "inline-flex", alignItems: "center", gap: 5, color: col(s), fontWeight: 700 }}><span style={{ width: 8, height: 8, borderRadius: 99, background: col(s), display: "inline-block" }} />{n} {s === "failed" ? "repair needed" : s === "due_soon" ? "due soon" : s}</span>)}
      </div>
    </div>
    {(tree.facility_obligations || []).length > 0 && <div className="dgFilings">{tree.facility_obligations.map((o: any) => <span key={o.id} className="dgFileNode" style={{ borderLeftColor: col(o.status) }}><b>{o.name}</b><span className="muted"> · {o.status === "compliant" ? "next " + cmpD(o.next_due) : DG_WORD[o.status] + (o.next_due ? " · " + cmpD(o.next_due) : "")}</span></span>)}</div>}
    {tree.tanks.map((t: any) => {
      const ast = String(t.tank_type || "UST").toUpperCase() === "AST";
      const used = new Set<string>();
      const ordered = [...t.components].sort((a: any, b: any) => DG_ORDER.indexOf(a.comp_type) - DG_ORDER.indexOf(b.comp_type));
      const pins = ordered.map((c: any, i: number) => { const slot = dgSlot(c, used); const pos = (ast ? DG_POS_AST : DG_POS_UST)[slot] || (ast ? DG_POS_AST : DG_POS_UST).other; const off = slot === "other" ? (used.size % 4) * 34 : 0; return { c, n: i + 1, x: pos[0] + off, y: pos[1], go: (e: any) => { e?.stopPropagation?.(); go(t.id, c.id); } }; });
      const open = openTanks.has(t.id);
      return (<div key={t.id} className="dgTankCard">
        <div className="rowflex" style={{ gap: 10, alignItems: "baseline", flexWrap: "wrap", cursor: "pointer" }} onClick={() => onToggleTank(t.id)}>
          <span style={{ fontSize: 12, color: "#5B6B62" }}>{open ? "▾" : "▸"}</span>
          <b style={{ fontSize: 15 }}>{t.label}</b>
          <span className="muted" style={{ fontSize: 12.5 }}>{ast ? "Above-ground (AST)" : "Underground (UST)"} · {Number(t.capacity_gal).toLocaleString()} gal · {t.product || "—"} · installed {cmpD(t.install_date)}</span>
          <span style={{ flex: 1 }} />
          <span style={{ fontSize: 11.5, fontWeight: 800, color: col(t.status), textTransform: "uppercase", letterSpacing: ".04em" }}>{DG_WORD[t.status] || ""}</span>
          <b style={{ fontSize: 13 }}>{t.pct}% compliant</b>
        </div>
        <div className="dgSvgWrap" onClick={() => onToggleTank(t.id)}><CmpTankDrawing tank={t} pins={pins} /></div>
        {!open && <div className="muted" style={{ fontSize: 12.5, marginTop: 8 }}>Tap the tank to open its component schedule and full detail.</div>}
        {open && <div className="dgSched">
          {pins.map(p => (<div key={p.c.id} className="dgSchedRow" onClick={(e: any) => p.go(e)} title="Jump to this component's detail">
            <span className="dgNum" style={{ background: col(p.c.status) }}>{p.n}</span>
            <span style={{ flex: 1, minWidth: 0 }}>
              <span className="rowflex" style={{ justifyContent: "space-between", gap: 8 }}><b style={{ fontSize: 13 }}>{p.c.label}</b><span style={{ fontSize: 11, fontWeight: 800, color: col(p.c.status), textTransform: "uppercase", letterSpacing: ".04em", whiteSpace: "nowrap" }}>{DG_WORD[p.c.status]}</span></span>
              {p.c.make_model ? <span className="muted" style={{ fontSize: 12, display: "block" }}>{p.c.make_model}</span> : null}
              <span style={{ fontSize: 12.5, display: "block", marginTop: 1, fontWeight: p.c.status === "failed" || p.c.status === "overdue" ? 700 : 500, color: p.c.status === "failed" || p.c.status === "overdue" ? "#B91C1C" : p.c.status === "due_soon" ? "#B45309" : "inherit" }}>{p.c.action}</span>
              {p.c.action_detail ? <span className="muted" style={{ fontSize: 12, display: "block" }}>{String(p.c.action_detail).slice(0, 140)}</span> : null}
              {p.c.last_repair ? <span className="muted" style={{ fontSize: 12, display: "block" }}>Last repair {cmpD(p.c.last_repair.event_date)} — {String(p.c.last_repair.description || "").slice(0, 110)}</span> : null}
            </span>
          </div>))}
        </div>}
      </div>);
    })}
    {!tree.tanks.length && <div className="muted" style={{ fontSize: 13, marginTop: 8 }}>No tanks recorded at this facility yet — add the first tank below and its diagram, components and due dates appear here automatically.</div>}
  </div>);
}
// v147: live sync panel — leads, projects, work orders, inspections, proposals,
// notes & comments for this client, plus one merged activity timeline. All read
// live from the app on every open; nothing here is a static copy.
function CmpSyncPanel({ related }: any) {
  const toneC: Record<string, string> = { bad: "#B91C1C", ok: "#0E5C3A", warn: "#B45309", info: "#85958A" };
  const empty = !related.leads?.length && !related.jobs?.length && !related.proposals?.length && !related.notes?.length && !related.timeline?.length;
  return (<div style={{ borderTop: "1px solid var(--ds-line)", marginTop: 12, paddingTop: 10 }}>
    <div className="secLabel">Synced from the whole app — leads, proposals, projects, notes & comments</div>
    {empty && <div className="muted" style={{ fontSize: 13, marginTop: 6 }}>Nothing connected yet. The moment a lead, proposal, project, work order, inspection, note or comment exists anywhere in Workpile for this client, it shows up here automatically — always current.</div>}
    {(related.leads || []).length > 0 && <div style={{ marginTop: 8 }}><div className="muted" style={{ fontSize: 12, fontWeight: 700, textTransform: "uppercase", letterSpacing: ".05em" }}>Leads</div>
      {related.leads.map((l: any) => <div key={l.id} className="rowflex" style={{ justifyContent: "space-between", padding: "5px 0", fontSize: 13 }}><span style={{ cursor: "pointer", color: "#0E5C3A", fontWeight: 600 }} onClick={() => (window as any).wpOpenLead?.(l.id)}>{l.lead_no ? l.lead_no + " — " : ""}{l.service_requested}</span><span className="muted">{String(l.state || "").replaceAll("_", " ")}{l.est_value ? " · " + CMP_MONEY(l.est_value) : ""}{l.next_action ? " · next: " + l.next_action : ""}</span></div>)}
    </div>}
    {(related.jobs || []).length > 0 && <div style={{ marginTop: 10 }}><div className="muted" style={{ fontSize: 12, fontWeight: 700, textTransform: "uppercase", letterSpacing: ".05em" }}>Projects, work orders & inspections</div>
      {related.jobs.map((j: any) => <div key={j.id} style={{ padding: "5px 0" }}>
        <div className="rowflex" style={{ justifyContent: "space-between", fontSize: 13 }}><span style={{ cursor: "pointer", color: "#0E5C3A", fontWeight: 600 }} onClick={() => (window as any).wpOpenJob?.(j.id)}>{j.project_no} — {j.service_requested}</span><span className="muted" style={{ textTransform: "capitalize" }}>{String(j.stage || "").replaceAll("_", " ").toLowerCase()}</span></div>
        {(j.work_orders || []).map((w: any) => <div key={w.id} className="muted" style={{ fontSize: 12.5, padding: "2px 0 2px 14px" }}>Work order — {w.title} · <span style={{ textTransform: "capitalize" }}>{String(w.status || "").replaceAll("_", " ")}</span></div>)}
        {(j.inspections || []).map((i: any) => <div key={i.id} className="muted" style={{ fontSize: 12.5, padding: "2px 0 2px 14px" }}>Inspection — {i.title} · {i.status}{i.result ? " · " + String(i.result).replaceAll("_", " ") : ""}</div>)}
      </div>)}
    </div>}
    {(related.proposals || []).length > 0 && <div style={{ marginTop: 10 }}><div className="muted" style={{ fontSize: 12, fontWeight: 700, textTransform: "uppercase", letterSpacing: ".05em" }}>Proposals</div>
      {related.proposals.map((p: any) => <div key={p.id} className="rowflex" style={{ justifyContent: "space-between", padding: "5px 0", fontSize: 13 }}><span style={{ cursor: "pointer", color: "#0E5C3A", fontWeight: 600 }} onClick={() => (window as any).wpOpenLead?.(p.lead_id)}>Proposal {p.quote_no || "#" + p.number} — {CMP_MONEY(p.total)}</span><span className="muted" style={{ textTransform: "capitalize" }}>{p.status}</span></div>)}
    </div>}
    {(related.notes || []).length > 0 && <div style={{ marginTop: 10 }}><div className="muted" style={{ fontSize: 12, fontWeight: 700, textTransform: "uppercase", letterSpacing: ".05em" }}>Notes & comments</div>
      {related.notes.map((n: any) => <div key={n.id} style={{ padding: "5px 0", fontSize: 13 }}>{n.title ? <b>{n.title} — </b> : ""}{String(n.body || "").slice(0, 240)}<div className="muted" style={{ fontSize: 12 }}>{n.kind === "comment" ? "Comment" : "Note"} on {n.on_label}{n.user_name ? " · " + n.user_name : ""} · {cmpD(String(n.created_at || "").slice(0, 10))}</div></div>)}
    </div>}
    {(related.timeline || []).length > 0 && <div style={{ marginTop: 10 }}><div className="muted" style={{ fontSize: 12, fontWeight: 700, textTransform: "uppercase", letterSpacing: ".05em" }}>Latest activity at this facility</div>
      <div style={{ marginTop: 4 }}>{related.timeline.map((t: any, i: number) => <div key={i} className="rowflex" style={{ gap: 8, padding: "4px 0", fontSize: 13, alignItems: "flex-start" }}><span style={{ width: 8, height: 8, borderRadius: 99, background: toneC[t.tone] || toneC.info, marginTop: 5, flexShrink: 0 }} /><span style={{ flex: 1 }}>{t.text}{t.on_label ? <span className="muted"> · on {t.on_label}</span> : ""}</span><span className="muted" style={{ fontSize: 12, whiteSpace: "nowrap" }}>{cmpD(t.date)}</span></div>)}</div>
    </div>}
  </div>);
}
function CmpFacilityDetail({ facId, setMsg, canEdit }: any) {
  const [tree, setTree] = useState<any>(null);
  const [related, setRelated] = useState<any>(null);
  const [links, setLinks] = useState<any[]>([]);
  const [openTanks, setOpenTanks] = useState<Set<string>>(new Set());
  const toggleTank = (tid: string) => setOpenTanks(prev => { const n = new Set(prev); if (n.has(tid)) n.delete(tid); else n.add(tid); return n; });
  const jumpToComp = (tid: string, cid: string) => { setOpenTanks(prev => new Set(prev).add(tid)); setTimeout(() => document.getElementById("cmpc-" + cid)?.scrollIntoView({ behavior: "smooth", block: "start" }), 130); };
  const [rec, setRec] = useState<string | null>(null);
  const [tf, setTf] = useState<any>({ tank_type: "UST", standard_set: true });
  const [cf2, setCf2] = useState<any>({ comp_type: "sump" });
  const [clients, setClients] = useState<any[]>([]);
  const [xf, setXf] = useState<any>(null);
  const load = async () => { setTree(await api("/api/compliance/facilities/" + facId)); setRelated(await api("/api/compliance/facilities/" + facId + "/related").catch(() => null)); setLinks(await api("/api/compliance/links").catch(() => [])); api("/api/compliance/clients").then(setClients).catch(() => {}); };
  useEffect(() => { load().catch(() => {}); }, [facId]);
  if (!tree) return <div className="card">Loading…</div>;
  const post = async (p: string, body: any, ok: string) => { await api(p, { method: "POST", body }); setMsg(ok); setRec(null); load(); };
  const propose = async (o: any) => { const r = await api(`/api/compliance/obligations/${o.id}/propose`, { method: "POST", body: {} }); setMsg(`Proposal #${r.number} drafted for the additional work (${CMP_MONEY(r.total)}) on ${tree.client?.name}'s lead — review and send it from Proposals.`); load(); };
  const obActions = (o: any) => (<span className="rowflex" style={{ gap: 6, flexShrink: 0 }}>
    {canEdit && <button className="btn ghost small" onClick={() => setRec(rec === o.id ? null : o.id)}>Record</button>}
    {canEdit && (o.status === "failed" || o.status === "overdue") && <button className="btn small" onClick={() => propose(o)}>Propose fix</button>}
    {canEdit && <button className="btn ghost small" title={o.waived ? "Remove waiver" : "Waive (audited)"} onClick={async () => { const reason = o.waived ? "" : (prompt("Waive " + o.name + " — reason (audited):") || ""); if (!o.waived && !reason) return; await api("/api/compliance/obligations/" + o.id, { method: "PATCH", body: { waived: !o.waived, reason } }); setMsg(o.waived ? "Waiver removed." : "Requirement waived."); load(); }}>{o.waived ? "Unwaive" : "Waive"}</button>}
  </span>);
  const obLine = (o: any) => (<div key={o.id}><div className="rowflex" style={{ justifyContent: "space-between", gap: 8, padding: "6px 0" }}><span style={{ fontSize: 13 }}>{o.name} <span className="muted">· {o.citation} · every {o.cycle_months} mo · last {cmpD(o.last_done)} · next <b>{cmpD(o.next_due)}</b></span></span><span className="rowflex" style={{ gap: 8 }}><CmpChip status={o.status} />{obActions(o)}</span></div>{links.filter(l => l.obligation_id === o.id).map(l => <div key={l.id} style={{ padding: "2px 0 6px" }}><CmpStageLine stage={l.stage} />{l.project_no && <span style={{ fontSize: 12.5, color: "#0E5C3A", fontWeight: 700, cursor: "pointer", marginLeft: 8 }} onClick={() => (window as any).wpOpenJob?.(l.job_id)}>{l.project_no} ↗</span>}</div>)}{rec === o.id && <CmpRecordForm title={"Record — " + o.name} onSave={(body: any) => post("/api/compliance/events", { ...body, obligation_id: o.id, component_id: o.component_id || undefined, event_type: "test" }, "Result recorded — the due date rolled forward.")} />}</div>);
  return (<div className="card">
    <div className="rowflex" style={{ justifyContent: "space-between", alignItems: "flex-start" }}><div><b style={{ fontSize: 18 }}>{tree.name}</b><div className="muted" style={{ fontSize: 13, marginTop: 2 }}>{tree.client?.name} · {tree.address} {tree.city} · {tree.county} County · {tree.jurisdictions} · PBS {tree.pbs_id || "—"}</div></div><span style={{ textAlign: "right" }}><div style={{ fontSize: 24, fontWeight: 800 }}>{tree.compliance_pct}%</div><div className="muted" style={{ fontSize: 12 }}>compliant</div></span></div>
    <div className="rowflex" style={{ gap: 8, marginTop: 10, flexWrap: "wrap" }}><button className="btn ghost small" onClick={() => window.open("/api/compliance/facilities/" + facId + "/packet")}>Audit packet</button>{canEdit && <button className="btn ghost small" onClick={async () => { const r = await api(`/api/compliance/facilities/${facId}/portal-link`, { method: "POST", body: {} }); prompt("Client portal link (read-only, no pricing):", r.url); }}>Client portal link</button>}</div>
    <div style={{ borderTop: "1px solid var(--ds-line)", marginTop: 12, paddingTop: 10 }}>
      <div className="rowflex" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}><div className="secLabel">Client — who holds this facility</div>{canEdit && !xf && <button className="btn ghost small" onClick={() => setXf({ client_id: "", date: new Date().toISOString().slice(0, 10), note: "" })}>Transfer to another client</button>}</div>
      {(tree.client_history || []).map((h: any) => <div key={h.id} className="rowflex" style={{ gap: 8, padding: "4px 0", fontSize: 13, flexWrap: "wrap" }}><b>{h.client_name}</b><span className="muted">{cmpD(h.from_date)} — {h.current ? "present" : cmpD(h.to_date)}</span>{h.current && <span style={{ fontSize: 11, fontWeight: 800, color: "#0E5C3A", textTransform: "uppercase", letterSpacing: ".04em" }}>Current</span>}{h.note ? <span className="muted">· {h.note}</span> : null}</div>)}
      {xf && <div className="rowflex" style={{ gap: 6, flexWrap: "wrap", marginTop: 8 }}>
        <select style={{ width: 260 }} value={xf.client_id} onChange={e => setXf({ ...xf, client_id: e.target.value })}><option value="">New client…</option>{clients.filter((c: any) => c.id !== tree.client?.id).map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
        <input type="date" style={{ width: 160 }} value={xf.date} onChange={e => setXf({ ...xf, date: e.target.value })} />
        <input placeholder="Note (e.g. property sold)" style={{ width: 240 }} value={xf.note} onChange={e => setXf({ ...xf, note: e.target.value })} />
        <button className="btn small" disabled={!xf.client_id} onClick={async () => { const r = await api(`/api/compliance/facilities/${facId}/transfer`, { method: "POST", body: xf }); setMsg(`Facility transferred to ${r.client_name} effective ${cmpD(r.effective)} — the full record carries over.`); setXf(null); load(); }}>Confirm transfer</button>
        <button className="btn ghost small" onClick={() => setXf(null)}>Cancel</button>
      </div>}
      <div className="muted" style={{ fontSize: 12.5, marginTop: 4 }}>The facility keeps one continuous record — tanks, due dates, tests, repairs and synced work stay put; only the holding client changes, and the transfer is written into the facility's history.</div>
    </div>
    <CmpDiagram tree={tree} openTanks={openTanks} onToggleTank={toggleTank} onJump={jumpToComp} />
    {(tree.facility_obligations || []).length > 0 && <div style={{ borderTop: "1px solid var(--ds-line)", marginTop: 12, paddingTop: 10 }}><div className="secLabel">Facility filings & renewals</div>{tree.facility_obligations.map(obLine)}</div>}
    {related && <CmpSyncPanel related={related} />}
    {tree.tanks.map((t: any) => (<div key={t.id} style={{ borderTop: "1px solid var(--ds-line)", marginTop: 14, paddingTop: 10 }}>
      <div className="rowflex" style={{ justifyContent: "space-between", cursor: "pointer" }} onClick={() => toggleTank(t.id)}><span className="rowflex" style={{ gap: 8, alignItems: "baseline" }}><span style={{ fontSize: 12, color: "#5B6B62" }}>{openTanks.has(t.id) ? "▾" : "▸"}</span><b style={{ fontSize: 15 }}>{t.label}</b></span><span className="muted" style={{ fontSize: 12.5 }}>{t.tank_type} · {Number(t.capacity_gal).toLocaleString()} gal · {t.product} · installed {cmpD(t.install_date)}</span></div>
      {openTanks.has(t.id) && t.components.map((c: any) => (<div key={c.id} id={"cmpc-" + c.id} style={{ marginTop: 8, scrollMarginTop: 80 }}>
        <div className="rowflex" style={{ justifyContent: "space-between" }}><span style={{ fontSize: 13.5, fontWeight: 600 }}>{c.label}{c.make_model ? <span className="muted" style={{ fontWeight: 400 }}> · {c.make_model}</span> : ""}</span>{canEdit && <span className="rowflex" style={{ gap: 6 }}><button className="btn ghost small" onClick={() => post("/api/compliance/events", { component_id: c.id, event_type: "repair", event_date: new Date().toISOString().slice(0, 10), description: prompt("Repair performed — describe the work:") || "" }, "Repair logged.")}>Log repair</button></span>}</div>
        {c.obligations.map(obLine)}
        {c.events.filter((e: any) => e.event_type === "repair").map((e: any) => <div key={e.id} className="muted" style={{ fontSize: 12.5, padding: "2px 0" }}>Repair {cmpD(e.event_date)} — {e.description}{e.job_id ? <> · <span style={{ color: "#0E5C3A", fontWeight: 600, cursor: "pointer" }} onClick={() => (window as any).wpOpenJob?.(e.job_id)}>open project</span></> : ""}</div>)}
      </div>))}
    </div>))}
    {canEdit && <div style={{ borderTop: "1px solid var(--ds-line)", marginTop: 14, paddingTop: 10 }}><div className="secLabel">Add tank / component</div>
      <div className="rowflex" style={{ gap: 6, flexWrap: "wrap", marginTop: 6 }}><input placeholder="Tank label (Tank 6 — …)" style={{ width: 200 }} value={tf.label || ""} onChange={e => setTf({ ...tf, label: e.target.value })} /><select style={{ width: 90 }} value={tf.tank_type} onChange={e => setTf({ ...tf, tank_type: e.target.value })}><option>UST</option><option>AST</option></select><input placeholder="Capacity gal" type="number" style={{ width: 110 }} value={tf.capacity_gal || ""} onChange={e => setTf({ ...tf, capacity_gal: e.target.value })} /><input placeholder="Product" style={{ width: 110 }} value={tf.product || ""} onChange={e => setTf({ ...tf, product: e.target.value })} /><label style={{ display: "inline-flex", gap: 5, alignItems: "center", fontSize: 12.5 }}><input type="checkbox" style={{ width: 15, height: 15 }} checked={!!tf.standard_set} onChange={e => setTf({ ...tf, standard_set: e.target.checked })} />Standard set</label><button className="btn small" onClick={() => tf.label && post("/api/compliance/tanks", { ...tf, facility_id: facId }, "Tank added with its obligations.")}>Add tank</button></div>
      <div className="rowflex" style={{ gap: 6, flexWrap: "wrap", marginTop: 8 }}><select style={{ width: 200 }} value={cf2.tank_id || ""} onChange={e => setCf2({ ...cf2, tank_id: e.target.value })}><option value="">Tank…</option>{tree.tanks.map((t: any) => <option key={t.id} value={t.id}>{t.label}</option>)}</select><select style={{ width: 150 }} value={cf2.comp_type} onChange={e => setCf2({ ...cf2, comp_type: e.target.value })}>{["sump", "catch_basin", "atg", "alld", "spill_bucket", "overfill", "cathodic", "sensor", "piping", "dispenser", "stp"].map(x => <option key={x} value={x}>{x.replace(/_/g, " ")}</option>)}</select><input placeholder="Label" style={{ width: 170 }} value={cf2.label || ""} onChange={e => setCf2({ ...cf2, label: e.target.value })} /><button className="btn small" onClick={() => cf2.tank_id && post("/api/compliance/components", cf2, "Component added with its obligations.")}>Add component</button>{tree.tanks[0] && <button className="btn ghost small" onClick={() => post(`/api/compliance/tanks/${tree.tanks[0].id}/standard-set`, {}, "Standard component set added to " + tree.tanks[0].label + ".")}>Standard set → first tank</button>}</div>
    </div>}
    <CmpDocs facId={facId} canEdit={canEdit} />
  </div>);
}

function CmpItems({ goFac }: any) {
  const [items, setItems] = useState<any[]>([]);
  const [clients, setClients] = useState<any[]>([]);
  const [f, setF] = useState<any>({});
  const load = async () => { const q = new URLSearchParams(); for (const k of ["client_id", "county", "jurisdiction", "status", "due_within", "q"]) if (f[k]) q.set(k, f[k]); setItems(await api("/api/compliance/obligations?" + q.toString())); };
  useEffect(() => { api("/api/compliance/clients").then(setClients).catch(() => {}); }, []);
  useEffect(() => { load().catch(() => {}); }, [f]);
  const dl = (t: string) => { window.open("/api/compliance/export?type=" + t); };
  const sel = (k: string, opts: [string, string][], ph: string) => <select style={{ width: 165 }} value={f[k] || ""} onChange={e => setF({ ...f, [k]: e.target.value })}><option value="">{ph}</option>{opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>;
  return (<div style={{ marginTop: 14 }}>
    <div className="cxToolbar">
      <input placeholder="Search client, facility, tank, test…" style={{ width: 230 }} value={f.q || ""} onChange={e => setF({ ...f, q: e.target.value })} />
      {sel("client_id", clients.map((c: any) => [c.id, c.name]), "All clients")}
      {sel("county", [["Suffolk", "Suffolk"], ["Nassau", "Nassau"], ["Queens", "Queens"], ["Kings", "Kings (Brooklyn)"], ["Westchester", "Westchester"], ["New York", "New York (Manhattan)"]], "All counties")}
      {sel("jurisdiction", [["NYSDEC PBS", "NYSDEC PBS"], ["FDNY", "FDNY"], ["County DOH", "County DOH"], ["NYC DEP", "NYC DEP"]], "All jurisdictions")}
      {sel("status", [["overdue", "Overdue"], ["failed", "Failed"], ["due_soon", "Due soon"], ["compliant", "Compliant"], ["waived", "Waived"]], "All statuses")}
      {sel("due_within", [["30", "Due in 30 days"], ["60", "Due in 60 days"], ["90", "Due in 90 days"], ["365", "Due in 12 months"]], "Any due date")}
      <span className="muted" style={{ fontSize: 12.5, fontVariantNumeric: "tabular-nums" }}>{items.length} shown</span>
      <span style={{ flex: 1 }} />
      <button className="btn ghost small" onClick={() => dl("register")}>Register CSV</button>
      <button className="btn ghost small" onClick={() => dl("overdue")}>Overdue CSV</button>
      <button className="btn ghost small" onClick={() => dl("lookahead")}>12-mo lookahead</button>
    </div>
    <div className="cxCard" style={{ marginTop: 12, padding: "6px 10px" }}><div style={{ overflowX: "auto" }}><table className="cxTable"><thead><tr><th>Requirement</th><th>Client · Facility</th><th>Tank · Component</th><th>Last done</th><th>Next due</th><th>Status</th></tr></thead><tbody>
      {items.map(o => <tr key={o.id} onClick={() => o.facility_id && goFac(o.facility_id)} style={{ cursor: "pointer" }}><td><b>{o.name}</b><div className="muted" style={{ fontSize: 12 }}>{o.citation} · every {o.cycle_months} mo</div></td><td>{o.client_name}<div className="muted" style={{ fontSize: 12 }}>{o.facility_name} · {o.county}</div></td><td>{o.tank_label}<div className="muted" style={{ fontSize: 12 }}>{o.component_label}</div></td><td style={{ fontVariantNumeric: "tabular-nums" }}>{cmpD(o.last_done)}</td><td style={{ fontVariantNumeric: "tabular-nums" }}><b>{cmpD(o.next_due)}</b></td><td><CmpChip status={o.status} /></td></tr>)}
      {!items.length && <tr><td colSpan={6} className="muted" style={{ padding: 14 }}>No items match these filters.</td></tr>}
    </tbody></table></div></div>
    <div className="muted" style={{ fontSize: 12.5, marginTop: 8 }}>Click any row to open the facility.</div>
  </div>);
}

function CmpProposals({ setMsg, canEdit }: any) {
  const [list, setList] = useState<any[]>([]);
  const [facs, setFacs] = useState<any[]>([]);
  const [gf, setGf] = useState("");
  const load = async () => { setList(await api("/api/compliance/proposals")); const ov = await api("/api/compliance/overview"); setFacs(ov.facilities); };
  useEffect(() => { load().catch(() => {}); }, []);
  const patch = async (id: string, body: any) => { await api("/api/compliance/proposals/" + id, { method: "PATCH", body }); load(); };
  return (<div style={{ marginTop: 14 }}>
    {canEdit && <div className="cxCard" style={{ marginBottom: 12 }}><div className="secLabel">Generate a three-year compliance proposal</div><div className="rowflex" style={{ gap: 8, marginTop: 6 }}><select style={{ width: 320 }} value={gf} onChange={e => setGf(e.target.value)}><option value="">Facility…</option>{facs.map((f: any) => <option key={f.id} value={f.id}>{f.client_name} — {f.name}</option>)}</select><button className="btn primary small" disabled={!gf} onClick={async () => { const p = await api("/api/compliance/proposals/generate", { method: "POST", body: { facility_id: gf } }); setMsg(`Proposal generated — required ${CMP_MONEY(p.totals.required)}, three-year total ${CMP_MONEY(p.totals.all)}.`); load(); }}>Generate from live obligations</button></div><p className="muted" style={{ fontSize: 12.5, marginTop: 6 }}>Every required test, inspection and filing for the next 36 months, priced from the price book — required and recommended kept separate.</p></div>}
    <CmpPropSettings canEdit={canEdit} setMsg={setMsg} />
    <CmpPriceBook canEdit={canEdit} />
    {list.map(p => (<div key={p.id} className="cxCard" style={{ marginBottom: 12 }}>
      <div className="rowflex" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}><div><b style={{ fontSize: 15.5, letterSpacing: "-0.01em" }}>{p.title}</b><div className="muted" style={{ fontSize: 12.5 }}>{p.client_name} · {p.facility_name} · {p.county} County · created {cmpD(String(p.created_at).slice(0, 10))}{p.sent_at ? ` · sent ${cmpD(String(p.sent_at).slice(0, 10))}` : ""}</div></div>
      <div className="rowflex" style={{ gap: 6 }}><button className="btn small ghost" onClick={() => window.open("/api/compliance/proposals/" + p.id + "/document")}>Document</button>{canEdit && p.status === "draft" && <><button className="btn small ghost" onClick={async () => { await api(`/api/compliance/proposals/${p.id}/refresh`, { method: "POST", body: {} }); setMsg("Draft refreshed at current prices and due dates."); load(); }}>Refresh</button><button className="btn small" onClick={async () => { const email = prompt("Send the proposal to (email):", p.client_email || ""); if (email === null) return; const r = await api(`/api/compliance/proposals/${p.id}/send`, { method: "POST", body: { email } }); setMsg(r.queued ? `Proposal sent to ${r.to} — the client link is live.` : "Proposal marked sent."); load(); }}>Send</button></>}{canEdit && p.status === "sent" && <><button className="btn small" onClick={() => patch(p.id, { status: "approved" })}>Mark approved</button><button className="btn small ghost" onClick={() => patch(p.id, { status: "declined" })}>Declined</button></>}<span className="cmpPill" data-s={p.status === "approved" ? "compliant" : p.status === "sent" ? "due_soon" : p.status === "declined" || p.status === "expired" ? "failed" : "waived"}><i />{p.status}</span></div></div>
      <div className="cxStatRow"><span className="cxStat"><b>{CMP_MONEY(p.totals.required)}</b><span>Required</span></span><span className="cxStat"><b>{CMP_MONEY(p.totals.recommended)}</b><span>Recommended</span></span><span className="cxStat"><b>{CMP_MONEY(p.totals.y1)}</b><span>Year 1</span></span><span className="cxStat"><b>{CMP_MONEY(p.totals.y2)}</b><span>Year 2</span></span><span className="cxStat"><b>{CMP_MONEY(p.totals.y3)}</b><span>Year 3</span></span><span className="cxStat"><b>{CMP_MONEY(p.totals.all)}</b><span>3-year total</span></span></div>
      {(["required", "recommended"] as const).map(sec => p.lines.filter((l: any) => l.section === sec).length > 0 && <div key={sec} style={{ marginTop: 10 }}><div className="secLabel">{sec === "required" ? "Required — regulation-driven" : "Recommended — optional"}</div>{p.lines.filter((l: any) => l.section === sec).map((l: any) => <div key={l.id} className="rowflex cxRow" style={{ justifyContent: "space-between", fontSize: 13 }}><span>{l.service} <span className="muted">· {l.scope} · {l.occurrences}× {CMP_MONEY(l.unit_price)} (Y1 {l.years.y1 || 0} / Y2 {l.years.y2 || 0} / Y3 {l.years.y3 || 0})</span></span><span className="rowflex" style={{ gap: 10 }}><b>{CMP_MONEY(l.line_total)}</b>{canEdit && p.status === "draft" && <button className="btn ghost small" onClick={() => patch(p.id, { remove_line: l.id })}>Remove</button>}</span></div>)}</div>)}
    </div>))}
    {!list.length && <div className="card muted" style={{ fontSize: 13 }}>No compliance proposals yet — generate one above.</div>}
  </div>);
}

function CmpPropSettings({ canEdit, setMsg }: any) {
  const [f, setF] = useState<any>(null);
  useEffect(() => { api("/api/compliance/settings").then(setF).catch(() => {}); }, []);
  if (!f) return null;
  return (<div className="card" style={{ marginBottom: 12 }}><div className="secLabel">Proposal template — cover note & terms (printed on every proposal document)</div><label className="f" style={{ marginTop: 6 }}>Cover note<textarea rows={2} value={f.cover_note || ""} onChange={e => setF({ ...f, cover_note: e.target.value })} placeholder="Default cover note is used when blank." /></label><label className="f" style={{ marginTop: 6 }}>Terms<textarea rows={2} value={f.proposal_terms || ""} onChange={e => setF({ ...f, proposal_terms: e.target.value })} placeholder="Default terms are used when blank." /></label>{canEdit && <button className="btn small" style={{ marginTop: 8 }} onClick={async () => { await api("/api/compliance/settings", { method: "PATCH", body: f }); setMsg("Proposal template saved."); }}>Save template</button>}</div>);
}

function CmpPriceBook({ canEdit }: any) {
  const [rows, setRows] = useState<any[]>([]);
  const [open, setOpen] = useState(false);
  const load = async () => setRows(await api("/api/compliance/price-book"));
  useEffect(() => { load().catch(() => {}); }, []);
  if (!rows.length) return null;
  return (<div className="card" style={{ marginBottom: 12 }}><div className="rowflex" style={{ justifyContent: "space-between" }}><div className="secLabel">Price book — proposal pricing</div><button className="btn ghost small" onClick={() => setOpen(!open)}>{open ? "Hide" : "Edit prices"}</button></div>
    {open && <div style={{ marginTop: 8 }}>{rows.map(r => <div key={r.id} className="rowflex" style={{ justifyContent: "space-between", padding: "5px 0", borderBottom: "1px solid var(--ds-line)", fontSize: 13 }}><span>{r.label} <span className="muted">· {r.unit} · {r.kind}</span></span>{canEdit ? <span className="rowflex" style={{ gap: 6 }}>$<input type="number" style={{ width: 90 }} defaultValue={r.unit_price} id={"pb_" + r.id} /><button className="btn ghost small" onClick={async () => { const v = (document.getElementById("pb_" + r.id) as HTMLInputElement).value; await api("/api/compliance/price-book/" + r.id, { method: "PATCH", body: { unit_price: Number(v) } }); load(); }}>Save</button></span> : <b>{CMP_MONEY(r.unit_price)}</b>}</div>)}</div>}
  </div>);
}

function CmpChecklists({ setMsg, canEdit }: any) {
  const [data, setData] = useState<any>({ templates: [], runs: [] });
  const [facs, setFacs] = useState<any[]>([]);
  const [run, setRun] = useState<any>(null);
  const [marks, setMarks] = useState<Record<number, string>>({});
  const load = async () => { setData(await api("/api/compliance/checklists")); const ov = await api("/api/compliance/overview"); setFacs(ov.facilities); };
  useEffect(() => { load().catch(() => {}); }, []);
  const tpl = run ? data.templates.find((t: any) => t.id === run.template_id) : null;
  const [editT, setEditT] = useState<string | null>(null);
  const [ef, setEf] = useState<any>({});
  return (<div style={{ marginTop: 14 }}>
    {editT && (() => { const t = data.templates.find((x: any) => x.id === editT); if (!t) return null; return <div className="card" style={{ marginBottom: 12 }}><div className="secLabel">Edit template — saving creates version {(t.version || 1) + 1}</div><div className="formgrid"><label className="f">Name<input defaultValue={t.name} id="et_name" /></label><label className="f">Category<input defaultValue={t.category} id="et_cat" /></label></div><label className="f" style={{ marginTop: 8 }}>Checkpoints — one per line<textarea rows={7} defaultValue={(t.items || []).join("\n")} id="et_items" /></label><div className="rowflex" style={{ gap: 8, marginTop: 8 }}><button className="btn primary small" onClick={async () => { await api("/api/compliance/checklists/templates/" + t.id, { method: "PATCH", body: { name: (document.getElementById("et_name") as HTMLInputElement).value, category: (document.getElementById("et_cat") as HTMLInputElement).value, items: (document.getElementById("et_items") as HTMLTextAreaElement).value } }); setMsg("Template updated."); setEditT(null); load(); }}>Save new version</button><button className="btn ghost small" onClick={() => setEditT(null)}>Cancel</button></div></div>; })()}
    {!run && <div className="card"><div className="secLabel">Start a checklist</div><div style={{ display: "grid", gap: 8, marginTop: 8 }}>{data.templates.map((t: any) => <div key={t.id} className="rowflex" style={{ justifyContent: "space-between", padding: "7px 0", borderBottom: "1px solid var(--ds-line)" }}><span style={{ fontSize: 13.5 }}><b>{t.name}</b> <span className="muted">· {t.category} · {t.items.length} checkpoints · v{t.version}</span></span><span className="rowflex" style={{ gap: 6 }}>{canEdit && <button className="btn ghost small" onClick={() => setEditT(editT === t.id ? null : t.id)}>Edit</button>}{canEdit && <button className="btn small" onClick={() => { setRun({ template_id: t.id, facility_id: facs[0]?.id || "" }); setMarks({}); }}>Start</button>}</span></div>)}</div></div>}
    {run && tpl && <div className="card"><div className="rowflex" style={{ justifyContent: "space-between" }}><b>{tpl.name}</b><select style={{ width: 300 }} value={run.facility_id} onChange={e => setRun({ ...run, facility_id: e.target.value })}>{facs.map((f: any) => <option key={f.id} value={f.id}>{f.client_name} — {f.name}</option>)}</select></div>
      {tpl.items.map((it: string, i: number) => <div key={i} className="rowflex" style={{ justifyContent: "space-between", padding: "7px 0", borderBottom: "1px solid var(--ds-line)", fontSize: 13.5 }}><span>{i + 1}. {it}</span><span className="rowflex" style={{ gap: 5 }}>{["pass", "fail", "na"].map(m => <button key={m} className={"cxMark" + (marks[i] === m ? " on-" + m : "")} onClick={() => setMarks({ ...marks, [i]: m })}>{m === "na" ? "N/A" : m[0].toUpperCase() + m.slice(1)}</button>)}</span></div>)}
      <div className="rowflex" style={{ gap: 8, marginTop: 12 }}><button className="btn primary small" onClick={async () => { const r = await api("/api/compliance/checklists/runs", { method: "POST", body: { template_id: run.template_id, facility_id: run.facility_id, answers: tpl.items.map((_: any, i: number) => marks[i] || "na") } }); setMsg(`Checklist filed — ${r.failed_items} failed item${r.failed_items === 1 ? "" : "s"}, and an inspection event was written to the facility record.`); setRun(null); load(); }}>File checklist</button><button className="btn ghost small" onClick={() => setRun(null)}>Cancel</button></div></div>}
    {canEdit && <CmpNewTemplate setMsg={setMsg} reload={load} />}
    <div className="card" style={{ marginTop: 12 }}><div className="secLabel">Recent completed checklists</div>{data.runs.length ? data.runs.map((r: any) => <div key={r.id} className="rowflex" style={{ justifyContent: "space-between", padding: "6px 0", borderBottom: "1px solid var(--ds-line)", fontSize: 13 }}><span><b>{r.template_name}</b> · {r.facility_name}</span><span className="muted">{cmpD(String(r.created_at).slice(0, 10))} · {r.failed_items ? <span style={{ color: "#B91C1C", fontWeight: 700 }}>{r.failed_items} failed</span> : "all passed"}</span></div>) : <div className="muted" style={{ fontSize: 13 }}>None filed yet.</div>}</div>
  </div>);
}

function CmpNewTemplate({ setMsg, reload }: any) {
  const [f, setF] = useState<any>({});
  const [open, setOpen] = useState(false);
  if (!open) return <div style={{ marginTop: 12 }}><button className="btn ghost small" onClick={() => setOpen(true)}>+ New checklist template</button></div>;
  return (<div className="card" style={{ marginTop: 12 }}><div className="secLabel">New checklist template</div><div className="formgrid"><label className="f">Name<input value={f.name || ""} onChange={e => setF({ ...f, name: e.target.value })} /></label><label className="f">Category<input value={f.category || ""} onChange={e => setF({ ...f, category: e.target.value })} placeholder="Testing / Inspection / Maintenance" /></label></div><label className="f" style={{ marginTop: 8 }}>Checkpoints — one per line<textarea rows={6} value={f.items || ""} onChange={e => setF({ ...f, items: e.target.value })} /></label><div className="rowflex" style={{ gap: 8, marginTop: 8 }}><button className="btn primary small" onClick={async () => { if (!f.name || !f.items) return; await api("/api/compliance/checklists/templates", { method: "POST", body: f }); setMsg("Checklist template added."); setOpen(false); reload(); }}>Save template</button><button className="btn ghost small" onClick={() => setOpen(false)}>Cancel</button></div></div>);
}

function CmpExtract({ setMsg, canEdit }: any) {
  const [text, setText] = useState("");
  const [label, setLabel] = useState("");
  const [queue, setQueue] = useState<any[]>([]);
  const [facs, setFacs] = useState<any[]>([]);
  const [pick, setPick] = useState<Record<string, string>>({});
  const [scanning, setScanning] = useState(false);
  const load = async () => { setQueue(await api("/api/compliance/extractions")); const ov = await api("/api/compliance/overview"); setFacs(ov.facilities); };
  useEffect(() => { load().catch(() => {}); }, []);
  const fld = (l: string, v: any, c?: number) => v ? <div style={{ fontSize: 13 }}><span className="muted">{l}: </span><b>{String(v)}</b>{c !== undefined && <span className="muted"> · {c}%</span>}</div> : null;
  const act = async (id: string, a: string, fid?: string) => { try { await api(`/api/compliance/extractions/${id}/${a}`, { method: "POST", body: fid ? { facility_id: fid } : {} }); setMsg(a === "approve" ? "Approved and written to the compliance record." : "Discarded."); } catch (e: any) { setMsg("Could not approve: " + (e.message || "pick a facility first.")); } load(); };
  return (<div style={{ marginTop: 14 }}>
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(340px,1fr))", gap: 12 }}>
      <div className="cxCard"><div className="secLabel">Scan everything already in Workpile</div><p className="muted" style={{ fontSize: 13 }}>Projects, work orders, their notes and comments, proposals and inspections are scanned for compliance facts — test results, repairs, dates. Every find lands in the review queue below with the exact source text as proof. Nothing is written until you approve it.</p>{canEdit && <button className="btn primary" disabled={scanning} onClick={async () => { setScanning(true); try { const r = await api("/api/compliance/scan", { method: "POST", body: {} }); setMsg(`Scan complete — ${r.found} new compliance fact${r.found === 1 ? "" : "s"} found in your projects, work orders and proposals${r.skipped ? `, ${r.skipped} already queued` : ""}. Review them below.`); load(); } finally { setScanning(false); } }}>{scanning ? "Scanning…" : "Scan workspace data"}</button>}</div>
      <div className="cxCard"><div className="secLabel">Extract from a pasted document</div><input placeholder="Source label (e.g. Harbor Point proposal 2026)" value={label} onChange={e => setLabel(e.target.value)} style={{ margin: "6px 0" }} /><textarea rows={6} value={text} onChange={e => setText(e.target.value)} placeholder={"Paste a proposal, scope or tracker text — client, facility, tanks and priced services are extracted into the review queue."} style={{ width: "100%" }} />{canEdit && <button className="btn primary" style={{ marginTop: 8 }} disabled={text.trim().length < 20} onClick={async () => { await api("/api/compliance/extract", { method: "POST", body: { text, source_label: label } }); setText(""); setLabel(""); setMsg("Extracted into the review queue."); load(); }}>Extract</button>}</div>
    </div>
    <div className="secLabel" style={{ marginTop: 16 }}>Review queue — {queue.filter(x => x.status === "pending").length} waiting</div>
    {queue.map(ex => { const d = ex.extracted || {}; const isSig = d.kind === "signal"; return (<div key={ex.id} className="cxCard" style={{ marginTop: 10, opacity: ex.status === "pending" ? 1 : 0.65 }}>
      <div className="rowflex" style={{ justifyContent: "space-between" }}><b style={{ fontSize: 13.5 }}>{ex.source_label}</b><span className="chip">{ex.status}</span></div>
      {isSig ? (<div style={{ marginTop: 8 }}>
        <div style={{ fontSize: 13 }}><b>{d.signal}</b>{d.result ? ` — ${d.result}` : ""}{d.event_type === "repair" ? " (repair)" : ""} · {cmpD(d.date)}{d.tank_ref ? ` · ${d.tank_ref}` : ""}{d.client_name ? ` · ${d.client_name}` : ""}</div>
        <div style={{ background: "var(--ds-hover)", borderLeft: "3px solid #0E5C3A", padding: "8px 10px", borderRadius: "0 8px 8px 0", fontSize: 13, marginTop: 6 }}><span className="muted" style={{ fontSize: 11.5 }}>PROOF — {d.source?.label} ({d.source?.field})</span><div style={{ fontStyle: "italic", marginTop: 2 }}>“{d.snippet}”</div></div>
        {ex.status === "pending" && canEdit && <div className="rowflex" style={{ gap: 8, marginTop: 8 }}>{!d.facility_id && <select style={{ width: 280 }} value={pick[ex.id] || ""} onChange={e => setPick({ ...pick, [ex.id]: e.target.value })}><option value="">Which facility does this belong to?</option>{facs.map((f: any) => <option key={f.id} value={f.id}>{f.client_name} — {f.name}</option>)}</select>}<button className="btn primary small" onClick={() => act(ex.id, "approve", d.facility_id || pick[ex.id])}>Approve — record it</button><button className="btn ghost small" onClick={() => act(ex.id, "reject")}>Discard</button></div>}
      </div>) : (<div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))", gap: 4, marginTop: 8 }}>{fld("Client", d.client_name, d.confidence?.client_name)}{fld("Facility", d.facility_name, d.confidence?.facility_name)}{fld("County", d.county, d.confidence?.county)}{fld("PBS ID", d.pbs_id, d.confidence?.pbs_id)}</div>
        {(d.tanks || []).map((t: any, i: number) => <div key={i} style={{ fontSize: 13 }}>{t.label} — {t.tank_type}, {Number(t.capacity_gal).toLocaleString()} gal</div>)}
        {(d.services || []).map((sv: any, i: number) => <div key={i} style={{ fontSize: 13 }}>{sv.name} — {CMP_MONEY(sv.price)} <span className="muted">({sv.section})</span></div>)}
        {ex.status === "pending" && canEdit && <div className="rowflex" style={{ gap: 8, marginTop: 8 }}><button className="btn primary small" onClick={() => act(ex.id, "approve")}>Approve — create records</button><button className="btn ghost small" onClick={() => act(ex.id, "reject")}>Discard</button></div>}
      </div>)}
    </div>); })}
    {!queue.length && <div className="card muted" style={{ marginTop: 10, fontSize: 13 }}>Queue is empty — run a scan or paste a document.</div>}
  </div>);
}

function App() {
  useEffect(() => { const h = (e: KeyboardEvent) => { if (e.key !== "Escape") return; const wraps = document.querySelectorAll(".modalWrap"); const last = wraps[wraps.length - 1] as HTMLElement | undefined; if (!last) return; const btns = Array.from(last.querySelectorAll("button")); const closer = btns.find(b => (b.textContent || "").includes("✕")); if (closer) (closer as HTMLButtonElement).click(); }; window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h); }, []);
  const [user, setUser] = useState<any>(null); const [login, setLogin] = useState({ email: "", password: "" }); const [err, setErr] = useState("");
  const [agendaItem, setAgendaItem] = useState<any>(null);
  useEffect(() => { const h = (e: any) => setAgendaItem(e.detail || null); window.addEventListener("wp-agenda", h); return () => window.removeEventListener("wp-agenda", h); }, []);
  const [nav, setNav] = useState<Nav>(() => ({ view: typeof location !== "undefined" && location.pathname.startsWith("/app/compliance") ? "compliance" : "queue" })); const [agentOpen, setAgentOpen] = useState(false); const [agentFocus, setAgentFocus] = useState("");
  useEffect(() => { const h = (e: any) => { setAgentFocus(e.detail?.executionId || ""); setAgentOpen(true); }; window.addEventListener("wp-agent", h); return () => window.removeEventListener("wp-agent", h); }, []);
const [users, setUsers] = useState<any[]>([]); const [priceBook, setPriceBook] = useState<any[]>([]);
const [sb, setSb] = useState(() => localStorage.getItem("wp_sb") || "open"); const [mOpen, setMOpen] = useState(false); const [openMenu, setOpenMenu] = useState(""); const [menuPos, setMenuPos] = useState({ left: 0, top: 0 });
  const [notifs, setNotifs] = useState<any[]>([]); const [unread, setUnread] = useState(0); const [bellOpen, setBellOpen] = useState(false);
  const [alertPops, setAlertPops] = useState<any[]>([]); const seenNotifs = useRef<Set<string> | null>(null);
  const [popsOn, setPopsOn] = useState(() => { try { return localStorage.getItem("wp_pops") !== "off"; } catch { return true; } }); const popsOnRef = useRef(popsOn); popsOnRef.current = popsOn;
  const openNotif = async (n: any) => { await api(`/api/notifications/${n.id}/read`, { method: "POST", body: {} }).catch(() => {}); setUnread(u => Math.max(0, u - (n.read_at ? 0 : 1))); setNotifs(ns => ns.map(x => x.id === n.id ? { ...x, read_at: x.read_at || "now" } : x)); setAlertPops(p => p.filter(x => x.id !== n.id)); const et = n.entity_type || (n.lead_id ? "lead" : null); const eid = n.entity_id || n.lead_id; setBellOpen(false); const typ = String(n.type || ""); if (et === "job" && eid) setJobOpen(eid); else if (et === "account" && eid) setCustOpen(eid); else if (et === "ops" || typ.includes("timesheet") || typ.includes("field_report")) go({ view: "ops" }); else if (et === "inbox") go({ view: "inbox" }); else if (typ.startsWith("approval")) go({ view: "approvals" }); else if (typ === "job.mention" && eid) setJobOpen(eid); else if (et === "lead" && eid) openLead(eid); else if (n.lead_id) openLead(n.lead_id); else go({ view: "home" }); }; const [verifyMsg, setVerifyMsg] = useState("");
  const [profOpen, setProfOpen] = useState(false);
  const [fieldOn, setFieldOn] = useState<boolean>(() => { try { const v = localStorage.getItem("wp_field"); if (v !== null) return v === "1"; return window.innerWidth <= 820; } catch { return false; } });
  const [navOpen, setNavOpen] = useState<any>(() => { try { return JSON.parse(localStorage.getItem("wp_nav_groups") || "{}"); } catch { return {}; } });
  const toggleGroup = (g: string) => { const n = { ...navOpen, [g]: navOpen[g] === false ? true : false }; setNavOpen(n); try { localStorage.setItem("wp_nav_groups", JSON.stringify(n)); } catch {} };
const [pending, setPending] = useState(0); const [creating, setCreating] = useState(false); const [leadId, setLeadId] = useState<string | null>(null); const [tick, setTick] = useState(0);
  const [palOpen, setPalOpen] = useState(false); const [helpOpen, setHelpOpen] = useState(false); const [jobOpen, setJobOpen] = useState<string | null>(null); const [ltOpen, setLtOpen] = useState(false); const [custOpen, setCustOpen] = useState<string | null>(null);
  useEffect(() => { if (!leadId && !jobOpen && !custOpen) window.dispatchEvent(new Event("wp-refresh")); }, [leadId, jobOpen, custOpen]);
  const [appMode, setAppMode] = useState(() => localStorage.getItem("wp_app") || "all"); const [favs, setFavs] = useState<any[]>([]); const [tabSignal, setTabSignal] = useState<any>(null);
  const [theme, setTheme] = useState(() => localStorage.getItem("wp_theme") || "light");
  useEffect(() => { document.documentElement.dataset.theme = theme; localStorage.setItem("wp_theme", theme); }, [theme]);
  useEffect(() => { if (user && "serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {}); }, [user?.id]);
  useEffect(() => { (window as any).wpLogTime = () => setLtOpen(true); (window as any).wpOpenJob = (id: string) => setJobOpen(id); (window as any).wpOpenLead = (id: string) => openLead(id); (window as any).wpOpenInboxItem = (id: string) => { try { localStorage.setItem("wp_open_inbox", id); } catch {} setNav({ view: "inbox" }); }; (window as any).wpOpenAccount = (id: string) => setCustOpen(id); (window as any).wpGoTab = (view: string, tab: string) => { setTabSignal({ view, tab, n: Date.now() }); go({ view }); }; }, []);
  useEffect(() => { localStorage.setItem("wp_app", appMode); }, [appMode]);
  useEffect(() => { if (user) api("/api/favorites").then(setFavs).catch(() => {}); }, [user, tick]);
  const openLead = (id: string) => { setLeadId(id); try { const r = JSON.parse(localStorage.getItem("wp_recent") || "[]").filter((x: string) => x !== id); r.unshift(id); localStorage.setItem("wp_recent", JSON.stringify(r.slice(0, 6))); } catch {} };
  useEffect(() => { if (!user) return; let gAt = 0;
    const h = (e: KeyboardEvent) => { const t = e.target as HTMLElement; const typing = t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable);
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setPalOpen(o => !o); return; }
      if (typing || palOpen) return;
      if (e.key === "Escape") { setHelpOpen(false); return; }
      if (e.key === "?" || (e.key === "/" && e.shiftKey)) { setHelpOpen(o => !o); return; }
      if (e.key === "/") { e.preventDefault(); setPalOpen(true); return; }
      if (e.key.toLowerCase() === "t") { setLtOpen(true); return; }
      if (e.key.toLowerCase() === "n") { setCreating(true); return; }
      if (e.key.toLowerCase() === "g") { gAt = Date.now(); return; }
      if (gAt && Date.now() - gAt < 900) { const m: Record<string, string> = { m: "myday", d: "dashboard", p: "pulse", l: "leads", a: "approvals", r: "reports", s: "settings", b: "billing", q: "queue", j: "projects" }; const v = m[e.key.toLowerCase()]; if (v) { setNav({ view: v }); gAt = 0; } }
    };
    window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h); }, [user, palOpen]);
  const [workspaces, setWorkspaces] = useState<any[]>([]); const [newWs, setNewWs] = useState("");
  useEffect(() => { if (user) api("/api/workspaces").then(r => setWorkspaces(r.workspaces || [])).catch(() => {}); }, [user?.id]);
  const [bill, setBill] = useState<any>(null);
  useEffect(() => { if (user) api("/api/billing").then(setBill).catch(() => {}); }, [user?.workspace_id]);
  useEffect(() => { api("/api/auth/me").then(r => { setUser(r.user); setWorkspaces(r.workspaces || []); }).catch(() => {}); }, []);
  useEffect(() => { syncOffline(); const on = () => syncOffline(); window.addEventListener("online", on); return () => window.removeEventListener("online", on); }, []);
  useEffect(() => { if (user) api("/api/notifications").then(r => { setNotifs(r.notifications); setUnread(r.unread); if (seenNotifs.current === null) { seenNotifs.current = new Set((r.notifications || []).map((n: any) => n.id)); } else { const fresh = (r.notifications || []).filter((n: any) => !n.read_at && !seenNotifs.current!.has(n.id)); fresh.forEach((n: any) => seenNotifs.current!.add(n.id)); const imp = fresh.filter((n: any) => NOTIF_IMPORTANT.has(n.type)); if (imp.length && popsOnRef.current) setAlertPops(p => [...imp.slice().reverse(), ...p].slice(0, 3)); } }).catch(() => {}); }, [user, tick]);
  useLive(() => setTick(t => t + 1));
  useEffect(() => { if (user) { api("/api/users").then(setUsers).catch(() => {}); api("/api/price-book").then(setPriceBook).catch(() => {}); api("/api/approvals").then(r => setPending(r.length)).catch(() => {}); } }, [user, tick]);
  useEffect(() => { if (!openMenu) return; const close = () => setOpenMenu(""); const key = (e: KeyboardEvent) => { if (e.key === "Escape") close(); }; window.addEventListener("scroll", close, true); window.addEventListener("resize", close); window.addEventListener("keydown", key); return () => { window.removeEventListener("scroll", close, true); window.removeEventListener("resize", close); window.removeEventListener("keydown", key); }; }, [openMenu ]);
  const go = (n: Nav) => setNav(n);
  if (!user) return <Landing onAuth={(u: any) => { setUser(u); }} />;
  if (fieldOn && !user.workspace_suspended) return <FieldShell user={user} onExit={(v?: string) => { setFieldOn(false); try { localStorage.setItem("wp_field", "0"); } catch { } if (v) setNav({ view: v }); }} />;
  const APPS: Record<string, string[]> = { sales: ["queue", "myday", "dashboard", "pulse", "leads", "proposals", "projects", "customers", "campaigns", "planner", "library", "reports", "approvals", "ai", "inbox"], ops: ["queue", "projects", "ops", "integrity", "planner", "leads", "proposals", "inbox", "library", "handoffs", "imports", "demand"], marketing: ["dashboard", "campaigns", "leads", "customers", "proposals", "imports", "demand", "reports", "library"] };
  const VIEW_MODULE: Record<string, string> = { copilot: "automations", dashboard: "home", home: "home", queue: "queue", myday: "myday", inbox: "inbox", tasks: "tasks", calendar: "schedule", leads: "leads", customers: "customers", people: "customers", proposals: "proposals", approvals: "approvals", jobs: "jobs", projects: "jobs", schedule: "schedule", ops: "ops", integrity: "ops", compliance: "compliance", campaigns: "campaigns", opportunities: "opportunities", demand: "demand", pulse: "pulse", handoffs: "handoffs", library: "library", notes: "library", files: "library", imports: "import", import: "import", reports: "reports", ai: "automations", automations: "automations", settings: "settings" };
  const modLvl = (v: string) => { const mods = user?.permissions?.modules || {}; if (v === "planner") { const t = mods.tasks ?? "edit", s = mods.schedule ?? "edit"; return (t === "none" && s === "none") ? "none" : (t === "edit" || s === "edit") ? "edit" : "view"; } const mod = VIEW_MODULE[v]; if (!mod) return "edit"; return (mods[mod] ?? "edit") as string; };
  const viewOK = modLvl(nav.view) !== "none" || ["settings", "billing", "admin"].includes(nav.view);
  const inApp = (v: string) => (appMode === "all" || (APPS[appMode] || []).includes(v) || ["settings", "billing", "admin"].includes(v)) && modLvl(v) !== "none";
  const NavB = ({ v, children, cnt, short, onGo }: any) => !inApp(v) ? null : <button className={nav.view === v ? "on" : ""} title={children} onClick={() => { if (onGo) onGo(); else go({ view: v }); setMOpen(false); }}><span className="nshort">{short}</span><span className="nlab">{children}</span>{cnt ? <span className="cnt">{cnt}</span> : null}</button>;
  const toggleSb = () => { const next = sb === "rail" ? "open" : "rail"; setSb(next); localStorage.setItem("wp_sb", next); };
  const NavGroup = ({ id, label, children }: any) => sb === "rail"
    ? <div className="navGroupRail">{children}</div>
    : (<div className="navSection"><button className="navGroupBtn" onClick={() => toggleGroup(id)}><span>{label}</span><span className="navChev">{navOpen[id] === false ? "▸" : "▾"}</span></button>{navOpen[id] !== false && <div className="navItems">{children}</div>}</div>);
  // v82: top-bar navigation — the SAME nav model as the sidebar, rendered as
  // a fixed top bar with category dropdowns when the workspace chooses it.
  const topNav = (user as any).nav_layout === "topbar";
  const NAV_MODEL: any[] = [
    { id: "work", label: "Work", items: [{ v: "dashboard", short: "🏠", label: "Home" }, { v: "queue", short: "🗂", label: "Work Queue" }, { v: "myday", short: "☀", label: "My Day" }, { v: "inbox", short: "💬", label: "Inbox" }, { v: "planner", short: "checksq", label: "Tasks", tab: "tasks" }] },
    { id: "pipe", label: "Pipeline", items: [{ v: "leads", short: "target", label: "Leads" }, { v: "customers", short: "👥", label: "Customers" }, { v: "proposals", short: "📄", label: "Proposals" }, { v: "approvals", short: "🖊", label: "Approvals", cnt: pending || undefined }, { v: "opportunities", short: "💼", label: "Opportunities" }] },
    { id: "ops", label: "Operations", items: [{ v: "projects", short: "🔧", label: "Projects" }, { v: "planner", short: "🗓", label: "Schedule", tab: "calendar" }, { v: "ops", short: "🖥", label: "Ops Console" }, { v: "integrity", short: "🛡", label: "Integrity Center" }, { v: "compliance", short: "🛡", label: "Compliance" }] },
    { id: "growth", label: "Growth", items: [{ v: "campaigns", short: "📣", label: "Campaigns" }, { v: "demand", short: "🔍", label: "Demand Gap" }, { v: "pulse", short: "📊", label: "Pulse" }, { v: "handoffs", short: "🤝", label: "Handoffs" }, { v: "library", short: "📚", label: "Library" }, { v: "imports", short: "📥", label: "Import CSV" }] },
    { id: "insights", label: "Insights", items: [{ v: "reports", short: "📈", label: "Reports" }] },
    { id: "system", label: "System", items: [{ v: "copilot", short: "✦", label: "Copilot" }, { v: "ai", short: "🤖", label: "Automations" }, { v: "settings", short: "⚙", label: "Settings" }, ...(user.is_platform_admin ? [{ v: "admin", short: "🛡", label: "Platform Admin" }] : [])] },
  ];
  const topNavEl = (<>{openMenu && <div className="tnScrim" onClick={() => setOpenMenu("")} />}<header className="topnav"><div className="tnBrand"><Logo /></div><span className="tnBrandDiv" /><nav className="tnGroups">{NAV_MODEL.map(g => { const items = g.items.filter((it: any) => inApp(it.v)); if (!items.length) return null; const active = items.some((it: any) => nav.view === it.v); return (<div key={g.id} className="tnGroup"><button className={`tnBtn ${active ? "on" : ""} ${openMenu === g.id ? "open" : ""}`} onClick={(e) => { if (openMenu === g.id) { setOpenMenu(""); return; } const r = e.currentTarget.getBoundingClientRect(); setMenuPos({ left: Math.max(8, Math.min(r.left, window.innerWidth - 248)), top: r.bottom + 8 }); setOpenMenu(g.id); }}><span>{g.label}</span><svg className="tnCaret" width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden="true"><path d="M2 3.5L5 6.5L8 3.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg></button>{openMenu === g.id && <div className="tnPanel" style={{ position: "fixed", left: menuPos.left, top: menuPos.top - 1 }}>{items.map((it: any) => <button key={it.label} className={`tnItem ${nav.view === it.v && !it.tab ? "on" : ""}`} onClick={() => { setOpenMenu(""); if (it.tab) { go({ view: "planner" }); (window as any).wpGoTab?.("planner", it.tab); } else go({ view: it.v }); }}><span className="tnDot" />{it.label}{it.cnt ? <span className="tnCnt">{it.cnt}</span> : null}</button>)}</div>}</div>); })}</nav><span className="tnSpacer" /><span className="tnDivider" /><select className="wsSwitch tnWs" value={user.workspace_id} onChange={async e => { if (e.target.value === "__new") { const name = prompt("New business / workspace name"); if (name) { await api("/api/workspaces", { method: "POST", body: { name } }); location.reload(); } return; } await api("/api/workspaces/switch", { method: "POST", body: { workspace_id: e.target.value } }); location.reload(); }}>{workspaces.map((w: any) => <option key={w.workspace_id} value={w.workspace_id}>{w.name} ({w.role})</option>)}<option value="__new">+ New workspace…</option></select><button className="tnProfile" onClick={() => setProfOpen(true)} title={"Your profile — " + user.name}><Avatar u={user} size={30} /><span className="pcMeta"><b>{user.name}</b><span>{user.role}</span></span></button></header></>);
  if (user.workspace_suspended && !user.is_platform_admin) return (<div style={{ maxWidth: 520, margin: "60px auto", padding: "0 16px" }}><div className="card" style={{ textAlign: "center", padding: 28 }}><div style={{ fontSize: 34 }}>⏸</div><h2 style={{ margin: "8px 0" }}>This workspace is suspended</h2><p className="muted">{user.workspace_name} has been suspended by the platform operator. Your data is safe — contact the operator to restore access, or switch to another workspace.</p><div className="rowflex" style={{ justifyContent: "center", marginTop: 14 }}>{workspaces.filter((w: any) => w.id !== user.workspace_id).map((w: any) => <button key={w.id} className="btn ghost" onClick={async () => { await api("/api/workspaces/switch", { method: "POST", body: { workspace_id: w.id } }); location.reload(); }}>Switch to {w.name}</button>)}<button className="btn ghost" onClick={async () => { await fetch("/api/auth/logout", { method: "POST" }).catch(() => {}); location.reload(); }}>Sign out</button></div></div></div>);
  return (<div>
    {bill?.subscription?.status === "trialing" && <div style={{ background: (bill.trial_days_left ?? 1) <= 3 ? "#fef2f2" : "#fffbeb", color: (bill.trial_days_left ?? 1) <= 3 ? "#991b1b" : "#92400e", padding: "7px 16px", display: "flex", gap: 12, alignItems: "center", fontSize: 13.5, borderBottom: "1px solid #e5e7eb" }}><span style={{ flex: 1 }}><b>{bill.subscription.plan ? bill.subscription.plan[0].toUpperCase() + bill.subscription.plan.slice(1) : "Pro"} trial</b> — {bill.trial_days_left > 0 ? `${bill.trial_days_left} day${bill.trial_days_left === 1 ? "" : "s"} left on this workspace` : "this workspace's trial has ended"}. Every workspace carries its own plan.</span><button className="btn small" onClick={() => go({ view: "settings" })}>See plans →</button></div>}
    {user.impersonation && <div style={{ background: "#991b1b", color: "#fff", padding: "8px 16px", display: "flex", gap: 12, alignItems: "center", fontSize: 13.5 }}><span><b>Impersonation</b> — viewing as {user.name} ({user.workspace_name}). Started by {user.impersonation.by_name}; ends {dt(user.impersonation.expires_at)}. Everything done in this window is audited.</span><span style={{ flex: 1 }} /><button className="btn small" style={{ background: "#fff", color: "#991b1b", fontWeight: 700 }} onClick={async () => { await api("/api/auth/impersonation/exit", { method: "POST", body: {} }); location.reload(); }}>Exit impersonation</button></div>}
    <div className={`layout ${topNav ? "topLayout" : ""}`}>
      <ToastHost />
    {mOpen && <div className="scrim" onClick={() => setMOpen(false)} />}
    {topNav && topNavEl}
    {!topNav && (<aside className={`side ${sb === "rail" ? "rail" : ""} ${mOpen ? "mOpen" : ""}`}><div className="sideHead"><Logo /><button className="collapseBtn" title={sb === "rail" ? "Expand sidebar" : "Collapse sidebar"} onClick={toggleSb}>{sb === "rail" ? "»" : "«"}</button></div><button className="profileCard" onClick={() => setProfOpen(true)} title="Your profile — photo, name, password">
        <Avatar u={user} size={34} />
        {sb !== "rail" && <span className="pcMeta"><b>{user.name}</b><span>{user.role}</span></span>}
      </button>
      <select className="wsSwitch" value={user.workspace_id} onChange={async e => { if (e.target.value === "__new") { const name = prompt("New business / workspace name"); if (name) { await api("/api/workspaces", { method: "POST", body: { name } }); location.reload(); } return; } await api("/api/workspaces/switch", { method: "POST", body: { workspace_id: e.target.value } }); location.reload(); }}>
        {workspaces.map((w: any) => <option key={w.workspace_id} value={w.workspace_id}>{w.name} ({w.role})</option>)}
        <option value="__new">+ New workspace…</option></select>
      <button className="btn ghost small fdEnter" onClick={() => { setFieldOn(true); try { localStorage.setItem("wp_field", "1"); } catch { } }}>Field mode</button>
      {sb !== "rail" && favs.length > 0 && <div style={{ padding: "4px 2px" }}><div className="muted" style={{ fontSize: 11, letterSpacing: 0.4 }}>⭐ FAVORITES</div>{favs.slice(0, 6).map(f => <button key={f.id} className="favItem" style={{ display: "block", width: "100%", textAlign: "left", background: "none", border: 0, padding: "4px 6px", cursor: "pointer", fontSize: 13 }} onClick={() => { if (f.entity_type === "lead") openLead(f.entity_id); else if (f.entity_type === "job") setJobOpen(f.entity_id); else if (f.entity_type === "account") setCustOpen(f.entity_id); }}>{f.label}</button>)}</div>}
      <NavGroup id="work" label="WORK">
        <NavB v="dashboard" short={<Ico n="home" />}>Home</NavB><NavB v="queue" short={<Ico n="layers" />}>Work Queue</NavB><NavB v="myday" short={<Ico n="sun" />}>My Day</NavB><NavB v="inbox" short={<Ico n="chat" />}>Inbox</NavB><NavB v="planner" short={<Ico n="checksq" />} onGo={() => { go({ view: "planner" }); (window as any).wpGoTab?.("planner", "tasks"); }}>Tasks</NavB>
      </NavGroup>
      <NavGroup id="pipe" label="PIPELINE">
        <NavB v="leads" short={<Ico n="target" />}>Leads</NavB><NavB v="customers" short={<Ico n="users" />}>Customers</NavB><NavB v="proposals" short={<Ico n="file" />}>Proposals</NavB><NavB v="approvals" short={<Ico n="pen" />} cnt={pending || undefined}>Approvals</NavB><NavB v="opportunities" short={<Ico n="briefcase" />}>Opportunities</NavB>
      </NavGroup>
      <NavGroup id="ops" label="OPERATIONS">
        <NavB v="projects" short={<Ico n="kanban" />}>Projects</NavB><NavB v="planner" short={<Ico n="calendar" />} onGo={() => { go({ view: "planner" }); (window as any).wpGoTab?.("planner", "calendar"); }}>Schedule</NavB><NavB v="ops" short={<Ico n="monitor" />}>Ops Console</NavB><NavB v="integrity" short={<Ico n="shield" />}>Integrity Center</NavB><NavB v="compliance" short={<Ico n="shield" />}>Compliance</NavB>
      </NavGroup>
      <NavGroup id="growth" label="GROWTH">
        <NavB v="campaigns" short={<Ico n="zap" />}>Campaigns</NavB><NavB v="demand" short={<Ico n="search" />}>Demand Gap</NavB><NavB v="pulse" short={<Ico n="chart" />}>Pulse</NavB><NavB v="handoffs" short={<Ico n="repeat" />}>Handoffs</NavB><NavB v="library" short={<Ico n="book" />}>Library</NavB><NavB v="imports" short={<Ico n="download" />}>Import CSV</NavB>
      </NavGroup>
      <NavGroup id="insights" label="INSIGHTS">
        <NavB v="reports" short={<Ico n="chart" />}>Reports</NavB>
      </NavGroup>
      <NavGroup id="system" label="SYSTEM">
        <NavB v="copilot" short={<Ico n="zap" />}>Copilot</NavB><NavB v="ai" short={<Ico n="cpu" />}>Automations</NavB><NavB v="settings" short={<Ico n="sliders" />}>Settings</NavB>
        {user.is_platform_admin ? <NavB v="admin" short={<Ico n="shield" />}>Platform Admin</NavB> : null}
        {sb !== "rail" && <label className="appModeRow">App view<select value={appMode} onChange={e => setAppMode(e.target.value)} title="Salesforce-style tab sets"><option value="all">All modules</option><option value="sales">Sales</option><option value="ops">Operations</option><option value="marketing">Marketing</option></select></label>}
      </NavGroup>
    </aside>)}
    <main>
      <div className="topbar">{!topNav && <button className="btn ghost burger" onClick={() => setMOpen(o => !o)}>☰</button>}<div className="search"><input type="search" readOnly placeholder="Search leads, jump anywhere…  ( ⌘K )" onFocus={() => setPalOpen(true)} /></div>
        <div style={{ position: "relative" }}><button className="btn ghost ds-iconbtn" onClick={() => setBellOpen(o => !o)}><Ico n="bell" />{unread ? <span className="cnt" style={{ background: "#dc2626", color: "#fff", borderRadius: 99, fontSize: 11, padding: "1px 7px", fontWeight: 700, marginLeft: 4 }}>{unread}</span> : null}</button>
        {bellOpen && <div className="bellPanel"><div className="bellHead"><div className="rowflex" style={{ justifyContent: "space-between" }}><b>Notifications</b><span className="rowflex" style={{ gap: 2 }}><button className="btn ghost small" onClick={async () => { await api("/api/notifications/read-all", { method: "POST", body: {} }); setUnread(0); setNotifs(notifs.map(n => ({ ...n, read_at: n.read_at || "now" }))); }}>Mark all read</button><button className="btn ghost small" aria-label="Close notifications" onClick={() => setBellOpen(false)}>✕</button></span></div>
        <button className="btn ghost small" style={{ margin: "6px 0" }} onClick={async () => { const k = await api("/api/push/key").catch(() => null); if (!k?.configured) { alert("Phone push activates when the server has VAPID keys configured — the in-app bell works today."); return; } const perm = await Notification.requestPermission(); if (perm !== "granted") return; const reg = await navigator.serviceWorker.ready; const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: Uint8Array.from(atob(k.public_key.replaceAll("-", "+").replaceAll("_", "/")), c => c.charCodeAt(0)) as any }); await api("/api/push/subscribe", { method: "POST", body: { subscription: sub } }); alert("Phone alerts on for this device ✓"); }}>Enable phone alerts</button>
        <div className="rowflex" style={{ gap: 7, fontSize: 12.5, margin: "2px 0 6px", alignItems: "center", flexWrap: "nowrap" }}><input type="checkbox" style={{ flex: "none", margin: 0, width: 16, height: 16 }} checked={popsOn} onChange={e => { setPopsOn(e.target.checked); try { localStorage.setItem("wp_pops", e.target.checked ? "on" : "off"); } catch { } }} /><span style={{ cursor: "pointer" }} onClick={() => { const v = !popsOn; setPopsOn(v); try { localStorage.setItem("wp_pops", v ? "on" : "off"); } catch { } }}>Pop up important alerts on screen</span></div></div>
        <div className="bellList">{notifs.length === 0 && <p className="muted">Nothing yet \u2014 approvals, signatures, deposits, and new leads land here.</p>}
        {notifs.map(n => <div key={n.id} className="bellItem" style={n.read_at ? {} : { background: "#f0f9f1" }} onClick={() => openNotif(n)}><span className="bellIc"><Ico n={NOTIF_ICON[n.type] || "bell"} s={15} /></span><span style={{ flex: 1, minWidth: 0 }}><b>{n.title}</b><br /><span className="muted">{n.body}</span><br /><span className="muted" style={{ fontSize: 11.5 }}>{timeAgo(n.created_at)} · tap to open →</span></span></div>)}</div></div>}</div>
        <button className="btn ghost ds-iconbtn" title="Toggle dark mode" onClick={() => setTheme(t => t === "dark" ? "light" : "dark")}><Ico n={theme === "dark" ? "sun" : "moon"} /></button>
        <OnlinePill /><button className="btn ghost" onClick={() => setAgentOpen(true)}><span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><Ico n="zap" s={14} /> Agent</span></button><button className="btn ghost" title="Log time (T)" onClick={() => setLtOpen(true)}><span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><Ico n="clock" s={14} /> Log time</span></button><button className="btn" onClick={() => setCreating(true)}>+ New Lead</button><button className="avatarBtn" onClick={() => setProfOpen(true)} title={"Your profile — " + user.name}><Avatar u={user} size={32} /></button></div>
      {user && user.email_verified === 0 && <div className="verifyBar">Verify your email to secure your account and enable password recovery. <button className="btn ghost small" onClick={async () => { const r = await api("/api/auth/resend-verify", { method: "POST", body: {} }).catch((e: any) => ({ error: e.message })); setVerifyMsg(r.verify_url ? "Test mode \u2014 verify here: " + r.verify_url : r.error ? r.error : "Verification email sent \u2014 check your inbox."); }}>Resend verification</button>{verifyMsg && <span style={{ marginLeft: 8 }}>{verifyMsg}</span>}</div>}
      <EB key={nav.view}>
      {!viewOK && <div className="card" style={{ maxWidth: 560, margin: "40px auto", textAlign: "center", padding: 28 }}><h3 style={{ margin: "8px 0" }}>This area isn't part of your access</h3><p className="mut">Your role doesn't include this module. If you need it, the owner can grant it in Settings → Access &amp; Roles.</p></div>}
      {nav.view === "queue" && viewOK && <WorkQueue openLead={openLead} openJob={(id: string) => setJobOpen(id)} go={go} me={user} />}
      {nav.view === "jobs" && viewOK && <ProjectsPage openJob={(id: string) => setJobOpen(id)} />}
      {nav.view === "projects" && viewOK && <ProjectsPage openJob={(id: string) => setJobOpen(id)} />}
      {nav.view === "customers" && viewOK && <Customers openCustomer={(id: string) => setCustOpen(id)} tabSignal={tabSignal} />}
      {(nav.view === "people") && viewOK && <Customers openCustomer={(id: string) => setCustOpen(id)} tabSignal={{ view: "customers", tab: "people", n: 1 }} />}
      {nav.view === "campaigns" && viewOK && <Campaigns openLead={openLead} />}
      {nav.view === "opportunities" && viewOK && <OpportunitiesBoard openLead={openLead} />}
      {nav.view === "planner" && viewOK && <Planner openLead={openLead} tabSignal={tabSignal} />}
      {(nav.view === "tasks" || nav.view === "calendar") && viewOK && <Planner openLead={openLead} tabSignal={{ view: "planner", tab: nav.view === "tasks" ? "tasks" : "calendar", n: 1 }} />}
      {nav.view === "library" && viewOK && <Library openLead={openLead} openJob={(id: string) => setJobOpen(id)} openCustomer={(id: string) => setCustOpen(id)} tabSignal={tabSignal} />}
      {(nav.view === "notes" || nav.view === "files") && viewOK && <Library openLead={openLead} openJob={(id: string) => setJobOpen(id)} openCustomer={(id: string) => setCustOpen(id)} tabSignal={{ view: "library", tab: nav.view, n: 1 }} />}
      {nav.view === "duplicates" && viewOK && <DuplicatesView />}
      {nav.view === "myday" && viewOK && <MyDay user={user} openLead={openLead} go={go} />}
      {nav.view === "dashboard" && viewOK && <Dashboard go={go} openLead={openLead} />}
      {nav.view === "pulse" && viewOK && <Pulse openLead={openLead} />}
      {nav.view === "leads" && viewOK && <Leads key={JSON.stringify(nav.leads || {}) + tick} initial={nav.leads} openLead={openLead} users={users} me={user} />}
      {nav.view === "reports" && viewOK && <Reports />}
      {nav.view === "approvals" && viewOK && <Approvals openLead={openLead} />}
      {nav.view === "proposals" && viewOK && <ProposalsView openLead={openLead} />}
      {nav.view === "inbox" && viewOK && <InboxPage />}
      {nav.view === "ai" && viewOK && <AIAssistant go={go} openLead={(id: string) => setLeadId(id)} openJob={(id: string) => setJobOpen(id)} />}
      {nav.view === "copilot" && viewOK && <CopilotChat />}
      {nav.view === "imports" && viewOK && <Imports />}
      {nav.view === "demand" && viewOK && <Demand openLead={openLead} />}
      {nav.view === "handoffs" && viewOK && <Handoffs />}
      {nav.view === "ops" && viewOK && <Ops />}
      {nav.view === "integrity" && viewOK && <IntegrityCenter openJob={(id: string) => setJobOpen(id)} openLead={openLead} />}
      {nav.view === "compliance" && viewOK && <CompliancePage me={user} />}
      {nav.view === "settings" && viewOK && <Settings users={users} setUsers={setUsers} priceBook={priceBook} setPriceBook={setPriceBook} onJump={(v: string) => go({ view: v as any })} me={user} />}
      {nav.view === "billing" && viewOK && <Billing />}
      {nav.view === "admin" && viewOK && <Admin />}
      </EB>
      {jobOpen && <EB key={"job" + jobOpen}><JobDetail id={jobOpen} users={users} me={user} priceBook={priceBook} close={() => setJobOpen(null)} refresh={() => setTick(t => t + 1)} openLead={(lid: string) => { setJobOpen(null); setLeadId(lid); }} /></EB>}
      {custOpen && <EB key={"cust" + custOpen}><CustomerDetail id={custOpen} close={() => setCustOpen(null)} openLead={openLead} openJob={(id: string) => setJobOpen(id)} /></EB>}
      {!agentOpen && <button className="fabCopilot" title="Open Copilot" onClick={() => setAgentOpen(true)}><Ico n="zap" s={24} />{pending > 0 && <span className="fabBadge">{pending}</span>}</button>}
      {agentOpen && <EB><AgentPanel close={() => setAgentOpen(false)} focusId={agentFocus} /></EB>}
      {alertPops.length > 0 && <div className="alertStack">{alertPops.map(n => <AlertPop key={n.id} n={n} onOpen={openNotif} onClose={() => setAlertPops(p => p.filter(x => x.id !== n.id))} />)}</div>}
      {agendaItem && <EB><AgendaDetailModal u={agendaItem} close={() => setAgendaItem(null)} /></EB>}
      {profOpen && <ProfileModal user={user} close={() => setProfOpen(false)} onSaved={(u: any) => setUser({ ...user, ...u })} />}
      {ltOpen && <LogTimeModal close={() => setLtOpen(false)} done={() => setTick(t => t + 1)} />}
      {creating && <CreateLead users={users} done={(id: any) => { setCreating(false); setTick(t => t + 1); if (id) openLead(id); }} />}
      {palOpen && <CommandPalette close={() => setPalOpen(false)} go={go} openLead={openLead} newLead={() => setCreating(true)} />}
      {helpOpen && <div className="modalWrap" onClick={() => setHelpOpen(false)}><div className="card" style={{ maxWidth: 430, margin: "10vh auto" }} onClick={e => e.stopPropagation()}><h3 style={{ marginTop: 0 }}>Keyboard shortcuts</h3><table><tbody>{[["⌘K or /", "Command palette — search + jump"], ["N", "New lead"], ["G then M / D / P / L / A / R / S / B", "Go to My Day / Dashboard / Pulse / Leads / Approvals / Reports / Settings / Billing"], ["?", "This help"], ["Esc", "Close dialogs"]].map(([k, v]) => <tr key={k}><td style={{ whiteSpace: "nowrap" }}><span className="kbd">{k}</span></td><td>{v}</td></tr>)}</tbody></table></div></div>}
      {leadId && <EB key={"lead" + leadId}><LeadDetail id={leadId} users={users} priceBook={priceBook} close={() => setLeadId(null)} refresh={() => setTick(t => t + 1)} openJob={(jid: string) => { setLeadId(null); setJobOpen(jid); }} openApprovals={() => { setLeadId(null); go({ view: "approvals" }); }} /></EB>}
    </main></div></div>);
}
function BookingPage({ slug }: any) {
  const [info, setInfo] = useState<any>(null); const [err, setErr] = useState(""); const [done, setDone] = useState(false);
  const [f, setF] = useState<any>({ name: "", phone: "", email: "", service: "", when: "", notes: "", location: "" });
  useEffect(() => { fetch(`/api/public/book/${slug}`).then(r => r.ok ? r.json() : Promise.reject(new Error("nf"))).then(setInfo).catch(() => setErr("This booking page is not available.")); }, []);
  const submit = async () => { const r = await fetch("/api/public/book", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ slug, ...f }) }); const j = await r.json().catch(() => ({})); if (!r.ok) { setErr(j.error?.code === "name_and_contact_required" ? "Please add your name and a phone or email." : "Something went wrong — please call us instead."); return; } setDone(true); };
  if (err) return <div className="landWrap"><div className="authCard" style={{ margin: "10vh auto" }}><Logo /><p>{err}</p></div></div>;
  if (!info) return <div className="landWrap"><p className="muted" style={{ textAlign: "center", marginTop: "12vh" }}>Loading…</p></div>;
  if (done) return <div className="landWrap"><div className="authCard" style={{ margin: "10vh auto" }}><Logo /><h2>You're booked ✓</h2><p className="muted">{info.business} has your request{f.when ? ` for ${new Date(f.when).toLocaleString()}` : ""}. We'll confirm shortly — and if anything changes, we'll reach out first.</p></div></div>;
  return (<div className="landWrap"><div className="authCard" style={{ margin: "6vh auto" }}><Logo /><h2 style={{ marginBottom: 2 }}>Book a visit — {info.business}</h2><p className="muted">Pick a time; we'll confirm by text or email.</p>
    <label className="f">Your name</label><input value={f.name} onChange={e => setF({ ...f, name: e.target.value })} />
    <label className="f">Phone</label><input value={f.phone} onChange={e => setF({ ...f, phone: e.target.value })} />
    <label className="f">Email</label><input value={f.email} onChange={e => setF({ ...f, email: e.target.value })} />
    <label className="f">Service</label><select value={f.service} onChange={e => setF({ ...f, service: e.target.value })}><option value="">Choose…</option>{(info.services || []).map((sv: any) => <option key={sv.name} value={sv.name}>{sv.name}</option>)}</select>
    <label className="f">Preferred date & time</label><input type="datetime-local" value={f.when} onChange={e => setF({ ...f, when: e.target.value })} />
    <label className="f">Address / location</label><input value={f.location} onChange={e => setF({ ...f, location: e.target.value })} />
    <label className="f">Anything we should know?</label><textarea rows={3} value={f.notes} onChange={e => setF({ ...f, notes: e.target.value })} />
    <button className="btn" style={{ width: "100%", marginTop: 12 }} disabled={!f.name || !(f.phone || f.email)} onClick={submit}>Request this visit</button>
    <p className="muted" style={{ fontSize: 12 }}>By booking you agree we may call/text about this request. No spam, ever.</p></div></div>);
}
const __path = window.location.pathname;
createRoot(document.getElementById("root")!).render(__path.startsWith("/book/") ? <BookingPage slug={__path.split("/")[2]} /> : __path.startsWith("/print/proposal/") ? <PrintProposal id={__path.split("/")[3]} /> : __path.startsWith("/print/status-report") ? <PrintStatusReport /> : <App />);
