// 运镜工具：跟随线路绘制头的相机（"跟线走"）。
// 全部为纯函数（frame 的函数），保证 Remotion 逐帧渲染确定性。
// 绘制头用 spanStateAt 的 p（与画面同源，重画/恢复时自动跟随新窗口）。
import {SPANS, spanPointAt, spanStateAt, stationPos, PLANNED_DATA} from './world.js';

export const lerpView = (a, b, t) => ({
  cx: a.cx + (b.cx - a.cx) * t,
  cy: a.cy + (b.cy - a.cy) * t,
  scale: a.scale + (b.scale - a.scale) * t,
});

export const clamp01 = (v) => Math.max(0, Math.min(1, v));

export const ease = (t) => {
  const u = clamp01(t);
  return u * u * (3 - 2 * u);
};

export const pointOnPath = (path, u) => {
  // u in 0..1 along polyline (by length)
  let total = 0;
  const segs = [];
  for (let i = 1; i < path.length; i++) {
    const d = Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
    segs.push(d);
    total += d;
  }
  let target = clamp01(u) * total;
  for (let i = 0; i < segs.length; i++) {
    if (target <= segs[i]) {
      const t = segs[i] ? target / segs[i] : 0;
      return {
        x: path[i][0] + (path[i + 1][0] - path[i][0]) * t,
        y: path[i][1] + (path[i + 1][1] - path[i][1]) * t,
      };
    }
    target -= segs[i];
  }
  return {x: path[path.length - 1][0], y: path[path.length - 1][1]};
};

// 线路绘制头位置（spanId，全局帧；span 数据来自 world.js）
export const spanHead = (spanId, globalF) => {
  const sp = SPANS.find((x) => x.id === spanId);
  if (!sp) return null;
  const path = spanPointAt(spanId);
  if (!path || path.length < 2) return null;
  const st = spanStateAt(sp, globalF);
  const u = st ? st.p : 0;
  return pointOnPath(path, u);
};

export const spanStart = (spanId) => {
  const path = spanPointAt(spanId);
  return path && path.length ? {x: path[0][0], y: path[0][1]} : null;
};

// span 当前激活的绘制窗口（重画时会返回新的窗口）
export const spanDrawWindowAt = (spanId, globalF) => {
  const sp = SPANS.find((x) => x.id === spanId);
  if (!sp) return null;
  const evs = [{from: sp.born, draw: sp.draw ?? 0}];
  for (const h of sp.hist ?? []) if (h.draw !== undefined) evs.push({from: h.from, draw: h.draw});
  let cur = null;
  for (const e of evs) if (globalF >= e.from) cur = e;
  if (!cur) return null;
  if (globalF > cur.from + (cur.draw ?? 0)) return {from: cur.from, draw: cur.draw ?? 0, ended: true};
  return {from: cur.from, draw: cur.draw ?? 0, ended: false};
};

// 规划/在建线绘制头（progress 0..1 由 scenes 给出）
export const plannedHead = (ref, progress) => {
  const p = PLANNED_DATA.find((x) => x.ref === ref);
  if (!p) return null;
  return pointOnPath(p.polyline, progress);
};

// 平滑跟随：取最近 W 帧位置的平均，消除拐点抖动
export const smoothFollow = (posFn, f, W = 7) => {
  let x = 0;
  let y = 0;
  let n = 0;
  for (let i = 0; i <= W; i++) {
    const p = posFn(Math.max(0, f - i));
    if (p) {
      x += p.x;
      y += p.y;
      n++;
    }
  }
  return n ? {x: x / n, y: y / n} : null;
};

export const focusView = (pos, scale) => ({cx: pos.x, cy: pos.y, scale});

export {stationPos};
