# 视频工具链安装（Windows / 国内网络，不访问 GitHub）
# 用法: powershell -ExecutionPolicy Bypass -File setup-toolchain.ps1 [-Target D:\codevideo]
param([string]$Target = "D:\codevideo")

$ErrorActionPreference = "Stop"
New-Item -ItemType Directory -Force -Path $Target | Out-Null
Set-Location $Target

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    throw "需要 Node.js 18+，请先安装 node"
}

# 1) FFmpeg + FFprobe（二进制随 npm 包分发，走 npmmirror）
npm init -y | Out-Null
npm install --registry=https://registry.npmmirror.com @ffmpeg-installer/ffmpeg @ffprobe-installer/ffprobe --no-fund --no-audit
New-Item -ItemType Directory -Force -Path "$Target\ffmpeg\bin" | Out-Null
Copy-Item "node_modules\@ffmpeg-installer\win32-x64\ffmpeg.exe" "$Target\ffmpeg\bin\ffmpeg.exe" -Force
Copy-Item "node_modules\@ffprobe-installer\win32-x64\ffprobe.exe" "$Target\ffmpeg\bin\ffprobe.exe" -Force

# 2) 环境脚本（ASCII 注释，PowerShell 5.1 兼容）
@"
# Video toolchain env (usage: . $Target\env.ps1)
`$env:PATH = "$Target\ffmpeg\bin;" + `$env:PATH
# Remotion render: add --browser-executable="C:\Program Files\Google\Chrome\Application\chrome.exe"
# Manim (optional): venv at $Target\manim, install via Tsinghua PyPI mirror
"@ | Set-Content "$Target\env.ps1" -Encoding ASCII

& "$Target\ffmpeg\bin\ffmpeg.exe" -version | Select-Object -First 1
& "$Target\ffmpeg\bin\ffprobe.exe" -version | Select-Object -First 1
"OK: toolchain at $Target"
