const http = require('node:http');
const { createQaService, QaError } = require('./qaService');

function sendJson(res, statusCode, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json',
    'Content-Length': Buffer.byteLength(body),
    ...extraHeaders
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
        reject(new QaError('Invalid JSON payload', 400, 'INVALID_JSON'));
      }
    });
    req.on('error', reject);
  });
}

function buildCorsHeaders(req, { allowedOrigin, corsMisconfigured }) {
  const requestOrigin = req.headers.origin;
  if (!requestOrigin) return {};

  if (corsMisconfigured) {
    // Simulated misconfiguration: forgets PATCH & X-Moderator-Id and omits Allow-Origin on preflight
    return {
      'Access-Control-Allow-Methods': 'GET, POST',
      'Access-Control-Allow-Headers': 'Content-Type'
    };
  }

  if (allowedOrigin === '*' || requestOrigin === allowedOrigin) {
    return {
      'Access-Control-Allow-Origin': requestOrigin,
      'Access-Control-Allow-Methods': 'GET, POST, PATCH, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Moderator-Id',
      Vary: 'Origin'
    };
  }

  return {};
}

function createApp(options = {}) {
  const qa = createQaService();
  const allowedOrigin = options.allowedOrigin || process.env.ALLOWED_ORIGIN || 'http://localhost:5173';
  const corsMisconfigured =
    options.corsMisconfigured !== undefined
      ? options.corsMisconfigured
      : process.env.CORS_MISCONFIGURED === '1';

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const corsHeaders = buildCorsHeaders(req, { allowedOrigin, corsMisconfigured });

    if (req.method === 'OPTIONS') {
      res.writeHead(204, corsHeaders);
      res.end();
      return;
    }

    try {
      if (req.method === 'GET' && url.pathname === '/health') {
        sendJson(res, 200, { status: 'ok', service: 'community-qa-platform' }, corsHeaders);
        return;
      }

      if (req.method === 'GET' && url.pathname === '/api/questions') {
        sendJson(res, 200, { questions: qa.listQuestions() }, corsHeaders);
        return;
      }

      if (req.method === 'POST' && url.pathname === '/api/questions') {
        const body = await readJsonBody(req);
        const question = qa.createQuestion(body);
        sendJson(res, 201, { question }, corsHeaders);
        return;
      }

      const answerMatch = url.pathname.match(/^\/api\/questions\/(\d+)\/answers$/);
      if (req.method === 'POST' && answerMatch) {
        const body = await readJsonBody(req);
        const answer = qa.addAnswer(answerMatch[1], body);
        sendJson(res, 201, { answer }, corsHeaders);
        return;
      }

      const voteMatch = url.pathname.match(/^\/api\/answers\/(\d+)\/vote$/);
      if (req.method === 'POST' && voteMatch) {
        const body = await readJsonBody(req);
        const answer = qa.voteAnswer(voteMatch[1], body);
        sendJson(res, 200, { answer }, corsHeaders);
        return;
      }

      const acceptMatch = url.pathname.match(/^\/api\/questions\/(\d+)\/accept$/);
      if (req.method === 'PATCH' && acceptMatch) {
        const body = await readJsonBody(req);
        const question = qa.acceptAnswer(acceptMatch[1], body);
        sendJson(res, 200, { question }, corsHeaders);
        return;
      }

      const moderateMatch = url.pathname.match(/^\/api\/questions\/(\d+)\/moderate$/);
      if (req.method === 'PATCH' && moderateMatch) {
        const body = await readJsonBody(req);
        const moderatorId = req.headers['x-moderator-id'];
        const question = qa.moderateQuestion(moderateMatch[1], {
          moderatorId,
          status: body.status,
          reason: body.reason
        });
        sendJson(res, 200, { question }, corsHeaders);
        return;
      }

      sendJson(res, 404, { error: 'Not found' }, corsHeaders);
    } catch (err) {
      if (err instanceof QaError) {
        sendJson(res, err.statusCode, { error: err.message, code: err.code }, corsHeaders);
        return;
      }
      sendJson(res, 500, { error: 'Internal server error' }, corsHeaders);
    }
  });

  return { server, qa };
}

if (require.main === module) {
  const port = Number(process.env.PORT || 4010);
  const host = process.env.HOST || '127.0.0.1';
  const { server } = createApp();
  server.listen(port, host, () => {
    console.log(`[INFO] Community Q&A API listening on http://${host}:${port}`);
  });
}

module.exports = { createApp };
