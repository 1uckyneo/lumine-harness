import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import type { HarnessAdapterCapability, HarnessProduct } from "./contracts.ts";

// These checks describe the project files only. Loading a plugin or trusting a Hook is a host action.
export function completeEntry(root: string, runtime: string, product: HarnessProduct, file: string, capability: HarnessAdapterCapability, packaged = false): boolean {
  const folder = path.join(runtime, "adapters", product);
  const read = (file: string) => readFileSync(file, "utf8");
  try {
    if (product === "opencode") return (packaged || path.join(root, ".lumine") === runtime) && read(file).includes("adapters/opencode/plugin-main.mjs")
      && existsSync(path.join(folder, "plugin-main.mjs"));
    if (!existsSync(path.join(runtime, "adapters/hook-bootstrap.mjs"))) return false;
    if (product === "codex" && !["session-start-context", "stop-gate"].every(name =>
      existsSync(path.join(folder, "hooks/lib", name + ".mjs")))) return false;
    if (product === "deepseek-harness") {
      const pkg = JSON.parse(read(file));
      if (!capability.repositoryTestedBridgeVersion || pkg.dsh?.bundle?.patch !== "./cordis.patch.yml" ||
          pkg.dependencies?.["@deepseek-ai/dsh-hooks-codex"] !== capability.repositoryTestedBridgeVersion) return false;
      const patch = read(path.join(folder, "bundle", "cordis.patch.yml"));
      const config = /^\s*configPath:\s*(\S+)\s*$/m.exec(patch)?.[1];
      file = path.join(folder, "hooks.json");
      if (!config || (packaged ? config !== "./.lumine/adapters/deepseek-harness/hooks.json" : path.resolve(root, config) !== file) || !patch.includes("@deepseek-ai/dsh-hooks-codex")) return false;
    }
    const bootstrap = (value: unknown) => typeof value === "string" && value.includes("root-dispatcher.ts") &&
      value.includes("root.json") && value.includes("LUMINE_NODE") && value.includes("process.execArgv");
    const config = JSON.parse(read(file));
    const hooks = config[product === "antigravity" ? "lumine-harness" : "hooks"];
    const entries: Record<string, string> = {
      SessionStart: "session-start", Stop: product === "codex" ? "stop-gate" : "stop",
      ...((product === "qoder" || product === "deepseek-harness") && {
        UserPromptSubmit: "prompt-submit", PreToolUse: "tool-before", PostToolUse: "tool-after"
      })
    };
    return Object.entries(entries).every(([event, name]) => Array.isArray(hooks?.[event]) && hooks[event].some((group: { hooks?: unknown[] }) => {
      const handlers = group?.hooks ?? [group];
      return Array.isArray(handlers) && handlers.some(handler => {
        const { type, command, commandWindows, args } = (handler ?? {}) as Record<string, unknown>;
        if (type !== "command" || typeof command !== "string") return false;
        const script = "adapters/" + product + "/hooks/" + (product === "deepseek-harness" ? "dispatch" : name) + ".mjs";
        if (!existsSync(path.join(runtime, script)) || !existsSync(path.join(runtime, script.replace(/\.mjs$/, ".main.mjs")))) return false;
        if (product === "qoder") return command === "node" && Array.isArray(args) && args.length === 3 &&
          args[0] === "-e" && bootstrap(args[1]) && args[2] === script;
        const direct = (value: unknown) => typeof value === "string" && value.startsWith('node -e "') &&
          bootstrap(value) && value.endsWith('" ' + script);
        if (product === "codex") return direct(commandWindows) && command.startsWith('"${LUMINE_NODE:-node}" -e ') &&
          bootstrap(command) && command.endsWith(" '" + script + "'");
        return direct(command);
      });
    }));
  } catch { return false; }
}
