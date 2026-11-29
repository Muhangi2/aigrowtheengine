import type { z } from "zod";
import type { SearchIntent } from "@/generated/prisma/enums";

/** A form field a template asks for. Drives the opportunity form UI. */
export type TemplateField =
  | {
      key: string;
      label: string;
      type: "text" | "textarea";
      required: boolean;
      placeholder?: string;
      hint?: string;
      maxLength: number;
    }
  | {
      key: string;
      label: string;
      type: "list";
      required: boolean;
      placeholder?: string;
      hint?: string;
      maxItems: number;
      maxLength: number;
    };

export type TemplateInputValue = string | string[];
export type TemplateInputs = Record<string, TemplateInputValue>;

/**
 * A page template: everything needed to describe, validate and later
 * generate one kind of page. To add a template, create a definition file
 * and register it in ./index.ts. No database migration is needed.
 *
 * Bump `version` when inputs change incompatibly; opportunities record the
 * version they were created with.
 */
export type PageTemplateDefinition<Inputs extends TemplateInputs = TemplateInputs> = {
  /** Stable identifier stored on opportunities. Never rename. */
  key: string;
  version: number;
  name: string;
  description: string;
  /** Example of a page built from this template. */
  example: string;
  defaultIntent: SearchIntent;
  fields: TemplateField[];
  /** Validates and normalises the inputs. Must match `fields`. */
  inputSchema: z.ZodType<Inputs>;
  /** Suggested page title. */
  title: (inputs: Inputs) => string;
  /** Suggested URL slug. */
  slug: (inputs: Inputs) => string;
  /** Normalised identity of the page, for duplicate detection within a website. */
  identity: (inputs: Inputs) => string;
  /** Default checklist of information a writer needs. Editable per opportunity. */
  informationNeeded: string[];
  /** Section outline for content generation later. */
  sections: { heading: string; purpose: string }[];
};
