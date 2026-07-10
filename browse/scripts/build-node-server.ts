#!/usr/bin/env bun
import * as fs from "fs";
import * as path from "path";
import { atomicWriteText, ensureDirectory, run } from "../../lib/runtime";

export const REPO_ROOT = path.resolve(import.meta.dir, "..", "..");
export const NODE_BUNDLE = path.join(REPO_ROOT, "browse", "dist", "server-node.mjs");
export const NODE_POLYFILL = path.join(REPO_ROOT, "browse", "dist", "bun-polyfill.cjs");

const SOURCE = path.join(REPO_ROOT, "browse", "src", "server.ts");
const SOURCE_POLYFILL = path.join(REPO_ROOT, "browse", "src", "bun-polyfill.cjs");

export interface ArtifactStatus {
  exists: boolean;
  fresh: boolean;
  path: string;
  reason?: string;
}

export function browserNodeBundleStatus(root = REPO_ROOT): ArtifactStatus {
  const bundle = path.join(root, "browse", "dist", "server-node.mjs");
  const polyfill = path.join(root, "browse", "dist", "bun-polyfill.cjs");
  const inputs = [path.join(root, "browse", "src", "server.ts"), path.join(root, "browse", "src", "bun-polyfill.cjs")];
  if (!fs.existsSync(bundle) || !fs.existsSync(polyfill)) return { exists: false, fresh: false, path: bundle, reason: "generated browser Node bundle is missing" };
  const outputForInput = new Map([[inputs[0], bundle], [inputs[1], polyfill]]);
  const staleInput = inputs.find((input) => fs.existsSync(input) && fs.statSync(input).mtimeMs > fs.statSync(outputForInput.get(input)!).mtimeMs + 1);
  return staleInput ? { exists: true, fresh: false, path: bundle, reason: `older than ${path.relative(root, staleInput)}` } : { exists: true, fresh: true, path: bundle };
}

export async function buildBrowserNodeBundle(root = REPO_ROOT): Promise<void> {
  const source = path.join(root, "browse", "src", "server.ts");
  const sourcePolyfill = path.join(root, "browse", "src", "bun-polyfill.cjs");
  const dist = path.join(root, "browse", "dist");
  const output = path.join(dist, "server-node.mjs");
  ensureDirectory(dist);
  const result = await run(process.execPath, ["build", source, "--target=node", "--outfile", output, "--external", "playwright", "--external", "playwright-core", "--external", "diff", "--external", "bun:sqlite", "--external", "@ngrok/ngrok"], { cwd: root, stdout: "inherit", stderr: "inherit" });
  if (result.exitCode !== 0) throw new Error(`Bun Node-server bundle failed with exit code ${result.exitCode}`);
  let bundle = fs.readFileSync(output, "utf8")
    .replaceAll("import.meta.dir", "__browseNodeSrcDir")
    .replaceAll('import { Database } from "bun:sqlite";', "const Database = null; // bun:sqlite stubbed on Node");
  const newline = bundle.indexOf("\n");
  const header = [
    "// ── Windows Node.js compatibility (auto-generated) ──",
    'import { fileURLToPath as _ftp } from "node:url";',
    'import { dirname as _dn } from "node:path";',
    'const __browseNodeSrcDir = _dn(_dn(_ftp(import.meta.url))) + "/src";',
    '{ const _r = createRequire(import.meta.url); _r("./bun-polyfill.cjs"); }',
    "// ── end compatibility ──",
  ].join("\n");
  bundle = newline >= 0 ? `${bundle.slice(0, newline + 1)}${header}\n${bundle.slice(newline + 1)}` : `${bundle}\n${header}\n`;
  atomicWriteText(output, bundle);
  fs.copyFileSync(sourcePolyfill, path.join(dist, "bun-polyfill.cjs"));
}

if (import.meta.main) {
  console.log("Building Node-compatible server bundle...");
  await buildBrowserNodeBundle();
  console.log(`Node server bundle ready: ${NODE_BUNDLE}`);
}
