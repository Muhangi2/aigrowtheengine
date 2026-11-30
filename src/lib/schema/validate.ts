import type { PageFaq } from "@/lib/pages/document";

/**
 * Validates JSON-LD blocks against the rules that matter for search
 * engines: schema.org context, required properties per type, no empty
 * values, URLs that stay on the website, breadcrumb order, and FAQ markup
 * that matches the visible FAQs. Pure and deterministic.
 *
 * "fail" means the markup is wrong (invalid, misleading or off-site).
 * "warn" means it's valid but won't qualify for rich results as it stands.
 */

export type SchemaIssue = { severity: "fail" | "warn"; type: string; message: string; suggestion: string };

export type SchemaValidationContext = {
  /** The website's domain (no www.), for checking URLs stay on the site. */
  domain: string;
  faqs: PageFaq[];
};

type Block = { type: string; jsonLd: Record<string, unknown> };

const REQUIRED: Record<string, string[]> = {
  Organization: ["name", "url"],
  WebSite: ["name", "url"],
  WebPage: ["name", "url"],
  Service: ["name"],
  LocalBusiness: ["name"],
  Product: ["name"],
  Article: ["headline"],
  BreadcrumbList: ["itemListElement"],
  FAQPage: ["mainEntity"],
};

/** Properties Google needs before the type is eligible for rich results. */
const RICH_RESULT_NEEDS: Record<string, { anyOf: string[]; why: string }[]> = {
  LocalBusiness: [{ anyOf: ["address"], why: "an address" }],
  Product: [{ anyOf: ["offers", "review", "aggregateRating"], why: "offers, a review or a rating" }],
  Article: [
    { anyOf: ["author"], why: "an author" },
    { anyOf: ["datePublished"], why: "a publication date" },
  ],
};

/** Properties whose value is a URL on the website. sameAs is meant to point elsewhere, so it isn't here. */
const SITE_URL_PROPS = new Set(["url", "item", "@id"]);

export function validateStructuredData(blocks: Block[], context: SchemaValidationContext): SchemaIssue[] {
  const issues: SchemaIssue[] = [];
  const push = (severity: SchemaIssue["severity"], type: string, message: string, suggestion: string) => issues.push({ severity, type, message, suggestion });
  const seen = new Map<string, number>();

  for (const block of blocks) {
    const ld = block.jsonLd;
    const type = typeof ld["@type"] === "string" ? (ld["@type"] as string) : block.type;
    seen.set(type, (seen.get(type) ?? 0) + 1);

    if (ld["@context"] !== "https://schema.org" && ld["@context"] !== "http://schema.org") {
      push("fail", type, `${type}: "@context" must be https://schema.org.`, "Set @context to https://schema.org.");
    }
    if (!ld["@type"]) push("fail", type, `${block.type}: missing "@type".`, "Every JSON-LD block needs an @type.");

    const missing = (REQUIRED[type] ?? []).filter((prop) => isEmpty(ld[prop]));
    if (missing.length) push("fail", type, `${type}: missing ${missing.join(", ")}.`, `Add the required ${type} properties.`);

    for (const need of RICH_RESULT_NEEDS[type] ?? []) {
      if (need.anyOf.every((prop) => isEmpty(ld[prop]))) {
        push("warn", type, `${type} markup has no ${need.why}, so it won't qualify for rich results.`, `Add ${need.why} from the business's approved facts, or remove the ${type} block.`);
      }
    }

    const empties = emptyPaths(ld);
    if (empties.length) push("fail", type, `${type}: empty values at ${empties.slice(0, 5).join(", ")}.`, "Remove properties you don't have a value for instead of leaving them empty.");

    const offSite = urlsOffSite(ld, context.domain);
    if (offSite.length) push("fail", type, `${type}: URLs point outside ${context.domain} (${offSite.slice(0, 3).join(", ")}).`, "Page, item and @id URLs must be on the website's own domain.");

    if (type === "BreadcrumbList" && Array.isArray(ld.itemListElement)) {
      const items = ld.itemListElement as { position?: unknown; name?: unknown; item?: unknown }[];
      const ordered = items.every((it, i) => it?.position === i + 1);
      if (!ordered) push("fail", type, "BreadcrumbList positions must run 1, 2, 3… in order.", "Number the breadcrumb items from 1.");
      if (items.some((it) => isEmpty(it?.name))) push("fail", type, "A breadcrumb item has no name.", "Give every breadcrumb item a name.");
      if (items.slice(0, -1).some((it) => isEmpty(it?.item))) push("fail", type, "A breadcrumb item (other than the last) has no URL.", "Every breadcrumb item except the current page needs a URL.");
    }

    if (type === "FAQPage" && Array.isArray(ld.mainEntity)) {
      // Google requires FAQ markup to match questions visible on the page.
      const visible = new Set(context.faqs.map((f) => f.question.trim().toLowerCase()));
      const questions = ld.mainEntity as { name?: unknown; acceptedAnswer?: { text?: unknown } }[];
      const notVisible = questions.map((q) => String(q?.name ?? "").trim().toLowerCase()).filter((q) => q && !visible.has(q));
      if (notVisible.length) push("fail", type, "FAQPage markup includes questions that aren't on the page.", "Rebuild the FAQ markup from the visible FAQs (saving the page in the editor does this).");
      const noAnswer = questions.filter((q) => !q?.acceptedAnswer?.text).length;
      if (noAnswer) push("fail", type, `${noAnswer} FAQ question(s) in the markup have no answer.`, "Each Question needs acceptedAnswer.text.");
    }
  }

  for (const [type, count] of seen) {
    if (count > 1) push("warn", type, `There are ${count} ${type} blocks.`, `Keep one ${type} block per page.`);
  }
  return issues;
}

function isEmpty(value: unknown): boolean {
  return value === undefined || value === null || (typeof value === "string" && !value.trim()) || (Array.isArray(value) && value.length === 0);
}

/** Paths to empty strings, nulls or empty arrays, e.g. "provider.name". */
function emptyPaths(value: unknown, path = ""): string[] {
  if (Array.isArray(value)) {
    if (value.length === 0 && path) return [path];
    return value.flatMap((v, i) => emptyPaths(v, `${path}[${i}]`));
  }
  if (value && typeof value === "object") {
    return Object.entries(value).flatMap(([k, v]) => emptyPaths(v, path ? `${path}.${k}` : k));
  }
  if (value === null || (typeof value === "string" && !value.trim())) return [path];
  return [];
}

function urlsOffSite(value: unknown, domain: string, key = ""): string[] {
  if (Array.isArray(value)) return value.flatMap((v) => urlsOffSite(v, domain, key));
  if (value && typeof value === "object") return Object.entries(value).flatMap(([k, v]) => urlsOffSite(v, domain, k));
  if (typeof value !== "string" || !SITE_URL_PROPS.has(key) || !/^https?:\/\//i.test(value)) return [];
  try {
    const host = new URL(value).hostname.toLowerCase().replace(/^www\./, "");
    return host === domain || host.endsWith(`.${domain}`) ? [] : [value];
  } catch {
    return [value];
  }
}
