import React from "react";

export function RoomSelector({ rooms, selectedRoomId, onSelectRoom }) {
  return (
    <div className="room-selector">
      <div className="room-selector-header">
        <h3>Coworking Spaces</h3>
      </div>
      <div className="room-pills">
        {rooms.map((room) => {
          const isSelected = room.id === selectedRoomId;
          return (
            <button
              key={room.id}
              type="button"
              className={`room-pill ${isSelected ? "selected" : ""}`}
              onClick={() => onSelectRoom(room.id)}
            >
              <div className="room-pill-name">{room.name}</div>
              <div className="room-pill-meta">
                <span>Cap: {room.capacity}</span>
                <span>•</span>
                <span>{room.type}</span>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
