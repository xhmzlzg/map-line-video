#!/bin/bash
# 分段渲染 + 逐段帧数验收 + 自动重试
#
# 为什么需要它：Chrome 会在长渲染中途被系统回收
#   （日志最后一行 `Error: Protocol error (Page.bringToFront): Session closed`），
#   此时 remotion 进程**不退出、日志不再增长**，看起来像"还在跑"。
#   只有渲完立刻 ffprobe 核帧数才能发现。差 1 帧，拼接后的总长就对不上。
#
# 用法：bash scripts/render-segments.sh 2 3 4
#   段号对应下面 RANGE_OF / FRAMES_OF 两张表，按项目改。
#   环境变量：CONC（并发，默认 10；12 更容易崩）、MAXTRY（重试次数，默认 3）
set -u
cd "$(dirname "$0")/../remotion" || exit 1
CHROME="C:/Program Files/Google/Chrome/Application/chrome.exe"
FP=node_modules/@remotion/compositor-win32-x64-msvc/ffprobe.exe
CONC=${CONC:-10}
MAXTRY=${MAXTRY:-3}

# ---- 按项目改：每段的帧区间与期望帧数（两端含）----
range_of() {
  case $1 in
    1) echo "0-4874" ;;
    2) echo "4875-9749" ;;
    3) echo "9750-14624" ;;
    4) echo "14625-18779" ;;
  esac
}
frames_of() {
  case $1 in
    1|2|3) echo 4875 ;;
    4) echo 4155 ;;
  esac
}

for i in "$@"; do
  R=$(range_of "$i")
  WANT=$(frames_of "$i")
  ok=0
  for t in $(seq 1 "$MAXTRY"); do
    echo "=== seg-$i $R try $t/$MAXTRY start $(date +%H:%M:%S) ==="
    npx remotion render src/index.js Main "out/seg-$i.mp4" --frames="$R" \
      --concurrency="$CONC" --crf=17 --pixel-format=yuv420p \
      --browser-executable="$CHROME" --log=error > "out/seg-$i.log" 2>&1
    got=$("$FP" -v error -select_streams v:0 -count_frames \
      -show_entries stream=nb_read_frames -of csv=p=0 "out/seg-$i.mp4" 2>/dev/null | tr -d ',')
    echo "    seg-$i frames=$got (want $WANT) $(date +%H:%M:%S)"
    if [ "$got" = "$WANT" ]; then ok=1; break; fi
    echo "    retry..."
    sleep 5
  done
  if [ "$ok" != "1" ]; then echo "=== seg-$i FAILED ==="; exit 1; fi
  echo "=== seg-$i OK ==="
done

echo "=== concat ==="
FF=node_modules/@remotion/compositor-win32-x64-msvc/ffmpeg.exe
: > out/concat-list.txt
for i in "$@"; do echo "file 'seg-$i.mp4'" >> out/concat-list.txt; done
"$FF" -y -loglevel error -f concat -safe 0 -i out/concat-list.txt -c copy out/main.mp4
"$FP" -v error -select_streams v:0 -count_frames \
  -show_entries stream=width,height,r_frame_rate,nb_read_frames,duration \
  -of default=nw=1 out/main.mp4
echo "--- audio (expect none) ---"
"$FP" -v error -select_streams a -show_entries stream=index -of csv=p=0 out/main.mp4 || echo "no audio"
echo ALLSEGOK
