"use server";

import { revalidatePath } from "next/cache";
import type { ActionResult } from "@/lib/errors";
import { runAuthedAction } from "@/server/auth/guards";
import { addKeyword, deleteKeywords, importKeywords, type ImportSummary } from "@/server/keywords/keyword.service";

// Arguments are untrusted; services validate them and scope to the session's organisation.

export async function addKeywordAction(websiteId: string, values: unknown): Promise<ActionResult<{ id: string }>> {
  const result = await runAuthedAction("content:create", async (ctx) => {
    const keyword = await addKeyword(ctx, String(websiteId), values);
    return { id: keyword.id };
  });
  if (result.ok) revalidatePath("/dashboard", "layout");
  return result;
}

export async function importKeywordsAction(websiteId: string, payload: unknown): Promise<ActionResult<ImportSummary>> {
  const result = await runAuthedAction("content:create", (ctx) => importKeywords(ctx, String(websiteId), payload));
  if (result.ok) revalidatePath("/dashboard", "layout");
  return result;
}

export async function deleteKeywordsAction(
  websiteId: string,
  keywordIds: unknown,
): Promise<ActionResult<{ deleted: number }>> {
  const result = await runAuthedAction("content:edit", (ctx) => deleteKeywords(ctx, String(websiteId), keywordIds));
  if (result.ok) revalidatePath("/dashboard", "layout");
  return result;
}
