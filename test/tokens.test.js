import test from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../src/db.js';
import { validatePlate } from '../src/plate.js';
import { createLimiter } from '../src/ratelimit.js';
import { createToken, redeemToken, revokeToken, checkPlate, inspectToken, HOUR } from '../src/tokens.js';

const T0 = Date.UTC(2026, 11, 18, 10, 0, 0);
const fresh = () => openDb(':memory:');
const mk = (db, extra = {}) => createToken(db, { label: 'Lieferant X', area: 'Hof A', now: T0, ...extra });

test('Kennzeichen: normalisiert und validiert', () => {
  assert.equal(validatePlate('b-ab 1234').key, 'BAB1234');
  assert.equal(validatePlate('  B  AB 1234 ').display, 'B AB 1234');
  assert.equal(validatePlate('').ok, false);
  assert.equal(validatePlate('<script>').ok, false);
  assert.equal(validatePlate('ABC').ok, false); // keine Ziffer
});

test('Erlaubnis gilt genau 24 Stunden ab Freischaltung', () => {
  const db = fresh();
  const { token } = mk(db);
  const t = T0 + 5 * HOUR;
  const res = redeemToken(db, token, 'B-AB 1234', t);
  assert.equal(res.ok, true);
  assert.equal(res.permit.validFrom, t);
  assert.equal(res.permit.validUntil, t + 24 * HOUR);
  assert.equal(checkPlate(db, 'BAB1234', t + 24 * HOUR - 1).allowed, true);
  assert.equal(checkPlate(db, 'BAB1234', t + 24 * HOUR).allowed, false);
});

test('QR-Code ist nur einmal verwendbar', () => {
  const db = fresh();
  const { token } = mk(db);
  assert.equal(redeemToken(db, token, 'B-AB 1234', T0).ok, true);
  const second = redeemToken(db, token, 'B-CD 5678', T0 + 1000);
  assert.equal(second.ok, false);
  assert.equal(second.code, 'used');
  assert.equal(checkPlate(db, 'B-CD 5678', T0 + 1000).allowed, false);
});

test('Abgelaufene, gesperrte und unbekannte Codes werden abgelehnt', () => {
  const db = fresh();
  const a = mk(db, { validForHours: 1 });
  assert.equal(redeemToken(db, a.token, 'B-AB 1234', T0 + 2 * HOUR).code, 'expired');
  const b = mk(db);
  assert.equal(revokeToken(db, b.id, T0), true);
  assert.equal(redeemToken(db, b.token, 'B-AB 1234', T0).code, 'revoked');
  assert.equal(redeemToken(db, 'gibt-es-nicht', 'B-AB 1234', T0).code, 'unknown');
});

test('Ungültiges Kennzeichen verbraucht den Code nicht', () => {
  const db = fresh();
  const { token } = mk(db);
  assert.equal(redeemToken(db, token, '???', T0).code, 'invalid_plate');
  assert.equal(inspectToken(db, token, T0).state, 'valid');
  assert.equal(redeemToken(db, token, 'B-AB 1234', T0).ok, true);
});

test('Ein Kennzeichen kann die Erlaubnis nicht per zweitem Code verlängern', () => {
  const db = fresh();
  assert.equal(redeemToken(db, mk(db).token, 'B-AB 1234', T0).ok, true);
  const second = mk(db);
  const res = redeemToken(db, second.token, 'b ab 1234', T0 + HOUR);
  assert.equal(res.code, 'already_active');
  assert.equal(inspectToken(db, second.token, T0 + HOUR).state, 'valid'); // Code bleibt nutzbar
  assert.equal(redeemToken(db, second.token, 'B-AB 1234', T0 + 25 * HOUR).ok, true); // nach Ablauf erlaubt
});

test('In der Datenbank steht nur der Hash, nie der Klartext-Token', () => {
  const db = fresh();
  const { token } = mk(db);
  const rows = db.prepare('SELECT * FROM qr_tokens').all();
  assert.equal(JSON.stringify(rows).includes(token), false);
  assert.match(rows[0].token_hash, /^[0-9a-f]{64}$/);
});

test('Eingaben für neue Codes werden geprüft', () => {
  const db = fresh();
  assert.throws(() => createToken(db, { label: '', area: 'A' }));
  assert.throws(() => createToken(db, { label: 'x', area: 'A', validForHours: 0 }));
  assert.throws(() => createToken(db, { label: 'x', area: 'A', validForHours: 9999 }));
});

test('Rate-Limiter sperrt nach Überschreiten und gibt später wieder frei', () => {
  const rl = createLimiter({ windowMs: 1000, max: 2 });
  assert.equal(rl.hit('ip', 0).allowed, true);
  assert.equal(rl.hit('ip', 10).allowed, true);
  assert.equal(rl.hit('ip', 20).allowed, false);
  assert.equal(rl.hit('andere-ip', 20).allowed, true);
  assert.equal(rl.hit('ip', 1100).allowed, true);
});
