import "server-only";
import { enforceRateLimit } from "@/server/security/rate-limit";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import { recordAuditEvent } from "@/server/audit/audit.service";
import { authorize } from "@/server/auth/authorize";
import type { AuthContext } from "@/server/auth/types";
import { credentialContext, decryptSecret, encryptSecret } from "@/server/security/secrets";
import { getWebsite } from "@/server/websites/website.service";
import { GoogleApiError, isGoogleApiError } from "./errors";
import { SEARCH_CONSOLE_SCOPE, buildAuthorizationUrl, exchangeCode, isGoogleConfigured, refreshAccessToken, revokeToken, signState, verifyState } from "./oauth";
import { listSites, type SearchConsoleSite } from "./search-console.client";

/**
 * Connecting a website to Google Search Console. Each website connects a
 * Google account (read-only scope) and picks one of the properties that
 * account can access. The refresh token is encrypted; access tokens are
 * fetched when needed and never stored or sent to the browser.
 */

const PROVIDER = "GOOGLE_SEARCH_CONSOLE";
type Secret = { refreshToken: string };

export type SearchConsoleConfig = {
  googleEmail: string | null;
  propertyUrl: string | null;
  permissionLevel: string | null;
  connectedAt: string;
  lastSyncStartedAt?: string;
  lastSyncedAt?: string;
  /** Last day with final data imported (YYYY-MM-DD). */
  dataThrough?: string;
  lastSyncRows?: number;
};

export const OAUTH_NONCE_COOKIE = "gsc_oauth_nonce";

/** Step 1: returns Google's consent URL and the nonce to set as an httpOnly cookie. */
export async function startGoogleConnect(ctx: AuthContext, websiteId: string) {
  authorize(ctx, "websites:manage");
  await enforceRateLimit(ctx, "google.connect");
  const website = await getWebsite(ctx, websiteId);
  if (!isGoogleConfigured()) throw new ConflictError("Google Search Console isn't configured on this server yet.");
  const { token, nonce } = signState({ organizationId: ctx.organizationId, websiteId: website.id, userId: ctx.userId });
  return { url: buildAuthorizationUrl(token), nonce };
}

/**
 * Step 2 (OAuth callback): checks the state belongs to this browser, user
 * and organisation, exchanges the code and stores the refresh token.
 */
export async function completeGoogleConnect(ctx: AuthContext, input: { code: string | null; state: string | null; cookieNonce: string | undefined }) {
  const state = verifyState(input.state, input.cookieNonce);
  if (!state) throw new ValidationError("This sign-in link is invalid or has expired. Start again from the website page.");
  if (state.userId !== ctx.userId || state.organizationId !== ctx.organizationId) {
    throw new ForbiddenError("This Google sign-in was started by someone else or in another organization.");
  }
  authorize(ctx, "websites:manage");
  const website = await getWebsite(ctx, state.websiteId);
  if (!input.code) throw new ValidationError("Google didn't return an authorization code.");

  const tokens = await exchangeCode(input.code);
  if (!tokens.scopes.includes(SEARCH_CONSOLE_SCOPE)) {
    throw new ValidationError("Search Console access wasn't granted. Connect again and allow access to Search Console data.");
  }
  if (!tokens.refreshToken) {
    throw new ValidationError("Google didn't provide long-term access. Remove AI Growth Engine from your Google account's third-party access, then connect again.");
  }

  const { ciphertext, keyVersion } = encryptSecret({ refreshToken: tokens.refreshToken } satisfies Secret, credentialContext(ctx.organizationId, website.id, PROVIDER));
  const existing = await getDb().integrationCredential.findFirst({ where: { websiteId: website.id, provider: PROVIDER } });
  const previous = existing?.config as SearchConsoleConfig | undefined;
  const sameAccount = previous?.googleEmail && previous.googleEmail === tokens.email;
  const config: SearchConsoleConfig = {
    googleEmail: tokens.email,
    // Keep the chosen property only if it's the same Google account.
    propertyUrl: sameAccount ? previous!.propertyUrl : null,
    permissionLevel: sameAccount ? previous!.permissionLevel : null,
    connectedAt: new Date().toISOString(),
    ...(sameAccount ? { lastSyncedAt: previous!.lastSyncedAt, dataThrough: previous!.dataThrough } : {}),
  };

  await getDb().$transaction(async (tx) => {
    await tx.integrationCredential.upsert({
      where: { websiteId_provider: { websiteId: website.id, provider: PROVIDER } },
      create: {
        organizationId: ctx.organizationId,
        websiteId: website.id,
        provider: PROVIDER,
        status: "ACTIVE",
        label: tokens.email,
        externalAccountId: tokens.email,
        encryptedSecret: ciphertext,
        keyVersion,
        scopes: tokens.scopes,
        config,
      },
      update: { status: "ACTIVE", label: tokens.email, externalAccountId: tokens.email, encryptedSecret: ciphertext, keyVersion, scopes: tokens.scopes, config, lastError: null },
    });
    await recordAuditEvent(ctx, { action: "integration.search_console_connected", entityType: "website", entityId: website.id, metadata: { googleEmail: tokens.email } }, tx);
  });
  return { websiteId: website.id };
}

