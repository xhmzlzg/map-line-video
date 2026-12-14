// Build src/data/mapdata.js from data-raw/*.json (Overpass/OSM).
// Responsibilities:
//  - stitch subway ways per route relation -> one polyline per line (map-space px)
//  - order stations along each line (ring line 3 starts at 体育公园, clockwise via south)
//  - project base layers (river/roads/rail/rail stations) to map space
// Run: node scripts/build-network.mjs
import {readFileSync, writeFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const RAW = join(ROOT, 'data-raw');
const read = (name) => JSON.parse(readFileSync(join(RAW, `${name}.json`), 'utf8'));

// ---- map projection (fixed): map-space px, origin lon0/lat0 top-left ----
const LON0 = 126.15;
const LAT0 = 46.0;
const S = 2600; // px per degree latitude
const COSLAT = Math.cos((45.78 * Math.PI) / 180);
const proj = ([lon, lat]) => [ (lon - LON0) * COSLAT * S, (LAT0 - lat) * S ];
const r1 = (n) => Math.round(n * 10) / 10;

const dist2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2;

const simplify = (pts, minDist = 3) => {
  const out = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    if (dist2(pts[i], out[out.length - 1]) >= minDist * minDist) out.push(pts[i]);
  }
  out.push(pts[pts.length - 1]);
  return out.map(([x, y]) => [r1(x), r1(y)]);
};

// 去掉 OSM 折线里“出去一小段又原路返回”的支线/线头（长白线长春北真实踩过）：
// 若 i 与 j 距离很近、但中间绕行长度明显，删掉 i+1..j-1，保留主线。
// 只对“已拼好的单条线路 chain”用，别对底图路网/环线用。
// eps 单位是地图 px；maxSpan 限制检查窗口，防止误删大环。
const removeSpurs = (chain, eps = 2.5, maxSpan = 30) => {
  const out = chain.slice();
  let changed = true;
  let removed = 0;
  while (changed) {
    changed = false;
    for (let i = 0; i < out.length - 2 && !changed; i++) {
      for (let j = i + 2; j < Math.min(out.length, i + maxSpan); j++) {
        const d = Math.hypot(out[i][0] - out[j][0], out[i][1] - out[j][1]);
        if (d > eps) continue;
        let len = 0;
        for (let k = i; k < j; k++) {
          len += Math.hypot(out[k + 1][0] - out[k][0], out[k + 1][1] - out[k][1]);
        }
        if (len > eps * 3) {
          removed += j - i - 1;
          out.splice(i + 1, j - i - 1);
          changed = true;
          break;
        }
      }
    }
  }
  return {pts: out, removed};
};

// point -> polyline: {d, t, pt}
const projectOnPolyline = (p, poly) => {
  let best = {d: Infinity, seg: 0, u: 0};
  for (let i = 0; i < poly.length - 1; i++) {
    const a = poly[i];
    const b = poly[i + 1];
    const vx = b[0] - a[0];
    const vy = b[1] - a[1];
    const len2 = vx * vx + vy * vy || 1;
    let u = ((p[0] - a[0]) * vx + (p[1] - a[1]) * vy) / len2;
    u = Math.max(0, Math.min(1, u));
    const q = [a[0] + u * vx, a[1] + u * vy];
    const d = Math.sqrt(dist2(p, q));
    if (d < best.d) best = {d, seg: i, u};
  }
  return best;
};

const cumulative = (poly) => {
  const acc = [0];
  for (let i = 1; i < poly.length; i++) acc.push(acc[i - 1] + Math.sqrt(dist2(poly[i], poly[i - 1])));
  return acc;
};

const tOfProjection = (poly, projRes) => {
  const acc = cumulative(poly);
  const total = acc[acc.length - 1] || 1;
  const at = acc[projRes.seg] + projRes.u * Math.sqrt(dist2(poly[projRes.seg], poly[projRes.seg + 1]));
  return at / total;
};

