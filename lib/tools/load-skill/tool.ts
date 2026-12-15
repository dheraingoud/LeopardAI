// loadSkill: hands the model one skill's full instructions when it decides the skill fits the task.
import { tool } from "ai";
import { z } from "zod";
import { getSkill, listSkills } from "@/lib/skills";

export const loadSkill = () =>
  tool({
    description:
      "Load a skill's full instructions by its name from the SKILLS list in your instructions. Call it before work the skill fits, then follow what it returns.",
    inputSchema: z.object({ name: z.string().min(1).describe("The skill's name, exactly as listed.") }),
    execute: async ({ name }) => {
      const skill = getSkill(name.trim().toLowerCase().replace(/^\//, ""));
      if (!skill) return { error: `No skill named "${name}". Skills: ${listSkills().map((s) => s.name).join(", ")}.` };
      return { name: skill.name, instructions: skill.body };
    },
  });
