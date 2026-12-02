import type {
  FeatureBreakdownItem,
  PlatformName,
  ReviewCategory,
} from '../../database/types.ts';
import { extractReviewFeatures } from './features.ts';
import {
  loadOrTrainModelArtifact,
  predictBoostedEnsemble,
  predictLogisticRegression,
  predictNaiveBayes,
  type TrainedModelArtifact,
} from './trainer.ts';

export interface InputReviewItem {
  reviewerName?: string;
  rating: number;
  reviewText: string;
  reviewDate?: string | null;
  verifiedPurchase?: boolean;
  helpfulVotes?: number;
}

export interface ClassifiedReviewOutput {
  reviewerName: string;
  rating: number;
  reviewText: string;
  reviewDate: string | null;
  verifiedPurchase: boolean;
  helpfulVotes: number;
  classification: ReviewCategory;
  spamProbability: number;
  lexiconSentiment: number;
  normalizedRating: number;
  ratingSentimentGap: number;
  baselineFlag: ReviewCategory;
  reasons: string[];
  detectedFeatures: string[];
  modelBreakdown: {
    baseline: ReviewCategory;
    naiveBayesProb: number;
    logisticRegressionProb: number;
    ensembleProb: number;
  };
}

export interface ProductClassificationResult {
  name: string;
  platform: PlatformName;
  sourceUrl: string | null;
  totalReviews: number;
  genuineCount: number;
  spamCount: number;
  abusiveCount: number;
  rawRating: number;
  adjustedRating: number;
  authenticityScore: number;
  verdict: string;
  featureBreakdown: FeatureBreakdownItem[];
  reviews: ClassifiedReviewOutput[];
}

function jaccardSimilarity(tokensA: string[], tokensB: string[]): number {
  const setA = new Set(tokensA);
  const setB = new Set(tokensB);
  if (setA.size === 0 || setB.size === 0) return 0;
  let intersection = 0;
  for (const t of setA) {
    if (setB.has(t)) intersection++;
  }
  const union = setA.size + setB.size - intersection;
  return union > 0 ? intersection / union : 0;
}

let cachedArtifact: TrainedModelArtifact | null = null;
let cachedVocabIndex: Map<string, number> | null = null;

export function getLoadedArtifact(forceReload = false): {
  artifact: TrainedModelArtifact;
  vocabIndex: Map<string, number>;
} {
  if (!cachedArtifact || forceReload) {
    cachedArtifact = loadOrTrainModelArtifact();
    cachedVocabIndex = new Map<string, number>();
    for (let i = 0; i < cachedArtifact.vocabulary.length; i++) {
      cachedVocabIndex.set(cachedArtifact.vocabulary[i], i);
    }
  }
  if (!cachedVocabIndex) {
    cachedVocabIndex = new Map<string, number>();
    for (let i = 0; i < cachedArtifact.vocabulary.length; i++) {
      cachedVocabIndex.set(cachedArtifact.vocabulary[i], i);
    }
  }
  return { artifact: cachedArtifact, vocabIndex: cachedVocabIndex };
}

export function resetCachedArtifact(artifact: TrainedModelArtifact): void {
  cachedArtifact = artifact;
  cachedVocabIndex = new Map<string, number>();
  for (let i = 0; i < artifact.vocabulary.length; i++) {
    cachedVocabIndex.set(artifact.vocabulary[i], i);
  }
}

