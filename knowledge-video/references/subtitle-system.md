# 字幕系统（无声视频的叙事载体）

本模板的成片**完全静音**，全部台词以字幕呈现。字幕不只是翻译层，是叙事本身。

## 硬性规范

- 每屏 ≤16 字（`cues.js` 的 `chunkLine` 自动按标点切分并钳制）
- 停留节奏约 4–5 字/秒（用 `qa-cues.mjs` 校验，超标就调 `regions.mjs` 的 `TARGET_CPS` 或拉长时长）
- 金句独立成行：`{text: '...', quote: true}`，整句一张金色书法卡，手动断行每行 ≤16 字，全片 ≤8 句
- 终句：`final: true`，比金句更大一号
- 数字用阿拉伯数字；年份写"2017 年"；标准号写全"GB/T 33661—2017"
- 同音字强制校对（脚本里逐字核对）：朔/溯、闰/润、至/致、节气/结气、干支/杆枝、置闰/至润、平气/评气、定气/订气、黄道/皇道、中气/终气、端午/端五

## 引擎（src/data/cues.js，已内置）

- `chunkLine(text)`：按 `。！？；，、：…—”』」）` 切分，块 ≥6 字才断行，硬上限 16 字，短块自动并邻
- `buildCues(segments)`：句内按字数比例分配帧；`duration` 钉死句时长（字幕与画面动作对齐用）；
  quote/final 整句一卡、停留权重 ×2.2
- 字幕渲染：`src/components/SubtitleLayer.jsx`（底部白字半透明卡；金句/终句居中金色书法），
  全部台词由 SEGMENTS 数据驱动，**不要手写任何字幕文字到组件里**

## SRT（scripts/gen-srt.mjs）

- 输出 `deliverables/main.srt`，与画面内嵌字幕同源同时间轴
- 若做了变速合成（见 workflow），SRT 时间轴自动经 `regions.mjs` 的 `mapFrame` 映射，与成片一致

## 变速调节奏（scripts/regions.mjs）

- 按"每条字幕"聚类插帧：相邻字幕所需速差 ≤1.35 倍的合并为一段，段内统一变速，段间缓变
- `TARGET_CPS`（默认 5.0）= 目标字/秒；数值越大越快、成片越短
- 交付前跑 `node scripts/qa-cues.mjs`：输出每段平均/最差字幕密度、变速后总时长、分镜抽帧帧号、
  以及 `out/filters_pass1.txt`、`out/filters_pass2.txt`（ffmpeg 合成滤镜）
