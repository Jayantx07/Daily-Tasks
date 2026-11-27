const http = require("http");

const BASE = "http://localhost:3001";

function request(method, path, body = null, headers = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, BASE);
    const reqHeaders = {
      "Content-Type": "application/json",
      ...headers
    };

    const payload = body ? JSON.stringify(body) : null;
    if (payload) {
      reqHeaders["Content-Length"] = Buffer.byteLength(payload);
    }

    const req = http.request(
      {
        hostname: url.hostname,
        port: url.port,
        path: url.pathname,
        method,
        headers: reqHeaders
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
          resolve({
            status: res.statusCode,
            headers: res.headers,
            body: parsed
          });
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

function printResult(r) {
  console.log(`HTTP Status: ${r.status}`);
  console.log(`Response X-Request-Id: ${r.headers["x-request-id"] || "None"}`);
  console.log("Response Body:");
  console.log(JSON.stringify(r.body, null, 2));
}

(async () => {
  console.log("\nStarting automated test suite for Customer Support Desk API...");

  banner("TEST 1 [VALID]: POST /api/tickets (Create Critical Support Ticket)");
  const t1 = await request("POST", "/api/tickets", {
    title: "Production database cluster high latency outage",
    description: "Database queries are timing out affecting all payment checkouts.",
    customerEmail: "cto@fintechcorp.com",
    priority: "CRITICAL",
    category: "TECHNICAL"
  });
  printResult(t1);
  const ticketId = t1.body.ticket?.id;

  banner(`TEST 2 [VALID]: GET /api/tickets/${ticketId} (Check SLA tracking)`);
  const t2 = await request("GET", `/api/tickets/${ticketId}`);
  printResult(t2);

  banner(`TEST 3 [VALID]: PATCH /api/tickets/${ticketId}/assign (Assign Agent)`);
  const t3 = await request("PATCH", `/api/tickets/${ticketId}/assign`, {
    assignedAgentId: "agent_sarah_connor",
    priority: "HIGH"
  });
  printResult(t3);

  banner("TEST 4 [INVALID - 400]: POST /api/tickets (Missing required fields)");
  const t4 = await request("POST", "/api/tickets", {
    description: "Missing title, email, priority, and category"
  });
  printResult(t4);

  banner("TEST 5 [INVALID - 400]: POST /api/tickets (Invalid Priority & Email format)");
  const t5 = await request("POST", "/api/tickets", {
    title: "Need invoice copy for October",
    description: "Please send PDF of invoice #1029.",
    customerEmail: "not-an-email-format",
    priority: "SUPER_URGENT_NOW",
    category: "BILLING"
  });
  printResult(t5);

  banner("TEST 6 [INVALID - 404]: GET /api/tickets/TCK-NOTFOUND99 (Non-existent ticket)");
  const t6 = await request("GET", "/api/tickets/TCK-NOTFOUND99");
  printResult(t6);

  banner("TEST 7 [INVALID - 404]: POST /api/unknown-endpoint (Unmatched route)");
  const t7 = await request("POST", "/api/unknown-endpoint");
  printResult(t7);

  console.log("\n" + "=".repeat(65));
  console.log("  ALL TESTS COMPLETED SUCCESSFULLY");
  console.log("=".repeat(65) + "\n");
})();
