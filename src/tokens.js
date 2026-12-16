import crypto from 'node:crypto';
import { validatePlate } from './plate.js';

export const HOUR = 3_600_000;
export const PERMIT_DURATION_MS = 24 * HOUR;

const sha256 = (value) => crypto.createHash('sha256').update(String(value)).digest('hex');

/**
 * Neuen Einmal-QR-Code erzeugen.
 * Der Klartext-Token wird nur hier zurückgegeben; in der Datenbank liegt nur der Hash.
 */
export function createToken(db, { label, area, validForHours = 72, now = Date.now() }) {
  const cleanLabel = String(label ?? '').trim();
  const cleanArea = String(area ?? '').trim();
  const hours = Number(validForHours);
  if (!cleanLabel || cleanLabel.length > 80) throw new Error('Bezeichnung fehlt oder ist zu lang (max. 80 Zeichen).');
  if (!cleanArea || cleanArea.length > 60) throw new Error('Parkfläche fehlt oder ist zu lang (max. 60 Zeichen).');
  if (!Number.isInteger(hours) || hours < 1 || hours > 720) throw new Error('Gültigkeit muss zwischen 1 und 720 Stunden liegen.');

  const token = crypto.randomBytes(16).toString('base64url'); // 128 Bit Zufall, nicht erratbar
  const res = db
    .prepare('INSERT INTO qr_tokens (token_hash, label, area, created_at, expires_at) VALUES (?, ?, ?, ?, ?)')
    .run(sha256(token), cleanLabel, cleanArea, now, now + hours * HOUR);
  return { id: Number(res.lastInsertRowid), token, expiresAt: now + hours * HOUR };
}

export function stateOf(row, now) {
  if (!row) return 'unknown';
  if (row.revoked_at) return 'revoked';
  if (row.redeemed_at) return 'used';
  if (row.expires_at <= now) return 'expired';
  return 'valid';
}

/** Zustand eines QR-Codes abfragen, ohne ihn zu verbrauchen. */
export function inspectToken(db, token, now = Date.now()) {
  const row = db.prepare('SELECT * FROM qr_tokens WHERE token_hash = ?').get(sha256(token));
  return { state: stateOf(row, now), row };
}

const MESSAGES = {
  unknown: 'Dieser QR-Code ist ungültig.',
  revoked: 'Dieser QR-Code wurde gesperrt.',
  used: 'Dieser QR-Code wurde bereits verwendet.',
  expired: 'Dieser QR-Code ist abgelaufen.',
};

/**
 * QR-Code einlösen: Kennzeichen erhält eine 24-Stunden-Parkerlaubnis.
 * Alles läuft in einer Transaktion, damit ein Code auch bei gleichzeitigen Anfragen
 * höchstens einmal eingelöst werden kann.
 */
export function redeemToken(db, token, plateInput, now = Date.now()) {
  const plate = validatePlate(plateInput);
  if (!plate.ok) return { ok: false, code: 'invalid_plate', message: plate.error };

  db.exec('BEGIN IMMEDIATE');
  try {
    const row = db.prepare('SELECT * FROM qr_tokens WHERE token_hash = ?').get(sha256(token));
    const state = stateOf(row, now);
    if (state !== 'valid') {
      db.exec('ROLLBACK');
      return { ok: false, code: state, message: MESSAGES[state] };
    }

    // Ein Kennzeichen darf pro Fläche nur eine aktive Erlaubnis haben (keine Verlängerung per neuem Code).
    const active = db
      .prepare('SELECT valid_until FROM permits WHERE plate_key = ? AND area = ? AND valid_until > ?')
      .get(plate.key, row.area, now);
    if (active) {
      db.exec('ROLLBACK');
      return {
        ok: false,
        code: 'already_active',
        message: 'Für dieses Kennzeichen besteht bereits eine gültige Parkerlaubnis auf dieser Fläche.',
        validUntil: active.valid_until,
      };
    }

    // Atomar verbrauchen: nur wenn der Code noch nicht eingelöst und nicht gesperrt ist.
    const claimed = db
      .prepare('UPDATE qr_tokens SET redeemed_at = ? WHERE id = ? AND redeemed_at IS NULL AND revoked_at IS NULL')
      .run(now, row.id);
    if (claimed.changes !== 1) {
      db.exec('ROLLBACK');
      return { ok: false, code: 'used', message: MESSAGES.used };
    }

    const publicId = crypto.randomBytes(9).toString('base64url');
    const validUntil = now + PERMIT_DURATION_MS;
    db.prepare(
      `INSERT INTO permits (public_id, plate_key, plate, area, token_id, valid_from, valid_until, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(publicId, plate.key, plate.display, row.area, row.id, now, validUntil, now);
    db.exec('COMMIT');

    return { ok: true, permit: { publicId, plate: plate.display, area: row.area, validFrom: now, validUntil } };
  } catch (err) {
    try { db.exec('ROLLBACK'); } catch { /* keine offene Transaktion */ }
    throw err;
  }
}

export function revokeToken(db, id, now = Date.now()) {
  const res = db
    .prepare('UPDATE qr_tokens SET revoked_at = ? WHERE id = ? AND redeemed_at IS NULL AND revoked_at IS NULL')
    .run(now, id);
  return res.changes === 1;
}

/** Simulierte Kennzeichenerkennung: Ist dieses Kennzeichen jetzt freigeschaltet? */
export function checkPlate(db, plateInput, now = Date.now()) {
  const plate = validatePlate(plateInput);
  if (!plate.ok) return { ok: false, message: plate.error };
  const rows = db
    .prepare('SELECT plate, area, valid_from, valid_until FROM permits WHERE plate_key = ? AND valid_until > ? AND valid_from <= ?')
    .all(plate.key, now, now);
  return { ok: true, allowed: rows.length > 0, permits: rows.map((r) => ({ ...r })) };
}

export function listPermits(db, now = Date.now()) {
  return db
    .prepare('SELECT plate, area, valid_from, valid_until FROM permits ORDER BY valid_from DESC LIMIT 200')
    .all()
    .map((r) => ({ ...r, active: r.valid_until > now }));
}

export function listTokens(db, now = Date.now()) {
  return db
    .prepare('SELECT id, label, area, created_at, expires_at, redeemed_at, revoked_at FROM qr_tokens ORDER BY created_at DESC LIMIT 200')
    .all()
    .map((r) => ({ ...r, state: stateOf(r, now) }));
}

export function getPermit(db, publicId, now = Date.now()) {
  const r = db
    .prepare('SELECT plate, area, valid_from, valid_until FROM permits WHERE public_id = ?')
    .get(publicId);
  return r ? { ...r, active: r.valid_until > now } : null;
}
