// One-time, human side. Needs ONECLAW_API_KEY (1ck_, a human key) and ONECLAW_VAULT_ID in the environment.
// Creates ONE agent "eliza-vault" pinned to that vault, two demo secrets under eliza/, and two read policies.
// Writes the agent's key to .env (untracked). Never prints a key.
import { createClient, type OneclawResponse } from "@1claw/sdk";
import { randomBytes } from "node:crypto";
import { appendFileSync, existsSync } from "node:fs";

const API = process.env.ONECLAW_BASE_URL || "https://api.1claw.co";
const vaultId = process.env.ONECLAW_VAULT_ID;
const GEMINI = process.env.GEMINI_KEY_PATH || "digest/gemini-api-key";
if (!process.env.ONECLAW_API_KEY?.startsWith("1ck_") || !vaultId) throw new Error("Set ONECLAW_API_KEY (human 1ck_ key) and ONECLAW_VAULT_ID.");
const h = createClient({ baseUrl: API, apiKey: process.env.ONECLAW_API_KEY });

function must<T>(label: string, res: OneclawResponse<T>): T {
  if (res.error) throw new Error(`${label} failed (${res.meta?.status})${res.meta?.status === 402 ? ": quota or payment, stop" : ""}: ${res.error.detail ?? res.error.message}`);
  return res.data as T;
}

// Demo values are random hex, not real credentials.
const have = must("list eliza/", await h.secrets.list(vaultId, "eliza/")).secrets.map((s) => s.path);
for (const path of ["eliza/weather-api-key", "eliza/crm-token"]) {
  if (!have.includes(path)) must(`store ${path}`, await h.secrets.set(vaultId, path, randomBytes(24).toString("hex"), { type: "api_key" }));
}

const agents = must("list agents", await h.agents.list()).agents;
if (agents.some((a) => a.name === "eliza-vault")) {
  console.log("agent eliza-vault already exists: rotate its key with POST /v1/agents/:id/rotate-key if .env is lost");
} else {
  const made = must("create agent", await h.agents.create({ name: "eliza-vault", description: "elizaOS character", vault_ids: [vaultId], token_ttl_seconds: 600, skip_default_policy: true } as never));
  // The API may still bind the default vault and add a policy there (observed 2026-11-30): undo that.
  for (const v of must("list vaults", await h.vault.list()).vaults.filter((x) => x.id !== vaultId)) {
    for (const p of must("list grants", await h.access.listGrants(v.id)).policies.filter((p) => p.principal_id === made.agent.id)) await h.access.revoke(v.id, p.id);
  }
  must("pin vault", await h.agents.update(made.agent.id, { vault_ids: [vaultId] } as never));
  must("grant gemini key", await h.access.grantAgent(vaultId, made.agent.id, ["read"], { secretPathPattern: GEMINI }));
  must("grant eliza/**", await h.access.grantAgent(vaultId, made.agent.id, ["read"], { secretPathPattern: "eliza/**" }));
  if (!existsSync(".env")) appendFileSync(".env", `ONECLAW_AGENT_API_KEY=${made.api_key}\nONECLAW_VAULT_ID=${vaultId}\nGEMINI_KEY_PATH=${GEMINI}\n`, { mode: 0o600 });
  console.log(`agent eliza-vault created (${made.agent.id}); read on ${GEMINI} and eliza/**; key saved to .env`);
}
