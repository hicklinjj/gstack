#!/usr/bin/env bun
import * as path from "path";
import { applyInstallPlans, createInstallPlans, validateInstall } from "../lib/installer/install";
import type { InstallMode, InstallerAction, InstallerHost, InstallScope } from "../lib/installer/types";

function fail(message: string, code = 2): never { if (process.argv.includes("--json")) console.log(JSON.stringify({ ok: false, errors: [message] })); else console.error(`gstack installer: ${message}`); process.exit(code); }
const args = process.argv.slice(2);
const valued = new Set(["--host", "--scope", "--mode", "--source-root", "--project-root", "--target-root"]);
const known = new Set([...valued, "--dry-run", "--json", "--repair", "--validate", "--uninstall", "--help"]);
const occurrences = (name: string) => args.filter(arg => arg === name).length;
const value = (name: string) => { const i = args.indexOf(name); return i < 0 ? undefined : args[i + 1]; };
for (let i = 0; i < args.length; i++) { if (!known.has(args[i])) fail(`unknown option ${args[i]}`); if (valued.has(args[i])) { if (occurrences(args[i]) > 1) fail(`duplicate option ${args[i]}`); if (!args[i + 1] || args[i + 1].startsWith("--")) fail(`${args[i]} requires a non-empty value`); i++; } }
if (args.includes("--help")) { console.log("Usage: bun run install:gstack -- --host claude|codex|all [--scope user|project] [--mode auto|copy|link] [--dry-run] [--repair|--validate|--uninstall]"); process.exit(0); }
const hostExplicit = occurrences("--host") === 1; const scopeExplicit = occurrences("--scope") === 1; const targetExplicit = occurrences("--target-root") === 1;
const hostArg = value("--host") ?? "claude"; if (!["claude", "codex", "all"].includes(hostArg)) fail("--host must be claude, codex, or all");
const scope = (value("--scope") ?? "user") as InstallScope; if (!["user", "project"].includes(scope)) fail("--scope must be user or project");
const mode = (value("--mode") ?? "auto") as InstallMode; if (!["auto", "copy", "link"].includes(mode)) fail("--mode must be auto, copy, or link");
const operationFlags = ["--repair", "--validate", "--uninstall"].filter(flag => args.includes(flag)); if (operationFlags.length > 1) fail("choose only one operation");
const action: InstallerAction = args.includes("--uninstall") ? "uninstall" : args.includes("--validate") ? "validate" : args.includes("--repair") ? "repair" : "install";
if ((action === "uninstall" || action === "repair") && !hostExplicit) fail(`${action} requires an explicit --host`);
if (action === "uninstall" && !scopeExplicit && !targetExplicit) fail("uninstall requires an explicit --scope or --target-root");
if (scope === "project" && !value("--project-root") && !targetExplicit) fail("project scope requires --project-root or --target-root");
for (const option of ["--source-root", "--project-root", "--target-root"]) { const raw = value(option); if (raw !== undefined && !path.isAbsolute(raw)) fail(`${option} must be absolute`); }
if (hostArg === "all" && targetExplicit) fail("--target-root supports exactly one explicit host");
try {
  const plans = createInstallPlans({ action, hosts: (hostArg === "all" ? ["claude", "codex"] : [hostArg]) as InstallerHost[], scope, mode, sourceRoot: value("--source-root") ?? path.resolve(import.meta.dir, ".."), projectRoot: value("--project-root"), targetRoot: value("--target-root"), dryRun: args.includes("--dry-run"), json: args.includes("--json") });
  const errors = action === "validate" ? plans.flatMap(plan => validateInstall(plan).map(error => `${plan.host}: ${error}`)) : [];
  const result = action === "validate" ? { ok: errors.length === 0, action, plans, applied: 0, warnings: [], errors } : applyInstallPlans(plans);
  if (args.includes("--json")) console.log(JSON.stringify(result, null, 2)); else { for (const plan of plans) console.log(`${plan.host}: ${action} ${plan.request.dryRun ? "plan" : "at"} ${plan.root} (${plan.effectiveMode})`); for (const warning of result.warnings) console.log(`warning: ${warning}`); for (const error of result.errors) console.error(`error: ${error}`); }
  process.exit(result.ok ? 0 : action === "validate" ? 2 : 3);
} catch (error) { fail(error instanceof Error ? error.message : String(error), action === "install" || action === "validate" ? 2 : 3); }
