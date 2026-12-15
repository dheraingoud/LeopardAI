"use client";

import { useEffect, useRef } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { useUserId } from "@/hooks/use-user-prefs";
import { setSkillsWriter, setUserSkills } from "@/lib/skill-store";

/**
 * Keeps the shared skill store in step with the user's own skills in Convex,
 * and moves any skills still stored in their prefs into the userSkills table once.
 */
export function useUserSkills(): void {
  const userId = useUserId();
  const rows = useQuery(api.userSkills.listMine, userId ? { userId } : "skip");
  const save = useMutation(api.userSkills.save);
  const setEnabled = useMutation(api.userSkills.setEnabled);
  const remove = useMutation(api.userSkills.remove);
  const importLegacy = useMutation(api.userSkills.importLegacy);
  const imported = useRef(false);

  useEffect(() => {
    if (rows) setUserSkills(rows);
  }, [rows]);

  useEffect(() => {
    if (!userId) return setSkillsWriter(null);
    setSkillsWriter({
      save: (skill) => save({ userId, ...skill }),
      setEnabled: (name, enabled) => setEnabled({ userId, name, enabled }),
      remove: (name) => remove({ userId, name }),
    });
    return () => setSkillsWriter(null);
  }, [userId, save, setEnabled, remove]);

  useEffect(() => {
    if (!userId || imported.current) return;
    imported.current = true;
    void importLegacy({ userId }).catch(() => {
      imported.current = false;
    });
  }, [userId, importLegacy]);
}
