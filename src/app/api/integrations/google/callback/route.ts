import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { isAppError } from "@/lib/errors";
import { logger, serializeError } from "@/lib/logger";
import { getAuthContext } from "@/server/auth/context";
import { OAUTH_NONCE_COOKIE, completeGoogleConnect } from "@/server/google/connection.service";
import { isGoogleApiError } from "@/server/google/errors";
import { verifyState } from "@/server/google/oauth";

/**
 * GET /api/integrations/google/callback: Google redirects here after
 * consent. The signed state, the httpOnly nonce cookie and the signed-in
 * user must all match before the code is exchanged.
 */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const jar = await cookies();
  const nonce = jar.get(OAUTH_NONCE_COOKIE)?.value;
  jar.delete(OAUTH_NONCE_COOKIE);

  const state = verifyState(params.get("state"), nonce);
  const back = (websiteId: string | null, outcome: string) =>
    NextResponse.redirect(new URL(websiteId ? `/dashboard/websites/${websiteId}?searchConsole=${outcome}` : `/dashboard/websites?searchConsole=${outcome}`, request.url));

  if (params.get("error")) return back(state?.websiteId ?? null, params.get("error") === "access_denied" ? "denied" : "error");

  try {
    const ctx = await getAuthContext();
    const { websiteId } = await completeGoogleConnect(ctx, { code: params.get("code"), state: params.get("state"), cookieNonce: nonce });
    return back(websiteId, "connected");
  } catch (error) {
    if (!isAppError(error) && !isGoogleApiError(error)) logger.error("Search Console callback failed", { error: serializeError(error) });
    return back(state?.websiteId ?? null, "error");
  }
}
