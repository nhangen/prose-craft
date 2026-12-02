// Drives worker/src/handler.js with a fake model and fake Turnstile, so the
// tests need no network, no API key, and no npm install.
import { readFileSync } from "node:fs";
import { handle, skillBody } from "../worker/src/handler.js";

const spec = JSON.parse(process.argv[2]);
const skill = skillBody(readFileSync(new URL("../skills/prose-craft/SKILL.md", import.meta.url), "utf8"));

const calls = { model: [], siteverify: 0 };
const replies = [...(spec.replies || [])];

const env = {
  ALLOWED_ORIGINS: "https://prosecraft.dev",
  ANTHROPIC_API_KEY: spec.noKey ? undefined : "test-key",
  TURNSTILE_SECRET: spec.noSecret ? undefined : "test-secret",
  CRAFT_LIMIT: { limit: async () => ({ success: !spec.limited }) },
};

const deps = {
  skill,
  fetch: async (url, init) => {
    calls.siteverify++;
    const token = init.body.get("response");
    return new Response(JSON.stringify({ success: token === "good-token" }), { status: 200 });
  },
  complete: async (prompt) => {
    calls.model.push(prompt);
    const next = replies.shift();
    if (next && next.throw) throw { code: next.throw };
    return { text: next ? next.text : "", stop: "end_turn" };
  },
};

const headers = { "Content-Type": "application/json" };
if (spec.origin !== null) headers.Origin = spec.origin || "https://prosecraft.dev";
const init = { method: spec.method || "POST", headers };
if (init.method === "POST") init.body = typeof spec.raw === "string" ? spec.raw : JSON.stringify(spec.body || {});

const res = await handle(new Request("https://worker.test" + (spec.path || "/craft"), init), env, deps);
const text = await res.text();
console.log(JSON.stringify({
  status: res.status,
  acao: res.headers.get("Access-Control-Allow-Origin"),
  body: text ? JSON.parse(text) : null,
  modelCalls: calls.model.length,
  firstPrompt: calls.model[0] || null,
  siteverify: calls.siteverify,
}));
