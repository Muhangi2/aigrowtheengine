"use server";

import { revalidatePath } from "next/cache";
import type { ActionResult } from "@/lib/errors";
import { runAuthedAction } from "@/server/auth/guards";
import { restorePageVersion, savePageVersion } from "@/server/pages/page-editor.service";
import { approvePage, requestPageChanges, submitPageForApproval } from "@/server/pages/page-lifecycle.service";

// Arguments are untrusted; services validate them, check permissions and
// scope everything to the session's organisation.

function done<T>(result: ActionResult<T>) {
  if (result.ok) revalidatePath("/dashboard", "layout");
  return result;
}

export async function savePageAction(pageId: string, payload: unknown): Promise<ActionResult<{ versionNumber: number; versionId: string }>> {
  return done(
    await runAuthedAction("content:edit", async (ctx) => {
      const version = await savePageVersion(ctx, String(pageId), payload);
      return { versionNumber: version.versionNumber, versionId: version.id };
    }),
  );
}

export async function restoreVersionAction(pageId: string, payload: unknown): Promise<ActionResult<{ versionNumber: number }>> {
  return done(
    await runAuthedAction("content:edit", async (ctx) => {
      const version = await restorePageVersion(ctx, String(pageId), payload);
      return { versionNumber: version.versionNumber };
    }),
  );
}

export async function submitPageAction(pageId: string, versionId: unknown): Promise<ActionResult<{ status: string }>> {
  return done(
    await runAuthedAction("content:submit", async (ctx) => {
      const page = await submitPageForApproval(ctx, String(pageId), { versionId });
      return { status: page.status };
    }),
  );
}

export async function approvePageAction(pageId: string, versionId: unknown): Promise<ActionResult<{ status: string }>> {
  return done(
    await runAuthedAction("content:approve", async (ctx) => {
      const page = await approvePage(ctx, String(pageId), { versionId });
      return { status: page.status };
    }),
  );
}

export async function requestChangesAction(pageId: string, payload: unknown): Promise<ActionResult<{ status: string }>> {
  return done(
    await runAuthedAction("content:approve", async (ctx) => {
      const page = await requestPageChanges(ctx, String(pageId), payload);
      return { status: page.status };
    }),
  );
}

export async function rerunQualityChecksAction(pageId: string): Promise<ActionResult<{ status: string }>> {
  return done(
    await runAuthedAction("content:view", async (ctx) => {
      const { rerunQualityChecks } = await import("@/server/quality/quality.service");
      const report = await rerunQualityChecks(ctx, String(pageId));
      return { status: report.status };
    }),
  );
}

/** Queues publishing (or a WordPress draft) for the approved current version. */
export async function publishPageAction(pageId: string, payload: unknown): Promise<ActionResult<{ runId: string; deduplicated: boolean }>> {
  return done(
    await runAuthedAction("content:publish", async (ctx) => {
      const { requestPagePublish } = await import("@/server/wordpress/publish.service");
      const { run, deduplicated } = await requestPagePublish(ctx, String(pageId), payload);
      return { runId: run.id, deduplicated };
    }),
  );
}

// --- internal links -----------------------------------------------------------------

export async function refreshLinksAction(pageId: string): Promise<ActionResult<{ suggestions: number }>> {
  return done(
    await runAuthedAction("content:edit", async (ctx) => {
      const { refreshLinkSuggestions } = await import("@/server/linking/linking.service");
      const links = await refreshLinkSuggestions(ctx, String(pageId));
      return { suggestions: links.suggestions.length };
    }),
  );
}

export async function applyLinksAction(pageId: string, payload: unknown): Promise<ActionResult<{ versionNumber: number; applied: number; skipped: number }>> {
  return done(
    await runAuthedAction("content:edit", async (ctx) => {
      const { applyLinkSuggestions } = await import("@/server/linking/linking.service");
      return applyLinkSuggestions(ctx, String(pageId), payload);
    }),
  );
}

export async function rejectLinkAction(linkId: string): Promise<ActionResult<null>> {
  return done(
    await runAuthedAction("content:edit", async (ctx) => {
      const { rejectLinkSuggestion } = await import("@/server/linking/linking.service");
      await rejectLinkSuggestion(ctx, String(linkId));
      return null;
    }),
  );
}

export async function restoreLinkAction(linkId: string): Promise<ActionResult<null>> {
  return done(
    await runAuthedAction("content:edit", async (ctx) => {
      const { restoreLinkSuggestion } = await import("@/server/linking/linking.service");
      await restoreLinkSuggestion(ctx, String(linkId));
      return null;
    }),
  );
}

/** Sets or clears (null) the page's canonical URL override. */
export async function setCanonicalAction(pageId: string, canonicalUrl: string | null): Promise<ActionResult<{ canonicalUrl: string | null }>> {
  return done(
    await runAuthedAction("content:edit", async (ctx) => {
      const { setPageCanonical } = await import("@/server/seo/canonical.service");
      const result = await setPageCanonical(ctx, String(pageId), { canonicalUrl });
      return { canonicalUrl: result.canonicalUrl };
    }),
  );
}

/** Asks Search Console whether Google has indexed the page, now. */
export async function inspectPageAction(pageId: string): Promise<ActionResult<{ state: string }>> {
  return done(
    await runAuthedAction("content:edit", async (ctx) => {
      const { inspectPageNow } = await import("@/server/indexing/indexing.service");
      return inspectPageNow(ctx, String(pageId));
    }),
  );
}
