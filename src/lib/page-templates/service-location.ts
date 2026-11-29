import { z } from "zod";
import { slugify } from "@/lib/slug";
import { normalizeForIdentity, requiredText } from "./helpers";
import type { PageTemplateDefinition } from "./types";

const inputSchema = z.object({
  service: requiredText("Service", 100),
  location: requiredText("Location", 100),
});

export const serviceLocationTemplate: PageTemplateDefinition<z.output<typeof inputSchema>> = {
  key: "service-location",
  version: 1,
  name: "Service + Location",
  description: "A local landing page for one service in one place.",
  example: "Emergency plumber in Austin, TX",
  defaultIntent: "TRANSACTIONAL",
  fields: [
    { key: "service", label: "Service", type: "text", required: true, maxLength: 100, placeholder: "Emergency plumbing" },
    { key: "location", label: "Location", type: "text", required: true, maxLength: 100, placeholder: "Austin, TX" },
  ],
  inputSchema,
  title: ({ service, location }) => `${service} in ${location}`,
  slug: ({ service, location }) => slugify(`${service} ${location}`, 80),
  identity: ({ service, location }) => `${normalizeForIdentity(service)}|${normalizeForIdentity(location)}`,
  informationNeeded: [
    "Exact service area and neighbourhoods covered",
    "Pricing or typical price range",
    "Availability, response times and how to book",
    "Local reviews, testimonials or case studies",
    "Licences, certifications or insurance",
    "Local address, phone number and opening hours",
  ],
  sections: [
    { heading: "Introduction", purpose: "Confirm the service and location in the first lines; state the main benefit." },
    { heading: "What's included", purpose: "Describe the service and what customers get." },
    { heading: "Areas we serve", purpose: "List neighbourhoods and nearby places to show local relevance." },
    { heading: "Why choose us", purpose: "Local proof: reviews, experience, credentials." },
    { heading: "Pricing", purpose: "Typical costs or how pricing works." },
    { heading: "FAQs", purpose: "Answer common local questions." },
    { heading: "Call to action", purpose: "How to book or get a quote." },
  ],
};
