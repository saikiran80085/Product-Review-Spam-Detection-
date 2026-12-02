import fs from 'node:fs';
import path from 'node:path';
import type {
  ConfusionMatrix,
  DatasetBenchmark,
  ModelMetrics,
  ModelRunRecord,
  TrainingSampleRecord,
} from '../../database/types.ts';
import { getAllTrainingSamples, saveModelRun, seedBuiltinTrainingSamples } from '../../database/db.ts';
import { buildMultiDatasetCorpus } from './datasets.ts';
import { ENGINEERED_FEATURE_NAMES, extractReviewFeatures, type ExtractedReviewFeatures } from './features.ts';

export const MODEL_ARTIFACT_PATH = path.resolve(process.cwd(), 'backend', 'ml', 'trained_model.json');

export interface NaiveBayesModel {
  priorSpamLog: number;
  priorGenuineLog: number;
  logProbSpam: Record<string, number>;
  logProbGenuine: Record<string, number>;
  defaultLogProbSpam: number;
  defaultLogProbGenuine: number;
}

export interface LogisticRegressionModel {
  bias: number;
  engMeans: number[];
  engStds: number[];
  engWeights: number[];
  vocabWeights: number[];
}

export interface BoostedStump {
  featureIndex: number; // 0..17 engineered, 18 = nbLogOdds, 19 = lrProb
  threshold: number;
  polarity: 1 | -1; // +1 means >= threshold predicts spam
  alpha: number;
}

export interface TrainedModelArtifact {
  version: number;
  trainedAt: string;
  vocabulary: string[];
  idf: number[];
  naiveBayes: NaiveBayesModel;
  logisticRegression: LogisticRegressionModel;
  boostedEnsemble: {
    stumps: BoostedStump[];
    threshold: number;
  };
  metrics: ModelRunRecord;
}

interface PreparedSample {
  raw: TrainingSampleRecord;
  extracted: ExtractedReviewFeatures;
}

function sigmoid(z: number): number {
  if (z > 35) return 1 - 1e-15;
  if (z < -35) return 1e-15;
  return 1 / (1 + Math.exp(-z));
}

function computeAuc(labels: number[], probs: number[]): number {
  const pairs = labels.map((y, i) => ({ y, p: probs[i] })).sort((a, b) => b.p - a.p);
  const posCount = labels.filter((y) => y === 1).length;
  const negCount = labels.length - posCount;
  if (posCount === 0 || negCount === 0) return 0.5;

  let tp = 0;
  let fp = 0;
  let prevTp = 0;
  let prevFp = 0;
  let area = 0;
  let prevProb = Infinity;

  for (const item of pairs) {
    if (item.p !== prevProb) {
      area += ((fp - prevFp) * (tp + prevTp)) / 2;
      prevProb = item.p;
      prevTp = tp;
      prevFp = fp;
    }
    if (item.y === 1) tp++;
    else fp++;
  }
  area += ((fp - prevFp) * (tp + prevTp)) / 2;
  return Number((area / (posCount * negCount)).toFixed(4));
}

function evaluateBinaryPredictions(
  name: string,
  key: string,
  labels: number[],
  preds: number[],
  probs: number[],
  trainTimeMs: number
): ModelMetrics {
  let tp = 0;
  let fp = 0;
  let tn = 0;
  let fn = 0;

  for (let i = 0; i < labels.length; i++) {
    const y = labels[i];
    const yhat = preds[i];
    if (y === 1 && yhat === 1) tp++;
    else if (y === 0 && yhat === 1) fp++;
    else if (y === 0 && yhat === 0) tn++;
    else fn++;
  }

  const total = Math.max(1, labels.length);
  const accuracy = Number(((tp + tn) / total).toFixed(4));
  const precision = tp + fp > 0 ? Number((tp / (tp + fp)).toFixed(4)) : 0;
  const recall = tp + fn > 0 ? Number((tp / (tp + fn)).toFixed(4)) : 0;
  const f1Score = precision + recall > 0 ? Number(((2 * precision * recall) / (precision + recall)).toFixed(4)) : 0;
  const auc = computeAuc(labels, probs);

  const confusionMatrix: ConfusionMatrix = { tp, fp, tn, fn };
  return {
    name,
    key,
    accuracy,
    precision,
    recall,
    f1Score,
    auc,
    confusionMatrix,
    trainTimeMs,
  };
}

