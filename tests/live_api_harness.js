// Runs site/live/live.js against stub DOM, Turnstile and fetch, then clicks Craft it.
const fs = require("fs");
const vm = require("vm");
const [, , liveJs, filterJs, specJson] = process.argv;
const spec = JSON.parse(specJson);

const els = {};
function el(id) {
  return els[id] || (els[id] = {
    id, value: "", textContent: "", innerHTML: "", disabled: false, readOnly: false, className: "",
    dataset: {}, checked: false, listeners: {},
    addEventListener(t, f) { this.listeners[t] = f; }, setAttribute() {}, focus() {}, select() {}, append() {},
    get firstElementChild() { return this._first || (this._first = { dataset: {} }); },
  });
}
const logLines = [];
el("log").append = (li) => logLines.push(li.textContent);

const requests = [];
const sandbox = {
  document: {
    getElementById: el,
    documentElement: { setAttribute() {}, removeAttribute() {}, hasAttribute: () => false },
    createElement: () => ({ textContent: "", className: "", append() {} }),
    execCommand: () => true,
  },
  navigator: { platform: "Mac", clipboard: { writeText: async () => {} } },
  localStorage: { getItem: () => null, setItem() {} },
  setTimeout, clearTimeout, console, Date, JSON, Promise,
  fetch: async (url, init) => {
    requests.push({ url, body: JSON.parse(init.body) });
    if (spec.network) throw new Error("offline");
    return { ok: spec.status === 200, json: async () => spec.response };
  },
};
sandbox.window = sandbox;
if (!spec.noTurnstile) {
  sandbox.turnstile = {
    render: (sel, opts) => { sandbox._ts = opts; return "w1"; },
    reset() {},
    execute() { setTimeout(() => sandbox._ts.callback("tok-1"), 0); },
  };
}
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(filterJs, "utf8").replace(/^const ProseFilter/m, "var ProseFilter"), sandbox);
vm.runInContext(fs.readFileSync(liveJs, "utf8"), sandbox);

setTimeout(async () => {
  const before = { label: el("craft").textContent, disabled: el("craft").disabled };
  if (spec.text !== undefined) el("src").value = spec.text;
  if (!before.disabled) await el("craft").listeners.click();
  console.log(JSON.stringify({ before, requests, out: el("out").value, log: logLines, sitekey: sandbox._ts && sandbox._ts.sitekey }));
}, spec.noTurnstile ? 10500 : 300);
