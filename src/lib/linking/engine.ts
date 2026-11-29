import type { PageDocument } from "@/lib/pages/document";
import { documentWordCount } from "@/lib/pages/document";
import { hostOf, keywords, normalizeUrl } from "@/lib/quality/text";

/**
 * Internal linking engine. Pure and deterministic: given a page and the
 * other pages on the same website, it proposes links with anchor text and a
 * placement, explains why, and applies the limits below. Nothing is inserted
 * here; people choose which suggestions to apply.
 *
 * Relevance (0–1), from code-based signals only:
 *   +0.45  the source already mentions the target's keyword or topic phrase
 *   +0.40  × topical similarity (TF-IDF cosine over the site's pages)
 *   +0.20  × keyword overlap between the two pages
 *   +0.15  template relationship (same service elsewhere / other service here)
 *   +0.10  suggested by the AI during generation
 * Suggestions below MIN_SCORE are dropped as irrelevant.
 *
 * Limits: a link budget by length (existing links count against it), one
 * link per target, at most one new link per paragraph and two per section.
 */

export const MIN_SCORE = 0.3;
export const MAX_LINKS_PER_SECTION = 2;
const GENERIC_ANCHORS = new Set(["click here", "here", "read more", "learn more", "this page", "more", "link", "this", "our services", "find out more"]);

/** How many internal links a page of this length should have in total. */
export function maxInternalLinks(wordCount: number): number {
  return Math.max(2, Math.min(8, Math.round(wordCount / 250)));
}

export type LinkablePage = {
  id: string;
  websiteId: string;
  title: string;
  h1: string;
  /** Live URL; null if the page isn't published (linking to it would break). */
  url: string | null;
  slug: string | null;
  primaryKeyword: string | null;
  keywords: string[];
  templateKey: string | null;
  templateInputs: Record<string, unknown> | null;
  /** Plain text of the current version, for similarity. */
  text: string;
};

export type SourcePage = LinkablePage & {
  document: PageDocument;
  baseUrl: string;
  /** Targets the AI suggested during generation. */
  aiSuggestedUrls?: string[];
};

export type ExistingLink = { url: string; anchorText: string; sectionIndex: number; targetPageId: string | null };

export type LinkSuggestion = {
  targetPageId: string;
  anchorText: string;
  /** Where the anchor was found; null if the text doesn't mention it yet. */
  sectionIndex: number | null;
  context: string | null;
  score: number;
  reasons: string[];
  /** Can be inserted now: the target is live and the anchor was found in the text. */
  linkable: boolean;
};

export type LinkPlan = {
  suggestions: LinkSuggestion[];
  existing: ExistingLink[];
  limit: { max: number; existing: number; remaining: number };
};

// --- text helpers ----------------------------------------------------------------

