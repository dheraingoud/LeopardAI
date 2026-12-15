// GET /api/skills: the built-in skills the user can pick, read from lib/skills/builtin.

import { listLibrarySkills } from "@/lib/skills";

export async function GET() {
  return Response.json(listLibrarySkills(), { headers: { "Cache-Control": "public, max-age=300" } });
}
