import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import type {
  DatasetBenchmark,
  FeatureBreakdownItem,
  ModelMetrics,
  ModelRunRecord,
  PlatformName,
  ProductRecord,
  ReviewCategory,
  ReviewRecord,
  TrainingSampleRecord,
} from './types.ts';

const DB_DIR = path.resolve(process.cwd(), 'database');
const DB_PATH = path.join(DB_DIR, 'reviews.db');

let dbInstance: DatabaseSync | null = null;

export function getDb(): DatabaseSync {
  if (dbInstance) return dbInstance;
  if (!fs.existsSync(DB_DIR)) {
    fs.mkdirSync(DB_DIR, { recursive: true });
  }
  const db = new DatabaseSync(DB_PATH);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      platform TEXT NOT NULL,
      source_url TEXT,
      total_reviews INTEGER NOT NULL,
      genuine_count INTEGER NOT NULL,
      spam_count INTEGER NOT NULL,
      abusive_count INTEGER NOT NULL,
      raw_rating REAL NOT NULL,
      adjusted_rating REAL NOT NULL,
      authenticity_score REAL NOT NULL,
      verdict TEXT NOT NULL,
      ai_summary TEXT,
      feature_breakdown TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS reviews (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER NOT NULL,
      reviewer_name TEXT NOT NULL,
      rating REAL NOT NULL,
      review_text TEXT NOT NULL,
      review_date TEXT,
      verified_purchase INTEGER NOT NULL DEFAULT 0,
      helpful_votes INTEGER NOT NULL DEFAULT 0,
      classification TEXT NOT NULL,
      spam_probability REAL NOT NULL,
      lexicon_sentiment REAL NOT NULL,
      normalized_rating REAL NOT NULL,
      rating_sentiment_gap REAL NOT NULL,
      baseline_flag TEXT NOT NULL,
      reasons TEXT NOT NULL,
      detected_features TEXT NOT NULL,
      FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS training_samples (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      dataset_name TEXT NOT NULL,
      platform TEXT NOT NULL,
      category TEXT NOT NULL,
      rating REAL NOT NULL,
      review_text TEXT NOT NULL,
      label INTEGER NOT NULL,
      label_type TEXT NOT NULL,
      source TEXT NOT NULL DEFAULT 'builtin',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS model_runs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      total_samples INTEGER NOT NULL,
      train_samples INTEGER NOT NULL,
      test_samples INTEGER NOT NULL,
      vocabulary_size INTEGER NOT NULL,
      feature_count INTEGER NOT NULL,
      best_model TEXT NOT NULL,
      best_accuracy REAL NOT NULL,
      models_json TEXT NOT NULL,
      dataset_breakdown_json TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  // Safe migration for existing databases created before review_date and helpful_votes columns
  const reviewCols = db.prepare('PRAGMA table_info(reviews)').all() as Array<{ name: string }>;
  const colNames = new Set(reviewCols.map((c) => c.name));
  if (!colNames.has('review_date')) {
    db.exec('ALTER TABLE reviews ADD COLUMN review_date TEXT;');
  }
  if (!colNames.has('helpful_votes')) {
    db.exec('ALTER TABLE reviews ADD COLUMN helpful_votes INTEGER NOT NULL DEFAULT 0;');
  }

  dbInstance = db;
  return db;
}

export function getTrainingSampleCount(source?: 'builtin' | 'uploaded'): number {
  const db = getDb();
  if (source) {
    const row = db
      .prepare('SELECT COUNT(*) as cnt FROM training_samples WHERE source = ?')
      .get(source) as { cnt: number };
    return Number(row.cnt);
  }
  const row = db.prepare('SELECT COUNT(*) as cnt FROM training_samples').get() as { cnt: number };
  return Number(row.cnt);
}

export function seedBuiltinTrainingSamples(
  samples: Array<{
    datasetName: string;
    platform: string;
    category: string;
    rating: number;
    reviewText: string;
    label: number;
    labelType: ReviewCategory;
  }>
): void {
  const db = getDb();
  const existing = getTrainingSampleCount('builtin');
  if (existing >= samples.length) return;

  db.exec('BEGIN TRANSACTION;');
  try {
    db.prepare("DELETE FROM training_samples WHERE source = 'builtin'").run();
    const stmt = db.prepare(`
      INSERT INTO training_samples (dataset_name, platform, category, rating, review_text, label, label_type, source)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'builtin')
    `);
    for (const s of samples) {
      stmt.run(s.datasetName, s.platform, s.category, s.rating, s.reviewText, s.label, s.labelType);
    }
    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
}

export function insertUploadedTrainingSamples(
  samples: Array<{
    datasetName: string;
    platform: string;
    category: string;
    rating: number;
    reviewText: string;
    label: number;
    labelType: ReviewCategory;
  }>
): number {
  const db = getDb();
  db.exec('BEGIN TRANSACTION;');
  try {
    const stmt = db.prepare(`
      INSERT INTO training_samples (dataset_name, platform, category, rating, review_text, label, label_type, source)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'uploaded')
    `);
    for (const s of samples) {
      stmt.run(s.datasetName, s.platform, s.category, s.rating, s.reviewText, s.label, s.labelType);
    }
    db.exec('COMMIT;');
    return samples.length;
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
}

export function getAllTrainingSamples(): TrainingSampleRecord[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT id, dataset_name, platform, category, rating, review_text, label, label_type, source, created_at
       FROM training_samples ORDER BY id ASC`
    )
    .all() as Array<Record<string, unknown>>;

  return rows.map((r) => ({
    id: Number(r.id),
    datasetName: String(r.dataset_name),
    platform: String(r.platform),
    category: String(r.category),
    rating: Number(r.rating),
    reviewText: String(r.review_text),
    label: Number(r.label),
    labelType: String(r.label_type) as ReviewCategory,
    source: String(r.source) as 'builtin' | 'uploaded',
    createdAt: String(r.created_at),
  }));
}

export function saveModelRun(run: {
  totalSamples: number;
  trainSamples: number;
  testSamples: number;
  vocabularySize: number;
  featureCount: number;
  bestModel: string;
  bestAccuracy: number;
  models: ModelMetrics[];
  datasetBreakdown: DatasetBenchmark[];
}): ModelRunRecord {
  const db = getDb();
  const res = db
    .prepare(
      `INSERT INTO model_runs
        (total_samples, train_samples, test_samples, vocabulary_size, feature_count, best_model, best_accuracy, models_json, dataset_breakdown_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      run.totalSamples,
      run.trainSamples,
      run.testSamples,
      run.vocabularySize,
      run.featureCount,
      run.bestModel,
      run.bestAccuracy,
      JSON.stringify(run.models),
      JSON.stringify(run.datasetBreakdown)
    );

  const id = Number(res.lastInsertRowid);
  const saved = getLatestModelRun();
  if (!saved) {
    return {
      id,
      ...run,
      createdAt: new Date().toISOString(),
    };
  }
  return saved;
}

export function getLatestModelRun(): ModelRunRecord | null {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT id, total_samples, train_samples, test_samples, vocabulary_size, feature_count,
              best_model, best_accuracy, models_json, dataset_breakdown_json, created_at
       FROM model_runs ORDER BY id DESC LIMIT 1`
    )
    .get() as Record<string, unknown> | undefined;

  if (!row) return null;
  return {
    id: Number(row.id),
    totalSamples: Number(row.total_samples),
    trainSamples: Number(row.train_samples),
    testSamples: Number(row.test_samples),
    vocabularySize: Number(row.vocabulary_size),
    featureCount: Number(row.feature_count),
    bestModel: String(row.best_model),
    bestAccuracy: Number(row.best_accuracy),
    models: JSON.parse(String(row.models_json)) as ModelMetrics[],
    datasetBreakdown: JSON.parse(String(row.dataset_breakdown_json)) as DatasetBenchmark[],
    createdAt: String(row.created_at),
  };
}

export function saveProductAnalysis(
  product: Omit<ProductRecord, 'id' | 'createdAt'>,
  reviews: Array<Omit<ReviewRecord, 'id' | 'productId'>>
): { product: ProductRecord; reviews: ReviewRecord[] } {
  const db = getDb();
  db.exec('BEGIN TRANSACTION;');
  try {
    const prodRes = db
      .prepare(
        `INSERT INTO products
          (name, platform, source_url, total_reviews, genuine_count, spam_count, abusive_count,
           raw_rating, adjusted_rating, authenticity_score, verdict, ai_summary, feature_breakdown)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        product.name,
        product.platform,
        product.sourceUrl,
        product.totalReviews,
        product.genuineCount,
        product.spamCount,
        product.abusiveCount,
        product.rawRating,
        product.adjustedRating,
        product.authenticityScore,
        product.verdict,
        product.aiSummary,
        JSON.stringify(product.featureBreakdown)
      );

    const productId = Number(prodRes.lastInsertRowid);
    const revStmt = db.prepare(`
      INSERT INTO reviews
        (product_id, reviewer_name, rating, review_text, review_date, verified_purchase, helpful_votes,
         classification, spam_probability, lexicon_sentiment, normalized_rating, rating_sentiment_gap,
         baseline_flag, reasons, detected_features)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (const r of reviews) {
      revStmt.run(
        productId,
        r.reviewerName,
        r.rating,
        r.reviewText,
        r.reviewDate ?? null,
        r.verifiedPurchase ? 1 : 0,
        Math.max(0, Math.floor(Number(r.helpfulVotes) || 0)),
        r.classification,
        r.spamProbability,
        r.lexiconSentiment,
        r.normalizedRating,
        r.ratingSentimentGap,
        r.baselineFlag,
        JSON.stringify(r.reasons),
        JSON.stringify(r.detectedFeatures)
      );
    }

    db.exec('COMMIT;');
    const saved = getProductWithReviews(productId);
    if (!saved) {
      throw new Error('Failed to load saved product analysis');
    }
    return saved;
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
}

export function listProducts(): ProductRecord[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT id, name, platform, source_url, total_reviews, genuine_count, spam_count, abusive_count,
              raw_rating, adjusted_rating, authenticity_score, verdict, ai_summary, feature_breakdown, created_at
       FROM products ORDER BY id DESC`
    )
    .all() as Array<Record<string, unknown>>;

  return rows.map((row) => ({
    id: Number(row.id),
    name: String(row.name),
    platform: String(row.platform) as PlatformName,
    sourceUrl: row.source_url ? String(row.source_url) : null,
    totalReviews: Number(row.total_reviews),
    genuineCount: Number(row.genuine_count),
    spamCount: Number(row.spam_count),
    abusiveCount: Number(row.abusive_count),
    rawRating: Number(row.raw_rating),
    adjustedRating: Number(row.adjusted_rating),
    authenticityScore: Number(row.authenticity_score),
    verdict: String(row.verdict),
    aiSummary: row.ai_summary ? String(row.ai_summary) : null,
    featureBreakdown: JSON.parse(String(row.feature_breakdown)) as FeatureBreakdownItem[],
    createdAt: String(row.created_at),
  }));
}

export function getProductWithReviews(
  productId: number
): { product: ProductRecord; reviews: ReviewRecord[] } | null {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT id, name, platform, source_url, total_reviews, genuine_count, spam_count, abusive_count,
              raw_rating, adjusted_rating, authenticity_score, verdict, ai_summary, feature_breakdown, created_at
       FROM products WHERE id = ?`
    )
    .get(productId) as Record<string, unknown> | undefined;

  if (!row) return null;

  const reviewRows = db
    .prepare(
      `SELECT id, product_id, reviewer_name, rating, review_text, review_date, verified_purchase, helpful_votes,
              classification, spam_probability, lexicon_sentiment, normalized_rating, rating_sentiment_gap,
              baseline_flag, reasons, detected_features
       FROM reviews WHERE product_id = ? ORDER BY id ASC`
    )
    .all(productId) as Array<Record<string, unknown>>;

  const product: ProductRecord = {
    id: Number(row.id),
    name: String(row.name),
    platform: String(row.platform) as PlatformName,
    sourceUrl: row.source_url ? String(row.source_url) : null,
    totalReviews: Number(row.total_reviews),
    genuineCount: Number(row.genuine_count),
    spamCount: Number(row.spam_count),
    abusiveCount: Number(row.abusive_count),
    rawRating: Number(row.raw_rating),
    adjustedRating: Number(row.adjusted_rating),
    authenticityScore: Number(row.authenticity_score),
    verdict: String(row.verdict),
    aiSummary: row.ai_summary ? String(row.ai_summary) : null,
    featureBreakdown: JSON.parse(String(row.feature_breakdown)) as FeatureBreakdownItem[],
    createdAt: String(row.created_at),
  };

  const reviews: ReviewRecord[] = reviewRows.map((r) => ({
    id: Number(r.id),
    productId: Number(r.product_id),
    reviewerName: String(r.reviewer_name),
    rating: Number(r.rating),
    reviewText: String(r.review_text),
    reviewDate: r.review_date ? String(r.review_date) : null,
    verifiedPurchase: Boolean(Number(r.verified_purchase)),
    helpfulVotes: Number(r.helpful_votes ?? 0),
    classification: String(r.classification) as ReviewCategory,
    spamProbability: Number(r.spam_probability),
    lexiconSentiment: Number(r.lexicon_sentiment),
    normalizedRating: Number(r.normalized_rating),
    ratingSentimentGap: Number(r.rating_sentiment_gap),
    baselineFlag: String(r.baseline_flag) as ReviewCategory,
    reasons: JSON.parse(String(r.reasons)) as string[],
    detectedFeatures: JSON.parse(String(r.detected_features)) as string[],
  }));

  return { product, reviews };
}

export function deleteProductById(productId: number): boolean {
  const db = getDb();
  const res = db.prepare('DELETE FROM products WHERE id = ?').run(productId);
  return Number(res.changes) > 0;
}
