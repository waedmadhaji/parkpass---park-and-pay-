import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

// Zeiten werden als Unix-Millisekunden (UTC) gespeichert.
const SCHEMA = `
CREATE TABLE IF NOT EXISTS qr_tokens (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  token_hash   TEXT    NOT NULL UNIQUE,   -- nur der SHA-256-Hash, nie der Klartext
  label        TEXT    NOT NULL,          -- z. B. Lieferant / Lieferschein
  area         TEXT    NOT NULL,          -- Parkfläche
  created_at   INTEGER NOT NULL,
  expires_at   INTEGER NOT NULL,          -- bis wann der QR-Code eingelöst werden darf
  redeemed_at  INTEGER,                   -- gesetzt = verbraucht (Einmalnutzung)
  revoked_at   INTEGER                    -- gesetzt = vom Betreiber gesperrt
);

CREATE TABLE IF NOT EXISTS permits (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  public_id    TEXT    NOT NULL UNIQUE,   -- zufällige ID für die Bestätigungsseite
  plate_key    TEXT    NOT NULL,          -- normalisiert, für den Abgleich
  plate        TEXT    NOT NULL,          -- Anzeigeform
  area         TEXT    NOT NULL,
  token_id     INTEGER NOT NULL UNIQUE REFERENCES qr_tokens(id),
  valid_from   INTEGER NOT NULL,
  valid_until  INTEGER NOT NULL,
  created_at   INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_permits_plate ON permits (plate_key, area, valid_until);
`;

export function openDb(file = process.env.DB_FILE || 'data/parkpass.db') {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 3000;');
  db.exec(SCHEMA);
  return db;
}
