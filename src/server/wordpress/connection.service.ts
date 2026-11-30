import "server-only";
import { enforceRateLimit } from "@/server/security/rate-limit";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { AppError, ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import { wordpressConnectSchema } from "@/lib/validation/wordpress";
import { recordAuditEvent } from "@/server/audit/audit.service";
import { authorize } from "@/server/auth/authorize";
import type { AuthContext } from "@/server/auth/types";
import { credentialContext, decryptSecret, encryptSecret } from "@/server/security/secrets";
import { getWebsite } from "@/server/websites/website.service";
import { WordPressClient, type WordPressPostType } from "./client";
import { WordPressError, isWordPressError } from "./errors";

/**
 * Connecting a website to WordPress. Credentials (username + Application
 * Password) are verified, then encrypted and stored. Nothing secret ever
 * leaves the server: the UI gets a redacted summary.
 */

type Secret = { username: string; applicationPassword: string };

/** Non-secret connection settings, stored in IntegrationCredential.config. */
export type WordPressConfig = {
  siteUrl: string;
  apiRoot: string;
  siteName: string;
  postType: WordPressPostType;
  user: { id: number; name: string; roles: string[] };
  /** The user can post <script> (JSON-LD) without WordPress stripping it. */
  canPostStructuredData: boolean;
  /** Meta keys an SEO plugin exposes for the SEO title and description. */
  seoMeta: { title?: string; description?: string; canonical?: string; plugin?: string };
  warnings: string[];
  verifiedAt: string;
};

export type VerificationResult = { ok: true; config: Omit<WordPressConfig, "verifiedAt"> } | { ok: false; error: string };

const REQUIRED_CAPABILITIES: Record<WordPressPostType, string[]> = {
  pages: ["edit_pages", "publish_pages", "edit_published_pages"],
  posts: ["edit_posts", "publish_posts", "edit_published_posts"],
};

const SEO_PLUGINS = [
  { plugin: "Yoast SEO", title: "_yoast_wpseo_title", description: "_yoast_wpseo_metadesc", canonical: "_yoast_wpseo_canonical" },
  { plugin: "Rank Math", title: "rank_math_title", description: "rank_math_description", canonical: "rank_math_canonical_url" },
];

/** Checks the site and credentials. Never throws for expected problems. */
export async function verifyWordPressCredentials(input: {
  siteUrl: string;
  username: string;
  applicationPassword: string;
  postType: WordPressPostType;
  websiteDomain: string;
}): Promise<VerificationResult> {
  try {
    const { apiRoot, info } = await WordPressClient.discover(input.siteUrl);
    const client = new WordPressClient(apiRoot, input);
    const user = await client.me();
    const caps = user.capabilities ?? {};
    const roles = user.roles ?? [];

    const missing = REQUIRED_CAPABILITIES[input.postType].filter((c) => !caps[c]);
    if (missing.length) {
      return {
        ok: false,
        error: `The WordPress user "${user.name}" can't publish ${input.postType} (missing: ${missing.join(", ")}). Use a user with the ${input.postType === "pages" ? "Editor" : "Author or Editor"} role.`,
      };
    }

    const warnings: string[] = [];
    if (roles.includes("administrator") || caps.manage_options) {
      warnings.push(`"${user.name}" is an administrator. For least privilege, create a dedicated user with the ${input.postType === "pages" ? "Editor" : "Author"} role and connect with an Application Password for that user.`);
    }
    const canPostStructuredData = Boolean(caps.unfiltered_html);
    if (!canPostStructuredData) {
      warnings.push("WordPress will strip structured data (JSON-LD) for this user, so it won't be sent. Add schema through your SEO plugin instead.");
    }

    let seoMeta: WordPressConfig["seoMeta"] = {};
    const keys = await client.metaKeys(input.postType).catch(() => [] as string[]);
    const plugin = SEO_PLUGINS.find((p) => keys.includes(p.title) || keys.includes(p.description));
    if (plugin) {
      seoMeta = {
        plugin: plugin.plugin,
        title: keys.includes(plugin.title) ? plugin.title : undefined,
        description: keys.includes(plugin.description) ? plugin.description : undefined,
        canonical: keys.includes(plugin.canonical) ? plugin.canonical : undefined,
      };
      if (!seoMeta.canonical) {
        warnings.push(`${plugin.plugin}'s canonical URL field isn't available through the REST API, so canonical URLs set in Rankwell can't be sent to WordPress.`);
      }
    } else {
      warnings.push(
        `No SEO plugin fields are available through the REST API, so the SEO title and meta description must be copied in by hand${input.postType === "posts" ? " (the meta description is sent as the excerpt)" : ""}.`,
      );
    }

    const siteHost = new URL(info.url || input.siteUrl).hostname.replace(/^www\./, "");
    if (siteHost !== input.websiteDomain && !siteHost.endsWith(`.${input.websiteDomain}`)) {
      warnings.push(`This WordPress site (${siteHost}) isn't on the website's domain (${input.websiteDomain}). That's fine for a staging site; check it's the one you meant.`);
    }

    return {
      ok: true,
      config: {
        siteUrl: input.siteUrl,
        apiRoot,
        siteName: info.name,
        postType: input.postType,
        user: { id: user.id, name: user.name, roles },
        canPostStructuredData,
        seoMeta,
        warnings,
      },
    };
  } catch (error) {
    if (isWordPressError(error)) return { ok: false, error: describe(error) };
    if (error instanceof AppError) return { ok: false, error: error.message };
    throw error;
  }
}

function describe(error: WordPressError): string {
  if (error.kind === "authentication") {
    return error.code === "application_passwords_disabled"
      ? "Application Passwords are disabled on this WordPress site (often by a security plugin). Enable them to connect."
      : "WordPress rejected the username or Application Password. Check both and try again.";
  }
  return error.message;
}

export async function connectWordPress(ctx: AuthContext, websiteId: string, input: unknown) {
  authorize(ctx, "websites:manage");
  await enforceRateLimit(ctx, "wordpress.connect");
  const website = await getWebsite(ctx, websiteId);
  const data = wordpressConnectSchema.parse(input);

  const result = await verifyWordPressCredentials({ ...data, websiteDomain: website.domain });
  if (!result.ok) throw new ValidationError(result.error);

  const context = credentialContext(ctx.organizationId, website.id, "WORDPRESS");
  const { ciphertext, keyVersion } = encryptSecret({ username: data.username, applicationPassword: data.applicationPassword } satisfies Secret, context);
  const config: WordPressConfig = { ...result.config, verifiedAt: new Date().toISOString() };

  await getDb().$transaction(async (tx) => {
    await tx.integrationCredential.upsert({
      where: { websiteId_provider: { websiteId: website.id, provider: "WORDPRESS" } },
      create: {
        organizationId: ctx.organizationId,
        websiteId: website.id,
        provider: "WORDPRESS",
        status: "ACTIVE",
        label: result.config.siteName,
        externalAccountId: data.username,
        encryptedSecret: ciphertext,
        keyVersion,
        config,
      },
      update: { status: "ACTIVE", label: result.config.siteName, externalAccountId: data.username, encryptedSecret: ciphertext, keyVersion, config, lastError: null },
    });
    // Never record secrets in the audit log.
    await recordAuditEvent(
      ctx,
      { action: "integration.wordpress_connected", entityType: "website", entityId: website.id, metadata: { siteUrl: data.siteUrl, username: data.username, postType: data.postType } },
      tx,
    );
  });
  return getWordPressConnection(ctx, website.id);
}

/** Re-checks a stored connection and records the result. */
export async function verifyWordPressConnection(ctx: AuthContext, websiteId: string) {
  authorize(ctx, "websites:manage");
  await enforceRateLimit(ctx, "wordpress.connect");
  const website = await getWebsite(ctx, websiteId);
  const stored = await loadStoredCredential(ctx.organizationId, website.id);
  const result = await verifyWordPressCredentials({ ...stored.secret, siteUrl: stored.config.siteUrl, postType: stored.config.postType, websiteDomain: website.domain });

  await getDb().integrationCredential.update({
    where: { id: stored.id },
    data: result.ok
      ? { status: "ACTIVE", lastError: null, config: { ...result.config, verifiedAt: new Date().toISOString() } }
      : { status: "ERROR", lastError: result.error },
  });
  return getWordPressConnection(ctx, website.id);
}

export async function disconnectWordPress(ctx: AuthContext, websiteId: string) {
  authorize(ctx, "websites:manage");
  const website = await getWebsite(ctx, websiteId);
  await getDb().$transaction(async (tx) => {
    const { count } = await tx.integrationCredential.deleteMany({
      where: { websiteId: website.id, organizationId: ctx.organizationId, provider: "WORDPRESS" },
    });
    if (count === 0) throw new NotFoundError("WordPress connection");
    await recordAuditEvent(ctx, { action: "integration.wordpress_disconnected", entityType: "website", entityId: website.id }, tx);
  });
}

/** What the UI may see. No secrets. */
export type WordPressConnectionView = {
  connected: boolean;
  status: "ACTIVE" | "EXPIRED" | "REVOKED" | "ERROR" | null;
  siteUrl?: string;
  siteName?: string;
  username?: string;
  postType?: WordPressPostType;
  userName?: string;
  roles?: string[];
  warnings?: string[];
  seoPlugin?: string | null;
  verifiedAt?: string;
  lastError?: string | null;
  lastUsedAt?: string | null;
};

export async function getWordPressConnection(ctx: AuthContext, websiteId: string): Promise<WordPressConnectionView> {
  authorize(ctx, "content:view");
  if (!z.uuid().safeParse(websiteId).success) throw new NotFoundError("Website");
  const credential = await getDb().integrationCredential.findFirst({
    where: { websiteId, organizationId: ctx.organizationId, provider: "WORDPRESS" },
    select: { status: true, externalAccountId: true, config: true, lastError: true, lastUsedAt: true },
  });
  if (!credential) return { connected: false, status: null };
  const config = credential.config as unknown as WordPressConfig;
  return {
    connected: true,
    status: credential.status,
    siteUrl: config.siteUrl,
    siteName: config.siteName,
    username: credential.externalAccountId ?? undefined,
    postType: config.postType,
    userName: config.user?.name,
    roles: config.user?.roles,
    warnings: config.warnings ?? [],
    seoPlugin: config.seoMeta?.plugin ?? null,
    verifiedAt: config.verifiedAt,
    lastError: credential.lastError,
    lastUsedAt: credential.lastUsedAt?.toISOString() ?? null,
  };
}

// --- server-side use (workflows) ----------------------------------------------------

async function loadStoredCredential(organizationId: string, websiteId: string) {
  const credential = await getDb().integrationCredential.findFirst({
    where: { websiteId, organizationId, provider: "WORDPRESS" },
  });
  if (!credential) throw new ConflictError("This website isn't connected to WordPress");
  const secret = decryptSecret<Secret>(credential.encryptedSecret, credential.keyVersion, credentialContext(organizationId, websiteId, "WORDPRESS"));
  return { id: credential.id, status: credential.status, secret, config: credential.config as unknown as WordPressConfig };
}

/**
 * A ready-to-use client for a website. Decrypts the credentials in memory;
 * call inside the step that makes the request, and never return the result.
 */
export async function getWordPressClient(organizationId: string, websiteId: string) {
  const stored = await loadStoredCredential(organizationId, websiteId);
  if (stored.status !== "ACTIVE") {
    throw new ConflictError("The WordPress connection needs attention. Verify or reconnect it on the website page.");
  }
  return { client: new WordPressClient(stored.config.apiRoot, stored.secret), config: stored.config, credentialId: stored.id };
}

/** Records a credential problem (e.g. revoked password) so the UI can show it. */
export async function markCredentialProblem(credentialId: string, message: string) {
  await getDb().integrationCredential.update({ where: { id: credentialId }, data: { status: "ERROR", lastError: message } });
}

export async function touchCredential(credentialId: string) {
  await getDb().integrationCredential.update({ where: { id: credentialId }, data: { lastUsedAt: new Date() } });
}
