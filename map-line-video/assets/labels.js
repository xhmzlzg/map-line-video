// 纯函数标签布局：候选位排序、贴边夹回、贴面板渐隐、布局尺度量化。
// MapCanvas 与 scripts/qa-labels.mjs 共用，保证 QA 与成片一致。
export const W = 1920;
export const H = 1080;
export const normName = (n) => String(n ?? '').replace(/站$/, '');

export const R = {dx: 8, anchor: 'start'};
export const L = {dx: -8, anchor: 'end'};
export const T = {dx: 0, anchor: 'middle', dy: -16};
export const B = {dx: 0, anchor: 'middle', dy: 20};
export const RT = {dx: 8, anchor: 'start', dy: -15};
export const LT = {dx: -8, anchor: 'end', dy: -15};
export const RB = {dx: 8, anchor: 'start', dy: 19};
export const LB = {dx: -8, anchor: 'end', dy: 19};

const forcedOrder = (side) => {
  if (side === 'B') return [B, RB, LB, R, L, T, RT, LT];
  if (side === 'T') return [T, RT, LT, R, L, B, RB, LB];
  if (side === 'L') return [L, LT, LB, T, B, R, RT, RB];
  return [R, RT, RB, T, B, L, LT, LB];
};

export const orderPlacements = (dir) => {
  if (!dir) return [R, L, T, B, RT, LT, RB, LB];
  const [dx, dy] = dir;
  // 同侧优先：横线固定在上方、竖线固定在右侧，反侧放到最后，
  // 避免相机移动时在“上/下”或“左/右”之间来回翻（36px 跳变的主因）
  if (Math.abs(dx) > Math.abs(dy) * 1.15) return [T, B, RT, LT, RB, LB, R, L]; // 东西走向
  if (Math.abs(dy) > Math.abs(dx) * 1.15) return [R, L, RT, RB, LT, LB, T, B]; // 南北走向
  return dx * dy < 0 ? [RB, LT, RT, LB, R, L, T, B] : [RT, LB, RB, LT, R, L, T, B]; // 斜向
};

// 站名候选位按线走向排序：东西走向优先放上/下方，避免文字压线
export const lineDirAt = (poly, x, y) => {
  let bd = Infinity;
  let dir = null;
  for (let i = 0; i < poly.length - 1; i++) {
    const ax = poly[i][0];
    const ay = poly[i][1];
    const vx = poly[i + 1][0] - ax;
    const vy = poly[i + 1][1] - ay;
    const len2 = vx * vx + vy * vy || 1;
    let u = ((x - ax) * vx + (y - ay) * vy) / len2;
    u = Math.max(0, Math.min(1, u));
    const qx = ax + u * vx;
    const qy = ay + u * vy;
    const d2 = (x - qx) * (x - qx) + (y - qy) * (y - qy);
    if (d2 < bd) {
      bd = d2;
      dir = [vx, vy];
    }
  }
  return dir;
};

const pathLen = (p) => {
  let d = 0;
  for (let i = 1; i < p.length; i++) d += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
  return d;
};
const pointAtLengthFraction = (poly, t) => {
  const total = pathLen(poly);
  let target = Math.max(0, Math.min(1, t)) * total;
  for (let i = 1; i < poly.length; i++) {
    const d = Math.hypot(poly[i][0] - poly[i - 1][0], poly[i][1] - poly[i - 1][1]);
    if (target <= d) {
      const u = d ? target / d : 0;
      return [poly[i - 1][0] + (poly[i][0] - poly[i - 1][0]) * u, poly[i - 1][1] + (poly[i][1] - poly[i - 1][1]) * u];
    }
    target -= d;
  }
  return poly[poly.length - 1];
};

export const plannedLabelPoint = (p) => {
  const at = p.labelAt ?? 0.42;
  const pt = pointAtLengthFraction(p.polyline, at);
  return p.labelDy ? [pt[0], pt[1] + p.labelDy] : pt;
};

// 站名合并：同名换乘站共用一枚站点
export const mergeStations = (stations) => {
  const keyOf = (s) => (s.mergeKey ? `m${s.mergeKey}` : `${Math.round(s.x)},${Math.round(s.y)}`);
  const seen = new Map();
  const items = [];
  for (const s of stations) {
    const key = keyOf(s);
    if (seen.has(key)) {
      seen.get(key).push(s);
      continue;
    }
    const arr = [s];
    seen.set(key, arr);
    items.push(arr);
  }
  return items;
};

