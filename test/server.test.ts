import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { readdir } from 'node:fs/promises';
import { request } from 'node:http';
import { after, before, test } from 'node:test';

const PORT = 41_731;
const server = spawn(process.execPath, ['src/server.ts'], { env: { ...process.env, PORT: String(PORT) }, stdio: ['ignore', 'pipe', 'inherit'] });

before(() => once(server.stdout, 'data'));
after(() => server.kill());

/** Sends the path exactly as written. fetch would tidy up "../" first. */
async function statusOf(path: string, { host = `localhost:${PORT}`, method = 'GET' } = {}): Promise<number> {
  const call = request({ host: '127.0.0.1', port: PORT, path, method, headers: { host } });
  call.end();
  const [response] = await once(call, 'response');
  response.resume();
  return response.statusCode;
}

test('every file the page needs is served', async () => {
  const pageResponse = await fetch(`http://localhost:${PORT}/`);
  const html = await pageResponse.text();
  const linkedFiles = [...html.matchAll(/(?:href|src)="(\/[^"]+)"/g)].map((match) => match[1]);
  assert.ok(linkedFiles.includes('/app.js'));
  const scripts = (await readdir('public')).filter((file) => file.endsWith('.js')).map((file) => `/${file}`);
  for (const path of [...linkedFiles, ...scripts, '/vendor/lightweight-charts.js']) assert.equal(await statusOf(path), 200, path);
});

test('nothing else on disk can be reached', async () => {
  for (const path of ['/package.json', '/../package.json', '/..%2fpackage.json', '/.git/config', '/constructor']) {
    assert.equal(await statusOf(path), 404, path);
  }
});

test('requests for another host name are refused', async () => {
  assert.equal(await statusOf('/', { host: 'evil.example' }), 403);
  assert.equal(await statusOf('/api/forecast?market=gold', { host: 'evil.example' }), 403);
});

test('unknown markets, timeframes and methods are refused', async () => {
  assert.equal(await statusOf('/api/forecast?market=silver'), 400);
  assert.equal(await statusOf('/api/forecast?market=constructor'), 400);
  assert.equal(await statusOf('/api/forecast?market=gold&timeframe=2h'), 400);
  assert.equal(await statusOf('/', { method: 'POST' }), 405);
});
