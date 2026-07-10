# Cross-platform porting plan

## Stage 4: command-layer foundation

`bun run gstack` now provides an allowlisted shell-neutral dispatcher. Shared
TypeScript modules define path/state policy, configuration diagnostics,
structured logging, and minimal ownership-checked locks. `bin/gstack-paths` is
a thin Bash compatibility wrapper; all policy and escaping live in TypeScript.
Downstream `bin/` commands remain deferred. See
`docs/portable-command-foundation.md`.

## Stage 3: portable installer and host adapters

The canonical static installer is now `bun run install:gstack`, with explicit
Claude/Codex adapters, user/project scopes, copy/link/automatic modes, a shared
dry-run plan, and versioned ownership manifests. Native Windows uses copy mode
when automatic link capability is unavailable; Linux supports planned and real
file links. Validation, repair, stale-owned cleanup, and uninstall never infer
ownership from filenames and preserve unknown host files.

Root `setup` remains the labeled legacy compatibility path for historical Bash
migrations, optional prerequisite installation, skill-prefix transitions, and
consent-based Claude hook configuration. Porting the broader `bin/` layer and
historical migrations remains outside Stage 3. See `docs/portable-install.md`.

## Scope and architecture

This audit is foundation work. It does not convert individual skills, redesign the browser daemon, or change runtime behavior.

gstack currently has five major layers:

1. **Skill sources and generation.** Per-skill `SKILL.md.tmpl` files, shared sections/resolvers, host overlays, and `scripts/gen-skill-docs.ts` generate host-specific `SKILL.md` files.
2. **Command and installation layer.** The extensionless `setup` program and most files under `bin/` are Bash executables. They install/link skills, manage state, invoke providers, and orchestrate workflows.
3. **TypeScript applications and libraries.** `browse/src`, `design/src`, `make-pdf/src`, `lib`, and many `scripts/*.ts` contain the browser client/server, design and document tools, generators, state helpers, and reusable logic.
4. **Browser and extension layer.** Playwright/Puppeteer drive Chromium; the extension and headed-browser integrations add the sidebar, cookie import, focus/open behavior, and platform-specific process handling.
5. **Tests and delivery.** Bun tests cover templates, CLIs, browser behavior, and integrations. GitHub Actions is primarily Linux-oriented with curated Windows workflows that still invoke Bash.

## Audit method and inventory

The audit searched tracked working-tree content (excluding Markdown prose, `CHANGELOG.md`, and the lockfile for the numeric scan) for shell shebangs, paths, utilities, permissions, links, process control, credential stores, and host install directories. Counts are files containing a token, not confirmed defects; templates and test fixtures intentionally account for some matches.

| Assumption | Evidence and impact | Classification |
|---|---|---|
| Bash entry points | 83 files have Bash/sh shebangs. Root `setup`, most `bin/gstack-*`, build scripts, migrations, and safety hooks contain substantive logic. `package.json` runs `bash scripts/build.sh`. | Requires cross-platform TypeScript replacement |
| POSIX package scripts | `build`, `vendor:xterm`, `test`, eval scripts, and `slop` use `bash`, `mkdir -p`, `cp`, inline environment assignment, `${...}`, redirection, `&&`, subshells, or `|| true`. | Requires cross-platform TypeScript replacement |
| Unix paths and `/tmp` | `/tmp` occurs in 123 scanned files. Tests hardcode `/bin/sh`, `/bin/bash`, `/usr/bin`, and colon-separated `PATH` fixtures. Windows CI explicitly excludes POSIX-bound tests. | Requires cross-platform TypeScript replacement |
| Home expansion | `~/` or `~\\` occurs in 285 scanned files. Shell expansion and `$HOME` are common in installers, templates, and documentation commands. | Requires cross-platform TypeScript replacement |
| Unix text/file utilities | File matches: `sed` 66, `grep` 121, `find` 199, `date` 101, `whoami` 10, `wc` 19, and `tr` 60. Some are ordinary prose/API method names, but the Bash command layer uses all of them. | Requires cross-platform TypeScript replacement |
| Permissions | `umask`, `chmod` (13 files), executable-bit tests, and POSIX modes assume Unix semantics. Windows code has some `icacls` handling. | Requires separate OS adapters |
| Symlinks | `ln -s` appears in 7 files. Setup/dev mode relies on links; the current Windows Bash path falls back to copies because link creation may require Developer Mode or privileges. | Requires separate OS adapters |
| Background processes | Shell `&` matches 37 files and `wait` matches 3. `gstack-detach`, build scripts, daemons, and skills use POSIX job/process semantics. | Requires cross-platform TypeScript replacement; OS adapters for detach/termination |
| macOS Keychain | Cookie import is documented as supporting only macOS Keychain; Windows DPAPI and Linux keyrings are not implemented. A direct Keychain command is exercised in tests. | Requires separate OS adapters; currently unsupported on Windows/Linux for encrypted cookie import |
| Browser behavior | Playwright is portable in principle, but Windows uses a Node server fallback for a Bun pipe-transport issue. Xvfb is Linux-only; app bundles, focus, codesign, Keychain, and Chrome discovery differ by OS. | Requires separate OS adapters |
| Hardcoded Claude paths | `.claude/` occurs in 153 scanned files; setup, dev tooling, docs, state, hooks, and tests often assume `~/.claude`. Host generation already supports Codex but installation/orchestration remains Claude-centric. | Requires cross-platform TypeScript replacement plus host adapters |
| Unix-only build/release tools | Shell builds use utilities such as `tar`, `curl`, `shasum`, `codesign`, `lsof`, `pkill`, and platform packaging commands. | Requires separate OS adapters |
| iOS device tooling | CoreDevice, Xcode/Swift tooling, macOS USB plumbing, and Apple platform workflows are intrinsically macOS-specific. | Currently unsupported on Windows/Linux |
| TypeScript generators and pure libraries | Skill generation, resolver logic, parsers, data transformations, and many unit tests already use Bun/TypeScript and cross-platform APIs. Individual subprocess/path calls still need review. | Portable without changes, subject to tests |
| Static assets/templates | Markdown templates, YAML, HTML/CSS/JS assets, and fixtures are data, though generated skill instructions may contain POSIX commands. | Portable without changes as data; content conversion is later work |