export function classifySingleReview(
  text: string,
  rating: number,
  duplicateSimilarity = 0
): ClassifiedReviewOutput {
  const { artifact, vocabIndex } = getLoadedArtifact();
  const safeRating = Math.max(1, Math.min(5, Number.isFinite(rating) ? rating : 3));
  const extracted = extractReviewFeatures(text, safeRating);
  const lex = extracted.lexicon;

  const nb = predictNaiveBayes(extracted.tokensAndBigrams, artifact.naiveBayes);
  const lrProb = predictLogisticRegression(
    extracted,
    artifact.logisticRegression,
    vocabIndex,
    artifact.idf
  );
  const metaRow = [...extracted.engineered, nb.logOdds, lrProb];
  const ensProb = predictBoostedEnsemble(metaRow, artifact.boostedEnsemble.stumps);

  // Calibrated hybrid probability combining Logistic Regression (high-dimensional text+linguistic)
  // and AdaBoost Ensemble (non-linear interaction thresholds)
  let combinedProb = 0.45 * lrProb + 0.55 * ensProb;

  const reasons: string[] = [];

  if (lex.hardAbusiveHits.length > 0) {
    reasons.push(`Contains explicit/abusive language (${lex.hardAbusiveHits.slice(0, 3).join(', ')})`);
    combinedProb = Math.max(combinedProb, 0.92);
  }
  if (extracted.promoMatched) {
    reasons.push('Contains promotional link, referral code, or off-platform solicitation');
    combinedProb = Math.max(combinedProb, 0.94);
  }
  if (
    (safeRating >= 4 && lex.lexiconSentiment < -0.15) ||
    (safeRating <= 2 && lex.lexiconSentiment > 0.18)
  ) {
    reasons.push(
      `Severe star-rating vs. text sentiment contradiction (${safeRating}★ rating vs. ${lex.lexiconSentiment.toFixed(2)} sentiment)`
    );
  } else if (lex.ratingSentimentGap > 0.5) {
    reasons.push(`Moderate rating-sentiment discrepancy (gap ${lex.ratingSentimentGap.toFixed(2)})`);
  }

  if (duplicateSimilarity >= 0.72) {
    reasons.push(`Near-duplicate copy-paste pattern detected (${Math.round(duplicateSimilarity * 100)}% overlap)`);
    combinedProb = Math.max(combinedProb, 0.88);
  }

  const alphaLen = text.replace(/[^a-zA-Z]/g, '').length;
  const upperRatio = alphaLen > 6 ? text.replace(/[^A-Z]/g, '').length / alphaLen : 0;
  const exclCount = (text.match(/!/g) ?? []).length;
  if (upperRatio > 0.45 || exclCount >= 4) {
    reasons.push('Excessive capitalization or exclamation burst typical of astroturfing');
  }

  if (lex.rawTokens.length <= 2 && (safeRating === 5 || safeRating === 1)) {
    reasons.push('Very brief rating with minimal product detail');
  }

  const typeTokenRatio =
    lex.rawTokens.length > 0 ? new Set(lex.rawTokens).size / lex.rawTokens.length : 1;
  if (typeTokenRatio < 0.62 && lex.rawTokens.length >= 8) {
    reasons.push('Low lexical diversity / repetitive phrasing');
  }

  let classification: ReviewCategory = 'genuine';
  if (lex.hardAbusiveHits.length > 0) {
    classification = 'abusive';
  } else if (combinedProb >= 0.5) {
    classification = 'spam';
  }

  if (classification === 'genuine' && reasons.length === 0) {
    if (lex.detectedFeatures.length > 0) {
      reasons.push(
        `Consistent sentiment across ${lex.detectedFeatures.length} product aspect${lex.detectedFeatures.length > 1 ? 's' : ''}`
      );
    } else {
      reasons.push('Star rating aligns with contextual language tone');
    }
  }

  return {
    reviewerName: 'Anonymous Reviewer',
    rating: safeRating,
    reviewText: text.trim(),
    reviewDate: null,
    verifiedPurchase: false,
    helpfulVotes: 0,
    classification,
    spamProbability: Number(combinedProb.toFixed(4)),
    lexiconSentiment: lex.lexiconSentiment,
    normalizedRating: lex.normalizedRating,
    ratingSentimentGap: lex.ratingSentimentGap,
    baselineFlag: lex.baselineFlag,
    reasons,
    detectedFeatures: lex.detectedFeatures.map((f) => f.feature),
    modelBreakdown: {
      baseline: lex.baselineFlag,
      naiveBayesProb: Number(nb.probSpam.toFixed(4)),
      logisticRegressionProb: Number(lrProb.toFixed(4)),
      ensembleProb: Number(ensProb.toFixed(4)),
    },
  };
}

