import * as os from "os";
import * as path from "path";
import * as fs from "fs";
import { optionalEnv, type Environment } from "./environment";

export interface PathContext {
  platform?: NodeJS.Platform;
  env?: Environment;
  osHome?: string;
  osTemp?: string;
  cwd?: string;
  allowCurrentDirectoryFallback?: boolean;
}

export type PersistentPathKind = "state" | "cache" | "config" | "logs" | "locks";

export class PathResolutionError extends Error {
  readonly code = "GSTACK_PATH_UNRESOLVED";
  constructor(public readonly kind: PersistentPathKind | "home" | "temporary", message: string) {
    super(message);
    this.name = "PathResolutionError";
  }
}

function ctx(input: PathContext = {}) {
  const platform = input.platform ?? process.platform;
  return {
    platform,
    env: input.env ?? process.env,
    home: input.osHome ?? (input as PathContext & { home?: string }).home ?? os.homedir(),
    temp: input.osTemp ?? (input as PathContext & { temp?: string }).temp ?? os.tmpdir(),
    cwd: input.cwd ?? process.cwd(),
    allowCurrentDirectoryFallback: input.allowCurrentDirectoryFallback ?? false,
    path: platform === "win32" ? path.win32 : path.posix,
  };
}

function envValue(name: string, context: ReturnType<typeof ctx>): string | undefined {
  return optionalEnv(name, context.env, {}, context.platform);
}

function explicitEnv(name: string, c: ReturnType<typeof ctx>): string | undefined {
  const matches = Object.keys(c.env).filter((key) => c.platform === "win32" ? key.toLowerCase() === name.toLowerCase() : key === name).sort();
  if (matches.length === 0) return undefined;
  const values = matches.map((key) => c.env[key]);
  const distinct = new Set(values);
  if (distinct.size > 1) throw new PathResolutionError("state", `Conflicting case variants of ${name}`);
  return values[0];
}

function absoluteOverride(name: string, kind: PersistentPathKind, c: ReturnType<typeof ctx>): string | null {
  const raw = explicitEnv(name, c);
  if (raw === undefined) return null;
  const value = raw.trim();
  if (!value) throw new PathResolutionError(kind, `${name} must not be empty`);
  if (!c.path.isAbsolute(value) || /^[A-Za-z]:[^\\/]/.test(value)) throw new PathResolutionError(kind, `${name} must be an absolute path`);
  return c.path.normalize(value);
}

export function userHome(input: PathContext = {}): string | null {
  const c = ctx(input);
  if (c.platform === "win32") {
    const profile = envValue("USERPROFILE", c);
    if (profile) return c.path.normalize(profile);
    const drive = envValue("HOMEDRIVE", c);
    const homePath = envValue("HOMEPATH", c);
    if (drive && homePath) return c.path.normalize(`${drive}${homePath}`);
  } else {
    const home = envValue("HOME", c);
    if (home) return c.path.normalize(home);
  }
  return c.home && c.home.trim() ? c.path.normalize(c.home) : null;
}

export function temporaryDirectory(input: PathContext = {}): string {
  const c = ctx(input);
  if (!c.temp?.trim() || !c.path.isAbsolute(c.temp)) {
    throw new PathResolutionError("temporary", "Operating-system temporary directory is empty or not absolute");
  }
  return c.path.normalize(c.temp);
}

function persistentFallback(kind: PersistentPathKind, c: ReturnType<typeof ctx>, ...parts: string[]): string {
  const home = userHome(c);
  if (home) return c.path.join(home, ...parts);
  if (c.allowCurrentDirectoryFallback) return c.path.join(c.cwd, ...parts);
  throw new PathResolutionError(kind, `Cannot resolve gstack ${kind} directory: no explicit override, OS application-data directory, or user home is available`);
}

export function gstackStateDirectory(input: PathContext = {}): string {
  const c = ctx(input);
  const override = absoluteOverride("GSTACK_STATE_ROOT", "state", c) ?? absoluteOverride("GSTACK_HOME", "state", c) ?? absoluteOverride("GSTACK_STATE_DIR", "state", c);
  if (override) return c.path.normalize(override);
  if (c.platform === "win32") {
    const local = envValue("LOCALAPPDATA", c);
    return local ? c.path.join(local, "gstack", "state") : persistentFallback("state", c, "AppData", "Local", "gstack", "state");
  }
  const xdg = envValue("XDG_STATE_HOME", c);
  return xdg ? c.path.join(xdg, "gstack") : persistentFallback("state", c, ".local", "state", "gstack");
}

export function stateOverrideDiagnostics(input: PathContext = {}): string[] {
  const c = ctx(input);
  const names = ["GSTACK_STATE_ROOT", "GSTACK_HOME", "GSTACK_STATE_DIR"] as const;
  const set = names.filter((name) => explicitEnv(name, c) !== undefined);
  if (set.length < 2) return [];
  const normalized = set.map((name) => absoluteOverride(name, "state", c));
  return new Set(normalized).size > 1
    ? [`Conflicting state overrides are set; using ${set[0]} by documented precedence (${set.slice(1).join(", ")} ignored)`]
    : [];
}

