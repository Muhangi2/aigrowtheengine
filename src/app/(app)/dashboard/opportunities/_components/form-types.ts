import type { OpportunityPriority, SearchIntent } from "@/generated/prisma/enums";
import type { TemplateInputs } from "@/lib/page-templates";

/** Serialisable shapes shared by opportunity pages (server) and the form (client). */

export type OpportunityFormValues = {
  templateKey: string;
  templateInputs: TemplateInputs;
  title: string;
  summary: string;
  targetAudience: string;
  intent: SearchIntent;
  informationNeeded: string[];
  priority: OpportunityPriority;
  keywordIds: string[];
  primaryKeywordId: string | null;
};

export type KeywordOption = {
  id: string;
  term: string;
  searchVolume: number | null;
  difficulty: number | null;
};

export type WebsiteContext = {
  id: string;
  name: string;
  services: string[];
  targetLocations: string[];
};
