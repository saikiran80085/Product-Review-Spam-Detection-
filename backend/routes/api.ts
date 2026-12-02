import express from 'express';
import {
  deleteProductById,
  getAllTrainingSamples,
  getLatestModelRun,
  getProductWithReviews,
  insertUploadedTrainingSamples,
  listProducts,
  saveProductAnalysis,
} from '../../database/db.ts';
import type { PlatformName } from '../../database/types.ts';
import {
  classifyProductReviews,
  classifySingleReview,
  getLoadedArtifact,
  resetCachedArtifact,
  type InputReviewItem,
} from '../ml/classifier.ts';
import { trainAllModels } from '../ml/trainer.ts';
import {
  AMAZON_2023_CATEGORIES,
  streamAmazon2023Category,
} from '../ml/amazon2023Loader.ts';
import { parseLabeledDatasetCsv, parseReviewsInput } from '../services/csvParser.ts';
import { detectPlatformFromUrl, fetchReviewsFromUrl } from '../services/reviewFetcher.ts';
import { SAMPLE_PRODUCTS } from '../services/sampleProducts.ts';

export const apiRouter = express.Router();

apiRouter.get('/health', (_req, res) => {
  res.json({ ok: true });
});

apiRouter.get('/samples', (_req, res) => {
  res.json(
    SAMPLE_PRODUCTS.map((s) => ({
      id: s.id,
      name: s.name,
      platform: s.platform,
      sourceUrl: s.sourceUrl,
      description: s.description,
      reviewCount: s.reviews.length,
    }))
  );
});

apiRouter.post('/analyze', async (req, res) => {
  try {
    const body = req.body as {
      mode?: 'url' | 'paste' | 'file' | 'sample';
      productName?: string;
      platform?: PlatformName;
      url?: string;
      rawText?: string;
      reviews?: InputReviewItem[];
      sampleId?: string;
      useAiSummary?: boolean;
    };

    let productName = (body.productName ?? '').trim();
    let platform: PlatformName = body.platform ?? 'Other';
    let sourceUrl: string | null = body.url?.trim() || null;
    let inputReviews: InputReviewItem[] = [];

    if (body.mode === 'sample' || body.sampleId) {
      const found = SAMPLE_PRODUCTS.find((s) => s.id === body.sampleId);
      if (!found) {
        return res.status(404).json({ error: 'Selected sample product was not found.' });
      }
      productName = found.name;
      platform = found.platform;
      sourceUrl = found.sourceUrl;
      inputReviews = found.reviews;
    } else if (body.mode === 'url') {
      if (!sourceUrl) {
        return res.status(400).json({ error: 'Please provide a product URL to analyze.' });
      }
      const fetched = await fetchReviewsFromUrl(sourceUrl);
      if (!fetched.success || fetched.reviews.length === 0) {
        return res.status(422).json({
          error: fetched.message ?? 'Could not extract reviews from the provided URL.',
          detectedName: fetched.name,
          detectedPlatform: fetched.platform,
        });
      }
      productName = productName || fetched.name;
      platform = fetched.platform;
      inputReviews = fetched.reviews;
    } else {
      if (Array.isArray(body.reviews) && body.reviews.length > 0) {
        inputReviews = body.reviews;
      } else if (typeof body.rawText === 'string' && body.rawText.trim().length > 0) {
        inputReviews = parseReviewsInput(body.rawText);
      }

      if (sourceUrl && (!body.platform || body.platform === 'Other')) {
        platform = detectPlatformFromUrl(sourceUrl);
      }
      if (!productName) {
        productName = `${platform} Product Audit`;
      }
    }

    if (inputReviews.length === 0) {
      return res.status(400).json({
        error:
          'No valid reviews were found to analyze. Provide at least one review line, CSV, or JSON array.',
      });
    }

    const result = classifyProductReviews({
      name: productName,
      platform,
      sourceUrl,
      reviews: inputReviews,
    });

    const saved = saveProductAnalysis(
      {
        name: result.name,
        platform: result.platform,
        sourceUrl: result.sourceUrl,
        totalReviews: result.totalReviews,
        genuineCount: result.genuineCount,
        spamCount: result.spamCount,
        abusiveCount: result.abusiveCount,
        rawRating: result.rawRating,
        adjustedRating: result.adjustedRating,
        authenticityScore: result.authenticityScore,
        verdict: result.verdict,
        aiSummary: null,
        featureBreakdown: result.featureBreakdown,
      },
      result.reviews.map((r) => ({
        reviewerName: r.reviewerName,
        rating: r.rating,
        reviewText: r.reviewText,
        reviewDate: r.reviewDate,
        verifiedPurchase: r.verifiedPurchase,
        helpfulVotes: r.helpfulVotes,
        classification: r.classification,
        spamProbability: r.spamProbability,
        lexiconSentiment: r.lexiconSentiment,
        normalizedRating: r.normalizedRating,
        ratingSentimentGap: r.ratingSentimentGap,
        baselineFlag: r.baselineFlag,
        reasons: r.reasons,
        detectedFeatures: r.detectedFeatures,
      }))
    );

    return res.json(saved);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to analyze reviews.';
    return res.status(500).json({ error: message });
  }
});