const MARKDOWN_LINK = /\[([^\]]+)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The text with links, placeholders and inline code blanked out (same length), so they're never used as anchors. */
function maskUnlinkable(body: string): string {
  const blank = (m: string) => "\u0000".repeat(m.length);
  return body
    .replace(MARKDOWN_LINK, blank)
    .replace(/\[ADD:[^\]]*\]/g, blank)
    .replace(/`[^`]*`/g, blank)
    .replace(/^\s{0,3}#{1,6}\s.*$/gm, blank);
}

function paragraphRanges(body: string): [number, number][] {
  const ranges: [number, number][] = [];
  const re = /\n\s*\n/g;
  let start = 0;
  for (let m = re.exec(body); m; m = re.exec(body)) {
    ranges.push([start, m.index]);
    start = m.index + m[0].length;
  }
  ranges.push([start, body.length]);
  return ranges;
}

function sentenceAround(body: string, start: number, end: number): string {
  const before = body.lastIndexOf(".", start);
  const nl = body.lastIndexOf("\n", start);
  const from = Math.max(before, nl) + 1;
  const stops = [body.indexOf(".", end), body.indexOf("\n", end)].filter((i) => i !== -1);
  const to = stops.length ? Math.min(...stops) + 1 : body.length;
  return body.slice(from, to).replace(/\s+/g, " ").trim().slice(0, 240);
}

// --- similarity ---------------------------------------------------------------------

function termFrequencies(text: string): Map<string, number> {
  const tf = new Map<string, number>();
  for (const w of keywords(text)) tf.set(w, (tf.get(w) ?? 0) + 1);
  return tf;
}

export function inverseDocumentFrequencies(texts: string[]): Map<string, number> {
  const df = new Map<string, number>();
  for (const text of texts) for (const w of new Set(keywords(text))) df.set(w, (df.get(w) ?? 0) + 1);
  const idf = new Map<string, number>();
  for (const [w, n] of df) idf.set(w, Math.log((1 + texts.length) / (1 + n)) + 1);
  return idf;
}

export function tfidfCosine(a: string, b: string, idf: Map<string, number>): number {
  const va = termFrequencies(a);
  const vb = termFrequencies(b);
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (const [w, f] of va) {
    const x = f * (idf.get(w) ?? 1);
    na += x * x;
    const g = vb.get(w);
    if (g) dot += x * g * (idf.get(w) ?? 1);
  }
  for (const [w, g] of vb) {
    const y = g * (idf.get(w) ?? 1);
    nb += y * y;
  }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

const str = (inputs: Record<string, unknown> | null, key: string) => (typeof inputs?.[key] === "string" ? (inputs[key] as string).trim() : "");

/** Anchor text candidates for linking *to* a target, best first. */
export function anchorPhrases(target: LinkablePage, source: LinkablePage): string[] {
  const phrases: string[] = [];
  const service = str(target.templateInputs, "service");
  const location = str(target.templateInputs, "location");
  const sameService = target.templateKey === "service-location" && source.templateKey === "service-location" && service.toLowerCase() === str(source.templateInputs, "service").toLowerCase();
  const sameLocation = target.templateKey === "service-location" && source.templateKey === "service-location" && location.toLowerCase() === str(source.templateInputs, "location").toLowerCase();

  if (target.primaryKeyword) phrases.push(target.primaryKeyword);
  if (service && location) phrases.push(`${service} in ${location}`, `${location} ${service}`, `${service} ${location}`);
  // Siblings: the distinguishing part is the anchor ("Round Rock" → plumbing in Round Rock).
  if (sameService && location) phrases.push(location.split(",")[0]);
  if (sameLocation && service) phrases.push(service);
  if (target.templateKey === "comparison") {
    const alternatives = Array.isArray(target.templateInputs?.alternatives) ? (target.templateInputs!.alternatives as string[]) : [];
    const subject = str(target.templateInputs, "subject");
    for (const alt of alternatives) phrases.push(`${subject} vs ${alt}`, `${subject} or ${alt}`);
  }
  if (target.templateKey === "use-case") phrases.push(str(target.templateInputs, "useCase"));
  phrases.push(target.h1, target.title, ...target.keywords.slice(0, 5));

  const seen = new Set<string>();
  return phrases
    .map((p) => p.trim().replace(/\s+/g, " "))
    .filter((p) => {
      const key = p.toLowerCase();
      if (!p || seen.has(key) || GENERIC_ANCHORS.has(key)) return false;
      seen.add(key);
      // Single words only when they're a place name (e.g. a sibling's location).
      const wordCount = p.split(" ").length;
      return wordCount >= 2 || (sameService && key === location.split(",")[0].toLowerCase() && p.length >= 4);
    })
    .sort((a, b) => b.length - a.length);
}

type Placement = { sectionIndex: number; paragraph: number; start: number; end: number; text: string; context: string };

/** Finds the first usable mention of one of the phrases in the source body text. */
export function findAnchor(
  doc: Pick<PageDocument, "sections">,
  phrases: string[],
  used: { sections: Map<number, number>; paragraphs: Set<string>; anchors: Set<string> },
): Placement | null {
  for (const phrase of phrases) {
    if (used.anchors.has(phrase.toLowerCase())) continue;
    const re = new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegex(phrase)}(?![\\p{L}\\p{N}])`, "giu");
    for (const [sectionIndex, section] of doc.sections.entries()) {
      if ((used.sections.get(sectionIndex) ?? 0) >= MAX_LINKS_PER_SECTION) continue;
      const masked = maskUnlinkable(section.body);
      const paragraphs = paragraphRanges(section.body);
      for (const m of masked.matchAll(re)) {
        const start = m.index ?? 0;
        const paragraph = paragraphs.findIndex(([a, b]) => start >= a && start < b);
        if (used.paragraphs.has(`${sectionIndex}:${paragraph}`)) continue;
        const end = start + m[0].length;
        return { sectionIndex, paragraph, start, end, text: section.body.slice(start, end), context: sentenceAround(section.body, start, end) };
      }
    }
  }
  return null;
}

