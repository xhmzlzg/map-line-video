# 枢纽换线、事件排期与批量时间平移（京津冀高铁项目 2026-11 实测）

配套 `SKILL.md` 第 3 步（时间轴）、第 5 步（运镜）、第 7 步（渲染）。
本文只收"一个事件该画在哪、什么时候画、时间轴整体挪动时改哪些文件"这类问题，
以及枢纽内径路怎么查。逐条都是真实返工过的坑。

---

## 1. 枢纽内的客车径路不要凭线名猜，用 OSM 节点共用关系找接轨点

**症状**：按"石家庄西环线""石太引入线"这类线名画 2009–2012 年的客车径路，画出来是从石家庄北
向南绕大圈的**货绕线**，用户一眼判定"还是没画对"，连续返工两轮。

**正确查法**：两条铁路是否真的连通，看的是**有没有共用节点**，不是名字。

```overpass
// Overpass: out body geom 才能拿到 way 的 nodes 列表
[out:json][timeout:90];
( way["railway"="rail"]["zone"!="industrial"](around:12000,38.05,114.35); );
out body geom;
```

拿到若干 way 后按 node id 建图，找**跨线名的共用节点**：

```js
const owner = new Map();                 // nodeId -> [wayName, ...]
for (const w of res.elements) for (const n of w.nodes ?? [])
  (owner.get(n) ?? owner.set(n, []).get(n)).push(w.tags.name);
for (const [n, names] of owner)
  if (new Set(names).size > 1) console.log(n, [...new Set(names)].join(' | '));
```

本项目结论：`石太客专线` 与既有 `石太线` **只有一个共用节点**（获鹿以西），那才是唯一接轨点；
据此把高铁正线画到该点为止，2009–2012 的客车走法是"石家庄北 → 直接向西借道既有线 → 接轨点"。
借道段几何用 node 图跑 Dijkstra、再 Douglas-Peucker（eps ≈ 1.2 世界单位）抽稀。

**Overpass 端点**：`https://overpass.openstreetmap.fr/api/interpreter`（POST，带
`Accept`/`User-Agent`）；`overpass-api.de` 在本机返回 406。

---

## 2. 借道既有线的里程口径：单独一条 span，改造完成时才计入

- 借道段：`link:'gray'`、`km: 0`、`speed: []`、`noAnchor: true`，只画线不计里程。
- 高铁正线止于接轨点，`km` 只算高铁 own 的那一段。
- 既有线车站改造完、高铁引入新站时，**新增一条引入线段**（如 `ST_NEW`，28.6 km），
  `born` 定在改造完成事件帧，面板随之增长。
- 换线那一刻旧线淡出 + 旧站名消失：`hist:[{from, color:'gray'}, {from: 换线帧, color:'off'}]`；
  站名可见性必须同时受 `spanStyleAt` 约束，否则淡出的线还会挂着站名。

用户口径优先：本项目"石太河北段按高铁正线重算（38.6 + 引入线 28.6）"是用户选定后改的，
改完全片终值与官方公布值偏差从 0.44% 收敛到 0.19%。

---

## 3. 换线/接入这类"图上看得见的变化"要给它一个独立短镜

统计面板数字自己会变，但"灰线淡出 + 新线接入 + 老站消失"这种叙事点藏在长镜里没人看得见。
做法：插一个 5–6 s 的静态机位短镜（id 用 `6a`/`7a` 这种后缀，不动既有编号），
把枢纽两端与两三个站名同框，事件排在落定之后。

```js
const V_SJZ = viewAt(114.354, 38.038, 0.85);   // 石家庄枢纽：接轨点—借道线—两站同框
const s6a = () => V_SJZ;
{id: '6a', date: '2012.12.21', title: '石家庄站改造完成',
 note: '石太客专接入石家庄站', viewFn: s6a,
 highlight: (st, f) => f > 160 && st.name === '石家庄'}
```

