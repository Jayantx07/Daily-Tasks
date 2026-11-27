# Day 3 — MongoDB Schema & Indexes: Food Delivery Dashboard

## Context

A real-time **Food Delivery Dashboard** requiring low-latency reads for customer order tracking and high-frequency writes for delivery driver GPS telemetry and dynamic ETA recalculations.

---

## 1. Entities & MongoDB Schema Design

We design two related entities:
1. **`Order`** — Transactional, billing, item details, and broad lifecycle status.
2. **`DeliveryTracking`** — High-velocity real-time driver telemetry, dynamic ETA, GPS coordinates, and tracking history.

### Entity 1: `Order` Schema (`orders` collection)

```javascript
{
  $jsonSchema: {
    bsonType: "object",
    required: ["customerId", "restaurantId", "items", "pricing", "status", "deliveryAddress", "createdAt"],
    properties: {
      _id: { bsonType: "objectId" },
      customerId: { bsonType: "string" },
      restaurantId: { bsonType: "string" },
      items: {
        bsonType: "array",
        minItems: 1,
        items: {
          bsonType: "object",
          required: ["itemId", "name", "quantity", "unitPrice"],
          properties: {
            itemId: { bsonType: "string" },
            name: { bsonType: "string" },
            quantity: { bsonType: "int", minimum: 1 },
            unitPrice: { bsonType: "number", minimum: 0 }
          }
        }
      },
      pricing: {
        bsonType: "object",
        required: ["subtotal", "deliveryFee", "tax", "totalAmount"],
        properties: {
          subtotal: { bsonType: "number", minimum: 0 },
          deliveryFee: { bsonType: "number", minimum: 0 },
          tax: { bsonType: "number", minimum: 0 },
          totalAmount: { bsonType: "number", minimum: 0 }
        }
      },
      status: {
        enum: ["PLACED", "CONFIRMED", "PREPARING", "READY_FOR_PICKUP", "OUT_FOR_DELIVERY", "DELIVERED", "CANCELLED"]
      },
      deliveryAddress: {
        bsonType: "object",
        required: ["street", "city", "postalCode", "location"],
        properties: {
          street: { bsonType: "string" },
          city: { bsonType: "string" },
          postalCode: { bsonType: "string" },
          location: {
            bsonType: "object",
            required: ["type", "coordinates"],
            properties: {
              type: { enum: ["Point"] },
              coordinates: {
                bsonType: "array",
                minItems: 2,
                maxItems: 2,
                items: { bsonType: "number" } // [longitude, latitude]
              }
            }
          }
        }
      },
      createdAt: { bsonType: "date" },
      updatedAt: { bsonType: "date" }
    }
  }
}
```

### Entity 2: `DeliveryTracking` Schema (`delivery_trackings` collection)

```javascript
{
  $jsonSchema: {
    bsonType: "object",
    required: ["orderId", "status", "estimatedDeliveryMinutes", "lastSequenceNumber", "updatedAt"],
    properties: {
      _id: { bsonType: "objectId" },
      orderId: { bsonType: "string", description: "Reference to orders._id" },
      driverId: { bsonType: ["string", "null"] },
      status: {
        enum: [
          "ASSIGNING_DRIVER",
          "DRIVER_ASSIGNED",
          "ARRIVED_AT_RESTAURANT",
          "ORDER_PICKED_UP",
          "IN_TRANSIT",
          "NEAR_CUSTOMER",
          "COMPLETED",
          "FAILED"
        ]
      },
      driverLocation: {
        bsonType: ["object", "null"],
        properties: {
          type: { enum: ["Point"] },
          coordinates: {
            bsonType: "array",
            minItems: 2,
            maxItems: 2,
            items: { bsonType: "number" } // [longitude, latitude]
          }
        }
      },
      estimatedDeliveryMinutes: {
        bsonType: "int",
        minimum: 0,
        maximum: 300,
        description: "Dynamic ETA remaining in minutes"
      },
      estimatedDeliveryTime: { bsonType: "date" },
      lastSequenceNumber: {
        bsonType: "int",
        minimum: 0,
        description: "Monotonically increasing counter to prevent out-of-order race conditions"
      },
      statusHistory: {
        bsonType: "array",
        items: {
          bsonType: "object",
          required: ["status", "timestamp"],
          properties: {
            status: { bsonType: "string" },
            timestamp: { bsonType: "date" },
            note: { bsonType: "string" }
          }
        }
      },
      updatedAt: { bsonType: "date" }
    }
  }
}
```

