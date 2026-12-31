# Refresh Hub content

From `apps/hub`, run `node scripts/refresh.mjs`. The command reads the Hub's current
`main` commit, checks the published ZIP digests against the registry, resolves each
release tag to a commit, and validates its manifest. It runs the Hub tests against
the candidate files before updating `scripts/pins.json` and the ignored cache.
Review the pin diff as part of the content update.

Use `node scripts/refresh.mjs --check` to run the same checks and leave the pins
and cache unchanged. The regular `node scripts/sync.mjs` command reads committed
pins. Add `--fresh` to redownload their sources. Both commands accept an optional
`GITHUB_TOKEN`.
