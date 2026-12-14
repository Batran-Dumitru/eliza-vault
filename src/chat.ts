import "./env.ts";
import { createInterface } from "node:readline/promises";
import { readFileSync } from "node:fs";
import { createClient } from "@1claw/sdk";
import { AgentRuntime, ChannelType, createUniqueUuid, type Character, type Memory } from "@elizaos/core";
import sqlPlugin from "@elizaos/plugin-sql";
import bootstrapPlugin from "@elizaos/plugin-bootstrap";
import googleGenai from "@elizaos/plugin-google-genai";
import oneClawPlugin, { type OneClawService } from "@1claw/plugin-elizaos";
import { makeScrubber } from "./scrub.ts";

const { remember, scrub } = makeScrubber();
const agentKey = process.env.ONECLAW_AGENT_API_KEY;
const vaultId = process.env.ONECLAW_VAULT_ID;
if (!agentKey || !vaultId) throw new Error("Set ONECLAW_AGENT_API_KEY and ONECLAW_VAULT_ID (npm run setup writes .env).");

// The model needs its own key: pull it from the vault just before boot. It lives only in this process.
const client = createClient({ baseUrl: process.env.ONECLAW_BASE_URL || "https://api.1claw.co", apiKey: agentKey });
const gem = await client.secrets.get(vaultId, process.env.GEMINI_KEY_PATH || "digest/gemini-api-key");
if (gem.error || !gem.data?.value) throw new Error(`could not read the Gemini key from 1Claw (${gem.meta?.status}): ${gem.error?.detail ?? gem.error?.message}`);
remember(gem.data.value);

const base = JSON.parse(readFileSync(new URL("../character.json", import.meta.url), "utf8")) as Character;
const character: Character = {
  ...base,
  settings: { ...base.settings, secrets: { GOOGLE_GENERATIVE_AI_API_KEY: gem.data.value, ONECLAW_AGENT_API_KEY: agentKey, ONECLAW_VAULT_ID: vaultId } },
};
const runtime = new AgentRuntime({ character, plugins: [bootstrapPlugin, googleGenai, oneClawPlugin] });
// The elizaOS server creates the core tables before any agent starts; headless, we do it ourselves.
await runtime.registerPlugin(sqlPlugin);
await runtime.runPluginMigrations();
await runtime.initialize();

// Record every value the vault hands out so it can be masked on screen.
const svc = (await runtime.getServiceLoadPromise("oneclaw")) as OneClawService;
const get = svc.getSecret.bind(svc);
svc.getSecret = async (path, vid) => { const s = await get(path, vid); remember(s.value); return s; };

const userId = createUniqueUuid(runtime, "terminal-user");
const roomId = createUniqueUuid(runtime, "terminal-room");
const worldId = createUniqueUuid(runtime, "terminal-world");
await runtime.ensureConnection({ entityId: userId, roomId, worldId, userName: "you", name: "you", source: "terminal", type: ChannelType.DM, channelId: "terminal", messageServerId: worldId });

const rl = createInterface({ input: process.stdin, output: process.stdout });
console.log(`${character.name} is ready. Secrets come from 1Claw. Ctrl-D to quit.`);
rl.setPrompt("you> ");
rl.prompt();
for await (const line of rl) {
  if (line.trim() && !line.startsWith("#")) { // "#" lines are narration (the demo tape types them)
    const message: Memory = { id: createUniqueUuid(runtime, `${Date.now()}`), entityId: userId, roomId, worldId, agentId: runtime.agentId, content: { text: line, source: "terminal", channelType: ChannelType.DM } };
    try {
      await runtime.messageService!.handleMessage(runtime, message, async (content) => {
        if (content.text) console.log(`${character.name}> ${scrub(content.text)}`);
        return [];
      });
      // The plugin's actions return their result instead of calling back: show it, scrubbed, never the data payload.
      for (const r of runtime.getActionResults(message.id!)) if (!r.data?.actionName) console.log(`vault> ${scrub(r.text ?? "")}`);
    } catch (e) {
      console.log(`error> ${scrub(String((e as Error).message ?? e)).slice(0, 200)}`); // e.g. a 503 from the model
    }
  }
  rl.prompt();
}
await runtime.stop();
process.exit(0);
