// GET /api/skills/registry/<source>/<skill> — that skill's SKILL.md as it would be saved, its audit, and whether it can be added.
import { registrySkill, RegistryError } from "@/lib/skills/registry";

export async function GET(req: Request, context: { params: Promise<{ id: string[] }> }) {
  const { id } = await context.params;
  try {
    return Response.json(await registrySkill(id.join("/"), req.headers.get("x-vercel-oidc-token") ?? process.env.VERCEL_OIDC_TOKEN));
  } catch (err) {
    const status = err instanceof RegistryError ? err.status : 502;
    return Response.json({ error: err instanceof Error ? err.message : "skills.sh could not be reached." }, { status });
  }
}
