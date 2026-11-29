import { describe, expect, it } from "vitest";
import type { MemberRole } from "@/generated/prisma/enums";
import { can } from "@/server/auth/authorize";
import { PERMISSIONS, ROLES, type Permission } from "@/server/auth/permissions";

// The agreed role specification. If this table changes, it should be a
// deliberate product decision, so it's written out in full.
const EXPECTED: Record<MemberRole, Permission[]> = {
  OWNER: [...PERMISSIONS],
  ADMIN: [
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
  ],
  EDITOR: [
    "content:view",
    "content:create",
    "content:edit",
    "content:generate",
    "content:submit",
    "analytics:view",
  ],
  VIEWER: ["content:view", "analytics:view"],
};

describe("role permissions", () => {
  for (const role of ROLES) {
    for (const permission of PERMISSIONS) {
      const allowed = EXPECTED[role].includes(permission);
      it(`${role} ${allowed ? "can" : "cannot"} ${permission}`, () => {
        expect(can({ role }, permission)).toBe(allowed);
      });
    }
  }

  it("only owners manage the organization, billing and members", () => {
    for (const permission of ["organization:manage", "billing:manage", "members:manage"] as const) {
      expect(ROLES.filter((role) => can({ role }, permission))).toEqual(["OWNER"]);
    }
  });

  it("editors can submit but not approve or publish", () => {
    expect(can({ role: "EDITOR" }, "content:submit")).toBe(true);
    expect(can({ role: "EDITOR" }, "content:approve")).toBe(false);
    expect(can({ role: "EDITOR" }, "content:publish")).toBe(false);
  });

  it("each role has everything the role below it has", () => {
    for (let i = 0; i < ROLES.length - 1; i++) {
      const higher = ROLES[i];
      const lower = ROLES[i + 1];
      for (const permission of PERMISSIONS) {
        if (can({ role: lower }, permission)) expect(can({ role: higher }, permission)).toBe(true);
      }
    }
  });
});
