// 工程校验模板：node scripts/verify.mjs（先跑绿，再开渲）
// 通用段：终态统计 / 站点事件窗口 / 拆除收缩单调 / 在建统计递增 / 全片相机连续性。
// 换项目只改顶部 CONFIG；3A→3B 这类“两段接力收缩”的 project-specific 断言按注释补。
import {worldState, statsAt, spanStateAt, spanPointAt, SPANS} from '../src/metro/world.js';
import * as SCENES from '../src/shots/scenes.js';
import {SHOTS, DURATION} from '../src/data/timeline.js';

const {continuousViewAt, CAM_TRANS} = SCENES;

// ===================== CONFIG =====================
// 终态口径（null = 不校验）：世界态（已建成/运营），不含在建演示加成
const EXPECT = {km: null, stations: null};

// 站点事件探针：投用/复开/停运/废除的抽样帧
const PROBES = [
  // {label: '站内换乘站投用', ref: '1', name: '长春站', frames: [6259, 6266, 6272, 6300]},
];

// 拆除收缩探针：span id + 起止帧（retract 来自 events.js 的 hist）
const RETRACT_WINDOWS = [
  // {span: '3A', from: 9210, dur: 164},
];

// 在建演示统计：起始帧（之前必须为 0），逐帧要求单调不减
const PLANNED_START = null; // 例：16500

// ==================================================
const END = DURATION - 1;
const FAIL = [];
const ok = (cond, msg) => {
  console.log(`${cond ? '✓' : '← 异常'} ${msg}`);
  if (!cond) FAIL.push(msg);
};
const shotOf = (g) => {
  let i = 0;
  for (let k = 0; k < SHOTS.length; k++) if (g >= SHOTS[k].start) i = k;
  return i + 1;
};

console.log('--- 终态统计 ---');
const st = statsAt(END);
console.log(`${END}: km=${st.km.toFixed(1)} stations=${st.stations}`);
if (EXPECT.km != null) ok(Math.abs(st.km - EXPECT.km) < 0.05, `终态里程 ${st.km.toFixed(1)} ≈ ${EXPECT.km}`);
if (EXPECT.stations != null) ok(st.stations === EXPECT.stations, `终态车站 ${st.stations} = ${EXPECT.stations}`);

console.log('--- 站点事件窗口 ---');
const show = (fr, ref, name) => {
  const list = worldState(fr).stations.filter((s) => s.ref === ref && s.name === name);
  console.log(
    fr,
    `${ref}/${name}:`,
    list.length
      ? list
          .map((s) => `op=${(s.opacity ?? 1).toFixed(2)} dying=${!!s.dying} fadeIn=${(s.fadeIn ?? 1).toFixed(2)} ${s.mode}`)
          .join(' | ')
      : '(absent)'
  );
  return list;
};
for (const p of PROBES) {
  console.log(`[${p.label}]`);
  for (const fr of p.frames) show(fr, p.ref, p.name);
}

console.log('--- 拆除收缩（单调 + 收尾无残留）---');
for (const w of RETRACT_WINDOWS) {
  const sp = SPANS.find((s) => s.id === w.span);
  const path = spanPointAt(w.span);
  if (!sp || !path) {
    ok(false, `找不到 span/path: ${w.span}`);
    continue;
  }
  let len = 0;
  for (let i = 1; i < path.length; i++) len += Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
  let prev = Infinity;
  let bad = 0;
  for (let fr = w.from - 1; fr <= w.from + w.dur; fr++) {
    const s = spanStateAt(sp, fr);
    const total = s ? s.p * len : 0;
    if (total > prev + 1e-6) bad++;
    prev = total;
  }
  const tail = spanStateAt(sp, w.from + w.dur);
  ok(bad === 0, `${w.span} 收缩前沿单调（从 ${w.from} 起 ${w.dur} 帧）`);
  ok(!tail, `${w.span} 收尾已消失`);
  // 两段接力（如 3B→3A 共用一条拆除前沿）：对两段 p*L 之和再做一次单调断言。
}

console.log('--- 在建统计 ---');
if (typeof SCENES.plannedStatsAt === 'function') {
  const endBonus = SCENES.plannedStatsAt(END);
  console.log(`在建加成 @${END}: +${endBonus.km.toFixed(1)}km +${endBonus.stations}站`);
  if (PLANNED_START != null) {
    const before = SCENES.plannedStatsAt(PLANNED_START - 1);
    ok(before.km === 0 && before.stations === 0, `在建段开始前（${PLANNED_START - 1}）加成为 0`);
    let prev = {km: -1, stations: -1};
    let bad = 0;
    for (let f = PLANNED_START; f < DURATION; f++) {
      const b = SCENES.plannedStatsAt(f);
      if (b.km < prev.km - 1e-9 || b.stations < prev.stations) bad++;
      prev = b;
    }
    ok(bad === 0, '在建里程/车站数随绘制进度单调递增');
    ok(endBonus.km > 0 && endBonus.stations > 0, '在建终态有非零加成');
  }
} else {
  console.log('（无 plannedStatsAt，跳过）');
}

console.log('--- 相机连续性 ---');
ok(SHOTS[SHOTS.length - 1].end === DURATION, `DURATION=${DURATION} 等于末镜 end`);
let prev = continuousViewAt(0);
let maxSpeed = 0;
let argmax = 0;
const spByFrame = new Array(DURATION).fill(0);
let nan = 0;
for (let g = 1; g < DURATION; g++) {
  const v = continuousViewAt(g);
  if (![v.cx, v.cy, v.scale].every((x) => isFinite(x))) {
    nan++;
    continue;
  }
  const scaleAvg = (v.scale + prev.scale) / 2;
  const sp = Math.hypot(v.cx - prev.cx, v.cy - prev.cy) * scaleAvg + Math.abs(v.scale - prev.scale) * 960;
  spByFrame[g] = sp;
  if (sp > maxSpeed) {
    maxSpeed = sp;
    argmax = g;
  }
  prev = v;
}
ok(nan === 0, '相机无 NaN');
console.log(`最大速度 ${maxSpeed.toFixed(2)} px/帧 @f=${argmax}（镜${shotOf(argmax)}）`);
const isJump = (g) => {
  if (spByFrame[g] < 25) return false;
  let sum = 0;
  for (let k = -5; k <= 5; k++) if (k !== 0) sum += spByFrame[g + k];
  return spByFrame[g] > (sum / 10) * 4;
};
const jumps = [];
for (let g = 6; g < DURATION - 6; g++) if (isJump(g)) jumps.push(g);
ok(jumps.length === 0, jumps.length ? `疑似跳切帧: ${jumps.join(' ')}` : '无跳切帧');

let seamBad = 0;
for (let i = 1; i < SHOTS.length; i++) {
  const b = SHOTS[i].start;
  const v1 = continuousViewAt(b - 1);
  const v2 = continuousViewAt(b);
  const d = Math.hypot(v2.cx - v1.cx, v2.cy - v1.cy) * ((v1.scale + v2.scale) / 2) + Math.abs(v2.scale - v1.scale) * 960;
  if (d > 0.5) {
    seamBad++;
    console.log(`镜边界 ${i}->${i + 1}（f=${b}）跳变 ${d.toFixed(2)}px`);
  }
}
ok(seamBad === 0, `${SHOTS.length} 镜边界无缝（<0.5px）`);
console.log('各镜进场过渡帧数:', CAM_TRANS.join(','));

console.log(FAIL.length ? `\n=== ${FAIL.length} 项异常 ===` : '\n=== 全部通过 ===');
process.exitCode = FAIL.length ? 1 : 0;
