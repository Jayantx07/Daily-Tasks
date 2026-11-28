import React, { useState } from "react";
import { RoomSelector } from "./components/RoomSelector.js";
import { BookingList } from "./components/BookingList.js";
import { BookingModal } from "./components/BookingModal.js";
import { StatusFeedback } from "./components/StatusFeedback.js";
import { checkBookingConflict } from "./overlapUtils.js";

const INITIAL_ROOMS = [
  { id: "room-1", name: "Boardroom Alpha", capacity: 14, type: "Executive Conference" },
  { id: "room-2", name: "Innovation Lab", capacity: 8, type: "Workshop & Brainstorming" },
  { id: "room-3", name: "Focus Pod Beta", capacity: 2, type: "Quiet Work / 1-on-1" }
];

const INITIAL_BOOKINGS = [
  {
    id: "bkg-101",
    roomId: "room-1",
    title: "Weekly Engineering Standup",
    bookedBy: "David Chen",
    startTime: "09:00",
    endTime: "10:30"
  },
  {
    id: "bkg-102",
    roomId: "room-1",
    title: "Investor Pitch Presentation",
    bookedBy: "Elena Rostova",
    startTime: "13:00",
    endTime: "14:30"
  },
  {
    id: "bkg-103",
    roomId: "room-2",
    title: "Product Design Jam",
    bookedBy: "Marcus Thorne",
    startTime: "10:00",
    endTime: "12:00"
  }
];

export function SchedulerView() {
  const [rooms] = useState(INITIAL_ROOMS);
  const [selectedRoomId, setSelectedRoomId] = useState("room-1");
  const [bookings, setBookings] = useState(INITIAL_BOOKINGS);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [isModalOpen, setIsModalOpen] = useState(false);

  const activeRoom = rooms.find((r) => r.id === selectedRoomId) || rooms[0];
  const activeRoomBookings = bookings
    .filter((b) => b.roomId === selectedRoomId)
    .sort((a, b) => a.startTime.localeCompare(b.startTime));

  const handleSelectRoom = (roomId) => {
    setSelectedRoomId(roomId);
    setErrorMessage("");
    setSuccessMessage("");
  };

  const handleCreateBooking = (newBookingData) => {
    setIsLoading(true);
    setErrorMessage("");
    setSuccessMessage("");

    setTimeout(() => {
      const conflictCheck = checkBookingConflict(newBookingData, bookings);

      if (conflictCheck.hasConflict) {
        setIsLoading(false);
        setErrorMessage(conflictCheck.reason);
        return;
      }

      const createdBooking = {
        ...newBookingData,
        id: `bkg-${Date.now().toString(36)}`
      };

      setBookings((prev) => [...prev, createdBooking]);
      setIsLoading(false);
      setIsModalOpen(false);
      setSuccessMessage(
        `Successfully booked ${activeRoom.name} from ${createdBooking.startTime} to ${createdBooking.endTime}!`
      );
    }, 400);
  };

  const handleCancelBooking = (bookingId) => {
    const bookingToCancel = bookings.find((b) => b.id === bookingId);
    setBookings((prev) => prev.filter((b) => b.id !== bookingId));
    setSuccessMessage(
      bookingToCancel
        ? `Reservation "${bookingToCancel.title}" was cancelled.`
        : "Booking cancelled."
    );
  };

  return (
    <div className="scheduler-app">
      <header className="scheduler-header">
        <div className="header-badge">Coworking Space Management</div>
        <h2>Resource Booking & Overlap Scheduler</h2>
        <p>Real-time room availability with automated collision detection</p>
      </header>

      <StatusFeedback
        isLoading={isLoading}
        errorMessage={errorMessage}
        onClearError={() => setErrorMessage("")}
        successMessage={successMessage}
      />

      <div className="scheduler-layout">
        <aside className="scheduler-sidebar">
          <RoomSelector
            rooms={rooms}
            selectedRoomId={selectedRoomId}
            onSelectRoom={handleSelectRoom}
          />
        </aside>

        <main className="scheduler-main">
          <div className="room-overview-banner">
            <div>
              <h3>{activeRoom.name}</h3>
              <span className="room-meta-pill">
                Capacity: {activeRoom.capacity} People • {activeRoom.type}
              </span>
            </div>
            <div className="room-availability-status">
              {activeRoomBookings.length === 0 ? (
                <span className="badge-available">Available All Day</span>
              ) : (
                <span className="badge-busy">{activeRoomBookings.length} Slots Reserved</span>
              )}
            </div>
          </div>

          <BookingList
            room={activeRoom}
            bookings={activeRoomBookings}
            onCancelBooking={handleCancelBooking}
            onOpenBookingModal={() => setIsModalOpen(true)}
          />
        </main>
      </div>

      <BookingModal
        room={activeRoom}
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onSubmit={handleCreateBooking}
      />
    </div>
  );
}
