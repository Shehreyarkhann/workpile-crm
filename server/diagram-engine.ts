// Tank diagram engine — ported from the GC Compliance Hub finalized diagram
// list (2026-12-10: 6 system types, 19 drawings) into Workpile v177.
// Pure layout: decides WHAT the drawing shows and WHERE; rendering is in
// src/main.tsx (CmpTankDrawing). Every decision carries evidence or is
// named assumed. Improvements over the Hub port: Workpile modes recolor
// badges (System/Coverage/Activity), W badge from real completed work.
// Tank diagram engine — pure TS port of handover Tech Spec B (B1–B11).
// Decides WHAT the drawing shows and WHERE labels sit; rendering is
// src/diagram.tsx. Every decision carries its evidence or is named assumed.

// ---- Sump count evidence precedence (Spec B5) ----
export function sumpCount(e: {
  handChoice?: number | null; namedSumps?: string[] | null; manholeCoversIn?: number[] | null;
  stpSensorYes?: boolean; fillSensorYes?: boolean; sumpSensorCount?: number | null;
  olderListCount?: number | null; otherSumpOnRecord?: boolean;
}): { count: number; how: string; conflict: boolean; needsChoice: boolean } {
  if (e.handChoice) return { count: e.handChoice, how: 'Chosen by hand (saved with date).', conflict: false, needsChoice: false };
  if (e.namedSumps && e.namedSumps.length) {
    const n = Math.min(3, e.namedSumps.length);
    if (n === 1 && (e.otherSumpOnRecord || (e.olderListCount || 0) >= 2))
      return { count: 2, how: 'Newest list names 1 sump but other sump/sensor evidence exists — 1 not trusted.', conflict: true, needsChoice: false };
    return { count: n, how: `Sump list in newest report names ${n}: ${e.namedSumps.join(', ')}.`, conflict: !!(e.olderListCount && e.olderListCount !== n && n >= 2), needsChoice: false };
  }
  if (e.manholeCoversIn && e.manholeCoversIn.length) {
    const n = e.manholeCoversIn.filter(d => d >= 20).length;
    if (n) return { count: Math.min(3, n), how: `${n} manhole cover(s) ≥20" are sumps (8–18" are risers).`, conflict: false, needsChoice: false };
  }
  if (e.stpSensorYes && e.fillSensorYes) return { count: 2, how: 'STP sump sensor and fill sump sensor both answered yes.', conflict: false, needsChoice: false };
  if (e.sumpSensorCount) return { count: Math.min(3, e.sumpSensorCount), how: 'Equipment list sump-sensor count (dispenser sump sensors excluded).', conflict: false, needsChoice: false };
  return { count: 2, how: 'No evidence — drawn with 2 (fill + piping) until someone chooses.', conflict: false, needsChoice: true };
}
// ---- Dispenser proof (Spec B6) ----
const DISPENSER_PROOF = ['dispenser number', 'dispenser make', 'dispenser model', 'dispenser serial', 'hose id', 'swivel', 'breakaway', 'nozzle', 'shear valve', 'udc present', 'dispenser sumps: yes'];
const DISPENSER_NEVER = ['all dispenser hoses', 'all emergency stops', 'all tank and dispenser sump sensors', 'dispenser sumps maintained', 'shear valve and solenoid compliance'];
export function dispenserProof(answers: { question: string; answer: string }[]): { proven: boolean; how: string } {
  for (const a of answers) {
    const q = a.question.toLowerCase(); const v = a.answer.trim().toLowerCase();
    if (DISPENSER_NEVER.some(n => q.includes(n))) continue;
    if (['n', 'no', 'n/a', 'x', 'none', 'unknown', 'not present', ''].includes(v)) continue;
    if (DISPENSER_PROOF.some(p => q.includes(p))) return { proven: true, how: `Report's own dispenser detail: "${a.question}" = ${a.answer}.` };
  }
  return { proven: false, how: 'No dispenser proof — general checklist questions prove nothing. Line ends "No dispenser on record".' };
}


export type TankType = 'UST' | 'AST' | '';
export type SystemKind = 'oil-water-separator' | 'used-oil' | 'emergency-generator' | 'motor-fuel' | 'heating-oil' | 'other';
export type LayoutKind = 'outdoor' | 'heating-indoor' | 'sub-base' | 'day-tank';

export interface DiagramTank {
  id: string; label: string; type: TankType; capacity: number | null; product: string;
  construction: string; status: string; // 'Closed' greys the drawing
  location?: string; use?: string; dispensingMethod?: string; pumpType?: string;
  piping?: string; pipingWalls?: string; overfillDevice?: string; remoteFill?: boolean;
  otherNames?: string; photoVerdict?: 'sub-base' | 'day-tank' | null; // B10 photo table
  typeHow?: string; installYear?: number; diked?: boolean; baseLabel?: string;
  transferStation?: boolean; alarm90?: boolean; ventWhistle?: boolean; turbineShutdown?: boolean;
  systemOverride?: SystemKind; // manual override beats name/product evidence
}
export interface DiagramComponent {
  id: string; kind: string; label: string; model?: string; serial?: string;
  installDate?: string; autoAdded?: boolean; status?: string; lastTest?: string;
  result?: string; recentWorkOrder?: boolean; // completed WO in last 365d → "W" badge
  workOrder?: { number: string; date: string; notes: string };
  checklistStatus?: 'deficiency' | 'ok' | 'listed'; required?: boolean;
}
export interface ReportDetail { detail: string; value: string; report: string; date: string }
export interface ChecklistAnswer { question: string; answer: string; report?: string; date?: string }

export interface DiagramEvidence {
  reportDetails?: ReportDetail[];            // B3: 8 details across reports
  handChoices?: Record<string, string>;      // detail -> chosen value (dated in UI)
  checklist?: ChecklistAnswer[];             // newest first
  sump?: Parameters<typeof sumpCount>[0] & { namedRoles?: string[] };
  dispenserAnswers?: ChecklistAnswer[];
  manualNotes?: string[]; // provenance lines for active manual overrides
}

const lc = (s?: string | null) => (s || '').toLowerCase();
const has = (s: string, ...words: string[]) => words.some(w => s.includes(w));

// ---------- B3: newest report wins; disagreements shown ----------
export const DIAGRAM_DETAILS = ['tank type', 'walls', 'capacity', 'product', 'use', 'pump type', 'piping walls', 'overfill device'];
export interface ResolvedDetail {
  detail: string; value: string | null; source: string | null;
  disagreements: { value: string; sources: string[] }[]; handChosen: boolean;
}
export function resolveDetails(details: ReportDetail[], handChoices: Record<string, string> = {}): ResolvedDetail[] {
  return DIAGRAM_DETAILS.map(detail => {
    const rows = details.filter(d => d.detail === detail)
      .sort((a, b) => b.date.localeCompare(a.date));
    // A report giving two values for one tank is ignored for that detail.
    const byReport = new Map<string, Set<string>>();
    rows.forEach(r => { if (!byReport.has(r.report)) byReport.set(r.report, new Set()); byReport.get(r.report)!.add(r.value); });
    const usable = rows.filter(r => {
      if (byReport.get(r.report)!.size > 1) return false;
      // Bucket/sump tests never decide the tank's walls.
      if (detail === 'walls' && /bucket|sump/i.test(r.report)) return false;
      return true;
    });
    const byValue = new Map<string, string[]>();
    usable.forEach(r => { if (!byValue.has(r.value)) byValue.set(r.value, []); byValue.get(r.value)!.push(`${r.report} ${r.date}`); });
    const newest = usable[0] || null;
    const hand = handChoices[detail];
    const handValid = !!hand; // manual override beats reports, even a value no report offers
    return {
      detail,
      value: handValid ? hand : newest?.value ?? null,
      source: handValid ? 'manual override' : newest ? `${newest.report} ${newest.date}` : null,
      disagreements: byValue.size > 1 ? [...byValue].map(([value, sources]) => ({ value, sources })) : [],
      handChosen: !!handValid,
    };
  });
}

