#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

# Use local pnpm shim when pnpm is not on PATH.
if command -v pnpm >/dev/null 2>&1; then
  PNPM=(pnpm)
elif [ -x "$ROOT/.tools/pnpm10/bin/pnpm" ]; then
  export PATH="$ROOT/.tools/pnpm10/bin:$PATH"
  PNPM=("$ROOT/.tools/pnpm10/bin/pnpm")
elif [ -f "$ROOT/.tools/pnpm10/bin/pnpm.cjs" ]; then
  PNPM=(node "$ROOT/.tools/pnpm10/bin/pnpm.cjs")
else
  echo "pnpm not found. Install pnpm or use the repo's .tools/pnpm10." >&2
  exit 1
fi

# Free default dev ports if previous dev processes are still around.
for port in 3000 8081 8787; do
  if command -v ss >/dev/null 2>&1; then
    pids=$(ss -ltnp "sport = :$port" 2>/dev/null | sed -n 's/.*pid=\([0-9]\+\).*/\1/p' | sort -u)
    if [ -n "${pids}" ]; then
      echo "Stopping existing process(es) on port $port: $pids"
      kill $pids 2>/dev/null || true
    fi
  fi
done
sleep 1

pids=()
cleanup() {
  echo ""
  echo "Stopping dev services..."
  for pid in "${pids[@]:-}"; do
    kill "$pid" 2>/dev/null || true
  done
}
trap cleanup EXIT INT TERM

echo "Starting Managie dev services..."
"${PNPM[@]}" --filter @managie/api dev &
pids+=($!)

"${PNPM[@]}" --filter @managie/marketing exec next dev --port 3000 &
pids+=($!)

BROWSER=none "${PNPM[@]}" --filter @managie/app exec expo start --web --port 8081 &
pids+=($!)

cat <<'EOF'

Services (once ready):
  Marketing:           http://localhost:3000/fr
  Marketing -> App:    http://localhost:3000/app  (redirects to Expo web)
  App web (Expo):      http://localhost:8081
  API health:          http://localhost:8787/api/health

Press Ctrl+C to stop all services.
EOF

wait
