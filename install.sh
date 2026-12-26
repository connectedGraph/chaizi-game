#!/usr/bin/env bash
# 拆字大王（chaizi-game）—— 幂等安装 / 构建脚本
# 检查环境、安装 workspace 依赖、类型检查、运行单元测试、构建 Web 与 PWA 产物。
set -euo pipefail

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$DIR"

if ! command -v node >/dev/null 2>&1; then
  echo "需要 Node.js 24+，请先安装。" >&2
  exit 1
fi
MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
if [ "$MAJOR" -lt 24 ]; then
  echo "当前 Node $(node -v)，需要 24+（API 与测试直接用 node 运行 TypeScript）。" >&2
  exit 1
fi
if ! command -v npm >/dev/null 2>&1; then
  echo "需要 npm，请先安装。" >&2
  exit 1
fi

if [ -f package-lock.json ]; then
  npm ci --no-audit --no-fund || npm install --no-audit --no-fund
else
  npm install --no-audit --no-fund
fi

npm run typecheck
npm test
npm run build

cat <<'TXT'

构建完成。常用命令（在仓库根目录执行）：
  启动 API：      npm run dev:api      （127.0.0.1:8686，需 Node 24+）
  启动前端：      npm run dev          （127.0.0.1:5280）
  静态预览：      npm run build && npm run preview
  端到端测试：    先启动 API 与 preview，再执行 npm run e2e
  额外视觉巡检：  npm run tour
  重新生成关卡：  python3 tools/emit_data.py（需要 Python 3 + Pillow + pypinyin；原始数据用 tools/fetch_data.sh 下载）
TXT
