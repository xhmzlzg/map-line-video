# 特殊位置确认图（单张 PNG 交付）

用户只对**某个地点、某个时间点**的画法有疑问时（换乘站出站/站内、平行线胶囊、机场线分叉、
停运拆除、在建端点、同日多线重叠），先交一张静态确认图，不要整片重渲，也不要用视频片段代替。
图确认后再改工程代码、再渲染。

## 一条命令

把 `scripts/confirm-map.mjs` 复制到工程 `scripts/`，按下面几节改文案与场景，然后：

```bash
node scripts/confirm-map.mjs --name=四站换乘_待确认
# 4 张卡片 · 2000×1500
# PNG: out/四站换乘_待确认.png（0.34 MB）
```

脚本自己写 SVG → 内联 HTML → 调本机 Chrome 无头截图。找不到 Chrome 时只出 SVG，
可用 `CHROME_PATH` 指定。不给 `--name` 时输出 `out/confirm_map.*`。

## 版式（顶部常量）

| 常量 | 值 | 说明 |
|---|---|---|
| `W × H` | 2000 × 1500 | 2×2 卡片 + 页眉 + 页脚 |
| `CARD_W × CARD_H` | 950 × 568 | 单卡；`CAP_H=64` 是卡片抬头高 |
| `MAP_H` | 504 | 地图区，图例画在这里 |
| 卡片位置 | x=40 / 1010，y=228 / 828 | 左下、右下与上排对齐 |
| `view` | `{x, y, w}` | 地图取景框左上角与宽度（地图坐标） |

`view` 的高度不用手填：`h = w * MAP_H / CARD_W`，缩放 `k = CARD_W / view.w`。

只交一个状态时，`PANELS` 只留 1 张卡，并把 `H` 改小（如 900）；页脚按 `H` 自动贴底，
卡片位置 `x/y` 也要跟着调。

## 文案

- `COPY.eyebrow`：左上角小标（城市 + 主题）
- `COPY.title / subtitle`：主标题与一句结论
- `COPY.timeline`：页眉时间轴，列出所有相关日期，用 `·` 分隔
- `COPY.footnotes`：页脚三条——第一条讲符号约定，第二条讲后续变化，第三条固定写
  “静态图为放大示意；影片中站点符号随镜头缩放保持固定屏幕尺寸”

## 卡片与场景

每张卡片一个对象（`PANELS`）：

```js
{
  id: 'A', x: 40, y: 228, view: viewWest, scene: mapWestOld,
  kicker: '2002.09.28 / 2003.01.28',   // 卡头日期
  title: '城铁开通：西直门、东直门 出站换乘',
  tag: '出站换乘', tagColor: '#9AA2B8', // 右上角状态标签
  legendRows: [{color: C13, text: '城铁（13号线）'}, ...],
  legendIcon: {kind: 'dash' | 'dot' | 'pill', text: '…', color: C1},
}
```

`scene(k)` 返回 SVG 字符串，只画争议范围内的 1–2 个站 + 相邻 1–2 个站。底图（水、路网）由
`baseLayers(k)` 统一画，不要在场景里重复。图元：

- `linePath(points, color, k, width=9)`
- `dot(x, y, color, k, r=7)`：普通站/换乘站圆心
- `dashLink(a, b, k)`：出站换乘虚线
- `pill(x, y, color, k, span=7)`：平行线站内换乘胶囊（外线色、内白芯）
- `stationLabel(x, y, name, k, size, fill, anchor, dyPx)`：站名

**所有尺寸按屏幕像素给，函数内部除以 `k`**。站名偏移 `dyPx` 尤其要注意：若直接当图面单位用，
缩放后标签会离站点上百像素（北京项目第一版就是漏了 `/k`）。

线位取法：

```js
sliceOf(ref, a, b)        // 两站之间折线，站序反了会自动反向
sliceBetween(poly, t0, t1) // 按弧长比例切
offsetAll(pts, dx, dy)     // 平行线整体平移（如八通线相对 1 号线 +7）
offsetStart(pts, dx, dy, taperLen) // 起点并线、末端逐渐分开
```

取既有线颜色用 `lineOf(ref).color`，不要手抄色值。

## 图例与裁剪

图例必须画在卡片地图区里：`panel()` 已经把图例放在 `translate(0, CAP_H)` 的 clip 内。
自己加元素时若画在 `y < CAP_H` 会被裁掉——北京项目第一版图例就是这样“消失”的。

## Chrome 截图

脚本用：

```
chrome --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=1
       --window-size=2000,1500 --virtual-time-budget=3000
       --screenshot=out/confirm_map.png "file:///.../confirm_map.html?v=<时间戳>"
```

- `?v=<时间戳>` 必须加：Chrome 会缓存 `file://` 的旧图，改完看不到变化
- `--virtual-time-budget` 给字体加载留时间；`--force-device-scale-factor=1` 保证 2000px
- 截图高度等于 `window-size` 高度，改 `H` 时两处一起改

## 视窗怎么调

先给一个偏大的范围看到上下文，再往争议位置收；北京四站换乘最终值：

| 位置 | view |
|---|---|
| 西直门 / 东直门 | `{x: 470, y: 330, w: 192}` |
| 四惠 / 四惠东 | `{x: 700, y: 452, w: 184}` |

判断标准：争议站居中、两侧相邻站至少各露一个、站名不压卡片边，图例不挡站名。

## 验收清单

- [ ] 每张卡的日期与影片时间轴一致，站名用影片同款写法
- [ ] 虚线=出站换乘、胶囊=平行线站内换乘、灰线=停运，图例与画面符号一一对应
- [ ] 站名、图例、页脚都没有被裁掉或压住
- [ ] 图上只写事实与符号约定，不写“我们将如何改”这类过程说明
- [ ] 四张卡放在同一张图里能一眼看出“改前 → 改后”
- [ ] 输出 2000px 宽 PNG，命名 `*_待确认.png`，交用户确认后才改代码

## 真实案例

北京地铁四站换乘（2026-10-30）：A/B 为城铁、八通线开通初期的出站换乘（两站各一点 + 虚线），
C/D 为 2007.10.07 起的站内换乘（西直门/东直门并点，四惠/四惠东跨线胶囊）。工程内实现见
北京项目 `scripts/transfer-map.mjs`，本 skill 的 `scripts/confirm-map.mjs` 即由它泛化而来。
