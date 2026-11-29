/**
 * An in-memory WordPress REST API (wp/v2) for tests. Mimics the behaviour
 * publishing relies on: Application Password auth, capabilities, slug
 * lookups with status=any, unique slugs (-2 suffix), edit context with raw
 * content, and both permalink styles. Failures can be injected.
 */

type Post = { id: number; type: "pages" | "posts"; slug: string; status: string; title: string; content: string; excerpt: string; meta: Record<string, string> };

type Failure =
  | { kind: "status"; status: number; body?: unknown }
  | { kind: "network" }
  | { kind: "timeout" }
  | { kind: "html" };

export type FakeUser = { username: string; password: string; id: number; name: string; roles: string[]; capabilities: Record<string, boolean> };

export const EDITOR_CAPS = {
  edit_pages: true,
  publish_pages: true,
  edit_published_pages: true,
  edit_posts: true,
  publish_posts: true,
  edit_published_posts: true,
  unfiltered_html: true,
};

export class FakeWordPress {
  base = "https://wp.example.com";
  permalinks: "pretty" | "plain" = "pretty";
  users: FakeUser[] = [
    { username: "aige-editor", password: "abcdEFGH1234ijklMNOP5678", id: 7, name: "AI Growth Engine", roles: ["editor"], capabilities: { ...EDITOR_CAPS } },
  ];
  /** Meta keys registered for REST (e.g. by an SEO plugin). */
  registeredMeta: string[] = [];
  posts = new Map<number, Post>();
  requests: { method: string; route: string; body?: unknown }[] = [];
  private nextId = 100;
  private failures: { match: (method: string, route: string) => boolean; failure: Failure }[] = [];
  private loseCreateResponses = 0;

  get user() {
    return this.users[0];
  }

  /** The next matching request fails. */
  fail(failure: Failure, match: (method: string, route: string) => boolean = () => true, times = 1) {
    for (let i = 0; i < times; i++) this.failures.push({ match, failure });
  }

  /** The next create succeeds on WordPress, but the response never arrives. */
  loseNextCreateResponse() {
    this.loseCreateResponses++;
  }

  addForeignPost(type: Post["type"], slug: string, status = "publish") {
    const id = this.nextId++;
    this.posts.set(id, { id, type, slug, status, title: "Someone else's page", content: "<p>Hand-written page</p>", excerpt: "", meta: {} });
    return id;
  }

  countPosts(type: Post["type"] = "pages") {
    return [...this.posts.values()].filter((p) => p.type === type).length;
  }

