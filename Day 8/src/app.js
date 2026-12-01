const express = require('express');
const {
  VALID_PRIORITIES,
  VALID_STATUSES,
  calculateSlaDeadline,
  isSlaBreached,
} = require('./sla');

function createApp() {
  const app = express();
  app.use(express.json());

  const tickets = new Map();
  let nextId = 1;

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', service: 'customer-support-desk' });
  });

  // Create a support ticket with automatic SLA deadline based on priority
  app.post('/api/tickets', (req, res) => {
    const { subject, customerEmail, priority = 'MEDIUM' } = req.body || {};

    if (!subject || !customerEmail) {
      return res.status(400).json({
        error: 'subject and customerEmail are required',
      });
    }

    if (!VALID_PRIORITIES.includes(priority)) {
      return res.status(400).json({
        error: `Invalid priority. Allowed: ${VALID_PRIORITIES.join(', ')}`,
      });
    }

    const now = new Date();
    const ticket = {
      id: nextId++,
      subject: String(subject).trim(),
      customerEmail: String(customerEmail).trim(),
      priority,
      status: 'OPEN',
      assignedAgent: null,
      createdAt: now.toISOString(),
      slaDueAt: calculateSlaDeadline(priority, now).toISOString(),
    };

    tickets.set(ticket.id, ticket);
    return res.status(201).json(ticket);
  });

  // Assign a ticket to a support agent
  app.patch('/api/tickets/:id/assign', (req, res) => {
    const id = Number(req.params.id);
    const ticket = tickets.get(id);
    if (!ticket) {
      return res.status(404).json({ error: 'Ticket not found' });
    }

    const { agentId } = req.body || {};
    if (!agentId || typeof agentId !== 'string') {
      return res.status(400).json({ error: 'agentId is required' });
    }

    ticket.assignedAgent = agentId.trim();
    if (ticket.status === 'OPEN') {
      ticket.status = 'IN_PROGRESS';
    }

    return res.json(ticket);
  });

  // Update ticket status
  app.patch('/api/tickets/:id/status', (req, res) => {
    const id = Number(req.params.id);
    const ticket = tickets.get(id);
    if (!ticket) {
      return res.status(404).json({ error: 'Ticket not found' });
    }

    const { status } = req.body || {};
    if (!VALID_STATUSES.includes(status)) {
      return res.status(400).json({
        error: `Invalid status. Allowed: ${VALID_STATUSES.join(', ')}`,
      });
    }

    ticket.status = status;
    return res.json(ticket);
  });

  // List tickets with live SLA breach status
  app.get('/api/tickets', (req, res) => {
    const now = new Date();
    const { priority, breached } = req.query;

    let result = Array.from(tickets.values()).map((t) => ({
      ...t,
      slaBreached: isSlaBreached(t, now),
    }));

    if (priority) {
      result = result.filter((t) => t.priority === priority);
    }
    if (breached === 'true') {
      result = result.filter((t) => t.slaBreached);
    }

    return res.json({ count: result.length, tickets: result });
  });

  return app;
}

module.exports = { createApp };
