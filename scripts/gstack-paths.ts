#!/usr/bin/env bun
import { claudePlanModeDirectory, resolveGstackPathPolicy } from "../lib/runtime/paths";
import { bashDataLiteral } from "../lib/command/shell";

type Mode = "human" | "json" | "shell" | "get" | "help";
function fail(message: string): never { process.stderr.write(`${message}\n`); process.exit(2); }
function parse(args: string[]): { mode: Mode; key?: string } {
  let mode: Mode = "human"; let key: string | undefined;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "--help") { if (args.length !== 1) fail("--help cannot be combined with other options"); return { mode: "help" }; }
    if (arg === "--json" || arg === "--shell") { if (mode !== "human") fail("Output modes may be specified only once"); mode = arg === "--json" ? "json" : "shell"; continue; }
    if (arg === "--get") { if (mode !== "human") fail("--get cannot be combined with another output mode"); if (i + 1 >= args.length || args[i + 1].startsWith("--")) fail("--get requires a key"); mode = "get"; key = args[++i]; continue; }
    fail(`Unknown option: ${arg}`);
  }
  return { mode, key };
}
try {
  const request = parse(process.argv.slice(2));
  if (request.mode === "help") { process.stdout.write("Usage: gstack-paths [--json | --shell | --get KEY]\n"); process.exit(0); }
  const policy = resolveGstackPathPolicy();
  const publicPaths: Record<string, string> = Object.fromEntries(Object.entries(policy).filter((entry): entry is [string, string] => typeof entry[1] === "string"));
  if (request.mode === "get") {
    const compatibility = request.key === "PLAN_ROOT" ? claudePlanModeDirectory() : undefined;
    const value = request.key === "GSTACK_STATE_ROOT" ? policy.state : request.key === "TMP_ROOT" ? policy.temporary : compatibility ?? (request.key ? publicPaths[request.key] : undefined);
    if (value === undefined) fail(`Unknown path key: ${request.key ?? ""}`);
    process.stdout.write(`${value}\n`);
  } else if (request.mode === "shell") {
    const aliases = { GSTACK_STATE_ROOT: policy.state, PLAN_ROOT: claudePlanModeDirectory(), TMP_ROOT: policy.temporary } as const;
    const output = Object.entries(aliases).map(([name, value]) => bashDataLiteral(name, value)).join("\n");
    process.stdout.write(`${output}\n`);
  } else if (request.mode === "json") process.stdout.write(`${JSON.stringify(policy, null, 2)}\n`);
  else process.stdout.write(`${Object.entries(publicPaths).map(([key, value]) => `${key.padEnd(12)} ${value}`).join("\n")}\n`);
  for (const diagnostic of policy.diagnostics) process.stderr.write(`warning: ${diagnostic}\n`);
} catch (error) { fail(error instanceof Error ? error.message : String(error)); }