// slice polyline between two t values (0..1)
const slicePolyline = (poly, t0, t1) => {
  const acc = cumulative(poly);
  const total = acc[acc.length - 1] || 1;
  const at = (t) => t * total;
  const pts = [];
  const pushAt = (t) => {
    const target = at(t);
    for (let i = 0; i < poly.length - 1; i++) {
      const segLen = acc[i + 1] - acc[i];
      if (target >= acc[i] && target <= acc[i + 1]) {
        const u = segLen ? (target - acc[i]) / segLen : 0;
        pts.push([poly[i][0] + u * (poly[i + 1][0] - poly[i][0]), poly[i][1] + u * (poly[i + 1][1] - poly[i][1])]);
        return;
      }
    }
    pts.push(poly[poly.length - 1]);
  };
  pushAt(t0);
  for (let i = 0; i < poly.length; i++) {
    if (acc[i] > at(t0) && acc[i] < at(t1)) pts.push(poly[i]);
  }
  pushAt(t1);
  return pts;
};

// ---- subway lines ----
const ways = new Map();
for (const w of read('subway_ways').elements) {
  if (w.geometry) ways.set(w.id, w.geometry.map((p) => [p.lon, p.lat]));
}

const stitch = (members) => {
  let line = [];
  for (const m of members) {
    if (m.type !== 'way') continue;
    let g = ways.get(m.ref);
    if (!g) continue;
    g = g.map((p) => [...p]);
    if (m.role === 'backward') g.reverse();
    else if (line.length) {
      const a = line[line.length - 1];
      if (dist2(a, g[g.length - 1]) < dist2(a, g[0])) g.reverse();
    }
    if (line.length) {
      const a = line[line.length - 1];
      if (dist2(a, g[0]) < 1e-14) g.shift();
    }
    line = line.concat(g);
  }
  return line;
};

const rels = read('subway_relations').elements;
const relByRef = new Map();
// prefer relations in canonical direction (1: ->新疆大街, 2: ->气象台)
const PREFER = {1: '新疆大街', 2: '气象台'};
for (const rel of rels) {
  const ref = rel.tags?.ref;
  if (!ref) continue;
  const cur = relByRef.get(ref);
  const wanted = PREFER[ref];
  if (!cur) relByRef.set(ref, rel);
  else if (wanted && String(rel.tags?.to || rel.tags?.name || '').includes(wanted)) relByRef.set(ref, rel);
}

const rawLines = {};
for (const [ref, rel] of relByRef) {
  rawLines[ref] = stitch(rel.members);
}

// ---- metro stations: exact membership & order from relation node members ----
let nodeTags = null;
try {
  nodeTags = new Map(read('subway_nodes').elements.map((n) => [n.id, n]));
} catch {}

const linePolys = {};
const lineStations = {};
for (const ref of ['1', '2', '3']) {
  const poly = rawLines[ref].map(proj).map(([x, y]) => [r1(x), r1(y)]);
  linePolys[ref] = poly;
  const members = relByRef.get(ref).members.filter((m) => m.type === 'node');
  const assigned = [];
  const usedNames = new Set();
  for (const m of members) {
    const node = nodeTags?.get(m.ref);
    const name = node?.tags?.name;
    if (!node || !name || usedNames.has(name)) continue;
    usedNames.add(name);
    const pt = proj([node.lon, node.lat]);
    const pr = projectOnPolyline(pt, poly);
    assigned.push({name, pt, t: tOfProjection(poly, pr)});
  }
  if (!assigned.length) {
    console.log(`line ${ref}: WARNING - no named member nodes`);
  }
  assigned.sort((a, b) => a.t - b.t);
  lineStations[ref] = assigned;
}

// ring line 3: rotate so t=0 at 体育公园, direction via 城乡路 (south)
{
  let poly = linePolys['3'];
  const sts = lineStations['3'].slice().sort((a, b) => a.t - b.t);
  const tiyu = sts.find((s) => s.name.includes('体育公园'));
  const chengxiang = sts.find((s) => s.name.includes('城乡路'));
  if (tiyu && chengxiang) {
    // rotate polyline: find nearest index to tiyu point, split there
    let bestI = 0;
    let bestD = Infinity;
    for (let i = 0; i < poly.length; i++) {
      const d = dist2(poly[i], tiyu.pt);
      if (d < bestD) {
        bestD = d;
        bestI = i;
      }
    }
    // direction check: chengxiang should come BEFORE the wrap point going forward
    const forwardDist = ((chengxiang.t - tiyu.t) + 1) % 1;
    if (forwardDist > 0.5) poly.reverse();
    poly = poly.slice(bestI).concat(poly.slice(0, bestI));
    linePolys['3'] = poly;
    const reassigned = [];
    for (const st of lineStations['3']) {
      const pr = projectOnPolyline(st.pt, poly);
      reassigned.push({...st, t: tOfProjection(poly, pr)});
    }
    reassigned.sort((a, b) => a.t - b.t);
    lineStations['3'] = reassigned;
  }
}

