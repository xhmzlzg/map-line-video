param(
  [string]$Composition = 'Main',
  [int]$TotalFrames = 0,
  [int]$SegLen = 1200,
  [string]$Prefix = 'seg',
  [string]$FinalName = 'main.mp4',
  [string]$Entry = 'src/index.js',
  [int]$Concurrency = 6,
  [int]$MaxTry = 3,
  [string]$Chrome = 'C:\Program Files\Google\Chrome\Application\chrome.exe'
)

$ErrorActionPreference = 'Stop'

if ($TotalFrames -le 0) { throw 'TotalFrames 必填，例如 -TotalFrames 4795' }
if ($SegLen -le 0) { throw 'SegLen 必须大于 0' }

# 兼容两种放置方式：工程根目录 scripts/ 或 remotion/scripts/
$remotionDir = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
if (-not (Test-Path (Join-Path $remotionDir 'src/index.js'))) {
  $remotionDir = (Resolve-Path (Join-Path $PSScriptRoot '..\remotion')).Path
}
Set-Location $remotionDir

$outDir = Join-Path $remotionDir 'out'
if (-not (Test-Path $outDir)) { New-Item -ItemType Directory -Path $outDir | Out-Null }

$ffprobe = Join-Path $remotionDir 'node_modules\@remotion\compositor-win32-x64-msvc\ffprobe.exe'
$ffmpeg  = Join-Path $remotionDir 'node_modules\@remotion\compositor-win32-x64-msvc\ffmpeg.exe'
if (-not (Test-Path $ffprobe)) { $ffprobe = 'ffprobe' }
if (-not (Test-Path $ffmpeg))  { $ffmpeg  = 'ffmpeg' }

function Get-FrameCount([string]$file) {
  $raw = & $ffprobe -v error -select_streams v:0 -count_frames `
    -show_entries stream=nb_read_frames -of csv=p=0 $file 2>$null
  $line = ($raw | Select-Object -Last 1)
  if (-not $line) { return -1 }
  return [int]($line -replace ',', '')
}

# 自动切片：所有段首尾相接，最后一段按剩余帧数收口
$segments = @()
$start = 0
$index = 1
while ($start -lt $TotalFrames) {
  $end = [Math]::Min($start + $SegLen - 1, $TotalFrames - 1)
  $segments += [pscustomobject]@{
    Index = $index
    Start = $start
    End = $end
    Want = $end - $start + 1
  }
  $start = $end + 1
  $index++
}

Write-Output ("TOTAL={0} SEGLEN={1} SEGMENTS={2}" -f $TotalFrames, $SegLen, $segments.Count)

foreach ($seg in $segments) {
  $name = "{0}-{1:D2}" -f $Prefix, $seg.Index
  $outFile = Join-Path $outDir ("{0}.mp4" -f $name)
  $logFile = Join-Path $outDir ("render-{0}.log" -f $name)
  $ok = $false

  for ($try = 1; $try -le $MaxTry; $try++) {
    # 每次尝试前清掉本段旧输出，避免“旧文件帧数正确”掩盖本次渲染失败
    if (Test-Path $outFile) { Remove-Item -LiteralPath $outFile -Force -ErrorAction SilentlyContinue }
    Write-Output ("=== {0} frames {1}-{2} want={3} try={4}/{5} start={6} ===" -f `
      $name, $seg.Start, $seg.End, $seg.Want, $try, $MaxTry, (Get-Date -Format 'HH:mm:ss'))

    # --frames 两端都含；每段独立输出，失败只重试本段
    & npx remotion render $Entry $Composition $outFile `
      "--frames=$($seg.Start)-$($seg.End)" `
      "--concurrency=$Concurrency" `
      "--browser-executable=$Chrome" `
      "--log=error" *> $logFile
    $exit = $LASTEXITCODE

    if ($exit -ne 0) {
      Write-Output ("    render exit={0}" -f $exit)
    } else {
      $got = Get-FrameCount $outFile
      Write-Output ("    {0} frames={1} want={2} {3}" -f $name, $got, $seg.Want, (Get-Date -Format 'HH:mm:ss'))
      if ($got -eq $seg.Want) { $ok = $true; break }
    }

    # 只删除本段坏文件，保留日志；绝不牵动其他已经验收通过的段
    if (Test-Path $outFile) { Remove-Item -LiteralPath $outFile -Force -ErrorAction SilentlyContinue }
    Start-Sleep -Seconds 5
  }

  if (-not $ok) { throw ("SEGMENT FAILED: {0} ({1}-{2})。日志 {3}" -f $name, $seg.Start, $seg.End, $logFile) }
  Write-Output ("=== {0} OK ===" -f $name)
}

$listPath = Join-Path $outDir ("{0}-concat.txt" -f $Prefix)
$listLines = foreach ($seg in $segments) {
  "file '{0}-{1:D2}.mp4'" -f $Prefix, $seg.Index
}
Set-Content -LiteralPath $listPath -Value $listLines -Encoding ASCII

$finalPath = Join-Path $outDir $FinalName
& $ffmpeg -y -loglevel error -f concat -safe 0 -i $listPath -c copy $finalPath
if ($LASTEXITCODE -ne 0) { throw 'concat failed' }

$finalFrames = Get-FrameCount $finalPath
if ($finalFrames -ne $TotalFrames) {
  throw ("FINAL FRAME COUNT MISMATCH: got={0} want={1}" -f $finalFrames, $TotalFrames)
}

$audio = & $ffprobe -v error -select_streams a -show_entries stream=index -of csv=p=0 $finalPath 2>$null
if ($audio) { throw ("FINAL HAS AUDIO STREAM: {0}" -f ($audio -join ',')) }

Write-Output '--- final probe ---'
& $ffprobe -v error -select_streams v:0 `
  -show_entries stream=width,height,r_frame_rate,nb_read_frames,duration `
  -of default=nw=1 $finalPath
Write-Output ("FINAL={0} frames={1}" -f $finalPath, $finalFrames)
Write-Output 'ALLSEGOK'
