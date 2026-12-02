import json
import re
import unittest
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent


class TestReleaseVersionParity(unittest.TestCase):
    def setUp(self):
        manifest = json.loads((REPO_ROOT / ".claude-plugin" / "plugin.json").read_text(encoding="utf-8"))
        self.version = manifest["version"]

    def test_site_footer_matches_manifest(self):
        html = (REPO_ROOT / "site" / "index.html").read_text(encoding="utf-8")
        found = re.findall(r"Version (\d+\.\d+\.\d+) &middot;", html)
        self.assertEqual(found, [self.version])

    def test_latest_changelog_release_matches_manifest(self):
        changelog = (REPO_ROOT / "CHANGELOG.md").read_text(encoding="utf-8")
        headings = [h.strip() for h in re.findall(r"^## (.+)$", changelog, re.MULTILINE)]
        releases = [h for h in headings if not h.lstrip("[").startswith("Unreleased")]
        self.assertTrue(releases, "CHANGELOG.md has no release heading")
        self.assertEqual(releases[0], self.version)


if __name__ == "__main__":
    unittest.main()
