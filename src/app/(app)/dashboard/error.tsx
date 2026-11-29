"use client";

import { useEffect } from "react";
import { ErrorState, getErrorDigest } from "@/components/shared/error-state";

export default function DashboardError({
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
    <ErrorState
      title="This page couldn't load"
      digest={getErrorDigest(error)}
      onRetry={retry}
    />
  );
}
