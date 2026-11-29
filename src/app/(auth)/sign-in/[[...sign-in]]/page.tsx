import { Suspense } from "react";
import type { Metadata } from "next";
import { SignIn } from "@clerk/nextjs";
import { AuthFallback } from "@/components/shared/auth-fallback";

export const metadata: Metadata = { title: "Sign in" };

export default function SignInPage() {
  return (
    <Suspense fallback={<AuthFallback />}>
      <SignIn />
    </Suspense>
  );
}
