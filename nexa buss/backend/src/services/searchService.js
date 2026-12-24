/**
 * Fuzzy search & typo tolerance utilities for NexaBus Smart Search.
 * Supports misspelled Bengaluru stop/route names (e.g., "majstic" -> "Majestic", "whitefeild" -> "Whitefield").
 */

export function levenshteinDistance(a, b) {
  const s = a.toLowerCase();
  const t = b.toLowerCase();
  if (s === t) return 0;
  if (!s.length) return t.length;
  if (!t.length) return s.length;

  const prev = Array.from({ length: t.length + 1 }, (_, i) => i);
  const curr = new Array(t.length + 1);

  for (let i = 1; i <= s.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= t.length; j++) {
      const cost = s[i - 1] === t[j - 1] ? 0 : 1;
      curr[j] = Math.min(curr[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= t.length; j++) prev[j] = curr[j];
  }
  return prev[t.length];
}

export function fuzzyScore(query, target) {
  const q = query.trim().toLowerCase();
  const t = target.trim().toLowerCase();
  if (!q) return 1;
  if (t.includes(q)) return 1;

  const words = t.split(/[\s\-()]+/).filter(Boolean);
  let best = 0;
  for (const w of words) {
    if (w.startsWith(q)) return 0.92;
    const dist = levenshteinDistance(q, w);
    const maxLen = Math.max(q.length, w.length);
    const sim = 1 - dist / maxLen;
    if (sim > best) best = sim;
  }
  return best;
}

export const POPULAR_DESTINATIONS = [
  { name: 'Kempegowda Bus Station (Majestic)', area: 'Central Bengaluru', lat: 12.9778, lon: 77.5713 },
  { name: 'Whitefield TTMC', area: 'East Bengaluru', lat: 12.9698, lon: 77.7499 },
  { name: 'Electronic City Phase 1', area: 'South Bengaluru', lat: 12.8452, lon: 77.6602 },
  { name: 'Central Silk Board', area: 'Outer Ring Road', lat: 12.9177, lon: 77.6229 },
  { name: 'Hebbal', area: 'North Bengaluru', lat: 13.0358, lon: 77.5913 },
  { name: 'Marathahalli Bridge', area: 'East Bengaluru', lat: 12.9592, lon: 77.6974 },
];
