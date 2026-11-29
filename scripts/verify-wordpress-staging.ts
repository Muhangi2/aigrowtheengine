/**
 * End-to-end check of WordPress publishing against a real (staging) site,
 * using the app's own services. Development only; creates temporary data in
 * your database and removes it afterwards (the WordPress posts are left on
 * the staging site for you to inspect).
 *
 *   WP_URL=https://staging.example.com WP_USER=aige-editor WP_APP_PASSWORD="xxxx xxxx …" \
 *   npm run wordpress:verify
 *
 * For a WordPress on localhost add WORDPRESS_ALLOW_PRIVATE_HOSTS=true.
 */
import "dotenv/config";
import { randomUUID } from "node:crypto";
import { getDb } from "@/lib/db";
import { documentToMarkdown, type PageDocument } from "@/lib/pages/document";
import type { AuthContext } from "@/server/auth/types";
import { WordPressClient } from "@/server/wordpress/client";
import { connectWordPress, getWordPressClient } from "@/server/wordpress/connection.service";
import { completePublish, ensurePublishRecord, loadPublishContext, upsertWordPressPost } from "@/server/wordpress/publish.service";

const { WP_URL, WP_USER, WP_APP_PASSWORD } = process.env;
let failures = 0;
const check = (ok: boolean, label: string, detail = "") => {
  if (!ok) failures++;
  console.log(`${ok ? "✓" : "✗"} ${label}${detail ? ` (${detail})` : ""}`);
};