// ---------- B4: which system, which mode ----------
export interface SystemDecision {
  system: SystemKind; mode: string; layout: LayoutKind; assumed: string[];
  facts: string[]; doubleWall: boolean; doubleWallNote: string;
  overfill: string; remoteFill: boolean; indoor: boolean;
}
export function sysOf(t: DiagramTank, components: DiagramComponent[], checklist: ChecklistAnswer[] = []): SystemDecision {
  const name = lc(`${t.label} ${t.otherNames || ''}`);
  const loc = lc(t.location); const use = lc(t.use); const product = lc(t.product);
  const disp = lc(t.dispensingMethod); const pump = lc(t.pumpType); const piping = lc(t.piping);
  const facts: string[] = []; const assumed: string[] = [];
  const answers = checklist.map(a => `${lc(a.question)}=${lc(a.answer)}`).join(' ');
  const dayTankSensorAnswered = /day tank sensor/.test(answers) && !/day tank sensor[^=]*=(n|no|n\/a|x)\b/.test(answers);
  const hasDispenserRecord = components.some(c => c.kind === 'dispenser');
  const hasLLD = components.some(c => c.kind === 'alld' || c.kind === 'line-leak-detector');

  let system: SystemKind;
  if (t.systemOverride) { system = t.systemOverride; facts.push('System set by manual override (beats name/product evidence).'); }
  else if (has(name + ' ' + loc, 'o/w', 'oil water sep', 'oil/water separator', 'oil-water separator')) { system = 'oil-water-separator'; facts.push('Name/location says oil/water separator.'); }
  else if (has(name + use + product, 'used oil', 'waste oil')) { system = 'used-oil'; facts.push('Used/waste oil on record.'); }
  else if (has(name, 'generator', 'day tank') || /\bgen\b/.test(name) || dayTankSensorAnswered) {
    system = 'emergency-generator'; facts.push(dayTankSensorAnswered ? 'Day-tank sensor questions answered.' : 'Generator/day tank on record.');
  } else if (has(product, 'gasoline', 'e85', 'e-85', 'kerosene') || hasDispenserRecord || has(use, 'vehicle', 'dispensing', 'motor fuel')) {
    system = 'motor-fuel'; facts.push(hasDispenserRecord ? 'Dispensers on record.' : `Product/use: ${t.product}${t.use ? ' / ' + t.use : ''}.`);
  } else if (has(product, 'fuel oil', 'heating') || has(use, 'heat', 'boiler')) { system = 'heating-oil'; facts.push('Heating oil / boiler on record.'); }
  else if (has(product, 'diesel')) { system = 'emergency-generator'; assumed.push('Diesel with nothing else — drawn as generator (assumed).'); }
  else { system = 'other'; facts.push('No system evidence — drawn as other.'); }

  let mode = ''; let layout: LayoutKind = 'outdoor'; let indoor = false;
  if (system === 'motor-fuel') {
    const suctionEvidence = has(pump + piping + disp, 'suction');
    if (suctionEvidence && has(piping + disp + answers, 'exempt', 'european', 'safe suction')) { mode = 'european-suction'; facts.push('Safe (European) suction: check valve at dispenser, line drains back, exempt from line leak test.'); }
    else if (suctionEvidence && /suction leak detection/.test(answers) && !/exempt/.test(answers)) {
      mode = 'american-suction'; facts.push('American suction: check valve at tank top, line stays full, needs line leak detection.');
    } else if (suctionEvidence) { mode = 'suction'; facts.push('Suction: dispenser pumps pull fuel; no tank pump, no line leak detector.'); }
    else if (has(pump, 'submersible') || has(piping + disp, 'pressurized') || hasLLD
      || /pressurized line leak|stp pressure/.test(answers) || /shear valves?[^=]*=(y|yes)/.test(answers)) {
      mode = 'pressurized'; facts.push(hasLLD ? 'Line leak detector on record → pressurized.' : 'Pressurized piping/pump on record.');
    }
    else if (t.type === 'AST') { mode = 'suction'; assumed.push('AST with no piping evidence — drawn as suction.'); }
    else { mode = 'pressurized'; assumed.push('UST with no piping evidence — drawn as pressurized (default pump type).'); }
  }
  if (system === 'heating-oil') {
    indoor = t.type === 'AST' && (has(loc, 'indoor', 'basement', 'cellar', 'mechanical', 'vault', 'room')
      || (!loc && (t.capacity ?? 0) <= 2000));
    if (indoor && !loc) assumed.push('No location, ≤2,000 gal AST — basement location assumed.');
    if (indoor) { layout = 'heating-indoor'; facts.push('Indoor AST — basement room layout.'); }
    mode = has(disp, 'heating system (suction)') ? 'suction' : 'supply-and-return';
    if (mode === 'supply-and-return') assumed.push('Supply and return lines (two-pipe burner) unless dispensing method says suction.');
    if (/pump transfer station|oil pump set/.test(answers + disp)) facts.push('Oil pump set / transfer station on record.');
  }
  if (system === 'emergency-generator') {
    if (has(name, 'day tank') || t.photoVerdict === 'day-tank') { mode = 'day-tank'; layout = 'day-tank'; facts.push(t.photoVerdict === 'day-tank' ? 'Photos showed a day tank.' : 'Name says day tank.'); }
    else if (t.photoVerdict === 'sub-base' || (t.type === 'AST' && has(name, 'sub-base', 'belly', 'base tank', 'enclosure', 'beneath', 'under the generator'))) {
      mode = 'sub-base'; layout = 'sub-base'; facts.push(t.photoVerdict === 'sub-base' ? 'Photos showed generator standing on its tank.' : 'Name says sub-base/belly/base tank.');
    } else if (t.transferStation || /transfer station|transfer pump/.test(answers + disp) || dayTankSensorAnswered || ((t.capacity ?? 0) >= 2000 && t.type === 'UST')) {
      mode = 'transfer'; facts.push('Transfer station / day-tank sensors / underground ≥2,000 gal.');
      if ((t.capacity ?? 0) >= 2000 && t.type === 'UST' && !t.transferStation && !/transfer/.test(answers + disp)) assumed.push('Transfer pump and day tank for large underground generator tank (assumed).');
    } else { mode = 'direct'; facts.push(t.type === 'AST' ? 'Direct supply: aboveground tank beside generator.' : 'Direct supply: generator on pad draws straight from tank.'); }
    if ((mode === 'sub-base' || mode === 'direct') && !t.type) assumed.push('No tank type on record — drawn aboveground.');
  }

  const construction = lc(t.construction);
  const interstitialSensor = components.some(c => c.kind === 'sensor' && /interstitial/i.test(c.label));
  let doubleWall = has(construction, 'double', 'dw', 'fiberglass-clad', 'interstitial') || interstitialSensor;
  let doubleWallNote = doubleWall ? 'Double-wall on record' + (interstitialSensor ? ' (interstitial sensor on record)' : '') + '.' : 'Single-wall on record.';
  if (t.type === 'UST' && !doubleWall) {
    doubleWall = true;
    doubleWallNote = 'Drawn double-wall as underground tanks are required to be'
      + (has(construction, 'single') ? ' — record says single-wall, worth checking on site.' : '.');
    assumed.push(doubleWallNote);
  }
  const overfill = lc(t.overfillDevice).includes('ball') ? 'ball float'
    : lc(t.overfillDevice).includes('alarm') ? 'alarm'
    : lc(t.overfillDevice).includes('valve') || lc(t.overfillDevice).includes('shut') ? 'shut-off valve'
    : (t.type === 'UST' && system === 'motor-fuel') ? 'shut-off valve (default)' : 'alarm (default)';
  if (overfill.includes('default')) assumed.push(`Overfill device: ${overfill}.`);
  return { system, mode, layout, assumed, facts, doubleWall, doubleWallNote, overfill, remoteFill: !!t.remoteFill, indoor };
}

// ---------- Guide variants: 6 systems / 18 variants / 4 layouts ----------
export interface DiagramVariant { id: string; system: string; label: string; layout: LayoutKind; guideTanks: number; picture: string; when: string; fuelFlow: string }
export const DIAGRAM_VARIANTS: DiagramVariant[] = [
  { id:'mf-ust-pressurized', system:'Motor fuel', label:'Underground, pressurized', layout:'outdoor', guideTanks:79, picture:'1', when:'UST + submersible/LLD/pressurized evidence', fuelFlow:'A submersible pump in the tank-top sump pushes fuel through the line leak detector to the dispensers; each dispenser has a shear valve in its sump.' },
  { id:'mf-ust-suction', system:'Motor fuel', label:'Underground, suction', layout:'outdoor', guideTanks:16, picture:'2', when:'UST + suction evidence', fuelFlow:'Each dispenser pump pulls fuel up the line. No pump in the tank and no line leak detector; the piping riser ends in a suction stub.' },
  { id:'mf-ust-safe-suction', system:'Motor fuel', label:'Underground, safe (European) suction', layout:'outdoor', guideTanks:4, picture:'3', when:'Suction + exempt/European/safe', fuelFlow:'Suction with the check valve at the dispenser pump, so the line drains back to the tank if it leaks — exempt, no line leak test required.' },
  { id:'mf-ust-american-suction', system:'Motor fuel', label:'Underground, American suction', layout:'outdoor', guideTanks:2, picture:'4', when:'Suction + non-exempt suction leak detection', fuelFlow:'Suction with the check valve at the tank top, so the line stays full; it needs line leak detection.' },
  { id:'mf-ast-suction', system:'Motor fuel', label:'Aboveground, suction', layout:'outdoor', guideTanks:17, picture:'5', when:'AST motor fuel, suction/default', fuelFlow:'Tank on saddles on a pad; the line goes up and over the tank to the dispensers. No sump box on an aboveground tank.' },
  { id:'mf-ast-safe-suction', system:'Motor fuel', label:'Aboveground, safe (European) suction', layout:'outdoor', guideTanks:9, picture:'6', when:'AST + safe suction evidence', fuelFlow:'Aboveground safe suction: check valve at each dispenser pump, line drains back to the tank.' },
  { id:'heat-ust-supply-return', system:'Heating oil', label:'Underground, supply and return', layout:'outdoor', guideTanks:264, picture:'7', when:'UST heating, dispensing not suction', fuelFlow:"The burner's fuel pump draws oil from the tank; oil the burner does not use goes back through the return line." },
  { id:'heat-ust-suction', system:'Heating oil', label:'Underground, one suction line', layout:'outdoor', guideTanks:34, picture:'8', when:'Dispensing method “Heating system (suction)”', fuelFlow:'One suction line to the burner, no return line.' },
  { id:'heat-ast-outside', system:'Heating oil', label:'Aboveground outside', layout:'outdoor', guideTanks:49, picture:'9', when:'AST heating, outdoor location', fuelFlow:'Tank on a pad outside the building; supply and return run to the boiler room.' },
  { id:'heat-indoor', system:'Heating oil', label:'Tank inside the building', layout:'heating-indoor', guideTanks:5, picture:'10', when:'AST + basement/vault/mechanical, or ≤2,000 gal no location', fuelFlow:'Tank on legs in the basement/boiler room; fill and vent run up and out through the outside wall.' },
  { id:'gen-transfer', system:'Generator', label:'Transfer pump and day tank', layout:'outdoor', guideTanks:78, picture:'11', when:'Transfer station / day-tank sensors / UST ≥2,000 gal', fuelFlow:'Transfer pump set lifts fuel to the day tank; day tank feeds the engine; overflow returns to the storage tank.' },
  { id:'gen-ust-direct', system:'Generator', label:'Underground, direct supply', layout:'outdoor', guideTanks:23, picture:'12', when:'Generator, no transfer evidence, UST', fuelFlow:'Generator on a pad; its engine pump draws straight from the tank through supply and return lines.' },
  { id:'gen-ast-direct', system:'Generator', label:'Aboveground, direct supply', layout:'outdoor', guideTanks:39, picture:'13', when:'Generator, no transfer evidence, AST', fuelFlow:'Aboveground tank beside the generator; engine pump draws direct through supply and return.' },
  { id:'gen-sub-base', system:'Generator', label:'Sub-base tank', layout:'sub-base', guideTanks:18, picture:'14', when:'Photo verdict or sub-base/belly/base name (AST)', fuelFlow:'Generator enclosure stands on its rectangular tank; supply and return rise to the engine.' },
  { id:'gen-day-tank', system:'Generator', label:'Day tank', layout:'day-tank', guideTanks:6, picture:'15, 16', when:'Name says day tank or photos show one', fuelFlow:'Transfer pump brings fuel from main storage; floats control level; line runs to engine; overflow returns to main tank.' },
  { id:'used-ust', system:'Used oil', label:'Used oil, underground', layout:'outdoor', guideTanks:10, picture:'17', when:'Used/waste oil, UST', fuelFlow:'Tank only — used oil collected and pumped out; no dispensing equipment.' },
  { id:'used-ast', system:'Used oil', label:'Used oil, aboveground', layout:'outdoor', guideTanks:10, picture:'18', when:'Used/waste oil, AST', fuelFlow:'Tank only on a pad — used oil collected and pumped out.' },
  { id:'separator', system:'Oil/water separator', label:'Oil/water separator', layout:'outdoor', guideTanks:3, picture:'19', when:'o/w or oil water sep in name/location', fuelFlow:'Tank only — oily water separates; oil layer is removed, water discharges.' },
  { id:'storage', system:'Storage tank', label:'Storage tank (use not known)', layout:'outdoor', guideTanks:16, picture:'20', when:'No system evidence', fuelFlow:'Tank only — use not recorded; title is the only difference.' },
];
export function variantOf(t: DiagramTank, d: SystemDecision): DiagramVariant {
  const ast = t.type === 'AST';
  const id = d.system === 'motor-fuel'
    ? ast ? (d.mode === 'european-suction' ? 'mf-ast-safe-suction' : 'mf-ast-suction')
      : d.mode === 'pressurized' ? 'mf-ust-pressurized' : d.mode === 'european-suction' ? 'mf-ust-safe-suction'
      : d.mode === 'american-suction' ? 'mf-ust-american-suction' : 'mf-ust-suction'
    : d.system === 'heating-oil'
    ? d.layout === 'heating-indoor' ? 'heat-indoor' : ast ? 'heat-ast-outside' : d.mode === 'suction' ? 'heat-ust-suction' : 'heat-ust-supply-return'
    : d.system === 'emergency-generator'
    ? d.mode === 'day-tank' ? 'gen-day-tank' : d.mode === 'sub-base' ? 'gen-sub-base' : d.mode === 'transfer' ? 'gen-transfer' : ast ? 'gen-ast-direct' : 'gen-ust-direct'
    : d.system === 'used-oil' ? (ast ? 'used-ast' : 'used-ust')
    : d.system === 'oil-water-separator' ? 'separator' : 'storage';
  return DIAGRAM_VARIANTS.find(v => v.id === id)!;
}
export function worstTankStatus(components: DiagramComponent[], closed: boolean): string {
  if (closed) return 'closed';
  const rank: Record<string, number> = { failed: 5, overdue: 5, 'due-soon': 3, current: 1, 'no-record': 0 };
  let worst = 'no-record';
  for (const c of components) {
    const st = c.status && c.status !== 'no-record' ? c.status
      : c.checklistStatus === 'deficiency' ? 'failed' : c.checklistStatus === 'ok' ? 'current' : 'no-record';
    if ((rank[st] ?? 0) > (rank[worst] ?? 0)) worst = st;
  }
  return worst;
}

