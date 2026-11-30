import Link from "next/link";
import {
  ArrowRightIcon,
  ChartLineUpIcon,
  CircleCheckIcon,
  ClockCounterClockwiseIcon,
  FileTextIcon,
  GlobeIcon,
  GoogleLogoIcon,
  LinkIcon,
  LockKeyIcon,
  PencilLineIcon,
  PlusIcon,
  ShieldCheckIcon,
  TreeStructureIcon,
  type AppIcon,
} from "@/components/icons";
import { GrainGradient } from "@/components/brand/grain-gradient";
import { Button } from "@/components/ui/button";
import BentoCard from "@/components/uselayouts/bento-card";
import MagnifiedBento from "@/components/uselayouts/magnified-bento";
import { PerspectiveText } from "@/components/uselayouts/perspective-text-scroll";
import { ScrollSplitCards } from "@/components/uselayouts/scroll-split-cards";
import { cn } from "@/lib/utils";
import { HeroShowcase, LiveTicker } from "./_components/hero-showcase";
import { HeroFloatingCards, HeroProduct } from "./_components/hero-product";
import { QualityChecklist } from "./_components/quality-checklist";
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
        <PerspectiveText />
        <Workflow />
        <Audiences />
        <Features />
        <QualitySection />
        <Numbers />
        <Faq />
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
    <section id={id} className={cn("scroll-mt-24 px-4 py-24 sm:px-6 sm:py-32", className)}>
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
      <h2 className="text-[2.1rem] leading-[1.06] font-medium tracking-[-0.035em] text-balance sm:text-5xl">{title}</h2>
      {description && <p className="max-w-xl text-lg text-pretty text-muted-foreground">{description}</p>}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Hero                                                                */
/* ------------------------------------------------------------------ */