// historical names (fact-checked): alias shown until given date
const ALIASES = {
  哈尔滨东站: {old: '哈东站', until: '2019-04-10'},
  哈尔滨南站: {old: '哈南站', until: '2019-04-10'},
  凯盛源广场站: {old: '哈尔滨大街站', until: '2018-11'},
};
const withAlias = (s) => {
  for (const [now, info] of Object.entries(ALIASES)) {
    if (s.name.includes(now.replace(/站$/, '')) || s.name === now) return {...s, alias: info};
  }
  return s;
};

const LINES = ['1', '2', '3'].map((ref) => ({
  ref,
  polyline: linePolys[ref],
  stations: lineStations[ref].map((s) => ({name: s.name, x: r1(s.pt[0]), y: r1(s.pt[1]), t: Math.round(s.t * 1e5) / 1e5, ...(withAlias(s).alias ? {alias: withAlias(s).alias} : {})})),
}));

// ---- admin boundaries (province-level films, optional) ----
// import {buildAdminLayers} from './admin-boundaries.mjs';
// const admin = buildAdminLayers({
//   province: read('datav-220000').features[0],
//   prefectures: read('datav-220000_full').features,
//   counties: [read('datav-220184').features[0]],        // only if a county changed prefecture
//   swaps: [{county: 220184, from: 220300, to: 220100, frame: 8140, fade: 45}],
//   project: proj, simplify: simplify,
// });
// Then add to mapdata.base: {border: admin.border, cityPre: admin.cityPre,
//   cityPost: admin.cityPost, citySwap: admin.citySwap}
// Full walkthrough: references/admin-boundaries.md

// ---- base layers ----
const cleanWays = (arr) =>
  arr.elements
    .filter((w) => w.geometry)
    .map((w) => ({
      name: w.tags?.name ?? '',
      cls: w.tags?.highway ?? w.tags?.railway ?? w.tags?.waterway ?? w.tags?.natural ?? '',
      hsr: w.tags?.highspeed === 'yes',
      g: simplify(w.geometry.map((p) => proj([p.lon, p.lat]))),
    }))
    .filter((w) => w.g.length > 1);

const riverRaw = read('river');
const riverFill = cleanWays(riverRaw).filter((w) => w.cls === 'water');
const riverLine = cleanWays(riverRaw).filter((w) => w.cls === 'river');
const roads = cleanWays(read('roads'));
const railAll = cleanWays(read('rail'));
const rail = railAll.filter((w) => w.cls !== 'rail' || !w.hsr);
const railHsr = railAll.filter((w) => w.hsr);

// ---- Harbin-Yichun HSR (opened 2026-09-28) ----
// Prefer real OSM geometry; if OSM has not mapped it yet, draw from real station
// anchors (哈尔滨北站 / 呼兰北站) toward the NW corridor and off the map edge.
let hayiLines = [];
try {
  const hayiWays = cleanWays(read('hayi')).filter((w) => /哈伊|伊春/.test(w.name));
  if (hayiWays.length) {
    // stitch by nearest endpoints
    const chains = hayiWays.map((w) => [...w.g]);
    let merged = true;
    while (merged) {
      merged = false;
      outer: for (let i = 0; i < chains.length; i++) {
        for (let j = i + 1; j < chains.length; j++) {
          const A = chains[i];
          const B = chains[j];
          const endsA = [A[0], A[A.length - 1]];
          const endsB = [B[0], B[B.length - 1]];
          let best = null;
          for (const [pa, ia] of endsA.map((p, k) => [p, k])) {
            for (const [pb, ib] of endsB.map((p, k) => [p, k])) {
              const d = dist2(pa, pb);
              if (d < 25 && (!best || d < best.d)) best = {d, ia, ib};
            }
          }
          if (!best) continue;
          let b2 = best.ib === 0 ? B : [...B].reverse();
          if (best.ia === 1) A.push(...b2.slice(1));
          else A.unshift(...[...b2].reverse().slice(0, -1));
          chains.splice(j, 1);
          merged = true;
          break outer;
        }
      }
    }
    hayiLines = chains.sort((a, b) => b.length - a.length);
    console.log(`hayi: from OSM, ${chains.length} chain(s)`);
  }
} catch {}

