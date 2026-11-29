"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LightbulbIcon, SearchIcon, Trash2Icon } from "@/components/icons";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/shared/empty-state";
import { NativeSelect } from "@/components/forms/native-select";
import { INTENT_LABELS } from "@/lib/opportunities/status";
import { normalizeKeyword } from "@/lib/keywords/normalize";
import { deleteKeywordsAction } from "../../../../keywords/actions";
import { IntentBadge } from "../../../../opportunities/_components/badges";
import type { KeywordRow } from "./types";

const MAX_GROUP = 50;
const numberFormat = new Intl.NumberFormat("en");
const money = new Intl.NumberFormat("en", { style: "currency", currency: "USD" });

const intentFilterOptions = [
  { value: "", label: "All intents" },
  ...Object.entries(INTENT_LABELS).map(([value, label]) => ({ value, label })),
];

export function KeywordManager({
  websiteId,
  keywords,
  canCreate,
  canDelete,
}: {
  websiteId: string;
  keywords: KeywordRow[];
  canCreate: boolean;
  canDelete: boolean;
}) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [intent, setIntent] = useState("");
  const [unassignedOnly, setUnassignedOnly] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [pending, startTransition] = useTransition();

  const visible = useMemo(() => {
    const query = normalizeKeyword(search);
    return keywords.filter(
      (k) =>
        (!query || k.term.toLowerCase().includes(query)) &&
        (!intent || k.intent === intent) &&
        (!unassignedOnly || k.opportunityCount === 0),
    );
  }, [keywords, search, intent, unassignedOnly]);

  const selectedIds = [...selected].filter((id) => keywords.some((k) => k.id === id));
  const allVisibleSelected = visible.length > 0 && visible.every((k) => selected.has(k.id));

  function toggle(id: string) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAllVisible() {
    setSelected((current) => {
      const next = new Set(current);
      for (const k of visible) {
        if (allVisibleSelected) next.delete(k.id);
        else next.add(k.id);
      }
      return next;
    });
  }

  function handleDelete() {
    if (!window.confirm(`Delete ${selectedIds.length} keyword(s)? They'll be removed from any opportunities.`)) return;
    startTransition(async () => {
      const result = await deleteKeywordsAction(websiteId, selectedIds);
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      toast.success(`Deleted ${result.data.deleted} keyword(s)`);
      setSelected(new Set());
      router.refresh();
    });
  }

  if (keywords.length === 0) {
    return (
      <EmptyState
        icon={SearchIcon}
        title="No keywords yet"
        description={canCreate ? "Add keywords above or import a CSV." : "An editor can add keywords for this website."}
      />
    );
  }

  const groupHref = `/dashboard/websites/${websiteId}/opportunities/new?keywords=${selectedIds.slice(0, MAX_GROUP).join(",")}`;

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <label htmlFor="kw-search" className="sr-only">
          Search keywords
        </label>
        <Input
          id="kw-search"
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search keywords"
          className="sm:max-w-xs"
        />
        <div className="sm:w-44">
          <label htmlFor="kw-intent-filter" className="sr-only">
            Filter by intent
          </label>
          <NativeSelect
            id="kw-intent-filter"
            value={intent}
            onChange={(e) => setIntent(e.target.value)}
            options={intentFilterOptions}
          />
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={unassignedOnly}
            onChange={(e) => setUnassignedOnly(e.target.checked)}
            className="size-4 accent-primary"
          />
          Not in an opportunity
        </label>
      </div>

      {selectedIds.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/40 px-3 py-2 text-sm" role="region" aria-label="Selected keywords">
          <span className="mr-auto">
            {selectedIds.length} selected
            {selectedIds.length > MAX_GROUP && ` (the first ${MAX_GROUP} will be grouped)`}
          </span>
          {canCreate && (
            <Button size="sm" render={<Link href={groupHref} />} nativeButton={false}>
              <LightbulbIcon data-icon="inline-start" aria-hidden />
              Create opportunity
            </Button>
          )}
          {canDelete && (
            <Button size="sm" variant="outline" onClick={handleDelete} disabled={pending}>
              <Trash2Icon data-icon="inline-start" aria-hidden />
              Delete
            </Button>
          )}
          <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>
            Clear
          </Button>
        </div>
      )}

      <div className="overflow-x-auto rounded-xl border">
        <table className="w-full text-sm">
          <caption className="sr-only">Keywords for this website</caption>
          <thead className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
            <tr>
              <th scope="col" className="w-10 px-3 py-2">
                <input
                  type="checkbox"
                  aria-label="Select all shown keywords"
                  checked={allVisibleSelected}
                  onChange={toggleAllVisible}
                  className="size-4 accent-primary"
                />
              </th>
              <th scope="col" className="px-3 py-2 font-medium">Keyword</th>
              <th scope="col" className="px-3 py-2 font-medium">Intent</th>
              <th scope="col" className="px-3 py-2 text-right font-medium">Volume</th>
              <th scope="col" className="px-3 py-2 text-right font-medium">Difficulty</th>
              <th scope="col" className="hidden px-3 py-2 text-right font-medium sm:table-cell">CPC</th>
              <th scope="col" className="hidden px-3 py-2 text-right font-medium md:table-cell">Opportunities</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {visible.map((k) => (
              <tr key={k.id} className={selected.has(k.id) ? "bg-muted/30" : undefined}>
                <td className="px-3 py-2">
                  <input
                    type="checkbox"
                    aria-label={`Select ${k.term}`}
                    checked={selected.has(k.id)}
                    onChange={() => toggle(k.id)}
                    className="size-4 accent-primary"
                  />
                </td>
                <td className="max-w-xs truncate px-3 py-2 font-medium">{k.term}</td>
                <td className="px-3 py-2"><IntentBadge intent={k.intent} /></td>
                <td className="px-3 py-2 text-right tabular-nums">{k.searchVolume === null ? "—" : numberFormat.format(k.searchVolume)}</td>
                <td className="px-3 py-2 text-right tabular-nums">{k.difficulty ?? "—"}</td>
                <td className="hidden px-3 py-2 text-right tabular-nums sm:table-cell">{k.cpc === null ? "—" : money.format(k.cpc)}</td>
                <td className="hidden px-3 py-2 text-right tabular-nums md:table-cell">{k.opportunityCount || "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {visible.length === 0 && (
          <p className="px-4 py-8 text-center text-sm text-muted-foreground">No keywords match these filters.</p>
        )}
      </div>
      <p className="text-xs text-muted-foreground">
        Showing {visible.length} of {keywords.length} keywords.
      </p>
    </div>
  );
}
