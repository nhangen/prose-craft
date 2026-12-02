(function () {
  const API_URL = "https://prose-craft-live.nhangen.workers.dev/craft";
  const TURNSTILE_SITE_KEY = "0x4AAAAAAGc7mPKsOLH0CpU5";
  const EXAMPLE = "To keep your machines in step, dotsync mirrors your config files through a git repo. Setup takes one command — no daemon, no account. Because it is plain git underneath, every change is reviewable and reversible. Run it once on each machine and it stays out of your way.";
  const MAX_CHARS = 20000;

  const $ = (id) => document.getElementById(id);
  const src = $("src"), out = $("out"), craft = $("craft"), copy = $("copy"), reuse = $("reuse");
  const minimal = $("minimal"), log = $("log"), rounds = $("rounds"), theme = $("theme");
  const isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent || "");

  src.value = EXAMPLE;
  $("pasteKeys").textContent = isMac ? "Cmd+V" : "Ctrl+V";

  function applyMode(dark) {
    if (dark) document.documentElement.setAttribute("data-mode", "dark"); else document.documentElement.removeAttribute("data-mode");
    theme.setAttribute("aria-pressed", dark ? "true" : "false");
    theme.textContent = dark ? "Light mode" : "Dark mode";
  }
  let startDark = false;
  try { startDark = localStorage.getItem("pc-mode") === "dark"; } catch (e) {}
  applyMode(startDark);
  theme.addEventListener("click", () => {
    const dark = !document.documentElement.hasAttribute("data-mode");
    applyMode(dark);
    try { localStorage.setItem("pc-mode", dark ? "dark" : "light"); } catch (e) {}
  });

  function hits(listEl, violations) {
    listEl.textContent = "";
    for (const [n, kind, msg] of violations) {
      const li = document.createElement("li");
      const k = document.createElement("span");
      k.className = "kind";
      k.textContent = kind;
      const s = document.createElement("span");
      s.className = "snip";
      const quoted = msg.match(/"([\s\S]*?)"\. /);
      s.textContent = "line " + n + ": " + (quoted ? quoted[1] : msg);
      li.append(k, s);
      listEl.append(li);
    }
  }

  function chip(el, violations, idleText) {
    if (idleText) { el.className = "chip idle"; el.textContent = idleText; return; }
    if (violations.length === 0) { el.className = "chip good"; el.textContent = "Filter: clean"; return; }
    el.className = "chip bad";
    el.textContent = "Filter: " + violations.length + (violations.length === 1 ? " violation" : " violations");
  }

  function renderSrc() {
    const v = ProseFilter.check(src.value);
    chip($("srcChip"), v, src.value.trim() ? null : "Waiting for your text");
    hits($("srcHits"), v);
    $("count").textContent = src.value.length.toLocaleString() + " characters";
  }

  src.addEventListener("paste", (e) => {
    const t = e.clipboardData && e.clipboardData.getData("text");
    if (src.value === EXAMPLE && t) {
      e.preventDefault();
      src.value = t;
      renderSrc();
    }
  });
  let timer = null;
  src.addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(renderSrc, 150); });
  renderSrc();
  try { src.focus({ preventScroll: true }); } catch (e) {}

  function addLog(text, cls) {
    if (log.firstElementChild && log.firstElementChild.dataset.placeholder) log.textContent = "";
    const li = document.createElement("li");
    li.textContent = text;
    if (cls) li.className = cls;
    log.append(li);
  }
  log.firstElementChild.dataset.placeholder = "1";

  const ERRORS = {
    rate_limited: "Too many runs from your connection. Wait a minute, then try again.",
    service_busy: "Claude is busy right now. Try again in a minute.",
    challenge_unavailable: "The bot check could not be verified right now. Try again in a minute.",
    upstream_error: "Claude could not finish this run. Try again.",
    bad_request: "The crafting server could not read that request. Reload the page and try again.",
    forbidden_origin: "Crafting works only from prosecraft.dev.",
    prompt_too_large: "That text is too long. Paste a shorter piece.",
    empty_text: "Paste some text first.",
    challenge_failed: "The bot check did not pass. Reload the page and try again.",
    challenge_required: "The bot check did not load. Reload the page and try again.",
    refused: "Claude declined this text.",
    empty_completion: "Claude returned nothing. Try again.",
    not_configured: "Crafting is switched off right now. The check still works.",
    network: "Could not reach the crafting server. Check your connection and try again.",
  };

  // Turnstile hands out one single-use token per run.
  let widget = null;
  let pending = null;
  function settle(fn, value) { const p = pending; pending = null; if (p) p[fn](value); }
  function waitForTurnstile(ms) {
    return new Promise((resolve) => {
      const start = Date.now();
      (function poll() {
        if (window.turnstile) return resolve(true);
        if (Date.now() - start > ms) return resolve(false);
        setTimeout(poll, 100);
      })();
    });
  }
  function challengeToken() {
    return new Promise((resolve, reject) => {
      pending = { resolve, reject };
      if (widget === null) {
        widget = window.turnstile.render("#challenge", {
          sitekey: TURNSTILE_SITE_KEY,
          action: "craft",
          execution: "execute",
          appearance: "interaction-only",
          callback: (t) => settle("resolve", t),
          "error-callback": () => settle("reject", { code: "challenge_failed" }),
          "timeout-callback": () => settle("reject", { code: "challenge_failed" }),
        });
      } else {
        window.turnstile.reset(widget);
      }
      window.turnstile.execute(widget);
    });
  }

  let ready = false;
  function setRunning(on) {
    craft.disabled = on || !ready;
    src.readOnly = on;
    const has = !on && out.value.trim().length > 0;
    copy.disabled = !has;
    reuse.disabled = !has;
  }

  waitForTurnstile(10000).then((ok) => {
    ready = ok;
    if (ok) { craft.textContent = "Craft it"; craft.disabled = false; }
    else { craft.disabled = true; craft.textContent = "Unavailable"; addLog("The bot check did not load, so crafting is off. Disable any blocker for challenges.cloudflare.com and reload. The check on the left still works.", "fail"); }
  });

  craft.addEventListener("click", async () => {
    const text = src.value.trim();
    if (!text) { addLog("Paste some text first.", "fail"); return; }
    if (text.length > MAX_CHARS) { addLog("That is over " + MAX_CHARS.toLocaleString() + " characters. Paste a shorter piece.", "fail"); return; }
    log.textContent = "";
    out.value = "";
    $("outHits").textContent = "";
    chip($("outChip"), [], "Working");
    rounds.innerHTML = '<span class="dot"></span>';
    setRunning(true);
    addLog(minimal.checked
      ? "Claude fixes only the flagged sentences, then the filter checks them. Each round takes a few seconds."
      : "Claude crafts the text with the full skill, then the filter checks it. Each round takes a few seconds.");
    try {
      const token = await challengeToken();
      let res;
      try {
        res = await fetch(API_URL, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text, minimal: minimal.checked, token }),
        });
      } catch (e) {
        throw { code: "network" };
      }
      let data = null;
      try { data = await res.json(); } catch (e) {}
      if (!res.ok) throw { code: data && data.code };
      log.textContent = "";
      if (data.rounds.length === 0) addLog("Your copy already passes the filter. Nothing to fix.", "done");
      for (const r of data.rounds) {
        addLog(r.full
          ? "Round " + r.round + ": crafted with the full skill."
          : "Round " + r.round + ": asked Claude to fix " + r.before + (r.before === 1 ? " violation." : " violations."));
        addLog("Check after round " + r.round + ": " + (r.after === 0 ? "clean." : r.after + (r.after === 1 ? " violation." : " violations.")), r.after === 0 ? "done" : null);
      }
      if (data.left > 0) addLog("Stopped after " + data.rounds.length + " rounds with " + data.left + " still flagged.", "fail");
      out.value = data.text;
      const v = ProseFilter.check(out.value);
      chip($("outChip"), v);
      hits($("outHits"), v);
    } catch (e) {
      addLog(ERRORS[e && e.code] || "Something went wrong talking to Claude. Try again.", "fail");
      chip($("outChip"), [], "Nothing crafted yet");
    } finally {
      rounds.textContent = "";
      setRunning(false);
    }
  });

  function selectionCopy() {
    try { out.focus(); out.select(); return document.execCommand("copy") === true; }
    catch (e) { return false; }
  }
  copy.addEventListener("click", async () => {
    let ok = false;
    try { await navigator.clipboard.writeText(out.value); ok = true; } catch (e) { ok = selectionCopy(); }
    copy.textContent = ok ? "Copied" : "Selected, press " + (isMac ? "Cmd+C" : "Ctrl+C");
    setTimeout(() => { copy.textContent = "Copy result"; }, 2400);
  });

  reuse.addEventListener("click", () => {
    src.value = out.value;
    renderSrc();
    out.value = "";
    $("outHits").textContent = "";
    chip($("outChip"), [], "Nothing crafted yet");
    copy.disabled = true;
    reuse.disabled = true;
    src.focus();
  });
})();
