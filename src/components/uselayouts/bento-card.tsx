"use client";

/*
 * useLayouts "Bento Card" (MIT, https://uselayouts.com), installed from the
 * @uselayouts registry and adapted: Rankwell's own workspace tabs and panels,
 * the app icon set, and the monochrome theme.
 */

import { useMemo, useState } from "react";
import { AnimatePresence, LayoutGroup, motion } from "motion/react";
import {
  ArrowUpRightIcon,
  CircleCheckIcon,
  FileTextIcon,
  LightbulbIcon,
  SearchIcon,
  LayoutDashboardIcon,
  TrendingUpIcon,
  type AppIcon,
} from "@/components/icons";
import { cn } from "@/lib/utils";

interface TabConfig {
  id: string;
  label: string;
  icon: AppIcon;
  badge?: string;
  header: string;
  description: string;
}

const TABS: TabConfig[] = [
  {
    id: "overview",
    label: "Overview",
    icon: LayoutDashboardIcon,
    header: "Overview",
    description: "Organic growth across every website.",
  },
  {
    id: "opportunities",
    label: "Opportunities",
    icon: LightbulbIcon,
    header: "Opportunities",
    description: "The pages most worth building next.",
    badge: "24",
  },
  {
    id: "pages",
    label: "Pages",
    icon: FileTextIcon,
    header: "Review queue",
    description: "Drafts waiting for your approval.",
    badge: "3",
  },
  {
    id: "keywords",
    label: "Keywords",
    icon: SearchIcon,
    header: "Keywords",
    description: "Tracked terms with intent and volume.",
  },
];

type BentoCardProps = {
  eyebrow?: string;
  title?: string;
  className?: string;
};

