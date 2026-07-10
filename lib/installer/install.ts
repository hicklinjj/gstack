import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { createHash, randomBytes } from "crypto";
import { adapters } from "./host";
import type { ApplyOptions, InstallManifest, InstallPlan, InstallRequest, InstallResult, OwnedEntry, PlanOperation } from "./types";

const MANIFEST_FIELDS = new Set(["schemaVersion", "host", "scope", "mode", "gstackVersion", "sourceRoot", "installedAt", "entries"]);
const ENTRY_FIELDS = new Set(["path", "kind", "sha256"]);
const HASH = /^[a-f0-9]{64}$/;
const digest = (file: string) => createHash("sha256").update(fs.readFileSync(file)).digest("hex");
const manifestPath = (root: string, host: string) => path.join(root, `.gstack-install.${host}.json`);

export function safeRelative(value: unknown): string {
  if (typeof value !== "string") throw new Error("Manifest path must be a string");
  const normalized = value.replaceAll("\\", "/");
  if (!normalized || normalized === "." || normalized.startsWith("/") || normalized.startsWith("//") || /^[A-Za-z]:/.test(normalized) || normalized.includes("//") || normalized.endsWith("/") || normalized.split("/").some(part => part === "." || part === ".." || part === "")) throw new Error(`Unsafe relative path: ${value}`);
  return normalized;
}
function inside(root: string, candidate: string): boolean { const rel = path.relative(path.resolve(root), path.resolve(candidate)); return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel)); }
function assertSafeRoot(root: string): void { const parsed = path.parse(root); if (path.resolve(root) === path.resolve(parsed.root)) throw new Error(`Filesystem root is not a valid installation target: ${root}`); if (fs.lstatSync(root, { throwIfNoEntry: false })?.isSymbolicLink()) throw new Error(`Installation root cannot be a link or junction: ${root}`); }
function assertSafeExistingPath(root: string, target: string, allowTargetLink = false): void {
  if (!inside(root, target)) throw new Error(`Path escapes installation root: ${target}`);
  const relative = path.relative(root, target); let cursor = root;
  for (const part of relative.split(path.sep).filter(Boolean)) {
    cursor = path.join(cursor, part); const stat = fs.lstatSync(cursor, { throwIfNoEntry: false }); if (!stat) break;
    if (stat.isSymbolicLink() && !(allowTargetLink && cursor === target)) throw new Error(`Link or junction redirects an installer path: ${cursor}`);
  }
  const existing = fs.existsSync(target) ? target : path.dirname(target);
  if (fs.existsSync(existing) && !inside(fs.realpathSync(root), fs.realpathSync(existing))) throw new Error(`Resolved path escapes installation root: ${target}`);
}
function validateManifest(value: unknown, expectedHost: string, expectedScope: string, file: string, platform: NodeJS.Platform): InstallManifest {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(`Malformed manifest: ${file}`); const record = value as Record<string, unknown>;
  for (const key of Object.keys(record)) if (!MANIFEST_FIELDS.has(key)) throw new Error(`Unknown manifest field: ${key}`);
  if (record.schemaVersion !== 1) throw new Error(`Unsupported manifest schema: ${String(record.schemaVersion)}`);
  if (record.host !== expectedHost || record.scope !== expectedScope) throw new Error(`Manifest host or scope does not match request`);
  if (record.mode !== "copy" && record.mode !== "link") throw new Error(`Invalid manifest mode`);
  if (typeof record.gstackVersion !== "string" || typeof record.installedAt !== "string" || !Array.isArray(record.entries)) throw new Error(`Malformed manifest: ${file}`);
  if (record.mode === "link" && (typeof record.sourceRoot !== "string" || !path.isAbsolute(record.sourceRoot))) throw new Error("Link manifest requires an absolute sourceRoot");
  if (record.mode === "copy" && record.sourceRoot !== undefined) throw new Error("Copy manifest cannot contain sourceRoot");
  const seen = new Set<string>(); const entries: OwnedEntry[] = [];
  for (const raw of record.entries) { if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("Malformed manifest entry"); const entry = raw as Record<string, unknown>; for (const key of Object.keys(entry)) if (!ENTRY_FIELDS.has(key)) throw new Error(`Unknown manifest entry field: ${key}`); const rel = safeRelative(entry.path); if (rel === path.basename(file)) throw new Error("Manifest cannot own itself"); const collision = platform === "win32" ? rel.toLowerCase() : rel; if (seen.has(collision)) throw new Error(`Duplicate manifest path: ${rel}`); seen.add(collision); if (entry.kind !== "file" && entry.kind !== "link") throw new Error(`Invalid manifest entry kind: ${rel}`); if (entry.kind === "file" && (typeof entry.sha256 !== "string" || !HASH.test(entry.sha256))) throw new Error(`Invalid manifest hash: ${rel}`); if (entry.kind === "link" && entry.sha256 !== undefined) throw new Error(`Linked entry cannot have a hash: ${rel}`); entries.push({ path: rel, kind: entry.kind, ...(entry.sha256 ? { sha256: entry.sha256 as string } : {}) }); }
  return { ...(record as unknown as InstallManifest), entries };
}
function readManifest(root: string, host: string, scope: string, platform: NodeJS.Platform): InstallManifest | null { const file = manifestPath(root, host); if (!fs.existsSync(file)) return null; return validateManifest(JSON.parse(fs.readFileSync(file, "utf8")), host, scope, file, platform); }
function pathsOverlap(a: string, b: string): boolean { return inside(a, b) || inside(b, a); }
function sourceEntries(request: InstallRequest, root: string, host: "claude" | "codex") { const sourceRoot = path.resolve(request.sourceRoot); if (!path.isAbsolute(request.sourceRoot)) throw new Error("Source root must be absolute"); if (!fs.existsSync(sourceRoot) || !fs.statSync(sourceRoot).isDirectory()) throw new Error(`Source root is unavailable: ${sourceRoot}`); if (pathsOverlap(sourceRoot, root)) throw new Error("Source and target roots must not overlap"); const entries = adapters[host].sourceEntries(sourceRoot); const destinations = new Set<string>(); for (const entry of entries) { const real = fs.realpathSync(entry.source); if (!inside(fs.realpathSync(sourceRoot), real)) throw new Error(`Source entry escapes source root: ${entry.source}`); const rel = safeRelative(entry.relative); if (rel.startsWith(".gstack-install.")) throw new Error(`Source maps to a reserved installer path: ${rel}`); const key = (request.platform ?? process.platform) === "win32" ? rel.toLowerCase() : rel; if (destinations.has(key)) throw new Error(`Duplicate source destination: ${rel}`); destinations.add(key); } return entries; }

