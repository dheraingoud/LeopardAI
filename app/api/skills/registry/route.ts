// GET /api/skills/registry?q= — the skills.sh curated list, or a search for two or more letters.
import { listRegistry, RegistryError } from "@/lib/skills/registry";

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams.get("q") ?? "";
  try {
    return Response.json(await listRegistry(q, req.headers.get("x-vercel-oidc-token") ?? process.env.VERCEL_OIDC_TOKEN));
  } catch (err) {
    const status = err instanceof RegistryError ? err.status : 502;
    return Response.json({ error: err instanceof Error ? err.message : "skills.sh could not be reached." }, { status });
  }
}
