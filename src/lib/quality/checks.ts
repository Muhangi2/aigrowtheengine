import { buildFaqJsonLd, documentWordCount, findPlaceholders } from "@/lib/pages/document";
import { validateStructuredData } from "@/lib/schema/validate";
import { canonicalUrlFor, isOnSite, resolveCanonical, sameUrl } from "@/lib/seo/canonical";
import { detectClaims, detectResearchCitations } from "./claims";
import { containment, repeatedParagraphs, shingles } from "./similarity";
import {
  MARKDOWN_LINK,
  containsPhraseLoosely,
  documentText,
  hostOf,
  keywords,
  normalizeUrl,
  stripMarkdown,
  words,
} from "./text";
import type { CheckStatus, QualityCategory, QualityCheck, QualityInput } from "./types";

type Finding = { status: CheckStatus; message: string; suggestion?: string; details?: string[] };

function check(id: string, category: QualityCategory, label: string, findings: Finding[], passMessage: string): QualityCheck {
  const worst: CheckStatus = findings.some((f) => f.status === "fail") ? "fail" : findings.some((f) => f.status === "warn") ? "warn" : "pass";
  if (worst === "pass") return { id, category, label, status: "pass", message: passMessage };
  const relevant = findings.filter((f) => f.status === worst);
  const details = relevant.flatMap((f) => f.details ?? []);
  return {
    id,
    category,
    label,
    status: worst,
    message: relevant.map((f) => f.message).join(" "),
    suggestion: [...new Set(relevant.map((f) => f.suggestion).filter(Boolean))].join(" ") || undefined,
    ...(details.length ? { details: details.slice(0, 20) } : {}),
  };
}

const fail = (message: string, suggestion?: string, details?: string[]): Finding => ({ status: "fail", message, suggestion, details });
const warn = (message: string, suggestion?: string, details?: string[]): Finding => ({ status: "warn", message, suggestion, details });

// --- 1. Required content -------------------------------------------------------

export function checkRequiredFields({ document: d, page }: QualityInput): QualityCheck {
  const findings: Finding[] = [];
  const missing = [
    !d.seoTitle.trim() && "SEO title",
    !d.metaDescription.trim() && "meta description",
    !d.slug.trim() && "URL slug",
    !d.h1.trim() && "H1",
  ].filter(Boolean) as string[];
  if (missing.length) findings.push(fail(`Missing: ${missing.join(", ")}.`, "Fill in every required field."));
  if (d.sections.length === 0) findings.push(fail("The page has no content sections.", "Add the page's sections."));
  const empty = d.sections.filter((s) => !s.heading.trim() || !s.body.trim()).length;
  if (empty) findings.push(fail(`${empty} section(s) have an empty heading or body.`, "Complete or remove empty sections."));

  const wordCount = documentWordCount(d);
  const minWords = page.minWords ?? 300;
  if (wordCount < minWords * 0.6) {
    findings.push(fail(`Only about ${wordCount} words.`, `Expand the page towards at least ${minWords} words of useful content.`));
  } else if (wordCount < minWords) {
    findings.push(warn(`About ${wordCount} words, below the ${minWords}-word target.`, "Consider adding depth: examples, process, pricing context or FAQs."));
  }
  return check("required_fields", "content", "Required content", findings, `All required fields are present (about ${wordCount} words).`);
}

// --- 2–3. SEO title and meta description --------------------------------------

export function checkSeoTitle({ document: d, page }: QualityInput): QualityCheck {
  const title = d.seoTitle.trim();
  const n = title.length;
  const findings: Finding[] = [];
  if (n === 0) findings.push(fail("The SEO title is empty.", "Write a 50–60 character title."));
  else if (n > 70) findings.push(fail(`The SEO title is ${n} characters and will be cut off in search results.`, "Shorten it to 50–60 characters."));
  else if (n < 20) findings.push(fail(`The SEO title is only ${n} characters.`, "Make it descriptive: 50–60 characters with the main keyword."));
  else if (n > 60) findings.push(warn(`The SEO title is ${n} characters; it may be truncated.`, "Aim for 50–60 characters."));
  else if (n < 30) findings.push(warn(`The SEO title is short (${n} characters).`, "Aim for 50–60 characters."));
  if (page.primaryKeyword && title && !containsPhraseLoosely(title, page.primaryKeyword)) {
    findings.push(warn(`The SEO title doesn't contain the primary keyword "${page.primaryKeyword}".`, "Work the primary keyword into the title, ideally near the start."));
  }
  return check("seo_title", "seo", "SEO title", findings, `${n} characters, within the recommended range.`);
}

