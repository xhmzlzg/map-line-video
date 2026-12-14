// 特殊位置确认图：单张 PNG（底图 + 指定线路/站点/换乘符号 + 2×2 说明卡）
// 用法：复制到工程 scripts/，改 COPY / PANELS / SCENES 后 node scripts/confirm-map.mjs
// 产物：out/confirm_map.svg + out/confirm_map.png（2000px 宽，Chrome 无头截图）
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {MAPDATA} from '../src/data/mapdata.js';

const ROOT = path.resolve(import.meta.dirname, '..');
const {base} = MAPDATA;

// ---------- 版式（改这里统一改） ----------
const W = 2000;
const H = 1500;
const CARD_W = 950;
const CARD_H = 568;
const CAP_H = 64; // 卡片抬头高度
const MAP_H = CARD_H - CAP_H;
const HEAD_TOP = 228; // 第一排卡片 y
const HEAD_LEFT = 40;
const HEAD_RIGHT = 1010;

const BG = '#060A1A';
const PAPER = '#0B1026';
const INK = '#F5F1E8';
const MUTED = '#8FA0C4';
const GOLD = '#E8C57A';
const DASH = '#B9C4DE';

// ---------- 文案（换项目只改这块） ----------
const COPY = {
  eyebrow: '北京地铁 · 换乘站画法',
  title: '四座换乘站：出站换乘 → 站内换乘',
  subtitle: '城铁、八通线开通初期均为出站换乘；2007.10.07 四惠、四惠东、西直门、东直门改为站内换乘',
  timeline: '2002.09.28 西直门　·　2003.01.28 东直门　·　2003.12.27 四惠 / 四惠东　·　2007.10.07 四站站内换乘　·　2021.08.29 四惠 / 四惠东 转普通站',
  footnotes: [
    '出站换乘：两条线各画一个普通站，以虚线相连；站内换乘：合并为一个换乘站符号（平行线路用跨线胶囊）。',
    '2021.08.29 1号线与八通线贯通后，四惠、四惠东随线路合并转为普通站；西直门、东直门保持换乘站。',
    '静态图为放大示意；影片中站点符号随镜头缩放保持固定屏幕尺寸。',
  ],
};

// ---------- 通用工具 ----------
const lineOf = (ref) => MAPDATA.LINES.find((l) => l.ref === ref);
const stationAt = (ref, name) => lineOf(ref).stations.find((s) => s.name === name);

const sliceBetween = (poly, t0, t1) => {
  const acc = [0];
  for (let i = 1; i < poly.length; i++) acc.push(acc[i - 1] + Math.hypot(poly[i][0] - poly[i - 1][0], poly[i][1] - poly[i - 1][1]));
  const total = acc[acc.length - 1] || 1;
  const at2 = (t) => Math.max(0, Math.min(1, t)) * total;
  const pts = [];
  const pushAt = (t) => {
    const target = at2(t);
    for (let i = 0; i < poly.length - 1; i++) {
      if (target >= acc[i] && target <= acc[i + 1]) {
        const segLen = acc[i + 1] - acc[i] || 1;
        const u = (target - acc[i]) / segLen;
        pts.push([poly[i][0] + u * (poly[i + 1][0] - poly[i][0]), poly[i][1] + u * (poly[i + 1][1] - poly[i][1])]);
        return;
      }
    }
    pts.push(poly[poly.length - 1]);
  };
  pushAt(t0);
  for (let i = 0; i < poly.length; i++) if (acc[i] > at2(t0) && acc[i] < at2(t1)) pts.push(poly[i]);
  pushAt(t1);
  return pts;
};

// 取一条线上两站之间的折线（站序相反时自动反向）
const sliceOf = (ref, a, b) => {
  const l = lineOf(ref);
  const i0 = l.stations.findIndex((s) => s.name === a);
  const i1 = l.stations.findIndex((s) => s.name === b);
  if (i0 < 0 || i1 < 0) throw new Error(`站点不存在：${ref} / ${a}–${b}`);
  const t0 = l.stations[Math.min(i0, i1)].t;
  const t1 = l.stations[Math.max(i0, i1)].t;
  const rev = l.stations[i1].t < l.stations[i0].t;
  return rev ? sliceBetween(l.polyline, t0, t1).reverse() : sliceBetween(l.polyline, t0, t1);
};

