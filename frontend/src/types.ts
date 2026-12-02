export type ReviewCategory = 'genuine' | 'spam' | 'abusive';
export type PlatformName = 'Amazon' | 'Flipkart' | 'Myntra' | 'Snapdeal' | 'BestBuy' | 'Walmart' | 'Other';

export interface FeatureBreakdownItem {
  feature: string;
  positive: number;
  negative: number;
  neutral: number;
  mentions: number;
  sentimentScore: number;
}

export interface ProductRecord {
  id: number;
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
  aiSummary: string | null;
  featureBreakdown: FeatureBreakdownItem[];
  createdAt: string;
}

export interface ReviewRecord {
  id: number;
  productId: number;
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
}

export interface ProductAnalysisResponse {
  product: ProductRecord;
  reviews: ReviewRecord[];
}

export interface SampleProductMeta {
  id: string;
  name: string;
  platform: PlatformName;
  sourceUrl: string;
  description: string;
  reviewCount: number;
}

export interface ConfusionMatrix {
  tp: number;
  fp: number;
  tn: number;
  fn: number;
}

export interface ModelMetrics {
  name: string;
  key: string;
  accuracy: number;
  precision: number;
  recall: number;
  f1Score: number;
  auc: number;
  confusionMatrix: ConfusionMatrix;
  trainTimeMs: number;
}

export interface DatasetBenchmark {
  datasetName: string;
  totalSamples: number;
  genuineSamples: number;
  spamSamples: number;
  baselineAccuracy: number;
  ensembleAccuracy: number;
}

export interface ModelRunRecord {
  id: number;
  totalSamples: number;
  trainSamples: number;
  testSamples: number;
  vocabularySize: number;
  featureCount: number;
  bestModel: string;
  bestAccuracy: number;
  models: ModelMetrics[];
  datasetBreakdown: DatasetBenchmark[];
  createdAt: string;
}

export interface ModelsApiResponse {
  run: ModelRunRecord;
  trainedAt: string;
  uploadedSampleCount: number;
}

export interface SingleProbeResult {
  rating: number;
  reviewText: string;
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
