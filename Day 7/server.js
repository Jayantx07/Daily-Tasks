const express = require('express');
const path = require('path');
const { Pool } = require('pg');

const PORT = Number(process.env.PORT || 3000);
const DATABASE_URL =
  process.env.DATABASE_URL ||
  `postgresql://${process.env.POSTGRES_USER || 'delivery_user'}:${process.env.POSTGRES_PASSWORD || 'delivery_pass'}@${process.env.DB_HOST || 'postgres'}:${process.env.DB_PORT || 5432}/${process.env.POSTGRES_DB || 'food_delivery'}`;

const VALID_STATUSES = [
  'PLACED',
  'PREPARING',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'CANCELLED',
];

const pool = new Pool({
  connectionString: DATABASE_URL,
  connectionTimeoutMillis: 3000,
  idleTimeoutMillis: 10000,
  max: 10,
});

// Prevent unhandled pool error events from crashing the process when DB restarts
pool.on('error', (err) => {
  console.error('[pg-pool] Unexpected idle client error:', err.message);
});

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

async function waitForDatabase(maxAttempts = 10, delayMs = 2000) {
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      await pool.query('SELECT 1');
      console.log(`[startup] Connected to PostgreSQL on attempt ${attempt}`);
      return;
    } catch (err) {
      console.warn(
        `[startup] DB not ready (attempt ${attempt}/${maxAttempts}): ${err.message}`
      );
      if (attempt === maxAttempts) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
}

function handleDbError(res, err) {
  console.error('[db-error]', err.message);
  return res.status(503).json({
    error: 'Database temporarily unavailable',
    retryable: true,
    detail: err.code || err.message,
  });
}

// Health check endpoint used by Docker Compose and load balancers
app.get('/health', async (_req, res) => {
  try {
    await pool.query('SELECT 1');
    return res.status(200).json({
      status: 'ok',
      service: 'food-delivery-dashboard',
      db: 'connected',
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    return res.status(503).json({
      status: 'degraded',
      service: 'food-delivery-dashboard',
      db: 'disconnected',
      error: err.code || err.message,
      timestamp: new Date().toISOString(),
    });
  }
});

// List all delivery orders ordered by most recently updated
app.get('/api/orders', async (_req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT id, order_code, restaurant_name, customer_name, courier_name,
              status, eta_minutes, updated_at, created_at
       FROM delivery_orders
       ORDER BY updated_at DESC, id DESC`
    );
    return res.json({ count: rows.length, orders: rows });
  } catch (err) {
    return handleDbError(res, err);
  }
});

// Create a new food delivery order
app.post('/api/orders', async (req, res) => {
  const { order_code, restaurant_name, customer_name, courier_name, eta_minutes } =
    req.body || {};

  if (!order_code || !restaurant_name || !customer_name) {
    return res.status(400).json({
      error: 'order_code, restaurant_name, and customer_name are required',
    });
  }

  const eta = eta_minutes !== undefined ? Number(eta_minutes) : 30;
  if (!Number.isInteger(eta) || eta < 0) {
    return res.status(400).json({
      error: 'eta_minutes must be a non-negative integer',
    });
  }

  try {
    const { rows } = await pool.query(
      `INSERT INTO delivery_orders
         (order_code, restaurant_name, customer_name, courier_name, status, eta_minutes)
       VALUES ($1, $2, $3, $4, 'PLACED', $5)
       RETURNING *`,
      [order_code.trim(), restaurant_name.trim(), customer_name.trim(), courier_name || 'Unassigned', eta]
    );
    return res.status(201).json(rows[0]);
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ error: 'order_code already exists' });
    }
    return handleDbError(res, err);
  }
});

// Update order status and/or delivery ETA
app.patch('/api/orders/:id/status', async (req, res) => {
  const orderId = Number(req.params.id);
  if (!Number.isInteger(orderId) || orderId <= 0) {
    return res.status(400).json({ error: 'Invalid order id' });
  }

  const { status, eta_minutes, courier_name } = req.body || {};

  if (status !== undefined && !VALID_STATUSES.includes(status)) {
    return res.status(400).json({
      error: `Invalid status. Allowed: ${VALID_STATUSES.join(', ')}`,
    });
  }

  if (eta_minutes !== undefined) {
    const parsedEta = Number(eta_minutes);
    if (!Number.isInteger(parsedEta) || parsedEta < 0) {
      return res.status(400).json({
        error: 'eta_minutes must be a non-negative integer',
      });
    }
  }

  if (status === undefined && eta_minutes === undefined && courier_name === undefined) {
    return res.status(400).json({
      error: 'Provide at least one of status, eta_minutes, or courier_name',
    });
  }

  try {
    const { rows } = await pool.query(
      `UPDATE delivery_orders
       SET status = COALESCE($1, status),
           eta_minutes = COALESCE($2, eta_minutes),
           courier_name = COALESCE($3, courier_name),
           updated_at = NOW()
       WHERE id = $4
       RETURNING *`,
      [
        status || null,
        eta_minutes !== undefined ? Number(eta_minutes) : null,
        courier_name || null,
        orderId,
      ]
    );

    if (rows.length === 0) {
      return res.status(404).json({ error: 'Order not found' });
    }

    return res.json(rows[0]);
  } catch (err) {
    return handleDbError(res, err);
  }
});

async function start() {
  try {
    await waitForDatabase();
    app.listen(PORT, () => {
      console.log(`[server] Food Delivery Dashboard listening on port ${PORT}`);
    });
  } catch (err) {
    console.error('[startup] Fatal: could not connect to database:', err.message);
    process.exit(1);
  }
}

start();
