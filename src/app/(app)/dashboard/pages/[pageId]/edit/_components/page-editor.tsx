"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangleIcon, ArrowDownIcon, ArrowUpIcon, CheckCircle2Icon, Loader2Icon, PlusIcon, Trash2Icon, WandSparklesIcon } from "@/components/icons";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { ArticlePreview, SearchPreview } from "@/components/content/page-preview";
import { FormField, fieldA11y } from "@/components/forms/form-field";
import { NativeSelect } from "@/components/forms/native-select";
import { countWords, documentWordCount, documentsEqual, findPlaceholders, type PageDocument } from "@/lib/pages/document";
import { slugify } from "@/lib/slug";
import { cn } from "@/lib/utils";
import { pageDocumentSchema } from "@/lib/validation/page";
import { savePageAction } from "../../../actions";

type Keyed<T> = T & { key: string };
type EditorState = Omit<PageDocument, "sections" | "faqs"> & {
  sections: Keyed<PageDocument["sections"][number]>[];
  faqs: Keyed<PageDocument["faqs"][number]>[];
};

const newKey = () => Math.random().toString(36).slice(2);
const withKeys = (doc: PageDocument): EditorState => ({
  ...doc,
  sections: doc.sections.map((s) => ({ ...s, key: newKey() })),
  faqs: doc.faqs.map((f) => ({ ...f, key: newKey() })),
});
const withoutKeys = (state: EditorState): PageDocument => ({
  ...state,
  sections: state.sections.map((s) => ({ heading: s.heading, level: s.level, body: s.body })),
  faqs: state.faqs.map((f) => ({ question: f.question, answer: f.answer })),
});

