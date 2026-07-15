#!/usr/bin/env bash
# Loom 一键启动：每次都重新打包前端(生产构建)，同时拉起后端(FastAPI)与前端(Next.js)。
# Ctrl+C 一并退出。
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKEND="$ROOT/backend"
FRONTEND="$ROOT/frontend"

BACKEND_PORT="${PORT:-8000}"
FRONTEND_PORT="${FRONTEND_PORT:-3000}"

echo "🧵 Loom 启动中…"

# ---------- 端口清理（先释放，避免 address already in use） ----------
free_port() {
  local port="$1"
  local pids
  pids="$(lsof -ti:"$port" 2>/dev/null || true)"
  if [ -n "$pids" ]; then
    echo "🧹 端口 $port 被占用，正在释放（PID: $pids）"
    echo "$pids" | xargs kill -9 2>/dev/null || true
  fi
}

pkill -f "uvicorn app.main" 2>/dev/null || true
pkill -f "next start" 2>/dev/null || true
pkill -f "next dev" 2>/dev/null || true
free_port "$BACKEND_PORT"
free_port "$FRONTEND_PORT"
sleep 1

# ---------- 前置检查 ----------
if [ ! -f "$BACKEND/.env" ]; then
  echo "❌ 缺少 backend/.env，请先复制 backend/.env.example 并填入 LLM_API_KEY"
  exit 1
fi

if [ ! -d "$BACKEND/.venv" ]; then
  echo "📦 后端虚拟环境不存在，正在创建并安装依赖…"
  python3 -m venv "$BACKEND/.venv"
  # shellcheck disable=SC1091
  source "$BACKEND/.venv/bin/activate"
  pip install -q -r "$BACKEND/requirements.txt"
  deactivate
fi

if [ ! -d "$FRONTEND/node_modules" ]; then
  echo "📦 前端依赖不存在，正在安装…"
  (cd "$FRONTEND" && npm install)
fi

if [ ! -f "$FRONTEND/.env.local" ]; then
  cp "$FRONTEND/.env.local.example" "$FRONTEND/.env.local"
fi

# ---------- 每次重新打包前端 ----------
echo "📦 重新打包前端（npm run build）…"
(cd "$FRONTEND" && npm run build)
echo "✅ 前端打包完成"

# ---------- 退出时清理 ----------
PIDS=()
cleanup() {
  echo ""
  echo "🛑 正在停止 Loom…"
  for pid in "${PIDS[@]}"; do
    kill "$pid" 2>/dev/null || true
  done
  pkill -f "uvicorn app.main" 2>/dev/null || true
  pkill -f "next start" 2>/dev/null || true
  free_port "$BACKEND_PORT"
  free_port "$FRONTEND_PORT"
  exit 0
}
trap cleanup INT TERM

# ---------- 启动后端 ----------
echo "🚀 启动后端 http://localhost:$BACKEND_PORT"
(
  cd "$BACKEND"
  # shellcheck disable=SC1091
  source .venv/bin/activate
  exec uvicorn app.main:app --port "$BACKEND_PORT"
) &
PIDS+=($!)

# 等后端就绪
for _ in $(seq 1 20); do
  if curl -s "http://localhost:$BACKEND_PORT/health" >/dev/null 2>&1; then
    echo "✅ 后端就绪"
    break
  fi
  sleep 0.5
done

# ---------- 启动前端（生产模式，跑打包产物） ----------
echo "🚀 启动前端 http://localhost:$FRONTEND_PORT"
(
  cd "$FRONTEND"
  exec npm run start -- --port "$FRONTEND_PORT"
) &
PIDS+=($!)

echo ""
echo "────────────────────────────────────────"
echo "  🧵 Loom 已启动（前端生产构建）"
echo "  前端：http://localhost:$FRONTEND_PORT"
echo "  后端：http://localhost:$BACKEND_PORT"
echo "  按 Ctrl+C 停止"
echo "────────────────────────────────────────"

# 保持前台，等待子进程
wait
