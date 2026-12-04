// v128 — Geo foundation for Field Near Me.
// Addresses in Workpile are free text (leads.location). This module turns them into
// coordinates once, caches forever, and keeps the provider swappable.
// Provider: OpenStreetMap Nominatim (free; results cached in geocode_cache).
// Rules: never block a request on geocoding; never re-geocode a known address;
// at most ~1 outbound lookup/sec; a failed lookup is cached as a miss.
import { db, uid, now } from "./db.ts";

db.exec(`CREATE TABLE IF NOT EXISTS geocode_cache (
  address_norm TEXT PRIMARY KEY, lat REAL, lng REAL, found INTEGER DEFAULT 0, created_at TEXT)`);
db.exec(`CREATE TABLE IF NOT EXISTS field_checkins (
  id TEXT PRIMARY KEY, workspace_id TEXT, entity_type TEXT, entity_id TEXT, user_id TEXT,
  kind TEXT DEFAULT 'in', lat REAL, lng REAL, created_at TEXT)`);

export const normAddr = (s: string) => String(s || "").toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();

export function haversineMi(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 3958.8, dLat = (lat2 - lat1) * Math.PI / 180, dLng = (lng2 - lng1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLng / 2) ** 2;
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)) * 100) / 100;
}

let lastCall = 0;
let chain: Promise<any> = Promise.resolve();
function lookup(address: string): Promise<{ lat: number, lng: number } | null> {
  // Serialized + spaced: Nominatim usage policy is 1 req/s.
  const run = async () => {
    const wait = Math.max(0, 1100 - (Date.now() - lastCall));
    if (wait) await new Promise(r => setTimeout(r, wait));
    lastCall = Date.now();
    try {
      const url = "https://nominatim.openstreetmap.org/search?format=json&limit=1&q=" + encodeURIComponent(address);
      const r = await fetch(url, { headers: { "User-Agent": "Workpile/1.0 (field-near-me; contact: support@claimpaid.io)" } });
      if (!r.ok) return null;
      const j: any = await r.json().catch(() => null);
      if (Array.isArray(j) && j[0] && isFinite(+j[0].lat) && isFinite(+j[0].lon)) return { lat: +j[0].lat, lng: +j[0].lon };
      return null;
    } catch { return null; }
  };
  chain = chain.then(run, run);
  return chain;
}

const cacheGet = (norm: string) => db.prepare("SELECT * FROM geocode_cache WHERE address_norm=?").get(norm) as any;
const cachePut = (norm: string, hit: { lat: number, lng: number } | null) =>
  db.prepare("INSERT OR REPLACE INTO geocode_cache (address_norm, lat, lng, found, created_at) VALUES (?,?,?,?,?)")
    .run(norm, hit?.lat ?? null, hit?.lng ?? null, hit ? 1 : 0, now());

/** Resolve an address to coordinates: cache first, provider second. Null when unknown. */
export async function geocodeAddress(address: string): Promise<{ lat: number, lng: number } | null> {
  const norm = normAddr(address);
  if (!norm || norm.length < 4) return null;
  const c = cacheGet(norm);
  if (c) return c.found ? { lat: c.lat, lng: c.lng } : null;
  const hit = await lookup(address);
  cachePut(norm, hit);
  return hit;
}

/** Copy coordinates from a job to its open children that lack them. */
export function propagateFromJob(jobId: string) {
  const j = db.prepare("SELECT lat, lng FROM jobs WHERE id=?").get(jobId) as any;
  if (!j || j.lat == null) return;
  db.prepare("UPDATE work_orders SET lat=?, lng=? WHERE job_id=? AND lat IS NULL").run(j.lat, j.lng, jobId);
  db.prepare("UPDATE inspections SET lat=?, lng=? WHERE job_id=? AND lat IS NULL").run(j.lat, j.lng, jobId);
}

/** Geocode a lead's site address (async, fire-and-forget) and fan coordinates out. */
export function geocodeLead(leadId: string) {
  const lead = db.prepare("SELECT * FROM leads WHERE id=?").get(leadId) as any;
  if (!lead || !lead.location) return;
  if (lead.lat != null && lead.lng != null) { fanOut(lead); return; }
  geocodeAddress(String(lead.location)).then(hit => {
    if (!hit) return;
    db.prepare("UPDATE leads SET lat=?, lng=? WHERE id=? AND lat IS NULL").run(hit.lat, hit.lng, leadId);
    fanOut({ ...lead, lat: hit.lat, lng: hit.lng });
  }).catch(() => {});
}
function fanOut(lead: any) {
  const jobs = db.prepare("SELECT id FROM jobs WHERE lead_id=? AND lat IS NULL").all(lead.id) as any[];
  for (const j of jobs) { db.prepare("UPDATE jobs SET lat=?, lng=? WHERE id=?").run(lead.lat, lead.lng, j.id); propagateFromJob(j.id); }
}

/** Backfill sweep: a few un-geocoded lead addresses per run (worker-throttled). */
let lastSweep = 0;
export function processGeocodeBackfill() {
  const t = Date.now(); if (t - lastSweep < 60000) return; lastSweep = t;
  const rows = db.prepare("SELECT id FROM leads WHERE lat IS NULL AND location IS NOT NULL AND location<>'' LIMIT 3").all() as any[];
  for (const r of rows) geocodeLead(r.id);
}
