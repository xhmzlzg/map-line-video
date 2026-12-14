# 省界 / 市界与省域底图（可复用）

省级、跨省铁路/公路片需要三层底图信息：

1. **省域剪影**：省界做填充 + 描边，省外留深色底
2. **地级市界**：比省界细，只做线，不填充
3. **省外地名**：内蒙古 / 黑龙江 / 辽宁这类邻省名，避免省外一片黑

再复杂一点：时间轴中间发生行政区划调整（如 2020-06 公主岭由四平划归长春），
需要**两套市界**在事件帧交叉淡化。

本 skill 提供：

- `scripts/fetch-boundaries.mjs`：下载 DataV 行政区 GeoJSON
- `scripts/admin-boundaries.mjs`：投影、抽稀、裁切、历史市界生成
- `assets/MapCanvas.jsx`：已内置 `border / cityPre / cityPost / citySwap` 渲染

## 1. 数据源

DataV.GeoAtlas（阿里云）行政区边界，免费、无需 key：

```
https://geo.datav.aliyun.com/areas_v3/bound/220000.json       # 吉林省轮廓
https://geo.datav.aliyun.com/areas_v3/bound/220000_full.json  # 吉林省 + 各地级市
https://geo.datav.aliyun.com/areas_v3/bound/220184.json       # 公主岭市（县级）轮廓
```

- `adcode` 用国家标准 6 位码；省 `220000`、地级市 `220100`、县级 `220184`
- `_full` 表示“自身 + 下一级”，县级通常没有 `_full`（404 正常）
- 坐标系是 GCJ-02/WGS-84 混合的行政边界，做省域级底图足够；不要拿它做米级测距
- DataV 是**当前**区划。历史区划不能直接下载，要用县级轮廓 + `swaps` 生成
- `buildAdminLayers` 的省界只取最大环（吉林单环足够）；海岛省要把所有环都画出来时，
  把 `border` 扩成多环并让 `BaseMap` 逐环 `polyD`

抓取：

```bash
node scripts/fetch-boundaries.mjs 220000 220184
node scripts/fetch-boundaries.mjs 220000 220184 --force   # 忽略缓存重抓
```

产物在 `data-raw/datav-*.json`，和 OSM 数据一样保留，便于追溯。

## 2. 投影与抽稀

`admin-boundaries.mjs` 不绑定投影，调用方传入：

```js
const LON0 = 121.0;
const LAT0 = 46.6;
const S = 2000;
const COSLAT = Math.cos((43.9 * Math.PI) / 180);
const PX = (lon, lat) => [(lon - LON0) * COSLAT * S, (LAT0 - lat) * S];
const PX2KM = 111.13 / S;
const rd1 = (v) => Math.round(v * 10) / 10;
const rdPoly = (poly) => poly.map(([x, y]) => [rd1(x), rd1(y)]);

// Douglas-Peucker，单位是地图 px
const dp = (pts, tol) => { /* 略，见项目 build-network.mjs */ };
```

抽稀容差（地图 px）：

- 省界 `0.9`：220000 约 2779 点，缩到全屏仍然平滑
- 市界 `0.7`：比省界略细，但不要细到 0.3，否则万级点拖慢渲染
- 底图河流 `1.4` / 公路 `1.8` / 既有铁路 `1.3`
- 湖泊按面积过滤（`ringArea < 8` 的小水面不画）

**闭合环陷阱**：GeoJSON 环首尾同点。直接丢进普通 Douglas-Peucker，首尾重合会让整条环
被判成直线，省界只剩 2 个点。`admin-boundaries.mjs` 的 `simplifyRing` 会先去掉重复终点、
抽稀后再补回；自己写 dp 时也要处理 `first === last`。

## 3. 构建省界 + 两套市界

```js
import {readFileSync} from 'node:fs';
import {buildAdminLayers} from './admin-boundaries.mjs';

const datav = (name) =>
  JSON.parse(readFileSync(join(RAW, `${name}.json`), 'utf8'));

const admin = buildAdminLayers({
  province: datav('datav-220000').features[0],
  prefectures: datav('datav-220000_full').features,
  // 只有发生区划调整时才需要县级
  counties: [datav('datav-220184').features[0]],
  swaps: [
    {
      county: 220184,   // 公主岭
      from: 220300,     // 旧属：四平
      to: 220100,       // 新属：长春
      frame: 8140,      // 60fps 全局帧
      fade: 45,         // 45 帧交叉淡化
    },
  ],
  project: PX,
  simplify: dp,
  borderTol: 0.9,
  cityTol: 0.7,
  eps: 5,               // 判定“贴近某市轮廓”的容差（地图 px，约 280m）
  log,
});

// mapdata.js
base: {
  border: rdPoly(admin.border),
  cityPre: admin.cityPre.map(rdPoly),
  cityPost: admin.cityPost.map(rdPoly),
  citySwap: admin.citySwap,   // {frame, fade}；无调整时为 null
  // ...
}
```

