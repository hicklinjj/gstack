export type InstallerHost = "claude" | "codex";
export type InstallScope = "user" | "project";
export type InstallMode = "copy" | "link" | "auto";
export type InstallerAction = "install" | "validate" | "repair" | "uninstall";

export interface InstallRequest {
  action: InstallerAction; hosts: InstallerHost[]; scope: InstallScope; mode: InstallMode;
  sourceRoot: string; projectRoot?: string; home?: string; targetRoot?: string;
  dryRun?: boolean; json?: boolean; platform?: NodeJS.Platform;
}
export type PlanOperation =
  | { kind: "mkdir"; path: string }
  | { kind: "copy" | "link"; source: string; path: string }
  | { kind: "remove"; path: string; reason: "stale" | "uninstall" }
  | { kind: "preserve"; path: string; reason: string }
  | { kind: "manifest"; path: string };
export interface OwnedEntry { path: string; kind: "file" | "link"; sha256?: string }
export interface InstallManifest { schemaVersion: 1; host: InstallerHost; scope: InstallScope; mode: "copy" | "link"; gstackVersion: string; sourceRoot?: string; installedAt: string; entries: OwnedEntry[] }
export interface InstallPlan { request: InstallRequest; root: string; host: InstallerHost; effectiveMode: "copy" | "link"; operations: PlanOperation[]; warnings: string[]; manifest: InstallManifest }
export interface InstallResult { ok: boolean; action: InstallerAction; plans: InstallPlan[]; applied: number; warnings: string[]; errors: string[] }
export interface ApplyOptions { failBefore?: (operation: PlanOperation, index: number) => void; failAfter?: (operation: PlanOperation, index: number) => void; failManifestAfterTemporaryWrite?: () => void }
