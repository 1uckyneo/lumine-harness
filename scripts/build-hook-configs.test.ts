import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildHookConfigContents, hookConfigTemplates } from "./build-hook-configs.ts";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const contents = await buildHookConfigContents(repoRoot);

function commands(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap(commands);
  if (!value || typeof value !== "object") return [];
  const handler = value as {command?: string; args?: string[]; commandWindows?: string};
  if (handler.command && handler.args) {
    assert.equal(handler.command, "node");
    assert.equal(handler.args[0], "-e");
    return ['node -e "' + handler.args[1] + '" ' + handler.args[2]];
  }
  return Object.entries(value).flatMap(([key, item]) => ["command", "commandWindows"].includes(key) ? [String(item)] : commands(item));
}
function withoutCommands(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withoutCommands);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value).filter(([key]) => !["args", "commandWindows"].includes(key)).map(([key, item]) => [key, key === "command" ? "<shared-dispatcher>" : withoutCommands(item)]));
}
function shell(command: string, node: string, cwd: string, args = "", options: NodeJS.ProcessEnv = {}) {
  return spawnSync("/bin/sh", ["-c", `${command}${args ? ` ${args}` : ""}`], {
    cwd, input: '{"text":"保留 stdin"}', encoding: "utf8",
    env: { ...process.env, LUMINE_NODE: "", NODE_OPTIONS: "", PATH: path.dirname(node), ...options }
  });
}

