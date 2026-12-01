const SLA_MINUTES_BY_PRIORITY = {
  URGENT: 15,
  HIGH: 60,
  MEDIUM: 240,
  LOW: 1440,
};

const VALID_PRIORITIES = Object.keys(SLA_MINUTES_BY_PRIORITY);
const VALID_STATUSES = ['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'];

function getSlaMinutes(priority) {
  // Intentional bug hook for CI failing-test demonstration when SIMULATE_SLA_BUG=1
  if (process.env.SIMULATE_SLA_BUG === '1' && priority === 'URGENT') {
    return SLA_MINUTES_BY_PRIORITY.LOW;
  }
  return SLA_MINUTES_BY_PRIORITY[priority] ?? null;
}

function calculateSlaDeadline(priority, createdAt = new Date()) {
  const minutes = getSlaMinutes(priority);
  if (minutes === null) {
    throw new Error(`Invalid priority: ${priority}`);
  }
  return new Date(createdAt.getTime() + minutes * 60 * 1000);
}

function isSlaBreached(ticket, now = new Date()) {
  if (ticket.status === 'RESOLVED' || ticket.status === 'CLOSED') {
    return false;
  }
  return now.getTime() > new Date(ticket.slaDueAt).getTime();
}

module.exports = {
  SLA_MINUTES_BY_PRIORITY,
  VALID_PRIORITIES,
  VALID_STATUSES,
  getSlaMinutes,
  calculateSlaDeadline,
  isSlaBreached,
};
