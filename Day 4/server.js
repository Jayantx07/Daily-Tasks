const express = require("express");
const { v4: uuidv4 } = require("uuid");

const app = express();
app.use(express.json());

const tickets = new Map();

const SLA_CONFIG = {
  CRITICAL: 1,
  HIGH: 4,
  MEDIUM: 24,
  LOW: 72
};

const VALID_PRIORITIES = Object.keys(SLA_CONFIG);
const VALID_CATEGORIES = ["TECHNICAL", "BILLING", "FEATURE_REQUEST", "ACCOUNT"];
const VALID_STATUSES = ["OPEN", "IN_PROGRESS", "RESOLVED", "CLOSED"];

function requestIdMiddleware(req, res, next) {
  const incomingId = req.headers["x-request-id"];
  const requestId = incomingId || uuidv4();
  req.id = requestId;
  res.setHeader("X-Request-Id", requestId);
  next();
}

function requestLoggerMiddleware(req, res, next) {
  const startTime = Date.now();
  console.log(`[REQ ${req.id}] --> ${req.method} ${req.originalUrl}`);

  res.on("finish", () => {
    const duration = Date.now() - startTime;
    console.log(
      `[RES ${req.id}] <-- ${req.method} ${req.originalUrl} | Status: ${res.statusCode} | Duration: ${duration}ms`
    );
  });

  next();
}

app.use(requestIdMiddleware);
app.use(requestLoggerMiddleware);

class AppError extends Error {
  constructor(message, statusCode, details = []) {
    super(message);
    this.statusCode = statusCode;
    this.details = details;
    this.isOperational = true;
  }
}

class ValidationError extends AppError {
  constructor(details) {
    super("Request validation failed", 400, details);
  }
}

class NotFoundError extends AppError {
  constructor(resource) {
    super(`${resource} not found`, 404);
  }
}

function validateCreateTicket(req, res, next) {
  const { title, description, customerEmail, priority, category, assignedAgentId } = req.body;
  const errors = [];

  if (!title || typeof title !== "string" || title.trim().length === 0) {
    errors.push({ field: "title", message: "Field 'title' is required and must be a non-empty string." });
  } else if (title.trim().length < 5 || title.trim().length > 150) {
    errors.push({ field: "title", message: "Field 'title' must be between 5 and 150 characters." });
  }

  if (!description || typeof description !== "string" || description.trim().length === 0) {
    errors.push({ field: "description", message: "Field 'description' is required and must be a non-empty string." });
  }

  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!customerEmail || !emailRegex.test(customerEmail)) {
    errors.push({ field: "customerEmail", message: "Field 'customerEmail' is required and must be a valid email format." });
  }

  if (!priority) {
    errors.push({ field: "priority", message: `Field 'priority' is required. Must be one of: ${VALID_PRIORITIES.join(", ")}.` });
  } else if (!VALID_PRIORITIES.includes(priority.toUpperCase())) {
    errors.push({ field: "priority", message: `Invalid priority '${priority}'. Allowed values: ${VALID_PRIORITIES.join(", ")}.` });
  }

  if (!category) {
    errors.push({ field: "category", message: `Field 'category' is required. Must be one of: ${VALID_CATEGORIES.join(", ")}.` });
  } else if (!VALID_CATEGORIES.includes(category.toUpperCase())) {
    errors.push({ field: "category", message: `Invalid category '${category}'. Allowed values: ${VALID_CATEGORIES.join(", ")}.` });
  }

  if (assignedAgentId && (typeof assignedAgentId !== "string" || assignedAgentId.trim().length === 0)) {
    errors.push({ field: "assignedAgentId", message: "Field 'assignedAgentId' must be a valid non-empty string if provided." });
  }

  if (errors.length > 0) {
    return next(new ValidationError(errors));
  }

  req.body.priority = priority.toUpperCase();
  req.body.category = category.toUpperCase();
  next();
}

function validateAssignment(req, res, next) {
  const { assignedAgentId, priority } = req.body;
  const errors = [];

  if (!assignedAgentId || typeof assignedAgentId !== "string" || assignedAgentId.trim().length === 0) {
    errors.push({ field: "assignedAgentId", message: "Field 'assignedAgentId' is required and must be non-empty." });
  }

  if (priority && !VALID_PRIORITIES.includes(priority.toUpperCase())) {
    errors.push({ field: "priority", message: `Invalid priority '${priority}'. Allowed values: ${VALID_PRIORITIES.join(", ")}.` });
  }

  if (errors.length > 0) {
    return next(new ValidationError(errors));
  }

  next();
}

function computeSla(createdAtIso, priorityHours) {
  const createdAt = new Date(createdAtIso);
  const slaTarget = new Date(createdAt.getTime() + priorityHours * 60 * 60 * 1000);
  const now = new Date();
  const minutesRemaining = Math.round((slaTarget.getTime() - now.getTime()) / (1000 * 60));
  const isBreached = minutesRemaining < 0;

  return {
    slaTargetTime: slaTarget.toISOString(),
    allowedResolutionHours: priorityHours,
    minutesRemaining,
    isSlaBreached: isBreached
  };
}