async function loadCredential(organizationId: string, websiteId: string) {
  const credential = await getDb().integrationCredential.findFirst({ where: { websiteId, organizationId, provider: PROVIDER } });
  if (!credential) throw new ConflictError("Google Search Console isn't connected for this website.");
  return credential;
}

/**
 * A fresh access token for a website. Marks the connection EXPIRED if Google
 * says the refresh token was revoked or expired.
 */
export async function getSearchConsoleAccessToken(organizationId: string, websiteId: string) {
  const credential = await loadCredential(organizationId, websiteId);
  if (credential.status === "EXPIRED" || credential.status === "REVOKED") {
    throw new GoogleApiError("expired", "Google access has expired. Reconnect Google Search Console on the website page.");
  }
  const { refreshToken } = decryptSecret<Secret>(credential.encryptedSecret, credential.keyVersion, credentialContext(organizationId, websiteId, PROVIDER));
  try {
    const accessToken = await refreshAccessToken(refreshToken);
    return { accessToken, credentialId: credential.id, config: credential.config as unknown as SearchConsoleConfig };
  } catch (error) {
    if (isGoogleApiError(error) && error.kind === "expired") await markGoogleCredential(credential.id, "EXPIRED", error.message);
    throw error;
  }
}

export async function markGoogleCredential(credentialId: string, status: "EXPIRED" | "ERROR", message: string) {
  await getDb().integrationCredential.update({ where: { id: credentialId }, data: { status, lastError: message } });
}

export type PropertyOption = { siteUrl: string; permissionLevel: string; matchesWebsite: boolean };

/** Properties the connected Google account can read. Unverified ones are excluded. */
export async function listSearchConsoleProperties(ctx: AuthContext, websiteId: string): Promise<PropertyOption[]> {
  authorize(ctx, "websites:manage");
  await enforceRateLimit(ctx, "google.connect");
  const website = await getWebsite(ctx, websiteId);
  const { accessToken } = await getSearchConsoleAccessToken(ctx.organizationId, website.id);
  const sites = await listSites(accessToken);
  return toOptions(sites, website.domain);
}

function toOptions(sites: SearchConsoleSite[], domain: string): PropertyOption[] {
  const matches = (siteUrl: string) => {
    const host = siteUrl.startsWith("sc-domain:") ? siteUrl.slice(10) : (() => { try { return new URL(siteUrl).hostname; } catch { return ""; } })();
    const h = host.replace(/^www\./, "");
    return h === domain || domain.endsWith(`.${h}`);
  };
  return sites
    .filter((s) => s.permissionLevel !== "siteUnverifiedUser")
    .map((s) => ({ siteUrl: s.siteUrl, permissionLevel: s.permissionLevel, matchesWebsite: matches(s.siteUrl) }))
    .sort((a, b) => Number(b.matchesWebsite) - Number(a.matchesWebsite) || a.siteUrl.localeCompare(b.siteUrl));
}