const offsetAll = (pts, dx, dy) => pts.map((p) => [p[0] + dx, p[1] + dy]);

// 起点偏移、按长度渐收，用于并线后从既有线平滑分开
const offsetStart = (pts, dx, dy, taperLen) => {
  let acc = 0;
  return pts.map((p, i) => {
    if (i > 0) acc += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]);
    const k2 = Math.max(0, 1 - acc / taperLen);
    return [p[0] + dx * k2, p[1] + dy * k2];
  });
};

// ---------- 图元 ----------
const d = (pts) => pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ');
const layer = (arr) => (arr ?? []).map((o) => d(o.g ?? o)).join(' ');
const roads = (cls) => (base.roads ?? []).filter((r) => r.cls === cls).map((r) => d(r.g)).join(' ');

const baseLayers = (k) => `
  <rect x="-5000" y="-5000" width="12000" height="12000" fill="${PAPER}"/>
  <path d="${layer(base.waterFill)}" fill="#123247" stroke="#123247" stroke-width="${1.4 / k}"/>
  <path d="${layer(base.rivers)}" fill="none" stroke="#1B4460" stroke-width="${4.5 / k}" stroke-linecap="round"/>
  <path d="${roads('primary')}" fill="none" stroke="#222C46" stroke-width="${2.2 / k}" stroke-linejoin="round"/>
  <path d="${roads('trunk')}" fill="none" stroke="#2B3654" stroke-width="${3.4 / k}" stroke-linejoin="round"/>
  <path d="${roads('motorway')}" fill="none" stroke="#303C5E" stroke-width="${4 / k}" stroke-linejoin="round"/>`;

const linePath = (pts, color, k, w = 9) =>
  `<path d="${d(pts)}" fill="none" stroke="${color}" stroke-width="${w / k}" stroke-linecap="round" stroke-linejoin="round"/>`;

// 站点符号尺寸全部按屏幕像素给，除以 k 换算到图面，缩放时视觉一致
const dot = (x, y, color, k, r = 7, core = INK) =>
  `<circle cx="${x}" cy="${y}" r="${r / k}" fill="${core}" stroke="${color}" stroke-width="${2.6 / k}"/>`;

const dashLink = (a, b, k) =>
  `<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="${DASH}" stroke-width="${2.4 / k}" stroke-dasharray="${7 / k} ${5 / k}" stroke-linecap="round" opacity="0.9"/>`;

// 平行线站内换乘：跨线胶囊（外线色、内白芯）
const pill = (x, y, color, k, span = 7, core = 20, ring = 25) => `
  <line x1="${x}" y1="${y}" x2="${x}" y2="${y + span}" stroke="${color}" stroke-width="${ring / k}" stroke-linecap="round"/>
  <line x1="${x}" y1="${y}" x2="${x}" y2="${y + span}" stroke="${INK}" stroke-width="${core / k}" stroke-linecap="round"/>`;

// dyPx 是屏幕像素偏移，除以 k 换算；否则放大后会跑飞
const stationLabel = (x, y, s, k, size = 21, fill = INK, anchor = 'middle', dyPx = 0) =>
  `<text x="${x}" y="${y + dyPx / k}" text-anchor="${anchor}" fill="${fill}" font-size="${size / k}" font-family="'Noto Sans SC','Microsoft YaHei'" stroke="${PAPER}" stroke-width="${5 / k}" paint-order="stroke" font-weight="500">${s}</text>`;

// ---------- 图例（画在卡片地图区内，clip 内） ----------
const legend = (rows, icon) => {
  const lines = rows
    .map(
      (r, i) =>
        `<rect x="24" y="${22 + i * 24}" width="20" height="5" rx="2.5" fill="${r.color}"/>
         <text x="52" y="${30 + i * 24}" fill="${INK}" font-size="16">${r.text}</text>`
    )
    .join('');
  const x = CARD_W - 208;
  const iconSvg =
    icon?.kind === 'pill'
      ? `<line x1="${x}" y1="21" x2="${x}" y2="33" stroke="${icon.color}" stroke-width="14" stroke-linecap="round"/>
         <line x1="${x}" y1="21" x2="${x}" y2="33" stroke="${INK}" stroke-width="9.5" stroke-linecap="round"/>`
      : icon?.kind === 'dash'
        ? `<line x1="${CARD_W - 232}" y1="27" x2="${CARD_W - 206}" y2="27" stroke="${DASH}" stroke-width="2.4" stroke-dasharray="7 5" stroke-linecap="round"/>`
        : `<circle cx="${x}" cy="27" r="7" fill="${INK}" stroke="${icon?.color ?? GOLD}" stroke-width="2.6"/>`;
  const text = icon?.text
    ? `<text x="${icon.kind === 'dash' ? CARD_W - 196 : x + 18}" y="33" fill="${MUTED}" font-size="16">${icon.text}</text>`
    : '';
  return `${lines}${iconSvg}${text}`;
};

