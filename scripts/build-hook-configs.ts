import { build } from "esbuild";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

export const hookConfigTemplates = [
  { template: "codex-hooks.json", destination: "codex/hooks.json" },
  { template: "antigravity-hooks.json", destination: "antigravity/hooks.json" },
  { template: "qoder-hooks.json", destination: "qoder/settings.json" },
  { template: "trae-hooks.json", destination: "trae/hooks.json" },
  { template: "deepseek-harness-hooks.json", destination: "harness/adapters/deepseek-harness/hooks.json" }
] as const;

function shellQuote(value: string): string { return `'${value.replaceAll("'", `'"'"'`)}'`; }

/** Keep JS visible and free of shell expansions in sh, PowerShell and cmd.exe. */
function portableScript(output: string): string {
  const js = output.trim().replace(/\r?\n/g, " ").replace(/"(?:[^"\\]|\\.)*"/g, literal =>
    "'" + literal.slice(1, -1).replaceAll("'", "\\'") + "'");
  if (/["%`]|\\{2}|\$[A-Za-z_({0-9]/.test(js)) throw new Error("Unsafe character in generated Hook command");
  return js;
}

function renderCommands(value: unknown, dispatcher: string): unknown {
  if (Array.isArray(value)) return value.map((item) => renderCommands(item, dispatcher));
  if (!value || typeof value !== "object") return value;
  const obj = value as Record<string, unknown>;
  if (!("command" in obj)) return Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, renderCommands(v, dispatcher)]));
  if (typeof obj.command !== "string" || !obj.command.startsWith("@lumine-hook:")) throw new Error("Hook command must reference the shared dispatcher.");
  const entry = obj.command.slice("@lumine-hook:".length);
  if (!/^adapters\/[a-z-]+\/hooks\/[a-z-]+\.mjs$/.test(entry)) throw new Error("Invalid Hook entry: " + entry);
  if (entry.startsWith("adapters/qoder/")) return { ...obj, command: "node", args: ["-e", dispatcher, entry] };
  const command = 'node -e "' + dispatcher + '" ' + entry;
  if (entry.startsWith("adapters/codex/")) return {
    ...obj, command: '"$' + '{LUMINE_NODE:-node}" -e ' + shellQuote(dispatcher) + " " + shellQuote(entry), commandWindows: command
  };
  return { ...obj, command };
}

/** Generated host configs share the exact preflight implementation, including localized diagnostics. */
export async function buildHookConfigContents(repoRoot: string): Promise<Map<string, string>> {
  const source = path.join(repoRoot, "skills/lumine-harness/src/adapter-launchers");
  const result = await build({
    entryPoints: [path.join(source, "root-dispatcher.ts")],
    bundle: true, platform: "node", format: "cjs", target: "node18", supported: { "template-literal": false },
    minify: true, treeShaking: true, legalComments: "none", write: false,
    banner: { js: "/* Generated from src/adapter-launchers/root-dispatcher.ts and the shared Node policy. */" }
  });
  const dispatcher = portableScript(result.outputFiles[0].text);
  return new Map(hookConfigTemplates.map(({ template, destination }) => {
    const payload = JSON.parse(readFileSync(path.join(source, template), "utf8"));
    return [destination, `${JSON.stringify(renderCommands(payload, dispatcher), null, 2)}\n`];
  }));
}

export async function synchronizeHookConfigs(repoRoot: string, mode: "write" | "check"): Promise<void> {
  const contents = await buildHookConfigContents(repoRoot);
  const stale: string[] = [];
  for (const [relative, expected] of contents) {
    const destination = path.join(repoRoot, "skills/lumine-harness/assets", relative);
    const actual = existsSync(destination) ? readFileSync(destination, "utf8") : null;
    if (actual === expected) continue;
    if (mode === "write") {
      mkdirSync(path.dirname(destination), { recursive: true });
      writeFileSync(destination, expected);
    }
    else stale.push(relative);
  }
  if (stale.length) throw new Error(`Generated Hook configs are stale: ${stale.join(", ")}. Run pnpm runtime:build.`);
}