export async function selectSearchConsoleProperty(ctx: AuthContext, websiteId: string, input: unknown) {
  authorize(ctx, "websites:manage");
  const { siteUrl } = z.object({ siteUrl: z.string().min(1).max(500) }).parse(input);
  const website = await getWebsite(ctx, websiteId);
  const { accessToken, credentialId, config } = await getSearchConsoleAccessToken(ctx.organizationId, website.id);
  // Only properties this Google account can actually access.
  const option = toOptions(await listSites(accessToken), website.domain).find((o) => o.siteUrl === siteUrl);
  if (!option) throw new ForbiddenError("The connected Google account doesn't have access to that property.");

  const changed = config.propertyUrl !== siteUrl;
  await getDb().$transaction(async (tx) => {
    await tx.integrationCredential.update({
      where: { id: credentialId },
      data: {
        config: {
          ...config,
          propertyUrl: siteUrl,
          permissionLevel: option.permissionLevel,
          // A different property means a fresh backfill.
          ...(changed ? { dataThrough: undefined, lastSyncedAt: undefined } : {}),
        },
      },
    });
    await recordAuditEvent(ctx, { action: "integration.search_console_property_selected", entityType: "website", entityId: website.id, metadata: { siteUrl } }, tx);
  });
  return getSearchConsoleConnection(ctx, website.id);
}

/** Revokes Google access and deletes the stored token. Imported data is kept. */
export async function disconnectSearchConsole(ctx: AuthContext, websiteId: string) {
  authorize(ctx, "websites:manage");
  const website = await getWebsite(ctx, websiteId);
  const credential = await loadCredential(ctx.organizationId, website.id);
  try {
    const { refreshToken } = decryptSecret<Secret>(credential.encryptedSecret, credential.keyVersion, credentialContext(ctx.organizationId, website.id, PROVIDER));
    await revokeToken(refreshToken);
  } catch {
    // Still delete our copy.
  }
  await getDb().$transaction(async (tx) => {
    await tx.integrationCredential.delete({ where: { id: credential.id } });
    await recordAuditEvent(ctx, { action: "integration.search_console_disconnected", entityType: "website", entityId: website.id }, tx);
  });
}

export type SearchConsoleConnectionView = {
  configured: boolean;
  connected: boolean;
  status: "ACTIVE" | "EXPIRED" | "REVOKED" | "ERROR" | null;
  googleEmail?: string | null;
  propertyUrl?: string | null;
  permissionLevel?: string | null;
  lastSyncedAt?: string | null;
  dataThrough?: string | null;
  lastError?: string | null;
};

export async function getSearchConsoleConnection(ctx: AuthContext, websiteId: string): Promise<SearchConsoleConnectionView> {
  authorize(ctx, "content:view");
  if (!z.uuid().safeParse(websiteId).success) throw new NotFoundError("Website");
  const credential = await getDb().integrationCredential.findFirst({
    where: { websiteId, organizationId: ctx.organizationId, provider: PROVIDER },
    select: { status: true, config: true, lastError: true },
  });
  if (!credential) return { configured: isGoogleConfigured(), connected: false, status: null };
  const config = credential.config as unknown as SearchConsoleConfig;
  return {
    configured: isGoogleConfigured(),
    connected: true,
    status: credential.status,
    googleEmail: config.googleEmail,
    propertyUrl: config.propertyUrl,
    permissionLevel: config.permissionLevel,
    lastSyncedAt: config.lastSyncedAt ?? null,
    dataThrough: config.dataThrough ?? null,
    lastError: credential.lastError,
  };
}
