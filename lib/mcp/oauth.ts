// Sign-in for remote MCP servers: an OAuth client for the AI SDK's own auth flow that keeps its state as one JSON
// string on the server's row (client registration, tokens, PKCE verifier, the redirect address) and saves every change.
import { randomBytes } from "node:crypto";
import type {
  OAuthAuthorizationServerInformation,
  OAuthClientInformation,
  OAuthClientMetadata,
  OAuthClientProvider,
  OAuthTokens,
} from "@ai-sdk/mcp";
import { checkConnect } from "./safety";

type Saved = {
  redirectUrl?: string;
  client?: OAuthClientInformation;
  server?: OAuthAuthorizationServerInformation;
  tokens?: OAuthTokens;
  verifier?: string;
};

export type OAuthSave = (data: string, state?: string) => Promise<void>;

export class StoredOAuth implements OAuthClientProvider {
  authorizationUrl?: URL;
  private saved: Saved;
  private pending?: string;
  private readonly expectedState?: string;
  private readonly save: OAuthSave;

  constructor(opts: { data?: string; redirectUrl?: string; expectedState?: string; save: OAuthSave }) {
    let saved: Saved = {};
    try {
      saved = opts.data ? (JSON.parse(opts.data) as Saved) : {};
    } catch {}
    this.saved = opts.redirectUrl && opts.redirectUrl !== saved.redirectUrl ? { redirectUrl: opts.redirectUrl } : saved;
    this.expectedState = opts.expectedState;
    this.save = opts.save;
  }

  private persist(patch: Partial<Saved>) {
    this.saved = { ...this.saved, ...patch };
    return this.save(JSON.stringify(this.saved), this.pending);
  }

  get redirectUrl() {
    return this.saved.redirectUrl ?? "";
  }

  get clientMetadata(): OAuthClientMetadata {
    return {
      client_name: "Leopard",
      redirect_uris: [this.redirectUrl],
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
    };
  }

  tokens() {
    return this.saved.tokens;
  }

  async saveTokens(tokens: OAuthTokens) {
    this.pending = undefined;
    await this.persist({ tokens, verifier: undefined });
  }

  clientInformation() {
    return this.saved.client;
  }

  async saveClientInformation(client: OAuthClientInformation) {
    await this.persist({ client });
  }

  isClientInformationDynamicallyRegistered() {
    return !!this.saved.client;
  }

  authorizationServerInformation() {
    return this.saved.server;
  }

  async saveAuthorizationServerInformation(server: OAuthAuthorizationServerInformation) {
    await this.persist({ server });
  }

  async saveCodeVerifier(verifier: string) {
    await this.persist({ verifier });
  }

  codeVerifier() {
    if (!this.saved.verifier) throw new Error("The sign-in has expired. Start it again.");
    return this.saved.verifier;
  }

  state() {
    return randomBytes(24).toString("base64url");
  }

  async saveState(state: string) {
    this.pending = state;
    await this.persist({});
  }

  storedState() {
    return this.expectedState;
  }

  redirectToAuthorization(url: URL) {
    this.authorizationUrl = url;
  }

  async invalidateCredentials(scope: "all" | "client" | "tokens" | "verifier") {
    if (scope === "all") return this.persist({ client: undefined, server: undefined, tokens: undefined, verifier: undefined });
    if (scope === "client") return this.persist({ client: undefined, server: undefined });
    if (scope === "tokens") return this.persist({ tokens: undefined });
    return this.persist({ verifier: undefined });
  }

  async validateAuthorizationServerURL(serverUrl: string | URL, authServerUrl: string | URL) {
    if (new URL(serverUrl).origin === new URL(authServerUrl).origin) return;
    const refused = await checkConnect({ name: "sign-in", type: "http", url: String(authServerUrl) });
    if (refused) throw new Error(`The sign-in server was refused: ${refused}`);
  }
}
