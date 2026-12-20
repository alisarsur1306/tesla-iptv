// Zero-dependency production server: serves dist/ statically and mounts the
// same /api/proxy handler used by the Vite dev server.
//
//   node server.js [--port N | --port=N] [--host H | --host=H]
//   PORT=8080 HOST=127.0.0.1 node server.js
//
// Defaults: port 7100, host 0.0.0.0

import http from 'node:http';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { handleProxy, handleXtreamApi, handleStream, handleExportM3u, handleDiag, handleHealth, handleUnavailable, handleResolve, handleLearn, isManaged, getRequiredKey, isKeyValid, primeSavedStreams } from './proxy/hlsProxy.mjs';
import { handleYouTube, handleServicesConfig } from './proxy/youtube.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.join(__dirname, 'dist');

function parseArgs(argv) {
  let port = process.env.PORT ? Number(process.env.PORT) : undefined;
  let host = process.env.HOST || undefined;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--port') port = Number(argv[++i]);
    else if (arg.startsWith('--port=')) port = Number(arg.slice('--port='.length));
    else if (arg === '--host') host = argv[++i];
    else if (arg.startsWith('--host=')) host = arg.slice('--host='.length);
  }
  return {
    port: Number.isFinite(port) && port > 0 ? port : 7100,
    host: host || '0.0.0.0',
  };
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.webmanifest': 'application/manifest+json',
  '.mp4': 'video/mp4',
  '.m3u8': 'application/vnd.apple.mpegurl',
  '.ts': 'video/mp2t',
  '.txt': 'text/plain; charset=utf-8',
};

async function serveStatic(req, res, pathname) {
  // Prevent path traversal.
  const safePath = path.normalize(decodeURIComponent(pathname)).replace(/^(\.\.[/\\])+/, '');
  let filePath = path.join(DIST_DIR, safePath);
  if (!filePath.startsWith(DIST_DIR)) {
    res.writeHead(403, { 'Content-Type': 'text/plain' });
    res.end('Forbidden');
    return;
  }

  let stat;
  try {
    stat = await fs.stat(filePath);
    if (stat.isDirectory()) {
      filePath = path.join(filePath, 'index.html');
      stat = await fs.stat(filePath);
    }
  } catch {
    // SPA fallback: unknown paths serve index.html (only for extension-less paths).
    if (!path.extname(pathname)) {
      filePath = path.join(DIST_DIR, 'index.html');
      try {
        stat = await fs.stat(filePath);
      } catch {
        res.writeHead(404, { 'Content-Type': 'text/plain' });
        res.end('Not found — did you run `npm run build`?');
        return;
      }
    } else {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('Not found');
      return;
    }
  }

  const ext = path.extname(filePath).toLowerCase();
  const headers = {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Content-Length': stat.size,
  };
  // Hash-fingerprinted assets are immutable; everything else: no-cache.
  headers['Cache-Control'] = filePath.includes(`${path.sep}assets${path.sep}`)
    ? 'public, max-age=31536000, immutable'
    : 'no-cache';

  res.writeHead(200, headers);
  const data = await fs.readFile(filePath);
  res.end(data);
}

const { port, host } = parseArgs(process.argv.slice(2));

// Crash visibility: the Render service dies mid-stream with nothing in the logs.
// Print the reason (and memory) before going down so the logs say why.
function memLine() {
  const m = process.memoryUsage();
  return `rss=${(m.rss / 1e6).toFixed(0)}MB heap=${(m.heapUsed / 1e6).toFixed(0)}MB ext=${(m.external / 1e6).toFixed(0)}MB`;
}
process.on('uncaughtException', (err) => {
  console.error(`UNCAUGHT (${memLine()})`, err);
  process.exit(1);
});
// Log but keep serving: rejections here are per-request (a dropped stream must
// not take down every other viewer). uncaughtException still exits — state is
// unknown after those.
process.on('unhandledRejection', (err) => {
  console.error(`UNHANDLED REJECTION (${memLine()})`, err);
});
process.on('exit', (code) => console.error(`process exit code=${code} (${memLine()})`));

function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(body);
}

// /config.json: reports ONLY whether the server holds an IPTV account
// ("managed" mode) — never the credentials themselves. The client uses this to
// skip the login screen; the account stays server-side. Key-gated when set.
function handleConfig(req, res, url) {
  const keyParam = url.searchParams.get('key') || '';
  if (getRequiredKey() && !isKeyValid(keyParam)) {
    sendJson(res, 403, { error: 'Invalid or missing access key', status: 403 });
    return true;
  }
  sendJson(res, 200, { managed: isManaged() });
  return true;
}

const server = http.createServer((req, res) => {
  res.setHeader('X-Node', process.version);
  res.setHeader('X-Rev', (process.env.RENDER_GIT_COMMIT || 'local').slice(0, 7));
  const url = new URL(req.url || '/', 'http://localhost');
  if (url.pathname === '/api/proxy') {
    res.on('close', () => console.log(`proxy done status=${res.statusCode} ${memLine()}`));
    void handleProxy(req, res);
    return;
  }
  if (url.pathname === '/api/stream') {
    res.on('close', () => console.log(`stream done status=${res.statusCode} ${memLine()}`));
    void handleStream(req, res);
    return;
  }
  if (url.pathname === '/api/resolve') {
    void handleResolve(req, res);
    return;
  }
  if (url.pathname === '/api/learn') {
    void handleLearn(req, res);
    return;
  }
  if (url.pathname === '/api/xt') {
    void handleXtreamApi(req, res);
    return;
  }
  if (url.pathname === '/api/export.m3u') {
    void handleExportM3u(req, res);
    return;
  }
  if (url.pathname === '/api/unavailable') {
    void handleUnavailable(req, res);
    return;
  }
  if (url.pathname === '/api/services') {
    handleServicesConfig(req, res);
    return;
  }
  if (url.pathname === '/api/yt/search' || url.pathname === '/api/yt/popular') {
    void handleYouTube(req, res);
    return;
  }
  if (url.pathname === '/api/diag') {
    void handleDiag(req, res);
    return;
  }
  if (url.pathname === '/api/health') {
    void handleHealth(req, res);
    return;
  }
  if (url.pathname === '/config.json' && handleConfig(req, res, url)) {
    return;
  }
  void serveStatic(req, res, url.pathname);
});

server.listen(port, host, () => {
  void primeSavedStreams();
  console.log(`Tesla IPTV Player listening on http://${host}:${port}`);
  console.log(`Serving ${DIST_DIR}`);
});
