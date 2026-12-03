const http = require('node:http');
const { createApp } = require('../src/server');

function rawHttp(port, method, urlPath, headers = {}, body = null) {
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
        res.on('data', (d) => {
          raw += d;
        });
        res.on('end', () => {
          resolve({ status: res.statusCode, headers: res.headers, body: raw });
        });
      }
    );
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

async function main() {
  console.log('=== 1. Reproduce CORS Preflight Failure (CORS_MISCONFIGURED=1) ===');
  const broken = createApp({ corsMisconfigured: true });
  await new Promise((resolve) => broken.server.listen(0, '127.0.0.1', resolve));
  const brokenPort = broken.server.address().port;

  const badPreflight = await rawHttp(brokenPort, 'OPTIONS', '/api/questions/1/moderate', {
    Origin: 'http://localhost:5173',
    'Access-Control-Request-Method': 'PATCH',
    'Access-Control-Request-Headers': 'Content-Type, X-Moderator-Id'
  });
  console.log('Status:', badPreflight.status);
  console.log('Response Headers:', badPreflight.headers);
  await new Promise((resolve) => broken.server.close(resolve));

  console.log('\n=== 2. Verify Fixed CORS Preflight & Moderation Request ===');
  const fixed = createApp({ corsMisconfigured: false, allowedOrigin: 'http://localhost:5173' });
  await new Promise((resolve) => fixed.server.listen(0, '127.0.0.1', resolve));
  const fixedPort = fixed.server.address().port;

  const qRes = await rawHttp(
    fixedPort,
    'POST',
    '/api/questions',
    { Origin: 'http://localhost:5173' },
    { title: 'TLS handshake slow?', body: 'Checking keep-alive reuse.', authorId: 'user-1' }
  );
  console.log('POST /api/questions ->', qRes.status, qRes.body);

  const okPreflight = await rawHttp(fixedPort, 'OPTIONS', '/api/questions/1/moderate', {
    Origin: 'http://localhost:5173',
    'Access-Control-Request-Method': 'PATCH',
    'Access-Control-Request-Headers': 'Content-Type, X-Moderator-Id'
  });
  console.log('OPTIONS /api/questions/1/moderate ->', okPreflight.status);
  console.log('CORS Headers:', {
    'access-control-allow-origin': okPreflight.headers['access-control-allow-origin'],
    'access-control-allow-methods': okPreflight.headers['access-control-allow-methods'],
    'access-control-allow-headers': okPreflight.headers['access-control-allow-headers']
  });

  const modRes = await rawHttp(
    fixedPort,
    'PATCH',
    '/api/questions/1/moderate',
    { Origin: 'http://localhost:5173', 'X-Moderator-Id': 'mod-7' },
    { status: 'LOCKED', reason: 'Duplicate thread' }
  );
  console.log('PATCH /api/questions/1/moderate ->', modRes.status, modRes.body);

  await new Promise((resolve) => fixed.server.close(resolve));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
