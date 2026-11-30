import Link from "next/link";
import {
  ArrowRightIcon,
  ArrowUpRightIcon,
  BuildingsIcon,
  ChartLineUpIcon,
  CircleCheckIcon,
  ClockCounterClockwiseIcon,
  FileTextIcon,
  GlobeIcon,
  GoogleLogoIcon,
  LightbulbIcon,
  LinkIcon,
  LockKeyIcon,
  MapPinIcon,
  PlusIcon,
  ShieldCheckIcon,
  SparklesIcon,
  TreeStructureIcon,
  UsersFourIcon,
  WandSparklesIcon,
  type AppIcon,
} from "@/components/icons";
import { GrainGradient } from "@/components/brand/grain-gradient";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { ProductPreview } from "./_components/product-preview";
import { SiteFooter } from "./_components/site-footer";
import { SiteHeader } from "./_components/site-header";
import { WorkflowTabs } from "./_components/workflow-tabs";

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
        <Numbers />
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

function Section({ id, className, children }: { id?: string; className?: string; children: React.ReactNode }) {
  return (
    <section id={id} className={cn("scroll-mt-20 px-4 py-24 sm:px-6 sm:py-32", className)}>
      <div className="mx-auto w-full max-w-6xl">{children}</div>
    </section>
  );
}

function Eyebrow({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-2 font-mono text-[11px] tracking-[0.18em] text-muted-foreground uppercase",
        className,
      )}
    >
      <span aria-hidden className="h-px w-6 bg-current opacity-60" />
      {children}
    </span>
  );
}

/** Serif italic accent for a word or two inside a headline. */
function Accent({ children }: { children: React.ReactNode }) {
  return <em className="font-serif font-normal tracking-[-0.01em] italic">{children}</em>;
}

