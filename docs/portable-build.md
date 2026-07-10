# Portable build and test entry points

Stage 2 moves the repository's principal build and test orchestration to Bun
TypeScript. Bash remains optional and is used only by explicitly named legacy
commands.

## Commands

| Command | Contract |
|---|---|
| `bun run doctor` | Human-readable prerequisite, generated-artifact, and capability report. Add `--json` for structured output. Missing optional Bash does not fail the command. |
| `bun run gen:skill-docs --host claude\|codex\|all` | Existing shell-neutral generator, invoked directly through Bun. |
| `bun run build` / `build:core` | Portable core build: vendor assets, generate all hosts, compile five binaries, generate the Node browser bundle, and write version files. Every required step must pass. |
| `bun run build:browser-node` | Generate only `browse/dist/server-node.mjs` and its polyfill without Bash. |
| `bun run build:full` | Requires core plus release packaging. When packaging is unavailable, reports a required unavailable step and exits nonzero. |
| `bun run build:legacy` | Previous Bash build retained for comparison during migration. |
| `bun run test:static` | Fast foundational Stage 1 runtime and Stage 2 orchestration/selection validation. |
| `bun run test` / `test:core` | Reviewed platform-neutral categories: foundations, generator/parser, redaction, and portable configuration. Verified on native Windows; Linux verification is pending CI. |
| `bun run test:windows` | Broader curated Windows suite. Ensures the Node browser bundle exists, then applies shared categorized exclusions. |
| `bun run test:all` / `test:legacy` | Full free corpus. May require Linux, Bash, POSIX permissions, symlinks, browser infrastructure, or other optional capabilities. |
| `bun run skill:check` | Static skill command, template, external-host, and freshness validation. |

## Build boundaries

The core build has the same required order as the former `scripts/build.sh`:
xterm assets, all-host skill generation, compiled CLIs, Node-compatible browser
server, version files, permissions, and scratch cleanup. POSIX executable modes
are an explicit optional step and are skipped on Windows with a reason.

`server-node.mjs` is produced by Bun targeting Node, with the same external
dependencies and text substitutions as the legacy shell script. The freshness
check compares `server.ts` and `bun-polyfill.cjs` with their corresponding
outputs. It is an existence/source freshness check, not a complete dependency
graph hash.

Release archives, codesigning, macOS application packaging, Linux display/Xvfb
setup, and installer behavior are not part of the portable core guarantee.
They are required by `build:full`: until their adapter exists, the full build
ends with an `unavailable` required step and exits nonzero after core succeeds.

## Test boundaries

Core categories and Windows exclusions have one source of truth in
`scripts/test-free-shards.ts`; exclusion rules record their migration owner and
whether they are inherent, awaiting portability, or infrastructure-dependent.
The core and Windows runners execute shards sequentially and stop on the first
failed shard, preserving its exit code and printing the failed step. Windows
curation reports explicit exclusions for POSIX shells, shebang execution,
permission-bit assertions, browser installation, and other known boundaries.
An exclusion is not a claim that the behavior is tested elsewhere.

Windows CI should run `test:static`, `test:core`, and `test:windows`. Linux CI
should run at least `test:static` and `test:core`; Linux verification of the new
core selection is pending CI. `test:all` is not a baseline portability gate.

The current native-Windows browser runtime still uses the generated Node server
because Bun's Playwright transport is a known boundary. Stage 2 reproduces that
existing bundle; it does not redesign the browser daemon.

## Doctor interpretation

Doctor findings use five categories: required prerequisite, optional capability,
generated artifact, unsupported platform capability, and repository
configuration. A missing required prerequisite produces a failing exit status.
Missing Bash is informational. A missing/stale generated browser bundle disables
the Windows-test capability until `bun run build:browser-node` succeeds.
