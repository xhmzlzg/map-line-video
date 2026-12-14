# 踩坑记录（真实项目逐条踩过，务必先读）

## 渲染工具链

1. **Remotion 用系统 Chrome 渲染**：加 `--browser-executable="C:\Program Files\Google\Chrome\Application\chrome.exe"`
   或在 remotion.config.js 里 `Config.setBrowserExecutable(...)`，否则会去 Google 下载无头浏览器（国内网络极慢）。
2. **npm/pip 一律走国内镜像**：npm `--registry=https://registry.npmmirror.com`，pip 清华源。
   FFmpeg 可直接用 npmmirror 的 `@ffmpeg-installer/ffmpeg` + `@ffprobe-installer/ffprobe` 包（二进制在包内，不碰 GitHub）。
3. **package.json 有 `"type": "module"` 时**，所有相对 import 必须带扩展名（`./Root.jsx`、`../theme.js`），
   否则 webpack 报 "fully specified" 错。批量修复可用 PowerShell 按文件存在性补扩展名。

## ffmpeg（重要）

4. **禁止使用 `fps=` 滤镜做多路并行变速**：在 `split=42 + trim + setpts` 场景下帧数爆炸
   （实测 2.4 万帧输出成 25.7 万帧）。正确做法：滤镜里只做 `trim + setpts`，用**输出级** `
   -r 30 -vsync cfr` 锁帧率（会自动均匀复制帧，正是"插帧放慢"要的效果）。
5. cmd 下输出文件名模式用单 `%02d`（`%%` 会写成字面量）。
6. 帧精确切分：`trim=start_frame=A:end_frame=B`；拼接前每段 `setpts=PTS-STARTPTS`。
7. 输出文件名加引号：PowerShell 会把 `out\x.mp4;` 的分号吞进文件名。
8. 验收必跑 `ffprobe -show_entries stream=codec_type`，静音片应只有 `codec_type=video`。

## Remotion 组件

9. **Camera 类包裹组件必须 `justifyContent:'center'; alignItems:'center'`**，否则子元素堆在左上角。
10. **`<Freeze frame={N}>` 的 N 必须落在合成的 durationInFrames 范围内**，否则被钳制、冻结帧失效（布局 QA 白做）。
11. 所有 interpolate 加 `extrapolateLeft/Right:'clamp'`，避免序列边界外的 NaN。
12. 满月/新月相位在几何边界（rx≈r）要跳过双层覆盖，否则出现接缝线。
13. 随机数要带种子参数（同帧多个元素用同一种子会显示相同随机值）。

## Windows 环境

14. `shell_command` 工具走 **cmd** 语法；PowerShell 命令（`&` 调用符、`Get-Content`）用 powershell 工具。
    两者混写会命令被吞、静默失败（表现为"完成"但无输出文件）——**合成后必须 ffprobe 验证产物存在且规格正确**。
15. 无 BOM 的 UTF-8 中文 `.ps1` 在 PowerShell 5.1（GBK 代码页）可能解析异常，脚本注释用 ASCII 或存为带 BOM。
16. 工作目录可能被工具丢弃（跨盘路径），命令里用绝对路径更稳。

## 内容生产

17. **事实冲突处理**：规格文档与权威来源矛盾时，以权威来源为准，改动必须写进卡点报告，不得静默改。
    核不到的事实宁可留白/模糊，不得编造（新闻截图、真实人物/机构标识一律禁止伪造）。
18. **字幕总量 vs 时长冲突要早发现**：脚本定稿后先跑 `qa-cues.mjs` 看密度，
    超 5 字/秒就与人类确认（拉长成片 / 精简文字 / 提高 TARGET_CPS），不要等成片才发现读不完。
19. 画面动效与字幕时序对齐：用 `{duration: N}` 钉住与画面动作绑定的句子（如"你一定填了 365。"要等 365 落定）。

## 几何与排版（第二轮返工踩的）

20. **开普勒参数化的焦点方向**：`x = a·cos(E)` 的近拱点在 `+a`（对应焦点 `+c`）。若把天体画在
    `-c` 焦点上，必须用 `x = -a·cos(E)`（或把天体放 `+c`），否则速度变成"近地点慢远地点快"。
    判定方法：E=0 处计算速率应为最大。同理相位联动（朔望月长短读数）要跟着正负号一起翻。
21. **SVG 文本溢出**：`<text>` 不会自动换行/缩放，长句按字号×字数估宽，超出 viewBox 会被裁掉
    （首尾字符缺一半）。宁可拆两行或把说明放到 HTML 层。
22. **图形相交检查**：轨道/圆盘类图形要把所有极端位置（近拱点、远拱点、相位 0/0.5）画出来目检，
    相邻圆（如太阳+轨道）要留出天体半径的净空，别只看中间帧。
23. **flex 布局的层级与方向**：绝对定位文字与卡片同区时给文字 `zIndex` 并 `left:0;right:0;textAlign:center`，
    否则被后画的卡片压住；竖排书法（writing-mode: vertical-rl）多条目阅读顺序是从右往左，
    容器要用 `flexDirection: 'row-reverse'`，分隔线（borderRight）才条条都有。