export function classifyProductReviews(params: {
  name: string;
  platform: PlatformName;
  sourceUrl?: string | null;
  reviews: InputReviewItem[];
}): ProductClassificationResult {
  const { name, platform, sourceUrl = null, reviews } = params;
  const cleanInputs = reviews.filter((r) => r.reviewText && r.reviewText.trim().length > 0);

  // Compute pairwise duplicate similarity within this product batch
  const tokenLists = cleanInputs.map((r) =>
    r.reviewText
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter(Boolean)
  );

  const duplicateScores = cleanInputs.map((_, idx) => {
    if (tokenLists[idx].length < 4) return 0;
    let maxSim = 0;
    for (let j = 0; j < cleanInputs.length; j++) {
      if (idx === j || tokenLists[j].length < 4) continue;
      const sim = jaccardSimilarity(tokenLists[idx], tokenLists[j]);
      if (sim > maxSim) maxSim = sim;
    }
    return maxSim;
  });

  const classified: ClassifiedReviewOutput[] = cleanInputs.map((item, idx) => {
    const result = classifySingleReview(item.reviewText, item.rating, duplicateScores[idx]);
    result.reviewerName = item.reviewerName?.trim() || `Customer #${idx + 1}`;
    result.reviewDate = item.reviewDate?.trim() || null;
    result.verifiedPurchase = Boolean(item.verifiedPurchase);
    result.helpfulVotes = Math.max(0, Math.floor(Number(item.helpfulVotes) || 0));

    const hasHardFlag =
      result.reasons.some(
        (r) =>
          r.includes('explicit/abusive') ||
          r.includes('promotional link') ||
          r.includes('Severe star-rating') ||
          r.includes('Near-duplicate')
      );

    // Calibrate verified purchase reviews that have no hard spam/contradiction/duplicate flags
    if (result.verifiedPurchase && !hasHardFlag) {
      const helpfulBonus = result.helpfulVotes >= 10 ? 0.85 : 1.0;
      result.spamProbability = Number((result.spamProbability * 0.58 * helpfulBonus).toFixed(4));
      if (result.spamProbability < 0.5 && result.classification === 'spam') {
        result.classification = 'genuine';
        result.reasons =
          result.detectedFeatures.length > 0
            ? [
                `Verified purchase with consistent feedback across ${result.detectedFeatures.length} product aspect${result.detectedFeatures.length > 1 ? 's' : ''}`,
              ]
            : ['Verified purchase with consistent rating and tone'];
      }
    }

    return result;
  });

  const totalReviews = classified.length;
  const genuineReviews = classified.filter((r) => r.classification === 'genuine');
  const spamReviews = classified.filter((r) => r.classification === 'spam');
  const abusiveReviews = classified.filter((r) => r.classification === 'abusive');

  const rawRating =
    totalReviews > 0
      ? Number((classified.reduce((acc, r) => acc + r.rating, 0) / totalReviews).toFixed(2))
      : 0;

  const adjustedRating =
    genuineReviews.length > 0
      ? Number(
          (
            genuineReviews.reduce((acc, r) => acc + r.rating, 0) / genuineReviews.length
          ).toFixed(2)
        )
      : rawRating;

  // Product authenticity score (0-100):
  // Combines genuine review share (70% weight), average non-spam confidence (20% weight), and low rating distortion (10% weight)
  const genuineShare = totalReviews > 0 ? genuineReviews.length / totalReviews : 0;
  const avgConfidenceGenuine =
    totalReviews > 0
      ? classified.reduce((acc, r) => acc + (1 - r.spamProbability), 0) / totalReviews
      : 0;
  const ratingDistortion = Math.min(1, Math.abs(rawRating - adjustedRating) / 2.5);
  const rawAuth =
    totalReviews > 0
      ? (0.68 * genuineShare + 0.22 * avgConfidenceGenuine + 0.1 * (1 - ratingDistortion)) * 100
      : 0;
  const authenticityScore = Number(Math.max(0, Math.min(100, rawAuth)).toFixed(1));

  let verdict = 'Insufficient Data';
  if (totalReviews > 0) {
    if (authenticityScore >= 80) verdict = 'Highly Genuine';
    else if (authenticityScore >= 60) verdict = 'Moderately Reliable';
    else if (authenticityScore >= 40) verdict = 'Mixed / Suspicious Activity';
    else verdict = 'Heavily Manipulated / High Spam Risk';
  }

  // Feature-level sentiment aggregation over GENUINE reviews (as specified in Chauhan et al. Section III.F)
  const featureStats = new Map<string, { pos: number; neg: number; neu: number }>();
  const targetPool = genuineReviews.length > 0 ? genuineReviews : classified;

  for (const rev of targetPool) {
    const extracted = extractReviewFeatures(rev.reviewText, rev.rating);
    for (const feat of extracted.lexicon.detectedFeatures) {
      const entry = featureStats.get(feat.feature) ?? { pos: 0, neg: 0, neu: 0 };
      if (feat.sentiment === 'positive') entry.pos++;
      else if (feat.sentiment === 'negative') entry.neg++;
      else entry.neu++;
      featureStats.set(feat.feature, entry);
    }
  }

  const featureBreakdown: FeatureBreakdownItem[] = Array.from(featureStats.entries())
    .map(([feature, counts]) => {
      const mentions = counts.pos + counts.neg + counts.neu;
      const sentimentScore =
        mentions > 0 ? Number(((counts.pos - counts.neg) / mentions).toFixed(2)) : 0;
      return {
        feature,
        positive: counts.pos,
        negative: counts.neg,
        neutral: counts.neu,
        mentions,
        sentimentScore,
      };
    })
    .sort((a, b) => b.mentions - a.mentions);

  return {
    name,
    platform,
    sourceUrl,
    totalReviews,
    genuineCount: genuineReviews.length,
    spamCount: spamReviews.length,
    abusiveCount: abusiveReviews.length,
    rawRating,
    adjustedRating,
    authenticityScore,
    verdict,
    featureBreakdown,
    reviews: classified,
  };
}