export function gstackCacheDirectory(input: PathContext = {}): string {
  const c = ctx(input);
  const override = absoluteOverride("GSTACK_CACHE_DIR", "cache", c);
  if (override) return c.path.normalize(override);
  if (c.platform === "win32") {
    const local = envValue("LOCALAPPDATA", c);
    return local ? c.path.join(local, "gstack", "cache") : persistentFallback("cache", c, "AppData", "Local", "gstack", "cache");
  }
  const xdg = envValue("XDG_CACHE_HOME", c);
  return xdg ? c.path.join(xdg, "gstack") : persistentFallback("cache", c, ".cache", "gstack");
}

export function gstackConfigDirectory(input: PathContext = {}): string {
  const c = ctx(input);
  const override = absoluteOverride("GSTACK_CONFIG_DIR", "config", c);
  if (override) return c.path.normalize(override);
  if (c.platform === "win32") {
    const roaming = envValue("APPDATA", c);
    return roaming ? c.path.join(roaming, "gstack") : persistentFallback("config", c, "AppData", "Roaming", "gstack");
  }
  const xdg = envValue("XDG_CONFIG_HOME", c);
  return xdg ? c.path.join(xdg, "gstack") : persistentFallback("config", c, ".config", "gstack");
}

export function gstackLogsDirectory(input: PathContext = {}): string { const c = ctx(input); return absoluteOverride("GSTACK_LOG_DIR", "logs", c) ?? c.path.join(gstackStateDirectory(c), "logs"); }
export function gstackLocksDirectory(input: PathContext = {}): string { const c = ctx(input); return absoluteOverride("GSTACK_LOCK_DIR", "locks", c) ?? c.path.join(gstackStateDirectory(c), "locks"); }
export function gstackTemporaryWorkingDirectory(input: PathContext = {}): string { const c = ctx(input); const raw = explicitEnv("GSTACK_TMP_DIR", c); if (raw !== undefined) { const value = raw.trim(); if (!value || !c.path.isAbsolute(value)) throw new PathResolutionError("temporary", "GSTACK_TMP_DIR must be a non-empty absolute path"); return c.path.normalize(value); } return c.path.join(temporaryDirectory(c), "gstack"); }

/** Legacy Claude plan-mode compatibility only. Never use this for generic gstack state. */
export function claudePlanModeDirectory(input: PathContext = {}): string { const c = ctx(input); const raw = explicitEnv("GSTACK_PLAN_DIR", c) ?? explicitEnv("CLAUDE_PLANS_DIR", c); if (raw !== undefined) { const value = raw.trim(); if (!value || !c.path.isAbsolute(value)) throw new PathResolutionError("state", "Claude plan directory override must be a non-empty absolute path"); return c.path.normalize(value); } const home = userHome(c); if (!home) throw new PathResolutionError("state", "Cannot resolve Claude plan-mode compatibility directory without an override or user home"); return c.path.join(home, ".claude", "plans"); }

export interface GstackPathPolicy { state: string; cache: string; config: string; logs: string; locks: string; temporary: string; projects: string; sessions: string; browser: string; installer: string; diagnostics: string[] }
export function resolveGstackPathPolicy(input: PathContext = {}): GstackPathPolicy { const c = ctx(input); const state = gstackStateDirectory(c); return { state, cache: gstackCacheDirectory(c), config: gstackConfigDirectory(c), logs: gstackLogsDirectory(c), locks: gstackLocksDirectory(c), temporary: gstackTemporaryWorkingDirectory(c), projects: c.path.join(state, "projects"), sessions: c.path.join(state, "sessions"), browser: c.path.join(state, "browser"), installer: c.path.join(state, "installer"), diagnostics: stateOverrideDiagnostics(c) }; }

/**
 * Read-only compatibility discovery for state created by the legacy Claude
 * plugin wrapper. This never selects a location for new state: it returns a
 * path only when the guarded host variables identify gstack and it already exists.
 */
export function findExistingLegacyClaudeStateDirectory(
  input: PathContext = {},
  exists: (candidate: string) => boolean = fs.existsSync,
): string | null {
  const c = ctx(input);
  const data = envValue("CLAUDE_PLUGIN_DATA", c);
  const root = envValue("CLAUDE_PLUGIN_ROOT", c);
  if (!data || !root?.toLowerCase().includes("gstack")) return null;
  const candidate = c.path.normalize(data);
  return exists(candidate) ? candidate : null;
}

export function projectStatePath(projectId: string, input: PathContext = {}, ...parts: string[]): string {
  if (!projectId || projectId === "." || projectId === ".." || /[\\/\0]/.test(projectId)) {
    throw new Error("projectId must be a non-empty single path segment");
  }
  const c = ctx(input);
  return c.path.join(gstackStateDirectory(c), "projects", projectId, ...parts);
}

export function expandHomeTilde(value: string, input: PathContext = {}): string {
  if (value !== "~" && !value.startsWith("~/") && !value.startsWith("~\\")) return value;
  const home = userHome(input);
  if (!home) throw new Error("Cannot expand '~': user home directory is unavailable");
  if (value === "~") return home;
  const c = ctx(input);
  return c.path.join(home, value.slice(2));
}
