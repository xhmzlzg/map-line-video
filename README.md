# 地图线路动态演示 · Map Line Video Skills

两个配合使用的 Agent Skill（标准 `SKILL.md` 结构，可直接放入任意支持 Skills 的 Agent 运行环境的技能目录）：

- **map-line-video** —— 用真实 OSM 地理数据 + 事件时间轴，生成地铁 / 市域铁路 / 省域高铁的「线网发展史」动画（1920×1080 @ 60fps）。负责地图怎么来、线怎么画、镜头怎么跟、标注怎么摆、数据面板怎么滚。
- **knowledge-video** —— 把定稿脚本与分镜规格变成**完全静音**的知识科普片（台词全部走字幕、画面全部由代码绘制），并输出 SRT 与分镜交付物。

---

## 技能一览

| 技能 | 解决的问题 | 主要产出 |
| --- | --- | --- |
| `map-line-video` | 线路走向有据（OSM 实测几何 / 官方公示）、逐事件绘制、全片连续跟线运镜、站名避让与标签稳定、右侧线路编号列、里程/线路数面板、在建线与运营线同形、换乘站统一符号、江面与区县图层 | 60fps 地图动画工程（Remotion），分段渲染 + 无损拼接成片 |
| `knowledge-video` | 静音成片、字幕驱动叙事（每屏 ≤16 字、4–5 字/秒）、可商用字体、卡点人工确认、插帧调速 | 1920×1080 静音成片、`.srt` 字幕、分镜规格 |

两者组合使用：地图与运镜规范以 `map-line-video` 为准（覆盖 30fps 默认，统一 1080p60），成片约束（静音、字幕、卡点）由 `knowledge-video` 管。

---

## 目录结构

```
.
├── README.md
├── map-line-video/
│   ├── SKILL.md                 # 主流程：12 个步骤 + 长片渲染铁律
│   ├── assets/                  # 可直接拷进工程的实现
│   │   ├── world.js             # 世界模型求值（事件 → 画面状态）
│   │   ├── events.js            # 事件/线路数据结构
│   │   ├── camera.js            # 运镜（含跟线、插叙不平移）
│   │   ├── continuous-camera.js # 全片连续相机
│   │   ├── MapCanvas.jsx        # 底图、江面、区县、标注
│   │   ├── SceneShot.jsx        # 镜头壳 + 事件牌
│   │   ├── labels.js            # 纯函数标注排版与避让
│   │   ├── LineRoster.jsx       # 右侧线路编号列（实心/空心圆、跟拍放大）
│   │   ├── PlannedLegend.jsx    # 在建线图例
│   │   ├── StatsPanel.jsx       # 里程/线路数面板
│   │   └── viewdefs.js          # 视图定义
│   ├── references/              # 专题文档（坑位、省域铁路、规划线、标签稳定性等）
│   └── scripts/                 # 数据管线与 QA（OSM 抓取、路网构建、边界、校验）
└── knowledge-video/
    ├── SKILL.md
    ├── assets/project-template/ # Remotion 工程模板（字体、主题、字幕层、示例镜头）
    ├── references/              # 工作流、字幕系统、踩坑记录
    └── scripts/setup-toolchain.ps1
```

---

## 环境要求

- Node.js 18+，Remotion（`@remotion/cli`、`react`、`react-dom`）
- 本机 Chrome（渲染时用 `--browser-executable` 指定，走 GPU 加速）
- ffmpeg / ffprobe（分段拼接、帧数校验、抽帧审核）
- 网络：抓取 OSM 数据（Overpass API）时需要；`data-raw/` 是可重新生成的缓存

`knowledge-video` 附带的模板还依赖三个 OFL 可商用字体包：`@fontsource/ma-shan-zheng`、`@fontsource/noto-sans-sc`、`@fontsource/jetbrains-mono`。

---

## 使用方式

1. 把 `map-line-video/` 与 `knowledge-video/` 两个目录放进运行环境的技能目录（例如 `~/.agent/skills/` 或产品自带的 skills 路径）。
2. 直接提出任务即可，例如「做一条 XX 地铁发展史视频，从 2019 年第一条线开通讲到 2030 年规划线网」。Agent 会先读 `SKILL.md`，按步骤建工程、跑数据管线、出审核帧，再分段渲染成片。
3. 需要手工介入时：`references/confirm-map.md` 描述"特殊位置确认图"的交付规范，先在单帧 PNG 上确认走向与标注，再进入整片渲染。

---

## 关键规则（两个技能共通）

- **线路走向必须有据**：已建成线用 OSM 真实几何，规划线用官方公示；核不到就标"示意"并写进卡点报告，禁止编造。
- **长片必须分段渲染**：按帧区间拆段、每段独立进程、逐段 `ffprobe` 校验、最后无损拼接；失败只重试该段，禁止一把梭。
- **改片优先局部重渲**：只重渲受影响的帧区间，与旧片其余部分拼接。
- **成片完全静音**：无 BGM、无音效、无旁白，`ffprobe` 只有 video 流；所有旁白以字幕承载。
- **标签稳定性**：站名不随镜头抖动/乱跳，即将出画的站点按缩放淡出。
- **审核在前**：先交真实帧（PNG）确认，再渲整片。

---

## 适用场景

城市地铁发展史、线网演变、线路开通时间轴、规划线路演示、省域高铁/铁路建设史、以及配套的静音科普讲解片。