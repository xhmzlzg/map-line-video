// build-river-water.mjs —— 把 OSM 水面 multipolygon（Overpass `out geom` JSON）转成
// 可直接给 MapCanvas 用的 SVG path：外环正向、内环反向，配合 fill-rule="nonzero"
// 一次填充得到「水面并集 - 岛屿孔洞」。
//
// 取数（maps.mail.ru 镜像，GET + data=；小 bbox + 重试）：
//   1) 查关系 id：
//      [out:json][timeout:180];relation["natural"="water"]["water"="river"](bbox);out ids;
//   2) 按 id 取几何：
//      [out:json][timeout:180];relation(id:2538928,2562596);out geom;
//
// 用法：改下面 CONFIG（投影参数与工程 mapdata 完全一致；SOURCES 按上下游顺序列全），
//      然后 `node scripts/build-river-water.mjs`。
// 输出：OUT 指定的 JS 模块（只导出 RIVER_REAL_D）+ PREVIEW 指定的 SVG 校对图。
// 注意：取数范围要按「最广镜头」反算（cx±960/scale, cy±540/scale → 经纬度），
//      只抓市中心一段，全览两端就会缺江。

import {readFileSync, writeFileSync} from 'node:fs';

const CONFIG = {
  // 与 src/data 投影一致（示例为南京；按项目改）
  LON0: 118.24,
  LAT0: 32.6,
  S: 2200,
  COSLAT: Math.cos((31.9 * Math.PI) / 180),

  // 每个源：Overpass `out geom` 的 JSON 文件 + 关系 id + 简化容差（地图 px）
  // 核心段细一点（0.8），上下游只求全览接得上（1.1–1.5）
  SOURCES: [
    {file: 'data-raw/river-west3.json', ids: [3077735], tol: 1.5},
    {file: 'data-raw/river-west2.json', ids: [28656], tol: 1.3},
    {file: 'data-raw/river-west1.json', ids: [2464312], tol: 1.1},
    {file: 'data-raw/river-core.json', ids: [2538928, 2562596], tol: 0.8},
    {file: 'data-raw/river-east1.json', ids: [1999842], tol: 1.1},
    {file: 'data-raw/river-east2.json', ids: [2001173], tol: 1.1},
    {file: 'data-raw/river-east3.json', ids: [2001175], tol: 1.2},
  ],

  OUT: 'src/metro/river-real.js',
  PREVIEW: 'out/river-preview.svg',
  VAR_NAME: 'RIVER_REAL_D',
};

const proj = ([lon, lat]) => [(lon - CONFIG.LON0) * CONFIG.COSLAT * CONFIG.S, (CONFIG.LAT0 - lat) * CONFIG.S];
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

function assemble(rel, role) {
  const ways = (rel.members || [])
    .filter((m) => m.role === role && m.geometry?.length)
    .map((m) => m.geometry.map((p) => [p.lon, p.lat]));
  const rings = [];
  while (ways.length) {
    let ring = ways.shift();
    let changed = true;
    while (changed && !(dist(ring[0], ring.at(-1)) < 1e-7)) {
      changed = false;
      for (let i = 0; i < ways.length; i++) {
        const w = ways[i];
        const ends = [
          [ring.at(-1), w[0], () => ring.concat(w.slice(1))],
          [ring.at(-1), w.at(-1), () => ring.concat(w.slice().reverse().slice(1))],
          [ring[0], w.at(-1), () => w.slice(0, -1).concat(ring)],
          [ring[0], w[0], () => w.slice().reverse().slice(0, -1).concat(ring)],
        ];
        for (const [a, b, fn] of ends) {
          if (dist(a, b) < 1e-7) {
            ring = fn();
            ways.splice(i, 1);
            changed = true;
            break;
          }
        }
        if (changed) break;
      }
    }
    if (ring.length > 3) rings.push(ring);
  }
  return rings;
}

