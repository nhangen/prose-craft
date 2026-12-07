# Archived writing experiments

[wide-prose-12 (2026-12-06)](wide-prose-12.json) is a versioned pointer into the private Model Vault. The repository does not contain weights, study prompts, drafts, or individual ratings. A Git clone alone does not grant access to the artifacts.

Use the pointer's relative paths from a mounted or local copy of the vault. Set `MODEL_VAULT_ROOT` if the vault is not at `~/Models/model-vault`. From the repository root:

```bash
vault="${MODEL_VAULT_ROOT:-$HOME/Models/model-vault}"
relative=$(python3 -c 'import json; print(json.load(open("docs/experiments/wide-prose-12.json"))["vault_path"])')
expected=$(python3 -c 'import json; print(json.load(open("docs/experiments/wide-prose-12.json"))["manifest_sha256"])')
(cd "$vault/$relative" &&
  printf '%s  SHA256SUMS\n' "$expected" | shasum -a 256 -c - &&
  shasum -a 256 -c SHA256SUMS)
```

Use the exact compatible base snapshot and confirm its shards against the supplied checksums before loading the adapter; other Gemma 26B quantizations are not substitutes. See the archive's `REUSE.md` for details.

This adapter is opt-in for historical comparisons only. Stock Gemma remains the benchmark baseline. A blind review of 20 original-writing briefs found 16/20 publishable for stock and 14/20 for the adapter. The held-out study stays excluded from training. See [issue #52](https://github.com/nhangen/prose-craft/issues/52#issuecomment-7469711667).
