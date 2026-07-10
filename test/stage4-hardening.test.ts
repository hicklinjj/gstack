import { describe, expect, test } from "bun:test";
import { spawnSync } from "child_process";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { claudePlanModeDirectory, resolveGstackPathPolicy, stateOverrideDiagnostics } from "../lib/runtime/paths";
import { loadCommandConfig, redactedConfig } from "../lib/command/config";
import { appendLog, createLogRecord, formatLog, redactLogMessage } from "../lib/command/logger";
import { acquireLock, lockPath, releaseLock } from "../lib/command/locks";
import { bashDataLiteral } from "../lib/command/shell";

const ROOT = path.resolve(import.meta.dir, "..");
const temp = (name: string) => fs.mkdtempSync(path.join(os.tmpdir(), `gstack-stage4-${name}-`));
const run = (script: string, args: string[], env: Record<string, string> = {}) => spawnSync(process.execPath, [path.join(ROOT, "scripts", script), ...args], { cwd: ROOT, env: { ...process.env, ...env }, encoding: "utf8" });

describe("PATH Stage 4 host-neutral policy", () => {
  test("PATH-07 generic policy has no Claude plans property", () => { const policy = resolveGstackPathPolicy({ platform: "linux", env: { HOME: "/home/u", XDG_STATE_HOME: "/state" }, osTemp: "/tmp" }); expect("plans" in policy).toBe(false); expect(JSON.stringify(policy)).not.toContain(".claude"); });
  test("PATH-07 Claude compatibility API owns legacy precedence", () => { expect(claudePlanModeDirectory({ platform: "linux", env: { HOME: "/h", CLAUDE_PLANS_DIR: "/legacy" }, osTemp: "/tmp" })).toBe("/legacy"); expect(claudePlanModeDirectory({ platform: "linux", env: { HOME: "/h" }, osTemp: "/tmp" })).toBe("/h/.claude/plans"); });
  test("PATH-03 rejects empty and relative explicit overrides", () => { for (const value of ["", "   ", "relative"]) expect(() => resolveGstackPathPolicy({ platform: "linux", env: { HOME: "/h", GSTACK_STATE_ROOT: value }, osTemp: "/tmp" })).toThrow(); });
  test("PATH-03 Windows keys are case-insensitive", () => { expect(resolveGstackPathPolicy({ platform: "win32", env: { gstack_state_root: "C:\\state", USERPROFILE: "C:\\u" }, osTemp: "C:\\tmp" }).state).toBe("C:\\state"); });
  test("PATH-10 conflicts are deterministic across insertion order", () => { const a = { GSTACK_HOME: "/old", GSTACK_STATE_ROOT: "/new", HOME: "/h" }; const b = { HOME: "/h", GSTACK_STATE_ROOT: "/new", GSTACK_HOME: "/old" }; expect(stateOverrideDiagnostics({ platform: "linux", env: a, osTemp: "/tmp" })).toEqual(stateOverrideDiagnostics({ platform: "linux", env: b, osTemp: "/tmp" })); expect(resolveGstackPathPolicy({ platform: "linux", env: a, osTemp: "/tmp" }).state).toBe("/new"); });
});

describe("CFG Stage 4 limited grammar", () => {
  function write(contents: string) { const root = temp("cfg"); const config = path.join(root, "config"); fs.mkdirSync(config); fs.writeFileSync(path.join(config, "config.yaml"), contents); return { root, context: { env: { GSTACK_STATE_ROOT: path.join(root, "state"), GSTACK_CONFIG_DIR: config }, osHome: root } }; }
  test("CFG-02 accepts flat strict scalars and comments", () => { const fixture = write("telemetry: anonymous # mode\nproactive: false\n"); expect(loadCommandConfig(fixture.context).status).toBe("valid"); });
  test("CFG-03 rejects general YAML features", () => { for (const text of ["nested:\n  proactive: true\n", "proactive: [true]\n", "proactive: 'true'\n", "x: &a true\nproactive: *a\n", "x: |\n value\n", "---\nproactive: true\n", "proactive: yes\n", "proactive: null\n"]) expect(loadCommandConfig(write(text).context).status).not.toBe("valid"); });
  test("CFG-04 rejects duplicate known and pollution keys", () => { expect(loadCommandConfig(write("proactive: true\nproactive: false\n").context).status).toBe("invalid"); expect(loadCommandConfig(write("__proto__: nope\n").context).status).toBe("invalid"); });
  test("CFG-01 enforces file size limit", () => { expect(loadCommandConfig(write(`x: ${"a".repeat(70_000)}\n`).context).status).toBe("oversized"); });
  test("CFG-05 rejects ambiguous canonical and legacy files", () => { const fixture = write("proactive: true\n"); fs.mkdirSync(path.join(fixture.root, "state")); fs.writeFileSync(path.join(fixture.root, "state", "config.yaml"), "proactive: false\n"); expect(loadCommandConfig(fixture.context).status).toBe("ambiguous"); });
  test("CFG-06 redacts loaded path and override values", () => { const fixture = write("proactive: true\n"); const output = JSON.stringify(redactedConfig(loadCommandConfig(fixture.context))); expect(output).not.toContain(fixture.root); });
});