export function checkMetaDescription({ document: d }: QualityInput): QualityCheck {
  const n = d.metaDescription.trim().length;
  const findings: Finding[] = [];
  if (n === 0) findings.push(fail("The meta description is empty.", "Write 140–160 characters that summarise the page and invite a click."));
  else if (n > 180) findings.push(fail(`The meta description is ${n} characters and will be cut off.`, "Shorten it to 140–160 characters."));
  else if (n < 70) findings.push(fail(`The meta description is only ${n} characters.`, "Expand it to 140–160 characters."));
  else if (n > 160) findings.push(warn(`The meta description is ${n} characters; it may be truncated.`, "Aim for 140–160 characters."));
  else if (n < 120) findings.push(warn(`The meta description is short (${n} characters).`, "Aim for 140–160 characters."));
  if (n > 0 && d.metaDescription.trim().toLowerCase() === d.seoTitle.trim().toLowerCase()) {
    findings.push(warn("The meta description repeats the title.", "Describe the page's value instead of repeating the title."));
  }
  return check("meta_description", "seo", "Meta description", findings, `${n} characters, within the recommended range.`);
}

// --- 4. URL slug -------------------------------------------------------------------

export function checkSlug({ document: d, page }: QualityInput): QualityCheck {
  const slug = d.slug.trim();
  const findings: Finding[] = [];
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
    findings.push(fail(`"${slug}" isn't a valid slug.`, "Use lowercase letters, numbers and single hyphens, e.g. emergency-plumbing-austin."));
  } else {
    const parts = slug.split("-");
    if (slug.length > 75) findings.push(fail(`The slug is ${slug.length} characters.`, "Keep slugs under 60 characters."));
    else if (slug.length > 60 || parts.length > 8) findings.push(warn("The slug is long.", "Shorter slugs (3–6 words) are easier to share and read."));
    const repeated = parts.filter((p, i) => parts.indexOf(p) !== i && p.length > 2);
    if (repeated.length) findings.push(warn(`The slug repeats words (${[...new Set(repeated)].join(", ")}).`, "Remove repeated words from the slug."));
    if (page.primaryKeyword && !keywords(page.primaryKeyword).some((w) => parts.includes(w))) {
      findings.push(warn("The slug doesn't contain any word of the primary keyword.", "Base the slug on the primary keyword."));
    }
  }
  return check("url_slug", "seo", "URL slug", findings, `"/${slug}" is well formed.`);
}

// --- 5. Heading structure ---------------------------------------------------------

