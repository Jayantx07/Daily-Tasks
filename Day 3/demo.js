const { orderJsonSchema, deliveryTrackingJsonSchema } = require("./schemas");

function validateSchema(doc, schemaDef, entityName) {
  const schema = schemaDef.$jsonSchema;
  const errors = [];

  for (const reqField of schema.required || []) {
    if (doc[reqField] === undefined || doc[reqField] === null) {
      errors.push(`Missing required field: '${reqField}'`);
    }
  }

  if (doc.status) {
    const validEnums = schema.properties.status.enum;
    if (!validEnums.includes(doc.status)) {
      errors.push(`Invalid status '${doc.status}'. Allowed: ${validEnums.join(", ")}`);
    }
  }

  if (doc.estimatedDeliveryMinutes !== undefined) {
    const min = schema.properties.estimatedDeliveryMinutes.minimum;
    const max = schema.properties.estimatedDeliveryMinutes.maximum;
    if (typeof doc.estimatedDeliveryMinutes !== "number" || doc.estimatedDeliveryMinutes < min || doc.estimatedDeliveryMinutes > max) {
      errors.push(`'estimatedDeliveryMinutes' must be between ${min} and ${max}. Got: ${doc.estimatedDeliveryMinutes}`);
    }
  }

  if (doc.items && Array.isArray(doc.items)) {
    if (doc.items.length < (schema.properties.items.minItems || 1)) {
      errors.push(`'items' array must have at least 1 item.`);
    }
  }

  if (errors.length > 0) {
    throw new Error(`[MongoDB DocumentValidationFailure] in ${entityName}:\n  - ` + errors.join("\n  - "));
  }
  return true;
}

class MockMongoCollection {
  constructor(name, schemaDef) {
    this.name = name;
    this.schemaDef = schemaDef;
    this.docs = new Map();
    this.indexes = [];
  }

  createIndex(keys, options = {}) {
    this.indexes.push({ keys, options });
    console.log(`[Index Created on '${this.name}']`, JSON.stringify(keys), options.unique ? "(UNIQUE)" : "");
  }

  insertOne(doc) {
    validateSchema(doc, this.schemaDef, this.name);
    for (const idx of this.indexes) {
      if (idx.options.unique) {
        const keyField = Object.keys(idx.keys)[0];
        for (const existing of this.docs.values()) {
          if (existing[keyField] === doc[keyField]) {
            throw new Error(`[MongoServerError E11000] Duplicate key error on unique index '${keyField}'`);
          }
        }
      }
    }
    const _id = doc._id || "oid_" + Math.random().toString(36).substr(2, 9);
    const stored = { ...doc, _id };
    this.docs.set(_id, stored);
    return { insertedId: _id, acknowledged: true };
  }

  findOne(filter) {
    for (const doc of this.docs.values()) {
      let match = true;
      for (const [key, val] of Object.entries(filter)) {
        if (doc[key] !== val) match = false;
      }
      if (match) return JSON.parse(JSON.stringify(doc));
    }
    return null;
  }

  updateOne(filter, update) {
    for (const [id, doc] of this.docs.entries()) {
      let match = true;

      for (const [key, condition] of Object.entries(filter)) {
        if (typeof condition === "object" && condition !== null) {
          if (condition.$lt !== undefined && !(doc[key] < condition.$lt)) match = false;
          if (condition.$gt !== undefined && !(doc[key] > condition.$gt)) match = false;
        } else if (doc[key] !== condition) {
          match = false;
        }
      }

      if (match) {
        const updated = { ...doc };
        if (update.$set) {
          Object.assign(updated, update.$set);
        }
        if (update.$push) {
          for (const [k, v] of Object.entries(update.$push)) {
            updated[k] = updated[k] ? [...updated[k], v] : [v];
          }
        }
        validateSchema(updated, this.schemaDef, this.name);
        this.docs.set(id, updated);
        return { matchedCount: 1, modifiedCount: 1, acknowledged: true };
      }
    }
    return { matchedCount: 0, modifiedCount: 0, acknowledged: true };
  }
}

console.log("=".repeat(70));
console.log("  FOOD DELIVERY DASHBOARD: MONGODB SCHEMAS, INDEXES & DEMO");
console.log("=".repeat(70));

const db = {
  orders: new MockMongoCollection("orders", orderJsonSchema),
  delivery_trackings: new MockMongoCollection("delivery_trackings", deliveryTrackingJsonSchema)
};

console.log("\n--- [STEP 1: CREATING INDEXES] ---");
db.orders.createIndex({ customerId: 1, status: 1, createdAt: -1 });
db.delivery_trackings.createIndex({ orderId: 1 }, { unique: true });
db.delivery_trackings.createIndex({ driverId: 1, status: 1 });

