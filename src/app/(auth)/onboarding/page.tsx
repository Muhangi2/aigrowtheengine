import { Suspense } from "react";
import type { Metadata } from "next";
import { OrganizationList } from "@clerk/nextjs";
import { AuthFallback } from "@/components/shared/auth-fallback";

export const metadata: Metadata = { title: "Set up your organization" };

/**
 * Users land here when signed in without an active organisation, or when
 * their selected one is no longer available. The proxy ensures they're
 * signed in.
 */
export default function OnboardingPage() {
  return (
    <div className="flex w-full flex-col items-center gap-6">
      <div className="max-w-md space-y-1 text-center">
        <h1 className="text-2xl font-semibold tracking-tight">Set up your organization</h1>
        <p className="text-sm text-muted-foreground">
          Create an organization for your company or agency, or join one you&apos;ve been invited to.
        </p>
      </div>
      <Suspense fallback={<AuthFallback className="h-72 w-full max-w-md" />}>
        <OrganizationList
          hidePersonal
          afterCreateOrganizationUrl="/dashboard"
          afterSelectOrganizationUrl="/dashboard"
        />
      </Suspense>
    </div>
  );
}
