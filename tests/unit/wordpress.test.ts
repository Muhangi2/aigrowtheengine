import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeWordPress } from "../helpers/fake-wordpress";

const wp = vi.hoisted(() => ({ current: null as unknown as FakeWordPress }));
vi.mock("@/server/wordpress/transport", () => ({ wordpressTransport: { fetch: (url: string, init: RequestInit) => wp.current.fetch(url, init) } }));
// Fake DNS: anything with "internal" in the name resolves to a private address.
vi.mock("node:dns/promises", () => ({
  lookup: async (host: string) => (host.includes("internal") ? [{ address: "10.0.0.5" }] : [{ address: "93.184.216.34" }]),
}));

const { encryptSecret, decryptSecret, credentialContext } = await import("@/server/security/secrets");
const { assertPublicUrl, isPrivateAddress } = await import("@/server/wordpress/url-safety");
const { documentToWordPressHtml, hasPostMarker, postMarker } = await import("@/server/wordpress/html");
const { WordPressClient } = await import("@/server/wordpress/client");
const { wordpressConnectSchema } = await import("@/lib/validation/wordpress");

beforeEach(() => {
  wp.current = new FakeWordPress();
});
afterEach(() => {
  delete process.env.WORDPRESS_ALLOW_PRIVATE_HOSTS;
  delete process.env.CREDENTIALS_ENCRYPTION_KEY_PREVIOUS;
});

