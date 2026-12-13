import { readFile } from 'node:fs/promises';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { TIMEFRAMES, type Timeframe } from './data/timeframes.ts';
import { DataError, loadSeries } from './data/yahoo.ts';
import { forecast } from './forecast/forecast.ts';

const PORT = Number(process.env.PORT || 4173);
const ORIGIN = `http://localhost:${PORT}`;
const ALLOWED_HOSTS = [`localhost:${PORT}`, `127.0.0.1:${PORT}`];
const PROJECT_FOLDER = new URL('../', import.meta.url);

/** Gold is the COMEX future: Yahoo has no spot gold price. */
const SYMBOLS = new Map([
  ['gold', 'GC=F'],
  ['bitcoin', 'BTC-USD'],
]);

const CONTENT_TYPES: Record<string, string> = {
  html: 'text/html; charset=utf-8',
  css: 'text/css; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  mjs: 'text/javascript; charset=utf-8',
  svg: 'image/svg+xml',
};

/** Only these files are served, so no request can reach anything else on disk. */
const FILES: Record<string, string> = {
  '/': 'public/index.html',
  '/style.css': 'public/style.css',
  '/icon.svg': 'public/icon.svg',
  '/app.js': 'public/app.js',
  '/alerts.js': 'public/alerts.js',
  '/chart.js': 'public/chart.js',
  '/details.js': 'public/details.js',
  '/dom.js': 'public/dom.js',
  '/format.js': 'public/format.js',
  '/legend.js': 'public/legend.js',
  '/pattern-guide.js': 'public/pattern-guide.js',
  '/pattern-list.js': 'public/pattern-list.js',
  '/sound.js': 'public/sound.js',
  '/verdict.js': 'public/verdict.js',
  '/watchlist.js': 'public/watchlist.js',
  '/wording.js': 'public/wording.js',
  '/vendor/lightweight-charts.js': 'node_modules/lightweight-charts/dist/lightweight-charts.standalone.production.mjs',
};

async function handleRequest(request: IncomingMessage, response: ServerResponse): Promise<void> {
  // Another website could point its own domain name at this computer. Answer only to our own names.
  if (!ALLOWED_HOSTS.includes(request.headers.host ?? '')) {
    response.writeHead(403).end(`Open ${ORIGIN}`);
    return;
  }
  const url = new URL(request.url ?? '/', ORIGIN);
  if (request.method !== 'GET') {
    response.writeHead(405).end('Only GET is supported');
    return;
  }
  if (url.pathname === '/api/forecast') {
    await sendForecast(url.searchParams, response);
    return;
  }
  await sendFile(url.pathname, response);
}

async function sendForecast(query: URLSearchParams, response: ServerResponse): Promise<void> {
  const symbol = SYMBOLS.get(query.get('market') ?? '');
  const timeframe = query.get('timeframe') ?? 'auto';
  if (!symbol) return sendJson(response, 400, { error: 'Unknown market.' });
  if (!isTimeframe(timeframe)) return sendJson(response, 400, { error: 'Unknown timeframe.' });

  try {
    const answer = await forecast(timeframe, (each) => loadSeries(symbol, each), Date.now() / 1000);
    sendJson(response, 200, answer);
  } catch (error) {
    if (error instanceof DataError) return sendJson(response, 502, { error: error.message });
    throw error;
  }
}

const isTimeframe = (text: string): text is Timeframe | 'auto' => text === 'auto' || TIMEFRAMES.some((timeframe) => timeframe === text);

function sendJson(response: ServerResponse, status: number, value: unknown): void {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(value));
}

async function sendFile(path: string, response: ServerResponse): Promise<void> {
  const file = Object.hasOwn(FILES, path) ? FILES[path] : null;
  if (!file) {
    response.writeHead(404).end('Not found');
    return;
  }
  const extension = file.slice(file.lastIndexOf('.') + 1);
  const isLibrary = file.startsWith('node_modules/');
  const content = await readFile(new URL(file, PROJECT_FOLDER));
  response.writeHead(200, {
    'Content-Type': CONTENT_TYPES[extension],
    'Cache-Control': isLibrary ? 'max-age=86400' : 'no-cache',
    'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:",
    'X-Content-Type-Options': 'nosniff',
  });
  response.end(content);
}

const server = createServer(async (request, response) => {
  try {
    await handleRequest(request, response);
  } catch (error) {
    console.error(error);
    if (!response.headersSent) response.writeHead(500);
    response.end('{"error":"เซิร์ฟเวอร์มีปัญหา ดูรายละเอียดได้ในหน้าต่างที่เปิดโปรแกรมไว้"}');
  }
});
server.listen(PORT, '127.0.0.1', () => console.log(`Wickcast is running at ${ORIGIN}`));
