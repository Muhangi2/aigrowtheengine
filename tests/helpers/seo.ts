import { createWorkspace } from "@/server/workspaces/workspace.service";
import { createWebsite } from "@/server/websites/website.service";
import { createLinkedOrganization, createMember } from "./identity";

/** An organisation with one member per role and a website with a profile. */
export async function setupSeoTenant(name = "Agency") {
  const org = await createLinkedOrganization(name);
  const owner = await createMember(org, "OWNER");
  const admin = await createMember(org, "ADMIN");
  const editor = await createMember(org, "EDITOR");
  const viewer = await createMember(org, "VIEWER");
  const workspace = await createWorkspace(admin.ctx, { name: `${name} Client` });
  const website = await createWebsite(admin.ctx, workspace.id, {
    name: `${name} Site`,
    url: `${name.toLowerCase().replace(/\W/g, "")}-site.com`,
    platform: "WORDPRESS",
    language: "en",
    country: "us",
    targetAudience: "Homeowners",
    services: ["Plumbing", "Drain cleaning"],
    targetLocations: ["Austin", "Round Rock"],
  });
  return { org, owner, admin, editor, viewer, workspace, website };
}
