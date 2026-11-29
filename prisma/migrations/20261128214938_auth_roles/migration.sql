-- Rename the MEMBER role to EDITOR. RENAME VALUE keeps existing rows valid,
-- unlike recreating the enum.
ALTER TYPE "MemberRole" RENAME VALUE 'MEMBER' TO 'EDITOR';

-- New memberships get the least-privileged role unless one is chosen.
ALTER TABLE "memberships" ALTER COLUMN "role" SET DEFAULT 'VIEWER';

-- Auth providers allow phone-only accounts, so email is optional.
ALTER TABLE "users" ALTER COLUMN "email" DROP NOT NULL;