export function createInstallPlans(request: InstallRequest): InstallPlan[] {
  if (!request.hosts.length || new Set(request.hosts).size !== request.hosts.length) throw new Error("At least one unique host is required");
  return request.hosts.map(host => { const platform = request.platform ?? process.platform; const root = path.resolve(adapters[host].targetRoot(request)); assertSafeRoot(root); const old = readManifest(root, host, request.scope, platform); if ((request.action === "repair" || request.action === "uninstall") && !old) throw new Error(`${request.action} requires a valid installation manifest for ${host}`); const warnings: string[] = []; let effectiveMode: "copy" | "link" = request.mode === "copy" ? "copy" : "link"; if (effectiveMode === "link" && platform === "win32") { if (request.mode === "link") throw new Error("Link mode is unavailable on Windows; use --mode copy or auto"); effectiveMode = "copy"; warnings.push("Link capability unavailable; automatic mode selected and recorded copy mode"); } const operations: PlanOperation[] = []; const entries: OwnedEntry[] = []; const wanted = new Set<string>(); if (request.action === "install" || request.action === "repair") { operations.push({ kind: "mkdir", path: root }); for (const source of sourceEntries(request, root, host)) { const rel = safeRelative(source.relative); const destination = path.join(root, ...rel.split("/")); assertSafeExistingPath(root, destination); const previous = old?.entries.find(entry => (platform === "win32" ? entry.path.toLowerCase() === rel.toLowerCase() : entry.path === rel)); const exists = fs.existsSync(destination) || fs.lstatSync(destination, { throwIfNoEntry: false })?.isSymbolicLink(); if (exists && !previous) throw new Error(`Unowned destination already exists: ${rel}. Manifest-less legacy ownership is ambiguous.`); if (request.action === "install" && exists && previous?.kind === "file" && previous.sha256 && digest(destination) !== previous.sha256) throw new Error(`Modified owned file: ${rel}. Use --repair to authorize replacement.`); wanted.add(platform === "win32" ? rel.toLowerCase() : rel); operations.push({ kind: effectiveMode, source: path.resolve(source.source), path: destination }); entries.push({ path: rel, kind: effectiveMode === "copy" ? "file" : "link", ...(effectiveMode === "copy" ? { sha256: digest(source.source) } : {}) }); } }
    for (const entry of old?.entries ?? []) { const destination = path.join(root, ...entry.path.split("/")); assertSafeExistingPath(root, destination, entry.kind === "link"); const key = platform === "win32" ? entry.path.toLowerCase() : entry.path; const stale = (request.action === "install" || request.action === "repair") && !wanted.has(key); if (request.action === "uninstall" || stale) { if (entry.kind === "file" && fs.existsSync(destination) && entry.sha256 && digest(destination) !== entry.sha256) { operations.push({ kind: "preserve", path: destination, reason: `modified managed file preserved during ${request.action}` }); warnings.push(`Preserved modified file: ${entry.path}`); } else operations.push({ kind: "remove", path: destination, reason: request.action === "uninstall" ? "uninstall" : "stale" }); } }
    const vf = path.join(request.sourceRoot, "VERSION"); const manifest: InstallManifest = { schemaVersion: 1, host, scope: request.scope, mode: effectiveMode, gstackVersion: fs.existsSync(vf) ? fs.readFileSync(vf, "utf8").trim() : old?.gstackVersion ?? "unknown", sourceRoot: effectiveMode === "link" ? path.resolve(request.sourceRoot) : undefined, installedAt: new Date().toISOString(), entries };
    if (request.action === "install" || request.action === "repair") operations.push({ kind: "manifest", path: manifestPath(root, host) }); if (request.action === "uninstall") operations.push({ kind: "remove", path: manifestPath(root, host), reason: "uninstall" }); return { request, root, host, effectiveMode, operations, warnings, manifest }; });
}

