import type { NextRequest } from "next/server";
import { verifyWebhook } from "@clerk/nextjs/webhooks";
import { logger, serializeError } from "@/lib/logger";
import { toProviderRole } from "@/server/auth/clerk";
import {
  deleteUser,
  ensureUser,
  removeMembership,
  syncMembership,
  unlinkOrganization,
  upsertOrganization,
  upsertUser,
} from "@/server/auth/sync";

/**
 * POST /api/webhooks/clerk
 * Mirrors Clerk users, organisations and memberships into our database.
 * Requests are verified with CLERK_WEBHOOK_SIGNING_SECRET; unsigned or
 * tampered requests get 400 and change nothing.
 */
export async function POST(request: NextRequest) {
  let event: Awaited<ReturnType<typeof verifyWebhook>>;
  try {
    event = await verifyWebhook(request);
  } catch (error) {
    logger.warn("Rejected Clerk webhook", { error: serializeError(error) });
    return Response.json({ error: "Invalid signature" }, { status: 400 });
  }

  try {
    switch (event.type) {
      case "user.created":
      case "user.updated": {
        const u = event.data;
        const primary = u.email_addresses.find((e) => e.id === u.primary_email_address_id);
        const name = [u.first_name, u.last_name].filter(Boolean).join(" ") || null;
        await upsertUser({
          externalId: u.id,
          email: primary?.email_address.toLowerCase() ?? null,
          name,
          imageUrl: u.image_url || null,
        });
        break;
      }
      case "user.deleted":
        if (event.data.id) await deleteUser(event.data.id);
        break;

      case "organization.created":
      case "organization.updated":
        await upsertOrganization({
          externalId: event.data.id,
          name: event.data.name,
          slug: event.data.slug || null,
        });
        break;
      case "organization.deleted":
        if (event.data.id) await unlinkOrganization(event.data.id);
        break;

      case "organizationMembership.created":
      case "organizationMembership.updated": {
        const m = event.data;
        const organization = await upsertOrganization({
          externalId: m.organization.id,
          name: m.organization.name,
          slug: m.organization.slug || null,
        });
        // Membership events carry partial user data: create if missing, never overwrite.
        const user = await ensureUser({
          externalId: m.public_user_data.user_id,
          email: null,
          name: [m.public_user_data.first_name, m.public_user_data.last_name].filter(Boolean).join(" ") || null,
          imageUrl: m.public_user_data.image_url || null,
        });
        await syncMembership(organization.id, user.id, toProviderRole(m.role));
        break;
      }
      case "organizationMembership.deleted":
        await removeMembership(event.data.organization.id, event.data.public_user_data.user_id);
        break;

      default:
        // Subscribed to something we don't handle; acknowledge so Clerk doesn't retry.
        break;
    }
  } catch (error) {
    logger.error("Clerk webhook handling failed", { type: event.type, error: serializeError(error) });
    // 500 makes Clerk retry later.
    return Response.json({ error: "Webhook handling failed" }, { status: 500 });
  }

  return Response.json({ received: true });
}
