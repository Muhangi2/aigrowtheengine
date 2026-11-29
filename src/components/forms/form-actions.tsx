import { Loader2Icon } from "@/components/icons";
import { Button } from "@/components/ui/button";

/** Submit + cancel row with a pending state. */
export function FormActions({
  pending,
  submitLabel,
  pendingLabel,
  onCancel,
}: {
  pending: boolean;
  submitLabel: string;
  pendingLabel: string;
  onCancel?: () => void;
}) {
  return (
    <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
      {onCancel && (
        <Button type="button" variant="outline" onClick={onCancel} disabled={pending}>
          Cancel
        </Button>
      )}
      <Button type="submit" disabled={pending}>
        {pending && <Loader2Icon className="animate-spin" data-icon="inline-start" aria-hidden />}
        {pending ? pendingLabel : submitLabel}
      </Button>
    </div>
  );
}

/** Form-level error message (e.g. a conflict that isn't tied to one field). */
export function FormError({ message }: { message?: string | null }) {
  if (!message) return null;
  return (
    <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
      {message}
    </p>
  );
}
