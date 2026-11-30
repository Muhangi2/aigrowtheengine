import Link from "next/link";
import { ArrowRightIcon, CheckIcon } from "@/components/icons";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

type Step = { label: string; done: boolean; href?: string };

/** Setup checklist driven by the organisation's real data. */
export function GettingStarted({ clients, websites }: { clients: number; websites: number }) {
  const steps: Step[] = [
    { label: "Create your organization", done: true },
    { label: "Add your business", done: clients > 0, href: "/dashboard/clients/new" },
    { label: "Add your website", done: websites > 0, href: "/dashboard/clients" },
    { label: "Connect WordPress (coming soon)", done: false },
    { label: "Connect Google Search Console (coming soon)", done: false },
  ];
  const doneCount = steps.filter((s) => s.done).length;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Getting started</CardTitle>
        <CardDescription>
          {doneCount === steps.length ? "All set." : `${doneCount} of ${steps.length} steps done.`}
        </CardDescription>
        <div
          className="mt-3 h-1.5 overflow-hidden rounded-full bg-muted"
          role="progressbar"
          aria-label="Setup progress"
          aria-valuemin={0}
          aria-valuemax={steps.length}
          aria-valuenow={doneCount}
        >
          <div
            className="h-full rounded-full bg-primary transition-[width] duration-500"
            style={{ width: `${(doneCount / steps.length) * 100}%` }}
          />
        </div>
      </CardHeader>
      <CardContent>
        <ol className="space-y-1">
          {steps.map((step, i) => {
            const content = (
              <>
                <span
                  className={cn(
                    "flex size-6 shrink-0 items-center justify-center rounded-full font-mono text-[10px]",
                    step.done ? "bg-primary text-primary-foreground" : "border bg-background text-muted-foreground",
                  )}
                >
                  {step.done ? <CheckIcon className="size-3" weight="bold" aria-label="Done" /> : i + 1}
                </span>
                <span className={cn("flex-1 text-sm", step.done && "text-muted-foreground line-through")}>
                  {step.label}
                </span>
                {!step.done && step.href && (
                  <ArrowRightIcon className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
                )}
              </>
            );
            return (
              <li key={step.label}>
                {step.done || !step.href ? (
                  <div className="flex items-center gap-3 rounded-xl px-2 py-2">{content}</div>
                ) : (
                  <Link
                    href={step.href}
                    className="group flex items-center gap-3 rounded-xl px-2 py-2 font-medium transition-colors hover:bg-muted"
                  >
                    {content}
                  </Link>
                )}
              </li>
            );
          })}
        </ol>
      </CardContent>
    </Card>
  );
}
