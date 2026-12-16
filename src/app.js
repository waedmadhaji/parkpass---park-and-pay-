import crypto from 'node:crypto';
import express from 'express';
import QRCode from 'qrcode';
import { createLimiter } from './ratelimit.js';
import {
  createToken, inspectToken, redeemToken, revokeToken, checkPlate, listPermits, listTokens, getPermit,
} from './tokens.js';
import { redeemForm, tokenProblem, permitPage, adminPage, tokenCreatedPage } from './views.js';

const digest = (s) => crypto.createHash('sha256').update(String(s)).digest();
const safeEqual = (a, b) => crypto.timingSafeEqual(digest(a), digest(b));

export function createApp(db, { baseUrl, adminUser, adminPassword, now = () => Date.now(), limits = {} } = {}) {
  const app = express();
  app.disable('x-powered-by');

  const viewLimiter = createLimiter({ windowMs: 10 * 60_000, max: limits.view ?? 40 });
  const redeemLimiter = createLimiter({ windowMs: 10 * 60_000, max: limits.redeem ?? 10 });

  // Sicherheits-Header. Der Token steht in der URL, deshalb kein Referrer und kein Caching.
  app.use((req, res, next) => {
    res.set({
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; img-src data:; form-action 'self'; base-uri 'none'",
    });
    next();
  });
  app.use(express.urlencoded({ extended: false, limit: '4kb' }));

  const tooMany = (res, retryAfterMs) => {
    res.set('Retry-After', String(Math.ceil(retryAfterMs / 1000)));
    return res.status(429).send(tokenProblem('Zu viele Versuche. Bitte warten Sie einige Minuten und versuchen Sie es erneut.'));
  };

  // ---- Lieferant: QR-Code scannen, Kennzeichen eingeben ----
  app.get('/p/:token', (req, res) => {
    const limit = viewLimiter.hit(req.ip, now());
    if (!limit.allowed) return tooMany(res, limit.retryAfterMs);
    const { state, row } = inspectToken(db, req.params.token, now());
    if (state !== 'valid') return res.status(state === 'unknown' ? 404 : 410).send(tokenProblem(statusText(state)));
    res.send(redeemForm(req.params.token, { area: row.area }));
  });

  app.post('/p/:token', (req, res) => {
    const limit = redeemLimiter.hit(req.ip, now());
    if (!limit.allowed) return tooMany(res, limit.retryAfterMs);
    const result = redeemToken(db, req.params.token, req.body?.plate, now());
    if (result.ok) return res.redirect(303, `/permit/${result.permit.publicId}`);

    if (result.code === 'invalid_plate' || result.code === 'already_active') {
      const { row } = inspectToken(db, req.params.token, now());
      return res.status(result.code === 'invalid_plate' ? 422 : 409)
        .send(redeemForm(req.params.token, { error: result.message, plate: req.body?.plate ?? '', area: row?.area }));
    }
    res.status(result.code === 'unknown' ? 404 : 410).send(tokenProblem(result.message));
  });

  app.get('/permit/:id', (req, res) => {
    const permit = getPermit(db, req.params.id, now());
    if (!permit) return res.status(404).send(tokenProblem('Parkerlaubnis nicht gefunden.'));
    res.send(permitPage(permit));
  });

  // ---- Betreiber (geschützt per HTTP Basic Auth) ----
  const requireAdmin = (req, res, next) => {
    const [scheme, encoded] = (req.get('authorization') ?? '').split(' ');
    if (scheme === 'Basic' && encoded) {
      const [user, ...rest] = Buffer.from(encoded, 'base64').toString().split(':');
      if (safeEqual(user, adminUser) && safeEqual(rest.join(':'), adminPassword)) return next();
    }
    res.set('WWW-Authenticate', 'Basic realm="ParkPass Betreiber"').status(401).send('Anmeldung erforderlich');
  };
  // Schutz vor Cross-Site-Requests: Schreibzugriffe nur von der eigenen Seite.
  const sameOrigin = (req, res, next) => {
    if (req.get('sec-fetch-site') === 'cross-site') return res.status(403).send('Anfrage abgelehnt');
    next();
  };

  app.use('/admin', requireAdmin, sameOrigin);

  const renderAdmin = (res, extra = {}) =>
    res.send(adminPage({ tokens: listTokens(db, now()), permits: listPermits(db, now()), ...extra }));

  app.get('/', (req, res) => res.redirect('/admin'));

  app.get('/admin', (req, res) => {
    const plate = typeof req.query.check === 'string' ? req.query.check : '';
    const check = plate ? { plate, result: checkPlate(db, plate, now()) } : null;
    renderAdmin(res, { check });
  });

  app.post('/admin/tokens', async (req, res) => {
    try {
      const { id, token, expiresAt } = createToken(db, {
        label: req.body?.label, area: req.body?.area, validForHours: req.body?.hours, now: now(),
      });
      const url = `${baseUrl}/p/${token}`;
      const svg = (await QRCode.toString(url, { type: 'svg', margin: 1 })).replace('<svg ', '<svg class="qr" ');
      res.send(tokenCreatedPage({ svg, url, label: req.body.label.trim(), area: req.body.area.trim(), expiresAt, id }));
    } catch (err) {
      res.status(422);
      renderAdmin(res, { notice: `Fehler: ${err.message}` });
    }
  });

  app.post('/admin/tokens/:id/revoke', (req, res) => {
    const ok = revokeToken(db, Number(req.params.id), now());
    renderAdmin(res, { notice: ok ? 'QR-Code gesperrt.' : 'Fehler: QR-Code konnte nicht gesperrt werden (bereits eingelöst oder gesperrt).' });
  });

  app.use((req, res) => res.status(404).send(tokenProblem('Seite nicht gefunden.')));
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    console.error(err);
    res.status(500).send(tokenProblem('Es ist ein Fehler aufgetreten.'));
  });
  return app;
}

function statusText(state) {
  return {
    unknown: 'Dieser QR-Code ist ungültig.',
    revoked: 'Dieser QR-Code wurde gesperrt.',
    used: 'Dieser QR-Code wurde bereits verwendet.',
    expired: 'Dieser QR-Code ist abgelaufen.',
  }[state];
}