console.log("\n--- [STEP 2: INSERTING VALID ENTITIES] ---");
const order = {
  _id: "order_1001",
  customerId: "cust_alice",
  restaurantId: "rest_pizza_haven",
  items: [
    { itemId: "item_p1", name: "Margherita Pizza (Large)", quantity: 2, unitPrice: 14.99 },
    { itemId: "item_d1", name: "Iced Lemon Tea", quantity: 2, unitPrice: 3.50 }
  ],
  pricing: { subtotal: 36.98, deliveryFee: 3.99, tax: 3.32, totalAmount: 44.29 },
  status: "OUT_FOR_DELIVERY",
  deliveryAddress: {
    street: "742 Evergreen Terrace",
    city: "Springfield",
    postalCode: "97477",
    location: { type: "Point", coordinates: [-122.955, 44.053] }
  },
  createdAt: new Date("2026-11-27T09:30:00Z"),
  updatedAt: new Date("2026-11-27T09:35:00Z")
};
const orderRes = db.orders.insertOne(order);
console.log("✔ Order created:", orderRes.insertedId, "| Status:", order.status);

const tracking = {
  _id: "track_2001",
  orderId: "order_1001",
  driverId: "driver_dave_42",
  status: "IN_TRANSIT",
  driverLocation: { type: "Point", coordinates: [-122.960, 44.051] },
  estimatedDeliveryMinutes: 20,
  estimatedDeliveryTime: new Date("2026-11-27T09:55:00Z"),
  lastSequenceNumber: 10,
  statusHistory: [
    { status: "DRIVER_ASSIGNED", timestamp: new Date("2026-11-27T09:32:00Z") },
    { status: "ORDER_PICKED_UP", timestamp: new Date("2026-11-27T09:35:00Z") },
    { status: "IN_TRANSIT", timestamp: new Date("2026-11-27T09:37:00Z") }
  ],
  updatedAt: new Date("2026-11-27T09:37:00Z")
};
const trackRes = db.delivery_trackings.insertOne(tracking);
console.log("✔ DeliveryTracking created:", trackRes.insertedId, "| Driver:", tracking.driverId, "| ETA:", tracking.estimatedDeliveryMinutes, "mins");

console.log("\n--- [STEP 3: SCHEMA VALIDATION TESTS] ---");
try {
  console.log("Attempting to insert order with negative pricing / invalid status...");
  db.orders.insertOne({
    customerId: "cust_bob",
    restaurantId: "rest_burger",
    items: [],
    pricing: { totalAmount: -10 },
    status: "INVALID_STATUS_NAME"
  });
} catch (err) {
  console.log("✔ Caught expected validation error:\n ", err.message);
}

try {
  console.log("\nAttempting to set negative ETA in delivery_trackings...");
  validateSchema({
    orderId: "order_1001",
    status: "IN_TRANSIT",
    estimatedDeliveryMinutes: -5,
    lastSequenceNumber: 11,
    updatedAt: new Date()
  }, deliveryTrackingJsonSchema, "delivery_trackings");
} catch (err) {
  console.log("✔ Caught expected negative ETA validation error:\n ", err.message);
}

console.log("\n--- [STEP 4: EDGE CASE DEMONSTRATION] ---");
console.log("Scenario: Out-of-order GPS telemetry packet arrival due to mobile network fluctuation.");
console.log("Current Tracking State -> lastSequenceNumber: 10, ETA: 20 minutes");

console.log("\n[Event 1 arrives]: Ping seq #11 from driver (closer, ETA updated to 12 mins)");
const res1 = db.delivery_trackings.updateOne(
  { _id: "track_2001", lastSequenceNumber: { $lt: 11 } },
  {
    $set: {
      estimatedDeliveryMinutes: 12,
      lastSequenceNumber: 11,
      driverLocation: { type: "Point", coordinates: [-122.957, 44.052] },
      updatedAt: new Date("2026-11-27T09:42:00Z")
    }
  }
);
console.log(`Update result for Seq #11: matchedCount=${res1.matchedCount}, modifiedCount=${res1.modifiedCount} (APPLIED)`);
const currentDoc = db.delivery_trackings.findOne({ _id: "track_2001" });
console.log(`Current DB State: lastSequenceNumber=${currentDoc.lastSequenceNumber}, ETA=${currentDoc.estimatedDeliveryMinutes} mins`);

console.log("\n[Event 2 arrives LATE]: Delayed ping seq #10 arrives out-of-order (older ETA: 18 mins)");
console.log("Executing conditional update with guard: { lastSequenceNumber: { $lt: 10 } }");
const res2 = db.delivery_trackings.updateOne(
  { _id: "track_2001", lastSequenceNumber: { $lt: 10 } },
  {
    $set: {
      estimatedDeliveryMinutes: 18,
      lastSequenceNumber: 10,
      updatedAt: new Date("2026-11-27T09:40:00Z")
    }
  }
);

console.log(`Update result for Delayed Seq #10: matchedCount=${res2.matchedCount}, modifiedCount=${res2.modifiedCount} (SAFELY DROPPED)`);

const finalDoc = db.delivery_trackings.findOne({ _id: "track_2001" });
console.log(`\nFinal DB State: lastSequenceNumber=${finalDoc.lastSequenceNumber}, ETA=${finalDoc.estimatedDeliveryMinutes} mins`);
if (finalDoc.estimatedDeliveryMinutes === 12 && finalDoc.lastSequenceNumber === 11) {
  console.log("✔ SUCCESS: Race condition prevented! Newer ETA (12 mins) was NOT overwritten by stale packet.");
}

console.log("\n" + "=".repeat(70));
console.log("  DEMONSTRATION COMPLETED SUCCESSFULLY");
console.log("=".repeat(70));