function hookEntry(command: string): string {
  const entry = /[ '](adapters\/[a-z-]+\/hooks\/[a-z-]+\.mjs)'?$/.exec(command)?.[1];
  assert.ok(entry);
  return entry;
}

const codexStopEntry = "adapters/codex/hooks/stop-gate.mjs";

test("generated Hook configs preserve host protocol metadata and embed one shared preflight", () => {
  for (const { template, destination } of hookConfigTemplates) {
    const expected = JSON.parse(readFileSync(path.join(repoRoot, "skills/lumine-harness/src/adapter-launchers", template), "utf8"));
    const generated = JSON.parse(contents.get(destination)!);
    assert.deepEqual(withoutCommands(generated), withoutCommands(expected));
    for (const command of commands(generated)) {
      assert.ok(command.startsWith("node -e ") || command.startsWith('"${LUMINE_NODE:-node}" -e '));
      assert.match(command, /Generated from src\/adapter-launchers\/root-dispatcher\.ts/);
      assert.match(command, /UNSUPPORTED_NODE_RUNTIME/);
      assert.ok(command.indexOf("UNSUPPORTED_NODE_RUNTIME") < command.indexOf(".lumine\/root.json"));
    }
  }
});

test("supported native Node dispatch preserves space paths, stdin, arguments and child exit status", () => {
  const root = mkdtempSync(path.join(os.tmpdir(), "lumine-hook-launcher-"));
  const workspace = path.join(root, "项目 root with space's");
  const runtime = "runtime with space's";
  mkdirSync(path.join(workspace, ".lumine"), { recursive: true });
  writeFileSync(path.join(workspace, ".lumine/root.json"), JSON.stringify({ runtime }));
  try {
    for (const serialized of contents.values()) {
      for (const command of commands(JSON.parse(serialized))) {
        const entry = hookEntry(command);
        const childExitCode = entry === codexStopEntry ? 2 : 7;
        const hook = path.join(workspace, runtime, entry);
        mkdirSync(path.dirname(hook), { recursive: true });
        writeFileSync(hook, `let raw="";
for await (const part of process.stdin) raw += part;
process.stdout.write(JSON.stringify({raw,args:process.argv.slice(2),node:process.versions.node}));
process.exitCode=${childExitCode};
`);
        const result = shell(command, process.execPath, workspace, "--json --locale en --sentinel");
        assert.equal(result.status, childExitCode, result.stderr);
        const output = JSON.parse(result.stdout);
        assert.equal(output.raw, '{"text":"保留 stdin"}');
        assert.deepEqual(output.args, ["--json", "--locale", "en", "--sentinel"]);
        assert.equal(output.node, process.versions.node);
      }
    }
    const absent = mkdtempSync(path.join(root, "missing-root-"));
    const command = commands(JSON.parse(contents.values().next().value!))[0];
    const missing = shell(command, process.execPath, absent);
    assert.equal(missing.status, 2);
    assert.match(missing.stderr, /Lumine root not found/);

    // Antigravity executes hooks with CWD set to the directory containing .agents/hooks.json.
    const agDir = path.join(workspace, ".agents");
    mkdirSync(agDir, { recursive: true });
    for (const agCommand of commands(JSON.parse(contents.get("antigravity/hooks.json")!))) {
      const fromDotAgents = shell(agCommand, process.execPath, agDir);
      assert.equal(fromDotAgents.status, 7, fromDotAgents.stderr);
      assert.equal(JSON.parse(fromDotAgents.stdout).raw, '{"text":"保留 stdin"}');
    }
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("portable Hooks forward to a selected Node with spaces and the POSIX override works even without PATH", () => {
  const root = mkdtempSync(path.join(os.tmpdir(), "lumine-hook-node-override-"));
  try {
    const emptyPath = path.join(root, "empty-path");
    const selectedNode = path.join(root, "selected Node's binary");
    mkdirSync(emptyPath);
    symlinkSync(process.execPath, selectedNode);
    mkdirSync(path.join(root, ".lumine"));
    writeFileSync(path.join(root, ".lumine/root.json"), "{}");
    for (const serialized of contents.values()) {
      for (const command of commands(JSON.parse(serialized))) {
        const hook = path.join(root, ".lumine", hookEntry(command));
        mkdirSync(path.dirname(hook), { recursive: true });
        writeFileSync(hook, "process.stdout.write(process.versions.node);\n");
        const result = shell(command, process.execPath, root, "", { PATH: command.startsWith("node ") ? path.dirname(process.execPath) : emptyPath, LUMINE_NODE: selectedNode });
        assert.equal(result.status, 0, result.stderr);
        assert.equal(result.stdout, process.versions.node);
      }
    }
  } finally { rmSync(root, { recursive: true, force: true }); }
});

const unsupportedNodes: string[] = JSON.parse(process.env.LUMINE_TEST_UNSUPPORTED_NODE_BINARIES || "[]");
test("actual unsupported Node rejects every config before project access or stdin consumption", { skip: unsupportedNodes.length === 0 }, () => {
  const root = mkdtempSync(path.join(os.tmpdir(), "lumine-hook-launcher-old-node-"));
  mkdirSync(path.join(root, ".lumine"));
  writeFileSync(path.join(root, ".lumine/root.json"), "intentionally invalid marker");
  const guard = path.join(root, "read-guard.cjs");
  writeFileSync(guard, `const fs=require("node:fs");for(const method of ["existsSync","readFileSync","statSync","lstatSync","accessSync","readdirSync"]){const original=fs[method];fs[method]=function(file,...rest){if(String(file).includes(".lumine"))throw new Error("PROJECT_ACCESS_BEFORE_PREFLIGHT");return original.call(this,file,...rest)}}Object.defineProperty(process,"stdin",{get(){throw new Error("STDIN_READ_BEFORE_PREFLIGHT")}});\n`);
  try {
    for (const node of unsupportedNodes) for (const serialized of contents.values()) for (const command of commands(JSON.parse(serialized))) {
      const result = shell(command, node, root, "--json --locale en", { NODE_OPTIONS: `--require ${JSON.stringify(guard)}` });
      assert.equal(result.status, hookEntry(command) === codexStopEntry ? 1 : 2, result.stderr);
      assert.equal(result.stdout, "");
      const diagnostic = JSON.parse(result.stderr);
      assert.equal(diagnostic.code, "UNSUPPORTED_NODE_RUNTIME");
      assert.match(diagnostic.message, /Node.js/);
      assert.doesNotMatch(result.stderr, /PROJECT_ACCESS_BEFORE_PREFLIGHT|STDIN_READ_BEFORE_PREFLIGHT/);
    }
  } finally { rmSync(root, { recursive: true, force: true }); }
});