function SectionHeading({
  eyebrow,
  title,
  description,
  className,
}: {
  eyebrow: string;
  title: React.ReactNode;
  description?: string;
  className?: string;
}) {
  return (
    <div className={cn("flex max-w-2xl flex-col gap-5", className)}>
      <Eyebrow>{eyebrow}</Eyebrow>
      <h2 className="text-[2.1rem] leading-[1.08] font-medium tracking-[-0.035em] text-balance sm:text-5xl">{title}</h2>
      {description && <p className="max-w-xl text-lg text-pretty text-muted-foreground">{description}</p>}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Hero                                                                */
/* ------------------------------------------------------------------ */

function Hero() {
  return (
    <section id="product" className="scroll-mt-20 px-4 pt-16 sm:px-6 sm:pt-24">
      <div className="mx-auto max-w-6xl">
        <div className="grid gap-10 lg:grid-cols-12 lg:items-end">
          <div className="lg:col-span-8">
            <Link
              href="/sign-up"
              className="group inline-flex items-center gap-2 rounded-full border bg-card py-1 pr-3 pl-1 text-[13px] transition-colors hover:border-foreground/25"
            >
              <span className="rounded-full bg-foreground px-2 py-0.5 text-[11px] font-medium text-background">New</span>
              <span className="text-muted-foreground">WordPress publishing & Search Console analytics</span>
              <ArrowRightIcon
                className="size-3 text-muted-foreground transition-transform group-hover:translate-x-0.5"
                aria-hidden
              />
            </Link>

            <h1 className="mt-8 text-[3rem] leading-[0.98] font-medium tracking-[-0.045em] text-balance sm:text-7xl lg:text-[5.5rem]">
              Turn keyword research into pages that <Accent>rank</Accent>.
            </h1>
          </div>

          <div className="flex flex-col gap-8 lg:col-span-4 lg:pb-3">
            <p className="text-lg text-pretty text-muted-foreground">
              AI SEO pages for any business — local or global, in any industry — and for the agencies that serve
              them. Find the pages worth building, generate them on-brand, check every one and publish to your site.
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <Button
                size="lg"
                className="h-11 rounded-full px-5 text-[0.95rem]"
                render={<Link href="/sign-up" />}
                nativeButton={false}
              >
                Get started
                <ArrowRightIcon data-icon="inline-end" weight="bold" />
              </Button>
              <Button
                size="lg"
                variant="ghost"
                className="h-11 rounded-full px-4 text-[0.95rem]"
                render={<Link href="/dashboard" />}
                nativeButton={false}
              >
                Open dashboard
              </Button>
            </div>
          </div>
        </div>

        <GrainGradient className="mt-14 rounded-[1.75rem] px-4 pt-10 sm:mt-20 sm:px-10 sm:pt-16 lg:px-16 lg:pt-20">
          <ProductPreview />
        </GrainGradient>

        <ul className="mt-8 grid gap-3 text-sm text-muted-foreground sm:grid-cols-3">
          {["Human review before anything goes live", "Role-based team access", "Publishes straight to WordPress"].map(
            (item) => (
              <li key={item} className="flex items-center gap-2">
                <CircleCheckIcon className="size-4 text-foreground" weight="fill" aria-hidden />
                {item}
              </li>
            ),
          )}
        </ul>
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
    { icon: GoogleLogoIcon, label: "Search Console" },
    { icon: SparklesIcon, label: "OpenAI" },
    { icon: FileTextIcon, label: "CSV import" },
    { icon: ShieldCheckIcon, label: "Secure sign-in" },
    { icon: TreeStructureIcon, label: "JSON-LD schema" },
  ];
  return (
    <section aria-label="Integrations" className="mt-24 border-y px-4 sm:px-6">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 py-8 lg:flex-row lg:items-center lg:justify-between">
        <Eyebrow>Plugs into the tools you already use</Eyebrow>
        <ul className="grid grid-cols-2 gap-x-8 gap-y-4 sm:grid-cols-3 lg:flex lg:gap-10">
          {items.map(({ icon: Icon, label }) => (
            <li key={label} className="flex items-center gap-2 text-[15px] font-medium tracking-tight text-foreground/75">
              <Icon className="size-5" aria-hidden />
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

function Workflow() {
  return (
    <Section id="workflow">
      <div className="mb-16 grid gap-6 lg:grid-cols-2 lg:items-end">
        <SectionHeading
          eyebrow="How it works"
          title={
            <>
              From a keyword list to <Accent>live pages</Accent> in four steps
            </>
          }
        />
        <p className="max-w-md text-lg text-pretty text-muted-foreground lg:justify-self-end">
          One connected workflow replaces the spreadsheets, docs and copy-paste between tools.
        </p>
      </div>
      <WorkflowTabs />
    </Section>
  );
}

/* ------------------------------------------------------------------ */
/* Features                                                            */
/* ------------------------------------------------------------------ */

function Feature({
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
    <div className={cn("flex flex-col bg-card p-7 sm:p-8", className)}>
      <Icon className="size-6" weight="light" aria-hidden />
      <h3 className="mt-6 text-lg font-medium tracking-tight">{title}</h3>
      <p className="mt-2 text-[15px] leading-relaxed text-muted-foreground">{body}</p>
      {children && <div className="mt-8 flex flex-1 flex-col justify-end">{children}</div>}
    </div>
  );
}

function Features() {
  return (
    <Section id="features" className="pt-0 sm:pt-0">
      <SectionHeading
        eyebrow="Platform"
        title={
          <>
            Everything you need to <Accent>scale</Accent> SEO content
          </>
        }
        description="From a single local shop to a global brand or an agency running dozens of client sites."
      />

      <div className="mt-16 grid gap-px overflow-hidden rounded-2xl border bg-border md:grid-cols-6">
        <Feature
          className="md:col-span-4"
          icon={WandSparklesIcon}
          title="AI page generation from proven templates"
          body="Service-in-location pages, head-to-head comparisons and use-case pages, written in your brand's voice with structured data included."
        >
          <div className="grid gap-2 sm:grid-cols-3" aria-hidden>
            {[
              { icon: MapPinIcon, label: "Service × location", sample: "Plumbing in Manchester" },
              { icon: ArrowUpRightIcon, label: "Comparison", sample: "Notion vs Confluence" },
              { icon: UsersFourIcon, label: "Use case", sample: "CRM for law firms" },
            ].map(({ icon: Icon, label, sample }) => (
              <div key={label} className="rounded-lg border bg-background p-3">
                <div className="flex items-center gap-1.5 font-mono text-[10px] tracking-wider text-muted-foreground uppercase">
                  <Icon className="size-3" aria-hidden />
                  {label}
                </div>
                <p className="mt-2 truncate text-sm font-medium">{sample}</p>
              </div>
            ))}
          </div>
        </Feature>

        <Feature
          className="md:col-span-2"
          icon={LightbulbIcon}
          title="Opportunity scoring"
          body="Every potential page gets a priority score, so effort goes where it moves rankings."
        >
          <div className="space-y-2.5" aria-hidden>
            {[92, 78, 64].map((score, i) => (
              <div key={score} className="flex items-center gap-3 text-xs">
                <span className="w-5 font-mono text-muted-foreground">{String(i + 1).padStart(2, "0")}</span>
                <span className="h-1 flex-1 overflow-hidden rounded-full bg-muted">
                  <span className="block h-full rounded-full bg-foreground" style={{ width: `${score}%` }} />
                </span>
                <span className="w-6 text-right font-medium tabular-nums">{score}</span>
              </div>
            ))}
          </div>
        </Feature>

        <Feature
          className="md:col-span-2"
          icon={LinkIcon}
          title="Automatic internal linking"
          body="Suggests relevant links between a site's pages, so new content strengthens the whole site."
        />
        <Feature
          className="md:col-span-2"
          icon={ClockCounterClockwiseIcon}
          title="Versions & review"
          body="Every edit is versioned. Editors review, approve or roll back before anything is published."
        />
        <Feature
          className="md:col-span-2"
          icon={ChartLineUpIcon}
          title="Search performance"
          body="Clicks, impressions, CTR and position per page, synced from Google Search Console."
        />
        <Feature
          className="md:col-span-3"
          icon={BuildingsIcon}
          title="One business or many"
          body="Run your own business, several brands or locations, or every client of your agency — each with its own websites, brand profile, keywords and pages, cleanly separated."
        />
        <Feature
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
    <Section className="border-t bg-muted/40">
      <div className="grid items-center gap-14 lg:grid-cols-2 lg:gap-20">
        <SectionHeading
          eyebrow="Quality built in"
          title={
            <>
              AI speed, <Accent>without</Accent> the AI slop
            </>
          }
          description="Every generated page runs through automated checks before a human ever reviews it. Problems are flagged with a clear explanation, not buried."
        />
        <div className="rounded-2xl border bg-card p-6 shadow-[0_20px_50px_-30px_rgb(0_0_0/0.35)] sm:p-7">
          <div className="flex items-start justify-between gap-4 border-b pb-5">
            <div>
              <p className="font-mono text-[10px] tracking-[0.18em] text-muted-foreground uppercase">Quality report</p>
              <p className="mt-1.5 text-base font-medium">Dental implants in Lisbon</p>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium">
              <span className="size-1.5 rounded-full bg-success" aria-hidden />
              {qualityChecks.length}/{qualityChecks.length} passed
            </span>
          </div>
          <ul className="mt-5 grid gap-x-8 gap-y-3 sm:grid-cols-2">
            {qualityChecks.map((check) => (
              <li key={check} className="flex items-center gap-2.5 text-sm">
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
/* Numbers                                                             */
/* ------------------------------------------------------------------ */

function Numbers() {
  const stats = [
    { value: "11", label: "automated quality checks on every page" },
    { value: "3", label: "battle-tested page templates" },
    { value: "4", label: "team roles with fine-grained permissions" },
    { value: "100%", label: "of pages human-approved before publishing" },
  ];
  return (
    <Section className="border-t">
      <div className="grid gap-14 lg:grid-cols-12">
        <div className="lg:col-span-5">
          <SectionHeading
            eyebrow="Built for every market"
            title={
              <>
                One platform for businesses in <Accent>every</Accent> city, country and industry
              </>
            }
          />
          <p className="mt-6 max-w-md text-lg text-pretty text-muted-foreground">
            Salons, clinics, restaurants, trades, shops, software and services: location pages for any market, your
            own brand voice and a workflow you can run from anywhere. Add your website in minutes and start shipping
            pages the same day.
          </p>
        </div>
        <dl className="grid grid-cols-2 self-end border-t lg:col-span-7">
          {stats.map((s, i) => (
            <div key={s.label} className={cn("flex flex-col gap-3 border-b py-8 pr-6", i % 2 === 1 && "border-l pl-6")}>
              <dt className="order-2 max-w-[14rem] text-sm text-muted-foreground">{s.label}</dt>
              <dd className="order-1 font-serif text-6xl leading-none tracking-tight tabular-nums sm:text-7xl">
                {s.value}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </Section>
  );
}

/* ------------------------------------------------------------------ */
/* FAQ                                                                 */
/* ------------------------------------------------------------------ */

const faqs = [
  {
    q: "Who is Rankwell for?",
    a: "Any business that wants more customers from Google: local businesses such as salons, clinics, restaurants and trades, online stores, and global companies in any industry. Agencies can manage all their clients from one account.",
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
    a: "Connect your website's Google Search Console property and clicks, impressions, CTR and average position sync automatically for each page.",
  },
  {
    q: "Can my whole team use it?",
    a: "Yes. Invite teammates with owner, admin, editor or viewer roles. Every important action is recorded in an audit log.",
  },
];

function Faq() {
  return (
    <Section id="faq" className="border-t">
      <div className="grid gap-14 lg:grid-cols-12">
        <SectionHeading
          className="lg:col-span-5"
          eyebrow="FAQ"
          title={
            <>
              Questions, <Accent>answered</Accent>
            </>
          }
          description="Can't find what you're looking for? Sign up and explore the product — it takes a minute."
        />
        <div className="border-t lg:col-span-7">
          {faqs.map((f) => (
            <details key={f.q} className="group border-b [&_summary::-webkit-details-marker]:hidden">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-6 py-6 text-lg font-medium tracking-tight">
                {f.q}
                <PlusIcon
                  className="size-5 shrink-0 text-muted-foreground transition-transform duration-300 group-open:rotate-45"
                  weight="light"
                  aria-hidden
                />
              </summary>
              <p className="-mt-2 max-w-xl pb-6 leading-relaxed text-muted-foreground">{f.a}</p>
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
      <GrainGradient className="mx-auto max-w-6xl rounded-[1.75rem]">
        <div className="grid min-h-[22rem] items-center px-6 py-14 sm:px-12 md:grid-cols-2">
          <div className="hidden md:block" />
          <div className="max-w-md text-neutral-950">
            <h2 className="text-4xl leading-[1.02] font-medium tracking-[-0.04em] text-balance sm:text-5xl">
              Ship your next 100 pages <em className="font-serif font-normal italic">this month</em>
            </h2>
            <p className="mt-5 text-pretty text-neutral-900/75">
              Add your website in minutes. Whether you run one business or manage many, start growing today.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button
                size="lg"
                className="h-11 rounded-full bg-neutral-950 px-5 text-[0.95rem] text-white hover:bg-neutral-800"
                render={<Link href="/sign-up" />}
                nativeButton={false}
              >
                Get started
                <ArrowRightIcon data-icon="inline-end" weight="bold" />
              </Button>
              <Button
                size="lg"
                variant="ghost"
                className="h-11 rounded-full px-4 text-[0.95rem] text-neutral-950 hover:bg-white/30 hover:text-neutral-950"
                render={<Link href="/sign-in" />}
                nativeButton={false}
              >
                Sign in
              </Button>
            </div>
          </div>
        </div>
      </GrainGradient>
    </section>
  );
}
