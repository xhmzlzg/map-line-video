// Fetch tags of subway route-relation member nodes (exact station list & order).
// Output: data-raw/subway_nodes.json
// Run: node scripts/fetch-nodes.mjs
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const RAW = join(ROOT, 'data-raw');
mkdirSync(RAW, {recursive: true});

const rels = JSON.parse(readFileSync(join(RAW, 'subway_relations.json'), 'utf8'));
const ids = new Set();
for (const r of rels.elements) {
  for (const m of r.members) if (m.type === 'node') ids.add(m.ref);
}
const idList = [...ids].join(',');
const query = `[out:json][timeout:60];node(id:${idList});out;`;

const ENDPOINTS = [
  'https://overpass.kumi.systems/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
  'https://overpass.osm.ch/api/interpreter',
  'https://overpass-api.de/api/interpreter',
];
const HEADERS = {
  'User-Agent': 'harbin-metro-video-build',
  Accept: '*/*',
  'Accept-Language': 'zh-CN,zh;q=0.9',
};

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
      writeFileSync(join(RAW, 'subway_nodes.json'), JSON.stringify(json));
      console.log(`[ok] subway_nodes: ${json.elements?.length ?? 0} nodes via ${ep}`);
      process.exit(0);
    } catch (e) {
      console.log(`[retry ${attempt}] @ ${ep}: ${e.message}`);
      await new Promise((r) => setTimeout(r, 5000 * attempt));
    }
  }
}
console.log('[fail] subway_nodes');
process.exit(1);
