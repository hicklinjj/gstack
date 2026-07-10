# Portable command foundation

`bun run gstack -- <command>` is the canonical shell-neutral entry point. The
registry contains `paths`, `doctor`, `config doctor`, `version`, and `install`.
Commands are exact allowlisted names; delegation uses argument arrays, never a
shell command string.

## Path policy

| Concept | Precedence |
|---|---|
| State | canonical `GSTACK_STATE_ROOT` → legacy `GSTACK_HOME` → deprecated `GSTACK_STATE_DIR` → Windows LocalAppData / `XDG_STATE_HOME` / home fallback |
| Cache | `GSTACK_CACHE_DIR` → Windows LocalAppData / `XDG_CACHE_HOME` / home fallback |
| Config root | `GSTACK_CONFIG_DIR` → Windows Roaming AppData / `XDG_CONFIG_HOME` / home fallback |
| Logs | `GSTACK_LOG_DIR` → `<state>/logs` |
| Locks | `GSTACK_LOCK_DIR` → `<state>/locks` |
| Temporary work | `GSTACK_TMP_DIR` → OS temporary directory plus `gstack` |

All persistent overrides must be non-empty absolute paths. Windows environment
keys are case-insensitive. Conflicting state aliases use the table's deterministic
precedence and emit a diagnostic naming the winning and ignored variables without
their values. Object insertion order has no effect. All three state variables
identify the root itself, not different subdirectories.

Generic `GstackPathPolicy` derives projects, sessions, browser, and installer
state beneath the state root and contains no plans property or Claude fallback.
`claudePlanModeDirectory()` is the explicit compatibility boundary:
`GSTACK_PLAN_DIR` → legacy `CLAUDE_PLANS_DIR` → `<home>/.claude/plans`. No Codex
plans directory is invented. Legacy shell output alone maps this to `PLAN_ROOT`
for skill-template and shell-contract compatibility.

## Path command and Bash compatibility

`gstack paths`, `gstack paths --json`, and `gstack paths --get KEY` are native,
read-only queries. `scripts/gstack-paths.ts --shell` emits exactly
`GSTACK_STATE_ROOT`, `PLAN_ROOT`, and `TMP_ROOT`, in that order. Each value is one
single-quoted Bash data literal with embedded quotes escaped. CR, LF, NUL, DEL,
C0 controls other than tab, and C1 controls are rejected before stdout is written;
diagnostics use stderr. Spaces, Unicode, quotes, dollar signs, backticks,
semicolons, parentheses, substitutions, backslashes, leading dashes, and tabs are
inert data.

`bin/gstack-paths` is legacy Bash compatibility, not the native Windows entry
point. It locates the TypeScript entry point relative to itself, quotes every path
and argument, and uses `exec`. It prefers absolute `GSTACK_BUN_BIN`, then a
repository-local Bun, then an absolute `command -v bun` compatibility fallback.
Missing runtime or entry point exits clearly with status 127. The wrapper contains
no path policy.

## Configuration grammar and location

The reader is **not a general YAML parser**. It supports one flat document of
unquoted `key: scalar` entries, blank lines, whole-line comments, and comments
introduced by whitespace after a scalar. Known booleans accept only lowercase
`true`/`false`; enums accept only documented literals. Unknown flat scalar keys
are deliberately ignored for legacy compatibility.

Duplicate known keys and `__proto__`, `prototype`, or `constructor` fail.
Indentation/nesting, arrays, quoted strings, escapes, anchors, aliases, merge keys,
tags, multiline values, YAML 1.1 booleans (`yes`, `no`, `on`, `off`), null, and
multiple documents are unsupported and fail when encountered. Parsing performs no
execution, interpolation, alias expansion, or tag handling. Files are limited to
64 KiB.

The canonical read location is `<config-root>/config.yaml`. Legacy
`<state-root>/config.yaml` is read only when the canonical file is absent. If both
exist, the result is ambiguous and neither wins. Results distinguish missing,
unreadable, oversized, malformed, semantically invalid, ambiguous, and valid
input; report the loaded source; and redact override paths. Stage 4 performs no
configuration writes. A later migration may move legacy files explicitly but must
never make ambiguous writes.

## Logging and locks

Human log control characters are encoded so messages cannot forge lines.
Component, session, and project identifiers use strict allowlists. Secret keys,
authorization values, URL query tokens, and URL userinfo are redacted
deterministically; JSON remains valid. JSONL append never truncates. Existing
links/junctions and non-regular destinations are rejected. Multi-process append
ordering is not guaranteed. File failures return a result and never recursively
invoke the failing sink.

Lock names use 1-64 ASCII letters/digits/dot/underscore/hyphen with alphanumeric
ends. Exclusive creation writes schema-v1 metadata containing owner token, PID,
creation timestamp, and optional command identity. Existing metadata is limited
to 16 KiB before parsing. Malformed, oversized, unsupported-schema, wrong-owner,
linked, and non-regular locks are never removed. Release compares file identity
immediately before unlinking; PID existence never establishes ownership. A
read/check/unlink race remains unavoidable without portable directory-fd-relative
unlink; link and inode checks narrow but cannot eliminate it.

## Command grammar and read-only contract

Accepted forms are `gstack paths [path-options]`, `gstack doctor [--json]`,
`gstack config doctor [--json]`, `gstack version [--json]`, and
`gstack install ...`. JSON is a subcommand flag, never global. Duplicate, unknown,
misplaced, or prefix-matched commands and flags fail with status 2. Help is handled
before delegation. Delegation uses the trusted absolute current runtime and entry
point, an argument array, and no shell; stdout, stderr, arguments, and exit status
propagate.

Paths (human/JSON/get), config doctor, version, and help create no state, config,
logs, locks, or temporary work. Doctor may probe external tools; its behavior is
reported separately and is not generalized as a read-only dispatcher guarantee.

Most `bin/` commands remain Bash-only until later migration stages. New ports
consume the TypeScript APIs or JSON output, not evaluated shell assignments.
