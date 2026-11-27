const orderJsonSchema = {
  $jsonSchema: {
    bsonType: "object",
    required: ["customerId", "restaurantId", "items", "pricing", "status", "deliveryAddress", "createdAt"],
    properties: {
      _id: { bsonType: "objectId" },
      customerId: {
        bsonType: "string",
        description: "Customer identifier (must be non-empty string)"
      },
      restaurantId: {
        bsonType: "string",
        description: "Restaurant identifier"
      },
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
        enum: [
          "PLACED",
          "CONFIRMED",
          "PREPARING",
          "READY_FOR_PICKUP",
          "OUT_FOR_DELIVERY",
          "DELIVERED",
          "CANCELLED"
        ],
        description: "High-level state of the order"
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
                items: { bsonType: "number" }
              }
            }
          }
        }
      },
      createdAt: { bsonType: "date" },
      updatedAt: { bsonType: "date" }
    }
  }
};

const deliveryTrackingJsonSchema = {
  $jsonSchema: {
    bsonType: "object",
    required: ["orderId", "status", "estimatedDeliveryMinutes", "lastSequenceNumber", "updatedAt"],
    properties: {
      _id: { bsonType: "objectId" },
      orderId: {
        bsonType: "string",
        description: "1-to-1 reference linking tracking to order"
      },
      driverId: {
        bsonType: ["string", "null"],
        description: "Assigned delivery partner id (null until driver accepts)"
      },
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
        ],
        description: "Fine-grained real-time delivery status"
      },
      driverLocation: {
        bsonType: ["object", "null"],
        properties: {
          type: { enum: ["Point"] },
          coordinates: {
            bsonType: "array",
            minItems: 2,
            maxItems: 2,
            items: { bsonType: "number" }
          }
        }
      },
      estimatedDeliveryMinutes: {
        bsonType: "int",
        minimum: 0,
        maximum: 300,
        description: "Dynamic ETA remaining in minutes, cannot be negative"
      },
      estimatedDeliveryTime: {
        bsonType: "date",
        description: "Calculated ISO timestamp for delivery ETA"
      },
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
};

module.exports = {
  orderJsonSchema,
  deliveryTrackingJsonSchema
};
