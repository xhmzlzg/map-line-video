import React, {useMemo} from 'react';
import {FONT} from '../theme.js';
import {BASE, PLANNED_DATA, LINES_DATA, worldState, LINE_COLORS, GRAY} from './world.js';

// 地图画布：底图（省界/市界/水系/路网，均可选）/ 已建线 / 在建线（含站点与“预计 20XX 年开通”）
// / 换乘合并点 / 出站换乘虚线。
// 依赖 mapdata.PLANNED 的每线 {polyline, stations:[{name,x,y,t}], label?, expect?}；
// 站点 x/y 由 build-network 把官方站名锚点投影到走廊折线得到。


const W = 1920;
const H = 1080;
const BG = '#0B1026';

const polyD = (g) => `M${g.map((p) => `${p[0]},${p[1]}`).join('L')}`;

// 兼容两种底图数据形状：
//  - {cls, g}（哈尔滨/长春模板）
//  - 纯折线 [[x,y]...]（省级片按图层分数组，如吉林）
const layerD = (arr) => (arr ?? []).map((w) => polyD(w.g ?? w)).join('');
// 闭合环既支持 [[x,y]...]，也支持已拼好的 "M...Z" 字符串
const ringD = (arr) => (arr ?? []).map((p) => (typeof p === 'string' ? p : polyD(p))).join('');

const basePaths = (() => {
  const roads = {motorway: [], trunk: [], primary: []};
  for (const w of BASE.roads ?? []) {
    const k = w.cls in roads ? w.cls : 'primary';
    roads[k].push(polyD(w.g ?? w));
  }
  return {
    // 省界 / 市界（可选）：mapdata.base.border、cityPre、cityPost、city
    // cityPre = 区划调整前的市界，cityPost = 当前市界；无 citySwap 时只画 cityPost
    // city = 单市域片的一条市界（闭合环或 M...Z 字符串），用下方微光 + 2.6px 主线
    border: BASE.border?.length ? polyD(BASE.border) : '',
    cityPre: (BASE.cityPre ?? []).map((p) => polyD(p)).join(''),
    cityPost: (BASE.cityPost ?? []).map((p) => polyD(p)).join(''),
    // 单市域片（直辖市/地级市）：只画一条市界，外侧微光 + 主线，广角仍能辨认
    city: ringD(BASE.city),
    riverFill: layerD(BASE.riverFill),
    // 省级片常用单层 rivers；模板项目用 riverLine + riverFill 分开
    riverLine: layerD(BASE.riverLine ?? BASE.rivers),
    lakes: layerD(BASE.lakes),
    rail: layerD(BASE.rail),
    railHsr: layerD(BASE.railHsr),
    motorway: roads.motorway.join(''),
    trunk: roads.trunk.join(''),
    primary: roads.primary.join(''),
  };
})();

