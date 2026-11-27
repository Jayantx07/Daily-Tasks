# Day 2 — REST API Design: Secure Notes App

## Context

A **Secure Notes** application where note content is **encrypted at rest** using AES-256-GCM and access is controlled via **Bearer token authentication** with role-based permissions (owner vs. viewer).

---

## Architecture Overview

```mermaid
flowchart LR
    Client["Client (curl / Postman)"]
    Auth["Auth Middleware"]
    API["REST Endpoints"]
    Crypto["AES-256-GCM Encrypt/Decrypt"]
    Store["In-Memory Store"]

    Client -->|"Authorization: Bearer <token>"| Auth
    Auth -->|"req.user attached"| API
    API -->|"encrypt on write"| Crypto
    API -->|"decrypt on read"| Crypto
    Crypto --> Store
```

### Encryption Details

| Property       | Value                        |
|----------------|------------------------------|
| Algorithm      | AES-256-GCM                  |
| Key size       | 256 bits (random per server start) |
| IV size        | 96 bits (random per note)    |
| Auth tag       | 128 bits (GCM integrity)     |

### Access Control

| Token                 | User    | Role    | Can Create | Can Read | Can Update | Can Delete |
|-----------------------|---------|---------|:----------:|:--------:|:----------:|:----------:|
| `token-alice-secret`  | alice   | owner   | ✅          | ✅        | ✅ (own)    | ✅ (own)    |
| `token-bob-secret`    | bob     | viewer  | ✅          | ✅        | ❌          | ❌          |

---

## Endpoint Definitions

### 1. `POST /api/notes` — Create an Encrypted Note

| Field           | Value                                    |
|-----------------|------------------------------------------|
| **Method**      | `POST`                                   |
| **Path**        | `/api/notes`                             |
| **Auth**        | Required — `Authorization: Bearer <token>` |

**Request JSON:**
```json
{
  "title": "My Secret Note",
  "content": "This is a top-secret message encrypted at rest."
}
```

**Validation Rules:**
- `title` — required, string, non-empty, max 200 chars
- `content` — required, string, non-empty, max 10,000 chars

**Success Response — `201 Created`:**
```json
{
  "id": "59f27cb6-1168-4917-b174-b5cd1ae0fa1e",
  "title": "My Secret Note",
  "owner": "alice",
  "createdAt": "2026-11-27T09:40:47.119Z",
  "updatedAt": "2026-11-27T09:40:47.119Z",
  "_meta": { "encrypted": true, "algorithm": "aes-256-gcm" }
}
```

> [!NOTE]
> The response intentionally **does not return the content** — only metadata confirming encryption. The client must issue a GET to retrieve and decrypt.

**Error Response — `400 Bad Request` (missing content):**
```json
{
  "error": "Validation Error",
  "message": "Field 'content' is required and must be a non-empty string."
}
```

---

### 2. `GET /api/notes/:id` — Retrieve & Decrypt a Note

| Field           | Value                                    |
|-----------------|------------------------------------------|
| **Method**      | `GET`                                    |
| **Path**        | `/api/notes/:id`                         |
| **Auth**        | Required — owner or viewer               |

**Success Response — `200 OK`:**
```json
{
  "id": "a3b399e0-fa87-4db6-a075-0c22e97a8ce0",
  "title": "Update Me",
  "content": "Original content before update.",
  "owner": "alice",
  "createdAt": "2026-11-27T09:40:47.142Z",
  "updatedAt": "2026-11-27T09:40:47.142Z"
}
```

**Status Codes:**

| Code | Condition                        |
|------|----------------------------------|
| 200  | Note found and decrypted         |
| 401  | Missing / invalid token          |
| 403  | Authenticated but no permission  |
| 404  | Note ID does not exist           |

---

### 3. `PUT /api/notes/:id` — Update an Encrypted Note

| Field           | Value                                    |
|-----------------|------------------------------------------|
| **Method**      | `PUT`                                    |
| **Path**        | `/api/notes/:id`                         |
| **Auth**        | Required — **owner only**                |

**Request JSON (partial updates allowed):**
```json
{
  "title": "Updated Title",
  "content": "New encrypted content after update."
}
```

**Validation Rules:**
- At least one of `title` or `content` must be provided
- Same length limits as POST

