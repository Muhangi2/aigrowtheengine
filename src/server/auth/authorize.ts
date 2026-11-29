import { ForbiddenError } from "@/lib/errors";
import { roleHasPermission, type Permission } from "./permissions";
import type { AuthContext } from "./types";

/** True if the current member has the permission. */
export function can(ctx: Pick<AuthContext, "role">, permission: Permission): boolean {
  return roleHasPermission(ctx.role, permission);
}

/** Throws ForbiddenError unless the current member has the permission. */
export function authorize(ctx: Pick<AuthContext, "role">, permission: Permission): void {
  if (!can(ctx, permission)) {
    throw new ForbiddenError();
  }
}
