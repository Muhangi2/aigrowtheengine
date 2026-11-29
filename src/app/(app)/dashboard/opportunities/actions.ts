"use server";

import { revalidatePath } from "next/cache";
import type { ActionResult } from "@/lib/errors";
import { runAuthedAction } from "@/server/auth/guards";
import {
  changeOpportunityPriority,
  changeOpportunityStatus,
  createOpportunity,
  createServiceLocationOpportunities,
  updateOpportunity,
} from "@/server/opportunities/opportunity.service";
import { requestPageGeneration } from "@/server/content/generation.service";

// Arguments are untrusted; services validate them and scope to the session's organisation.

function done<T>(result: ActionResult<T>) {
  if (result.ok) revalidatePath("/dashboard", "layout");
  return result;
}

export async function createOpportunityAction(websiteId: string, values: unknown): Promise<ActionResult<{ id: string }>> {
  return done(
    await runAuthedAction("content:create", async (ctx) => {
      const opportunity = await createOpportunity(ctx, String(websiteId), values);
      return { id: opportunity.id };
    }),
  );
}

export async function updateOpportunityAction(opportunityId: string, values: unknown): Promise<ActionResult<{ id: string }>> {
  return done(
    await runAuthedAction("content:edit", async (ctx) => {
      const opportunity = await updateOpportunity(ctx, String(opportunityId), values);
      return { id: opportunity.id };
    }),
  );
}

export async function changeOpportunityStatusAction(opportunityId: string, status: unknown): Promise<ActionResult<{ status: string }>> {
  return done(
    await runAuthedAction("content:approve", async (ctx) => {
      const opportunity = await changeOpportunityStatus(ctx, String(opportunityId), { status });
      return { status: opportunity.status };
    }),
  );
}

export async function changeOpportunityPriorityAction(
  opportunityId: string,
  priority: unknown,
): Promise<ActionResult<{ priority: string }>> {
  return done(
    await runAuthedAction("content:approve", async (ctx) => {
      const opportunity = await changeOpportunityPriority(ctx, String(opportunityId), { priority });
      return { priority: opportunity.priority };
    }),
  );
}

export async function createCombinationsAction(
  websiteId: string,
  values: unknown,
): Promise<ActionResult<{ created: number; skipped: number }>> {
  return done(
    await runAuthedAction("content:create", (ctx) => createServiceLocationOpportunities(ctx, String(websiteId), values)),
  );
}

/** Queues generation of the opportunity's page. Returns at once with the run ID. */
export async function requestPageGenerationAction(
  opportunityId: string,
): Promise<ActionResult<{ runId: string; deduplicated: boolean }>> {
  return done(
    await runAuthedAction("content:generate", async (ctx) => {
      const { run, deduplicated } = await requestPageGeneration(ctx, String(opportunityId));
      return { runId: run.id, deduplicated };
    }),
  );
}
