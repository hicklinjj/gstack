#!/usr/bin/env bun
import * as path from "path";
import { run } from "../lib/runtime";
import { browserNodeBundleStatus, buildBrowserNodeBundle } from "../browse/scripts/build-node-server";
import { formatStepSummary, OrchestrationError, runSteps, type OrchestrationStep } from "./orchestration";

const ROOT = path.resolve(import.meta.dir, "..");
export type TestMode = "static" | "core" | "windows" | "all";

async function bun(args: string[]): Promise<void> {
  const result = await run(process.execPath, args, { cwd: ROOT, stdout: "inherit", stderr: "inherit" });
  if (result.exitCode !== 0) throw new Error(`bun ${args.join(" ")} exited with code ${result.exitCode}`);
}

export function testSteps(mode: TestMode): OrchestrationStep[] {
  if (mode === "static") return [
    { name: "Stage 1 runtime tests", run: () => bun(["test", "test/runtime-primitives.test.ts"]) },
    { name: "Stage 2 orchestration tests", run: () => bun(["test", "test/portable-orchestration.test.ts", "test/test-free-shards.test.ts"]) },
    { name: "Stage 3 installer tests", run: () => bun(["test", "test/portable-installer.test.ts", "test/installer-security.test.ts", "test/installer-link.test.ts", "test/installer-cli.test.ts"]) },
    { name: "Stage 4 command foundation tests", run: () => bun(["test", "test/command-foundation.test.ts", "test/gstack-command.test.ts", "test/stage4-hardening.test.ts"]) },
  ];
  if (mode === "windows") return [
    { name: "ensure browser Node bundle", run: async () => { if (!browserNodeBundleStatus().fresh) await buildBrowserNodeBundle(); } },
    { name: "curated native-Windows tests", run: () => bun(["run", "scripts/test-free-shards.ts", "--windows-only"]) },
  ];
  if (mode === "core") return [{ name: "portable core test suite", run: () => bun(["run", "scripts/test-free-shards.ts", "--portable-core"]) }];
  return [{ name: "full free test corpus", run: () => bun(["run", "scripts/test-free-shards.ts"]) }];
}

export async function runTestMode(mode: TestMode): Promise<number> {
  try {
    console.log(formatStepSummary(await runSteps(testSteps(mode))));
    return 0;
  } catch (error) {
    if (error instanceof OrchestrationError) console.error(formatStepSummary(error.results));
    else console.error(error);
    return 1;
  }
}

if (import.meta.main) {
  const value = process.argv.find((arg) => arg.startsWith("--mode="))?.split("=")[1] ?? "core";
  if (value !== "static" && value !== "core" && value !== "windows" && value !== "all") throw new Error(`Unknown test mode: ${value}`);
  process.exitCode = await runTestMode(value);
}
