import * as fs from "fs";
import * as path from "path";
import { optionalEnv, type Environment } from "./environment";

export type ExecutableKind = "native" | "command-wrapper" | "batch-file" | "powershell-script";
export type ExecutableLaunch =
  | { mode: "direct" }
  | { mode: "unsupported"; reason: string; requiredProcessor?: "cmd.exe" | "powershell" };

export type ExecutableDiscoveryResult =
  | { status: "found"; path: string; extension: string; source: "explicit" | "path"; kind: ExecutableKind; launch: ExecutableLaunch }
  | { status: "not-found"; searched: string[] }
  | { status: "error"; searched: string[]; errors: Array<{ path: string; code?: string; message: string }> };

export interface ExecutableDiscoveryOptions {
  platform?: NodeJS.Platform;
  env?: Environment;
  pathValue?: string;
  cwd?: string;
  allowPowerShellScripts?: boolean;
}

function cleanPathEntry(entry: string): string | null {
  const trimmed = entry.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 2) return trimmed.slice(1, -1);
  if (trimmed.includes('"')) return null;
  return trimmed;
}

function candidates(command: string, platform: NodeJS.Platform, env: Environment, allowPs: boolean): string[] {
  if (platform !== "win32") return [command];
  const suppliedExtension = path.win32.extname(command).toLowerCase();
  if (suppliedExtension) {
    if (suppliedExtension === ".ps1") return allowPs ? [command] : [];
    return [".com", ".exe", ".bat", ".cmd"].includes(suppliedExtension) ? [command] : [];
  }
  const raw = optionalEnv("PATHEXT", env, { trim: false }, platform) ?? ".COM;.EXE;.BAT;.CMD";
  const extensions = raw.split(";").map((ext) => ext.trim().toLowerCase()).filter(Boolean);
  const allowed = new Set([".com", ".exe", ".bat", ".cmd", ...(allowPs ? [".ps1"] : [])]);
  return extensions.filter((ext) => allowed.has(ext.startsWith(".") ? ext : `.${ext}`)).map((ext) => command + (ext.startsWith(".") ? ext : `.${ext}`));
}

function classify(candidate: string, platform: NodeJS.Platform): { kind: ExecutableKind; launch: ExecutableLaunch } {
  if (platform !== "win32") return { kind: "native", launch: { mode: "direct" } };
  const extension = path.win32.extname(candidate).toLowerCase();
  if (extension === ".cmd") return { kind: "command-wrapper", launch: { mode: "unsupported", requiredProcessor: "cmd.exe", reason: "Safe cmd.exe wrapper launching requires a dedicated quoting adapter; Stage 1 does not construct command strings" } };
  if (extension === ".bat") return { kind: "batch-file", launch: { mode: "unsupported", requiredProcessor: "cmd.exe", reason: "Safe cmd.exe batch launching requires a dedicated quoting adapter; Stage 1 does not construct command strings" } };
  if (extension === ".ps1") return { kind: "powershell-script", launch: { mode: "unsupported", requiredProcessor: "powershell", reason: "PowerShell script execution requires an explicit PowerShell adapter and execution-policy decision" } };
  return { kind: "native", launch: { mode: "direct" } };
}

export function discoverExecutable(command: string, options: ExecutableDiscoveryOptions = {}): ExecutableDiscoveryResult {
  const platform = options.platform ?? process.platform;
  const env = options.env ?? process.env;
  const pathApi = platform === "win32" ? path.win32 : path.posix;
  const explicit = pathApi.isAbsolute(command) || command.includes("/") || command.includes("\\");
  const pathValue = options.pathValue ?? optionalEnv("PATH", env, { trim: false, allowEmpty: true }, platform) ?? "";
  const directories = explicit ? [""] : pathValue.split(platform === "win32" ? ";" : ":").map(cleanPathEntry).filter((v): v is string => v !== null);
  const searched: string[] = [];
  const errors: Array<{ path: string; code?: string; message: string }> = [];
  for (const directory of directories) {
    for (const name of candidates(command, platform, env, options.allowPowerShellScripts ?? false)) {
      const candidate = explicit ? pathApi.resolve(options.cwd ?? process.cwd(), name) : pathApi.join(directory, name);
      searched.push(candidate);
      try {
        const stat = fs.statSync(candidate);
        if (!stat.isFile()) continue;
        if (platform !== "win32") fs.accessSync(candidate, fs.constants.X_OK);
        return { status: "found", path: candidate, extension: pathApi.extname(candidate).toLowerCase(), source: explicit ? "explicit" : "path", ...classify(candidate, platform) };
      } catch (error) {
        const e = error as NodeJS.ErrnoException;
        if (e.code !== "ENOENT" && e.code !== "ENOTDIR") errors.push({ path: candidate, code: e.code, message: e.message });
      }
    }
  }
  return errors.length ? { status: "error", searched, errors } : { status: "not-found", searched };
}
