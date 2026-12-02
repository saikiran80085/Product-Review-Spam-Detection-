import type { ReviewCategory } from '../../database/types.ts';

export const ABBREVIATIONS: Record<string, string> = {
  u: 'you',
  ur: 'your',
  r: 'are',
  gud: 'good',
  gr8: 'great',
  awsm: 'awesome',
  pls: 'please',
  plz: 'please',
  thx: 'thanks',
  thanx: 'thanks',
  ty: 'thank you',
  dis: 'this',
  dat: 'that',
  avg: 'average',
  b4: 'before',
  msg: 'message',
  pic: 'picture',
  pics: 'pictures',
  cam: 'camera',
  batt: 'battery',
  perf: 'performance',
  def: 'definitely',
  prob: 'problem',
  probs: 'problems',
  orig: 'original',
  gen: 'genuine',
  fakee: 'fake',
  wrk: 'work',
  wrking: 'working',
  nt: 'not',
  nvr: 'never',
  tbh: 'honestly',
  imo: 'opinion',
  wtf: 'terrible',
  omg: 'amazing',
};

export const STOPWORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'but', 'if', 'while', 'of', 'at', 'by', 'for', 'with',
  'about', 'against', 'between', 'into', 'through', 'during', 'before', 'after', 'above',
  'below', 'to', 'from', 'up', 'down', 'in', 'out', 'on', 'off', 'over', 'under', 'again',
  'further', 'then', 'once', 'here', 'there', 'when', 'where', 'why', 'how', 'all', 'any',
  'both', 'each', 'few', 'more', 'most', 'other', 'some', 'such', 'only', 'own', 'same',
  'so', 'than', 'too', 'very', 's', 't', 'just', 'now', 'd', 'll', 'm', 'o', 're', 've',
  'y', 'i', 'me', 'my', 'myself', 'we', 'our', 'ours', 'ourselves', 'you', 'your', 'yours',
  'yourself', 'he', 'him', 'his', 'she', 'her', 'hers', 'it', 'its', 'itself', 'they',
  'them', 'their', 'theirs', 'what', 'which', 'who', 'whom', 'this', 'that', 'these',
  'those', 'am', 'is', 'are', 'was', 'were', 'be', 'been', 'being', 'have', 'has', 'had',
  'having', 'do', 'does', 'did', 'doing', 'will', 'would', 'should', 'could', 'also',
  'far', 'uses', 'like', 'product', 'item', 'bought', 'buy', 'one', 'get', 'got',
]);

export const NEGATION_WORDS = new Set([
  'not', 'no', 'never', 'nothing', 'none', 'neither', 'nor', 'nowhere', 'hardly',
  'barely', 'scarcely', 'without', 'lack', 'lacks', 'lacking', 'dont', 'doesnt',
  'didnt', 'isnt', 'arent', 'wasnt', 'werent', 'wont', 'wouldnt', 'cant', 'cannot',
  'couldnt', 'shouldnt', 'havent', 'hasnt', 'hadnt', 'seldom', 'rarely', 'stop',
  'stopped', 'avoid',
]);

// Curated bag of expletives, vulgarities, and abusive tokens (aligned with Chauhan et al. 2017 filtering)
export const ABUSIVE_WORDS = new Set([
  'suck', 'sucks', 'sucked', 'sucking', 'fuck', 'fucking', 'fucked', 'fucker', 'fck',
  'shit', 'shitty', 'bullshit', 'bs', 'crap', 'crappy', 'damn', 'damned', 'hell',
  'bitch', 'bitches', 'bastard', 'ass', 'asshole', 'arsehole', 'dumbass', 'jackass',
  'idiot', 'idiots', 'idiotic', 'stupid', 'moron', 'moronic', 'imbecile', 'retard',
  'retarded', 'scumbag', 'loser', 'losers', 'dick', 'cock', 'pussy', 'slut', 'whore',
  'wtf', 'stfu', 'af', 'screw', 'screwed', 'screwing', 'bloody', 'freaking', 'fricking',
  'piss', 'pissed', 'pissing', 'jerk', 'jerks', 'fool', 'fools', 'foolish', 'nonsense',
  'rubbish', 'trash', 'garbage', 'filth', 'filthy', 'scam', 'scammers', 'fraud',
  'fraudulent', 'cheaters', 'cheats', 'liar', 'liars', 'thief', 'thieves', 'con',
  'pathetic', 'disgusting', 'vile', 'nasty', 'sickening', 'horrendous', 'atrocious',
  'abysmal', 'worthless', 'useless', 'chutiya', 'bakwas', 'ghatiya', 'bekaar', 'kamina',
  'harami', 'ullu', 'pagal', 'fuddu', 'lund', 'bhosdike', 'mc', 'bc',
]);