function move<T>(items: T[], index: number, by: -1 | 1): T[] {
  const target = index + by;
  if (target < 0 || target >= items.length) return items;
  const next = [...items];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

/** Character count with guidance: green in the ideal range, amber outside it. */
function LengthHint({ length, ideal: [min, max] }: { length: number; ideal: [number, number] }) {
  const ok = length >= min && length <= max;
  return (
    <span className={cn("text-xs tabular-nums", ok ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400")}>
      {length} characters · ideal {min}–{max}
    </span>
  );
}

export function PageEditor({
  pageId,
  baseUrl,
  initialDocument,
  initialBaseVersionId,
  baseVersionNumber,
}: {
  pageId: string;
  baseUrl: string;
  initialDocument: PageDocument;
  initialBaseVersionId: string;
  baseVersionNumber: number;
}) {
  const router = useRouter();
  const [state, setState] = useState<EditorState>(() => withKeys(initialDocument));
  const [saved, setSaved] = useState<PageDocument>(initialDocument);
  const [baseVersionId, setBaseVersionId] = useState(initialBaseVersionId);
  const [versionNumber, setVersionNumber] = useState(baseVersionNumber);
  const [changeSummary, setChangeSummary] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [conflict, setConflict] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const formRef = useRef<HTMLFormElement>(null);

  const doc = useMemo(() => withoutKeys(state), [state]);
  const dirty = !documentsEqual(doc, saved);
  const placeholders = useMemo(() => findPlaceholders(doc), [doc]);
  const wordCount = useMemo(() => documentWordCount(doc), [doc]);

  // Warn before leaving with unsaved changes.
  useEffect(() => {
    if (!dirty) return;
    const handler = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);

  const update = (patch: Partial<EditorState>) => setState((s) => ({ ...s, ...patch }));
  const updateSection = (index: number, patch: Partial<EditorState["sections"][number]>) =>
    setState((s) => ({ ...s, sections: s.sections.map((sec, i) => (i === index ? { ...sec, ...patch } : sec)) }));
  const updateFaq = (index: number, patch: Partial<EditorState["faqs"][number]>) =>
    setState((s) => ({ ...s, faqs: s.faqs.map((f, i) => (i === index ? { ...f, ...patch } : f)) }));

  const save = useCallback(() => {
    setConflict(null);
    const check = pageDocumentSchema.safeParse(doc);
    if (!check.success) {
      setErrors(Object.fromEntries(check.error.issues.map((i) => [i.path.join("."), i.message])));
      toast.error("Fix the highlighted fields before saving");
      requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus());
      return;
    }
    setErrors({});
    startTransition(async () => {
      const result = await savePageAction(pageId, { baseVersionId, document: check.data, changeSummary });
      if (!result.ok) {
        if (result.error.code === "CONFLICT") setConflict(result.error.message);
        else toast.error(result.error.message);
        return;
      }
      setSaved(check.data);
      setState(withKeys(check.data));
      setBaseVersionId(result.data.versionId);
      setVersionNumber(result.data.versionNumber);
      setChangeSummary("");
      toast.success(`Saved as version ${result.data.versionNumber}`);
      router.refresh();
    });
  }, [doc, pageId, baseVersionId, changeSummary, router]);

  // Ctrl/Cmd + S saves.
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (dirty && !pending) save();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [dirty, pending, save]);

  return (
    <form
      ref={formRef}
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
      className="space-y-4"
    >
      {/* Sticky save bar */}
      <div className="sticky top-14 z-10 -mx-4 flex flex-wrap items-center gap-2 border-b bg-background/95 px-4 py-2 backdrop-blur sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
        <p className="mr-auto text-sm text-muted-foreground" aria-live="polite">
          {pending ? (
            <span className="inline-flex items-center gap-1.5">
              <Loader2Icon className="size-3.5 animate-spin" aria-hidden /> Saving…
            </span>
          ) : dirty ? (
            <span className="font-medium text-amber-700 dark:text-amber-300">Unsaved changes</span>
          ) : (
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2Icon className="size-3.5 text-emerald-600" aria-hidden /> Version {versionNumber} saved
            </span>
          )}
        </p>
        <label htmlFor="change-summary" className="sr-only">
          Change summary
        </label>
        <Input
          id="change-summary"
          value={changeSummary}
          onChange={(e) => setChangeSummary(e.target.value)}
          placeholder="What changed? (optional)"
          maxLength={300}
          className="h-8 w-full sm:w-64"
          disabled={!dirty || pending}
        />
        <Button variant="ghost" render={<Link href={`/dashboard/pages/${pageId}`} />} nativeButton={false}>
          {dirty ? "Discard" : "Done"}
        </Button>
        <Button type="submit" disabled={!dirty || pending}>
          Save version
        </Button>
      </div>

      {conflict && (
        <div role="alert" className="flex flex-col gap-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm sm:flex-row sm:items-center">
          <AlertTriangleIcon className="size-4 shrink-0 text-destructive" aria-hidden />
          <p className="flex-1">
            {conflict} Your edits are still here: copy anything you want to keep before reloading.
          </p>
          <Button type="button" variant="outline" size="sm" onClick={() => window.location.reload()}>
            Reload latest
          </Button>
        </div>
      )}

      <Tabs defaultValue="edit">
        <TabsList>
          <TabsTrigger value="edit">Edit</TabsTrigger>
          <TabsTrigger value="preview">Preview</TabsTrigger>
        </TabsList>

        <TabsContent value="edit" className="mt-4">
          <div className="grid gap-4 lg:grid-cols-3">
            <div className="space-y-4 lg:col-span-2">
              <Card>
                <CardHeader>
                  <CardTitle>Search appearance</CardTitle>
                </CardHeader>
                <CardContent className="space-y-5">
                  <FormField id="seoTitle" label="SEO title" required error={errors.seoTitle}>
                    <Input
                      id="seoTitle"
                      value={state.seoTitle}
                      onChange={(e) => update({ seoTitle: e.target.value })}
                      maxLength={120}
                      {...fieldA11y("seoTitle", errors.seoTitle)}
                    />
                    <LengthHint length={state.seoTitle.trim().length} ideal={[50, 60]} />
                  </FormField>
                  <FormField id="metaDescription" label="Meta description" required error={errors.metaDescription}>
                    <Textarea
                      id="metaDescription"
                      value={state.metaDescription}
                      onChange={(e) => update({ metaDescription: e.target.value })}
                      rows={3}
                      maxLength={320}
                      {...fieldA11y("metaDescription", errors.metaDescription)}
                    />
                    <LengthHint length={state.metaDescription.trim().length} ideal={[140, 160]} />
                  </FormField>
                  <FormField id="slug" label="URL slug" required error={errors.slug} hint="Lowercase words separated by hyphens.">
                    <div className="flex gap-2">
                      <div className="flex flex-1 items-center rounded-lg border border-input focus-within:ring-3 focus-within:ring-ring/50">
                        <span className="pl-2.5 text-sm text-muted-foreground">/</span>
                        <input
                          id="slug"
                          value={state.slug}
                          onChange={(e) => update({ slug: e.target.value })}
                          spellCheck={false}
                          maxLength={100}
                          className="h-9 w-full bg-transparent px-1 font-mono text-sm outline-none"
                          {...fieldA11y("slug", errors.slug, "hint")}
                        />
                      </div>
                      <Button type="button" variant="outline" onClick={() => update({ slug: slugify(state.h1, 80) })} title="Make a slug from the H1">
                        <WandSparklesIcon data-icon="inline-start" aria-hidden />
                        From H1
                      </Button>
                    </div>
                  </FormField>
                  <SearchPreview doc={doc} baseUrl={baseUrl} />
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Content</CardTitle>
                  <CardDescription>Section text supports Markdown: **bold**, lists with -, and [links](https://…).</CardDescription>
                </CardHeader>
                <CardContent className="space-y-5">
                  <FormField id="h1" label="H1" required error={errors.h1}>
                    <Input id="h1" value={state.h1} onChange={(e) => update({ h1: e.target.value })} maxLength={200} {...fieldA11y("h1", errors.h1)} />
                  </FormField>

                  {errors.sections && <p className="text-sm text-destructive">{errors.sections}</p>}
                  <ol className="space-y-4">
                    {state.sections.map((section, i) => {
                      const headingError = errors[`sections.${i}.heading`];
                      const bodyError = errors[`sections.${i}.body`];
                      return (
                        <li key={section.key} className="space-y-3 rounded-lg border p-3">
                          <div className="flex flex-wrap items-end gap-2">
                            <div className="min-w-48 flex-1">
                              <FormField id={`section-${i}-heading`} label={`Section ${i + 1} heading`} required error={headingError}>
                                <Input
                                  id={`section-${i}-heading`}
                                  value={section.heading}
                                  onChange={(e) => updateSection(i, { heading: e.target.value })}
                                  maxLength={200}
                                  {...fieldA11y(`section-${i}-heading`, headingError)}
                                />
                              </FormField>
                            </div>
                            <div className="w-24">
                              <label htmlFor={`section-${i}-level`} className="sr-only">
                                Heading level for section {i + 1}
                              </label>
                              <NativeSelect
                                id={`section-${i}-level`}
                                value={section.level}
                                onChange={(e) => updateSection(i, { level: e.target.value as "h2" | "h3" })}
                                options={[
                                  { value: "h2", label: "H2" },
                                  { value: "h3", label: "H3" },
                                ]}
                              />
                            </div>
                            <div className="flex gap-1">
                              <Button type="button" size="icon" variant="ghost" disabled={i === 0} onClick={() => update({ sections: move(state.sections, i, -1) })} aria-label={`Move section ${i + 1} up`}>
                                <ArrowUpIcon aria-hidden />
                              </Button>
                              <Button type="button" size="icon" variant="ghost" disabled={i === state.sections.length - 1} onClick={() => update({ sections: move(state.sections, i, 1) })} aria-label={`Move section ${i + 1} down`}>
                                <ArrowDownIcon aria-hidden />
                              </Button>
                              <Button
                                type="button"
                                size="icon"
                                variant="ghost"
                                disabled={state.sections.length === 1}
                                onClick={() => update({ sections: state.sections.filter((_, j) => j !== i) })}
                                aria-label={`Remove section ${i + 1}`}
                              >
                                <Trash2Icon aria-hidden />
                              </Button>
                            </div>
                          </div>
                          <div className="space-y-1">
                            <label htmlFor={`section-${i}-body`} className="sr-only">
                              Section {i + 1} content
                            </label>
                            <Textarea
                              id={`section-${i}-body`}
                              value={section.body}
                              onChange={(e) => updateSection(i, { body: e.target.value })}
                              rows={Math.min(16, Math.max(5, section.body.split("\n").length + 1))}
                              className="font-mono text-[13px] leading-relaxed"
                              {...fieldA11y(`section-${i}-body`, bodyError)}
                            />
                            <div className="flex justify-between text-xs text-muted-foreground">
                              {bodyError ? <span id={`section-${i}-body-error`} className="text-destructive">{bodyError}</span> : <span />}
                              <span className="tabular-nums">{countWords(section.body)} words</span>
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => update({ sections: [...state.sections, { heading: "", level: "h2", body: "", key: newKey() }] })}
                  >
                    <PlusIcon data-icon="inline-start" aria-hidden />
                    Add section
                  </Button>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>FAQs</CardTitle>
                  <CardDescription>FAQ structured data is updated automatically from these when you save.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  {state.faqs.length === 0 && <p className="text-sm text-muted-foreground">No FAQs on this page.</p>}
                  <ol className="space-y-4">
                    {state.faqs.map((faq, i) => {
                      const qError = errors[`faqs.${i}.question`];
                      const aError = errors[`faqs.${i}.answer`];
                      return (
                        <li key={faq.key} className="space-y-3 rounded-lg border p-3">
                          <div className="flex items-end gap-2">
                            <div className="flex-1">
                              <FormField id={`faq-${i}-q`} label={`Question ${i + 1}`} required error={qError}>
                                <Input id={`faq-${i}-q`} value={faq.question} onChange={(e) => updateFaq(i, { question: e.target.value })} maxLength={300} {...fieldA11y(`faq-${i}-q`, qError)} />
                              </FormField>
                            </div>
                            <Button type="button" size="icon" variant="ghost" disabled={i === 0} onClick={() => update({ faqs: move(state.faqs, i, -1) })} aria-label={`Move question ${i + 1} up`}>
                              <ArrowUpIcon aria-hidden />
                            </Button>
                            <Button type="button" size="icon" variant="ghost" disabled={i === state.faqs.length - 1} onClick={() => update({ faqs: move(state.faqs, i, 1) })} aria-label={`Move question ${i + 1} down`}>
                              <ArrowDownIcon aria-hidden />
                            </Button>
                            <Button type="button" size="icon" variant="ghost" onClick={() => update({ faqs: state.faqs.filter((_, j) => j !== i) })} aria-label={`Remove question ${i + 1}`}>
                              <Trash2Icon aria-hidden />
                            </Button>
                          </div>
                          <FormField id={`faq-${i}-a`} label="Answer" required error={aError}>
                            <Textarea id={`faq-${i}-a`} value={faq.answer} onChange={(e) => updateFaq(i, { answer: e.target.value })} rows={3} maxLength={3000} {...fieldA11y(`faq-${i}-a`, aError)} />
                          </FormField>
                        </li>
                      );
                    })}
                  </ol>
                  <Button type="button" variant="outline" onClick={() => update({ faqs: [...state.faqs, { question: "", answer: "", key: newKey() }] })}>
                    <PlusIcon data-icon="inline-start" aria-hidden />
                    Add question
                  </Button>
                </CardContent>
              </Card>
            </div>

            <aside className="space-y-4 lg:sticky lg:top-32 lg:self-start" aria-label="Checklist">
              <Card>
                <CardHeader>
                  <CardTitle>Checklist</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3 text-sm">
                  <p className="flex justify-between">
                    <span>Words</span>
                    <span className="tabular-nums text-muted-foreground">{wordCount.toLocaleString("en")}</span>
                  </p>
                  <p className="flex justify-between">
                    <span>Sections</span>
                    <span className="tabular-nums text-muted-foreground">{state.sections.length}</span>
                  </p>
                  {placeholders.length === 0 ? (
                    <p className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400">
                      <CheckCircle2Icon className="size-4" aria-hidden /> No placeholders left
                    </p>
                  ) : (
                    <div className="space-y-1">
                      <p className="flex items-center gap-2 font-medium text-amber-700 dark:text-amber-300">
                        <AlertTriangleIcon className="size-4" aria-hidden />
                        {placeholders.length} placeholder{placeholders.length === 1 ? "" : "s"} to fill in
                      </p>
                      <ul className="list-disc space-y-0.5 pl-5 text-xs text-muted-foreground">
                        {[...new Set(placeholders)].map((p) => (
                          <li key={p}>{p.replace(/^\[ADD:\s*/, "").replace(/\]$/, "")}</li>
                        ))}
                      </ul>
                      <p className="text-xs text-muted-foreground">Replace each [ADD: …] with real information. Pages can&apos;t be submitted until they&apos;re gone.</p>
                    </div>
                  )}
                </CardContent>
              </Card>
            </aside>
          </div>
        </TabsContent>

        <TabsContent value="preview" className="mt-4 space-y-4">
          <p className="text-sm text-muted-foreground">Preview of your current edits{dirty ? " (not saved yet)" : ""}.</p>
          <SearchPreview doc={doc} baseUrl={baseUrl} />
          <Card>
            <CardContent className="py-6">
              <ArticlePreview doc={doc} />
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </form>
  );
}
