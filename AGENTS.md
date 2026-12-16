# AGENTS.md

Read [CLAUDE.md](CLAUDE.md) at the start of every session — it is the single source of truth for project constraints, architecture, build/verification commands, and conventions.

**Mandatory before multi-step work:** For any feature, phase, refactor, or multi-step plan work (anything beyond a small single-file fix), **read [docs/agent-workflow.md](docs/agent-workflow.md) before making any code edits** and follow it strictly (main session as coordinator, one step subagent at a time, targeted briefs, watchdog schedule, explicit per-step commits, no leftover processes).

*(If `next dev` modifies this file, restore it with `git checkout -- AGENTS.md`.)*

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