function dp(pts, tol) {
  if (pts.length < 3) return pts;
  let maxD = 0;
  let idx = 0;
  const a = pts[0];
  const b = pts.at(-1);
  for (let i = 1; i < pts.length - 1; i++) {
    const p = pts[i];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy) || 1;
    const d = Math.abs(dy * (p[0] - a[0]) - dx * (p[1] - a[1])) / len;
    if (d > maxD) {
      maxD = d;
      idx = i;
    }
  }
  if (maxD <= tol) return [a, b];
  return [...dp(pts.slice(0, idx + 1), tol).slice(0, -1), ...dp(pts.slice(idx), tol)];
}

function simplifyRing(pts, tol) {
  if (pts.length < 4) return pts;
  let far = 0;
  let farD = -1;
  for (let i = 1; i < pts.length; i++) {
    const d = dist(pts[0], pts[i]);
    if (d > farD) {
      farD = d;
      far = i;
    }
  }
  const a = pts.slice(0, far + 1);
  const b = pts.slice(far).concat([pts[0]]);
  return dp(a, tol).concat(dp(b, tol).slice(1));
}

const signedArea = (r) => {
  let s = 0;
  for (let i = 0; i < r.length; i++) {
    const p = r[i];
    const q = r[(i + 1) % r.length];
    s += p[0] * q[1] - q[0] * p[1];
  }
  return s / 2;
};

const outer = [];
const inner = [];
for (const src of CONFIG.SOURCES) {
  let j;
  try {
    j = JSON.parse(readFileSync(src.file, 'utf8'));
  } catch (e) {
    console.log('skip: cannot read', src.file, '-', e.message);
    continue;
  }
  for (const id of src.ids) {
    const rel = j.elements.find((e) => e.type === 'relation' && e.id === id);
    if (!rel) {
      console.log('missing relation', id, src.file);
      continue;
    }
    for (const role of ['outer', 'inner']) {
      for (const ring of assemble(rel, role)) {
        let pts = ring.map(proj);
        if (dist(pts[0], pts.at(-1)) < 0.5) pts = pts.slice(0, -1);
        pts = simplifyRing(pts, src.tol);
        pts.push(pts[0]);
        const area = signedArea(pts);
        const wantPositive = role === 'outer';
        if (area > 0 !== wantPositive) pts.reverse();
        (role === 'outer' ? outer : inner).push(pts);
      }
    }
  }
}

if (!outer.length) {
  console.error('no outer ring found — check CONFIG.SOURCES and the Overpass files');
  process.exit(1);
}

const ringD = (pts) =>
  `M${pts.map((p) => `${Math.round(p[0] * 10) / 10},${Math.round(p[1] * 10) / 10}`).join('L')}Z`;
const ALL = [...outer, ...inner].map(ringD).join('');

writeFileSync(
  CONFIG.OUT,
  `// 由 scripts/build-river-water.mjs 生成，勿手改。\n// ${outer.length} outer + ${inner.length} inner，fill-rule="nonzero"\nexport const ${CONFIG.VAR_NAME} =\n  '${ALL}';\n`,
);

const xs = [...outer, ...inner].flat().map((p) => p[0]);
const ys = [...outer, ...inner].flat().map((p) => p[1]);
const x0 = Math.min(...xs);
const y0 = Math.min(...ys);
const x1 = Math.max(...xs);
const y1 = Math.max(...ys);
const pad = Math.max(200, (x1 - x0) * 0.04);

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1400" height="1000" viewBox="${x0 - pad} ${y0 - pad} ${x1 - x0 + pad * 2} ${y1 - y0 + pad * 2}">
<rect x="${x0 - pad}" y="${y0 - pad}" width="${x1 - x0 + pad * 2}" height="${y1 - y0 + pad * 2}" fill="#0E1A31"/>
<path d="${ALL}" fill="#1D5A78" fill-rule="nonzero" stroke="#6FD0FF" stroke-width="3"/>
</svg>`;
writeFileSync(CONFIG.PREVIEW, svg);

console.log('outer', outer.length, 'inner', inner.length, 'pathChars', ALL.length);
console.log('bbox', Math.round(x0), Math.round(y0), Math.round(x1), Math.round(y1));