if (!hayiLines.length) {
  const findPt = (name) => {
    const s = read('rail_stations').elements.find((e) => (e.tags?.name || '').replace(/站$/, '') === name);
    const c = s ? (s.type === 'node' ? {lon: s.lon, lat: s.lat} : s.center) : null;
    return c ? proj([c.lon, c.lat]) : null;
  };
  const hb = findPt('哈尔滨北');
  const hlb = findPt('呼兰北');
  if (hb && hlb) {
    // continue NW from 呼兰北 toward 巴彦/兴隆镇西, off the visible map edge
    const dir = [hlb[0] - hb[0], hlb[1] - hb[1]];
    const len = Math.hypot(dir[0], dir[1]) || 1;
    const nw = [-0.72, -0.69]; // north-west on map (y grows south)
    const tail = [hlb[0] + nw[0] * 420, hlb[1] + nw[1] * 420];
    const mid = [hlb[0] + (tail[0] - hlb[0]) * 0.45 + dir[0] * 0.15, hlb[1] + (tail[1] - hlb[1]) * 0.45 + dir[1] * 0.15];
    hayiLines = [[hb, hlb, mid, tail].map(([x, y]) => [r1(x), r1(y)])];
    console.log('hayi: OSM missing -> anchor fallback (哈尔滨北/呼兰北)');
  } else {
    console.log('hayi: WARNING anchors missing too');
  }
}

const normName = (n) => n.replace(/站$/, '');
const metroNames = new Set();
for (const l of LINES) for (const s of l.stations) metroNames.add(normName(s.name));

// passenger-service stations only (train=yes); major passenger hubs missing the
// train tag in OSM are kept explicitly. Freight-only stations (e.g. 哈尔滨南) are dropped.
const PASSENGER_EXCEPTIONS = new Set(['哈尔滨西', '哈尔滨北', '呼兰']);

const railStations = [];
const railSeen = new Set();
for (const s of read('rail_stations').elements) {
  const t = s.tags || {};
  const name = t.name;
  const c = s.type === 'node' ? {lon: s.lon, lat: s.lat} : s.center;
  if (!name || !c) continue;
  const norm = normName(name);
  // drop metro-station duplicates (tagged railway=station too) and repeats
  if (t.station === 'subway' || metroNames.has(norm) || railSeen.has(norm)) continue;
  const passenger = t.train === 'yes' || PASSENGER_EXCEPTIONS.has(norm);
  if (!passenger) continue;
  railSeen.add(norm);
  const pt = proj([c.lon, c.lat]);
  railStations.push({name: name.endsWith('站') ? name : `${name}站`, x: r1(pt[0]), y: r1(pt[1])});
}

// ---- planned lines (4/5/9): snap to real street corridors via Dijkstra ----
// Corridors follow the official public notice (2022-2027 二期建设规划 稳评公示).
// 可选字段：
//   stations: [{name, at:[lon,lat]} | {name, t}]  官方站点锚点（投影到走廊折线算 t）
//   label: '9号线一期' / expect: '2027'            线名徽标与“预计 20XX 年开通”
const PLANNED_DEFS = [
  {
    ref: '4',
    name: '4号线一期',
    streets: ['世茂大道', '松北一路', '学海街', '中源大道', '开原街', '开原街隧道', '承德街', '三姓街', '大成街', '宣化街', '和平路', '哈平路'],
    start: [126.472, 45.817], // 前沙（世茂大道西端）
    end: [126.656, 45.688], // 民族学院（哈平路×科研街）
    termini: ['前沙', '民族学院'],
  },
  {
    ref: '5',
    name: '5号线一期',
    streets: ['南京路', '祥安北大街', '祥安南大街', '景江西路', '康安路', '和兴路', '三大动力路', '进乡街'],
    start: [126.535, 45.885], // 南京路站（利民）
    end: [126.738, 45.716], // 东三环站（进乡街×东三环）
    termini: ['南京路', '东三环'],
  },
  {
    ref: '9',
    name: '9号线（机场专线）',
    streets: ['西站大街', '哈双北路', '机场路', '机场路延长线'],
    start: [126.598, 45.707], // 哈尔滨西站
    end: [126.258, 45.616], // 太平国际机场
    termini: ['哈尔滨西站', '太平机场'],
  },
];

