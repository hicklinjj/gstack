export type Environment = Record<string, string | undefined>;

export interface EnvironmentReadOptions {
  allowEmpty?: boolean;
  trim?: boolean;
}

function findKey(env: Environment, name: string, platform: NodeJS.Platform): string | undefined {
  if (platform !== "win32") return Object.prototype.hasOwnProperty.call(env, name) ? name : undefined;
  const lower = name.toLowerCase();
  return Object.keys(env).find((key) => key.toLowerCase() === lower);
}

export function optionalEnv(
  name: string,
  env: Environment = process.env,
  options: EnvironmentReadOptions = {},
  platform: NodeJS.Platform = process.platform,
): string | undefined {
  const key = findKey(env, name, platform);
  if (key === undefined) return undefined;
  const raw = env[key];
  if (raw === undefined) return undefined;
  const value = options.trim === false ? raw : raw.trim();
  return value.length > 0 || options.allowEmpty ? value : undefined;
}

export function requiredEnv(
  name: string,
  env: Environment = process.env,
  options: EnvironmentReadOptions = {},
  platform: NodeJS.Platform = process.platform,
): string {
  const value = optionalEnv(name, env, options, platform);
  if (value === undefined) throw new Error(`Required environment variable ${name} is missing${options.allowEmpty ? "" : " or empty"}`);
  return value;
}

export function mergeEnv(
  base: Environment,
  overrides: Environment,
  platform: NodeJS.Platform = process.platform,
): Environment {
  const result: Environment = {};
  for (const [key, value] of Object.entries(base)) {
    if (platform === "win32") {
      for (const existing of Object.keys(result)) if (existing.toLowerCase() === key.toLowerCase()) delete result[existing];
    }
    result[key] = value;
  }
  for (const [key, value] of Object.entries(overrides)) {
    if (platform === "win32") {
      for (const existing of Object.keys(result)) if (existing.toLowerCase() === key.toLowerCase()) delete result[existing];
    }
    if (value === undefined) delete result[key];
    else result[key] = value;
  }
  return result;
}

const SENSITIVE_KEY = /(token|secret|password|passwd|credential|private[_-]?key|api[_-]?key|auth)/i;

export function redactEnv(
  env: Environment,
  extraSensitiveKeys: readonly string[] = [],
  replacement = "<redacted>",
): Environment {
  const extras = new Set(extraSensitiveKeys.map((key) => key.toLowerCase()));
  return Object.fromEntries(Object.entries(env).map(([key, value]) => [
    key,
    SENSITIVE_KEY.test(key) || extras.has(key.toLowerCase()) ? replacement : value,
  ]));
}
