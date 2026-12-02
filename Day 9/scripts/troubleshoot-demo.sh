#!/usr/bin/env bash
set -u

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$PROJECT_DIR"

rm -f logs/scheduler.log

echo "=== 1. Start simulated conflicting process on port 4009 ==="
node scripts/port-blocker.js &
BLOCKER_PID=$!
sleep 1

echo "=== 2. Attempt to start coworking scheduler (expect EADDRINUSE) ==="
node src/server.js || echo "Scheduler exited with code $?"

echo "=== 3. Inspect Processes (ps -ef) ==="
ps -ef | grep -E "UID|node|bash" | head -n 10

echo "=== 4. Inspect Disk (df -h .) ==="
df -h .

echo "=== 5. Inspect Ports (netstat -ano | grep 4009) ==="
netstat -ano | grep 4009

echo "=== 6. Inspect Permissions (ls -la logs/ src/) ==="
ls -la logs/ src/

echo "=== 7. Inspect Logs (tail -n 5 logs/scheduler.log) ==="
tail -n 5 logs/scheduler.log

echo "=== 8. Kill conflicting process and restart scheduler ==="
kill "$BLOCKER_PID"
wait "$BLOCKER_PID" 2>/dev/null || true
sleep 1

node src/server.js &
SERVER_PID=$!
sleep 1

echo "=== 9. Verify port 4009, health, booking, and overlap ==="
netstat -ano | grep 4009
curl -s http://127.0.0.1:4009/health
echo ""
curl -s -X POST http://127.0.0.1:4009/api/bookings \
  -H "Content-Type: application/json" \
  -d '{"roomId":"boardroom-a","memberName":"Asha","startTime":"2026-12-03T09:00:00Z","endTime":"2026-12-03T10:00:00Z"}'
echo ""
curl -s -X POST http://127.0.0.1:4009/api/bookings \
  -H "Content-Type: application/json" \
  -d '{"roomId":"boardroom-a","memberName":"Rohan","startTime":"2026-12-03T09:30:00Z","endTime":"2026-12-03T10:30:00Z"}'
echo ""
tail -n 5 logs/scheduler.log

kill "$SERVER_PID"
wait "$SERVER_PID" 2>/dev/null || true
