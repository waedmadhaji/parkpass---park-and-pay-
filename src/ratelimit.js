// Einfacher Rate-Limiter (gleitendes Zeitfenster, im Arbeitsspeicher).
// Bremst das Durchprobieren von QR-Codes und wiederholte Anfragen von einer Adresse.
export function createLimiter({ windowMs, max }) {
  const hits = new Map(); // key -> Zeitstempel[]

  return {
    hit(key, now = Date.now()) {
      const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
      if (recent.length >= max) {
        hits.set(key, recent);
        return { allowed: false, retryAfterMs: windowMs - (now - recent[0]) };
      }
      recent.push(now);
      hits.set(key, recent);
      if (hits.size > 10_000) this.prune(now);
      return { allowed: true, retryAfterMs: 0 };
    },
    prune(now = Date.now()) {
      for (const [key, list] of hits) {
        const recent = list.filter((t) => now - t < windowMs);
        if (recent.length) hits.set(key, recent); else hits.delete(key);
      }
    },
  };
}
