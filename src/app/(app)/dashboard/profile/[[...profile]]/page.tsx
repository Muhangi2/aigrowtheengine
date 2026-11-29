import { Suspense } from "react";
import type { Metadata } from "next";
import { UserProfile } from "@clerk/nextjs";
import { Badge } from "@/components/ui/badge";
import { AuthFallback } from "@/components/shared/auth-fallback";
import { PageHeader } from "@/components/shared/page-header";
import { getNavItem } from "@/config/navigation";
import { requirePageAuth } from "@/server/auth/guards";
import { ROLE_DESCRIPTIONS, ROLE_LABELS } from "@/server/auth/permissions";

const nav = getNavItem("/dashboard/profile");

export const metadata: Metadata = { title: nav.title };

export default async function ProfilePage() {
  const ctx = await requirePageAuth();

  return (
    <div className="space-y-6">
      <PageHeader
        title={nav.title}
        description={nav.description}
        actions={<Badge variant="secondary">{ROLE_LABELS[ctx.role]}</Badge>}
      />
      <p className="text-sm text-muted-foreground">
        Your role in this organization: {ROLE_DESCRIPTIONS[ctx.role]}
      </p>
      <Suspense fallback={<AuthFallback className="h-[560px] w-full" />}>
        <UserProfile routing="path" path="/dashboard/profile" />
      </Suspense>
    </div>
  );
}
