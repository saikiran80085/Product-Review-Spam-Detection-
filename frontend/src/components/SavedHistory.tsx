import { ArrowUpRight, Trash2 } from 'lucide-react';
import type { ProductRecord } from '../types.ts';

interface SavedHistoryProps {
  products: ProductRecord[];
  loading: boolean;
  onOpenProduct: (productId: number) => void;
  onDeleteProduct: (productId: number) => void;
  onGoToAnalyzer: () => void;
}

export function SavedHistory({
  products,
  loading,
  onOpenProduct,
  onDeleteProduct,
  onGoToAnalyzer,
}: SavedHistoryProps) {
  if (loading) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
        <div className="h-5 w-48 bg-slate-100 rounded animate-pulse" />
        <div className="h-10 w-full bg-slate-100 rounded animate-pulse" />
        <div className="h-10 w-full bg-slate-100 rounded animate-pulse" />
      </div>
    );
  }

  if (products.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
        <h2 className="text-lg font-semibold text-slate-900">No Saved Product Audits Yet</h2>
        <p className="mt-2 text-sm text-slate-600 max-w-md mx-auto">
          Analyze any Amazon, Flipkart, or e-commerce product in the Product Analyzer to persist its
          authenticity report and review breakdown here.
        </p>
        <button
          type="button"
          onClick={onGoToAnalyzer}
          className="mt-6 px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap"
        >
          Analyze a Product
        </button>
      </div>
    );
  }

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Saved Product Audits</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {products.length} analyzed product{products.length === 1 ? '' : 's'} stored in SQLite
          </p>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
              <th className="py-3 px-6">Product</th>
              <th className="py-3 px-4">Platform</th>
              <th className="py-3 px-4 text-right">Reviews</th>
              <th className="py-3 px-4 text-right">Raw → Genuine</th>
              <th className="py-3 px-4 text-right">Authenticity</th>
              <th className="py-3 px-4">Verdict</th>
              <th className="py-3 px-6 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 text-sm">
            {products.map((p) => {
              const scoreColor =
                p.authenticityScore >= 80
                  ? 'text-emerald-700'
                  : p.authenticityScore >= 60
                    ? 'text-amber-700'
                    : 'text-red-700';

              return (
                <tr key={p.id} className="hover:bg-slate-50 transition-colors">
                  <td className="py-3.5 px-6 font-medium text-slate-900 max-w-xs truncate">
                    {p.name}
                  </td>
                  <td className="py-3.5 px-4 text-slate-600 whitespace-nowrap">{p.platform}</td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-700">
                    {p.genuineCount}/{p.totalReviews}
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                    {p.rawRating.toFixed(1)}★ → {p.adjustedRating.toFixed(1)}★
                  </td>
                  <td className={`py-3.5 px-4 text-right font-mono tabular-nums font-semibold ${scoreColor}`}>
                    {p.authenticityScore.toFixed(1)}%
                  </td>
                  <td className="py-3.5 px-4 text-slate-700 whitespace-nowrap">{p.verdict}</td>
                  <td className="py-3.5 px-6 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onOpenProduct(p.id)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-100 transition-colors whitespace-nowrap"
                      >
                        <span>Open</span>
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteProduct(p.id)}
                        aria-label={`Delete ${p.name}`}
                        className="p-1.5 text-slate-400 hover:text-red-600 rounded-md hover:bg-red-50 transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
