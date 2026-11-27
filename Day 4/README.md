# Day 4 — Express Middleware & Validation: Customer Support Desk

## Context

A **Customer Support Desk** system managing support tickets with automated SLA (Service Level Agreement) deadline computation based on ticket priority (`CRITICAL`, `HIGH`, `MEDIUM`, `LOW`), ticket assignment to support agents, and lifecycle tracking.

---

## 1. Middleware Pipeline Architecture

The application implements a layered Express pipeline where every request flows through request tracking, telemetry logging, input validation, and business logic before hitting centralized error handling.

```mermaid
sequenceDiagram
    autonumber
    actor Client as Support Client / Dashboard
    participant ReqId as RequestId Middleware
    participant Logger as RequestLogger Middleware
    participant Val as Validation Middleware
    participant Route as Ticket Route / SLA Logic
    participant Err as Centralized Error Handler

    Client->>ReqId: HTTP Request (e.g. POST /api/tickets)
    ReqId->>ReqId: Extract or Generate X-Request-Id (UUIDv4)
    ReqId->>Logger: Pass (req.id set)
    Logger->>Logger: Record start time & log incoming request
    Logger->>Val: Pass
    alt Validation Failure
        Val-->>Err: next(new ValidationError(details))
        Err-->>Client: HTTP 400 Bad Request (JSON with RequestId & Field Errors)
    else Validation Success
        Val->>Route: Pass validated payload
        Route->>Route: Compute SLA deadline & persist ticket
        Route-->>Client: HTTP 201 Created (JSON with SLA & RequestId)
    end
    Logger->>Logger: Capture 'finish' event -> Log latency & status code
```

---

## 2. Implemented Components

### Custom Middleware 1: Request ID Injection (`requestIdMiddleware`)
- Inspects incoming `X-Request-Id` header (e.g., from an upstream reverse proxy or API Gateway).
- If absent, generates an RFC 4122 UUIDv4 via `uuid`.
- Attaches `req.id = requestId` and sets the outgoing `X-Request-Id` response header for distributed request tracing.

### Custom Middleware 2: Structured Context Logger (`requestLoggerMiddleware`)
- Emits structured logs tagging every request with `[REQ <requestId>]`.
- Listens to Node's `res.on("finish")` to calculate exact request processing duration in milliseconds and log HTTP status codes.

### Input Validation Middleware (`validateCreateTicket` & `validateAssignment`)
- Validates field presence, types, string length bounds, and email regex formatting.
- Validates priority against allowed enum: `CRITICAL`, `HIGH`, `MEDIUM`, `LOW`.
- Validates category against allowed enum: `TECHNICAL`, `BILLING`, `FEATURE_REQUEST`, `ACCOUNT`.
- If invalid, aggregates **all** field failures and passes a `ValidationError` to `next(err)`.

### Domain Logic: Priority-Driven SLA Matrix

| Priority   | Target Resolution Window | Computed Deadline Formula             |
|------------|:------------------------:|---------------------------------------|
| `CRITICAL` | **1 Hour**               | `createdAt + 1h`                      |
| `HIGH`     | **4 Hours**              | `createdAt + 4h`                      |
| `MEDIUM`   | **24 Hours**             | `createdAt + 24h`                     |
| `LOW`      | **72 Hours**             | `createdAt + 72h`                     |

- When priority is updated via `PATCH /api/tickets/:id/assign`, the SLA target and remaining minutes are automatically recalculated.

### Centralized Error Handling Middleware (`errorHandler`)
- Standardizes all application errors into a predictable JSON schema:
  - `400 Bad Request`: Validation and JSON parsing errors with specific field error details.
  - `404 Not Found`: Missing resources or unmatched routes.
  - `500 Internal Server Error`: Unhandled operational exceptions.
- Always returns the correlating `requestId` and ISO timestamp so clients can quote the request ID when seeking support.

---

## 3. API Examples

### Example A: Valid Request (`POST /api/tickets`)

