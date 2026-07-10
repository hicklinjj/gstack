# Portable runtime primitives

Stage 1 introduces `lib/runtime`, a shell-free TypeScript foundation for later
command migrations. It does not change the installer, `bin/` programs, skills,
browser daemon, or existing consumers yet.

## Module boundaries

- `platform.ts` identifies the OS family and architecture, evaluates declared
  capability requirements, and produces structured diagnostics. A capability
  may require an OS, environment values, executables, and a runtime probe; the
  OS alone is never treated as sufficient evidence.
- `paths.ts` resolves home, temporary, state, cache, configuration, and
  per-project paths. `expandHomeTilde` is the only expansion helper and expands
  only `~`, `~/`, or `~\`; it does not interpret shell variables or expressions.
- `executable.ts` searches an explicit path or `PATH` without executing it. It
  returns `found`, `not-found`, or `error` with searched paths and filesystem
  errors. Windows discovery follows `PATHEXT`, limited to `.com`, `.exe`, `.bat`,
  and `.cmd`; `.ps1` requires `allowPowerShellScripts: true`. Found results state
  whether the file is native, a command wrapper, a batch file, or PowerShell.
- `subprocess.ts` spawns an executable plus an argument array with no shell by
  default. It supports capture/inherit/ignore output, working directories,
  merged environment overrides, input, timeouts, and structured results/errors.
- `files.ts` creates directories recursively and atomically writes text or bytes
  through a sibling temporary file and rename. POSIX modes are optional; Windows
  ACLs are intentionally not represented as equivalent mode bits.
- `environment.ts` reads optional/required variables, handles empty values,
  merges overrides with Windows case-insensitive key semantics, and redacts
  common secret-bearing keys for diagnostics.
- `index.ts` is the public export surface.

## Path precedence

Empty and whitespace-only variables are treated as absent unless a caller
explicitly opts into empty values.

| Path | Precedence |
|---|---|
| Home (Windows) | `USERPROFILE`; `HOMEDRIVE` + `HOMEPATH`; OS home API |
| Home (Unix) | `HOME`; OS home API |
| Temporary | OS temporary-directory API |
| State override | `GSTACK_HOME` |
| State (Windows) | `LOCALAPPDATA/gstack/state`; home `AppData/Local/gstack/state` |
| State (Unix) | `XDG_STATE_HOME/gstack`; `~/.local/state/gstack` |
| Cache override | `GSTACK_CACHE_DIR` |
| Cache (Windows) | `LOCALAPPDATA/gstack/cache`; home `AppData/Local/gstack/cache` |
| Cache (Unix) | `XDG_CACHE_HOME/gstack`; `~/.cache/gstack` |
| Config override | `GSTACK_CONFIG_DIR` |
| Config (Windows) | `APPDATA/gstack`; home `AppData/Roaming/gstack` |
| Config (Unix) | `XDG_CONFIG_HOME/gstack`; `~/.config/gstack` |

Path construction uses the selected platform's path API, preserving drive-letter
paths, UNC roots, spaces, and Unicode. Project identifiers must be one safe path
segment; callers may append additional path segments explicitly.

Persistent resolution is fail-closed. If no override, OS convention, or valid
home exists, helpers throw `PathResolutionError`; they do not silently choose the
current directory. Constrained callers may deliberately set
`allowCurrentDirectoryFallback: true`.

Generic state creation is host-neutral and never considers Claude or Codex data
directories. `findExistingLegacyClaudeStateDirectory` is a separate read-only
compatibility probe: it requires both guarded Claude plugin variables and an
already-existing directory. Its result may be used to read or migrate legacy
state, but it is never selected for newly created state.

## Intentional limitations

- `.cmd` and `.bat` are classified but currently return an unsupported launch
  policy naming `cmd.exe` as the required processor. Safely passing arbitrary
  argument arrays through `cmd.exe /c` requires a dedicated quoting adapter;
  Stage 1 does not concatenate a command string. PowerShell scripts are
  discoverable only by explicit opt-in and similarly remain unsupported for
  execution until an execution-policy-aware adapter exists.
- Timeout termination targets the spawned process. Process-tree/job-object
  management belongs to the later process-control adapter stage.
- Atomic writes create a collision-resistant sibling temporary file and perform
  one native rename to the destination. If replacement fails, the destination is
  left intact, the temporary file is cleaned up, and `AtomicWriteError` reports
  the failed operation and cleanup status. There is no delete-and-rename fallback.
  This guarantees atomic visibility only where the filesystem supports the native
  rename; it does not claim crash durability because files and directories are
  not explicitly flushed with `fsync`.
- File modes are applied only on POSIX. Credential stores, Windows ACLs, DPAPI,
  Keychain, and Linux keyrings are outside Stage 1.
- No lock primitive was added because this stage requested atomic files and
  directories but did not define cross-process lock semantics; that remains a
  separate design item in the porting plan.

Later stages will consume these helpers when TypeScript entry points replace the
build/test orchestration, installer and host adapters, `bin/` commands, and the
browser's surrounding platform boundaries.
Stage 4 extends this policy with typed logs, locks, temporary work, plans,
projects, sessions, browser, and installer paths. Persistent overrides must be
absolute and never fall back to the current directory. See
`docs/portable-command-foundation.md` for the complete precedence table.
