const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { createApp } = require('../src/server');

function sendRequest(port, method, urlPath, body, headers = {}) {
  return new Promise((resolve, reject) => {
    const payload = body ? JSON.stringify(body) : null;
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port,
        path: urlPath,
        method,
        headers: {
          ...(payload
            ? {
                'Content-Type': 'application/json',
                'Content-Length': Buffer.byteLength(payload)
              }
            : {}),
          ...headers
        }
      },
      (res) => {
        let raw = '';
        res.on('data', (chunk) => {
          raw += chunk;
        });
        res.on('end', () => {
          resolve({
            status: res.statusCode,
            headers: res.headers,
            body: raw ? JSON.parse(raw) : null
          });
        });
      }
    );
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

test('Q&A lifecycle: voting, duplicate vote prevention, accepted answer, and moderation', async () => {
  const { server } = createApp();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();

  try {
    const qRes = await sendRequest(port, 'POST', '/api/questions', {
      title: 'How does CORS preflight work?',
      body: 'Browser blocks PATCH from localhost:5173.',
      authorId: 'user-asha'
    });
    assert.equal(qRes.status, 201);
    const qId = qRes.body.question.id;

    const aRes = await sendRequest(port, 'POST', `/api/questions/${qId}/answers`, {
      body: 'Server must respond to OPTIONS with Access-Control-Allow-Origin and PATCH.',
      authorId: 'user-rohan'
    });
    assert.equal(aRes.status, 201);
    const aId = aRes.body.answer.id;

    // Upvote succeeds
    const vote1 = await sendRequest(port, 'POST', `/api/answers/${aId}/vote`, {
      voterId: 'user-meera',
      direction: 'up'
    });
    assert.equal(vote1.status, 200);
    assert.equal(vote1.body.answer.score, 1);

    // Duplicate upvote by same voter fails with 409
    const dupVote = await sendRequest(port, 'POST', `/api/answers/${aId}/vote`, {
      voterId: 'user-meera',
      direction: 'up'
    });
    assert.equal(dupVote.status, 409);
    assert.equal(dupVote.body.code, 'DUPLICATE_VOTE');

    // Non-author cannot accept answer (403)
    const badAccept = await sendRequest(port, 'PATCH', `/api/questions/${qId}/accept`, {
      answerId: aId,
      actorId: 'user-rohan'
    });
    assert.equal(badAccept.status, 403);

    // Author accepts answer (200)
    const okAccept = await sendRequest(port, 'PATCH', `/api/questions/${qId}/accept`, {
      answerId: aId,
      actorId: 'user-asha'
    });
    assert.equal(okAccept.status, 200);
    assert.equal(okAccept.body.question.acceptedAnswerId, aId);

    // Moderator locks question (200), then voting is blocked (403)
    const modRes = await sendRequest(
      port,
      'PATCH',
      `/api/questions/${qId}/moderate`,
      { status: 'LOCKED', reason: 'Resolved and archived' },
      { 'X-Moderator-Id': 'mod-1' }
    );
    assert.equal(modRes.status, 200);
    assert.equal(modRes.body.question.status, 'LOCKED');

    const lockedVote = await sendRequest(port, 'POST', `/api/answers/${aId}/vote`, {
      voterId: 'user-other',
      direction: 'up'
    });
    assert.equal(lockedVote.status, 403);
    assert.equal(lockedVote.body.code, 'QUESTION_NOT_OPEN');
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('reproduces CORS preflight failure when misconfigured and verifies fixed preflight', async () => {
  // 1. Misconfigured server omits Access-Control-Allow-Origin, PATCH, and X-Moderator-Id
  const broken = createApp({ corsMisconfigured: true });
  await new Promise((resolve) => broken.server.listen(0, '127.0.0.1', resolve));
  const brokenPort = broken.server.address().port;

  try {
    const brokenPreflight = await sendRequest(
      brokenPort,
      'OPTIONS',
      '/api/questions/1/moderate',
      null,
      {
        Origin: 'http://localhost:5173',
        'Access-Control-Request-Method': 'PATCH',
        'Access-Control-Request-Headers': 'Content-Type, X-Moderator-Id'
      }
    );
    assert.equal(brokenPreflight.status, 204);
    assert.equal(brokenPreflight.headers['access-control-allow-origin'], undefined);
    assert.equal(brokenPreflight.headers['access-control-allow-methods'], 'GET, POST');
  } finally {
    await new Promise((resolve) => broken.server.close(resolve));
  }

  // 2. Fixed server returns matching Origin, PATCH, and X-Moderator-Id
  const fixed = createApp({ corsMisconfigured: false, allowedOrigin: 'http://localhost:5173' });
  await new Promise((resolve) => fixed.server.listen(0, '127.0.0.1', resolve));
  const fixedPort = fixed.server.address().port;

  try {
    const fixedPreflight = await sendRequest(
      fixedPort,
      'OPTIONS',
      '/api/questions/1/moderate',
      null,
      {
        Origin: 'http://localhost:5173',
        'Access-Control-Request-Method': 'PATCH',
        'Access-Control-Request-Headers': 'Content-Type, X-Moderator-Id'
      }
    );
    assert.equal(fixedPreflight.status, 204);
    assert.equal(fixedPreflight.headers['access-control-allow-origin'], 'http://localhost:5173');
    assert.match(fixedPreflight.headers['access-control-allow-methods'], /PATCH/);
    assert.match(fixedPreflight.headers['access-control-allow-headers'], /X-Moderator-Id/);
  } finally {
    await new Promise((resolve) => fixed.server.close(resolve));
  }
});
