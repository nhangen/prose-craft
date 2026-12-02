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
    """Pull the SKILL_TEXT template literal out of the artifact HTML and undo
    its escapes (\\`, \\${, \\\\)."""
    m = re.search(
        r"const\s+SKILL_TEXT\s*=\s*`((?:\\[\s\S]|[^`\\])*)`",
        html,
    )
    if not m:
        return ""
    return re.sub(r"\\([\s\S])", r"\1", m.group(1))


FRONT_MATTER = re.compile(r"^---\n[\s\S]*?\n---\n")


def filter_diff(html: str, canonical: str):
    """Unified diff of the artifact's filter IIFE against the canonical one,
    or None when the artifact has no IIFE."""
    artifact_filter = extract_filter(html)
    if not artifact_filter:
        return None
    return list(
        difflib.unified_diff(
            extract_filter(canonical).splitlines(keepends=True),
            artifact_filter.splitlines(keepends=True),
            fromfile="site/prose-filter.js",
            tofile="artifact (extracted)",
            lineterm="",
        )
    )


def skill_diff(html: str, canonical: str):
    """Unified diff of the artifact's SKILL_TEXT against SKILL.md, front matter
    stripped from both, or None when the artifact has no SKILL_TEXT."""
    artifact_skill = extract_skill(html)
    if not artifact_skill:
        return None
    return list(
        difflib.unified_diff(
            FRONT_MATTER.sub("", canonical).splitlines(keepends=True),
            FRONT_MATTER.sub("", artifact_skill).splitlines(keepends=True),
            fromfile="skills/prose-craft/SKILL.md",
            tofile="artifact (extracted)",
            lineterm="",
        )
    )


def template_literal(text: str) -> str:
    return "`" + text.replace("\\", "\\\\").replace("`", "\\`").replace("${", "\\${") + "`"


def synthetic_artifact(filter_src: str, skill_src: str) -> str:
    return (
        "<!doctype html><script>\n"
        + extract_filter(filter_src)
        + "\nconst SKILL_TEXT = "
        + template_literal(skill_src)
        + ";\n</script>"
    )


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
        diff = filter_diff(
            ARTIFACT.read_text(encoding="utf-8"),
            FILTER_SRC.read_text(encoding="utf-8"),
        )
        self.assertIsNotNone(
            diff,
            "Could not find the ProseFilter IIFE in the artifact HTML. "
            "The artifact may have been restructured; update the extractor.",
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
        diff = skill_diff(
            ARTIFACT.read_text(encoding="utf-8"),
            SKILL_SRC.read_text(encoding="utf-8"),
        )
        self.assertIsNotNone(
            diff,
            "Could not find SKILL_TEXT in the artifact HTML. "
            "The artifact may have been restructured; update the extractor.",
        )
        self.assertEqual(
            diff,
            [],
            "The skill text in the artifact differs from SKILL.md.\n"
            + "".join(diff)
            + "\n\nFix: ask Claude to sync the artifact, then save the "
            "updated HTML to tests/fixtures/artifact.html.",
        )


class TestDriftExtractors(unittest.TestCase):
    """The drift tests skip until the fixture exists, so these build an
    artifact from the canonical sources to prove the extractors work today."""

    def setUp(self):
        self.filter_src = FILTER_SRC.read_text(encoding="utf-8")
        self.skill_src = SKILL_SRC.read_text(encoding="utf-8")

    def test_synced_artifact_has_no_drift(self):
        html = synthetic_artifact(self.filter_src, self.skill_src)
        self.assertEqual(filter_diff(html, self.filter_src), [])
        self.assertEqual(skill_diff(html, self.skill_src), [])

    def test_drifted_filter_is_reported(self):
        drifted = self.filter_src.replace("isAdverbialOpener", "isOpener", 1)
        html = synthetic_artifact(drifted, self.skill_src)
        self.assertTrue(filter_diff(html, self.filter_src))

    def test_drifted_skill_is_reported(self):
        drifted = self.skill_src.replace("`-ly` adverbs", "`-ly` words", 1)
        self.assertNotEqual(drifted, self.skill_src)
        html = synthetic_artifact(self.filter_src, drifted)
        self.assertTrue(skill_diff(html, self.skill_src))

    def test_missing_constants_return_none(self):
        self.assertIsNone(filter_diff("<html></html>", self.filter_src))
        self.assertIsNone(skill_diff("<html></html>", self.skill_src))


if __name__ == "__main__":
    unittest.main()