短镜的字幕只写事实，日期由镜头的大字负责，别在字幕里重复日期——否则密度会顶到 5 字/秒以上。

---

## 4. 镜界飞入固定吃满 160 帧，看得见的事件不能排在镜首

`continuous-camera.js` 按屏幕位移自适应给 30–160 帧过渡，**位移大的镜界必然吃满 160 帧**。
把事件排在镜首之后的前 160 帧里，等于排在飞行途中，观众只看到画面边缘一条线在动。

```js
const SJZ_REOPEN = 4720;   // 镜 6a 起 4560，+160 落定，换线才动
```

自查：`node scripts/verify.mjs` 里断言 `事件帧 >= 镜start + 160`，并打印落定帧。
实测落定帧用 `continuousViewAt(f)` 与目标机位逐帧比对，比按公式估算更可靠。

---

## 5. 两段首尾相接时不能同时起笔

灰色借道段（石家庄北 → 接轨点）与青色正线（接轨点 → 省界）如果同帧起笔：借道段的笔头还没顶到
接轨点，正线的笔头已经往西走，中间会出现约 3 s 的**两色断口**（用户在抽帧里发现的）。

```js
{id:'ST_OLD', born: EV.ST.born,        draw: 180}   // 先画借道段
{id:'ST',     born: EV.ST.born + 180,  draw: EV.ST.draw - 180}  // 顶到接轨点后正线才起笔
```

同时把 `SPEED_OVERRIDES` 里这条线的窗口延到新段起笔，避免面板在镜初回退成上一条线。

---

## 6. 白色联络线/无速度段不驱动运营速度面板

`speedAt(frame)` 会 `if (!span.speed?.length) continue` —— 白色联络线（`km: 18.9`、`speed: []`）
根本不参与选择，面板于是回退到"最近一条有速度的线"，出现**线名张冠李戴**：
直径线镜显示成"津秦高铁 300"、京沪镜显示成"津保铁路 200"。

规则：

1. 给这类线做独立镜时，`SPEED_OVERRIDES` 的窗口要**铺满整镜**（不是只铺起笔前）：
   ```js
   {from: 7620, to: 7980, value: 100, name: '北京地下直径线', color: '#F5F1E8'}
   ```
2. 恢复/延长某镜的正线起笔后，镜首到 `born` 之间会留空窗（本项目 4920–5100 共 3 s），
   面板会回退成上一条线 —— 再补一条覆盖窗口。
3. 每次动过速度相关配置，逐镜采样审计一遍（脚本片段）：
   ```js
   for (const s of SHOTS) {
     const seq = [];
     for (let f = s.start; f < s.end; f += 20) {
       const x = speedAt(f), k = x.value + '/' + x.name;
       if (!seq.length || seq.at(-1) !== k) seq.push(k);
     }
     console.log(s.id, seq.join(' → '));   // 每镜的线名都应与该镜主题一致
   }
   ```

---

## 7. "全线加粗"要先缩到境内全线都在画面内，再加粗

提速示意镜常见病：拉远目标倍率不够小，线路被切掉一截，而且加粗与拉远同时进行。

反算倍率（世界单位 → 屏幕像素就是 ×scale）：

```js
const p = SPAN_PATHS.JG;                       // 该线在本行政区内的整段几何
const w = maxx - minx, h = maxy - miny;        // 世界单位包围盒
const scale = Math.min(1700 / w, 860 / h);     // 1700×860 = 安全取景框
const view = viewAt(centerLon, centerLat, scale);
```

安全框要从画面里**扣除 UI**：左侧统计面板约占 x 56–486，底部字幕带约 y > 930，
右侧线路列约 x > 1780。线路接近竖直时，横坐标居中即可（本项目京沪 x 867–1053、
京广 x 812–1108，都落在中间净空带里）。

加粗事件起点 = 机位落定帧：

