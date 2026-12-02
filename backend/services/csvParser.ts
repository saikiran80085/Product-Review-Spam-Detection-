import type { ReviewCategory } from '../../database/types.ts';
import type { InputReviewItem } from '../ml/classifier.ts';

function parseCsvRows(csvText: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i++) {
    const ch = csvText[i];
    const next = csvText[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(field.trim());
        field = '';
      } else if (ch === '\r' && next === '\n') {
        row.push(field.trim());
        if (row.some((c) => c.length > 0)) rows.push(row);
        row = [];
        field = '';
        i++;
      } else if (ch === '\n' || ch === '\r') {
        row.push(field.trim());
        if (row.some((c) => c.length > 0)) rows.push(row);
        row = [];
        field = '';
      } else {
        field += ch;
      }
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    if (row.some((c) => c.length > 0)) rows.push(row);
  }
  return rows;
}

export function parseReviewsInput(raw: string): InputReviewItem[] {
  const trimmed = raw.trim();
  if (!trimmed) return [];

  // 1. Try JSON array
  if (trimmed.startsWith('[')) {
    try {
      const arr = JSON.parse(trimmed) as Array<Record<string, unknown>>;
      if (Array.isArray(arr)) {
        return arr
          .map((item, idx) => ({
            reviewerName: String(item.reviewerName ?? item.reviewer ?? item.author ?? `Customer #${idx + 1}`),
            rating: Number(item.rating ?? item.stars ?? item.score ?? 4),
            reviewText: String(item.reviewText ?? item.review ?? item.text ?? item.body ?? item.comment ?? '').trim(),
            verifiedPurchase: Boolean(item.verifiedPurchase ?? item.verified ?? false),
          }))
          .filter((r) => r.reviewText.length > 0);
      }
    } catch {
      // Fallback to CSV / text
    }
  }

  // 2. Try CSV with header row
  const lines = trimmed.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length >= 2 && lines[0].includes(',')) {
    const rows = parseCsvRows(trimmed);
    const headers = rows[0].map((h) => h.toLowerCase().trim());
    const textIdx = headers.findIndex((h) =>
      ['review', 'review_text', 'reviewtext', 'text', 'body', 'comment', 'content'].includes(h)
    );
    if (textIdx !== -1) {
      const ratingIdx = headers.findIndex((h) =>
        ['rating', 'stars', 'star', 'score', 'overall'].includes(h)
      );
      const authorIdx = headers.findIndex((h) =>
        ['reviewer', 'reviewer_name', 'author', 'user', 'name'].includes(h)
      );
      const verifiedIdx = headers.findIndex((h) =>
        ['verified', 'verified_purchase', 'certified'].includes(h)
      );

      return rows
        .slice(1)
        .map((cols, idx) => {
          const text = (cols[textIdx] ?? '').trim();
          const ratingRaw = ratingIdx !== -1 ? parseFloat(cols[ratingIdx] ?? '4') : 4;
          const rating = Number.isFinite(ratingRaw) ? Math.max(1, Math.min(5, ratingRaw)) : 4;
          const verifiedRaw = verifiedIdx !== -1 ? (cols[verifiedIdx] ?? '').toLowerCase() : '';
          return {
            reviewerName: authorIdx !== -1 && cols[authorIdx] ? cols[authorIdx] : `Customer #${idx + 1}`,
            rating,
            reviewText: text,
            verifiedPurchase: ['true', '1', 'yes', 'verified'].includes(verifiedRaw),
          };
        })
        .filter((r) => r.reviewText.length > 0);
    }
  }

  // 3. Parse flexible line-by-line format:
  // Supports "5 | Great camera...", "4★: Good battery...", "[1] Worst product", or plain text lines
  return lines
    .map((line, idx) => {
      const pipeMatch = line.match(/^(\d(?:\.\d)?)\s*(?:★|\*|stars?)?\s*[|:\-\t]\s*(.+)$/i);
      if (pipeMatch) {
        return {
          reviewerName: `Customer #${idx + 1}`,
          rating: Math.max(1, Math.min(5, parseFloat(pipeMatch[1]))),
          reviewText: pipeMatch[2].trim(),
          verifiedPurchase: false,
        };
      }
      const bracketMatch = line.match(/^\[(\d(?:\.\d)?)\]\s*(.+)$/);
      if (bracketMatch) {
        return {
          reviewerName: `Customer #${idx + 1}`,
          rating: Math.max(1, Math.min(5, parseFloat(bracketMatch[1]))),
          reviewText: bracketMatch[2].trim(),
          verifiedPurchase: false,
        };
      }
      return {
        reviewerName: `Customer #${idx + 1}`,
        rating: 4,
        reviewText: line.trim(),
        verifiedPurchase: false,
      };
    })
    .filter((r) => r.reviewText.length > 0);
}

export function parseLabeledDatasetCsv(
  csvText: string,
  datasetName: string,
  platform = 'Other'
): Array<{
  datasetName: string;
  platform: string;
  category: string;
  rating: number;
  reviewText: string;
  label: number;
  labelType: ReviewCategory;
}> {
  const rows = parseCsvRows(csvText.trim());
  if (rows.length < 2) {
    throw new Error('CSV must contain a header row and at least one labeled sample.');
  }

  const headers = rows[0].map((h) => h.toLowerCase().trim());
  const textIdx = headers.findIndex((h) =>
    ['review', 'review_text', 'reviewtext', 'text', 'body', 'comment'].includes(h)
  );
  const labelIdx = headers.findIndex((h) =>
    ['label', 'is_spam', 'spam', 'class', 'category_label', 'verdict'].includes(h)
  );
  const ratingIdx = headers.findIndex((h) => ['rating', 'stars', 'score'].includes(h));
  const platformIdx = headers.findIndex((h) => ['platform', 'source', 'site'].includes(h));

  if (textIdx === -1 || labelIdx === -1) {
    throw new Error(
      'CSV header must include a review text column (e.g. review_text, text) and a label column (e.g. label, is_spam with values genuine/spam/abusive or 0/1).'
    );
  }

  const parsed: Array<{
    datasetName: string;
    platform: string;
    category: string;
    rating: number;
    reviewText: string;
    label: number;
    labelType: ReviewCategory;
  }> = [];

  for (const cols of rows.slice(1)) {
    const reviewText = (cols[textIdx] ?? '').trim();
    const rawLabel = (cols[labelIdx] ?? '').toLowerCase().trim();
    if (!reviewText || !rawLabel) continue;

    let label = 0;
    let labelType: ReviewCategory = 'genuine';
    if (['1', 'spam', 'fake', 'true', 'deceptive'].includes(rawLabel)) {
      label = 1;
      labelType = 'spam';
    } else if (['abusive', 'profane', 'vulgar'].includes(rawLabel)) {
      label = 1;
      labelType = 'abusive';
    }

    const ratingRaw = ratingIdx !== -1 ? parseFloat(cols[ratingIdx] ?? '4') : 4;
    const rating = Number.isFinite(ratingRaw) ? Math.max(1, Math.min(5, ratingRaw)) : 4;

    parsed.push({
      datasetName: datasetName.trim() || 'Custom Uploaded Dataset',
      platform: platformIdx !== -1 && cols[platformIdx] ? cols[platformIdx] : platform,
      category: 'Custom',
      rating,
      reviewText,
      label,
      labelType,
    });
  }

  if (parsed.length === 0) {
    throw new Error('No valid labeled rows could be parsed from the uploaded CSV.');
  }
  return parsed;
}