// Hard profanity/slurs/vulgarity vs mild critique terms (used for ML features & strict abusive flagging)
export const HARD_ABUSIVE_WORDS = new Set([
  'fuck', 'fucking', 'fucked', 'fucker', 'fck',
  'shit', 'shitty', 'bullshit', 'bs', 'bitch', 'bitches', 'bastard', 'asshole',
  'arsehole', 'dumbass', 'jackass', 'idiot', 'idiots', 'idiotic', 'moron', 'moronic',
  'retard', 'retarded', 'scumbag', 'dick', 'cock', 'pussy', 'slut', 'whore', 'wtf',
  'stfu', 'piss', 'pissed', 'crap', 'crappy', 'chutiya', 'bhosdike', 'harami', 'lund',
  'mc', 'bc', 'motherfucker', 'mf',
]);

// Weighted Sentiment Lexicon (-1.0 to +1.0)
export const SENTIMENT_LEXICON: Record<string, number> = {
  // Strong positive (+0.75 to +1.0)
  excellent: 0.95,
  outstanding: 0.95,
  exceptional: 0.95,
  extraordinary: 0.95,
  phenomenal: 0.95,
  brilliant: 0.9,
  superb: 0.9,
  flawless: 0.95,
  perfection: 0.95,
  perfect: 0.9,
  amazing: 0.9,
  awesome: 0.9,
  fantastic: 0.9,
  wonderful: 0.85,
  marvelous: 0.85,
  terrific: 0.85,
  spectacular: 0.9,
  revolutionary: 0.9,
  stunning: 0.85,
  incredible: 0.9,
  unbelievable: 0.8,
  delighted: 0.85,
  thrilled: 0.85,
  love: 0.85,
  loved: 0.85,
  loving: 0.8,
  best: 0.85,
  favorite: 0.8,
  favourite: 0.8,
  unmatched: 0.85,
  premium: 0.75,
  topnotch: 0.85,
  gem: 0.8,
  masterpiece: 0.9,

  // Moderate positive (+0.45 to +0.74)
  great: 0.7,
  good: 0.6,
  nice: 0.55,
  happy: 0.65,
  pleased: 0.65,
  satisfied: 0.65,
  satisfying: 0.6,
  impressive: 0.7,
  impressed: 0.7,
  reliable: 0.65,
  durable: 0.65,
  sturdy: 0.6,
  solid: 0.6,
  smooth: 0.6,
  fast: 0.55,
  quick: 0.55,
  responsive: 0.6,
  crisp: 0.65,
  sharp: 0.6,
  bright: 0.55,
  clear: 0.55,
  loud: 0.45,
  comfortable: 0.65,
  ergonomic: 0.6,
  lightweight: 0.55,
  sleek: 0.6,
  stylish: 0.6,
  elegant: 0.65,
  beautiful: 0.7,
  attractive: 0.6,
  affordable: 0.6,
  worth: 0.6,
  worthy: 0.65,
  valuable: 0.6,
  recommend: 0.7,
  recommended: 0.7,
  helpful: 0.55,
  effective: 0.6,
  efficient: 0.6,
  accurate: 0.6,
  intuitive: 0.6,
  unified: 0.55,
  seamless: 0.7,
  stable: 0.55,
  clean: 0.5,
  fresh: 0.5,
  genuine: 0.6,
  authentic: 0.65,
  original: 0.5,
  vasool: 0.75,
  paisa: 0.3,
  work: 0.4,
  works: 0.45,
  working: 0.45,
  easy: 0.5,
  useful: 0.55,
  super: 0.7,
  enjoy: 0.65,
  enjoyed: 0.65,
  fantasticvalue: 0.75,
  wow: 0.7,
  cool: 0.55,
  glad: 0.6,
  thankful: 0.55,
  improved: 0.55,
  upgrade: 0.5,
  vibrant: 0.65,
  vivid: 0.65,
  snappy: 0.65,
  silent: 0.45,
  quiet: 0.5,
  coolest: 0.7,
  finest: 0.75,
  trustworthy: 0.65,
  consistent: 0.55,
  prompt: 0.55,

  // Mild positive (+0.2 to +0.44)
  okay: 0.25,
  ok: 0.25,
  decent: 0.4,
  fine: 0.35,
  acceptable: 0.3,
  adequate: 0.3,
  reasonable: 0.4,
  fair: 0.35,
  alright: 0.3,
  handy: 0.4,
  neat: 0.4,
  better: 0.4,
  compact: 0.35,
  portable: 0.35,

  // Mild negative (-0.2 to -0.44)
  average: -0.2,
  mediocre: -0.45,
  ordinary: -0.2,
  underwhelming: -0.5,
  meh: -0.35,
  slight: -0.2,
  slightly: -0.2,
  bit: -0.1,
  heavy: -0.25,
  bulky: -0.35,
  warm: -0.2,
  noisy: -0.45,
  dim: -0.4,
  dull: -0.45,
  blurry: -0.55,
  tight: -0.2,
  stiff: -0.3,
  delayed: -0.45,
  late: -0.4,
  confusing: -0.45,
  complicated: -0.4,
  clunky: -0.5,
  plasticky: -0.45,
  expensive: -0.35,
  overpriced: -0.6,
  pricey: -0.35,

  // Moderate negative (-0.45 to -0.74)
  bad: -0.7,
  poor: -0.7,
  weak: -0.6,
  slow: -0.55,
  sluggish: -0.6,
  lag: -0.6,
  lags: -0.65,
  laggy: -0.65,
  lagging: -0.65,
  freeze: -0.6,
  freezes: -0.65,
  freezing: -0.65,
  crash: -0.7,
  crashes: -0.7,
  crashing: -0.7,
  bug: -0.55,
  bugs: -0.6,
  buggy: -0.65,
  glitch: -0.6,
  glitches: -0.6,
  drain: -0.55,
  drains: -0.6,
  draining: -0.6,
  overheat: -0.7,
  overheats: -0.7,
  overheating: -0.7,
  heating: -0.55,
  hot: -0.45,
  fragile: -0.55,
  flimsy: -0.65,
  cheap: -0.55,
  cheapest: -0.55,
  scratched: -0.6,
  scratch: -0.5,
  dent: -0.55,
  dented: -0.6,
  loose: -0.5,
  rattling: -0.55,
  uncomfortable: -0.6,
  disappointed: -0.7,
  disappointing: -0.7,
  disappointment: -0.75,
  annoying: -0.6,
  frustrating: -0.65,
  frustrated: -0.65,
  issue: -0.45,
  issues: -0.5,
  problem: -0.5,
  problems: -0.55,
  trouble: -0.55,
  fail: -0.7,
  failed: -0.75,
  fails: -0.7,
  failure: -0.75,
  fault: -0.65,
  faulty: -0.75,
  defect: -0.75,
  defective: -0.8,
  damaged: -0.75,
  damage: -0.7,
  broken: -0.8,
  breaks: -0.7,
  broke: -0.75,
  dead: -0.8,
  unresponsive: -0.7,
  unusable: -0.85,
  missing: -0.6,
  wrong: -0.65,
  incomplete: -0.6,
  regret: -0.75,
  wasted: -0.75,
  waste: -0.75,
  avoid: -0.7,
  hard: -0.35,
  difficult: -0.45,
  unreliable: -0.7,
  unstable: -0.65,
  inconsistent: -0.55,
  pathetic: -0.85,
  ugly: -0.75,
  awful: -0.85,
  terrible: -0.9,
  horrible: -0.9,
  worst: -0.95,
  horrendous: -0.9,
  atrocious: -0.9,
  abysmal: -0.9,
  dreadful: -0.85,
  hate: -0.85,
  hated: -0.85,
  useless: -0.85,
  worthless: -0.9,
  garbage: -0.9,
  trash: -0.9,
  junk: -0.85,
  rubbish: -0.85,
  crap: -0.85,
  sucks: -0.85,
  suck: -0.85,
  fake: -0.85,
  counterfeit: -0.9,
  duplicate: -0.75,
  scam: -0.95,
  fraud: -0.95,
  ripoff: -0.9,
  cheated: -0.85,
  bakwas: -0.85,
  ghatiya: -0.9,
  bekaar: -0.85,
  sick: -0.65,
  awfulquality: -0.85,
  unacceptable: -0.8,
  horrifying: -0.85,
  disaster: -0.9,
  nightmare: -0.9,
  horrid: -0.85,
  poorly: -0.7,
  malfunction: -0.8,
  malfunctioning: -0.8,
  stopped: -0.55,
  disconnects: -0.65,
  disconnecting: -0.65,
  leaking: -0.75,
  leaks: -0.7,
  stains: -0.6,
  smells: -0.6,
  stinks: -0.75,
  refund: -0.5,
  return: -0.4,
  returned: -0.55,
  returning: -0.5,
};