async function main() {
  if (process.env.NODE_ENV === "production") throw new Error("Development only.");
  if (!WP_URL || !WP_USER || !WP_APP_PASSWORD) throw new Error("Set WP_URL, WP_USER and WP_APP_PASSWORD.");
  const db = getDb();
  const suffix = randomUUID().slice(0, 8);
  const host = new URL(WP_URL).hostname;

  // Temporary tenant.
  const org = await db.organization.create({ data: { name: "WordPress verification", slug: `wp-verify-${suffix}` } });
  try {
    const user = await db.user.create({ data: { email: `wp-verify-${suffix}@example.test` } });
    const membership = await db.membership.create({ data: { organizationId: org.id, userId: user.id, role: "OWNER" } });
    const ctx: AuthContext = { userId: user.id, organizationId: org.id, membershipId: membership.id, role: "OWNER" };
    const workspace = await db.clientWorkspace.create({ data: { organizationId: org.id, name: "Staging client", slug: `staging-${suffix}` } });
    const website = await db.website.create({
      data: { organizationId: org.id, clientWorkspaceId: workspace.id, name: "Staging site", baseUrl: WP_URL, domain: host },
    });

    // 1. Connect (verifies the credentials, stores them encrypted).
    const view = await connectWordPress(ctx, website.id, { siteUrl: WP_URL, username: WP_USER, applicationPassword: WP_APP_PASSWORD, postType: "pages" });
    check(view.connected && view.status === "ACTIVE", "Connected and verified", `as ${view.userName}, roles ${view.roles?.join(", ")}`);
    for (const w of view.warnings ?? []) console.log(`  ! ${w}`);
    const stored = await db.integrationCredential.findFirstOrThrow({ where: { websiteId: website.id } });
    check(!stored.encryptedSecret.includes(WP_APP_PASSWORD.replace(/\s/g, "")), "Application Password stored encrypted");

    // An approved page (approval and quality are covered by the automated tests).
    const doc: PageDocument = {
      seoTitle: "Emergency Plumbing in Austin | Staging Test",
      metaDescription: "Staging check of WordPress publishing.",
      slug: `aige-staging-${suffix}`,
      h1: "Emergency Plumbing in Austin",
      sections: [
        { heading: "Fast help", level: "h2", body: "We **fix** leaks.\n\n- Burst pipes\n- Blocked drains" },
        { heading: "Areas", level: "h3", body: "Downtown & the suburbs. <script>alert('x')</script>" },
      ],
      faqs: [{ question: "Weekends?", answer: "Yes." }],
    };
    const page = await db.page.create({ data: { organizationId: org.id, websiteId: website.id, title: doc.h1, slug: doc.slug, status: "APPROVED" } });
    const version = await db.pageVersion.create({
      data: {
        organizationId: org.id,
        pageId: page.id,
        versionNumber: 1,
        title: doc.seoTitle,
        metaTitle: doc.seoTitle,
        metaDescription: doc.metaDescription,
        slug: doc.slug,
        h1: doc.h1,
        content: documentToMarkdown(doc),
        source: "HUMAN_EDITED",
        qualityStatus: "READY_FOR_REVIEW",
        outline: { kind: "page-document", sections: doc.sections, faqs: doc.faqs, internalLinks: [], structuredData: [], sources: [], missingInformation: [], validation: { errors: [], warnings: [], wordCount: 20, removed: { internalLinks: 0, sources: 0, structuredData: 0 } }, generation: null },
      },
    });
    await db.page.update({ where: { id: page.id }, data: { currentVersionId: version.id, approvedVersionId: version.id } });

    /** Runs the publish workflow's steps, as the job would. */
    async function publish(mode: "draft" | "publish") {
      await db.page.update({ where: { id: page.id }, data: { status: "PUBLISHING" } });
      const run = await db.workflowRun.create({ data: { organizationId: org.id, type: "PAGE_PUBLISH", status: "RUNNING", pageId: page.id, input: {} } });
      const context = await loadPublishContext(org.id, page.id, version.id);
      const record = await ensurePublishRecord(org.id, run.id, context, mode, user.id);
      const result = await upsertWordPressPost(org.id, context, mode);
      await completePublish(org.id, { workflowRunId: run.id, recordId: record.id, context, mode, result });
      return result;
    }
    const { client } = await getWordPressClient(org.id, website.id);

    // 2. Draft.
    const draft = await publish("draft");
    const wpDraft = await client.get("pages", draft.postId);
    check(wpDraft.status === "draft", "Created a WordPress draft", `post ${draft.postId}`);
    check(Boolean(wpDraft.content?.raw?.includes("<strong>fix</strong>")), "Markdown converted to HTML");
    check(!wpDraft.content?.raw?.includes("<script>alert"), "Raw HTML in content was escaped");
    check((await db.page.findUniqueOrThrow({ where: { id: page.id } })).status === "APPROVED", "Page stays APPROVED after a draft");

    // 3. Lost response: forget the post ID; the retry must adopt the same post.
    await db.page.update({ where: { id: page.id }, data: { externalId: null } });
    const live = await publish("publish");
    check(live.postId === draft.postId, "Retry adopted the existing post instead of creating a duplicate", `post ${live.postId}`);
    const sameSlug = await client.findBySlug("pages", doc.slug);
    check(sameSlug.length === 1, "Exactly one WordPress page with this slug");
    check(live.status === "publish", "Published", live.link);
    const finalPage = await db.page.findUniqueOrThrow({ where: { id: page.id } });
    check(finalPage.status === "PUBLISHED" && finalPage.publishedUrl === live.link && finalPage.externalId === String(live.postId), "Stored the post ID and published URL");

    // 4. The live page serves our content.
    const html = await fetch(live.link).then((r) => r.text());
    check(html.includes("Fast help") && html.includes("Burst pipes"), "Live page shows the content");

    // 5. Update the same post.
    const updated = await publish("publish");
    check(updated.postId === live.postId && (await client.findBySlug("pages", doc.slug)).length === 1, "Re-publishing updated the same post");

    // 6. A page we didn't create is never overwritten.
    const foreignSlug = `hand-written-${suffix}`;
    const raw = await WordPressClient.discover(WP_URL);
    const foreign = await new WordPressClient(raw.apiRoot, { username: WP_USER, applicationPassword: WP_APP_PASSWORD }).create("pages", { title: "Hand-written", slug: foreignSlug, content: "<p>Mine</p>", status: "draft" });
    await db.pageVersion.update({ where: { id: version.id }, data: { slug: foreignSlug } });
    await db.page.update({ where: { id: page.id }, data: { externalId: null } });
    const conflict = await publish("publish").then(() => null, (e: Error) => e);
    check(conflict?.name === "WordPressError" && /wasn't created by AI Growth Engine/.test(conflict.message), "Refused to overwrite a page it didn't create");
    check((await client.get("pages", foreign.id)).content?.raw === "<p>Mine</p>", "The other page is untouched");
  } finally {
    await db.organization.delete({ where: { id: org.id } });
    await db.$disconnect();
    console.log("Removed temporary data.");
  }
  console.log(failures ? `\n${failures} check(s) failed.` : "\nAll WordPress staging checks passed.");
  process.exitCode = failures ? 1 : 0;
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
