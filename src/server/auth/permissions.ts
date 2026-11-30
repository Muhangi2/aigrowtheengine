/**
 * Role → permission policy. Pure data and functions: no I/O, no auth
 * provider, so it can be imported anywhere (including client components,
 * to hide controls) and unit-tested directly.
 *
 * Hiding a control in the UI is only a convenience. The server always
 * re-checks with `authorize()` before doing anything.
 */
import type { MemberRole } from "@/generated/prisma/enums";

export const PERMISSIONS = [
  "organization:manage",
  "billing:manage",
  "members:manage",
  "workspaces:manage",
  "websites:manage",
  "content:view",
  "content:create",
  "content:edit",
  "content:generate",
  "content:submit",
  "content:approve",
  "content:publish",
  "analytics:view",
] as const;

export type Permission = (typeof PERMISSIONS)[number];

const VIEWER: readonly Permission[] = ["content:view", "analytics:view"];

const EDITOR: readonly Permission[] = [
  ...VIEWER,
  "content:create",
  "content:edit",
  "content:generate",
  "content:submit",
];

const ADMIN: readonly Permission[] = [
  ...EDITOR,
  "workspaces:manage",
  "websites:manage",
  "content:approve",
  "content:publish",
];

/** Owners can do everything. */
const OWNER: readonly Permission[] = PERMISSIONS;

export const ROLE_PERMISSIONS: Record<MemberRole, ReadonlySet<Permission>> = {
  OWNER: new Set(OWNER),
  ADMIN: new Set(ADMIN),
  EDITOR: new Set(EDITOR),
  VIEWER: new Set(VIEWER),
};

export const ROLE_LABELS: Record<MemberRole, string> = {
  OWNER: "Owner",
  ADMIN: "Admin",
  EDITOR: "Editor",
  VIEWER: "Viewer",
};

export const ROLE_DESCRIPTIONS: Record<MemberRole, string> = {
  OWNER: "Full control, including billing and team members.",
  ADMIN: "Manages businesses, websites, content and publishing.",
  EDITOR: "Creates, edits and generates content, and submits it for approval.",
  VIEWER: "Can view content and analytics.",
};

/** Roles in descending order of privilege. */
export const ROLES: readonly MemberRole[] = ["OWNER", "ADMIN", "EDITOR", "VIEWER"];

export function roleHasPermission(role: MemberRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].has(permission);
}