export const PRODUCT_FEATURES_MAP: Record<string, string[]> = {
  'Display & Screen': ['display', 'screen', 'brightness', 'resolution', 'pixels', 'oled', 'amoled', 'lcd', 'touchscreen', 'refresh', 'bezel', 'glass', 'colors', 'viewing'],
  'Camera & Optics': ['camera', 'photo', 'photos', 'picture', 'pictures', 'video', 'lens', 'zoom', 'selfie', 'night', 'portrait', 'autofocus', 'shutter', 'megapixel', 'focus'],
  'Battery & Charging': ['battery', 'charge', 'charger', 'charging', 'mah', 'backup', 'drain', 'drains', 'draining', 'power', 'adapter', 'usb', 'cordless', 'hours'],
  'Audio & Sound': ['sound', 'speaker', 'speakers', 'audio', 'mic', 'microphone', 'bass', 'treble', 'volume', 'anc', 'noise', 'cancellation', 'earbuds', 'headphone', 'headphones', 'call'],
  'Performance & Hardware': ['performance', 'speed', 'fast', 'slow', 'lag', 'processor', 'chip', 'ram', 'storage', 'memory', 'gaming', 'heating', 'overheating', 'hardware', 'bluetooth', 'wifi', 'connectivity'],
  'Software & UI': ['software', 'ui', 'interface', 'os', 'android', 'ios', 'app', 'update', 'updates', 'bloatware', 'bug', 'bugs', 'crash', 'crashes', 'settings', 'unified'],
  'Build & Design': ['build', 'design', 'quality', 'material', 'plastic', 'metal', 'sturdy', 'flimsy', 'weight', 'lightweight', 'heavy', 'fit', 'finish', 'look', 'looks', 'grip', 'ergonomic', 'comfort', 'comfortable', 'stitching', 'fabric', 'size'],
  'Delivery & Seller': ['delivery', 'shipping', 'packaging', 'package', 'box', 'seal', 'sealed', 'seller', 'warranty', 'service', 'refund', 'return', 'replacement', 'arrived', 'fake', 'original', 'duplicate'],
  'Value for Money': ['price', 'value', 'money', 'worth', 'affordable', 'expensive', 'overpriced', 'budget', 'deal', 'discount', 'cost', 'vasool', 'paisa'],
};

