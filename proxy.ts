// Requires sign-in everywhere except the landing page, shared chats and the sign-in pages.
import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import { BYPASS_CLERK } from "@/lib/dev-user";
import { isScheduledHealthCheck } from "@/lib/api/guard";

const isSignInRoute = createRouteMatcher(["/sign-in(.*)", "/sign-up(.*)"]);
const isPublicRoute = createRouteMatcher(["/", "/share(.*)", "/sign-in(.*)", "/sign-up(.*)", "/sso-callback(.*)"]);

export default clerkMiddleware(async (auth, request) => {
  if (BYPASS_CLERK && isSignInRoute(request)) return NextResponse.redirect(new URL("/chat", request.url));
  if (BYPASS_CLERK || isPublicRoute(request) || isScheduledHealthCheck(request)) return;
  if (!new URL(request.url).pathname.startsWith("/api/")) return void (await auth.protect());
  if (!(await auth()).userId) return Response.json({ error: "unauthorized" }, { status: 401 });
});

export const config = {
  matcher: [
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
  ],
};
