// admin-boundaries.mjs — 行政区边界（省/地级市/县级）-> 地图空间
//
// 适用：省级/跨省铁路、公路建设史片。底图需要省域剪影 + 地级市界，
// 并可能在时间轴上表现一次行政区划调整（如 2020-06 公主岭由四平划归长春）。
//
// 设计原则：
//  - 本文件不绑定投影：调用方传 project([lon,lat]) -> [x,y]
//  - 本文件不绑定抽稀算法：调用方传 simplify(pts, tol) -> pts
//  - GeoJSON 用 DataV areas_v3（见 fetch-boundaries.mjs），属性 adcode/name
//  - 行政边界是“当前”区划；历史区划用 swaps 生成第二套市界，两套在时间轴上交叉淡化
//
// 用法见 references/admin-boundaries.md。

export const ringsOf = (geom) => {
  if (!geom) return [];
  if (geom.type === 'Polygon') return [geom.coordinates[0]];
  if (geom.type === 'MultiPolygon') return geom.coordinates.map((c) => c[0]);
  return [];
};

export const ringArea = (r) => {
  let a = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    a += r[j][0] * r[i][1] - r[i][0] * r[j][1];
  }
  return Math.abs(a / 2);
};

export const pathLen = (pts) => {
  let s = 0;
  for (let i = 1; i < pts.length; i++) s += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  return s;
};

// 射线法：点是否在单个环内
export const pointInRing = (p, ring) => {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
};

export const distToPolyline = (p, poly) => {
  let best = Infinity;
  for (let i = 0; i < poly.length - 1; i++) {
    const a = poly[i];
    const b = poly[i + 1];
    const vx = b[0] - a[0];
    const vy = b[1] - a[1];
    const len2 = vx * vx + vy * vy || 1;
    let u = ((p[0] - a[0]) * vx + (p[1] - a[1]) * vy) / len2;
    u = Math.max(0, Math.min(1, u));
    const qx = a[0] + u * vx;
    const qy = a[1] + u * vy;
    const d = Math.hypot(p[0] - qx, p[1] - qy);
    if (d < best) best = d;
  }
  return best;
};

export const distToRings = (p, rings) => {
  let best = Infinity;
  for (const r of rings) {
    const d = distToPolyline(p, r);
    if (d < best) best = d;
  }
  return best;
};

// 连续的 true 段。closed=true 时，首尾相接的 true 段合并成 [i0, i1]（i0 > i1 表示跨环缝）
export const runs = (flags, closed = false) => {
  const out = [];
  let cur = null;
  for (let i = 0; i < flags.length; i++) {
    if (flags[i]) {
      if (!cur) cur = [i, i];
      else cur[1] = i;
    } else if (cur) {
      out.push(cur);
      cur = null;
    }
  }
  if (cur) out.push(cur);
  if (closed && out.length > 1) {
    const first = out[0];
    const last = out[out.length - 1];
    if (first[0] === 0 && last[1] === flags.length - 1) {
      out.shift();
      out.pop();
      out.push([last[0], first[1]]);
    }
  }
  return out;
};

// 闭合采样差异造成的小缺口（相邻环的采样点不完全重合）
export const closeGaps = (flags, maxGap = 10) => {
  const out = [...flags];
  const idx = [];
  for (let i = 0; i < out.length; i++) if (out[i]) idx.push(i);
  for (let k = 0; k < idx.length; k++) {
    const a = idx[k];
    const b = idx[(k + 1) % idx.length];
    const gap = b > a ? b - a - 1 : out.length - a - 1 + b;
    if (gap > 0 && gap <= maxGap) {
      for (let j = 1; j <= gap; j++) out[(a + j) % out.length] = true;
    }
  }
  return out;
};

