import Link from "next/link";
import { CircleCheckIcon, CircleIcon } from "@/components/icons";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

type Step = { label: string; done: boolean; href?: string };

/** Setup checklist driven by the organisation's real data. */
export function GettingStarted({ clients, websites }: { clients: number; websites: number }) {
  const steps: Step[] = [
    { label: "Create your agency", done: true },
    { label: "Add your first client", done: clients > 0, href: "/dashboard/clients/new" },
    { label: "Add a client website", done: websites > 0, href: "/dashboard/clients" },
    { label: "Connect WordPress (coming soon)", done: false },
    { label: "Connect Google Search Console (coming soon)", done: false },
  ];
  const remaining = steps.filter((s) => !s.done).length;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Getting started</CardTitle>
        <CardDescription>
          {remaining === 0 ? "All set." : `${steps.length - remaining} of ${steps.length} steps done.`}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ol className="space-y-3 text-sm">
          {steps.map((step) => (
            <li key={step.label} className="flex items-center gap-3">
              {step.done ? (
                <CircleCheckIcon className="size-4 shrink-0 text-primary" aria-label="Done" />
              ) : (
                <CircleIcon className="size-4 shrink-0 text-muted-foreground" aria-label="Not done" />
              )}
              {step.done || !step.href ? (
                <span className={step.done ? "text-muted-foreground line-through" : undefined}>{step.label}</span>
              ) : (
                <Link href={step.href} className="font-medium underline-offset-4 hover:underline">
                  {step.label}
                </Link>
              )}
            </li>
          ))}
        </ol>
      </CardContent>
    </Card>
  );
}
