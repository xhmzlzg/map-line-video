// World state model: everything on the map as a function of frame.
// Spans (line pieces) are born at a frame with draw-on, then may fade to gray,
// disappear (hidden, demolished) and re-draw (rebuilt). Station dots follow
// their span's draw head; names may change (rename events); station pairs may
// merge into one interchange dot (merge events); out-of-station transfers are
// dashed links (outLinks).
//
// 模板说明：本文件只管“事件 -> 画面/统计”的求值；项目数据全部在 src/data/events.js。
// 换项目时改 events.js（SPANS / STATION_EVENTS / RENAMES / MERGES / FINAL_KM）
// 与下面 LINE_COLORS，本文件逻辑不用动。
import {MAPDATA} from '../data/mapdata.js';
import {SPANS, STATION_EVENTS, RENAMES, MERGES, FINAL_KM} from '../data/events.js';

// 官方线路色（按项目 OSM colour 标签改）

export const LINE_COLORS = {
  '1': '#e50011',
  '2': '#3b6a96',
  '3': '#009943',
  '4': '#7d4697',
  '5': '#A57823',
  '6': '#E88F99',
  '7': '#A5308C',
  '8': '#25b7bc',
  '9': '#5AA9E6',
};
export const GRAY = '#7A8194';

const LINES = MAPDATA.LINES;
const byRef = Object.fromEntries(LINES.map((l) => [l.ref, l]));

const norm = (n) => String(n).replace(/站$/, '');

const findStation = (ref, name) => {
  const sts = byRef[ref]?.stations ?? [];
  const key = norm(name);
  return sts.find((s) => norm(s.name) === key) || sts.find((s) => s.name.includes(key)) || sts.find((s) => key.includes(norm(s.name)));
};

// station index along a line
const stationIndex = (ref, name) => byRef[ref].stations.findIndex((s) => s === findStation(ref, name));

// ---- span timeline evaluation ----
const FADE = 18;

// state of a span at a frame: null (not visible) | {p, color, prevColor, mix}
export const spanStateAt = (span, frame) => {
  let cur = null;
  for (const h of span.hist ?? []) if (frame >= h.from) cur = h;
  if (!cur) {
    if (frame < span.born) return null;
    cur = {from: span.born, color: span.ref, draw: span.draw};
  }
  if (cur.color === 'hidden') {
    if (cur.retract) {
      // 反向收缩（拆除）：从路径末端向起点回收，剩余段 [0..p]——建造动画的镜像
      const p = 1 - (frame - cur.from) / cur.retract;
      if (p <= 0) return null;
      const idx0 = (span.hist ?? []).indexOf(cur);
      const prev = idx0 > 0 ? span.hist[idx0 - 1] : null;
      const c = prev?.color ?? span.ref;
      return {p, color: c, prevColor: c, mix: 1, appearAt: cur.from, retract: true};
    }
    return null;
  }
  const appearAt = cur.draw !== undefined ? cur.from : span.born;
  const drawDur = cur.draw !== undefined ? cur.draw : span.draw ?? 0;
  const p = drawDur > 0 ? Math.max(0, Math.min(1, (frame - appearAt) / drawDur)) : 1;
  if (p <= 0) return null;
  const idx = (span.hist ?? []).indexOf(cur);
  let mix = 1;
  let prevColor;
  if (idx > 0) {
    const prev = span.hist[idx - 1];
    mix = Math.min(1, (frame - cur.from) / FADE);
    prevColor = prev.color;
  }
  return {p, color: cur.color, prevColor, mix, appearAt};
};

// all (appear, draw) events of a span, initial one included
const spanAppearances = (span) => {
  const evs = [{from: span.born, draw: span.draw ?? 0}];
  for (const h of span.hist ?? []) if (h.draw !== undefined) evs.push({from: h.from, draw: h.draw});
  return evs;
};