// Route planned lines by walking the official street corridor in order:
// each street's ways are chained into polylines; consecutive streets are joined
// by their closest approach. Robust to OSM ways not being split at crossings.
const chainStreet = (streetWays, name) => {
  const ways = streetWays.filter((w) => w.name === name && w.g.length > 1).map((w) => [...w.g]);
  const chains = ways;
  const tryMerge = (A, B) => {
    // merge B into A if any endpoint pair is within 5px
    const combos = [
      {aEnd: 'last', bEnd: 'first'},
      {aEnd: 'last', bEnd: 'last'},
      {aEnd: 'first', bEnd: 'first'},
      {aEnd: 'first', bEnd: 'last'},
    ];
    for (const {aEnd, bEnd} of combos) {
      const aPt = aEnd === 'last' ? A[A.length - 1] : A[0];
      const bPt = bEnd === 'last' ? B[B.length - 1] : B[0];
      if (dist2(aPt, bPt) > 25) continue;
      let ch = bEnd === 'first' ? B : [...B].reverse();
      if (aEnd === 'last') A.push(...ch.slice(1));
      else A.unshift(...[...ch].reverse().slice(0, -1));
      return true;
    }
    return false;
  };
  let merged = true;
  while (merged) {
    merged = false;
    outer: for (let i = 0; i < chains.length; i++) {
      for (let j = i + 1; j < chains.length; j++) {
        if (tryMerge(chains[i], chains[j])) {
          chains.splice(j, 1);
          merged = true;
          break outer;
        }
      }
    }
  }
  return chains;
};

const nearestOnChains = (chains, pt) => {
  let best = null;
  for (const chain of chains) {
    for (let i = 0; i < chain.length - 1; i++) {
      const a = chain[i];
      const b = chain[i + 1];
      const vx = b[0] - a[0];
      const vy = b[1] - a[1];
      const len2 = vx * vx + vy * vy || 1;
      let u = ((pt[0] - a[0]) * vx + (pt[1] - a[1]) * vy) / len2;
      u = Math.max(0, Math.min(1, u));
      const q = [a[0] + u * vx, a[1] + u * vy];
      const d = dist2(pt, q);
      if (!best || d < best.d) best = {d, chain, seg: i, u, pt: q};
    }
  }
  return best;
};

const chainPosOf = (chain, seg, u) => {
  // cumulative length position of (seg,u) in px
  let acc = 0;
  for (let i = 1; i <= seg; i++) acc += Math.sqrt(dist2(chain[i], chain[i - 1]));
  acc += u * Math.sqrt(dist2(chain[seg + 1], chain[seg]));
  return acc;
};

const sliceChain = (chain, posA, posB) => {
  // slice polyline between two cumulative-px positions (any order)
  const [lo, hi, reversed] = posA <= posB ? [posA, posB, false] : [posB, posA, true];
  let acc = 0;
  const pts = [];
  const pushAt = (target) => {
    let a2 = 0;
    for (let i = 1; i < chain.length; i++) {
      const segLen = Math.sqrt(dist2(chain[i], chain[i - 1]));
      if (target <= a2 + segLen) {
        const u = segLen ? (target - a2) / segLen : 0;
        pts.push([chain[i - 1][0] + u * (chain[i][0] - chain[i - 1][0]), chain[i - 1][1] + u * (chain[i][1] - chain[i - 1][1])]);
        return;
      }
      a2 += segLen;
    }
    pts.push(chain[chain.length - 1]);
  };
  pushAt(lo);
  acc = 0;
  for (let i = 1; i < chain.length; i++) {
    const segLen = Math.sqrt(dist2(chain[i], chain[i - 1]));
    if (acc > lo && acc < hi) pts.push(chain[i]);
    acc += segLen;
  }
  pushAt(hi);
  return reversed ? pts.reverse() : pts;
};