**Success Response — `200 OK`:**
```json
{
  "id": "a3b399e0-fa87-4db6-a075-0c22e97a8ce0",
  "title": "Updated Title",
  "owner": "alice",
  "createdAt": "2026-11-27T09:40:47.142Z",
  "updatedAt": "2026-11-27T09:40:47.151Z",
  "_meta": { "encrypted": true, "algorithm": "aes-256-gcm" }
}
```

**Error Response — `403 Forbidden` (viewer tries to edit):**
```json
{
  "error": "Forbidden",
  "message": "Only the note owner can update this note."
}
```

---

### 4. `DELETE /api/notes/:id` — Delete a Note

| Field           | Value                                    |
|-----------------|------------------------------------------|
| **Method**      | `DELETE`                                 |
| **Path**        | `/api/notes/:id`                         |
| **Auth**        | Required — **owner only**                |

**Success Response — `200 OK`:**
```json
{
  "message": "Note deleted successfully.",
  "deletedId": "a3b399e0-fa87-4db6-a075-0c22e97a8ce0"
}
```

**Status Codes:**

| Code | Condition                            |
|------|--------------------------------------|
| 200  | Note deleted                         |
| 401  | Missing / invalid token              |
| 403  | Authenticated but not the owner      |
| 404  | Note ID does not exist               |

---

## Complete Status Code Summary

| Code | Meaning                | Used In                  |
|------|------------------------|--------------------------|
| 200  | OK                     | GET, PUT, DELETE success  |
| 201  | Created                | POST success              |
| 400  | Bad Request            | Validation failures       |
| 401  | Unauthorized           | Missing or invalid token  |
| 403  | Forbidden              | Role-based access denied  |
| 404  | Not Found              | Invalid note ID           |

---

## Test Evidence (Full Output)

All tests were run by starting the server (`node server.js`) and executing `node test-api.js` which makes HTTP requests against `localhost:3000`.

```
============================================================
  TEST 1 — POST /api/notes  (Create note as Alice)
============================================================
HTTP Status: 201
Response Body:
{
  "id": "59f27cb6-1168-4917-b174-b5cd1ae0fa1e",
  "title": "My Secret Note",
  "owner": "alice",
  "createdAt": "2026-11-27T09:40:47.119Z",
  "updatedAt": "2026-11-27T09:40:47.119Z",
  "_meta": {
    "encrypted": true,
    "algorithm": "aes-256-gcm"
  }
}

============================================================
  TEST 2 — POST /api/notes  (Validation Error — missing content)
============================================================
HTTP Status: 400
Response Body:
{
  "error": "Validation Error",
  "message": "Field 'content' is required and must be a non-empty string."
}

============================================================
  TEST 3 — POST /api/notes  (Unauthorized — no token)
============================================================
HTTP Status: 401
Response Body:
{
  "error": "Unauthorized",
  "message": "Missing or malformed Authorization header. Use: Bearer <token>"
}

============================================================
  TEST 4a — POST /api/notes  (Create second note for CRUD tests)
============================================================
HTTP Status: 201
Response Body:
{
  "id": "a3b399e0-fa87-4db6-a075-0c22e97a8ce0",
  "title": "Update Me",
  "owner": "alice",
  "createdAt": "2026-11-27T09:40:47.142Z",
  "updatedAt": "2026-11-27T09:40:47.142Z",
  "_meta": {
    "encrypted": true,
    "algorithm": "aes-256-gcm"
  }
}

  >>> Captured Note ID: a3b399e0-fa87-4db6-a075-0c22e97a8ce0

============================================================
  TEST 4b — GET /api/notes/a3b399e0-...  (Read as Alice — owner)
============================================================
HTTP Status: 200
Response Body:
{
  "id": "a3b399e0-fa87-4db6-a075-0c22e97a8ce0",
  "title": "Update Me",
  "content": "Original content before update.",
  "owner": "alice",
  "createdAt": "2026-11-27T09:40:47.142Z",
  "updatedAt": "2026-11-27T09:40:47.142Z"
}

============================================================
  TEST 4c — GET /api/notes/a3b399e0-...  (Read as Bob — viewer role)
============================================================
HTTP Status: 200
Response Body:
{
  "id": "a3b399e0-fa87-4db6-a075-0c22e97a8ce0",
  "title": "Update Me",
  "content": "Original content before update.",
  "owner": "alice",
  "createdAt": "2026-11-27T09:40:47.142Z",
  "updatedAt": "2026-11-27T09:40:47.142Z"
}

============================================================
  TEST 5 — PUT /api/notes/a3b399e0-...  (Update as Alice — owner)
============================================================
HTTP Status: 200
Response Body:
{
  "id": "a3b399e0-fa87-4db6-a075-0c22e97a8ce0",
  "title": "Updated Title",
  "owner": "alice",
  "createdAt": "2026-11-27T09:40:47.142Z",
  "updatedAt": "2026-11-27T09:40:47.151Z",
  "_meta": {
    "encrypted": true,
    "algorithm": "aes-256-gcm"
  }
}

============================================================
  TEST 6 — PUT /api/notes/a3b399e0-...  (Update as Bob — FORBIDDEN)
============================================================
HTTP Status: 403
Response Body:
{
  "error": "Forbidden",
  "message": "Only the note owner can update this note."
}

============================================================
  TEST 7 — GET /api/notes/a3b399e0-...  (Verify update)
============================================================
HTTP Status: 200
Response Body:
{
  "id": "a3b399e0-fa87-4db6-a075-0c22e97a8ce0",
  "title": "Updated Title",
  "content": "New encrypted content after update.",
  "owner": "alice",
  "createdAt": "2026-11-27T09:40:47.142Z",
  "updatedAt": "2026-11-27T09:40:47.151Z"
}

============================================================
  TEST 8 — DELETE /api/notes/a3b399e0-...  (Delete as Alice)
============================================================
HTTP Status: 200
Response Body:
{
  "message": "Note deleted successfully.",
  "deletedId": "a3b399e0-fa87-4db6-a075-0c22e97a8ce0"
}

============================================================
  TEST 9 — GET /api/notes/a3b399e0-...  (Verify deletion — 404)
============================================================
HTTP Status: 404
Response Body:
{
  "error": "Not Found",
  "message": "Note with id 'a3b399e0-fa87-4db6-a075-0c22e97a8ce0' does not exist."
}

============================================================
  ALL TESTS COMPLETE
============================================================
```

