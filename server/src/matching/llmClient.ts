import type {
  LlmMatchVerdict,
  NormalizedSupplierRecord,
  ScoreBreakdown
} from '../../../shared/types.js';
import { config } from '../config.js';

function parseVerdictJson(rawText: string): LlmMatchVerdict | null {
  try {
    const start = rawText.indexOf('{');
    const end = rawText.lastIndexOf('}');
    if (start === -1 || end === -1) return null;
    const parsed = JSON.parse(rawText.slice(start, end + 1)) as {
      verdict?: string;
      confidenceDelta?: number;
      reasoning?: string;
    };
    if (
      parsed.verdict !== 'SAME_PROPERTY' &&
      parsed.verdict !== 'DIFFERENT_PROPERTY' &&
      parsed.verdict !== 'UNCERTAIN'
    ) {
      return null;
    }
    const delta =
      typeof parsed.confidenceDelta === 'number'
        ? Math.max(-0.15, Math.min(0.15, parsed.confidenceDelta))
        : 0;
    return {
      mode: 'LLM',
      verdict: parsed.verdict,
      confidenceDelta: delta,
      reasoning: parsed.reasoning || 'LLM semantic comparison completed.'
    };
  } catch {
    return null;
  }
}

function deterministicFallbackVerdict(
  left: NormalizedSupplierRecord,
  right: NormalizedSupplierRecord,
  breakdown: ScoreBreakdown,
  contradictions: string[]
): LlmMatchVerdict {
  if (contradictions.length > 0) {
    return {
      mode: 'HEURISTIC_FALLBACK',
      verdict: 'DIFFERENT_PROPERTY',
      confidenceDelta: -0.06,
      reasoning: `Flagged potential entity split: ${contradictions[0]}.`
    };
  }

  if (
    left.phoneNormalized &&
    right.phoneNormalized &&
    left.phoneNormalized === right.phoneNormalized &&
    breakdown.distanceMeters <= 250
  ) {
    return {
      mode: 'HEURISTIC_FALLBACK',
      verdict: 'SAME_PROPERTY',
      confidenceDelta: 0.06,
      reasoning: 'Matching reception phone number and sub-250m proximity support linking.'
    };
  }

  return {
    mode: 'HEURISTIC_FALLBACK',
    verdict: 'UNCERTAIN',
    confidenceDelta: 0,
    reasoning:
      'Ambiguous address or missing postal metadata; routed for admin confirmation.'
  };
}

/**
 * Invoked only for borderline pairs during offline/batch ingestion—never on agent search.
 */
export async function evaluateAmbiguousPair(
  left: NormalizedSupplierRecord,
  right: NormalizedSupplierRecord,
  breakdown: ScoreBreakdown,
  contradictions: string[]
): Promise<LlmMatchVerdict> {
  if (!config.openAiApiKey) {
    return deterministicFallbackVerdict(left, right, breakdown, contradictions);
  }

  const prompt = [
    'Compare two hotel supplier records and decide if they are the SAME_PROPERTY, DIFFERENT_PROPERTY, or UNCERTAIN.',
    `Record A (${left.supplier}): name="${left.rawName}", address="${left.rawAddress}", type="${left.propertyType}", stars=${left.starRating}, phone="${left.phoneNormalized}"`,
    `Record B (${right.supplier}): name="${right.rawName}", address="${right.rawAddress}", type="${right.propertyType}", stars=${right.starRating}, phone="${right.phoneNormalized}"`,
    `Distance: ${breakdown.distanceMeters}m. Contradictions detected: ${contradictions.join('; ') || 'none'}.`,
    'Reply strictly as JSON: {"verdict":"SAME_PROPERTY|DIFFERENT_PROPERTY|UNCERTAIN","confidenceDelta":number_between_-0.12_and_0.12,"reasoning":"short explanation"}'
  ].join('\n');

  try {
    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.openAiApiKey}`
      },
      body: JSON.stringify({
        model: config.openAiModel,
        temperature: 0,
        messages: [{ role: 'user', content: prompt }]
      })
    });

    if (!response.ok) {
      return deterministicFallbackVerdict(left, right, breakdown, contradictions);
    }

    const data = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = data.choices?.[0]?.message?.content ?? '';
    return (
      parseVerdictJson(content) ??
      deterministicFallbackVerdict(left, right, breakdown, contradictions)
    );
  } catch {
    return deterministicFallbackVerdict(left, right, breakdown, contradictions);
  }
}
