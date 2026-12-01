# Day 8 — CI Pipeline: Customer Support Desk

## Context

A **Customer Support Desk** API managing **ticket priority** (`URGENT`, `HIGH`, `MEDIUM`, `LOW`), **agent assignment**, and **SLA deadline tracking**, protected by a GitHub Actions CI pipeline.

---

## CI Pipeline Flow (`.github/workflows/day8-ci.yml`)

```mermaid
flowchart LR
    A["Push / Pull Request<br/>(main, day8)"] --> B["Checkout & Setup Node 20"]
    B --> C["npm ci<br/>(Day 8/package-lock.json)"]
    C --> D["npm run lint<br/>(ESLint)"]
    D -->|Pass| E["npm test<br/>(node --test)"]
    D -->|Fail: exit 1| X["Job Failed<br/>PR Merge Blocked"]
    E -->|4/4 Pass| F["Status Check Green<br/>Safe to Merge"]
    E -->|Fail: exit 1| X
```

---

## API Examples

1. **Create an `URGENT` ticket** (15-minute SLA deadline):
   ```bash
   curl -X POST http://localhost:3000/api/tickets \
     -H "Content-Type: application/json" \
     -d '{"subject":"Checkout payment gateway 500 error","customerEmail":"ops@acme.example","priority":"URGENT"}'
   ```
2. **Assign ticket to an agent** (transitions `OPEN` → `IN_PROGRESS`):
   ```bash
   curl -X PATCH http://localhost:3000/api/tickets/1/assign \
     -H "Content-Type: application/json" \
     -d '{"agentId":"agent-maya"}'
   ```
3. **List SLA-breached tickets**:
   ```bash
   curl "http://localhost:3000/api/tickets?breached=true"
   ```

---

## Failing-Test Scenario & How CI Blocks Bad Changes

Suppose a developer accidentally changes the `URGENT` ticket SLA from **15 minutes** to **1440 minutes** (24 hours, the `LOW` tier) in [src/sla.js](file:///c:/Users/jayan/OneDrive/Desktop/Daily-Tasks/Day%208/src/sla.js).

- **Reproduce locally**:
  ```powershell
  $env:SIMULATE_SLA_BUG = "1"
  npm.cmd test
  ```
- **What happens**:
  - `SLA minutes match support tier policy` fails (`1440 !== 15`).
  - `calculateSlaDeadline adds expected minutes for URGENT ticket` fails (`2026-12-02T10:00:00.000Z !== 2026-12-01T10:15:00.000Z`).
  - `API creates ticket, assigns agent, and tracks SLA` fails (`1440 !== 15`).
  - `node --test` exits with **code `1`**.
- **How GitHub Actions blocks the bad change**:
  - The `Run automated tests` step in [.github/workflows/day8-ci.yml](file:///c:/Users/jayan/OneDrive/Desktop/Daily-Tasks/.github/workflows/day8-ci.yml) fails immediately on exit code `1` and marks the `Install, Lint & Test (Support Desk)` check as **Failed**.
  - With GitHub **Branch Protection** enabled on `main` (requiring `Install, Lint & Test (Support Desk)` to pass), the **Merge pull request** button is blocked until the regression is fixed and the check turns green.

---

## Verification Evidence

- **`npm.cmd run lint`** (`eslint .`): exited with code `0` (0 errors, 0 warnings).
- **`npm.cmd test`** (`node --test test/support-desk.test.js`): exited with code `0` (`tests 4`, `pass 4`, `fail 0`).
- **Failing-test scenario (`SIMULATE_SLA_BUG=1 npm.cmd test`)**: exited with code `1` (`tests 4`, `pass 1`, `fail 3` — all `URGENT` SLA assertions caught `1440 !== 15`).
