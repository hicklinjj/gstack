import * as os from "os";
import { optionalEnv, type Environment } from "./environment";

export type OsFamily = "windows" | "linux" | "macos" | "other";

export function osFamily(platform: NodeJS.Platform = process.platform): OsFamily {
  if (platform === "win32") return "windows";
  if (platform === "linux") return "linux";
  if (platform === "darwin") return "macos";
  return "other";
}

export const isWindows = (platform: NodeJS.Platform = process.platform) => osFamily(platform) === "windows";
export const isLinux = (platform: NodeJS.Platform = process.platform) => osFamily(platform) === "linux";
export const isMacOS = (platform: NodeJS.Platform = process.platform) => osFamily(platform) === "macos";

export interface CapabilityCheck {
  name: string;
  supported: boolean;
  reasons: string[];
}

export interface CapabilityRequirement {
  name: string;
  platforms?: OsFamily[];
  environment?: string[];
  executables?: string[];
  runtime?: () => boolean;
}

export function checkCapability(
  requirement: CapabilityRequirement,
  options: {
    platform?: NodeJS.Platform;
    env?: Environment;
    executableExists?: (name: string) => boolean;
  } = {},
): CapabilityCheck {
  const platform = options.platform ?? process.platform;
  const env = options.env ?? process.env;
  const executableExists = options.executableExists ?? (() => false);
  const reasons: string[] = [];
  if (requirement.platforms && !requirement.platforms.includes(osFamily(platform))) reasons.push(`unsupported operating system: ${osFamily(platform)}`);
  for (const name of requirement.environment ?? []) if (!optionalEnv(name, env, {}, platform)) reasons.push(`missing environment variable: ${name}`);
  for (const name of requirement.executables ?? []) if (!executableExists(name)) reasons.push(`missing executable: ${name}`);
  if (requirement.runtime && !requirement.runtime()) reasons.push("required runtime feature is unavailable");
  return { name: requirement.name, supported: reasons.length === 0, reasons };
}

export function platformDiagnostic(capabilities: CapabilityCheck[] = [], platform: NodeJS.Platform = process.platform) {
  return {
    os: { family: osFamily(platform), platform, release: os.release() },
    architecture: { process: process.arch, machine: typeof os.machine === "function" ? os.machine() : process.arch },
    runtime: { name: typeof Bun !== "undefined" ? "bun" : "node", version: typeof Bun !== "undefined" ? Bun.version : process.version },
    capabilities,
  };
}
