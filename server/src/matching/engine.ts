import type {
  ConfidenceTier,
  MatchCandidateDecision,
  NormalizedSupplierRecord,
  OverrideRule,
  ScoreBreakdown
} from '../../../shared/types.js';
import { config } from '../config.js';
import { haversineMeters, SpatialGridIndex } from './geo.js';
import { evaluateAmbiguousPair } from './llmClient.js';
import { addressSimilarity, attributeSimilarity, jaroWinkler, tokenSetRatio } from './similarity.js';

export function makePairKey(idA: string, idB: string): [string, string] {
  return idA < idB ? [idA, idB] : [idB, idA];
}

export function detectContradictions(
  left: NormalizedSupplierRecord,
  right: NormalizedSupplierRecord,
  distanceMeters: number
): string[] {
  const issues: string[] = [];

  if (distanceMeters > config.geoRadiusMeters) {
    issues.push(`Properties are ${distanceMeters}m apart (limit ${config.geoRadiusMeters}m)`);
  }

  if (left.propertyType !== right.propertyType) {
    const oneIsApartments =
      left.propertyType === 'Hotel Apartments' || right.propertyType === 'Hotel Apartments';
    if (oneIsApartments) {
      issues.push(
        `Property type mismatch (${left.propertyType} vs ${right.propertyType})`
      );
    }
  }

  if (Math.abs(left.starRating - right.starRating) > 1.5) {
    issues.push(`Star rating gap (${left.starRating}★ vs ${right.starRating}★)`);
  }

  if (
    left.phoneNormalized &&
    right.phoneNormalized &&
    left.phoneNormalized !== right.phoneNormalized
  ) {
    issues.push('Different property reception phone numbers');
  }

  if (left.postalCode && right.postalCode && left.postalCode !== right.postalCode) {
    issues.push(`Postal code mismatch (${left.postalCode} vs ${right.postalCode})`);
  }

  return issues;
}

export function computePairBreakdown(
  left: NormalizedSupplierRecord,
  right: NormalizedSupplierRecord,
  distanceMeters: number
): ScoreBreakdown {
  const nameTokenSet = tokenSetRatio(left.nameTokens, right.nameTokens);
  const nameJaroWinkler = jaroWinkler(left.normalizedName, right.normalizedName);
  const addrScore = addressSimilarity(left, right);
  const geoScore = Number(
    Math.max(0, 1 - distanceMeters / (config.geoRadiusMeters * 1.2)).toFixed(4)
  );
  const attrScore = attributeSimilarity(left, right);

  const weighted =
    0.34 * nameTokenSet +
    0.18 * nameJaroWinkler +
    0.22 * addrScore +
    0.16 * geoScore +
    0.1 * attrScore;

  return {
    nameTokenSet,
    nameJaroWinkler,
    addressSimilarity: addrScore,
    geoScore,
    distanceMeters,
    attributeScore: attrScore,
    llmAdjustment: 0,
    finalScore: Number(Math.min(1, Math.max(0, weighted)).toFixed(4))
  };
}

export async function scoreRecordPair(
  left: NormalizedSupplierRecord,
  right: NormalizedSupplierRecord,
  overrideRules: OverrideRule[] = []
): Promise<MatchCandidateDecision> {
  const [firstId, secondId] = makePairKey(left.recordId, right.recordId);
  const reviewId = `REV:${firstId}__${secondId}`;
  const distanceMeters = haversineMeters(
    left.latitude,
    left.longitude,
    right.latitude,
    right.longitude
  );

  const override = overrideRules.find(
    (rule) =>
      (rule.leftKey === firstId && rule.rightKey === secondId) ||
      (rule.leftKey === left.normalizedName && rule.rightKey === right.normalizedName) ||
      (rule.leftKey === right.normalizedName && rule.rightKey === left.normalizedName)
  );

  const breakdown = computePairBreakdown(left, right, distanceMeters);
  const contradictions = detectContradictions(left, right, distanceMeters);

  if (override?.action === 'FORCE_LINK') {
    return {
      reviewId,
      leftRecordId: left.recordId,
      rightRecordId: right.recordId,
      proposedCanonicalId: left.canonicalId ?? right.canonicalId,
      confidenceScore: 0.99,
      tier: 'HIGH',
      status: 'APPROVED',
      breakdown: { ...breakdown, finalScore: 0.99 },
      contradictions,
      reviewedBy: override.createdBy,
      reviewNote: override.reason,
      createdAt: override.createdAt,
      reviewedAt: override.createdAt
    };
  }

  if (override?.action === 'FORCE_SEPARATE') {
    return {
      reviewId,
      leftRecordId: left.recordId,
      rightRecordId: right.recordId,
      proposedCanonicalId: null,
      confidenceScore: 0.15,
      tier: 'LOW',
      status: 'REJECTED',
      breakdown: { ...breakdown, finalScore: 0.15 },
      contradictions: [...contradictions, `Admin override: ${override.reason}`],
      reviewedBy: override.createdBy,
      reviewNote: override.reason,
      createdAt: override.createdAt,
      reviewedAt: override.createdAt
    };
  }

  let finalScore = breakdown.finalScore;
  let llmVerdict = undefined;

  // Hard cap: contradictions prevent silent auto-linking even if name similarity is high
  if (contradictions.length > 0 && finalScore >= config.highConfidenceThreshold) {
    finalScore = Number((config.highConfidenceThreshold - 0.05).toFixed(4));
  }

  if (
    finalScore >= config.mediumConfidenceThreshold - 0.08 &&
    finalScore < config.highConfidenceThreshold + 0.04
  ) {
    llmVerdict = await evaluateAmbiguousPair(left, right, breakdown, contradictions);
    finalScore = Number(
      Math.min(1, Math.max(0, finalScore + llmVerdict.confidenceDelta)).toFixed(4)
    );
    if (contradictions.length > 0 && finalScore >= config.highConfidenceThreshold) {
      finalScore = Number((config.highConfidenceThreshold - 0.04).toFixed(4));
    }
  }

  const updatedBreakdown: ScoreBreakdown = {
    ...breakdown,
    llmAdjustment: llmVerdict?.confidenceDelta ?? 0,
    finalScore
  };

  let tier: ConfidenceTier = 'LOW';
  let status: MatchCandidateDecision['status'] = 'SEPARATE';

  if (finalScore >= config.highConfidenceThreshold && contradictions.length === 0) {
    tier = 'HIGH';
    status = 'AUTO_LINKED';
  } else if (
    finalScore >= config.mediumConfidenceThreshold &&
    distanceMeters <= config.geoRadiusMeters
  ) {
    tier = 'MEDIUM';
    status = 'PENDING_REVIEW';
  }

  return {
    reviewId,
    leftRecordId: left.recordId,
    rightRecordId: right.recordId,
    proposedCanonicalId: null,
    confidenceScore: finalScore,
    tier,
    status,
    breakdown: updatedBreakdown,
    contradictions,
    llmVerdict,
    createdAt: new Date().toISOString()
  };
}

