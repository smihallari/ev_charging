#!/usr/bin/env bash
# Fires N simultaneous booking requests for the SAME connector + slot.
# Expected: exactly ONE returns 201 Created, the rest return 409 Conflict.
# This demonstrates the database GiST exclusion constraint under concurrent load.
#
# Usage: ./concurrency-test.sh <BASE_URL> <CONNECTOR_ID> <DATE> [N]
#   e.g. ./concurrency-test.sh https://your-app.herokuapp.com 2 2026-06-15 10

set -euo pipefail
BASE="${1:?base url required}"
CONNECTOR="${2:?connector id required}"
DATE="${3:?date (yyyy-mm-dd) required}"
N="${4:-10}"

echo "Logging in as driver01..."
TOKEN=$(curl -s -X POST "$BASE/api/auth/login" \
  -H "Content-Type: application/json" \
  -d '{"username":"driver01","password":"driver123"}' | sed -n 's/.*"token":"\([^"]*\)".*/\1/p')

if [ -z "$TOKEN" ]; then echo "Login failed"; exit 1; fi
echo "Got token. Firing $N concurrent bookings for connector $CONNECTOR on $DATE 14:00-15:00..."

pids=()
for i in $(seq 1 "$N"); do
  curl -s -o /dev/null -w "%{http_code}\n" -X POST "$BASE/api/bookings" \
    -H "Authorization: Bearer $TOKEN" \
    -H "Content-Type: application/json" \
    -d "{\"connectorId\":$CONNECTOR,\"date\":\"$DATE\",\"startTime\":\"14:00\",\"endTime\":\"15:00\"}" \
    >> /tmp/ev_results.$$ &
  pids+=($!)
done
for p in "${pids[@]}"; do wait "$p"; done

echo "--- HTTP status codes ---"
sort /tmp/ev_results.$$ | uniq -c
rm -f /tmp/ev_results.$$
echo "Expect: 1x 201, $((N-1))x 409"