export function checkHeadings({ document: d, page }: QualityInput): QualityCheck {
  const findings: Finding[] = [];
  const bodies = [...d.sections.map((s) => s.body), ...d.faqs.map((f) => f.answer)];
  const embedded = bodies.flatMap((b) => b.match(/^\s{0,3}#{1,6}\s+.+$/gm) ?? []);
  if (embedded.length) {
    findings.push(fail(`${embedded.length} heading(s) are written inside section text.`, "Move headings into their own section so the page has a single H1 and a clean outline.", embedded.map((h) => h.trim()).slice(0, 5)));
  }
  if (d.sections[0]?.level === "h3") {
    findings.push(fail("The first section is an H3, skipping H2.", "Start the outline with an H2."));
  }
  const headings = d.sections.map((s) => s.heading.trim().toLowerCase()).filter(Boolean);
  const duplicates = headings.filter((h, i) => headings.indexOf(h) !== i);
  if (duplicates.length) findings.push(warn(`Duplicate headings: ${[...new Set(duplicates)].join(", ")}.`, "Give each section a distinct heading."));
  if (d.h1.trim().toLowerCase() && headings.includes(d.h1.trim().toLowerCase())) {
    findings.push(warn("A section heading repeats the H1.", "Use section headings for subtopics."));
  }
  const long = d.sections.filter((s) => s.heading.length > 80).length;
  if (long) findings.push(warn(`${long} heading(s) are over 80 characters.`, "Keep headings short and scannable."));
  if (d.sections.filter((s) => s.level === "h2").length < 2 && d.sections.length >= 2) {
    findings.push(warn("The page has fewer than two H2 sections.", "Organise the content under at least two H2 headings."));
  }
  if (page.primaryKeyword && d.h1.trim() && !containsPhraseLoosely(d.h1, page.primaryKeyword)) {
    findings.push(warn(`The H1 doesn't contain the primary keyword "${page.primaryKeyword}".`, "Include the primary keyword (or a close variant) in the H1."));
  }
  return check("heading_structure", "structure", "Heading structure", findings, `One H1 and ${d.sections.length} well-ordered sections.`);
}

// --- 6. Canonical URL ------------------------------------------------------------------

export { canonicalUrlFor };

export function checkCanonical({ document: d, website, page, otherPages, knownUrls }: QualityInput): QualityCheck {
  const findings: Finding[] = [];
  const canonical = canonicalUrlFor(website.baseUrl, d.slug);
  let url: URL | null = null;
  try {
    url = new URL(canonical);
  } catch {
    findings.push(fail(`The canonical URL "${canonical}" isn't a valid URL.`, "Fix the slug or the website's base URL."));
  }
  if (url) {
    const host = url.hostname.replace(/^www\./, "");
    if (host !== website.domain) findings.push(fail(`The canonical URL points to ${host}, not ${website.domain}.`, "Check the website's base URL."));
    if (url.protocol !== "https:") findings.push(warn("The canonical URL uses http.", "Use https for the website's base URL."));
    if (url.search || url.hash) findings.push(fail("The canonical URL contains a query string or fragment.", "Canonical URLs should be clean paths."));
    if (url.pathname.includes("//")) findings.push(fail("The canonical URL has a double slash.", "Fix the base URL or slug."));
  }
  const clash = otherPages.find((p) => p.slug && p.slug === d.slug.trim());
  if (clash) {
    findings.push(fail(`Another page ("${clash.title}") already uses the URL /${d.slug}.`, "Choose a unique slug so each page has its own canonical URL."));
  }

  // A canonical override: this page defers to another URL.
  const selfUrl = page.url ?? canonical;
  const resolved = resolveCanonical(selfUrl, page.canonicalUrl);
  if (!resolved.isSelf) {
    if (!isOnSite(resolved.url, website.domain)) {
      findings.push(fail(`The canonical URL points to another website (${resolved.url}).`, "Point the canonical at a page on this website, or clear it."));
    }
    const target = otherPages.find((p) => p.url && sameUrl(p.url, resolved.url));
    const targetCanonical = target?.canonicalUrl && target.url && !sameUrl(target.canonicalUrl, target.url) ? target.canonicalUrl : null;
    if (target && targetCanonical && sameUrl(targetCanonical, selfUrl)) {
      findings.push(fail(`This page and "${target.title}" point their canonicals at each other.`, "Pick one page as the original: clear the canonical on that one."));
    } else if (target && targetCanonical) {
      findings.push(fail(`The canonical target "${target.title}" itself points to ${targetCanonical}, making a chain.`, `Point this page straight at ${targetCanonical}.`));
    } else if (!target && !knownUrls.some((k) => sameUrl(k.url, resolved.url)) && !sameUrl(resolved.url, website.baseUrl)) {
      findings.push(warn(`The canonical URL ${resolved.url} isn't a page we know exists on the site.`, "Check the URL works and returns the original content."));
    }
  }
  const passMessage = resolved.isSelf ? `${selfUrl}` : `Points to ${resolved.url}: search engines will index that URL instead of this page.`;
  return check("canonical_url", "technical", "Canonical URL", findings, passMessage);
}

// --- 7. JSON-LD ----------------------------------------------------------------------------

export function checkJsonLd({ document: d, website, structuredData }: QualityInput): QualityCheck {
  const issues = validateStructuredData(structuredData, { domain: website.domain, faqs: d.faqs });
  const findings: Finding[] = issues.map((i) => (i.severity === "fail" ? fail(i.message, i.suggestion) : warn(i.message, i.suggestion)));
  if (d.faqs.length > 0 && !structuredData.some((s) => (s.jsonLd["@type"] ?? s.type) === "FAQPage")) {
    findings.push(warn("The page has FAQs but no FAQPage structured data.", "Save the page in the editor to generate FAQPage markup from the FAQs."));
  }
  if (structuredData.length === 0 && d.faqs.length === 0) {
    findings.push(warn("The page has no structured data.", "Add Service or LocalBusiness markup where it applies."));
  }
  const types = [...new Set(structuredData.map((s) => String(s.jsonLd["@type"] ?? s.type)))];
  return check("json_ld", "technical", "Structured data (JSON-LD)", findings, `${structuredData.length} valid JSON-LD block(s)${types.length ? `: ${types.join(", ")}` : ""}.`);
}

// --- 8. Required business information ---------------------------------------------------

export function checkBusinessInformation({ document: d, website, page }: QualityInput): QualityCheck {
  const findings: Finding[] = [];
  const placeholders = findPlaceholders(d);
  if (placeholders.length) {
    findings.push(fail(`${placeholders.length} placeholder(s) still need real information.`, "Replace every [ADD: …] with a confirmed fact, and add it to the website's approved facts.", [...new Set(placeholders)]));
  }
  const text = documentText(d);
  const titleAndH1 = `${d.seoTitle} ${d.h1}`;
  const inputs = page.templateInputs ?? {};
  const str = (k: string) => (typeof inputs[k] === "string" ? (inputs[k] as string) : "");

  if (page.templateKey === "service-location") {
    if (str("location") && !containsPhraseLoosely(titleAndH1, str("location"))) {
      findings.push(fail(`The location "${str("location")}" isn't in the title or H1.`, "A local page must name its location in the title and H1."));
    }
    if (str("service") && !containsPhraseLoosely(text, str("service"))) {
      findings.push(fail(`The service "${str("service")}" isn't mentioned.`, "Describe the service the page is about."));
    }
    const locationWord = keywords(str("location"))[0];
    if (locationWord && words(text).filter((w) => w === locationWord).length < 3) {
      findings.push(warn(`The location is mentioned fewer than 3 times.`, "Add genuinely local detail: areas served, local context, directions."));
    }
  }
  if (page.templateKey === "comparison" && Array.isArray(inputs.alternatives)) {
    const missing = (inputs.alternatives as string[]).filter((a) => !containsPhraseLoosely(text, a));
    if (missing.length) findings.push(fail(`Alternatives not discussed: ${missing.join(", ")}.`, "Cover every option being compared."));
  }
  if (page.templateKey === "use-case" && str("useCase") && !containsPhraseLoosely(text, str("useCase"))) {
    findings.push(warn(`The use case "${str("useCase")}" isn't mentioned explicitly.`, "Name the use case so readers know they're in the right place."));
  }
  if (website.name && !containsPhraseLoosely(text, website.name) && !containsPhraseLoosely(text, website.domain.split(".")[0])) {
    findings.push(warn(`The business name "${website.name}" doesn't appear on the page.`, "Mention the business by name, e.g. in the introduction or call to action."));
  }
  return check("business_information", "business", "Required business information", findings, "No placeholders, and the page covers its required topics.");
}

// --- 9. Duplicate content ---------------------------------------------------------------

export function checkDuplicates({ document: d, website, page, otherPages }: QualityInput): QualityCheck {
  const findings: Finding[] = [];
  const mine = shingles(documentText(d));
  const similar: { title: string; score: number }[] = [];
  const selfUrl = page.url ?? canonicalUrlFor(website.baseUrl, d.slug);
  const myCanonical = resolveCanonical(selfUrl, page.canonicalUrl);
  // Two pages already consolidated by a canonical (either direction) are an intended duplicate.
  const consolidated = (other: QualityInput["otherPages"][number]) =>
    Boolean(
      (other.url && !myCanonical.isSelf && sameUrl(myCanonical.url, other.url)) ||
        (other.url && other.canonicalUrl && !sameUrl(other.canonicalUrl, other.url) && sameUrl(other.canonicalUrl, selfUrl)),
    );
  for (const other of otherPages) {
    const score = containment(mine, shingles(other.text));
    if (score >= 0.45 && !consolidated(other)) similar.push({ title: other.title, score });
    if (other.seoTitle && other.seoTitle.trim().toLowerCase() === d.seoTitle.trim().toLowerCase()) {
      findings.push(fail(`"${other.title}" has the same SEO title.`, "Give each page a unique title."));
    }
    if (other.metaDescription && other.metaDescription.trim().toLowerCase() === d.metaDescription.trim().toLowerCase()) {
      findings.push(warn(`"${other.title}" has the same meta description.`, "Write a unique meta description."));
    }
  }
  similar.sort((a, b) => b.score - a.score);
  const details = similar.map((s) => `${Math.round(s.score * 100)}% overlap with "${s.title}"`);
  if (similar.some((s) => s.score >= 0.75)) {
    findings.push(
      fail(
        "This page is a near-duplicate of another page on the site.",
        "Rewrite it with substantially unique content, or, if both pages must exist, point this page's canonical URL at the original. Pages that only swap a place or service name can be treated as doorway pages.",
        details,
      ),
    );
  } else if (similar.length) {
    findings.push(warn("This page overlaps heavily with another page on the site.", "Make the overlapping passages specific to this page's topic.", details));
  }
  const repeats = repeatedParagraphs(d.sections.flatMap((s) => s.body.split(/\n\s*\n/)).map(stripMarkdown));
  if (repeats.length) findings.push(warn("Some paragraphs are repeated within the page.", "Remove repeated paragraphs.", repeats));
  return check("duplicate_content", "originality", "Duplicate content", findings, otherPages.length ? `No significant overlap with ${otherPages.length} other page(s).` : "No other pages on this website to compare with.");
}

// --- 10. Internal links ------------------------------------------------------------------

const GENERIC_ANCHORS = new Set(["click here", "here", "read more", "learn more", "this page", "more", "link", "this"]);

export function checkInternalLinks({ document: d, website, internalLinks, knownUrls }: QualityInput): QualityCheck {
  const findings: Finding[] = [];
  const canonical = normalizeUrl(canonicalUrlFor(website.baseUrl, d.slug));
  const known = new Map(knownUrls.map((k) => [normalizeUrl(k.url), k.title]));
  known.set(normalizeUrl(website.baseUrl), website.name);

  const bodyLinks = [...d.sections, ...d.faqs.map((f) => ({ body: f.answer }))].flatMap((s) =>
    [...s.body.matchAll(MARKDOWN_LINK)].map((m) => ({ anchorText: m[1], targetUrl: m[2] })),
  );
  const internalBodyLinks = bodyLinks.filter((l) => hostOf(l.targetUrl) === website.domain || l.targetUrl.startsWith("/"));
  const all = [...internalLinks, ...internalBodyLinks].map((l) => ({
    ...l,
    targetUrl: l.targetUrl.startsWith("/") ? `${website.baseUrl}${l.targetUrl}` : l.targetUrl,
  }));

  const external = internalLinks.filter((l) => hostOf(l.targetUrl) !== website.domain);
  if (external.length) findings.push(fail(`${external.length} suggested internal link(s) point to another website.`, "Internal links must stay on the client's site.", external.map((l) => l.targetUrl)));

  const selfLinks = all.filter((l) => normalizeUrl(l.targetUrl) === canonical);
  if (selfLinks.length) findings.push(fail("The page links to itself.", "Remove links to the page's own URL."));

  const unknown = all.filter((l) => hostOf(l.targetUrl) === website.domain && !known.has(normalizeUrl(l.targetUrl)) && normalizeUrl(l.targetUrl) !== canonical);
  if (unknown.length) findings.push(warn(`${unknown.length} link(s) go to pages we don't know exist.`, "Check these URLs work, or link to published pages instead.", unknown.map((l) => l.targetUrl)));

  const generic = all.filter((l) => GENERIC_ANCHORS.has(l.anchorText.trim().toLowerCase()));
  if (generic.length) findings.push(warn(`${generic.length} link(s) use generic anchor text.`, "Use descriptive anchor text that says what the target page is about.", generic.map((l) => `"${l.anchorText}"`)));

  const irrelevant = all.filter((l) => {
    const title = known.get(normalizeUrl(l.targetUrl));
    if (!title || GENERIC_ANCHORS.has(l.anchorText.trim().toLowerCase())) return false;
    const target = new Set([...keywords(title), ...keywords(l.targetUrl.replace(/[-/]/g, " "))]);
    return !keywords(l.anchorText).some((w) => target.has(w));
  });
  if (irrelevant.length) {
    findings.push(warn(`${irrelevant.length} link(s) have anchor text unrelated to the target page.`, "Make anchor text describe the page it links to.", irrelevant.map((l) => `"${l.anchorText}" → ${l.targetUrl}`)));
  }

  const targets = all.map((l) => normalizeUrl(l.targetUrl));
  if (new Set(targets).size < targets.length) findings.push(warn("Some pages are linked more than once.", "Link to each page once."));

  if (all.length === 0) {
    findings.push(warn("The page has no internal links.", knownUrls.length ? "Link to 2–5 related pages on the site." : "Add internal links once related pages are published."));
  } else if (all.length > 15) {
    findings.push(warn(`${all.length} internal links is a lot for one page.`, "Keep the most relevant links."));
  }
  return check("internal_links", "links", "Internal links", findings, `${all.length} relevant internal link(s).`);
}

// --- 11. Unsupported claims -----------------------------------------------------------

export function checkClaims({ document: d, website, structuredData }: QualityInput): QualityCheck {
  const facts = [...website.approvedFacts, website.businessDescription ?? ""].join("\n");
  // JSON-LD values count too: an invented phone number in markup is still invented.
  const markupText = structuredData.map((s) => JSON.stringify(s.jsonLd)).join("\n").replace(/"https?:[^"]*"/g, '""');
  const text = `${d.seoTitle}\n${d.metaDescription}\n${documentText(d)}\n${markupText}`;
  const claims = detectClaims(text, facts).filter((c) => !c.supported);

  const findings: Finding[] = [];
  const hard = claims.filter((c) => c.severity === "fail");
  const soft = claims.filter((c) => c.severity === "warn");
  if (hard.length) {
    findings.push(fail(`${hard.length} specific claim(s) aren't backed by the approved facts.`, "Confirm each one and add it to the website's approved facts, or remove it.", hard.map((c) => `${c.kind.replace("_", " ")}: ${c.text}`)));
  }
  if (soft.length) {
    findings.push(warn(`${soft.length} marketing claim(s) can't be verified from the approved facts.`, "Make sure the business can stand behind these, or soften the wording.", soft.map((c) => `${c.kind}: ${c.text}`)));
  }
  return check("unsupported_claims", "accuracy", "Unsupported claims", findings, "No unsupported specific claims detected (pattern-based check).");
}

// --- 12. Research references ------------------------------------------------------------

export function checkResearchReferences({ document: d, page, sources }: QualityInput): QualityCheck {
  const findings: Finding[] = [];
  const text = documentText(d);
  const citations = detectResearchCitations(text);
  const invalid = sources.filter((s) => !/^https:\/\//.test(s.url));
  if (invalid.length) findings.push(fail(`${invalid.length} source(s) aren't valid https links.`, "Use full https URLs for sources.", invalid.map((s) => s.url)));

  if (citations.length && sources.length === 0) {
    findings.push(fail("The page cites research or statistics without a source.", "Add the sources, or remove the research claims.", citations));
  }
  if (page.templateKey === "comparison" && sources.length === 0) {
    findings.push(warn("Comparison pages should reference sources for claims about alternatives.", "Add sources (pricing pages, specifications, reviews) for the alternatives."));
  }
  return check(
    "research_references",
    "research",
    "Research references",
    findings,
    sources.length ? `${sources.length} source(s) referenced.` : "No research claims that need a source.",
  );
}

/** FAQPage markup that matches the visible FAQs (for suggestions). */
export const expectedFaqJsonLd = buildFaqJsonLd;
