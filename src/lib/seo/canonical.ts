import { hostOf, normalizeUrl } from "@/lib/quality/text";

/**
 * Canonical URLs. Every page is its own canonical unless a person points it
 * at another URL on the same site, typically when two pages are near-
 * duplicates and one should consolidate the other's ranking signals.
 * Pure functions, shared by the server and the browser.
 */

export const MAX_CANONICAL_URL_LENGTH = 2000;

type Site = { baseUrl: string; domain: string };

/** A page's own URL from the site's base URL and its slug. */
export function canonicalUrlFor(baseUrl: string, slug: string): string {
  return `${baseUrl.replace(/\/+$/, "")}/${slug.trim()}`;
}

/** True for the website's own host (with or without www.) and its subdomains. */
export function isOnSite(url: string, domain: string): boolean {
  const host = hostOf(url);
  return Boolean(host && (host === domain || host.endsWith(`.${domain}`)));
}

/**
 * The URL a page lives at: its live URL when that's on the site (permalinks
 * can differ from the slug), otherwise base URL + slug. A live URL on
 * another host (a staging WordPress) isn't the public URL, so it's ignored.
 */
export function pageUrlFor(page: { publishedUrl: string | null; slug: string | null }, site: Site): string {
  if (page.publishedUrl && isOnSite(page.publishedUrl, site.domain)) return page.publishedUrl;
  return canonicalUrlFor(site.baseUrl, page.slug ?? "");
}

/** The canonical URL search engines should index for a page. */
export function resolveCanonical(selfUrl: string, override: string | null | undefined): { url: string; isSelf: boolean } {
  if (!override || sameUrl(override, selfUrl)) return { url: selfUrl, isSelf: true };
  return { url: override, isSelf: false };
}

export function sameUrl(a: string, b: string): boolean {
  return normalizeUrl(a) === normalizeUrl(b);
}

export type CanonicalValidation = { ok: true; url: string | null } | { ok: false; error: string };

/**
 * Checks a canonical override someone entered. Returns the cleaned URL, or
 * null when it's empty or the page's own URL (both mean "self-canonical").
 */
export function validateCanonicalOverride(input: string | null | undefined, site: Site, selfUrl: string): CanonicalValidation {
  const raw = (input ?? "").trim();
  if (!raw) return { ok: true, url: null };
  if (raw.length > MAX_CANONICAL_URL_LENGTH) return { ok: false, error: "That URL is too long." };
  const absolute = raw.startsWith("/") ? `${site.baseUrl.replace(/\/+$/, "")}${raw}` : raw;
  let url: URL;
  try {
    url = new URL(absolute);
  } catch {
    return { ok: false, error: "Enter a full URL, like https://example.com/page, or a path starting with /." };
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return { ok: false, error: "The canonical URL must start with https://." };
  if (url.username || url.password) return { ok: false, error: "The canonical URL can't contain a username or password." };
  if (!isOnSite(url.toString(), site.domain)) return { ok: false, error: `The canonical URL must be on ${site.domain}. Cross-domain canonicals aren't supported.` };
  if (url.search) return { ok: false, error: "Canonical URLs shouldn't have a query string (?…)." };
  url.hash = "";
  const cleaned = url.toString();
  return sameUrl(cleaned, selfUrl) ? { ok: true, url: null } : { ok: true, url: cleaned };
}
