import { connection } from "next/server";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { getHealthReport } from "@/server/health/health.service";

/** Live dependency status. Streams in at request time inside a Suspense boundary. */
export async function SystemStatus() {
  await connection();
  const report = await getHealthReport();
  const db = report.checks.database;

  return (
    <Card>
      <CardHeader>
        <CardTitle>System status</CardTitle>
        <CardDescription>Live checks of the services the app depends on.</CardDescription>
      </CardHeader>
      <CardContent>
        <ul className="divide-y text-sm">
          <li className="flex items-center justify-between gap-4 py-2">
            <span>Database</span>
            <span className="flex items-center gap-2">
              {db.status === "ok" && (
                <span className="text-xs text-muted-foreground tabular-nums">
                  {db.latencyMs} ms
                </span>
              )}
              <Badge variant={db.status === "ok" ? "secondary" : "destructive"}>
                {db.status === "ok" ? "Operational" : "Unavailable"}
              </Badge>
            </span>
          </li>
        </ul>
      </CardContent>
    </Card>
  );
}

export function SystemStatusSkeleton() {
  return <Skeleton className="h-40 rounded-xl" />;
}
