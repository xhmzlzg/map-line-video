// 站名稳定性 QA：逐帧比较标签相对站点的屏幕偏移，统计"跳变"。
//
// 前置：工程里要有一个 `scripts/qa-labels.mjs`，它导出 `layoutAt(g)`，返回
//   {view, state, groups, items, placed, scr}
// 且**主流程要用 `if (isMain) {...}` 包住**，否则被 import 时会直接把报告跑一遍。
// 参考实现：
//   const isMain = process.argv[1] && /qa-labels\.mjs$/.test(process.argv[1]);
//
// 判定：同一站在相邻两帧都有标签，且站点圆心在画内安全区（离边 MARGIN）时，
// 若标签相对偏移变化 > JUMP_PX（屏幕像素），记为一次跳变。理想值 0。
//
// 用法：node scripts/qa-label-stability.mjs [step]
import {layoutAt} from './qa-labels.mjs';

const JUMP_PX = 5;
const MARGIN = 80;
const step = Number(process.argv[2]) || 4;

// 抽样窗口：每个镜头挑一段镜头在动的区间（跟线 / 广角缩放各来几段）
const WINDOWS = [
  [1100, 1260],
  [3300, 3460],
  [6100, 6260],
  [7500, 7660],
  [9500, 9660],
  [10700, 10860],
  [11700, 11860],
  [13200, 13400],
  [15300, 15460],
  [16400, 16560],
  [17900, 18100],
];

// key: st{i} -> 站名（groups 顺序会随站点出现而变化，不能拿 key 直接比）
// dx/dy 是地图单位，乘 scale 换成屏幕像素后再比较
const byName = ({placed, groups, scr, view}) => {
  const m = new Map();
  groups.forEach((arr, i) => {
    const p = placed.get(`st${i}`);
    if (!p) return;
    const s = scr(arr[0].x, arr[0].y);
    m.set(arr[0].name, {dx: p.dx * view.scale, dy: p.dy * view.scale, sx: s.sx, sy: s.sy});
  });
  return m;
};

const inside = (p) =>
  p.sx > MARGIN && p.sx < 1920 - MARGIN && p.sy > MARGIN && p.sy < 1080 - MARGIN;

let frames = 0;
let compared = 0;
let jumps = 0;
const worst = new Map();
const perWindow = [];

for (const [a, b] of WINDOWS) {
  let wFrames = 0;
  let wJumps = 0;
  let prev = byName(layoutAt(a));
  for (let g = a + step; g <= b; g += step) {
    const cur = byName(layoutAt(g));
    wFrames++;
    for (const [name, p] of cur) {
      const q = prev.get(name);
      if (!q) continue;
      if (!inside(p) || !inside(q)) continue;
      compared++;
      const d = Math.hypot(p.dx - q.dx, p.dy - q.dy);
      if (d > JUMP_PX) {
        jumps++;
        wJumps++;
        const rec = worst.get(name) ?? {n: 0, max: 0, at: 0};
        rec.n++;
        if (d > rec.max) {
          rec.max = d;
          rec.at = g;
        }
        worst.set(name, rec);
      }
    }
    prev = cur;
    frames++;
  }
  perWindow.push([a, b, wFrames, wJumps]);
}

console.log(`采样 ${frames} 帧，比较 ${compared} 个“站-相邻帧”对，跳变 ${jumps} 次（阈值 ${JUMP_PX}px）`);
console.log('每窗口跳变数：');
for (const [a, b, f, j] of perWindow) console.log(`  ${a}-${b}: ${j}/${f} 帧`);
if (worst.size) {
  const top = [...worst.entries()].sort((x, y) => y[1].n - x[1].n).slice(0, 12);
  console.log('跳变最多的站：');
  for (const [name, r] of top) console.log(`  ${name.padEnd(6)} ${r.n} 次，最大 ${r.max.toFixed(0)}px @${r.at}`);
} else {
  console.log('无跳变');
}
