import { Skeleton } from "@/components/ui/skeleton";

/** Placeholder while a Clerk component loads. */
export function AuthFallback({ className = "h-[420px] w-full max-w-sm" }: { className?: string }) {
  return <Skeleton className={`rounded-xl ${className}`} />;
}