// 在建线站点：绘制头到达后出现；与既有站同名同位 → twin（不重复画点/标名）
export const buildPlannedStations = ({planned, plannedProgress, stateStations, plannedData}) => {
  if (!planned) return [];
  const pAt = (obj, key) => (typeof obj === 'number' ? obj : (obj?.[key] ?? 0));
  const out = [];
  for (const p of plannedData) {
    const prog = pAt(plannedProgress, p.ref);
    if (prog <= 0) continue;
    for (const s of p.stations) {
      const tEff = Math.min(s.t ?? 1, 0.94);
      if (prog < tEff) continue;
      const twinStation = stateStations.find(
        (x) => normName(x.name) === normName(s.name) && Math.hypot(x.x - s.x, x.y - s.y) < 12,
      );
      out.push({
        ref: p.ref,
        name: s.name,
        x: s.x,
        y: s.y,
        opacity: Math.max(0, Math.min(1, (prog - tEff) / 0.05)),
        twin: !!twinStation,
        twinX: twinStation?.x,
        twinY: twinStation?.y,
        labelSide: s.labelSide,
        terminal: s === p.stations[0] || s === p.stations[p.stations.length - 1],
      });
    }
  }
  // 多条在建线同名站（滨海西站、东北角、滨海站）只保留一枚
  const seen = new Map();
  for (const s of out) {
    const key = normName(s.name);
    const prev = seen.get(key);
    if (prev && Math.hypot(prev.x - s.x, prev.y - s.y) < 14) {
      prev.shared = (prev.shared ?? 1) + 1;
      s.dup = true;
      continue;
    }
    seen.set(key, s);
  }
  return out;
};

export const buildTwinMerge = (plannedStations) => {
  const map = new Map();
  for (const s of plannedStations) {
    if (s.twin) map.set(normName(s.name), {x: s.twinX, y: s.twinY});
  }
  return map;
};

// 统一标签候选：站点(s:)、在建站(p:)、在建线标签(l:)、国铁站(r:)
export const buildLabelCandidates = ({
  groups,
  plannedStations,
  planned,
  scale,
  highlight,
  twinMerge,
  linesData,
  plannedData,
  railStations,
  plannedProgress,
}) => {
  const cands = [];
  const wide = scale < 0.9;
  groups.forEach((arr, i) => {
    const s = arr[0];
    const hl = arr.some((a) => highlight && highlight(a));
    const oldName = arr.some((a) => a.oldLabel !== undefined && (a.renaming ?? 1) < 0.5);
    const linePoly = linesData.find((l) => l.ref === s.ref)?.polyline;
    const twin = twinMerge.has(normName(s.label || s.name));
    const priority = hl ? 4 : arr.length > 1 || twin ? 3 : 2;
    // 站点还没淡入的标签先不参与避让，避免新站出生时把邻居挤得到处跳
    const vis = Math.min(...arr.map((a) => (a.fadeIn ?? 1) * (a.opacity ?? 1)));
    if (vis < 0.3) return;
    if (wide && priority < 3) return;
    cands.push({
      key: `s:${i}`,
      x: s.x,
      y: s.y,
      text: oldName ? s.oldLabel : s.label || s.name,
      fontSize: 14,
      priority,
      dir: linePoly ? lineDirAt(linePoly, s.x, s.y) : null,
    });
  });
  plannedStations.forEach((s, i) => {
    if (s.twin || s.dup || s.opacity < 0.3) return;
    const pPoly = plannedData.find((p) => p.ref === s.ref)?.polyline;
    const priority = s.terminal || s.shared ? 3 : 2;
    if (wide && priority < 3) return;
    cands.push({key: `p:${i}`, x: s.x, y: s.y, text: s.name, fontSize: 13, priority, side: s.labelSide, dir: pPoly ? lineDirAt(pPoly, s.x, s.y) : null});
  });
  if (scale >= 1.15) {
    railStations.forEach((s, i) => {
      cands.push({key: `r:${i}`, x: s.x, y: s.y, text: s.name, fontSize: 11, priority: 1});
    });
  }
  return cands;
};

const clamp01 = (v) => Math.max(0, Math.min(1, v));
// 8% 步长量化布局尺度：纯缩放镜头里标签盒不逐帧变大、逐帧挤压重排
const sPack = (s) => Math.pow(1.08, Math.round(Math.log(Math.max(0.05, s)) / Math.log(1.08)));
const FADE_PX = 62;

const distToBox = (x, y, b) => {
  const dx = x < b.x0 ? b.x0 - x : x > b.x1 ? x - b.x1 : 0;
  const dy = y < b.y0 ? b.y0 - y : y > b.y1 ? y - b.y1 : 0;
  return Math.hypot(dx, dy);
};

