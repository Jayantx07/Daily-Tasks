import React from "react";

export function TimeSlotPicker({ startTime, endTime, onChangeStart, onChangeEnd }) {
  const timeOptions = [
    "08:00", "08:30", "09:00", "09:30", "10:00", "10:30",
    "11:00", "11:30", "12:00", "12:30", "13:00", "13:30",
    "14:00", "14:30", "15:00", "15:30", "16:00", "16:30",
    "17:00", "17:30", "18:00", "18:30", "19:00"
  ];

  return (
    <div className="timeslot-picker">
      <div className="time-field">
        <label htmlFor="start-time-select">Start Time</label>
        <select
          id="start-time-select"
          value={startTime}
          onChange={(e) => onChangeStart(e.target.value)}
        >
          {timeOptions.slice(0, -1).map((t) => (
            <option key={`start-${t}`} value={t}>
              {t}
            </option>
          ))}
        </select>
      </div>
      <div className="time-field">
        <label htmlFor="end-time-select">End Time</label>
        <select
          id="end-time-select"
          value={endTime}
          onChange={(e) => onChangeEnd(e.target.value)}
        >
          {timeOptions.slice(1).map((t) => (
            <option key={`end-${t}`} value={t}>
              {t}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}
