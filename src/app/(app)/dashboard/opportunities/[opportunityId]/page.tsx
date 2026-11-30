import type { Metadata } from "next";
import Link from "next/link";
import { CheckSquareIcon, PencilIcon } from "@/components/icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { BackLink } from "@/components/shared/back-link";
import { DetailList, TagList, type DetailItem } from "@/components/shared/detail-list";
import { PageHeader } from "@/components/shared/page-header";
import { getPageTemplate, type TemplateInputs } from "@/lib/page-templates";
import { INTENT_DESCRIPTIONS, INTENT_LABELS, isEditableStatus } from "@/lib/opportunities/status";
import { can } from "@/server/auth/authorize";
import { requirePageAuth } from "@/server/auth/guards";
import { orNotFound } from "@/server/http/page-helpers";
import { getOpportunity } from "@/server/opportunities/opportunity.service";
import { getLatestGenerationRun } from "@/server/content/generation.service";
import { isAiConfigured } from "@/server/ai/provider";
import { IntentBadge, PriorityBadge, StatusBadge } from "../_components/badges";
import { GeneratePageCard } from "./_components/generate-page-card";
import { WorkflowControls } from "./_components/workflow-controls";

export const metadata: Metadata = { title: "Opportunity" };

const numberFormat = new Intl.NumberFormat("en");
const dateFormat = new Intl.DateTimeFormat("en", { dateStyle: "medium" });

export default async function OpportunityPage({ params }: PageProps<"/dashboard/opportunities/[opportunityId]">) {
  const { opportunityId } = await params;
  const ctx = await requirePageAuth();
  const o = await orNotFound(getOpportunity(ctx, opportunityId));
  const latestRun = await getLatestGenerationRun(ctx, o.id);
  const blockedReason = !can(ctx, "content:generate")
    ? "Only editors, admins and owners can generate pages."
    : o.status !== "ACCEPTED" && o.status !== "IN_PROGRESS"
      ? "Accept the opportunity to generate its page."
      : !isAiConfigured()
        ? "AI generation isn't configured yet (OPENAI_API_KEY)."
        : null;

  const template = getPageTemplate(o.templateKey);
  const inputs = (o.templateInputs ?? {}) as TemplateInputs;
  const parsedInputs = template?.inputSchema.safeParse(inputs);
  const slug = template && parsedInputs?.success ? template.slug(parsedInputs.data) : null;
  const totalVolume = o.keywords.reduce((sum, k) => sum + (k.keyword.searchVolume ?? 0), 0);

  const inputItems: DetailItem[] = (template?.fields ?? []).map((field) => {
    const value = inputs[field.key];
    return {
      label: field.label,
      value: Array.isArray(value) ? (value.length ? <TagList items={value} /> : null) : value || null,
    };
  });

  return (
    <div className="space-y-6">
      <BackLink href="/dashboard/opportunities">Opportunities</BackLink>
      <PageHeader
        title={o.title}
        description={`${template?.name ?? o.templateKey} · ${o.website.name} (${o.website.domain})`}
        actions={
          can(ctx, "content:edit") &&
          isEditableStatus(o.status) && (
            <Button variant="outline" render={<Link href={`/dashboard/opportunities/${o.id}/edit`} />} nativeButton={false}>
              <PencilIcon data-icon="inline-start" aria-hidden />
              Edit
            </Button>
          )
        }
      />

      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
        <span className="flex items-center gap-2">
          <span className="text-muted-foreground">Status</span> <StatusBadge status={o.status} />
        </span>
        <span className="flex items-center gap-2">
          <span className="text-muted-foreground">Priority</span> <PriorityBadge priority={o.priority} />
        </span>
        <span className="flex items-center gap-2">
          <span className="text-muted-foreground">Intent</span> <IntentBadge intent={o.intent} />
        </span>
        <span>
          <span className="text-muted-foreground">Score</span>{" "}
          <span className="font-medium tabular-nums">{o.score}</span>
          <span className="text-muted-foreground">/100</span>
        </span>
      </div>

      {can(ctx, "content:approve") && (
        <Card>
          <CardContent>
            <WorkflowControls opportunityId={o.id} status={o.status} priority={o.priority} />
          </CardContent>
        </Card>
      )}

      <GeneratePageCard opportunityId={o.id} pageId={o.pageId} latestRun={latestRun} blockedReason={blockedReason} />

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle>What the page is about</CardTitle>
            </CardHeader>
            <CardContent>
              <DetailList
                items={[
                  ...inputItems,
                  { label: "Suggested URL", value: slug ? <span className="font-mono">/{slug}</span> : null },
                  { label: "Angle", value: o.summary, wide: true },
                ]}
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Who it&apos;s for and why they search</CardTitle>
            </CardHeader>
            <CardContent>
              <DetailList
                items={[
                  { label: "Target audience", value: o.targetAudience, wide: true },
                  {
                    label: "Search intent",
                    value: `${INTENT_LABELS[o.intent]}: ${INTENT_DESCRIPTIONS[o.intent]}`,
                    wide: true,
                  },
                ]}
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Keywords</CardTitle>
              <CardDescription>
                {o.keywords.length === 0
                  ? "No keywords grouped yet."
                  : `${o.keywords.length} keywords · ${numberFormat.format(totalVolume)} searches a month combined`}
              </CardDescription>
            </CardHeader>
            {o.keywords.length > 0 && (
              <CardContent>
                <ul className="divide-y text-sm">
                  {o.keywords.map(({ keyword, isPrimary }) => (
                    <li key={keyword.id} className="flex items-center justify-between gap-4 py-2">
                      <span className="min-w-0 truncate">
                        {keyword.term}
                        {isPrimary && (
                          <Badge variant="secondary" className="ml-2">
                            Primary
                          </Badge>
                        )}
                      </span>
                      <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                        {keyword.searchVolume !== null && `${numberFormat.format(keyword.searchVolume)}/mo`}
                        {keyword.difficulty !== null && ` · KD ${keyword.difficulty}`}
                      </span>
                    </li>
                  ))}
                </ul>
              </CardContent>
            )}
          </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Information needed</CardTitle>
            </CardHeader>
            <CardContent>
              {o.informationNeeded.length === 0 ? (
                <p className="text-sm text-muted-foreground">Nothing listed.</p>
              ) : (
                <ul className="space-y-2 text-sm">
                  {o.informationNeeded.map((item) => (
                    <li key={item} className="flex gap-2">
                      <CheckSquareIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
                      {item}
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          {template && (
            <Card>
              <CardHeader>
                <CardTitle>Page outline</CardTitle>
                <CardDescription>From the {template.name} template.</CardDescription>
              </CardHeader>
              <CardContent>
                <ol className="list-decimal space-y-2 pl-5 text-sm">
                  {template.sections.map((s) => (
                    <li key={s.heading}>
                      <span className="font-medium">{s.heading}</span>
                      <span className="block text-muted-foreground">{s.purpose}</span>
                    </li>
                  ))}
                </ol>
              </CardContent>
            </Card>
          )}

          <Card>
            <CardContent>
              <DetailList
                className="sm:grid-cols-1"
                items={[
                  {
                    label: "Website",
                    value: (
                      <Link href={`/dashboard/websites/${o.website.id}`} className="underline-offset-4 hover:underline">
                        {o.website.name}
                      </Link>
                    ),
                  },
                  { label: "Business", value: o.website.clientWorkspace.name },
                  { label: "Proposed by", value: o.createdBy?.name ?? o.createdBy?.email ?? null },
                  { label: "Created", value: dateFormat.format(o.createdAt) },
                ]}
              />
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