// 贪心避让：方位排序只依赖 priority + 站名（稳定键），不依赖 y；
// 贴边把候选盒平移回画内；贴面板/画幅边缘按 62px 渐隐，不换方位。
export const pickLabelPlacements = (items, scale, view, uiExclusions = []) => {
  const sScale = sPack(scale);
  const sw = (px) => px / sScale;
  const margin = sw(30);
  const viewRect = {
    x0: view.cx - (W / 2) / scale,
    x1: view.cx + (W / 2) / scale,
    y0: view.cy - (H / 2) / scale,
    y1: view.cy + (H / 2) / scale,
  };
  const rect = {
    x0: viewRect.x0 + margin,
    x1: viewRect.x1 - margin,
    y0: viewRect.y0 + margin,
    y1: viewRect.y1 - margin,
  };
  const uiBoxes = uiExclusions.map((r) => ({
    x0: view.cx + (r.x0 - W / 2) / scale,
    x1: view.cx + (r.x1 - W / 2) / scale,
    y0: view.cy + (r.y0 - H / 2) / scale,
    y1: view.cy + (r.y1 - H / 2) / scale,
  }));
  const boxes = [];
  const kept = new Map();
  const fadeAt = (x, y) => {
    let d = Math.min(x - viewRect.x0, viewRect.x1 - x, y - viewRect.y0, viewRect.y1 - y);
    for (const b of uiBoxes) d = Math.min(d, distToBox(x, y, b));
    return clamp01(d / (FADE_PX / scale));
  };
  const sorted = [...items].sort((a, b) => b.priority - a.priority || a.text.localeCompare(b.text));
  for (const it of sorted) {
    // 站点远在画外（>62px）不参与，避免边缘堆名
    const pad = FADE_PX / scale;
    if (it.x < viewRect.x0 - pad || it.x > viewRect.x1 + pad || it.y < viewRect.y0 - pad || it.y > viewRect.y1 + pad) continue;
    // scaleFade：随相机缩放淡出的标签（如在建站名），淡到看不见就不占位
    const sf = it.scaleFade ?? 1;
    if (sf <= 0.02) continue;
    // 被面板/边缘遮住的标签直接不占位，避免不可见标签挤动可见标签
    if (fadeAt(it.x, it.y) * sf < 0.05) continue;
    const w = (it.text.length * it.fontSize + 12) * (1 / sScale);
    const m = it.multiline ?? 1;
    const lineH = sw(it.fontSize + 8);
    const h = lineH * m;
    const placements = (it.side ? forcedOrder(it.side) : orderPlacements(it.dir)).map((p) => ({
      dx: sw(p.dx),
      anchor: p.anchor,
      dy: p.dy === undefined ? 0 : sw(p.dy),
    }));
    let placed = null;
    for (const pl of placements) {
      // 多行标签（线名 + 预计年份）在“靠上”的方位要把整块再抬一行，
      // 否则第二行落在锚点下方，压住线身或站名（用户点名过“预计2027年”压住终点站）。
      const dyEff = pl.dy < 0 && m > 1 ? pl.dy - (m - 1) * lineH : pl.dy;
      const y = it.y + dyEff;
      const x0 = pl.anchor === 'start' ? it.x + pl.dx : pl.anchor === 'end' ? it.x + pl.dx - w : it.x - w / 2;
      let box = {x0, y0: y - h * 0.78, x1: x0 + w, y1: y + h * (0.22 + 1.05 * (m - 1))};
      // 贴边夹回画内（平移，不换方位）
      let sx = 0;
      let sy = 0;
      if (box.x0 < rect.x0) sx = rect.x0 - box.x0;
      else if (box.x1 > rect.x1) sx = rect.x1 - box.x1;
      if (box.y0 < rect.y0) sy = rect.y0 - box.y0;
      else if (box.y1 > rect.y1) sy = rect.y1 - box.y1;
      if (sx || sy) box = {x0: box.x0 + sx, x1: box.x1 + sx, y0: box.y0 + sy, y1: box.y1 + sy};
      if (boxes.some((b) => box.x0 < b.x1 && box.x1 > b.x0 && box.y0 < b.y1 && box.y1 > b.y0)) continue;
      boxes.push(box);
      placed = {dx: pl.dx + sx, anchor: pl.anchor, dy: dyEff + sy, opacity: fadeAt(it.x, it.y) * sf};
      break;
    }
    if (placed) kept.set(it.key, placed);
  }
  return kept;
};
