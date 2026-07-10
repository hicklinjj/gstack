import * as fs from "fs";
import * as path from "path";
import { resolveGstackPathPolicy, type PathContext } from "../runtime/paths";
export type LogLevel = "debug" | "info" | "warn" | "error";
export interface LogRecord { timestamp: string; level: LogLevel; component: string; message: string; session?: string; project?: string }
const SECRET = /(authorization\s*[:=]\s*(?:bearer\s+)?|token|secret|password|passwd|credential|api[_-]?key)\s*[=:]?\s*[^\s,;]+/gi;
const URL_SECRET = /([?&](?:access_token|token|api[_-]?key|password)=)[^&#\s]+/gi;
const USERINFO = /(https?:\/\/)[^\s/@:]+:[^\s/@]+@/gi;
const CONTROL = /[\0-\u001f\u007f-\u009f]/g;

export const redactLogMessage = (value: string) => value.replace(USERINFO, "$1<redacted>@").replace(URL_SECRET, "$1<redacted>").replace(SECRET, (match, prefix: string) => `${prefix.replace(/\s+$/, "")}=<redacted>`);
const safeText = (value: string) => redactLogMessage(value).replace(CONTROL, (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, "0")}`);
const safeId = (name: string, value: string | undefined) => { if (value === undefined) return undefined; if (!/^[A-Za-z0-9_.:@-]{1,128}$/.test(value)) throw new Error(`Invalid log ${name}`); return value; };
export function createLogRecord(level: LogLevel, component: string, message: string, extra: Partial<Pick<LogRecord, "session" | "project">> = {}): LogRecord { if (!/^[A-Za-z0-9_.-]{1,64}$/.test(component)) throw new Error("Invalid log component"); return { timestamp: new Date().toISOString(), level, component, message: safeText(message), ...(safeId("session", extra.session) === undefined ? {} : { session: extra.session }), ...(safeId("project", extra.project) === undefined ? {} : { project: extra.project }) }; }
export function formatLog(record: LogRecord, json = false): string { const safe = createLogRecord(record.level, record.component, record.message, { session: record.session, project: record.project }); safe.timestamp = record.timestamp; return json ? JSON.stringify(safe) : `${safe.timestamp} ${safe.level.toUpperCase()} [${safe.component}] ${safe.message}${safe.session ? ` session=${safe.session}` : ""}${safe.project ? ` project=${safe.project}` : ""}`; }

function assertNoLinks(target: string): void { let current = path.resolve(target); const parts: string[] = []; while (true) { parts.push(current); const parent = path.dirname(current); if (parent === current) break; current = parent; } for (const candidate of parts.reverse()) if (fs.existsSync(candidate) && fs.lstatSync(candidate).isSymbolicLink()) throw new Error("Logging path contains a symbolic link or junction"); }
export function appendLog(record: LogRecord, context: PathContext = {}): { ok: boolean; file: string; error?: string } { const root = path.resolve(resolveGstackPathPolicy(context).logs); const file = path.resolve(root, `${record.component}.jsonl`); try { if (path.dirname(file) !== root) throw new Error("Log file escapes logs root"); assertNoLinks(root); fs.mkdirSync(root, { recursive: true }); assertNoLinks(root); if (fs.existsSync(file) && !fs.lstatSync(file).isFile()) throw new Error("Log destination is not a regular file"); fs.appendFileSync(file, formatLog(record, true) + "\n", { encoding: "utf8", flag: "a" }); return { ok: true, file }; } catch (error) { return { ok: false, file, error: error instanceof Error ? safeText(error.message) : "Unknown file logging failure" }; } }
