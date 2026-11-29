/** Form value shapes shared by the website form (client) and pages (server). */

export type WebsiteFormValues = {
  name: string;
  url: string;
  platform: string;
  language: string;
  country: string;
  industry: string;
  businessDescription: string;
  targetAudience: string;
  services: string[];
  targetLocations: string[];
  brandVoice: string;
  approvedFacts: string[];
};

export const EMPTY_WEBSITE_VALUES: WebsiteFormValues = {
  name: "",
  url: "",
  platform: "WORDPRESS",
  language: "en",
  country: "us",
  industry: "",
  businessDescription: "",
  targetAudience: "",
  services: [],
  targetLocations: [],
  brandVoice: "",
  approvedFacts: [],
};

/** Maps a stored website to form values. */
export function websiteToFormValues(website: {
  name: string;
  baseUrl: string;
  platform: string;
  defaultLanguage: string;
  defaultCountry: string;
  industry: string | null;
  businessDescription: string | null;
  targetAudience: string | null;
  services: string[];
  targetLocations: string[];
  brandVoice: string | null;
  approvedFacts: string[];
}): WebsiteFormValues {
  return {
    name: website.name,
    url: website.baseUrl,
    platform: website.platform,
    language: website.defaultLanguage,
    country: website.defaultCountry,
    industry: website.industry ?? "",
    businessDescription: website.businessDescription ?? "",
    targetAudience: website.targetAudience ?? "",
    services: website.services,
    targetLocations: website.targetLocations,
    brandVoice: website.brandVoice ?? "",
    approvedFacts: website.approvedFacts,
  };
}
