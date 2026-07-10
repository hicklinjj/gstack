# ADR 0001: Cross-platform execution

- Status: Accepted
- Date: 2026-07-10

## Context

gstack grew around Claude Code and POSIX shell workflows. It now needs to generate and support skills for both Claude Code and OpenAI Codex. Native Windows must work without requiring Bash, Git Bash, or WSL, while Linux remains supported.

The repository currently mixes reusable TypeScript with Bash installers, command helpers, orchestration, Unix path conventions, process control, permission handling, and platform-specific browser integrations. Duplicating that business logic in PowerShell would create two implementations that drift.

## Decision

1. Native Windows and PowerShell are first-class targets.
2. Linux remains fully supported.
3. WSL may be supported as an optional Linux environment but is not part of the Windows baseline.
4. Core scripts, business logic, and orchestration are implemented in TypeScript.
5. Bash, PowerShell, and other shell-specific files are thin optional wrappers around shared TypeScript entry points.
6. Paths are resolved with cross-platform path and operating-system APIs, not string concatenation, shell expansion, or hardcoded separators.
7. Platform-specific behavior is isolated behind explicit adapters with a portable interface and platform-specific tests.

## Consequences

- Bun remains the initial TypeScript runtime, subject to Windows verification for each used API and compiled binary target.
- Install, build, state-path, process, permission, credential-store, browser-discovery, and URL-opening behavior will migrate incrementally to TypeScript entry points.
- Some capabilities need Windows, Linux, and macOS adapters rather than a single implementation.
- Existing Claude skills and the browser daemon are not redesigned by this decision; later stages will move their surrounding orchestration behind portable boundaries.
- CI must exercise native `windows-latest` PowerShell and `ubuntu-latest` jobs without using Bash to make the Windows lane pass.