### Notable concrete locations

- `setup` is a large Bash installer with `uname`, Unix permissions, symlink/copy behavior, and hardcoded host directories.
- `bin/gstack-paths` centralizes some state-root policy but is itself Bash and is consumed via shell evaluation.
- `scripts/build.sh` and `browse/scripts/build-node-server.sh` make the build Bash-dependent.
- `.github/workflows/windows-free-tests.yml` uses `windows-latest` but sets `shell: bash`, including generation and test steps.
- `browse/src/platform.ts`, `browse/src/file-permissions.ts`, `browse/src/claude-bin.ts`, and related tests are early adapter-like seams worth preserving.
- `ARCHITECTURE.md` explicitly states encrypted browser-cookie import is macOS-only.

## Component compatibility matrix

Legend: **Portable** = portable without changes; **TS** = needs a cross-platform TypeScript replacement; **Adapters** = needs OS adapters; **Unsupported** = capability is currently unavailable.

| Component | Windows | Linux | macOS | Classification / notes |
|---|---|---|---|---|
| Templates, overlays, static assets | Portable | Portable | Portable | Generated instruction content is not yet platform-neutral. |
| TypeScript skill generator/resolvers | Portable | Portable | Portable | Verify all host modes and path edge cases. |
| Root setup and `bin/` command layer | Unsupported natively | Portable | Portable | TS; Windows currently requires a POSIX environment. |
| Build/package orchestration | Unsupported natively | Portable | Portable | TS; current package scripts invoke Bash/POSIX commands. |
| Bun unit/static tests | Partial | Portable | Portable | TS test harness work; curated Windows subset exists. |
| Browser headless daemon | Partial | Portable | Portable | Adapters; Windows Node fallback exists and browser suite is not in Windows CI. No redesign planned. |
| Headed browser, focus, discovery, open URL | Partial | Partial | Portable | Adapters; Linux display/Xvfb and Windows process/window behavior differ. |
| Browser cookie import | Unsupported | Unsupported | Portable | Credential-store adapters: DPAPI, Linux keyrings, Keychain. |
| Permissions and secure state | Partial | Portable | Portable | Adapters for POSIX modes versus Windows ACLs. |
| Symlink-based dev/install flow | Partial | Portable | Portable | Adapters; Windows needs link/junction/copy policy. |
| Detached/background process control | Partial | Portable | Portable | TS plus adapters for process groups, signals, and termination. |
| Provider CLIs (Claude, Codex, Gemini) | Partial | Portable | Portable | Host executable discovery/config adapters; verify each vendor CLI on Windows. |
| PDF/diagram/design TypeScript apps | Partial | Portable | Portable | Verify native binaries, fonts, Chromium, and subprocess usage. |
| iOS live-device workflows | Unsupported | Unsupported | Portable | Intentionally macOS-only adapter/capability. |

## Current toolchain and Windows verification needs

