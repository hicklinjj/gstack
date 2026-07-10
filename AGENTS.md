# gstack — AI Engineering Workflow

gstack is a collection of source templates and generated `SKILL.md` files that give
AI agents structured software-development roles. It supports multiple agent hosts,
including Claude Code and OpenAI Codex. Each skill is a specialist: CEO reviewer,
eng manager, designer, QA lead, release engineer, debugger, and more.

## Available skills

Skills live in `.agents/skills/` for Codex (or `~/.claude/skills/gstack/` on Claude Code).
Invoke them by name (e.g., `/office-hours`).

### Plan-mode reviews

| Skill | What it does |
|-------|-------------|
| `/office-hours` | Start here. Reframes your product idea before you write code. |
| `/plan-ceo-review` | CEO-level review: find the 10-star product in the request. |
| `/plan-eng-review` | Lock architecture, data flow, edge cases, and tests. |
| `/plan-design-review` | Rate each design dimension 0-10, explain what a 10 looks like. |
| `/plan-devex-review` | DX-mode review: TTHW, magical moments, friction points, persona traces. |
| `/plan-tune` | Self-tune AskUserQuestion sensitivity per question. |
| `/autoplan` | One command runs CEO → design → eng → DX review. |
| `/design-consultation` | Build a complete design system from scratch. |
| `/spec` | Turn vague intent into a precise, executable spec in five phases. Files a GitHub issue, optionally spawns a Claude Code agent in a fresh worktree, and lets `/ship` close the source issue on merge. |

### Implementation + review

| Skill | What it does |
|-------|-------------|
| `/review` | Pre-landing PR review. Finds bugs that pass CI but break in prod. |
| `/codex` | Second opinion via OpenAI Codex. Review, challenge, or consult modes. |
| `/investigate` | Systematic root-cause debugging. No fixes without investigation. |
| `/design-review` | Live-site visual audit + fix loop with atomic commits. |
| `/design-shotgun` | Generate multiple AI design variants, comparison board, iterate. |
| `/design-html` | Generate production-quality Pretext-native HTML/CSS. |
| `/devex-review` | Live developer experience audit (TTHW measured against the real flow). |
| `/qa` | Open a real browser, find bugs, fix them, re-verify. |
| `/qa-only` | Same methodology as /qa but report only — no code changes. |
| `/scrape` | Pull data from a web page. First call prototypes; codified call runs in ~200ms. |
| `/skillify` | Codify the most recent successful /scrape flow into a permanent browser-skill. |

### Release + deploy

| Skill | What it does |
|-------|-------------|
| `/ship` | Run tests, review, push, open PR. Workspace-aware version queue. |
| `/land-and-deploy` | Merge the PR, wait for CI and deploy, verify production health. |
| `/canary` | Post-deploy monitoring loop using the browse daemon. |
| `/landing-report` | Read-only dashboard for the workspace-aware ship queue. |
| `/document-release` | Update all docs to match what you just shipped. |
| `/document-generate` | Generate Diataxis docs (tutorial / how-to / reference / explanation) from code. |
| `/setup-deploy` | One-time deploy config detection (Fly.io, Render, Vercel, etc.). |
| `/gstack-upgrade` | Update gstack to the latest version. |

### Operational + memory

| Skill | What it does |
|-------|-------------|
| `/context-save` | Save working context (git state, decisions, remaining work). |
| `/context-restore` | Resume from a saved context, even across Conductor workspaces. |
| `/learn` | Manage what gstack learned across sessions. |
| `/retro` | Weekly retro with per-person breakdowns and shipping streaks. |
| `/health` | Code quality dashboard (type checker, linter, tests, dead code). |
| `/benchmark` | Performance regression detection (page load, Core Web Vitals). |
| `/benchmark-models` | Cross-model benchmark for skills (Claude, GPT, Gemini side-by-side). |
| `/cso` | OWASP Top 10 + STRIDE security audit. |
| `/setup-gbrain` | Set up gbrain for cross-machine session memory sync. |
| `/sync-gbrain` | Keep gbrain current with this repo's code; refresh agent search guidance in CLAUDE.md. |

### Browser + agent integration

| Skill | What it does |
|-------|-------------|
| `/browse` | Headless browser — real Chromium, real clicks, ~100ms/command. |
| `/open-gstack-browser` | Launch the visible GStack Browser with sidebar + stealth. |
| `/setup-browser-cookies` | Import cookies from your real browser for authenticated testing. |
| `/pair-agent` | Pair a remote AI agent (OpenClaw, Codex, etc.) with your browser. |

### iOS QA — drive real iPhones over USB or Tailscale (v1.43.0.0+)

