import { useCallback, useEffect, useState } from 'react';
import { ProductAnalyzer } from './components/ProductAnalyzer.tsx';
import { SavedHistory } from './components/SavedHistory.tsx';
import { Sidebar, type ActiveTab } from './components/Sidebar.tsx';
import type {
  PlatformName,
  ProductAnalysisResponse,
  ProductRecord,
  SampleProductMeta,
} from './types.ts';

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('analyzer');
  const [samples, setSamples] = useState<SampleProductMeta[]>([]);
  const [currentAnalysis, setCurrentAnalysis] = useState<ProductAnalysisResponse | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);

  const [history, setHistory] = useState<ProductRecord[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  const fetchHistory = useCallback(async () => {
    setHistoryLoading(true);
    try {
      const res = await fetch('/api/products');
      if (res.ok) {
        const list = (await res.json()) as ProductRecord[];
        setHistory(list);
      }
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  const handleAnalyze = useCallback(
    async (payload: {
      mode: 'url' | 'paste' | 'file' | 'sample';
      productName?: string;
      platform?: PlatformName;
      url?: string;
      rawText?: string;
      sampleId?: string;
    }) => {
      setAnalyzing(true);
      setAnalyzeError(null);
      try {
        const res = await fetch('/api/analyze', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const data = await res.json();
        if (!res.ok) {
          setAnalyzeError(data.error ?? 'Failed to analyze product reviews.');
          return;
        }
        setCurrentAnalysis(data as ProductAnalysisResponse);
        void fetchHistory();
      } catch (err) {
        setAnalyzeError(err instanceof Error ? err.message : 'Network error analyzing reviews.');
      } finally {
        setAnalyzing(false);
      }
    },
    [fetchHistory]
  );

  useEffect(() => {
    let active = true;
    async function init() {
      const [samplesRes, productsRes] = await Promise.all([
        fetch('/api/samples'),
        fetch('/api/products'),
      ]);

      if (!active) return;

      let loadedSamples: SampleProductMeta[] = [];
      if (samplesRes.ok) {
        loadedSamples = (await samplesRes.json()) as SampleProductMeta[];
        setSamples(loadedSamples);
      }

      if (productsRes.ok) {
        const list = (await productsRes.json()) as ProductRecord[];
        setHistory(list);
        if (list.length > 0) {
          const detailRes = await fetch(`/api/products/${list[0].id}`);
          if (detailRes.ok && active) {
            setCurrentAnalysis((await detailRes.json()) as ProductAnalysisResponse);
            return;
          }
        }
      }

      if (loadedSamples.length > 0 && active) {
        await handleAnalyze({ mode: 'sample', sampleId: loadedSamples[0].id });
      }
    }
    void init();
    return () => {
      active = false;
    };
  }, [handleAnalyze]);

  const handleOpenProduct = async (productId: number) => {
    const res = await fetch(`/api/products/${productId}`);
    if (res.ok) {
      setCurrentAnalysis((await res.json()) as ProductAnalysisResponse);
      setActiveTab('analyzer');
    }
  };

  const handleDeleteProduct = async (productId: number) => {
    const res = await fetch(`/api/products/${productId}`, { method: 'DELETE' });
    if (res.ok) {
      setHistory((prev) => prev.filter((p) => p.id !== productId));
      if (currentAnalysis?.product.id === productId) {
        setCurrentAnalysis(null);
      }
    }
  };

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-slate-50 text-slate-900">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        historyCount={history.length}
      />

      <main className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto w-full">
        {activeTab === 'analyzer' && (
          <ProductAnalyzer
            samples={samples}
            analysis={currentAnalysis}
            analyzing={analyzing}
            error={analyzeError}
            onAnalyze={handleAnalyze}
          />
        )}

        {activeTab === 'history' && (
          <SavedHistory
            products={history}
            loading={historyLoading}
            onOpenProduct={handleOpenProduct}
            onDeleteProduct={handleDeleteProduct}
            onGoToAnalyzer={() => setActiveTab('analyzer')}
          />
        )}
      </main>
    </div>
  );
}
