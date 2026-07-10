import { afterEach, describe, expect, test } from "bun:test";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import {
  atomicWriteText,
  checkCapability,
  discoverExecutable,
  expandHomeTilde,
  gstackCacheDirectory,
  gstackConfigDirectory,
  gstackStateDirectory,
  findExistingLegacyClaudeStateDirectory,
  mergeEnv,
  osFamily,
  projectStatePath,
  redactEnv,
  requiredEnv,
  run,
  runDiscovered,
  PathResolutionError,
  AtomicWriteError,
  userHome,
  type FileSystemAdapter,
} from "../lib/runtime";

const cleanup: string[] = [];
afterEach(() => {
  for (const target of cleanup.splice(0)) fs.rmSync(target, { recursive: true, force: true });
});

function temp(prefix: string): string {
  const value = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  cleanup.push(value);
  return value;
}

describe("runtime paths", () => {
  test("preserves Windows drive, UNC, spaces, and Unicode paths", () => {
    expect(userHome({ platform: "win32", env: { USERPROFILE: "C:\\Users\\Ada Lovelace\\文档" }, osHome: "" })).toBe("C:\\Users\\Ada Lovelace\\文档");
    expect(gstackStateDirectory({ platform: "win32", env: { GSTACK_HOME: "\\\\server\\share\\gstack state" }, osHome: "" })).toBe("\\\\server\\share\\gstack state");
    expect(projectStatePath("demo", { platform: "win32", env: { LOCALAPPDATA: "C:\\Users\\A B\\AppData\\Local" }, osHome: "" }, "会话.json")).toBe("C:\\Users\\A B\\AppData\\Local\\gstack\\state\\projects\\demo\\会话.json");
  });

  test("uses XDG precedence and Unix/macOS fallbacks", () => {
    const linux = { platform: "linux" as const, env: { HOME: "/home/a b", XDG_STATE_HOME: "/state", XDG_CACHE_HOME: "/cache", XDG_CONFIG_HOME: "/config" }, osHome: "" };
    expect(gstackStateDirectory(linux)).toBe("/state/gstack");
    expect(gstackCacheDirectory(linux)).toBe("/cache/gstack");
    expect(gstackConfigDirectory(linux)).toBe("/config/gstack");
    expect(gstackConfigDirectory({ platform: "darwin", env: { HOME: "/Users/Zoë" }, osHome: "" })).toBe("/Users/Zoë/.config/gstack");
  });

  test("fails closed when persistent inputs are unavailable", () => {
    expect(userHome({ platform: "linux", env: {}, osHome: "" })).toBeNull();
    expect(() => gstackStateDirectory({ platform: "linux", env: {}, osHome: "", cwd: "/work" })).toThrow(PathResolutionError);
    expect(() => gstackCacheDirectory({ platform: "linux", env: {}, osHome: "", cwd: "/work" })).toThrow(PathResolutionError);
    expect(() => gstackConfigDirectory({ platform: "win32", env: {}, osHome: "", cwd: "D:\\work" })).toThrow(PathResolutionError);
    expect(() => projectStatePath("demo", { platform: "linux", env: {}, osHome: "", cwd: "/work" })).toThrow(PathResolutionError);
    expect(gstackStateDirectory({ platform: "linux", env: {}, osHome: "", cwd: "/work", allowCurrentDirectoryFallback: true })).toBe("/work/.local/state/gstack");
  });

  test("keeps Claude legacy state read-only and separate from generic selection", () => {
    const context = { platform: "linux" as const, env: { HOME: "/home/me", CLAUDE_PLUGIN_DATA: "/legacy", CLAUDE_PLUGIN_ROOT: "/plugins/gstack" }, osHome: "" };
    expect(gstackStateDirectory(context)).toBe("/home/me/.local/state/gstack");
    expect(findExistingLegacyClaudeStateDirectory(context, (candidate) => candidate === "/legacy")).toBe("/legacy");
    expect(findExistingLegacyClaudeStateDirectory(context, () => false)).toBeNull();
  });

  test("tilde expansion is explicit and does not interpret shell expressions", () => {
    expect(expandHomeTilde("~/hello world", { platform: "linux", env: { HOME: "/home/me" }, osHome: "" })).toBe("/home/me/hello world");
    expect(expandHomeTilde("$HOME/file", { platform: "linux", env: { HOME: "/home/me" } })).toBe("$HOME/file");
  });
});

