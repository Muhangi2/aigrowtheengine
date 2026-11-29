import Link from "next/link";
import {
  ArrowRightIcon,
  ArrowUpRightIcon,
  BuildingsIcon,
  ChartLineUpIcon,
  CircleCheckIcon,
  ClockCounterClockwiseIcon,
  FileTextIcon,
  GaugeIcon,
  GlobeIcon,
  GoogleLogoIcon,
  LightbulbIcon,
  LinkIcon,
  ListChecksIcon,
  LockKeyIcon,
  MapPinIcon,
  PlusIcon,
  SealCheckIcon,
  SearchIcon,
  SendIcon,
  ShieldCheckIcon,
  SparklesIcon,
  StackIcon,
  TargetIcon,
  TreeStructureIcon,
  UsersFourIcon,
  WandSparklesIcon,
  type AppIcon,
} from "@/components/icons";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { ProductPreview } from "./_components/product-preview";
import { SiteFooter } from "./_components/site-footer";
import { SiteHeader } from "./_components/site-header";

export default function HomePage() {
  return (
    <div className="flex flex-1 flex-col">
      <SiteHeader />
      <main className="flex-1 overflow-x-clip">
        <Hero />
        <Integrations />
        <Workflow />
        <Features />
        <QualitySection />
        <GlobalSection />
        <Faq />
        <FinalCta />
      </main>
      <SiteFooter />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Building blocks                                                     */
/* ------------------------------------------------------------------ */

function Section({
  id,
  className,
  children,
}: {
  id?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} className={cn("scroll-mt-20 px-4 py-20 sm:px-6 sm:py-28", className)}>
      <div className="mx-auto w-full max-w-6xl">{children}</div>
    </section>
  );
}

function Eyebrow({ icon: Icon, children }: { icon: AppIcon; children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-sm font-medium text-primary">
      <Icon className="size-4" weight="duotone" aria-hidden />
      {children}
    </span>
  );
}

function SectionHeading({
  eyebrow,
  icon,
  title,
  description,
  align = "center",
}: {
  eyebrow: string;
  icon: AppIcon;
  title: React.ReactNode;
  description: string;
  align?: "center" | "left";
}) {
  return (
    <div
      className={cn(
        "flex max-w-2xl flex-col gap-4",
        align === "center" && "mx-auto items-center text-center",
      )}
    >
      <Eyebrow icon={icon}>{eyebrow}</Eyebrow>
      <h2 className="text-3xl font-semibold text-balance sm:text-4xl lg:text-[2.75rem] lg:leading-[1.1]">
        {title}
      </h2>
      <p className="text-lg text-pretty text-muted-foreground">{description}</p>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Hero                                                                */
/* ------------------------------------------------------------------ */

function Hero() {
  return (
    <section id="product" className="relative scroll-mt-20 px-4 pt-16 pb-24 sm:px-6 sm:pt-24 sm:pb-32">
      <div aria-hidden className="bg-grid absolute inset-0 -z-10 opacity-70" />
      <div
        aria-hidden
        className="absolute inset-x-0 -top-40 -z-10 mx-auto h-[480px] max-w-4xl bg-[radial-gradient(50%_50%_at_50%_50%,color-mix(in_oklch,var(--brand-2)_22%,transparent),transparent)] blur-3xl"
      />

      <div className="mx-auto flex max-w-4xl flex-col items-center text-center">
        <Link
          href="/sign-up"
          className="group inline-flex items-center gap-2 rounded-full border bg-background/70 py-1 pr-3 pl-1 text-sm shadow-xs backdrop-blur transition-colors hover:border-primary/40"
        >
          <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
            New
          </span>
          <span className="text-muted-foreground">
            WordPress publishing & Search Console analytics
          </span>
          <ArrowRightIcon
            className="size-3.5 text-muted-foreground transition-transform group-hover:translate-x-0.5"
            aria-hidden
          />
        </Link>

        <h1 className="mt-8 text-[2.75rem] leading-[1.05] font-semibold tracking-[-0.035em] text-balance sm:text-6xl lg:text-7xl">
          Turn keyword research into{" "}
          <span className="text-gradient">pages that rank</span>
        </h1>

        <p className="mt-6 max-w-2xl text-lg text-pretty text-muted-foreground sm:text-xl">
          The AI content engine for SEO agencies. Find the pages worth building,
          generate them on-brand, check every one for quality and publish to
          your clients&apos; sites — from a single workspace.
        </p>

        <div className="mt-10 flex w-full flex-col items-center justify-center gap-3 sm:w-auto sm:flex-row">
          <Button
            size="lg"
            className="h-11 w-full px-5 text-[0.95rem] shadow-lg shadow-primary/25 sm:w-auto"
            render={<Link href="/sign-up" />}
            nativeButton={false}
          >
            Start building pages
            <ArrowRightIcon data-icon="inline-end" weight="bold" />
          </Button>
          <Button
            size="lg"
            variant="outline"
            className="h-11 w-full px-5 text-[0.95rem] sm:w-auto"
            render={<Link href="/dashboard" />}
            nativeButton={false}
          >
            Open dashboard
          </Button>
        </div>

        <ul className="mt-8 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-sm text-muted-foreground">
          {["Human review before anything goes live", "Role-based team access", "Works with WordPress"].map(
            (item) => (
              <li key={item} className="flex items-center gap-1.5">
                <CircleCheckIcon className="size-4 text-primary" weight="fill" aria-hidden />
                {item}
              </li>
            ),
          )}
        </ul>
      </div>

      <div className="mt-16 sm:mt-20">
        <ProductPreview />
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Integrations                                                        */
/* ------------------------------------------------------------------ */

function Integrations() {
  const items: { icon: AppIcon; label: string }[] = [
    { icon: GlobeIcon, label: "WordPress" },
    { icon: GoogleLogoIcon, label: "Google Search Console" },
    { icon: SparklesIcon, label: "OpenAI" },
    { icon: FileTextIcon, label: "CSV keyword import" },
    { icon: ShieldCheckIcon, label: "Secure team sign-in" },
    { icon: TreeStructureIcon, label: "JSON-LD schema" },
  ];
  return (
    <section aria-label="Integrations" className="border-y bg-muted/30 px-4 py-10 sm:px-6">
      <div className="mx-auto flex max-w-6xl flex-col items-center gap-6 lg:flex-row lg:justify-between">
        <p className="shrink-0 text-sm font-medium text-muted-foreground">
          Plugs into the stack your agency already runs
        </p>
        <ul className="flex flex-wrap items-center justify-center gap-x-8 gap-y-4">
          {items.map(({ icon: Icon, label }) => (
            <li key={label} className="flex items-center gap-2 text-sm font-medium text-foreground/70">
              <Icon className="size-5" weight="duotone" aria-hidden />
              {label}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Workflow                                                            */
/* ------------------------------------------------------------------ */

const steps: { icon: AppIcon; title: string; body: string }[] = [
  {
    icon: SearchIcon,
    title: "Research",
    body: "Import keywords from CSV or add them by hand. Intent, volume and difficulty stay attached to every client website.",
  },
  {
    icon: TargetIcon,
    title: "Prioritise",
    body: "Combine services, locations and use cases into opportunities, scored so your team always works on the highest-impact pages first.",
  },
  {
    icon: WandSparklesIcon,
    title: "Generate",
    body: "AI drafts complete pages from proven templates, using each client's brand voice, services and business details.",
  },
  {
    icon: SendIcon,
    title: "Publish & measure",
    body: "Approve, publish to WordPress, then watch clicks, impressions and rankings flow back from Search Console.",
  },
];

function Workflow() {
  return (
    <Section id="workflow">
      <SectionHeading
        eyebrow="How it works"
        icon={StackIcon}
        title="From a keyword list to live pages in four steps"
        description="One connected workflow replaces the spreadsheets, docs and copy-paste between tools."
      />
      <ol className="relative mt-16 grid gap-6 md:grid-cols-2 lg:grid-cols-4">
        <div
          aria-hidden
          className="absolute top-6 right-[12.5%] left-[12.5%] hidden h-px bg-gradient-to-r from-transparent via-border to-transparent lg:block"
        />
        {steps.map(({ icon: Icon, title, body }, i) => (
          <li key={title} className="relative flex flex-col gap-4">
            <span className="relative flex size-12 items-center justify-center rounded-xl border bg-card shadow-xs">
              <Icon className="size-6 text-primary" weight="duotone" aria-hidden />
              <span className="absolute -top-2 -right-2 flex size-5 items-center justify-center rounded-full bg-foreground text-[10px] font-semibold text-background tabular-nums">
                {i + 1}
              </span>
            </span>
            <h3 className="text-lg font-semibold">{title}</h3>
            <p className="text-sm leading-relaxed text-muted-foreground">{body}</p>
          </li>
        ))}
      </ol>
    </Section>
  );
}

/* ------------------------------------------------------------------ */
/* Features (bento)                                                    */
/* ------------------------------------------------------------------ */

function FeatureCard({
  icon: Icon,
  title,
  body,
  className,
  children,
}: {
  icon: AppIcon;
  title: string;
  body: string;
  className?: string;
  children?: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        "group relative flex flex-col overflow-hidden rounded-2xl border bg-card p-6 transition-shadow hover:shadow-elevated",
        className,
      )}
    >
      <span className="flex size-10 items-center justify-center rounded-lg bg-primary/10 text-primary ring-1 ring-primary/15">
        <Icon className="size-5" weight="duotone" aria-hidden />
      </span>
      <h3 className="mt-5 text-lg font-semibold">{title}</h3>
      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{body}</p>
      {children && <div className="mt-6 flex-1">{children}</div>}
    </div>
  );
}

function Features() {
  return (
    <Section id="features" className="bg-muted/30">
      <SectionHeading
        eyebrow="Platform"
        icon={SparklesIcon}
        title={
          <>
            Everything an agency needs to{" "}
            <span className="text-gradient">scale SEO content</span>
          </>
        }
        description="Built for teams running dozens of client sites, not a single blog."
      />

      <div className="mt-16 grid gap-4 md:grid-cols-6">
        <FeatureCard
          className="md:col-span-4"
          icon={WandSparklesIcon}
          title="AI page generation from proven templates"
          body="Service-in-location pages, head-to-head comparisons and use-case pages, written in each client's voice with structured data included."
        >
          <div className="grid gap-2 sm:grid-cols-3" aria-hidden>
            {[
              { icon: MapPinIcon, label: "Service × location", sample: "Plumbing in Manchester" },
              { icon: ArrowUpRightIcon, label: "Comparison", sample: "Notion vs Confluence" },
              { icon: UsersFourIcon, label: "Use case", sample: "CRM for law firms" },
            ].map(({ icon: Icon, label, sample }) => (
              <div key={label} className="rounded-lg border bg-background/60 p-3">
                <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                  <Icon className="size-3.5" aria-hidden />
                  {label}
                </div>
                <p className="mt-1.5 truncate text-sm font-medium">{sample}</p>
              </div>
            ))}
          </div>
        </FeatureCard>

        <FeatureCard
          className="md:col-span-2"
          icon={LightbulbIcon}
          title="Opportunity scoring"
          body="Every potential page gets a priority score, so effort goes where it moves rankings."
        >
          <div className="space-y-2" aria-hidden>
            {[92, 78, 64].map((score, i) => (
              <div key={score} className="flex items-center gap-3 text-xs">
                <span className="w-6 text-muted-foreground tabular-nums">#{i + 1}</span>
                <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                  <span className="block h-full rounded-full bg-gradient-to-r from-primary to-brand-2" style={{ width: `${score}%` }} />
                </span>
                <span className="w-6 text-right font-medium tabular-nums">{score}</span>
              </div>
            ))}
          </div>
        </FeatureCard>

        <FeatureCard
          className="md:col-span-2"
          icon={LinkIcon}
          title="Automatic internal linking"
          body="Suggests relevant links between a client's pages, so new content strengthens the whole site."
        />

        <FeatureCard
          className="md:col-span-2"
          icon={ClockCounterClockwiseIcon}
          title="Versions & review"
          body="Every edit is versioned. Editors review, approve or roll back before anything is published."
        />

        <FeatureCard
          className="md:col-span-2"
          icon={ChartLineUpIcon}
          title="Search performance"
          body="Clicks, impressions, CTR and position per page, synced from Google Search Console."
        />

        <FeatureCard
          className="md:col-span-3"
          icon={BuildingsIcon}
          title="Multi-client workspaces"
          body="Each client gets a workspace with its own websites, brand profile, keywords and pages — cleanly separated."
        />

        <FeatureCard
          className="md:col-span-3"
          icon={LockKeyIcon}
          title="Roles, permissions & audit trail"
          body="Owner, admin, editor and viewer roles, with a full audit log of who changed what and when."
        />
      </div>
    </Section>
  );
}

/* ------------------------------------------------------------------ */
/* Quality                                                             */
/* ------------------------------------------------------------------ */

const qualityChecks = [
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

function QualitySection() {
  return (
    <Section>
      <div className="grid items-center gap-12 lg:grid-cols-2 lg:gap-16">
        <SectionHeading
          align="left"
          eyebrow="Quality built in"
          icon={SealCheckIcon}
          title="AI speed, without AI slop"
          description="Every generated page runs through automated checks before a human ever reviews it. Problems are flagged with a clear explanation, not buried."
        />
        <div className="relative rounded-2xl border bg-card p-6 shadow-elevated">
          <div className="flex items-center justify-between border-b pb-4">
            <div>
              <p className="text-sm font-semibold">Quality report</p>
              <p className="text-xs text-muted-foreground">Dental implants in Lisbon</p>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-success/15 px-2.5 py-1 text-xs font-medium text-success">
              <GaugeIcon className="size-3.5" weight="fill" aria-hidden />
              {qualityChecks.length}/{qualityChecks.length} passed
            </span>
          </div>
          <ul className="mt-4 grid gap-x-6 gap-y-2.5 sm:grid-cols-2">
            {qualityChecks.map((check) => (
              <li key={check} className="flex items-center gap-2 text-sm">
                <CircleCheckIcon className="size-4 shrink-0 text-success" weight="fill" aria-hidden />
                {check}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </Section>
  );
}

/* ------------------------------------------------------------------ */
/* Global                                                              */
/* ------------------------------------------------------------------ */

function GlobalSection() {
  const stats = [
    { value: "11", label: "automated quality checks on every page" },
    { value: "3", label: "battle-tested page templates" },
    { value: "4", label: "team roles with fine-grained permissions" },
    { value: "100%", label: "of pages human-approved before publishing" },
  ];
  return (
    <section className="relative overflow-hidden bg-foreground px-4 py-20 text-background sm:px-6 sm:py-28 dark:bg-card dark:text-foreground">
      <div
        aria-hidden
        className="absolute -top-1/2 left-1/2 -z-0 size-[900px] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,color-mix(in_oklch,var(--primary)_35%,transparent),transparent)] opacity-60"
      />
      <div className="relative mx-auto grid max-w-6xl gap-12 lg:grid-cols-2 lg:items-center">
        <div className="flex flex-col gap-4">
          <span className="inline-flex items-center gap-1.5 text-sm font-medium text-[color-mix(in_oklch,var(--primary),white_45%)]">
            <GlobeIcon className="size-4" weight="duotone" aria-hidden />
            Built for every market
          </span>
          <h2 className="text-3xl font-semibold text-balance sm:text-4xl lg:text-[2.75rem] lg:leading-[1.1]">
            One platform for clients in every city, country and niche
          </h2>
          <p className="text-lg text-pretty opacity-70">
            Location pages for any market, brand voice per client and a
            workflow your team can run from anywhere. Add a client in minutes
            and start shipping pages the same day.
          </p>
        </div>
        <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl bg-background/10 ring-1 ring-background/10 dark:bg-foreground/10 dark:ring-foreground/10">
          {stats.map((s) => (
            <div key={s.label} className="flex flex-col gap-1 bg-foreground p-6 dark:bg-card">
              <dt className="order-2 text-sm opacity-60">{s.label}</dt>
              <dd className="order-1 text-4xl font-semibold tracking-tight tabular-nums">{s.value}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* FAQ                                                                 */
/* ------------------------------------------------------------------ */

const faqs = [
  {
    q: "Who is AI Growth Engine for?",
    a: "Digital marketing and SEO agencies that manage content for many client websites and want to produce high-quality, search-focused pages at scale.",
  },
  {
    q: "Does anything get published without review?",
    a: "No. Generated pages start as drafts. They pass automated quality checks and must be approved by someone on your team before they can be published.",
  },
  {
    q: "Which CMS platforms are supported?",
    a: "WordPress publishing is built in, using application passwords. More platforms are on the roadmap.",
  },
  {
    q: "How is performance measured?",
    a: "Connect a client's Google Search Console property and clicks, impressions, CTR and average position sync automatically for each page.",
  },
  {
    q: "Can my whole team use it?",
    a: "Yes. Invite teammates with owner, admin, editor or viewer roles. Every important action is recorded in an audit log.",
  },
];

function Faq() {
  return (
    <Section id="faq">
      <div className="grid gap-12 lg:grid-cols-[1fr_1.5fr] lg:gap-16">
        <SectionHeading
          align="left"
          eyebrow="FAQ"
          icon={ListChecksIcon}
          title="Questions, answered"
          description="Can't find what you're looking for? Sign up and explore the product — it takes a minute."
        />
        <div className="divide-y rounded-2xl border bg-card">
          {faqs.map((f) => (
            <details key={f.q} className="group px-6 [&_summary::-webkit-details-marker]:hidden">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-5 font-medium">
                {f.q}
                <PlusIcon
                  className="size-4 shrink-0 text-muted-foreground transition-transform duration-200 group-open:rotate-45"
                  weight="bold"
                  aria-hidden
                />
              </summary>
              <p className="-mt-1 pb-5 text-sm leading-relaxed text-muted-foreground">{f.a}</p>
            </details>
          ))}
        </div>
      </div>
    </Section>
  );
}

/* ------------------------------------------------------------------ */
/* Final CTA                                                           */
/* ------------------------------------------------------------------ */

function FinalCta() {
  return (
    <section className="px-4 pb-24 sm:px-6">
      <div className="relative mx-auto max-w-6xl overflow-hidden rounded-3xl bg-gradient-to-br from-primary via-[color-mix(in_oklch,var(--primary),var(--brand-2)_45%)] to-brand-2 px-6 py-16 text-center text-white shadow-elevated sm:px-12 sm:py-20">
        <div aria-hidden className="bg-grid absolute inset-0 opacity-20 [mask-image:radial-gradient(ellipse_at_center,#000,transparent_75%)]" />
        <div className="relative mx-auto flex max-w-2xl flex-col items-center gap-6">
          <h2 className="text-3xl font-semibold text-balance sm:text-5xl">
            Ship your next 100 pages this month
          </h2>
          <p className="text-lg text-pretty text-white/80">
            Set up your first client in minutes. Your team, your workflow, your clients&apos; growth.
          </p>
          <div className="flex flex-col gap-3 sm:flex-row">
            <Button
              size="lg"
              className="h-11 bg-white px-5 text-[0.95rem] text-[oklch(0.25_0.08_277)] hover:bg-white/90"
              render={<Link href="/sign-up" />}
              nativeButton={false}
            >
              Get started
              <ArrowRightIcon data-icon="inline-end" weight="bold" />
            </Button>
            <Button
              size="lg"
              variant="ghost"
              className="h-11 px-5 text-[0.95rem] text-white hover:bg-white/15 hover:text-white"
              render={<Link href="/sign-in" />}
              nativeButton={false}
            >
              Sign in
            </Button>
          </div>
        </div>
      </div>
    </section>
  );
}
