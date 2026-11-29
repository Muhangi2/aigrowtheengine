import { z } from "zod";
import { OpportunityPriority, OpportunityStatus, SearchIntent } from "@/generated/prisma/enums";
import { PAGE_TEMPLATE_KEYS, getPageTemplate, type TemplateInputs } from "@/lib/page-templates";
import { labelList, optionalText } from "./common";

/**
 * Opportunity form input. Template inputs are validated by the selected
 * template's own schema; errors come back as "templateInputs.<field>".
 */
export const opportunityInputSchema = z
  .object({
    templateKey: z.enum(PAGE_TEMPLATE_KEYS, { error: "Choose a page type" }),
    templateInputs: z.record(z.string(), z.unknown()).default({}),
    title: optionalText(200),
    summary: optionalText(2000),
    targetAudience: optionalText(1000),
    intent: z.enum(SearchIntent, { error: "Choose the search intent" }),
    informationNeeded: labelList("item", 30, 300),
    priority: z.enum(OpportunityPriority).default("MEDIUM"),
    keywordIds: z.array(z.uuid("Invalid keyword")).max(50, "Group at most 50 keywords").default([]),
    primaryKeywordId: z.uuid().nullish().transform((v) => v ?? null),
  })
  .transform((data, ctx) => {
    const template = getPageTemplate(data.templateKey)!;
    const parsed = template.inputSchema.safeParse(data.templateInputs);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        ctx.addIssue({ ...issue, path: ["templateInputs", ...issue.path] } as z.core.$ZodRawIssue);
      }
      return z.NEVER;
    }
    const keywordIds = [...new Set(data.keywordIds)];
    if (data.primaryKeywordId && !keywordIds.includes(data.primaryKeywordId)) {
      ctx.addIssue({ code: "custom", path: ["primaryKeywordId"], message: "The primary keyword must be one of the grouped keywords" });
      return z.NEVER;
    }
    return {
      ...data,
      keywordIds,
      // Default the primary keyword to the first one grouped.
      primaryKeywordId: data.primaryKeywordId ?? keywordIds[0] ?? null,
      templateInputs: parsed.data as TemplateInputs,
      template,
    };
  });

export type OpportunityInput = z.output<typeof opportunityInputSchema>;

export const combinationInputSchema = z.object({
  services: labelList("service", 30, 100).refine((v) => v.length > 0, "Choose at least one service"),
  locations: labelList("location", 30, 100).refine((v) => v.length > 0, "Choose at least one location"),
  intent: z.enum(SearchIntent).default("TRANSACTIONAL"),
  priority: z.enum(OpportunityPriority).default("MEDIUM"),
}).refine((v) => v.services.length * v.locations.length <= 200, {
  message: "That's more than 200 pages. Choose fewer services or locations.",
  path: ["form"],
});

export const statusChangeSchema = z.object({ status: z.enum(OpportunityStatus) });
export const priorityChangeSchema = z.object({ priority: z.enum(OpportunityPriority) });

export const opportunityFiltersSchema = z.object({
  websiteId: z.uuid().optional().catch(undefined),
  status: z.enum(OpportunityStatus).optional().catch(undefined),
  priority: z.enum(OpportunityPriority).optional().catch(undefined),
  templateKey: z.enum(PAGE_TEMPLATE_KEYS).optional().catch(undefined),
});
export type OpportunityFilters = z.output<typeof opportunityFiltersSchema>;
