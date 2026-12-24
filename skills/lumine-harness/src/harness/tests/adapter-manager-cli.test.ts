import test from "node:test";
import assert from "node:assert/strict";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { adapterCheck, adapterStatus, doctorAdapter, formatAdapterResult, runAdapterCommand } from "../adapter-manager.ts";
import { initializeSessionState } from "../core/work-status.ts";
import { appendVerificationEvent, observationFilePath } from "../core/verification.ts";
import { ROOT_ADAPTER_ENTRIES } from "../core/products.ts";
import { resolveHarnessRuntimeRoot } from "../core/runtime-layout.ts";
import type { HarnessProduct, SharedSkill } from "../core/contracts.ts";

const HARNESS_DIR = resolveHarnessRuntimeRoot(import.meta.url);
const CAPABILITIES: unknown = JSON.parse(readFileSync(path.join(HARNESS_DIR, "adapter-capabilities.json"), "utf8"));

function writeJson(file: string, value: unknown): void {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`, "utf8");
}

function writeSkill(root: string, name: string, description: string): void {
  const file = path.join(root, ".agents", "skills", name, "SKILL.md");
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, `---\nname: ${name}\ndescription: ${description}\n---\n\n# ${name}\n`, "utf8");
}

function fixture(selected: HarnessProduct[] = ["qoder"], locale: "zh-CN" | "en" = "zh-CN"): string {
  const root = mkdtempSync(path.join(os.tmpdir(), "lumine-adapter-status-"));
  writeJson(path.join(root, ".lumine", "root.json"), { schemaVersion: 2, kind: "lumine-root" });
  writeJson(path.join(root, ".lumine", "project.json"), { schemaVersion: 2, selectedAdapters: selected, locale });
  writeJson(path.join(root, ".lumine", "adapter-capabilities.json"), CAPABILITIES);
  cpSync(path.join(HARNESS_DIR, "adapters/hook-bootstrap.mjs"), path.join(root, ".lumine/adapters/hook-bootstrap.mjs"));
  for (const product of selected) {
    const config = ROOT_ADAPTER_ENTRIES[product];
    if (config) cpSync(path.resolve(HARNESS_DIR, "..", config.asset), path.join(root, config.target));
    const subdir = path.join("adapters", product);
    cpSync(path.join(HARNESS_DIR, subdir), path.join(root, ".lumine", subdir), { recursive: true });
  }
  writeSkill(root, "security-audit", "Audit project security boundaries");
  return root;
}

test("Doctor keeps product-side setup and partial semantics visible", (t) => {
  const root = fixture(["opencode", "trae", "deepseek-harness"]);
  t.after(() => rmSync(root, { recursive: true, force: true }));
  assert.equal(doctorAdapter("opencode", { cwd: root }).status, "partial");
  assert.equal(doctorAdapter("trae", { cwd: root }).status, "needs_manual_app_step");
  assert.equal(doctorAdapter("deepseek-harness", { cwd: root }).status, "needs_manual_app_step");
});

