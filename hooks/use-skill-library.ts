"use client";

import { useCallback, useEffect } from "react";
import { setLibrary } from "@/lib/skill-store";

/**
 * Loads the built-in skill library from /api/skills into the shared store so
 * the modal and the / menu can render it.
 */
export function useSkillLibrary(): void {
  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/skills");
      if (res.ok) setLibrary(await res.json());
    } catch {
      // offline / not-yet-connected — modal + transport keep the user's own skills
    }
  }, []);

  useEffect(() => {
    void load();
    const onFocus = () => void load();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [load]);
}