const BaseMap = React.memo(({scale, frame = 0}) => {
  const sw = (px) => px / scale;
  // 行政区划调整：两套市界在 citySwap 窗口内交叉淡化（无 citySwap 时直接用 cityPost）
  const swap = BASE.citySwap;
  const swapT = swap ? Math.max(0, Math.min(1, (frame - swap.frame) / Math.max(1, swap.fade))) : 1;
  return (
    <g>
      {basePaths.border && (
        <path
          d={basePaths.border}
          fill="#0D1330"
          stroke="#2E3D6B"
          strokeWidth={sw(2.4)}
          strokeLinejoin="round"
        />
      )}
      {/* 市界比省界细：先画历史版，再淡入当前版 */}
      {swapT < 1 && basePaths.cityPre && (
        <path
          d={basePaths.cityPre}
          fill="none"
          stroke="#26345C"
          strokeWidth={sw(1.65)}
          strokeLinejoin="round"
          opacity={1 - swapT}
        />
      )}
      {swapT > 0 && basePaths.cityPost && (
        <path
          d={basePaths.cityPost}
          fill="none"
          stroke="#26345C"
          strokeWidth={sw(1.65)}
          strokeLinejoin="round"
          opacity={swapT}
        />
      )}
      <path d={basePaths.riverFill} fill="#123247" stroke="#123247" strokeWidth={sw(2)} />
      {/* 河道宽度随地图一起缩放（map-space 常量，非固定屏幕像素）：全览时约 4px，特写时约 12px */}
      <path d={basePaths.riverLine} fill="none" stroke="#1B4460" strokeWidth={4.5} strokeLinecap="round" />
      {basePaths.lakes && (
        <path d={basePaths.lakes} fill="#14324A" stroke="#1E3D5C" strokeWidth={sw(1.1)} />
      )}
      <path d={basePaths.primary} fill="none" stroke="#222C46" strokeWidth={sw(2.2)} strokeLinejoin="round" />
      <path d={basePaths.trunk} fill="none" stroke="#2B3654" strokeWidth={sw(3.4)} strokeLinejoin="round" />
      <path d={basePaths.motorway} fill="none" stroke="#303C5E" strokeWidth={sw(4)} strokeLinejoin="round" />
      <path d={basePaths.rail} fill="none" stroke="#3D4666" strokeWidth={sw(1.8)} strokeLinejoin="round" />
      <path d={basePaths.railHsr} fill="none" stroke="#59648C" strokeWidth={sw(2.4)} strokeLinejoin="round" />
      {/* 单市域市界：画在路网/铁路之后，避免被底图压暗；区界应更细更暗 */}
      {basePaths.city && (
        <g>
          <path d={basePaths.city} fill="none" stroke="#5C86C6" strokeWidth={sw(6)} opacity={0.10} strokeLinejoin="round" />
          <path d={basePaths.city} fill="none" stroke="#4C6E9E" strokeWidth={sw(2.6)} opacity={0.95} strokeLinejoin="round" />
        </g>
      )}
    </g>
  );
});

// 省外邻省名（可选）：mapdata.base.outside = [{name:'内蒙古', x, y}, ...]
// 只做低对比度底纹字，不参与站名避让。
const OutsideLabels = ({scale}) => {
  if (!BASE.outside?.length) return null;
  const sw = (px) => px / scale;
  return (
    <g>
      {BASE.outside.map((o, i) => (
        <text
          key={i}
          x={o.x}
          y={o.y}
          textAnchor="middle"
          fontFamily={FONT.body}
          fontSize={sw(22)}
          letterSpacing={sw(6)}
          fill="#3E4A70"
        >
          {o.name}
        </text>
      ))}
    </g>
  );
};

// plannedProgress: number（全部分线）| 对象（按线 ref）
const pAt = (obj, key) => (typeof obj === 'number' ? obj : (obj?.[key] ?? 1));
// plannedGlow 的缺省值必须是 0，否则未列出的在建线会被一起点亮
const glowAt = (obj, key) => (typeof obj === 'number' ? obj : (obj?.[key] ?? 0));

