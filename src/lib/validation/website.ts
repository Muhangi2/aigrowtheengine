import { z } from "zod";
import { WebsitePlatform } from "@/generated/prisma/enums";
import { COUNTRIES, LANGUAGES } from "@/config/website-options";
import { labelList, optionalText } from "./common";

export { toFieldErrors } from "./common";

/**
 * Validation for workspace and website forms. Pure (no server imports), so
 * the same rules can run in the browser for instant feedback and on the
 * server, where they're enforced.
 */

const HOSTNAME =
  /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:[a-z]{2,63}|xn--[a-z0-9-]{2,59})$/;

/**
 * Parses what people type ("example.com", "https://www.example.com/blog/")
 * into a canonical base URL and a de-duplication domain. Rejects IPs,
 * localhost, credentials and non-http(s) schemes.
 */
export function parseWebsiteUrl(input: string): { baseUrl: string; domain: string } | null {
  let raw = input.trim();
  if (!raw) return null;
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) raw = `https://${raw}`;

  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (url.username || url.password) return null;

  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  if (!HOSTNAME.test(host)) return null;

  const path = url.pathname.replace(/\/+$/, "");
  return {
    baseUrl: `${url.protocol}//${host}${url.port ? `:${url.port}` : ""}${path}`,
    domain: host.replace(/^www\./, ""),
  };
}

const languageCodes = LANGUAGES.map((l) => l.code) as [string, ...string[]];
const countryCodes = COUNTRIES.map((c) => c.code) as [string, ...string[]];

export const workspaceInputSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(100, "Name must be 100 characters or fewer"),
  description: optionalText(2000),
});

export const websiteInputSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(100, "Name must be 100 characters or fewer"),
  url: z
    .string()
    .trim()
    .min(1, "Enter the website address")
    .max(2048, "That address is too long")
    .transform((value, ctx) => {
      const parsed = parseWebsiteUrl(value);
      if (!parsed) {
        ctx.addIssue({ code: "custom", message: "Enter a valid website address, like example.com" });
        return z.NEVER;
      }
      return parsed;
    }),
  platform: z.enum(WebsitePlatform, { error: "Choose a CMS" }),
  language: z.enum(languageCodes, { error: "Choose a language" }),
  country: z.enum(countryCodes, { error: "Choose a primary market" }),
  industry: optionalText(100),
  businessDescription: optionalText(2000),
  targetAudience: optionalText(1000),
  services: labelList("service"),
  targetLocations: labelList("location"),
  brandVoice: optionalText(1000),
  /** Facts the AI may state (prices, credentials, contact details…). */
  approvedFacts: labelList("fact", 50, 300),
});

/** What the form sends (before parsing). */
export type WebsiteFormValues = z.input<typeof websiteInputSchema>;
export type WebsiteInput = z.output<typeof websiteInputSchema>;
export type WorkspaceFormValues = z.input<typeof workspaceInputSchema>;