export default function BentoCard({
  eyebrow = "Workspace",
  title = "Every website, keyword and page in one calm, fast workspace.",
  className,
}: BentoCardProps) {
  const [activeTab, setActiveTab] = useState(TABS[0]!);

  const content = useMemo(() => {
    switch (activeTab.id) {
      case "overview":
        return <OverviewPanel />;
      case "opportunities":
        return <OpportunitiesPanel />;
      case "pages":
        return <PagesPanel />;
      case "keywords":
        return <KeywordsPanel />;
      default:
        return null;
    }
  }, [activeTab.id]);

  return (
    <div className={cn("group relative flex h-full w-full flex-col overflow-hidden rounded-2xl border bg-card", className)}>
      <div className="relative z-10 space-y-2 p-6 sm:p-8">
        <p className="font-mono text-[11px] tracking-[0.18em] text-muted-foreground uppercase">{eyebrow}</p>
        <p className="max-w-[480px] text-xl leading-snug font-medium tracking-tight text-foreground sm:text-2xl">
          {title}
        </p>
      </div>

      <div className="relative min-h-[280px] w-full flex-1 overflow-hidden sm:min-h-[320px]">
        <div className="absolute top-16 left-16 h-full w-full rounded-3xl border border-border/50 bg-muted opacity-80" />

        <div className="absolute top-8 left-6 flex h-full w-full flex-col overflow-hidden rounded-tl-3xl bg-background shadow-xl ring-6 ring-border sm:left-24">
          <div className="relative flex items-center rounded-tl-3xl border-b border-border/70 px-5 py-4">
            <div className="flex gap-1.5">
              <div className="size-2 rounded-full bg-muted-foreground/20" />
              <div className="size-2 rounded-full bg-muted-foreground/20" />
              <div className="size-2 rounded-full bg-muted-foreground/20" />
            </div>
            <span className="absolute left-1/2 -translate-x-1/2 font-mono text-[10px] tracking-widest text-muted-foreground/60 uppercase">
              rankwell
            </span>
          </div>

          <div className="flex flex-1 overflow-hidden">
            <div role="tablist" aria-label="Workspace sections" className="flex w-36 flex-col gap-1 border-r border-border/30 p-2 pt-6">
              <LayoutGroup id="bento-card-tabs">
                {TABS.map((tab) => {
                  const isActive = activeTab.id === tab.id;
                  const Icon = tab.icon;
                  return (
                    <button
                      key={tab.id}
                      role="tab"
                      aria-selected={isActive}
                      onClick={() => setActiveTab(tab)}
                      className={cn(
                        "relative flex cursor-pointer items-center gap-1.5 rounded-xl p-2 text-xs transition-colors",
                        isActive ? "text-foreground" : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      <Icon className="relative z-20 size-3.5 shrink-0" weight={isActive ? "fill" : "regular"} />
                      <span className="relative z-20 truncate font-medium">{tab.label}</span>
                      {tab.badge && (
                        <span
                          className={cn(
                            "relative z-20 ml-auto rounded-md border px-1 py-0.5 text-[8px] leading-none tabular-nums transition-all",
                            isActive
                              ? "border-foreground/20 bg-foreground text-background"
                              : "border-transparent bg-muted text-muted-foreground",
                          )}
                        >
                          {tab.badge}
                        </span>
                      )}
                      {isActive && (
                        <motion.div
                          layoutId="bento-sidebar-pill"
                          className="absolute left-0 z-30 h-4 w-[2px] rounded-full bg-foreground"
                          transition={{ type: "spring", bounce: 0.2, duration: 0.6 }}
                        />
                      )}
                      {isActive && (
                        <motion.div
                          layoutId="bento-background-indicator"
                          className="absolute inset-0 rounded-lg border border-border/40 bg-muted"
                          transition={{ type: "spring", bounce: 0.2, duration: 0.6 }}
                        />
                      )}
                    </button>
                  );
                })}
              </LayoutGroup>
            </div>

            <div className="relative flex flex-1 flex-col gap-4 overflow-hidden bg-background p-5 pt-6">
              <header className="flex flex-col gap-0.5">
                <h3 className="line-clamp-1 text-xs font-semibold tracking-tight text-foreground uppercase opacity-60">
                  {activeTab.header}
                </h3>
                <p className="line-clamp-1 text-[10px] leading-tight text-muted-foreground">{activeTab.description}</p>
              </header>

              <AnimatePresence mode="popLayout" initial={false}>
                <motion.div
                  key={activeTab.id}
                  initial={{ opacity: 0, y: 8, filter: "blur(4px)" }}
                  animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                  exit={{ opacity: 0, y: -8, filter: "blur(4px)" }}
                  transition={{ duration: 0.3, ease: [0.23, 1, 0.32, 1] }}
                  className="flex-1"
                >
                  {content}
                </motion.div>
              </AnimatePresence>

              <div className="pointer-events-none absolute right-0 bottom-0 left-0 z-20 h-10 bg-linear-to-t from-background to-transparent" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

const OverviewPanel = () => (
  <div className="flex h-full flex-col gap-3">
    <div className="relative overflow-hidden rounded-xl border border-border/40 bg-linear-to-br from-background to-muted/30 p-3.5">
      <div className="relative z-10 flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <span className="text-[9px] font-medium text-muted-foreground">Organic clicks, 28 days</span>
          <ArrowUpRightIcon className="size-3 text-success" weight="bold" />
        </div>
        <span className="text-xl font-medium tracking-tight text-foreground tabular-nums">18,420</span>
        <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-muted">
          <motion.div
            initial={{ width: 0 }}
            animate={{ width: "72%" }}
            transition={{ duration: 0.8, ease: [0.23, 1, 0.32, 1] }}
            className="h-full rounded-full bg-foreground"
          />
        </div>
        <span className="text-[9px] text-muted-foreground">+32% vs previous period</span>
      </div>
      <TrendingUpIcon className="absolute -right-2 -bottom-3 size-16 rotate-12 opacity-[0.06]" />
    </div>
    <div className="grid grid-cols-2 gap-2">
      {[
        { value: "412k", label: "Impressions" },
        { value: "7.2", label: "Avg. position" },
      ].map((s) => (
        <div key={s.label} className="flex flex-col rounded-xl border border-border/40 bg-background/50 p-3">
          <span className="text-[11px] font-medium text-foreground tabular-nums">{s.value}</span>
          <span className="text-[8px] font-medium text-muted-foreground uppercase">{s.label}</span>
        </div>
      ))}
    </div>
  </div>
);

const OpportunitiesPanel = () => (
  <div className="flex h-full flex-col overflow-hidden rounded-xl border border-border/40 bg-background/50">
    {[
      { page: "Dental implants in Lisbon", score: 94 },
      { page: "Invisalign vs braces", score: 88 },
      { page: "Emergency dentist in Porto", score: 81 },
      { page: "Teeth whitening for teens", score: 72 },
    ].map((row) => (
      <div key={row.page} className="flex items-center gap-3 border-b border-border/40 px-3 py-2 last:border-b-0">
        <span className="min-w-0 flex-1 truncate text-[10px] font-medium text-foreground">{row.page}</span>
        <span className="h-1 w-10 overflow-hidden rounded-full bg-muted">
          <motion.span
            initial={{ width: 0 }}
            animate={{ width: `${row.score}%` }}
            transition={{ duration: 0.6 }}
            className="block h-full rounded-full bg-foreground"
          />
        </span>
        <span className="w-5 text-right text-[10px] text-foreground tabular-nums">{row.score}</span>
      </div>
    ))}
  </div>
);

const PagesPanel = () => (
  <div className="flex h-full flex-col gap-2">
    {[
      { title: "Plumber in Leeds", meta: "11/11 checks · v2" },
      { title: "CRM for law firms", meta: "11/11 checks · v1" },
      { title: "Hair salon in Nairobi", meta: "10/11 checks · v3" },
    ].map((p) => (
      <div key={p.title} className="flex items-center gap-2.5 rounded-xl border border-border/40 bg-background/50 p-2.5">
        <span className="flex size-6 items-center justify-center rounded-md border border-border/40 bg-muted/50">
          <FileTextIcon className="size-3 text-muted-foreground" />
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-[10px] font-medium text-foreground">{p.title}</span>
          <span className="text-[8px] text-muted-foreground uppercase tabular-nums">{p.meta}</span>
        </span>
        <span className="flex items-center gap-1 rounded-md bg-foreground px-1.5 py-1 text-[8px] font-semibold text-background">
          <CircleCheckIcon className="size-2.5" weight="fill" />
          Approve
        </span>
      </div>
    ))}
  </div>
);

const KeywordsPanel = () => (
  <div className="flex h-full flex-col overflow-hidden rounded-xl border border-border/40 bg-background/50">
    <div className="flex items-center justify-between border-b border-border/40 bg-muted/30 px-3 py-2">
      <span className="text-[9px] font-semibold tracking-wider text-muted-foreground uppercase">Tracked</span>
      <span className="text-[8px] text-muted-foreground">428 keywords</span>
    </div>
    {[
      ["dentist near me", "49.5k", "Local"],
      ["dental implants cost", "18.1k", "Commercial"],
      ["invisalign vs braces", "9.9k", "Compare"],
    ].map(([kw, vol, intent]) => (
      <div key={kw} className="flex items-center gap-2 px-3 py-2 text-[10px]">
        <span className="min-w-0 flex-1 truncate font-medium text-foreground">{kw}</span>
        <span className="text-muted-foreground tabular-nums">{vol}</span>
        <span className="rounded-full bg-muted px-1.5 py-0.5 text-[8px] text-muted-foreground">{intent}</span>
      </div>
    ))}
  </div>
);
