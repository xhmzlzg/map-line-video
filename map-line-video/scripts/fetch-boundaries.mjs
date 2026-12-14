// fetch-boundaries.mjs — 下载 DataV 行政区 GeoJSON（省 / 地级市 / 县级）
//
// 用法：
//   node scripts/fetch-boundaries.mjs 220000            # 省轮廓 + 地级市（220000.json / 220000_full.json）
//   node scripts/fetch-boundaries.mjs 220000 220184     # 再补一个县级单元（区划调整用）
//   node scripts/fetch-boundaries.mjs 220000 220184 --force
//
// 产物：data-raw/datav-<adcode>.json、data-raw/datav-<adcode>_full.json
// 数据源：https://geo.datav.aliyun.com/areas_v3/bound/<adcode>[_full].json
//  - `<adcode>.json`     该行政区自身轮廓
//  - `<adcode>_full.json` 该行政区 + 下一级子行政区（省 -> 地级市，市 -> 区县）
//  - 县级一般没有 `_full`，404 时自动跳过
//
// 注意：DataV 是“当前”区划。要表现历史区划，保留县级单元轮廓，
// 在 build-network 里用 admin-boundaries.mjs 的 swaps 生成另一套市界。

import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const RAW = join(ROOT, 'data-raw');
mkdirSync(RAW, {recursive: true});

const args = process.argv.slice(2);
const force = args.includes('--force');
const codes = args.filter((a) => !a.startsWith('--'));

if (!codes.length) {
  console.error('usage: node scripts/fetch-boundaries.mjs <provinceAdcode> [countyAdcode ...] [--force]');
  process.exit(1);
}

const BASE = 'https://geo.datav.aliyun.com/areas_v3/bound';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const validGeo = (file) => {
  try {
    const j = JSON.parse(readFileSync(file, 'utf8'));
    return Array.isArray(j.features) && j.features.length > 0;
  } catch {
    return false;
  }
};

async function download(code, full) {
  const name = `datav-${code}${full ? '_full' : ''}`;
  const file = join(RAW, `${name}.json`);
  if (!force && existsSync(file) && validGeo(file)) {
    console.log(`[skip] ${name}: cached`);
    return true;
  }

  const url = `${BASE}/${code}${full ? '_full' : ''}.json`;
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), 45000);
      const res = await fetch(url, {
        signal: ctl.signal,
        headers: {'User-Agent': 'map-line-video-build', Accept: '*/*'},
      });
      clearTimeout(timer);
      if (res.status === 404) {
        console.log(`[404] ${name} (normal for county-level _full)`);
        return false;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const text = await res.text();
      const json = JSON.parse(text);
      if (!Array.isArray(json.features) || !json.features.length) throw new Error('empty features');
      writeFileSync(file, JSON.stringify(json), 'utf8');
      console.log(`[ok] ${name}: ${json.features.length} features`);
      return true;
    } catch (e) {
      console.warn(`[retry ${attempt}/4] ${name}: ${e.message}`);
      await sleep(1200 * attempt * attempt);
    }
  }
  throw new Error(`failed: ${name}`);
}

for (let i = 0; i < codes.length; i++) {
  const code = codes[i];
  // 第一个参数按“省”处理，额外抓 _full；其余按县级处理
  await download(code, false);
  if (i === 0) await download(code, true);
}
console.log('[done] boundaries in data-raw/');
