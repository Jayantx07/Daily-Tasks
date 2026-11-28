# Day 6 — Authentication & Authorization: Community Q&A Platform

## Context

A **Community Q&A Platform** (questions, community answers, peer voting, accepted answers, and content moderation).

---

## 1. Authentication & Authorization Flow

```mermaid
sequenceDiagram
    autonumber
    actor User as Client (Member / Moderator)
    participant Auth as Auth Controller
    participant DB as User & Post Store
    participant Guard as JWT & RBAC Middleware
    participant Route as Protected Q&A Handlers

    Note over User,Auth: 1. Registration & Password Hashing
    User->>Auth: POST /api/auth/register (username, email, password, role)
    Auth->>Auth: Hash password with bcrypt (10 rounds salt)
    Auth->>DB: Store user record with passwordHash
    Auth-->>User: 201 Created (user metadata, no secrets)

    Note over User,Auth: 2. JWT Issuance
    User->>Auth: POST /api/auth/login (email, password)
    Auth->>DB: Lookup user by email
    Auth->>Auth: bcrypt.compare(password, passwordHash)
    Auth->>Auth: Sign JWT with { sub, username, role, exp: "1h" }
    Auth-->>User: 200 OK (Bearer token)

    Note over User,Route: 3. Protected Request with Role/Ownership Check
    User->>Guard: PATCH /api/questions/:qId/accept-answer/:aId (Bearer token)
    Guard->>Guard: Verify JWT signature & expiration
    Guard->>Route: Pass req.user context
    alt Ownership Check: req.user.sub == question.authorId
        Route->>DB: Mark answer as accepted solution
        Route-->>User: 200 OK (Solution recorded)
    else Ownership Check Failed
        Route-->>User: 403 Forbidden ("Only the author can accept an answer")
    end
```

---

## 2. Security Decisions & Implementation Details

### Password Hashing
- **Algorithm**: `bcryptjs` with 10 salt rounds.
- Generates an adaptive, salted hash with high computational resistance against rainbow table lookups and GPU-accelerated brute forcing.

### Token Lifecycle & Expiration
- **Expiry**: `1h` (1 hour) default via JWT `exp` payload claim.
- **Payload**: Minimal claims (`sub`, `username`, `role`). Never stores sensitive attributes (passwords, emails, or PII) inside token payload.
- **Handling**: Catches `TokenExpiredError` specifically and returns standard `401 Unauthorized` prompting client to re-authenticate.

### Protected Routes & Access Matrix

| Action | Route | Required Role / Ownership | HTTP Status |
|---|---|---|:---:|
| **Ask Question** | `POST /api/questions` | Authenticated (`member` or `moderator`) | `201` |
| **Post Answer** | `POST /api/questions/:id/answers` | Authenticated (`member` or `moderator`) | `201` |
| **Vote on Post** | `POST /api/questions/:id/vote` | Authenticated (non-author, 1 vote per user) | `200` / `400` / `409` |
| **Accept Answer** | `PATCH /api/questions/:qId/accept-answer/:aId` | **Question Author Only** (`req.user.sub === authorId`) | `200` / `403` |
| **Moderate Post** | `DELETE /api/moderation/questions/:id` | **Moderator Only** (`req.user.role === 'moderator'`) | `200` / `403` |

---

## 3. Threat Note & Mitigation Strategy

| Threat Vector | Attack Scenario | Mitigation in Design |
|---|---|---|
| **Secret Leak in Git** | Accidental commit of `JWT_SECRET` in source code. | Secret loaded strictly via `process.env.JWT_SECRET`. `.env` is ignored by `.gitignore`; `.env.example` provides template only. |
| **Token Theft (XSS)** | Malicious script steals JWT from browser `localStorage`. | In production, JWTs should be transferred via **HttpOnly, Secure, SameSite=Strict cookies**, preventing client JavaScript access. |
| **Token Replay / Stolen JWT** | Attacker intercepts valid JWT and replays requests. | Short token expiration (`1h`) minimizes exposure window. Production architectures pair this with rotating refresh tokens and server-side revocation blocklists. |
| **Insecure Direct Object Reference (IDOR)** | Malicious user attempts to accept solutions on other users' questions. | **Strict Ownership Verification**: `question.authorId === req.user.sub` is checked in business logic before executing state mutation. |
| **Privilege Escalation** | Regular user modifies payload to claim role `moderator`. | Role claim is cryptographically signed inside JWT using symmetric secret; client-side tampering invalidates signature immediately. |
| **Self-Voting & Sybil Spam** | Users boosting their own reputation or voting repeatedly. | Logic rejects author voting (`question.authorId === req.user.sub`) and records unique user IDs in a `Set` to prevent double-voting (`409 Conflict`). |

---

## 4. Setup & Running

```bash
# 1. Install dependencies
npm install

# 2. Configure environment (optional, uses fallback for demo)
cp .env.example .env

# 3. Start API server
npm start

# 4. Run automated test suite
npm test
```

---

## 5. Verification Test Evidence

Running `npm test` (`node test-auth.js`):

```
Q&A Platform API listening on http://localhost:3002

Starting Community Q&A Platform Auth Verification Suite...

=================================================================
  TEST 1: Register Normal Member (Alice) & Moderator (ModDave)
=================================================================
Alice Register Status: 201
✔ Users registered successfully with salted password hashes.

=================================================================
  TEST 2: Login Authentication & JWT Token Issuance
=================================================================
✔ Alice logged in. Token: eyJhbGciOiJIUzI1NiIsInR5c...

=================================================================
  TEST 3: Invalid Password Rejection (401)
=================================================================
✔ Rejected invalid password with HTTP 401: Invalid email or password.

=================================================================
  TEST 4: Protected Route Without Token & Malformed Token (401)
=================================================================
✔ Protected routes blocked unauthenticated requests.

=================================================================
  TEST 5: Alice Posts Question, Bob Posts Answer
=================================================================
✔ Question created: q-mx067u18
✔ Bob answered question: ans-mx067u1a

=================================================================
  TEST 6: Voting & Self-Vote Prevention
=================================================================
✔ Author self-vote blocked: Authors cannot vote on their own questions.
✔ Double voting prevented with HTTP 409 Conflict.

=================================================================
  TEST 7: Ownership Check (Accepting Solution)
=================================================================
✔ Non-author acceptance rejected with 403 Forbidden: Only the author of this question can accept an answer.
✔ Question author accepted answer successfully.

=================================================================
  TEST 8: Role Check (Moderator Content Takedown)
=================================================================
✔ Standard member blocked from moderation with 403 Forbidden: Access denied. Requires one of roles: [moderator]. Your role: 'member'.
✔ Moderator successfully removed question: Question 'q-mx067u18' was taken down by moderator @mod_dave.

=================================================================
  ALL AUTHENTICATION & AUTHORIZATION TESTS PASSED (8/8)  
=================================================================
```
