import { daysBetween } from "./dates";

/**
 * "Pages that may need improvement": deterministic rules over past Search
 * Console data. They point at pages worth a look; they don't predict or
 * guarantee any ranking or traffic change.
 */

export type PageMetrics = {
  pageId: string | null;
  url: string;
  title: string | null;
  clicks: number;
  impressions: number;
  ctr: number;
  /** Impression-weighted average position; null without impressions. */
  position: number | null;
  previousClicks: number;
  previousImpressions: number;
};

export type PublishedPage = { pageId: string; title: string; url: string; publishedAt: string | null };

export type RecommendationKind = "declining" | "low_ctr" | "striking_distance" | "no_data";

export type Recommendation = {
  kind: RecommendationKind;
  pageId: string | null;
  url: string;
  title: string | null;
  finding: string;
  suggestion: string;
};

export const RULES = {
  lowCtr: { minImpressions: 200, maxPosition: 10, maxCtr: 0.02 },
  strikingDistance: { minPosition: 8, maxPosition: 20, minImpressions: 100 },
  declining: { minPreviousClicks: 20, maxRatio: 0.7 },
  noData: { minDaysPublished: 14 },
} as const;

const pct = (n: number) => `${Math.round(n * 1000) / 10}%`;

export function findPagesToImprove(pages: PageMetrics[], published: PublishedPage[], dataThrough: string | null): Recommendation[] {
  const found: Recommendation[] = [];
  const seen = new Set<string>();
  const add = (r: Recommendation) => {
    const key = r.pageId ?? r.url;
    if (seen.has(key)) return; // one recommendation per page: the first (most urgent) rule wins
    seen.add(key);
    found.push(r);
  };

  const byImpressions = [...pages].sort((a, b) => b.impressions - a.impressions);

  for (const p of byImpressions) {
    if (p.previousClicks >= RULES.declining.minPreviousClicks && p.clicks <= p.previousClicks * RULES.declining.maxRatio) {
      add({
        kind: "declining",
        pageId: p.pageId,
        url: p.url,
        title: p.title,
        finding: `Clicks fell from ${p.previousClicks} to ${p.clicks} (${Math.round((1 - p.clicks / p.previousClicks) * 100)}% lower) versus the previous period.`,
        suggestion: "Check whether the content is still accurate and complete, and compare it with pages now appearing above it.",
      });
    }
  }
  for (const p of byImpressions) {
    if (p.impressions >= RULES.lowCtr.minImpressions && p.position !== null && p.position <= RULES.lowCtr.maxPosition && p.ctr < RULES.lowCtr.maxCtr) {
      add({
        kind: "low_ctr",
        pageId: p.pageId,
        url: p.url,
        title: p.title,
        finding: `Shown ${p.impressions.toLocaleString("en")} times around position ${p.position.toFixed(1)}, but clicked only ${pct(p.ctr)} of the time.`,
        suggestion: "Make the SEO title and meta description more specific and compelling for the searches it appears in.",
      });
    }
  }
  for (const p of byImpressions) {
    const { minPosition, maxPosition, minImpressions } = RULES.strikingDistance;
    if (p.position !== null && p.position >= minPosition && p.position <= maxPosition && p.impressions >= minImpressions) {
      add({
        kind: "striking_distance",
        pageId: p.pageId,
        url: p.url,
        title: p.title,
        finding: `Averages position ${p.position.toFixed(1)}, just off the first page, with ${p.impressions.toLocaleString("en")} impressions.`,
        suggestion: "Strengthen the content for its main queries and add internal links to it from related pages.",
      });
    }
  }

  const withData = new Set(pages.filter((p) => p.impressions > 0).map((p) => p.pageId).filter(Boolean));
  for (const page of published) {
    if (withData.has(page.pageId) || !dataThrough || !page.publishedAt) continue;
    if (daysBetween(page.publishedAt.slice(0, 10), dataThrough) < RULES.noData.minDaysPublished) continue;
    add({
      kind: "no_data",
      pageId: page.pageId,
      url: page.url,
      title: page.title,
      finding: "Published at least two weeks ago, but Search Console reports no impressions for it yet.",
      suggestion:
        "Search performance data can't show indexing status. See the page's Indexing card (checked daily with URL Inspection), and make sure it's linked from other pages and included in the sitemap.",
    });
  }
  return found;
}
