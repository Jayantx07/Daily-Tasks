# Day 5 — React State & Component Design: Coworking Room Scheduler

## Context

A real-time **Coworking Room Scheduler** interface designed for managing shared workspaces (e.g., *Boardroom Alpha*, *Innovation Lab*, *Focus Pod Beta*), booking time slots, and **preventing scheduling overlaps** across reservations.

---

## 1. Component Hierarchy & State Ownership

```mermaid
flowchart TD
    SchedulerView["SchedulerView (Smart Container / State Owner)"]
    RoomSelector["RoomSelector (Reusable Component 1)"]
    BookingList["BookingList (Reusable Component 2)"]
    StatusFeedback["StatusFeedback (Reusable Component 3)"]
    BookingModal["BookingModal (Reusable Form Modal)"]
    TimeSlotPicker["TimeSlotPicker (Reusable Time Component)"]

    SchedulerView -->|"rooms, selectedRoomId, onSelectRoom"| RoomSelector
    SchedulerView -->|"room, bookings, onCancel, onOpenModal"| BookingList
    SchedulerView -->|"isLoading, errorMessage, successMessage"| StatusFeedback
    SchedulerView -->|"isOpen, room, onClose, onSubmit"| BookingModal
    BookingModal -->|"startTime, endTime, onChangeStart, onChangeEnd"| TimeSlotPicker
```

### State Ownership Strategy

| State Variable | Owned By | Reason / Lifecycle |
|---|---|---|
| `rooms` | `SchedulerView` | Central source of truth for all room configurations, capacities, and amenities. |
| `selectedRoomId` | `SchedulerView` | Dictates the active room filter across the whole UI. Lifted so both `RoomSelector` and `BookingList` stay synced. |
| `bookings` | `SchedulerView` | Stores the global array of all reservations across all rooms. Lifted to compute conflict detection across all existing bookings. |
| `isLoading` | `SchedulerView` | Controls the loading indicator when querying room availability or committing a booking. |
| `errorMessage` | `SchedulerView` | Centralized feedback banner displaying overlap conflicts and validation rejections. |
| `isModalOpen` | `SchedulerView` | Controls dialog visibility for new reservations. |
| `title`, `bookedBy` | `BookingModal` (Local) | Ephemeral form state; uncommitted until the user clicks "Confirm Booking". |
| `startTime`, `endTime` | `BookingModal` (Local) | Selected time slot values passed into `TimeSlotPicker`. |

---

## 2. UI States Breakdown

### 1. Loading State
- **Trigger**: When a booking request is being validated or processed.
- **Rendering**: `StatusFeedback` renders an animated CSS spinner with the message:
  `"Verifying schedule & resource availability..."`
- Prevents double-submission and gives immediate visual response.

### 2. Empty State
- **Trigger**: When the selected room has zero reservations for the day (e.g. `Focus Pod Beta`).
- **Rendering**: `BookingList` swaps the list view for an empty state card:
  - 📅 Calendar icon
  - Informative text: `"No Bookings for Focus Pod Beta. This room has zero scheduled reservations for today. It is currently 100% available."`
  - Actionable CTA button: `"Reserve This Room"` to immediately trigger the booking modal.

### 3. Error State
- **Trigger**: When an attempted booking collides with an existing reservation or has an inverted time range.
- **Rendering**: `StatusFeedback` displays a high-visibility danger banner:
  `"⚠️ Overlap conflict: Time slot 09:30–11:00 collides with existing booking 'Weekly Engineering Standup' by David Chen (09:00–10:30)."`
  Includes a dismiss button (`✕`) to clear the alert.

### 4. Active / Success State
- Displays the timeline of reservations sorted chronologically, showing organizer name, duration badge, and a "Cancel" action.

---

## 3. Overlap Prevention Algorithm

Two bookings $A$ and $B$ for the same room overlap if and only if:

$$\text{Start}_A < \text{End}_B \quad \land \quad \text{Start}_B < \text{End}_A$$

### Boundary Rules
- **Half-Open Intervals $[S, E)$**: A booking ending at `10:30` and a new booking starting at `10:30` **do not overlap** (back-to-back adjacent meetings are allowed).
- **Same Time Slot, Different Room**: A meeting at `09:00–10:00` in *Room 1* does not conflict with `09:00–10:00` in *Room 2*.
- **Temporal Inversion Check**: Any slot where $\text{Start} \ge \text{End}$ is rejected before collision checking.

