const http = require('node:http');
const path = require('node:path');
const { createScheduler, SchedulerError, appendLog } = require('./scheduler');

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json',
    'Content-Length': Buffer.byteLength(body)
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
    });
    req.on('end', () => {
      if (!raw) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new SchedulerError('Invalid JSON body', 400, 'INVALID_JSON'));
      }
    });
    req.on('error', reject);
  });
}

function createApp(options = {}) {
  const logFile = options.logFile || path.join(__dirname, '..', 'logs', 'scheduler.log');
  const scheduler = createScheduler({ logFile });

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);

    try {
      if (req.method === 'GET' && url.pathname === '/health') {
        sendJson(res, 200, { status: 'ok', service: 'coworking-room-scheduler' });
        return;
      }

      if (req.method === 'GET' && url.pathname === '/api/rooms') {
        sendJson(res, 200, { rooms: scheduler.listRooms() });
        return;
      }

      if (req.method === 'GET' && url.pathname === '/api/bookings') {
        const roomId = url.searchParams.get('roomId') || undefined;
        sendJson(res, 200, { bookings: scheduler.listBookings(roomId) });
        return;
      }

      if (req.method === 'POST' && url.pathname === '/api/bookings') {
        const body = await readJsonBody(req);
        const booking = scheduler.createBooking(body);
        sendJson(res, 201, { booking });
        return;
      }

      sendJson(res, 404, { error: 'Not found' });
    } catch (err) {
      if (err instanceof SchedulerError) {
        sendJson(res, err.statusCode, { error: err.message, code: err.code });
        return;
      }
      appendLog(logFile, 'ERROR', `Unhandled request error: ${err.message}`);
      sendJson(res, 500, { error: 'Internal server error' });
    }
  });

  return { server, scheduler, logFile };
}

if (require.main === module) {
  const port = Number(process.env.PORT || 4009);
  const host = process.env.HOST || '127.0.0.1';
  const { server, logFile } = createApp();

  server.on('error', (err) => {
    const msg = `Failed to bind ${host}:${port} (${err.code}): ${err.message}`;
    appendLog(logFile, 'ERROR', msg);
    console.error(`[ERROR] ${msg}`);
    process.exit(1);
  });

  server.listen(port, host, () => {
    const msg = `Coworking room scheduler listening on http://${host}:${port}`;
    appendLog(logFile, 'INFO', msg);
    console.log(`[INFO] ${msg}`);
  });
}

module.exports = { createApp };
