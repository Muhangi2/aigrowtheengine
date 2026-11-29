import type { WebsitePlatform } from "@/generated/prisma/enums";

/** Content languages we support. Extend as needed; codes are BCP 47. */
export const LANGUAGES = [
  { code: "en", label: "English" },
  { code: "en-GB", label: "English (UK)" },
  { code: "es", label: "Spanish" },
  { code: "fr", label: "French" },
  { code: "de", label: "German" },
  { code: "it", label: "Italian" },
  { code: "pt", label: "Portuguese" },
  { code: "pt-BR", label: "Portuguese (Brazil)" },
  { code: "nl", label: "Dutch" },
  { code: "sv", label: "Swedish" },
  { code: "da", label: "Danish" },
  { code: "no", label: "Norwegian" },
  { code: "fi", label: "Finnish" },
  { code: "pl", label: "Polish" },
  { code: "tr", label: "Turkish" },
  { code: "ar", label: "Arabic" },
  { code: "hi", label: "Hindi" },
  { code: "ja", label: "Japanese" },
  { code: "ko", label: "Korean" },
  { code: "zh", label: "Chinese" },
  { code: "sw", label: "Swahili" },
] as const;

/** Primary markets. ISO 3166-1 alpha-2, lower-case to match search tools. */
export const COUNTRIES = [
  { code: "us", label: "United States" },
  { code: "gb", label: "United Kingdom" },
  { code: "ca", label: "Canada" },
  { code: "au", label: "Australia" },
  { code: "nz", label: "New Zealand" },
  { code: "ie", label: "Ireland" },
  { code: "de", label: "Germany" },
  { code: "fr", label: "France" },
  { code: "es", label: "Spain" },
  { code: "it", label: "Italy" },
  { code: "nl", label: "Netherlands" },
  { code: "be", label: "Belgium" },
  { code: "se", label: "Sweden" },
  { code: "dk", label: "Denmark" },
  { code: "no", label: "Norway" },
  { code: "fi", label: "Finland" },
  { code: "pl", label: "Poland" },
  { code: "pt", label: "Portugal" },
  { code: "br", label: "Brazil" },
  { code: "mx", label: "Mexico" },
  { code: "in", label: "India" },
  { code: "sg", label: "Singapore" },
  { code: "ae", label: "United Arab Emirates" },
  { code: "za", label: "South Africa" },
  { code: "ng", label: "Nigeria" },
  { code: "ke", label: "Kenya" },
  { code: "ug", label: "Uganda" },
  { code: "tz", label: "Tanzania" },
  { code: "jp", label: "Japan" },
] as const;

export const CMS_OPTIONS: { value: WebsitePlatform; label: string }[] = [
  { value: "WORDPRESS", label: "WordPress" },
  { value: "WEBFLOW", label: "Webflow" },
  { value: "SHOPIFY", label: "Shopify" },
  { value: "WIX", label: "Wix" },
  { value: "SQUARESPACE", label: "Squarespace" },
  { value: "CUSTOM", label: "Custom / headless" },
  { value: "OTHER", label: "Other" },
];

export const CMS_LABELS = Object.fromEntries(CMS_OPTIONS.map((o) => [o.value, o.label])) as Record<
  WebsitePlatform,
  string
>;

export const languageLabel = (code: string) => LANGUAGES.find((l) => l.code === code)?.label ?? code;
export const countryLabel = (code: string) => COUNTRIES.find((c) => c.code === code)?.label ?? code.toUpperCase();