---

## 2. Relationship Strategy: Normalized Referencing with Selective Snapshotting

### Architecture

```mermaid
erDiagram
    ORDER ||--|| DELIVERY_TRACKING : "references via orderId (1-to-1)"
    ORDER {
        string _id PK
        string customerId
        string restaurantId
        string status
        object pricing
        object deliveryAddress
        date createdAt
    }
    DELIVERY_TRACKING {
        string _id PK
        string orderId FK
        string driverId
        string status
        object driverLocation
        int estimatedDeliveryMinutes
        int lastSequenceNumber
        date updatedAt
    }
```

### Why this strategy?

- **Write Velocity Segregation**: Live tracking updates (driver GPS telemetry and ETA recalculated every 5–15 seconds) generate massive write traffic. If `DeliveryTracking` was embedded inside `Order`, every ping would rewrite and lock the main transactional order record, causing document fragmentation and heavy index updates on `orders`.
- **Read Specialization**: The primary customer order history view only needs `orders`, while the live tracking map view queries `delivery_trackings` by `orderId`.

---

## 3. Indexes, Queries Improved & Trade-offs

### Index 1: Customer Active Dashboard Compound Index

```javascript
db.orders.createIndex({ customerId: 1, status: 1, createdAt: -1 });
```

- **Query Improved**:
  ```javascript
  db.orders.find({
    customerId: "cust_alice",
    status: { $in: ["CONFIRMED", "PREPARING", "OUT_FOR_DELIVERY"] }
  }).sort({ createdAt: -1 });
  ```
  - **ESR Rule Followed**: Equality (`customerId`), Sort (`createdAt`), Range/In (`status`).
  - Eliminates in-memory sorting (`SORT` stage) and performs an index scan directly returning the customer's active orders in chronological order.
- **Trade-off**:
  - Adds index maintenance overhead on order insertions and every status transition.
  - Requires more RAM in the WiredTiger cache.

### Index 2: Unique Order Tracking & Driver Active Assignment Index

```javascript
db.delivery_trackings.createIndex({ orderId: 1 }, { unique: true });
db.delivery_trackings.createIndex({ driverId: 1, status: 1 });
```

- **Query Improved**:
  ```javascript
  // 1. Instant O(1) telemetry lookup for customer order tracking screen:
  db.delivery_trackings.findOne({ orderId: "order_1001" });

  // 2. Driver app active assignment query:
  db.delivery_trackings.findOne({ driverId: "driver_dave_42", status: "IN_TRANSIT" });
  ```
  - Enforces that each order has exactly one active tracking record.
  - Rapidly fetches driver's current job without scanning the entire telemetry collection.
- **Trade-off**:
  - Write latency on driver assignment.
  - The `unique: true` constraint requires MongoDB to check for duplicates across the entire B-Tree on every insert.

---

## 4. Edge Case Demonstration: Out-of-Order Telemetry & ETA Regressions

### The Problem
During transit, drivers pass through poor network coverage (tunnels, elevators, cell handover). Packets can arrive **out of order**:
- **Packet A** (sent at `T=0s`, `seq: 10`, ETA: 18 mins) gets delayed in network buffers.
- **Packet B** (sent at `T=15s`, `seq: 11`, ETA: 12 mins) reaches the server first.
- If **Packet A** arrives seconds later and is blindly applied, it causes an **ETA regression** (ETA jumps backwards from 12 mins back to 18 mins).

### Compact Implementation Note (Atomic Guard Pattern)
Use an atomic conditional `$set` guarded by `lastSequenceNumber: { $lt: incomingSeqNumber }`:

