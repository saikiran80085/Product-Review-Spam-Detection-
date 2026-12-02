import { execFile } from 'node:child_process';
import net from 'node:net';
import path from 'node:path';
import { promisify } from 'node:util';
import type { PlatformName } from '../../database/types.ts';
import type { InputReviewItem } from '../ml/classifier.ts';

const execFileAsync = promisify(execFile);

export interface FetchedProductResult {
  success: boolean;
  name: string;
  platform: PlatformName;
  resolvedUrl?: string;
  reviews: InputReviewItem[];
  fetchMethod?: string;
  message?: string;
}

export function detectPlatformFromUrl(urlStr: string): PlatformName {
  const lower = urlStr.toLowerCase();
  if (lower.includes('amazon.') || lower.includes('amzn.') || lower.includes('a.co/')) return 'Amazon';
  if (lower.includes('flipkart.') || lower.includes('fkrt.')) return 'Flipkart';
  if (lower.includes('myntra.')) return 'Myntra';
  if (lower.includes('snapdeal.')) return 'Snapdeal';
  if (lower.includes('bestbuy.')) return 'BestBuy';
  if (lower.includes('walmart.')) return 'Walmart';
  return 'Other';
}

function isPrivateOrBlockedHost(hostname: string): boolean {
  const lower = hostname.toLowerCase().trim();
  if (
    lower === 'localhost' ||
    lower.endsWith('.localhost') ||
    lower.endsWith('.local') ||
    lower === 'metadata.google.internal'
  ) {
    return true;
  }

  const ipVersion = net.isIP(lower);
  if (ipVersion === 4) {
    const parts = lower.split('.').map(Number);
    if (parts[0] === 10) return true;
    if (parts[0] === 127) return true;
    if (parts[0] === 0) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
  } else if (ipVersion === 6) {
    if (lower === '::1' || lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('fe80')) {
      return true;
    }
  }
  return false;
}

function validateExternalHttpUrl(rawUrl: string): { ok: true; url: URL } | { ok: false; error: string } {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { ok: false, error: 'Please enter a valid http:// or https:// product URL.' };
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, error: 'Only http:// and https:// URLs are supported.' };
  }
  if (isPrivateOrBlockedHost(parsed.hostname)) {
    return { ok: false, error: 'Private or local network URLs cannot be fetched.' };
  }
  return { ok: true, url: parsed };
}

interface PythonScraperOutput {
  success?: boolean;
  name?: string;
  platform?: PlatformName;
  resolvedUrl?: string;
  fetchMethod?: string;
  message?: string;
  reviews?: Array<{
    reviewerName?: string;
    rating?: number;
    reviewText?: string;
    reviewDate?: string | null;
    verifiedPurchase?: boolean;
    helpfulVotes?: number;
  }>;
}

export async function fetchReviewsFromUrl(rawUrl: string): Promise<FetchedProductResult> {
  const validation = validateExternalHttpUrl(rawUrl);
  if (!validation.ok) {
    return {
      success: false,
      name: 'Invalid URL',
      platform: 'Other',
      reviews: [],
      message: validation.error,
    };
  }

  const scraperPath = path.resolve(process.cwd(), 'backend', 'scraper', 'review_scraper.py');
  const fallbackPlatform = detectPlatformFromUrl(validation.url.href);

  try {
    const { stdout } = await execFileAsync('python3', [scraperPath, validation.url.href], {
      timeout: 45000,
      maxBuffer: 10 * 1024 * 1024,
    });

    const parsed = JSON.parse(stdout.trim()) as PythonScraperOutput;
    const reviews: InputReviewItem[] = (parsed.reviews ?? [])
      .filter((r) => typeof r.reviewText === 'string' && r.reviewText.trim().length >= 3)
      .map((r) => ({
        reviewerName: (r.reviewerName || 'Customer').trim().slice(0, 60),
        rating: Math.max(1, Math.min(5, Number(r.rating) || 4)),
        reviewText: String(r.reviewText).trim().slice(0, 1800),
        reviewDate: typeof r.reviewDate === 'string' && r.reviewDate.trim() ? r.reviewDate.trim() : null,
        verifiedPurchase: Boolean(r.verifiedPurchase),
        helpfulVotes: Math.max(0, Math.floor(Number(r.helpfulVotes) || 0)),
      }));

    if (parsed.success && reviews.length > 0) {
      return {
        success: true,
        name: parsed.name?.trim() || `${parsed.platform ?? fallbackPlatform} Product`,
        platform: parsed.platform ?? fallbackPlatform,
        resolvedUrl: parsed.resolvedUrl ?? validation.url.href,
        fetchMethod: parsed.fetchMethod ?? 'Python Review Scraper',
        reviews,
      };
    }

    return {
      success: false,
      name: parsed.name?.trim() || `${parsed.platform ?? fallbackPlatform} Product`,
      platform: parsed.platform ?? fallbackPlatform,
      resolvedUrl: parsed.resolvedUrl ?? validation.url.href,
      reviews: [],
      message:
        parsed.message ??
        `Could not extract customer reviews from ${parsed.platform ?? fallbackPlatform}. Try pasting reviews or uploading a CSV/JSON file below.`,
    };
  } catch (err) {
    const detail = err instanceof Error ? err.message : 'Python scraper execution failed';
    return {
      success: false,
      name: `${fallbackPlatform} Product`,
      platform: fallbackPlatform,
      resolvedUrl: validation.url.href,
      reviews: [],
      message: `Failed to scrape reviews from URL (${detail}). Try pasting reviews or uploading a CSV/JSON export below.`,
    };
  }
}
