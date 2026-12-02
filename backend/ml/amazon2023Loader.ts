import zlib from 'node:zlib';
import readline from 'node:readline';
import { Readable } from 'node:stream';
import type { ReviewCategory } from '../../database/types.ts';
import { analyzeLexicon } from './lexicon.ts';
import { extractReviewFeatures } from './features.ts';

export interface Amazon2023RawRow {
  rating: number;
  title?: string;
  text: string;
  asin?: string;
  parent_asin?: string;
  user_id?: string;
  timestamp?: number;
  helpful_vote?: number;
  verified_purchase?: boolean;
}

export interface Amazon2023Sample {
  datasetName: string;
  platform: string;
  category: string;
  rating: number;
  reviewText: string;
  label: number;
  labelType: ReviewCategory;
  verifiedPurchase: boolean;
  helpfulVote: number;
}

export const AMAZON_2023_CATEGORIES = [
  'Electronics',
  'Cell_Phones_and_Accessories',
  'All_Beauty',
  'Appliances',
  'Software',
  'Home_and_Kitchen',
  'Beauty_and_Personal_Care',
  'Sports_and_Outdoors',
  'Toys_and_Games',
  'Video_Games',
  'Books',
  'Gift_Cards',
  'Automotive',
  'Pet_Supplies',
  'Office_Products',
  'Musical_Instruments',
] as const;

function cleanHtmlText(input: string): string {
  return input
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#34;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

export async function streamAmazon2023Category(
  category: string,
  maxLinesToScan = 6000,
  targetSamples = 240
): Promise<Amazon2023Sample[]> {
  const url = `https://mcauleylab.ucsd.edu/public_datasets/data/amazon_2023/raw/review_categories/${encodeURIComponent(
    category
  )}.jsonl.gz`;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30000);

  const response = await fetch(url, {
    signal: controller.signal,
    headers: { 'User-Agent': 'ReviewGuard-Dataset-Trainer/1.0' },
  });

  if (!response.ok || !response.body) {
    clearTimeout(timeout);
    throw new Error(`Failed to fetch Amazon Reviews'23 category "${category}" (HTTP ${response.status})`);
  }

  const gunzip = zlib.createGunzip();
  const nodeStream = Readable.fromWeb(response.body as unknown as import('stream/web').ReadableStream);
  nodeStream.pipe(gunzip);

  const rl = readline.createInterface({ input: gunzip, crlfDelay: Infinity });

  const genuinePool: Amazon2023Sample[] = [];
  const spamPool: Amazon2023Sample[] = [];
  const seenTexts = new Map<string, number>();
  const targetHalf = Math.floor(targetSamples / 2);

  let scanned = 0;

  try {
    for await (const line of rl) {
      scanned++;
      if (scanned > maxLinesToScan) break;
      if (genuinePool.length >= targetHalf && spamPool.length >= targetHalf) break;

      if (!line.trim()) continue;
      let row: Amazon2023RawRow;
      try {
        row = JSON.parse(line) as Amazon2023RawRow;
      } catch {
        continue;
      }

      const rawRating = Number(row.rating);
      if (!Number.isFinite(rawRating) || rawRating < 1 || rawRating > 5) continue;

      const title = cleanHtmlText(row.title ?? '');
      const body = cleanHtmlText(row.text ?? '');
      const combinedText = title && body && !body.toLowerCase().startsWith(title.toLowerCase())
        ? `${title}. ${body}`
        : body || title;

      if (combinedText.length < 12 || combinedText.length > 750) continue;

      const normalizedKey = combinedText.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 120);
      const dupCount = (seenTexts.get(normalizedKey) ?? 0) + 1;
      seenTexts.set(normalizedKey, dupCount);

      const verified = Boolean(row.verified_purchase);
      const helpful = Number(row.helpful_vote ?? 0);
      const lex = analyzeLexicon(combinedText, rawRating);
      const feat = extractReviewFeatures(combinedText, rawRating);

      // Signal 1: Hard abusive content -> label 1 (abusive)
      const hasSucksInsult = category !== 'Appliances' && /\bsucks\b/i.test(combinedText);
      if (lex.hardAbusiveHits.length > 0 || hasSucksInsult) {
        if (spamPool.length < targetHalf) {
          spamPool.push({
            datasetName: "Amazon Reviews'23 (McAuley Lab)",
            platform: 'Amazon',
            category,
            rating: rawRating,
            reviewText: combinedText,
            label: 1,
            labelType: 'abusive',
            verifiedPurchase: verified,
            helpfulVote: helpful,
          });
        }
        continue;
      }

      // Signal 2: Promo/solicitation, duplicate copy-paste, severe rating-sentiment contradiction,
      // or unverified zero-helpful extreme hype burst
      const severeMismatch =
        (!verified || helpful === 0) &&
        ((rawRating >= 4 && lex.lexiconSentiment <= -0.38) ||
          (rawRating <= 2 && lex.lexiconSentiment >= 0.45 && !/\b(update|until|except|however|stopped|return|returning)\b/i.test(combinedText)));
      const hypeBurst =
        !verified &&
        helpful === 0 &&
        rawRating === 5 &&
        (feat.engineered[7] > 0.45 || feat.engineered[8] > 0.35 || feat.engineered[10] > 0.25) &&
        lex.detectedFeatures.length === 0;
      const ultraShortUnverified =
        !verified && helpful === 0 && lex.rawTokens.length <= 4 && (rawRating === 5 || rawRating === 1);

      if (feat.promoMatched || dupCount >= 2 || severeMismatch || hypeBurst || ultraShortUnverified) {
        if (spamPool.length < targetHalf) {
          spamPool.push({
            datasetName: "Amazon Reviews'23 (McAuley Lab)",
            platform: 'Amazon',
            category,
            rating: rawRating,
            reviewText: combinedText,
            label: 1,
            labelType: 'spam',
            verifiedPurchase: verified,
            helpfulVote: helpful,
          });
        }
        continue;
      }

      // Signal 3: High-confidence genuine verified review with consistent tone
      // Include both detailed narratives and normal concise verified reviews
      const isConsistentVerified =
        verified &&
        lex.ratingSentimentGap <= 0.55 &&
        lex.abusiveHits.length === 0 &&
        feat.engineered[8] < 0.35 && // not all-caps shouting
        (helpful >= 1 || lex.rawTokens.length >= 2);

      if (isConsistentVerified) {
        if (genuinePool.length < targetHalf) {
          genuinePool.push({
            datasetName: "Amazon Reviews'23 (McAuley Lab)",
            platform: 'Amazon',
            category,
            rating: rawRating,
            reviewText: combinedText,
            label: 0,
            labelType: 'genuine',
            verifiedPurchase: verified,
            helpfulVote: helpful,
          });
        }
      }
    }
  } finally {
    clearTimeout(timeout);
    rl.close();
    gunzip.destroy();
    nodeStream.destroy();
    controller.abort();
  }

  // Balance output cleanly
  const count = Math.min(genuinePool.length, spamPool.length);
  const balanced: Amazon2023Sample[] = [];
  for (let i = 0; i < count; i++) {
    balanced.push(genuinePool[i], spamPool[i]);
  }
  // If one pool is smaller, include extra genuine up to targetSamples if spam pool was smaller
  if (balanced.length < targetSamples) {
    const remaining = targetSamples - balanced.length;
    const extraG = genuinePool.slice(count, count + Math.ceil(remaining / 2));
    const extraS = spamPool.slice(count, count + Math.floor(remaining / 2));
    balanced.push(...extraG, ...extraS);
  }
  return balanced;
}
