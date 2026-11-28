import React from "react";

export function BookingList({ room, bookings, onCancelBooking, onOpenBookingModal }) {
  if (bookings.length === 0) {
    return (
      <div className="booking-list empty-state">
        <div className="empty-icon">📅</div>
        <h4>No Bookings for {room.name}</h4>
        <p>This room has zero scheduled reservations for today. It is currently 100% available.</p>
        <button
          type="button"
          className="btn-primary"
          onClick={onOpenBookingModal}
        >
          Reserve This Room
        </button>
      </div>
    );
  }

  return (
    <div className="booking-list">
      <div className="booking-list-header">
        <h4>Today's Schedule ({bookings.length} reservations)</h4>
        <button
          type="button"
          className="btn-primary btn-sm"
          onClick={onOpenBookingModal}
        >
          + Book Slot
        </button>
      </div>
      <div className="booking-cards">
        {bookings.map((booking) => (
          <div key={booking.id} className="booking-card">
            <div className="booking-time-badge">
              {booking.startTime} – {booking.endTime}
            </div>
            <div className="booking-details">
              <div className="booking-title">{booking.title}</div>
              <div className="booking-user">Booked by: {booking.bookedBy}</div>
            </div>
            <button
              type="button"
              className="btn-danger btn-sm"
              onClick={() => onCancelBooking(booking.id)}
            >
              Cancel
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