app.post("/api/tickets", validateCreateTicket, (req, res) => {
  const { title, description, customerEmail, priority, category, assignedAgentId } = req.body;

  const id = "TCK-" + uuidv4().substring(0, 8).toUpperCase();
  const now = new Date().toISOString();
  const slaMetrics = computeSla(now, SLA_CONFIG[priority]);

  const ticket = {
    id,
    title: title.trim(),
    description: description.trim(),
    customerEmail: customerEmail.toLowerCase(),
    priority,
    category,
    status: assignedAgentId ? "IN_PROGRESS" : "OPEN",
    assignedAgentId: assignedAgentId || null,
    sla: {
      targetResolutionHours: slaMetrics.allowedResolutionHours,
      deadline: slaMetrics.slaTargetTime
    },
    createdAt: now,
    updatedAt: now
  };

  tickets.set(id, ticket);

  return res.status(201).json({
    message: "Support ticket created successfully",
    ticket: {
      ...ticket,
      slaStatus: {
        minutesRemaining: slaMetrics.minutesRemaining,
        isSlaBreached: slaMetrics.isSlaBreached
      }
    }
  });
});

app.get("/api/tickets/:id", (req, res, next) => {
  const ticket = tickets.get(req.params.id);
  if (!ticket) {
    return next(new NotFoundError(`Ticket with ID '${req.params.id}'`));
  }

  const liveSla = computeSla(ticket.createdAt, SLA_CONFIG[ticket.priority]);

  return res.status(200).json({
    ticket: {
      ...ticket,
      slaStatus: {
        minutesRemaining: liveSla.minutesRemaining,
        isSlaBreached: liveSla.isSlaBreached,
        deadline: ticket.sla.deadline
      }
    }
  });
});

app.patch("/api/tickets/:id/assign", validateAssignment, (req, res, next) => {
  const ticket = tickets.get(req.params.id);
  if (!ticket) {
    return next(new NotFoundError(`Ticket with ID '${req.params.id}'`));
  }

  const { assignedAgentId, priority } = req.body;
  ticket.assignedAgentId = assignedAgentId.trim();
  ticket.status = "IN_PROGRESS";

  if (priority && priority.toUpperCase() !== ticket.priority) {
    ticket.priority = priority.toUpperCase();
    const newSla = computeSla(ticket.createdAt, SLA_CONFIG[ticket.priority]);
    ticket.sla = {
      targetResolutionHours: newSla.allowedResolutionHours,
      deadline: newSla.slaTargetTime
    };
  }

  ticket.updatedAt = new Date().toISOString();
  tickets.set(ticket.id, ticket);

  const liveSla = computeSla(ticket.createdAt, SLA_CONFIG[ticket.priority]);

  return res.status(200).json({
    message: "Ticket assigned successfully",
    ticket: {
      ...ticket,
      slaStatus: {
        minutesRemaining: liveSla.minutesRemaining,
        isSlaBreached: liveSla.isSlaBreached
      }
    }
  });
});

app.get("/api/tickets", (req, res) => {
  const list = Array.from(tickets.values()).map(t => {
    const liveSla = computeSla(t.createdAt, SLA_CONFIG[t.priority]);
    return {
      ...t,
      slaStatus: {
        minutesRemaining: liveSla.minutesRemaining,
        isSlaBreached: liveSla.isSlaBreached
      }
    };
  });
  return res.status(200).json({ count: list.length, tickets: list });
});

app.use((req, res, next) => {
  next(new NotFoundError(`Route ${req.method} ${req.originalUrl}`));
});

app.use((err, req, res, next) => {
  const statusCode = err.statusCode || (err instanceof SyntaxError ? 400 : 500);

  const errorPayload = {
    error: statusCode === 400 ? "Validation Error" : (statusCode === 404 ? "Not Found" : "Internal Server Error"),
    message: err.message || "An unexpected error occurred",
    requestId: req.id || "N/A",
    details: err.details && err.details.length > 0 ? err.details : undefined,
    timestamp: new Date().toISOString()
  };

  if (statusCode >= 500) {
    console.error(`[ERROR ${req.id}] Unhandled error:`, err);
  } else {
    console.warn(`[WARN ${req.id}] Handled client error (${statusCode}):`, err.message);
  }

  res.status(statusCode).json(errorPayload);
});

const PORT = 3001;
if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`===========================================================`);
    console.log(`Customer Support Desk API listening on http://localhost:${PORT}`);
    console.log(`Available priorities: ${VALID_PRIORITIES.join(", ")}`);
    console.log(`SLA Matrix: Critical: 1h | High: 4h | Medium: 24h | Low: 72h`);
    console.log(`===========================================================`);
  });
}

module.exports = app;