describe("LOG Stage 4 injection and leakage", () => {
  test("LOG-01 redacts secrets in fields, URLs, and authorization", () => { const value = redactLogMessage("token=abc Authorization: Bearer xyz https://u:p@host/x?access_token=q"); expect(value).not.toMatch(/abc|xyz|u:p|=q/); });
  test("LOG-02 rejects identifier injection", () => { expect(() => createLogRecord("info", "ok", "x", { session: "a\nb" })).toThrow(); expect(() => createLogRecord("info", "bad\tesc", "x")).toThrow(); });
  test("LOG-03 human output cannot forge lines and JSON stays valid", () => { const record = createLogRecord("info", "core", "first\nsecond\r\t\u001b[31m"); const human = formatLog(record); expect(human.split("\n")).toHaveLength(1); expect(() => JSON.parse(formatLog(record, true))).not.toThrow(); });
  test("LOG-04 appends without truncation", () => { const root = temp("log"); const context = { env: { GSTACK_STATE_ROOT: root }, osHome: root }; const record = createLogRecord("info", "core", "one"); appendLog(record, context); appendLog(record, context); expect(fs.readFileSync(path.join(root, "logs", "core.jsonl"), "utf8").trim().split("\n")).toHaveLength(2); });
  test("LOG-04 refuses a linked logs root and does not mutate its target", () => { const base = temp("loglink"); const outside = temp("outside-log"); const linked = path.join(base, "linked"); try { fs.symlinkSync(outside, linked, process.platform === "win32" ? "junction" : "dir"); } catch { return; } const result = appendLog(createLogRecord("info", "core", "x"), { env: { GSTACK_STATE_ROOT: base, GSTACK_LOG_DIR: linked }, osHome: base }); expect(result.ok).toBe(false); expect(fs.readdirSync(outside)).toHaveLength(0); });
});

describe("LOCK Stage 4 ownership safety", () => {
  test("LOCK-01 enforces documented lock names", () => { const context = { env: { GSTACK_STATE_ROOT: temp("lockname") }, osHome: temp("home") }; for (const name of ["../x", ".hidden", "x/ y", "ü"]) expect(() => lockPath(name, context)).toThrow(); });
  test("LOCK-02 metadata is versioned and duplicate acquisition fails", () => { const root = temp("lock"); const context = { env: { GSTACK_STATE_ROOT: root }, osHome: root }; const first = acquireLock("build", "owner-ü", context, "test command"); expect(first.metadata).toMatchObject({ schemaVersion: 1, ownerToken: "owner-ü", command: "test command" }); expect(acquireLock("build", "other", context).acquired).toBe(false); expect(releaseLock("build", "owner-ü", context)).toBe(true); });
  test("LOCK-03 malformed, unsupported, and oversized locks remain", () => { for (const body of ["{", JSON.stringify({ schemaVersion: 2 }), "x".repeat(20_000)]) { const root = temp("badlock"); const context = { env: { GSTACK_STATE_ROOT: root }, osHome: root }; const file = lockPath("build", context); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, body); expect(releaseLock("build", "owner", context)).toBe(false); expect(fs.existsSync(file)).toBe(true); } });
  test("LOCK-04 wrong owner cannot release; normal owner cleans up", () => { const root = temp("owner"); const context = { env: { GSTACK_STATE_ROOT: root }, osHome: root }; const acquired = acquireLock("build", "right", context); expect(releaseLock("build", "wrong", context)).toBe(false); expect(fs.existsSync(acquired.file)).toBe(true); expect(releaseLock("build", "right", context)).toBe(true); expect(fs.existsSync(acquired.file)).toBe(false); });
  test("LOCK-03 refuses a linked locks root without outside mutation", () => { const base = temp("locklink"); const outside = temp("outside-lock"); const linked = path.join(base, "linked"); try { fs.symlinkSync(outside, linked, process.platform === "win32" ? "junction" : "dir"); } catch { return; } const context = { env: { GSTACK_STATE_ROOT: base, GSTACK_LOCK_DIR: linked }, osHome: base }; expect(() => acquireLock("build", "owner", context)).toThrow("symbolic link"); expect(fs.readdirSync(outside)).toHaveLength(0); });
});

