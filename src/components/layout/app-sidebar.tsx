"use client";

import { Suspense } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { OrganizationSwitcher } from "@clerk/nextjs";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
} from "@/components/ui/sidebar";
import { Logo } from "@/components/shared/logo";
import { GrainGradient } from "@/components/brand/grain-gradient";
import { ArrowRightIcon } from "@/components/icons";
import { dashboardNav, findNavItem } from "@/config/navigation";

export function AppSidebar() {
  return (
    <Sidebar collapsible="icon" variant="inset">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" render={<Link href="/dashboard" />}>
              <Logo />
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
        <div className="px-1 group-data-[collapsible=icon]:hidden">
          <OrganizationSwitcher
            hidePersonal
            afterCreateOrganizationUrl="/dashboard"
            afterSelectOrganizationUrl="/dashboard"
            afterLeaveOrganizationUrl="/onboarding"
            appearance={{
              elements: {
                rootBox: "w-full",
                organizationSwitcherTrigger: "w-full justify-between rounded-xl border bg-background px-2.5 py-2 shadow-xs",
              },
            }}
          />
        </div>
      </SidebarHeader>

      <SidebarContent>
        {/* The current path is request data on dynamic routes; the fallback
            renders the same links without the active highlight. */}
        <Suspense fallback={<NavGroups activeHref={undefined} />}>
          <ActiveNavGroups />
        </Suspense>
      </SidebarContent>

      <SidebarFooter>
        <GrainGradient flip className="rounded-xl p-3.5 text-neutral-950 group-data-[collapsible=icon]:hidden">
          <p className="font-mono text-[10px] tracking-[0.16em] text-neutral-900/70 uppercase">Rankwell · v0.1</p>
          <p className="mt-6 text-sm leading-snug font-medium">
            Your next page is <em className="font-serif text-base font-normal">one click</em> away.
          </p>
          <Link
            href="/dashboard/opportunities"
            className="mt-3 inline-flex items-center gap-1 rounded-full bg-white/70 px-2.5 py-1 text-xs font-medium ring-1 ring-black/5 backdrop-blur-md transition hover:bg-white"
          >
            Find opportunities
            <ArrowRightIcon className="size-3" weight="bold" aria-hidden />
          </Link>
        </GrainGradient>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}

function ActiveNavGroups() {
  const pathname = usePathname();
  return <NavGroups activeHref={findNavItem(pathname)?.href} />;
}

function NavGroups({ activeHref }: { activeHref: string | undefined }) {
  return (
    <>
    {dashboardNav.map((group) => (
      <SidebarGroup key={group.label}>
        <SidebarGroupLabel>{group.label}</SidebarGroupLabel>
        <SidebarGroupContent>
          <SidebarMenu>
            {group.items.map((item) => {
              const isActive = item.href === activeHref;
              return (
                <SidebarMenuItem key={item.href}>
                  <SidebarMenuButton
                    isActive={isActive}
                    tooltip={item.title}
                    render={
                      <Link
                        href={item.href}
                        aria-current={isActive ? "page" : undefined}
                      />
                    }
                  >
                    <item.icon aria-hidden weight={isActive ? "fill" : "regular"} />
                    <span>{item.title}</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              );
            })}
          </SidebarMenu>
        </SidebarGroupContent>
      </SidebarGroup>
    ))}
    </>
  );
}
