import { network } from "./network.mjs";

export const DAY = 86400000, CADENCE = 600000, MAX_AGE = 120000;
const expected = DAY / CADENCE;
const address = a => typeof a === "string" && /^0x[0-9a-f]{40}$/i.test(a) && !/^0x0{40}$/i.test(a);
const integer = n => Number.isSafeInteger(n) && n > 0;

function evidence(p, time) {
  const f = p?.fleet;
  if (!address(p?.registry) || !integer(p.block) || !integer(p.at) ||
      Math.abs(time - p.at * 1000) >= MAX_AGE || !f || !Array.isArray(f.nodes) ||
      f.nodes.length > 32 || typeof f.complete !== "boolean") return null;
  const nodes = new Map();
  for (const n of f.nodes) {
    if (!address(n?.address) || typeof n.active !== "boolean") return null;
    const a = n.address.toLowerCase();
    if (nodes.has(a) && nodes.get(a) !== n.active) return null;
    nodes.set(a, n.active);
  }
  const eligible = [...nodes].filter(([, active]) => active).map(([a]) => a).sort();
  const count = eligible.length;
  if (p.state !== (count ? "Available" : "Insufficient")) return null;
  // A bounded roster is not a denominator unless the explicit at-block
  // "not enough nodes for select" result proves the matching upper bound.
  if (!f.complete && f.insufficientAt !== count + 1) return null;
  return { eligible, registry: p.registry.toLowerCase(), block: p.block, at: p.at };
}

export function observation(s, cfg = network) {
  if (!integer(s?.time) || s.chainId !== cfg.chainId ||
      typeof s.task !== "string" || s.task.toLowerCase() !== cfg.task.toLowerCase() ||
      !Array.isArray(s.probes) || s.probes.length !== cfg.providers.length) return null;
  const probes = cfg.providers.map(url => s.probes.find(p => p?.url === url));
  const [a,b] = probes.map(p => evidence(p, s.time));
  if (!a || !b || a.registry !== b.registry || Math.abs(a.at - b.at) > 60 ||
      a.eligible.join() !== b.eligible.join()) return null;
  return { chainId:cfg.chainId, task:cfg.task.toLowerCase(), registry:a.registry,
    time:s.time, blocks:[a.block,b.block], count:a.eligible.length };
}

function validRow(r,cfg) {
  return r?.chainId === cfg.chainId && r.task === cfg.task.toLowerCase() &&
    address(r.registry) && integer(r.time) && Number.isSafeInteger(r.count) &&
    r.count >= 0 && r.count <= 32 &&
    Array.isArray(r.blocks) && r.blocks.length === 2 && r.blocks.every(integer);
}

// One point per scan, not one per provider. Repeated observations of the same
// pair of pinned provider blocks count once, keeping their first capture time.
export function windowRows(rows, now = Date.now(), cfg = network) {
  const seen = new Map(), conflicts = new Set();
  for (const r of rows) {
    if (!validRow(r,cfg) || r.time > now || r.time <= now-DAY) continue;
    const key = [r.registry.toLowerCase(), ...r.blocks].join(":");
    const prev = seen.get(key);
    if (prev && prev.count !== r.count) conflicts.add(key);
    if (!prev || r.time < prev.time) seen.set(key,r);
  }
  return [...seen].filter(([k])=>!conflicts.has(k)).map(([,r])=>r).sort((a,b)=>a.time-b.time);
}

export function archiveRows(h, s) {
  const rows = Array.isArray(h?.redundancyV1) ? [...h.redundancyV1] :
      (Array.isArray(h?.samples) ? h.samples.map(x=>observation(x)) : []);
  rows.push(observation(s));
  return windowRows(rows,s.time);
}

export function summarize(archive, now = Date.now(), cfg = network) {
  const source = Array.isArray(archive?.redundancyV1) ? archive.redundancyV1 :
    (Array.isArray(archive?.samples) ? archive.samples.map(x=>observation(x,cfg)) : []);
  const rows=windowRows(source,now,cfg), distribution=[0,0,0], slots=new Set();
  const hours=Array.from({length:24},()=>({n:0, multiple:0}));
  for(const r of rows) {
    const age=now-r.time, band=Math.min(2,r.count);
    slots.add(Math.floor(age/CADENCE)); distribution[band]++;
    const h=hours[23-Math.floor(age/3600000)]; h.n++; if(band===2) h.multiple++;
  }
  return { total:rows.length, percent:rows.length ? 100*distribution[2]/rows.length : null,
    distribution, slots:slots.size, expected, hours, latest:rows.at(-1)?.time ?? null,
    status:!rows.length ? "Collecting data" : slots.size<expected ? "Partial coverage" : "Complete coverage" };
}
