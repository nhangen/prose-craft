import Anthropic from "@anthropic-ai/sdk";
import skillMarkdown from "../../skills/prose-craft/SKILL.md";
import { handle, skillBody, MODEL } from "./handler.js";

const SKILL = skillBody(skillMarkdown);

function completer(apiKey) {
  const client = new Anthropic({ apiKey, maxRetries: 0, timeout: 120000 });
  return async (prompt) => {
    let msg;
    try {
      msg = await client.messages.create({
        model: MODEL,
        max_tokens: 16000,
        messages: [{ role: "user", content: prompt }],
      });
    } catch (e) {
      // Anthropic's 429 and 529 are account-wide, not this visitor's fault.
      const busy = e instanceof Anthropic.RateLimitError || e.status === 529;
      throw { code: busy ? "service_busy" : "upstream_error", detail: `${e.status || ""} ${(e.error && e.error.error && e.error.error.type) || e.name}` };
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
