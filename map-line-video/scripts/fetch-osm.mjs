// Fetch Harbin base-map + metro geometry from Overpass API (OSM).
// Output: data-raw/*.json (traceability) and src/data/geo.js (runtime data).
// Run: node scripts/fetch-osm.mjs
import {mkdirSync, writeFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const RAW = join(ROOT, 'data-raw');
mkdirSync(RAW, {recursive: true});

const BBOX = '45.50,126.15,46.15,127.15'; // Harbin metro area incl. Pingfang & Hulan
const ENDPOINTS = [
  'https://overpass.kumi.systems/api/interpreter',
  'https://overpass-api.de/api/interpreter',
];

const HEADERS = {
  // combo verified against overpass 406 filtering
  'User-Agent': 'harbin-metro-video-build',
  Accept: '*/*',
  'Accept-Language': 'zh-CN,zh;q=0.9',
};

async function overpass(query, name) {
  const rawPath = join(RAW, `${name}.json`);
  // resume: skip queries already fetched
  try {
    const {readFileSync} = await import('node:fs');
    const prev = JSON.parse(readFileSync(rawPath, 'utf8'));
    if (prev.elements?.length) {
      console.log(`[skip] ${name}: cached ${prev.elements.length} elements`);
      return prev;
    }
  } catch {}
  for (const ep of ENDPOINTS) {
    for (let attempt = 1; attempt <= 6; attempt++) {
      try {
        const url = `${ep}?data=${encodeURIComponent(query)}`;
        const ctl = new AbortController();
        const timer = setTimeout(() => ctl.abort(), 120000);
        const res = await fetch(url, {headers: HEADERS, signal: ctl.signal});
        clearTimeout(timer);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = await res.json();
        writeFileSync(join(RAW, `${name}.json`), JSON.stringify(json));
        console.log(`[ok] ${name}: ${json.elements?.length ?? 0} elements via ${ep}`);
        return json;
      } catch (e) {
        console.log(`[retry ${attempt}] ${name} @ ${ep}: ${e.message}`);
        await new Promise((r) => setTimeout(r, 5000 * attempt));
      }
    }
  }
  throw new Error(`overpass failed for ${name}`);
}

// 1) subway route relations (member order preserved)
const rels = await overpass(`[out:json][timeout:90];rel["route"="subway"](${BBOX});out;`, 'subway_relations');

// 2) subway way geometries
const subwayWays = await overpass(`[out:json][timeout:90];way["railway"="subway"](${BBOX});out geom;`, 'subway_ways');

// 3) subway stations
const stations = await overpass(`[out:json][timeout:90];nwr["station"="subway"](${BBOX});out center;`, 'subway_stations');

// 4) Songhua river (centerline + riverbank polygons)
const river = await overpass(
  `[out:json][timeout:90];(way["waterway"="river"]["name"~"松花江"](${BBOX});way["natural"="water"]["name"~"松花江"](${BBOX});relation["natural"="water"]["name"~"松花江"](${BBOX}););out geom;`,
  'river'
);

// 5) main road network
const roads = await overpass(`[out:json][timeout:90];way["highway"~"^(motorway|trunk|primary)$"](${BBOX});out geom;`, 'roads');

// 6) railways
const rail = await overpass(`[out:json][timeout:90];way["railway"~"^(rail|light_rail)$"](${BBOX});out geom;`, 'rail');

// 7) railway stations (incl. no-metro ones: Xiangfang, Wangzhaotun, Hulan N, Harbin S, Pingfang)
const railStations = await overpass(`[out:json][timeout:90];nwr["railway"="station"](${BBOX});out center;`, 'rail_stations');

// ---------- processing ----------
const wayGeom = new Map();
for (const w of subwayWays.elements) {
  if (w.geometry) wayGeom.set(w.id, w.geometry.map((p) => [p.lon, p.lat]));
}

function stitch(orderedWays) {
  // orderedWays: [{id, ref, role}] -> single polyline (reverse pieces as needed)
  let line = [];
  for (const m of orderedWays) {
    let g = wayGeom.get(m.ref);
    if (!g) continue;
    g = g.map((p) => [...p]);
    if (m.role === 'forward') {
      // keep as-is
    } else if (m.role === 'backward') {
      g.reverse();
    } else if (line.length) {
      const a = line[line.length - 1];
      const d0 = (a[0] - g[0][0]) ** 2 + (a[1] - g[0][1]) ** 2;
      const d1 = (a[0] - g[g.length - 1][0]) ** 2 + (a[1] - g[g.length - 1][1]) ** 2;
      if (d1 < d0) g.reverse();
    }
    if (line.length) {
      const a = line[line.length - 1];
      const b = g[0];
      if (Math.abs(a[0] - b[0]) < 1e-7 && Math.abs(a[1] - b[1]) < 1e-7) g.shift();
    }
    line = line.concat(g);
  }
  return line;
}

const metroLines = [];
for (const rel of rels.elements) {
  const members = rel.members.filter((m) => m.type === 'way');
  if (!members.length) continue;
  metroLines.push({
    id: rel.id,
    name: rel.tags?.name ?? '',
    ref: rel.tags?.ref ?? '',
    from: rel.tags?.from ?? '',
    to: rel.tags?.to ?? '',
    polyline: stitch(members),
  });
}

const metroStations = [];
for (const s of stations.elements) {
  const name = s.tags?.name;
  const c = s.type === 'node' ? {lon: s.lon, lat: s.lat} : s.center;
  if (name && c) metroStations.push({name, lon: c.lon, lat: c.lat});
}

const cleanWays = (arr) =>
  arr.elements.filter((w) => w.geometry).map((w) => ({
    name: w.tags?.name ?? '',
    cls: w.tags?.highway ?? w.tags?.railway ?? w.tags?.waterway ?? w.tags?.natural ?? '',
    g: w.geometry.map((p) => [p.lon, p.lat]),
  }));

const railStationList = [];
for (const s of railStations.elements) {
  const name = s.tags?.name;
  const c = s.type === 'node' ? {lon: s.lon, lat: s.lat} : s.center;
  if (name && c && !s.tags?.station?.startsWith('subway')) railStationList.push({name, lon: c.lon, lat: c.lat});
}

const geo = {
  bbox: BBOX,
  river: cleanWays(river),
  roads: cleanWays(roads),
  rail: cleanWays(rail),
  railStations: railStationList,
  metroStations,
  metroLines,
};

const outPath = join(ROOT, 'src', 'data', 'geo.js');
writeFileSync(outPath, `// AUTO-GENERATED by scripts/fetch-osm.mjs — OSM/Overpass data\nexport const GEO = ${JSON.stringify(geo)};\n`);
console.log(`[done] ${outPath}`);
console.log(
  `river=${geo.river.length} roads=${geo.roads.length} rail=${geo.rail.length} ` +
    `railStations=${geo.railStations.length} metroStations=${geo.metroStations.length} metroLines=${geo.metroLines.length}`
);
