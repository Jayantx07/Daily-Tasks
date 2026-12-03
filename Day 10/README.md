# Day 10 — Networking & HTTP Debugging: Community Q&A Platform

## Context & Setup

A **Community Q&A Platform** API ([src/server.js](file:///c:/Users/jayan/OneDrive/Desktop/Daily-Tasks/Day%2010/src/server.js), [src/qaService.js](file:///c:/Users/jayan/OneDrive/Desktop/Daily-Tasks/Day%2010/src/qaService.js)) supporting **voting** (with duplicate-vote prevention), **accepted answers** (author-only), and **moderation** (`OPEN`, `LOCKED`, `HIDDEN` via `X-Moderator-Id`).

- **Start server:** `npm start` (listens on `http://127.0.0.1:4010`, configurable via `PORT`, `HOST`, `ALLOWED_ORIGIN`, `CORS_MISCONFIGURED=1`).
- **Run tests:** `npm test` (`node --test test/qa.test.js`).
- **Reproduce CORS failure & fix:** `npm run debug:cors` (`node scripts/debug-http.js`).

### Design Decisions
- **Zero external dependencies:** Uses Node.js built-in `node:http` and `node:test` so the service runs anywhere without `npm install`.
- **Explicit CORS allowlist (`ALLOWED_ORIGIN` + `Vary: Origin`):** Instead of `*`, the server echoes only the configured frontend origin (`http://localhost:5173`) and explicitly allows `PATCH` and `X-Moderator-Id` for moderation/accept-answer requests.
- **Reproducible failure toggle (`CORS_MISCONFIGURED=1`):** Lets us simulate a real-world preflight misconfiguration and inspect the exact HTTP headers before and after the fix.

---

## Request Path: Browser to Server (Community Q&A Flow)

Suppose a moderator on `http://localhost:5173` (or `https://qa.community.example`) clicks **Lock Question**, triggering `PATCH https://api.qa.community.example/api/questions/1/moderate` with header `X-Moderator-Id: mod-7`:

```mermaid
flowchart LR
    A["Browser<br/>(qa.community.example)"] -->|1. DNS Lookup| B["Resolver -> API IP"]
    B -->|2. TCP 3-Way Handshake<br/>+ TLS 1.3| C["Encrypted Socket<br/>(Keep-Alive)"]
    C -->|3. CORS Preflight<br/>OPTIONS /moderate| D["204 + Allow-Origin,<br/>Allow-Methods: PATCH,<br/>Allow-Headers: X-Moderator-Id"]
    D -->|4. Actual Request<br/>PATCH /moderate| E["200 OK<br/>status: LOCKED"]
```

1. **DNS:** The browser resolves `api.qa.community.example` (via local cache → OS resolver → recursive DNS) to the server's IP address (or `127.0.0.1` locally). If DNS fails (`NXDOMAIN`), the browser aborts before any TCP packet is sent.
2. **TCP & TLS:** The browser opens a TCP connection (SYN → SYN-ACK → ACK) on port `443` (or `4010` locally) and completes a **TLS handshake** (verifying the server certificate for `api.qa.community.example` and negotiating keys). HTTP keep-alive (`Connection: keep-alive`, `timeout=5`) reuses this socket across subsequent vote/accept requests.
3. **CORS (Cross-Origin Resource Sharing):** Because the frontend (`localhost:5173`) and API (`127.0.0.1:4010`) have different origins, and `PATCH` with custom header `X-Moderator-Id` is **not** a "simple request", the browser first sends an `OPTIONS` **preflight** request asking whether `PATCH` and `X-Moderator-Id` are permitted.
4. **HTTP Status Codes in This Q&A API:**
   - `204 No Content`: Successful CORS preflight (`OPTIONS`).
   - `201 Created`: New question (`POST /api/questions`) or answer (`POST /api/questions/:id/answers`).
   - `200 OK`: Vote recorded, answer accepted, or question moderated.
   - `401 Unauthorized`: Missing `X-Moderator-Id` on `/moderate`.
   - `403 Forbidden`: Non-author trying to accept an answer, or voting on a `LOCKED`/`HIDDEN` question.
   - `409 Conflict`: Duplicate vote (`DUPLICATE_VOTE`) from the same `voterId`.

---

## Reproduced Network/API Failure & Diagnosis

- **Failure Reproduced (`CORS_MISCONFIGURED=1` via `npm run debug:cors`):**
  When a moderator triggers `PATCH /api/questions/1/moderate` from `Origin: http://localhost:5173` with `X-Moderator-Id: mod-7`, the browser sends an `OPTIONS` preflight. Under `CORS_MISCONFIGURED=1`, the server responds with `204` but returns:
  ```text
  access-control-allow-methods: GET, POST
  access-control-allow-headers: Content-Type
  ```
  and **omits** `Access-Control-Allow-Origin`, `PATCH`, and `X-Moderator-Id`.
- **Diagnosis:** Even though the server returned `204`, the browser's CORS enforcement blocks the actual `PATCH` request (failing in DevTools with a CORS preflight error before `PATCH` is ever sent) for three reasons:
  1. Missing `Access-Control-Allow-Origin: http://localhost:5173`.
  2. `PATCH` is missing from `Access-Control-Allow-Methods`.
  3. `X-Moderator-Id` is missing from `Access-Control-Allow-Headers`.
- **Fix & Verification:**
  Updating `buildCorsHeaders` in [src/server.js](file:///c:/Users/jayan/OneDrive/Desktop/Daily-Tasks/Day%2010/src/server.js) to return `Access-Control-Allow-Origin: http://localhost:5173`, `Access-Control-Allow-Methods: GET, POST, PATCH, OPTIONS`, `Access-Control-Allow-Headers: Content-Type, Authorization, X-Moderator-Id`, and `Vary: Origin` resolved the preflight:
  - `npm test` (`node --test test/qa.test.js`): **2/2 passed** (`pass 2`, `fail 0`).
  - `npm run debug:cors`: verified broken preflight headers first, then confirmed `OPTIONS` (`204`) with all required CORS headers and `PATCH /api/questions/1/moderate` (`200`, `status: "LOCKED"`).
