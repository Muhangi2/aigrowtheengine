import { clerkMiddleware } from "@clerk/nextjs/server";

/**
 * First line of defence only: sends signed-out visitors on app pages to the
 * sign-in page with a proper redirect. Real authorization happens on the
 * server, next to each resource (see src/server/auth/guards.ts). API routes
 * aren't redirected here; their handlers return 401/403 JSON themselves.
 */
const PROTECTED_PAGE_PREFIXES = ["/dashboard", "/onboarding"];

function isProtectedPage(pathname: string) {
  return PROTECTED_PAGE_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

export default clerkMiddleware(async (auth, request) => {
  if (isProtectedPage(request.nextUrl.pathname)) {
    await auth.protect();
  }
});

export const config = {
  matcher: [
    // Skip Next.js internals, static files, the health check and the Inngest
    // endpoint. Those two must work even if the auth provider is down; Inngest
    // requests are verified by their own signing key.
    "/((?!_next|api/health(?:/|$)|api/inngest(?:/|$)|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    // Always run for other API routes
    "/((?!api/(?:health|inngest)(?:/|$))(?:api|trpc).*)",
    "/__clerk/(.*)",
  ],
};
