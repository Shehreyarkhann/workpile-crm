// v173: diagram intelligence — system classification, implied parts, and
// facts-vs-assumptions, adapted from the GC Compliance Hub diagram engine
// (handover Spec B). Every decision carries its evidence or is named
// assumed. Manual overrides (cmp_tank_facts source='manual') always beat
// report reads; disagreements surface instead of flipping silently.
const lc = (s?: string | null) => (s || "").toLowerCase();
const has = (s: string, ...words: string[]) => words.some(w => s.includes(w));

export type SystemKind = "oil-water-separator" | "used-oil" | "emergency-generator" | "motor-fuel" | "heating-oil" | "other";
export interface SystemDecision {
  system: SystemKind; system_label: string; mode: string; layout: string;
  facts: string[]; assumed: string[]; double_wall: boolean; overfill: string;
  implied: { part: string; why: string }[];
}
export const SYSTEM_LABELS: Record<SystemKind, string> = {
  "oil-water-separator": "Oil/water separator", "used-oil": "Used oil",
  "emergency-generator": "Emergency generator", "motor-fuel": "Motor fuel",
  "heating-oil": "Heating oil", "other": "Other system",
};

export function classifySystem(tank: any, components: any[], factMap: Record<string, string>): SystemDecision {
  const name = lc(tank.label);
  const loc = lc(factMap.location || tank.location);
  const use = lc(factMap.use);
  const product = lc(factMap.product || tank.product);
  const pump = lc(factMap.pump_type);
  const piping = lc(factMap.piping);
  const type = String(factMap.tank_type || tank.tank_type || "").toUpperCase();
  const capacity = Number(factMap.capacity || tank.capacity_gal || 0);
  const facts: string[] = []; const assumed: string[] = [];
  const kinds = new Set(components.map(c => c.comp_type));
  const hasDispenser = kinds.has("dispenser");
  const hasLLD = kinds.has("alld");

  let system: SystemKind;
  const override = factMap.system as SystemKind | undefined;
  if (override && SYSTEM_LABELS[override]) { system = override; facts.push("System set by manual override (beats name/product evidence)."); }
  else if (has(name + " " + loc, "o/w", "oil water sep", "oil/water separator", "oil-water separator", "separator")) { system = "oil-water-separator"; facts.push("Name/location says oil/water separator."); }
  else if (has(name + use + product, "used oil", "waste oil")) { system = "used-oil"; facts.push("Used/waste oil on record."); }
  else if (has(name, "generator", "day tank") || /\bgen\b/.test(name)) { system = "emergency-generator"; facts.push("Generator/day tank on record."); }
  else if (has(product, "gasoline", "e85", "e-85", "kerosene") || hasDispenser || has(use, "vehicle", "dispensing", "motor fuel")) {
    system = "motor-fuel"; facts.push(hasDispenser ? "Dispensers on record." : `Product/use: ${tank.product || product}${use ? " / " + use : ""}.`);
  } else if (has(product, "fuel oil", "heating", "no. 2", "no. 4", "no. 6") || has(use, "heat", "boiler")) { system = "heating-oil"; facts.push("Heating oil / boiler on record."); }
  else if (has(product, "diesel")) {
    // Diesel alone is ambiguous: fleet fueling vs generator. A dispenser or
    // fleet wording decides motor-fuel; otherwise generator is assumed.
    if (has(name + use, "fleet", "fueling", "fuelling", "vehicle")) { system = "motor-fuel"; facts.push("Fleet fueling on record."); }
    else { system = "emergency-generator"; assumed.push("Diesel with nothing else — drawn as generator (assumed). Set the system by override if this is fleet fueling."); }
  } else { system = "other"; facts.push("No system evidence — drawn as other."); }

  let mode = ""; let layout = "outdoor";
  if (system === "motor-fuel") {
    const suction = has(pump + piping, "suction");
    if (suction && has(piping, "exempt", "european", "safe suction")) { mode = "european-suction"; facts.push("Safe (European) suction: check valve at dispenser, line drains back, exempt from line leak test."); }
    else if (suction) { mode = "suction"; facts.push("Suction: dispenser pumps pull fuel; no tank pump, no line leak detector."); }
    else if (has(pump, "submersible") || has(piping, "pressurized") || hasLLD) { mode = "pressurized"; facts.push(hasLLD ? "Line leak detector on record → pressurized." : "Pressurized piping/pump on record."); }
    else if (type === "AST") { mode = "suction"; assumed.push("AST with no piping evidence — drawn as suction."); }
    else { mode = "pressurized"; assumed.push("UST with no piping evidence — drawn as pressurized (default pump type)."); }
  }
  if (system === "heating-oil") {
    const indoor = type === "AST" && (has(loc, "indoor", "basement", "cellar", "mechanical", "vault", "room") || (!loc && capacity > 0 && capacity <= 2000));
    if (indoor && !loc) assumed.push("No location, ≤2,000 gal AST — basement location assumed.");
    if (indoor) { layout = "heating-indoor"; facts.push("Indoor AST — basement room layout."); }
    mode = has(piping, "suction") ? "suction" : "supply-and-return";
    if (mode === "supply-and-return") assumed.push("Supply and return lines (two-pipe burner) unless piping fact says suction.");
  }
  if (system === "emergency-generator") {
    if (has(name, "day tank")) { mode = "day-tank"; layout = "day-tank"; facts.push("Name says day tank."); }
    else if (type === "AST" && has(name, "sub-base", "belly", "base tank", "enclosure", "beneath", "under the generator")) { mode = "sub-base"; layout = "sub-base"; facts.push("Name says sub-base/belly/base tank."); }
    else if (has(piping + use, "transfer") || (capacity >= 2000 && type === "UST")) {
      mode = "transfer"; facts.push("Transfer station / underground ≥2,000 gal.");
      if (capacity >= 2000 && type === "UST" && !has(piping + use, "transfer")) assumed.push("Transfer pump and day tank for large underground generator tank (assumed).");
    } else { mode = "direct"; facts.push(type === "AST" ? "Direct supply: aboveground tank beside generator." : "Direct supply: generator on pad draws straight from tank."); }
  }

  const construction = lc(factMap.construction || tank.construction);
  const wallsFact = lc(factMap.walls);
  const interstitial = components.some(c => c.comp_type === "sensor" && /interstitial/i.test(c.label || ""));
  let doubleWall = wallsFact === "double" || has(construction, "double", "dw", "fiberglass-clad", "interstitial") || interstitial;
  if (wallsFact === "single") doubleWall = false;
  if (doubleWall) facts.push("Double-wall on record" + (interstitial ? " (interstitial sensor on record)" : "") + ".");
  if (type === "UST" && !doubleWall && wallsFact !== "single") {
    doubleWall = true;
    assumed.push("Drawn double-wall as underground tanks are required to be" + (has(construction, "single") ? " — record says single-wall, worth checking on site." : "."));
  }
  if (wallsFact === "single" && type === "UST") facts.push("Single-wall UST on record (manual/report fact) — worth checking on site.");
  const ofFact = lc(factMap.overfill_device);
  const overfill = ofFact.includes("ball") ? "ball float" : ofFact.includes("alarm") ? "alarm"
    : ofFact.includes("valve") || ofFact.includes("shut") ? "shut-off valve"
    : (type === "UST" && system === "motor-fuel") ? "shut-off valve (default)" : "alarm (default)";
  if (overfill.includes("default")) assumed.push(`Overfill device: ${overfill}.`);

  // Implied parts: what this system/mode physically has, whether or not a
  // component record exists yet. Grey in the drawing; never invented as data.
  const implied: { part: string; why: string }[] = [];
  const need = (kind: string, part: string, why: string) => { if (!kinds.has(kind)) implied.push({ part, why }); };
  if (doubleWall) need("sensor", "Interstitial sensor", "Double-wall tank — interstitial space is monitored.");
  if (system === "motor-fuel" && mode === "pressurized") {
    need("stp", "Submersible turbine pump (STP)", "Pressurized system — pump sits in the tank-top sump.");
    need("alld", "Line leak detector", "Pressurized line requires line leak detection.");
    need("dispenser", "Dispenser(s)", "Motor fuel is dispensed — no dispenser on record yet.");
  }
  if (system === "motor-fuel" && mode !== "pressurized") need("dispenser", "Dispenser(s)", "Motor fuel is dispensed — no dispenser on record yet.");
  if (system === "emergency-generator" && mode === "transfer") implied.push({ part: "Transfer pump + day tank", why: "Transfer system feeds a day tank at the generator." });
  if (system === "emergency-generator" && mode === "sub-base") implied.push({ part: "Generator on tank", why: "Sub-base tank carries the generator." });
  if (system === "heating-oil" && layout === "heating-indoor") implied.push({ part: "Burner supply/return lines", why: "Indoor heating tank feeds the burner." });
  need("atg", "ATG / tank monitor", "Every regulated tank is gauged — no monitor on record yet.");
  if (type === "UST") need("spill_bucket", "Spill bucket", "UST fill point requires spill containment.");
  need("overfill", "Overfill device", `Overfill protection (${overfill}) — no device record yet.`);

  return { system, system_label: SYSTEM_LABELS[system], mode, layout, facts, assumed, double_wall: doubleWall, overfill, implied };
}