```js
{spans:['JH'], from: 10020, to: 10200, peak: 15, rampIn: 40, rampOut: 20}  // 10016 落定
{spans:['JG'], from: 20580, to: 20760, peak: 15, rampIn: 40, rampOut: 0}   // 20580 落定
```

验收写进 `verify.mjs`：逐点算落定帧的屏幕包围盒，断言"全线在画内 + 避开面板与字幕带"，
再加一条"加粗不早于落定"。

---

## 8. 插入/删除镜头 = 一次批量时间平移，清单必须跑全

新增一个短镜（+360 帧）会把该点之后所有绝对帧整体后移。**漏一处就是一个隐形 bug**，
而且大多数漏法画面照样能动，只有 QA 数字会告诉你。必须同步的文件：

| 文件 | 要挪的东西 |
|---|---|
| `data/frames.js` | `DURATION`、`SHOTS` 边界、`EV.*.born`、`SPEED_OVERRIDES`、`LINE_RENAMES` |
| `data/timeline.js` | `SEGMENTS` 起止、`ROSTER.open/renameAt` |
| `metro/world.js` | `hist[].from`、`tagChange.from`、`speed[].from`、`WIDTH_EVENTS`、`STATION_OPEN`、`STATION_RENAMES` |
| `shots/scenes.js` | `pullOut(f, 绝对帧, …)`、`hand` 的绝对帧 |
| `*.jsx` 组件 | 裸整数阈值（面板隐藏帧、卡片窗口） |
| `scripts/verify.mjs` | 断言里的绝对帧 |
| **`scripts/qa-label-stability.mjs`** | **硬编码的 `WINDOWS`** |
| `scripts/render-*.sh` | 分块区间与期望帧数 |

两个必踩的坑：

1. **漏了 QA 脚本的 `WINDOWS`**：窗口还停在旧帧号，跳变数从 35 涨到 177，看起来像改了避让算法
   导致的回归，其实是采样窗口错位。
2. **边界值正好等于阈值**：按 `>= 7620` 平移时，`{id:7, end:7620}` 也被加成了 7980，
   该镜凭空长了 6 s。规则：先按 `start`/`end` 成对核一遍每镜时长，再决定阈值取 `>=` 还是 `>`。

工程一般不是 git 仓库，动手前把上面这些文件整目录拷一份到 `out/pre-shift-backup/`。
跑完顺序：`verify` → `qa-cues` → `qa-label-stability` → `gen-srt` → `bundle`。

---

## 9. 15fps 预览与局部重渲

- 预览不改工程帧率：60fps 时间轴 + `--every-nth-frame=4` → 输出 15fps，
  输出帧数 = `DURATION / 4`（34,380 → 8,595）。
- 分块渲染（每块 ≤3000 源帧）+ **逐块 `ffprobe -count_frames` 核帧数** + `-c copy` 无损拼接；
  ffprobe 输出要 `tr -d ',\r\n'`（Windows CRLF），否则验收误判会把渲好的块删掉重渲。
- `--frames=` 支持 `A-B` 连字符区间，**不支持逗号列表**。
- **时间轴变过就必须先把旧分段挪走**：脚本靠"帧数对不对"判断是否跳过，而多数分块帧数不变，
  结果是静默复用过期画面（本项目 `chunk_01..11` 全是 750 帧，全都会被误跳过）。
- 只改了某几镜时，按"改动落在哪几个块"删对应块重渲，其余块自动复用：
  两处改动落在 2 个块 → 全片 12 块只重渲 2 块，约 5 分钟而不是 30 分钟。
- 交付前从**交付文件本身**抽帧（`ffmpeg -ss`），不要只信工程内 `remotion still`。

---

## 10. 口径与字幕

- 字幕只写史实：不写制作说明、不写统计口径解释、不写分段限速明细（分段速度由面板表达）。
- 用户给的事实/日期/口径优先于任何资料（本项目实例：直径线通车日与运营时速由用户更正）。
- 一个事件该不该有独立镜、里程算不算、站算不算，先问用户选哪种口径，再动手改数据。