function deterministicShuffle<T>(items: T[], seed: number): T[] {
  const arr = [...items];
  let state = seed >>> 0;
  for (let i = arr.length - 1; i > 0; i--) {
    state = (1664525 * state + 1013904223) >>> 0;
    const j = state % (i + 1);
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

function stratifiedTrainTestSplit(samples: PreparedSample[]): {
  train: PreparedSample[];
  test: PreparedSample[];
} {
  const buckets = new Map<string, PreparedSample[]>();
  for (const s of samples) {
    const key = `${s.raw.datasetName}::${s.raw.label}`;
    const list = buckets.get(key) ?? [];
    list.push(s);
    buckets.set(key, list);
  }

  const train: PreparedSample[] = [];
  const test: PreparedSample[] = [];
  let idx = 1;
  for (const list of buckets.values()) {
    const shuffled = deterministicShuffle(list, 9137 + idx * 31);
    idx++;
    const splitIdx = Math.max(1, Math.floor(shuffled.length * 0.8));
    train.push(...shuffled.slice(0, splitIdx));
    test.push(...shuffled.slice(splitIdx));
  }

  return {
    train: deterministicShuffle(train, 4242),
    test: deterministicShuffle(test, 7373),
  };
}

function buildTfIdfVectorizer(train: PreparedSample[], maxVocab = 650): {
  vocabulary: string[];
  vocabIndex: Map<string, number>;
  idf: number[];
} {
  const docFreq = new Map<string, number>();
  const spamFreq = new Map<string, number>();
  const genFreq = new Map<string, number>();

  for (const sample of train) {
    const unique = new Set(sample.extracted.tokensAndBigrams);
    for (const tok of unique) {
      docFreq.set(tok, (docFreq.get(tok) ?? 0) + 1);
      if (sample.raw.label === 1) {
        spamFreq.set(tok, (spamFreq.get(tok) ?? 0) + 1);
      } else {
        genFreq.set(tok, (genFreq.get(tok) ?? 0) + 1);
      }
    }
  }

  const nDocs = Math.max(1, train.length);
  const scored: Array<{ tok: string; score: number }> = [];
  for (const [tok, df] of docFreq.entries()) {
    if (df < 2 && !tok.startsWith('__')) continue;
    const sf = (spamFreq.get(tok) ?? 0) + 0.5;
    const gf = (genFreq.get(tok) ?? 0) + 0.5;
    // Rank tokens by class separation * log document frequency
    const separation = Math.abs(Math.log(sf / gf));
    const importance = (tok.startsWith('__') ? 2.5 : 1) * separation * Math.log1p(df);
    scored.push({ tok, score: importance });
  }

  scored.sort((a, b) => b.score - a.score);
  const vocabulary = scored.slice(0, maxVocab).map((s) => s.tok);
  const vocabIndex = new Map<string, number>();
  const idf: number[] = [];

  for (let i = 0; i < vocabulary.length; i++) {
    const tok = vocabulary[i];
    vocabIndex.set(tok, i);
    const df = docFreq.get(tok) ?? 1;
    idf.push(Math.log((nDocs + 1) / (df + 1)) + 1);
  }

  return { vocabulary, vocabIndex, idf };
}

export function vectorizeTfIdf(
  tokens: string[],
  vocabIndex: Map<string, number>,
  idf: number[]
): Array<[number, number]> {
  const counts = new Map<number, number>();
  for (const tok of tokens) {
    const idx = vocabIndex.get(tok);
    if (idx !== undefined) {
      counts.set(idx, (counts.get(idx) ?? 0) + 1);
    }
  }

  const vec: Array<[number, number]> = [];
  let normSq = 0;
  for (const [idx, cnt] of counts.entries()) {
    const val = (1 + Math.log(cnt)) * idf[idx];
    vec.push([idx, val]);
    normSq += val * val;
  }

  const norm = Math.sqrt(normSq);
  if (norm > 0) {
    for (let i = 0; i < vec.length; i++) {
      vec[i][1] /= norm;
    }
  }
  return vec;
}

function trainNaiveBayes(train: PreparedSample[], vocabulary: string[]): NaiveBayesModel {
  const vocabSet = new Set(vocabulary);
  const spamCounts = new Map<string, number>();
  const genCounts = new Map<string, number>();
  let totalSpamToks = 0;
  let totalGenToks = 0;
  let spamDocs = 0;
  let genDocs = 0;

  for (const sample of train) {
    const isSpam = sample.raw.label === 1;
    if (isSpam) spamDocs++;
    else genDocs++;

    for (const tok of sample.extracted.tokensAndBigrams) {
      if (!vocabSet.has(tok)) continue;
      if (isSpam) {
        spamCounts.set(tok, (spamCounts.get(tok) ?? 0) + 1);
        totalSpamToks++;
      } else {
        genCounts.set(tok, (genCounts.get(tok) ?? 0) + 1);
        totalGenToks++;
      }
    }
  }

  const vSize = Math.max(1, vocabulary.length);
  const alpha = 1.0;
  const spamDenom = totalSpamToks + alpha * vSize;
  const genDenom = totalGenToks + alpha * vSize;

  const logProbSpam: Record<string, number> = {};
  const logProbGenuine: Record<string, number> = {};
  for (const tok of vocabulary) {
    logProbSpam[tok] = Math.log(((spamCounts.get(tok) ?? 0) + alpha) / spamDenom);
    logProbGenuine[tok] = Math.log(((genCounts.get(tok) ?? 0) + alpha) / genDenom);
  }

  const totalDocs = Math.max(1, spamDocs + genDocs);
  return {
    priorSpamLog: Math.log((spamDocs + 1) / (totalDocs + 2)),
    priorGenuineLog: Math.log((genDocs + 1) / (totalDocs + 2)),
    logProbSpam,
    logProbGenuine,
    defaultLogProbSpam: Math.log(alpha / spamDenom),
    defaultLogProbGenuine: Math.log(alpha / genDenom),
  };
}

export function predictNaiveBayes(
  tokens: string[],
  model: NaiveBayesModel
): { probSpam: number; logOdds: number } {
  let scoreSpam = model.priorSpamLog;
  let scoreGen = model.priorGenuineLog;

  for (const tok of tokens) {
    if (model.logProbSpam[tok] !== undefined) {
      scoreSpam += model.logProbSpam[tok];
      scoreGen += model.logProbGenuine[tok];
    }
  }

  const logOdds = scoreSpam - scoreGen;
  const clamped = Math.max(-25, Math.min(25, logOdds));
  return {
    probSpam: sigmoid(clamped),
    logOdds: clamped,
  };
}

function trainLogisticRegression(
  train: PreparedSample[],
  vocabIndex: Map<string, number>,
  idf: number[]
): LogisticRegressionModel {
  const numEng = ENGINEERED_FEATURE_NAMES.length;
  const n = Math.max(1, train.length);

  // Compute feature standardization stats
  const engMeans = new Array(numEng).fill(0);
  const engStds = new Array(numEng).fill(1);
  for (const s of train) {
    for (let j = 0; j < numEng; j++) {
      engMeans[j] += s.extracted.engineered[j];
    }
  }
  for (let j = 0; j < numEng; j++) engMeans[j] /= n;

  const variances = new Array(numEng).fill(0);
  for (const s of train) {
    for (let j = 0; j < numEng; j++) {
      const diff = s.extracted.engineered[j] - engMeans[j];
      variances[j] += diff * diff;
    }
  }
  for (let j = 0; j < numEng; j++) {
    engStds[j] = Math.max(1e-4, Math.sqrt(variances[j] / n));
  }

  const sparseTrain = train.map((s) => ({
    y: s.raw.label,
    eng: s.extracted.engineered.map((v, j) => (v - engMeans[j]) / engStds[j]),
    tfidf: vectorizeTfIdf(s.extracted.tokensAndBigrams, vocabIndex, idf),
  }));

  const vocabSize = idf.length;
  const engWeights = new Array(numEng).fill(0);
  const vocabWeights = new Array(vocabSize).fill(0);
  let bias = 0;

  // Adam optimizer parameters
  const lr = 0.06;
  const l2 = 0.0015;
  const epochs = 65;
  const beta1 = 0.9;
  const beta2 = 0.999;
  const eps = 1e-8;

  const mEng = new Array(numEng).fill(0);
  const vEng = new Array(numEng).fill(0);
  const mVoc = new Array(vocabSize).fill(0);
  const vVoc = new Array(vocabSize).fill(0);
  let mBias = 0;
  let vBias = 0;
  let step = 0;

  for (let epoch = 0; epoch < epochs; epoch++) {
    step++;
    const gEng = new Array(numEng).fill(0);
    const gVoc = new Array(vocabSize).fill(0);
    let gBias = 0;

    for (const row of sparseTrain) {
      let z = bias;
      for (let j = 0; j < numEng; j++) z += engWeights[j] * row.eng[j];
      for (const [idx, val] of row.tfidf) z += vocabWeights[idx] * val;
      const p = sigmoid(z);
      const err = p - row.y;

      gBias += err;
      for (let j = 0; j < numEng; j++) gEng[j] += err * row.eng[j];
      for (const [idx, val] of row.tfidf) gVoc[idx] += err * val;
    }

    const invN = 1 / n;
    const b1Corr = 1 - Math.pow(beta1, step);
    const b2Corr = 1 - Math.pow(beta2, step);

    // Update bias
    const db = gBias * invN;
    mBias = beta1 * mBias + (1 - beta1) * db;
    vBias = beta2 * vBias + (1 - beta2) * db * db;
    bias -= (lr * (mBias / b1Corr)) / (Math.sqrt(vBias / b2Corr) + eps);

    // Update engineered weights
    for (let j = 0; j < numEng; j++) {
      const grad = gEng[j] * invN + l2 * engWeights[j];
      mEng[j] = beta1 * mEng[j] + (1 - beta1) * grad;
      vEng[j] = beta2 * vEng[j] + (1 - beta2) * grad * grad;
      engWeights[j] -= (lr * (mEng[j] / b1Corr)) / (Math.sqrt(vEng[j] / b2Corr) + eps);
    }

    // Update vocab weights
    for (let i = 0; i < vocabSize; i++) {
      const grad = gVoc[i] * invN + l2 * vocabWeights[i];
      mVoc[i] = beta1 * mVoc[i] + (1 - beta1) * grad;
      vVoc[i] = beta2 * vVoc[i] + (1 - beta2) * grad * grad;
      vocabWeights[i] -= (lr * (mVoc[i] / b1Corr)) / (Math.sqrt(vVoc[i] / b2Corr) + eps);
    }
  }

  return {
    bias,
    engMeans,
    engStds,
    engWeights,
    vocabWeights,
  };
}

export function predictLogisticRegression(
  extracted: ExtractedReviewFeatures,
  model: LogisticRegressionModel,
  vocabIndex: Map<string, number>,
  idf: number[]
): number {
  let z = model.bias;
  for (let j = 0; j < model.engWeights.length; j++) {
    const stdVal = (extracted.engineered[j] - model.engMeans[j]) / model.engStds[j];
    z += model.engWeights[j] * stdVal;
  }
  const tfidf = vectorizeTfIdf(extracted.tokensAndBigrams, vocabIndex, idf);
  for (const [idx, val] of tfidf) {
    z += model.vocabWeights[idx] * val;
  }
  return sigmoid(z);
}

function trainBoostedEnsemble(
  featureMatrix: number[][],
  labels: number[],
  rounds = 35
): { stumps: BoostedStump[]; threshold: number } {
  const n = labels.length;
  const numCols = featureMatrix[0]?.length ?? 0;
  const weights = new Array(n).fill(1 / Math.max(1, n));
  const ySigned = labels.map((y) => (y === 1 ? 1 : -1));
  const stumps: BoostedStump[] = [];

  // Precompute candidate thresholds per feature (quantiles)
  const candidateThresholds: number[][] = [];
  for (let col = 0; col < numCols; col++) {
    const vals = Array.from(new Set(featureMatrix.map((r) => r[col]))).sort((a, b) => a - b);
    if (vals.length <= 24) {
      candidateThresholds.push(vals);
    } else {
      const picked: number[] = [];
      for (let q = 1; q <= 20; q++) {
        picked.push(vals[Math.floor((q / 21) * (vals.length - 1))]);
      }
      candidateThresholds.push(picked);
    }
  }

  for (let r = 0; r < rounds; r++) {
    let bestErr = Infinity;
    let bestStump: BoostedStump | null = null;

    for (let col = 0; col < numCols; col++) {
      for (const threshold of candidateThresholds[col]) {
        for (const polarity of [1, -1] as const) {
          let err = 0;
          for (let i = 0; i < n; i++) {
            const pred =
              polarity === 1
                ? featureMatrix[i][col] >= threshold
                  ? 1
                  : -1
                : featureMatrix[i][col] < threshold
                  ? 1
                  : -1;
            if (pred !== ySigned[i]) err += weights[i];
          }
          if (err < bestErr) {
            bestErr = err;
            bestStump = { featureIndex: col, threshold, polarity, alpha: 0 };
          }
        }
      }
    }

    if (!bestStump || bestErr >= 0.499) break;
    const clampedErr = Math.max(1e-5, Math.min(0.499, bestErr));
    const alpha = 0.5 * Math.log((1 - clampedErr) / clampedErr);
    bestStump.alpha = alpha;
    stumps.push(bestStump);

    // Update sample weights
    let wSum = 0;
    for (let i = 0; i < n; i++) {
      const pred =
        bestStump.polarity === 1
          ? featureMatrix[i][bestStump.featureIndex] >= bestStump.threshold
            ? 1
            : -1
          : featureMatrix[i][bestStump.featureIndex] < bestStump.threshold
            ? 1
            : -1;
      weights[i] *= Math.exp(-alpha * ySigned[i] * pred);
      wSum += weights[i];
    }
    if (wSum > 0) {
      for (let i = 0; i < n; i++) weights[i] /= wSum;
    }
  }

  return { stumps, threshold: 0.5 };
}

export function predictBoostedEnsemble(
  metaRow: number[],
  stumps: BoostedStump[]
): number {
  if (stumps.length === 0) return metaRow[metaRow.length - 1] ?? 0.5;
  let score = 0;
  let totalAlpha = 0;
  for (const stump of stumps) {
    const val = metaRow[stump.featureIndex] ?? 0;
    const pred =
      stump.polarity === 1
        ? val >= stump.threshold
          ? 1
          : -1
        : val < stump.threshold
          ? 1
          : -1;
    score += stump.alpha * pred;
    totalAlpha += Math.abs(stump.alpha);
  }
  const margin = totalAlpha > 0 ? score / totalAlpha : 0;
  // Convert [-1, 1] ensemble margin into calibrated probability [0, 1]
  return sigmoid(margin * 3.8);
}

export function trainAllModels(): TrainedModelArtifact {
  const builtin = buildMultiDatasetCorpus();
  seedBuiltinTrainingSamples(builtin);

  const allSamples = getAllTrainingSamples();
  const prepared: PreparedSample[] = allSamples.map((raw) => ({
    raw,
    extracted: extractReviewFeatures(raw.reviewText, raw.rating),
  }));

  const { train, test } = stratifiedTrainTestSplit(prepared);
  const testLabels = test.map((s) => s.raw.label);

  // 1. Evaluate Base Paper Lexicon + Threshold (Chauhan et al., 2017)
  const t0 = performance.now();
  const baselinePreds = test.map((s) => (s.extracted.lexicon.baselineFlag !== 'genuine' ? 1 : 0));
  const baselineProbs = test.map((s) => {
    if (s.extracted.lexicon.baselineFlag === 'abusive') return 0.92;
    return Math.min(1, s.extracted.lexicon.ratingSentimentGap / 1.5);
  });
  const baseMetrics = evaluateBinaryPredictions(
    'Base Paper Lexicon (2017)',
    'lexicon_baseline',
    testLabels,
    baselinePreds,
    baselineProbs,
    Math.max(1, Math.round(performance.now() - t0))
  );

  // Build TF-IDF Vectorizer
  const { vocabulary, vocabIndex, idf } = buildTfIdfVectorizer(train, 1000);

  // 2. Train & Evaluate Multinomial Naive Bayes
  const tNb = performance.now();
  const naiveBayes = trainNaiveBayes(train, vocabulary);
  const nbTrainMs = Math.max(1, Math.round(performance.now() - tNb));
  const nbTestOut = test.map((s) => predictNaiveBayes(s.extracted.tokensAndBigrams, naiveBayes));
  const nbProbs = nbTestOut.map((o) => o.probSpam);
  const nbPreds = nbProbs.map((p) => (p >= 0.5 ? 1 : 0));
  const nbMetrics = evaluateBinaryPredictions(
    'Multinomial Naive Bayes',
    'naive_bayes',
    testLabels,
    nbPreds,
    nbProbs,
    nbTrainMs
  );

  // 3. Train & Evaluate L2 Logistic Regression
  const tLr = performance.now();
  const logisticRegression = trainLogisticRegression(train, vocabIndex, idf);
  const lrTrainMs = Math.max(1, Math.round(performance.now() - tLr));
  const lrProbs = test.map((s) =>
    predictLogisticRegression(s.extracted, logisticRegression, vocabIndex, idf)
  );
  const lrPreds = lrProbs.map((p) => (p >= 0.5 ? 1 : 0));
  const lrMetrics = evaluateBinaryPredictions(
    'L2 Logistic Regression (TF-IDF + Linguistic)',
    'logistic_regression',
    testLabels,
    lrPreds,
    lrProbs,
    lrTrainMs
  );

  // 4. Train & Evaluate Boosted Ensemble (Stacked Meta-Learner over Linguistic + NB + LR)
  const tEns = performance.now();
  const buildMetaRow = (s: PreparedSample): number[] => {
    const nb = predictNaiveBayes(s.extracted.tokensAndBigrams, naiveBayes);
    const lr = predictLogisticRegression(s.extracted, logisticRegression, vocabIndex, idf);
    return [...s.extracted.engineered, nb.logOdds, lr];
  };
  const trainMetaMatrix = train.map(buildMetaRow);
  const trainLabels = train.map((s) => s.raw.label);
  const boostedEnsemble = trainBoostedEnsemble(trainMetaMatrix, trainLabels, 35);
  const ensTrainMs = Math.max(1, Math.round(performance.now() - tEns));

  const ensProbs = test.map((s) => predictBoostedEnsemble(buildMetaRow(s), boostedEnsemble.stumps));
  const ensPreds = ensProbs.map((p) => (p >= 0.5 ? 1 : 0));
  const ensMetrics = evaluateBinaryPredictions(
    'AdaBoost Hybrid Ensemble',
    'boosted_ensemble',
    testLabels,
    ensPreds,
    ensProbs,
    ensTrainMs
  );

  const models = [baseMetrics, nbMetrics, lrMetrics, ensMetrics];
  const sortedByAcc = [...models].sort((a, b) => b.accuracy - a.accuracy);
  const best = sortedByAcc[0];

  // Per-dataset accuracy breakdown
  const datasetMap = new Map<
    string,
    { total: number; genuine: number; spam: number; testCount: number; baseOk: number; ensOk: number }
  >();

  for (const s of prepared) {
    const entry = datasetMap.get(s.raw.datasetName) ?? {
      total: 0,
      genuine: 0,
      spam: 0,
      testCount: 0,
      baseOk: 0,
      ensOk: 0,
    };
    entry.total++;
    if (s.raw.label === 0) entry.genuine++;
    else entry.spam++;
    datasetMap.set(s.raw.datasetName, entry);
  }

  for (let i = 0; i < test.length; i++) {
    const ds = test[i].raw.datasetName;
    const entry = datasetMap.get(ds);
    if (!entry) continue;
    entry.testCount++;
    if (baselinePreds[i] === testLabels[i]) entry.baseOk++;
    if (ensPreds[i] === testLabels[i]) entry.ensOk++;
  }

  const datasetBreakdown: DatasetBenchmark[] = Array.from(datasetMap.entries()).map(
    ([datasetName, stats]) => ({
      datasetName,
      totalSamples: stats.total,
      genuineSamples: stats.genuine,
      spamSamples: stats.spam,
      baselineAccuracy:
        stats.testCount > 0 ? Number((stats.baseOk / stats.testCount).toFixed(4)) : 0,
      ensembleAccuracy:
        stats.testCount > 0 ? Number((stats.ensOk / stats.testCount).toFixed(4)) : 0,
    })
  );

  const savedRun = saveModelRun({
    totalSamples: allSamples.length,
    trainSamples: train.length,
    testSamples: test.length,
    vocabularySize: vocabulary.length,
    featureCount: ENGINEERED_FEATURE_NAMES.length + vocabulary.length,
    bestModel: best.name,
    bestAccuracy: best.accuracy,
    models,
    datasetBreakdown,
  });

  const artifact: TrainedModelArtifact = {
    version: 1,
    trainedAt: new Date().toISOString(),
    vocabulary,
    idf,
    naiveBayes,
    logisticRegression,
    boostedEnsemble,
    metrics: savedRun,
  };

  fs.mkdirSync(path.dirname(MODEL_ARTIFACT_PATH), { recursive: true });
  fs.writeFileSync(MODEL_ARTIFACT_PATH, JSON.stringify(artifact), 'utf-8');
  return artifact;
}

export function loadOrTrainModelArtifact(): TrainedModelArtifact {
  if (fs.existsSync(MODEL_ARTIFACT_PATH)) {
    try {
      const raw = fs.readFileSync(MODEL_ARTIFACT_PATH, 'utf-8');
      const parsed = JSON.parse(raw) as TrainedModelArtifact;
      if (parsed && parsed.vocabulary && parsed.logisticRegression && parsed.boostedEnsemble) {
        return parsed;
      }
    } catch {
      // Retrain if artifact is malformed
    }
  }
  return trainAllModels();
}
