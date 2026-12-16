// HTML-Ausgabe. Alle dynamischen Werte laufen durch esc() (Schutz vor XSS).
export const esc = (value) =>
  String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const fmt = new Intl.DateTimeFormat('de-DE', { timeZone: 'Europe/Berlin', dateStyle: 'short', timeStyle: 'medium' });
export const fmtTime = (ms) => (ms ? fmt.format(new Date(ms)) : '–');

const STATE_LABEL = { valid: 'offen', used: 'eingelöst', expired: 'abgelaufen', revoked: 'gesperrt', unknown: 'unbekannt' };

const CSS = `
:root { color-scheme: light; }
* { box-sizing: border-box; }
body { margin: 0; font: 16px/1.5 system-ui, sans-serif; background: #f4f6f8; color: #1d2a33; }
main { max-width: 760px; margin: 0 auto; padding: 24px 16px 48px; }
h1 { font-size: 1.5rem; margin: 0 0 4px; } h2 { font-size: 1.1rem; margin: 28px 0 8px; }
.card { background: #fff; border-radius: 12px; padding: 20px; box-shadow: 0 1px 3px rgba(0,0,0,.08); }
label { display: block; font-weight: 600; margin: 12px 0 4px; }
input { width: 100%; padding: 12px; font-size: 1.1rem; border: 1px solid #b9c4cc; border-radius: 8px; }
button { margin-top: 16px; padding: 12px 20px; font-size: 1rem; border: 0; border-radius: 8px; background: #12608a; color: #fff; cursor: pointer; }
button.secondary { background: #e3e9ed; color: #1d2a33; margin: 0; padding: 6px 12px; }
.plate { font: 700 1.6rem/1 ui-monospace, monospace; letter-spacing: .08em; border: 3px solid #1d2a33; border-radius: 8px; padding: 10px 16px; display: inline-block; background: #fff; }
.ok { color: #14693a; } .err { color: #a32020; } .muted { color: #5c6b75; font-size: .9rem; }
table { width: 100%; border-collapse: collapse; font-size: .92rem; background: #fff; border-radius: 12px; overflow: hidden; }
th, td { text-align: left; padding: 8px 10px; border-bottom: 1px solid #e3e9ed; } th { background: #eef2f5; }
.badge { padding: 2px 8px; border-radius: 99px; font-size: .8rem; background: #e3e9ed; }
.badge.aktiv, .badge.offen { background: #d4efdf; } .badge.gesperrt, .badge.abgelaufen { background: #f5d5d5; }
svg.qr { width: 240px; height: 240px; }
form.inline { display: inline; } a { color: #12608a; }
`;

export const page = (title, body) => `<!doctype html>
<html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} · ParkPass</title><style>${CSS}</style></head>
<body><main>${body}</main></body></html>`;

export const redeemForm = (token, { error = '', plate = '', area = '' } = {}) =>
  page('Parkerlaubnis', `<div class="card">
  <h1>Parken freischalten</h1>
  <p class="muted">Fläche: <strong>${esc(area)}</strong> · Die Erlaubnis gilt 24 Stunden ab Freischaltung.</p>
  ${error ? `<p class="err" role="alert">${esc(error)}</p>` : ''}
  <form method="post" action="/p/${encodeURIComponent(token)}">
    <label for="plate">Fahrzeugkennzeichen</label>
    <input id="plate" name="plate" value="${esc(plate)}" placeholder="B-AB 1234" autocomplete="off" autocapitalize="characters" required maxlength="15" autofocus>
    <button type="submit">Freischalten</button>
  </form></div>`);

export const tokenProblem = (message) =>
  page('QR-Code nicht nutzbar', `<div class="card"><h1 class="err">Nicht möglich</h1><p>${esc(message)}</p>
  <p class="muted">Bitte wenden Sie sich an den Betreiber der Parkfläche.</p></div>`);

