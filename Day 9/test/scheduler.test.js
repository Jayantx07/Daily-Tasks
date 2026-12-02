const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { spawn } = require('node:child_process');
const { createApp } = require('../src/server');

function makeTempLog() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'day9-scheduler-'));
  return { dir, logFile: path.join(dir, 'scheduler.log') };
}

function requestJson(port, method, urlPath, body) {
  return new Promise((resolve, reject) => {
    const payload = body ? JSON.stringify(body) : null;
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port,
        path: urlPath,
        method,
        headers: payload
          ? {
              'Content-Type': 'application/json',
              'Content-Length': Buffer.byteLength(payload)
            }
          : {}
      },
      (res) => {
        let raw = '';
        res.on('data', (chunk) => {
          raw += chunk;
        });
        res.on('end', () => {
          resolve({ status: res.statusCode, body: JSON.parse(raw) });
        });
      }
    );
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

test('creates non-overlapping bookings and rejects overlapping slots with 409', async () => {
  const { dir, logFile } = makeTempLog();
  const { server } = createApp({ logFile });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();

  try {
    const first = await requestJson(port, 'POST', '/api/bookings', {
      roomId: 'boardroom-a',
      memberName: 'Asha',
      startTime: '2026-12-03T09:00:00Z',
      endTime: '2026-12-03T10:00:00Z'
    });
    assert.equal(first.status, 201);
    assert.equal(first.body.booking.roomId, 'boardroom-a');

    // Overlapping slot on the same room must fail with 409 Conflict
    const overlap = await requestJson(port, 'POST', '/api/bookings', {
      roomId: 'boardroom-a',
      memberName: 'Rohan',
      startTime: '2026-12-03T09:30:00Z',
      endTime: '2026-12-03T10:30:00Z'
    });
    assert.equal(overlap.status, 409);
    assert.equal(overlap.body.code, 'BOOKING_OVERLAP');

    // Same time slot on a different room must succeed
    const otherRoom = await requestJson(port, 'POST', '/api/bookings', {
      roomId: 'focus-pod-1',
      memberName: 'Rohan',
      startTime: '2026-12-03T09:30:00Z',
      endTime: '2026-12-03T10:30:00Z'
    });
    assert.equal(otherRoom.status, 201);

    // Adjacent slot (10:00..11:00) on boardroom-a must succeed (no overlap)
    const adjacent = await requestJson(port, 'POST', '/api/bookings', {
      roomId: 'boardroom-a',
      memberName: 'Meera',
      startTime: '2026-12-03T10:00:00Z',
      endTime: '2026-12-03T11:00:00Z'
    });
    assert.equal(adjacent.status, 201);

    const logText = fs.readFileSync(logFile, 'utf8');
    assert.match(logText, /\[INFO\] Booked id=1 room=boardroom-a/);
    assert.match(logText, /\[WARN\] Overlap detected for room=boardroom-a/);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('simulated service fails with EADDRINUSE when port is occupied, then binds after blocker exits', async () => {
  const blocker = http.createServer((_req, res) => {
    res.writeHead(503);
    res.end('blocked');
  });
  await new Promise((resolve) => blocker.listen(0, '127.0.0.1', resolve));
  const { port } = blocker.address();

  // Attempt to start src/server.js on the occupied port
  const failedRun = await new Promise((resolve) => {
    const child = spawn(process.execPath, [path.join(__dirname, '..', 'src', 'server.js')], {
      env: { ...process.env, PORT: String(port), HOST: '127.0.0.1' }
    });
    let stderr = '';
    child.stderr.on('data', (d) => {
      stderr += d.toString();
    });
    child.on('exit', (code) => resolve({ code, stderr }));
  });

  assert.equal(failedRun.code, 1);
  assert.match(failedRun.stderr, /EADDRINUSE/);

  // Stop the conflicting blocker and verify the scheduler binds cleanly
  await new Promise((resolve) => blocker.close(resolve));

  const { dir, logFile } = makeTempLog();
  const { server } = createApp({ logFile });
  await new Promise((resolve) => server.listen(port, '127.0.0.1', resolve));
  try {
    const health = await requestJson(port, 'GET', '/health');
    assert.equal(health.status, 200);
    assert.equal(health.body.status, 'ok');
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