| Skill | What it does |
|-------|-------------|
| `/ios-qa` | Live-device iOS QA via USB CoreDevice tunnel + embedded StateServer. Optionally exposes the device over Tailscale so remote agents can drive it. |
| `/ios-fix` | Autonomous iOS bug fixer with regression snapshot capture. |
| `/ios-design-review` | Designer's-eye QA on a real iPhone — 10-dimension Apple HIG rubric. |
| `/ios-clean` | Convenience: strip DebugBridge + #if DEBUG wiring before a Release build. |
| `/ios-sync` | Regenerate the iOS debug bridge against the latest upstream templates. |

Companion CLIs (run on the Mac that's plugged into the device):

| Command | What it does |
|---------|-------------|
| `gstack-ios-qa-daemon` | Mac-side broker. Loopback by default; `--tailnet` adds a Tailscale-facing listener with capability tiers and audit logging. |
| `gstack-ios-qa-mint` | Owner-grant CLI for the tailnet allowlist (`grant`/`revoke`/`list`). |

End-to-end walkthrough: [docs/howto-ios-testing-with-gstack.md](docs/howto-ios-testing-with-gstack.md).

### Safety + scoping

| Skill | What it does |
|-------|-------------|
| `/careful` | Warn before destructive commands (rm -rf, DROP TABLE, force-push). |
| `/freeze` | Lock edits to one directory. Hard block, not just a warning. |
| `/guard` | Activate both careful + freeze at once. |
| `/unfreeze` | Remove directory edit restrictions. |
| `/make-pdf` | Turn any markdown file into a publication-quality PDF. |
| `/diagram` | English in, diagram out: mermaid source + editable .excalidraw + SVG/PNG, offline. |

## Build commands

```text
bun install              # install dependencies
bun run doctor           # report prerequisites and portable capabilities
bun run gstack -- paths --json  # canonical portable command entry point
bun run install:gstack -- --host all --dry-run  # canonical portable installer
bun run uninstall:gstack -- --host codex --scope user  # ownership-safe removal
bun run test:static      # fast Stage 1/2 unit validation
bun run test             # reviewed portable core; Windows verified, Linux CI pending
bun run test:windows     # broader curated Windows-safe suite
bun run test:all         # broad corpus; may require Bash/POSIX/browser infrastructure
bun run build            # portable core build; generate docs, binaries, Node server
bun run build:full       # core build + explicit platform/release exclusions
bun run build:legacy     # temporary Bash comparison path
bun run gen:skill-docs   # regenerate SKILL.md files from templates
bun run skill:check      # health dashboard for all skills
```

Run the tests relevant to every modification. For executable changes, consider and
test both native Windows and Linux behavior. Some existing commands are not yet
native-Windows compatible; see `docs/PORTING-PLAN.md`.

## Platform support and cross-platform rules

- Native Windows with PowerShell and Linux are first-class targets. macOS remains
  supported, and some iOS capabilities are intentionally macOS-only. WSL is an
  optional Linux environment, not a baseline Windows requirement.
- Put business logic and orchestration in TypeScript. Bash, PowerShell, and other
  shell-specific files must remain thin optional wrappers around shared TypeScript.
- Do not introduce Bash, Git Bash, WSL, Unix utilities, Unix filesystem paths, or
  symlink support as baseline Windows requirements.
- Resolve paths through cross-platform path and OS APIs. Isolate genuinely
  platform-specific behavior behind adapters.
- The current Windows CI lane is a curated subset. Do not interpret it as full
  Windows parity; expand it as portable entry points replace POSIX-bound surfaces.
- Build and test command contracts are documented in `docs/portable-build.md`.
- Portable installation, repair, manifest ownership, and removal are documented
  in `docs/portable-install.md`. Root `setup` is the legacy compatibility path.
- Command-layer paths, configuration diagnostics, logging, locks, dispatch, and
  legacy `gstack-paths` compatibility are documented in
  `docs/portable-command-foundation.md`.

## Key conventions

- `SKILL.md` files are generated from `.tmpl` templates. Never edit generated
  `SKILL.md` files directly; edit the template and regenerate.
- Run `bun run gen:skill-docs --host codex` to regenerate Codex-specific output;
  `bun run gen:skill-docs --host all` regenerates every registered host.
- The browse binary provides headless browser access. Use `$B <command>` in skills.
- Do not redesign the browser daemon as part of cross-platform foundation work;
  isolate its platform-specific launch and integration behavior behind adapters.
- Safety skills (careful, freeze, guard) use inline advisory prose — always confirm before destructive operations.
- State paths currently resolve via `bin/gstack-paths` (sourced through
  `eval "$(...)"`) and honor `GSTACK_HOME`, `CLAUDE_PLUGIN_DATA`, and
  `CLAUDE_PLANS_DIR`. This Bash implementation is a migration target; new shared
  path logic belongs in TypeScript.
- The `claude` CLI resolves via `browse/src/claude-bin.ts` (`Bun.which()` plus
  `GSTACK_CLAUDE_BIN` overrides). Optional WSL compatibility uses
  `GSTACK_CLAUDE_BIN=wsl` with `GSTACK_CLAUDE_BIN_ARGS='["claude"]'`; it is never
  the required native-Windows path.
