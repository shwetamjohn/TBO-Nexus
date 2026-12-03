import type { NormalizedSupplierRecord } from '../../../shared/types.js';

export function levenshteinDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;

  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  const curr = new Array<number>(b.length + 1);

  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(curr[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= b.length; j++) {
      prev[j] = curr[j];
    }
  }
  return prev[b.length];
}

export function normalizedLevenshtein(a: string, b: string): number {
  if (!a && !b) return 1;
  const maxLen = Math.max(a.length, b.length);
  if (maxLen === 0) return 1;
  return 1 - levenshteinDistance(a, b) / maxLen;
}

export function jaroWinkler(s1: string, s2: string): number {
  if (s1 === s2) return 1;
  const len1 = s1.length;
  const len2 = s2.length;
  if (len1 === 0 || len2 === 0) return 0;

  const matchDist = Math.max(0, Math.floor(Math.max(len1, len2) / 2) - 1);
  const s1Matches = new Array<boolean>(len1).fill(false);
  const s2Matches = new Array<boolean>(len2).fill(false);

  let matches = 0;
  for (let i = 0; i < len1; i++) {
    const start = Math.max(0, i - matchDist);
    const end = Math.min(i + matchDist + 1, len2);
    for (let j = start; j < end; j++) {
      if (s2Matches[j] || s1[i] !== s2[j]) continue;
      s1Matches[i] = true;
      s2Matches[j] = true;
      matches++;
      break;
    }
  }

  if (matches === 0) return 0;

  let transpositions = 0;
  let k = 0;
  for (let i = 0; i < len1; i++) {
    if (!s1Matches[i]) continue;
    while (!s2Matches[k]) k++;
    if (s1[i] !== s2[k]) transpositions++;
    k++;
  }

  const jaro =
    (matches / len1 + matches / len2 + (matches - transpositions / 2) / matches) / 3;

  let prefix = 0;
  for (let i = 0; i < Math.min(4, len1, len2); i++) {
    if (s1[i] === s2[i]) prefix++;
    else break;
  }

  return Number((jaro + prefix * 0.1 * (1 - jaro)).toFixed(4));
}

// Mirrors RapidFuzz's token_set_ratio, softened when unshared tokens look like distinct locations
const GENERIC_HOSPITALITY_MODIFIERS = new Set([
  'dubai',
  'abu',
  'dhabi',
  'singapore',
  'hotel',
  'resort',
  'spa',
  'towers',
  'tower',
  'burj',
  'khalifa',
  'view',
  'metro',
  'uae'
]);

export function tokenSetRatio(tokensA: string[], tokensB: string[]): number {
  const setA = new Set(tokensA);
  const setB = new Set(tokensB);
  const intersection = [...setA].filter((t) => setB.has(t)).sort();
  if (intersection.length === 0) return 0;

  const diffA = [...setA].filter((t) => !setB.has(t)).sort();
  const diffB = [...setB].filter((t) => !setA.has(t)).sort();

  const sortedInter = intersection.join(' ');
  const combinedA = [...intersection, ...diffA].join(' ').trim();
  const combinedB = [...intersection, ...diffB].join(' ').trim();

  const baseScore = Math.max(
    normalizedLevenshtein(sortedInter, combinedA),
    normalizedLevenshtein(sortedInter, combinedB),
    normalizedLevenshtein(combinedA, combinedB)
  );

  // Penalize if both sides have non-generic unshared tokens (e.g., "jumeirah" vs "walk")
  const nonGenericA = diffA.filter((t) => !GENERIC_HOSPITALITY_MODIFIERS.has(t));
  const nonGenericB = diffB.filter((t) => !GENERIC_HOSPITALITY_MODIFIERS.has(t));
  if (nonGenericA.length > 0 && nonGenericB.length > 0) {
    return Number((baseScore * 0.72).toFixed(4));
  }

  return Number(baseScore.toFixed(4));
}

export function jaccardSimilarity(itemsA: string[], itemsB: string[]): number {
  const setA = new Set(itemsA.map((s) => s.toLowerCase()));
  const setB = new Set(itemsB.map((s) => s.toLowerCase()));
  if (setA.size === 0 && setB.size === 0) return 0.5;
  if (setA.size === 0 || setB.size === 0) return 0;

  let inter = 0;
  for (const item of setA) {
    if (setB.has(item)) inter++;
  }
  const union = setA.size + setB.size - inter;
  return union === 0 ? 0 : Number((inter / union).toFixed(4));
}

export function addressSimilarity(
  left: NormalizedSupplierRecord,
  right: NormalizedSupplierRecord
): number {
  const tokensA = left.normalizedAddress.split(' ').filter((w) => w.length > 1);
  const tokensB = right.normalizedAddress.split(' ').filter((w) => w.length > 1);
  const tokenJaccard = jaccardSimilarity(tokensA, tokensB);
  const seqScore = normalizedLevenshtein(left.normalizedAddress, right.normalizedAddress);
  const postalBonus =
    left.postalCode && right.postalCode && left.postalCode === right.postalCode ? 0.15 : 0;

  return Number(Math.min(1, 0.55 * tokenJaccard + 0.35 * seqScore + postalBonus).toFixed(4));
}

export function attributeSimilarity(
  left: NormalizedSupplierRecord,
  right: NormalizedSupplierRecord
): number {
  const starDelta = Math.abs(left.starRating - right.starRating);
  const starScore = Math.max(0, 1 - starDelta * 0.35);
  const typeScore = left.propertyType === right.propertyType ? 1 : 0.35;
  const amenityScore = jaccardSimilarity(
    left.normalizedAmenities,
    right.normalizedAmenities
  );
  const phoneBonus =
    left.phoneNormalized &&
    right.phoneNormalized &&
    left.phoneNormalized === right.phoneNormalized
      ? 0.2
      : 0;

  return Number(
    Math.min(1, 0.35 * starScore + 0.25 * typeScore + 0.25 * amenityScore + phoneBonus).toFixed(4)
  );
}
