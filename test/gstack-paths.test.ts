import { describe, expect, test } from "bun:test";
import { spawnSync } from "child_process";
import * as path from "path";
const ROOT = path.resolve(import.meta.dir, ".."); const BIN = path.join(ROOT, "bin", "gstack-paths");
const bash = Bun.which("bash"); const bashUsable = bash ? spawnSync(bash, ["-c", "exit 0"], { encoding: "utf8" }).status === 0 : false; const bashDescribe = bashUsable ? describe : describe.skip;
bashDescribe("gstack-paths Bash compatibility wrapper", () => {
  test("delegates to TypeScript and emits only the fixed assignment contract", () => { const root = "/tmp/gstack path 'quoted'"; const result = spawnSync("bash", [BIN], { env: { ...process.env, GSTACK_HOME: root, GSTACK_PLAN_DIR: "/tmp/plans", GSTACK_TMP_DIR: "/tmp/work" }, encoding: "utf8" }); expect(result.status).toBe(0); const lines = result.stdout.trim().split(/\r?\n/); expect(lines).toHaveLength(3); expect(lines.map(line => line.split("=")[0])).toEqual(["GSTACK_STATE_ROOT", "PLAN_ROOT", "TMP_ROOT"]); expect(lines[0]).toContain(`'\"'\"'`); });
  test("rejects arbitrary query keys", () => { const result = spawnSync("bash", [BIN, "--get", "EVIL"], { env: { ...process.env, GSTACK_HOME: "/tmp/state", GSTACK_PLAN_DIR: "/tmp/plans" }, encoding: "utf8" }); expect(result.status).not.toBe(0); });
});
