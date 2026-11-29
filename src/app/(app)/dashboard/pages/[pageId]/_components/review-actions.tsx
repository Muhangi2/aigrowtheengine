"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckIcon, MessageSquareWarningIcon, PencilIcon, SendIcon } from "@/components/icons";
import { toast } from "sonner";
import type { PageStatus } from "@/generated/prisma/enums";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { canTransitionPage, isPageEditable } from "@/lib/pages/lifecycle";
import { approvePageAction, requestChangesAction, submitPageAction } from "../../actions";

type Props = {
  pageId: string;
  versionId: string;
  status: PageStatus;
  /** The latest quality report failed: submitting and approving will be refused. */
  qualityBlocked: boolean;
  failedChecks: string[];
  permissions: { edit: boolean; submit: boolean; approve: boolean };
};

/**
 * The actions available for the current version, given the page's state and
 * the user's role. The server re-checks everything; this only decides what
 * to show.
 */
export function ReviewActions({ pageId, versionId, status, qualityBlocked, failedChecks, permissions }: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [requesting, setRequesting] = useState(false);
  const [note, setNote] = useState("");

  function run(action: () => Promise<{ ok: boolean; error?: { message: string } }>, success: string) {
    startTransition(async () => {
      const result = await action();
      if (!result.ok) {
        toast.error(result.error?.message ?? "Something went wrong");
        router.refresh();
        return;
      }
      toast.success(success);
      setRequesting(false);
      setNote("");
      router.refresh();
    });
  }

  const canSubmit = permissions.submit && canTransitionPage(status, "submit");
  const canReview = permissions.approve && status === "REVIEW_REQUIRED";
  const canEdit = permissions.edit && isPageEditable(status);
  const blockedByQuality = qualityBlocked;

  if (!canSubmit && !canReview && !canEdit) return null;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {canEdit && (
          <Button variant="outline" render={<Link href={`/dashboard/pages/${pageId}/edit`} />} nativeButton={false}>
            <PencilIcon data-icon="inline-start" aria-hidden />
            Edit
          </Button>
        )}
        {canSubmit && (
          <Button
            disabled={pending || blockedByQuality}
            onClick={() => run(() => submitPageAction(pageId, versionId), "Submitted for approval")}
          >
            <SendIcon data-icon="inline-start" aria-hidden />
            Submit for approval
          </Button>
        )}
        {canReview && (
          <>
            <Button
              disabled={pending || blockedByQuality}
              onClick={() => run(() => approvePageAction(pageId, versionId), "Page approved")}
            >
              <CheckIcon data-icon="inline-start" aria-hidden />
              Approve this version
            </Button>
            <Button variant="outline" disabled={pending} onClick={() => setRequesting((v) => !v)} aria-expanded={requesting}>
              <MessageSquareWarningIcon data-icon="inline-start" aria-hidden />
              Request changes
            </Button>
          </>
        )}
      </div>

      {(canSubmit || canReview) && blockedByQuality && (
        <p className="text-sm text-destructive">
          Fix the failed quality checks ({failedChecks.join(", ").toLowerCase()}) before this page can be submitted or approved.
        </p>
      )}

      {requesting && (
        <form
          className="space-y-2 rounded-lg border p-3"
          onSubmit={(e) => {
            e.preventDefault();
            run(() => requestChangesAction(pageId, { versionId, note }), "Sent back for changes");
          }}
        >
          <Label htmlFor="review-note">What needs to change?</Label>
          <Textarea
            id="review-note"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={3}
            maxLength={2000}
            required
            autoFocus
            placeholder="e.g. Add the real call-out fee and tone down the second section."
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setRequesting(false)} disabled={pending}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending || !note.trim()}>
              Send back to draft
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
