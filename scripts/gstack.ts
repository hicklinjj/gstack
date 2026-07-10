#!/usr/bin/env bun
import * as fs from "fs";
import * as path from "path";
import { collectDoctorReport, formatDoctorReport } from "./doctor";
import { loadCommandConfig, redactedConfig } from "../lib/command/config";

const argv = process.argv.slice(2);
const ROOT = path.resolve(import.meta.dir, "..");
const usage = "Usage: gstack <paths|doctor|config doctor|version|install> [arguments]";
function fail(message: string): never { process.stderr.write(`${message}\n${usage}\n`); process.exit(2); }
function count(args: string[], flag: string): number { return args.filter((arg) => arg === flag).length; }
function jsonOnly(args: string[], command: string): boolean { if (count(args, "--json") > 1) fail(`${command}: duplicate --json`); const unknown = args.filter((arg) => arg !== "--json"); if (unknown.length) fail(`${command}: unknown option ${unknown[0]}`); return args[0] === "--json"; }
function delegate(script: string, args: string[]): number { const executable = path.resolve(process.execPath); const entry = path.resolve(import.meta.dir, script); const result = Bun.spawnSync([executable, entry, ...args], { cwd: ROOT, env: process.env, stdin: "inherit", stdout: "inherit", stderr: "inherit" }); return result.exitCode; }

const command = argv[0];
if (!command || command === "--help" || command === "help") { if (argv.length > 1) fail("Global help accepts no arguments"); process.stdout.write(`${usage}\n`); process.exit(0); }
if (command.startsWith("-")) fail(`Unknown global option: ${command}`);
const rest = argv.slice(1);
if (rest.includes("--help")) { if (rest.length !== 1) fail(`${command}: --help cannot be combined with other arguments`); process.stdout.write(`${usage}\n`); process.exit(0); }
if (command === "paths") process.exit(delegate("gstack-paths.ts", rest));
if (command === "doctor") { const json = jsonOnly(rest, "doctor"); const report = await collectDoctorReport(); process.stdout.write(`${json ? JSON.stringify(report, null, 2) : formatDoctorReport(report)}\n`); process.exit(report.findings.some((finding) => !finding.available && finding.category === "required-prerequisite") ? 1 : 0); }
if (command === "config") { if (rest[0] !== "doctor") fail("config requires the exact subcommand 'doctor'"); const json = jsonOnly(rest.slice(1), "config doctor"); const config = loadCommandConfig(); const output = redactedConfig(config); process.stdout.write(json ? `${JSON.stringify(output, null, 2)}\n` : `Configuration: ${config.status}\nSource: ${config.source}\nFile: ${output.file}${config.errors.length ? `\nErrors:\n${config.errors.map((error) => `  ${error}`).join("\n")}` : ""}\n`); process.exit(["valid", "missing"].includes(config.status) ? 0 : 2); }
if (command === "version") { const json = jsonOnly(rest, "version"); const version = fs.readFileSync(path.join(ROOT, "VERSION"), "utf8").trim(); process.stdout.write(`${json ? JSON.stringify({ version }) : version}\n`); process.exit(0); }
if (command === "install") process.exit(delegate("install-gstack.ts", rest));
fail(`Unknown command: ${command}`);