---

## 4. Documented Assumptions

1. **Granularity**: Bookings occur in 30-minute intervals within business hours (`08:00` to `19:00`).
2. **Single-Day Scope**: Times are evaluated on a 24-hour daily schedule (comparable via minute timestamps $0$ to $1440$).
3. **Non-Fungible Resources**: Each room is an independent physical resource identified by `roomId`.
4. **Optimistic Conflict Detection**: Client-side validation prevents invalid requests prior to API dispatch.

---

## 5. Failure Case Demonstration

### Scenario: Concurrent Overlap Collision
- **Existing Booking**: *Boardroom Alpha* booked from `09:00` to `10:30` ("Weekly Engineering Standup").
- **Incoming Attempt**: Another team member attempts to reserve `09:30` to `11:00` in *Boardroom Alpha*.
- **Evaluation**:
  $$\text{NewStart (570)} < \text{ExistingEnd (630)} \quad \land \quad \text{ExistingStart (540)} < \text{NewEnd (660)} \implies \mathbf{TRUE}$$
- **Result**: The reservation is blocked. `errorMessage` state is set with the colliding organizer's details, preventing double-booking.

---

## 6. Test Verification Evidence

Running `npm test` (`node test-scheduler.js`):

```
======================================================================
  COWORKING ROOM SCHEDULER: STATE & OVERLAP PREVENTION TESTS
======================================================================
✔ [PASS] Exact time overlap collision detection
✔ [PASS] Partial overlap at start boundary
✔ [PASS] Partial overlap at end boundary
✔ [PASS] Enclosing time range overlap
✔ [PASS] Contained time range overlap
✔ [PASS] Non-overlapping back-to-back adjacent slot (after)
✔ [PASS] Non-overlapping back-to-back adjacent slot (before)
✔ [PASS] Same time slot in a different room is permitted
✔ [PASS] Failure Case: Invalid time range (start >= end)
✔ [PASS] Empty state detection for unreserved room
✔ [PASS] Immutable booking addition state transition
✔ [PASS] Immutable booking cancellation state transition
======================================================================
  ALL 12 TESTS PASSED SUCCESSFULLY
======================================================================
```

---

## 7. File Manifest in `Day 5`

- [`index.html`](file:///c:/Users/jayan/OneDrive/Desktop/Daily-Tasks/Day%205/index.html) — Standalone runnable React app with live interactive UI, CSS theme, and modal dialog.
- [`src/SchedulerView.js`](file:///c:/Users/jayan/OneDrive/Desktop/Daily-Tasks/Day%205/src/SchedulerView.js) — Smart container managing global scheduler state.
- [`src/components/RoomSelector.js`](file:///c:/Users/jayan/OneDrive/Desktop/Daily-Tasks/Day%205/src/components/RoomSelector.js) — Reusable room switcher with metadata tags.
- [`src/components/TimeSlotPicker.js`](file:///c:/Users/jayan/OneDrive/Desktop/Daily-Tasks/Day%205/src/components/TimeSlotPicker.js) — Reusable dropdown time picker.
- [`src/components/BookingList.js`](file:///c:/Users/jayan/OneDrive/Desktop/Daily-Tasks/Day%205/src/components/BookingList.js) — Reusable schedule list with Empty State support.
- [`src/components/StatusFeedback.js`](file:///c:/Users/jayan/OneDrive/Desktop/Daily-Tasks/Day%205/src/components/StatusFeedback.js) — Reusable loading spinner and error/success banners.
- [`src/components/BookingModal.js`](file:///c:/Users/jayan/OneDrive/Desktop/Daily-Tasks/Day%205/src/components/BookingModal.js) — Reusable booking modal dialog.
- [`src/overlapUtils.js`](file:///c:/Users/jayan/OneDrive/Desktop/Daily-Tasks/Day%205/src/overlapUtils.js) — Overlap detection algorithm.
- [`test-scheduler.js`](file:///c:/Users/jayan/OneDrive/Desktop/Daily-Tasks/Day%205/test-scheduler.js) — 12-case test suite covering all boundaries, states, and immutability.
- [`package.json`](file:///c:/Users/jayan/OneDrive/Desktop/Daily-Tasks/Day%205/package.json) — Project manifest.
