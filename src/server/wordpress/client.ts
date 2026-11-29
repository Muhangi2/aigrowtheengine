import "server-only";
import { WordPressError } from "./errors";
import { wordpressTransport } from "./transport";
import { assertPublicUrl } from "./url-safety";

/**
 * Minimal WordPress REST API client (wp/v2), authenticated with an
 * Application Password over HTTPS. Only what publishing needs.
 */

export type WordPressPostType = "pages" | "posts";

export type WordPressPost = {
  id: number;
  link: string;
  slug: string;
  status: string;
  title: { raw?: string; rendered: string };
  content?: { raw?: string; rendered?: string };
  meta?: Record<string, unknown>;
};

export type WordPressUser = {
  id: number;
  name: string;
  slug: string;
  roles?: string[];
  capabilities?: Record<string, boolean>;
};

export type WordPressSiteInfo = { name: string; url: string; namespaces: string[] };

export type PostInput = {
  title: string;
  slug: string;
  content: string;
  status: "draft" | "publish";
  excerpt?: string;
  meta?: Record<string, string>;
};

const TIMEOUT_MS = 20_000;
const MAX_REDIRECTS = 3;

export class WordPressClient {
  private readonly auth: string;

  /**
   * @param apiRoot e.g. "https://example.com/wp-json" or, without pretty
   *                permalinks, "https://example.com/?rest_route="
   */
  constructor(
    private readonly apiRoot: string,
    credentials: { username: string; applicationPassword: string },
  ) {
    this.auth = "Basic " + Buffer.from(`${credentials.username}:${credentials.applicationPassword}`).toString("base64");
  }

  /** Finds the REST API root for a site URL. Doesn't need credentials. */
  static async discover(siteUrl: string): Promise<{ apiRoot: string; info: WordPressSiteInfo }> {
    const base = siteUrl.replace(/\/+$/, "");
    const candidates = [`${base}/wp-json`, `${base}/?rest_route=`];
    let lastError: unknown;
    for (const apiRoot of candidates) {
      try {
        const info = await request<WordPressSiteInfo>(join(apiRoot, "/"), { method: "GET" });
        if (info && Array.isArray(info.namespaces)) {
          if (!info.namespaces.includes("wp/v2")) {
            throw new WordPressError("invalid_response", "The WordPress REST API (wp/v2) is disabled on this site.");
          }
          return { apiRoot, info };
        }
        lastError = new WordPressError("invalid_response", "That doesn't look like a WordPress site.");
      } catch (error) {
        if (error instanceof WordPressError && (error.kind === "timeout" || error.kind === "unavailable")) throw error;
        lastError = error;
      }
    }
    throw lastError instanceof WordPressError
      ? lastError
      : new WordPressError("invalid_response", "Couldn't find the WordPress REST API at that address.", { cause: lastError });
  }

  me() {
    return this.call<WordPressUser>("GET", "/wp/v2/users/me", { context: "edit" });
  }

  /** Posts with this slug in any status (needs edit context to see drafts). */
  findBySlug(type: WordPressPostType, slug: string) {
    return this.call<WordPressPost[]>("GET", `/wp/v2/${type}`, { slug, status: "any", context: "edit", per_page: "10" });
  }

  get(type: WordPressPostType, id: number) {
    return this.call<WordPressPost>("GET", `/wp/v2/${type}/${id}`, { context: "edit" });
  }

  create(type: WordPressPostType, input: PostInput) {
    return this.call<WordPressPost>("POST", `/wp/v2/${type}`, undefined, input);
  }

  update(type: WordPressPostType, id: number, input: PostInput) {
    return this.call<WordPressPost>("POST", `/wp/v2/${type}/${id}`, undefined, input);
  }

  /** Meta keys exposed on this post type (e.g. by an SEO plugin), from one sample post. */
  async metaKeys(type: WordPressPostType): Promise<string[]> {
    const sample = await this.call<WordPressPost[]>("GET", `/wp/v2/${type}`, { per_page: "1", context: "edit", status: "any" });
    return Object.keys(sample[0]?.meta ?? {});
  }

  private call<T>(method: "GET" | "POST", path: string, query?: Record<string, string>, body?: unknown) {
    return request<T>(join(this.apiRoot, path, query), {
      method,
      headers: {
        Authorization: this.auth,
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  }
}

/** Joins an API root, a route and a query, for both permalink styles. */
function join(apiRoot: string, path: string, query?: Record<string, string>): string {
  const qs = query ? new URLSearchParams(query).toString() : "";
  if (apiRoot.includes("?rest_route=")) return `${apiRoot}${path}${qs ? `&${qs}` : ""}`;
  return `${apiRoot.replace(/\/+$/, "")}${path}${qs ? `?${qs}` : ""}`;
}

async function request<T>(url: string, init: RequestInit): Promise<T> {
  let current = url;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    // Re-check every hop: a redirect must not lead to an internal address.
    await assertPublicUrl(current);
    let response: Response;
    try {
      response = await wordpressTransport.fetch(current, { ...init, redirect: "manual", signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch (error) {
      if (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")) {
        throw new WordPressError("timeout", "WordPress didn't respond in time.", { cause: error });
      }
      throw new WordPressError("unavailable", "Couldn't connect to the WordPress site.", { cause: error });
    }

    if (response.status >= 300 && response.status < 400 && response.headers.get("location")) {
      const next = new URL(response.headers.get("location")!, current).toString();
      // Only GETs are safe to repeat on another URL.
      if (init.method !== "GET") throw new WordPressError("invalid_response", `WordPress redirected the request to ${next}. Use the site's final address.`);
      current = next;
      continue;
    }
    return parse<T>(response);
  }
  throw new WordPressError("invalid_response", "Too many redirects from the WordPress site.");
}

async function parse<T>(response: Response): Promise<T> {
  const text = await response.text();
  let body: unknown = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    // e.g. an HTML error page from a proxy or security plugin
  }

  if (response.ok) {
    if (body === null) throw new WordPressError("invalid_response", "WordPress returned an unexpected response.", { status: response.status });
    return body as T;
  }

  const wp = (body ?? {}) as { code?: string; message?: string };
  const detail = wp.message ? stripTags(wp.message) : `HTTP ${response.status}`;
  const options = { status: response.status, code: wp.code };
  switch (true) {
    case response.status === 401:
      throw new WordPressError("authentication", `WordPress rejected the username or application password (${detail}).`, options);
    case response.status === 403:
      throw new WordPressError("forbidden", `The WordPress user isn't allowed to do this (${detail}).`, options);
    case response.status === 404:
      throw new WordPressError("not_found", `Not found on WordPress (${detail}).`, options);
    case response.status === 429:
      throw new WordPressError("rate_limited", "WordPress is rate limiting requests.", options);
    case response.status >= 500:
      throw new WordPressError("unavailable", `The WordPress site had an error (${detail}).`, options);
    default:
      throw new WordPressError("bad_request", `WordPress rejected the request: ${detail}`, options);
  }
}

const stripTags = (s: string) => s.replace(/<[^>]*>/g, "").trim();
