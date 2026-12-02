import json
import re
import shutil
import subprocess
import unittest
from pathlib import Path

TESTS_DIR = Path(__file__).resolve().parent
ROOT = TESTS_DIR.parent
LIVE = ROOT / "site/live"


def run(**spec):
    out = subprocess.run(
        ["node", str(TESTS_DIR / "live_api_harness.js"), str(LIVE / "live.js"),
         str(ROOT / "site/prose-filter.js"), json.dumps(spec)],
        capture_output=True, text=True, check=True, timeout=60,
    )
    return json.loads(out.stdout)


class TestLivePageWiring(unittest.TestCase):
    def test_api_url_matches_the_deployed_worker(self):
        toml = (ROOT / "worker/wrangler.toml").read_text(encoding="utf-8")
        name = re.search(r'^name = "([^"]+)"', toml, re.M).group(1)
        js = (LIVE / "live.js").read_text(encoding="utf-8")
        url = re.search(r'API_URL = "([^"]+)"', js).group(1)
        self.assertRegex(url, rf"^https://{re.escape(name)}\.[a-z0-9-]+\.workers\.dev/craft$")
        self.assertIn('ALLOWED_ORIGINS = "https://prosecraft.dev"', toml)

    def test_page_loads_filter_turnstile_and_script(self):
        html = (LIVE / "index.html").read_text(encoding="utf-8")
        self.assertIn('<script src="/prose-filter.js"></script>', html)
        self.assertIn('<script src="live.js"></script>', html)
        self.assertIn("challenges.cloudflare.com/turnstile/v0/api.js?render=explicit", html)
        self.assertIn('id="challenge"', html)
        self.assertNotIn("SKILL_TEXT", html + (LIVE / "live.js").read_text(encoding="utf-8"))

    def test_every_worker_error_code_has_a_message(self):
        worker = "".join((ROOT / "worker/src" / f).read_text(encoding="utf-8") for f in ("handler.js", "index.js"))
        codes = set(re.findall(r'"(refused|[a-z]+_[a-z_]+)"', worker))
        codes -= {"max_tokens", "not_found", "method_not_allowed"}
        js = (LIVE / "live.js").read_text(encoding="utf-8")
        errors = js[js.index("const ERRORS"):js.index("};", js.index("const ERRORS"))]
        missing = sorted(c for c in codes if not re.search(rf"\b{c}:", errors))
        self.assertGreater(len(codes), 8)
        self.assertEqual(missing, [])

    def test_privacy_note_names_the_host_the_page_calls(self):
        html = (LIVE / "index.html").read_text(encoding="utf-8")
        self.assertIn("Cloudflare Worker", html)
        self.assertNotIn("prosecraft.dev server", html)


@unittest.skipUnless(shutil.which("node"), "node is required to run site/live/live.js")
class TestLivePageBehavior(unittest.TestCase):
    def test_sends_only_text_mode_and_token(self):
        resp = {"text": "Clean text.", "left": 0, "rounds": [{"round": 1, "full": True, "before": 1, "after": 0}]}
        r = run(text="My draft.", status=200, response=resp)
        self.assertEqual(len(r["requests"]), 1)
        self.assertEqual(r["requests"][0]["body"], {"text": "My draft.", "minimal": False, "token": "tok-1"})
        self.assertEqual(r["out"], "Clean text.")
        self.assertIn("Check after round 1: clean.", r["log"])

    def test_server_error_code_is_shown_in_plain_words(self):
        r = run(text="My draft.", status=429, response={"code": "rate_limited"})
        self.assertIn("Too many runs from your connection. Wait a minute, then try again.", r["log"])
        self.assertEqual(r["out"], "")

    def test_network_failure_is_reported(self):
        r = run(text="My draft.", network=True)
        self.assertIn("Could not reach the crafting server. Check your connection and try again.", r["log"])

    def test_oversized_text_never_leaves_the_page(self):
        r = run(text="a" * 20001, status=200, response={})
        self.assertEqual(r["requests"], [])

    def test_crafting_stays_off_without_the_bot_check(self):
        r = run(noTurnstile=True)
        self.assertEqual(r["before"], {"label": "Unavailable", "disabled": True})
        self.assertEqual(r["requests"], [])


if __name__ == "__main__":
    unittest.main()