export function collapseRepeatedChars(word: string): string {
  // Collapse 3+ repeated characters to 1 or 2, preserving common valid double-letter words
  if (!/(.)\1{2,}/.test(word)) return word;
  const collapsedSingle = word.replace(/(.)\1{2,}/g, '$1');
  const collapsedDouble = word.replace(/(.)\1{2,}/g, '$1$1');
  if (SENTIMENT_LEXICON[collapsedDouble] !== undefined) return collapsedDouble;
  if (SENTIMENT_LEXICON[collapsedSingle] !== undefined) return collapsedSingle;
  if (ABUSIVE_WORDS.has(collapsedDouble)) return collapsedDouble;
  return collapsedSingle;
}

export function tokenizeRaw(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .map((tok) => {
      const expanded = ABBREVIATIONS[tok] ?? tok;
      return collapseRepeatedChars(expanded);
    })
    .flatMap((tok) => tok.split(/\s+/))
    .filter(Boolean);
}

export function preprocessTokens(text: string): string[] {
  const raw = tokenizeRaw(text);
  return raw.filter((tok) => !STOPWORDS.has(tok) || NEGATION_WORDS.has(tok));
}

export interface LexiconAnalysisResult {
  rawTokens: string[];
  cleanedTokens: string[];
  uniqueTokenCount: number;
  lexiconSentiment: number; // [-1, +1]
  normalizedRating: number; // [-1, +1]
  ratingSentimentGap: number; // [0, 2]
  negationCount: number;
  abusiveHits: string[];
  hardAbusiveHits: string[];
  baselineFlag: ReviewCategory;
  detectedFeatures: Array<{ feature: string; sentiment: 'positive' | 'negative' | 'neutral' }>;
}

