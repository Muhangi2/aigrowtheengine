import { emptyTemplateInputs, getPageTemplateOrThrow, serviceLocationTemplate, type TemplateInputs } from "@/lib/page-templates";
import type { OpportunityFormValues } from "./form-types";

/** Starting values for a new opportunity. */
export function newOpportunityValues({
  targetAudience,
  keywordIds,
  templateKey,
}: {
  targetAudience: string | null;
  keywordIds: string[];
  templateKey?: string;
}): OpportunityFormValues {
  const template = (templateKey && safeTemplate(templateKey)) || serviceLocationTemplate;
  return {
    templateKey: template.key,
    templateInputs: emptyTemplateInputs(template),
    title: "",
    summary: "",
    targetAudience: targetAudience ?? "",
    intent: template.defaultIntent,
    informationNeeded: [...template.informationNeeded],
    priority: "MEDIUM",
    keywordIds,
    primaryKeywordId: keywordIds[0] ?? null,
  };
}

/** Form values for editing a stored opportunity. */
export function opportunityToFormValues(o: {
  templateKey: string;
  templateInputs: unknown;
  title: string;
  summary: string | null;
  targetAudience: string | null;
  intent: OpportunityFormValues["intent"];
  informationNeeded: string[];
  priority: OpportunityFormValues["priority"];
  keywords: { isPrimary: boolean; keyword: { id: string } }[];
}): OpportunityFormValues {
  const template = getPageTemplateOrThrow(o.templateKey);
  return {
    templateKey: o.templateKey,
    templateInputs: { ...emptyTemplateInputs(template), ...((o.templateInputs ?? {}) as TemplateInputs) },
    title: o.title,
    summary: o.summary ?? "",
    targetAudience: o.targetAudience ?? "",
    intent: o.intent,
    informationNeeded: o.informationNeeded,
    priority: o.priority,
    keywordIds: o.keywords.map((k) => k.keyword.id),
    primaryKeywordId: o.keywords.find((k) => k.isPrimary)?.keyword.id ?? null,
  };
}

function safeTemplate(key: string) {
  try {
    return getPageTemplateOrThrow(key);
  } catch {
    return undefined;
  }
}
