import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { buildSessionStartContext } from "../../core/session-context.ts";
import { appendVerificationEvent } from "../../core/verification.ts";
import { findHarnessRoot } from "../../core/root-resolver.ts";
import { observeRuntimeProcess } from "../../core/runtime-environment.ts";

interface OpenCodePluginOptions { directory: string }
interface SystemTransformOutput { system: string[] }
interface CompactingOutput { context: string[] }
interface ToolInput { tool?: unknown; sessionID?: string }
interface HostEvent { type?: string }

export const HarnessPlugin = async ({ directory }: OpenCodePluginOptions) => {
  const root = findHarnessRoot(directory);
  if (!root) return {};
  // Embedded runtimes require their own host evidence; Bun's Node compatibility field is not a Node support verdict.
  const processRuntime = observeRuntimeProcess();
  const context = buildSessionStartContext({ root, cwd: directory });
  const observe = (input: ToolInput, event: "tool_before" | "tool_after" | "system_transform") => {
    if (input.sessionID) appendVerificationEvent(root, { product: "opencode", sessionId: input.sessionID, cwd: directory, event });
  };
  const audit = async (event: string, payload: Record<string, unknown> = {}): Promise<void> => {
    const dir = path.join(root, ".lumine", "local", "runtime", "opencode");
    await mkdir(dir, { recursive: true });
    await writeFile(
      path.join(dir, "latest-audit.json"),
      `${JSON.stringify({ event, at: new Date().toISOString(), processRuntime, ...payload }, null, 2)}\n`,
      "utf8"
    );
  };
  return {
    "experimental.chat.system.transform": async (input: ToolInput, output: SystemTransformOutput) => {
      observe(input, "system_transform");
      if (!output.system.includes(context)) output.system.push(context);
    },
    "experimental.session.compacting": async (_input: unknown, output: CompactingOutput) => {
      output.context.push(context);
    },
    "tool.execute.before": async (input: ToolInput) => { observe(input, "tool_before"); await audit("tool.execute.before", { tool: input.tool }); },
    "tool.execute.after": async (input: ToolInput) => { observe(input, "tool_after"); await audit("tool.execute.after", { tool: input.tool }); },
    event: async ({ event }: { event: HostEvent }) => {
      if (event.type === "session.idle") {
        await audit("session.idle", {
          stopGate: "unsupported",
          action: "audit_only",
          continuationDelivery: "manual_required"
        });
      }
    }
  };
};
