export type StepStatus = "completed" | "skipped" | "unavailable" | "failed";

export interface OrchestrationStep {
  name: string;
  optional?: boolean;
  unavailableReason?: string;
  run: () => void | Promise<void>;
}

export interface StepResult {
  name: string;
  status: StepStatus;
  reason?: string;
  durationMs: number;
}

export class OrchestrationError extends Error {
  constructor(public readonly results: StepResult[], public readonly failedStep: string, public readonly cause: unknown) {
    super(`Step failed: ${failedStep}`);
    this.name = "OrchestrationError";
  }
}

export async function runSteps(steps: readonly OrchestrationStep[]): Promise<StepResult[]> {
  const results: StepResult[] = [];
  for (const step of steps) {
    const started = Date.now();
    if (step.unavailableReason) {
      const status: StepStatus = step.optional ? "skipped" : "unavailable";
      results.push({ name: step.name, status, reason: step.unavailableReason, durationMs: Date.now() - started });
      if (!step.optional) throw new OrchestrationError(results, step.name, new Error(step.unavailableReason));
      continue;
    }
    try {
      await step.run();
      results.push({ name: step.name, status: "completed", durationMs: Date.now() - started });
    } catch (error) {
      results.push({ name: step.name, status: "failed", reason: error instanceof Error ? error.message : String(error), durationMs: Date.now() - started });
      throw new OrchestrationError(results, step.name, error);
    }
  }
  return results;
}

export function formatStepSummary(results: readonly StepResult[]): string {
  const lines = ["Build summary:"];
  for (const result of results) lines.push(`  ${result.status.padEnd(11)} ${result.name}${result.reason ? ` — ${result.reason}` : ""}`);
  return lines.join("\n");
}
