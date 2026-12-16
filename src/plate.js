// Kennzeichen prüfen und normalisieren.
// Bewusst großzügig, weil Lieferanten auch ausländische Fahrzeuge haben können.

const ALLOWED = /^[A-ZÄÖÜ0-9][A-ZÄÖÜ0-9 \-]*$/;

export function validatePlate(input) {
  const raw = String(input ?? '').trim().toUpperCase().replace(/\s+/g, ' ');
  if (!raw) return { ok: false, error: 'Bitte ein Kennzeichen eingeben.' };
  if (raw.length > 15 || !ALLOWED.test(raw)) {
    return { ok: false, error: 'Das Kennzeichen enthält ungültige Zeichen. Erlaubt sind Buchstaben, Ziffern, Leerzeichen und Bindestrich.' };
  }
  // Schlüssel für den Abgleich: ohne Leerzeichen und Bindestriche ("B-AB 1234" == "BAB1234")
  const key = raw.replace(/[^A-ZÄÖÜ0-9]/g, '');
  if (key.length < 3 || key.length > 10 || !/\d/.test(key) || !/[A-ZÄÖÜ]/.test(key)) {
    return { ok: false, error: 'Das Kennzeichen ist unvollständig. Beispiel: B-AB 1234' };
  }
  return { ok: true, key, display: raw };
}
