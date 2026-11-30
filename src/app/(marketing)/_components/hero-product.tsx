"use client";

import { useEffect, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import {
  ChartLineUpIcon,
  CircleCheckIcon,
  FileTextIcon,
  LayoutDashboardIcon,
  LightbulbIcon,
  LinkIcon,
  SearchIcon,
  SendIcon,
  SparklesIcon,
} from "@/components/icons";
import { cn } from "@/lib/utils";

const PARAGRAPH =
  "When a pipe bursts at 2am, you need a plumber who answers the phone. Our Leeds team is on call around the clock, with fixed call-out prices and engineers in Headingley, Roundhay and the city centre within the hour.";

const CHECKS = ["SEO title & meta", "Heading structure", "Structured data", "Business information", "No duplicate content"];

const KEYWORDS = [
  { term: "emergency plumber leeds", count: "3/3" },
  { term: "24 hour plumber", count: "2/2" },
  { term: "burst pipe repair", count: "1/2" },
];

/**
 * The hero's product visual: the page editor mid-generation. Text streams in,
 * the content score climbs and checks tick off. Illustrative, not live data.
 */
export function HeroProduct() {
  const reduce = useReducedMotion();
  const [typed, setTyped] = useState(reduce ? PARAGRAPH.length : 0);
  const done = typed >= PARAGRAPH.length;

  useEffect(() => {
    if (reduce) return;
    if (done) {
      const restart = setTimeout(() => setTyped(0), 5000);
      return () => clearTimeout(restart);
    }
    const t = setTimeout(() => setTyped((n) => Math.min(PARAGRAPH.length, n + 3)), 28);
    return () => clearTimeout(t);
  }, [typed, done, reduce]);

  const progress = typed / PARAGRAPH.length;
  const score = Math.round(42 + progress * 52);
  const checksPassed = Math.min(CHECKS.length, Math.floor(progress * (CHECKS.length + 1)));

  return (
    <div
      role="img"
      aria-label="The Rankwell page editor generating an 'Emergency plumber in Leeds' page, with a content score of 94 and quality checks passing"
      className="relative overflow-hidden rounded-2xl border bg-card text-left shadow-[0_40px_100px_-30px_rgb(0_0_0/0.45)] ring-1 ring-foreground/5"
    >
      {/* Window chrome */}
      <div aria-hidden className="flex items-center gap-3 border-b bg-muted/50 px-4 py-2.5">
        <div className="flex gap-1.5">
          <span className="size-2.5 rounded-full bg-[#ff5f57]" />
          <span className="size-2.5 rounded-full bg-[#febc2e]" />
          <span className="size-2.5 rounded-full bg-[#28c840]" />
        </div>
        <div className="flex items-center gap-1 text-[11px]">
          <span className="rounded-md bg-background px-2.5 py-1 font-medium shadow-xs ring-1 ring-border">
            Emergency plumber in Leeds
          </span>
          <span className="hidden px-2.5 py-1 text-muted-foreground sm:inline">CRM for law firms</span>
          <span className="hidden px-2.5 py-1 text-muted-foreground md:inline">Hair salon in Nairobi</span>
        </div>
      </div>

      <div aria-hidden className="grid grid-cols-12">
        {/* Rail */}
        <div className="col-span-1 hidden flex-col items-center gap-3 border-r bg-sidebar py-4 md:flex">
          {[LayoutDashboardIcon, LightbulbIcon, FileTextIcon, SearchIcon, ChartLineUpIcon].map((Icon, i) => (
            <span
              key={i}
              className={cn(
                "flex size-8 items-center justify-center rounded-lg",
                i === 2 ? "bg-primary/12 text-primary" : "text-muted-foreground",
              )}
            >
              <Icon className="size-4" weight={i === 2 ? "fill" : "regular"} />
            </span>
          ))}
        </div>

        {/* Document */}
        <div className="col-span-12 p-5 sm:p-8 md:col-span-7">
          <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
            <span className="rounded-full bg-muted px-2 py-0.5 font-medium">Service × location</span>
            <span>/emergency-plumber-leeds</span>
          </div>
          <h3 className="mt-4 font-serif text-[1.65rem] leading-tight tracking-tight sm:text-4xl">
            Emergency plumber in Leeds, <em>day or night</em>
          </h3>
          <p className="mt-4 min-h-[7.5rem] text-[13px] leading-relaxed text-muted-foreground sm:text-sm">
            {PARAGRAPH.slice(0, typed)}
            {!done && <span className="ml-0.5 inline-block h-4 w-[2px] translate-y-0.5 animate-pulse bg-primary" />}
          </p>
          <p className="mt-5 text-sm font-semibold">Why Leeds homeowners call us</p>
          <div className="mt-3 space-y-2">
            {[100, 94, 70].map((w, i) => (
              <motion.div
                key={i}
                className="h-2 rounded-full bg-muted"
                initial={false}
                animate={{ width: done ? `${w}%` : "0%" }}
                transition={{ duration: 0.6, delay: i * 0.12 }}
              />
            ))}
          </div>
          <div className="mt-6 flex items-center gap-2 text-[11px] text-muted-foreground">
            <SparklesIcon className="size-3.5 text-primary" weight="fill" />
            {done ? "Draft ready for review · 1,240 words" : "Writing in your brand voice…"}
          </div>
        </div>

        {/* Inspector */}
        <div className="col-span-12 space-y-5 border-t bg-muted/30 p-5 md:col-span-4 md:border-t-0 md:border-l">
          <div className="flex items-center gap-4">
            <ScoreRing value={score} />
            <div>
              <p className="text-[11px] text-muted-foreground">Content score</p>
              <p className="text-sm font-semibold">{score >= 90 ? "Excellent" : score >= 70 ? "Good" : "Improving…"}</p>
            </div>
          </div>

          <div>
            <p className="mb-2 text-[10px] font-medium tracking-wider text-muted-foreground uppercase">Quality checks</p>
            <ul className="space-y-1.5">
              {CHECKS.map((c, i) => (
                <li key={c} className="flex items-center gap-2 text-[12px]">
                  <CircleCheckIcon
                    className={cn("size-3.5 transition-colors", i < checksPassed ? "text-success" : "text-muted-foreground/30")}
                    weight="fill"
                  />
                  <span className={cn(i < checksPassed ? "text-foreground" : "text-muted-foreground")}>{c}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="hidden sm:block">
            <p className="mb-2 text-[10px] font-medium tracking-wider text-muted-foreground uppercase">Keywords</p>
            <div className="flex flex-wrap gap-1.5">
              {KEYWORDS.map((k) => (
                <span key={k.term} className="rounded-md border bg-background px-1.5 py-0.5 text-[10px]">
                  {k.term} <span className="text-muted-foreground tabular-nums">{k.count}</span>
                </span>
              ))}
            </div>
          </div>

          <div
            className={cn(
              "flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-[12px] font-medium transition-colors",
              done ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground",
            )}
          >
            <SendIcon className="size-3.5" weight="fill" />
            Approve & publish to WordPress
          </div>
        </div>
      </div>
    </div>
  );
}

function ScoreRing({ value }: { value: number }) {
  const r = 22;
  const c = 2 * Math.PI * r;
  return (
    <span className="relative flex size-14 items-center justify-center">
      <svg viewBox="0 0 56 56" className="absolute inset-0 -rotate-90">
        <circle cx="28" cy="28" r={r} fill="none" strokeWidth="5" className="stroke-muted" />
        <circle
          cx="28"
          cy="28"
          r={r}
          fill="none"
          strokeWidth="5"
          strokeLinecap="round"
          className="stroke-primary transition-[stroke-dashoffset] duration-300"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - value / 100)}
        />
      </svg>
      <span className="text-sm font-semibold tabular-nums">{value}</span>
    </span>
  );
}

/** Small floating proof cards around the editor. */
export function HeroFloatingCards() {
  return (
    <>
      <div
        aria-hidden
        className="absolute -bottom-8 -left-6 hidden w-56 animate-float rounded-xl border bg-popover/95 p-3.5 shadow-elevated backdrop-blur lg:block xl:-left-14"
      >
        <div className="flex items-center justify-between text-[11px]">
          <span className="text-muted-foreground">Organic clicks</span>
          <span className="font-medium text-success">+38%</span>
        </div>
        <p className="mt-1 text-xl font-semibold tabular-nums">1,284</p>
        <svg viewBox="0 0 200 48" className="mt-1 h-10 w-full" preserveAspectRatio="none">
          <path
            d="M0 44 L25 40 L50 41 L75 33 L100 30 L125 24 L150 17 L175 12 L200 4"
            fill="none"
            stroke="var(--primary)"
            strokeWidth="2"
            vectorEffect="non-scaling-stroke"
            strokeLinejoin="round"
          />
        </svg>
        <p className="text-[10px] text-muted-foreground">From Google Search Console</p>
      </div>
      <div
        aria-hidden
        className="absolute top-24 -right-6 hidden animate-float rounded-xl border bg-popover/95 px-3.5 py-3 shadow-elevated backdrop-blur [animation-delay:-3s] lg:block xl:-right-14"
      >
        <div className="flex items-center gap-2.5 text-xs">
          <span className="flex size-7 items-center justify-center rounded-lg bg-primary/12 text-primary">
            <LinkIcon className="size-4" weight="bold" />
          </span>
          <div>
            <p className="font-medium">4 internal links suggested</p>
            <p className="text-[10px] text-muted-foreground">to related service pages</p>
          </div>
        </div>
      </div>
    </>
  );
}