export const sliceRun = (pts, [i0, i1]) => {
  const out = [];
  if (i0 <= i1) {
    for (let i = i0; i <= i1; i++) out.push(pts[i]);
  } else {
    for (let i = i0; i < pts.length; i++) out.push(pts[i]);
    for (let i = 0; i <= i1; i++) out.push(pts[i]);
  }
  return out;
};

// 闭合环抽稀：GeoJSON 环首尾同点，直接丢进普通 Douglas-Peucker 会因首尾重合而
// 把整条环压成 2 个点。先去掉重复终点，抽稀后再补回。
const simplifyRing = (ring, tol, simplify) => {
  if (ring.length < 3) return ring;
  const closed =
    Math.hypot(ring[0][0] - ring[ring.length - 1][0], ring[0][1] - ring[ring.length - 1][1]) < 1e-9;
  if (!closed) return simplify(ring, tol);
  const open = ring.slice(0, -1);
  const out = simplify(open, tol);
  return out.length ? [...out, out[0]] : ring;
};

// 切掉闭合环上贴近参考折线的弧段；返回若干残余折线
export const cutRing = (ring, ref, eps = 5) => {
  const flags = closeGaps(
    ring.map((p) => distToPolyline(p, ref) < eps),
    10,
  );
  const paths = [];
  let cur = [];
  for (let i = 0; i < ring.length; i++) {
    if (flags[i]) {
      if (cur.length > 1) paths.push(cur);
      cur = [];
    } else cur.push(ring[i]);
  }
  if (cur.length > 1) paths.push(cur);
  return paths;
};

/**
 * 构建省界 + 两套地级市界（当前 / 一次历史区划调整前）。
 *
 * @param {object}   opt
 * @param {object}   opt.province    省级 GeoJSON Feature（DataV `<adcode>.json`）
 * @param {object[]} opt.prefectures 地级市 Feature 数组（DataV `<province>_full.json` 的 features）
 * @param {object[]} [opt.counties]  涉及区划调整的县级 Feature（如 220184 公主岭）
 * @param {object[]} [opt.swaps]     区划调整：
 *        {county: 220184, from: 220300, to: 220100, frame: 8140, fade: 45}
 *        from = 旧所属，to = 新所属；frame/fade 是 60fps 全局帧与淡化帧数
 * @param {function} opt.project     ([lon,lat]) -> [x,y]
 * @param {function} [opt.simplify]  (pts, tol) -> pts；不传则原样返回
 * @param {number}   [opt.borderTol] 省界抽稀容差（地图 px）
 * @param {number}   [opt.cityTol]   市界抽稀容差
 * @param {number}   [opt.eps]       判定“贴近某市轮廓”的距离（地图 px），默认 5
 * @param {function} [opt.log]
 * @returns {{border:number[][], cityPre:number[][][], cityPost:number[][][], citySwap:{frame:number,fade:number}|null}}
 */
