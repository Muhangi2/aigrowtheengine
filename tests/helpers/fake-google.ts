/**
 * A fake Google for tests: OAuth token endpoint, revocation, Search Console
 * sites list and Search Analytics (computed from a seeded dataset with
 * grouping, weighted position and pagination). Failures can be injected.
 */

export type DataPoint = { date: string; page: string; query: string; clicks: number; impressions: number; position: number };

type Failure = { status: number; body?: unknown };

export class FakeGoogle {
  email = "seo@agency.example";
  scopes = ["openid", "email", "https://www.googleapis.com/auth/webmasters.readonly"];
  giveRefreshToken = true;
  refreshRevoked = false;
  sites: { siteUrl: string; permissionLevel: string }[] = [
    { siteUrl: "sc-domain:acme-site.com", permissionLevel: "siteOwner" },
    { siteUrl: "https://other-client.com/", permissionLevel: "siteFullUser" },
    { siteUrl: "https://unverified.com/", permissionLevel: "siteUnverifiedUser" },
  ];
  data: DataPoint[] = [];
  /** URL Inspection results by URL. Unlisted URLs come back as "URL is unknown to Google". */
  inspections = new Map<string, Record<string, unknown>>();
  requests: { url: string; body?: unknown }[] = [];
  revoked: string[] = [];
  private failures: { match: (url: string) => boolean; failure: Failure }[] = [];
  private issued = new Set<string>();
  private n = 0;

  fail(failure: Failure, match: (url: string) => boolean = () => true, times = 1) {
    for (let i = 0; i < times; i++) this.failures.push({ match, failure });
  }

  analyticsRequests() {
    return this.requests.filter((r) => r.url.includes("searchAnalytics"));
  }

  fetch = async (url: string, init: RequestInit = {}): Promise<Response> => {
    const body = init.body ? (String(init.body).startsWith("{") ? JSON.parse(String(init.body)) : Object.fromEntries(new URLSearchParams(String(init.body)))) : undefined;
    this.requests.push({ url, body });
    const i = this.failures.findIndex((f) => f.match(url));
    if (i !== -1) {
      const [{ failure }] = this.failures.splice(i, 1);
      return json(failure.body ?? { error: { message: "Injected failure" } }, failure.status);
    }

    if (url === "https://oauth2.googleapis.com/token") {
      if (body.grant_type === "authorization_code") {
        if (body.code !== "good-code") return json({ error: "invalid_grant", error_description: "Bad code" }, 400);
        const access = this.issue();
        const idToken = `x.${Buffer.from(JSON.stringify({ email: this.email })).toString("base64url")}.y`;
        return json({ access_token: access, expires_in: 3599, token_type: "Bearer", scope: this.scopes.join(" "), id_token: idToken, ...(this.giveRefreshToken ? { refresh_token: "refresh-123" } : {}) });
      }
      if (body.grant_type === "refresh_token") {
        if (this.refreshRevoked || body.refresh_token !== "refresh-123") return json({ error: "invalid_grant", error_description: "Token has been expired or revoked." }, 400);
        return json({ access_token: this.issue(), expires_in: 3599, token_type: "Bearer", scope: this.scopes.join(" ") });
      }
    }
    if (url === "https://oauth2.googleapis.com/revoke") {
      this.revoked.push(body.token);
      return json({});
    }

    const auth = new Headers(init.headers).get("authorization")?.replace("Bearer ", "");
    if (!auth || !this.issued.has(auth)) return json({ error: { message: "Invalid Credentials" } }, 401);

    if (url === "https://www.googleapis.com/webmasters/v3/sites") return json({ siteEntry: this.sites });

    const m = url.match(/^https:\/\/www\.googleapis\.com\/webmasters\/v3\/sites\/(.+)\/searchAnalytics\/query$/);
    if (m) {
      const site = decodeURIComponent(m[1]);
      if (!this.sites.some((s) => s.siteUrl === site && s.permissionLevel !== "siteUnverifiedUser")) {
        return json({ error: { message: "User does not have sufficient permission for site" } }, 403);
      }
      return json({ rows: this.query(body) });
    }
    if (url === "https://searchconsole.googleapis.com/v1/urlInspection/index:inspect") {
      const site = this.sites.find((s) => s.siteUrl === body.siteUrl && s.permissionLevel !== "siteUnverifiedUser");
      if (!site) return json({ error: { message: "You do not own this site, or the inspected URL is not part of this property." } }, 403);
      const domain = site.siteUrl.startsWith("sc-domain:") ? site.siteUrl.slice(10) : new URL(site.siteUrl).hostname;
      if (!new URL(body.inspectionUrl).hostname.endsWith(domain)) return json({ error: { message: "URL is not part of the property", status: "INVALID_ARGUMENT" } }, 400);
      const result = this.inspections.get(body.inspectionUrl) ?? { verdict: "NEUTRAL", coverageState: "URL is unknown to Google", robotsTxtState: "ALLOWED", indexingState: "INDEXING_ALLOWED", pageFetchState: "PAGE_FETCH_STATE_UNSPECIFIED" };
      return json({ inspectionResult: { inspectionResultLink: `https://search.google.com/search-console/inspect?resource_id=${encodeURIComponent(site.siteUrl)}&id=${encodeURIComponent(body.inspectionUrl)}`, indexStatusResult: result } });
    }
    return json({ error: { message: "Not found" } }, 404);
  };

  inspectionRequests() {
    return this.requests.filter((r) => r.url.includes("urlInspection"));
  }

  /** Marks a URL as indexed, with sensible defaults Google would return. */
  indexed(url: string, overrides: Record<string, unknown> = {}) {
    this.inspections.set(url, {
      verdict: "PASS",
      coverageState: "Submitted and indexed",
      robotsTxtState: "ALLOWED",
      indexingState: "INDEXING_ALLOWED",
      pageFetchState: "SUCCESSFUL",
      lastCrawlTime: "2026-11-20T10:00:00Z",
      googleCanonical: url,
      userCanonical: url,
      sitemap: [`${new URL(url).origin}/sitemap_index.xml`],
      crawledAs: "MOBILE",
      ...overrides,
    });
  }

  private issue() {
    const token = `access-${++this.n}`;
    this.issued.add(token);
    return token;
  }

  private query(q: { startDate: string; endDate: string; dimensions: string[]; rowLimit: number; startRow: number }) {
    const groups = new Map<string, { keys: string[]; clicks: number; impressions: number; weighted: number }>();
    for (const d of this.data) {
      if (d.date < q.startDate || d.date > q.endDate) continue;
      const keys = q.dimensions.map((dim) => (dim === "date" ? d.date : dim === "page" ? d.page : d.query));
      const key = keys.join("\u0000");
      const g = groups.get(key) ?? { keys, clicks: 0, impressions: 0, weighted: 0 };
      g.clicks += d.clicks;
      g.impressions += d.impressions;
      g.weighted += d.position * d.impressions;
      groups.set(key, g);
    }
    return [...groups.values()]
      .sort((a, b) => b.clicks - a.clicks || a.keys.join().localeCompare(b.keys.join()))
      .slice(q.startRow, q.startRow + q.rowLimit)
      .map((g) => ({ keys: g.keys, clicks: g.clicks, impressions: g.impressions, ctr: g.impressions ? g.clicks / g.impressions : 0, position: g.impressions ? g.weighted / g.impressions : 0 }));
  }
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