function Hero() {
  return (
    <section id="product" className="relative scroll-mt-24 px-4 pt-28 sm:px-6 sm:pt-32">
      {/* Backdrop: hairline grid and a warm glow */}
      <div aria-hidden className="bg-grid absolute inset-0 -z-10 opacity-60" />
      <div
        aria-hidden
        className="absolute inset-x-0 top-0 -z-10 mx-auto h-[560px] max-w-5xl bg-[radial-gradient(50%_60%_at_50%_0%,color-mix(in_oklch,var(--primary)_22%,transparent),transparent)]"
      />

      <div className="mx-auto max-w-6xl">
        <div className="flex flex-col items-center text-center">
          <LiveTicker />

          <h1 className="mt-8 max-w-5xl text-[3rem] leading-[0.98] font-medium tracking-[-0.05em] text-balance sm:text-7xl lg:text-[5.75rem]">
            Pages that rank.
            <br />
            <span className="font-serif font-normal tracking-[-0.02em] text-primary italic">
              Written by AI, approved by you.
            </span>
          </h1>

          <p className="mt-7 max-w-2xl text-lg text-pretty text-muted-foreground sm:text-xl">
            Rankwell finds what your customers search for, writes on-brand pages for every service and location,
            checks each one and publishes to your site. For one business or a hundred.
          </p>

          <div className="mt-10 flex flex-wrap items-center justify-center gap-3">
            <Button
              size="lg"
              className="h-12 rounded-full px-6 text-base shadow-[0_12px_30px_-10px_color-mix(in_oklch,var(--primary)_70%,transparent)]"
              render={<Link href="/sign-up" />}
              nativeButton={false}
            >
              Start free trial
              <ArrowRightIcon data-icon="inline-end" weight="bold" />
            </Button>
            <Button
              size="lg"
              variant="outline"
              className="h-12 rounded-full px-6 text-base"
              render={<a href="#workflow" />}
              nativeButton={false}
            >
              See how it works
            </Button>
          </div>

          <p className="mt-5 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
            <span className="flex items-center gap-1.5">
              <CircleCheckIcon className="size-4 text-primary" weight="fill" aria-hidden />
              Free trial
            </span>
            <span className="flex items-center gap-1.5">
              <CircleCheckIcon className="size-4 text-primary" weight="fill" aria-hidden />
              No credit card required
            </span>
            <span className="flex items-center gap-1.5">
              <CircleCheckIcon className="size-4 text-primary" weight="fill" aria-hidden />
              Nothing publishes without your approval
            </span>
          </p>
        </div>

        {/* Product visual on the brand gradient */}
        <div className="relative mt-14 sm:mt-16">
          <GrainGradient className="absolute inset-x-0 top-16 -bottom-10 -z-10 rounded-[2rem] sm:-inset-x-6" />
          <div className="px-3 sm:px-8 lg:px-14">
            <HeroShowcase>
              <div className="relative">
                <HeroProduct />
                <HeroFloatingCards />
              </div>
            </HeroShowcase>
          </div>
        </div>

      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Integrations marquee                                                */
/* ------------------------------------------------------------------ */

function Integrations() {
  const items: { icon: AppIcon; label: string }[] = [
    { icon: GlobeIcon, label: "WordPress" },
    { icon: GoogleLogoIcon, label: "Google Search Console" },
    { icon: PencilLineIcon, label: "OpenAI" },
    { icon: FileTextIcon, label: "CSV import" },
    { icon: ShieldCheckIcon, label: "Secure sign-in" },
    { icon: TreeStructureIcon, label: "JSON-LD schema" },
    { icon: LinkIcon, label: "Internal linking" },
    { icon: ChartLineUpIcon, label: "Search analytics" },
  ];
  const row = (hidden: boolean) => (
    <ul aria-hidden={hidden || undefined} className="flex shrink-0 items-center gap-14 pr-14">
      {items.map(({ icon: Icon, label }) => (
        <li key={label} className="flex items-center gap-2.5 text-lg font-medium tracking-tight whitespace-nowrap text-foreground/60">
          <Icon className="size-6" weight="light" aria-hidden />
          {label}
        </li>
      ))}
    </ul>
  );
  return (
    <section aria-label="Integrations" className="py-14">
      <p className="mb-8 text-center font-mono text-[11px] tracking-[0.18em] text-muted-foreground uppercase">
        Plugs into the tools you already use
      </p>
      <div className="relative overflow-hidden [mask-image:linear-gradient(to_right,transparent,#000_12%,#000_88%,transparent)]">
        <div className="flex w-max animate-marquee hover:[animation-play-state:paused]">
          {row(false)}
          {row(true)}
        </div>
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
/* Audiences: scroll-driven split cards                                */
/* ------------------------------------------------------------------ */

function Audiences() {
  return (
    <ScrollSplitCards
      heading={
        <div className="flex flex-col gap-4">
          <Eyebrow className="text-white/60">Who it&apos;s for</Eyebrow>
          <h2 className="text-[2.1rem] leading-[1.04] font-medium tracking-[-0.04em] text-balance sm:text-5xl">
            Built for one business, <Accent>or a hundred</Accent>.
          </h2>
        </div>
      }
    />
  );
}

/* ------------------------------------------------------------------ */
/* Features                                                            */
/* ------------------------------------------------------------------ */

function SmallFeature({ icon: Icon, title, body }: { icon: AppIcon; title: string; body: string }) {
  return (
    <div className="flex flex-col bg-card p-7">
      <Icon className="size-6" weight="light" aria-hidden />
      <h3 className="mt-6 font-medium tracking-tight">{title}</h3>
      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{body}</p>
    </div>
  );
}

function Features() {
  return (
    <Section id="features">
      <SectionHeading
        eyebrow="Platform"
        title={
          <>
            Everything you need to <Accent>scale</Accent> SEO content
          </>
        }
        description="From a single local shop to a global brand or an agency running dozens of client sites."
      />

      <div className="mt-16 grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="min-w-0 lg:col-span-7">
          <BentoCard />
        </div>
        <div className="min-w-0 lg:col-span-5">
          <MagnifiedBento />
        </div>
      </div>

      <div className="mt-4 grid gap-px overflow-hidden rounded-2xl border bg-border sm:grid-cols-2 lg:grid-cols-4">
        <SmallFeature
          icon={LinkIcon}
          title="Automatic internal linking"
          body="Suggests relevant links between a site's pages, so new content strengthens the whole site."
        />
        <SmallFeature
          icon={ClockCounterClockwiseIcon}
          title="Versions & review"
          body="Every edit is versioned. Editors review, approve or roll back before anything is published."
        />
        <SmallFeature
          icon={ChartLineUpIcon}
          title="Search performance"
          body="Clicks, impressions, CTR and position per page, synced from Google Search Console."
        />
        <SmallFeature
          icon={LockKeyIcon}
          title="Roles & audit trail"
          body="Owner, admin, editor and viewer roles, with a full log of who changed what and when."
        />
      </div>
    </Section>
  );
}

/* ------------------------------------------------------------------ */
/* Quality                                                             */
/* ------------------------------------------------------------------ */

function QualitySection() {
  return (
    <Section className="border-y bg-muted/40">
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
        <QualityChecklist />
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
    <Section>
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
    <Section id="faq" className="border-t pb-32 sm:pb-40">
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
