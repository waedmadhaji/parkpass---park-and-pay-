# Dokumentation

## 1. Welche Technologien und KI-Tools habe ich verwendet?

**Technologien**
- **Node.js 22** mit **Express 5** für den Webserver. Eine Sprache und wenige Abhängigkeiten, läuft lokal mit `npm install` und `npm start`.
- **SQLite** über das in Node eingebaute Modul `node:sqlite`. Keine separate Datenbank und keine native Installation nötig, die Datei entsteht automatisch.
- **qrcode** erzeugt den QR-Code als SVG.
- Die Seiten sind serverseitig erzeugtes HTML ohne Frontend-Framework. Für das Formular braucht es kein JavaScript, es funktioniert auch auf einfachen Handys.
- **node:test** für die automatischen Tests.

**KI-Tools**
- **Claude (Anthropic)** habe ich als Entwicklungshilfe genutzt: für den ersten Entwurf des Codes, der Tests und der Dokumentation. Die Entscheidungen zu Aufbau und Missbrauchsschutz habe ich geprüft und kann sie erklären. Die Commits sind mit „Co-Authored-By: Claude" gekennzeichnet.

## 2. Wie habe ich verhindert, dass QR-Codes missbräuchlich verwendet werden?

Die Grundidee: **Jeder QR-Code gehört zu genau einer Lieferung und ist ein Einmal-Ticket.** Ein einziger fest aufgedruckter Code für alle wäre leicht zu teilen und zu fotografieren. Mehrere Schutzschichten greifen ineinander:

1. **Einmalnutzung.** Beim Einlösen wird der Code atomar als verbraucht markiert (`UPDATE … WHERE redeemed_at IS NULL` innerhalb einer Transaktion). Auch bei zwei gleichzeitigen Anfragen gewinnt nur eine. Ein weitergeschickter oder fotografierter Code ist danach wertlos.
2. **Ablauf.** Jeder Code hat eine Einlösefrist (Standard 72 Stunden). Nicht benutzte Codes verfallen von selbst. Die Erlaubnis selbst gilt genau 24 Stunden ab Freischaltung, nicht ab Erzeugung des Codes.
3. **Nicht erratbar.** Der Token besteht aus 128 Bit Zufall. In der Datenbank liegt nur der **SHA-256-Hash**, nicht der Klartext. Wer die Datenbank liest, kann daraus keine gültigen Links bauen.
4. **Sperren.** Der Betreiber kann einen noch offenen Code im Betreiberbereich sperren, z. B. wenn die Lieferung ausfällt.
5. **Keine Verlängerung per Trick.** Ein Kennzeichen hat pro Fläche höchstens eine aktive Erlaubnis. Wird ein zweiter Code für dasselbe Kennzeichen eingegeben, bleibt dieser Code unverbraucht und es wird nichts verlängert.
6. **Rate-Limit.** Pro IP-Adresse sind nur wenige Aufrufe pro 10 Minuten erlaubt (Einlösen: 10, Ansehen: 40). Das bremst das Durchprobieren von Codes.
7. **Eingabeprüfung.** Das Kennzeichen wird geprüft und normalisiert (Groß-/Kleinschreibung, Leerzeichen, Bindestrich), Ausgaben werden maskiert (Schutz vor XSS).
8. **Weitere Härtung.** Kein Caching und kein Referrer bei Seiten mit Token in der URL, Betreiberbereich per Passwort geschützt, Schreibzugriffe von fremden Seiten werden abgelehnt.

**Warum diese Entscheidung?** Sie ist einfach zu erklären und zu bedienen: Der Lieferant muss nur scannen und tippen, der Betreiber vergibt die Codes dort, wo ohnehin Lieferungen geplant werden. Die Alternative, ein fester Code pro Fläche, wäre bequemer, aber nur durch Rate-Limits und Kennzeichen-Regeln zu schützen und deutlich leichter zu missbrauchen.

**Grenzen (bewusst offen gelassen):** Wer den Link vor dem Lieferanten abfängt und zuerst einlöst, kann ein beliebiges Kennzeichen freischalten. Dagegen helfen kurze Fristen und das Sperren. Das Rate-Limit sitzt im Arbeitsspeicher und gilt nur pro Prozess und IP-Adresse.

