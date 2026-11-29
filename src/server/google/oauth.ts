import "server-only";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { getServerEnv } from "@/lib/env";
import { GoogleApiError } from "./errors";
import { googleTransport } from "./transport";

/**
 * Google OAuth 2.0 (authorization code flow, offline access) for Search
 * Console. Only the read-only Search Console scope is requested, plus
 * openid/email to show which Google account is connected.
 */

export const SEARCH_CONSOLE_SCOPE = "https://www.googleapis.com/auth/webmasters.readonly";
export const OAUTH_SCOPES = ["openid", "email", SEARCH_CONSOLE_SCOPE];

const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const REVOKE_URL = "https://oauth2.googleapis.com/revoke";
const STATE_TTL_MS = 10 * 60 * 1000;

export function isGoogleConfigured(): boolean {
  const env = getServerEnv();
  return Boolean(env.GOOGLE_OAUTH_CLIENT_ID && env.GOOGLE_OAUTH_CLIENT_SECRET);
}

function clientConfig() {
  const env = getServerEnv();
  if (!env.GOOGLE_OAUTH_CLIENT_ID || !env.GOOGLE_OAUTH_CLIENT_SECRET) {
    throw new GoogleApiError("not_configured", "Google Search Console isn't configured. Set GOOGLE_OAUTH_CLIENT_ID and GOOGLE_OAUTH_CLIENT_SECRET.");
  }
  return {
    clientId: env.GOOGLE_OAUTH_CLIENT_ID,
    clientSecret: env.GOOGLE_OAUTH_CLIENT_SECRET,
    redirectUri: `${env.NEXT_PUBLIC_APP_URL.replace(/\/+$/, "")}/api/integrations/google/callback`,
  };
}

// --- state: signed, short-lived, bound to the user and a browser cookie -------------

export type OAuthState = { organizationId: string; websiteId: string; userId: string; nonce: string; exp: number };

function stateKey(): Buffer {
  const key = process.env.CREDENTIALS_ENCRYPTION_KEY;
  if (!key) throw new GoogleApiError("not_configured", "CREDENTIALS_ENCRYPTION_KEY is required to sign OAuth requests.");
  // A key derived for this purpose only, not the encryption key itself.
  return createHmac("sha256", Buffer.from(key, "base64")).update("oauth-state-v1").digest();
}

export function signState(state: Omit<OAuthState, "nonce" | "exp">, now = Date.now()): { token: string; nonce: string } {
  const nonce = randomBytes(16).toString("base64url");
  const payload = Buffer.from(JSON.stringify({ ...state, nonce, exp: now + STATE_TTL_MS })).toString("base64url");
  const signature = createHmac("sha256", stateKey()).update(payload).digest("base64url");
  return { token: `${payload}.${signature}`, nonce };
}

/** Returns the state if the signature, expiry and cookie nonce all check out; otherwise null. */
export function verifyState(token: string | null, cookieNonce: string | undefined, now = Date.now()): OAuthState | null {
  if (!token || !cookieNonce) return null;
  const [payload, signature] = token.split(".");
  if (!payload || !signature) return null;
  const expected = createHmac("sha256", stateKey()).update(payload).digest();
  const given = Buffer.from(signature, "base64url");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    const state = JSON.parse(Buffer.from(payload, "base64url").toString()) as OAuthState;
    if (state.exp < now) return null;
    const a = Buffer.from(state.nonce);
    const b = Buffer.from(cookieNonce);
    if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
    return state;
  } catch {
    return null;
  }
}

export function buildAuthorizationUrl(stateToken: string): string {
  const { clientId, redirectUri } = clientConfig();
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: OAUTH_SCOPES.join(" "),
    access_type: "offline", // we need a refresh token for scheduled syncs
    prompt: "consent", // ensures Google returns a refresh token
    include_granted_scopes: "true",
    state: stateToken,
  });
  return `${AUTH_URL}?${params}`;
}

// --- tokens -----------------------------------------------------------------------------

type TokenResponse = { access_token: string; expires_in: number; refresh_token?: string; scope?: string; id_token?: string; token_type: string };

async function tokenRequest(body: Record<string, string>): Promise<TokenResponse> {
  let response: Response;
  try {
    response = await googleTransport.fetch(TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(body).toString(),
      signal: AbortSignal.timeout(15_000),
    });
  } catch (error) {
    throw new GoogleApiError("unavailable", "Couldn't reach Google.", { cause: error });
  }
  const json = (await response.json().catch(() => ({}))) as TokenResponse & { error?: string; error_description?: string };
  if (response.ok) return json;
  if (json.error === "invalid_grant") {
    throw new GoogleApiError("expired", "Google access was revoked or has expired. Reconnect Google Search Console.", { status: response.status });
  }
  if (response.status >= 500 || response.status === 429) throw new GoogleApiError("unavailable", "Google sign-in is temporarily unavailable.", { status: response.status });
  throw new GoogleApiError("bad_request", `Google rejected the request (${json.error_description ?? json.error ?? response.status}).`, { status: response.status });
}

export async function exchangeCode(code: string) {
  const { clientId, clientSecret, redirectUri } = clientConfig();
  const tokens = await tokenRequest({ code, client_id: clientId, client_secret: clientSecret, redirect_uri: redirectUri, grant_type: "authorization_code" });
  return {
    refreshToken: tokens.refresh_token ?? null,
    accessToken: tokens.access_token,
    scopes: (tokens.scope ?? "").split(" ").filter(Boolean),
    email: emailFromIdToken(tokens.id_token),
  };
}

export async function refreshAccessToken(refreshToken: string): Promise<string> {
  const { clientId, clientSecret } = clientConfig();
  const tokens = await tokenRequest({ refresh_token: refreshToken, client_id: clientId, client_secret: clientSecret, grant_type: "refresh_token" });
  return tokens.access_token;
}

/** Best effort: tells Google to revoke the token. Never throws. */
export async function revokeToken(token: string) {
  try {
    await googleTransport.fetch(REVOKE_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ token }).toString(),
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    // Disconnecting still deletes our copy.
  }
}

/** The email claim from Google's ID token (received directly from Google over TLS). */
function emailFromIdToken(idToken: string | undefined): string | null {
  if (!idToken) return null;
  try {
    const payload = JSON.parse(Buffer.from(idToken.split(".")[1], "base64url").toString()) as { email?: string };
    return payload.email ?? null;
  } catch {
    return null;
  }
}
