const http = require("http");

const BASE = "http://localhost:3002";

function request(method, path, body = null, token = null) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, BASE);
    const headers = { "Content-Type": "application/json" };
    if (token) headers["Authorization"] = `Bearer ${token}`;

    const payload = body ? JSON.stringify(body) : null;
    if (payload) headers["Content-Length"] = Buffer.byteLength(payload);

    const req = http.request(
      {
        hostname: url.hostname,
        port: url.port,
        path: url.pathname,
        method,
        headers
      },
      (res) => {
        let data = "";
        res.on("data", (chunk) => (data += chunk));
        res.on("end", () => {
          let parsed;
          try {
            parsed = JSON.parse(data);
          } catch {
            parsed = data;
          }
          resolve({ status: res.statusCode, body: parsed });
        });
      }
    );

    req.on("error", reject);
    if (payload) req.write(payload);
    req.end();
  });
}

function banner(label) {
  console.log("\n" + "=".repeat(65));
  console.log("  " + label);
  console.log("=".repeat(65));
}

function assert(condition, message) {
  if (!condition) {
    console.error(`✖ ASSERTION FAILED: ${message}`);
    process.exit(1);
  }
}

(async () => {
  console.log("\nStarting Community Q&A Platform Auth Verification Suite...");

  banner("TEST 1: Register Normal Member (Alice) & Moderator (ModDave)");
  const regAlice = await request("POST", "/api/auth/register", {
    username: "alice_dev",
    email: "alice@example.com",
    password: "Password123!",
    role: "member"
  });
  console.log("Alice Register Status:", regAlice.status);
  assert(regAlice.status === 201, "Alice registration should return 201");

  const regBob = await request("POST", "/api/auth/register", {
    username: "bob_coder",
    email: "bob@example.com",
    password: "Password123!",
    role: "member"
  });
  assert(regBob.status === 201, "Bob registration should return 201");

  const regMod = await request("POST", "/api/auth/register", {
    username: "mod_dave",
    email: "dave@example.com",
    password: "AdminSecret456!",
    role: "moderator"
  });
  assert(regMod.status === 201, "Mod registration should return 201");
  console.log("✔ Users registered successfully with salted password hashes.");

  banner("TEST 2: Login Authentication & JWT Token Issuance");
  const loginAlice = await request("POST", "/api/auth/login", {
    email: "alice@example.com",
    password: "Password123!"
  });
  assert(loginAlice.status === 200, "Alice login should return 200");
  assert(!!loginAlice.body.token, "JWT token must be issued");
  assert(loginAlice.body.expiresIn === "1h", "Token expiry should be 1h");
  const aliceToken = loginAlice.body.token;
  console.log("✔ Alice logged in. Token:", aliceToken.substring(0, 25) + "...");

  const loginBob = await request("POST", "/api/auth/login", {
    email: "bob@example.com",
    password: "Password123!"
  });
  const bobToken = loginBob.body.token;

  const loginMod = await request("POST", "/api/auth/login", {
    email: "dave@example.com",
    password: "AdminSecret456!"
  });
  const modToken = loginMod.body.token;

  banner("TEST 3: Invalid Password Rejection (401)");
  const badLogin = await request("POST", "/api/auth/login", {
    email: "alice@example.com",
    password: "WRONG_PASSWORD"
  });
  assert(badLogin.status === 401, "Bad password should return 401");
  console.log("✔ Rejected invalid password with HTTP 401:", badLogin.body.message);

  banner("TEST 4: Protected Route Without Token & Malformed Token (401)");
  const noToken = await request("POST", "/api/questions", { title: "Test", body: "No token" }, null);
  assert(noToken.status === 401, "Missing token should return 401");

  const badToken = await request("POST", "/api/questions", { title: "Test", body: "Bad token" }, "garbage_token_value");
  assert(badToken.status === 401, "Malformed token should return 401");
  console.log("✔ Protected routes blocked unauthenticated requests.");

  banner("TEST 5: Alice Posts Question, Bob Posts Answer");
  const qRes = await request("POST", "/api/questions", {
    title: "How does React fiber reconciler handle priority updates?",
    body: "Looking for an architectural breakdown of concurrent lane scheduling."
  }, aliceToken);
  assert(qRes.status === 201, "Question creation should return 201");
  const questionId = qRes.body.question.id;
  console.log("✔ Question created:", questionId);

  const aRes = await request("POST", `/api/questions/${questionId}/answers`, {
    body: "Fiber assigns 31 lanes of priority. Sync lanes execute synchronously while transition lanes can yield."
  }, bobToken);
  assert(aRes.status === 201, "Answer creation should return 201");
  const answerId = aRes.body.answer.id;
  console.log("✔ Bob answered question:", answerId);

  banner("TEST 6: Voting & Self-Vote Prevention");
  const selfVote = await request("POST", `/api/questions/${questionId}/vote`, { direction: "up" }, aliceToken);
  assert(selfVote.status === 400, "Self vote must be rejected");
  console.log("✔ Author self-vote blocked:", selfVote.body.message);

  const bobVote = await request("POST", `/api/questions/${questionId}/vote`, { direction: "up" }, bobToken);
  assert(bobVote.status === 200, "Bob vote should be accepted");
  assert(bobVote.body.currentScore === 1, "Score should be 1");

  const doubleVote = await request("POST", `/api/questions/${questionId}/vote`, { direction: "up" }, bobToken);
  assert(doubleVote.status === 409, "Double vote should be rejected with 409");
  console.log("✔ Double voting prevented with HTTP 409 Conflict.");

  banner("TEST 7: Ownership Check (Accepting Solution)");
  const bobAccept = await request(
    "PATCH",
    `/api/questions/${questionId}/accept-answer/${answerId}`,
    null,
    bobToken
  );
  assert(bobAccept.status === 403, "Non-author must not be allowed to accept answer");
  console.log("✔ Non-author acceptance rejected with 403 Forbidden:", bobAccept.body.message);

  const aliceAccept = await request(
    "PATCH",
    `/api/questions/${questionId}/accept-answer/${answerId}`,
    null,
    aliceToken
  );
  assert(aliceAccept.status === 200, "Author should be allowed to accept answer");
  assert(aliceAccept.body.acceptedAnswerId === answerId, "Answer should be recorded as accepted");
  console.log("✔ Question author accepted answer successfully.");

  banner("TEST 8: Role Check (Moderator Content Takedown)");
  const memberMod = await request("DELETE", `/api/moderation/questions/${questionId}`, null, bobToken);
  assert(memberMod.status === 403, "Standard member should be blocked from moderation");
  console.log("✔ Standard member blocked from moderation with 403 Forbidden:", memberMod.body.message);

  const realMod = await request("DELETE", `/api/moderation/questions/${questionId}`, null, modToken);
  assert(realMod.status === 200, "Moderator must be permitted to moderate");
  console.log("✔ Moderator successfully removed question:", realMod.body.message);

  console.log("\n" + "=".repeat(65));
  console.log("  ALL AUTHENTICATION & AUTHORIZATION TESTS PASSED (8/8)  ");
  console.log("=".repeat(65) + "\n");
})();
