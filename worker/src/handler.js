import ProseFilter from "../../site/prose-filter.js";

export const MODEL = "claude-haiku-5-5";
export const MAX_CHARS = 20000;
export const MAX_ROUNDS = 3;
const SITEVERIFY = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

export function skillBody(markdown) {
  return markdown.replace(/^---\n[\s\S]*?\n---\n/, "");
}

export function craftPrompt(skill, text) {
  return "Rewrite the draft below using the writing skill that follows. Edit the draft and keep its meaning: " +
    "keep every fact, number, and name, keep its headings, lists, and paragraph breaks, and add no new facts. " +
    "Return only the rewritten text, with no commentary and no code fence.\n\nSKILL\n" + skill + "\n\nDRAFT\n" + text;
}

export function normalize(t) {
  t = t.trim();
  if (t.startsWith("```") && t.endsWith("```") && (t.match(/```/g) || []).length === 2) {
    t = t.includes("\n") ? t.split("\n").slice(1).join("\n") : "";
    t = t.slice(0, t.lastIndexOf("```"));
  }
  return t.trim();
}

function corsHeaders(origin) {
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

function json(status, body, origin) {
  const headers = { "Content-Type": "application/json", "Cache-Control": "no-store" };
  if (origin) Object.assign(headers, corsHeaders(origin));
  return new Response(JSON.stringify(body), { status, headers });
}

function allowedOrigin(request, env) {
  const origin = request.headers.get("Origin") || "";
  const allowed = String(env.ALLOWED_ORIGINS || "").split(",").map((s) => s.trim()).filter(Boolean);
  return allowed.includes(origin) ? origin : null;
}

// Resolves to "ok", "failed" (the visitor's token is bad) or "unavailable"
// (siteverify or our secret is broken, which a reload will not fix).
async function verifyTurnstile(token, ip, env, fetchImpl, origin) {
  const form = new FormData();
  form.append("secret", env.TURNSTILE_SECRET);
  form.append("response", token);
  if (ip) form.append("remoteip", ip);
  let data;
  try {
    const res = await fetchImpl(SITEVERIFY, { method: "POST", body: form });
    if (!res.ok) {
      console.error("siteverify http", res.status);
      return "unavailable";
    }
    data = await res.json();
  } catch (e) {
    console.error("siteverify unreachable", e && e.message);
    return "unavailable";
  }
  const codes = data && Array.isArray(data["error-codes"]) ? data["error-codes"] : [];
  if (codes.some((c) => /^(missing-input-secret|invalid-input-secret|internal-error)/.test(String(c)))) {
    console.error("siteverify could not check the token", codes.join(","));
    return "unavailable";
  }
  if (!data || data.success !== true) return "failed";
  if (data.action !== "craft" || data.hostname !== new URL(origin).hostname) return "failed";
  return "ok";
}

// complete(prompt) resolves to { text, stop } or throws { code }.
export async function runCraft(text, minimal, skill, complete) {
  const log = [];
  let draft = text;
  let violations = ProseFilter.check(draft);
  if (minimal && violations.length === 0) {
    return { text, rounds: log, left: 0 };
  }
  for (let round = 1; round <= MAX_ROUNDS; round++) {
    const full = round === 1 && !minimal;
    const before = violations.length;
    const prompt = full ? craftPrompt(skill, draft) : ProseFilter.feedback(draft, violations);
    const res = await complete(prompt);
    draft = normalize(res.text || "");
    if (!draft) throw { code: "empty_completion" };
    violations = ProseFilter.check(draft);
    log.push({ round, full, before, after: violations.length, truncated: res.stop === "max_tokens" });
    if (violations.length === 0) break;
  }
  return { text: draft, rounds: log, left: violations.length };
}

export async function handle(request, env, deps) {
  const fetchImpl = deps.fetch;
  const url = new URL(request.url);
  const origin = allowedOrigin(request, env);

  if (url.pathname !== "/craft") return json(404, { code: "not_found" }, origin);
  if (request.method === "OPTIONS") {
    if (!origin) return new Response(null, { status: 403 });
    return new Response(null, { status: 204, headers: corsHeaders(origin) });
  }
  if (request.method !== "POST") return json(405, { code: "method_not_allowed" }, origin);
  if (!origin) return json(403, { code: "forbidden_origin" }, null);
  if (!env.ANTHROPIC_API_KEY || !env.TURNSTILE_SECRET) return json(503, { code: "not_configured" }, origin);

  const ip = request.headers.get("CF-Connecting-IP") || "";
  if (!env.CRAFT_LIMIT) return json(503, { code: "not_configured" }, origin);
  let allowed;
  try {
    ({ success: allowed } = await env.CRAFT_LIMIT.limit({ key: ip || "unknown" }));
  } catch (e) {
    console.error("rate limiter failed", e && e.message);
    return json(503, { code: "service_busy" }, origin);
  }
  if (!allowed) return json(429, { code: "rate_limited" }, origin);

  let body;
  try { body = await request.json(); } catch (e) { return json(400, { code: "bad_request" }, origin); }
  const text = body && typeof body.text === "string" ? body.text.trim() : "";
  if (!text) return json(400, { code: "empty_text" }, origin);
  if (text.length > MAX_CHARS) return json(413, { code: "prompt_too_large" }, origin);
  if (!body.token || typeof body.token !== "string") return json(403, { code: "challenge_required" }, origin);
  const challenge = await verifyTurnstile(body.token, ip, env, fetchImpl, origin);
  if (challenge === "unavailable") return json(503, { code: "challenge_unavailable" }, origin);
  if (challenge !== "ok") return json(403, { code: "challenge_failed" }, origin);

  try {
    const result = await runCraft(text, body.minimal === true, deps.skill, deps.complete);
    return json(200, result, origin);
  } catch (e) {
    const code = e && typeof e.code === "string" ? e.code : "upstream_error";
    console.error("craft failed", code, (e && (e.detail || e.message)) || "");
    const status = code === "service_busy" ? 503 : code === "refused" ? 422 : 502;
    return json(status, { code }, origin);
  }
}
