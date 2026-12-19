#!/bin/zsh
set -e
DIR="$(cd "$(dirname "$0")" && pwd)"
PORT="${1:-8080}"
echo "🌐 BlockTube Web 로컬 서버 시작: http://localhost:$PORT"
echo "종료하려면 Ctrl+C를 누르세요."
open "http://localhost:$PORT" 2>/dev/null || true
exec python3 -m http.server "$PORT" --directory "$DIR/docs"
