import Link from "next/link";
import { ArrowRightIcon } from "@/components/icons";
import { GrainGradient } from "@/components/brand/grain-gradient";
import { Button } from "@/components/ui/button";
import { LogoMark } from "@/components/shared/logo";
import { siteConfig } from "@/config/site";

const columns = [
  {
    title: "Product",
    links: [
      { label: "Overview", href: "#product" },
      { label: "How it works", href: "#workflow" },
      { label: "Features", href: "#features" },
      { label: "FAQ", href: "#faq" },
    ],
  },
  {
    title: "Get started",
    links: [
      { label: "Create account", href: "/sign-up" },
      { label: "Sign in", href: "/sign-in" },
      { label: "Dashboard", href: "/dashboard" },
    ],
  },
  {
    title: "Platform",
    links: [{ label: "System status", href: "/api/health" }],
  },
];

/** Closing call to action and footer, on the full-bleed brand gradient. */
export function SiteFooter() {
  return (
    <footer className="px-3 pb-3 sm:px-4 sm:pb-4">
      <GrainGradient className="rounded-[2rem] text-neutral-950">
        <div className="mx-auto max-w-6xl px-6 pt-20 sm:px-10 sm:pt-28">
          {/* CTA */}
          <div className="grid gap-10 md:grid-cols-2 md:items-end">
            <h2 className="text-5xl leading-[0.98] font-medium tracking-[-0.045em] text-balance sm:text-7xl">
              Ship your next 100 pages <em className="font-serif font-normal italic">this month</em>.
            </h2>
            <div className="max-w-md space-y-7 md:justify-self-end">
              <p className="text-lg font-medium text-pretty text-neutral-950/80">
                Add your website in minutes. Whether you run one business or manage many, start growing today.
              </p>
              <div className="flex flex-wrap gap-3">
                <Button
                  size="lg"
                  className="h-12 rounded-full bg-neutral-950 px-6 text-base text-white hover:bg-neutral-800"
                  render={<Link href="/sign-up" />}
                  nativeButton={false}
                >
                  Get started
                  <ArrowRightIcon data-icon="inline-end" weight="bold" />
                </Button>
                <Button
                  size="lg"
                  variant="ghost"
                  className="h-12 rounded-full bg-white/45 px-6 text-base text-neutral-950 ring-1 ring-black/5 backdrop-blur-md hover:bg-white/70 hover:text-neutral-950"
                  render={<Link href="/sign-in" />}
                  nativeButton={false}
                >
                  Sign in
                </Button>
              </div>
            </div>
          </div>

          {/* Links */}
          <div className="mt-24 grid gap-10 rounded-2xl bg-white/55 p-8 ring-1 ring-black/5 backdrop-blur-xl sm:grid-cols-2 md:grid-cols-[1.5fr_repeat(3,1fr)]">
            <div className="flex max-w-xs flex-col gap-4">
              <span className="flex items-center gap-2">
                <LogoMark />
                <span className="text-[1.05rem] font-semibold tracking-[-0.03em]">{siteConfig.name.toLowerCase()}</span>
              </span>
              <p className="text-sm text-neutral-800">{siteConfig.tagline}</p>
            </div>
            {columns.map((col) => (
              <nav key={col.title} aria-label={col.title} className="flex flex-col gap-3">
                <p className="font-mono text-[11px] tracking-[0.18em] text-neutral-700 uppercase">{col.title}</p>
                <ul className="flex flex-col gap-2.5">
                  {col.links.map((link) => (
                    <li key={link.href}>
                      <Link href={link.href} className="text-sm text-neutral-900 transition-opacity hover:opacity-60">
                        {link.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </nav>
            ))}
          </div>

          <div className="flex flex-col justify-between gap-2 py-6 text-xs text-neutral-900/80 sm:flex-row">
            <p>© {siteConfig.name}. All rights reserved.</p>
            <p>Built for businesses and agencies worldwide</p>
          </div>
        </div>

        <p
          aria-hidden
          className="-mb-[0.2em] text-center text-[clamp(5rem,23vw,22rem)] leading-none font-medium tracking-[-0.065em] text-white/40 mix-blend-soft-light select-none"
        >
          {siteConfig.name.toLowerCase()}
        </p>
      </GrainGradient>
    </footer>
  );
}
