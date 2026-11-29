import { serve } from "inngest/next";
import { inngest } from "@/inngest/client";
import { inngestFunctions } from "@/inngest/functions";

/**
 * Inngest calls this endpoint to discover and run workflows. Requests are
 * signed with INNGEST_SIGNING_KEY and verified by the SDK (in dev mode,
 * verification is off). The Clerk proxy skips this path.
 */
export const { GET, POST, PUT } = serve({ client: inngest, functions: inngestFunctions });

// Each invocation runs one or more steps. Allow long steps (e.g. AI calls);
// the client checkpoints before this limit.
export const maxDuration = 300;