describe("environment and platform", () => {
  test("merges Windows keys case-insensitively and deletes undefined overrides", () => {
    expect(mergeEnv({ Path: "old", PATH: "later", KEEP: "yes" }, { path: "new", KEEP: undefined }, "win32")).toEqual({ path: "new" });
    expect(() => requiredEnv("EMPTY", { EMPTY: " " })).toThrow("missing or empty");
  });

  test("redacts sensitive diagnostic values", () => {
    expect(redactEnv({ HOME: "/home/a", API_TOKEN: "secret", Custom: "hidden" }, ["custom"])).toEqual({ HOME: "/home/a", API_TOKEN: "<redacted>", Custom: "<redacted>" });
  });

  test("capabilities require declared runtime evidence, not only OS", () => {
    expect(osFamily("win32")).toBe("windows");
    expect(checkCapability({ name: "git-auth", platforms: ["windows"], executables: ["git"], environment: ["TOKEN"] }, { platform: "win32", env: {}, executableExists: () => false })).toEqual({ name: "git-auth", supported: false, reasons: ["missing environment variable: TOKEN", "missing executable: git"] });
  });
});

describe("executable discovery", () => {
  test("honors Windows PATHEXT and handles quoted malformed PATH entries", () => {
    const root = temp("gstack runtime bin ");
    fs.writeFileSync(path.join(root, "hello.CMD"), "@echo off");
    const result = discoverExecutable("hello", { platform: "win32", env: { PATHEXT: ".EXE;.CMD;.BAT", PATH: `\"${root}\";\"broken` } });
    expect(result.status).toBe("found");
    if (result.status === "found") {
      expect(result.path.toLowerCase()).toEndWith("hello.cmd");
      expect(result.kind).toBe("command-wrapper");
      expect(result.launch).toMatchObject({ mode: "unsupported", requiredProcessor: "cmd.exe" });
    }
  });

  test("does not discover PowerShell scripts unless deliberately enabled", () => {
    const root = temp("gstack-ps-");
    fs.writeFileSync(path.join(root, "hello.ps1"), "exit 0");
    expect(discoverExecutable("hello", { platform: "win32", env: { PATHEXT: ".PS1", PATH: root } }).status).toBe("not-found");
    expect(discoverExecutable("hello.ps1", { platform: "win32", env: { PATH: root } }).status).toBe("not-found");
    const allowed = discoverExecutable("hello", { platform: "win32", env: { PATHEXT: ".PS1", PATH: root }, allowPowerShellScripts: true });
    expect(allowed.status).toBe("found");
    if (allowed.status === "found") expect(allowed).toMatchObject({ kind: "powershell-script", launch: { mode: "unsupported" } });
  });

  test("returns structured not-found information", () => {
    const result = discoverExecutable("definitely-missing", { platform: process.platform, pathValue: temp("gstack-empty-") });
    expect(result.status).toBe("not-found");
    if (result.status === "not-found") expect(result.searched.length).toBeGreaterThan(0);
  });
});