// ---- 站名候选位按线走向排序：东西走向的线路优先放上/下方，避免文字压线 ----
const lineDirAt = (poly, x, y) => {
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

const R = {dx: 8, anchor: 'start'};
const L = {dx: -8, anchor: 'end'};
const T = {dx: 0, anchor: 'middle', dy: -16};
const B = {dx: 0, anchor: 'middle', dy: 20};
const RT = {dx: 8, anchor: 'start', dy: -15};
const LT = {dx: -8, anchor: 'end', dy: -15};
const RB = {dx: 8, anchor: 'start', dy: 19};
const LB = {dx: -8, anchor: 'end', dy: 19};
const orderPlacements = (dir) => {
  if (!dir) return [R, L, T, B, RT, LT, RB, LB];
  const [dx, dy] = dir;
  if (Math.abs(dx) > Math.abs(dy) * 1.15) return [T, B, RT, LT, RB, LB, R, L]; // 东西走向
  if (Math.abs(dy) > Math.abs(dx) * 1.15) return [R, L, RT, RB, LT, LB, T, B]; // 南北走向
  return dx * dy < 0 ? [RB, LT, RT, LB, R, L, T, B] : [RT, LB, RB, LT, R, L, T, B]; // 斜向
};

// ---- 统一标签避让（贪心，地图空间单位）----
// 站名 / 在建站名 / 在建线标签 一起参与避让；每个标签依次尝试 8 个候选位
// （右/左/上/下/四斜角），取第一个不碰撞的位置。key 带前缀 s:/p:/l:。
//
// 两条稳定性纪律（不做就会出现"站名乱跳"，用户点名过）：
//   1. 贴边**夹回画内**，不要"越界即判失败去试下一个方位"——那会让贴边站在 8 个方位间
//      来回换位，一帧一个位置。夹回画内后标签沿画幅边缘平滑滑出。
//   2. 同优先级时用**稳定键**（key/text）排序，不要用 y：y 随镜头连续变化，两个标签在 y 上
//      交错时会互换先后，整片跟着重排。
// 完整版（含贴面板渐隐、布局尺度量化）见 references/label-stability.md。
const pickLabelPlacements = (items, scale, view) => {
  const sw = (px) => px / scale;
  const margin = sw(30);
  const rect = {
    x0: view.cx - sw(W / 2) + margin,
    x1: view.cx + sw(W / 2) - margin,
    y0: view.cy - sw(H / 2) + margin,
    y1: view.cy + sw(H / 2) - margin,
  };
  const boxes = [];
  const kept = new Map(); // key -> placement
  const hitAny = (box) =>
    boxes.some((b) => box.x0 < b.x1 && box.x1 > b.x0 && box.y0 < b.y1 && box.y1 > b.y0);
  const sorted = [...items].sort(
    (a, b) => b.priority - a.priority || (String(a.key) < String(b.key) ? -1 : String(a.key) > String(b.key) ? 1 : 0)
  );
  for (const it of sorted) {
    // 锚点已经出画的站直接不画（否则会被夹到边缘、变成贴着画幅的一排字）
    if (
      it.x < rect.x0 - sw(24) ||
      it.x > rect.x1 + sw(24) ||
      it.y < rect.y0 - sw(24) ||
      it.y > rect.y1 + sw(24)
    )
      continue;
    const w = (it.text.length * it.fontSize + 12) * (1 / scale);
    const h = sw(it.fontSize + 8) * (it.multiline ?? 1);
    const placements = orderPlacements(it.dir).map((p) => ({
      dx: sw(p.dx),
      anchor: p.anchor,
      dy: p.dy === undefined ? undefined : sw(p.dy),
    }));
    for (const pl of placements) {
      const y = it.y + (pl.dy ?? 0);
      const x0 = pl.anchor === 'start' ? it.x + pl.dx : pl.anchor === 'end' ? it.x + pl.dx - w : it.x - w / 2;
      const raw = {x0, y0: y - h * 0.78, x1: x0 + w, y1: y + h * 0.22};
      // 贴边平移回画内（不是判失败）
      let cx = 0;
      let cy = 0;
      if (raw.x0 < rect.x0) cx = rect.x0 - raw.x0;
      else if (raw.x1 > rect.x1) cx = rect.x1 - raw.x1;
      if (raw.y0 < rect.y0) cy = rect.y0 - raw.y0;
      else if (raw.y1 > rect.y1) cy = rect.y1 - raw.y1;
      const box = {x0: raw.x0 + cx, y0: raw.y0 + cy, x1: raw.x1 + cx, y1: raw.y1 + cy};
      if (hitAny(box)) continue;
      boxes.push(box);
      kept.set(it.key, {...pl, dx: pl.dx + cx, dy: (pl.dy ?? 0) + cy});
      break;
    }
  }
  return kept;
};

// 线路线宽与描边：运营线与在建线**共用同一组常量**，改一处两边一起变。
// casing > 0 时线外再铺一层暗色描边（交叉处更清楚，4.2 是实测较舒服的值）。
const LINE_W = 9;
const LINE_CASING = 0;

// 线路本体。casing > 0 时先铺一层暗色描边（把交叉处的线分开），
// **描边必须和主线用同一个 strokeDasharray**，否则绘制头前方会拖出一条整段暗带。
// 在建线要与运营线同 width + 同 casing，禁止给在建线单独减宽（用户点名过“在建线比运营线细”）。
const SpanPath = ({pts, color, scale, width = 9, casing = 0, opacity = 1, progress = 1}) => {
  if (!pts || pts.length < 2) return null;
  if (progress <= 0) return null;
  const dash = progress < 1 ? `${progress} 2` : undefined;
  const d = polyD(pts);
  return (
    <g opacity={opacity}>
      {casing > 0 && (
        <path
          d={d}
          fill="none"
          stroke="#060A18"
          strokeWidth={(width + casing) / scale}
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity={0.9}
          pathLength={1}
          strokeDasharray={dash}
        />
      )}
      <path
        d={d}
        fill="none"
        stroke={color}
        strokeWidth={width / scale}
        strokeLinecap="round"
        strokeLinejoin="round"
        pathLength={1}
        strokeDasharray={dash}
      />
    </g>
  );
};

// stations merged by mergeKey / position (interchanges appear once)
const mergeStations = (stations) => {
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

const StationDots = ({groups, scale, highlight = () => false, labelPls}) => {
  const sw = (px) => px / scale;
  return (
    <g>
      {groups.map((arr, i) => {
        const s = arr[0];
        const gray = arr.every((a) => a.mode === 'gray');
        const color = gray ? GRAY : LINE_COLORS[arr[0].ref];
        const interchange = arr.length > 1;
        const r = interchange ? sw(6) : sw(4.2);
        const hl = arr.some((a) => highlight(a));
        const fadeIn = Math.min(...arr.map((a) => (a.fadeIn ?? 1) * (a.opacity ?? 1)));
        const renameActive = arr.some((a) => a.oldLabel !== undefined && (a.renaming ?? 1) < 1);
        const pl = labelPls.get(`s:${i}`);
        return (
          <g key={i} opacity={fadeIn}>
            {hl && <circle cx={s.x} cy={s.y} r={sw(11)} fill="none" stroke={color} strokeWidth={sw(2)} opacity={0.5} />}
            <circle cx={s.x} cy={s.y} r={r} fill={gray ? '#4A5063' : '#F5F1E8'} stroke={color} strokeWidth={sw(2.2)} />
            {pl && !renameActive && (
              <text
                x={s.x + pl.dx}
                y={s.y + sw(5) + (pl.dy ?? 0)}
                textAnchor={pl.anchor}
                fontFamily={FONT.body}
                fontWeight={hl ? 700 : 400}
                fontSize={sw(14)}
                fill={gray ? '#9AA2B8' : '#E8EDF8'}
                stroke={BG}
                strokeWidth={sw(3.5)}
                paintOrder="stroke"
              >
                {s.label || s.name}
              </text>
            )}
            {pl && renameActive && (
              <g>
                <text
                  x={s.x + pl.dx}
                  y={s.y + sw(5) + (pl.dy ?? 0)}
                  textAnchor={pl.anchor}
                  fontFamily={FONT.body}
                  fontWeight={hl ? 700 : 400}
                  fontSize={sw(14)}
                  fill="#E8EDF8"
                  opacity={1 - (s.renaming ?? 0)}
                  stroke={BG}
                  strokeWidth={sw(3.5)}
                  paintOrder="stroke"
                >
                  {s.oldLabel}
                </text>
                <text
                  x={s.x + pl.dx}
                  y={s.y + sw(5) + (pl.dy ?? 0)}
                  textAnchor={pl.anchor}
                  fontFamily={FONT.body}
                  fontWeight={700}
                  fontSize={sw(14)}
                  fill="#FFD37A"
                  opacity={s.renaming ?? 0}
                  stroke={BG}
                  strokeWidth={sw(3.5)}
                  paintOrder="stroke"
                >
                  {s.label || s.name}
                </text>
              </g>
            )}
          </g>
        );
      })}
    </g>
  );
};

const PlannedLayer = ({planned, scale, plannedProgress = 1, plannedStations, labelPls, plannedGlow = 0}) => {
  const sw = (px) => px / scale;
  const labelPos = (it, pl) => ({
    x: it.x + (pl.dx ?? 0),
    anchor: pl.anchor,
    y: it.y + sw(5) + (pl.dy ?? 0),
  });
  return (
    <g>
      {planned &&
        PLANNED_DATA.map((p) => {
          const prog = pAt(plannedProgress, p.ref);
          const color = LINE_COLORS[p.ref];
          // plannedGlow 支持数字或 {ref:intensity}：合并高亮只给指定线，不波及其它在建线
          const glow = glowAt(plannedGlow, p.ref);
          return (
            <g key={p.ref}>
              {glow > 0 && (
                <SpanPath pts={p.polyline} color={color} scale={scale} width={LINE_W + 22 * glow} casing={LINE_CASING} opacity={0.22 * glow} progress={prog} />
              )}
              <SpanPath pts={p.polyline} color={color} scale={scale} width={LINE_W + 8 * glow} casing={LINE_CASING} progress={prog} />
              {p.ext && (
                <g>
                  {glow > 0 && (
                    <SpanPath
                      pts={p.ext.polyline}
                      color={color}
                      scale={scale}
                      width={LINE_W + 22 * glow}
                      casing={LINE_CASING}
                      opacity={0.22 * glow}
                      progress={pAt(plannedProgress, `${p.ref}e`)}
                    />
                  )}
                  <SpanPath
                    pts={p.ext.polyline}
                    color={color}
                    scale={scale}
                    width={LINE_W + 8 * glow}
                    casing={LINE_CASING}
                    progress={pAt(plannedProgress, `${p.ref}e`)}
                  />
                </g>
              )}
            </g>
          );
        })}
      {planned &&
        plannedStations.map((s, i) => (
          <circle
            key={`ps${i}`}
            cx={s.x}
            cy={s.y}
            r={sw(4)}
            fill={BG}
            stroke={LINE_COLORS[s.ref]}
            strokeWidth={sw(2)}
            opacity={s.opacity}
          />
        ))}
      {planned &&
        plannedStations.map((s, i) => {
          const pl = labelPls.get(`p:${i}`);
          if (!pl) return null;
          const pos = labelPos(s, pl);
          return (
            <text
              key={`pst${i}`}
              x={pos.x}
              y={pos.y}
              textAnchor={pos.anchor}
              fontFamily={FONT.body}
              fontSize={sw(13)}
              fill="#C9D2E8"
              stroke={BG}
              strokeWidth={sw(3.5)}
              paintOrder="stroke"
              opacity={s.opacity}
            >
              {s.name}
            </text>
          );
        })}
      {planned &&
        PLANNED_DATA.map((p, i) => {
          const pl = labelPls.get(`l:${i}`);
          if (!pl) return null;
          const mid = p.polyline[Math.floor(p.polyline.length / 2)];
          const pos = labelPos({x: mid[0], y: mid[1]}, pl);
          // 标签随该线绘制进度浮现，避免开画瞬间整条线标签突然弹出
          const prog = pAt(plannedProgress, p.ref);
          const labelOpa = Math.max(0, Math.min(1, (prog - 0.12) / 0.18));
          return (
            <g key={`pt${p.ref}`} opacity={labelOpa}>
              <text
                x={pos.x}
                y={pos.y - sw(7)}
                textAnchor={pos.anchor}
                fontFamily={FONT.body}
                fontWeight={700}
                fontSize={sw(18)}
                fill={LINE_COLORS[p.ref]}
                stroke={BG}
                strokeWidth={sw(4)}
                paintOrder="stroke"
              >
                {p.label ?? `${p.ref}号线`}
              </text>
              {p.expect && (
                <text
                  x={pos.x}
                  y={pos.y + sw(16)}
                  textAnchor={pos.anchor}
                  fontFamily={FONT.body}
                  fontSize={sw(14)}
                  fill="#C9D2E8"
                  stroke={BG}
                  strokeWidth={sw(4)}
                  paintOrder="stroke"
                >
                  预计{p.expect}年开通
                </text>
              )}
            </g>
          );
        })}
    </g>
  );
};

export const MapCanvas = ({frame, view, planned, plannedProgress = 1, highlight, highlightLine, plannedGlow = 0}) => {
  const {cx, cy, scale} = view;
  const state = useMemo(() => worldState(frame), [frame]);
  const groups = useMemo(() => mergeStations(state.stations), [state.stations]);

  // 在建线站点：绘制头到达（progress >= t）后出现
  const plannedStations = useMemo(() => {
    if (!planned) return [];
    const out = [];
    for (const p of PLANNED_DATA) {
      const prog = pAt(plannedProgress, p.ref);
      for (const s of p.stations ?? []) {
        // 终点站 t≈1：出现阈值封顶 0.94，保证线尾收笔前站点已完全浮现（否则不可见）
        const tEff = Math.min(s.t ?? 1, 0.94);
        if (prog < tEff) continue;
        out.push({ref: p.ref, name: s.name, x: s.x, y: s.y, opacity: Math.max(0, Math.min(1, (prog - tEff) / 0.05))});
      }
    }
    return out;
  }, [planned, plannedProgress]);

  // 统一标签避让：站点(s:)、在建站(p:)、在建线标签(l:)
  const labelPls = useMemo(() => {
    const cands = [];
    groups.forEach((arr, i) => {
      const s = arr[0];
      const hl = arr.some((a) => highlight && highlight(a));
      const oldName = arr.some((a) => a.oldLabel !== undefined && (a.renaming ?? 1) < 0.5);
      const linePoly = LINES_DATA.find((l) => l.ref === s.ref)?.polyline;
      cands.push({
        key: `s:${i}`,
        x: s.x,
        y: s.y,
        text: oldName ? s.oldLabel : s.label || s.name,
        fontSize: 14,
        priority: hl ? 4 : arr.length > 1 ? 3 : 2,
        dir: linePoly ? lineDirAt(linePoly, s.x, s.y) : null,
      });
    });
    plannedStations.forEach((s, i) => {
      const pPoly = PLANNED_DATA.find((p) => p.ref === s.ref)?.polyline;
      cands.push({key: `p:${i}`, x: s.x, y: s.y, text: s.name, fontSize: 13, priority: 2, dir: pPoly ? lineDirAt(pPoly, s.x, s.y) : null});
    });
    if (planned) {
      PLANNED_DATA.forEach((p, i) => {
        const mid = p.polyline[Math.floor(p.polyline.length / 2)];
        const label = p.label ?? `${p.ref}号线`;
        cands.push({
          key: `l:${i}`,
          x: mid[0],
          y: mid[1],
          text: p.expect ? `${label} 预计${p.expect}年开通` : label,
          fontSize: 18,
          priority: 3,
          multiline: p.expect ? 2 : 1,
        });
      });
    }
    return pickLabelPlacements(cands, scale, view);
  }, [groups, plannedStations, planned, scale, view, highlight]);

  const sw = (px) => px / scale;
  const cam = `translate(${W / 2},${H / 2}) scale(${scale}) translate(${-cx},${-cy})`;
  return (
    <svg width={W} height={H} style={{position: 'absolute', inset: 0, backgroundColor: BG}}>
      <g transform={cam}>
        <BaseMap scale={scale} frame={frame} />
        <OutsideLabels scale={scale} />
        <PlannedLayer
          planned={planned}
          scale={scale}
          plannedProgress={plannedProgress}
          plannedStations={plannedStations}
          labelPls={labelPls}
          plannedGlow={plannedGlow}
        />
        {state.spans.map((s) => {
          // 整线加粗高亮（更名/事件强调）：0..1 强度，**不改线路颜色**，只加粗 + 外发光。
          // 两层叠加：先铺一条宽而透明的光晕，再压一条加粗的主线，线才有"点亮"的厚度感。
          const hi = highlightLine ? Math.max(0, Math.min(1, highlightLine(s.ref) ?? 0)) : 0;
          return (
            <g key={s.id}>
              {hi > 0 && (
                <SpanPath pts={s.pts} color={s.color} scale={scale} width={LINE_W + 1 + 22 * hi} casing={LINE_CASING} opacity={0.22 * hi} />
              )}
              <SpanPath pts={s.pts} color={s.color} scale={scale} width={LINE_W + 8 * hi} casing={LINE_CASING} />
            </g>
          );
        })}
        {state.outLinks.map((l, i) => (
          <line
            key={`ol${i}`}
            x1={l.a.x}
            y1={l.a.y}
            x2={l.b.x}
            y2={l.b.y}
            stroke="#B9C4DE"
            strokeWidth={sw(2.2)}
            strokeDasharray={`${sw(7)} ${sw(5)}`}
            strokeLinecap="round"
            opacity={0.85}
          />
        ))}
        <StationDots groups={groups} scale={scale} highlight={highlight} labelPls={labelPls} />
      </g>
    </svg>
  );
};