export function normalizeRating(rating: number): number {
  const clamped = Math.max(1, Math.min(5, rating));
  return Number(((clamped - 3) / 2).toFixed(4));
}

export function analyzeLexicon(text: string, rating: number): LexiconAnalysisResult {
  const rawTokens = tokenizeRaw(text);
  const cleanedTokens = rawTokens.filter((tok) => !STOPWORDS.has(tok) || NEGATION_WORDS.has(tok));
  const uniqueTokens = new Set(cleanedTokens);
  const uniqueTokenCount = Math.max(1, uniqueTokens.size);

  const abusiveHits: string[] = [];
  const hardAbusiveHits: string[] = [];
  for (const tok of rawTokens) {
    if (ABUSIVE_WORDS.has(tok) && !abusiveHits.includes(tok)) {
      abusiveHits.push(tok);
    }
    if (HARD_ABUSIVE_WORDS.has(tok) && !hardAbusiveHits.includes(tok)) {
      hardAbusiveHits.push(tok);
    }
  }

  let negationCount = 0;
  let weightedSum = 0;
  const tokenPolarity: number[] = new Array(rawTokens.length).fill(0);

  for (let i = 0; i < rawTokens.length; i++) {
    const tok = rawTokens[i];
    if (NEGATION_WORDS.has(tok)) {
      negationCount++;
    }
    const baseWeight = SENTIMENT_LEXICON[tok];
    if (baseWeight !== undefined) {
      // Base paper negation lookback: check 2 tokens before sentiment word
      const prev1 = i >= 1 ? rawTokens[i - 1] : '';
      const prev2 = i >= 2 ? rawTokens[i - 2] : '';
      const isNegated = NEGATION_WORDS.has(prev1) || NEGATION_WORDS.has(prev2);
      const effectiveWeight = isNegated ? -baseWeight * 0.9 : baseWeight;
      weightedSum += effectiveWeight;
      tokenPolarity[i] = effectiveWeight;
    }
  }

  // Base paper equation: Score(r) = sum(F * W) / sqrt(L), bounded to [-1, 1]
  const rawScore = weightedSum / Math.sqrt(uniqueTokenCount);
  const lexiconSentiment = Number(Math.max(-1, Math.min(1, rawScore)).toFixed(4));
  const normalizedRating = normalizeRating(rating);
  const ratingSentimentGap = Number(Math.abs(lexiconSentiment - normalizedRating).toFixed(4));

  // Base paper classification rule:
  // 1) If abusive words present -> abusive
  // 2) Else if |sentiment - normalizedRating| > 0.5 -> spam
  // 3) Else genuine
  let baselineFlag: ReviewCategory = 'genuine';
  if (abusiveHits.length > 0) {
    baselineFlag = 'abusive';
  } else if (ratingSentimentGap > 0.5) {
    baselineFlag = 'spam';
  }

  // Feature detection & local polarity
  const detectedFeatures: Array<{ feature: string; sentiment: 'positive' | 'negative' | 'neutral' }> = [];
  for (const [featureName, keywords] of Object.entries(PRODUCT_FEATURES_MAP)) {
    let matchedIndex = -1;
    for (let i = 0; i < rawTokens.length; i++) {
      if (keywords.includes(rawTokens[i])) {
        matchedIndex = i;
        break;
      }
    }
    if (matchedIndex !== -1) {
      // Window sentiment around matched feature (+/- 4 tokens)
      let localScore = 0;
      const start = Math.max(0, matchedIndex - 4);
      const end = Math.min(rawTokens.length - 1, matchedIndex + 4);
      for (let j = start; j <= end; j++) {
        localScore += tokenPolarity[j];
      }
      if (localScore === 0) {
        localScore = lexiconSentiment;
      }
      const sentiment: 'positive' | 'negative' | 'neutral' =
        localScore > 0.12 ? 'positive' : localScore < -0.12 ? 'negative' : 'neutral';
      detectedFeatures.push({ feature: featureName, sentiment });
    }
  }

  return {
    rawTokens,
    cleanedTokens,
    uniqueTokenCount,
    lexiconSentiment,
    normalizedRating,
    ratingSentimentGap,
    negationCount,
    abusiveHits,
    hardAbusiveHits,
    baselineFlag,
    detectedFeatures,
  };
}
