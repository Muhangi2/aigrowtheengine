import type { PageDocument } from "@/lib/pages/document";
import { documentText, stripMarkdown, words } from "@/lib/quality/text";

/**
 * Entity extraction for a page. Pure and deterministic: no AI calls, so the
 * same page always gives the same entities and it costs nothing to re-run.
 *
 * Where entities come from, most trusted first:
 *   template  the opportunity's inputs (service, location, subject…): what
 *             the page is about by design
 *   profile   the website's services, locations and business name, counted
 *             only when the page actually mentions them
 *   keyword   the primary keyword, as the page's topic
 *   text      capitalised names the page repeats (brands, products, places
 *             we weren't told about). Heuristic, so these are only "mentions"
 *
 * Used for structured data (`about`, `mentions`, `areaServed`) and shown to
 * reviewers so they can see what the page is about at a glance.
 */

export type EntityType = "organization" | "service" | "product" | "place" | "topic" | "audience" | "other";

/** primary: what the page is about. secondary: covered on the page. mention: named in passing. */
export type EntityRole = "primary" | "secondary" | "mention";

export type EntitySource = "template" | "profile" | "keyword" | "text";

export type PageEntity = {
  name: string;
  type: EntityType;
  role: EntityRole;
  /** Times the name appears in the visible text (title, H1, body, FAQs). */
  mentions: number;
  source: EntitySource;
};

export type EntityInput = {
  document: Pick<PageDocument, "seoTitle" | "h1" | "sections" | "faqs">;
  website: {
    name: string;
    services: string[];
    targetLocations: string[];
    targetAudience?: string | null;
  };
  page: {
    templateKey: string | null;
    templateInputs: Record<string, unknown> | null;
    primaryKeyword: string | null;
  };
};

/** Most text-discovered names kept per page. */
export const MAX_TEXT_ENTITIES = 12;

const ROLE_ORDER: Record<EntityRole, number> = { primary: 0, secondary: 1, mention: 2 };

export function extractEntities({ document, website, page }: EntityInput): PageEntity[] {
  const text = [document.seoTitle, documentText(document)].join("\n");
  const textWords = words(text);
  const found = new Map<string, PageEntity>();

  const add = (name: unknown, type: EntityType, role: EntityRole, source: EntitySource, { requireMention = false } = {}) => {
    if (typeof name !== "string") return;
    const clean = name.trim().replace(/\s+/g, " ");
    const key = entityKey(clean);
    if (!clean || !key) return;
    const mentions = countPhrase(textWords, words(clean));
    if (requireMention && mentions === 0) return;
    const existing = found.get(key);
    // The first (most trusted) source wins; a stronger role from a later source still upgrades it.
    if (existing) {
      if (ROLE_ORDER[role] < ROLE_ORDER[existing.role]) existing.role = role;
      return;
    }
    found.set(key, { name: clean, type, role, mentions, source });
  };

  // 1. Template inputs: what the page is about by design.
  const inputs = page.templateInputs ?? {};
  const list = (k: string) => (Array.isArray(inputs[k]) ? (inputs[k] as unknown[]) : []);
  switch (page.templateKey) {
    case "service-location":
      add(inputs.service, "service", "primary", "template");
      add(inputs.location, "place", "primary", "template");
      break;
    case "comparison":
      add(inputs.subject, "product", "primary", "template");
      for (const alternative of list("alternatives")) add(alternative, "product", "secondary", "template");
      for (const criterion of list("criteria")) add(criterion, "topic", "secondary", "template", { requireMention: true });
      break;
    case "use-case":
      add(inputs.solution, "service", "primary", "template");
      add(inputs.useCase, "topic", "primary", "template");
      add(inputs.persona, "audience", "secondary", "template");
      break;
  }

  // 2. Business profile, only where the page mentions it.
  add(website.name, "organization", "secondary", "profile");
  for (const service of website.services) add(service, "service", "secondary", "profile", { requireMention: true });
  for (const location of website.targetLocations) add(location, "place", "secondary", "profile", { requireMention: true });
  if (website.targetAudience && website.targetAudience.length <= 60) {
    add(website.targetAudience, "audience", "secondary", "profile", { requireMention: true });
  }

  // 3. The primary keyword is the page's topic.
  if (page.primaryKeyword && !coveredBy(page.primaryKeyword, [...found.values()])) {
    add(page.primaryKeyword, "topic", "primary", "keyword");
  }

  // 4. Names the page repeats that we weren't told about.
  const known = [...found.values()];
  const discovered = properNouns(document)
    .filter((n) => !found.has(entityKey(n.name)) && !coveredBy(n.name, known))
    .slice(0, MAX_TEXT_ENTITIES);
  for (const n of discovered) found.set(entityKey(n.name), { name: n.name, type: "other", role: "mention", mentions: n.count, source: "text" });

  return [...found.values()].sort((a, b) => ROLE_ORDER[a.role] - ROLE_ORDER[b.role] || b.mentions - a.mentions);
}

