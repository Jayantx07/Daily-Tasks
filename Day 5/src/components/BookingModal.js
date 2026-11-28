import React, { useState } from "react";
import { TimeSlotPicker } from "./TimeSlotPicker.js";

export function BookingModal({ room, isOpen, onClose, onSubmit }) {
  const [title, setTitle] = useState("");
  const [bookedBy, setBookedBy] = useState("");
  const [startTime, setStartTime] = useState("09:00");
  const [endTime, setEndTime] = useState("10:00");
  const [localError, setLocalError] = useState("");

  if (!isOpen) return null;

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!title.trim()) {
      setLocalError("Meeting title is required.");
      return;
    }
    if (!bookedBy.trim()) {
      setLocalError("Organizer name is required.");
      return;
    }

    setLocalError("");
    onSubmit({
      roomId: room.id,
      title: title.trim(),
      bookedBy: bookedBy.trim(),
      startTime,
      endTime
    });
  };

  return (
    <div className="modal-backdrop">
      <div className="modal-card">
        <div className="modal-header">
          <h3>Reserve {room.name}</h3>
          <button type="button" className="btn-close" onClick={onClose}>
            ✕
          </button>
        </div>

        {localError && <div className="modal-error">{localError}</div>}

        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label htmlFor="meeting-title">Meeting Title</label>
            <input
              id="meeting-title"
              type="text"
              placeholder="e.g. Q4 Strategy Review"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>

          <div className="form-group">
            <label htmlFor="organizer-name">Booked By (Organizer)</label>
            <input
              id="organizer-name"
              type="text"
              placeholder="e.g. Sarah Jenkins"
              value={bookedBy}
              onChange={(e) => setBookedBy(e.target.value)}
            />
          </div>

          <TimeSlotPicker
            startTime={startTime}
            endTime={endTime}
            onChangeStart={setStartTime}
            onChangeEnd={setEndTime}
          />

          <div className="modal-actions">
            <button type="button" className="btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn-primary">
              Confirm Booking
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
