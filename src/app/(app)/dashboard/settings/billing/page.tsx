import type { Metadata } from "next";
import { CheckIcon } from "@/components/icons";
import { TrendChart } from "@/components/analytics/trend-chart";
import { UsageMeters } from "@/components/billing/usage-meters";
import { AccessDenied } from "@/components/shared/access-denied";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { getNavItem } from "@/config/navigation";
import { formatPrice } from "@/lib/billing/rules";
import { cn } from "@/lib/utils";
import { can } from "@/server/auth/authorize";
import { requirePageAuth } from "@/server/auth/guards";
import { getBillingOverview } from "@/server/billing/billing.service";
import { ChoosePlanButton, ManageBillingButton } from "./_components/billing-buttons";

const nav = getNavItem("/dashboard/settings/billing");

export const metadata: Metadata = { title: nav.title };

const day = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" });
const integer = new Intl.NumberFormat("en");
const money = new Intl.NumberFormat("en", { style: "currency", currency: "USD" });
const limit = (n: number | null, f: (n: number) => string = (x) => integer.format(x)) => (n === null ? "Unlimited" : f(n));

const STATUS_LABELS: Record<string, string> = {
  TRIALING: "Trial",
  ACTIVE: "Active",
  PAST_DUE: "Payment failed",
  UNPAID: "Unpaid",
  INCOMPLETE: "Incomplete",
  PAUSED: "Paused",
  CANCELED: "Canceled",
};