/** Case-, accent- and punctuation-insensitive identity of a name. */
export function entityKey(name: string): string {
  return words(name).join(" ");
}

/** Non-overlapping occurrences of a word sequence. */
export function countPhrase(haystack: string[], needle: string[]): number {
  if (needle.length === 0) return 0;
  let count = 0;
  for (let i = 0; i <= haystack.length - needle.length; i++) {
    let match = true;
    for (let j = 0; j < needle.length; j++) {
      if (haystack[i + j] !== needle[j]) {
        match = false;
        break;
      }
    }
    if (match) {
      count++;
      i += needle.length - 1;
    }
  }
  return count;
}

/** True when a known entity already names this phrase (e.g. "plumber austin" vs service + place). */
function coveredBy(phrase: string, entities: PageEntity[]): boolean {
  const key = entityKey(phrase);
  if (entities.some((e) => entityKey(e.name) === key)) return true;
  const phraseWords = new Set(key.split(" "));
  const known = new Set(entities.flatMap((e) => entityKey(e.name).split(" ")));
  return phraseWords.size > 0 && [...phraseWords].every((w) => known.has(w));
}

// --- proper-noun discovery ------------------------------------------------------------

/** Capitalised words that are ordinary at the start of a heading or list item, or are calendar words. */
const COMMON_CAPITALISED = new Set(
  (
    "i a an the and or but if when where what why how who which our your we you it this that these those there here " +
    "is are can do does will yes no not all any each every more most some many other new best top free " +
    "faq faqs step steps note tip tips contact call book get find learn read see about home services service " +
    "monday tuesday wednesday thursday friday saturday sunday january february march april may june july august september october november december"
  ).split(" "),
);

const NAME_TOKEN = /^[\p{Lu}][\p{L}\p{N}'’&.-]*$|^[\p{Lu}\p{N}]{2,}$/u;
const MAX_NAME_TOKENS = 4;

/**
 * Sequences of 1–4 capitalised words used as a name: appearing at least
 * twice, at least once away from the start of a sentence (where every word
 * is capitalised anyway). Headings are skipped, since they're often in
 * title case.
 */
function properNouns(document: EntityInput["document"]): { name: string; count: number }[] {
  const prose = [...document.sections.map((s) => s.body), ...document.faqs.map((f) => f.answer)].map(stripMarkdown).join("\n");
  const counts = new Map<string, { name: string; count: number; midSentence: number }>();

  for (const sentence of prose.split(/(?<=[.!?:;])\s+|\n+/)) {
    const tokens = sentence.split(/\s+/).map((t) => t.replace(/^[("'“‘[]+|[)"'”’\],.!?:;]+$/g, ""));
    let i = 0;
    while (i < tokens.length) {
      if (!isNameToken(tokens[i])) {
        i++;
        continue;
      }
      let j = i;
      while (j < tokens.length && j - i < MAX_NAME_TOKENS && isNameToken(tokens[j])) j++;
      // Drop leading words that are only capitalised because they start the sentence.
      let start = i;
      while (start < j && COMMON_CAPITALISED.has(tokens[start].toLowerCase())) start++;
      const name = tokens.slice(start, j).join(" ");
      if (name && !COMMON_CAPITALISED.has(name.toLowerCase())) {
        const key = entityKey(name);
        const entry = counts.get(key) ?? { name, count: 0, midSentence: 0 };
        entry.count++;
        if (start > 0) entry.midSentence++;
        counts.set(key, entry);
      }
      i = j;
    }
  }

  return [...counts.values()]
    .filter((e) => e.count >= 2 && e.midSentence >= 1 && entityKey(e.name).length >= 2)
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
    .map(({ name, count }) => ({ name, count }));
}

function isNameToken(token: string | undefined): boolean {
  return Boolean(token && NAME_TOKEN.test(token));
}

/** Entities of the given types, most important first. */
export function entitiesOfType(entities: PageEntity[], ...types: EntityType[]): PageEntity[] {
  return entities.filter((e) => types.includes(e.type));
}
