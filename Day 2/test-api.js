const http = require("http");

const BASE = "http://localhost:3000";
const ALICE = "Bearer token-alice-secret";
const BOB = "Bearer token-bob-secret";

function request(method, path, body, token) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, BASE);
    const headers = { "Content-Type": "application/json" };
    if (token) headers["Authorization"] = token;

    const payload = body ? JSON.stringify(body) : null;
    if (payload) headers["Content-Length"] = Buffer.byteLength(payload);

    const req = http.request(
      { hostname: url.hostname, port: url.port, path: url.pathname, method, headers },
      (res) => {
        let data = "";
        res.on("data", (chunk) => (data += chunk));
        res.on("end", () => {
          let parsed;
          try { parsed = JSON.parse(data); } catch { parsed = data; }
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
  console.log("\n" + "=".repeat(60));
  console.log("  " + label);
  console.log("=".repeat(60));
}

function printResult(r) {
  console.log(`HTTP Status: ${r.status}`);
  console.log("Response Body:");
  console.log(JSON.stringify(r.body, null, 2));
}

(async () => {
  banner("TEST 1 — POST /api/notes  (Create note as Alice)");
  const t1 = await request("POST", "/api/notes", {
    title: "My Secret Note",
    content: "This is a top-secret message encrypted at rest.",
  }, ALICE);
  printResult(t1);

  banner("TEST 2 — POST /api/notes  (Validation Error — missing content)");
  const t2 = await request("POST", "/api/notes", {
    title: "Bad Note",
  }, ALICE);
  printResult(t2);

  banner("TEST 3 — POST /api/notes  (Unauthorized — no token)");
  const t3 = await request("POST", "/api/notes", {
    title: "Hacker",
    content: "Should fail.",
  }, null);
  printResult(t3);

  banner("TEST 4a — POST /api/notes  (Create second note for CRUD tests)");
  const t4a = await request("POST", "/api/notes", {
    title: "Update Me",
    content: "Original content before update.",
  }, ALICE);
  printResult(t4a);
  const noteId = t4a.body.id;
  console.log(`\n  >>> Captured Note ID: ${noteId}`);

  banner("TEST 4b — GET /api/notes/" + noteId + "  (Read as Alice — owner)");
  const t4b = await request("GET", `/api/notes/${noteId}`, null, ALICE);
  printResult(t4b);

  banner("TEST 4c — GET /api/notes/" + noteId + "  (Read as Bob — viewer role)");
  const t4c = await request("GET", `/api/notes/${noteId}`, null, BOB);
  printResult(t4c);

  banner("TEST 5 — PUT /api/notes/" + noteId + "  (Update as Alice — owner)");
  const t5 = await request("PUT", `/api/notes/${noteId}`, {
    title: "Updated Title",
    content: "New encrypted content after update.",
  }, ALICE);
  printResult(t5);

  banner("TEST 6 — PUT /api/notes/" + noteId + "  (Update as Bob — FORBIDDEN)");
  const t6 = await request("PUT", `/api/notes/${noteId}`, {
    content: "Bob tries to edit.",
  }, BOB);
  printResult(t6);

  banner("TEST 7 — GET /api/notes/" + noteId + "  (Verify update shows new title/content)");
  const t7 = await request("GET", `/api/notes/${noteId}`, null, ALICE);
  printResult(t7);

  banner("TEST 8 — DELETE /api/notes/" + noteId + "  (Delete as Alice)");
  const t8 = await request("DELETE", `/api/notes/${noteId}`, null, ALICE);
  printResult(t8);

  banner("TEST 9 — GET /api/notes/" + noteId + "  (Verify deletion — expect 404)");
  const t9 = await request("GET", `/api/notes/${noteId}`, null, ALICE);
  printResult(t9);

  console.log("\n" + "=".repeat(60));
  console.log("  ALL TESTS COMPLETE");
  console.log("=".repeat(60) + "\n");
})();
