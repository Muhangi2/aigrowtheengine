"use server";

import { revalidatePath } from "next/cache";
import type { ActionResult } from "@/lib/errors";
import { runAuthedAction } from "@/server/auth/guards";
import { createWebsite, setWebsiteStatus, updateWebsite } from "@/server/websites/website.service";
import type { WordPressConnectionView } from "@/server/wordpress/connection.service";

// See clients/actions.ts: arguments are untrusted and validated by the services.

export async function createWebsiteAction(
  workspaceId: string,
  values: unknown,
): Promise<ActionResult<{ id: string }>> {
  const result = await runAuthedAction("websites:manage", async (ctx) => {
    const website = await createWebsite(ctx, String(workspaceId), values);
    return { id: website.id };
  });
  if (result.ok) revalidatePath("/dashboard", "layout");
  return result;
}

export async function updateWebsiteAction(
  websiteId: string,
  values: unknown,
): Promise<ActionResult<{ id: string }>> {
  const result = await runAuthedAction("websites:manage", async (ctx) => {
    const website = await updateWebsite(ctx, String(websiteId), values);
    return { id: website.id };
  });
  if (result.ok) revalidatePath("/dashboard", "layout");
  return result;
}

export async function setWebsiteStatusAction(websiteId: string, status: string): Promise<ActionResult<{ status: string }>> {
  const result = await runAuthedAction("websites:manage", async (ctx) => {
    const website = await setWebsiteStatus(ctx, String(websiteId), status);
    return { status: website.status };
  });
  if (result.ok) revalidatePath("/dashboard", "layout");
  return result;
}

// --- WordPress connection (credentials stay on the server) -------------------------


export async function connectWordPressAction(websiteId: string, values: unknown): Promise<ActionResult<WordPressConnectionView>> {
  const { connectWordPress } = await import("@/server/wordpress/connection.service");
  const result = await runAuthedAction("websites:manage", (ctx) => connectWordPress(ctx, String(websiteId), values));
  if (result.ok) revalidatePath("/dashboard", "layout");
  return result;
}

export async function verifyWordPressAction(websiteId: string): Promise<ActionResult<WordPressConnectionView>> {
  const { verifyWordPressConnection } = await import("@/server/wordpress/connection.service");
  const result = await runAuthedAction("websites:manage", (ctx) => verifyWordPressConnection(ctx, String(websiteId)));
  if (result.ok) revalidatePath("/dashboard", "layout");
  return result;
}

export async function disconnectWordPressAction(websiteId: string): Promise<ActionResult<null>> {
  const { disconnectWordPress } = await import("@/server/wordpress/connection.service");
  const result = await runAuthedAction("websites:manage", async (ctx) => {
    await disconnectWordPress(ctx, String(websiteId));
    return null;
  });
  if (result.ok) revalidatePath("/dashboard", "layout");
  return result;
}

// --- Google Search Console (tokens stay on the server) ------------------------------

/** Starts Google sign-in: sets the anti-forgery cookie and returns Google's consent URL. */
export async function startSearchConsoleConnectAction(websiteId: string): Promise<ActionResult<{ url: string }>> {
  const { startGoogleConnect, OAUTH_NONCE_COOKIE } = await import("@/server/google/connection.service");
  const { cookies } = await import("next/headers");
  return runAuthedAction("websites:manage", async (ctx) => {
    const { url, nonce } = await startGoogleConnect(ctx, String(websiteId));
    (await cookies()).set(OAUTH_NONCE_COOKIE, nonce, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax", // sent on Google's top-level redirect back
      path: "/api/integrations/google",
      maxAge: 600,
    });
    return { url };
  });
}

export async function listSearchConsolePropertiesAction(websiteId: string) {
  const { listSearchConsoleProperties } = await import("@/server/google/connection.service");
  return runAuthedAction("websites:manage", (ctx) => listSearchConsoleProperties(ctx, String(websiteId)));
}

export async function selectSearchConsolePropertyAction(websiteId: string, siteUrl: string) {
  const { selectSearchConsoleProperty } = await import("@/server/google/connection.service");
  const result = await runAuthedAction("websites:manage", (ctx) => selectSearchConsoleProperty(ctx, String(websiteId), { siteUrl }));
  if (result.ok) revalidatePath("/dashboard", "layout");
  return result;
}

export async function syncSearchConsoleAction(websiteId: string): Promise<ActionResult<{ runId: string }>> {
  const { requestSearchConsoleSync } = await import("@/server/analytics/sync.service");
  const result = await runAuthedAction("websites:manage", async (ctx) => {
    const { run } = await requestSearchConsoleSync(ctx, String(websiteId));
    return { runId: run.id };
  });
  if (result.ok) revalidatePath("/dashboard", "layout");
  return result;
}

export async function disconnectSearchConsoleAction(websiteId: string): Promise<ActionResult<null>> {
  const { disconnectSearchConsole } = await import("@/server/google/connection.service");
  const result = await runAuthedAction("websites:manage", async (ctx) => {
    await disconnectSearchConsole(ctx, String(websiteId));
    return null;
  });
  if (result.ok) revalidatePath("/dashboard", "layout");
  return result;
}

/** Queues a URL Inspection check of the website's live pages. */
export async function checkIndexingAction(websiteId: string): Promise<ActionResult<{ runId: string }>> {
  const { requestWebsiteIndexCheck } = await import("@/server/indexing/indexing.service");
  const result = await runAuthedAction("websites:manage", async (ctx) => {
    const { run } = await requestWebsiteIndexCheck(ctx, String(websiteId));
    return { runId: run.id };
  });
  if (result.ok) revalidatePath("/dashboard", "layout");
  return result;
}