// ---------- 卡片 ----------
const panel = (p) => {
  const k = CARD_W / p.view.w;
  return `<g transform="translate(${p.x} ${p.y})">
  <rect width="${CARD_W}" height="${CARD_H}" rx="12" fill="#0A1020" stroke="#22304F"/>
  <text x="26" y="30" fill="${GOLD}" font-size="18" letter-spacing="2" font-family="'Noto Sans SC','Microsoft YaHei'">${p.kicker}</text>
  <text x="26" y="56" fill="${INK}" font-size="23" font-weight="700" font-family="'Noto Sans SC','Microsoft YaHei'">${p.title}</text>
  <rect x="${CARD_W - 130}" y="14" width="106" height="30" rx="15" fill="none" stroke="${p.tagColor}" opacity="0.85"/>
  <text x="${CARD_W - 77}" y="35" text-anchor="middle" fill="${p.tagColor}" font-size="17" font-family="'Noto Sans SC','Microsoft YaHei'">${p.tag}</text>
  <rect y="${CAP_H}" width="${CARD_W}" height="${MAP_H}" fill="${PAPER}"/>
  <defs><clipPath id="clip_${p.id}"><rect y="${CAP_H}" width="${CARD_W}" height="${MAP_H}"/></clipPath></defs>
  <g clip-path="url(#clip_${p.id})">
    <g transform="translate(0 ${CAP_H}) translate(${-p.view.x * k} ${-p.view.y * k}) scale(${k})">
      ${baseLayers(k)}
      ${p.scene(k)}
    </g>
    <g transform="translate(0 ${CAP_H})" font-family="'Noto Sans SC','Microsoft YaHei'">
      ${legend(p.legendRows, p.legendIcon)}
    </g>
  </g>
</g>`;
};

// ---------- 参考场景：北京四站换乘（换成自己的特殊位置） ----------
const C2 = lineOf('2').color;
const C13 = lineOf('13').color;
const C1 = lineOf('1o').color;
const arc2 = sliceBetween(lineOf('2').polyline, 0, stationAt('2', '东直门').t);
const y13 = lineOf('13').polyline;
const oneWest = sliceOf('1o', '国贸', '四惠东');
const btPar = offsetAll(sliceOf('1o', '四惠', '四惠东'), 0, 7);
const btEast = offsetStart(sliceOf('1E', '四惠东', '土桥'), 0, 7, 55);
const S1 = Object.fromEntries(
  ['大望路', '四惠', '四惠东'].map((n) => [n, stationAt('1o', n)]).concat([['高碑店', stationAt('1E', '高碑店')]])
);

const westCtx = (k) => {
  const ctx2 = ['积水潭', '鼓楼大街', '安定门', '雍和宫'].map((n) => stationAt('2', n));
  const ctx13 = ['大钟寺', '知春路', '柳芳', '光熙门'].map((n) => stationAt('13', n));
  return `${ctx2.map((s) => dot(s.x, s.y, C2, k, 6.5)).join('')}${ctx13.map((s) => dot(s.x, s.y, C13, k, 6.5)).join('')}`;
};

const mapWestOld = (k) => {
  const w2 = stationAt('2', '西直门');
  const w13 = stationAt('13', '西直门');
  const e2 = stationAt('2', '东直门');
  const e13 = stationAt('13', '东直门');
  return `
    ${linePath(arc2, C2, k)}
    ${linePath(y13, C13, k)}
    ${westCtx(k)}
    ${dashLink([w2.x, w2.y], [w13.x, w13.y], k)}
    ${dashLink([e2.x, e2.y], [e13.x, e13.y], k)}
    ${dot(w2.x, w2.y, C2, k)}
    ${dot(w13.x, w13.y, C13, k)}
    ${dot(e2.x, e2.y, C2, k)}
    ${dot(e13.x, e13.y, C13, k)}
    ${stationLabel(w2.x + 2, w2.y, '西直门', k, 22, INK, 'middle', 26)}
    ${stationLabel(e2.x - 6, e2.y, '东直门', k, 22, INK, 'end', 26)}`;
};

