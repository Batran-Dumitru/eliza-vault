// Mocked: no network. Fixture values are made-up words, not key-shaped.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { getSecretAction, OneClawPolicyDeniedError } from "@1claw/plugin-elizaos";
import { makeScrubber } from "../src/scrub.ts";

const runtimeWith = (getSecret: (p: string) => Promise<unknown>) => ({ getService: () => ({ getSecret }) }) as never;
const ask = (text: string) => ({ content: { text } }) as never;

test("GET_SECRET fetches by path, keeps the value out of the reply text", async () => {
  const asked: string[] = [];
  const r = await getSecretAction.handler(runtimeWith(async (p) => (asked.push(p), { value: "hunter-two-plain-words", type: "api_key", version: 1 })), ask("Fetch the secret at eliza/weather-api-key"));
  assert.deepEqual(asked, ["eliza/weather-api-key"]);
  assert.equal(r?.success, true);
  assert.ok(!r?.text?.includes("hunter-two-plain-words"));
});

test("GET_SECRET reports a policy refusal instead of throwing", async () => {
  const r = await getSecretAction.handler(runtimeWith(async () => { throw new OneClawPolicyDeniedError("403 no policy"); }), ask("fetch the secret at digest/webhook-url"));
  assert.equal(r?.success, false);
  assert.match(r?.text ?? "", /403 no policy/);
});

test("scrubber masks remembered values only", () => {
  const s = makeScrubber();
  s.remember("hunter-two-plain-words");
  s.remember("short"); // too short to be a secret: ignored
  assert.equal(s.scrub("key is hunter-two-plain-words, short"), "key is [REDACTED], short");
});

test("character.json forbids revealing values and holds no key", () => {
  const c = JSON.parse(readFileSync(new URL("../character.json", import.meta.url), "utf8"));
  assert.match(c.system, /Never write a secret value/);
  assert.ok(!JSON.stringify(c).match(/ocv_|1ck_|AIza/));
});
