# Inlay contributor guide

## Issue workflow

1. Read [the spec](SPEC.md) and [the plan](PLAN.md). Check open PRs and assignments before claiming a Ready issue. Keep dependent work in Backlog until prerequisites merge.
2. Move the issue to In Progress when work starts. Use a separate branch per issue. Coordinate shared files before editing.
3. Run `node --test tests/*.test.mjs` and serve with `node server/local.mjs`. Check `/` and `/?scan=1`.
4. Open a PR with `Closes #<number>`, evidence for each acceptance check, and any untested cases. Include a short recording for visual changes. Move to In Review.
5. Leave merging to the maintainer unless authorized. Mark Done after merge and verification. If the board is unavailable, record progress on the issue.
