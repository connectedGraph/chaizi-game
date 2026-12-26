import http from 'node:http';
import { createApp } from './app.ts';

const DEFAULT_PORT = 8686;
const DEFAULT_HOST = '127.0.0.1';

function resolvePort(raw: string | undefined): number {
  if (raw === undefined || raw.trim() === '') return DEFAULT_PORT;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 0 || value > 65535) return DEFAULT_PORT;
  return value;
}

const port = resolvePort(process.env.PORT);
const host = process.env.HOST && process.env.HOST.length > 0 ? process.env.HOST : DEFAULT_HOST;
const dbPath = process.env.CHAIZI_DB;

const app = createApp(dbPath ? { dbPath } : {});
const server = http.createServer(app.handler);

server.on('error', (err: NodeJS.ErrnoException) => {
  console.error(`chaizi-api failed to start: ${err.message}`);
  app.close();
  process.exit(1);
});

server.listen(port, host, () => {
  console.log(`chaizi-api listening on http://${host}:${port}`);
});

let shuttingDown = false;

function shutdown(signal: NodeJS.Signals): void {
  if (shuttingDown) return;
  shuttingDown = true;
  const forceTimer = setTimeout(() => {
    app.close();
    process.exit(0);
  }, 2000);
  forceTimer.unref();
  server.close(() => {
    clearTimeout(forceTimer);
    app.close();
    console.log(`chaizi-api stopped (${signal})`);
    process.exit(0);
  });
  server.closeAllConnections();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
