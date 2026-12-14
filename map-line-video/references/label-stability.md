# 站名稳定性：让标签不跳（辽宁高铁 v5 实测）

用户原话：**"这期视频的站名总是跳动位置，尤其是镜头移动时，即将移到画面外的车站站名会乱跳一气，
这里改一下，不要让站名跳动，固定位置即可。"**

贪心标签打包器每帧独立求解，任何一处碰撞关系翻转都会让标签换方位。本文记录四层修法、
量化方法和实测数据。**四层全部是无状态纯函数**——这点比修法本身更重要，原因见文末。

---

## 0. 先量化，别凭感觉调

`scripts/qa-label-stability.mjs`：抽若干窗口，逐帧比较**同一站在相邻帧的标签屏幕偏移**，
>5px 记一次跳变。输出总量、每窗口次数、跳变最多的站。

```bash
node scripts/qa-label-stability.mjs 4      # step=4 帧，默认
```

口径要点：

- 偏移是**地图单位**（`placed.dx/dy`），必须乘 `view.scale` 换成屏幕像素再比，否则小 scale
  时会被放大成假跳变
- 只统计**两帧都有标签**且站点圆心在画内安全区（离边 80px）的站——出画/入画的消失不算跳变
- `groups` 的下标会随站点出现而变化，**必须按站名对齐**，不能按 key

辽宁高铁基线（11 窗口 / 460 帧 / 7575 个相邻帧对）：

| 版本 | 跳变次数 | 说明 |
|---|---|---|
| 修改前 | 73 | 最大 98px，用户一眼看出 |
| 仅夹回画内 | 68 | 边缘站不跳了，但面板附近仍跳 |
| + 渐隐 + 稳定排序 | 43 | 沈阳簇（沈阳北/沈阳/沈阳南/沈阳西）从 9 次降到 2 次 |
| + 布局尺度量化 | **33** | 剩余 26 次集中在 61 站同屏的广角镜 |

判据：**跟线镜头每窗口 ≤2 次**；广角高密度镜允许个别重排（那是标签密度的物理极限，
再优化只能减站或换机位）。

---

## 1. 贴边夹回画内（`clampInto`）

**错误做法**：候选盒只要有一个角越界就判失败，去试下一个方位。贴边站会在 16 个方位里
来回换位，一帧换一个位置——这就是"乱跳一气"。

```js
const clampInto = (box) => {
  let dx = 0, dy = 0;
  if (box.x0 < rect.x0) dx = rect.x0 - box.x0;
  else if (box.x1 > rect.x1) dx = rect.x1 - box.x1;
  if (box.y0 < rect.y0) dy = rect.y0 - box.y0;
  else if (box.y1 > rect.y1) dy = rect.y1 - box.y1;
  return {dx, dy};
};

for (const d of order) {
  const cand = boxFor(it, anchor, d, r, sPack, pad);
  const c = clampInto(cand.box);
  const box = {x0: cand.box.x0 + c.dx, y0: cand.box.y0 + c.dy,
               x1: cand.box.x1 + c.dx, y1: cand.box.y1 + c.dy};
  if (boxes.some((b) => overlaps(box, b))) continue;   // 越界不再判失败
  boxes.push({...box, tag: it.text});
  const pushed = Math.hypot(c.dx, c.dy) * sPack;
  result = {...cand, dx: cand.dx + c.dx, dy: cand.dy + c.dy, box,
            leader: !!it.leaderOk && (ring >= (it.leaderRing ?? 1) || pushed > 8), ...};
  break;
}
```

两个副作用都是好的：

- 贴边站标签沿画幅边缘**平滑滑出**，位置连续
- 顺带治好了"贴边就漏标"：辽宁从"1 帧漏登沙河"变成**全帧无漏标**

配套：锚点已经出画（`anchorVisible`，留 24px 余量）的站直接不画，否则会被夹到边缘、
拖一条长引线。

---

## 2. 贴面板/贴边渐隐（`fadeAt`）

夹回画内解决了画幅边界，但**数据面板、左上标题、右上注记是硬遮挡**（不透明叠层），
标签在它们附近仍会被迫换方位。解法不是"更聪明地找位"，而是**在进入这个区域之前先淡掉**：

```js
const FADE = sw(62);                 // 62px 屏幕半径
const fadeAt = (a) => {
  const edge = Math.min((a.x - rect.x0) / FADE, (rect.x1 - a.x) / FADE,
                        (a.y - rect.y0) / FADE, (rect.y1 - a.y) / FADE);
  let f = Math.max(0, Math.min(1, edge));
  for (const r of fixed) {           // 面板/标题/注记
    const dx = Math.max(r.x0 - a.x, 0, a.x - r.x1);
    const dy = Math.max(r.y0 - a.y, 0, a.y - r.y1);
    f = Math.min(f, Math.max(0, Math.min(1, Math.hypot(dx, dy) / FADE)));
  }
  return f;
};
```

- `fade <= 0.02` 直接不参与布局（省得它占位又看不见）
- `fade` 随 `placed` 一起返回，**站名层 / 城市名层 / 线名层三处都要乘上**，漏一处就会出现
  "站名淡出了、底图城市名还亮着"
- 半径取 62px 的理由：刚好覆盖一个标签盒从锚点往外伸出的最大距离，再小就来不及淡完

---

## 3. 排序键去 y 化