export function applyInstallPlans(plans: InstallPlan[], options: ApplyOptions = {}): InstallResult {
  const result: InstallResult = { ok: true, action: plans[0]?.request.action ?? "install", plans, applied: 0, warnings: plans.flatMap(p => p.warnings), errors: [] }; let index = 0;
  for (const plan of plans) {
    if (plan.request.dryRun || plan.request.action === "validate") continue;
    const rootExisted = fs.existsSync(plan.root); if (!rootExisted) fs.mkdirSync(plan.root, { recursive: true });
    const transaction = fs.mkdtempSync(path.join(plan.root, ".gstack-transaction-")); const undo: Array<() => void> = [];
    try {
      for (const op of plan.operations) {
        options.failBefore?.(op, index);
        if (op.kind !== "mkdir" && op.kind !== "preserve") {
          assertSafeExistingPath(plan.root, op.path, op.kind === "remove");
          const existed = fs.existsSync(op.path) || fs.lstatSync(op.path, { throwIfNoEntry: false })?.isSymbolicLink(); const backup = path.join(transaction, String(index));
          if (existed) { fs.mkdirSync(path.dirname(backup), { recursive: true }); fs.renameSync(op.path, backup); undo.push(() => { fs.rmSync(op.path, { recursive: true, force: true }); fs.mkdirSync(path.dirname(op.path), { recursive: true }); fs.renameSync(backup, op.path); }); }
          else undo.push(() => fs.rmSync(op.path, { recursive: true, force: true }));
          if (op.kind === "copy") { fs.mkdirSync(path.dirname(op.path), { recursive: true }); fs.copyFileSync(op.source, op.path); }
          else if (op.kind === "link") { if (!path.isAbsolute(op.source)) throw new Error("Link source must be absolute"); fs.mkdirSync(path.dirname(op.path), { recursive: true }); fs.symlinkSync(op.source, op.path, "file"); }
          else if (op.kind === "manifest") { const temp = `${op.path}.${randomBytes(6).toString("hex")}.tmp`; try { fs.writeFileSync(temp, JSON.stringify(plan.manifest, null, 2) + "\n"); options.failManifestAfterTemporaryWrite?.(); fs.renameSync(temp, op.path); } catch (error) { fs.rmSync(temp, { force: true }); throw error; } }
        }
        result.applied++; options.failAfter?.(op, index); index++;
      }
      fs.rmSync(transaction, { recursive: true, force: true });
    } catch (error) {
      for (const restore of undo.reverse()) { try { restore(); } catch { /* original error remains primary */ } }
      fs.rmSync(transaction, { recursive: true, force: true }); if (!rootExisted) { try { fs.rmdirSync(plan.root); } catch { /* preserve non-empty user state */ } }
      result.ok = false; result.errors.push(error instanceof Error ? error.message : String(error)); break;
    }
  }
  return result;
}
export function validateInstall(plan: InstallPlan): string[] { const errors: string[] = []; let manifest: InstallManifest | null; try { manifest = readManifest(plan.root, plan.host, plan.request.scope, plan.request.platform ?? process.platform); } catch (error) { return [error instanceof Error ? error.message : String(error)]; } if (!manifest) return ["Installation manifest is missing"]; for (const entry of manifest.entries) { const target = path.join(plan.root, ...entry.path.split("/")); try { assertSafeExistingPath(plan.root, target, entry.kind === "link"); } catch (error) { errors.push(error instanceof Error ? error.message : String(error)); continue; } if (!fs.existsSync(target) && !fs.lstatSync(target, { throwIfNoEntry: false })?.isSymbolicLink()) errors.push(`Missing owned file: ${entry.path}`); else if (entry.kind === "file" && entry.sha256 && digest(target) !== entry.sha256) errors.push(`Modified owned file: ${entry.path}`); } return errors; }
