import { afterEach, describe, expect, test } from "bun:test";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { browserNodeBundleStatus } from "../browse/scripts/build-node-server";
import { formatStepSummary, OrchestrationError, runSteps } from "../scripts/orchestration";
import { buildSteps } from "../scripts/build";
import { testSteps } from "../scripts/test-suite";

const cleanup: string[] = [];
afterEach(() => { for (const target of cleanup.splice(0)) fs.rmSync(target, { recursive: true, force: true }); });

describe("portable orchestration", () => {
  test("runs steps in order and records success", async () => {
    const calls: string[] = [];
    const results = await runSteps([{ name: "first", run: () => { calls.push("first"); } }, { name: "second", run: async () => { calls.push("second"); } }]);
    expect(calls).toEqual(["first", "second"]);
    expect(results.map((result) => result.status)).toEqual(["completed", "completed"]);
  });

  test("propagates failure, stops later steps, and prints summary", async () => {
    const calls: string[] = [];
    try {
      await runSteps([{ name: "ok", run: () => { calls.push("ok"); } }, { name: "broken", run: () => { throw new Error("exit 7"); } }, { name: "never", run: () => { calls.push("never"); } }]);
      throw new Error("expected failure");
    } catch (error) {
      expect(error).toBeInstanceOf(OrchestrationError);
      const orchestration = error as OrchestrationError;
      expect(orchestration.failedStep).toBe("broken");
      expect(formatStepSummary(orchestration.results)).toContain("failed      broken — exit 7");
    }
    expect(calls).toEqual(["ok"]);
  });

  test("classifies optional absence without running the step", async () => {
    const results = await runSteps([{ name: "packaging", optional: true, unavailableReason: "macOS only", run: () => { throw new Error("must not run"); } }]);
    expect(results).toEqual([{ name: "packaging", status: "skipped", reason: "macOS only", durationMs: expect.any(Number) }]);
  });

  test("build and test graphs preserve required ordering", () => {
    expect(buildSteps("core").map((step) => step.name)).toEqual(["vendor xterm assets", "generate all host skills", "compile browse/dist/browse", "compile browse/dist/find-browse", "compile design/dist/design", "compile make-pdf/dist/pdf", "compile bin/gstack-global-discover", "build browser Node bundle", "write binary versions", "set POSIX executable modes", "remove Bun build scratch files"]);
    expect(testSteps("windows").map((step) => step.name)).toEqual(["ensure browser Node bundle", "curated native-Windows tests"]);
  });

  test("core omits unavailable packaging while full marks it required", async () => {
    expect(buildSteps("core").some((step) => step.name === "release packaging")).toBe(false);
    const packaging = buildSteps("full").at(-1)!;
    expect(packaging).toMatchObject({ name: "release packaging", unavailableReason: expect.any(String) });
    expect(packaging.optional).toBeUndefined();
    await expect(runSteps([packaging])).rejects.toMatchObject({ failedStep: "release packaging", results: [{ status: "unavailable", name: "release packaging" }] });
  });

  test("full graph propagates a required step failure", async () => {
    await expect(runSteps([{ name: "required package", run: () => { throw new Error("packager exit 12"); } }])).rejects.toMatchObject({ failedStep: "required package", results: [{ status: "failed", reason: "packager exit 12" }] });
  });
});

describe("browser Node bundle status", () => {
  test("distinguishes missing, fresh, and stale artifacts with portable paths", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "gstack bundle status ü "));
    cleanup.push(root);
    const src = path.join(root, "browse", "src");
    const dist = path.join(root, "browse", "dist");
    fs.mkdirSync(src, { recursive: true }); fs.mkdirSync(dist, { recursive: true });
    fs.writeFileSync(path.join(src, "server.ts"), "source"); fs.writeFileSync(path.join(src, "bun-polyfill.cjs"), "source");
    expect(browserNodeBundleStatus(root)).toMatchObject({ exists: false, fresh: false });
    fs.writeFileSync(path.join(dist, "server-node.mjs"), "bundle"); fs.writeFileSync(path.join(dist, "bun-polyfill.cjs"), "polyfill");
    const future = new Date(Date.now() + 2_000);
    fs.utimesSync(path.join(dist, "server-node.mjs"), future, future); fs.utimesSync(path.join(dist, "bun-polyfill.cjs"), future, future);
    expect(browserNodeBundleStatus(root)).toMatchObject({ exists: true, fresh: true });
    const later = new Date(Date.now() + 4_000); fs.utimesSync(path.join(src, "server.ts"), later, later);
    expect(browserNodeBundleStatus(root)).toMatchObject({ exists: true, fresh: false });
  });
});
