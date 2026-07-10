# Stage 4 requirement-to-test traceability

This matrix was created before Stage 4 implementation hardening. Test names below are the required verification contract; status is updated as coverage is implemented. Platform labels are **Windows**, **simulated POSIX**, and **native Linux pending**.

| ID | Public behavior / operation | Mutation | Required test coverage | Platform |
|---|---|---:|---|---|
| PATH-01 | `userHome` resolves explicit and OS home values | No | home precedence; missing home | Windows + simulated POSIX |
| PATH-02 | `temporaryDirectory` resolves explicit and OS temporary roots | No | absolute override; empty/relative rejection | Windows + simulated POSIX |
| PATH-03 | `gstackStateDirectory` uses canonical `GSTACK_STATE_ROOT`, then legacy `GSTACK_HOME`, then deprecated `GSTACK_STATE_DIR`, then OS convention | No | each precedence tier; conflicts; empty/relative values; insertion-order independence; Windows case-insensitive keys | Windows + simulated POSIX |
| PATH-04 | `gstackCacheDirectory` and `gstackConfigDirectory` use OS conventions | No | Windows application-data and XDG precedence | Windows + simulated POSIX |
| PATH-05 | `gstackLogsDirectory`, `gstackLocksDirectory`, and derived state paths remain beneath state unless explicitly overridden | No | absolute override and derived path tests | Windows + simulated POSIX |
| PATH-06 | `gstackTemporaryWorkingDirectory` is host-neutral | No | override and OS fallback | Windows + simulated POSIX |
| PATH-07 | Claude plan-mode compatibility resolution is explicit and not part of generic `GstackPathPolicy` | No | generic policy has no `plans`; Claude override and legacy fallback | Windows + simulated POSIX |
| PATH-08 | `resolveGstackPathPolicy` returns only host-neutral generic state paths | No | complete property contract; no Claude path leakage | Windows + simulated POSIX |
| PATH-09 | `findExistingLegacyClaudeStateDirectory`, `projectStatePath`, and `expandHomeTilde` preserve compatibility safely | No | legacy discovery; project traversal rejection; tilde expansion | Windows + simulated POSIX |
| PATH-10 | path conflicts produce deterministic diagnostics without exposing values | No | conflict warning order and redaction | Windows + simulated POSIX |
| CFG-01 | `loadCommandConfig` distinguishes missing, unreadable, oversized, malformed, semantically invalid, and valid files | No | one named test per status | Windows + simulated POSIX |
| CFG-02 | limited configuration grammar supports one flat document of known scalar keys, comments, strict booleans, and enums only | No | accepted grammar table | Windows + simulated POSIX |
| CFG-03 | unsupported YAML constructs fail clearly | No | nesting, arrays, quotes/escapes, aliases, anchors, merges, tags, multiline, YAML 1.1 booleans, null, document markers | Windows + simulated POSIX |
| CFG-04 | duplicate known keys and prototype-pollution keys fail | No | duplicate and forbidden keys | Windows + simulated POSIX |
| CFG-05 | configuration lookup defines canonical config root and legacy state-root compatibility precedence | No | both locations; ambiguity reporting; loaded-file reporting | Windows + simulated POSIX |
| CFG-06 | `redactedConfig` never exposes override values or sensitive diagnostics | No | paths/secrets redacted deterministically | Windows + simulated POSIX |
| LOG-01 | `redactLogMessage` reuses common redaction rules | No | secret keys/values, auth headers, URL credentials/tokens | Windows + simulated POSIX |
| LOG-02 | `createLogRecord` sanitizes component/session/project identifiers and handles Unicode | No | CR/LF/tab/ESC and identifier injection | Windows + simulated POSIX |
| LOG-03 | `formatLog` emits one safe human line or valid deterministic JSON | No | forged lines, control characters, deep/circular accepted inputs | Windows + simulated POSIX |
| LOG-04 | `appendLog` appends without truncation and cannot escape the logs root through names, links, or junctions | Yes | append; path containment; link/junction rejection; failure is non-recursive | Windows; native Linux link tests pending |
| LOCK-01 | `lockPath` accepts only documented lock-name syntax and remains beneath locks root | No | valid/invalid names; traversal; Unicode rejection | Windows + simulated POSIX |
| LOCK-02 | `acquireLock` uses exclusive creation and versioned metadata with owner token, PID, timestamp, optional command | Yes | acquisition; duplicate; Unicode metadata; write failure cleanup | Windows + simulated POSIX |
| LOCK-03 | existing malformed, oversized, unsupported-schema, or linked locks are never removed | No | each refusal case and no outside mutation | Windows; native Linux link tests pending |
| LOCK-04 | `releaseLock` verifies ownership immediately before unlinking and unlinks only the lock | Yes | normal cleanup; wrong owner; malformed/oversized/schema/link refusal; race limitation documented | Windows; native Linux link tests pending |
| CLI-PATH-01 | `gstack-paths` human, JSON, `--get`, and `--shell` modes have exact grammar and deterministic output | No | every mode; duplicate/conflicting/unknown flags; help | Windows + simulated POSIX |
| CLI-PATH-02 | shell mode emits exactly allowlisted assignments as single Bash literals | No | spaces, Unicode, quotes, dollar, backtick, semicolon, parentheses, substitution, slash, leading dash, tab | Windows + Bash when available |
| CLI-PATH-03 | shell mode rejects CR/LF/NUL/unsafe controls atomically, with stderr-only diagnostics | No | every rejected control; no partial stdout | Windows + Bash when available |
| CLI-PATH-04 | evaluated shell assignments never execute payloads | No | actual Bash `eval` injection fixture | Bash when available; native Linux pending |
| WRAP-01 | `bin/gstack-paths` locates entry point from wrapper path, quotes paths/args, and uses `exec` | No | source assertions | Windows source-level |
| WRAP-02 | wrapper works from arbitrary CWD and repository paths containing spaces/Unicode | No | copied fixture execution | POSIX/Bash when available; native Linux pending |
| WRAP-03 | wrapper clearly rejects missing Bun/entry point and prefers a trusted runtime when available | No | fixture PATH/runtime tests | POSIX/Bash when available; native Linux pending |
| CLI-01 | `gstack paths [--json|--get ...]` delegates without a shell and preserves arguments | No | spaces, Unicode, dash-leading args, exact exit/stdout/stderr | Windows fixtures |
| CLI-02 | `gstack doctor [--json]` produces coherent output | Doctor-dependent | human/JSON, injected delegate failure | Windows fixtures |
| CLI-03 | `gstack config doctor [--json]` diagnoses configuration read-only | No | human/JSON; status and loaded file | Windows fixtures |
| CLI-04 | `gstack version [--json]` is read-only | No | human/JSON exact shape | Windows fixtures |
| CLI-05 | `gstack install ...` forwards exact argument arrays via trusted absolute runtime without a shell | Installer | `--`, leading dashes, spaces, Unicode, failure propagation | Windows fixtures |
| CLI-06 | command parser rejects missing subcommands, duplicates, unknown/misplaced/global flags, and prefix matches | No | exact grammar table | Windows fixtures |
| CLI-07 | `--help` never invokes delegates; broken pipes are handled where practical | No | injected delegate spy; EPIPE fixture | Windows fixtures |
| RO-01 | `paths` human/JSON/get, `config doctor`, `version`, and help create no state/config/log/lock/temp artifacts | No | before/after filesystem snapshots for each command | Windows + simulated POSIX |
| RO-02 | doctor mutations, if any, are reported separately | Varies | isolated doctor before/after report | Windows; native Linux pending |
| VAL-01 | Stage 1, Stage 2, Stage 3, expanded Stage 4, static/core/windows/build, generation dry-runs, skill check, doctor, and diff checks pass | Varies | completion validation ledger | Native Windows; native Linux pending |

## Native Linux and Bash verification pending

Run later on native Linux: arbitrary-CWD wrapper invocation; repository path with spaces and Unicode; actual `eval "$(bin/gstack-paths)"`; all injection payloads; exit propagation; missing Bun; missing TypeScript entry point; XDG precedence; symlink and filesystem containment behavior; append and lock unlink races. No CI workflow is introduced in Stage 4.
