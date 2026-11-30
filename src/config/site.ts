export const siteConfig = {
  name: "Rankwell",
  shortName: "Rankwell",
  tagline: "Get found on Google with AI-written pages you approve.",
  description:
    "AI-powered SEO pages for businesses of every size and industry, local or global, and for the agencies that serve them.",
  url: process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000",
  keywords: [
    "programmatic SEO",
    "AI content",
    "SEO for small business",
    "local SEO",
    "SEO agency software",
    "content operations",
    "WordPress publishing",
    "Google Search Console",
  ],
} as const;
