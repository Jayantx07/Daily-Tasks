const fs = require('node:fs');
const path = require('node:path');

const DEFAULT_ROOMS = [
  { id: 'boardroom-a', name: 'Boardroom A', capacity: 12 },
  { id: 'focus-pod-1', name: 'Focus Pod 1', capacity: 2 },
  { id: 'studio-b', name: 'Studio B', capacity: 6 }
];

class SchedulerError extends Error {
  /**
   * @param {string} message
   * @param {number} statusCode
   * @param {string} code
   */
  constructor(message, statusCode, code) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

/**
 * Append a structured log line to the scheduler log file.
 * @param {string} logFile
 * @param {'INFO'|'WARN'|'ERROR'} level
 * @param {string} message
 */
function appendLog(logFile, level, message) {
  fs.mkdirSync(path.dirname(logFile), { recursive: true });
  const line = `${new Date().toISOString()} [${level}] ${message}\n`;
  fs.appendFileSync(logFile, line, 'utf8');
}

/**
 * Create an in-memory coworking room scheduler with overlap prevention.
 * @param {{ logFile?: string, rooms?: Array<{id: string, name: string, capacity: number}> }} [options]
 */
function createScheduler(options = {}) {
  const logFile = options.logFile || path.join(__dirname, '..', 'logs', 'scheduler.log');
  const rooms = options.rooms || DEFAULT_ROOMS;
  const bookings = [];
  let nextId = 1;

  function listRooms() {
    return rooms.map((room) => ({ ...room }));
  }

  function listBookings(roomId) {
    const filtered = roomId ? bookings.filter((b) => b.roomId === roomId) : bookings;
    return filtered.map((b) => ({ ...b }));
  }

  /**
   * Book a coworking room if the requested interval does not overlap an existing booking.
   * Overlap condition: existingStart < newEnd && newStart < existingEnd.
   */
  function createBooking({ roomId, memberName, startTime, endTime }) {
    if (!roomId || !memberName || !startTime || !endTime) {
      throw new SchedulerError(
        'roomId, memberName, startTime, and endTime are required',
        400,
        'VALIDATION_ERROR'
      );
    }

    const room = rooms.find((r) => r.id === roomId);
    if (!room) {
      throw new SchedulerError(`Unknown room: ${roomId}`, 404, 'ROOM_NOT_FOUND');
    }

    const startMs = Date.parse(startTime);
    const endMs = Date.parse(endTime);
    if (Number.isNaN(startMs) || Number.isNaN(endMs) || startMs >= endMs) {
      throw new SchedulerError(
        'startTime and endTime must be valid ISO timestamps with startTime < endTime',
        400,
        'INVALID_TIME_RANGE'
      );
    }

    const conflict = bookings.find((existing) => {
      if (existing.roomId !== roomId) return false;
      const existingStart = Date.parse(existing.startTime);
      const existingEnd = Date.parse(existing.endTime);
      return existingStart < endMs && startMs < existingEnd;
    });

    if (conflict) {
      const msg = `Overlap detected for room=${roomId} (${startTime}..${endTime}) conflicts with booking #${conflict.id} (${conflict.startTime}..${conflict.endTime})`;
      appendLog(logFile, 'WARN', msg);
      throw new SchedulerError(msg, 409, 'BOOKING_OVERLAP');
    }

    const booking = {
      id: nextId++,
      roomId,
      memberName: String(memberName).trim(),
      startTime: new Date(startMs).toISOString(),
      endTime: new Date(endMs).toISOString(),
      createdAt: new Date().toISOString()
    };

    bookings.push(booking);
    appendLog(
      logFile,
      'INFO',
      `Booked id=${booking.id} room=${booking.roomId} member="${booking.memberName}" slot=${booking.startTime}..${booking.endTime}`
    );
    return { ...booking };
  }

  return { listRooms, listBookings, createBooking };
}

module.exports = { createScheduler, SchedulerError, appendLog, DEFAULT_ROOMS };