| Tool or dependency | Current role | Windows status to verify |
|---|---|---|
| Git | Source control, worktrees, hooks, release flows | Git for Windows path quoting, executable bits, hooks, worktrees, and credential behavior. |
| Bun >= 1.0 | Package manager, TS runtime, tests, compilation | Required APIs, subprocess quoting, PTY behavior, compiled binaries, signals, and latest supported version. The repo already documents a Playwright pipe issue. |
| Node.js (Windows) | Browser server fallback | Version floor, bundle generation without Bash, process lifecycle, and packaging. |
| Playwright + Chromium | Browser automation and PDF/render flows | Browser installation/cache paths, pipe transport, executable discovery, headed mode, sandbox flags, and CI reliability. |
| Puppeteer Core | CDP/browser integration | Executable discovery and process flags on Windows. |
| TypeScript via Bun | Scripts, apps, tests | Path separators, drive/UNC paths, case-insensitivity, temp/home APIs, signals, and shell-free spawning. |
| Claude/Codex/Gemini CLIs | Evals and cross-model workflows | Native executable names (`.exe`, `.cmd`, `.ps1`), auth/config locations, quoting, noninteractive mode, and nesting restrictions. |
| Bash and Unix utilities | Installer/build/current orchestration | Not allowed in baseline Windows; replace rather than verify as a requirement. |
| PowerShell | Native Windows wrapper/CI shell | Version policy (Windows PowerShell vs PowerShell 7), execution policy, and thin-wrapper behavior. |
| Xvfb/Linux desktop tools | Linux headed/headless display support | Linux-only adapter; must not leak into shared orchestration. |
| macOS Keychain/codesign/app tools | Cookies and application packaging | macOS-only adapters. |
| Swift/Xcode/CoreDevice/Tailscale | iOS QA and optional remote access | macOS-only except Tailscale clients; preserve as optional capability. |
| Native npm packages (`@ngrok/ngrok`, transformers) | Tunneling and local ML | Availability, postinstall behavior, architecture support, cache paths, and packaging on Windows. |

No new production dependency is required for the foundation stage. Exact minimum versions and native binary support should be locked only after clean-machine verification on Windows and Linux.

## Recommended staged sequence

1. **Foundation (this stage).** Adopt the ADR, contributor rules, line-ending policy, inventory, and proposed CI shape. Do not convert skills or redesign the browser.
2. **Portable primitives (Stage 1 complete and hardened).** `lib/runtime` now provides tested host-neutral home/temp/state/cache/config/project paths, executable discovery, shell-free subprocess execution, atomic files/directories, environment handling, capability checks, and diagnostics. Persistent paths fail closed unless current-directory fallback is explicitly enabled; legacy Claude state is exposed only through a read-only compatibility probe. Atomic replacement never deletes an existing destination on failure. Windows wrappers are classified but execution remains explicitly unsupported pending a safe command-processor quoting adapter. Cross-process lock semantics remain deferred; see `docs/runtime-primitives.md`.
3. **Build and test entry points (Stage 2 complete).** Principal package commands now use TypeScript orchestration for doctor/preflight, asset copying, all-host generation, compiled binaries, the Node browser bundle, version files, and static/core/Windows test modes. Required steps fail visibly and optional/platform exclusions are summarized. Legacy Bash build/test commands remain explicitly named for comparison; release packaging and full Windows test parity remain deferred. See `docs/portable-build.md`.
4. **Installer and host adapters.** Implement one TypeScript installer with Claude, Codex, and other host directory adapters plus OS-specific link/copy and permissions adapters. Keep optional thin shell wrappers.
5. **Command migration.** Move substantive `bin/` logic to TypeScript in dependency order: paths/config first, then logs/state, Git workflows, detach/process management, and provider launchers.
6. **Browser boundary hardening.** Without redesigning the daemon, formalize adapters for browser discovery, Node/Bun launch, display/focus/open, permissions, process trees, and credential stores. Mark unavailable capabilities explicitly.
7. **Skill conversion.** Only after portable commands exist, update individual `SKILL.md.tmpl` sources and host overlays to invoke platform-neutral entry points; regenerate outputs.
8. **Parity and release.** Run full free tests on both OSes, add platform capability tests, document intentional macOS-only/iOS behavior, and gate releases on the matrix.

## Proposed GitHub Actions matrix (not implemented)

Use one non-container job with a two-OS matrix and native default shells. Do not set Bash on Windows.

`bun run gen:skill-docs --host all` is a current, valid command: the package
script forwards arguments to `scripts/gen-skill-docs.ts`, whose host parser treats
`all` as every registered host. The matrix below is nevertheless **target-state,
not currently runnable on native Windows**. In particular, `bun run build` invokes
`bash scripts/build.sh`, and other package scripts still contain POSIX shell syntax.
Stage 3 must replace those Bash-dependent entry points with shell-neutral TypeScript
commands before this shared matrix can be enabled as written.

```yaml
jobs:
  portability:
    strategy:
      fail-fast: false
      matrix:
        os: [windows-latest, ubuntu-latest]
    runs-on: ${{ matrix.os }}
    steps:
      - uses: actions/checkout@v4
      - uses: oven-sh/setup-bun@v2
        with:
          bun-version: <pinned-version>
      - uses: actions/setup-node@v4
        with:
          node-version: <pinned-LTS>
      - run: bun install --frozen-lockfile
      - run: bun run gen:skill-docs --host all
      - run: bun run build
      - run: bun test <portable-test-entrypoint>
```

On Windows, GitHub Actions defaults `run` steps to PowerShell; on Ubuntu it defaults to Bash. The commands above must therefore be shell-neutral TypeScript/package entry points. Add separate OS-adapter jobs only for capabilities that cannot be meaningfully tested in the shared matrix (for example Xvfb, Keychain, or iOS).
