# Portable installer

The canonical Stage 3 installer is shell-neutral and runs through Bun:

```text
bun run install:gstack -- --host claude --scope user --mode auto --dry-run
bun run install:gstack -- --host codex --scope project --project-root /absolute/project --mode copy
bun run install:gstack -- --host all --scope user --mode copy
```

Run `--validate`, `--repair`, or `bun run uninstall:gstack -- ...` for managed
installations. Repair requires an explicit host. Uninstall requires an explicit
host plus either an explicit scope or target root. Add `--json` for
machine-readable output. Unknown, duplicate, contradictory, relative-override,
and ambiguous project arguments fail before planning.

## Hosts and scopes

Claude user installs target `~/.claude/skills`; project installs target
`<project>/.claude/skills`. Codex user installs target `~/.codex/skills`;
project installs target `<project>/.agents/skills`. Codex installs generated
`.agents/skills/<skill>` output, including `agents/openai.yaml`, plus the
minimal `gstack` runtime asset tree. Claude installs source-format skills and
the same runtime root. Host CLIs are not required for static installation.

`--source-root` and `--target-root` are advanced development and isolated-test
options, not ordinary end-user switches. They must be non-empty absolute paths.
Filesystem roots and overlapping source/target trees are rejected. `--target-root`
supports one explicit host at a time. Dry-run reports both effective roots.

## Modes and Windows behavior

Copy mode is portable and preserves binary content. Each destination file is
prepared beside the destination and swapped into place; an existing file is
kept in a transaction directory until the complete host plan and manifest write
succeed. On failure, prior files and the prior manifest are restored and new
managed files are removed. Link mode uses file symlinks on POSIX environments. Native Windows automatic
mode explicitly reports its fallback to copy. Explicit Windows link mode fails
as unsupported rather than assuming Developer Mode, privileges, junction
semantics, or filesystem support.

## Ownership and safety

Each host root contains `.gstack-install.<host>.json`, a versioned manifest of
normalized relative owned paths, hashes, mode, scope, version, and (for link
mode) source repository. The manifest is written atomically. Traversal,
absolute/drive/UNC manifest entries, duplicate or colliding paths, invalid
hashes/modes/kinds, unknown fields, manifest self-ownership, and targets outside
the selected root are rejected. Existing parent links or junctions that could
redirect writes or removals are rejected; a manifest-owned link itself may be
unlinked without following its target.
Upgrade and repair remove stale files only when an earlier valid manifest proves
ownership. Validate reports missing or modified owned files. Uninstall removes
only manifest-owned files and empty installer-created descendants; unknown user
files and the host configuration root are preserved.

Dry-run uses the exact same plan as apply without mutations. Upgrade refuses to
overwrite modified copied files. Repair restores them and reports validation
conflicts. Uninstall preserves modified copied files and reports each preserved
path. Missing manifests fail repair and uninstall closed. Linked entries are
unlinked as links and are never content-hashed.

## Legacy setup and limitations

For static Claude/Codex skill installation, `install:gstack` is the single
canonical installer. The root `setup` script remains the **legacy compatibility
installer** only when its additional behavior is needed. It still
owns historical Bash migrations, optional font/browser setup, prefix switching,
build/prerequisite work, version markers, gbrain detection, and consent-based
Claude settings/hooks. The portable
installer does not execute historical shell migrations or mutate Claude
`settings.json`; it reports only managed static installation behavior. Re-run
legacy `setup` when one of those deferred capabilities is required.

macOS paths follow the POSIX policy but were not verified during this Windows
Stage 3 pass. Windows directory-junction development mode and migration of
manifest-less modified legacy installs remain deferred.