```js
// 错：y 随镜头连续变化，两个同优先级标签在 y 上交错时会互换先后 → 整片重排
[...items].sort((a, b) => b.priority - a.priority || a.y - b.y);

// 对：稳定键
[...items].sort((a, b) => b.priority - a.priority
  || (a.text < b.text ? -1 : a.text > b.text ? 1 : 0));
```

这一条单独就能砍掉约 1/3 的跳变。原理：贪心打包的结果对**顺序**极其敏感，顺序一变，
后面所有标签的落位全部重算。

顺带检查：`priority` 里如果混进了帧相关的东西（如 `highlight` 的时间窗），高亮开始/结束的
那一帧会引发一次全片重排。可以接受（有明确语义），但要知道它会跳。

---

## 4. 布局尺度量化（`sPack`）

纯缩放镜头（机位中心不动、只改 scale）里，标签盒尺寸 `px / scale` 会逐帧变大，边缘盒慢慢
压到邻居身上 → 逐帧零散重排。把**用于算盒子尺寸的 scale 量化到 8% 档**，盒子在一档内不变：

```js
const sPack = Math.exp(Math.round(Math.log(scale) / Math.log(1.08)) * Math.log(1.08));
const swp = (px) => px / sPack;      // 盒子/内边距用它
// rect / fadeAt / anchorVisible 仍用真实 scale（它们描述的是真实画幅）
```

代价：屏幕上的标签偏移最多偏 4%，看不出来；收益：8% 缩放只重排一次，而不是每帧微调。
辽宁镜 13 从 28 次/50 帧降到 26 次/50 帧（那镜本身是 61 站同屏的极限场景）。

---

## 5. 为什么必须是纯函数（不要用 useRef 做时间记忆）

最容易想到的方案是"记住上一帧的方位，能放下就别动"——**不要这么做**：

- Remotion `--concurrency=N` 会把帧区间切成 N 块，**每块一个浏览器页面**，`useRef` 在块边界
  重置，同一份代码渲两次结果不同
- `qa-labels.mjs` / `qa-label-stability.mjs` 都是纯函数复刻画面逻辑，一旦画面有状态，
  QA 与成片就对不上，"漏标"统计失去意义
- 局部重渲（只渲某一段）时，段首帧没有历史，会与上一段末帧不一致

**能用"不让它做决定"解决的，就不要用"记住上次的决定"解决。**
本文四层修法都是这个思路：夹回画内（不让边界参与决策）、渐隐（不让遮挡参与决策）、
稳定排序（不让坐标参与决策）、尺度量化（不让微小缩放参与决策）。

---

## 6. 已知边界

- **高密度广角**（>50 站同屏、簇内站点间距 <1px）：仍会有零星重排。这是"全部站点标注"
  与"绝对不动"的物理冲突，只能靠减站、换机位或接受
- **高亮切换**：`highlight` 窗口边界处高亮站优先级跃升，会挤走邻居，属预期行为
- **站点合并**（换乘站两线合一）：合并瞬间标签数量减少，邻位会重排一次，属预期行为

---

## 7. 站名不要离站点太远（河南高铁实测，用户点名）

用户原话：**"站名文字离站点太远。"** 症状是文字像被甩出去，站与名之间空出一大段，
缩到广角时更明显，看上去像名字不属于这个点。

根因不在"间距设成了 8 还是 10"，而在**偏移量的单位**：

- `R = {dx: 8}` 这类常量描述的是**屏幕像素**：字距站点 8px，观感稳定。
- 如果把它直接加在图面坐标上（`x = it.x + 8`），实际屏幕距离变成 `8 × scale`：
  scale=2 时是 16px（还行），scale=0.6 时是 4.8px（贴着点），
  反过来若补偿方向写反，广角时就飘到几十像素外——这才是"太远"的真正来源。
- 竖直方位同理：`T.dy = -16` 图面单位在 scale=0.6 时屏幕只抬 9.6px，字会压到站点圆上；
  写反则抬到 26px 开外。

统一换算，一处也不能漏：

```js
const sScale = sPack(scale);
const sw = (px) => px / sScale;            // 屏幕 px → 图面单位
const placements = (it.side ? forcedOrder(it.side) : orderPlacements(it.dir))
  .map((p) => ({
    dx: sw(p.dx),
    dy: p.dy === undefined ? 0 : sw(p.dy),
    anchor: p.anchor,
  }));
// 盒子尺寸、内边距、行高同样用 sw()；rect / fadeAt / anchorVisible 仍用真实 scale
```

配套两条：

1. **文字盒的垂直居中不要用 `y ± h/2`**：`y0 = y - h*0.78, y1 = y + h*0.22`
   才是中文视觉基线（字身上下不对称）。用 `h/2` 会让"上方位"的字顶到站名圆圈上、
   "下方位"的字离得更远，看起来像间距忽大忽小。
2. **引线只在必要时画**：`leader = leaderOk && (ring >= leaderRing || pushed > 8)`。
   每个站都拖一根 20px 引线，视觉上就是"名字被甩在远处"。
   被夹回画内超过 8px（`pushed > 8`）才补线，其余情况文字直接贴点。

城市名、线名、在建线名标签用同一套 `sw()`。混用单位时最典型的观感是
"站名贴着点、城市名飘在天上"，而两者用的其实是同一个 8/16。

验收：同一个站在 scale = 0.7 / 1.0 / 1.6 三档各抽一帧，量锚点到文字起始边的屏幕距离，
水平 8±2px、竖直 16±3px；引线长度中位数 < 10px，最长不超过 24px。
