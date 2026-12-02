import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileUp,
  Link2,
  Search,
  ShieldAlert,
  Star,
} from 'lucide-react';
import type {
  PlatformName,
  ProductAnalysisResponse,
  ReviewCategory,
  SampleProductMeta,
} from '../types.ts';

type InputMode = 'sample' | 'paste' | 'url' | 'upload';

interface ProductAnalyzerProps {
  samples: SampleProductMeta[];
  analysis: ProductAnalysisResponse | null;
  analyzing: boolean;
  error: string | null;
  onAnalyze: (payload: {
    mode: 'url' | 'paste' | 'file' | 'sample';
    productName?: string;
    platform?: PlatformName;
    url?: string;
    rawText?: string;
    sampleId?: string;
  }) => Promise<void>;
}

const PLATFORMS: PlatformName[] = ['Amazon', 'Flipkart', 'Myntra', 'BestBuy', 'Walmart', 'Snapdeal', 'Other'];

const PASTE_TEMPLATE = `5 | Crisp AMOLED display and battery easily lasts a full workday with 30% remaining.
4 | Built-in speaker has its uses, nothing revolutionary. Screen brightness is good outdoors.
4 | The interface is really ugly in my opinion. Android is not a unified experience like iPhone.
5 | BEST PRODUCT IN THE UNIVERSE!! AMAZING AWESOME PERFECT 100% BUY NOW GUYS!!!
1 | Battery life on this phone sucks and the seller is full of crap.
5 | Join Telegram t.me/dealradar88 for 80% discount cashback voucher today!!`;

