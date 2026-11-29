"use client";

import { useEffect } from "react";
import { ErrorState, getErrorDigest } from "@/components/shared/error-state";

export default function RootError({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="flex flex-1 items-center justify-center">
      <ErrorState digest={getErrorDigest(error)} onRetry={retry} />
    </main>
  );
}
