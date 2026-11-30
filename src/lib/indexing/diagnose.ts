import type { IndexState } from "@/generated/prisma/enums";
import { normalizeUrl } from "@/lib/quality/text";

/**
 * Turns a Search Console URL Inspection result into our index state and a
 * list of specific problems with fixes. Pure and deterministic. Browser-safe
 * (only the enum type is imported).
 *
 * Google's verdicts:
 *   PASS     on Google
 *   PARTIAL  on Google, with issues
 *   NEUTRAL  not on Google, no error (unknown, discovered, crawled-not-indexed,
 *            excluded by a canonical…)
 *   FAIL     not on Google because of an error (noindex, robots.txt, 404…)
 */

export function indexStateFromVerdict(verdict: string | null | undefined): IndexState {
  switch (verdict) {
    case "PASS":
      return "INDEXED";
    case "PARTIAL":
      return "INDEXED_WITH_ISSUES";
    case "NEUTRAL":
      return "NOT_INDEXED";
    case "FAIL":
      return "BLOCKED";
    default:
      return "UNKNOWN";
  }
}

export const INDEX_STATE_LABELS: Record<IndexState, string> = {
  INDEXED: "Indexed",
  INDEXED_WITH_ISSUES: "Indexed with issues",
  NOT_INDEXED: "Not indexed",
  BLOCKED: "Blocked",
  UNKNOWN: "Unknown",
};

export const isIndexed = (state: IndexState | null | undefined) => state === "INDEXED" || state === "INDEXED_WITH_ISSUES";

export type InspectionFacts = {
  state: IndexState;
  coverageState: string | null;
  indexingState: string | null;
  robotsTxtState: string | null;
  pageFetchState: string | null;
  googleCanonical: string | null;
  userCanonical: string | null;
  sitemaps: string[];
  lastCrawlTime: Date | string | null;
  error?: string | null;
};

export type IndexIssue = {
  severity: "fail" | "warn" | "info";
  code: string;
  message: string;
  suggestion?: string;
};

/** What we expect Google to see: the page's own URL and its canonical (itself unless overridden). */
export type IndexExpectation = { selfUrl: string; canonicalUrl: string };

const FETCH_PROBLEMS: Record<string, string> = {
  SOFT_404: "Google treats the page as a soft 404 (it looks empty or like an error page).",
  BLOCKED_ROBOTS_TXT: "robots.txt blocked Google from fetching the page.",
  NOT_FOUND: "Google got a 404 (not found) for the page.",
  ACCESS_DENIED: "Google got a 401 (unauthorised) for the page.",
  ACCESS_FORBIDDEN: "Google got a 403 (forbidden) for the page.",
  SERVER_ERROR: "Google got a server error (5xx) for the page.",
  REDIRECT_ERROR: "Google hit a redirect error (a loop, or too many redirects).",
  BLOCKED_4XX: "Google got a 4xx error for the page.",
  INTERNAL_CRAWL_ERROR: "Google had an internal error crawling the page.",
  INVALID_URL: "Google considers the URL invalid.",
};

const OK_FETCH = new Set(["SUCCESSFUL", "PAGE_FETCH_STATE_UNSPECIFIED"]);

const sameUrl = (a: string, b: string) => normalizeUrl(a) === normalizeUrl(b);

