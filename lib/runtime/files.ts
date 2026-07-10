import * as fs from "fs";
import * as path from "path";
import { randomBytes } from "crypto";

export interface FileSystemAdapter {
  mkdirSync: typeof fs.mkdirSync;
  writeFileSync: typeof fs.writeFileSync;
  renameSync: typeof fs.renameSync;
  rmSync: typeof fs.rmSync;
  chmodSync: typeof fs.chmodSync;
}

const nativeFs: FileSystemAdapter = fs;

export function ensureDirectory(directory: string, mode?: number, adapter: FileSystemAdapter = nativeFs): void {
  adapter.mkdirSync(directory, { recursive: true, ...(process.platform !== "win32" && mode !== undefined ? { mode } : {}) });
}

export interface AtomicWriteOptions {
  encoding?: BufferEncoding;
  mode?: number;
  platform?: NodeJS.Platform;
  fs?: FileSystemAdapter;
}

export class AtomicWriteError extends Error {
  readonly code = "GSTACK_ATOMIC_WRITE_FAILED";
  constructor(
    public readonly destination: string,
    public readonly operation: "write-temporary" | "replace-destination" | "set-mode",
    public readonly temporaryCleaned: boolean,
    public readonly cause: unknown,
  ) {
    super(`Atomic write failed during ${operation}: ${destination}`);
    this.name = "AtomicWriteError";
  }
}

export function atomicWriteFile(filePath: string, data: string | Uint8Array, options: AtomicWriteOptions = {}): void {
  const adapter = options.fs ?? nativeFs;
  const platform = options.platform ?? process.platform;
  ensureDirectory(path.dirname(filePath), undefined, adapter);
  const temporary = path.join(path.dirname(filePath), `.${path.basename(filePath)}.${process.pid}.${randomBytes(6).toString("hex")}.tmp`);
  let operation: AtomicWriteError["operation"] = "write-temporary";
  try {
    adapter.writeFileSync(temporary, data, { ...(typeof data === "string" ? { encoding: options.encoding ?? "utf8" } : {}), ...(platform !== "win32" && options.mode !== undefined ? { mode: options.mode } : {}) });
    operation = "replace-destination";
    adapter.renameSync(temporary, filePath);
    if (platform !== "win32" && options.mode !== undefined) {
      operation = "set-mode";
      adapter.chmodSync(filePath, options.mode);
    }
  } catch (error) {
    let temporaryCleaned = false;
    try {
      adapter.rmSync(temporary, { force: true });
      temporaryCleaned = true;
    } catch { /* cleanup status is reported on the structured error */ }
    throw new AtomicWriteError(filePath, operation, temporaryCleaned, error);
  }
}

export const atomicWriteText = (filePath: string, text: string, options: AtomicWriteOptions = {}) => atomicWriteFile(filePath, text, options);
