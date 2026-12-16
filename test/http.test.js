import test from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../src/db.js';
import { createApp } from '../src/app.js';

async function withServer(fn, opts = {}) {
  const db = openDb(':memory:');
  const app = createApp(db, { baseUrl: 'http://x', adminUser: 'admin', adminPassword: 'pw', ...opts });
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  try { await fn(base); } finally { server.close(); }
}
const auth = { Authorization: `Basic ${Buffer.from('admin:pw').toString('base64')}` };
const form = (data) => ({ method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(data) });

async function newToken(base) {
  const res = await fetch(`${base}/admin/tokens`, { ...form({ label: 'Test', area: 'Hof A', hours: '24' }), headers: { ...auth, 'content-type': 'application/x-www-form-urlencoded' } });
  const html = await res.text();
  return html.match(/\/p\/([A-Za-z0-9_-]+)/)[1];
}

test('Kompletter Ablauf: Code erzeugen, scannen, Kennzeichen eingeben, Freigabe sehen', async () => {
  await withServer(async (base) => {
    const token = await newToken(base);
    assert.equal((await fetch(`${base}/p/${token}`)).status, 200);

    const post = await fetch(`${base}/p/${token}`, { ...form({ plate: 'B-AB 1234' }), redirect: 'manual' });
    assert.equal(post.status, 303);
    const confirm = await (await fetch(base + post.headers.get('location'))).text();
    assert.match(confirm, /Freigabe erteilt/);
    assert.match(confirm, /B-AB 1234/);

    const again = await fetch(`${base}/p/${token}`, form({ plate: 'B-CD 5678' }));
    assert.equal(again.status, 410);

    const admin = await (await fetch(`${base}/admin?check=BAB1234`, { headers: auth })).text();
    assert.match(admin, /Freigeschaltet/);
  });
});

test('Betreiberbereich verlangt Anmeldung', async () => {
  await withServer(async (base) => {
    assert.equal((await fetch(`${base}/admin`)).status, 401);
    assert.equal((await fetch(`${base}/admin`, { headers: { Authorization: 'Basic ' + Buffer.from('admin:falsch').toString('base64') } })).status, 401);
  });
});

test('Unbekannter QR-Code liefert 404', async () => {
  await withServer(async (base) => {
    assert.equal((await fetch(`${base}/p/unbekannt`)).status, 404);
  });
});

test('Rate-Limit greift beim wiederholten Einlösen', async () => {
  await withServer(async (base) => {
    let last;
    for (let i = 0; i < 4; i++) last = await fetch(`${base}/p/raten${i}`, form({ plate: 'B-AB 1234' }));
    assert.equal(last.status, 429);
  }, { limits: { redeem: 3 } });
});

test('Eingaben werden maskiert (kein XSS in der Betreiberansicht)', async () => {
  await withServer(async (base) => {
    await fetch(`${base}/admin/tokens`, { ...form({ label: '<img src=x onerror=alert(1)>', area: 'Hof A', hours: '1' }), headers: { ...auth, 'content-type': 'application/x-www-form-urlencoded' } });
    const html = await (await fetch(`${base}/admin`, { headers: auth })).text();
    assert.equal(html.includes('<img src=x'), false);
    assert.match(html, /&lt;img src=x/);
  });
});

test('Kennzeichen-Eingabe mit ungültigen Zeichen wird abgelehnt', async () => {
  await withServer(async (base) => {
    const token = await newToken(base);
    const res = await fetch(`${base}/p/${token}`, form({ plate: '<script>' }));
    assert.equal(res.status, 422);
    assert.equal((await fetch(`${base}/p/${token}`)).status, 200); // Code ist noch nutzbar
  });
});
