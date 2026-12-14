#!/bin/bash
# Runs the gateway and the three domain services (two rescue replicas) as separate processes in one container.
# Secrets arrive as one HF Space secret, ENV_FILE, holding .env-style lines.
set -e
if [ -n "$ENV_FILE" ]; then printf '%s\n' "$ENV_FILE" > /tmp/app.env; set -a; . /tmp/app.env; set +a; fi
export JWT_SECRET=${JWT_SECRET:-$(head -c 24 /dev/urandom | od -An -tx1 | tr -d ' \n')}
export INTERNAL_TOKEN=${INTERNAL_TOKEN:-$(head -c 24 /dev/urandom | od -An -tx1 | tr -d ' \n')}
cd "$(dirname "$0")/../.."
PORT=3001 node services/adoption-core/dist/server.js &
PORT=3002 CORE_SERVICE_URL=http://127.0.0.1:3001 node services/medical-records/dist/server.js &
PORT=3003 node services/rescue-geo/dist/server.js &
PORT=3004 node services/rescue-geo/dist/server.js &
PORT=7860 ADOPTION_CORE_URL=http://127.0.0.1:3001 MEDICAL_RECORDS_URL=http://127.0.0.1:3002 \
  RESCUE_GEO_URLS=http://127.0.0.1:3003,http://127.0.0.1:3004 node gateway/dist/server.js &
wait -n
exit 1
