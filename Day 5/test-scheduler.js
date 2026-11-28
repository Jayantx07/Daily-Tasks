const assert = require("assert");

function timeToMinutes(timeStr) {
  const [hours, minutes] = timeStr.split(":").map(Number);
  return hours * 60 + minutes;
}

function checkBookingConflict(newBooking, existingBookings) {
  const newStart = timeToMinutes(newBooking.startTime);
  const newEnd = timeToMinutes(newBooking.endTime);

  if (newStart >= newEnd) {
    return {
      hasConflict: true,
      reason: "Invalid time range: End time must be strictly after Start time."
    };
  }

  const roomBookings = existingBookings.filter(
    (b) => b.roomId === newBooking.roomId && b.id !== newBooking.id
  );

  for (const existing of roomBookings) {
    const existingStart = timeToMinutes(existing.startTime);
    const existingEnd = timeToMinutes(existing.endTime);
    const isOverlapping = newStart < existingEnd && existingStart < newEnd;

    if (isOverlapping) {
      return {
        hasConflict: true,
        conflictingBooking: existing,
        reason: `Overlap conflict: Time slot ${newBooking.startTime}–${newBooking.endTime} collides with existing booking "${existing.title}" by ${existing.bookedBy} (${existing.startTime}–${existing.endTime}).`
      };
    }
  }

  return { hasConflict: false };
}

const mockBookings = [
  {
    id: "bkg-1",
    roomId: "room-1",
    title: "Executive Sync",
    bookedBy: "David Chen",
    startTime: "09:00",
    endTime: "10:30"
  },
  {
    id: "bkg-2",
    roomId: "room-1",
    title: "Client Demo",
    bookedBy: "Elena Rostova",
    startTime: "13:00",
    endTime: "14:30"
  },
  {
    id: "bkg-3",
    roomId: "room-2",
    title: "Design Sprint",
    bookedBy: "Marcus Thorne",
    startTime: "10:00",
    endTime: "12:00"
  }
];

let totalPassed = 0;

function runTest(name, fn) {
  try {
    fn();
    console.log(`✔ [PASS] ${name}`);
    totalPassed++;
  } catch (err) {
    console.error(`✖ [FAIL] ${name}`);
    console.error(err);
    process.exit(1);
  }
}

console.log("=".repeat(70));
console.log("  COWORKING ROOM SCHEDULER: STATE & OVERLAP PREVENTION TESTS");
console.log("=".repeat(70));

runTest("Exact time overlap collision detection", () => {
  const result = checkBookingConflict(
    { roomId: "room-1", startTime: "09:00", endTime: "10:30", title: "Conflict" },
    mockBookings
  );
  assert.strictEqual(result.hasConflict, true);
  assert.strictEqual(result.conflictingBooking.id, "bkg-1");
});

runTest("Partial overlap at start boundary", () => {
  const result = checkBookingConflict(
    { roomId: "room-1", startTime: "08:30", endTime: "09:30", title: "Start Overlap" },
    mockBookings
  );
  assert.strictEqual(result.hasConflict, true);
  assert.strictEqual(result.conflictingBooking.id, "bkg-1");
});

runTest("Partial overlap at end boundary", () => {
  const result = checkBookingConflict(
    { roomId: "room-1", startTime: "10:00", endTime: "11:00", title: "End Overlap" },
    mockBookings
  );
  assert.strictEqual(result.hasConflict, true);
  assert.strictEqual(result.conflictingBooking.id, "bkg-1");
});

runTest("Enclosing time range overlap", () => {
  const result = checkBookingConflict(
    { roomId: "room-1", startTime: "08:00", endTime: "11:00", title: "Enclosing" },
    mockBookings
  );
  assert.strictEqual(result.hasConflict, true);
  assert.strictEqual(result.conflictingBooking.id, "bkg-1");
});

runTest("Contained time range overlap", () => {
  const result = checkBookingConflict(
    { roomId: "room-1", startTime: "09:15", endTime: "10:00", title: "Contained" },
    mockBookings
  );
  assert.strictEqual(result.hasConflict, true);
  assert.strictEqual(result.conflictingBooking.id, "bkg-1");
});

runTest("Non-overlapping back-to-back adjacent slot (after)", () => {
  const result = checkBookingConflict(
    { roomId: "room-1", startTime: "10:30", endTime: "12:00", title: "Adjacent After" },
    mockBookings
  );
  assert.strictEqual(result.hasConflict, false);
});

runTest("Non-overlapping back-to-back adjacent slot (before)", () => {
  const result = checkBookingConflict(
    { roomId: "room-1", startTime: "08:00", endTime: "09:00", title: "Adjacent Before" },
    mockBookings
  );
  assert.strictEqual(result.hasConflict, false);
});

runTest("Same time slot in a different room is permitted", () => {
  const result = checkBookingConflict(
    { roomId: "room-2", startTime: "09:00", endTime: "10:00", title: "Different Room" },
    mockBookings
  );
  assert.strictEqual(result.hasConflict, false);
});

runTest("Failure Case: Invalid time range (start >= end)", () => {
  const result = checkBookingConflict(
    { roomId: "room-1", startTime: "14:00", endTime: "13:00", title: "Inverted" },
    mockBookings
  );
  assert.strictEqual(result.hasConflict, true);
  assert.ok(result.reason.includes("End time must be strictly after Start time"));
});

runTest("Empty state detection for unreserved room", () => {
  const room3Bookings = mockBookings.filter((b) => b.roomId === "room-3");
  assert.strictEqual(room3Bookings.length, 0);
});

runTest("Immutable booking addition state transition", () => {
  const newBooking = {
    id: "bkg-4",
    roomId: "room-3",
    title: "1-on-1 Mentorship",
    bookedBy: "Alice Walker",
    startTime: "11:00",
    endTime: "11:30"
  };
  const updatedBookings = [...mockBookings, newBooking];
  assert.strictEqual(updatedBookings.length, 4);
  assert.strictEqual(mockBookings.length, 3);
  assert.strictEqual(updatedBookings.filter((b) => b.roomId === "room-3").length, 1);
});

runTest("Immutable booking cancellation state transition", () => {
  const updatedBookings = mockBookings.filter((b) => b.id !== "bkg-1");
  assert.strictEqual(updatedBookings.length, 2);
  assert.strictEqual(mockBookings.length, 3);
  assert.strictEqual(updatedBookings.find((b) => b.id === "bkg-1"), undefined);
});

console.log("=".repeat(70));
console.log(`  ALL ${totalPassed} TESTS PASSED SUCCESSFULLY`);
console.log("=".repeat(70));