## 3. Welche Annahmen habe ich bei der Umsetzung getroffen?

- Der **Betreiber erzeugt die QR-Codes** vorab pro Lieferung (z. B. mit dem Lieferschein). Ein fest angebrachter Code an der Einfahrt ist nicht vorgesehen.
- Die **Kennzeichenfreigabe wird simuliert**: Die Erlaubnis liegt in der Datenbank, und die Funktion „Kennzeichen prüfen" zeigt, ob eine Schranke öffnen würde. Eine Anbindung an die Kennzeichenerkennung gibt es nicht.
- **24 Stunden** beginnen bei der Eingabe des Kennzeichens, nicht bei der Erzeugung des Codes.
- Ein Kennzeichen darf **pro Fläche nur eine aktive Erlaubnis** haben.
- Die Kennzeichenprüfung ist **bewusst großzügig** (3–10 Zeichen, mindestens ein Buchstabe und eine Ziffer), weil auch ausländische Lieferanten kommen. Es wird nicht geprüft, ob das Kennzeichen wirklich existiert.
- Alle Zeiten werden in UTC gespeichert und in **Europe/Berlin** angezeigt.
- Der Betreiberbereich ist ein einfacher Zugang mit **einem gemeinsamen Passwort**. Für einen echten Einsatz wären Einzelkonten nötig.
- Es handelt sich um einen **lokalen Prototyp**, ohne HTTPS und ohne produktionsreife Dauerbetriebs-Funktionen.
- Personenbezogene Daten (Kennzeichen) werden bisher **unbegrenzt gespeichert**.

## 4. Welche Fragen würde ich vor einer produktiven Einführung klären?

**Fachlich**
- Wer erzeugt die Codes und wann: Disposition, Empfang, der Lieferant selbst über ein Portal? Gibt es schon Lieferdaten (Zeitfenster, Lieferschein), an die man sie koppeln kann?
- Soll ein Code für **mehrere Fahrzeuge** (Lieferant mit zwei Wagen) oder **mehrere Tage** gelten?
- Darf ein Lieferant sein Kennzeichen **nachträglich ändern**, z. B. bei Fahrzeugtausch? Wie wird verhindert, dass dadurch Erlaubnisse weitergegeben werden?
- Was gilt bei **längeren Anlieferungen** als Verlängerung? Soll ein Mitarbeiter eine Erlaubnis manuell verlängern oder beenden können?
- Sind **24 Stunden** immer richtig, oder braucht es je Fläche andere Dauern und Zeitfenster?

**Technisch**
- Wie sieht die **Schnittstelle zur Kennzeichenerkennung** aus (API, Echtzeit, Ausfallverhalten, Groß-/Kleinschreibung, Sonderzeichen, Ähnlichkeiten wie 0/O)?
- Welche **Last** ist zu erwarten, und wie viele Parkflächen und Betreiber gibt es (Mandantenfähigkeit)?
- Wo läuft die Anwendung (Hosting, HTTPS, Backups, Monitoring) und welche **Datenbank** soll produktiv genutzt werden?
- Rate-Limits über mehrere Server hinweg (zentral, z. B. in Redis) und Schutz vor Bots am Einlöse-Formular.
- Soll es **Einzelkonten und Rollen** im Betreiberbereich geben, mit Anbindung an ein bestehendes Login?

**Datenschutz und Recht**
- Wie lange dürfen **Kennzeichen** gespeichert werden (Löschfristen), und wer darf sie einsehen? Braucht es ein Verzeichnis der Verarbeitungstätigkeiten und einen Hinweis für Lieferanten auf der Eingabeseite?
- Wer haftet bei **missbräuchlicher Freischaltung**, und wie wird das nachvollzogen (Protokollierung)?

**Betrieb**
- Was passiert, wenn die Seite **nicht erreichbar** ist (kein Netz auf dem Hof)? Gibt es eine Rückfallregel für den Empfang?
- Wie werden **Support-Fälle** behandelt (Code funktioniert nicht, falsches Kennzeichen eingetippt)?
