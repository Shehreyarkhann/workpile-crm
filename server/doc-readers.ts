// v175: document readers — invoice / payment-slip / work-order documents
// read as structured records, adapted from the GC Compliance Hub readers
// (handover Spec A3–A6): OCR money repair, issuer-zone vendor detection,
// payment confirmation codes (counted vs not-sure), cap at total, bounced
// never counts, one check counted once, oldest invoice first.
export function repairMoney(raw: string): number | null {
  let s = String(raw || "").replace(/[$\s]/g, "");
  s = s.replace(/(\d),\s+(\d)/g, "$1,$2");
  s = s.replace(/^(\d{1,3})\.(\d{3})\.(\d{2})$/, "$1,$2.$3");
  s = s.replace(/,/g, "");
  const n = Number(s);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
}
function fieldAfter(text: string, re: RegExp): string | null {
  const m = text.match(new RegExp(re.source + "[^\\n:]*?[:#]?\\s*([^\\n]+)", "i"));
  return m ? m[m.length - 1].trim() : null;
}
function toIsoDate(raw: string | null): string | null {
  if (!raw) return null;
  const iso = raw.match(/\d{4}-\d{2}-\d{2}/)?.[0];
  if (iso) return iso;
  const m = raw.match(/(\d{1,2})[/-](\d{1,2})[/-](20\d{2})/);
  return m ? `${m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}` : null;
}
export interface InvoiceReading {
  number: string | null; date: string | null; project: string | null; po: string | null;
  total: number | null; kind: "inv" | "credit" | "vendor" | "other" | "unread";
  confidence: number; evidence: string[];
}
export function parseInvoiceDoc(text: string, fileName = "", ownNames: string[] = []): InvoiceReading {
  const evidence: string[] = [];
  let number: string | null = null;
  const fn = fileName.match(/inv(?:oice)?\s*#?\s*(\d{3,8})/i);
  if (fn) { number = fn[1]; evidence.push(`Number ${number} from file name`); }
  else {
    const v = fieldAfter(text, /INVOICE\s*(#|NO\.?|NUMBER)/i);
    const m = v?.match(/\d{3,8}/);
    if (m) { number = m[0]; evidence.push(`Number ${number} beside Invoice label`); }
  }
  let date = toIsoDate(fieldAfter(text, /\bDATE\b/i));
  if (!date) for (const m of text.matchAll(/(\d{1,2})[/-](\d{1,2})[/-](20\d{2})/g)) { date = toIsoDate(m[0]); if (date) break; }
  const projRaw = fieldAfter(text, /PROJECT\s*(NO\.?|#|NUMBER)/i);
  const project = projRaw?.match(/[A-Z]?\d{2}-\d{3,4}(?:-\d{2})?/i)?.[0] || text.match(/\bP\d{2}-\d{4}(?:-\d{2})?\b/)?.[0] || null;
  const po = fieldAfter(text, /P\.?O\.?\s*(NO\.?|#|NUMBER)/i)?.match(/[\w-]{3,}/)?.[0] || null;
  const repaired = text.replace(/(\d),\s+(\d{3}\.\d{2})/g, "$1,$2").replace(/(\d)\.(\d{3})\.(\d{2})/g, "$1,$2.$3");
  const dollar = [...repaired.matchAll(/\$\s*([\d,]+\.\d{2})/g)].map(m => repairMoney(m[1])).filter((n): n is number => n !== null);
  const plain = [...repaired.matchAll(/\b(\d{1,3}(?:,\d{3})+\.\d{2})\b/g)].map(m => repairMoney(m[1])).filter((n): n is number => n !== null);
  const total = dollar.length ? Math.max(...dollar) : plain.length ? Math.max(...plain) : null;
  if (total !== null) evidence.push(`Total $${total.toFixed(2)} = largest ${dollar.length ? "$" : "plain"} amount`);
  const t = text.toLowerCase();
  let kind: InvoiceReading["kind"];
  if (/credit memo/.test(t)) kind = "credit";
  else if (!text.trim()) kind = "unread";
  else if (/invoice/.test(t) && ownNames.some(n => n && t.split(/bill to/)[0].includes(n.toLowerCase())) && /(bill to|remit|make all checks)/.test(t)) kind = "inv";
  else if (/invoice/.test(t)) kind = "vendor";
  else kind = "other";
  return { number, date, project, po, total, kind, confidence: number && total !== null ? 0.92 : number || total !== null ? 0.6 : 0.25, evidence };
}
export interface SlipLine { invoice: string; amount: number | null; printedTimes: number }
export interface PaymentSlip {
  date: string | null; checkNumber: string | null; checkTotal: number | null;
  bounced: boolean; invoiceNumbers: string[]; lines: SlipLine[]; amounts: number[]; evidence: string[];
}
export function parsePaymentSlip(text: string, fileName = "", knownInvoices: { number: string; date: string }[] = []): PaymentSlip {
  const evidence: string[] = [];
  const bounced = /bounced/i.test(fileName) || /\bBOUNCED\b/.test(text);
  const fnInvoices = [...fileName.matchAll(/\b(\d{4,8})\b/g)].map(m => m[1]);
  const date = toIsoDate(fileName) || toIsoDate(fieldAfter(text, /\bDATE\b/i)) || toIsoDate(text);
  const checkM = text.match(/CHECK\s*(#|NO\.?|NUMBER)?\s*:?\s*(\d{3,8})/i) || fileName.match(/check\s*#?\s*(\d{3,8})/i);
  const checkNumber = checkM ? checkM[checkM.length - 1] : null;
  const linesText = text.split(/\r?\n/);
  const amounts: number[] = []; const amountLineCounts: Record<string, number> = {};
  const amountRe = /\$?\s*(\d{1,3}(?:,\d{3})*\.\d{2})/g;
  for (const line of linesText) {
    const seen = new Set<string>();
    for (const m of line.matchAll(amountRe)) { const n = repairMoney(m[1]); if (n === null) continue; amounts.push(n); seen.add(n.toFixed(2)); }
    for (const k of seen) amountLineCounts[k] = (amountLineCounts[k] || 0) + 1;
  }
  const printed: string[] = [];
  for (const line of linesText) {
    if (/\b(zip|box|suite|ste\.?|account|acct|vendor)\b/i.test(line)) continue;
    for (const m of line.matchAll(/\b(\d{4,8})\b/g)) if (!printed.includes(m[1])) printed.push(m[1]);
  }
  const known = new Map(knownInvoices.map(i => [String(i.number).replace(/\D/g, ""), i.date]));
  const slipMs = date ? Date.parse(date) : null;
  const invoiceNumbers = [...new Set([...fnInvoices, ...printed.filter(n => {
    if (!known.has(n)) return false;
    if (slipMs === null) return true;
    const d = Date.parse(known.get(n)!);
    return d >= slipMs - 730 * 86400000 && d <= slipMs + 7 * 86400000;
  })])];
  if (fnInvoices.length) evidence.push(`Invoice(s) ${fnInvoices.join(", ")} from file name`);
  const lines: SlipLine[] = [];
  for (const inv of invoiceNumbers) {
    let found = false;
    for (const line of linesText) {
      if (!line.includes(inv)) continue;
      const amts = [...line.matchAll(amountRe)].map(m => repairMoney(m[1])).filter((n): n is number => n !== null);
      if (amts.length) { lines.push({ invoice: inv, amount: amts[amts.length - 1], printedTimes: amountLineCounts[amts[amts.length - 1].toFixed(2)] || 1 }); found = true; }
    }
    if (!found) lines.push({ invoice: inv, amount: null, printedTimes: 0 });
  }
  const checkTotalM = text.match(/CHECK\s*(TOTAL|AMOUNT)[^\d$]*\$?\s*([\d,]+\.\d{2})/i);
  const checkTotal = checkTotalM ? repairMoney(checkTotalM[2]) : amounts.length ? Math.max(...amounts) : null;
  return { date, checkNumber, checkTotal, bounced, invoiceNumbers, lines, amounts, evidence };
}
// Confirmation codes: counted (r/m/s/c/q) vs not-sure (n1..n5, f, b, x).
// Only counted payments may be applied; not-sure goes to a person with why.
export function classifyPayment(slip: PaymentSlip, invoice: string, invoiceTotal: number, balance: number): { code: string; counted: number; reason: string } {
  if (slip.bounced) return { code: "b", counted: 0, reason: "Check bounced — never counts." };
  const mine = slip.lines.filter(l => l.invoice === invoice);
  if (!mine.length || mine.every(l => l.amount === null)) return { code: "n1", counted: 0, reason: "Slip names the invoice but shows no amount for it — not sure." };
  const amt = mine.find(l => l.amount !== null)?.amount ?? 0;
  if (amt > invoiceTotal + 0.01) return { code: "n5", counted: 0, reason: `Slip shows $${amt.toFixed(2)}, more than the invoice total $${invoiceTotal.toFixed(2)} — not sure.` };
  if (slip.invoiceNumbers.length > 1 && slip.checkTotal === null) return { code: "n2", counted: 0, reason: "Several invoices on one slip with no check total to split by — not sure." };
  const printedTimes = Math.max(...mine.map(l => l.printedTimes || 0));
  if (amt >= balance - 0.01) return { code: "r", counted: Math.min(amt, balance), reason: "Slip amount covers the open balance — counted, capped at balance." };
  if (printedTimes >= 2) return { code: "m", counted: Math.min(amt, balance), reason: "Partial amount printed on multiple lines — confirmed partial, counted." };
  if (slip.checkTotal !== null && Math.abs(slip.checkTotal - amt) < 0.01) return { code: "s", counted: Math.min(amt, balance), reason: "Check total equals the invoice line — counted." };
  if (amt < invoiceTotal && slip.amounts.length && Math.max(...slip.amounts) < invoiceTotal) return { code: "n4", counted: 0, reason: "Largest amount on the slip is below the invoice total and unconfirmed — not sure." };
  return { code: "q", counted: Math.min(amt, balance), reason: "Amount on the invoice line — counted." };
}
export function parseWorkOrderDoc(text: string): { woNumber: string | null; project: string | null; date: string | null; kind: "printout" | "timesheet" | "other"; summary: string } {
  const t = text.toLowerCase();
  const kind = /timesheet|time sheet|hours worked/.test(t) ? "timesheet" : /work order/.test(t) ? "printout" : "other";
  const woNumber = text.match(/work order\s*(#|no\.?|number)?\s*[:#]?\s*([A-Z]?\d{3,8})/i)?.[2] || null;
  const project = text.match(/\bP\d{2}-\d{4}(?:-\d{2})?\b/)?.[0] || null;
  const date = toIsoDate(fieldAfter(text, /\bDATE\b/i)) || toIsoDate(text);
  const summary = text.split(/\r?\n/).map(s => s.trim()).filter(s => s.length > 25).slice(0, 2).join(" ").slice(0, 220);
  return { woNumber, project, date, kind, summary };
}
export function detectDocKind(text: string, fileName = ""): "invoice" | "payment" | "work_order" | "unknown" {
  const t = (fileName + " " + text).toLowerCase();
  if (/check\s*(#|no|number|total|amount)|remittance|payment slip|bounced/.test(t) && !/invoice\s*(#|no\.?|number)/.test(t.split(/check/)[0])) return "payment";
  if (/work order/.test(t)) return "work_order";
  if (/invoice|credit memo/.test(t)) return "invoice";
  if (/check|remittance/.test(t)) return "payment";
  return "unknown";
}
