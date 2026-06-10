# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm install --ignore-scripts   # Install dependencies
npm run build                  # Build all packages (tui → ai → agent → coding-agent)
npm run check                  # Lint, format, type-check — run after every code change, not after docs-only changes
./test.sh                      # Run all non-LLM tests (no API keys needed); never run vitest directly
./pi-test.sh                   # Run the coding agent from source (works from any directory)
```

Run a specific test from within a package directory:
```bash
node ../../node_modules/vitest/dist/cli.js --run test/specific.test.ts
```

Harness-specific tests in `packages/agent`:
```bash
npm run test:harness
npm run coverage:harness
```

**Never run `npm run build` or `npm test` unless the user asks.** Never run the full vitest suite directly — it includes e2e tests that fire real API calls when auth env vars are present.

## Architecture

This is a TypeScript ESM monorepo (`type: "module"`) with four packages that must be built in order:

```
packages/
  tui/           # Terminal UI — differential rendering, components (box, editor, markdown, etc.), keybindings
  ai/            # Unified multi-provider LLM API — OpenAI, Anthropic, Google, Mistral, Bedrock, Azure, Cloudflare
  agent/         # Agent runtime — agent loop, AgentHarness orchestration, session persistence, compaction
  coding-agent/  # Interactive CLI — tools (bash, read, write, edit, grep, find), extensions, TUI modes, RPC