const mapWestNew = (k) => {
  const w2 = stationAt('2', '西直门');
  const w13 = stationAt('13', '西直门');
  const e2 = stationAt('2', '东直门');
  const e13 = stationAt('13', '东直门');
  return `
    ${linePath(arc2, C2, k)}
    ${linePath(y13, C13, k)}
    ${westCtx(k)}
    ${dot((w2.x + w13.x) / 2, (w2.y + w13.y) / 2, C2, k, 10)}
    ${dot((e2.x + e13.x) / 2, (e2.y + e13.y) / 2, C2, k, 10)}
    ${stationLabel(w2.x + 2, w2.y, '西直门', k, 22, INK, 'middle', 28)}
    ${stationLabel(e2.x - 6, e2.y, '东直门', k, 22, INK, 'end', 28)}`;
};

const eastCtx = (k) => `
  ${dot(S1['大望路'].x, S1['大望路'].y, C1, k)}
  ${dot(S1['高碑店'].x, S1['高碑店'].y, C1, k)}
  ${stationLabel(S1['大望路'].x, S1['大望路'].y, '大望路', k, 18, MUTED, 'middle', -14)}
  ${stationLabel(S1['高碑店'].x, S1['高碑店'].y, '高碑店', k, 18, MUTED, 'middle', -14)}`;

const mapEastOld = (k) => {
  const sfc = S1['四惠'];
  const sfd = S1['四惠东'];
  return `
    ${linePath(oneWest, C1, k)}
    ${linePath(btPar, C1, k)}
    ${linePath(btEast, C1, k)}
    ${eastCtx(k)}
    ${dashLink([sfc.x, sfc.y], [sfc.x, sfc.y + 7], k)}
    ${dashLink([sfd.x, sfd.y], [sfd.x, sfd.y + 7], k)}
    ${dot(sfc.x, sfc.y, C1, k)}
    ${dot(sfc.x, sfc.y + 7, C1, k)}
    ${dot(sfd.x, sfd.y, C1, k)}
    ${dot(sfd.x, sfd.y + 7, C1, k)}
    ${stationLabel(sfc.x, sfc.y, '四惠', k, 21, INK, 'middle', -18)}
    ${stationLabel(sfd.x, sfd.y, '四惠东', k, 21, INK, 'middle', -18)}`;
};

const mapEastNew = (k) => {
  const sfc = S1['四惠'];
  const sfd = S1['四惠东'];
  return `
    ${linePath(oneWest, C1, k)}
    ${linePath(btPar, C1, k)}
    ${linePath(btEast, C1, k)}
    ${eastCtx(k)}
    ${pill(sfc.x, sfc.y, C1, k)}
    ${pill(sfd.x, sfd.y, C1, k)}
    ${stationLabel(sfc.x, sfc.y, '四惠', k, 21, INK, 'middle', -24)}
    ${stationLabel(sfd.x, sfd.y, '四惠东', k, 21, INK, 'middle', -24)}`;
};

const viewWest = {x: 470, y: 330, w: 192, h: (192 * MAP_H) / CARD_W};
const viewEast = {x: 700, y: 452, w: 184, h: (184 * MAP_H) / CARD_W};

