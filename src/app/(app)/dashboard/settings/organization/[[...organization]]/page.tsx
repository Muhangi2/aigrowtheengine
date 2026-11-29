import { Suspense } from "react";
import type { Metadata } from "next";
import { OrganizationProfile } from "@clerk/nextjs";
import { AccessDenied } from "@/components/shared/access-denied";
import { AuthFallback } from "@/components/shared/auth-fallback";
import { PageHeader } from "@/components/shared/page-header";
import { can } from "@/server/auth/authorize";
import { requirePageAuth } from "@/server/auth/guards";

export const metadata: Metadata = { title: "Organization settings" };

export default async function OrganizationSettingsPage() {
  const ctx = await requirePageAuth();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Organization settings"
        description="Organization details, invitations and members."
      />
      {can(ctx, "organization:manage") ? (
        <Suspense fallback={<AuthFallback className="h-[560px] w-full" />}>
          <OrganizationProfile routing="path" path="/dashboard/settings/organization" />
        </Suspense>
      ) : (
        <AccessDenied message="Only owners can manage organization settings and invitations." />
      )}
    </div>
  );
}
