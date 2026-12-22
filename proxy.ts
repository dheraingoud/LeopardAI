// Requires sign-in everywhere except the landing page, shared chats and the sign-in pages.
import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";
import { BYPASS_CLERK } from "@/lib/dev-user";
import { isScheduledHealthCheck } from "@/lib/api/guard";

const isPublicRoute = createRouteMatcher(["/", "/share(.*)", "/sign-in(.*)", "/sign-up(.*)", "/sso-callback(.*)"]);

export default clerkMiddleware(async (auth, request) => {
  if (BYPASS_CLERK || isPublicRoute(request) || isScheduledHealthCheck(request)) return;
  await auth.protect();
});

export const config = {
  matcher: [
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
  ],
};