/** Internal links already in the page's text, matched to pages where possible. */
export function extractExistingLinks(doc: Pick<PageDocument, "sections" | "faqs">, baseUrl: string, pages: LinkablePage[]): ExistingLink[] {
  const siteHost = hostOf(baseUrl);
  const byUrl = new Map(pages.filter((p) => p.url).map((p) => [normalizeUrl(p.url!), p.id]));
  const bySlug = new Map(pages.filter((p) => p.slug).map((p) => [p.slug!, p.id]));
  const links: ExistingLink[] = [];
  const bodies = [...doc.sections.map((s, i) => [s.body, i] as const), ...doc.faqs.map((f) => [f.answer, -1] as const)];
  for (const [body, sectionIndex] of bodies) {
    for (const m of body.matchAll(MARKDOWN_LINK)) {
      const raw = m[2];
      const absolute = raw.startsWith("/") ? `${baseUrl.replace(/\/+$/, "")}${raw}` : raw;
      if (hostOf(absolute) !== siteHost) continue;
      const slug = new URL(absolute).pathname.replace(/^\/+|\/+$/g, "").split("/").pop() ?? "";
      links.push({ url: absolute, anchorText: m[1], sectionIndex, targetPageId: byUrl.get(normalizeUrl(absolute)) ?? bySlug.get(slug) ?? null });
    }
  }
  return links;
}

