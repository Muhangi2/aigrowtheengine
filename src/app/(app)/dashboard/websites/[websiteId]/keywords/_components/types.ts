import type { SearchIntent } from "@/generated/prisma/enums";

/** Plain, serialisable keyword row for client components. */
export type KeywordRow = {
  id: string;
  term: string;
  intent: SearchIntent | null;
  searchVolume: number | null;
  difficulty: number | null;
  cpc: number | null;
  country: string;
  opportunityCount: number;
};