```

**Dependency chain**: `coding-agent` → `agent` → `ai` → `tui`

### packages/ai

Abstracts all LLM providers behind a unified streaming interface. Provider implementations live in `src/providers/`. `src/models.generated.ts` is auto-generated — never edit it directly; modify `scripts/generate-models.ts` and regenerate. Each provider is exported as a named sub-path (e.g. `@earendil-works/pi-ai/anthropic`).

### packages/agent

Contains two layers:
- **Agent loop** (`src/agent-loop.ts`, `src/agent.ts`): low-level turn execution and tool calling
- **AgentHarness** (`src/harness/agent-harness.ts`): high-level orchestration with phases (`idle | turn | compaction | branch_summary | retry`), session persistence, pending-write queues, save points, and hook/event system

Session storage is JSONL-based (`src/harness/session/`). Compaction (`src/harness/compaction/`) summarizes old conversation branches to fit context limits. `ExecutionEnv` (`src/harness/env/`) abstracts filesystem/shell for Node vs browser.

Low-level helpers return `Result<TValue, TError>` (non-throwing). Session/repo/harness public APIs throw typed errors (`SessionError`, `AgentHarnessError`).

### packages/coding-agent

The interactive CLI. Key sub-areas:
- `src/core/tools/` — built-in agent tools (bash, read, write, edit, grep, find, ls)
- `src/core/extensions/` — extension loading/running (TypeScript files in `.pi/extensions/`)
- `src/modes/interactive/` — TUI interactive mode components
- `src/core/` — session management, settings, skills, slash commands, system prompt, compaction, auth

Extensions are TypeScript files loaded at runtime that can add tools, resources, keybindings, UI components, and hooks. Examples are in `packages/coding-agent/examples/extensions/`.

Use `src/config.ts` (`getPackageDir`, `getThemeDir`) for all package-asset path resolution. Never use `__dirname` directly.

For coding-agent tests, use `test/suite/harness.ts` + the faux provider. Regressions go in `test/suite/regressions/<issue-number>-<short-slug>.test.ts`.

### packages/tui

Terminal UI library with differential rendering. Components (`src/components/`) are composable. `src/terminal.ts` owns raw terminal I/O. `src/tui.ts` is the top-level render loop.

## Code Conventions

- **TypeScript strip-only mode**: no `enum`, `namespace`/`module`, `import =`, `export =`, parameter properties. Use explicit fields with constructor assignments.
- **No inline imports**: `await import()` and dynamic type imports are banned. Top-level imports only.
- No `any` unless absolutely necessary.
- Inline single-call-site helpers; do not abstract prematurely.
- Check `node_modules` for external API types; never guess them.
- Never hardcode keybinding checks — add defaults to `DEFAULT_EDITOR_KEYBINDINGS` or `DEFAULT_APP_KEYBINDINGS`.
- Read files in full before making wide-ranging edits.

## Formatting

Biome (`biome.json`) enforces: tabs, indent width 3, line width 120. Covers `packages/*/src/**/*.ts`, `packages/*/test/**/*.ts`, `packages/coding-agent/examples/**/*.ts`.

## Dependency / Lockfile Rules

- Direct external deps are pinned to exact versions.
- Install with `npm install --ignore-scripts`; CI-style with `npm ci --ignore-scripts`.
- Pre-commit blocks lockfile commits unless `PI_ALLOW_LOCKFILE_CHANGE=1`.
- If `packages/coding-agent/npm-shrinkwrap.json` needs regen: `node scripts/generate-coding-agent-shrinkwrap.mjs`.

## Git

- Stage only your own files: `git add <path1> <path2>`. Never `git add -A` or `git add .`.
- `packages/ai/src/models.generated.ts` may always be included with your changes.
- Commit format: `{feat,fix,docs}[(ai,tui,agent,coding-agent)]: <message>`
- Never run `git reset --hard`, `git checkout .`, `git clean -fd`, `git stash`, or `git commit --no-verify`.
- Never commit unless the user asks.

## Changelog

`packages/*/CHANGELOG.md` — one per package. New entries go under `## [Unreleased]` in the appropriate subsection (`### Breaking Changes`, `### Added`, `### Changed`, `### Fixed`, `### Removed`). Released version sections are immutable. Read the full `[Unreleased]` section before appending to avoid duplicates.

## Testing the TUI with tmux

```bash
tmux new-session -d -s pi-test -x 80 -y 24
tmux send-keys -t pi-test "./pi-test.sh" Enter
sleep 3 && tmux capture-pane -t pi-test -p
tmux send-keys -t pi-test "your prompt here" Enter
tmux kill-session -t pi-test
```

## Issues and PRs

When **reviewing PRs**: never run `gh pr checkout`, `git switch`, or move the worktree to the PR branch. Use `gh pr view`, `gh pr diff`, `gh api`, and `git show`/`git diff` against fetched refs. To read PR file contents, use `git show <ref>:<path>` or temp files.

When **creating issues**: add `pkg:*` labels for affected packages (`pkg:agent`, `pkg:ai`, `pkg:coding-agent`, `pkg:tui`); use all that apply.

When **posting comments**: write the comment body to a temp file and post with `gh issue/pr comment --body-file` (never `--body` with multi-line markdown). End every AI-posted comment with the AI-generated disclaimer line from the originating prompt.

When **closing issues via commit**: use `fixes #<number>` or `closes #<number>` per issue (repeat per issue; a shared keyword only closes the first).

## Releasing

**Lockstep versioning**: all packages share one version. `patch` = fixes/additions, `minor` = breaking changes.

1. Confirm the user ran `/cl` on the latest `main` commit to audit changelogs before releasing.
2. Local smoke test: `npm run release:local -- --out /tmp/pi-local-release --force`, then test both Node and Bun binaries (`--help`, `--version`, `--list-models`, `-p "Say exactly: ok"`, interactive mode via tmux).
3. Run: `PI_ALLOW_LOCKFILE_CHANGE=1 npm_config_min_release_age=0 npm run release:patch` (or `release:minor`). Review lockfile/shrinkwrap diffs before push.
4. The script bumps versions, updates changelogs, commits `Release vX.Y.Z`, tags `vX.Y.Z`, adds fresh `[Unreleased]` sections, commits, then pushes. Do not rerun after a tag is pushed.
5. CI publishes npm on the `vX.Y.Z` tag push via trusted publishing (no local `npm publish` needed). If CI fails, rerun the tag workflow — do not rerun the release script.

## Git — Rebase Conflicts

- Resolve conflicts only in files you modified.
- If a conflict is in a file you did not modify, abort and ask the user.
- Never force push.

## Rules from AGENTS.md

AGENTS.md is the canonical rule source and takes precedence. Key points:

- Answer questions first, then implement.
- When responding to feedback, explicitly state agreement or disagreement before describing changes.
- Always ask before removing functionality that appears intentional.
- Do not preserve backward compatibility unless asked.
- For ad-hoc scripts, write to `/tmp`, run, then remove. Never embed multi-line scripts in bash commands.
- If the user's instructions conflict with AGENTS.md rules, ask for explicit confirmation before overriding.
