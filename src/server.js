import crypto from 'node:crypto';
import { openDb } from './db.js';
import { createApp } from './app.js';

const port = Number(process.env.PORT || 3000);
const baseUrl = process.env.BASE_URL || `http://localhost:${port}`;
const adminUser = (process.env.ADMIN_USER || 'admin').trim();
let adminPassword = process.env.ADMIN_PASSWORD?.trim();
if (!adminPassword) {
  adminPassword = crypto.randomBytes(6).toString('hex');
  console.log(`Kein ADMIN_PASSWORD gesetzt. Für diesen Lauf gilt: Benutzer "${adminUser}", Passwort "${adminPassword}"`);
}

const db = openDb();
createApp(db, { baseUrl, adminUser, adminPassword }).listen(port, () => {
  console.log(`ParkPass läuft auf ${baseUrl}  (Betreiber: ${baseUrl}/admin)`);
});
