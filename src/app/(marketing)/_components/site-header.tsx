"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRightIcon } from "@/components/icons";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/shared/logo";
import { cn } from "@/lib/utils";

export const marketingNav = [
  { label: "Product", href: "#product" },
  { label: "How it works", href: "#workflow" },
  { label: "Features", href: "#features" },
  { label: "FAQ", href: "#faq" },
] as const;

/** Floating pill navigation; condenses into a frosted bar once the page scrolls. */
export function SiteHeader() {
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header className="fixed inset-x-0 top-0 z-50 px-3 pt-3 sm:px-4">
      <div
        className={cn(
          "mx-auto flex h-14 w-full max-w-6xl items-center gap-6 rounded-full px-3 pl-4 transition-all duration-500 ease-out",
          scrolled
            ? "bg-background/75 shadow-[0_8px_30px_-12px_rgb(0_0_0/0.25)] ring-1 ring-foreground/10 backdrop-blur-xl"
            : "bg-transparent",
        )}
      >
        <Link href="/" aria-label="Rankwell home" className="shrink-0">
          <Logo />
        </Link>

        <nav aria-label="Main" className="hidden items-center gap-0.5 md:flex">
          {marketingNav.map((item) => (
            <a
              key={item.href}
              href={item.href}
              className="rounded-full px-3.5 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              {item.label}
            </a>
          ))}
        </nav>

        <div className="ml-auto flex items-center gap-1">
          <ThemeToggle />
          <Button
            variant="ghost"
            className="hidden rounded-full sm:inline-flex"
            render={<Link href="/sign-in" />}
            nativeButton={false}
          >
            Sign in
          </Button>
          <Button className="rounded-full px-3.5" render={<Link href="/sign-up" />} nativeButton={false}>
            Start free
            <ArrowRightIcon data-icon="inline-end" weight="bold" />
          </Button>
        </div>
      </div>
    </header>
  );
}
