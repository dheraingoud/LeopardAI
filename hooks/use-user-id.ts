"use client";
// The signed-in user's id, once the database has accepted their login too.

import { useUser } from "@clerk/nextjs";
import { useConvexAuth } from "convex/react";
import { BYPASS_CLERK, DEV_USER_ID } from "@/lib/dev-user";

export function useUserId(): string | undefined {
  const { user } = useUser();
  const { isAuthenticated } = useConvexAuth();
  if (user && isAuthenticated) return user.id;
  return BYPASS_CLERK && !user ? DEV_USER_ID : undefined;
}