const sliceBetween = (poly, t0, t1) => {
  // polyline slice between two normalized positions (t in 0..1 along polyline)
  let acc = [0];
  for (let i = 1; i < poly.length; i++) acc.push(acc[i - 1] + Math.hypot(poly[i][0] - poly[i - 1][0], poly[i][1] - poly[i - 1][1]));
  const total = acc[acc.length - 1] || 1;
  const at = (t) => t * total;
  const pts = [];
  const pushAt = (t) => {
    const target = at(t);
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
  for (let i = 0; i < poly.length; i++) if (acc[i] > at(t0) && acc[i] < at(t1)) pts.push(poly[i]);
  pushAt(t1);
  return pts;
};

const pointAtU = (path, u) => {
  let total = 0;
  const segs = [];
  for (let i = 1; i < path.length; i++) {
    const d = Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
    segs.push(d);
    total += d;
  }
  let target = Math.max(0, Math.min(1, u)) * total;
  for (let i = 0; i < segs.length; i++) {
    if (target <= segs[i]) {
      const t = segs[i] ? target / segs[i] : 0;
      return {x: path[i][0] + (path[i + 1][0] - path[i][0]) * t, y: path[i][1] + (path[i + 1][1] - path[i][1]) * t};
    }
    target -= segs[i];
  }
  return {x: path[path.length - 1][0], y: path[path.length - 1][1]};
};

const spanPath = (span) => {
  if (span.geom) return span.geom; // 显式几何段（旧地面线）
  const line = byRef[span.ref];
  const sts = line.stations;
  const i0 = stationIndex(span.ref, span.from);
  const i1 = stationIndex(span.ref, span.to);
  if (i0 < 0 || i1 < 0) return [];
  const t0 = sts[i0].t;
  const t1 = sts[i1].t;
  if (t1 >= t0) return sliceBetween(line.polyline, t0, t1);
  return sliceBetween(line.polyline, t1, t0).reverse(); // 反向切片（非环线）
};

export const spanIndexRange = (span) => {
  if (span.geom) return null;
  const i0 = stationIndex(span.ref, span.from);
  const i1 = stationIndex(span.ref, span.to);
  return [i0, i1];
};

const spanCovers = (span, idx, name) => {
  if (span.stops) {
    const key = norm(name);
    return span.stops.some((st) => norm(st.name) === key);
  }
  const [i0, i1] = spanIndexRange(span);
  if (i0 < 0 || i1 < 0) return false;
  return idx >= Math.min(i0, i1) && idx <= Math.max(i0, i1);
};

// ---- camera helpers: full span paths & station positions ----
export const SPAN_PATHS = {};
for (const span of SPANS) SPAN_PATHS[span.id] = spanPath(span);
export const spanPointAt = (id) => SPAN_PATHS[id];
export const stationPos = (ref, name) => {
  const s = findStation(ref, name);
  return s ? {x: s.x, y: s.y} : null;
};

// ---- 累计里程/车站数（已建成口径；换乘站按线重复计） ----
// map px -> km: 1px = 1/2600 度纬度 ≈ 0.04269 km
const PX2KM = 111 / 2600;
const pathLen = (p) => {
  let d = 0;
  for (let i = 1; i < p.length; i++) d += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
  return d;
};
// 按线缩放到官方终态里程（合计 194.1km），旧地面废弃段不参与缩放
const rawKm = {};
for (const span of SPANS) rawKm[span.id] = pathLen(SPAN_PATHS[span.id]) * PX2KM;
const lineScale = {};
for (const ref of Object.keys(FINAL_KM)) {
  const raw = SPANS.filter((s) => s.ref === ref && !s.obsolete && !s.drawShared).reduce((a, s) => a + rawKm[s.id], 0) || 1;
  lineScale[ref] = FINAL_KM[ref] / raw;
}
export const SPAN_KM = {};
// 每站在线段路径上的进度 u(0..1)：站点点亮时刻 = 绘制头到达该站的帧
export const SPAN_STATIONS = {};
const spanStationUs = (span) => {
  if (span.stops) return span.stops.map((s) => ({name: s.name, u: s.u}));
  const sts = byRef[span.ref].stations;
  const [i0, i1] = spanIndexRange(span);
  const t0 = sts[i0].t;
  const t1 = sts[i1].t;
  const rev = t1 < t0;
  const total = Math.abs(t1 - t0) || 1;
  const idxs = [];
  for (let i = Math.min(i0, i1); i <= Math.max(i0, i1); i++) idxs.push(i);
  return idxs.map((i) => {
    const u = rev ? (t0 - sts[i].t) / total : (sts[i].t - t0) / total;
    return {name: sts[i].name, u: Math.max(0, Math.min(1, u))};
  });
};
for (const span of SPANS) {
  SPAN_KM[span.id] = rawKm[span.id] * (lineScale[span.ref] ?? 1);
  SPAN_STATIONS[span.id] = spanStationUs(span);
}

// 绘制头到达站点位置的帧（站点/数据都用它，保证逐帧一致）
export const stationBornAt = (span, u) => span.born + Math.max(0, Math.min(1, u)) * (span.draw ?? 0);
export const stationU = (span, name) => SPAN_STATIONS[span.id]?.find((x) => norm(x.name) === norm(name))?.u ?? 1;

// station mode at frame: 'off' | 'lit' | 'gray' | 'gone'；显式事件优先，否则按覆盖 span 推导
// 同时返回 since（当前模式生效帧）与 prev（上一个显式模式），供淡入/淡出使用
const stationModeAt = (ref, name, frame, derived) => {
  let mode = null;
  let since = null;
  let prev = null;
  for (const ev of STATION_EVENTS) {
    if (ev.ref !== ref) continue;
    const s = findStation(ref, ev.name);
    if (!s || (!s.name.includes(norm(name)) && !norm(name).includes(norm(s.name)))) continue;
    for (const h of ev.hist) if (frame >= h.from) {
      prev = mode;
      mode = h.mode;
      since = h.from;
    }
  }
  if (mode === null) return {mode: derived, since: null, prev: null};
  return {mode, since, prev};
};

// displayable station entries at frame (per line, BEFORE merge processing)
export const stationsAt = (frame) => {
  const out = [];
  for (const line of LINES) {
    const sts = line.stations;
    for (let idx = 0; idx < sts.length; idx++) {
      const s = sts[idx];
      const covering = SPANS.filter((sp) => sp.ref === line.ref && spanCovers(sp, idx, s.name));
      let born = Infinity;
      let lit = false;
      let anyVisible = false;
      let posSpan = null;
      let posFrom = -1;
      for (const sp of covering) {
        const st = spanStateAt(sp, frame);
        if (!st) continue;
        if (st.color !== 'gray') lit = true;
        const evs = spanAppearances(sp);
        let ev = null;
        for (const e of evs) if (frame >= e.from) ev = e;
        if (!ev) continue;
        anyVisible = true;
        const u = spanStationUs(sp).find((x) => norm(x.name) === norm(s.name))?.u ?? 1;
        born = Math.min(born, ev.from + u * (ev.draw ?? 0));
        if (sp.stops && ev.from > posFrom) {
          posSpan = {sp, u};
          posFrom = ev.from;
        }
      }
      if (!anyVisible || !isFinite(born) || frame < born) continue;
      const {mode, since, prev} = stationModeAt(line.ref, s.name, frame, lit ? 'lit' : 'gray');
      if (mode === 'off') continue;
      let dying = false;
      let modeFade = 1;
      if (mode === 'gone') {
        // 拆除站：离开时用 14 帧淡出，不再瞬间消失
        const dt = since === null ? 1e9 : frame - since;
        if (dt >= 14) continue;
        dying = true;
        modeFade = Math.max(0, 1 - dt / 14);
      } else if (mode === 'lit' && since !== null && (prev === 'gone' || prev === 'off')) {
        // 复开/投用站：淡入（此前不可见）
        modeFade = Math.max(0, Math.min(1, (frame - since) / 12));
      }
      let {x, y} = s;
      if (posSpan) {
        const pt = pointAtU(posSpan.sp.geom ?? spanPath(posSpan.sp), posSpan.u);
        x = pt.x;
        y = pt.y;
      }
      out.push({
        ref: line.ref,
        name: s.name,
        x,
        y,
        t: s.t,
        mode,
        born,
        dying,
        fadeIn: Math.max(0, Math.min(1, (frame - born) / 10)),
        opacity: modeFade,
      });
    }
  }
  return out;
};

export const statsAt = (frame) => {
  let km = 0;
  for (const span of SPANS) {
    if (span.drawShared) continue; // 覆盖段与主体共线，不重复计
    const st = spanStateAt(span, frame);
    if (!st) continue;
    km += SPAN_KM[span.id] * st.p;
  }
  // 车站数：按线路逐线计（换乘站重复计算）；暂缓/拆除站不计（拆除淡出中的站也不再计）
  const stations = stationsAt(frame).filter((s) => !s.dying);
  return {km, stations: stations.length};
};

// ---- rename / merge ----
const renamesFor = (ref, name) => RENAMES.filter((r) => r.ref === ref && norm(r.station) === norm(name)).sort((a, b) => a.from - b.from);

const applyRename = (st, frame) => {
  const rs = renamesFor(st.ref, st.name);
  if (!rs.length) return;
  let cur = null;
  for (const r of rs) if (frame >= r.from) cur = r;
  if (!cur) {
    st.label = rs[0].old;
    st.renaming = 0;
    return;
  }
  const d = cur.dur ?? 30;
  if (frame < cur.from + d) {
    st.label = cur.label;
    st.oldLabel = cur.old;
    st.renaming = (frame - cur.from) / d;
  } else {
    st.label = cur.label;
    st.renaming = 1;
  }
};

// ---- world state ----
const colorToCss = (c) => (c === 'gray' ? GRAY : c === 'hidden' ? GRAY : LINE_COLORS[c] ?? '#999');
const mixColor = (a, b, t) => {
  const hex = (c) => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
  const A = hex(a);
  const B = hex(b);
  const m = A.map((v, i) => Math.round(v + (B[i] - v) * t));
  return `rgb(${m[0]},${m[1]},${m[2]})`;
};

export const worldState = (frame) => {
  const spans = [];
  for (const span of SPANS) {
    const st = spanStateAt(span, frame);
    if (!st) continue;
    const poly = spanPath(span);
    // trim polyline to progress
    let pts = poly;
    if (st.p < 1 && poly.length > 1) {
      let acc = [0];
      for (let i = 1; i < poly.length; i++) acc.push(acc[i - 1] + Math.hypot(poly[i][0] - poly[i - 1][0], poly[i][1] - poly[i - 1][1]));
      const target = acc[acc.length - 1] * st.p;
      pts = [poly[0]];
      for (let i = 1; i < poly.length; i++) {
        if (acc[i] <= target) pts.push(poly[i]);
        else {
          const u = (target - acc[i - 1]) / (acc[i] - acc[i - 1] || 1);
          pts.push([poly[i - 1][0] + u * (poly[i][0] - poly[i - 1][0]), poly[i - 1][1] + u * (poly[i][1] - poly[i - 1][1])]);
          break;
        }
      }
    }
    let color;
    if (st.mix >= 1 || st.prevColor === undefined || st.prevColor === 'hidden') color = colorToCss(st.color);
    else color = mixColor(colorToCss(st.prevColor), colorToCss(st.color), st.mix);
    spans.push({id: span.id, ref: span.ref, pts, color});
  }

  const stations = stationsAt(frame);
  for (const st of stations) {
    applyRename(st, frame);
  }

  // merge events: after `from`, the pair shares one interchange dot
  const outLinks = [];
  for (const m of MERGES) {
    const A = stations.find((s) => s.ref === m.a.ref && norm(s.name) === norm(m.a.name));
    const B = stations.find((s) => s.ref === m.b.ref && norm(s.name) === norm(m.b.name));
    if (m.link && frame < m.from) {
      // 出站换乘：站内换乘启用前画虚线连接（启用后走合并逻辑）
      if (A && B) outLinks.push({a: {x: A.x, y: A.y}, b: {x: B.x, y: B.y}});
      continue;
    }
    if (frame < m.from) {
      // split state: apply per-station split offset only when both are on screen
      if (A && B) {
        if (m.a.off) {
          A.x += m.a.off[0];
          A.y += m.a.off[1];
        }
        if (m.b.off) {
          B.x += m.b.off[0];
          B.y += m.b.off[1];
        }
      }
      continue;
    }
    if (!A || !B) continue;
    if (m.at) {
      A.x = m.at[0];
      A.y = m.at[1];
    } else {
      A.x = (A.x + B.x) / 2;
      A.y = (A.y + B.y) / 2;
    }
    B.x = A.x;
    B.y = A.y;
    A.mergeKey = m.id;
    B.mergeKey = m.id;
    if (m.name) {
      A.label = m.name;
      B.label = m.name;
    }
  }

  return {spans, stations, outLinks};
};

// notable stations: termini + interchanges + event-relevant -> always labeled
const notable = new Set();
const note = (ref, name) => {
  const s = findStation(ref, name);
  notable.add(`${ref}:${s?.name ?? name}`);
};
for (const span of SPANS) {
  if (span.stops) for (const st of span.stops) note(span.ref, st.name);
  else {
    note(span.ref, span.from);
    note(span.ref, span.to);
  }
}
for (const ev of STATION_EVENTS) note(ev.ref, ev.name);
for (const r of RENAMES) note(r.ref, r.station);
for (const m of MERGES) {
  note(m.a.ref, m.a.name);
  note(m.b.ref, m.b.name);
}
for (const l of LINES) {
  for (const s of l.stations) {
    const others = LINES.filter((o) => o.ref !== l.ref).some((o) => o.stations.some((x) => x.name === s.name));
    if (others) note(l.ref, s.name);
  }
}
export const isNotable = (ref, name) => notable.has(`${ref}:${findStation(ref, name)?.name ?? name}`);

export const BASE = MAPDATA.base;
export const PROJ = MAPDATA.proj;
export const LINES_DATA = LINES;
export const PLANNED_DATA = MAPDATA.PLANNED ?? [];
export {SPANS};
