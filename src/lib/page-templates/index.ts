import { comparisonTemplate } from "./comparison";
import { serviceLocationTemplate } from "./service-location";
import type { PageTemplateDefinition, TemplateInputs } from "./types";
import { useCaseTemplate } from "./use-case";

export type { PageTemplateDefinition, TemplateField, TemplateInputs, TemplateInputValue } from "./types";

/**
 * All page templates, in display order. To add one: write a definition
 * (see service-location.ts) and add it here. Keys are stored in the
 * database, so never rename or remove a key that's in use.
 */
export const PAGE_TEMPLATES = [serviceLocationTemplate, useCaseTemplate, comparisonTemplate] as const;

export type PageTemplateKey = (typeof PAGE_TEMPLATES)[number]["key"];

export const PAGE_TEMPLATE_KEYS = PAGE_TEMPLATES.map((t) => t.key) as [PageTemplateKey, ...PageTemplateKey[]];

const byKey = new Map<string, PageTemplateDefinition>(
  PAGE_TEMPLATES.map((t) => [t.key, t as unknown as PageTemplateDefinition]),
);

export function getPageTemplate(key: string): PageTemplateDefinition | undefined {
  return byKey.get(key);
}

export function getPageTemplateOrThrow(key: string): PageTemplateDefinition {
  const template = byKey.get(key);
  if (!template) throw new Error(`Unknown page template "${key}"`);
  return template;
}

export function templateName(key: string): string {
  return byKey.get(key)?.name ?? key;
}

/** Empty values for a template's fields, for initialising forms. */
export function emptyTemplateInputs(template: Pick<PageTemplateDefinition, "fields">): TemplateInputs {
  return Object.fromEntries(template.fields.map((f) => [f.key, f.type === "list" ? [] : ""]));
}

export { serviceLocationTemplate, useCaseTemplate, comparisonTemplate };
