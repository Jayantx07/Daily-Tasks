const test = require('node:test');
const assert = require('node:assert/strict');
const {
  getSlaMinutes,
  calculateSlaDeadline,
  isSlaBreached,
} = require('../src/sla');
const { createApp } = require('../src/app');

test('SLA minutes match support tier policy', () => {
  assert.equal(getSlaMinutes('URGENT'), 15);
  assert.equal(getSlaMinutes('HIGH'), 60);
  assert.equal(getSlaMinutes('MEDIUM'), 240);
  assert.equal(getSlaMinutes('LOW'), 1440);
});

test('calculateSlaDeadline adds expected minutes for URGENT ticket', () => {
  const createdAt = new Date('2026-12-01T10:00:00.000Z');
  const due = calculateSlaDeadline('URGENT', createdAt);
  assert.equal(due.toISOString(), '2026-12-01T10:15:00.000Z');
});

test('isSlaBreached flags overdue open tickets but exempts resolved tickets', () => {
  const ticket = {
    status: 'IN_PROGRESS',
    slaDueAt: '2026-12-01T10:15:00.000Z',
  };
  const afterDeadline = new Date('2026-12-01T10:20:00.000Z');
  assert.equal(isSlaBreached(ticket, afterDeadline), true);

  const resolvedTicket = { ...ticket, status: 'RESOLVED' };
  assert.equal(isSlaBreached(resolvedTicket, afterDeadline), false);
});

test('API creates ticket, assigns agent, and tracks SLA', async () => {
  const app = createApp();
  const server = app.listen(0);
  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. Create URGENT ticket
    const createRes = await fetch(`${baseUrl}/api/tickets`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        subject: 'Checkout payment gateway 500 error',
        customerEmail: 'ops@acme.example',
        priority: 'URGENT',
      }),
    });
    assert.equal(createRes.status, 201);
    const created = await createRes.json();
    assert.equal(created.priority, 'URGENT');
    assert.equal(created.status, 'OPEN');

    const diffMinutes = Math.round(
      (new Date(created.slaDueAt) - new Date(created.createdAt)) / 60000
    );
    assert.equal(diffMinutes, 15);

    // 2. Assign ticket to agent
    const assignRes = await fetch(`${baseUrl}/api/tickets/${created.id}/assign`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ agentId: 'agent-maya' }),
    });
    assert.equal(assignRes.status, 200);
    const assigned = await assignRes.json();
    assert.equal(assigned.assignedAgent, 'agent-maya');
    assert.equal(assigned.status, 'IN_PROGRESS');

    // 3. Reject invalid priority
    const badRes = await fetch(`${baseUrl}/api/tickets`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        subject: 'Invalid priority test',
        customerEmail: 'user@acme.example',
        priority: 'SUPER_CRITICAL',
      }),
    });
    assert.equal(badRes.status, 400);
  } finally {
    server.close();
  }
});