export default async function BillingPage({ searchParams }: PageProps<"/dashboard/settings/billing">) {
  const ctx = await requirePageAuth();
  if (!can(ctx, "billing:manage")) {
    return (
      <div className="space-y-6">
        <PageHeader title={nav.title} description={nav.description} />
        <AccessDenied message="Only organization owners can manage billing. Your plan's usage is shown on the dashboard." />
      </div>
    );
  }
  const query = await searchParams;
  const { summary, breakdown, plans, provider, canOpenPortal, hasLiveProviderSubscription } = await getBillingOverview(ctx);
  const { totals, access } = summary;
  const currentPlan = plans.find((p) => p.key === summary.plan.key);
  const healthy = access.state === "active" || access.state === "trial";

  return (
    <div className="space-y-6">
      <PageHeader title={nav.title} description={nav.description} actions={canOpenPortal && <ManageBillingButton />} />

      {query.checkout === "success" && (
        <p role="status" className="rounded-lg border bg-muted/40 px-4 py-3 text-sm">
          Thanks! Your plan updates as soon as the payment provider confirms the payment, usually within a few seconds. Refresh if it hasn&apos;t changed yet.
        </p>
      )}
      {query.checkout === "canceled" && (
        <p role="status" className="rounded-lg border bg-muted/40 px-4 py-3 text-sm">
          Checkout was canceled. Nothing was charged.
        </p>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle className="flex flex-wrap items-center gap-2">
              {summary.plan.name} plan
              <Badge variant={healthy ? "secondary" : "destructive"}>{STATUS_LABELS[summary.subscription.status] ?? summary.subscription.status}</Badge>
            </CardTitle>
            <CardDescription>
              {formatPrice(summary.plan.priceMonthlyCents, summary.plan.currency)} per month
              {summary.subscription.provider === "manual" ? " · invoiced manually" : ""}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <p className={cn(!access.canUseAi && "font-medium text-destructive")}>{access.message}</p>
            <p className="text-muted-foreground">
              Usage period: {day.format(new Date(summary.period.start))} – {day.format(new Date(summary.period.end))}
            </p>
            {!access.canUseAi && <p className="text-muted-foreground">Existing pages can still be viewed, edited, reviewed and published.</p>}
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Usage this period</CardTitle>
            <CardDescription>Measured against your plan. Limits reset at the start of each period.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-6 md:grid-cols-2">
            <UsageMeters summary={summary} />
            <dl className="grid grid-cols-2 content-start gap-x-4 gap-y-3 text-sm">
              {[
                ["Generation requests", integer.format(totals.generationRequests)],
                ["AI requests", integer.format(totals.aiRequests)],
                ["Input tokens", integer.format(totals.inputTokens)],
                ["Output tokens", integer.format(totals.outputTokens)],
                ["Pages published", integer.format(totals.pagesPublished)],
                ["Team members", integer.format(summary.members)],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd className="font-medium tabular-nums">{value}</dd>
                </div>
              ))}
            </dl>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardContent>
            <TrendChart title="Estimated AI cost per day" points={breakdown.daily.map((d) => ({ date: d.date, value: d.costUsd }))} format={(n) => money.format(n)} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Usage by business</CardTitle>
            <CardDescription>Agencies can use this to re-bill clients. Estimated AI cost, at published model prices.</CardDescription>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            {breakdown.byWorkspace.length === 0 ? (
              <p className="text-sm text-muted-foreground">No usage yet this period.</p>
            ) : (
              <table className="w-full text-sm">
                <caption className="sr-only">Usage by business this period</caption>
                <thead className="text-left text-xs text-muted-foreground">
                  <tr>
                    <th scope="col" className="py-2 font-medium">Business</th>
                    <th scope="col" className="py-2 text-right font-medium">Generated</th>
                    <th scope="col" className="py-2 text-right font-medium">Published</th>
                    <th scope="col" className="hidden py-2 text-right font-medium sm:table-cell">AI requests</th>
                    <th scope="col" className="py-2 text-right font-medium">AI cost</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {breakdown.byWorkspace.map((w) => (
                    <tr key={w.workspaceId ?? "none"}>
                      <td className="max-w-48 truncate py-2">{w.name}</td>
                      <td className="py-2 text-right tabular-nums">{integer.format(w.pagesGenerated)}</td>
                      <td className="py-2 text-right tabular-nums">{integer.format(w.pagesPublished)}</td>
                      <td className="hidden py-2 text-right tabular-nums sm:table-cell">{integer.format(w.aiRequests)}</td>
                      <td className="py-2 text-right tabular-nums">{money.format(w.costUsd)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </CardContent>
        </Card>
      </div>

      <section aria-labelledby="plans-heading" className="space-y-3">
        <div>
          <h2 id="plans-heading" className="text-lg font-semibold">
            Plans
          </h2>
          <p className="text-sm text-muted-foreground">
            {provider.onlinePayments
              ? hasLiveProviderSubscription
                ? "To switch plans or cancel, use Manage billing."
                : "Subscribe securely through our payment provider."
              : "Online payment isn't available yet. Contact us to change your plan; we'll invoice you."}
          </p>
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          {plans.map((plan) => {
            const current = plan.key === currentPlan?.key;
            return (
              <Card key={plan.key} className={cn(current && "ring-2 ring-primary")}>
                <CardHeader>
                  <CardTitle className="flex items-center justify-between gap-2">
                    {plan.name}
                    {current && <Badge variant="secondary">Current</Badge>}
                  </CardTitle>
                  <CardDescription>{plan.description}</CardDescription>
                  <p className="pt-2 text-2xl font-semibold tabular-nums">
                    {formatPrice(plan.priceMonthlyCents, plan.currency)}
                    <span className="text-sm font-normal text-muted-foreground"> / month</span>
                  </p>
                </CardHeader>
                <CardContent>
                  <ul className="space-y-1.5 text-sm">
                    {[
                      `${limit(plan.maxActiveWebsites)} active website${plan.maxActiveWebsites === 1 ? "" : "s"}`,
                      `${limit(plan.maxPagesPerPeriod)} generated pages / month`,
                      `${limit(plan.maxAiCostPerPeriodUsd, (n) => money.format(n))} AI usage / month`,
                      `${limit(plan.maxTokensPerPeriod, (n) => new Intl.NumberFormat("en", { notation: "compact" }).format(n))} AI tokens / month`,
                    ].map((feature) => (
                      <li key={feature} className="flex gap-2">
                        <CheckIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
                        {feature}
                      </li>
                    ))}
                  </ul>
                </CardContent>
                <CardFooter>
                  {current && healthy ? (
                    <p className="text-sm text-muted-foreground">Your current plan</p>
                  ) : plan.purchasable && !hasLiveProviderSubscription ? (
                    <ChoosePlanButton planKey={plan.key} label={current ? "Subscribe" : `Choose ${plan.name}`} variant={current ? "default" : "outline"} />
                  ) : (
                    <p className="text-sm text-muted-foreground">{hasLiveProviderSubscription ? "Switch in Manage billing" : "Contact us to switch"}</p>
                  )}
                </CardFooter>
              </Card>
            );
          })}
        </div>
      </section>
    </div>
  );
}
