// Rebuilds spawn_agents arguments from the name and task pairs in a half-JSON or tag-style call.

const NAME_RE = /"?(?:name)"?\s*:\s*"([^"]+)"/;
const TASK_RE = /"?(?:task)"?\s*:\s*"([^"]+)"/;
const KIND_RE = /"?(?:kind)"?\s*:\s*"([^"]+)"/;
const KINDS = new Set(["research", "write", "verify", "general"]);

export const repair = (_input: unknown, raw: string): Record<string, unknown> | null => {
  const tasks: { name: string; kind: string; task: string }[] = [];
  for (const chunk of raw.split(/\}\s*[,\]]/).filter((c) => c.includes("task"))) {
    const name = NAME_RE.exec(chunk)?.[1];
    const task = TASK_RE.exec(chunk)?.[1];
    if (!name || !task) continue;
    const kind = KIND_RE.exec(chunk)?.[1] ?? "general";
    tasks.push({ name: name.slice(0, 60), kind: KINDS.has(kind) ? kind : "general", task: task.slice(0, 2000) });
  }
  return tasks.length ? { tasks } : null;
};
