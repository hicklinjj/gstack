#!/usr/bin/env bun
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { ensureDirectory, isWindows, run } from "../lib/runtime";
import { buildBrowserNodeBundle } from "../browse/scripts/build-node-server";
import { formatStepSummary, runSteps, type OrchestrationStep, OrchestrationError } from "./orchestration";

export const ROOT = path.resolve(import.meta.dir, "..");
export type BuildMode = "core" | "full";

function requireSuccess(label: string, result: Awaited<ReturnType<typeof run>>): void {
  if (result.exitCode !== 0) throw new Error(`${label} exited with code ${result.exitCode}${result.timedOut ? " after timeout" : ""}`);
}

async function bun(args: string[]): Promise<void> {
  requireSuccess(`bun ${args.join(" ")}`, await run(process.execPath, args, { cwd: ROOT, stdout: "inherit", stderr: "inherit" }));
}

async function generateAllHostSkills(): Promise<void> {
  if (!isWindows()) return bun(["run", "scripts/gen-skill-docs.ts", "--host", "all"]);
  const outputRoot = fs.mkdtempSync(path.join(os.tmpdir(), "gstack-build-hosts-"));
  try {
    await bun(["run", "scripts/gen-skill-docs.ts", "--output-root", outputRoot, "--host", "all"]);
  } finally {
    fs.rmSync(outputRoot, { recursive: true, force: true });
  }
}

export function vendorXterm(root = ROOT): void {
  const target = path.join(root, "extension", "lib");
  ensureDirectory(target);
  for (const [source, name] of [
    ["node_modules/xterm/lib/xterm.js", "xterm.js"],
    ["node_modules/xterm/css/xterm.css", "xterm.css"],
    ["node_modules/xterm-addon-fit/lib/xterm-addon-fit.js", "xterm-addon-fit.js"],
  ] as const) fs.copyFileSync(path.join(root, source), path.join(target, name));
}

export async function writeVersionFiles(files: string[], root = ROOT): Promise<void> {
  const git = await run("git", ["rev-parse", "HEAD"], { cwd: root });
  const sha = git.exitCode === 0 ? git.stdout.trim() : "";
  for (const relative of files) {
    const target = path.join(root, relative);
    ensureDirectory(path.dirname(target));
    fs.writeFileSync(target, `${sha}\n`, "utf8");
  }
}

function compiledOutput(relative: string): string {
  return isWindows() ? `${relative}.exe` : relative;
}

export function buildSteps(mode: BuildMode = "core"): OrchestrationStep[] {
  const binaries = [
    ["browse/src/cli.ts", "browse/dist/browse"],
    ["browse/src/find-browse.ts", "browse/dist/find-browse"],
    ["design/src/cli.ts", "design/dist/design"],
    ["make-pdf/src/cli.ts", "make-pdf/dist/pdf"],
    ["bin/gstack-global-discover.ts", "bin/gstack-global-discover"],
  ] as const;
  const steps: OrchestrationStep[] = [
    { name: "vendor xterm assets", run: () => vendorXterm() },
    { name: "generate all host skills", run: generateAllHostSkills },
    ...binaries.map(([source, output]) => ({ name: `compile ${output}`, run: () => bun(["build", "--compile", source, "--outfile", output]) })),
    { name: "build browser Node bundle", run: () => buildBrowserNodeBundle() },
    { name: "write binary versions", run: () => writeVersionFiles(["browse/dist/.version", "design/dist/.version", "make-pdf/dist/.version"]) },
    {
      name: "set POSIX executable modes",
      optional: true,
      unavailableReason: isWindows() ? "Windows does not use POSIX executable mode bits" : undefined,
      run: () => { for (const [, output] of binaries) fs.chmodSync(path.join(ROOT, compiledOutput(output)), 0o755); },
    },
    { name: "remove Bun build scratch files", run: () => { for (const name of fs.readdirSync(ROOT)) if (name.startsWith(".") && name.endsWith(".bun-build")) fs.rmSync(path.join(ROOT, name), { force: true }); } },
  ];
  if (mode === "full") steps.push({ name: "release packaging", unavailableReason: "Required full-build release packaging remains in platform-specific legacy tooling", run: () => {} });
  return steps;
}

export async function runBuild(mode: BuildMode = "core"): Promise<number> {
  let results = [] as Awaited<ReturnType<typeof runSteps>>;
  try {
    results = await runSteps(buildSteps(mode));
    console.log(formatStepSummary(results));
    return 0;
  } catch (error) {
    if (error instanceof OrchestrationError) console.error(formatStepSummary(error.results));
    else console.error(error);
    return 1;
  }
}

if (import.meta.main) {
  const modeArg = process.argv.find((arg) => arg.startsWith("--mode="))?.split("=")[1] ?? "core";
  if (modeArg !== "core" && modeArg !== "full") throw new Error(`Unknown build mode: ${modeArg}`);
  process.exitCode = await runBuild(modeArg);
}