// ---------- B5: sump plan ----------
export interface SumpPlan { count: number; how: string; conflict: boolean; needsChoice: boolean; slots: string[] }
export function sumpPlan(t: DiagramTank, components: DiagramComponent[], e: DiagramEvidence['sump'] = {}): SumpPlan {
  if (t.type === 'AST') return { count: 0, how: 'Aboveground — no tank-top sumps.', conflict: false, needsChoice: false, slots: [] };
  const fillSensor = components.some(c => /fill.*sensor/i.test(c.label));
  const stpSensor = components.some(c => /(stp|piping).*sensor/i.test(c.label));
  const r = sumpCount({
    ...e,
    stpSensorYes: e?.stpSensorYes ?? (stpSensor && fillSensor ? true : undefined),
    fillSensorYes: e?.fillSensorYes ?? (stpSensor && fillSensor ? true : undefined),
    otherSumpOnRecord: e?.otherSumpOnRecord ?? components.some(c => c.kind === 'sump'),
  });
  const named = (e?.namedRoles || e?.namedSumps || []).map(s => lc(s));
  let slots: string[];
  if (r.count === 1) slots = ['Combined sump (all components)'];
  else if (named.length >= r.count) slots = named.slice(0, r.count).map(s => /fill/.test(s) ? 'Fill sump' : /probe/.test(s) ? 'Probe sump' : /vent/.test(s) ? 'Vent sump' : /interstitial/.test(s) ? 'Interstitial sump' : 'Piping sump');
  else slots = r.count === 2 ? ['Fill-side sump', 'Piping sump'] : ['Fill sump', 'Probe sump', 'Piping sump'];
  return { ...r, slots };
}

// ---------- B6: dispenser prune ----------
export function dspPrune(components: DiagramComponent[], answers: ChecklistAnswer[] = []): { kept: DiagramComponent[]; pruned: DiagramComponent[]; proven: boolean; how: string } {
  const proof = dispenserProof(answers);
  const kept: DiagramComponent[] = []; const pruned: DiagramComponent[] = [];
  for (const c of components) {
    const isDispenserPart = c.kind === 'dispenser' || c.kind === 'dispenser-sump';
    const ownProof = !!(c.model || c.serial || c.installDate || c.lastTest);
    if (isDispenserPart && c.autoAdded && !ownProof && !proof.proven) pruned.push(c); // findings move to tank (UI note)
    else kept.push(c);
  }
  return { kept, pruned, proven: proof.proven, how: proof.how };
}

// ---------- B9: tank-type inference ----------
export function inferTankType(text: string, answers: ChecklistAnswer[] = []): { type: TankType; reason: string; underground: number; aboveground: number } {
  const yesAnswers = answers.filter(a => /^(y|yes|pass|present|installed)$/i.test(a.answer.trim()))
    .map(a => lc(a.question)).join(' ');
  const hay = lc(text) + ' ' + yesAnswers;
  const ugWords = ['underground', 'top slab', 'manhole', 'stp', 'turbine', 'tank sump', 'fill sump', 'monitoring well', 'cathodic',
    'dispenser sump', 'line leak detector', 'containment sump', 'line test'];
  const agWords = ['aboveground', 'dike', 'containment area', 'day tank', 'sub-base', 'vault', 'basement', 'boiler room',
    'generator room', 'saddle', 'legs', 'skid'];
  const ug = ugWords.filter(w => hay.includes(w)).length;
  const ag = agWords.filter(w => hay.includes(w)).length;
  if (ug && !ag) return { type: 'UST', reason: `Underground evidence only (${ug} markers).`, underground: ug, aboveground: ag };
  if (ag && !ug) return { type: 'AST', reason: `Aboveground evidence only (${ag} markers).`, underground: ug, aboveground: ag };
  if (ug - ag >= 2) return { type: 'UST', reason: `Underground leads by ${ug - ag}.`, underground: ug, aboveground: ag };
  if (ag - ug >= 2) return { type: 'AST', reason: `Aboveground leads by ${ag - ug}.`, underground: ug, aboveground: ag };
  return { type: '', reason: 'Evidence does not settle UST vs AST — drawn underground, dashed, until known.', underground: ug, aboveground: ag };
}

// ---------- Layout: engineering cross-section (B7, redrawn) ----------
// Realistic section drawing: pavement, soil strata, excavation, tank shell
// with annulus + liquid level, sumps, piping, equipment, dimensions,
// title block and legend. Decision logic above is unchanged.
export interface PlacedPart {
  n: number; componentId: string; kind: string; label: string; status: string;
  x: number; y: number; labelText: string; labelBox: Box; recentWorkOrder: boolean; sumpIndex?: number;
  tooltip: string;
}
export interface ImpliedPart { label: string; why: string; x: number; y: number; labelBox: Box; sumpIndex?: number }
export type TankTopRole = 'fill' | 'spill-bucket' | 'overfill' | 'vent' | 'atg' | 'interstitial' | 'piping' | 'stp' | 'alld' | 'sump-sensor';
// Sump grouping (DIAGRAM-OVERRIDES-SCOPE.md §4): 1 combines ALL tank-top
// components in one box; 2 = fill-side + piping; 3 = fill + probe + piping.
export const SUMP_GROUPS: Record<number, { label: string; roles: TankTopRole[] }[]> = {
  1: [{ label: 'Combined sump (all components)', roles: ['fill', 'spill-bucket', 'overfill', 'vent', 'atg', 'interstitial', 'piping', 'stp', 'alld', 'sump-sensor'] }],
  2: [{ label: 'Fill-side sump', roles: ['fill', 'spill-bucket', 'overfill', 'vent', 'atg', 'interstitial', 'sump-sensor'] },
      { label: 'Piping sump', roles: ['piping', 'stp', 'alld', 'sump-sensor'] }],
  3: [{ label: 'Fill sump', roles: ['fill', 'spill-bucket', 'overfill', 'vent', 'sump-sensor'] },
      { label: 'Probe sump', roles: ['atg', 'interstitial', 'sump-sensor'] },
      { label: 'Piping sump', roles: ['piping', 'stp', 'alld', 'sump-sensor'] }],
};
export const sumpIndexForRole = (count: number, role: TankTopRole) =>
  (SUMP_GROUPS[count] || SUMP_GROUPS[2]).findIndex(g => g.roles.includes(role));
export interface SumpGroup extends SumpGeometry { roles: TankTopRole[]; componentIds: string[] }
export interface Box { x: number; y: number; w: number; h: number }
export interface Primitive { kind: 'rect' | 'line' | 'path' | 'text' | 'circle' | 'ellipse' | 'polygon'; [k: string]: string | number | boolean | undefined }
export interface SumpGeometry { label: string; box: Box; riserX: number; neck: Box }
export interface DiagramGeometry {
  tank: Box; tangent: { x1: number; x2: number };
  sumps: SumpGeometry[]; topFittings: { label: string; box: Box }[];
}
export interface DiagramLayout {
  decision: SystemDecision; sump: SumpPlan; details: ResolvedDetail[];
  width: number; height: number; primitives: Primitive[]; parts: PlacedPart[];
  implied: ImpliedPart[]; alsoOnRecord: (DiagramComponent & { n: number })[]; prunedDispensers: DiagramComponent[];
  facts: string[]; assumptions: string[]; closed: boolean; unknownType: boolean;
  dispenserNote: string | null; geometry: DiagramGeometry; sumpGroups: SumpGroup[]; variant: DiagramVariant; title: string; fuelFlow: string; tankStatus: string; disagreementMarkers: { detail: string; x: number; y: number }[];
}
export const truncateLabel = (s: string, max = 19) => (s.length > max ? s.slice(0, max - 1) + '…' : s);
const labelBox = (x: number, y: number, text: string): Box => {
  const w = Math.min(158, text.length * 6.1 + 10);
  return { x: Math.max(14, Math.min(880 - w - 14, x - w / 2)), y: y - 8, w, h: 15 };
};
export function findLabelOverlaps(boxes: { label: string; box: Box }[]): [string, string][] {
  const out: [string, string][] = [];
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const a = boxes[i].box, b = boxes[j].box;
    if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h) out.push([boxes[i].label, boxes[j].label]);
  }
  return out;
}
const STATUS_COLOR: Record<string, string> = {
  failed: '#b42318', overdue: '#b42318', 'due-soon': '#dc6803', current: '#067647', 'no-record': '#98a2b3',
};
export const statusColor = (s?: string) => STATUS_COLOR[lc(s)] || '#0c2b26';

const SLOT_KINDS: Record<string, string[]> = {
  fill: ['fill', 'spill-bucket'], 'fill-sump': ['sump'], atg: ['atg'], interstitial: ['sensor'],
  vent: ['vent'], 'piping-sump': ['sump'], alld: ['alld', 'line-leak-detector'], overfill: ['overfill'],
  dispenser: ['dispenser'], cathodic: ['cathodic'], 'monitoring-well': ['monitoring-well'],
  'float-switch': ['float-switch'], 'rupture-sensor': ['sensor'], gauge: ['gauge'], 'leak-switch': ['leak-switch'],
};
const INK = '#1d2b33', STEEL = '#47616e', FAINT = '#8496a1', PAPER = '#fdfdfb';