const PANELS = [
  {
    id: 'A', x: HEAD_LEFT, y: HEAD_TOP, view: viewWest, scene: mapWestOld,
    kicker: '2002.09.28 / 2003.01.28', title: '城铁开通：西直门、东直门 出站换乘',
    tag: '出站换乘', tagColor: '#9AA2B8',
    legendRows: [{color: C13, text: '城铁（13号线）'}, {color: C2, text: '2号线'}],
    legendIcon: {kind: 'dash', text: '虚线：出站换乘'},
  },
  {
    id: 'B', x: HEAD_RIGHT, y: HEAD_TOP, view: viewEast, scene: mapEastOld,
    kicker: '2003.12.27', title: '八通线开通：四惠、四惠东 出站换乘',
    tag: '出站换乘', tagColor: '#9AA2B8',
    legendRows: [{color: C1, text: '1号线（上）/ 八通线（下）'}],
    legendIcon: {kind: 'dash', text: '虚线：出站换乘'},
  },
  {
    id: 'C', x: HEAD_LEFT, y: HEAD_TOP + 600, view: viewWest, scene: mapWestNew,
    kicker: '2007.10.07 起', title: '西直门、东直门 站内换乘',
    tag: '站内换乘', tagColor: GOLD,
    legendRows: [{color: C13, text: '13号线'}, {color: C2, text: '2号线'}],
    legendIcon: {kind: 'dot', text: '换乘站：站内换乘', color: C2},
  },
  {
    id: 'D', x: HEAD_RIGHT, y: HEAD_TOP + 600, view: viewEast, scene: mapEastNew,
    kicker: '2007.10.07 起', title: '四惠、四惠东 站内换乘',
    tag: '站内换乘', tagColor: GOLD,
    legendRows: [{color: C1, text: '1号线（上）/ 八通线（下）'}],
    legendIcon: {kind: 'pill', text: '换乘站：站内换乘', color: C1},
  },
];

// ---------- 组图 ----------
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<rect width="${W}" height="${H}" fill="${BG}"/>
<g font-family="'Noto Sans SC','Microsoft YaHei'">
  <text x="${HEAD_LEFT}" y="62" fill="${GOLD}" font-size="22" letter-spacing="5" font-weight="700">${COPY.eyebrow}</text>
  <text x="${HEAD_LEFT}" y="134" fill="${INK}" font-size="54" font-weight="700">${COPY.title}</text>
  <text x="${HEAD_LEFT}" y="178" fill="${MUTED}" font-size="22">${COPY.subtitle}</text>
  <text x="${HEAD_LEFT}" y="208" fill="#6F7E9F" font-size="17">${COPY.timeline}</text>
</g>
${PANELS.map(panel).join('\n')}
<g font-family="'Noto Sans SC','Microsoft YaHei'">
  ${COPY.footnotes.map((t, i) => `<text x="${HEAD_LEFT}" y="${H - 64 + i * 24}" fill="${i === 2 ? '#4E5C7C' : MUTED}" font-size="${i === 2 ? 14 : 16}">${t}</text>`).join('\n  ')}
</g>
</svg>`;

// ---------- 输出 SVG + PNG ----------
const outDir = path.join(ROOT, 'out');
fs.mkdirSync(outDir, {recursive: true});
// --name=四站换乘_待确认 → out/四站换乘_待确认.png
const nameArg = process.argv.find((a) => a.startsWith('--name='));
const OUT_NAME = (nameArg ? nameArg.slice('--name='.length) : 'confirm_map').replace(/[\\/:*?"<>|]/g, '_');
const svgPath = path.join(outDir, `${OUT_NAME}.svg`);
const htmlPath = path.join(outDir, `${OUT_NAME}.html`);
const pngPath = path.join(outDir, `${OUT_NAME}.png`);
fs.writeFileSync(svgPath, svg);
fs.writeFileSync(
  htmlPath,
  `<!doctype html><meta charset="utf-8"><title>confirm</title>
<style>html,body{margin:0;background:${BG}}svg{display:block}</style>${svg}`
);

const chromeCandidates = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
].filter(Boolean);
const chrome = chromeCandidates.find((p) => fs.existsSync(p));
if (!chrome) {
  console.log(`未找到 Chrome，请设 CHROME_PATH。SVG 已写出：${svgPath}`);
  process.exit(0);
}
execFileSync(
  chrome,
  [
    '--headless=new',
    '--disable-gpu',
    '--hide-scrollbars',
    '--force-device-scale-factor=1',
    `--window-size=${W},${H}`,
    '--virtual-time-budget=3000',
    `--screenshot=${pngPath}`,
    `file:///${htmlPath.replace(/\\/g, '/')}?v=${Date.now()}`,
  ],
  {stdio: 'ignore'}
);

const size = fs.existsSync(pngPath) ? fs.statSync(pngPath).size : 0;
console.log(`${PANELS.length} 张卡片 · ${W}×${H}`);
console.log(`SVG: ${svgPath}`);
console.log(size > 0 ? `PNG: ${pngPath}（${(size / 1024 / 1024).toFixed(2)} MB）` : 'PNG 未生成，检查 Chrome 参数/路径');