const routeByCorridor = (streetWays, names, startPt, endPt) => {
  const present = names.filter((n) => streetWays.some((w) => w.name === n));
  const missing = names.filter((n) => !present.includes(n));
  if (missing.length) console.log(`  corridor: missing streets skipped: ${missing.join(',')}`);
  const chainSets = present.map((n) => chainStreet(streetWays, n));
  // choose one chain per street, walked in order
  const chosen = [];
  let cursor = startPt;
  for (let i = 0; i < names.length; i++) {
    const hit = nearestOnChains(chainSets[i], cursor);
    if (!hit) return null;
    chosen.push(hit);
    cursor = hit.pt;
  }
  const endHit = nearestOnChains(chosen[chosen.length - 1].chain, endPt);
  // build path: entry on chain i comes from previous exit, exit heads toward next entry (or end)
  const poly = [];
  let entryPos = chainPosOf(chosen[0].chain, chosen[0].seg, chosen[0].u); // will refine to startPt
  const startHit = chosen[0];
  for (let i = 0; i < chosen.length; i++) {
    const ch = chosen[i].chain;
    const entry = i === 0 ? startHit : nearestOnChains([ch], poly[poly.length - 1]);
    const entryP = chainPosOf(ch, entry.seg, entry.u);
    let exitPt;
    if (i < chosen.length - 1) {
      // exit toward the next street's chosen chain: closest approach between chains
      const nextCh = chosen[i + 1].chain;
      let bestPair = null;
      for (let s = 0; s < ch.length; s++) {
        const hit = nearestOnChains([nextCh], ch[s]);
        if (!bestPair || hit.d < bestPair.d) bestPair = {d: hit.d, from: ch[s], seg: s};
      }
      exitPt = bestPair.from;
    } else {
      exitPt = endHit.pt;
    }
    const exitHit = nearestOnChains([ch], exitPt);
    const exitP = chainPosOf(ch, exitHit.seg, exitHit.u);
    const seg = sliceChain(ch, entryP, exitP);
    for (const pt of seg) {
      if (!poly.length || dist2(poly[poly.length - 1], pt) > 0.25) poly.push(pt);
    }
  }
  void entryPos;
  return poly;
};

const streetsRaw = (() => {
  try {
    return read('streets').elements
      .filter((w) => w.geometry)
      .map((w) => ({name: w.tags?.name ?? '', g: simplify(w.geometry.map((p) => proj([p.lon, p.lat])))}))
      .filter((w) => w.g.length > 1 && w.name);
  } catch {
    return null;
  }
})();

// 规划线站点：def.stations 按 {name, at:[lon,lat]}（官方站名锚点）或 {name, t} 给出，
// 投影到走廊折线得到 {x,y,t}。MapCanvas 的在建站点与 plannedStatsAt 都依赖 t。
// 只给 termini 时退化为起终点两站。
const plannedStationPts = (poly, def) => {
  const stops = def.stations ?? def.termini.map((name, i) => ({name, t: i}));
  return stops.map((s) => {
    const t = s.t ?? tOfProjection(poly, projectOnPolyline(proj(s.at), poly));
    const p = slicePolyline(poly, 0, Math.max(0, Math.min(1, t))).at(-1);
    return {name: s.name, x: r1(p[0]), y: r1(p[1]), t: Math.round(t * 1e5) / 1e5};
  });
};
const defMeta = (def) => ({
  ref: def.ref,
  name: def.name,
  termini: def.termini,
  ...(def.label ? {label: def.label} : {}),
  ...(def.expect ? {expect: def.expect} : {}),
});

