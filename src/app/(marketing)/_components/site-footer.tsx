import Link from "next/link";
import { Logo } from "@/components/shared/logo";
import { siteConfig } from "@/config/site";

const columns = [
  {
    title: "Product",
    links: [
      { label: "Overview", href: "#product" },
      { label: "Workflow", href: "#workflow" },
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
    links: [
      { label: "System status", href: "/api/health" },
    ],
  },
];

export function SiteFooter() {
  return (
    <footer className="overflow-hidden border-t px-4 pt-16 sm:px-6">
      <div className="mx-auto grid max-w-6xl gap-10 md:grid-cols-[1.5fr_repeat(3,1fr)]">
        <div className="flex max-w-xs flex-col gap-4">
          <Logo />
          <p className="text-sm text-muted-foreground">{siteConfig.tagline}</p>
        </div>
        {columns.map((col) => (
          <nav key={col.title} aria-label={col.title} className="flex flex-col gap-3">
            <p className="font-mono text-[11px] tracking-[0.18em] text-muted-foreground uppercase">{col.title}</p>
            <ul className="flex flex-col gap-2.5">
              {col.links.map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    className="text-sm text-muted-foreground transition-colors hover:text-foreground"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        ))}
      </div>
      <div className="mx-auto mt-14 flex max-w-6xl flex-col items-center justify-between gap-3 border-t pt-8 text-xs text-muted-foreground sm:flex-row">
        <p>
          © {siteConfig.name}. All rights reserved.
        </p>
        <p className="flex items-center gap-1.5">
                    Built for businesses and agencies worldwide
        </p>
      </div>
      <p
        aria-hidden
        className="mx-auto mt-6 -mb-[0.22em] max-w-6xl text-center text-[clamp(5rem,21vw,17rem)] leading-none font-medium tracking-[-0.06em] text-foreground/[0.06] select-none"
      >
        {siteConfig.name.toLowerCase()}
      </p>
    </footer>
  );
}