export function buildAdminLayers({
  province,
  prefectures = [],
  counties = [],
  swaps = [],
  project,
  simplify = (pts) => pts,
  borderTol = 0.9,
  cityTol = 0.7,
  eps = 5,
  log = () => {},
}) {
  if (!province) throw new Error('[admin] province feature required');
  if (typeof project !== 'function') throw new Error('[admin] project([lon,lat]) required');

  const provRings = ringsOf(province.geometry)
    .map((r) => r.map(([lon, lat]) => project([lon, lat])))
    .sort((a, b) => ringArea(b) - ringArea(a));
  if (!provRings.length) throw new Error('[admin] province has no polygon ring');
  const border = simplifyRing(provRings[0], borderTol, simplify);
  log(`[admin] border=${border.length}pts rings=${provRings.length}`);

  // 当前市界（DataV 是当前区划）
  const cityPostRings = [];
  const working = [];
  for (const f of prefectures) {
    const rings = ringsOf(f.geometry).map((r) => r.map(([lon, lat]) => project([lon, lat])));
    if (!rings.length) continue;
    working.push({adcode: f.properties?.adcode, name: f.properties?.name ?? '', rings});
    for (const r of rings) cityPostRings.push(r);
  }

  // 生成历史市界：从当前市界里切掉“旧属/新属”之间的县界，再补上县级单元与旧属的界线
  let citySwap = null;
  if (swaps.length) {
    const frames = swaps.map((s) => Number(s.frame)).filter(Number.isFinite);
    const fades = swaps.map((s) => Number(s.fade ?? 45)).filter(Number.isFinite);
    citySwap = {
      frame: frames.length ? Math.min(...frames) : 0,
      fade: fades.length ? Math.max(...fades) : 45,
    };
    for (const sw of swaps) {
      const cf = counties.find((f) => String(f.properties?.adcode) === String(sw.county));
      if (!cf) {
        log(`[admin] skip swap: county ${sw.county} not provided`);
        continue;
      }
      const countyRings = ringsOf(cf.geometry)
        .map((r) => r.map(([lon, lat]) => project([lon, lat])))
        .sort((a, b) => ringArea(b) - ringArea(a));
      const G = countyRings[0];
      if (!G) continue;
      const from = working.find((c) => String(c.adcode) === String(sw.from));
      const to = working.find((c) => String(c.adcode) === String(sw.to));
      if (!from || !to) {
        log(`[admin] skip swap: from/to adcode not found (${sw.from} -> ${sw.to})`);
        continue;
      }

      // 县界上贴近旧属市的弧段 = 当前（调整后）两市的分界线，历史版要抹掉
      const onFrom = closeGaps(G.map((p) => distToRings(p, from.rings) < eps));
      // 其余弧段 = 调整前旧属市与新属市的分界线（假设该县只与这两个市相邻）
      const preRuns = runs(onFrom.map((v) => !v), true);

      // 从两市当前轮廓中切掉这条县界
      const cutFrom = from.rings.flatMap((r) => cutRing(r, G, eps));
      const cutTo = to.rings.flatMap((r) => cutRing(r, G, eps));
      from.rings = cutFrom;
      to.rings = cutTo;

      // 补回历史界线（放到新属市轮廓里，视觉上仍是两市共用线）
      let added = 0;
      for (const run of preRuns) {
        const seg = sliceRun(G, run);
        if (seg.length > 1) {
          to.rings.push(seg);
          added++;
        }
      }
      log(
        `[admin] swap ${sw.county}: ${from.name} -> ${to.name} ` +
          `arcs=${preRuns.length} added=${added} (${citySwap.frame}f/${citySwap.fade}f)`,
      );
    }
  }

  const cityPre = working.flatMap((c) => c.rings.map((r) => simplifyRing(r, cityTol, simplify)));
  const cityPost = cityPostRings.map((r) => simplifyRing(r, cityTol, simplify));
  log(`[admin] city pre=${cityPre.length} post=${cityPost.length}`);
  return {border, cityPre, cityPost, citySwap};
}

// 省域裁剪：省内保留；可加若干“省外演示终点”圆形缓冲区
export const buildProvinceClipper = (border, {extraCircles = []} = {}) => {
  return (p) => {
    if (pointInRing(p, border)) return true;
    for (const c of extraCircles) {
      if (Math.hypot(p[0] - c.x, p[1] - c.y) <= c.r) return true;
    }
    return false;
  };
};

// 把 OSM way（多条投影折线）裁到区域内；跨边界处断开，过短碎片丢弃
export const clipWaysToArea = (ways, isInside, {tol = 1.5, minLen = 8, simplify = (p) => p} = {}) => {
  const out = [];
  for (const pts of ways) {
    let cur = [];
    for (const p of pts) {
      if (!isInside(p)) {
        if (cur.length > 1) out.push(simplify(cur, tol));
        cur = [];
        continue;
      }
      cur.push(p);
    }
    if (cur.length > 1) out.push(simplify(cur, tol));
  }
  return out.filter((p) => p.length >= 2 && pathLen(p) >= minLen);
};
