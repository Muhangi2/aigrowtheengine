import { ActivityIcon, BarChart3Icon, CreditCardIcon, FileTextIcon, GlobeIcon, LayoutDashboardIcon, LightbulbIcon, SearchIcon, SettingsIcon, UserCircleIcon, UsersIcon, type AppIcon } from "@/components/icons";

export type NavItem = {
  title: string;
  href: string;
  icon: AppIcon;
  description?: string;
};

export type NavGroup = {
  label: string;
  items: NavItem[];
};

/**
 * Single source of truth for the dashboard navigation.
 * The sidebar, breadcrumbs and page headers all read from here.
 */
export const dashboardNav: NavGroup[] = [
  {
    label: "Overview",
    items: [
      {
        title: "Dashboard",
        href: "/dashboard",
        icon: LayoutDashboardIcon,
        description: "A snapshot of activity across your websites.",
      },
      {
        title: "Businesses",
        href: "/dashboard/clients",
        icon: UsersIcon,
        description: "Your business, or each business and brand you manage. Agencies add one per client.",
      },
      {
        title: "Websites",
        href: "/dashboard/websites",
        icon: GlobeIcon,
        description: "Every website, with its business and brand profile.",
      },
      {
        title: "Activity",
        href: "/dashboard/activity",
        icon: ActivityIcon,
        description: "Background jobs: what's running, what finished and what failed.",
      },
    ],
  },
  {
    label: "Growth",
    items: [
      {
        title: "Pages",
        href: "/dashboard/pages",
        icon: FileTextIcon,
        description: "Generated and edited pages, from draft through review and approval.",
      },
      {
        title: "Keywords",
        href: "/dashboard/keywords",
        icon: SearchIcon,
        description: "Keywords tracked for each website.",
      },
      {
        title: "Opportunities",
        href: "/dashboard/opportunities",
        icon: LightbulbIcon,
        description: "Pages worth creating, prioritised and tracked from idea to done.",
      },
      {
        title: "Analytics",
        href: "/dashboard/analytics",
        icon: BarChart3Icon,
        description: "Google Search Console performance for your websites.",
      },
    ],
  },
  {
    label: "Account",
    items: [
      {
        title: "Settings",
        href: "/dashboard/settings",
        icon: SettingsIcon,
        description: "Team members, roles and organization settings.",
      },
      {
        title: "Billing",
        href: "/dashboard/settings/billing",
        icon: CreditCardIcon,
        description: "Your plan, subscription and usage.",
      },
      {
        title: "Profile",
        href: "/dashboard/profile",
        icon: UserCircleIcon,
        description: "Your personal account and security settings.",
      },
    ],
  },
];

const allNavItems = dashboardNav.flatMap((group) => group.items);

/** Finds the nav item for a path, matching the most specific href. */
export function findNavItem(pathname: string): NavItem | undefined {
  return allNavItems
    .filter(
      (item) => pathname === item.href || pathname.startsWith(`${item.href}/`),
    )
    .sort((a, b) => b.href.length - a.href.length)[0];
}

/** Looks up a nav item by exact href. Throws if the href isn't registered. */
export function getNavItem(href: string): NavItem {
  const item = allNavItems.find((i) => i.href === href);
  if (!item) throw new Error(`No navigation item registered for ${href}`);
  return item;
}
