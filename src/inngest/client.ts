import { Inngest } from "inngest";
import { inngestLogger } from "./logger";

/**
 * The Inngest client. Configuration comes from the environment:
 *   INNGEST_DEV=1          use the local dev server (npx inngest-cli dev)
 *   INNGEST_EVENT_KEY      send events (production)
 *   INNGEST_SIGNING_KEY    verify requests from Inngest (production)
 * SDK v4 defaults to cloud mode, so local development needs INNGEST_DEV=1.
 */
export const inngest = new Inngest({
  id: "ai-growth-engine",
  logger: inngestLogger,
  // Long workflows run as many short HTTP invocations. Checkpoint well
  // before the route's maxDuration (300s, see app/api/inngest/route.ts).
  checkpointing: { maxRuntime: "240s" },
});
