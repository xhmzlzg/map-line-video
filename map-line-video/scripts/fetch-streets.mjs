// Fetch named street corridors used to route planned metro lines (4/5/9).
// Output: data-raw/streets.json
// Run: node scripts/fetch-streets.mjs
import {mkdirSync, writeFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const RAW = join(ROOT, 'data-raw');
mkdirSync(RAW, {recursive: true});

const BBOX = '45.50,126.15,46.15,127.15';
const NAMES = [
  '世茂大道', '松北一路', '学海街', '中源大道', '开原街', '承德街', '三姓街', '大成街',
  '宣化街', '和平路', '哈平路', '南京路', '祥安北大街', '祥安南大街', '景江西路', '康安路',
  '三大动力路', '进乡街', '西站大街', '哈双北路', '机场路', '学府路', '城乡路', '丽江路',
  '中兴大道', '西大直街', '东大直街', '南通大街', '红旗大街', '长江路', '中山路', '红军街',
  '松北大道', '阳明滩大道', '友谊路', '尚志大街', '兆麟街', '新阳路', '先锋路', '南直路',
  '公滨路', '香坊大街', '哈五路', '征仪路', '保健路', '复旦路', '群力大道', '朗江路',
  '和兴路', '通乡街', '电碳路', '哈东路', '天恒大街', '松浦大道', '利民大道', '哈肇公路',
  '双城大街', '同江路', '新疆大街', '友协大街', '保国大街', '浦南大街', '学府四道街',
];
const namePat = NAMES.join('|');
const query = `[out:json][timeout:120];way["highway"]["name"~"^(${namePat})"](${BBOX});out geom;`;

const ENDPOINTS = [
  'https://overpass.kumi.systems/api/interpreter',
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
      const timer = setTimeout(() => ctl.abort(), 150000);
      const res = await fetch(url, {headers: HEADERS, signal: ctl.signal});
      clearTimeout(timer);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      writeFileSync(join(RAW, 'streets.json'), JSON.stringify(json));
      console.log(`[ok] streets: ${json.elements?.length ?? 0} ways via ${ep}`);
      process.exit(0);
    } catch (e) {
      console.log(`[retry ${attempt}] streets @ ${ep}: ${e.message}`);
      await new Promise((r) => setTimeout(r, 5000 * attempt));
    }
  }
}
console.log('[fail] streets');
process.exit(1);
