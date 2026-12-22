// Convex trusts session tokens signed by this app's Clerk instance.
import type { AuthConfig } from "convex/server";

const issuer = process.env.CLERK_JWT_ISSUER_DOMAIN!;

export default {
  providers: [{ type: "customJwt", issuer, jwks: `${issuer}/.well-known/jwks.json`, algorithm: "RS256" }],
} satisfies AuthConfig;