describe("CLI Stage 4 grammar and read-only behavior", () => {
  test("CLI-PATH-02 every shell metacharacter is contained in one data literal", () => { const value = ["space ü", "'", '"', "$", "`", ";", "(", ")", "$(touch nope)", "\\", "-dash", "tab\tend"].join(" "); const literal = bashDataLiteral("PLAN_ROOT", value); expect(literal.split("\n")).toHaveLength(1); expect(literal.startsWith("PLAN_ROOT='")).toBe(true); expect(literal).toContain(`'\"'\"'`); });
  test("CLI-PATH-03 rejects NUL, CR, LF, DEL, and unsupported controls", () => { for (const value of ["a\0b", "a\rb", "a\nb", "a\u0001b", "a\u007fb", "a\u0085b"]) expect(() => bashDataLiteral("PLAN_ROOT", value)).toThrow("unsupported control"); expect(() => bashDataLiteral("not_allowed", "safe")).toThrow("allowlisted"); });
  test("CLI-PATH-01 duplicate and conflicting modes fail with empty stdout", () => { for (const args of [["--json", "--json"], ["--shell", "--get", "state"], ["--get", "state", "--json"]]) { const result = run("gstack-paths.ts", args, { HOME: temp("home"), TEMP: temp("tmp") }); expect(result.status).toBe(2); expect(result.stdout).toBe(""); } });
  test("CLI-PATH-03 unsafe controls produce no partial assignments", () => { const result = run("gstack-paths.ts", ["--shell"], { GSTACK_STATE_ROOT: `${temp("ctl")}\nnext`, HOME: temp("home"), TEMP: temp("tmp") }); expect(result.status).toBe(2); expect(result.stdout).toBe(""); });
  test("CLI-06 rejects global json, prefixes, duplicate and misplaced flags", () => { for (const args of [["--json", "version"], ["ver"], ["version", "--json", "--json"], ["config", "--json", "doctor"]]) expect(run("gstack.ts", args).status).toBe(2); });
  test("CLI-07 help does not execute a delegated command", () => { expect(run("gstack.ts", ["paths", "--help"]).status).toBe(0); });
  test("RO-01 query commands do not create isolated state", () => { for (const args of [["paths"], ["paths", "--json"], ["paths", "--get", "state"], ["config", "doctor"], ["version"], ["--help"]]) { const base = temp("readonly"); const state = path.join(base, "absent-state"); const config = path.join(base, "absent-config"); const result = run("gstack.ts", args, { GSTACK_STATE_ROOT: state, GSTACK_CONFIG_DIR: config, HOME: base, TEMP: base }); expect([0, 1]).toContain(result.status ?? -1); expect(fs.existsSync(state)).toBe(false); expect(fs.existsSync(config)).toBe(false); } });
});

describe("WRAP Stage 4 source contract", () => {
  const wrapper = fs.readFileSync(path.join(ROOT, "bin", "gstack-paths"), "utf8");
  test("WRAP-01 resolves relative to itself and execs quoted absolute inputs", () => { expect(wrapper).toContain('SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"'); expect(wrapper).toContain('exec "$BUN_BIN" "$ENTRYPOINT" --shell "$@"'); expect(wrapper).not.toMatch(/^\s*(?:GSTACK_STATE_ROOT|PLAN_ROOT|TMP_ROOT)=/m); });
  test("WRAP-03 fails clearly for missing runtime and entry point", () => { expect(wrapper).toContain("TypeScript entry point not found"); expect(wrapper).toContain("Bun runtime not found"); expect(wrapper).toContain("exit 127"); });
});