export const permitPage = (permit) =>
  page('Parkerlaubnis', `<div class="card">
  <h1 class="${permit.active ? 'ok' : 'err'}">${permit.active ? 'Freigabe erteilt' : 'Erlaubnis abgelaufen'}</h1>
  <p><span class="plate">${esc(permit.plate)}</span></p>
  <p>Fläche: <strong>${esc(permit.area)}</strong></p>
  <p>Gültig von <strong>${esc(fmtTime(permit.valid_from))}</strong><br>bis <strong>${esc(fmtTime(permit.valid_until))}</strong></p>
  <p class="muted">Das Kennzeichen wurde für 24 Stunden freigeschaltet (simulierte Freigabe).</p></div>`);

export const adminPage = ({ tokens, permits, notice = '', check = null }) => `${page('Betreiber', `
<h1>ParkPass · Betreiber</h1>
${notice ? `<p class="${notice.startsWith('Fehler') ? 'err' : 'ok'}" role="alert">${esc(notice)}</p>` : ''}
<div class="card"><h2 style="margin-top:0">Neuen QR-Code erzeugen</h2>
<form method="post" action="/admin/tokens">
  <label for="label">Bezeichnung (z. B. Lieferant / Lieferschein)</label><input id="label" name="label" required maxlength="80">
  <label for="area">Parkfläche</label><input id="area" name="area" value="Hof A" required maxlength="60">
  <label for="hours">Einlösbar innerhalb von (Stunden)</label><input id="hours" name="hours" type="number" value="72" min="1" max="720" required>
  <button type="submit">QR-Code erzeugen</button>
</form></div>

<h2>Kennzeichen prüfen (simulierte Erkennung)</h2>
<div class="card"><form method="get" action="/admin">
  <label for="check">Kennzeichen</label><input id="check" name="check" value="${esc(check?.plate ?? '')}" placeholder="B-AB 1234">
  <button type="submit">Prüfen</button></form>
  ${check?.result ? `<p class="${check.result.allowed ? 'ok' : 'err'}"><strong>${
    !check.result.ok ? esc(check.result.message) : check.result.allowed ? 'Freigeschaltet – Schranke würde öffnen.' : 'Keine gültige Erlaubnis.'}</strong></p>` : ''}
</div>

<h2>Parkerlaubnisse</h2>
<table><tr><th>Kennzeichen</th><th>Fläche</th><th>Von</th><th>Bis</th><th>Status</th></tr>
${permits.map((p) => `<tr><td>${esc(p.plate)}</td><td>${esc(p.area)}</td><td>${esc(fmtTime(p.valid_from))}</td><td>${esc(fmtTime(p.valid_until))}</td>
<td><span class="badge ${p.active ? 'aktiv' : 'abgelaufen'}">${p.active ? 'aktiv' : 'abgelaufen'}</span></td></tr>`).join('') || '<tr><td colspan="5" class="muted">Noch keine Erlaubnisse.</td></tr>'}</table>

<h2>QR-Codes</h2>
<table><tr><th>Bezeichnung</th><th>Fläche</th><th>Einlösbar bis</th><th>Status</th><th></th></tr>
${tokens.map((t) => `<tr><td>${esc(t.label)}</td><td>${esc(t.area)}</td><td>${esc(fmtTime(t.expires_at))}</td>
<td><span class="badge ${esc(STATE_LABEL[t.state])}">${esc(STATE_LABEL[t.state])}</span></td>
<td>${t.state === 'valid' ? `<form class="inline" method="post" action="/admin/tokens/${t.id}/revoke"><button class="secondary" type="submit">sperren</button></form>` : ''}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">Noch keine QR-Codes.</td></tr>'}</table>`)}`;

export const tokenCreatedPage = ({ svg, url, label, area, expiresAt }) =>
  page('QR-Code erzeugt', `<div class="card"><h1>QR-Code erzeugt</h1>
  <p>${esc(label)} · ${esc(area)}</p>
  <div>${svg}</div>
  <p>Link: <a href="${esc(url)}">${esc(url)}</a></p>
  <p class="muted">Einmal verwendbar, einlösbar bis ${esc(fmtTime(expiresAt))}. Der Code wird aus Sicherheitsgründen nur jetzt angezeigt und nicht im Klartext gespeichert.</p>
  <p><a href="/admin">Zurück zur Übersicht</a></p></div>`);
