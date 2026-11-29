"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FileUpIcon } from "@/components/icons";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { FormError } from "@/components/forms/form-actions";
import { parseKeywordCsv, type ParsedKeywordCsv } from "@/lib/keywords/csv";
import { importKeywordsAction } from "../../../../keywords/actions";

const MAX_FILE_BYTES = 2 * 1024 * 1024;
const COLUMN_LABELS: Record<string, string> = {
  term: "keyword",
  searchVolume: "volume",
  difficulty: "difficulty",
  cpc: "CPC",
  intent: "intent",
  country: "country",
  language: "language",
};

/**
 * CSV import: the file is parsed in the browser for a preview, then the
 * parsed rows are sent to the server, which validates them again.
 */
export function ImportKeywords({ websiteId }: { websiteId: string }) {
  const router = useRouter();
  const [fileName, setFileName] = useState<string | null>(null);
  const [parsed, setParsed] = useState<ParsedKeywordCsv | null>(null);
  const [updateExisting, setUpdateExisting] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  async function handleFile(file: File | undefined) {
    setError(null);
    setParsed(null);
    setFileName(file?.name ?? null);
    if (!file) return;
    if (file.size > MAX_FILE_BYTES) {
      setError("That file is larger than 2 MB. Split it into smaller files.");
      return;
    }
    setParsed(parseKeywordCsv(await file.text()));
  }

  function handleImport() {
    if (!parsed?.rows.length) return;
    startTransition(async () => {
      const result = await importKeywordsAction(websiteId, { rows: parsed.rows, updateExisting });
      if (!result.ok) {
        setError(result.error.message);
        return;
      }
      const { created, updated, unchanged } = result.data;
      toast.success(`Imported: ${created} new, ${updated} updated, ${unchanged} unchanged`);
      setParsed(null);
      setFileName(null);
      router.refresh();
    });
  }

  const foundColumns = parsed
    ? Object.keys(parsed.columns).map((c) => COLUMN_LABELS[c] ?? c).join(", ")
    : "";

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        Upload a CSV with a <strong className="font-medium text-foreground">Keyword</strong> column. Volume,
        difficulty, CPC, intent, country and language columns are picked up too. Exports from Google Keyword
        Planner, Ahrefs, Semrush and Search Console work as-is.
      </p>
      <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed px-4 py-6 text-sm transition-colors hover:bg-muted/50 focus-within:ring-3 focus-within:ring-ring/50">
        <FileUpIcon className="size-4 text-muted-foreground" aria-hidden />
        <span>{fileName ?? "Choose a CSV file"}</span>
        <input
          type="file"
          accept=".csv,text/csv"
          className="sr-only"
          onChange={(e) => handleFile(e.target.files?.[0])}
          disabled={pending}
        />
      </label>

      {parsed && (
        <div className="space-y-3 rounded-lg border p-4 text-sm" aria-live="polite">
          <p>
            <strong className="font-medium">{parsed.rows.length}</strong> keywords ready to import
            {parsed.duplicates > 0 && <>, {parsed.duplicates} duplicates in the file skipped</>}
            {parsed.errors.length > 0 && <>, {parsed.errors.length} rows with problems</>}.
          </p>
          {foundColumns && <p className="text-muted-foreground">Columns found: {foundColumns}.</p>}
          {parsed.errors.length > 0 && (
            <ul className="max-h-32 space-y-1 overflow-y-auto text-destructive">
              {parsed.errors.slice(0, 20).map((e, i) => (
                <li key={i}>{e.line > 0 ? `Line ${e.line}: ` : ""}{e.message}</li>
              ))}
              {parsed.errors.length > 20 && <li>…and {parsed.errors.length - 20} more</li>}
            </ul>
          )}
          {parsed.rows.length > 0 && (
            <>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={updateExisting}
                  onChange={(e) => setUpdateExisting(e.target.checked)}
                  className="size-4 accent-primary"
                />
                Update volume, difficulty and CPC for keywords already tracked
              </label>
              <Button onClick={handleImport} disabled={pending}>
                {pending ? "Importing…" : `Import ${parsed.rows.length} keywords`}
              </Button>
            </>
          )}
        </div>
      )}
      <FormError message={error} />
    </div>
  );
}
