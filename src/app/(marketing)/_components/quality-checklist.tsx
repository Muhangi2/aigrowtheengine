"use client";

import { motion, useReducedMotion } from "motion/react";
import { CircleCheckIcon } from "@/components/icons";

const CHECKS = [
  "Required content",
  "SEO title length",
  "Meta description",
  "URL slug",
  "Heading structure",
  "Canonical URL",
  "Structured data (JSON-LD)",
  "Business information",
  "Duplicate content",
  "Internal links",
  "Unsupported claims",
];

/** The quality report card; checks tick through in sequence when it scrolls into view. */
export function QualityChecklist() {
  const reduce = useReducedMotion();
  return (
    <div className="rounded-2xl border bg-card p-6 shadow-[0_20px_50px_-30px_rgb(0_0_0/0.35)] sm:p-7">
      <div className="flex items-start justify-between gap-4 border-b pb-5">
        <div>
          <p className="font-mono text-[10px] tracking-[0.18em] text-muted-foreground uppercase">Quality report</p>
          <p className="mt-1.5 text-base font-medium">Dental implants in Lisbon</p>
        </div>
        <motion.span
          initial={reduce ? false : { opacity: 0, scale: 0.9 }}
          whileInView={{ opacity: 1, scale: 1 }}
          viewport={{ once: true, amount: 0.6 }}
          transition={{ delay: reduce ? 0 : CHECKS.length * 0.08 + 0.2, duration: 0.3 }}
          className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium"
        >
          <span className="size-1.5 rounded-full bg-success" aria-hidden />
          {CHECKS.length}/{CHECKS.length} passed
        </motion.span>
      </div>
      <ul className="mt-5 grid gap-x-8 gap-y-3 sm:grid-cols-2">
        {CHECKS.map((check, i) => (
          <motion.li
            key={check}
            initial={reduce ? false : { opacity: 0.25, x: -6 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true, amount: 0.6 }}
            transition={{ delay: reduce ? 0 : i * 0.08, duration: 0.35, ease: [0.23, 1, 0.32, 1] }}
            className="flex items-center gap-2.5 text-sm"
          >
            <CircleCheckIcon className="size-4 shrink-0 text-success" weight="fill" aria-hidden />
            {check}
          </motion.li>
        ))}
      </ul>
    </div>
  );
}
