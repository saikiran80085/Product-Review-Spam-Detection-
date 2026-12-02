import { analyzeLexicon, type LexiconAnalysisResult } from './lexicon.ts';

export const ENGINEERED_FEATURE_NAMES = [
  'normalizedRating',
  'lexiconSentiment',
  'ratingSentimentGap',
  'extremeRatingMismatch',
  'negationDensity',
  'hardAbusiveFlag',
  'abusiveDensity',
  'exclamationDensity',
  'uppercaseRatio',
  'promoPatternFlag',
  'superlativeBurstRatio',
  'wordCountLog',
  'veryShortFlag',
  'typeTokenRatio',
  'avgWordLength',
  'featureMentionDensity',
  'firstPersonRatio',
  'digitDensity',
] as const;

const PROMO_REGEX =
  /(https?:\/\/|www\.|bit\.ly|t\.me\/|whatsapp|telegram|instagram|dm\s+me|check\s+my\s+(bio|profile)|coupon|voucher|cashback|referral|free\s+gift|paid\s+tester|\+\d{2,3}[-\s]?\d{7,10}|\.[a-z]{2,4}\/)/i;

const GENERIC_HYPE_WORDS = new Set([
  'best', 'bestest', 'ever', 'amazing', 'awesome', 'perfect', 'perfection', 'extraordinary',
  'unmatched', 'mindblowing', 'superb', 'must', 'now', '100', 'universe', 'history',
  'masterpiece', 'flawless', 'incredible', 'miracle', 'life', 'guys', 'five', 'stars',
]);

const FIRST_PERSON_WORDS = new Set(['i', 'me', 'my', 'mine', 'myself', 'we', 'our', 'ours']);

export interface ExtractedReviewFeatures {
  lexicon: LexiconAnalysisResult;
  tokensAndBigrams: string[];
  engineered: number[];
  promoMatched: boolean;
}

export function extractReviewFeatures(text: string, rating: number): ExtractedReviewFeatures {
  const lexicon = analyzeLexicon(text, rating);
  const rawTokens = lexicon.rawTokens;
  const tokenLen = Math.max(1, rawTokens.length);

  // Build unigrams + bigrams + rating/behavioral meta-tokens for Naive Bayes & TF-IDF
  const tokensAndBigrams: string[] = [];
  for (let i = 0; i < rawTokens.length; i++) {
    tokensAndBigrams.push(rawTokens[i]);
    if (i < rawTokens.length - 1) {
      tokensAndBigrams.push(`${rawTokens[i]}_${rawTokens[i + 1]}`);
    }
  }

  // Engineered features
  const normalizedRating = lexicon.normalizedRating;
  const lexiconSentiment = lexicon.lexiconSentiment;
  const ratingSentimentGap = lexicon.ratingSentimentGap;
  const extremeRatingMismatch =
    (rating >= 4 && lexiconSentiment < -0.12) || (rating <= 2 && lexiconSentiment > 0.15) ? 1 : 0;
  const negationDensity = Math.min(1, lexicon.negationCount / tokenLen);
  const hardAbusiveFlag = lexicon.hardAbusiveHits.length > 0 ? 1 : 0;
  const abusiveDensity = Math.min(1, lexicon.abusiveHits.length / tokenLen);

  const exclamationCount = (text.match(/!/g) ?? []).length;
  const exclamationDensity = Math.min(1, exclamationCount / Math.max(1, text.length / 15));

  const alphaChars = text.replace(/[^a-zA-Z]/g, '');
  const upperChars = text.replace(/[^A-Z]/g, '');
  const uppercaseRatio = alphaChars.length > 3 ? upperChars.length / alphaChars.length : 0;

  const promoMatched = PROMO_REGEX.test(text);
  const promoPatternFlag = promoMatched ? 1 : 0;

  let hypeCount = 0;
  let firstPersonCount = 0;
  let totalCharLen = 0;
  for (const tok of rawTokens) {
    if (GENERIC_HYPE_WORDS.has(tok)) hypeCount++;
    if (FIRST_PERSON_WORDS.has(tok)) firstPersonCount++;
    totalCharLen += tok.length;
  }

  const superlativeBurstRatio = Math.min(1, hypeCount / tokenLen);
  const wordCountLog = Math.min(1, Math.log1p(rawTokens.length) / 5);
  const veryShortFlag = rawTokens.length <= 4 ? 1 : 0;
  const uniqueRawCount = new Set(rawTokens).size;
  const typeTokenRatio = uniqueRawCount / tokenLen;
  const avgWordLength = Math.min(1, totalCharLen / tokenLen / 10);
  const featureMentionDensity = Math.min(1, lexicon.detectedFeatures.length / 4);
  const firstPersonRatio = Math.min(1, firstPersonCount / tokenLen);

  const digitCount = (text.match(/\d/g) ?? []).length;
  const digitDensity = Math.min(1, digitCount / Math.max(1, text.length));

  // Add discrete behavioral indicator tokens for NB/TF-IDF synergy
  if (rating >= 4) tokensAndBigrams.push('__RATING_HIGH__');
  else if (rating <= 2) tokensAndBigrams.push('__RATING_LOW__');
  else tokensAndBigrams.push('__RATING_MID__');

  if (ratingSentimentGap > 0.5) tokensAndBigrams.push('__GAP_HIGH__');
  if (extremeRatingMismatch === 1) tokensAndBigrams.push('__MISMATCH_EXTREME__');
  if (promoMatched) tokensAndBigrams.push('__PROMO_LINK__');
  if (hardAbusiveFlag === 1) tokensAndBigrams.push('__HARD_ABUSIVE__');
  if (uppercaseRatio > 0.35) tokensAndBigrams.push('__CAPS_HIGH__');
  if (exclamationCount >= 2) tokensAndBigrams.push('__EXCL_BURST__');
  if (typeTokenRatio < 0.7 && rawTokens.length >= 5) tokensAndBigrams.push('__LOW_DIVERSITY__');
  if (lexicon.detectedFeatures.length >= 1) tokensAndBigrams.push('__HAS_ASPECT__');

  return {
    lexicon,
    tokensAndBigrams,
    promoMatched,
    engineered: [
      normalizedRating,
      lexiconSentiment,
      ratingSentimentGap,
      extremeRatingMismatch,
      negationDensity,
      hardAbusiveFlag,
      abusiveDensity,
      exclamationDensity,
      uppercaseRatio,
      promoPatternFlag,
      superlativeBurstRatio,
      wordCountLog,
      veryShortFlag,
      typeTokenRatio,
      avgWordLength,
      featureMentionDensity,
      firstPersonRatio,
      digitDensity,
    ],
  };
}