  fetch = async (rawUrl: string, init: RequestInit = {}): Promise<Response> => {
    const url = new URL(rawUrl);
    const method = (init.method ?? "GET").toUpperCase();
    const route = this.permalinks === "pretty" ? url.pathname.replace(/^\/wp-json/, "") || "/" : url.searchParams.get("rest_route") ?? "";
    const body = init.body ? JSON.parse(String(init.body)) : undefined;
    this.requests.push({ method, route, body });

    if (this.permalinks === "pretty" && !url.pathname.startsWith("/wp-json")) return html404();
    if (this.permalinks === "plain" && url.pathname.startsWith("/wp-json")) return html404();

    const index = this.failures.findIndex((f) => f.match(method, route));
    if (index !== -1) {
      const [{ failure }] = this.failures.splice(index, 1);
      if (failure.kind === "network") throw new TypeError("fetch failed");
      if (failure.kind === "timeout") throw Object.assign(new Error("The operation was aborted due to timeout"), { name: "TimeoutError" });
      if (failure.kind === "html") return new Response("<html>Blocked by firewall</html>", { status: 503, headers: { "content-type": "text/html" } });
      return json(failure.body ?? { code: "error", message: "Injected failure" }, failure.status);
    }

    if (route === "/" && method === "GET") return json({ name: "Client Site", url: this.base, namespaces: ["oembed/1.0", "wp/v2"] });

    const user = this.authenticate(init.headers);
    if (user === "invalid") return json({ code: "incorrect_password", message: "The provided password is an invalid application password." }, 401);

    if (route === "/wp/v2/users/me") {
      if (!user) return json({ code: "rest_not_logged_in", message: "You are not currently logged in." }, 401);
      return json({ id: user.id, name: user.name, slug: user.username, roles: user.roles, capabilities: user.capabilities });
    }

    const match = route.match(/^\/wp\/v2\/(pages|posts)(?:\/(\d+))?$/);
    if (!match) return json({ code: "rest_no_route", message: "No route was found matching the URL and request method." }, 404);
    const type = match[1] as Post["type"];
    const id = match[2] ? Number(match[2]) : null;
    const singular = type === "pages" ? "page" : "post";

    if (!user) return json({ code: "rest_forbidden", message: "Sorry, you are not allowed to do that." }, 401);

    if (method === "GET" && id === null) {
      const slug = url.searchParams.get("slug");
      const perPage = Number(url.searchParams.get("per_page") ?? "10");
      const list = [...this.posts.values()].filter((p) => p.type === type && (!slug || p.slug === slug)).slice(0, perPage);
      return json(list.map((p) => this.view(p)));
    }
    if (method === "GET" && id !== null) {
      const post = this.posts.get(id);
      return post && post.type === type ? json(this.view(post)) : json({ code: "rest_post_invalid_id", message: "Invalid post ID." }, 404);
    }
    if (method === "POST") {
      if (!user.capabilities[`edit_${type}`]) return json({ code: "rest_cannot_create", message: `Sorry, you are not allowed to create ${type}.` }, 403);
      if (body?.status === "publish" && !user.capabilities[`publish_${type}`]) {
        return json({ code: "rest_cannot_publish", message: `Sorry, you are not allowed to publish ${type}.` }, 403);
      }
      const meta = Object.fromEntries(Object.entries(body?.meta ?? {}).filter(([k]) => this.registeredMeta.includes(k))) as Record<string, string>;
      if (id === null) {
        const post: Post = {
          id: this.nextId++,
          type,
          slug: this.uniqueSlug(type, body.slug),
          status: body.status ?? "draft",
          title: body.title,
          content: body.content,
          excerpt: body.excerpt ?? "",
          meta,
        };
        this.posts.set(post.id, post);
        if (this.loseCreateResponses > 0) {
          this.loseCreateResponses--;
          throw new TypeError("fetch failed"); // created, but the client never hears back
        }
        return json(this.view(post), 201);
      }
      const post = this.posts.get(id);
      if (!post || post.type !== type) return json({ code: "rest_post_invalid_id", message: `Invalid ${singular} ID.` }, 404);
      Object.assign(post, {
        title: body.title ?? post.title,
        content: body.content ?? post.content,
        status: body.status ?? post.status,
        excerpt: body.excerpt ?? post.excerpt,
        slug: body.slug && body.slug !== post.slug ? this.uniqueSlug(type, body.slug, post.id) : post.slug,
        meta: { ...post.meta, ...meta },
      });
      return json(this.view(post));
    }
    return json({ code: "rest_no_route", message: "No route" }, 404);
  };

  private authenticate(headers: HeadersInit | undefined): FakeUser | null | "invalid" {
    const auth = new Headers(headers).get("authorization");
    if (!auth) return null;
    const [user, password] = Buffer.from(auth.replace(/^Basic /, ""), "base64").toString().split(":");
    const found = this.users.find((u) => u.username === user && u.password === password.replace(/\s/g, ""));
    return found ?? "invalid";
  }

  private uniqueSlug(type: Post["type"], slug: string, selfId?: number) {
    let candidate = slug;
    for (let n = 2; [...this.posts.values()].some((p) => p.type === type && p.slug === candidate && p.id !== selfId); n++) candidate = `${slug}-${n}`;
    return candidate;
  }

  private view(p: Post) {
    return {
      id: p.id,
      slug: p.slug,
      status: p.status,
      link: p.status === "publish" ? `${this.base}/${p.slug}/` : `${this.base}/?page_id=${p.id}`,
      title: { raw: p.title, rendered: p.title },
      content: { raw: p.content, rendered: p.content },
      excerpt: { raw: p.excerpt },
      meta: Object.fromEntries(this.registeredMeta.map((k) => [k, p.meta[k] ?? ""])),
    };
  }
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const html404 = () => new Response("<html>Not found</html>", { status: 404, headers: { "content-type": "text/html" } });