describe("subprocess", () => {
  const bun = process.execPath;
  test("captures success, nonzero exit, stdout, and stderr", async () => {
    const success = await run(bun, ["-e", "console.log('out'); console.error('err')"]);
    expect(success).toMatchObject({ exitCode: 0, timedOut: false, stdout: "out\n", stderr: "err\n" });
    const failure = await run(bun, ["-e", "process.exit(7)"]);
    expect(failure.exitCode).toBe(7);
  });

  test("supports working directories and environment overrides", async () => {
    const cwd = temp("gstack cwd ü ");
    const result = await run(bun, ["-e", "console.log(process.cwd()); console.log(process.env.GSTACK_TEST)"] , { cwd, env: { GSTACK_TEST: "works" } });
    expect(result.stdout).toContain(cwd);
    expect(result.stdout).toContain("works");
  });

  test("terminates after a timeout", async () => {
    const result = await run(bun, ["-e", "setTimeout(() => {}, 10000)"], { timeoutMs: 50 });
    expect(result.timedOut).toBe(true);
    expect(result.terminationRequested).toBe(true);
    expect(result.terminationAccepted).toBe(true);
    expect(result.exitCode === null || result.exitCode !== 0).toBe(true);
    expect(result.durationMs).toBeLessThan(5000);
  });

  test.skipIf(process.platform !== "win32")("native Windows: .cmd wrapper with spaced arguments returns structured unsupported launch policy", async () => {
    const root = temp("gstack cmd wrapper ");
    const wrapper = path.join(root, "wrapper.cmd");
    fs.writeFileSync(wrapper, "@echo stdout:%~1\r\n@echo stderr:%~1 1>&2\r\n@exit /b 9\r\n");
    const discovery = discoverExecutable(wrapper, { platform: "win32" });
    expect(discovery.status).toBe("found");
    expect(discovery).toMatchObject({ status: "found", kind: "command-wrapper", launch: { mode: "unsupported", requiredProcessor: "cmd.exe" } });
    await expect(runDiscovered(discovery, ["hello world"])).rejects.toMatchObject({ context: { kind: "command-wrapper", requiredProcessor: "cmd.exe" } });
  });

  test.skipIf(process.platform !== "win32")("native Windows: .bat wrapper is classified with an explicit unsupported processor policy", async () => {
    const root = temp("gstack bat wrapper ");
    const wrapper = path.join(root, "wrapper.bat");
    fs.writeFileSync(wrapper, "@echo bat:%~1\r\n@exit /b 0\r\n");
    const discovery = discoverExecutable(wrapper, { platform: "win32" });
    expect(discovery.status).toBe("found");
    if (discovery.status === "found") expect(discovery).toMatchObject({ kind: "batch-file", launch: { mode: "unsupported", requiredProcessor: "cmd.exe" } });
    await expect(runDiscovered(discovery, ["space value"])).rejects.toMatchObject({ context: { kind: "batch-file" } });
  });
});

describe("atomic files", () => {
  test("creates and replaces a destination atomically, including Unicode and spaces", () => {
    const root = temp("gstack atomic ");
    const target = path.join(root, "nested", "文 件.txt");
    atomicWriteText(target, "hello 世界", { mode: 0o600 });
    expect(fs.readFileSync(target, "utf8")).toBe("hello 世界");
    atomicWriteText(target, "replacement");
    expect(fs.readFileSync(target, "utf8")).toBe("replacement");
  });

  test("preserves an existing destination and cleans temporary files after replacement failure", () => {
    const root = temp("gstack-fail-");
    const target = path.join(root, "result.txt");
    fs.writeFileSync(target, "original");
    const adapter: FileSystemAdapter = { ...fs, renameSync: (() => { throw Object.assign(new Error("induced"), { code: "EACCES" }); }) as typeof fs.renameSync };
    try {
      atomicWriteText(target, "data", { platform: "win32", fs: adapter });
      throw new Error("expected atomic write to fail");
    } catch (error) {
      expect(error).toBeInstanceOf(AtomicWriteError);
      expect(error).toMatchObject({ operation: "replace-destination", temporaryCleaned: true });
    }
    expect(fs.readFileSync(target, "utf8")).toBe("original");
    expect(fs.readdirSync(root)).toEqual(["result.txt"]);
  });
});