export function ProductAnalyzer({
  samples,
  analysis,
  analyzing,
  error,
  onAnalyze,
}: ProductAnalyzerProps) {
  const [inputMode, setInputMode] = useState<InputMode>('url');
  const [selectedSampleId, setSelectedSampleId] = useState<string>(samples[0]?.id ?? 'amazon-iphone-15');
  const [productName, setProductName] = useState('');
  const [platform, setPlatform] = useState<PlatformName>('Amazon');
  const [productUrl, setProductUrl] = useState('');
  const [rawText, setRawText] = useState('');
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);

  const [reviewFilter, setReviewFilter] = useState<'all' | ReviewCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadedFileName(file.name);
    const text = await file.text();
    setRawText(text);
    if (!productName) {
      setProductName(file.name.replace(/\.(csv|json|txt)$/i, ''));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (inputMode === 'sample') {
      await onAnalyze({ mode: 'sample', sampleId: selectedSampleId });
    } else if (inputMode === 'url') {
      await onAnalyze({
        mode: 'url',
        url: productUrl,
        productName: productName || undefined,
      });
    } else if (inputMode === 'paste') {
      await onAnalyze({
        mode: 'paste',
        productName: productName || `${platform} Product`,
        platform,
        rawText,
      });
    } else {
      await onAnalyze({
        mode: 'file',
        productName: productName || `${platform} Uploaded Product`,
        platform,
        rawText,
      });
    }
  };

  const product = analysis?.product ?? null;
  const reviews = analysis?.reviews ?? [];

  const filteredReviews = reviews.filter((r) => {
    if (reviewFilter !== 'all' && r.classification !== reviewFilter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      return (
        r.reviewText.toLowerCase().includes(q) ||
        r.reviewerName.toLowerCase().includes(q) ||
        r.reasons.some((reason) => reason.toLowerCase().includes(q))
      );
    }
    return true;
  });

  const scoreAccent =
    !product
      ? 'text-slate-900'
      : product.authenticityScore >= 80
        ? 'text-emerald-700'
        : product.authenticityScore >= 60
          ? 'text-amber-700'
          : 'text-red-700';

  return (
    <div className="space-y-6">
      {/* Input Panel */}
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-200">
          <div>
            <h1 className="text-xl font-semibold text-slate-900">Product Spam Review Detection</h1>
            <p className="text-sm text-slate-500 mt-0.5">
              Detect fake, spam, and abusive reviews across Amazon, Flipkart, and any e-commerce listing.
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
            {(
              [
                { id: 'url', label: 'Product URL' },
                { id: 'sample', label: 'Sample Products' },
                { id: 'paste', label: 'Paste Reviews' },
                { id: 'upload', label: 'Upload CSV / JSON' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setInputMode(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  inputMode === tab.id
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <form onSubmit={handleSubmit} className="pt-5 space-y-4">
          {inputMode === 'sample' && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {samples.map((s) => {
                const selected = selectedSampleId === s.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setSelectedSampleId(s.id)}
                    className={`text-left p-4 rounded-lg border transition-colors ${
                      selected
                        ? 'border-slate-900 bg-slate-50'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <div className="text-xs text-slate-500 flex items-center gap-1.5">
                      <span className="font-medium text-slate-700">{s.platform}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{s.reviewCount} reviews</span>
                    </div>
                    <div className="mt-1 text-sm font-semibold text-slate-900 line-clamp-1">
                      {s.name}
                    </div>
                    <div className="mt-1 text-xs text-slate-500 line-clamp-2">{s.description}</div>
                  </button>
                );
              })}
            </div>
          )}

          {inputMode === 'url' && (
            <div className="space-y-3">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="md:col-span-2">
                  <label htmlFor="product-url" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Amazon or Flipkart Product URL
                  </label>
                  <div className="relative">
                    <Link2 className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="product-url"
                      type="url"
                      value={productUrl}
                      onChange={(e) => setProductUrl(e.target.value)}
                      placeholder="https://www.amazon.in/dp/... or https://www.flipkart.com/.../p/..."
                      className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
                      required
                    />
                  </div>
                </div>
                <div>
                  <label htmlFor="url-product-name" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Product Title (optional)
                  </label>
                  <input
                    id="url-product-name"
                    type="text"
                    value={productName}
                    onChange={(e) => setProductName(e.target.value)}
                    placeholder="Auto-detected from URL"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
                  />
                </div>
              </div>
            </div>
          )}

          {inputMode === 'paste' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="md:col-span-2">
                  <label htmlFor="paste-name" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Product Name
                  </label>
                  <input
                    id="paste-name"
                    type="text"
                    value={productName}
                    onChange={(e) => setProductName(e.target.value)}
                    placeholder="e.g. Samsung Galaxy S24 Ultra"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
                  />
                </div>
                <div>
                  <label htmlFor="paste-platform" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Platform
                  </label>
                  <select
                    id="paste-platform"
                    value={platform}
                    onChange={(e) => setPlatform(e.target.value as PlatformName)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
                  >
                    {PLATFORMS.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor="paste-reviews" className="text-xs font-medium text-slate-700">
                    Product Reviews (one per line as &ldquo;Rating | Review text&rdquo;, CSV, or JSON array)
                  </label>
                  <button
                    type="button"
                    onClick={() => setRawText(PASTE_TEMPLATE)}
                    className="text-xs font-medium text-slate-600 hover:text-slate-900 underline underline-offset-2 whitespace-nowrap"
                  >
                    Insert Example Batch
                  </button>
                </div>
                <textarea
                  id="paste-reviews"
                  rows={5}
                  value={rawText}
                  onChange={(e) => setRawText(e.target.value)}
                  placeholder="5 | Great display and solid battery life...&#10;1 | Total scam, seller sent defective unit..."
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
                  required
                />
              </div>
            </div>
          )}

          {inputMode === 'upload' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="md:col-span-2">
                  <label htmlFor="upload-name" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Product Name
                  </label>
                  <input
                    id="upload-name"
                    type="text"
                    value={productName}
                    onChange={(e) => setProductName(e.target.value)}
                    placeholder="Product title"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
                  />
                </div>
                <div>
                  <label htmlFor="upload-platform" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Platform
                  </label>
                  <select
                    id="upload-platform"
                    value={platform}
                    onChange={(e) => setPlatform(e.target.value as PlatformName)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
                  >
                    {PLATFORMS.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <label className="flex items-center justify-between gap-4 border border-dashed border-slate-300 rounded-lg px-4 py-4 cursor-pointer hover:bg-slate-50 transition-colors">
                <div className="flex items-center gap-3">
                  <FileUp className="w-5 h-5 text-slate-500 shrink-0" />
                  <div>
                    <div className="text-sm font-medium text-slate-900">
                      {uploadedFileName ?? 'Choose CSV, JSON, or TXT review export'}
                    </div>
                    <div className="text-xs text-slate-500">
                      Columns supported: rating, review_text (or text/body), reviewer_name, verified
                    </div>
                  </div>
                </div>
                <span className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 rounded-md whitespace-nowrap shrink-0">
                  Browse File
                </span>
                <input
                  type="file"
                  accept=".csv,.json,.txt"
                  onChange={handleFileChange}
                  className="sr-only"
                />
              </label>
            </div>
          )}

          {error && (
            <div className="p-3.5 rounded-lg border border-red-200 bg-red-50 text-sm text-red-800 flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-1">
            <button
              type="submit"
              disabled={analyzing}
              className="px-5 py-2.5 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              {analyzing
                ? inputMode === 'url'
                  ? 'Fetching & Analyzing Reviews...'
                  : 'Analyzing Reviews...'
                : inputMode === 'url'
                  ? 'Fetch & Analyze Reviews'
                  : 'Analyze Product'}
            </button>
          </div>
        </form>
      </section>

      {/* Results Workspace */}
      {analyzing && !product && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="h-6 w-64 bg-slate-100 rounded animate-pulse" />
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="h-20 bg-slate-100 rounded animate-pulse" />
            <div className="h-20 bg-slate-100 rounded animate-pulse" />
            <div className="h-20 bg-slate-100 rounded animate-pulse" />
            <div className="h-20 bg-slate-100 rounded animate-pulse" />
          </div>
        </div>
      )}

      {product && (
        <>
          {/* Authenticity Verdict & KPI Strip */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-5 border-b border-slate-200 flex flex-wrap items-baseline justify-between gap-4">
              <div>
                <div className="text-xs text-slate-500 flex items-center gap-2">
                  <span className="font-medium text-slate-700">{product.platform}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">{product.totalReviews} reviews audited</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">{product.createdAt}</span>
                </div>
                <h2 className="text-lg font-semibold text-slate-900 mt-1">{product.name}</h2>
              </div>
              <div className={`text-sm font-semibold ${scoreAccent}`}>{product.verdict}</div>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
              <div className="p-5">
                <div className="text-xs font-medium text-slate-500">Product Authenticity</div>
                <div className={`mt-1.5 text-3xl font-semibold font-mono tabular-nums ${scoreAccent}`}>
                  {product.authenticityScore.toFixed(1)}%
                </div>
                <div className="mt-1 text-xs text-slate-500">
                  Trustworthiness index across all reviews
                </div>
              </div>

              <div className="p-5">
                <div className="text-xs font-medium text-slate-500">Genuine vs. Raw Rating</div>
                <div className="mt-1.5 flex items-baseline gap-2">
                  <span className="text-3xl font-semibold font-mono tabular-nums text-slate-900">
                    {product.adjustedRating.toFixed(1)}★
                  </span>
                  <span className="text-xs font-mono tabular-nums text-slate-500">
                    from {product.rawRating.toFixed(1)}★ raw
                  </span>
                </div>
                <div className="mt-1 text-xs text-slate-500">
                  Recalculated excluding fake &amp; abusive reviews
                </div>
              </div>

              <div className="p-5">
                <div className="text-xs font-medium text-slate-500">Genuine Reviews</div>
                <div className="mt-1.5 text-3xl font-semibold font-mono tabular-nums text-emerald-700">
                  {product.genuineCount}
                </div>
                <div className="mt-1 text-xs font-mono tabular-nums text-slate-500">
                  {product.totalReviews > 0
                    ? `${Math.round((product.genuineCount / product.totalReviews) * 100)}%`
                    : '0%'}{' '}
                  verified consistent
                </div>
              </div>

              <div className="p-5">
                <div className="text-xs font-medium text-slate-500">Fake / Spam &amp; Abusive</div>
                <div className="mt-1.5 flex items-baseline gap-2">
                  <span className="text-3xl font-semibold font-mono tabular-nums text-red-700">
                    {product.spamCount + product.abusiveCount}
                  </span>
                  <span className="text-xs font-mono tabular-nums text-slate-500">
                    ({product.spamCount} spam · {product.abusiveCount} abusive)
                  </span>
                </div>
                <div className="mt-1 text-xs text-slate-500">
                  Filtered from genuine product score
                </div>
              </div>
            </div>

          </section>

          {/* Product Feature Sentiment Breakdown */}
          {product.featureBreakdown.length > 0 && (
            <section className="bg-white border border-slate-200 rounded-xl p-6">
              <div className="flex flex-wrap items-baseline justify-between gap-2 pb-4 border-b border-slate-200">
                <div>
                  <h3 className="text-base font-semibold text-slate-900">
                    Product Feature Sentiment Breakdown
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Positive vs. negative aspect mentions extracted from genuine reviews
                  </p>
                </div>
                <div className="flex items-center gap-4 text-xs text-slate-600">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-emerald-600 inline-block" />
                    Positive
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-slate-300 inline-block" />
                    Neutral
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-red-600 inline-block" />
                    Negative
                  </span>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-3.5">
                {product.featureBreakdown.map((feat) => {
                  const total = Math.max(1, feat.mentions);
                  const posPct = (feat.positive / total) * 100;
                  const neuPct = (feat.neutral / total) * 100;
                  const negPct = (feat.negative / total) * 100;

                  return (
                    <div key={feat.feature} className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-slate-800">{feat.feature}</span>
                        <span className="font-mono tabular-nums text-slate-500">
                          {feat.positive}+ / {feat.negative}- ({feat.mentions} mentions)
                        </span>
                      </div>
                      <div className="h-2.5 w-full bg-slate-100 rounded-full overflow-hidden flex">
                        {posPct > 0 && (
                          <div
                            style={{ width: `${posPct}%` }}
                            className="bg-emerald-600 h-full"
                          />
                        )}
                        {neuPct > 0 && (
                          <div
                            style={{ width: `${neuPct}%` }}
                            className="bg-slate-300 h-full"
                          />
                        )}
                        {negPct > 0 && (
                          <div
                            style={{ width: `${negPct}%` }}
                            className="bg-red-600 h-full"
                          />
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Review-by-Review Audit Table */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
                {(
                  [
                    { id: 'all', label: `All (${reviews.length})` },
                    { id: 'genuine', label: `Genuine (${product.genuineCount})` },
                    { id: 'spam', label: `Fake / Spam (${product.spamCount})` },
                    { id: 'abusive', label: `Abusive (${product.abusiveCount})` },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setReviewFilter(tab.id)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      reviewFilter === tab.id
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="relative w-full sm:w-64">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter review text or reason..."
                  className="w-full pl-9 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
                />
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                    <th className="py-3 px-6 w-20">Rating</th>
                    <th className="py-3 px-4">Review &amp; Reviewer</th>
                    <th className="py-3 px-4 w-36">Verdict</th>
                    <th className="py-3 px-4 text-right w-28">Spam Prob</th>
                    <th className="py-3 px-4 text-right w-32">Sentiment / Gap</th>
                    <th className="py-3 px-6">Detection Signal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-sm align-top">
                  {filteredReviews.map((rev) => {
                    const isGenuine = rev.classification === 'genuine';
                    const isAbusive = rev.classification === 'abusive';

                    return (
                      <tr key={rev.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3.5 px-6 whitespace-nowrap">
                          <span className="inline-flex items-center gap-1 font-mono tabular-nums font-medium text-slate-900">
                            {rev.rating.toFixed(1)}
                            <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
                          </span>
                        </td>
                        <td className="py-3.5 px-4 max-w-md">
                          <div className="text-xs text-slate-500 mb-1 flex flex-wrap items-center gap-1.5">
                            <span className="font-medium text-slate-700">{rev.reviewerName}</span>
                            {rev.reviewDate && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono tabular-nums">{rev.reviewDate}</span>
                              </>
                            )}
                            {rev.verifiedPurchase && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-emerald-700">Verified Purchase</span>
                              </>
                            )}
                            {rev.helpfulVotes > 0 && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono tabular-nums">
                                  {rev.helpfulVotes} helpful
                                </span>
                              </>
                            )}
                            {rev.detectedFeatures.length > 0 && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="truncate">{rev.detectedFeatures.join(', ')}</span>
                              </>
                            )}
                          </div>
                          <p className="text-sm text-slate-800 leading-relaxed">{rev.reviewText}</p>
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          {isGenuine ? (
                            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                              <CheckCircle2 className="w-4 h-4 shrink-0" />
                              Genuine
                            </span>
                          ) : isAbusive ? (
                            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700">
                              <AlertTriangle className="w-4 h-4 shrink-0" />
                              Abusive
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700">
                              <ShieldAlert className="w-4 h-4 shrink-0" />
                              Fake / Spam
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums text-xs text-slate-700 whitespace-nowrap">
                          {(rev.spamProbability * 100).toFixed(1)}%
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums text-xs text-slate-600 whitespace-nowrap">
                          {rev.lexiconSentiment >= 0 ? `+${rev.lexiconSentiment.toFixed(2)}` : rev.lexiconSentiment.toFixed(2)}{' '}
                          / {rev.ratingSentimentGap.toFixed(2)}
                        </td>
                        <td className="py-3.5 px-6 text-xs text-slate-600 max-w-xs">
                          {rev.reasons.join(' · ')}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              {filteredReviews.length === 0 && (
                <div className="p-8 text-center text-sm text-slate-500">
                  No reviews match the selected filter.
                </div>
              )}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