function relevance(source: SourcePage, target: LinkablePage, idf: Map<string, number>): { score: number; reasons: string[] } {
  const reasons: string[] = [];
  let score = 0;
  const sourceText = source.text.toLowerCase();

  const mention = anchorPhrases(target, source).find((p) => new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegex(p.toLowerCase())}(?![\\p{L}\\p{N}])`, "u").test(sourceText));
  if (mention) {
    score += 0.45;
    reasons.push(`Mentions "${mention}"`);
  }

  const cosine = tfidfCosine(source.text, target.text, idf);
  score += 0.4 * cosine;
  if (cosine >= 0.2) reasons.push(`Similar topic (${Math.round(cosine * 100)}% match)`);

  const a = new Set([source.primaryKeyword, ...source.keywords].filter(Boolean).flatMap((k) => keywords(k!)));
  const b = new Set([target.primaryKeyword, ...target.keywords].filter(Boolean).flatMap((k) => keywords(k!)));
  const shared = [...a].filter((w) => b.has(w));
  const jaccard = a.size + b.size ? shared.length / new Set([...a, ...b]).size : 0;
  score += 0.2 * jaccard;
  if (shared.length) reasons.push(`Shared keywords: ${shared.slice(0, 4).join(", ")}`);

  if (source.templateKey === "service-location" && target.templateKey === "service-location") {
    const [ss, sl, ts, tl] = [str(source.templateInputs, "service"), str(source.templateInputs, "location"), str(target.templateInputs, "service"), str(target.templateInputs, "location")].map((v) => v.toLowerCase());
    if (ss && ss === ts && sl !== tl) {
      score += 0.15;
      reasons.push("Same service in another location");
    } else if (sl && sl === tl && ss !== ts) {
      score += 0.15;
      reasons.push("Another service in the same location");
    }
  }

  if (target.url && source.aiSuggestedUrls?.some((u) => normalizeUrl(u) === normalizeUrl(target.url!))) {
    score += 0.1;
    reasons.push("Suggested during generation");
  }
  return { score: Math.min(1, Math.round(score * 1000) / 1000), reasons };
}

export function suggestLinks(source: SourcePage, candidates: LinkablePage[], options: { excludeTargetIds?: Iterable<string> } = {}): LinkPlan {
  const pages = candidates.filter((p) => p.websiteId === source.websiteId && p.id !== source.id);
  const existing = extractExistingLinks(source.document, source.baseUrl, pages);
  const linked = new Set(existing.map((l) => l.targetPageId).filter(Boolean) as string[]);
  const excluded = new Set(options.excludeTargetIds ?? []);
  const max = maxInternalLinks(documentWordCount(source.document));
  const remaining = Math.max(0, max - existing.length);
  const idf = inverseDocumentFrequencies([source.text, ...pages.map((p) => p.text)]);

  const scored = pages
    .filter((p) => !linked.has(p.id) && !excluded.has(p.id))
    .map((target) => ({ target, ...relevance(source, target, idf) }))
    .filter((c) => c.score >= MIN_SCORE)
    .sort((x, y) => Number(Boolean(y.target.url)) - Number(Boolean(x.target.url)) || y.score - x.score);

  // Existing links already occupy their sections and paragraphs.
  const used = { sections: new Map<number, number>(), paragraphs: new Set<string>(), anchors: new Set<string>() };
  for (const link of existing) {
    if (link.sectionIndex >= 0) used.sections.set(link.sectionIndex, (used.sections.get(link.sectionIndex) ?? 0) + 1);
    used.anchors.add(link.anchorText.toLowerCase());
  }

  const placed: LinkSuggestion[] = [];
  const unplaced: LinkSuggestion[] = [];
  for (const { target, score, reasons } of scored) {
    if (placed.length >= remaining) break;
    const placement = findAnchor(source.document, anchorPhrases(target, source), used);
    if (placement) {
      used.sections.set(placement.sectionIndex, (used.sections.get(placement.sectionIndex) ?? 0) + 1);
      used.paragraphs.add(`${placement.sectionIndex}:${placement.paragraph}`);
      used.anchors.add(placement.text.toLowerCase());
      placed.push({ targetPageId: target.id, anchorText: placement.text, sectionIndex: placement.sectionIndex, context: placement.context, score, reasons, linkable: Boolean(target.url) });
    } else {
      unplaced.push({ targetPageId: target.id, anchorText: anchorPhrases(target, source)[0] ?? target.title, sectionIndex: null, context: null, score, reasons, linkable: false });
    }
  }
  // Pages worth linking that the text doesn't mention yet: shown for manual editing, within the budget.
  const suggestions = [...placed, ...unplaced.slice(0, Math.max(0, remaining - placed.length))];
  return { suggestions, existing, limit: { max, existing: existing.length, remaining } };
}

/**
 * Inserts links into a document. Anchors are found again in the current
 * text (it may have changed since the suggestion), never inside existing
 * links, placeholders or headings. Returns which links were applied.
 */
export function applyLinks(
  doc: PageDocument,
  links: { id: string; sectionIndex: number | null; anchorText: string; url: string }[],
): { document: PageDocument; applied: string[]; skipped: string[] } {
  const sections = doc.sections.map((s) => ({ ...s }));
  const applied: string[] = [];
  const skipped: string[] = [];
  for (const link of links) {
    const order = link.sectionIndex !== null ? [link.sectionIndex, ...sections.keys()] : [...sections.keys()];
    let done = false;
    for (const i of new Set(order)) {
      const section = sections[i];
      if (!section) continue;
      const masked = maskUnlinkable(section.body);
      const re = new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegex(link.anchorText)}(?![\\p{L}\\p{N}])`, "iu");
      const m = re.exec(masked);
      if (!m) continue;
      const start = m.index;
      const end = start + m[0].length;
      const text = section.body.slice(start, end);
      section.body = `${section.body.slice(0, start)}[${text}](${link.url})${section.body.slice(end)}`;
      done = true;
      break;
    }
    (done ? applied : skipped).push(link.id);
  }
  return { document: { ...doc, sections }, applied, skipped };
}
