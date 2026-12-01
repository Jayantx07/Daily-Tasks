# Day 7 — Docker Compose & Dependencies: Food Delivery Dashboard

## Context

A **Food Delivery Dashboard** tracking live **order status** (`PLACED`, `PREPARING`, `OUT_FOR_DELIVERY`, `DELIVERED`, `CANCELLED`) and **delivery ETA updates**, backed by PostgreSQL and orchestrated with Docker Compose.

---

## Implementation Note

### 1. Stack & Dependency Readiness (`compose.yaml`)
- **`postgres` (`postgres:16-alpine`)**:
  - Configured via environment variables (`POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD`) with defaults and `.env` override support (`.env.example` committed; `.env` gitignored).
  - Uses named volume `delivery_pgdata` mounted at `/var/lib/postgresql/data` for persistent order & ETA state.
  - Seeds schema and sample orders on first initialization via `./init.sql:/docker-entrypoint-initdb.d/01-init.sql:ro`.
  - Health check runs `pg_isready -U ${POSTGRES_USER} -d ${POSTGRES_DB}` every `5s` (`retries: 5`, `start_period: 10s`).
- **`dashboard-api` (`Dockerfile` on `node:20-alpine`)**:
  - Uses `depends_on: postgres: condition: service_healthy` so Compose waits until PostgreSQL is accepting connections before starting the Node.js server.
  - Exposes `GET /health` (actively executes `SELECT 1` against Postgres) and configures a matching container `healthcheck`.
  - Includes a startup retry loop (`waitForDatabase`) in `server.js` as defense-in-depth alongside Compose health gating.

### 2. Startup & Persistence Verification
Run from `Day 7/`:
```bash
cp .env.example .env
docker compose up -d --build
docker compose ps
```
Verify startup and persistence:
1. `GET http://localhost:3000/health` returns `200 OK` (`{"status":"ok","db":"connected"}`).
2. Create an order and update its ETA:
   ```bash
   curl -X POST http://localhost:3000/api/orders \
     -H "Content-Type: application/json" \
     -d '{"order_code":"ORD-7099","restaurant_name":"Tandoor Express","customer_name":"Maya P.","courier_name":"Karan V.","eta_minutes":28}'

   curl -X PATCH http://localhost:3000/api/orders/4/status \
     -H "Content-Type: application/json" \
     -d '{"status":"OUT_FOR_DELIVERY","eta_minutes":9}'
   ```
3. Tear down containers (preserving the named volume) and bring them back up:
   ```bash
   docker compose down
   docker compose up -d
   curl http://localhost:3000/api/orders
   ```
   `ORD-7099` remains persisted with `status: "OUT_FOR_DELIVERY"` and `eta_minutes: 9` in `delivery_pgdata`.

---

## Edge Case Demonstrated: Runtime DB Outage After Startup

**Problem:** `depends_on` with `condition: service_healthy` only gates *initial container startup*. If `postgres` restarts or drops momentarily while `dashboard-api` is already serving live delivery ETA updates:
- An unhandled `pg` pool error would crash the Node.js process.
- A naive `/health` endpoint that only returns static `200 OK` would mask the outage.

**Handling in this implementation:**
1. `pool.on('error', ...)` catches idle-client disconnects so `dashboard-api` stays alive.
2. `GET /health` runs `SELECT 1` and returns **`503 Service Unavailable`** (`{"status":"degraded","db":"disconnected"}`) while Postgres is down.
3. `PATCH /api/orders/:id/status` and `GET /api/orders` return **`503`** with `{"error":"Database temporarily unavailable","retryable":true}` so clients/couriers can safely retry.
4. Once `postgres` restarts (`docker compose start postgres`), `/health` automatically recovers to `200 OK` and all committed order statuses and ETAs remain intact in `delivery_pgdata`.

**Reproduce:**
```bash
docker compose stop postgres
curl -i http://localhost:3000/health          # -> 503 Service Unavailable
docker compose start postgres
curl -i http://localhost:3000/health          # -> 200 OK
```
(Automated end-to-end in [verify-compose.ps1](file:///c:/Users/jayan/OneDrive/Desktop/Daily-Tasks/Day%207/verify-compose.ps1).)