export function buildDiagram(t: DiagramTank, componentsIn: DiagramComponent[], ev: DiagramEvidence = {}): DiagramLayout {
  const details = resolveDetails(ev.reportDetails || [], ev.handChoices || {});
  const decision = sysOf(t, componentsIn, ev.checklist || []);
  const sump = sumpPlan(t, componentsIn, ev.sump);
  const { kept, pruned, proven, how: dispHow } = dspPrune(componentsIn, ev.dispenserAnswers || []);
  const closed = lc(t.status) === 'closed';
  const variant = variantOf(t, decision);
  const tankStatus = worstTankStatus(kept, closed);
  const unknownType = !t.type;
  const W = 880, H = 540;
  const prims: Primitive[] = [];
  const geometry: DiagramGeometry = { tank: { x: 0, y: 0, w: 0, h: 0 }, tangent: { x1: 0, x2: 0 }, sumps: [], topFittings: [] };
  const setTank = (x: number, y: number, w: number, h: number) => {
    const r = Math.min(46, h * 0.42);
    geometry.tank = { x, y, w, h }; geometry.tangent = { x1: x + r, x2: x + w - r };
  };
  // Tank-top sump: full box inside the shell tangent lines, floor on tank
  // top, neck/riser connecting down to the tank fitting. Never overhangs.
  // Wide/grouped sump: explicit span, clamped inside tangent lines.
  const registerSump = (label: string, x1: number, x2: number, top: number, riserX: number) => {
    const { tank, tangent } = geometry;
    const bx1 = Math.max(tangent.x1, x1), bx2 = Math.min(tangent.x2, x2);
    const box = { x: bx1, y: top, w: bx2 - bx1, h: tank.y - top };
    const neck = { x: riserX - 7, y: tank.y, w: 14, h: 10 };
    geometry.sumps.push({ label, box, riserX, neck });
    return box;
  };
  const parts: PlacedPart[] = []; const implied: ImpliedPart[] = [];
  const used = new Set<string>();
  const facts = [...decision.facts, decision.doubleWallNote, `Sump count ${sump.count}: ${sump.how}`];
  const assumptions = [...decision.assumed];
  if (unknownType) assumptions.push('Tank type unknown — drawn underground with dashed outline.');
  if (closed) facts.push('Tank closed — drawing greyed with CLOSED badge.');
  details.filter(d => d.value).forEach(d => facts.push(`${d.detail}: ${d.value} (${d.source}).`));
  (ev.manualNotes || []).forEach(n => facts.push(n));

  const numbered = kept.map((c, i) => ({ ...c, n: i + 1 }));
  const place = (slot: string, x: number, y: number, labelY: number, match?: (c: DiagramComponent) => boolean, labelX = x, sumpIndex?: number) => {
    const c = numbered.find(c => !used.has(c.id) && (match ? match(c) : (SLOT_KINDS[slot] || []).includes(c.kind)));
    if (!c) return null;
    used.add(c.id);
    const labelText = truncateLabel(c.label);
    const p: PlacedPart = {
      n: c.n, componentId: c.id, kind: c.kind, label: c.label, status: c.status || 'current',
      x, y, labelText, labelBox: labelBox(labelX, labelY, labelText), recentWorkOrder: !!c.recentWorkOrder, sumpIndex,
      tooltip: c.n + '. ' + c.label + (c.model ? ' · ' + c.model : '') + (c.lastTest ? ' · last test ' + c.lastTest : '') + ' · ' + (c.status || 'current') + (c.workOrder ? ' · W: ' + c.workOrder.number + ' ' + c.workOrder.date + ' — ' + c.workOrder.notes : c.recentWorkOrder ? ' · W: work order in last 365d' : ''),
    };
    parts.push(p); return p;
  };
  const imply = (label: string, why: string, x: number, y: number, labelY = y - 18, labelX = x, sumpIndex?: number) => {
    implied.push({ label, why, x, y, labelBox: labelBox(labelX, labelY, truncateLabel(label)), sumpIndex });
  };
  const R = (x: number, y: number, w: number, h: number, fill: string, stroke = 'none', sw = 1, rx = 0, dash = '', opacity?: number) =>
    prims.push({ kind: 'rect', x, y, w, h, rx, fill, stroke, sw, dash, opacity });
  const L = (x1: number, y1: number, x2: number, y2: number, stroke = INK, sw = 1.4, dash = '') =>
    prims.push({ kind: 'line', x1, y1, x2, y2, stroke, sw, dash });
  const P = (d: string, fill = 'none', stroke = INK, sw = 1.6, dash = '', opacity?: number) =>
    prims.push({ kind: 'path', d, fill, stroke, sw, dash, opacity });
  const T = (x: number, y: number, text: string, size = 10.5, fill = '#344054', weight = 500, anchor = 'middle', spacing?: number) =>
    prims.push({ kind: 'text', x, y, text, size, fill, weight, anchor, spacing });
  const C = (cx: number, cy: number, r: number, fill: string, stroke = INK, sw = 1.4, dash = '') =>
    prims.push({ kind: 'circle', cx, cy, r, fill, stroke, sw, dash });

  const productColor = closed ? '#c3ccd2' : /gasoline/.test(lc(t.product)) ? 'url(#liqGas)' : /used/.test(lc(t.product)) ? 'url(#liqUsed)'
    : /water/.test(lc(t.product)) ? 'url(#liqWater)' : /fuel oil|heating/.test(lc(t.product)) ? 'url(#liqHeat)' : 'url(#liqDiesel)';
  const tankPath = (x: number, y: number, w: number, h: number) => {
    const r = Math.min(46, h * 0.42);
    return `M ${x + r} ${y} H ${x + w - r} Q ${x + w} ${y} ${x + w} ${y + h / 2} Q ${x + w} ${y + h} ${x + w - r} ${y + h} H ${x + r} Q ${x} ${y + h} ${x} ${y + h / 2} Q ${x} ${y} ${x + r} ${y} Z`;
  };
  // Tank shell: outer wall, annulus, inner wall, liquid, level gauge marks.
  const drawTank = (x: number, y: number, w: number, h: number, level = closed ? 0.14 : 0.62) => {
    P(tankPath(x, y, w, h), closed ? '#e8ecee' : 'url(#tankShell)', closed ? '#7d8a93' : statusColor(tankStatus === 'no-record' ? 'no-record' : tankStatus), 3.2, unknownType ? '8 5' : '');
    if (decision.doubleWall) {
      P(tankPath(x + 7, y + 7, w - 14, h - 14), 'none', '#7d97a3', 1.1, '4 3');
      P(tankPath(x + 14, y + 14, w - 28, h - 28), '#f4f8f7', STEEL, 1.8);
    }
    const ix = x + (decision.doubleWall ? 14 : 5), iw = w - (decision.doubleWall ? 28 : 10);
    const iy = y + (decision.doubleWall ? 14 : 5), ih = h - (decision.doubleWall ? 28 : 10);
    const ly = iy + ih * (1 - level);
    P(`M ${ix + 16} ${ly} H ${ix + iw - 16} Q ${ix + iw} ${ly + 6} ${ix + iw} ${iy + ih / 2} Q ${ix + iw} ${iy + ih} ${ix + iw - 34} ${iy + ih} H ${ix + 34} Q ${ix} ${iy + ih} ${ix} ${iy + ih / 2} Q ${ix} ${ly + 6} ${ix + 16} ${ly} Z`,
      productColor, 'none', 0, '', 0.92);
    L(ix + 16, ly, ix + iw - 16, ly, 'rgba(255,255,255,.75)', 1.6);
    // level ticks + % callout
    [0.25, 0.5, 0.75].forEach(f => { const ty = iy + ih * (1 - f); L(ix + iw - 26, ty, ix + iw - 16, ty, 'rgba(29,43,51,.45)', 1); });
    const tankTitle = `${t.label} · ${t.capacity ? t.capacity.toLocaleString() + ' gal' : ''} ${t.product}`;
    T(x + w / 2, ly - 10, tankTitle.length > Math.floor(w / 8.2) ? tankTitle.slice(0, Math.floor(w / 8.2) - 1) + '…' : tankTitle, 13.5, INK, 750);
    T(x + w / 2, ly + 22, `${Math.round(level * 100)}% · ${decision.doubleWall ? 'double wall (interstitial space)' : 'single-wall'}${t.installYear ? ' · installed ' + t.installYear : ''}`, 10, 'rgba(255,255,255,.92)', 650);
    if (closed) {
      R(x + w / 2 - 44, y + h - 30, 88, 21, '#5b6b74', '#5b6b74', 1, 10);
      T(x + w / 2, y + h - 15.5, 'CLOSED', 11, '#fff', 800, 'middle', 1.5);
    }
  };
  const pipe = (d: string, dbl: boolean) => {
    P(d, 'none', INK, dbl ? 7 : 5);
    P(d, 'none', '#dfe9ec', dbl ? 3.4 : 2.2);
    if (dbl) P(d, 'none', STEEL, 1);
  };
  const doublePiping = has(lc(t.pipingWalls), 'double');
  const manhole = (cx: number, gradeY: number, w = 64) => {
    R(cx - w / 2 - 5, gradeY - 4, w + 10, 9, '#aeb9bf', STEEL, 1.2, 2);
    R(cx - w / 2, gradeY - 9, w, 8, '#6e7f89', INK, 1.4, 3);
    [-0.32, 0, 0.32].forEach(f => C(cx + f * w, gradeY - 5, 1.8, '#39464e', 'none', 0));
  };
  // Containment sump box over a span: walls, dashed inner liner, one sensor
  // at the floor (labelled), necks down to each tank-top fitting it contains.
  const sumpBox = (x1: number, x2: number, top: number, bottom: number, necks: number[] = []) => {
    R(x1, top, x2 - x1, bottom - top, 'rgba(255,250,235,.88)', '#8a6d1f', 2);
    R(x1 + 5, top + 5, x2 - x1 - 10, bottom - top - 10, 'none', 'rgba(138,109,31,.45)', 1, 0, '4 3');
    necks.forEach(nx => R(nx - 7, bottom, 14, 10, '#e8dcc0', '#8a6d1f', 1.4));
    R(x2 - 20, bottom - 20, 11, 15, '#dc6803', INK, 1.1, 2); // sump sensor
    if (x2 - x1 > 110) T(x2 - 26, bottom - 8, 'sensor', 8, '#8a6d1f', 650, 'end');
    P(`M ${x2 - 14} ${bottom - 20} V ${top + 14} H ${x2 + 8}`, 'none', '#dc6803', 1.4, '3 2');
  };
  const dimH = (x1: number, x2: number, y: number, label: string) => {
    L(x1, y - 5, x1, y + 5, FAINT, 1); L(x2, y - 5, x2, y + 5, FAINT, 1);
    L(x1, y, x2, y, FAINT, 1);
    P(`M ${x1} ${y} l 8 -3 v 6 Z`, FAINT, 'none', 0); P(`M ${x2} ${y} l -8 -3 v 6 Z`, FAINT, 'none', 0);
    R((x1 + x2) / 2 - 44, y - 9, 88, 17, PAPER, 'none', 0, 3);
    T((x1 + x2) / 2, y + 3.5, label, 10, '#52656f', 650);
  };
  const dimV = (x: number, y1: number, y2: number, label: string) => {
    L(x - 5, y1, x + 5, y1, FAINT, 1); L(x - 5, y2, x + 5, y2, FAINT, 1);
    L(x, y1, x, y2, FAINT, 1);
    P(`M ${x} ${y1} l -3 8 h 6 Z`, FAINT, 'none', 0); P(`M ${x} ${y2} l -3 -8 h 6 Z`, FAINT, 'none', 0);
    R(x - 40, (y1 + y2) / 2 - 9, 80, 17, PAPER, 'none', 0, 3);
    T(x, (y1 + y2) / 2 + 3.5, label, 10, '#52656f', 650);
  };
  const sheet = () => {
    R(0, 0, W, H, PAPER);
    R(8, 8, W - 16, H - 16, 'none', '#b9c6cc', 1.2);
    // north arrow + section markers
    C(838, 44, 17, '#fff', STEEL, 1.2);
    P('M 838 32 L 844 50 L 838 45 L 832 50 Z', INK, 'none', 0);
    T(838, 74, 'N', 10, INK, 800);
    T(34, 34, 'A', 12, INK, 800); C(34, 30, 11, 'none', INK, 1.4);
    T(34, 474, "A′", 12, INK, 800); C(34, 470, 11, 'none', INK, 1.4);
  };
  const titleBlock = () => {
    const x = 548, y = 482, w = 322, h = 48;
    R(x, y, w, h, '#fff', STEEL, 1.4);
    L(x, y + 24, x + w, y + 24, STEEL, 1); L(x + 196, y, x + 196, y + h, STEEL, 1);
    T(x + 10, y + 16, (`${t.label.toUpperCase()} — ${decision.system.replace(/-/g, ' ').toUpperCase()}`).slice(0, 30), 10, INK, 800, 'start');
    T(x + 10, y + 39, (`${t.type || 'TYPE UNKNOWN'} · ${t.capacity ? t.capacity.toLocaleString() + ' GAL' : ''} · ${variant.label.split(',').pop()!.trim().toUpperCase()}`).slice(0, 36), 9.5, '#52656f', 600, 'start');
    T(x + 206, y + 16, 'NOT TO SCALE', 9.5, INK, 750, 'start');
    T(x + 206, y + 39, 'REV A · 2026-12-10', 9.5, '#52656f', 600, 'start');
    // legend
    const lx = 24, ly = 482;
    T(lx, ly + 4, 'LEGEND', 9, '#52656f', 800, 'start', 1.2);
    const items: [string, string][] = [['#067647', 'current'], ['#dc6803', 'due soon'], ['#b42318', 'failed / overdue'], ['#98a2b3', 'no record / implied']];
    items.forEach(([c, s], i) => { C(lx + 8 + i * 128, ly + 22, 6, c, '#fff', 1.5); T(lx + 19 + i * 128, ly + 26, s, 9.5, '#344054', 550, 'start'); });
    T(lx, ly + 42, 'Badge = on record · grey dashed = implied · W = work order ≤365d', 8.8, '#8496a1', 500, 'start');
  };
  const soilAndPavement = (gradeY: number, exc?: { x1: number; x2: number; bottom: number }) => {
    R(18, 18, W - 36, gradeY - 18, 'url(#sky)');
    // distant grade details: curb + faint building line
    R(18, gradeY - 26, 120, 26, 'rgba(132,150,161,.16)');
    R(700, gradeY - 44, 162, 44, 'rgba(132,150,161,.13)');
    R(18, gradeY, W - 36, 18, 'url(#concrete)', STEEL, 1.2, 0, unknownType ? '9 6' : ''); // pavement slab (dashed grade = type unrecorded)
    for (let x = 98; x < W - 40; x += 80) L(x, gradeY + 1, x, gradeY + 17, 'rgba(71,97,110,.4)', 1);
    R(18, gradeY + 18, W - 36, 26, 'url(#topsoil)');
    R(18, gradeY + 44, W - 36, 478 - gradeY - 44, 'url(#soil)');
    if (exc) {
      P(`M ${exc.x1} ${gradeY + 18} L ${exc.x1 + 26} ${exc.bottom} H ${exc.x2 - 26} L ${exc.x2} ${gradeY + 18} Z`, 'url(#gravel)', 'rgba(138,109,31,.55)', 1.4, '6 4');
      T(exc.x1 + 8, exc.bottom - 8, 'SELECT BACKFILL', 8.5, '#8a6d1f', 700, 'start', 1);
    }
    // water table
    L(18, 456, W - 18, 456, '#2e90fa', 1.2, '10 5');
    P('M 52 446 l 7 10 h -14 Z', 'none', '#2e90fa', 1.3);
    T(66, 450, 'WT', 8.5, '#175cd3', 700, 'start');
  };

  sheet();

  if (decision.layout === 'outdoor' && t.type !== 'AST') {
    const tankOnly = ['used-oil', 'oil-water-separator', 'other'].includes(decision.system);
    const grade = 172, tankX = tankOnly ? 110 : 120, tankY = 318, tankW = tankOnly ? 660 : 520, tankH = 132; setTank(tankX, tankY, tankW, tankH);
    soilAndPavement(grade, { x1: 84, x2: tankOnly ? 806 : 676, bottom: 468 });
    // bedding + hold-down straps to deadmen
    R(tankX - 14, tankY + tankH - 4, tankW + 28, 16, 'url(#gravel)', 'rgba(138,109,31,.5)', 1);
    [230, 530].forEach(x => {
      P(`M ${x - 34} ${tankY + tankH + 8} Q ${x} ${tankY - 26} ${x + 34} ${tankY + tankH + 8}`, 'none', '#5b6b74', 3);
      R(x - 52, tankY + tankH + 4, 34, 14, '#aeb9bf', STEEL, 1.2);
      R(x + 18, tankY + tankH + 4, 34, 14, '#aeb9bf', STEEL, 1.2);
    });
    drawTank(tankX, tankY, tankW, tankH);
    // risers from tank top to grade
    const riser = (x: number, toY = tankY + 6) => { L(x - 5, grade, x - 5, toY, STEEL, 2); L(x + 5, grade, x + 5, toY, STEEL, 2); };
    // Tank-top sumps by count (scope §4): 1 = ONE combined box holding every
    // tank-top component; 2 = fill-side + piping; 3 = fill + probe + piping.
    // Anchors move with the grouping; every box stays within tangent lines.
    const sumpN = Math.max(1, Math.min(3, sump.count || 2));
    const stpBaseX = tankOnly ? 680 : 545;
    const A = sumpN === 1
      ? { fill: 215, vent: 265, atg: 320, int: 390, stp: tankOnly ? 620 : 500 }
      : sumpN === 2
      ? { fill: 230, vent: 282, atg: 332, int: 382, stp: stpBaseX }
      : { fill: 230, vent: 282, atg: 372, int: 418, stp: stpBaseX };
    const fillCx = A.fill, ventX = A.vent, atgX = A.atg, intX = A.int, stpCx = A.stp;
    const spans: { label: string; x1: number; x2: number; riser: number; necks: number[]; manholes: number[] }[] =
      sumpN === 1
        ? [{ label: 'Combined sump (all components)', x1: geometry.tangent.x1 + 4, x2: geometry.tangent.x2 - 4,
             riser: fillCx, necks: [fillCx, ventX, atgX, intX, stpCx], manholes: [fillCx, atgX + 30, stpCx] }]
        : sumpN === 2
        ? [{ label: 'Fill-side sump', x1: 185, x2: 427, riser: fillCx, necks: [fillCx, ventX, atgX, intX], manholes: [fillCx, intX] },
           { label: 'Piping sump', x1: stpCx - 42, x2: stpCx + 42, riser: stpCx, necks: [stpCx], manholes: [stpCx] }]
        : [{ label: 'Fill sump', x1: 175, x2: 325, riser: fillCx, necks: [fillCx, ventX], manholes: [fillCx] },
           { label: 'Probe sump', x1: 332, x2: 462, riser: atgX, necks: [atgX, intX], manholes: [(332 + 462) / 2] },
           { label: 'Piping sump', x1: stpCx - 42, x2: stpCx + 42, riser: stpCx, necks: [stpCx], manholes: [stpCx] }];
    if (tankOnly && sumpN > 1) { // wider tank: piping sump already at 680 via stpBaseX
      spans[spans.length - 1].x1 = stpCx - 42; spans[spans.length - 1].x2 = stpCx + 42;
    }
    const sumpBoxes = spans.map(sp => registerSump(sp.label, sp.x1, sp.x2, grade + 6, sp.riser));
    spans.forEach((sp, i) => {
      sumpBox(sumpBoxes[i].x, sumpBoxes[i].x + sumpBoxes[i].w, grade + 6, tankY, sp.necks);
      sp.manholes.forEach(mx => manhole(mx, grade, 62));
      T(sumpBoxes[i].x + 8, tankY - 8, sp.label.toUpperCase(), 8, '#8a6d1f', 750, 'start', 0.6);
    });
    const pipingRight = sumpBoxes[sumpBoxes.length - 1].x + sumpBoxes[sumpBoxes.length - 1].w;
    const grp = (role: TankTopRole) => sumpIndexForRole(sumpN, role);
    // fill + spill bucket + drop tube + overfill (inside fill/combined sump)
    R(fillCx - 23, grade + 14, 46, 30, '#f6c453', INK, 1.6, 3); // spill bucket
    R(fillCx - 11, grade + 6, 22, 12, '#39464e', INK, 1.2, 2); // fill cap/adapter
    L(fillCx, grade + 18, fillCx, tankY + 74, STEEL, 5); L(fillCx, grade + 18, fillCx, tankY + 74, '#dfe9ec', 2);
    const overfillOnRecord = !!t.overfillDevice || componentsIn.some(c => c.kind === 'overfill') || t.alarm90;
    if (overfillOnRecord && /ball/.test(decision.overfill)) {
      C(fillCx + 34, tankY + 30, 13, '#f6c453', INK, 1.6); L(fillCx + 22, tankY + 22, fillCx + 4, tankY + 10, INK, 2); // ball float on tank top
    } else if (overfillOnRecord && /alarm/.test(decision.overfill)) {
      L(fillCx - 58, grade, fillCx - 58, grade - 52, STEEL, 4); // horn on post left of fill
      P(`M ${fillCx - 58} ${grade - 52} l -16 -12 v 24 Z`, '#b42318', INK, 1.4);
      T(fillCx - 58, grade - 74, 'Overfill alarm (90%)', 9.5, '#b42318', 750);
    } else if (overfillOnRecord) {
      R(fillCx - 12, tankY + 44, 24, 18, '#dc6803', INK, 1.3, 3); // drop-tube valve body
      P(`M ${fillCx + 12} ${tankY + 58} q 20 8 24 26`, 'none', INK, 1.6); C(fillCx + 38, tankY + 88, 7, '#f6c453', INK, 1.3); // float
    }
    // STP turbine + motor head (inside piping/combined sump)
    L(stpCx, grade + 22, stpCx, tankY + 92, STEEL, 7); L(stpCx, grade + 22, stpCx, tankY + 92, '#dfe9ec', 3);
    R(stpCx - 21, grade + 12, 42, 26, '#47616e', INK, 1.5, 4); // STP head
    C(stpCx, tankY + 98, 11, '#47616e', INK, 1.5); // turbine
    // ATG probe rod to bottom + console pedestal
    const atgOnRecord = componentsIn.some(c => ['atg', 'probe-sump', 'gauge-sump'].includes(c.kind));
    if (atgOnRecord) {
      riser(atgX); L(atgX, grade, atgX, tankY + tankH - 22, '#175cd3', 3);
      C(atgX, tankY + 74, 7, '#f6c453', INK, 1.3); // ATG float
      if (decision.system === 'heating-oil' || decision.system === 'emergency-generator') {
        P(`M ${atgX} ${grade - 6} H 742 V ${grade + 40}`, 'none', '#175cd3', 1.6, '5 4'); // dashed cable to console in building
      } else {
        R(atgX - 23, grade - 34, 46, 34, '#fff', INK, 1.6, 4); R(atgX - 17, grade - 28, 34, 14, '#0c2b26', 'none', 0, 2);
        T(atgX, grade - 17, 'ATG', 8.5, '#7ee2c8', 800);
      }
    }
    // interstitial riser to annulus sensor
    riser(intX); L(intX, grade, intX, tankY + tankH - 16, '#dc6803', 2.4, '5 3');
    R(intX - 7, tankY + tankH - 26, 14, 12, '#dc6803', INK, 1.1, 2);
    // vent riser above grade with mushroom cap (riser inside its sump)
    L(ventX - 5, grade, ventX - 5, 104, STEEL, 5); L(ventX + 5, grade, ventX + 5, 104, STEEL, 5);
    P(`M ${ventX - 17} 104 Q ${ventX} 84 ${ventX + 17} 104 Z`, '#47616e', INK, 1.4);
    riser(ventX);
    if (['heating-oil', 'emergency-generator'].includes(decision.system))
      P(`M ${ventX} 116 H 700 V ${grade - 60}`, 'none', STEEL, 2.4, '7 4'); // vent runs to building wall
    // monitoring well far left + CP anode under right end — only when on record
    if (componentsIn.some(c => c.kind === 'monitoring-well')) {
      L(52, grade, 52, 438, STEEL, 6); L(52, grade, 52, 438, '#dfe9ec', 2.4);
      for (let y = 372; y < 432; y += 12) L(45, y, 59, y, STEEL, 1.4);
      manhole(52, grade, 40);
    }
    if (componentsIn.some(c => c.kind === 'cathodic')) {
      const ax = tankX + tankW - 36;
      P(`M ${ax - 16} 462 l 16 -26 l 16 26 l -16 10 Z`, '#8a6d1f', INK, 1.3); // anode under right end
      P(`M ${ax} 444 Q ${ax - 6} 420 ${tankX + tankW - 22} 402`, 'none', '#b54708', 1.6, '4 3');
      R(ax - 13, grade - 26, 26, 26, '#fff', INK, 1.4, 3); T(ax, grade - 9, 'CP', 9, INK, 800);
    }
    if (decision.remoteFill) {
      R(30, grade - 40, 64, 40, '#fff', INK, 1.8, 5); T(62, grade - 16, 'REMOTE FILL', 8.5, INK, 800);
      pipe(`M 94 ${grade + 26} H ${fillCx} V ${grade + 10}`, false);
    }
    if (componentsIn.some(c => c.kind === 'transition-sump')) {
      R(656, grade - 6, 52, 34, 'rgba(255,250,235,.9)', '#8a6d1f', 1.8); manhole(682, grade, 44);
    }
    // product piping trench to right-side equipment (exits piping/combined sump wall)
    if (!tankOnly) pipe(`M ${pipingRight} ${grade + 66} H 742 V ${grade - 6}`, doublePiping);

    const slots: [string, TankTopRole, number, number, number, ((c: DiagramComponent) => boolean)?][] = [
      ['fill', 'fill', fillCx, grade + 30, 42], ['atg', 'atg', atgX, grade - 44, 68],
      ['interstitial', 'interstitial', intX, grade + 30, 42, c => c.kind === 'sensor' && /interstitial/i.test(c.label)],
      ['vent', 'vent', ventX, 96, 120],
      ['piping-sump', 'piping', stpCx, grade + 30, sumpN === 1 ? 68 : 42, c => c.kind === 'sump' && /piping|stp/i.test(c.label)],
    ];
    const impliedLabels: Record<string, [string, string]> = {
      fill: ['Fill + spill bucket', 'Every underground fill sits in a fill sump, spill bucket at top'],
      atg: ['ATG probe + console', 'Release detection for this system'],
      interstitial: ['Interstitial sensor', 'Required on a double-wall underground tank'],
      vent: ['Vent', 'Implied vent — not on record'],
      'piping-sump': [tankOnly ? 'Piping sump' : decision.mode === 'pressurized' ? 'STP sump + turbine' : 'Suction stub', decision.mode === 'pressurized' ? 'Pressurized system implies STP' : 'Suction system — stub only'],
    };
    slots.forEach(([key, role, x, y, ly, match]) => {
      if (key === 'atg' && !atgOnRecord) return; // ATG only when on record
      if (!place(key, x, y, ly, match, x, grp(role))) imply(impliedLabels[key][0], impliedLabels[key][1], x, y, ly, x, grp(role));
    });
    // fill-sump component inside its sump; overfill; ALLD; extra sump; cathodic
    place('fill-sump', sumpBoxes[grp('fill')].x + 27, 282, 462, c => c.kind === 'sump' && /fill/i.test(c.label), 150, grp('fill'));
    if (overfillOnRecord && !place('overfill', fillCx + 38, tankY + 52, 94, undefined, fillCx + 38, grp('overfill'))) imply(`Overfill: ${decision.overfill}`, 'Overfill device on first fill', fillCx + 38, tankY + 52, 94, fillCx + 38, grp('overfill'));
    if (decision.mode === 'pressurized') place('alld', stpCx + 27, grade + 58, 68, undefined, 640, grp('alld')); // LLD only when on record
    if (decision.system === 'motor-fuel' && decision.mode !== 'pressurized' && !tankOnly) {
      // suction stub / American check valve at tank top (safe: check valve at dispenser)
      R(stpCx - 14, grade + 44, 28, 16, '#47616e', INK, 1.4, 3);
      imply(decision.mode === 'american-suction' ? 'Check valve (tank top)' : 'Suction stub',
        decision.mode === 'american-suction' ? 'American suction: check valve at tank top, line stays full' : 'Suction riser ends in a stub; pump is in the dispenser',
        stpCx, grade + 44, 94, stpCx, grp('piping'));
    }
    if (t.turbineShutdown) imply('Turbine shut-down', 'Turbine shut-down answer on record — drawn per guide improvement', stpCx - 30, grade + 84, 146, 640, grp('stp'));
    // Any remaining sump component (e.g. probe sump) sits inside its group box.
    numbered.filter(c => c.kind === 'sump' && !used.has(c.id)).forEach(c => {
      const gi = /probe|interstitial/i.test(c.label) ? grp('atg') : /piping|stp/i.test(c.label) ? grp('piping') : grp('fill');
      const bx = sumpBoxes[gi];
      place('fill-sump', bx.x + bx.w / 2, grade + 30, 94, x => x.id === c.id, bx.x + bx.w / 2, gi);
    });
    if (sumpN === 3 && !parts.some(pt => pt.sumpIndex === 1 && pt.kind === 'sump'))
      imply('Probe sump', sump.how, sumpBoxes[1].x + sumpBoxes[1].w / 2, grade + 30, 94, sumpBoxes[1].x + sumpBoxes[1].w / 2, 1);
    place('cathodic', tankX + tankW - 36, grade - 34, 462, undefined, 700);
    place('monitoring-well', 52, 330, 462, undefined, 150);
    place('transition-sump', 682, grade + 12, 120, undefined, 682);
    if (decision.remoteFill) imply('Remote fill', 'Report says there is a remote fill', 62, grade - 48, 94, 120);

    // right side by system (guide §1-4)
    const arrow = (x: number, y: number, dir = 1) => P(`M ${x} ${y} l ${12 * dir} -5 v 10 Z`, INK, 'none', 0);
    if (decision.system === 'motor-fuel') {
      const dispensers = numbered.filter(c => c.kind === 'dispenser');
      const dispSumps = numbered.filter(c => c.kind === 'dispenser-sump');
      if (dispensers.length && (proven || dispensers.some(d => d.model || d.serial))) {
        dispensers.slice(0, 3).forEach((d, i) => {
          const cx = 706 + i * 72;
          R(cx - 34, grade - 12, 68, 12, 'url(#concrete)', STEEL, 1.2); // island
          R(cx - 26, grade - 96, 52, 84, '#f4f7f8', INK, 2, 6);
          R(cx - 18, grade - 86, 36, 22, '#0c2b26', 'none', 0, 3); T(cx, grade - 71, '$0.00', 8.5, '#7ee2c8', 700);
          R(cx - 18, grade - 56, 36, 26, '#fff', STEEL, 1.1, 3); T(cx, grade - 39, 'FUEL', 8, STEEL, 800, 'middle', 1.2);
          P(`M ${cx + 26} ${grade - 80} q 20 16 14 44 q -3 14 -14 18`, 'none', INK, 3); // hose
          P(`M ${cx + 24} ${grade - 20} l 10 -12 l 6 5 l -8 14 Z`, '#39464e', INK, 1.1); // nozzle
          [cx - 32, cx + 32].forEach(x => { R(x - 4, grade - 52, 8, 40, '#f6c453', INK, 1.2, 3); }); // bollards
          // dispenser sump below grade + sensor dot + shear/pump/check valve
          const ds = dispSumps[i];
          R(cx - 26, grade + 2, 52, 44, 'rgba(255,250,235,.9)', '#8a6d1f', 1.6, 0, ds ? '' : '5 4');
          const sensorStatus = ds?.status || 'no-record';
          C(cx + 16, grade + 34, 6, statusColor(sensorStatus), '#fff', 1.6);
          if (decision.mode === 'pressurized') { L(cx - 14, grade + 2, cx - 14, grade + 30, INK, 4); R(cx - 22, grade + 12, 16, 9, '#b42318', INK, 1.1, 2); }
          else { C(cx - 12, grade - 22, 10, '#47616e', INK, 1.3); T(cx - 12, grade - 18.5, 'P', 9, '#fff', 800); } // pump in dispenser
          if (decision.mode === 'european-suction') { P(`M ${cx - 22} ${grade + 22} l 14 -8 v 16 Z`, '#067647', INK, 1.1); }
          place('dispenser', cx, grade + 24, i % 2 ? 68 : 42, c => c.id === d.id, cx);
          if (ds) place('dispenser-sump', cx + 16, grade + 34, grade + 88, c => c.id === ds.id, cx);
        });
        if (decision.mode === 'pressurized') imply('Shear valve', 'Pressurized: shear valve at grade under each dispenser', 692, grade + 16, 120, 700);
        if (decision.mode === 'european-suction') imply('Check valve', 'Safe suction: check valve at dispenser pump, line drains back', 692, grade + 22, 120, 700);
        if (dispensers.length > 3) imply(`+${dispensers.length - 3} more dispensers`, 'Click chip for full dispenser list: ' + dispensers.slice(3).map(d => d.label).join(', '), 850, grade + 24, grade + 88, 800);
      } else if (has(lc(t.dispensingMethod), 'dispenser')) {
        imply('Dispenser (unnumbered)', 'Dispensing method names a dispenser; no proof — ' + dispHow, 774, grade - 60, 68, 774);
        assumptions.push('No dispenser proof — one unnumbered dispenser from dispensing method.');
      } else {
        arrow(756, grade + 66); imply('No dispenser on record', dispHow, 774, grade - 60, 42, 774);
        assumptions.push('No dispenser on record.');
      }
    } else if (decision.system === 'heating-oil') {
      // boiler room (basement for UST), boiler+burner, supply/return arrows, pump set, ATG console inside
      R(680, grade - 150, 172, 150 + 92, '#fdf6ec', '#b54708', 2, 6);
      T(766, grade - 128, t.type === 'UST' ? 'BOILER ROOM (BASEMENT)' : 'BOILER ROOM', 9.5, '#b54708', 800, 'middle', 0.6);
      R(716, grade - 96, 96, 128, '#e8ecee', STEEL, 2, 8);
      C(764, grade - 52, 24, '#fff', '#b54708', 2); P(`M 764 ${grade - 52} q 7 -11 0 -20 q -7 9 0 20`, '#dc6803', 'none', 0);
      R(730, grade - 2, 68, 26, '#fff', STEEL, 1.3, 4); T(764, grade + 15, 'BURNER', 9, '#344054', 800, 'middle', 1);
      L(764, grade - 96, 764, grade - 118, STEEL, 7);
      arrow(700, grade + 66); T(766, grade + 58, 'supply →', 9.5, '#52656f', 650);
      if (decision.mode === 'supply-and-return') {
        pipe(`M ${pipingRight} ${grade + 92} H 716`, doublePiping); arrow(700, grade + 92, -1);
        T(766, grade + 110, '← return', 9.5, '#52656f', 650);
      }
      if (t.transferStation) {
        R(692, grade + 40, 44, 40, '#f2f4f7', STEEL, 1.6, 5); C(714, grade + 60, 12, '#fff', INK, 1.6);
        imply('Oil pump set', 'Transfer station on record', 714, grade + 34, grade + 104, 714);
      }
      if (atgOnRecord) { R(796, grade - 118, 42, 30, '#fff', INK, 1.5, 4); R(801, grade - 112, 32, 13, '#0c2b26', 'none', 0, 2); T(817, grade - 102, 'ATG', 8, '#7ee2c8', 800); }
    } else if (decision.system === 'emergency-generator' && decision.mode === 'transfer') {
      // pump room (basement) + generator room above with day tank
      R(672, 8, 188, grade + 96 - 8, '#eef4f8', '#175cd3', 2, 6);
      L(672, grade - 6, 860, grade - 6, '#175cd3', 1.6, '6 4');
      T(766, 28, 'GENERATOR ROOM', 9.5, '#175cd3', 800, 'middle', 0.8);
      T(766, grade + 84, 'PUMP ROOM (BASEMENT)', 9, '#175cd3', 800, 'middle', 0.6);
      // day tank with floats + rupture sensor
      R(700, grade - 128, 92, 54, 'url(#tankShell)', INK, 2, 10);
      R(706, grade - 104, 80, 24, productColor, 'none', 0, 6);
      [716, 738, 760, 782].forEach((x, i) => { L(x, grade - 128, x, grade - 104 + i * 6, STEEL, 1.8); R(x - 7, grade - 104 + i * 6, 14, 8, '#f6c453', INK, 1, 4); });
      C(796, grade - 66, 6, statusColor('current'), '#fff', 1.5);
      T(746, grade - 58, 'DAY TANK', 9, INK, 800);
      R(806, grade - 140, 46, 66, 'url(#genBody)', '#175cd3', 1.8, 5); T(829, grade - 104, 'GEN', 9, '#175cd3', 800);
      pipe(`M 792 ${grade - 96} H 806`, doublePiping); T(799, grade - 150, 'to engine', 8.5, '#52656f', 600);
      // transfer pump set + lines up / overflow back
      R(716, grade + 22, 72, 48, '#f2f4f7', STEEL, 1.8, 6); C(740, grade + 46, 15, '#fff', INK, 1.8); R(762, grade + 32, 20, 30, '#47616e', INK, 1.2, 3);
      pipe(`M 752 ${grade + 22} V ${grade - 74}`, doublePiping); arrow(752, grade - 40);
      pipe(`M 700 ${grade - 84} H 684 V ${grade + 92} H ${pipingRight}`, false);
      T(766, grade + 18, 'overflow return', 9, '#52656f', 600);
      imply('Day tank floats + rupture sensor', 'High / pump-off / pump-on / low floats, coloured by LIP answers', 746, grade - 138, 42, 746);
    } else if (decision.system === 'emergency-generator') {
      R(692, grade - 12, 168, 12, 'url(#concrete)', STEEL, 1.2); // pad
      R(700, grade - 108, 150, 96, 'url(#genBody)', '#175cd3', 2.2, 6);
      for (let i = 0; i < 5; i++) L(716, grade - 84 + i * 13, 772, grade - 84 + i * 13, '#7d97a3', 3);
      R(792, grade - 96, 40, 58, '#fff', STEEL, 1.4, 4); T(812, grade - 62, 'GEN', 10, '#175cd3', 800);
      L(830, grade - 108, 830, grade - 142, STEEL, 6); P(`M 818 ${grade - 142} h 24 l -6 -10 h -12 Z`, '#47616e', INK, 1.2);
      T(775, grade + 26, 'GENERATOR ON PAD', 10, '#175cd3', 800, 'middle', 1);
      pipe(`M ${pipingRight} ${grade + 92} H 742 V ${grade - 6}`, doublePiping);
      arrow(700, grade + 66); arrow(700, grade + 92, -1);
      T(775, grade + 58, 'supply → · ← return', 9.5, '#52656f', 650);
    }
    // used oil / separator / storage: tank only, nothing on the right
    dimV(tankOnly ? 800 : 664, grade, tankY, 'COVER ±3′-0″');
    dimH(tankX, tankX + tankW, 470, 'TANK LENGTH');
    T(tankOnly ? 792 : 656, tankY + 70, 'Ø', 12, '#52656f', 700);
    titleBlock();
  }

  if (decision.layout === 'outdoor' && t.type === 'AST') {
    const grade = 392, tankX = 150, tankY = 232, tankW = 440, tankH = 132; setTank(tankX, tankY, tankW, tankH);
    soilAndPavement(grade);
    const astTankOnly = ['used-oil', 'oil-water-separator', 'other'].includes(decision.system);
    if (t.diked) {
      R(104, grade - 34, 14, 34, '#aeb9bf', STEEL, 1.4); R(622, grade - 34, 14, 34, '#aeb9bf', STEEL, 1.4);
      T(370, grade + 30, 'DIKED SECONDARY CONTAINMENT', 9, '#8496a1', 700, 'middle', 1.4);
    }
    R(104, grade - 8, 532, 8, 'url(#concrete)', STEEL, 1); // hatched concrete pad
    // saddles
    [230, 510].forEach(x => { P(`M ${x - 34} ${grade - 8} L ${x - 18} ${tankY + tankH - 16} Q ${x} ${tankY + tankH - 4} ${x + 18} ${tankY + tankH - 16} L ${x + 34} ${grade - 8} Z`, '#6e7f89', INK, 1.5); });
    drawTank(tankX, tankY, tankW, tankH);
    // top fittings: fill, gauge/ATG, vent, sensor
    const fitting = (x: number) => { L(x - 5, tankY + 8, x - 5, tankY - 22, STEEL, 2.2); L(x + 5, tankY + 8, x + 5, tankY - 22, STEEL, 2.2); R(x - 11, tankY - 30, 22, 10, '#39464e', INK, 1.2, 2); };
    [215, 330, 445, 520].forEach(x => { fitting(x); geometry.topFittings.push({ label: 'AST top fitting', box: { x: x - 11, y: tankY - 30, w: 22, h: 38 } }); });
    P('M 505 202 Q 520 182 535 202 Z', '#47616e', INK, 1.4); // vent cap over last fitting
    if (!place('fill', 215, tankY - 38, 150)) imply('Fill port', 'Implied fill', 215, tankY - 38, 150);
    if (!place('atg', 330, tankY - 38, 176)) imply('Level gauge', 'Implied gauge', 330, tankY - 38, 176);
    if (!place('interstitial', 445, tankY - 38, 150, c => c.kind === 'sensor')) imply('Leak sensor', 'Implied — not on record', 445, tankY - 38, 150);
    if (!place('vent', 520, 196, 176)) imply('Vent', 'Implied vent', 520, 196, 176);
    place('overfill', 272, tankY - 38, 124);
    if (!astTankOnly) {
      // line up and over the tank to the right side (no sump box on AST)
      pipe(`M 520 ${tankY - 20} V ${tankY - 52} H 720 V ${grade - 40}`, doublePiping);
      if (decision.system === 'motor-fuel') {
        const dispensers = numbered.filter(c => c.kind === 'dispenser');
        const shown = dispensers.length ? dispensers.slice(0, 3) : [];
        shown.forEach((d, i) => {
          const cx = 706 + i * 72;
          R(cx - 34, grade - 12, 68, 12, 'url(#concrete)', STEEL, 1.2);
          R(cx - 26, grade - 96, 52, 84, '#f4f7f8', INK, 2, 6);
          R(cx - 18, grade - 86, 36, 22, '#0c2b26', 'none', 0, 3); T(cx, grade - 71, '$0.00', 8.5, '#7ee2c8', 700);
          C(cx - 12, grade - 22, 10, '#47616e', INK, 1.3); T(cx - 12, grade - 18.5, 'P', 9, '#fff', 800);
          if (decision.mode === 'european-suction') P(`M ${cx - 22} ${grade + 22} l 14 -8 v 16 Z`, '#067647', INK, 1.1);
          place('dispenser', cx, grade - 108, i % 2 ? 176 : 150, c => c.id === d.id, cx);
        });
        if (!shown.length) imply('No dispenser on record', dispHow, 774, grade - 60, 150, 774);
        if (dispensers.length > 3) imply(`+${dispensers.length - 3} more dispensers`, 'Click chip for full list: ' + dispensers.slice(3).map(d => d.label).join(', '), 850, grade + 24, grade + 60, 800);
        if (decision.mode === 'european-suction') imply('Check valve', 'Safe suction check valve at dispenser pump', 692, grade + 22, 176, 700);
      } else {
        R(672, grade - 128, 150, 128, decision.system === 'emergency-generator' ? '#eef4f8' : '#fdf6ec', decision.system === 'emergency-generator' ? '#175cd3' : '#b54708', 2, 6);
        T(747, grade - 66, decision.system === 'emergency-generator' ? 'GENERATOR' : 'BOILER ROOM', 11, '#344054', 800, 'middle', 1);
        if (decision.system === 'heating-oil' && decision.mode === 'supply-and-return')
          pipe(`M 590 ${tankY + 110} H 720 V ${grade - 20}`, doublePiping);
        if (decision.system === 'emergency-generator')
          pipe(`M 590 ${tankY + 110} H 720 V ${grade - 20}`, doublePiping);
      }
    }
    dimH(tankX, tankX + tankW, 462, 'TANK LENGTH');
    titleBlock();
  }

  if (decision.layout === 'heating-indoor') {
    // Guide §2d: tank left on legs, boiler right, outside wall + ground far right.
    R(18, 60, 694, 400, '#fbfaf7', '#b9c6cc', 1.4);
    for (let x = 40; x < 700; x += 56) R(x, 60, 10, 18, '#cbb99b', 'none', 0);
    R(712, 60, 18, 400, 'url(#brick)', STEEL, 1.4); // outside wall
    R(730, 18, 132, 460, 'url(#sky)');
    R(730, 392, 132, 86, 'url(#soil)');
    R(730, 378, 132, 14, 'url(#concrete)', STEEL, 1.2);
    T(796, 44, 'OUTSIDE', 9.5, '#52656f', 800, 'middle', 1.4);
    R(18, 446, 712, 14, 'url(#concrete)', STEEL, 1.2);
    T(365, 96, 'BASEMENT / BOILER ROOM', 10, '#8496a1', 800, 'middle', 1.4);
    [150, 370].forEach(x => { L(x, 382, x - 10, 446, INK, 5); L(x + 26, 382, x + 36, 446, INK, 5); L(x - 6, 420, x + 32, 420, STEEL, 2.4); });
    setTank(105, 252, 360, 132); drawTank(105, 252, 360, 132);
    geometry.topFittings.push({ label: 'indoor fill', box: { x: 151, y: 222, w: 22, h: 38 } }, { label: 'indoor vent', box: { x: 219, y: 222, w: 22, h: 38 } });
    // fill + vent up and out through outside wall
    pipe('M 162 252 V 196 H 788', false);
    pipe('M 230 252 V 150 H 796', false);
    R(752, 176, 72, 48, '#fff', INK, 2, 5);
    R(762, 186, 52, 16, '#0c2b26', 'none', 0, 2); T(788, 198, 'FILL', 9, '#7ee2c8', 800, 'middle', 1.5);
    // overfill horn outside; grey vent whistle when no overfill device on record
    const indoorOverfill = !!t.overfillDevice || componentsIn.some(c => c.kind === 'overfill') || t.alarm90;
    if (indoorOverfill) {
      L(788, 150, 788, 118, STEEL, 4); P('M 788 118 l -18 -13 v 26 Z', '#b42318', INK, 1.4);
      T(788, 92, 'Overfill alarm (90%)', 9.5, '#b42318', 750);
    } else {
      P('M 796 150 V 118', 'none', STEEL, 5); P('M 782 118 Q 796 100 810 118 Z', '#98a2b3', INK, 1.3);
      imply('Vent whistle', 'Grey: no overfill device on record, vent whistle assumed', 796, 110, 68, 796);
    }
    if (t.ventWhistle && indoorOverfill) imply('Vent whistle', 'Vent whistle answer on record', 760, 150, 68, 760);
    // gauge on tank end + ATG console near ceiling
    C(448, 300, 17, '#fff', INK, 2); P('M 448 300 L 458 290', 'none', '#b42318', 2.4);
    if (componentsIn.some(c => c.kind === 'atg')) {
      R(520, 84, 46, 34, '#fff', INK, 1.6, 4); R(526, 90, 34, 14, '#0c2b26', 'none', 0, 2);
      T(543, 101, 'ATG', 8.5, '#7ee2c8', 800);
      P('M 520 100 H 448 V 282', 'none', '#175cd3', 1.6, '5 4');
    }
    if (!place('fill', 162, 232, 150)) imply('Fill through wall', 'Fill runs out through outside wall', 162, 232, 150);
    if (!place('vent', 230, 222, 176)) imply('Vent', 'Vent runs out through outside wall', 230, 222, 176);
    place('overfill', 788, 118, 42, undefined, 796);
    if (!place('atg', 448, 300, 176, undefined, 448)) imply('Level gauge', 'Implied gauge', 448, 300, 176, 448);
    // boiler right + supply/return
    R(552, 268, 128, 178, '#fdf1e7', '#b54708', 2.2, 8);
    C(616, 322, 30, '#fff', '#b54708', 2); C(616, 322, 17, '#f6c453', '#b54708', 1.6);
    P('M 616 322 q 8 -12 0 -22 q -8 10 0 22', '#dc6803', 'none', 0);
    R(576, 386, 80, 34, '#fff', STEEL, 1.4, 4); T(616, 407, 'BURNER', 9.5, '#344054', 800, 'middle', 1.2);
    L(616, 268, 616, 150, STEEL, 8); T(616, 132, 'FLUE', 9, '#52656f', 750);
    pipe('M 465 300 H 552', doublePiping);
    if (decision.mode === 'supply-and-return') pipe('M 465 340 H 552', doublePiping);
    T(616, 462, 'BOILER', 10.5, '#b54708', 800, 'middle', 1.4);
    if (componentsIn.some(c => c.kind === 'monitoring-well')) {
      L(838, 378, 838, 446, STEEL, 6); manhole(838, 378, 36);
      place('monitoring-well', 838, 410, 462, undefined, 838);
    }
    dimH(105, 465, 470, 'TANK LENGTH');
    titleBlock();
  }

  if (decision.layout === 'sub-base') {
    const grade = 440;
    R(18, 18, W - 36, grade - 18, 'url(#sky)');
    R(18, grade, W - 36, 18, 'url(#concrete)', STEEL, 1.2);
    R(18, grade + 18, W - 36, 20, 'url(#soil)');
    R(118, grade - 14, 644, 14, 'url(#concrete)', STEEL, 1.4); // pad
    setTank(150, 330, 580, 100); drawTank(150, 330, 580, 100);
    // generator enclosure with louvers, doors, exhaust, control panel
    R(190, 140, 420, 190, 'url(#genBody)', '#1d5f7a', 2.4, 8);
    R(190, 140, 420, 22, '#1d5f7a', 'none', 0, 8);
    T(400, 155, 'GENERATOR ENCLOSURE', 11, '#fff', 800, 'middle', 1.4);
    for (let i = 0; i < 6; i++) L(222, 196 + i * 15, 330, 196 + i * 15, '#7d97a3', 4);
    R(360, 182, 118, 132, 'none', 'rgba(23,92,211,.5)', 1.6, 4); C(466, 250, 4, '#175cd3', 'none', 0);
    R(502, 182, 82, 62, '#0c2b26', INK, 1.6, 4); T(543, 208, 'AUTO', 10, '#7ee2c8', 800); T(543, 228, '480V', 9, '#9fc4ba', 650);
    for (let i = 0; i < 4; i++) L(502, 262 + i * 13, 584, 262 + i * 13, '#7d97a3', 3.4);
    L(566, 140, 566, 92, STEEL, 9); P('M 550 92 h 32 l -7 -13 h -18 Z', '#47616e', INK, 1.3);
    R(532, 76, 68, 18, '#47616e', INK, 1.4, 8); T(566, 66, 'SILENCER', 9, '#52656f', 750);
    T(543, 318, 'RADIATOR', 8.5, '#52656f', 750); T(543, 176, 'CONTROL PANEL', 8.5, '#52656f', 750); T(419, 176, 'ENGINE · ALTERNATOR', 8.5, '#52656f', 750);
    pipe('M 320 330 V 314', false); pipe('M 470 330 V 314', false);
    T(395, 322, 'supply · return', 9, '#52656f', 600);
    // tank-end fittings
    const fittings: [string, number, string, number][] = [
      ['vent', 618, 'Emergency vent', 150], ['fill', 664, 'Lockable fill + spill box', 176], ['gauge', 706, 'Level gauge', 150],
    ];
    fittings.forEach(([slot, x, label, ly]) => {
      L(x, 330, x, 238, STEEL, 5);
      if (slot === 'vent') P(`M ${x - 15} 238 Q ${x} 218 ${x + 15} 238 Z`, '#47616e', INK, 1.3);
      if (slot === 'fill') { R(x - 24, 292, 48, 38, '#f6c453', INK, 1.6, 4); C(x, 282, 9, '#39464e', INK, 1.3); }
      if (slot === 'gauge') { C(x, 286, 16, '#fff', INK, 2); P(`M ${x} 286 l 9 -8`, 'none', '#b42318', 2.2); }
      if (!place(slot, x, 222, ly)) imply(label, 'Sub-base fitting — grey where not on record', x, 222, ly);
    });
    fittings.forEach(([slot, x, label]) => geometry.topFittings.push({ label, box: { x: slot === 'fill' ? x - 24 : x - 16, y: 222, w: slot === 'fill' ? 48 : 32, h: 108 } }));
    if (decision.doubleWall) imply('2nd emergency vent', 'Double-wall sub-base: two emergency vents', 618, 286, 202);
    if (!place('leak-switch', 400, 446, 470, undefined, 300)) imply('Leak switch', 'Between the walls', 400, 446, 470, 300);
    imply('Base: ' + (t.baseLabel || 'concrete pad'), 'Base labelled from report photos: pad / floor indoors / roof platform', 205, 446, 470, 120);
    // callout column with dotted leaders (dark = on record, grey = usual fitting assumed)
    const callouts: [string, boolean, number, number][] = [
      ...( /alarm/.test(decision.overfill) || t.alarm90 ? [['High level alarm (90%)', true, 664, 282] as [string, boolean, number, number]] : []),
      ['Emergency vent(s)', componentsIn.some(c => c.kind === 'vent'), 618, 238],
      ['Fill + spill box', componentsIn.some(c => c.kind === 'fill'), 664, 300],
      ['ATG probe / level gauge', componentsIn.some(c => ['gauge', 'atg'].includes(c.kind)), 706, 286],
      [decision.doubleWall ? 'Double wall' : 'Wall type not recorded', decision.doubleWall, 730, 400],
      ...(decision.doubleWall ? [['Leak sensor (walls)', componentsIn.some(c => c.kind === 'leak-switch'), 400, 440] as [string, boolean, number, number]] : []),
    ];
    callouts.forEach(([label, onRecord, fx, fy], i) => {
      const cy = 120 + i * 44;
      P(`M 740 ${cy} L ${fx} ${fy}`, 'none', onRecord ? '#344054' : '#a7b4bc', 1.2, '2 4');
      C(fx, fy, 3.5, onRecord ? INK : '#a7b4bc', 'none', 0);
      T(744, cy + 4, label, 9.5, onRecord ? '#24333c' : '#7d8a93', onRecord ? 700 : 550, 'start');
    });
    assumptions.push('Grey sub-base fittings are implied, not on record.');
    titleBlock();
  }

  if (decision.layout === 'day-tank') {
    const grade = 452;
    R(18, 18, W - 36, grade - 18, 'url(#sky)');
    R(18, grade, W - 36, 18, 'url(#concrete)', STEEL, 1.2);
    // transfer pump set LEFT, day tank centre, generator RIGHT (guide §3d)
    R(36, 330, 104, 92, '#f2f4f7', STEEL, 2, 7);
    C(68, 372, 20, '#fff', INK, 2); P('M 68 372 l 12 -10 M 68 372 l -13 6', 'none', STEEL, 2.4);
    R(100, 348, 30, 48, '#47616e', INK, 1.4, 4);
    T(88, 442, 'TRANSFER PUMP SET', 9.5, '#344054', 800, 'middle', 0.6);
    T(88, 472, 'from main storage tank →', 9.5, '#8496a1', 550);
    pipe('M 140 330 H 196 V 252', doublePiping);
    pipe('M 196 282 H 140 V 402', false); T(88, 316, '← overflow to main tank', 9.5, '#52656f', 600);
    // rupture basin / double wall
    R(180, 392, 380, 60, 'rgba(255,250,235,.9)', '#b54708', 2.2);
    R(180, 392, 12, 60, '#d8b25c', INK, 1.2); R(548, 392, 12, 60, '#d8b25c', INK, 1.2);
    T(370, 472, decision.doubleWall ? 'RUPTURE BASIN · DOUBLE WALL' : 'RUPTURE BASIN', 9.5, '#b54708', 800, 'middle', 1);
    [240, 470].forEach(x => { L(x, 392, x - 8, 356, INK, 5); L(x + 30, 392, x + 38, 356, INK, 5); });
    setTank(196, 224, 348, 140); drawTank(196, 224, 348, 140);
    geometry.topFittings.push({ label: 'day fill', box: { x: 235, y: 196, w: 22, h: 34 } }, { label: 'day vent', box: { x: 289, y: 196, w: 22, h: 34 } });
    // fill + vent on top; overfill in its actual style (guide limit fixed)
    L(246, 224, 246, 196, STEEL, 5); C(246, 190, 9, '#39464e', INK, 1.3);
    L(300, 224, 300, 196, STEEL, 5); P('M 285 196 Q 300 178 315 196 Z', '#47616e', INK, 1.3);
    if (/ball/.test(decision.overfill)) { C(282, 252, 13, '#f6c453', INK, 1.6); imply('Overfill: ball float', 'Day-tank overfill drawn in its actual style', 282, 238, 150); }
    else if (/alarm/.test(decision.overfill) || t.alarm90) {
      L(348, 224, 348, 182, STEEL, 4); P('M 348 182 l -18 -13 v 26 Z', '#b42318', INK, 1.4);
      imply('Overfill alarm (90%)', 'Horn style on record', 348, 168, 128);
    } else if (t.overfillDevice || componentsIn.some(c => c.kind === 'overfill')) {
      R(234, 252, 24, 18, '#dc6803', INK, 1.3, 3); imply('Overfill: drop-tube valve', 'Valve style on record', 246, 240, 150);
    }
    place('fill', 246, 182, 102); place('vent', 300, 182, 128); place('overfill', 348, 168, 76);
    // float switches on RIGHT side of tank
    R(452, 176, 84, 26, '#39464e', INK, 1.6, 5); T(494, 193, 'FLOATS', 9.5, '#fff', 800, 'middle', 1.2);
    const floats = numbered.filter(c => c.kind === 'float-switch');
    const floatNames = ['High level', 'Pump off', 'Pump on', 'Low level'];
    [462, 484, 506, 528].forEach((x, i) => {
      L(x, 202, x, 258 + i * 24, STEEL, 2.4);
      R(x - 11, 258 + i * 24, 22, 12, '#f6c453', INK, 1.3, 6);
      const f = floats[i];
      if (f) place('float-switch', x, 162, 52 + i * 26, c => c.id === f.id);
      else imply(floatNames[i] + ' float', 'Day tank float switch — not on record', x, 162, 52 + i * 26);
    });
    if (!place('rupture-sensor', 536, 420, 470, c => c.kind === 'sensor', 536)) imply('Rupture-basin sensor', 'Implied — not on record', 536, 420, 470, 536);
    // control panel + generator right, to engine
    R(596, 252, 56, 76, '#0c2b26', INK, 1.6, 5); T(624, 282, 'DAY TANK', 8.5, '#7ee2c8', 800); T(624, 298, 'CONTROL', 8.5, '#7ee2c8', 800);
    R(686, 196, 158, 104, 'url(#genBody)', '#175cd3', 2.4, 8);
    for (let i = 0; i < 4; i++) L(704, 226 + i * 14, 772, 226 + i * 14, '#7d97a3', 3.6);
    T(765, 322, 'GENERATOR', 10.5, '#175cd3', 800, 'middle', 1.2);
    pipe('M 544 282 H 686', doublePiping); T(615, 238, 'to engine →', 10, '#52656f', 650);
    titleBlock();
  }

  const alsoOnRecord = numbered.filter(c => !used.has(c.id));
  const disagreementMarkers = details.filter(d => d.disagreements.length > 0).map(d => {
    const g = geometry.tank;
    const pos = /wall|interstitial/.test(d.detail) ? { x: g.x + g.w - 30, y: g.y + g.h - 18 }
      : /pump|piping/.test(d.detail) ? { x: g.x + g.w - 60, y: g.y - 30 }
      : /overfill|fill/.test(d.detail) ? { x: g.x + 70, y: g.y - 30 }
      : { x: g.x + g.w / 2, y: g.y - 18 };
    return { detail: d.detail, ...pos };
  });
  const sumpGroups: SumpGroup[] = geometry.sumps.map((g, i) => ({
    ...g, roles: (SUMP_GROUPS[Math.max(1, Math.min(3, sump.count || 2))] || [])[i]?.roles || [],
    componentIds: parts.filter(pt => pt.sumpIndex === i).map(pt => pt.componentId),
  }));
  return {
    decision, sump, details, width: W, height: H, primitives: prims, parts, implied, sumpGroups,
    alsoOnRecord, prunedDispensers: pruned, facts, assumptions, closed, unknownType,
    dispenserNote: decision.system === 'motor-fuel' ? dispHow : null, geometry,
    variant, tankStatus, title: variant.system + ' — ' + variant.label, fuelFlow: variant.fuelFlow,
    disagreementMarkers,
  };
}
