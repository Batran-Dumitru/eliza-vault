// Opt-in live check: ONECLAW_SMOKE=1 npm run smoke. About 8 1Claw calls, no LLM call. Never prints secret values.
import { test } from "node:test";
import assert from "node:assert/strict";
import { OneClawService, OneClawPolicyDeniedError } from "@1claw/plugin-elizaos";

test("live: plugin reads in-scope secrets and is refused out of scope", { skip: process.env.ONECLAW_SMOKE !== "1" }, async () => {
  const settings: Record<string, string | undefined> = { ONECLAW_AGENT_API_KEY: process.env.ONECLAW_AGENT_API_KEY, ONECLAW_VAULT_ID: process.env.ONECLAW_VAULT_ID };
  const svc = await OneClawService.start({ getSetting: (k: string) => settings[k] } as never) as OneClawService;
  const demo = await svc.getSecret("eliza/weather-api-key");
  const gem = await svc.getSecret(process.env.GEMINI_KEY_PATH || "digest/gemini-api-key");
  assert.ok(demo.value.length > 8 && gem.value.length > 20);
  await assert.rejects(svc.getSecret("digest/webhook-url"), OneClawPolicyDeniedError);
  console.log(`OK: eliza/weather-api-key (${demo.value.length} chars) and the Gemini key (${gem.value.length} chars) read; digest/webhook-url refused (403). Values hidden.`);
});
