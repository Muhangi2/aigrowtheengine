import type { Metadata } from "next";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/shared/page-header";
import { getNavItem } from "@/config/navigation";
import { can } from "@/server/auth/authorize";
import { requirePageAuth } from "@/server/auth/guards";
import { ROLE_DESCRIPTIONS, ROLE_LABELS, ROLES } from "@/server/auth/permissions";
import { listMembers } from "@/server/members/member.service";
import { RoleSelect } from "./_components/role-select";

const nav = getNavItem("/dashboard/settings");

export const metadata: Metadata = { title: nav.title };

export default async function SettingsPage() {
  const ctx = await requirePageAuth();
  const members = await listMembers(ctx);
  const canManageMembers = can(ctx, "members:manage");
  const canManageOrg = can(ctx, "organization:manage");

  return (
    <div className="space-y-6">
      <PageHeader
        title={nav.title}
        description={nav.description}
        actions={
          canManageOrg && (
            <Button variant="outline" render={<Link href="/dashboard/settings/organization" />} nativeButton={false}>
              Organization settings &amp; invites
            </Button>
          )
        }
      />

      <Card>
        <CardHeader>
          <CardTitle>Team members</CardTitle>
          <CardDescription>
            {canManageMembers
              ? "Change what each person can do. New members join as Viewers."
              : "People in this organization. Only owners can change roles."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="divide-y">
            {members.map((member) => {
              const displayName = member.user.name ?? member.user.email ?? "Unnamed user";
              const isYou = member.id === ctx.membershipId;
              return (
                <li key={member.id} className="flex items-center justify-between gap-4 py-3">
                  <div className="min-w-0">
                    <p className="truncate font-medium">
                      {displayName}
                      {isYou && <span className="ml-2 text-xs font-normal text-muted-foreground">(you)</span>}
                    </p>
                    {member.user.email && member.user.name && (
                      <p className="truncate text-xs text-muted-foreground">{member.user.email}</p>
                    )}
                  </div>
                  {canManageMembers ? (
                    <RoleSelect membershipId={member.id} role={member.role} memberName={displayName} />
                  ) : (
                    <Badge variant="secondary">{ROLE_LABELS[member.role]}</Badge>
                  )}
                </li>
              );
            })}
          </ul>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Roles</CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            {ROLES.map((role) => (
              <div key={role}>
                <dt className="font-medium">{ROLE_LABELS[role]}</dt>
                <dd className="text-muted-foreground">{ROLE_DESCRIPTIONS[role]}</dd>
              </div>
            ))}
          </dl>
        </CardContent>
      </Card>
    </div>
  );
}
