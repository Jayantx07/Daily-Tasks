# Day 9 — Linux Troubleshooting: Coworking Room Scheduler

## Context

A **Coworking Room Scheduler** HTTP service ([src/server.js](file:///c:/Users/jayan/OneDrive/Desktop/Daily-Tasks/Day%209/src/server.js), [src/scheduler.js](file:///c:/Users/jayan/OneDrive/Desktop/Daily-Tasks/Day%209/src/scheduler.js)) managing **resource booking** (`boardroom-a`, `focus-pod-1`, `studio-b`) and **overlap prevention** (`409 Conflict` when `existingStart < newEnd && newStart < existingEnd` on the same room), writing structured events to `logs/scheduler.log` and listening on `127.0.0.1:4009`.

---

## Assumptions

- **Shell Environment:** WSL on this host only had `docker-desktop` (Stopped), so the Linux shell inspection and troubleshooting workflow was executed in **Git Bash (`MINGW64_NT` / MSYS2 bash)**, which provides standard POSIX/GNU tools (`ps`, `df`, `ls`, `tail`, `grep`, `kill`, `curl`).
- **Port Inspection Tool:** Because `ss` and `lsof` are Linux-kernel utilities not bundled in MSYS2, `netstat -ano | grep 4009` was used inside Git Bash to inspect listening sockets and owning PIDs (the equivalent on Ubuntu/Debian WSL is `ss -tulpn | grep 4009`).
- **Storage & State:** Bookings are stored in memory for fast local testing, while operational events (bind failures, successful bookings, overlap rejections) are persisted to `logs/scheduler.log`.

---

## 5 Linux Shell Commands Used

All five areas (processes, disk, ports, permissions, and logs) were inspected during the live troubleshooting run via [scripts/troubleshoot-demo.sh](file:///c:/Users/jayan/OneDrive/Desktop/Daily-Tasks/Day%209/scripts/troubleshoot-demo.sh):

1. **Processes — `ps -ef | grep -E "UID|node|bash" | head -n 10`**
   - **Purpose:** Verify whether a conflicting Node.js process is already running.
   - **Observed Output:**
     ```text
     UID     PID    PPID  TTY        STIME COMMAND
     jayan    41      36 ?        10:29:12 "C:\Program Files\nodejs\node.exe" scripts/port-blocker.js
     ```

2. **Disk — `df -h .`**
   - **Purpose:** Confirm the filesystem hosting `logs/scheduler.log` is not full (100% disk usage would prevent log writes or PID/lock files).
   - **Observed Output:**
     ```text
     Filesystem      Size  Used Avail Use% Mounted on
     C:              475G  212G  264G  45% /c
     ```

3. **Ports — `netstat -ano | grep 4009`**
   - **Purpose:** Identify which PID is currently bound to `127.0.0.1:4009` (equivalent to `ss -tulpn | grep 4009` on native Linux).
   - **Observed Output (during conflict):**
     ```text
     TCP    127.0.0.1:4009         0.0.0.0:0              LISTENING       2284
     ```

4. **Permissions — `ls -la logs/ src/`**
   - **Purpose:** Confirm `logs/` and `scheduler.log` are writable (`-rw-r--r--`) by the service user (`jayan`) and `src/` files are readable.
   - **Observed Output:**
     ```text
     logs/:
     drwxr-xr-x 1 jayan 197609   0 Dec  2 10:29 .
     -rw-r--r-- 1 jayan 197609 134 Dec  2 10:29 scheduler.log

     src/:
     -rw-r--r-- 1 jayan 197609 3731 Dec  2 10:27 scheduler.js
     -rw-r--r-- 1 jayan 197609 2964 Dec  2 10:27 server.js
     ```

5. **Logs — `tail -n 5 logs/scheduler.log`**
   - **Purpose:** Read the latest service error and booking events to confirm root cause and recovery.
   - **Observed Output (after failure):**
     ```text
     2026-12-02T04:59:13.967Z [ERROR] Failed to bind 127.0.0.1:4009 (EADDRINUSE): listen EADDRINUSE: address already in use 127.0.0.1:4009
     ```

---

## Failure Case: Simulated Service Cannot Bind to Port (`EADDRINUSE`)

- **Scenario:** A stale/conflicting daemon ([scripts/port-blocker.js](file:///c:/Users/jayan/OneDrive/Desktop/Daily-Tasks/Day%209/scripts/port-blocker.js)) is already holding `127.0.0.1:4009` (`HTTP 503`).
- **Failure Symptom:** Starting `node src/server.js` fails immediately with exit code `1`:
  ```text
  [ERROR] Failed to bind 127.0.0.1:4009 (EADDRINUSE): listen EADDRINUSE: address already in use 127.0.0.1:4009
  ```
- **Troubleshooting & Resolution:**
  1. Confirmed disk (`45%` used) and file permissions (`-rw-r--r--` on `logs/scheduler.log`) were healthy.
  2. Checked `tail -n 5 logs/scheduler.log` and saw `EADDRINUSE` on `127.0.0.1:4009`.
  3. Located the conflicting process via `ps -ef` (`scripts/port-blocker.js`) and `netstat -ano | grep 4009` (`LISTENING` PID `2284`).
  4. Terminated the conflicting process with `kill "$BLOCKER_PID"` and restarted `node src/server.js`, which bound cleanly to `127.0.0.1:4009`.

---

## How We Tested the Result

1. **Automated Test Suite (`npm.cmd test` → `node --test test/scheduler.test.js`):**
   - Verified `2/2` tests pass (`pass 2`, `fail 0`):
     - Non-overlapping booking on `boardroom-a` returns `201`, overlapping slot (`09:30..10:30` vs `09:00..10:00`) returns `409 BOOKING_OVERLAP`, same time on `focus-pod-1` returns `201`, and adjacent slot (`10:00..11:00`) returns `201`.
     - Starting `src/server.js` against an occupied port exits with code `1` and `EADDRINUSE`, then binds cleanly and serves `GET /health` (`200`) once the blocker closes.

2. **Live Shell Verification ([scripts/troubleshoot-demo.sh](file:///c:/Users/jayan/OneDrive/Desktop/Daily-Tasks/Day%209/scripts/troubleshoot-demo.sh)):**
   - After killing the blocker and restarting `src/server.js` on `127.0.0.1:4009`:
     - `netstat -ano | grep 4009` showed the new `LISTENING` socket (`PID 22224`).
     - `GET /health` returned `{"status":"ok","service":"coworking-room-scheduler"}`.
     - `POST /api/bookings` for `boardroom-a` (`09:00Z..10:00Z`) returned booking `id: 1`.
     - `POST /api/bookings` for `boardroom-a` (`09:30Z..10:30Z`) returned `BOOKING_OVERLAP` (`409`).
     - `tail -n 5 logs/scheduler.log` confirmed both the `[INFO] Booked id=1` and `[WARN] Overlap detected` entries.
