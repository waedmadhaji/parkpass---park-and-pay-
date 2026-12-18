# ParkPass – digitale Parkplatzfreigabe per QR-Code

Kleiner, lokal lauffähiger Prototyp für die Park & Pay Bewerber-Challenge.
Ein Lieferant scannt einen QR-Code, gibt sein Kennzeichen ein und erhält eine Parkerlaubnis für 24 Stunden.

## So funktioniert es

1. Der **Betreiber** erzeugt im Betreiberbereich (`/admin`) für eine Lieferung einen QR-Code (Bezeichnung, Parkfläche, Einlösefrist).
2. Der **Lieferant** scannt den Code und kommt auf eine Eingabemaske (`/p/<token>`).
3. Er gibt sein **Kennzeichen** ein. Das Kennzeichen wird für **24 Stunden ab Freischaltung** freigegeben.
4. Die Erlaubnis wird **gespeichert** und im Betreiberbereich angezeigt. Dort lässt sich auch eine **Kennzeichenerkennung simulieren** („Kennzeichen prüfen").

Der QR-Code ist **einmal verwendbar** und läuft ab, siehe [docs/DOKUMENTATION.md](docs/DOKUMENTATION.md).

## Starten (Schritt für Schritt)

Voraussetzung: Node.js **22.13 oder neuer** (`node -v`).

### 1. Abhängigkeiten installieren

```bash
npm install
```

### 2. App starten

Am einfachsten auf jedem System (Mac, Linux, Windows):

```bash
npm start
```

Ohne gesetztes `ADMIN_PASSWORD` erzeugt die App beim Start ein zufälliges Passwort und gibt es in der Konsole aus.

Mit eigenem Passwort:

**Mac / Linux**

```bash
ADMIN_PASSWORD=geheim123 npm start
```

**Windows PowerShell**

```powershell
$env:ADMIN_PASSWORD="geheim123"; npm start
```

**Windows Eingabeaufforderung (cmd)**

```bat
set ADMIN_PASSWORD=geheim123&& npm start
```

Wichtig bei cmd: kein Leerzeichen vor `&&`, sonst gehört das Leerzeichen zum Passwort.

Die App läuft dann auf http://localhost:3000.

### Hinweis zu Windows cmd (Leerzeichen im Passwort)

In der Eingabeaufforderung (cmd) wird bei `set ADMIN_PASSWORD=geheim123 && npm start` das Leerzeichen vor `&&` Teil des Passworts. Der Login mit `geheim123` schlägt dann fehl, weil das Passwort `geheim123 ` (mit Leerzeichen am Ende) lautet. Der Server entfernt Leerzeichen am Anfang und Ende von `ADMIN_USER` und `ADMIN_PASSWORD` deshalb automatisch. Wer eine ältere Version nutzt, schreibt `set ADMIN_PASSWORD=geheim123&& npm start` ohne Leerzeichen oder startet einfach mit `npm start`.

Anmeldung im Betreiberbereich: Benutzer `admin` (kleingeschrieben), Passwort wie beim Start gesetzt oder in der Konsole ausgegeben.

## Ausprobieren

1. http://localhost:3000/admin öffnen, anmelden (Benutzer `admin`, Passwort wie oben).
2. Bezeichnung eintragen (z. B. „Lieferant Müller") und **QR-Code erzeugen**.
3. Den angezeigten Link öffnen (oder den QR-Code mit dem Handy scannen, siehe unten) und ein Kennzeichen eingeben, z. B. `B-AB 1234`.
4. Die Bestätigung zeigt Kennzeichen, Fläche und Gültigkeit. Im Betreiberbereich erscheint die Erlaubnis in der Liste.
5. **Kennzeichen prüfen**: `BAB1234` eingeben → „Freigeschaltet".
6. Den Link erneut öffnen → „bereits verwendet". Der Code funktioniert kein zweites Mal.

**Mit dem Handy scannen:** Handy und Rechner im selben WLAN, dann mit der Adresse des Rechners starten (IP-Adresse des eigenen Rechners einsetzen):

Mac / Linux:

```bash
BASE_URL=http://192.168.0.23:3000 ADMIN_PASSWORD=geheim123 npm start
```

Windows (cmd):

```bat
set BASE_URL=http://192.168.0.23:3000&& set ADMIN_PASSWORD=geheim123&& npm start
```

## Tests

```bash
npm test
```

15 automatische Tests (Einmalnutzung, 24-Stunden-Gültigkeit, Ablauf, Sperre, Rate-Limit, Eingabeprüfung, XSS-Schutz, kompletter HTTP-Ablauf).

## Einstellungen (Umgebungsvariablen)

| Variable | Standard | Bedeutung |
|---|---|---|
| `PORT` | `3000` | Port |
| `BASE_URL` | `http://localhost:<PORT>` | Basisadresse, die im QR-Code steht |
| `ADMIN_USER` | `admin` | Benutzer Betreiberbereich |
| `ADMIN_PASSWORD` | zufällig | Passwort Betreiberbereich |
| `DB_FILE` | `data/parkpass.db` | SQLite-Datei (wird automatisch angelegt) |

## Projektstruktur

```
src/server.js     Start
src/app.js        Routen, Sicherheits-Header, Betreiber-Login
src/tokens.js     Kernlogik: Token erzeugen, einlösen, prüfen
src/plate.js      Kennzeichen prüfen und normalisieren
src/ratelimit.js  Rate-Limiter
src/views.js      HTML-Seiten
src/db.js         SQLite-Schema
test/             Tests
docs/DOKUMENTATION.md  Technik, Missbrauchsschutz, Annahmen, offene Fragen
```
