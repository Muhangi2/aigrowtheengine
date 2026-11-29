import ReactMarkdown from "react-markdown";
import { cn } from "@/lib/utils";

/**
 * Renders generated Markdown. Raw HTML in the source is not rendered
 * (react-markdown's default), so generated content can't inject markup.
 * [ADD: …] placeholders are highlighted for the editor.
 */
export function Markdown({ children, className }: { children: string; className?: string }) {
  const highlighted = children.replace(/\[ADD:([^\]]*)\]/g, "**⚠ ADD:$1**");
  return (
    <div
      className={cn(
        "space-y-3 text-sm leading-relaxed [&_a]:underline [&_li]:ml-5 [&_ol]:list-decimal [&_ol]:space-y-1 [&_strong]:font-semibold [&_ul]:list-disc [&_ul]:space-y-1",
        className,
      )}
    >
      <ReactMarkdown>{highlighted}</ReactMarkdown>
    </div>
  );
}
