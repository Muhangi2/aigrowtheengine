"use client";

/*
 * Adapted from useLayouts "Vertical Tabs" (MIT, https://uselayouts.com).
 * Auto-advancing steps with a progress rail; the gallery images are replaced
 * by small, illustrative product panels on the brand grain surface.
 */

import { useCallback, useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ArrowLeftIcon, ArrowRightIcon, CircleCheckIcon, SealCheckIcon } from "@/components/icons";
import { GrainGradient } from "@/components/brand/grain-gradient";
import { cn } from "@/lib/utils";

type Step = { id: string; title: string; description: string; panel: React.ReactNode };

const AUTO_PLAY_MS = 6000;
const ease = [0.32, 0.72, 0, 1] as const;

export function WorkflowTabs() {
  const steps: Step[] = [
    {
      id: "01",
      title: "Research",
      description:
        "Import keywords from CSV or add them by hand. Intent, volume and difficulty stay attached to every website.",
      panel: <ResearchPanel />,
    },
    {
      id: "02",
      title: "Prioritise",
      description:
        "Combine services, locations and use cases into opportunities, scored so you always work on the highest-impact pages first.",
      panel: <PrioritisePanel />,
    },
    {
      id: "03",
      title: "Generate",
      description:
        "AI drafts complete pages from proven templates, using your brand voice, services and business details.",
      panel: <GeneratePanel />,
    },
    {
      id: "04",
      title: "Publish & measure",
      description:
        "Approve, publish to WordPress, then watch clicks, impressions and rankings flow back from Search Console.",
      panel: <PublishPanel />,
    },
  ];

  const reduceMotion = useReducedMotion();
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);

  const next = useCallback(() => setActive((i) => (i + 1) % steps.length), [steps.length]);
  const prev = useCallback(() => setActive((i) => (i - 1 + steps.length) % steps.length), [steps.length]);

  useEffect(() => {
    if (paused || reduceMotion) return;
    const t = setTimeout(next, AUTO_PLAY_MS);
    return () => clearTimeout(t);
  }, [active, paused, reduceMotion, next]);

  return (
    <div className="grid items-stretch gap-10 lg:grid-cols-12 lg:gap-14">
      {/* Steps */}
      <div className="order-2 flex flex-col lg:order-1 lg:col-span-5">
        <div role="tablist" aria-label="How Rankwell works" aria-orientation="vertical" className="flex flex-col">
          {steps.map((step, i) => {
            const isActive = i === active;
            return (
              <button
                key={step.id}
                role="tab"
                id={`workflow-tab-${step.id}`}
                aria-selected={isActive}
                aria-controls="workflow-panel"
                onClick={() => {
                  setActive(i);
                  setPaused(false);
                }}
                className={cn(
                  "group relative flex cursor-pointer items-start gap-4 border-t py-6 pl-5 text-left outline-none transition-colors first:border-t-0 focus-visible:ring-2 focus-visible:ring-ring",
                  isActive ? "text-foreground" : "text-muted-foreground/70 hover:text-foreground",
                )}
              >
                <span className="absolute top-0 bottom-0 left-0 w-px bg-border">
                  {isActive && (
                    <motion.span
                      key={`${step.id}-${paused}-${reduceMotion}`}
                      className="absolute inset-x-0 top-0 block origin-top bg-foreground"
                      initial={{ height: reduceMotion ? "100%" : "0%" }}
                      animate={{ height: paused && !reduceMotion ? "0%" : "100%" }}
                      transition={{ duration: reduceMotion ? 0 : AUTO_PLAY_MS / 1000, ease: "linear" }}
                    />
                  )}
                </span>
                <span className="mt-1.5 font-mono text-[10px] tabular-nums opacity-60">/{step.id}</span>
                <span className="flex flex-1 flex-col gap-2">
                  <span className="text-2xl tracking-tight md:text-[1.7rem]">{step.title}</span>
                  <AnimatePresence initial={false}>
                    {isActive && (
                      <motion.span
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: "auto" }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ duration: 0.3, ease: [0.23, 1, 0.32, 1] }}
                        className="block overflow-hidden"
                      >
                        <span className="block max-w-sm pb-1 text-[0.95rem] leading-relaxed text-muted-foreground">
                          {step.description}
                        </span>
                      </motion.span>
                    )}
                  </AnimatePresence>
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Panel */}
      <div
        className="order-1 lg:order-2 lg:col-span-7"
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
      >
        <GrainGradient
          flip={active % 2 === 1}
          className="relative aspect-[4/3] rounded-3xl ring-1 ring-black/5 sm:aspect-[16/11]"
        >
          <div id="workflow-panel" role="tabpanel" aria-labelledby={`workflow-tab-${steps[active]!.id}`} className="absolute inset-0">
            <AnimatePresence initial={false} mode="popLayout">
              <motion.div
                key={steps[active]!.id}
                initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 24, filter: "blur(6px)" }}
                animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -24, filter: "blur(6px)" }}
                transition={{ duration: 0.45, ease }}
                className="absolute inset-0 flex items-center justify-center p-5 sm:p-10"
              >
                {steps[active]!.panel}
              </motion.div>
            </AnimatePresence>
          </div>

          <div className="absolute right-4 bottom-4 z-10 flex gap-2 sm:right-6 sm:bottom-6">
            {[
              { label: "Previous step", onClick: prev, Icon: ArrowLeftIcon },
              { label: "Next step", onClick: next, Icon: ArrowRightIcon },
            ].map(({ label, onClick, Icon }) => (
              <button
                key={label}
                type="button"
                aria-label={label}
                onClick={onClick}
                className="flex size-10 items-center justify-center rounded-full bg-white/80 text-neutral-900 ring-1 ring-black/5 backdrop-blur-md transition hover:bg-white active:scale-95"
              >
                <Icon className="size-4" weight="bold" />
              </button>
            ))}
          </div>
        </GrainGradient>
      </div>
    </div>
  );
}

