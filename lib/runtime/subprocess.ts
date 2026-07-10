import { spawn } from "child_process";
import * as path from "path";
import { mergeEnv, type Environment } from "./environment";
import type { ExecutableDiscoveryResult } from "./executable";

export type OutputMode = "capture" | "inherit" | "ignore";

export interface RunOptions {
  cwd?: string;
  env?: Environment;
  timeoutMs?: number;
  stdout?: OutputMode;
  stderr?: OutputMode;
  shell?: boolean;
  input?: string | Uint8Array;
}

export interface RunResult {
  command: string;
  args: string[];
  exitCode: number | null;
  signal: string | null;
  stdout: string;
  stderr: string;
  timedOut: boolean;
  terminationRequested: boolean;
  terminationAccepted: boolean | null;
  durationMs: number;
}

export class SubprocessError extends Error {
  constructor(message: string, public readonly command: string, public readonly context: Record<string, unknown> = {}, public readonly cause?: unknown) {
    super(message);
    this.name = "SubprocessError";
  }
}

export async function run(executable: string, args: readonly string[] = [], options: RunOptions = {}): Promise<RunResult> {
  if (!executable.trim()) throw new SubprocessError("Executable must not be empty", executable);
  if (process.platform === "win32" && [".cmd", ".bat", ".ps1"].includes(path.win32.extname(executable).toLowerCase())) {
    throw new SubprocessError("Windows scripts must use their explicit discovery launch policy", executable, { extension: path.win32.extname(executable).toLowerCase() });
  }
  const started = Date.now();
  const stdoutMode = options.stdout ?? "capture";
  const stderrMode = options.stderr ?? "capture";
  return await new Promise<RunResult>((resolve, reject) => {
    let child;
    try {
      child = spawn(executable, [...args], {
        cwd: options.cwd,
        env: mergeEnv(process.env, options.env ?? {}) as NodeJS.ProcessEnv,
        shell: options.shell ?? false,
        windowsHide: true,
        stdio: [options.input === undefined ? "ignore" : "pipe", stdoutMode === "capture" ? "pipe" : stdoutMode, stderrMode === "capture" ? "pipe" : stderrMode],
      });
    } catch (error) {
      reject(new SubprocessError(`Failed to start ${executable}`, executable, { args: [...args], cwd: options.cwd }, error));
      return;
    }
    const stdout: Buffer[] = [];
    const stderr: Buffer[] = [];
    child.stdout?.on("data", (chunk) => stdout.push(Buffer.from(chunk)));
    child.stderr?.on("data", (chunk) => stderr.push(Buffer.from(chunk)));
    if (options.input !== undefined) child.stdin?.end(options.input);
    let timedOut = false;
    let terminationRequested = false;
    let terminationAccepted: boolean | null = null;
    const timer = options.timeoutMs && options.timeoutMs > 0 ? setTimeout(() => {
      timedOut = true;
      terminationRequested = true;
      terminationAccepted = child.kill();
    }, options.timeoutMs) : undefined;
    child.once("error", (error) => {
      if (timer) clearTimeout(timer);
      reject(new SubprocessError(`Failed to run ${executable}: ${error.message}`, executable, { args: [...args], cwd: options.cwd, timedOut }, error));
    });
    child.once("close", (exitCode, signal) => {
      if (timer) clearTimeout(timer);
      resolve({ command: executable, args: [...args], exitCode, signal, stdout: Buffer.concat(stdout).toString("utf8"), stderr: Buffer.concat(stderr).toString("utf8"), timedOut, terminationRequested, terminationAccepted, durationMs: Date.now() - started });
    });
  });
}

export async function runDiscovered(
  discovery: ExecutableDiscoveryResult,
  args: readonly string[] = [],
  options: RunOptions = {},
): Promise<RunResult> {
  if (discovery.status !== "found") {
    throw new SubprocessError("Cannot run an executable that was not discovered", "", { discoveryStatus: discovery.status });
  }
  if (discovery.launch.mode === "unsupported") {
    throw new SubprocessError(discovery.launch.reason, discovery.path, { kind: discovery.kind, requiredProcessor: discovery.launch.requiredProcessor });
  }
  return run(discovery.path, args, options);
}
