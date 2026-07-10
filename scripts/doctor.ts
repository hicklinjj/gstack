#!/usr/bin/env bun
import * as fs from "fs";
import * as path from "path";
import { discoverExecutable, platformDiagnostic, runDiscovered, type CapabilityCheck } from "../lib/runtime";
import { browserNodeBundleStatus } from "../browse/scripts/build-node-server";

export type DiagnosticCategory = "required-prerequisite" | "optional-capability" | "generated-artifact" | "unsupported-platform" | "repository-configuration";
export interface DoctorFinding { name: string; available: boolean; category: DiagnosticCategory; detail: string; }
export interface DoctorReport { repositoryRoot: string; platform: ReturnType<typeof platformDiagnostic>; findings: DoctorFinding[]; capabilities: CapabilityCheck[]; }

const ROOT = path.resolve(import.meta.dir, "..");

async function toolFinding(name: string, command: string, versionArgs: string[], required: boolean): Promise<DoctorFinding> {
  const found = discoverExecutable(command);
  if (found.status !== "found") return { name, available: false, category: required ? "required-prerequisite" : "optional-capability", detail: found.status === "error" ? found.errors.map((error) => error.message).join("; ") : "not found on PATH" };
  if (found.launch.mode !== "direct") return { name, available: false, category: required ? "required-prerequisite" : "optional-capability", detail: found.launch.reason };
  const result = await runDiscovered(found, versionArgs);
  return { name, available: result.exitCode === 0, category: required ? "required-prerequisite" : "optional-capability", detail: result.exitCode === 0 ? `${found.path} — ${(result.stdout || result.stderr).trim().split(/\r?\n/)[0]}` : `version command exited ${result.exitCode}` };
}

export async function collectDoctorReport(root = ROOT): Promise<DoctorReport> {
  const findings: DoctorFinding[] = [];
  findings.push({ name: "Bun", available: true, category: "required-prerequisite", detail: `${process.execPath} — ${Bun.version}` });
  findings.push(await toolFinding("Node.js", "node", ["--version"], true));
  findings.push(await toolFinding("Git", "git", ["--version"], true));
  findings.push(await toolFinding("Bash", "bash", ["--version"], false));
  findings.push({ name: "Dependencies", available: fs.existsSync(path.join(root, "node_modules", "playwright", "package.json")), category: "required-prerequisite", detail: fs.existsSync(path.join(root, "node_modules", "playwright", "package.json")) ? "installed" : "node_modules is incomplete; run bun install --frozen-lockfile" });
  const bundle = browserNodeBundleStatus();
  findings.push({ name: "Browser Node bundle", available: bundle.exists && bundle.fresh, category: "generated-artifact", detail: bundle.fresh ? bundle.path : bundle.reason ?? "missing" });
  findings.push({ name: "Repository package", available: fs.existsSync(path.join(root, "package.json")) && fs.existsSync(path.join(root, "scripts", "gen-skill-docs.ts")), category: "repository-configuration", detail: root });
  const requiredReady = findings.filter((finding) => finding.category === "required-prerequisite" || finding.category === "repository-configuration").every((finding) => finding.available);
  const capabilities: CapabilityCheck[] = [
    { name: "skill-generation", supported: requiredReady, reasons: requiredReady ? [] : ["required prerequisite missing"] },
    { name: "portable-core-build", supported: requiredReady, reasons: requiredReady ? [] : ["required prerequisite missing"] },
    { name: "native-windows-tests", supported: requiredReady && bundle.exists && bundle.fresh, reasons: requiredReady && bundle.exists && bundle.fresh ? [] : [bundle.reason ?? "required prerequisite missing"] },
    { name: "portable-installer", supported: findings.some(f => f.name === "Bun" && f.available), reasons: findings.some(f => f.name === "Bun" && f.available) ? [] : ["Bun is required"] },
    { name: "portable-command-foundation", supported: true, reasons: [] },
    { name: "release-packaging", supported: false, reasons: ["deferred platform-specific capability"] },
  ];
  return { repositoryRoot: root, platform: platformDiagnostic(capabilities), findings, capabilities };
}

export function formatDoctorReport(report: DoctorReport): string {
  const lines = [`gstack doctor`, `  OS: ${report.platform.os.family} (${report.platform.os.platform}) ${report.platform.architecture.process}`, `  Repository: ${report.repositoryRoot}`, "", "Checks:"];
  for (const finding of report.findings) lines.push(`  ${finding.available ? "OK" : "MISSING"} ${finding.name} [${finding.category}] — ${finding.detail}`);
  lines.push("", "Capabilities:");
  for (const capability of report.capabilities) lines.push(`  ${capability.supported ? "AVAILABLE" : "UNAVAILABLE"} ${capability.name}${capability.reasons.length ? ` — ${capability.reasons.join("; ")}` : ""}`);
  return lines.join("\n");
}

if (import.meta.main) {
  const report = await collectDoctorReport();
  console.log(process.argv.includes("--json") ? JSON.stringify(report, null, 2) : formatDoctorReport(report));
  process.exitCode = report.findings.some((finding) => !finding.available && finding.category === "required-prerequisite") ? 1 : 0;
}
