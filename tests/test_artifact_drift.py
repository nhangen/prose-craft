"""The claude.ai artifact inlines its own copy of the filter and skill text.
GitHub cannot publish the artifact, so this test extracts both from a saved
copy of the artifact HTML and fails when they differ from the canonical
sources (site/prose-filter.js and skills/prose-craft/SKILL.md).

To fix: ask Claude to sync the artifact, then save the updated HTML to
tests/fixtures/artifact.html (replace the existing file).
"""
import difflib
import re
import unittest
from pathlib import Path

TESTS_DIR = Path(__file__).resolve().parent
ROOT = TESTS_DIR.parent
ARTIFACT = TESTS_DIR / "fixtures" / "artifact.html"
FILTER_SRC = ROOT / "site" / "prose-filter.js"
SKILL_SRC = ROOT / "skills" / "prose-craft" / "SKILL.md"


def extract_filter(html: str) -> str:
    """Pull the filter IIFE out of the artifact HTML."""
    m = re.search(
        r"(const\s+ProseFilter\s*=\s*\(\(\)\s*=>\s*\{[\s\S]*?\}\)\(\);)",
        html,
    )
    if not m:
        return ""
    return m.group(1)


def extract_skill(html: str) -> str:
    """Pull the SKILL_TEXT constant out of the artifact HTML."""
    m = re.search(
        r'const\s+SKILL_TEXT\s*=\s*`([\s\S]*?)`',
        html,
    )
    if not m:
        return ""
    return m.group(1)


class TestArtifactDrift(unittest.TestCase):
    def test_artifact_copy_exists(self):
        self.assertTrue(
            ARTIFACT.is_file(),
            f"{ARTIFACT} is missing. Save a copy of the claude.ai artifact "
            "HTML there so the drift check has something to compare.",
        )

    def test_filter_matches_site_port(self):
        if not ARTIFACT.is_file():
            self.skipTest("artifact.html missing")
        html = ARTIFACT.read_text(encoding="utf-8")
        artifact_filter = extract_filter(html)
        self.assertTrue(
            artifact_filter,
            "Could not find the ProseFilter IIFE in the artifact HTML. "
            "The artifact may have been restructured; update the extractor.",
        )
        canonical = FILTER_SRC.read_text(encoding="utf-8")
        diff = list(
            difflib.unified_diff(
                canonical.splitlines(keepends=True),
                artifact_filter.splitlines(keepends=True),
                fromfile="site/prose-filter.js",
                tofile="artifact (extracted)",
                lineterm="",
            )
        )
        self.assertEqual(
            diff,
            [],
            "The filter in the artifact differs from site/prose-filter.js.\n"
            + "".join(diff)
            + "\n\nFix: ask Claude to sync the artifact, then save the "
            "updated HTML to tests/fixtures/artifact.html.",
        )

    def test_skill_matches_skill_md(self):
        if not ARTIFACT.is_file():
            self.skipTest("artifact.html missing")
        html = ARTIFACT.read_text(encoding="utf-8")
        artifact_skill = extract_skill(html)
        self.assertTrue(
            artifact_skill,
            "Could not find SKILL_TEXT in the artifact HTML. "
            "The artifact may have been restructured; update the extractor.",
        )
        canonical = SKILL_SRC.read_text(encoding="utf-8")
        # The worker strips the YAML front matter before sending it to Claude.
        # The artifact may or may not include it, so strip it from both sides.
        strip_front = re.compile(r"^---\n[\s\S]*?\n---\n")
        canonical_body = strip_front.sub("", canonical)
        artifact_body = strip_front.sub("", artifact_skill)
        diff = list(
            difflib.unified_diff(
                canonical_body.splitlines(keepends=True),
                artifact_body.splitlines(keepends=True),
                fromfile="skills/prose-craft/SKILL.md",
                tofile="artifact (extracted)",
                lineterm="",
            )
        )
        self.assertEqual(
            diff,
            [],
            "The skill text in the artifact differs from SKILL.md.\n"
            + "".join(diff)
            + "\n\nFix: ask Claude to sync the artifact, then save the "
            "updated HTML to tests/fixtures/artifact.html.",
        )


if __name__ == "__main__":
    unittest.main()
