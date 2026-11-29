import Link from "next/link";
import {
  ChartLineUpIcon,
  CircleCheckIcon,
  SealCheckIcon,
  WandSparklesIcon,
} from "@/components/icons";
import { Logo } from "@/components/shared/logo";
import { siteConfig } from "@/config/site";

const highlights = [
  {
    icon: WandSparklesIcon,
    title: "Generate on-brand pages",
    body: "Proven templates, written in each client's voice.",
  },
  {
    icon: SealCheckIcon,
    title: "Quality checked, human approved",
    body: "Automated checks and review before anything goes live.",
  },
  {
    icon: ChartLineUpIcon,
    title: "Publish and measure",
    body: "WordPress publishing with Search Console analytics.",
  },
];

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid flex-1 lg:grid-cols-[1fr_1.1fr]">
      {/* Brand panel */}
      <aside className="relative hidden overflow-hidden bg-foreground p-10 text-background lg:flex lg:flex-col dark:bg-card dark:text-foreground">
        <div
          aria-hidden
          className="absolute -top-40 -left-40 size-[640px] rounded-full bg-[radial-gradient(closest-side,color-mix(in_oklch,var(--primary)_45%,transparent),transparent)]"
        />
        <div
          aria-hidden
          className="absolute -right-40 -bottom-40 size-[520px] rounded-full bg-[radial-gradient(closest-side,color-mix(in_oklch,var(--brand-2)_35%,transparent),transparent)]"
        />
        <Link href="/" aria-label="Home" className="relative w-fit">
          <Logo />
        </Link>

        <div className="relative my-auto max-w-md space-y-10">
          <div className="space-y-4">
            <h2 className="text-4xl leading-tight font-semibold text-balance">
              {siteConfig.tagline}
            </h2>
            <p className="text-pretty opacity-70">{siteConfig.description}</p>
          </div>
          <ul className="space-y-6">
            {highlights.map(({ icon: Icon, title, body }) => (
              <li key={title} className="flex gap-4">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-background/10 ring-1 ring-background/15 dark:bg-foreground/10 dark:ring-foreground/15">
                  <Icon className="size-5" weight="duotone" aria-hidden />
                </span>
                <div>
                  <p className="font-medium">{title}</p>
                  <p className="text-sm opacity-60">{body}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <p className="relative flex items-center gap-2 text-sm opacity-60">
          <CircleCheckIcon className="size-4" weight="fill" aria-hidden />
          Built for agencies managing many client websites
        </p>
      </aside>

      {/* Form */}
      <div className="relative flex flex-col items-center gap-8 px-4 py-10 sm:py-16">
        <div aria-hidden className="bg-grid absolute inset-0 -z-10 opacity-50" />
        <Link href="/" aria-label="Home" className="lg:hidden">
          <Logo />
        </Link>
        <main className="flex w-full flex-1 flex-col items-center justify-center">{children}</main>
      </div>
    </div>
  );
}
