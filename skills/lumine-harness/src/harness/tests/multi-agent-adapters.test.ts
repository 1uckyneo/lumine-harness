import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { formatSkillResult } from "../adapter-manager.ts";
import { findHarnessRoot } from "../core/root-resolver.ts";
import { inspectSharedSkillCatalog } from "../core/skill-catalog.ts";
import { evaluateStopPolicy } from "../core/stop-policy.ts";
import { initializeSessionState } from "../core/work-status.ts";
import { observationFilePath } from "../core/verification.ts";
import { resolveHarnessRuntimeRoot, resolveSkillAssetsRoot } from "../core/runtime-layout.ts";
import type {
  AdapterCapabilityName,
  AdapterCapabilityResult,
  CapabilityEvidenceLevel,
  CapabilityResult,
  HarnessAdapterCapability,
  HarnessProduct,
  HarnessSessionInput
} from "../core/contracts.ts";

interface HookPayload {
  cwd?: string;
  [key: string]: unknown;
}

interface CapabilityProductFixture extends Omit<HarnessAdapterCapability, "capabilities" | "continuation"> {
  capabilities: Record<AdapterCapabilityName, AdapterCapabilityResult>;
  continuation: NonNullable<HarnessAdapterCapability["continuation"]>;
  repositoryTestedBridgeVersion?: string;
  verifiedBridgeVersion?: string;
}

interface CapabilityManifestFixture {
  schemaVersion: number;
  skillSource: string;
  products: Record<HarnessProduct, CapabilityProductFixture>;
}

interface HookConfigFixture {
  hooks: {
    Stop?: Array<{ loop_limit: number }>;
  };
}

const HARNESS_DIR = resolveHarnessRuntimeRoot(import.meta.url);
const ROOT = resolveSkillAssetsRoot(import.meta.url);

function sourcePath(relative: string): string {
  if (relative.startsWith(".lumine/")) return path.join(HARNESS_DIR, relative.slice(".lumine/".length));
  if (relative.startsWith(".agents/skills/")) return path.join(ROOT, "skills", relative.slice(".agents/skills/".length));
  if (relative === ".agents/hooks.json") return path.join(ROOT, "antigravity", "hooks.json");
  return path.join(ROOT, relative.replace(/^\./, ""));
}

function tempHarness(): string {
  const root = mkdtempSync(path.join(os.tmpdir(), "harness-adapter-test-"));
  mkdirSync(path.join(root, ".lumine"), { recursive: true });
  writeFileSync(path.join(root, ".lumine", "root.json"), '{"schemaVersion":2,"kind":"lumine-root"}\n');
  return root;
}

