export function timeToMinutes(timeStr) {
  const [hours, minutes] = timeStr.split(":").map(Number);
  return hours * 60 + minutes;
}

export function checkBookingConflict(newBooking, existingBookings) {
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
