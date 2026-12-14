# 尾段日期口径 + 编号列横排 / 在建逐条浮现（天津期提炼）

适用：片尾含「运营线网全览 → 在建线逐条跟线演示 → 终态全览/片尾卡」的城市轨道交通片。
本节为**增量约定**，覆盖 `references/line-roster.md` 的"数字竖排"默认与"在建徽标同帧齐现"示例；
其余既有字段/布局/平滑规则不变。

## 1. 左上角日期：三类镜三种精度

| 镜类型 | 显示内容 | 精度 | 示例 |
|---|---|---|---|
| 历史事件镜 | 事件真实日期 | 到日 | `1976.01.23` |
| 运营线网全览（在建演示前的"当前态"） | 制作/口径当前月 | **到月** | `2026年11月` |
| 在建线逐条演示镜 | **该线预计开通年**（`PLANNED_DATA.expect`） | **到年** | `2026年` / `2027年` |
| 终态全览 / 片尾卡 | **在建线预计开通的最晚年份** `max(expect)` | **到年** | `2027年` |

要点：
- 在建镜左上角不是"当前时间"，而是**本镜这条线的预计开通年**；逐镜随线路切换（同年可重复）。
  取值直接来自 `PLANNED_DATA` 的 `expect`，不要另写一套年份，保证与左下 `PlannedLegend` 一致。
- 片尾全览取 `max(expect)`（最后一条开通的在建线年份），语义="线网完全体预计何时成形"。
- 全览/片尾用中文 `YYYY年M月` / `YYYY年`；历史镜保持等宽点分 `YYYY.MM.DD`。混排时中文由
  `FONT.mono` 回退到 `Noto Sans SC`，84px 下 `2026年11月` 约 470px 宽，仍在 `UI_TITLE`(x<700) 内。

`shots/scenes.js` 配置示例：
```js
// 运营全览镜
{ id: 37, date: '2026年11月', title: '天津轨道交通运营线网', ... },
// 在建逐镜：date 取本线 expect（到年）
...PLANNED_TOUR.map(t => ({
  id: t.shot + 1,
  date: `${PLANNED_DATA.find(p => p.ref === t.ref).expect}年`,
  title: t.title, planned: true, ...
})),
// 片尾全览：在建最晚预计年
{ id: 45, date: `${Math.max(...PLANNED_DATA.map(p => +p.expect))}年`, endcard: true, ... },
```

## 2. 片尾日期保持到末帧（不随片尾淡出）

`SceneShot` 的通用 `textFade` 会在镜末 `D-24→D-8` 淡出日期/标题；片尾卡若沿用，末帧左上角就空了。
片尾镜（`config.endcard`）的**日期**只淡入、不淡出：
```js
const dateOpacity = config.endcard
  ? interpolate(f, [6, 26], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'})
  : textFade(6, 26);
// 日期 div: opacity: dateOpacity
```
标题/角标仍走 `textFade`；片尾中心总结卡照旧 hold 到末帧。

## 3. 编号列：多字符编号一律横排

`LineRoster.jsx` 的 `Badge` 旧默认 `writingMode:'vertical-rl'` 会把 `10/11/Z4/B1/Z2` 上下堆叠。
改为：**编号牌（`kind==='num'`）恒横排**；仅"纯中文短名"（`津滨/津静` 等 `kind==='text'` 且 ≤2 字）保留竖排：
```js
const long = kind !== 'num' && isLong(label);
const vertical = kind !== 'num' && !long;   // 只有短中文名牌竖排
// style:
writingMode: vertical ? 'vertical-rl' : 'horizontal-tb',
textOrientation: vertical ? 'upright' : 'mixed',
```
单字符编号横竖无差别；多字符编号横排后仍在 `CIRCLE=28` 内（fontSize 12，`Z4`≈15px < 内宽 24px），不溢出。

## 4. 编号列：在建空心球**逐条**浮现，不要齐现

旧示例把多条在建线 `open` 设成同一帧（一齐出现）。改为：**每演示一条在建线，才新增该线的空心球**——
`open` = 该线自己的跟线演示镜起笔帧（镜起点 + 约 1.5s），与镜头/绘制头同步：
```js
// ROSTER：每条在建线 open 绑定"它自己的演示镜"，而非共享帧
{key:'8',  kind:'num', label:'8',  color:..., open:f(38,1.5), order:9,  planned:true},
{key:'l11e',kind:'num',label:'11',color:..., open:f(39,1.5), order:12, planned:true},
{key:'b1', kind:'num', label:'B1', color:..., open:f(40,1.5), order:15, planned:true},
// …z2/z4/l7n/l4c 依次 f(41..44,1.5)
```
- 观众视线"跟一条线 → 右侧多一个空心球"，建立一一对应；齐现会提前剧透全部在建线且右侧瞬间挤满。
- 复用既有 `layoutAt` 的 0.55s 高度因子：新球长出、下方条目平滑下移，无需新机制。
- 球出现之后，被跟拍的线还会**放大**（`focus` 窗口，见 `references/line-roster.md` §4）；
  两者叠加：先长出、再放大，窗口结束缩回。同日多线的 focus 终点必须一致。
- 线路并入（旧线 `close`）仍与新线 `open` 同帧（既有规则不变）。
- `PlannedLegend`（左下）可仍一次列全在建线作"目录"；**右侧编号列**才逐条浮现，两者职责不同。

## 5. 验收

1. 静帧四张：运营全览（`YYYY年M月`）、某 2026 在建镜（`2026年`）、某 2027 在建镜（`2027年`）、
   末帧（`max(expect)年` 且清晰不淡出）。日期不压标题、不超 `UI_TITLE`。
2. 编号列：抽每条在建线演示镜 `open+20` 帧，空心球数量应 = 已演示条数（逐条 +1），不得开头齐现；
   `10/11/Z4/B1/Z2` 横排、无上下堆叠、无裁切。
3. 这些改动只落在尾段 → 用 SKILL 步骤 7.5「局部重渲拼接」：切点取 ≤ 第一处改动帧的最近关键帧/块边界，
   前缀 `-c copy` 复用，只渲后缀；验收总帧数 + 接缝 PTS 连续 + 切点前后抽帧无跳变。