```javascript
const result = await db.delivery_trackings.updateOne(
  {
    orderId: "order_1001",
    lastSequenceNumber: { $lt: incomingSeqNumber } // Guard condition
  },
  {
    $set: {
      estimatedDeliveryMinutes: incomingETA,
      driverLocation: incomingCoordinates,
      lastSequenceNumber: incomingSeqNumber,
      updatedAt: new Date()
    }
  }
);

if (result.matchedCount === 0) {
  // Stale packet safely ignored without throwing exceptions
  console.log("Stale packet dropped, current ETA preserved.");
}
```

---

## 5. Test Run Output

Running `node demo.js`:

```
======================================================================
  FOOD DELIVERY DASHBOARD: MONGODB SCHEMAS, INDEXES & DEMO
======================================================================

--- [STEP 1: CREATING INDEXES] ---
[Index Created on 'orders'] {"customerId":1,"status":1,"createdAt":-1} 
[Index Created on 'delivery_trackings'] {"orderId":1} (UNIQUE)
[Index Created on 'delivery_trackings'] {"driverId":1,"status":1} 

--- [STEP 2: INSERTING VALID ENTITIES] ---
✔ Order created: order_1001 | Status: OUT_FOR_DELIVERY
✔ DeliveryTracking created: track_2001 | Driver: driver_dave_42 | ETA: 20 mins

--- [STEP 3: SCHEMA VALIDATION TESTS] ---
Attempting to insert order with negative pricing / invalid status...
✔ Caught expected validation error:
  [MongoDB DocumentValidationFailure] in orders:
  - Missing required field: 'deliveryAddress'
  - Missing required field: 'createdAt'
  - Invalid status 'INVALID_STATUS_NAME'. Allowed: PLACED, CONFIRMED, PREPARING, READY_FOR_PICKUP, OUT_FOR_DELIVERY, DELIVERED, CANCELLED
  - 'items' array must have at least 1 item.

Attempting to set negative ETA in delivery_trackings...
✔ Caught expected negative ETA validation error:
  [MongoDB DocumentValidationFailure] in delivery_trackings:
  - 'estimatedDeliveryMinutes' must be between 0 and 300. Got: -5

--- [STEP 4: EDGE CASE DEMONSTRATION] ---
Scenario: Out-of-order GPS telemetry packet arrival due to mobile network fluctuation.
Current Tracking State -> lastSequenceNumber: 10, ETA: 20 minutes

[Event 1 arrives]: Ping seq #11 from driver (closer, ETA updated to 12 mins)
Update result for Seq #11: matchedCount=1, modifiedCount=1 (APPLIED)
Current DB State: lastSequenceNumber=11, ETA=12 mins

[Event 2 arrives LATE]: Delayed ping seq #10 arrives out-of-order (older ETA: 18 mins)
Executing conditional update with guard: { lastSequenceNumber: { $lt: 10 } }
Update result for Delayed Seq #10: matchedCount=0, modifiedCount=0 (SAFELY DROPPED)

Final DB State: lastSequenceNumber=11, ETA=12 mins
✔ SUCCESS: Race condition prevented! Newer ETA (12 mins) was NOT overwritten by stale packet.

======================================================================
  DEMONSTRATION COMPLETED SUCCESSFULLY
======================================================================
```

---

## 6. Project Files in `Day 3`

- [`schemas.js`](file:///c:/Users/jayan/OneDrive/Desktop/Daily-Tasks/Day%203/schemas.js) — Native MongoDB `$jsonSchema` validation rules for `Order` and `DeliveryTracking`.
- [`demo.js`](file:///c:/Users/jayan/OneDrive/Desktop/Daily-Tasks/Day%203/demo.js) — Runnable demonstration validating schemas, unique indexes, and the atomic edge case resolution.
- [`package.json`](file:///c:/Users/jayan/OneDrive/Desktop/Daily-Tasks/Day%203/package.json) — Node.js manifest.
- [`README.md`](file:///c:/Users/jayan/OneDrive/Desktop/Daily-Tasks/Day%203/README.md) — Comprehensive documentation.
- [`.gitignore`](file:///c:/Users/jayan/OneDrive/Desktop/Daily-Tasks/.gitignore) — Root gitignore excluding `node_modules`, build artifacts, logs, and sensitive files.
