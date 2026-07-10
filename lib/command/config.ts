import * as fs from "fs";
import * as path from "path";
import { resolveGstackPathPolicy, type PathContext } from "../runtime/paths";

export type ConfigStatus = "valid" | "missing" | "unreadable" | "oversized" | "malformed" | "invalid" | "ambiguous";
export interface CommandConfig { telemetry: "off" | "anonymous" | "community"; proactive: boolean; auto_upgrade: boolean; explain_level: "default" | "terse"; codex_reviews: "enabled" | "disabled" }
export interface ConfigResult { status: ConfigStatus; file: string; source: "canonical" | "legacy" | "none"; values: CommandConfig; errors: string[] }

const MAX_CONFIG_BYTES = 64 * 1024;
const defaults: CommandConfig = { telemetry: "off", proactive: true, auto_upgrade: false, explain_level: "default", codex_reviews: "enabled" };
const domains: Record<keyof CommandConfig, readonly unknown[]> = { telemetry: ["off", "anonymous", "community"], proactive: [true, false], auto_upgrade: [true, false], explain_level: ["default", "terse"], codex_reviews: ["enabled", "disabled"] };
const forbidden = new Set(["__proto__", "prototype", "constructor"]);

function result(status: ConfigStatus, file: string, source: ConfigResult["source"], errors: string[], values = { ...defaults }): ConfigResult {
  return { status, file, source, values, errors };
}

/**
 * Reads gstack's deliberately limited config format: one flat document of
 * unquoted `key: scalar` entries, comments on their own line or after
 * whitespace, strict true/false booleans, and allowlisted enum strings.
 * It is not a general YAML parser.
 */
export function loadCommandConfig(context: PathContext = {}): ConfigResult {
  const policy = resolveGstackPathPolicy(context);
  const canonical = path.join(policy.config, "config.yaml");
  const legacy = path.join(policy.state, "config.yaml");
  const canonicalExists = fs.existsSync(canonical);
  const legacyExists = canonical !== legacy && fs.existsSync(legacy);
  if (canonicalExists && legacyExists) return result("ambiguous", canonical, "none", ["Both canonical and legacy configuration files exist; remove the ambiguity before continuing"]);
  const file = canonicalExists ? canonical : legacyExists ? legacy : canonical;
  const source: ConfigResult["source"] = canonicalExists ? "canonical" : legacyExists ? "legacy" : "none";
  if (source === "none") return result("missing", file, source, []);
  let stat: fs.Stats;
  let text: string;
  try {
    stat = fs.statSync(file);
    if (!stat.isFile()) return result("unreadable", file, source, ["Configuration path is not a regular file"]);
    if (stat.size > MAX_CONFIG_BYTES) return result("oversized", file, source, [`Configuration exceeds ${MAX_CONFIG_BYTES} byte limit`]);
    text = fs.readFileSync(file, "utf8");
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code ?? "UNKNOWN";
    return result("unreadable", file, source, [`Configuration could not be read (${code})`]);
  }
  const values = { ...defaults };
  const errors: string[] = [];
  const seen = new Set<keyof CommandConfig>();
  for (const [lineNo, line] of text.split(/\r?\n/).entries()) {
    const number = lineNo + 1;
    if (/\t|[\0\u0001-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(line)) { errors.push(`line ${number}: unsupported control character`); continue; }
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    if (/^\s/.test(line)) { errors.push(`line ${number}: nested or indented mappings are unsupported`); continue; }
    if (/^(---|\.\.\.)\s*$/.test(trimmed) || /^[!&*>|\[\]{},]/.test(trimmed) || /:\s*[>|]/.test(trimmed)) { errors.push(`line ${number}: unsupported configuration syntax`); continue; }
    const match = /^([A-Za-z0-9_@-]+):(?:\s+([^#]*?))?(?:\s+#.*)?$/.exec(trimmed);
    if (!match || match[2] === undefined || match[2].trim() === "") { errors.push(`line ${number}: malformed setting`); continue; }
    const key = match[1];
    const rawText = match[2].trim();
    if (forbidden.has(key)) { errors.push(`line ${number}: forbidden key`); continue; }
    if (/^['"]|['"]$/.test(rawText) || /[\[\]{}]|<<:|^[&*!]|:\s/.test(rawText)) { errors.push(`line ${number}: unsupported configuration syntax`); continue; }
    if (!(key in defaults)) continue; // Unknown legacy flat scalar keys are deliberately ignored.
    const typedKey = key as keyof CommandConfig;
    if (seen.has(typedKey)) { errors.push(`line ${number}: duplicate ${key}`); continue; }
    seen.add(typedKey);
    const raw: unknown = rawText === "true" ? true : rawText === "false" ? false : rawText;
    if (!domains[typedKey].includes(raw)) errors.push(`line ${number}: invalid ${key}`);
    else (values as unknown as Record<string, unknown>)[key] = raw;
  }
  if (errors.length) return result(errors.some((error) => error.includes("invalid ") || error.includes("duplicate") || error.includes("forbidden")) ? "invalid" : "malformed", file, source, errors, values);
  return result("valid", file, source, [], values);
}

export function redactedConfig(config: ConfigResult) {
  return { ...config, file: config.source === "none" ? "<canonical-config>/config.yaml" : `<${config.source}-config>/config.yaml`, environment: { GSTACK_STATE_ROOT: process.env.GSTACK_STATE_ROOT ? "<set>" : "<unset>", GSTACK_HOME: process.env.GSTACK_HOME ? "<set>" : "<unset>", GSTACK_STATE_DIR: process.env.GSTACK_STATE_DIR ? "<set>" : "<unset>", GSTACK_CONFIG_DIR: process.env.GSTACK_CONFIG_DIR ? "<set>" : "<unset>" } };
}
