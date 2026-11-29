import { z } from "zod";
import { parseWebsiteUrl } from "./website";

/**
 * WordPress connection form. Only Application Passwords are accepted (24
 * letters and digits, shown by WordPress in groups of four), never the
 * account password: they can be revoked individually and can't log in to
 * wp-admin.
 */
export const wordpressConnectSchema = z.object({
  siteUrl: z
    .string()
    .trim()
    .min(1, "Enter the WordPress site address")
    .transform((value, ctx) => {
      const parsed = parseWebsiteUrl(value);
      if (parsed) return parsed.baseUrl;
      // Also accept explicit URLs the website validator doesn't (e.g. a local
      // staging site). The server decides what's reachable: https and public
      // addresses only, unless WORDPRESS_ALLOW_PRIVATE_HOSTS is set for development.
      try {
        const url = new URL(value);
        if (url.protocol === "https:" || url.protocol === "http:") return `${url.origin}${url.pathname.replace(/\/+$/, "")}`;
      } catch {
        // fall through
      }
      ctx.addIssue({ code: "custom", message: "Enter a valid address, like https://example.com" });
      return z.NEVER;
    }),
  username: z.string().trim().min(1, "Enter the WordPress username").max(60, "That username is too long"),
  applicationPassword: z
    .string()
    .transform((v) => v.replace(/\s+/g, ""))
    .pipe(
      z
        .string()
        .regex(/^[A-Za-z0-9]{24}$/, "Paste an Application Password from Users → Profile → Application Passwords (24 characters), not the account password"),
    ),
  postType: z.enum(["pages", "posts"], { error: "Choose where pages are published" }).default("pages"),
});

export type WordPressConnectInput = z.input<typeof wordpressConnectSchema>;

export const publishRequestSchema = z.object({
  versionId: z.uuid("Missing version"),
  mode: z.enum(["draft", "publish"]),
});