apiRouter.post('/predict-single', (req, res) => {
  try {
    const { reviewText, rating } = req.body as { reviewText?: string; rating?: number };
    if (!reviewText || !reviewText.trim()) {
      return res.status(400).json({ error: 'Review text is required.' });
    }
    const result = classifySingleReview(reviewText, Number(rating ?? 4));
    return res.json(result);
  } catch (err) {
    return res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to classify review.',
    });
  }
});

apiRouter.get('/models', (_req, res) => {
  try {
    const { artifact } = getLoadedArtifact();
    const latestRun = getLatestModelRun() ?? artifact.metrics;
    const allSamples = getAllTrainingSamples();
    return res.json({
      run: latestRun,
      trainedAt: artifact.trainedAt,
      uploadedSampleCount: allSamples.filter((s) => s.source === 'uploaded').length,
    });
  } catch (err) {
    return res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to load model metrics.',
    });
  }
});

apiRouter.post('/models/train', (_req, res) => {
  try {
    const artifact = trainAllModels();
    resetCachedArtifact(artifact);
    return res.json({
      run: artifact.metrics,
      trainedAt: artifact.trainedAt,
    });
  } catch (err) {
    return res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to retrain models.',
    });
  }
});

apiRouter.post('/datasets/upload', (req, res) => {
  try {
    const { csvText, datasetName, platform } = req.body as {
      csvText?: string;
      datasetName?: string;
      platform?: string;
    };
    if (!csvText || !csvText.trim()) {
      return res.status(400).json({ error: 'CSV content is required.' });
    }
    const parsed = parseLabeledDatasetCsv(
      csvText,
      datasetName ?? 'Custom Uploaded Dataset',
      platform ?? 'Other'
    );
    const inserted = insertUploadedTrainingSamples(parsed);
    const artifact = trainAllModels();
    resetCachedArtifact(artifact);
    return res.json({
      inserted,
      run: artifact.metrics,
      trainedAt: artifact.trainedAt,
    });
  } catch (err) {
    return res.status(400).json({
      error: err instanceof Error ? err.message : 'Failed to parse uploaded dataset.',
    });
  }
});

apiRouter.get('/datasets/amazon2023/categories', (_req, res) => {
  res.json({ categories: AMAZON_2023_CATEGORIES });
});

apiRouter.post('/datasets/amazon2023/import', async (req, res) => {
  try {
    const { category, sampleCount } = req.body as {
      category?: string;
      sampleCount?: number;
    };
    if (
      !category ||
      !AMAZON_2023_CATEGORIES.includes(category as (typeof AMAZON_2023_CATEGORIES)[number])
    ) {
      return res.status(400).json({ error: 'Please select a valid Amazon Reviews 2023 category.' });
    }
    const target = Math.max(40, Math.min(400, Number(sampleCount ?? 200)));
    const rows = await streamAmazon2023Category(category, 16000, target);
    if (rows.length === 0) {
      return res.status(422).json({ error: `No qualifying rows found in ${category}.` });
    }
    const inserted = insertUploadedTrainingSamples(
      rows.map((r) => ({
        datasetName: `Amazon Reviews'23 — ${category.replace(/_/g, ' ')}`,
        platform: 'Amazon',
        category: r.category,
        rating: r.rating,
        reviewText: r.reviewText,
        label: r.label,
        labelType: r.labelType,
      }))
    );
    const artifact = trainAllModels();
    resetCachedArtifact(artifact);
    return res.json({
      inserted,
      category,
      run: artifact.metrics,
      trainedAt: artifact.trainedAt,
    });
  } catch (err) {
    return res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to stream Amazon Reviews 2023 category.',
    });
  }
});

apiRouter.get('/products', (_req, res) => {
  try {
    return res.json(listProducts());
  } catch (err) {
    return res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to fetch saved products.',
    });
  }
});

apiRouter.get('/products/:id', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'Invalid product ID.' });
  }
  const found = getProductWithReviews(id);
  if (!found) {
    return res.status(404).json({ error: 'Product analysis not found.' });
  }
  return res.json(found);
});

apiRouter.delete('/products/:id', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'Invalid product ID.' });
  }
  const deleted = deleteProductById(id);
  if (!deleted) {
    return res.status(404).json({ error: 'Product analysis not found.' });
  }
  return res.json({ deleted: true });
});
