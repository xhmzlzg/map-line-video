---
name: knowledge-video
description: 从脚本+分镜规格文档生成静音的知识科普视频（Remotion 渲染、字幕驱动叙事、电影感星体/图表动画、可商用字体、SRT/分镜交付、分段插帧调速）。当用户要做"知识视频/科普视频/vibe 知识片/规格文档转视频/讲稿转视频"，或要用 Remotion 生成带字幕的静音视频时使用。
metadata:
  opencode/slash: "true"
---

# 知识科普视频生成

把定稿的脚本+分镜规格变成 1920×1080 完全静音成片。所有台词以字幕承载，画面由代码绘制（不依赖外部素材）。
开工前先读 `references/pitfalls.md`（全部是真实踩过的坑），流程细节在 `references/workflow.md`，
字幕规则在 `references/subtitle-system.md`。

## 硬约束

- 成片**完全静音**：无 BGM/音效/旁白，ffprobe 只有 video 流
- 台词全部走字幕（SEGMENTS 数据驱动），每屏 ≤16 字，4–5 字/秒（qa-cues 校验）
- 字体只用可商用授权（OFL）：Ma Shan Zheng（书法标题）、Noto Sans SC（正文）、JetBrains Mono（数字）
- 不臆造事实、不伪造新闻截图/真实人物/机构标识；规格与事实冲突时以权威来源为准并写进卡点报告
- 到人工卡点必须停：卡点 1（前 10 秒预览）→ 人类确认 → 卡点 2（全片）→ 人类终审

## 步骤 1：工具链

检查 `D:\codevideo\ffmpeg\bin\ffmpeg.exe` 是否存在；没有则运行
`powershell -ExecutionPolicy Bypass -File scripts/setup-toolchain.ps1`。
渲染时 Remotion 用系统 Chrome：`--browser-executable="C:\Program Files\Google\Chrome\Application\chrome.exe"`。
所有 npm/pip 安装走国内镜像（见 pitfalls #2）。

## 步骤 2：建项目

在工作文件夹下创建 `remotion/`，把 `assets/project-template/` 的全部内容拷入（保持目录结构），然后：

```
npm install --registry=https://registry.npmmirror.com remotion @remotion/cli react react-dom @fontsource/ma-shan-zheng @fontsource/noto-sans-sc @fontsource/jetbrains-mono
```

字体落位：从 `node_modules/@fontsource/*/files/` 拷贝 8 个 woff2（每家族 chinese-simplified + latin
子集，Noto 加 700 粗体）到 `public/fonts/`，文件名保持 @fontsource 原名（fonts.jsx 按名引用）。

## 步骤 3：数据先行（src/data/timeline.js）

先写数据再写画面：

- `SHOTS`：每镜 `{id, start, end, label}`，帧区间按分镜表时间码 ×30 换算
- `SEGMENTS`：每段台词 `{id, start, end, lines:[{text, duration?, quote?, final?}]}`，
  段边界与镜头组边界对齐；`duration` 钉住需要与画面动作同步的句子
- 金句/终句打标记；台词逐字录入（保证同音字正确），不要转述

写完立即跑 `node scripts/qa-cues.mjs` 看字幕密度和变速后总时长——**密度超标现在就和用户确认**，
不要等成片（选项：拉长时长 / 精简文字 / 提高 TARGET_CPS）。

## 步骤 4：写镜头（src/shots/）

每镜一个组件，登记进 `src/shots/index.js`。全部动画用 `useCurrentFrame()`（Sequence 内为局部帧）
+ `interpolate`（带 clamp）。可复用组件（src/components/）：

| 组件 | 用途 |
|---|---|
| `Camera` | 运镜（推拉/摇移/旋转），子元素默认居中 |
| `StarField` / `Vignette` | 星野背景、电影感暗角 |
| `SubtitleLayer` | 字幕层（自动读 SEGMENTS，勿改） |
| `MoonPhaseDisk` | 月相盘（phase 0=朔 0.5=望，含满月边界处理） |
| `SunEarthMoon` | 日地月三星（地球在焦点、月球开普勒变速、受光朝日） |
| `SolarTermRing` | 二十四节气环形盘（中气金/节红） |
| `MoonSurface` | 月面特写 |
| `NumberJitter` | 数字跳动（date/scramble 特效，带 seed） |

历史/星空/图表类知识片基本靠这些组件 + 手写文字动效（`FONT.hand` 逐字浮现）组合。
新视觉做成组件沉淀回 `assets/project-template/src/components/`。

## 步骤 5：QA（渲染前必做）

```
npx remotion render src/index.js Smoke out\smoke.mp4     # 各镜头首帧，查运行时错误
npx remotion render src/index.js Grid out\grid.mp4       # 各镜头中段冻结帧，查布局
ffmpeg -i out\grid.mp4 -vf "select=not(mod(n\,4))" -vsync 0 out\grid_%02d.png   # 逐镜目检
```

目检清单：布局居中、无溢出裁切、文字不压字幕区（底部约 130px 留空）、动画几何正确
（椭圆轨道焦点/相位方向这类"物理正确性"必须逐项核）。发现问题改代码重渲染 Grid，别带病进预览。

## 步骤 6：预览渲染（→ 卡点 1）

```
npx remotion render src/index.js Main out\preview.mp4 --frames=0-299
```

输出卡点 1 报告：预览路径、字体/风格说明、事实核对结果（含已改动处）、字幕密度结论，停下等确认。

## 步骤 7：全片渲染 + 变速合成

1. 全片：`npx remotion render src/index.js out\out_16x9.mp4`（长片用后台任务跑）
2. 需要放慢节奏时（字幕密度过高）：`node scripts/qa-cues.mjs` 生成 `out/filters_pass2.txt`，
   用**输出级帧率**做分段插帧（**勿用 fps= 滤镜**，见 pitfalls #4）：

```
ffmpeg -i out\out_16x9.mp4 -filter_complex_script out\filters_pass2.txt -map "[out]" -an -r 30 -vsync cfr -c:v libx264 -crf 16 out\out_final.mp4
```

3. 验收：ffprobe（1920×1080/30fps/时长/**无音频流**）；`node scripts/gen-srt.mjs` 出 SRT
   （变速时时间轴自动映射）；按 qa-cues 打印的帧号抽 17 张分镜 PNG
4. 归档到 `deliverables/`（成片、main.srt、分镜、anchors 锚点图、preview）

输出卡点 2 报告（按 workflow.md 验收清单逐项打勾 + 复盘记录），停下等终审。
通过后做④发布包（标题 3 备选、简介、标签、发布时间、AI 生成标注话术）。

## 关键提醒

- 大段台词 vs 时长冲突、事实存疑、规格内部矛盾——一律写进卡点报告让人类拍板，不自作主张
- 中间产物放 `out/`，交付物放 `deliverables/`，授权记录放 `docs/`
- 合成/复制这类"完成后必须验证产物"的操作，永远用 ffprobe/dir 复核（命令可能静默失败）