**Request:**
```http
POST /api/tickets HTTP/1.1
Host: localhost:3001
Content-Type: application/json

{
  "title": "Production database cluster high latency outage",
  "description": "Database queries are timing out affecting all payment checkouts.",
  "customerEmail": "cto@fintechcorp.com",
  "priority": "CRITICAL",
  "category": "TECHNICAL"
}
```

**Response (`201 Created`):**
```json
{
  "message": "Support ticket created successfully",
  "ticket": {
    "id": "TCK-30321B6E",
    "title": "Production database cluster high latency outage",
    "description": "Database queries are timing out affecting all payment checkouts.",
    "customerEmail": "cto@fintechcorp.com",
    "priority": "CRITICAL",
    "category": "TECHNICAL",
    "status": "OPEN",
    "assignedAgentId": null,
    "sla": {
      "targetResolutionHours": 1,
      "deadline": "2026-11-27T10:49:56.200Z"
    },
    "createdAt": "2026-11-27T09:49:56.200Z",
    "updatedAt": "2026-11-27T09:49:56.200Z",
    "slaStatus": {
      "minutesRemaining": 60,
      "isSlaBreached": false
    }
  }
}
```

---

### Example B: Invalid Request (`POST /api/tickets` with Bad Enum & Email)

**Request:**
```http
POST /api/tickets HTTP/1.1
Host: localhost:3001
Content-Type: application/json

{
  "title": "Need invoice copy for October",
  "description": "Please send PDF of invoice #1029.",
  "customerEmail": "not-an-email-format",
  "priority": "SUPER_URGENT_NOW",
  "category": "BILLING"
}
```

**Response (`400 Bad Request`):**
```json
{
  "error": "Validation Error",
  "message": "Request validation failed",
  "requestId": "784220ab-234c-4604-b99a-1b423a475519",
  "details": [
    {
      "field": "customerEmail",
      "message": "Field 'customerEmail' is required and must be a valid email format."
    },
    {
      "field": "priority",
      "message": "Invalid priority 'SUPER_URGENT_NOW'. Allowed values: CRITICAL, HIGH, MEDIUM, LOW."
    }
  ],
  "timestamp": "2026-11-27T09:49:56.229Z"
}
```

---

## 4. Verification Evidence & Test Execution

Run the automated test suite with:
```bash
npm test
# or
node test-requests.js
```

### Full Verified Terminal Output:

