import {
  CircleCheckIcon,
  FileTextIcon,
  GlobeIcon,
  LayoutDashboardIcon,
  LightbulbIcon,
  SendIcon,
  SearchIcon,
  SealCheckIcon,
  TrendingUpIcon,
} from "@/components/icons";
import { LogoMark } from "@/components/shared/logo";
import { cn } from "@/lib/utils";

/**
 * A static, illustrative rendering of the dashboard for the landing page.
 * Pure markup: no data fetching, no client JavaScript.
 */
export function ProductPreview() {
  return (
    <div className="relative mx-auto w-full max-w-5xl">
      {/* Glow */}
      <div
        aria-hidden
        className="absolute -inset-x-10 -top-10 bottom-0 -z-10 rounded-[3rem] bg-[radial-gradient(60%_50%_at_50%_30%,color-mix(in_oklch,var(--primary)_28%,transparent),transparent)] blur-2xl"
      />

      <div
        role="img"
        aria-label="Preview of the AI Growth Engine dashboard showing SEO opportunities, quality checks and search performance"
        className="overflow-hidden rounded-2xl border bg-card/80 shadow-elevated ring-1 ring-foreground/5 backdrop-blur"
      >
        {/* Window chrome */}
        <div className="flex items-center gap-2 border-b bg-muted/40 px-4 py-2.5">
          <span className="size-2.5 rounded-full bg-[#ff5f57]" />
          <span className="size-2.5 rounded-full bg-[#febc2e]" />
          <span className="size-2.5 rounded-full bg-[#28c840]" />
          <div className="mx-auto flex h-6 w-full max-w-xs items-center justify-center gap-1.5 rounded-md bg-background/80 px-3 text-[11px] text-muted-foreground ring-1 ring-border">
            <span className="size-1.5 rounded-full bg-success" />
            Your agency workspace
          </div>
        </div>

        <div className="grid grid-cols-12" aria-hidden>
          {/* Sidebar */}
          <aside className="col-span-3 hidden flex-col gap-1 border-r bg-sidebar p-3 md:flex">
            <div className="mb-3 flex items-center gap-2 px-1.5 text-xs font-semibold">
              <LogoMark className="size-6" />
              Growth Engine
            </div>
            {[
              { icon: LayoutDashboardIcon, label: "Dashboard", active: false },
              { icon: LightbulbIcon, label: "Opportunities", active: true },
              { icon: FileTextIcon, label: "Pages", active: false },
              { icon: SearchIcon, label: "Keywords", active: false },
              { icon: GlobeIcon, label: "Websites", active: false },
              { icon: TrendingUpIcon, label: "Analytics", active: false },
            ].map(({ icon: Icon, label, active }) => (
              <div
                key={label}
                className={cn(
                  "flex items-center gap-2 rounded-md px-2 py-1.5 text-xs",
                  active
                    ? "bg-sidebar-accent font-medium text-sidebar-accent-foreground"
                    : "text-muted-foreground",
                )}
              >
                <Icon className={cn("size-3.5", active && "text-primary")} weight={active ? "fill" : "regular"} />
                {label}
              </div>
            ))}
          </aside>

          {/* Main */}
          <div className="col-span-12 space-y-4 p-4 sm:p-5 md:col-span-9">
            <div className="flex items-end justify-between gap-4">
              <div>
                <p className="text-[11px] text-muted-foreground">Northwind Dental · northwind.example</p>
                <p className="text-sm font-semibold">SEO opportunities</p>
              </div>
              <span className="inline-flex items-center gap-1 rounded-md bg-primary px-2 py-1 text-[11px] font-medium text-primary-foreground">
                <SendIcon className="size-3" weight="fill" />
                Generate 12 pages
              </span>
            </div>

            <div className="grid grid-cols-3 gap-3">
              {[
                { label: "Clicks (28d)", value: "18.4k", delta: "+32%" },
                { label: "Impressions", value: "412k", delta: "+21%" },
                { label: "Avg. position", value: "7.2", delta: "+2.4" },
              ].map((s) => (
                <div key={s.label} className="rounded-lg border bg-background/60 p-2.5">
                  <p className="text-[10px] text-muted-foreground">{s.label}</p>
                  <div className="flex items-baseline justify-between">
                    <p className="text-base font-semibold tabular-nums">{s.value}</p>
                    <p className="text-[10px] font-medium text-success">{s.delta}</p>
                  </div>
                </div>
              ))}
            </div>

            <div className="grid gap-3 lg:grid-cols-5">
              {/* Opportunity table */}
              <div className="overflow-hidden rounded-lg border bg-background/60 lg:col-span-3">
                <div className="grid grid-cols-12 border-b bg-muted/40 px-3 py-1.5 text-[10px] font-medium text-muted-foreground">
                  <span className="col-span-7">Page</span>
                  <span className="col-span-2 text-right">Score</span>
                  <span className="col-span-3 text-right">Status</span>
                </div>
                {[
                  { page: "Dental implants in Lisbon", score: 94, status: "Published", tone: "success" },
                  { page: "Invisalign vs braces", score: 88, status: "In review", tone: "primary" },
                  { page: "Emergency dentist in Porto", score: 81, status: "Generating", tone: "warning" },
                  { page: "Teeth whitening for teens", score: 76, status: "Planned", tone: "muted" },
                ].map((row) => (
                  <div key={row.page} className="grid grid-cols-12 items-center border-b px-3 py-2 text-[11px] last:border-b-0">
                    <span className="col-span-7 truncate font-medium">{row.page}</span>
                    <span className="col-span-2 flex items-center justify-end gap-1.5 tabular-nums">
                      <span className="hidden h-1 w-8 overflow-hidden rounded-full bg-muted sm:block">
                        <span className="block h-full rounded-full bg-primary" style={{ width: `${row.score}%` }} />
                      </span>
                      {row.score}
                    </span>
                    <span className="col-span-3 flex justify-end">
                      <span
                        className={cn(
                          "rounded-full px-1.5 py-0.5 text-[10px] font-medium",
                          row.tone === "success" && "bg-success/15 text-success",
                          row.tone === "primary" && "bg-primary/12 text-primary",
                          row.tone === "warning" && "bg-warning/20 text-[color-mix(in_oklch,var(--warning),var(--foreground)_45%)]",
                          row.tone === "muted" && "bg-muted text-muted-foreground",
                        )}
                      >
                        {row.status}
                      </span>
                    </span>
                  </div>
                ))}
              </div>

              {/* Trend */}
              <div className="flex flex-col rounded-lg border bg-background/60 p-3 lg:col-span-2">
                <div className="flex items-center justify-between">
                  <p className="text-[11px] font-medium">Organic clicks</p>
                  <p className="text-[10px] text-muted-foreground">Last 90 days</p>
                </div>
                <svg viewBox="0 0 200 80" className="mt-2 h-24 w-full flex-1" preserveAspectRatio="none">
                  <defs>
                    <linearGradient id="preview-area" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0" stopColor="var(--primary)" stopOpacity="0.35" />
                      <stop offset="1" stopColor="var(--primary)" stopOpacity="0" />
                    </linearGradient>
                  </defs>
                  <path
                    d="M0 70 L20 66 L40 68 L60 58 L80 60 L100 48 L120 44 L140 34 L160 30 L180 18 L200 10 L200 80 L0 80 Z"
                    fill="url(#preview-area)"
                  />
                  <path
                    d="M0 70 L20 66 L40 68 L60 58 L80 60 L100 48 L120 44 L140 34 L160 30 L180 18 L200 10"
                    fill="none"
                    stroke="var(--primary)"
                    strokeWidth="2"
                    vectorEffect="non-scaling-stroke"
                    strokeLinejoin="round"
                  />
                </svg>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Floating cards */}
      <div
        aria-hidden
        className="absolute -bottom-6 -left-4 hidden w-60 animate-float rounded-xl border bg-popover/95 p-3 shadow-elevated backdrop-blur sm:block lg:-left-12"
      >
        <div className="flex items-center gap-2 text-xs font-medium">
          <SealCheckIcon className="size-4 text-success" weight="fill" />
          Quality checks passed
        </div>
        <ul className="mt-2 space-y-1 text-[11px] text-muted-foreground">
          {["SEO title & meta", "Structured data", "No duplicate content"].map((c) => (
            <li key={c} className="flex items-center gap-1.5">
              <CircleCheckIcon className="size-3 text-success" weight="fill" />
              {c}
            </li>
          ))}
        </ul>
      </div>
      <div
        aria-hidden
        className="absolute -top-5 -right-3 hidden animate-float rounded-xl border bg-popover/95 px-3 py-2 shadow-elevated backdrop-blur [animation-delay:-3s] sm:block lg:-right-10"
      >
        <div className="flex items-center gap-2 text-xs">
          <span className="flex size-6 items-center justify-center rounded-md bg-primary/12 text-primary">
            <SendIcon className="size-3.5" weight="fill" />
          </span>
          <div>
            <p className="font-medium">Published to WordPress</p>
            <p className="text-[10px] text-muted-foreground">/dental-implants-lisbon · just now</p>
          </div>
        </div>
      </div>
    </div>
  );
}