describe("credential encryption", () => {
  const ctx = credentialContext("org-1", "site-1", "WORDPRESS");
  const secret = { username: "aige-editor", applicationPassword: "abcdEFGH1234ijklMNOP5678" };

  it("round-trips and never contains the plaintext", () => {
    const { ciphertext, keyVersion } = encryptSecret(secret, ctx);
    expect(ciphertext).not.toContain("abcdEFGH");
    expect(ciphertext.startsWith("v1.")).toBe(true);
    expect(decryptSecret(ciphertext, keyVersion, ctx)).toEqual(secret);
  });

  it("uses a fresh IV each time", () => {
    expect(encryptSecret(secret, ctx).ciphertext).not.toBe(encryptSecret(secret, ctx).ciphertext);
  });

  it("refuses a ciphertext moved to another organization or website", () => {
    const { ciphertext, keyVersion } = encryptSecret(secret, ctx);
    expect(() => decryptSecret(ciphertext, keyVersion, credentialContext("org-2", "site-1", "WORDPRESS"))).toThrow(/couldn't be decrypted/);
  });

  it("detects tampering", () => {
    const { ciphertext, keyVersion } = encryptSecret(secret, ctx);
    const parts = ciphertext.split(".");
    parts[3] = parts[3].slice(0, -2) + (parts[3].endsWith("A") ? "BB" : "AA");
    expect(() => decryptSecret(parts.join("."), keyVersion, ctx)).toThrow(/couldn't be decrypted/);
  });

  it("decrypts with the previous key after rotation", () => {
    const old = encryptSecret(secret, ctx);
    const originalKey = process.env.CREDENTIALS_ENCRYPTION_KEY!;
    process.env.CREDENTIALS_ENCRYPTION_KEY_PREVIOUS = originalKey;
    process.env.CREDENTIALS_ENCRYPTION_KEY = Buffer.from("fedcba9876543210fedcba9876543210").toString("base64");
    process.env.CREDENTIALS_ENCRYPTION_KEY_VERSION = "2";
    try {
      expect(decryptSecret(old.ciphertext, 1, ctx)).toEqual(secret);
      expect(encryptSecret(secret, ctx).keyVersion).toBe(2);
    } finally {
      process.env.CREDENTIALS_ENCRYPTION_KEY = originalKey;
      process.env.CREDENTIALS_ENCRYPTION_KEY_VERSION = "1";
    }
  });

  it("explains when no key is configured", () => {
    const key = process.env.CREDENTIALS_ENCRYPTION_KEY;
    delete process.env.CREDENTIALS_ENCRYPTION_KEY;
    try {
      expect(() => encryptSecret(secret, ctx)).toThrow(/CREDENTIALS_ENCRYPTION_KEY/);
    } finally {
      process.env.CREDENTIALS_ENCRYPTION_KEY = key;
    }
  });
});

describe("URL safety", () => {
  it.each(["127.0.0.1", "10.1.2.3", "172.16.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "fd00::1", "fe80::1", "::ffff:127.0.0.1"])(
    "treats %s as private",
    (ip) => expect(isPrivateAddress(ip)).toBe(true),
  );

  it.each(["93.184.216.34", "8.8.8.8", "2606:4700::1111"])("treats %s as public", (ip) => expect(isPrivateAddress(ip)).toBe(false));

  it("rejects http, localhost, private IPs and hosts that resolve privately", async () => {
    await expect(assertPublicUrl("http://example.com")).rejects.toThrow(/https/);
    await expect(assertPublicUrl("https://localhost/wp-json")).rejects.toThrow(/reachable/);
    await expect(assertPublicUrl("https://169.254.169.254/latest/meta-data")).rejects.toThrow(/reachable/);
    await expect(assertPublicUrl("https://wp.internal.example.com")).rejects.toThrow(/reachable/);
    await expect(assertPublicUrl("https://user:pass@example.com")).rejects.toThrow(/credentials/);
    await expect(assertPublicUrl("https://example.com/wp-json")).resolves.toBeInstanceOf(URL);
  });

  it("allows local WordPress only when explicitly enabled", async () => {
    process.env.WORDPRESS_ALLOW_PRIVATE_HOSTS = "true";
    await expect(assertPublicUrl("http://localhost:8080")).resolves.toBeInstanceOf(URL);
  });
});

describe("connection form", () => {
  it("accepts an Application Password with spaces and normalises the site URL", () => {
    expect(
      wordpressConnectSchema.parse({ siteUrl: "example.com/", username: "aige-editor", applicationPassword: "abcd EFGH 1234 ijkl MNOP 5678" }),
    ).toEqual({ siteUrl: "https://example.com", username: "aige-editor", applicationPassword: "abcdEFGH1234ijklMNOP5678", postType: "pages" });
  });

  it("rejects an ordinary account password", () => {
    const result = wordpressConnectSchema.safeParse({ siteUrl: "example.com", username: "admin", applicationPassword: "hunter2!" });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0].message).toMatch(/Application Password/);
  });
});

describe("HTML conversion", () => {
  const doc = {
    sections: [
      { heading: "Fast & local", level: "h2" as const, body: "We **fix** leaks.\n\n- Burst pipes\n- Drains\n\n<script>alert(1)</script>" },
      { heading: "Details", level: "h3" as const, body: "See [drain cleaning](https://acme.com/drains)." },
    ],
    faqs: [{ question: "Weekends?", answer: "Yes." }],
  };

  it("renders Markdown, escapes raw HTML and leaves the H1 to the theme", () => {
    const html = documentToWordPressHtml(doc, { pageId: "p1" });
    expect(html).toContain("<h2>Fast &amp; local</h2>");
    expect(html).toContain("<strong>fix</strong>");
    expect(html).toContain("<li>Burst pipes</li>");
    expect(html).toContain('<a href="https://acme.com/drains">drain cleaning</a>');
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(html).not.toContain("<script>alert");
    expect(html).not.toContain("<h1>");
    expect(html).toContain("<h2>Frequently asked questions</h2>\n\n<h3>Weekends?</h3>");
  });

  it("embeds JSON-LD safely and marks the post as ours", () => {
    const html = documentToWordPressHtml(doc, { pageId: "p1", structuredData: [{ "@type": "FAQPage", text: "</script><b>x" }] });
    expect(html).toContain('<script type="application/ld+json">');
    expect(html).toContain("<\\/script>");
    expect(hasPostMarker(html, "p1")).toBe(true);
    expect(hasPostMarker(html, "p2")).toBe(false);
    expect(html.endsWith(postMarker("p1"))).toBe(true);
  });
});

describe("WordPressClient", () => {
  const creds = { username: "aige-editor", applicationPassword: "abcdEFGH1234ijklMNOP5678" };

  it("discovers the REST API with pretty permalinks and with ?rest_route=", async () => {
    expect((await WordPressClient.discover("https://wp.example.com")).apiRoot).toBe("https://wp.example.com/wp-json");
    wp.current.permalinks = "plain";
    expect((await WordPressClient.discover("https://wp.example.com")).apiRoot).toBe("https://wp.example.com/?rest_route=");
  });

  it("creates, finds and updates posts in both permalink styles", async () => {
    for (const style of ["pretty", "plain"] as const) {
      wp.current = new FakeWordPress();
      wp.current.permalinks = style;
      const { apiRoot } = await WordPressClient.discover(wp.current.base);
      const client = new WordPressClient(apiRoot, creds);
      const created = await client.create("pages", { title: "T", slug: "t", content: "<p>x</p>", status: "draft" });
      expect((await client.findBySlug("pages", "t"))[0].id).toBe(created.id);
      expect((await client.update("pages", created.id, { title: "T2", slug: "t", content: "<p>y</p>", status: "publish" })).status).toBe("publish");
    }
  });

  it.each([
    [{ kind: "status" as const, status: 401 }, "authentication", false],
    [{ kind: "status" as const, status: 403 }, "forbidden", false],
    [{ kind: "status" as const, status: 400, body: { code: "rest_invalid_param", message: "Invalid parameter(s): slug" } }, "bad_request", false],
    [{ kind: "status" as const, status: 429 }, "rate_limited", true],
    [{ kind: "status" as const, status: 502 }, "unavailable", true],
    [{ kind: "network" as const }, "unavailable", true],
    [{ kind: "timeout" as const }, "timeout", true],
    [{ kind: "html" as const }, "unavailable", true],
  ])("maps %j to %s", async (failure, kind, retryable) => {
    const client = new WordPressClient("https://wp.example.com/wp-json", creds);
    wp.current.fail(failure);
    await expect(client.me()).rejects.toMatchObject({ name: "WordPressError", kind, retryable });
  });

  it("reports a bad Application Password as an authentication error", async () => {
    const client = new WordPressClient("https://wp.example.com/wp-json", { ...creds, applicationPassword: "zzzz".repeat(6) });
    await expect(client.me()).rejects.toMatchObject({ kind: "authentication", code: "incorrect_password" });
  });

  it("re-checks redirects and refuses one that leads to a private address", async () => {
    wp.current.fail({ kind: "status", status: 302 }, (m, r) => r === "/wp/v2/users/me");
    const original = wp.current.fetch;
    wp.current.fetch = async (url, init) => {
      if (url.includes("/users/me") && !url.includes("internal")) {
        return new Response(null, { status: 302, headers: { location: "https://metadata.internal/steal" } });
      }
      return original(url, init);
    };
    const client = new WordPressClient("https://wp.example.com/wp-json", creds);
    await expect(client.me()).rejects.toThrow(/reachable/);
  });

  it("never follows a redirect for a write", async () => {
    wp.current.fetch = async () => new Response(null, { status: 301, headers: { location: "https://www.wp.example.com/wp-json/wp/v2/pages" } });
    const client = new WordPressClient("https://wp.example.com/wp-json", creds);
    await expect(client.create("pages", { title: "T", slug: "t", content: "x", status: "draft" })).rejects.toMatchObject({ kind: "invalid_response" });
  });
});
