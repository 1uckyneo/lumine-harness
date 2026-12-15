#!/usr/bin/env node
import { isMainModule, loadNodeMain, unavailableNodeRuntime } from "./node-bootstrap.ts";

const implementation = await loadNodeMain(() => import("./workflow-cli-main.ts"), { entryUrl: import.meta.url });
export const runWorkflowCommand: typeof import("./workflow-cli-main.ts").runWorkflowCommand = implementation
  ? implementation.runWorkflowCommand
  : unavailableNodeRuntime;

if (implementation && isMainModule(import.meta.url)) {
  implementation.runWorkflowCli();
}