### 历史市界是怎么生成的

以公主岭（220184）由四平（220300）划归长春（220100）为例：

1. 取公主岭最大环 `G`（当前区划，已属于长春）
2. 找 `G` 上贴近**四平**当前轮廓的弧段 = 调整后长春/四平的分界线（公主岭西缘）
3. 把四平、长春当前轮廓中贴近 `G` 的部分切掉（`cutRing`）
4. 把 `G` 上“不贴近四平”的弧段补回去 = 调整前长春/四平的分界线（公主岭东缘）
5. 当前市界 `cityPost` 保持 DataV 原样；历史市界 `cityPre` 用第 3-4 步结果

假设：该县只与 `from` / `to` 两个市相邻。若还夹着第三个市，补回的弧段会包含第三市边界，
视觉上只是重复描一遍，不会画错位置；但要严格的话，应按第三市轮廓再切一次。

`citySwap.frame` 取所有 swaps 的最小 frame，`fade` 取最大值。渲染时：

- `frame < frame`：只画 `cityPre`
- `frame` 到 `frame+fade`：两套市界交叉淡化
- 之后：只画 `cityPost`

**不要加字幕、不要加镜头停留**。行政区划调整是底图细节，观众只需要“边界悄悄变了”。

## 4. 省域底图裁剪

底图只画省域内，省外留空。裁剪函数在 `admin-boundaries.mjs`：

```js
import {buildProvinceClipper, clipWaysToArea} from './admin-boundaries.mjs';

// 省内保留；省外演示终点（如乌兰浩特）单独给 40km 缓冲
const WLHT = PX(122.057, 46.069);
const inProv = buildProvinceClipper(admin.border, {
  extraCircles: [{x: WLHT[0], y: WLHT[1], r: 40 / PX2KM}],
});

// OSM way 是 [{geometry:[{lon,lat}...]}]，先投影成折线
const toLines = (elements) =>
  elements
    .filter((el) => el.geometry?.length > 1)
    .map((el) => el.geometry.map((n) => PX(n.lon, n.lat)));

const rivers = clipWaysToArea(toLines(riverEls), inProv, {tol: 1.4, minLen: 8, simplify: dp});
const roads = clipWaysToArea(toLines(roadEls), inProv, {tol: 1.8, minLen: 22, simplify: dp});
const rail = clipWaysToArea(toLines(railEls), inProv, {tol: 1.3, minLen: 6, simplify: dp});
```

要点：

- **裁剪会产生断头**：一条 way 跨省界时，省内段保留、省外段丢弃，边界处自然断开，不要补线
- `minLen` 按图层设：公路碎片多，阈值大；铁路/河流可以小
- 缓冲圆只给“省外终点站”用，别把整个邻省画进来
- 只画主要河流：用 `tags.name` 白名单（松花江/嫩江/鸭绿江/图们江/牡丹江/拉林河/洮儿河…），
  否则支流会把底图糊满。湖泊用 `natural=water` 闭合环 + 面积过滤
- 高速公路只取 `highway=motorway`；普速线 `railway=rail` 且 `highspeed!=yes`
- 省外留深色底会显得空，补邻省名：

```js
outside: [
  {name: '内蒙古', x: 900, y: 2350},
  {name: '黑龙江', x: 9950, y: 1180},
  {name: '辽宁', x: 3450, y: 8920},
]
```

坐标是地图空间 px，放在省界外、镜头全景能带到的地方；`MapCanvas` 的 `OutsideLabels`
自动渲染，低对比度，不参与站名避让。

## 5. 线头：清 OSM 往返支线（重点）

**现象**：长白线刚出长春站、与哈大高铁交叉处，向东突出一小段再折回，像一根“线头”。

**原因**：OSM 折线在枢纽附近有一条“出去又原路返回”的支线/连接线采样，
拼线后成为主线的一部分。不是圆头端点造成的，也不是线宽问题。

**修法**：在 `build-network.mjs` 拼好单条线路 `chain` 后，删往返支线：

