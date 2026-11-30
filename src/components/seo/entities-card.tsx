import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { EntityRole, EntityType, PageEntity } from "@/lib/entities/extract";

const TYPE_LABELS: Record<EntityType, string> = {
  organization: "Business",
  service: "Service",
  product: "Product",
  place: "Place",
  topic: "Topic",
  audience: "Audience",
  other: "Name",
};

const ROLE_LABELS: Record<EntityRole, string> = {
  primary: "Main subject",
  secondary: "Covered",
  mention: "Mentioned",
};

/** What the page is about, as extracted from its content and template. */
export function EntitiesCard({ entities }: { entities: PageEntity[] }) {
  const groups = (["primary", "secondary", "mention"] as const)
    .map((role) => ({ role, items: entities.filter((e) => e.role === role) }))
    .filter((g) => g.items.length > 0);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Entities</CardTitle>
        <CardDescription>
          What this page is about, found in its content. These feed the structured data. Names marked &ldquo;Mentioned&rdquo; are
          detected automatically, so check them.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {groups.length === 0 ? (
          <p className="text-sm text-muted-foreground">No entities found yet.</p>
        ) : (
          groups.map((group) => (
            <div key={group.role} className="space-y-2">
              <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{ROLE_LABELS[group.role]}</p>
              <ul className="flex flex-wrap gap-1.5">
                {group.items.map((entity) => (
                  <li key={`${entity.type}:${entity.name}`}>
                    <Badge variant={group.role === "primary" ? "secondary" : "outline"} className="gap-1.5">
                      <span>{entity.name}</span>
                      <span className="text-muted-foreground">
                        {TYPE_LABELS[entity.type]}
                        {entity.mentions > 0 ? ` · ${entity.mentions}×` : ""}
                      </span>
                    </Badge>
                  </li>
                ))}
              </ul>
              {group.role === "primary" && group.items.some((e) => e.mentions === 0) && (
                <p className="text-xs text-amber-700 dark:text-amber-400">
                  The page never names {group.items.filter((e) => e.mentions === 0).map((e) => `“${e.name}”`).join(", ")}.
                </p>
              )}
            </div>
          ))
        )}
      </CardContent>
    </Card>
  );
}
