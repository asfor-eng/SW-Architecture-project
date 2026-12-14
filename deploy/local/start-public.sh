#!/bin/bash
# Runs the whole backend on this laptop and gives it a public https link (Cloudflare quick tunnel).
# Needs: Node, cloudflared, and .deploy/backend.env (database + Redis secrets, not in git).
cd "$(dirname "$0")/../.."
PATH="$PATH:/c/Program Files (x86)/cloudflared"
for d in gateway services/adoption-core services/medical-records services/rescue-geo; do
  (cd "$d" && { [ -d node_modules ] || npm ci --no-audit --no-fund; } && npm run -s build) || exit 1
done
export ENV_FILE="$(cat .deploy/backend.env)" CORS_ORIGINS=https://petportal-prototype.vercel.app
bash deploy/hf/start.sh &
LOG=$(mktemp); cloudflared tunnel --url http://localhost:7860 --logfile "$LOG" >/dev/null 2>&1 &
until URL=$(grep -o 'https://[a-z0-9-]*\.trycloudflare\.com' "$LOG" | head -1) && [ -n "$URL" ]; do sleep 1; done
echo; echo "Backend is live. Open this link (keep this window open):"
echo "  https://petportal-prototype.vercel.app/?api=$URL"; echo
wait -n