```js
const removeSpurs = (chain, eps = 2.5, maxSpan = 30) => {
  const out = chain.slice();
  let changed = true;
  let removed = 0;
  while (changed) {
    changed = false;
    for (let i = 0; i < out.length - 2 && !changed; i++) {
      for (let j = i + 2; j < Math.min(out.length, i + maxSpan); j++) {
        const d = Math.hypot(out[i][0] - out[j][0], out[i][1] - out[j][1]);
        if (d > eps) continue;
        let len = 0;
        for (let k = i; k < j; k++) {
          len += Math.hypot(out[k + 1][0] - out[k][0], out[k + 1][1] - out[k][1]);
        }
        if (len > eps * 3) {
          removed += j - i - 1;
          out.splice(i + 1, j - i - 1);
          changed = true;
          break;
        }
      }
    }
  }
  return {pts: out, removed};
};

const cleaned = removeSpurs(r.pts);
if (cleaned.removed) log(`[line] remove spurs: ${cleaned.removed} pts`);
const chain = cleaned.pts;
```

参数：

- `eps` 单位地图 px。S=2000 时 `2.5px ≈ 140m`，足够容忍采样误差；
  太大（>5px）会误删真正的回头弯（山区展线、灯泡线）
- `maxSpan` 限制回看窗口，防止把大环（环线、展线）当成支线
- **只对拼好的线路主线用**，不要对底图路网、环线、联络线用
- 删完必须抽查静帧：枢纽近景 + 省域全景各一张

### 圆头保留

线路端点保持 `strokeLinecap="round"`。圆头只在端点多出半个线宽（约 4-5px），
不会形成“一小段线头”。为了修线头把全局改成 `butt` 会让所有线路端点在省域视角下变生硬，
**不要这么做**。线头问题一律回到几何里查 OSM 往返支线。

## 6. 地图组件已支持的字段

`assets/MapCanvas.jsx` 的 `BaseMap` 会读：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `base.border` | `[[x,y]...]` | 省界闭合环，填充 `#0D1330`、描边 `#2E3D6B` |
| `base.cityPre` | `[[[x,y]...]...]` | 区划调整前市界 |
| `base.cityPost` | `[[[x,y]...]...]` | 当前市界 |
| `base.citySwap` | `{frame, fade}` | 两套市界淡化窗口；缺省只画 `cityPost` |
| `base.outside` | `[{name,x,y}]` | 省外邻省名（低对比度底纹字） |

旧项目的 `mapdata.js` 没有这些字段也能跑：`border` 为空不画，`cityPre/cityPost` 缺省为空数组。

## 6.1 单市域片：只画一条市界（天津 v3）

省级片是“省界 + 地级市界”；直辖市/单市域片没有省界，**市界就是最高一级行政边界**，
而且广角终态必须能看见。不要把单市域市的市界按“比省界细”的 1.65px 处理，否则缩到
0.7 倍就消失。

数据：DataV 城市级 `<adcode>.json`（市界）+ `<adcode>_full.json`（区县界）。

```js
// mapdata.base
base: {
  city: CITY_RINGS,                 // [[[x,y]...]] 或已拼好的 ["M...Z", ...]
  districtLines: DISTRICT_LINES,    // 区界，单独一层，更细更暗
  // ...
}
```

渲染（`assets/MapCanvas.jsx` 的 `BaseMap` 已内置 `base.city`）：

```jsx
<path d={city} fill="none" stroke="#5C86C6" strokeWidth={sw(6)} opacity={0.10} />
<path d={city} fill="none" stroke="#4C6E9E" strokeWidth={sw(2.6)} opacity={0.95} />
```

- 外侧微光 6px / 0.10，主线 2.6px / 0.95；区界用 `#2A3E63` 1px、`#3B5078` 1.25px，
  **区界要比市界细、暗**。
- 市界画在路网/铁路之后，避免被底图压暗；抽稀容差 1.6–2.2px（天津实测 2.2px）。
- 广角 `scale 0.72–0.74` 时检查市界至少有 90–130 个顶点在画内；如果只在角落露一小段，
  调 `VIEWS.full/fullEnd` 的 `cx/cy/scale`，不要加粗到盖过线路。
- 不要在地图上加“市界”文字注记；右上已经有“在建线路示意”等角标时尤其容易叠字。
- 单市域片若同时保留 `cityPre/cityPost`（区划调整），二选一：有 `citySwap` 用两套市界，
  否则用 `base.city`；不要重复描两遍。

## 7. 验收

1. `node scripts/build-network.mjs` 日志出现 `[admin] border=...`、`[admin] city pre=... post=...`
2. 抽三张静帧：省域全景（看省界/市界层次）、区划调整前后各一帧（看边界是否悄悄切换）
3. 检查省界是否闭合、有没有跨省界的底图断头被错误接上
4. 检查线头修复后，枢纽近景无东突/回头短线；省域全景端点仍为圆头