test("adapter status current does not guess when no runtime identity exists", () => {
  const root = fixture();
  try {
    const status = adapterStatus("current", { cwd: root, env: {} });
    assert.equal(status.schemaVersion, 2);
    assert.equal(status.kind, "adapter_status");
    assert.equal(status.readiness, null);
    assert.equal(status.product, null);
    assert.ok(status.summary);
    assert.match(status.summary, /没有找到/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("adapter status current uses one live pointer and reports ambiguity instead of guessing", () => {
  const root = fixture(["qoder", "antigravity"]);
  try {
    initializeSessionState(root, { product: "qoder", sessionId: "qoder-session", cwd: root });
    const identified = adapterStatus("current", { cwd: root, env: {} });
    assert.equal(identified.product, "qoder");
    assert.equal(identified.source, "runtime_pointer");
    assert.equal(identified.readiness, "ready");

    initializeSessionState(root, { product: "antigravity", sessionId: "ag-session", cwd: root });
    const ambiguous = adapterStatus("current", { cwd: root, env: {} });
    assert.equal(ambiguous.product, null);
    assert.equal(ambiguous.readiness, null);
    assert.ok(ambiguous.summary);
    assert.match(ambiguous.summary, /无法确定当前 Agent/);

    const explicit = adapterStatus("current", {
      cwd: root,
      env: { HARNESS_PRODUCT: "antigravity", HARNESS_SESSION_ID: "ag-session" }
    });
    assert.equal(explicit.product, "antigravity");
    assert.equal(explicit.source, "environment");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("adapter status current ignores stale runtime pointers", () => {
  const root = fixture();
  try {
    writeJson(path.join(root, ".lumine", "local", "runtime", "current", "qoder.json"), {
      product: "qoder",
      sessionId: "old-session",
      updatedAt: "2026-01-01T00:00:00.000Z"
    });
    const status = adapterStatus("current", {
      cwd: root,
      env: {},
      now: Date.parse("2026-08-26T00:00:00.000Z")
    });
    assert.equal(status.product, null);
    assert.equal(status.readiness, null);
    assert.ok(status.summary);
    assert.match(status.summary, /没有找到/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("doctor isolates malformed routed Skills without hiding valid Skills", () => {
  const root = fixture();
  const broken = path.join(root, ".agents", "skills", "broken", "SKILL.md");
  mkdirSync(path.dirname(broken), { recursive: true });
  writeFileSync(broken, "---\nname: Broken Skill\n---\n\nMissing description.\n", "utf8");
  try {
    const result = doctorAdapter("qoder", { cwd: root });
    assert.equal(result.status, "repository_ready");
    assert.ok(result.skillCatalog);
    assert.equal(result.skillCatalog.valid, 1);
    assert.equal(result.skillCatalog.invalid, 1);
    assert.match(result.messages.join("\n"), /已隔离 1 个无效 Skill/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("Antigravity is repository-ready once .agents/hooks.json is installed", () => {
  const root = fixture(["antigravity"]);
  try {
    assert.equal(doctorAdapter("antigravity", { cwd: root, env: {} }).status, "repository_ready");
    const status = adapterStatus("antigravity", { cwd: root }).products[0];
    assert.equal(status?.readiness, "ready");
    assert.match(status?.limitations.join("\n") ?? "", /允许停止/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("doctor remains a static setup check even when runtime evidence exists", () => {
  const root = fixture(["trae"]);
  try {
    appendVerificationEvent(root, {
      product: "trae",
      sessionId: "trae-session",
      cwd: root,
      event: "session_start"
    }, { observations: ["project_instructions", "session_context"] });
    const result = doctorAdapter("trae", { cwd: root });
    assert.equal(result.status, "needs_manual_app_step");
    assert.doesNotMatch(result.messages.join("\n"), /运行证据|真实验证通过/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("doctor output includes concrete setup steps and completion signals", () => {
  const root = fixture(["trae"]);
  try {
    const output = formatAdapterResult(runAdapterCommand(["doctor", "trae"], { cwd: root }));
    assert.match(output, /要做：/);
    assert.match(output, /完成标志：/);
    assert.match(output, /启用/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("readiness is independent from runtime evidence and product limitations", () => {
  const readyRoot = fixture(["qoder"]);
  const setupRoot = fixture(["trae"]);
  const openCodeRoot = fixture(["opencode"]);
  const brokenRoot = fixture(["qoder"]);
  try {
    const ready = adapterStatus("qoder", { cwd: readyRoot }).products[0];
    assert.equal(ready?.readiness, "ready");
    assert.equal(ready?.evidence.summary, "repository_checked");

    assert.equal(adapterStatus("trae", { cwd: setupRoot }).products[0]?.readiness, "setup_required");

    const openCode = adapterStatus("opencode", { cwd: openCodeRoot }).products[0];
    assert.equal(openCode?.readiness, "ready");
    assert.match(openCode?.limitations.join("\n") ?? "", /手动|人发起下一轮/);

    rmSync(path.join(brokenRoot, ".qoder", "settings.json"), { force: true });
    assert.equal(adapterStatus("qoder", { cwd: brokenRoot }).products[0]?.readiness, "connection_error");
  } finally {
    rmSync(readyRoot, { recursive: true, force: true });
    rmSync(setupRoot, { recursive: true, force: true });
    rmSync(openCodeRoot, { recursive: true, force: true });
    rmSync(brokenRoot, { recursive: true, force: true });
  }
});

test("DeepSeek Harness becomes trial-only after setup evidence is observed", () => {
  const root = fixture(["deepseek-harness"]);
  try {
    assert.equal(adapterStatus("deepseek-harness", { cwd: root }).products[0]?.readiness, "setup_required");
    appendVerificationEvent(root, {
      product: "deepseek-harness",
      sessionId: "deepseek-session",
      cwd: root,
      event: "session_start"
    }, { observations: ["session_context"] });
    const status = adapterStatus("deepseek-harness", { cwd: root }).products[0];
    assert.equal(status?.readiness, "trial_only");
    assert.equal(status?.setup.actions.length, 0);
    assert.equal(status?.evidence.summary, "runtime_observed");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("stale runtime evidence does not turn repository readiness into connection_error", () => {
  const root = fixture(["qoder"]);
  try {
    appendVerificationEvent(root, { product: "qoder", sessionId: "old-session", cwd: root, event: "session_start" });
    const file = observationFilePath(root, "qoder");
    const store = JSON.parse(readFileSync(file, "utf8"));
    store.events[0].at = "2020-01-01T00:00:00.000Z";
    writeFileSync(file, JSON.stringify(store, null, 2), "utf8");
    const status = adapterStatus("qoder", { cwd: root }).products[0];
    assert.equal(status?.readiness, "ready");
    assert.equal(status?.evidence.summary, "failed");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("adapter list reports repository metadata without claiming runtime compatibility", () => {
  const output = formatAdapterResult({
    kind: "adapter_list",
    results: [{ product: "codex", selected: true, implementation: "available", maturity: "full" }]
  });
  assert.match(output, /codex：已选择/);
  assert.match(output, /仓库实现：available/);
  assert.match(output, /成熟度：full/);
  assert.match(output, /不代表真实 Agent 已验证通过/);
  assert.doesNotMatch(output, /完成|可以正常使用/);
});

test("adapter status selected groups products without a worst-state conclusion", () => {
  const root = fixture();
  try {
    const output = adapterStatus("selected", { cwd: root });
    assert.equal(output.schemaVersion, 2);
    assert.equal(output.kind, "adapter_status");
    assert.equal(output.scope, "selected");
    assert.equal(output.readiness, null);
    assert.deepEqual(output.groups?.ready, ["qoder"]);
    assert.deepEqual(output.nextSteps, []);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("adapter status supports an explicit product and a stable machine contract", () => {
  const root = fixture(["qoder"]);
  try {
    const output = runAdapterCommand(["status", "qoder", "--json"], { cwd: root });
    assert.equal(output.schemaVersion, 2);
    assert.equal(output.kind, "adapter_status");
    assert.ok("scope" in output && "readiness" in output && "products" in output);
    if (!("scope" in output && "readiness" in output && "products" in output)) return;
    assert.equal(output.scope, "qoder");
    assert.equal(output.readiness, "ready");
    assert.equal(output.products?.[0]?.skillCatalog?.valid, 1);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("adapter check is read-only and leaves probes to explicit verification", () => {
  const root = fixture(["qoder"]);
  try {
    const output = adapterCheck("qoder", { cwd: root });
    assert.equal(output.kind, "adapter_check");
    assert.equal(output.probe, undefined);
    assert.equal(existsSync(path.join(root, ".lumine", "local", "runtime", "probes")), false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("adapter-routed Doctor messages require the Agent to read the canonical Skill", () => {
  const root = fixture(["qoder"]);
  try {
    const output = doctorAdapter("qoder", { cwd: root });
    const messages = output.messages.join(" ");
    assert.match(messages, /路由到 \.agents\/skills[\s\S]*要求 Agent 读取/);
    assert.doesNotMatch(messages, /Adapter (?:会|直接|按真实路径)读取/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("default Chinese output stays concise and details separates evidence", () => {
  const root = fixture(["qoder"]);
  try {
    initializeSessionState(root, { product: "qoder", sessionId: "current-session", cwd: root });
    const output = formatAdapterResult(adapterStatus("current", { cwd: root }));
    for (const label of ["当前 Agent：", "结论：", "开始前：", "主要限制：", "下一步："]) {
      assert.match(output, new RegExp(label));
    }
    assert.doesNotMatch(output, /仓库中已配置：|当前会话已确认：|当前产品不提供：|尚待确认：/);
    assert.doesNotMatch(output, /完整兼容|全部能力已经验证/);

    const explicit = formatAdapterResult(adapterStatus("qoder", { cwd: root }));
    assert.match(explicit, /^检查对象：qoder/m);
    assert.doesNotMatch(explicit, /^当前 Agent：/m);

    const openCodeRoot = fixture(["opencode"]);
    try {
      const openCode = formatAdapterResult(adapterStatus("opencode", { cwd: openCodeRoot }));
      assert.match(openCode, /主要限制：[^\n]*(?:结束|停止)前/);
      assert.doesNotMatch(openCode, /当前产品不提供：|尚待确认：|仓库中已配置：/);

      const openCodeDetails = formatAdapterResult(adapterStatus("opencode", { cwd: openCodeRoot, details: true }));
      assert.match(openCodeDetails, /当前产品不提供：[^\n]*结束前门禁/);
      assert.match(openCodeDetails, /尚待确认：[^\n]*会话隔离/);
      assert.doesNotMatch(openCodeDetails, /仓库中已配置：[^\n]*会话隔离/);
    } finally {
      rmSync(openCodeRoot, { recursive: true, force: true });
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("runtime observations are not presented as repository checks", () => {
  const root = fixture(["qoder"]);
  try {
    appendVerificationEvent(root, {
      product: "qoder",
      sessionId: "observed-session",
      cwd: root,
      event: "session_start"
    }, { observations: ["session_context"] });

    const output = formatAdapterResult(adapterStatus("qoder", { cwd: root, details: true }));
    assert.match(output, /当前会话已确认：[^\n]*会话入口/);
    assert.doesNotMatch(output, /仓库中已配置：[^\n]*会话入口/);
    assert.match(output, /仓库中已配置：[^\n]*Skill 发现/);
    assert.match(output, /尚待确认：[^\n]*项目指令/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("details expands the four equally weighted capability groups", () => {
  const root = fixture(["qoder"]);
  try {
    const output = formatAdapterResult(adapterStatus("qoder", { cwd: root, details: true }));
    assert.match(output, /工程上下文：/);
    assert.match(output, /Skill 使用：/);
    assert.match(output, /流程约束：/);
    assert.match(output, /长任务可靠性：/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("runtime skill evidence remains independent from readiness", () => {
  const root = fixture(["qoder"]);
  try {
    appendVerificationEvent(root, {
      product: "qoder",
      sessionId: "ready-session",
      cwd: root,
      event: "session_start"
    });
    appendVerificationEvent(root, {
      product: "qoder",
      sessionId: "ready-session",
      cwd: root,
      event: "tool_after"
    }, {
      skill: {
        name: "security-audit",
        description: "Audit project security boundaries",
        file: path.join(root, ".agents", "skills", "security-audit", "SKILL.md"),
        relativeSource: ".agents/skills/security-audit/SKILL.md",
        hash: "a".repeat(64)
      } satisfies SharedSkill
    });
    const status = adapterStatus("qoder", { cwd: root }).products[0];
    assert.equal(status?.readiness, "ready");
    assert.equal(status?.capabilities.skill_read?.evidenceLevel, "runtime_observed");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("English status and doctor translate guidance while preserving machine fields", () => {
  const products: HarnessProduct[] = ["codex", "antigravity", "trae", "qoder", "opencode", "deepseek-harness"];
  const root = fixture(products, "en");
  try {
    const options = { cwd: root, env: {}, now: 1780000000000, details: true };
    const english = adapterStatus("selected", options);
    const chinese = adapterStatus("selected", { ...options, locale: "zh-CN" });
    assert.equal(english.locale, "en");
    assert.equal(english.kind, chinese.kind);
    assert.deepEqual(english.groups, chinese.groups);
    assert.deepEqual(english.products.map((p) => p.capabilities), chinese.products.map((p) => p.capabilities));
    assert.deepEqual(english.products.map((p) => p.readiness), chinese.products.map((p) => p.readiness));
    assert.doesNotMatch(formatAdapterResult(english), /[\u3400-\u9fff]/u);
    assert.match(formatAdapterResult(english), /Capability details:|Completion signal:/);
    assert.match(formatAdapterResult(chinese), /能力详情：|完成标志：/);
    const doctor = runAdapterCommand(["doctor", "all"], options);
    assert.doesNotMatch(formatAdapterResult(doctor), /[\u3400-\u9fff]/u);
    assert.match(formatAdapterResult(doctor), /Action:|Completion signal:/);
    const dsh = doctorAdapter("deepseek-harness", options);
    assert.equal(dsh.setupActions?.[0]?.id, "install-deepseek-profile-bundle");
    assert.match(dsh.setupActions?.[0]?.title ?? "", /Install the Lumine Harness Adapter/);
    const unknown = formatAdapterResult(adapterStatus("current", options));
    assert.match(unknown, /Current Agent: Not identified/);
    assert.match(unknown, /Reason: No runtime pointer/);
    assert.doesNotMatch(unknown, /[\u3400-\u9fff]/u);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("English guidance preserves project-authored text and Unicode paths", () => {
  const root = fixture(["antigravity"], "en");
  try {
    const file = path.join(root, ".lumine", "adapter-capabilities.json");
    const manifest = JSON.parse(readFileSync(file, "utf8"));
    manifest.products.antigravity.limitations.push("项目自定义约束：保留原文");
    writeJson(file, manifest);
    const status = adapterStatus("antigravity", { cwd: root });
    assert.ok(status.products[0].limitations.includes("项目自定义约束：保留原文"));
    const child = path.join(root, "中文路径");
    mkdirSync(child);
    assert.ok(doctorAdapter("antigravity", { cwd: child }).messages.some((message) => message.includes(child)));
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("CLI help, status and doctor follow the selected project locale without installing anything", () => {
  const root = fixture(["trae"], "en");
  const extension = path.extname(fileURLToPath(import.meta.url));
  const cli = fileURLToPath(new URL(`../adapter-cli${extension}`, import.meta.url));
  const loader = extension === ".ts" ? ["--import", import.meta.resolve("tsx")] : [];
  const invoke = (args: string[]) => spawnSync(process.execPath, [...loader, cli, ...args, "--root", root], {
    cwd: os.tmpdir(), encoding: "utf8", env: { ...process.env, HARNESS_PRODUCT: "", HARNESS_SESSION_ID: "" }
  });
  try {
    for (const args of [["adapter", "help"], ["adapter", "status", "trae", "--details"], ["adapter", "doctor", "trae"]]) {
      const result = invoke(args);
      assert.equal(result.status, 0, result.stderr);
      assert.doesNotMatch(result.stdout, /[\u3400-\u9fff]/u);
      assert.match(result.stdout, /Adapter commands|Readiness:|Completion signal:/);
    }
    const json = invoke(["adapter", "status", "trae", "--json"]);
    assert.equal(json.status, 0, json.stderr);
    assert.equal(JSON.parse(json.stdout).products[0].setup.actions[0].id, "enable-trae-project-integration");
    writeJson(path.join(root, ".lumine", "project.json"), { schemaVersion: 2, selectedAdapters: ["trae"], locale: "zh-CN" });
    for (const args of [["adapter", "--help"], ["adapter", "status", "trae"], ["adapter", "doctor", "trae"]]) {
      const result = invoke(args);
      assert.equal(result.status, 0, result.stderr);
      assert.match(result.stdout, /命令|结论：|完成标志：/);
    }
    assert.equal(existsSync(path.join(root, ".lumine", "local", "runtime")), false);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

function sourceSelfUseFixture(selected: HarnessProduct[]): { root: string; runtime: string } {
  const root = fixture(selected);
  const runtime = path.join(root, "skills", "lumine-harness", "assets", "harness");
  mkdirSync(runtime, { recursive: true });
  renameSync(path.join(root, ".lumine", "adapter-capabilities.json"), path.join(runtime, "adapter-capabilities.json"));
  if (existsSync(path.join(root, ".lumine", "adapters"))) {
    renameSync(path.join(root, ".lumine", "adapters"), path.join(runtime, "adapters"));
  }
  if (selected.includes("deepseek-harness")) {
    const patch = path.join(runtime, "adapters/deepseek-harness/bundle/cordis.patch.yml");
    writeFileSync(patch, readFileSync(patch, "utf8").replace("./.lumine/", "./skills/lumine-harness/assets/harness/"));
  }
  const skills = path.join(root, "skills", "lumine-harness", "assets", "skills");
  renameSync(path.join(root, ".agents", "skills"), skills);
  writeJson(path.join(root, ".lumine", "root.json"), {
    schemaVersion: 2, kind: "lumine-root", runtime: path.relative(root, runtime), skills: path.relative(root, skills)
  });
  return { root, runtime };
}

for (const layout of ["installed", "source-self-use"] as const) {
  test(`adapter CLI resolves ${layout} runtime for verify, status and doctor without claiming host evidence`, () => {
    const products: HarnessProduct[] = ["codex", "antigravity", "trae"];
    const root = layout === "installed" ? fixture(products) : sourceSelfUseFixture(products).root;
    const extension = path.extname(fileURLToPath(import.meta.url));
    const cli = fileURLToPath(new URL(`../adapter-cli${extension}`, import.meta.url));
    const loader = extension === ".ts" ? ["--import", import.meta.resolve("tsx")] : [];
    try {
      for (const product of products) {
        for (const action of ["verify", "status", "doctor"]) {
          const result = spawnSync(process.execPath, [...loader, cli, "adapter", action, product, "--json", "--root", root], {
            cwd: os.tmpdir(), encoding: "utf8", env: { ...process.env, HARNESS_PRODUCT: "", HARNESS_SESSION_ID: "" }
          });
          assert.equal(result.status, 0, `${layout}/${action}/${product}: ${result.stderr}`);
          const output = JSON.parse(result.stdout);
          assert.equal(output.kind, `adapter_${action}`);
          if (action === "verify") assert.equal(output.results[0].status, "not_tested");
          if (action === "status") {
            assert.equal(output.products[0].product, product);
            assert.equal(output.products[0].evidence.runtimeStatus, "not_tested");
          }
          if (action === "doctor") assert.equal(output.results[0].status, product === "trae" ? "needs_manual_app_step" : "repository_ready");
        }
      }
      assert.equal(existsSync(path.join(root, ".lumine", "local", "runtime")), false);
      if (layout === "source-self-use") assert.equal(existsSync(path.join(root, ".lumine", "adapter-capabilities.json")), false);
    } finally { rmSync(root, { recursive: true, force: true }); }
  });
}

test("source-self-use manual adapter entries and install instructions use the declared runtime", () => {
  const { root, runtime } = sourceSelfUseFixture(["deepseek-harness"]);
  try {
    assert.equal(doctorAdapter("deepseek-harness", { cwd: root }).status, "needs_manual_app_step");
    const result = runAdapterCommand(["install", "deepseek-harness"], { cwd: root });
    assert.ok("results" in result);
    const install = result.results[0] as { path: string; status: string };
    assert.equal(install.status, "needs_manual_app_step");
    assert.equal(install.path, path.join(runtime, "adapters", "deepseek-harness", "bundle"));
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("explicit checks separate absent, malformed and damaged adapters and install never changes a profile", (t) => {
  const root = fixture(["qoder", "deepseek-harness"]);
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const absent = adapterCheck("opencode", { cwd: root }).products[0];
  assert.equal(absent.setup.status, "not_selected");
  assert.equal(absent.evidence.summary, "not_tested");
  assert.deepEqual(absent.evidence.confirmed, []);
  assert.match(absent.nextSteps[0], /阅读器可直接使用/);
  const config = path.join(root, ".qoder/settings.json");
  const swapped = JSON.parse(readFileSync(config, "utf8"));
  const handler = swapped.hooks.SessionStart[0].hooks[0];
  handler.args[1] = "true";
  writeJson(config, swapped);
  assert.equal(doctorAdapter("qoder", { cwd: root }).status, "error");
  [swapped.hooks.Stop, swapped.hooks.SessionStart] = [swapped.hooks.SessionStart, swapped.hooks.Stop];
  writeJson(config, swapped);
  assert.equal(doctorAdapter("qoder", { cwd: root }).status, "error");
  writeJson(path.join(root, ".qoder/settings.json"), { hooks: {} });
  assert.equal(doctorAdapter("qoder", { cwd: root }).status, "error");
  const install = () => runAdapterCommand(["install", "deepseek-harness"], { cwd: root });
  assert.match(JSON.stringify(install()), /dsh plugin/);
  writeJson(path.join(root, ".lumine/adapters/deepseek-harness/bundle/package.json"), {});
  assert.throws(install, /Incomplete/);
  writeJson(path.join(root, ".lumine/project.json"), { selectedAdapters: [] });
  assert.throws(install, /not selected/);
  for (const invalid of [{ schemaVersion: 999 }, { repositories: [] }]) {
    writeJson(path.join(root, ".lumine/project.json"), { ...invalid, selectedAdapters: [] });
    assert.equal(doctorAdapter("opencode", { cwd: root, locale: "en" }).status, "error");
    assert.throws(() => adapterStatus("selected", { cwd: root }));
  }
  writeFileSync(path.join(root, ".lumine/project.json"), "{");
  assert.equal(adapterCheck("opencode", { cwd: root }).products[0].setup.status, "error");
});

test("static validation verifies the dispatcher, entry and executable implementation", t => {
  const root = fixture(["codex", "qoder"]);
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const file = path.join(root, ".codex/hooks.json");
  const config = JSON.parse(readFileSync(file, "utf8"));
  const hook = config.hooks.SessionStart[0].hooks[0];
  hook.command = hook.commandWindows = "echo adapters/codex/hooks/session-start.mjs";
  writeJson(file, config);
  assert.equal(doctorAdapter("codex", { cwd: root }).status, "error");
  const code = path.join(root, ".lumine/adapters/qoder/hooks/session-start.main.mjs");
  renameSync(code, code + ".test");
  assert.equal(doctorAdapter("qoder", { cwd: root }).status, "error");
  renameSync(code + ".test", code);
  rmSync(path.join(root, ".lumine/adapters/hook-bootstrap.mjs"));
  assert.equal(doctorAdapter("qoder", { cwd: root }).status, "error");
});
