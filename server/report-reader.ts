// v172: inspection report reader — structured parse of a tank inspection
// report (LIP-style generated PDFs and similar) into facility / tanks /
// checklist / findings, with the evidence rules ported from the GC
// Compliance Hub (handover Spec C): any Fail = Fail, lab Critical/Severe =
// Fail, tightness is UST-only, Areas of Concern with inverted negative
// questions, tank-number alias joining, address matching. Pure functions;
// compliance.ts owns matching to live records and the review queue.

export function reportBody(text: string): string {
  const lines = String(text || "").split(/\r?\n/);
  let start = 0, end = lines.length;
  lines.forEach((l, i) => { if (/Property and Inspection Information/i.test(l)) start = i; });
  lines.forEach((l, i) => { if (/^\s*Disclaimer\b/i.test(l)) end = i; });
  return lines.slice(start, end)
    .filter(l => !/^\s*page \d+( of \d+)?\s*$/i.test(l))
    .filter(l => !/confidential/i.test(l))
    .filter(l => !/^@@PAGE:\d+@@$/.test(l.trim()))
    .join("\n");
}
export interface KvPair { label: string; value: string; section: string }
export function parsePairs(body: string): KvPair[] {
  const pairs: KvPair[] = []; let section = "";
  for (const raw of body.split(/\r?\n/)) {
    const line = raw.trim(); if (!line) continue;
    const q = line.match(/^(.+\?)\s*(Y|N|Yes|No|N\/A|X|Pass|Fail|C)\s*$/i);
    if (q) { pairs.push({ label: q[1].trim(), value: q[2], section }); continue; }
    const kv = line.match(/^([^:]{2,60}):\s*(.+)$/);
    if (kv) { pairs.push({ label: kv[1].trim(), value: kv[2].trim(), section }); continue; }
    if (line.length <= 60 && !/\d{4}/.test(line)) section = line;
  }
  return pairs;
}

export function testForReportType(type: string): string {
  const t = String(type || "").toLowerCase();
  if (/tank test|precision test interstitial|tightness/.test(t)) return "tight";
  if (/product line test|line tightness/.test(t)) return "line";
  if (/containment sump|sump integrity/.test(t)) return "sump";
  if (/spill bucket/.test(t)) return "spill";
  if (/overfill/.test(t)) return "overfill";
  if (/alld|line leak detector/.test(t)) return "alld";
  if (/sensor operation|interstitial sensor/.test(t)) return "sensor";
  if (/fuel testing|tank cleaning/.test(t)) return /cleaning/.test(t) && /fuel/.test(t) ? "fuel+cleaning" : /cleaning/.test(t) ? "cleaning" : "fuel";
  if (/walkthrough|monthly|periodic inspection|towne|port authority|nysdot/.test(t)) return "walkthrough";
  if (/pbs|nassau|epa|functionality|annual release detection|annual inspection/.test(t)) return "functionality";
  return "other";
}