export interface ResolutionRunResult {
  canonicalAssignments: Map<string, string>;
  decisions: MatchCandidateDecision[];
  blockedTraps: MatchCandidateDecision[];
}

/**
 * Clusters normalized supplier records into canonical properties using spatial blocking,
 * hybrid similarity, contradiction guards, and admin override rules.
 */
export async function resolveInventoryClusters(
  records: NormalizedSupplierRecord[],
  overrideRules: OverrideRule[] = []
): Promise<ResolutionRunResult> {
  const index = new SpatialGridIndex<NormalizedSupplierRecord>(0.01);
  for (const record of records) {
    index.insert(record);
  }

  const parent = new Map<string, string>();
  for (const r of records) parent.set(r.recordId, r.recordId);

  const findRoot = (id: string): string => {
    let curr = id;
    while (parent.get(curr) !== curr) {
      curr = parent.get(curr)!;
    }
    return curr;
  };

  const union = (a: string, b: string) => {
    const rootA = findRoot(a);
    const rootB = findRoot(b);
    if (rootA !== rootB) {
      parent.set(rootB, rootA);
    }
  };

  const seenPairs = new Set<string>();
  const decisions: MatchCandidateDecision[] = [];
  const blockedTraps: MatchCandidateDecision[] = [];

  for (const record of records) {
    const nearby = index.queryRadius(
      record.latitude,
      record.longitude,
      config.geoRadiusMeters
    );

    for (const candidate of nearby) {
      if (candidate.item.recordId === record.recordId) continue;
      if (candidate.item.supplier === record.supplier) continue;

      const [idA, idB] = makePairKey(record.recordId, candidate.item.recordId);
      const pairKey = `${idA}__${idB}`;
      if (seenPairs.has(pairKey)) continue;
      seenPairs.add(pairKey);

      const decision = await scoreRecordPair(record, candidate.item, overrideRules);
      decisions.push(decision);

      if (decision.status === 'AUTO_LINKED' || decision.status === 'APPROVED') {
        union(idA, idB);
      } else if (decision.contradictions.length > 0 && decision.status === 'SEPARATE') {
        blockedTraps.push(decision);
      }
    }
  }

  // Also track cross-city/far same-brand name-trap examples for transparency in the Admin Portal
  for (let i = 0; i < records.length; i++) {
    for (let j = i + 1; j < records.length; j++) {
      const a = records[i];
      const b = records[j];
      if (a.supplier === b.supplier || a.city !== b.city) continue;
      const [idA, idB] = makePairKey(a.recordId, b.recordId);
      const pairKey = `${idA}__${idB}`;
      if (seenPairs.has(pairKey)) continue;

      const nameScore = tokenSetRatio(a.nameTokens, b.nameTokens);
      if (nameScore >= 0.45) {
        const distanceMeters = haversineMeters(a.latitude, a.longitude, b.latitude, b.longitude);
        const breakdown = computePairBreakdown(a, b, distanceMeters);
        blockedTraps.push({
          reviewId: `TRAP:${pairKey}`,
          leftRecordId: idA,
          rightRecordId: idB,
          proposedCanonicalId: null,
          confidenceScore: breakdown.finalScore,
          tier: 'LOW',
          status: 'SEPARATE',
          breakdown,
          contradictions: [
            `Geo-blocked: ${distanceMeters}m apart despite ${(nameScore * 100).toFixed(0)}% name token overlap`
          ],
          createdAt: new Date().toISOString()
        });
      }
    }
  }

  const rootToCanonical = new Map<string, string>();
  const canonicalAssignments = new Map<string, string>();
  let propCounter = 1;

  for (const record of records) {
    const root = findRoot(record.recordId);
    let canonicalId = rootToCanonical.get(root);
    if (!canonicalId) {
      canonicalId = `PROP-${String(propCounter++).padStart(3, '0')}`;
      rootToCanonical.set(root, canonicalId);
    }
    canonicalAssignments.set(record.recordId, canonicalId);
  }

  return { canonicalAssignments, decisions, blockedTraps };
}