function runHook(relative: string, payload: HookPayload) {
  const sourceMode = import.meta.url.endsWith(".ts") && relative.startsWith(".lumine/");
  const file = sourceMode ? path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", relative.slice(".lumine/".length).replace(/\.mjs$/, ".ts")) : sourcePath(relative);
  return spawnSync(process.execPath, [...(sourceMode ? ["--import", "tsx"] : []), file], { cwd: sourceMode ? path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../..") : payload.cwd ?? ROOT, input: JSON.stringify(payload), encoding: "utf8" });
}

function writeSharedSkill(root: string, name: string, description: string, body = "Follow the canonical workflow."): string {
  const file = path.join(root, ".agents", "skills", name, "SKILL.md");
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, `---\nname: ${name}\ndescription: ${description}\n---\n\n# ${name}\n\n${body}\n`, "utf8");
  return file;
}

test("root lookup crosses nested Git boundaries", () => {
  const root = tempHarness();
  const child = path.join(root, "child", "repo");
  mkdirSync(path.join(child, ".git"), { recursive: true });
  try { assert.equal(findHarnessRoot(child), root); }
  finally { rmSync(root, { recursive: true, force: true }); }
});

test("stateless Stop Policy allows clean or unchanged workspace silently without WORK_STATUS ceremony", () => {
  const root = tempHarness();
  try {
    const qa: HarnessSessionInput = { product: "antigravity", sessionId: "qa-turn", cwd: root };
    initializeSessionState(root, qa);
    assert.equal(evaluateStopPolicy(qa, { root }).action, "allow");
    assert.equal(evaluateStopPolicy({ product: "codex", sessionId: "clean-turn", cwd: root }, { root }).action, "allow");
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("Antigravity SessionStart and Stop translate camelCase payloads, non-normal terminations, and record passive observations", () => {
  const root = tempHarness();
  mkdirSync(path.join(root, ".agents"), { recursive: true });
  const common = {
    conversationId: "ag-conv-1",
    workspacePaths: [root],
    cwd: root
  };
  try {
    const start = runHook(".lumine/adapters/antigravity/hooks/session-start.mjs", {
      ...common,
      cwd: path.join(root, ".agents"),
      hookEventName: "SessionStart"
    });
    assert.equal(start.status, 0, start.stderr);
    const startOutput = JSON.parse(start.stdout) as { injectSteps: Array<{ systemMessage: { systemMessage: string } }> };
    assert.match(startOutput.injectSteps[0].systemMessage.systemMessage, /Lumine project context/);

    const canceled = runHook(".lumine/adapters/antigravity/hooks/stop.mjs", {
      ...common,
      hookEventName: "Stop",
      terminationReason: "USER_CANCELED",
      fullyIdle: true
    });
    assert.equal(canceled.status, 0, canceled.stderr);
    assert.deepEqual(JSON.parse(canceled.stdout), {});

    const busy = runHook(".lumine/adapters/antigravity/hooks/stop.mjs", {
      ...common,
      hookEventName: "Stop",
      terminationReason: "NO_TOOL_CALL",
      fullyIdle: false
    });
    assert.equal(busy.status, 0, busy.stderr);
    assert.deepEqual(JSON.parse(busy.stdout), {});

    const errored = runHook(".lumine/adapters/antigravity/hooks/stop.mjs", {
      ...common,
      hookEventName: "Stop",
      terminationReason: "ERROR",
      error: "network failed",
      fullyIdle: true
    });
    assert.equal(errored.status, 0, errored.stderr);
    assert.deepEqual(JSON.parse(errored.stdout), {});

    const normal = runHook(".lumine/adapters/antigravity/hooks/stop.mjs", {
      ...common,
      hookEventName: "Stop",
      terminationReason: "NO_TOOL_CALL",
      fullyIdle: true
    });
    assert.equal(normal.status, 0, normal.stderr);
    assert.deepEqual(JSON.parse(normal.stdout), {});

    assert.equal(existsSync(observationFilePath(root, "antigravity")), true);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("Qoder supports SessionStart and blocks mutation until the routed public Skill was read", () => {
  const root = tempHarness();
  const skill = writeSharedSkill(root, "lumine-run", "Run an approved Tasks plan");
  const securitySkill = writeSharedSkill(root, "security-audit", "Audit authentication and authorization");
  const common = { session_id: "qoder-route", cwd: root };
  try {
    const start = runHook(".lumine/adapters/qoder/hooks/session-start.mjs", { ...common, hook_event_name: "SessionStart", source: "startup" });
    assert.equal(start.status, 0, start.stderr);
    assert.match(start.stdout, /Lumine project context/);

    const prompt = runHook(".lumine/adapters/qoder/hooks/prompt-submit.mjs", { ...common, hook_event_name: "UserPromptSubmit", prompt: "使用 $security-audit 并授权 lumine-run 进入实施" });
    assert.equal(prompt.status, 0, prompt.stderr);
    assert.match(prompt.stdout, /lumine-run\/SKILL\.md/);
    assert.match(prompt.stdout, /security-audit\/SKILL\.md/);
    const blocked = runHook(".lumine/adapters/qoder/hooks/tool-before.mjs", { ...common, hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command: "npm test" } });
    assert.match(blocked.stdout, /permissionDecision":"deny/);
    runHook(".lumine/adapters/qoder/hooks/tool-after.mjs", {
      ...common,
      hook_event_name: "PostToolUse",
      tool_name: "Read",
      tool_input: { file_path: path.relative(root, skill) }
    });
    const stillBlocked = runHook(".lumine/adapters/qoder/hooks/tool-before.mjs", { ...common, hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command: "npm test" } });
    assert.match(stillBlocked.stdout, /security-audit/);
    const before = (tool_name: string) => runHook(".lumine/adapters/qoder/hooks/tool-before.mjs", {
      ...common, hook_event_name: "PreToolUse", tool_name, tool_input: {}
    }).stdout;
    for (const failure of [{ tool_response: { success: false, error: "denied" } },
      { toolResponse: { is_error: true } }, { output: { isError: true } }, { success: false }]) {
      runHook(".lumine/adapters/qoder/hooks/tool-after.mjs", { ...common, hook_event_name: "PostToolUse",
        tool_name: "ReadFile", tool_input: { file_path: securitySkill }, ...failure });
      assert.match(before("Write"), /security-audit/);
    }
    for (const response of ["security-audit", "Failed to load " + securitySkill, "Mentioned " + securitySkill, { path: "/global/skills/security-audit/SKILL.md" }]) {
      runHook(".lumine/adapters/qoder/hooks/tool-after.mjs", { ...common, hook_event_name: "PostToolUse",
        tool_name: "Skill", tool_input: { name: "security-audit", path: securitySkill }, tool_response: response });
      for (const name of ["SearchReplace", "RunCommand", "PowerShell", "Write"]) assert.match(before(name), /security-audit/);
      assert.equal(before("ReadFile"), "");
    }
    runHook(".lumine/adapters/qoder/hooks/tool-after.mjs", {
      ...common,
      hook_event_name: "PostToolUse",
      tool_name: "Read",
      tool_input: { file_path: path.relative(root, securitySkill) }
    });
    const allowed = runHook(".lumine/adapters/qoder/hooks/tool-before.mjs", { ...common, hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command: "npm test" } });
    assert.equal(allowed.stdout, "");
    for (const name of ["SearchReplace", "RunCommand", "PowerShell", "Write"]) assert.equal(before(name), "");

    const evidence = observationFilePath(root, "qoder");
    assert.equal(existsSync(evidence), true);
    assert.doesNotMatch(readFileSync(evidence, "utf8"), /使用 \$security-audit/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("one malformed shared Skill does not hide valid Skills", () => {
  const root = tempHarness();
  writeSharedSkill(root, "security-audit", "Audit authentication and authorization");
  const malformed = path.join(root, ".agents", "skills", "broken-skill", "SKILL.md");
  mkdirSync(path.dirname(malformed), { recursive: true });
  writeFileSync(malformed, "---\nname: Broken Skill\n---\n\nMissing a valid name and description.\n", "utf8");
  try {
    const catalog = inspectSharedSkillCatalog(root);
    assert.deepEqual(catalog.skills.map((skill) => skill.name), ["security-audit"]);
    assert.equal(catalog.diagnostics.length, 1);
    assert.equal(catalog.diagnostics[0].code, "invalid-skill");
    assert.match(catalog.diagnostics[0].file, /broken-skill\/SKILL\.md/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("DeepSeek Harness bridge verifies native Skill evidence before mutation", () => {
  const root = tempHarness();
  writeSharedSkill(root, "lumine-run", "Run an approved Exec Plan");
  const common = { session_id: "dsh-route", cwd: root };
  try {
    runHook(".lumine/adapters/deepseek-harness/hooks/dispatch.mjs", { ...common, hook_event_name: "SessionStart", source: "startup" });
    const prompt = runHook(".lumine/adapters/deepseek-harness/hooks/dispatch.mjs", { ...common, hook_event_name: "UserPromptSubmit", prompt: "授权 lumine-run 进入实施" });
    assert.match(prompt.stdout, /lumine-run/);
    const blocked = runHook(".lumine/adapters/deepseek-harness/hooks/dispatch.mjs", { ...common, hook_event_name: "PreToolUse", tool_name: "bash", tool_input: { command: "npm test" } });
    assert.match(blocked.stdout, /permissionDecision":"deny/);
    runHook(".lumine/adapters/deepseek-harness/hooks/dispatch.mjs", { ...common, hook_event_name: "PostToolUse", tool_name: "skill", tool_response: "Loaded skill metadata: name: lumine-run" });
    assert.match(runHook(".lumine/adapters/deepseek-harness/hooks/dispatch.mjs", {
      ...common, hook_event_name: "PreToolUse", tool_name: "bash" }).stdout, /permissionDecision":"deny/);
    runHook(".lumine/adapters/deepseek-harness/hooks/dispatch.mjs", { ...common, hook_event_name: "PostToolUse",
      tool_name: "skill", tool_response: "Source: " + path.join(root, ".agents", "skills", "lumine-run", "SKILL.md") });
    const allowed = runHook(".lumine/adapters/deepseek-harness/hooks/dispatch.mjs", { ...common, hook_event_name: "PreToolUse", tool_name: "bash", tool_input: { command: "npm test" } });
    assert.equal(allowed.stdout, "");
    const stop = runHook(".lumine/adapters/deepseek-harness/hooks/dispatch.mjs", { ...common, hook_event_name: "Stop", last_assistant_message: null, stop_hook_active: false });
    assert.equal(stop.status, 0, stop.stderr);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("repository keeps one canonical Skill source and capability boundaries remain explicit", () => {
  for (const relative of [
    ".qoder/skills",
    ".trae/skills",
    ".qoder/rules",
    ".trae/rules",
    ".dsh/skills",
    ".antigravity/skills",
    ".antigravity/rules"
  ]) {
    assert.equal(existsSync(sourcePath(relative)), false, relative);
  }
  const manifest = JSON.parse(readFileSync(sourcePath(".lumine/adapter-capabilities.json"), "utf8")) as CapabilityManifestFixture;
  const capabilityNames = [
    "project_instructions",
    "session_context",
    "skill_discovery",
    "skill_read",
    "pre_mutation_gate",
    "stop_gate",
    "automatic_continuation",
    "session_isolation"
  ] as const satisfies readonly AdapterCapabilityName[];
  const results = new Set<CapabilityResult>(["passed", "needs_setup", "not_tested", "not_observable", "not_applicable", "failed"]);
  const evidenceLevels = new Set<CapabilityEvidenceLevel>(["official_declared", "repository_checked", "runtime_observed", "behavior_verified"]);
  assert.equal(manifest.schemaVersion, 4);
  assert.equal(manifest.skillSource, ".agents/skills");
  assert.deepEqual(Object.keys(manifest.products).sort(), ["antigravity", "codex", "deepseek-harness", "opencode", "qoder", "trae"]);
  for (const product of Object.values(manifest.products)) {
    assert.deepEqual(Object.keys(product.capabilities).sort(), capabilityNames.slice().sort());
    for (const capability of Object.values(product.capabilities)) {
      assert.equal(results.has(capability.result), true);
      assert.equal(evidenceLevels.has(capability.evidenceLevel), true);
    }
    for (const legacyField of ["runtimeVerification", "hostVersion", "verifiedAt", "evidence", "stopGate", "sessionStart"]) {
      assert.equal(legacyField in product, false, legacyField);
    }
  }
  assert.equal(manifest.products.antigravity.skills.mode, "native");
  assert.equal(manifest.products.antigravity.failMode, "open");
  assert.equal(manifest.products.antigravity.continuation.maxConsecutive, 20);
  assert.equal(manifest.products.opencode.capabilities.stop_gate.result, "not_applicable");
  assert.equal(manifest.products.opencode.capabilities.automatic_continuation.result, "not_applicable");
  assert.equal(manifest.products.opencode.continuation.delivery, "manual_required");
  assert.equal(manifest.products.opencode.continuation.maxConsecutive, 0);
  assert.equal(manifest.products.qoder.skills.mode, "adapter-routed");
  assert.equal(manifest.products.trae.continuation.maxConsecutive, 20);
  assert.equal(manifest.products["deepseek-harness"].repositoryTestedBridgeVersion, "0.3.0-rc.5");
  assert.equal("verifiedBridgeVersion" in manifest.products["deepseek-harness"], false);
  assert.doesNotMatch(readFileSync(sourcePath(".lumine/adapters/deepseek-harness/bundle/cordis.patch.yml"), "utf8"), /deepseek-v4|^\s*model:/m);
  const traeConfig = JSON.parse(readFileSync(sourcePath(".trae/hooks.json"), "utf8")) as HookConfigFixture;
  assert.equal(traeConfig.hooks.Stop?.[0]?.loop_limit, 20);
  const agConfig = JSON.parse(readFileSync(sourcePath(".agents/hooks.json"), "utf8")) as { "lumine-harness": { SessionStart: unknown[]; Stop: unknown[] } };
  assert.equal(Array.isArray(agConfig["lumine-harness"]?.SessionStart), true);
  assert.equal(Array.isArray(agConfig["lumine-harness"]?.Stop), true);
  if (existsSync(sourcePath(".opencode/plugins/harness.mjs"))) {
    const plugin = readFileSync(sourcePath(".lumine/adapters/opencode/plugin-main.mjs"), "utf8");
    assert.match(plugin, /audit_only/);
    assert.match(plugin, /manual_required/);
    assert.doesNotMatch(plugin, /followup_message/);
  }
});

test("skills inspect CLI formats a single Skill descriptor", () => {
  const output = JSON.parse(formatSkillResult({ name: "lumine-run", file: "/private/path/SKILL.md" })) as Record<string, unknown>;
  assert.equal(output.name, "lumine-run");
  assert.equal("file" in output, false);
});
