import Link from "next/link";
import { UsageMeters } from "@/components/billing/usage-meters";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { UsageSummary } from "@/server/usage/usage.service";

const day = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" });

/** This period's usage against the organisation's plan. */
export function UsageCard({ usage, showBillingLink }: { usage: UsageSummary; showBillingLink: boolean }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Usage · {usage.plan.name} plan</CardTitle>
        <CardDescription>
          {usage.access.canUseAi ? `Resets ${day.format(new Date(usage.period.end))}.` : usage.access.message}{" "}
          {showBillingLink && (
            <Link href="/dashboard/settings/billing" className="underline underline-offset-4">
              Billing &amp; usage
            </Link>
          )}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <UsageMeters summary={usage} />
      </CardContent>
    </Card>
  );
}
