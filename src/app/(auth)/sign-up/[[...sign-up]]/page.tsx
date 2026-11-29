import { Suspense } from "react";
import type { Metadata } from "next";
import { SignUp } from "@clerk/nextjs";
import { AuthFallback } from "@/components/shared/auth-fallback";

export const metadata: Metadata = { title: "Create your account" };

export default function SignUpPage() {
  return (
    <Suspense fallback={<AuthFallback />}>
      <SignUp />
    </Suspense>
  );
}
