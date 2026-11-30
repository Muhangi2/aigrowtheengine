import Link from "next/link";
import { ChartLineUpIcon, SealCheckIcon, WandSparklesIcon } from "@/components/icons";
import { GrainGradient } from "@/components/brand/grain-gradient";
import { Logo } from "@/components/shared/logo";
import { siteConfig } from "@/config/site";

const highlights = [
  {
    icon: WandSparklesIcon,
    title: "Generate on-brand pages",
    body: "Proven templates, written in your brand's voice.",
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
    <div className="grid flex-1 lg:grid-cols-[1fr_1.05fr]">
      {/* Form */}
      <div className="flex flex-col px-4 py-8 sm:px-8">
        <Link href="/" aria-label="Home" className="w-fit">
          <Logo />
        </Link>
        <main className="flex w-full flex-1 flex-col items-center justify-center py-10">{children}</main>
        <p className="text-xs text-muted-foreground">© {siteConfig.name}</p>
      </div>

      {/* Brand panel */}
      <div className="hidden p-3 lg:block">
        <GrainGradient className="flex h-full flex-col justify-between rounded-[1.5rem] p-10 text-neutral-950">
          <p className="font-mono text-[11px] tracking-[0.18em] uppercase opacity-70">{siteConfig.name}</p>

          <div className="max-w-md space-y-8">
            <h2 className="text-5xl leading-[1.02] font-medium tracking-[-0.04em] text-balance">
              Get found on Google with pages <em className="font-serif font-normal italic">you approve</em>.
            </h2>
            <ul className="space-y-3">
              {highlights.map(({ icon: Icon, title, body }) => (
                <li
                  key={title}
                  className="flex gap-3 rounded-xl bg-white/55 p-3.5 ring-1 ring-black/5 backdrop-blur-md"
                >
                  <Icon className="mt-0.5 size-5 shrink-0" weight="duotone" aria-hidden />
                  <div>
                    <p className="text-sm font-medium">{title}</p>
                    <p className="text-sm text-neutral-800/75">{body}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>

          <p className="text-sm text-neutral-900/75">
            Built for businesses of every kind, and the agencies that serve them
          </p>
        </GrainGradient>
      </div>
    </div>
  );
}
