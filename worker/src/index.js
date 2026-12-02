import Anthropic from "@anthropic-ai/sdk";
import skillMarkdown from "../../skills/prose-craft/SKILL.md";
import { handle, skillBody, MODEL } from "./handler.js";

const SKILL = skillBody(skillMarkdown);

function completer(apiKey) {
  const client = new Anthropic({ apiKey, maxRetries: 1, timeout: 120000 });
  return async (prompt) => {
    let msg;
    try {
      msg = await client.messages.create({
        model: MODEL,
        max_tokens: 16000,
        messages: [{ role: "user", content: prompt }],
      });
    } catch (e) {
      if (e instanceof Anthropic.RateLimitError) throw { code: "rate_limited" };
      throw { code: "upstream_error" };
    }
    if (msg.stop_reason === "refusal") throw { code: "refused" };
    const text = msg.content.filter((b) => b.type === "text").map((b) => b.text).join("");
    return { text, stop: msg.stop_reason };
  };
}

export default {
  fetch(request, env) {
    return handle(request, env, {
      fetch: (...args) => fetch(...args),
      skill: SKILL,
      complete: (prompt) => completer(env.ANTHROPIC_API_KEY)(prompt),
    });
  },
};
