const http = require('node:http');

const port = Number(process.env.PORT || 4009);
const host = process.env.HOST || '127.0.0.1';

const blocker = http.createServer((_req, res) => {
  res.writeHead(503, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error: 'Legacy stale coworking daemon holding port' }));
});

blocker.listen(port, host, () => {
  console.log(`[SIMULATED BLOCKER] Holding ${host}:${port} (pid=${process.pid})`);
});