export function normalizeTankNumber(raw: string): { number: string | null; aliases: string[] } {
  const county = String(raw || "").match(/^\s*(\d+)\s*\/\s*(?:NCDH|SCDOH|PBS)\s*#?\s*(\d+)/i);
  if (county) return { number: county[1], aliases: [county[2]] };
  let s = String(raw || "").replace(/^(tank|tk)\s*#?\s*/i, "").replace(/^(ncdh|scdoh|pbs)\s*#?\s*/i, "").trim();
  s = s.replace(/\b(diesel|gasoline|fuel oil|used oil|kerosene|heating oil)\b/gi, "").trim();
  const m = s.match(/\d+/);
  if (!m) return { number: null, aliases: [] };
  return { number: String(Number(m[0])), aliases: [] };
}

export type ChecklistClass = "tank" | "atg" | "interstitial-sensor" | "sump-sensor" | "overfill" | "spill-bucket" | "sump" | "dispenser-sump" | "line-leak-detector" | "cathodic" | "dispenser" | "fill" | "vent" | "piping" | "monitoring-well" | "other";
export function checklistClass(question: string, section = ""): ChecklistClass {
  const q = (section + " " + question).toLowerCase();
  if (/dispenser sump/.test(q)) return "dispenser-sump";
  if (/interstitial sensor/.test(q)) return "interstitial-sensor";
  if (/sump sensor/.test(q)) return "sump-sensor";
  if (/line leak|alld/.test(q)) return "line-leak-detector";
  if (/spill bucket|catch basin/.test(q)) return "spill-bucket";
  if (/overfill/.test(q)) return "overfill";
  if (/cathodic|anode/.test(q)) return "cathodic";
  if (/monitoring well/.test(q)) return "monitoring-well";
  if (/dispenser|hose|nozzle/.test(q)) return "dispenser";
  if (/\batg\b|tank gauge|probe/.test(q)) return "atg";
  if (/sump/.test(q)) return "sump";
  if (/\bfill\b/.test(q)) return "fill";
  if (/\bvent\b/.test(q)) return "vent";
  if (/piping|product line/.test(q)) return "piping";
  if (/tank/.test(q)) return "tank";
  return "other";
}
const DEFICIENCY_WORDS = /fail|leak|crack|violation|not operational|broken|damaged|corrosion|water|deficien|repair|replace|inoperable/i;
export interface ChecklistItem {
  section: string; tankNumber: string | null; question: string; answer: string;
  areaOfConcern: boolean; cls: ChecklistClass; flag: "ok" | "information" | "deficiency" | "na";
}
export function flagChecklistItem(o: { question: string; answer: string; note?: string | null; areaOfConcern: boolean }): ChecklistItem["flag"] {
  const a = o.answer.trim().toLowerCase();
  if (a === "n/a" || a === "x") return "na";
  const negative = /\b(are there|is there|any)\b[^?]*\b(leaks?|damage|cracks?|corrosion|water|debris)\b/i.test(o.question);
  const presence = /\b(present|installed|exists?)\b/i.test(o.question);
  let deficiency = false;
  if (a === "fail") deficiency = true;
  else if (negative && (a === "y" || a === "yes")) deficiency = true;
  else if (!presence && (a === "n" || a === "no")) deficiency = true;
  if (o.note && DEFICIENCY_WORDS.test(o.note)) deficiency = true;
  if (o.areaOfConcern && (deficiency || (o.note && o.note.trim()))) return "deficiency";
  if (deficiency) return "deficiency";
  if (a === "c") return "information";
  return "ok";
}
export function findingSeverity(text: string): "High" | "Medium" | "Low" {
  if (/fail|leak|crack|violation|not operational|inoperable/i.test(text)) return "High";
  if (/recommend|water|corrosion|repair|replace|damaged/i.test(text)) return "Medium";
  return "Low";
}

export interface ParsedTank {
  number: string | null; aliases: string[]; capacity: number | null; product: string | null;
  type: "UST" | "AST" | null; construction: string | null; location: string | null;
  status: string | null; result: "Pass" | "Fail" | "Tight" | null;
  fields: Record<string, string>; parts: string[];
}
export interface ParsedReport {
  number: string | null; date: string | null; type: string | null; test: string;
  siteName: string | null; address: string | null; pbsNumber: string | null;
  inspectors: string[]; overallResult: "Pass" | "Fail" | null;
  allEquipmentFunctional: boolean | null; tanks: ParsedTank[];
  checklist: ChecklistItem[]; findings: { text: string; severity: string; tankNumber: string | null; cls: string }[];
  dispenserProven: boolean;
}
const PRODUCTS = ["No. 2 fuel oil", "No. 6", "No. 4", "used oil", "gasoline", "kerosene", "diesel"];
const PART_LABELS: [RegExp, string][] = [
  [/tank monitor|atg/i, "ATG"], [/interstitial sensor/i, "interstitial sensor"],
  [/stp sump sensor/i, "STP sump sensor"], [/fill sump sensor/i, "fill sump sensor"],
  [/dispenser sump/i, "dispenser sump"], [/spill bucket|catch basin/i, "spill bucket"],
  [/overfill/i, "overfill device"], [/line leak detector|alld/i, "line leak detector"],
  [/cathodic/i, "cathodic protection"], [/containment sump|stp sump/i, "STP sump"],
];
export function parseInspectionReport(text: string): ParsedReport {
  const body = reportBody(text);
  const pairs = parsePairs(body);
  const get = (re: RegExp) => pairs.find(p => re.test(p.label))?.value || null;
  const type = get(/inspection type|report type|type of inspection/i);
  const dateRaw = get(/inspection date|^date$/i);
  const date = dateRaw ? (dateRaw.match(/\d{4}-\d{2}-\d{2}/)?.[0] ||
    (() => { const m = dateRaw.match(/(\d{1,2})[/-](\d{1,2})[/-](\d{4})/); return m ? `${m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}` : null; })()) : null;
  const tankStarts: number[] = [];
  pairs.forEach((p, i) => { if (/^tank\s*(number|#|no\.?|id)$/i.test(p.label.trim())) tankStarts.push(i); });
  const buildTank = (slice: KvPair[], numberRaw: string | null): ParsedTank => {
    const fields: Record<string, string> = {};
    for (const p of slice) fields[p.label] = p.value;
    const find = (re: RegExp) => slice.find(p => re.test(p.label))?.value || null;
    const capRaw = find(/capacity|gallons|size/i);
    const cap = capRaw ? Number(capRaw.replace(/[^\d]/g, "")) : null;
    const productRaw = find(/product/i) || "";
    const product = PRODUCTS.find(pr => productRaw.toLowerCase().includes(pr.toLowerCase())) || (productRaw || null);
    const typeRaw = (find(/tank type|location|type/i) || "").toUpperCase();
    const resultRaw = find(/tank result|^result$/i) || "";
    const labRaw = find(/lab result/i) || "";
    let result: ParsedTank["result"] = /fail/i.test(resultRaw) ? "Fail" : /tight/i.test(resultRaw) ? "Tight" : /pass/i.test(resultRaw) ? "Pass" : null;
    if (/critical|severe/i.test(labRaw)) result = "Fail";
    const { number, aliases } = numberRaw ? normalizeTankNumber(numberRaw) : { number: null, aliases: [] };
    const parts = [...new Set(slice.flatMap(p => PART_LABELS.filter(([re]) => re.test(p.label)).map(([, name]) => name)))];
    return {
      number, aliases, capacity: cap && cap >= 50 && cap <= 200000 ? cap : null, product,
      type: /UST|UNDERGROUND/.test(typeRaw) ? "UST" : /AST|ABOVEGROUND/.test(typeRaw) ? "AST" : null,
      construction: find(/construction/i), location: find(/location/i), status: find(/tank status|^status$/i),
      result, fields, parts,
    };
  };
  const tanks: ParsedTank[] = [];
  if (!tankStarts.length) tanks.push(buildTank(pairs, null));
  else tankStarts.forEach((start, ti) => {
    const end = tankStarts[ti + 1] ?? pairs.length;
    tanks.push(buildTank(pairs.slice(start, end), pairs[start].value));
  });
  if (tankStarts.length === 1 && tankStarts[0] > 0) {
    const pre = buildTank(pairs.slice(0, tankStarts[0]), null);
    Object.assign(tanks[0].fields, { ...pre.fields, ...tanks[0].fields });
    tanks[0].capacity = tanks[0].capacity ?? pre.capacity;
    tanks[0].product = tanks[0].product ?? pre.product;
    tanks[0].result = tanks[0].result ?? pre.result;
    tanks[0].type = tanks[0].type ?? pre.type;
  }
  const checklist: ChecklistItem[] = [];
  let currentTank: string | null = tanks.length === 1 ? tanks[0].number : null;
  for (const p of pairs) {
    if (/^tank\s*(number|#|no\.?|id)$/i.test(p.label.trim())) currentTank = normalizeTankNumber(p.value).number;
    if (!p.label.endsWith("?")) continue;
    const aoc = /areas? of concern/i.test(p.section);
    checklist.push({
      section: p.section, tankNumber: currentTank, question: p.label, answer: p.value,
      areaOfConcern: aoc, cls: checklistClass(p.label, p.section),
      flag: flagChecklistItem({ question: p.label, answer: p.value, areaOfConcern: aoc }),
    });
  }
  const findings: ParsedReport["findings"] = [];
  for (const p of pairs) {
    if (/comment|remark|recommendation/i.test(p.label) && DEFICIENCY_WORDS.test(p.value))
      findings.push({ text: p.value, severity: findingSeverity(p.value), tankNumber: currentTank, cls: checklistClass(p.value) });
  }
  for (const item of checklist) if (item.flag === "deficiency")
    findings.push({ text: `${item.question} — ${item.answer}${item.areaOfConcern ? " (Area of Concern)" : ""}`, severity: findingSeverity(item.question), tankNumber: item.tankNumber, cls: item.cls });
  const anyFail = tanks.some(t => t.result === "Fail");
  const overallRaw = get(/overall result/i) || "";
  const overallResult: ParsedReport["overallResult"] = anyFail || /fail/i.test(overallRaw) ? "Fail"
    : (tanks.length && tanks.every(t => t.result === "Pass" || t.result === "Tight")) || /pass/i.test(overallRaw) ? "Pass" : null;
  const functionalRaw = get(/all equipment verified as functional/i);
  const dispenserProven = pairs.some(p => /dispenser/i.test(p.label) && /^(y|yes|pass|\d+)/i.test(p.value.trim()));
  return {
    number: get(/inspection number|report number|inspection #/i), date, type,
    test: type ? testForReportType(type) : "other",
    siteName: get(/site name|facility name|property name/i),
    address: get(/site address|facility address|^address$/i),
    pbsNumber: get(/pbs/i),
    inspectors: (get(/inspector/i) || "").split(/[,/]/).map(s => s.trim()).filter(Boolean),
    overallResult,
    allEquipmentFunctional: functionalRaw ? /^(y|yes|true)/i.test(functionalRaw) : null,
    tanks, checklist, findings, dispenserProven,
  };
}
// A report result applies to a tank only when the tank's own result is
// missing AND (report covers one tank OR passed); tightness = UST only.
export function tankTestRecord(report: ParsedReport, tank: ParsedTank): { test: string; result: string; how: string } | null {
  if (report.test === "tight" && tank.type === "AST") return null;
  const test = report.test;
  if (tank.result) return { test, result: tank.result === "Tight" ? "Pass" : tank.result, how: "Tank's own result in report." };
  if (report.overallResult && (report.tanks.length === 1 || report.overallResult === "Pass"))
    return { test, result: report.overallResult, how: "Report result applied (one tank, or report passed)." };
  if (report.overallResult === "Fail") return { test, result: "Fail", how: "Report result Fail; tank not specified." };
  return null;
}

// ---- Address matching (house number required; street core scoring) ----
const STREET_TYPES: Record<string, string> = {
  street: "st", st: "st", avenue: "ave", ave: "ave", road: "rd", rd: "rd", boulevard: "blvd", blvd: "blvd",
  drive: "dr", dr: "dr", lane: "ln", ln: "ln", court: "ct", ct: "ct", place: "pl", pl: "pl",
  parkway: "pkwy", pkwy: "pkwy", highway: "hwy", hwy: "hwy", route: "rte", rte: "rte", turnpike: "tpke",
};
const DIRECTIONS: Record<string, string> = { north: "n", south: "s", east: "e", west: "w", n: "n", s: "s", e: "e", w: "w" };
export interface ParsedAddress { houseNumbers: string[]; street: string; core: string; town: string | null; zip: string | null }
export function parseAddress(raw: string): ParsedAddress {
  const s = " " + String(raw || "").toLowerCase().replace(/&/g, " and ") + " ";
  const zipM = [...s.matchAll(/\b(\d{5})(?:-\d{4})?\b/g)];
  const zip = zipM.length ? zipM[zipM.length - 1][1] : null;
  const commaParts = String(raw || "").split(",").map(p => p.trim());
  const townPart = [...commaParts].reverse().find(p => !/\d/.test(p) && p.length > 1);
  const town = townPart ? townPart.toLowerCase().replace(/\b(ny|new york)\b/g, "").trim() || null : null;
  const streetPart = (commaParts[0] || raw).toLowerCase().replace(/&/g, " and ")
    .replace(/\b(ny|route|rte)\s*-?\s*(\d+)\b/g, "rte $2")
    .replace(/\b(unit|suite|ste|apt)\s*#?\s*[\w-]+\b/g, " ");
  const houseNumbers: string[] = [];
  const queens = streetPart.match(/^\s*(\d+)-(\d+)\b/);
  const letter = streetPart.match(/^\s*(\d+)([a-z])\b/);
  const plain = streetPart.match(/^\s*(\d+)\b/);
  if (queens && queens[1].length <= 3 && queens[2].length <= 3 && !streetPart.includes(" - "))
    houseNumbers.push(queens[1] + queens[2].padStart(2, "0"));
  else if (letter) houseNumbers.push(letter[1] + letter[2], letter[1]);
  else if (plain) houseNumbers.push(plain[1]);
  const words = streetPart.replace(/^\s*\d+(?:-\d+)?[a-z]?\b/, " ").replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter(Boolean)
    .map(w => STREET_TYPES[w] || DIRECTIONS[w] || w);
  const street = words.join(" ");
  const core = words.filter(w => !Object.values(STREET_TYPES).includes(w) && !Object.values(DIRECTIONS).includes(w)).join(" ");
  return { houseNumbers, street, core, town, zip };
}
function editDistance(a: string, b: string): number {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 0; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
    dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return dp[a.length][b.length];
}
export function addressScore(aRaw: string, bRaw: string): { score: 0 | 1 | 2 | 3; how: string } {
  const a = parseAddress(aRaw), b = parseAddress(bRaw);
  if (!a.houseNumbers.some(h => b.houseNumbers.includes(h)))
    return { score: 0, how: "No shared house number — required." };
  const zipOk = !a.zip || !b.zip || a.zip === b.zip;
  const townOk = !!a.town && a.town === b.town;
  if (!zipOk && !townOk) return { score: 0, how: "House number matches but zip and town both differ." };
  if (a.street && a.street === b.street) return { score: 3, how: "Same house number + same street." };
  const coreWords = (c: string) => c.split(" ").filter(Boolean).sort().join(" ");
  if (a.core && (a.core === b.core || coreWords(a.core) === coreWords(b.core)))
    return { score: 2, how: "Same house number + same street core." };
  const dist = editDistance(a.core.replace(/ /g, ""), b.core.replace(/ /g, ""));
  if (a.core && dist <= Math.max(1, Math.floor(Math.max(a.core.length, b.core.length) / 6)))
    return { score: 1, how: `Street core within spelling distance ${dist}.` };
  return { score: 0, how: "House number matches, street does not." };
}
