"use client";

import { useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { NativeSelect } from "@/components/forms/native-select";

type Option = { value: string; label: string };

/** Filter selects that update the URL, so filtered views can be shared and bookmarked. */
export function OpportunityFilters({ filters }: { filters: { name: string; label: string; options: Option[] }[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [pending, startTransition] = useTransition();

  function update(name: string, value: string) {
    const params = new URLSearchParams(searchParams.toString());
    if (value) params.set(name, value);
    else params.delete(name);
    startTransition(() => router.replace(`${pathname}${params.size ? `?${params}` : ""}`));
  }

  return (
    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4" aria-busy={pending}>
      {filters.map((f) => (
        <div key={f.name}>
          <label htmlFor={`filter-${f.name}`} className="sr-only">
            {f.label}
          </label>
          <NativeSelect
            id={`filter-${f.name}`}
            value={searchParams.get(f.name) ?? ""}
            onChange={(e) => update(f.name, e.target.value)}
            options={[{ value: "", label: `All ${f.label.toLowerCase()}` }, ...f.options]}
          />
        </div>
      ))}
    </div>
  );
}