```
===========================================================
Customer Support Desk API listening on http://localhost:3001
Available priorities: CRITICAL, HIGH, MEDIUM, LOW
SLA Matrix: Critical: 1h | High: 4h | Medium: 24h | Low: 72h
===========================================================

Starting automated test suite for Customer Support Desk API...

=================================================================
  TEST 1 [VALID]: POST /api/tickets (Create Critical Support Ticket)
=================================================================
[REQ d44bc82b-2385-4198-89da-5a908868d94b] --> POST /api/tickets
[RES d44bc82b-2385-4198-89da-5a908868d94b] <-- POST /api/tickets | Status: 201 | Duration: 10ms
HTTP Status: 201
Response X-Request-Id: d44bc82b-2385-4198-89da-5a908868d94b
Response Body:
{
  "message": "Support ticket created successfully",
  "ticket": {
    "id": "TCK-30321B6E",
    "title": "Production database cluster high latency outage",
    "description": "Database queries are timing out affecting all payment checkouts.",
    "customerEmail": "cto@fintechcorp.com",
    "priority": "CRITICAL",
    "category": "TECHNICAL",
    "status": "OPEN",
    "assignedAgentId": null,
    "sla": {
      "targetResolutionHours": 1,
      "deadline": "2026-11-27T10:49:56.200Z"
    },
    "createdAt": "2026-11-27T09:49:56.200Z",
    "updatedAt": "2026-11-27T09:49:56.200Z",
    "slaStatus": {
      "minutesRemaining": 60,
      "isSlaBreached": false
    }
  }
}

=================================================================
  TEST 2 [VALID]: GET /api/tickets/TCK-30321B6E (Check SLA tracking)
=================================================================
[REQ c238791f-f944-4dcb-99f1-eebf05ce04ff] --> GET /api/tickets/TCK-30321B6E
[RES c238791f-f944-4dcb-99f1-eebf05ce04ff] <-- GET /api/tickets/TCK-30321B6E | Status: 200 | Duration: 2ms
HTTP Status: 200
Response X-Request-Id: c238791f-f944-4dcb-99f1-eebf05ce04ff
Response Body:
{
  "ticket": {
    "id": "TCK-30321B6E",
    "title": "Production database cluster high latency outage",
    "description": "Database queries are timing out affecting all payment checkouts.",
    "customerEmail": "cto@fintechcorp.com",
    "priority": "CRITICAL",
    "category": "TECHNICAL",
    "status": "OPEN",
    "assignedAgentId": null,
    "sla": {
      "targetResolutionHours": 1,
      "deadline": "2026-11-27T10:49:56.200Z"
    },
    "createdAt": "2026-11-27T09:49:56.200Z",
    "updatedAt": "2026-11-27T09:49:56.200Z",
    "slaStatus": {
      "minutesRemaining": 60,
      "isSlaBreached": false,
      "deadline": "2026-11-27T10:49:56.200Z"
    }
  }
}

=================================================================
  TEST 3 [VALID]: PATCH /api/tickets/TCK-30321B6E/assign (Assign Agent)
=================================================================
[REQ efe04db5-08f8-4863-a8f0-31e092a3e7d0] --> PATCH /api/tickets/TCK-30321B6E/assign
[RES efe04db5-08f8-4863-a8f0-31e092a3e7d0] <-- PATCH /api/tickets/TCK-30321B6E/assign | Status: 200 | Duration: 1ms
HTTP Status: 200
Response X-Request-Id: efe04db5-08f8-4863-a8f0-31e092a3e7d0
Response Body:
{
  "message": "Ticket assigned successfully",
  "ticket": {
    "id": "TCK-30321B6E",
    "title": "Production database cluster high latency outage",
    "description": "Database queries are timing out affecting all payment checkouts.",
    "customerEmail": "cto@fintechcorp.com",
    "priority": "HIGH",
    "category": "TECHNICAL",
    "status": "IN_PROGRESS",
    "assignedAgentId": "agent_sarah_connor",
    "sla": {
      "targetResolutionHours": 4,
      "deadline": "2026-11-27T13:49:56.200Z"
    },
    "createdAt": "2026-11-27T09:49:56.200Z",
    "updatedAt": "2026-11-27T09:49:56.221Z",
    "slaStatus": {
      "minutesRemaining": 240,
      "isSlaBreached": false
    }
  }
}

=================================================================
  TEST 4 [INVALID - 400]: POST /api/tickets (Missing required fields)
=================================================================
[REQ e354133e-b680-4b1b-8aee-2b7b06c1ec17] --> POST /api/tickets
[WARN e354133e-b680-4b1b-8aee-2b7b06c1ec17] Handled client error (400): Request validation failed
[RES e354133e-b680-4b1b-8aee-2b7b06c1ec17] <-- POST /api/tickets | Status: 400 | Duration: 2ms
HTTP Status: 400
Response X-Request-Id: e354133e-b680-4b1b-8aee-2b7b06c1ec17
Response Body:
{
  "error": "Validation Error",
  "message": "Request validation failed",
  "requestId": "e354133e-b680-4b1b-8aee-2b7b06c1ec17",
  "details": [
    {
      "field": "title",
      "message": "Field 'title' is required and must be a non-empty string."
    },
    {
      "field": "customerEmail",
      "message": "Field 'customerEmail' is required and must be a valid email format."
    },
    {
      "field": "priority",
      "message": "Field 'priority' is required. Must be one of: CRITICAL, HIGH, MEDIUM, LOW."
    },
    {
      "field": "category",
      "message": "Field 'category' is required. Must be one of: TECHNICAL, BILLING, FEATURE_REQUEST, ACCOUNT."
    }
  ],
  "timestamp": "2026-11-27T09:49:56.225Z"
}

=================================================================
  TEST 5 [INVALID - 400]: POST /api/tickets (Invalid Priority & Email format)
=================================================================
[REQ 784220ab-234c-4604-b99a-1b423a475519] --> POST /api/tickets
[WARN 784220ab-234c-4604-b99a-1b423a475519] Handled client error (400): Request validation failed
[RES 784220ab-234c-4604-b99a-1b423a475519] <-- POST /api/tickets | Status: 400 | Duration: 1ms
HTTP Status: 400
Response X-Request-Id: 784220ab-234c-4604-b99a-1b423a475519
Response Body:
{
  "error": "Validation Error",
  "message": "Request validation failed",
  "requestId": "784220ab-234c-4604-b99a-1b423a475519",
  "details": [
    {
      "field": "customerEmail",
      "message": "Field 'customerEmail' is required and must be a valid email format."
    },
    {
      "field": "priority",
      "message": "Invalid priority 'SUPER_URGENT_NOW'. Allowed values: CRITICAL, HIGH, MEDIUM, LOW."
    }
  ],
  "timestamp": "2026-11-27T09:49:56.229Z"
}

=================================================================
  TEST 6 [INVALID - 404]: GET /api/tickets/TCK-NOTFOUND99 (Non-existent ticket)
=================================================================
[REQ b889eda3-47fd-44a7-8cbb-16f13f1cbf74] --> GET /api/tickets/TCK-NOTFOUND99
[WARN b889eda3-47fd-44a7-8cbb-16f13f1cbf74] Handled client error (404): Ticket with ID 'TCK-NOTFOUND99' not found
[RES b889eda3-47fd-44a7-8cbb-16f13f1cbf74] <-- GET /api/tickets/TCK-NOTFOUND99 | Status: 404 | Duration: 1ms
HTTP Status: 404
Response X-Request-Id: b889eda3-47fd-44a7-8cbb-16f13f1cbf74
Response Body:
{
  "error": "Not Found",
  "message": "Ticket with ID 'TCK-NOTFOUND99' not found",
  "requestId": "b889eda3-47fd-44a7-8cbb-16f13f1cbf74",
  "timestamp": "2026-11-27T09:49:56.231Z"
}

=================================================================
  TEST 7 [INVALID - 404]: POST /api/unknown-endpoint (Unmatched route)
=================================================================
[REQ 8cb2148e-92c1-4e12-8f01-9d4273598167] --> POST /api/unknown-endpoint
[WARN 8cb2148e-92c1-4e12-8f01-9d4273598167] Handled client error (404): Route POST /api/unknown-endpoint not found
[RES 8cb2148e-92c1-4e12-8f01-9d4273598167] <-- POST /api/unknown-endpoint | Status: 404 | Duration: 0ms
HTTP Status: 404
Response X-Request-Id: 8cb2148e-92c1-4e12-8f01-9d4273598167
Response Body:
{
  "error": "Not Found",
  "message": "Route POST /api/unknown-endpoint not found",
  "requestId": "8cb2148e-92c1-4e12-8f01-9d4273598167",
  "timestamp": "2026-11-27T09:49:56.234Z"
}

=================================================================
  ALL TESTS COMPLETED SUCCESSFULLY
=================================================================
```

---

## 5. File Manifest in `Day 4`

- [`server.js`](file:///c:/Users/jayan/OneDrive/Desktop/Daily-Tasks/Day%204/server.js) — Complete Express server with custom middleware, validation, SLA calculations, and centralized error handling.
- [`test-requests.js`](file:///c:/Users/jayan/OneDrive/Desktop/Daily-Tasks/Day%204/test-requests.js) — Automated HTTP test script covering valid requests, validation errors, and 404 handlers.
- [`package.json`](file:///c:/Users/jayan/OneDrive/Desktop/Daily-Tasks/Day%204/package.json) — Dependencies manifest (`express`, `uuid`).
- [`README.md`](file:///c:/Users/jayan/OneDrive/Desktop/Daily-Tasks/Day%204/README.md) — Documentation, mermaid sequence diagram, and execution verification logs.
