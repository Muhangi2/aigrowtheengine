"use client";

import Link from "next/link";
import { useUser } from "@clerk/nextjs";
import { ArrowRightIcon, PlusIcon } from "@/components/icons";
import { GrainGradient } from "@/components/brand/grain-gradient";
import { Button } from "@/components/ui/button";

/** The dashboard's opening banner, on the brand grain gradient. */
export function WelcomeBanner({ hasWebsites }: { hasWebsites: boolean }) {
  const { user } = useUser();
  const name = user?.firstName;

  return (
    <GrainGradient flip className="rounded-2xl text-neutral-950">
      <div className="grid min-h-48 gap-6 p-6 sm:p-8 md:grid-cols-[1.4fr_1fr] md:items-end">
        <div>
          <p className="font-mono text-[10px] tracking-[0.18em] text-neutral-900/70 uppercase">Overview</p>
          <h2 className="mt-3 text-3xl leading-[1.05] font-medium tracking-[-0.04em] text-balance sm:text-4xl">
            Welcome back{name ? `, ${name}` : ""}.{" "}
            <em className="font-serif font-normal">
              {hasWebsites ? "Let’s grow." : "Let’s get you set up."}
            </em>
          </h2>
          <p className="mt-3 max-w-md text-sm font-medium text-neutral-900/75">
            {hasWebsites
              ? "Pick the next opportunity, generate a page and get it reviewed today."
              : "Add your business and website, then Rankwell finds the pages worth building."}
          </p>
        </div>
        <div className="flex flex-wrap gap-2 md:justify-end">
          {hasWebsites ? (
            <Button
              className="h-10 rounded-full bg-neutral-950 px-4 text-white hover:bg-neutral-800"
              render={<Link href="/dashboard/opportunities" />}
              nativeButton={false}
            >
              Find opportunities
              <ArrowRightIcon data-icon="inline-end" weight="bold" />
            </Button>
          ) : (
            <Button
              className="h-10 rounded-full bg-neutral-950 px-4 text-white hover:bg-neutral-800"
              render={<Link href="/dashboard/clients/new" />}
              nativeButton={false}
            >
              <PlusIcon data-icon="inline-start" weight="bold" />
              Add your business
            </Button>
          )}
          <Button
            variant="ghost"
            className="h-10 rounded-full bg-white/55 px-4 text-neutral-950 ring-1 ring-black/5 backdrop-blur-md hover:bg-white/80 hover:text-neutral-950"
            render={<Link href="/dashboard/pages" />}
            nativeButton={false}
          >
            Review pages
          </Button>
        </div>
      </div>
    </GrainGradient>
  );
}
