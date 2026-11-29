"use client";

import { useState } from "react";
import { XIcon } from "@/components/icons";
import { cn } from "@/lib/utils";

type TagInputProps = {
  id: string;
  value: string[];
  onChange: (value: string[]) => void;
  placeholder?: string;
  maxItems?: number;
  maxLength?: number;
  disabled?: boolean;
  "aria-invalid"?: boolean;
  "aria-describedby"?: string;
};

/**
 * Free-text list input. Enter or comma adds an item, Backspace on an empty
 * field removes the last one, and pasting "a, b, c" adds three.
 */
export function TagInput({
  id,
  value,
  onChange,
  placeholder,
  maxItems = 30,
  maxLength = 100,
  disabled,
  ...aria
}: TagInputProps) {
  const [draft, setDraft] = useState("");

  function add(raw: string) {
    const items = raw
      .split(",")
      .map((item) => item.trim().replace(/\s+/g, " ").slice(0, maxLength))
      .filter(Boolean);
    if (items.length === 0) return;
    const next = [...value];
    for (const item of items) {
      if (next.length >= maxItems) break;
      if (!next.some((existing) => existing.toLowerCase() === item.toLowerCase())) next.push(item);
    }
    onChange(next);
    setDraft("");
  }

  function remove(index: number) {
    onChange(value.filter((_, i) => i !== index));
  }

  const full = value.length >= maxItems;

  return (
    <div
      className={cn(
        "flex min-h-9 flex-wrap items-center gap-1.5 rounded-lg border border-input bg-transparent px-2 py-1.5 transition-colors dark:bg-input/30",
        "focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50",
        aria["aria-invalid"] && "border-destructive ring-3 ring-destructive/20",
        disabled && "opacity-50",
      )}
    >
      {value.length > 0 && (
        <ul className="contents" aria-label="Added items">
          {value.map((item, index) => (
            <li
              key={item}
              className="flex items-center gap-1 rounded-md bg-secondary py-0.5 pr-1 pl-2 text-sm text-secondary-foreground"
            >
              {item}
              <button
                type="button"
                onClick={() => remove(index)}
                disabled={disabled}
                className="rounded-sm p-0.5 text-muted-foreground hover:bg-background hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                aria-label={`Remove ${item}`}
              >
                <XIcon className="size-3" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      <input
        id={id}
        value={draft}
        disabled={disabled || full}
        placeholder={full ? `Maximum of ${maxItems} reached` : placeholder}
        onChange={(event) => {
          const next = event.target.value;
          if (next.includes(",")) add(next);
          else setDraft(next);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            add(draft);
          } else if (event.key === "Backspace" && !draft && value.length > 0) {
            remove(value.length - 1);
          }
        }}
        onBlur={() => add(draft)}
        className="min-w-32 flex-1 bg-transparent py-0.5 text-sm outline-none placeholder:text-muted-foreground"
        {...aria}
      />
    </div>
  );
}
