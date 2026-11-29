import { randomUUID } from "node:crypto";
import { db } from "./db";

const uid = () => randomUUID().slice(0, 8);

export async function createUser(overrides: { email?: string } = {}) {
  return db.user.create({
    data: { email: overrides.email ?? `user-${uid()}@example.com`, name: "Test User" },
  });
}

export async function createOrganization(name = "Acme Agency") {
  return db.organization.create({ data: { name, slug: `org-${uid()}` } });
}

export async function createWorkspace(organizationId: string, slug = `client-${uid()}`) {
  return db.clientWorkspace.create({
    data: { organizationId, name: "Client Co", slug },
  });
}

export async function createWebsite(
  organizationId: string,
  clientWorkspaceId: string,
  domain = `site-${uid()}.example.com`,
) {
  return db.website.create({
    data: {
      organizationId,
      clientWorkspaceId,
      name: domain,
      baseUrl: `https://${domain}`,
      domain,
    },
  });
}

export async function createPage(organizationId: string, websiteId: string) {
  return db.page.create({
    data: { organizationId, websiteId, title: "How to grow", slug: `how-to-grow-${uid()}` },
  });
}

export async function createPageVersion(
  organizationId: string,
  pageId: string,
  versionNumber: number,
) {
  return db.pageVersion.create({
    data: {
      organizationId,
      pageId,
      versionNumber,
      title: `Draft ${versionNumber}`,
      content: `# Draft ${versionNumber}`,
      source: "AI_GENERATED",
    },
  });
}

/** A full org → workspace → website → page → version chain. */
export async function createTenant(name?: string) {
  const organization = await createOrganization(name);
  const workspace = await createWorkspace(organization.id);
  const website = await createWebsite(organization.id, workspace.id);
  const page = await createPage(organization.id, website.id);
  const version = await createPageVersion(organization.id, page.id, 1);
  return { organization, workspace, website, page, version };
}