// 圆角：把折线的硬拐点替换成圆弧（半径 ≤ 相邻段的 45%）。
// 规划线走廊是街道拐点拼出来的稀疏折线，直接画会出现“折尺”式硬角；运营线来自 OSM 密集
// 采样，拐弯天然是弧。统一成圆弧后两者线形一致（用户点名过“在建线曲线生硬”）。
// 半径按地图 px 给（30.6px≈1km 时 11px≈360m），90° 弯仍是 90° 弯，只是带弧。
const roundCorners = (pts, radius = 11) => {
  if (!pts || pts.length < 3) return pts;
  const out = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const c = pts[i + 1];
    const v1 = [a[0] - b[0], a[1] - b[1]];
    const v2 = [c[0] - b[0], c[1] - b[1]];
    const l1 = Math.hypot(v1[0], v1[1]);
    const l2 = Math.hypot(v2[0], v2[1]);
    if (l1 < 1e-6 || l2 < 1e-6) continue;
    const cos = Math.max(-1, Math.min(1, (v1[0] * v2[0] + v1[1] * v2[1]) / (l1 * l2)));
    if (cos < -0.978) {
      out.push(b); // 近直线（夹角 >168°）保留原点
      continue;
    }
    const cut = Math.min(radius, l1 * 0.45, l2 * 0.45);
    const p1 = [b[0] + (v1[0] / l1) * cut, b[1] + (v1[1] / l1) * cut];
    const p2 = [b[0] + (v2[0] / l2) * cut, b[1] + (v2[1] / l2) * cut];
    out.push(p1);
    for (let k = 1; k <= 8; k++) {
      const t = k / 8;
      const mt = 1 - t;
      out.push([mt * mt * p1[0] + 2 * mt * t * b[0] + t * t * p2[0], mt * mt * p1[1] + 2 * mt * t * b[1] + t * t * p2[1]]);
    }
  }
  out.push(pts[pts.length - 1]);
  return out.map(([x, y]) => [r1(x), r1(y)]);
};

let PLANNED = [];
if (streetsRaw) {
  for (const def of PLANNED_DEFS) {
    const routed = routeByCorridor(streetsRaw, def.streets, proj(def.start), proj(def.end));
    const poly = routed && routed.length > 2 ? roundCorners(routed, def.round ?? 11) : routed;
    if (poly && poly.length > 2) {
      const item = {...defMeta(def), polyline: poly.map(([x, y]) => [r1(x), r1(y)])};
      item.stations = plannedStationPts(item.polyline, def);
      PLANNED.push(item);
      console.log(`planned ${def.ref}: routed ${poly.length} pts stations=${item.stations.length}`);
    } else {
      console.log(`planned ${def.ref}: routing FAILED, straight fallback`);
      const item = {...defMeta(def), polyline: [proj(def.start), proj(def.end)].map(([x, y]) => [r1(x), r1(y)])};
      item.stations = plannedStationPts(item.polyline, def);
      PLANNED.push(item);
    }
  }
} else {
  console.log('streets.json missing - planned lines use straight fallback');
  PLANNED = PLANNED_DEFS.map((def) => {
    const item = {...defMeta(def), polyline: [proj(def.start), proj(def.end)].map(([x, y]) => [r1(x), r1(y)])};
    item.stations = plannedStationPts(item.polyline, def);
    return item;
  });
}

const out = {
  proj: {LON0, LAT0, S, COSLAT},
  LINES,
  PLANNED,
  base: {
    riverFill: riverFill.map((w) => w.g),
    riverLine: riverLine.map((w) => w.g),
    roads,
    rail,
    railHsr,
    hayi: hayiLines,
    railStations,
  },
};

const outPath = join(ROOT, 'src', 'data', 'mapdata.js');
writeFileSync(outPath, `// AUTO-GENERATED by scripts/build-network.mjs — OSM/Overpass data (map-space px)\nexport const MAPDATA = ${JSON.stringify(out)};\n`);
console.log(`[done] ${outPath}`);
for (const l of LINES) {
  console.log(`line ${l.ref}: poly=${l.polyline.length}pts stations=${l.stations.length} [${l.stations[0]?.name} ... ${l.stations[l.stations.length - 1]?.name}]`);
}
console.log(`riverFill=${riverFill.length} riverLine=${riverLine.length} roads=${roads.length} rail=${rail.length} railStations=${railStations.length}`);