/* ---------- Illustrative panels (always light, sitting on the gradient) ---------- */

function PanelCard({ title, meta, children }: { title: string; meta?: string; children: React.ReactNode }) {
  return (
    <div className="w-full max-w-md rounded-2xl bg-white/90 p-4 text-neutral-900 shadow-[0_24px_60px_-20px_rgb(0_0_0/0.45)] ring-1 ring-black/5 backdrop-blur-xl sm:p-5">
      <div className="mb-3 flex items-center justify-between">
        <p className="text-sm font-semibold">{title}</p>
        {meta && <p className="text-[11px] text-neutral-500">{meta}</p>}
      </div>
      {children}
    </div>
  );
}

function ResearchPanel() {
  const rows = [
    ["dentist near me", "49.5k", "Local"],
    ["dental implants cost", "18.1k", "Commercial"],
    ["invisalign vs braces", "9.9k", "Compare"],
    ["emergency dentist", "6.6k", "Local"],
  ];
  return (
    <PanelCard title="Keywords" meta="428 imported from CSV">
      <div className="divide-y divide-neutral-100 text-[13px]">
        {rows.map(([kw, vol, intent]) => (
          <div key={kw} className="grid grid-cols-[1fr_auto_auto] items-center gap-4 py-2">
            <span className="truncate">{kw}</span>
            <span className="tabular-nums text-neutral-500">{vol}</span>
            <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-[11px] text-neutral-600">{intent}</span>
          </div>
        ))}
      </div>
    </PanelCard>
  );
}

function PrioritisePanel() {
  const rows = [
    ["Dental implants in Lisbon", 94],
    ["Invisalign vs braces", 88],
    ["Emergency dentist in Porto", 81],
    ["Teeth whitening for teens", 72],
  ] as const;
  return (
    <PanelCard title="Opportunities" meta="Sorted by score">
      <div className="space-y-3 text-[13px]">
        {rows.map(([page, score]) => (
          <div key={page} className="space-y-1.5">
            <div className="flex justify-between gap-4">
              <span className="truncate">{page}</span>
              <span className="font-medium tabular-nums">{score}</span>
            </div>
            <div className="h-1 overflow-hidden rounded-full bg-neutral-100">
              <div className="h-full rounded-full bg-neutral-900" style={{ width: `${score}%` }} />
            </div>
          </div>
        ))}
      </div>
    </PanelCard>
  );
}

function GeneratePanel() {
  return (
    <PanelCard title="Dental implants in Lisbon" meta="Draft · v1">
      <div className="space-y-3">
        <p className="font-serif text-2xl leading-tight tracking-tight">Dental implants in Lisbon, done properly</p>
        {[100, 92, 96, 60].map((w, i) => (
          <div key={i} className="h-2 rounded-full bg-neutral-200" style={{ width: `${w}%` }} />
        ))}
        <p className="pt-1 text-xs font-semibold">Why patients choose us</p>
        {[88, 70].map((w, i) => (
          <div key={i} className="h-2 rounded-full bg-neutral-200" style={{ width: `${w}%` }} />
        ))}
        <div className="flex items-center gap-1.5 pt-1 text-[11px] text-emerald-700">
          <SealCheckIcon className="size-3.5" weight="fill" />
          11 of 11 quality checks passed
        </div>
      </div>
    </PanelCard>
  );
}

function PublishPanel() {
  return (
    <PanelCard title="Published to WordPress" meta="/dental-implants-lisbon">
      <div className="flex items-center gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-[12px] text-emerald-800">
        <CircleCheckIcon className="size-4" weight="fill" />
        Live · approved by your team
      </div>
      <div className="mt-4 flex items-end justify-between">
        <div>
          <p className="text-[11px] text-neutral-500">Clicks, last 28 days</p>
          <p className="text-2xl font-semibold tabular-nums">1,284</p>
        </div>
        <p className="text-[12px] font-medium text-emerald-700">+38%</p>
      </div>
      <svg viewBox="0 0 200 56" className="mt-2 h-16 w-full" preserveAspectRatio="none" aria-hidden>
        <path d="M0 50 L25 47 L50 48 L75 40 L100 36 L125 30 L150 22 L175 16 L200 8" fill="none" stroke="#171717" strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
      </svg>
    </PanelCard>
  );
}