> [!IMPORTANT]
> **All 9 test cases pass** — covering every endpoint, authentication, authorization (owner vs. viewer), validation, and the full create → read → update → verify → delete → verify-404 lifecycle.

---

## Design Trade-off: Server-Side vs. Client-Side Encryption

### Choice Made: **Server-side encryption** (encrypt/decrypt on the API server)

| Dimension             | Server-side (chosen)                             | Client-side (alternative)                        |
|-----------------------|--------------------------------------------------|--------------------------------------------------|
| **Security**          | Server holds the key — trusts the server         | Client holds the key — zero-knowledge server     |
| **Simplicity**        | ✅ Simpler API, standard REST                     | ❌ Client must manage keys, more complex flow     |
| **Search / Filter**   | ✅ Server can decrypt and search content           | ❌ Impossible without homomorphic encryption      |
| **Key management**    | ❌ Single point of compromise                     | ✅ Compromise of server doesn't leak content      |
| **Compliance**        | Meets encryption-at-rest requirements            | Stronger for privacy regulations (GDPR, HIPAA)   |

**Why server-side?** For this assignment, server-side encryption is the pragmatic choice — it demonstrates AES-256-GCM clearly while keeping the REST contract simple and testable. In a production zero-trust scenario you'd push encryption to the client and store only opaque blobs, trading off searchability for maximum privacy.

---

## Project Files

| File                                                                | Purpose                              |
|---------------------------------------------------------------------|--------------------------------------|
| [server.js](file:///c:/Users/jayan/OneDrive/Desktop/Daily-Tasks/Day%202/server.js) | Express REST API with encryption     |
| [test-api.js](file:///c:/Users/jayan/OneDrive/Desktop/Daily-Tasks/Day%202/test-api.js) | Automated test script (9 test cases) |
| [package.json](file:///c:/Users/jayan/OneDrive/Desktop/Daily-Tasks/Day%202/package.json) | Node.js project manifest             |

## How to Run

```bash
# Install dependencies
npm install

# Start the server
node server.js

# In another terminal, run the tests
node test-api.js
```
