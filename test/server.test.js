import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createServer } from '../server.mjs';
import { NOW } from './helpers.js';

test('sign-in, a whole inspection over HTTP, the report link and the records page', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'firebreak-'));
  const server = await createServer({ env: { FIREBREAK_PASSWORD: 'correct horse', FIREBREAK_PUBLIC_URL: 'https://fire.example' }, dataDir: dir, log: () => {}, now: () => NOW });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  let cookie = '';
  const call = async (method, p, body, headers = {}) => {
    const res = await fetch(base + p, { method, redirect: 'manual', headers: { 'X-Firebreak': '1', ...(cookie ? { Cookie: cookie } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
    const set = res.headers.get('set-cookie'); if (set) cookie = set.split(';')[0];
    const text = await res.text();
    let data = text; try { data = JSON.parse(text); } catch { /* html */ }
    return { status: res.status, data, headers: res.headers };
  };
  try {
    assert.equal((await call('GET', '/api/state')).status, 401);
    assert.equal((await call('POST', '/api/login', { password: 'correct horse' })).status, 200);
    assert.equal((await call('POST', '/api/technicians', { name: 'A. Tremblay' }, { 'X-Firebreak': '' })).status, 403);
    const tech = (await call('POST', '/api/technicians', { name: 'A. Tremblay', cert: 'CFAA 1' })).data.technicians[0].id;
    const client = (await call('POST', '/api/clients', { name: 'Lakeside Condos' })).data.client;
    const b = (await call('POST', '/api/buildings', { client, name: 'Lakeside Tower', address: '9 Shore Rd', city: 'Kingston', province: 'ON' })).data.building;
    await call('POST', `/api/buildings/${b}/import`, { csv: 'type,kind,location\nextinguisher,ABC dry chemical,Lobby\nextinguisher,CO2,Boiler room\n' });
    const st = await call('POST', '/api/inspections', { building: b, visit: 'extinguisher_annual', tech });
    const insp = st.data.inspection;
    const assets = st.data.inspections.find((i) => i.id === insp).assets;
    await call('POST', `/api/inspections/${insp}/assets/${assets[0]}`, { all: 'pass' });
    await call('POST', `/api/inspections/${insp}/assets/${assets[1]}`, { items: ['pass', 'pass', 'fail', 'pass', 'pass', 'pass', 'pass', 'pass', 'pass'], note: 'Gauge low', severity: 'impairment' });
    const done = await call('POST', `/api/inspections/${insp}/complete`, {});
    assert.equal(done.status, 200);
    const url = done.data.inspections.find((i) => i.id === insp).reportUrl;
    assert.match(url, /^https:\/\/fire\.example\/r\//);
    const rep = await call('GET', new URL(url).pathname);
    assert.equal(rep.status, 200);
    assert.match(rep.headers.get('content-security-policy'), /default-src 'none'/);
    assert.match(rep.data, /Annual extinguisher inspection/);
    assert.match(rep.data, /Impairment/);
    assert.match(rep.data, /A\. Tremblay/);
    const sh = await call('POST', `/api/buildings/${b}/share`, { on: true });
    const rec = await call('GET', new URL(sh.data.buildings[0].shareUrl).pathname);
    assert.match(rec.data, /Lakeside Tower/);
    assert.match(rec.data, /1 deficiency is open/);
    assert.equal((await call('GET', '/r/notarealkeyatall')).status, 404);
    assert.equal((await call('GET', '/app/../server.mjs')).status, 404);
    server.store.flush();
    assert.ok(fs.existsSync(path.join(dir, 'firebreak.json')));
  } finally {
    server.closeAllConnections();
    await new Promise((r) => server.close(r));
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