export function diagnoseInspection(facts: InspectionFacts, expected: IndexExpectation): IndexIssue[] {
  const issues: IndexIssue[] = [];
  const add = (severity: IndexIssue["severity"], code: string, message: string, suggestion?: string) => issues.push({ severity, code, message, suggestion });
  const deferring = !sameUrl(expected.canonicalUrl, expected.selfUrl);

  if (facts.state === "UNKNOWN") {
    add("warn", "inspection_failed", facts.error ? `The inspection didn't complete: ${facts.error}` : "Google returned no verdict for this URL.", "Try again later.");
    return issues;
  }

  // Blockers Google reports explicitly.
  if (facts.indexingState === "BLOCKED_BY_META_TAG") add("fail", "noindex_meta", "The page has a noindex robots meta tag.", "Remove noindex in WordPress (SEO plugin settings for this page) unless it's meant to stay out of search.");
  if (facts.indexingState === "BLOCKED_BY_HTTP_HEADER") add("fail", "noindex_header", "The server sends an X-Robots-Tag: noindex header for the page.", "Remove the noindex header in the server or CDN configuration.");
  if (facts.indexingState === "BLOCKED_BY_ROBOTS_TXT" || facts.robotsTxtState === "DISALLOWED") {
    add("fail", "robots_txt", "robots.txt blocks Googlebot from this URL.", "Allow the URL in robots.txt.");
  }
  if (facts.pageFetchState && !OK_FETCH.has(facts.pageFetchState) && facts.pageFetchState !== "BLOCKED_ROBOTS_TXT") {
    add("fail", "fetch_error", FETCH_PROBLEMS[facts.pageFetchState] ?? `Google couldn't fetch the page (${facts.pageFetchState}).`, "Open the URL in a browser and check it loads with a 200 status.");
  }

  // Not indexed, without a specific error above.
  if ((facts.state === "NOT_INDEXED" || facts.state === "BLOCKED") && !issues.some((i) => i.severity === "fail")) {
    if (deferring) {
      add("info", "canonical_elsewhere", `Not indexed, as intended: this page's canonical points to ${expected.canonicalUrl}.`);
    } else {
      const coverage = facts.coverageState ?? "Not indexed";
      add(facts.state === "BLOCKED" ? "fail" : "warn", "not_indexed", `Google: “${coverage}”.`, coverageSuggestion(coverage));
    }
  }

  // Canonical disagreements.
  if (facts.userCanonical && !sameUrl(facts.userCanonical, expected.canonicalUrl)) {
    add(
      "warn",
      "declared_canonical_mismatch",
      `The live page declares ${facts.userCanonical} as its canonical, not ${expected.canonicalUrl}.`,
      "Publish the page again so WordPress gets the current canonical, and check no other plugin overrides it.",
    );
  }
  if (facts.googleCanonical && !sameUrl(facts.googleCanonical, expected.canonicalUrl)) {
    add(
      "warn",
      "google_canonical_mismatch",
      `Google chose ${facts.googleCanonical} as the canonical instead of ${expected.canonicalUrl}.`,
      deferring
        ? "Check the target page is indexable and that the two pages really are duplicates."
        : "Google sees this page as a duplicate. Make its content distinct, or point its canonical at the page Google chose.",
    );
  }

  if (facts.sitemaps.length === 0 && !deferring) {
    add(isIndexedState(facts.state) ? "info" : "warn", "no_sitemap", "Google didn't find this URL in any submitted sitemap.", "Make sure the SEO plugin's sitemap includes the page and the sitemap is submitted in Search Console.");
  }
  if (facts.state === "INDEXED_WITH_ISSUES") add("warn", "indexed_with_issues", "Indexed, but Search Console reports issues (e.g. structured data or mobile).", "Open the inspection in Search Console for the details.");
  return issues;
}

const isIndexedState = (state: IndexState) => state === "INDEXED" || state === "INDEXED_WITH_ISSUES";

function coverageSuggestion(coverage: string): string {
  const c = coverage.toLowerCase();
  if (c.includes("unknown to google")) return "Google hasn't found the URL yet. Check it's in the sitemap, link to it from indexed pages, or request indexing in Search Console.";
  if (c.includes("discovered")) return "Google knows the URL but hasn't crawled it yet. Link to it from indexed pages and keep it in the sitemap; new sites can take weeks.";
  if (c.includes("crawled")) return "Google crawled the page but chose not to index it, often because it's thin or similar to other pages. Make the content more distinct and useful.";
  if (c.includes("duplicate")) return "Google sees the page as a duplicate. Make it distinct, or set its canonical to the original.";
  if (c.includes("redirect")) return "The URL redirects. Update the page's URL in Rankwell, or remove the redirect.";
  return "Open the inspection in Search Console for the details.";
}

/** True when a URL can be inspected in a Search Console property (domain or URL-prefix). */
export function urlInProperty(url: string, propertyUrl: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (propertyUrl.startsWith("sc-domain:")) {
    const domain = propertyUrl.slice("sc-domain:".length).toLowerCase();
    const host = parsed.hostname.toLowerCase();
    return host === domain || host.endsWith(`.${domain}`);
  }
  return url.startsWith(propertyUrl) || `${url}/` === propertyUrl;
}
