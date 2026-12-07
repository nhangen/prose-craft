# prose-craft

A Claude Code plugin that makes AI writing less bad. It is not trying to imitate a famous author. It removes the faults readers notice first.

It has two parts:

- **A skill.** `skills/prose-craft/SKILL.md` loads when the agent drafts or revises prose a person will read. Part 1 holds two hard rules: subject first (no sentence opens with an adverbial phrase) and no em dashes. Part 2 holds habits measured on baseline model output: varied sentence length, complete sentences, thorough documents, marketing copy, and concrete closings.
- **A filter.** `skills/prose-craft/scripts/prose-filter.py` checks finished text against the two hard rules and feeds the violations back to any agent until the text is clean. It has no dependencies beyond Python 3.

The skill shapes the draft as it is written. The filter checks the result. Nothing runs automatically: there are no hooks.

## Install

```bash
claude plugin marketplace add nhangen/claude-plugins
claude plugin install prose-craft@nhangen-tools
```

The skill loads on its own when a task matches its description, or you can load it by name with `/prose-craft`.

## Other harnesses

The skill is a standard `SKILL.md` folder that carries its own filter in `scripts/`, so any harness that reads Agent Skills can load it and run the check. Ask for `prose-craft` by name, or let the description trigger it.

**Codex** has a built-in installer that needs no clone:

```bash
python3 ~/.codex/skills/.system/skill-installer/scripts/install-skill-from-github.py \
  --repo nhangen/prose-craft --path skills/prose-craft
```

**OpenCode** reads skills from `~/.config/opencode/skills` (global) and `.opencode/skills` (per project). It also reads `~/.claude/skills`, `~/.agents/skills` and the project `.claude/skills` and `.agents/skills`. Clone and copy the folder into one of them:

```bash
git clone https://github.com/nhangen/prose-craft
cp -R prose-craft/skills/prose-craft ~/.config/opencode/skills/
```

OpenCode lists the skill to the model, which loads it with its `skill` tool. You can also write `@prose-craft` in a prompt. Paths inside a skill resolve relative to its `SKILL.md`, so `scripts/prose-filter.py` is found after a plain copy.

## The filter

Check a file:

```bash
python3 skills/prose-craft/scripts/prose-filter.py check draft.md
```

It exits 0 when the text is clean, 1 when it finds violations (it prints each one with its line and a correction message), and 2 on a read error. Fenced code and inline code are skipped.

Have it regenerate until clean. The command receives the correction message on stdin and prints the corrected text on stdout:

```bash
python3 skills/prose-craft/scripts/prose-filter.py run --agent "claude -p" draft.md
python3 skills/prose-craft/scripts/prose-filter.py run --agent "codex exec -" draft.md
python3 skills/prose-craft/scripts/prose-filter.py run --agent "ollama run MODEL" draft.md
```

`--max-rounds N` sets the number of attempts (default 3). The command exits 1 if the text still fails after the last round and 2 if the agent command fails.

`skills/prose-craft/scripts/reject-emdash.py` is a smaller checker for dashes alone.

## What the filter checks

1. No em dash and no spaced hyphen used as punctuation. An en dash inside a number range is fine.
2. No sentence opens with an adverbial: a prepositional phrase, an infinitive purpose phrase, a Because, When or If clause, a participial phrase, an -ly adverb, or a What/Whatever opener that is not a question or exclamation. Transitions such as Furthermore, However and Therefore are fine.

It does not check grammar, fragments, run-ons, structure or voice. Those live in the skill as guidance, and nothing verifies them.

## Evidence

An open-weights model fine-tuned against em dashes cut its dash rate from 80% to 9% on a held-out set of prompts. The skill alone lost two of three blind tests against unprompted model output, and a third ended in a tie. Treat Part 2 of the skill as a starting recipe.

## Live demo

[prosecraft.dev/live](https://prosecraft.dev/live/) rewrites pasted text with the skill and then runs the filter on the result, up to three rounds. It runs the same loop as the Claude artifact Prose Craft Live, which only its owner can run, because a public artifact's Claude calls work for nobody else.

The page sends the text to a Cloudflare Worker in `worker/`. The Worker builds the prompt from `skills/prose-craft/SKILL.md`, calls Claude Haiku 5.5 with a key from a dedicated Anthropic workspace, and runs the filter between rounds. It accepts requests only from `https://prosecraft.dev`, needs a Cloudflare Turnstile token for every run, allows five runs a minute per IP and caps input at 20,000 characters. The workspace's monthly spend limit is the final backstop.

The `Deploy Worker` workflow (`.github/workflows/worker.yml`) redeploys the Worker when a push to `main` changes `worker/`, `site/prose-filter.js`, `skills/prose-craft/SKILL.md` or the workflow itself, and on a manual run from `main`. It builds the bundle and runs the filter, Worker and live-API tests first, and a failure stops the deploy. It needs a Cloudflare API token scoped to Workers Scripts: Edit, saved as the `CLOUDFLARE_API_TOKEN` repository secret, and the account ID saved as the `CLOUDFLARE_ACCOUNT_ID` repository variable.

For the first deploy, or to deploy by hand, run these from `worker/` after `npm install`:

```bash
npx wrangler deploy
npx wrangler secret put ANTHROPIC_API_KEY
npx wrangler secret put TURNSTILE_SECRET
```

The workflow never sets those two secrets, and a deploy leaves the ones already in Cloudflare in place.

The Worker answers `not_configured` without both secrets or its rate-limit binding, and the page reports that crafting is off.

Set the workspace spend limit before you share the page. It is the only hard cap on spend: the origin check stops browsers but not scripts, and the per-IP limit is counted per Cloudflare location.

## Development

```bash
python3 -m unittest discover -s tests
```

Versions follow semver. The version lives in `.claude-plugin/plugin.json`, and each release gets a `vX.Y.Z` tag. See `CHANGELOG.md`.

## License

MIT.

## Archived experiments

[Versioned Model Vault pointers and verification](docs/experiments/README.md).
