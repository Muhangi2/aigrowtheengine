"use client";

import { useMemo, useState } from "react";
import { Input } from "@/components/ui/input";
import { normalizeKeyword } from "@/lib/keywords/normalize";
import type { KeywordOption } from "./form-types";

const numberFormat = new Intl.NumberFormat("en");
const MAX = 50;

/** Pick keywords to group, and mark one as the primary target. */
export function KeywordPicker({
  keywords,
  selectedIds,
  primaryId,
  onChange,
  disabled,
  error,
}: {
  keywords: KeywordOption[];
  selectedIds: string[];
  primaryId: string | null;
  onChange: (selectedIds: string[], primaryId: string | null) => void;
  disabled?: boolean;
  error?: string;
}) {
  const [search, setSearch] = useState("");
  const byId = useMemo(() => new Map(keywords.map((k) => [k.id, k])), [keywords]);
  const selected = selectedIds.map((id) => byId.get(id)).filter((k): k is KeywordOption => Boolean(k));
  const matches = useMemo(() => {
    const q = normalizeKeyword(search);
    return keywords.filter((k) => !selectedIds.includes(k.id) && (!q || k.term.toLowerCase().includes(q))).slice(0, 50);
  }, [keywords, selectedIds, search]);

  function add(id: string) {
    if (selectedIds.length >= MAX) return;
    const next = [...selectedIds, id];
    onChange(next, primaryId ?? id);
  }

  function remove(id: string) {
    const next = selectedIds.filter((k) => k !== id);
    onChange(next, primaryId === id ? (next[0] ?? null) : primaryId);
  }

  if (keywords.length === 0) {
    return <p className="text-sm text-muted-foreground">This website has no keywords yet. You can add them later.</p>;
  }

  return (
    <div className="space-y-3">
      {selected.length > 0 ? (
        <fieldset className="space-y-1">
          <legend className="mb-1 text-xs font-medium text-muted-foreground">
            Grouped keywords. Choose the primary one the page should target.
          </legend>
          <ul className="divide-y rounded-lg border">
            {selected.map((k) => (
              <li key={k.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                <input
                  type="radio"
                  name="primaryKeyword"
                  id={`primary-${k.id}`}
                  checked={primaryId === k.id}
                  onChange={() => onChange(selectedIds, k.id)}
                  disabled={disabled}
                  className="size-4 accent-primary"
                />
                <label htmlFor={`primary-${k.id}`} className="min-w-0 flex-1 truncate">
                  {k.term}
                  {primaryId === k.id && <span className="ml-2 text-xs text-muted-foreground">(primary)</span>}
                </label>
                <span className="text-xs text-muted-foreground tabular-nums">
                  {k.searchVolume === null ? "" : `${numberFormat.format(k.searchVolume)}/mo`}
                </span>
                <button
                  type="button"
                  onClick={() => remove(k.id)}
                  disabled={disabled}
                  className="text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                  aria-label={`Remove ${k.term}`}
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        </fieldset>
      ) : (
        <p className="text-sm text-muted-foreground">No keywords grouped yet.</p>
      )}

      <div className="space-y-2">
        <label htmlFor="keyword-search" className="text-xs font-medium text-muted-foreground">
          Add keywords {selectedIds.length >= MAX && `(maximum of ${MAX} reached)`}
        </label>
        <Input
          id="keyword-search"
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search this website's keywords"
          disabled={disabled || selectedIds.length >= MAX}
        />
        {matches.length > 0 && (
          <ul className="max-h-48 divide-y overflow-y-auto rounded-lg border">
            {matches.map((k) => (
              <li key={k.id}>
                <button
                  type="button"
                  onClick={() => add(k.id)}
                  disabled={disabled || selectedIds.length >= MAX}
                  className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-none"
                >
                  <span className="truncate">+ {k.term}</span>
                  <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                    {k.searchVolume === null ? "" : `${numberFormat.format(k.searchVolume)}/mo`}
                    {k.difficulty !== null && ` · KD ${k.difficulty}`}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
    </div>
  );
}
