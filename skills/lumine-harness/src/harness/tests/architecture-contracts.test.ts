import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import type {
  HarnessAdapterCapability,
  HarnessHookInput,
  HarnessProduct,
  HarnessSessionInput,
  SharedSkill
} from "../core/contracts.ts";
import { resolveHarnessRuntimeRoot, resolveSkillPackageRoot } from "../core/runtime-layout.ts";

interface CapabilityManifestFixture {
  schemaVersion: number;
  skillSource: string;
  products: Record<HarnessProduct, HarnessAdapterCapability>;
}

interface VerificationEventFixture {
  event?: string;
  decision?: { action?: string; disposition?: string | null };
  sessionIdHash?: string;
  cwd?: string;
}

const HARNESS_DIR = resolveHarnessRuntimeRoot(import.meta.url);
const SKILL_ROOT = resolveSkillPackageRoot(import.meta.url) ?? path.dirname(path.dirname(HARNESS_DIR));
const REPOSITORY_ROOT = path.dirname(path.dirname(SKILL_ROOT));

function tempHarness() {
  const root = mkdtempSync(path.join(os.tmpdir(), "lumine-contract-test-"));
  mkdirSync(path.join(root, ".lumine"), { recursive: true });
  writeFileSync(path.join(root, ".lumine", "root.json"), '{"schemaVersion":2,"kind":"lumine-root"}\n');
  return root;
}

function writeSkill(root: string, name: string, description: string, body = "Follow the canonical workflow."): string {
  const file = path.join(root, ".agents", "skills", name, "SKILL.md");
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, `---\nname: ${name}\ndescription: ${description}\n---\n\n# ${name}\n\n${body}\n`, "utf8");
  return file;
}

test("public project template stays host-neutral and portable", () => {
  const template = readFileSync(path.join(SKILL_ROOT, "assets", "root", "AGENTS.md"), "utf8");
  assert.doesNotMatch(template, /\b(?:Codex|Antigravity|Qoder|Trae|OpenCode|DeepSeek Harness)\b/i);
  assert.doesNotMatch(template, /\.(?:codex|antigravity|qoder|trae|opencode)\//i);
  assert.doesNotMatch(template, /--product\b/);
  assert.doesNotMatch(template, /\/Users\/|file:\/\/\/Users\//);
  assert.doesNotMatch(template, /\{\{target_root\}\}/);
  assert.match(template, /\.agents\/skills/);
  assert.match(template, /cli verify/);
  assert.match(template, /docs\/plans\//);
  assert.match(template, /docs\/repowiki\//);
});

test("public README files avoid fixed model subjects and local absolute paths", () => {
  for (const name of ["README.md", "README.zh-CN.md"]) {
    const source = readFileSync(path.join(REPOSITORY_ROOT, name), "utf8");
    assert.doesNotMatch(source, /GPT-?IMAGE(?:-[0-9.]+)?|GPT-[A-Z0-9.-]+|Claude-[A-Z0-9.-]+|Gemini-[A-Z0-9.-]+/i, name);
    assert.doesNotMatch(source, /由\s*(?:Codex|Claude|Gemini)\s*(?:判断|执行|生成)/i, name);
    assert.doesNotMatch(source, /\/Users\/|file:\/\/\/Users\//, name);
  }
});

test("readers can open the Wiki, find each Skill intact and copy one clone command", () => {
  for (const file of ["README.md", "README.zh-CN.md"]) {
    const source = readFileSync(path.join(REPOSITORY_ROOT, file), "utf8");
    const wikiLinks = [...source.matchAll(/\]\(<?(?:\.\/)?(docs\/repowiki\/[^)>#]+?\.md)(?:#[^)>]*)?>?\)/g)]
      .map((match) => decodeURIComponent(match[1]));
    assert.ok(wikiLinks.includes("docs/repowiki/README.md"), file);
    assert.ok(wikiLinks.some((link) => !link.endsWith("/README.md")), `${file}: link to a real article`);
    for (const link of wikiLinks) assert.ok(existsSync(path.join(REPOSITORY_ROOT, link)), link);

    for (const skill of ["lumine-plan", "lumine-design", "lumine-run", "lumine-knowledge"]) {
      assert.ok(source.includes("`" + skill + "`"), `${file}: ${skill}`);
    }
    for (const block of source.matchAll(/^```(?:ba)?sh\s*\n([\s\S]*?)^```/gm)) {
      assert.ok((block[1].match(/^git clone /gm) ?? []).length <= 1, `${file}: separate clone alternatives`);
    }
  }
});

test("both READMEs install and update only the global entry Skill from either source", () => {
  const english = readFileSync(path.join(REPOSITORY_ROOT, "README.md"), "utf8");
  const chinese = readFileSync(path.join(REPOSITORY_ROOT, "README.zh-CN.md"), "utf8");
  for (const source of [english, chinese]) {
    const github = "1uckyneo/lumine-harness";
    const gitee = "https://gitee.com/thrulife2gether/lumine-harness.git";
    assert.deepEqual(source.match(/^npx skills (?:add|update) .+$/gm), [
      `npx skills add ${github} --skill lumine-harness -g`,
      `npx skills add ${gitee} --skill lumine-harness -g`,
      "npx skills update lumine-harness -g -y",
      `npx skills add ${gitee} --skill lumine-harness -g -y`,
    ]);
    assert.match(source, /Migration Proposal/);
  }
  assert.match(english, /does not touch your project/i);
  assert.match(chinese, /全局 Skill，不会改动项目文件/);
  for (const [body, start, usage, guide] of [
    [english, "Getting started", "Working with an agent", "en/collaboration-guide.md"],
    [chinese, "开始使用", "如何与 Agent 协作", "collaboration-guide.md"]
  ]) {
    assert.equal(body.match(/^## (.+)$/m)?.[1], start);
    const example = body.indexOf("## " + usage);
    for (const source of ["npx skills add 1uckyneo/", "npx skills add https://gitee.com/", "Migration Proposal"]) {
      assert.ok(body.indexOf(source) < example, source);
    }
    assert.ok(body.indexOf(`](skills/lumine-harness/references/${guide})`) > example);
    assert.ok(existsSync(path.join(SKILL_ROOT, "references", guide)));
  }
});

test("product adapters never contain physical Skill projections", () => {
  const forbidden = [
    path.join(SKILL_ROOT, "assets", "qoder", "skills"),
    path.join(SKILL_ROOT, "assets", "trae", "skills"),
    path.join(SKILL_ROOT, "assets", "antigravity", "skills")
  ];
  for (const target of forbidden) assert.equal(existsSync(target), false, target);
  assert.equal(existsSync(path.join(HARNESS_DIR, "core", "skill-projections.mjs")), false);
});

test("capability manifest separates implementation, setup, runtime evidence, and maturity", () => {
  const manifest = JSON.parse(readFileSync(path.join(HARNESS_DIR, "adapter-capabilities.json"), "utf8")) as CapabilityManifestFixture;
  assert.equal(manifest.schemaVersion, 4);
  assert.equal(manifest.skillSource, ".agents/skills");
  for (const [product, capability] of Object.entries(manifest.products)) {
    for (const field of ["implementation", "setup", "setupActions", "limitations", "skills", "capabilities", "continuation", "maturity", "failMode"]) {
      assert.equal(Object.hasOwn(capability, field), true, `${product}.${field}`);
    }
    assert.ok(Array.isArray(capability.setupActions), `${product}.setupActions`);
    assert.ok(Array.isArray(capability.limitations), `${product}.limitations`);
    for (const action of capability.setupActions ?? []) {
      assert.ok(action.id);
      assert.ok(action.title);
      assert.ok(Array.isArray(action.steps) && action.steps.length > 0);
      assert.ok(action.successSignal);
      assert.equal(typeof action.reloadRequired, "boolean");
      assert.ok(Array.isArray(action.satisfiedBy));
    }
    for (const removed of ["runtimeVerification", "hostVerified", "hostVersion", "verifiedAt", "evidence"]) {
      assert.equal(Object.hasOwn(capability, removed), false, `${product}.${removed}`);
    }
    assert.match(capability.skills?.mode ?? "", /^(?:native|native-with-toggle|adapter-routed)$/);
    assert.match(capability.continuation?.delivery ?? "", /^(?:automatic|manual_required|unsupported)$/);
    for (const result of Object.values(capability.capabilities ?? {})) {
      assert.match(result.result, /^(?:passed|needs_setup|not_tested|not_observable|not_applicable|failed)$/);
      assert.match(result.evidenceLevel, /^(?:official_declared|repository_checked|runtime_observed|behavior_verified)$/);
    }
  }
  for (const product of ["qoder"] as const) {
    assert.equal(manifest.products[product].skills.mode, "adapter-routed");
    assert.equal(manifest.products[product].skills.implicitDiscovery, "best-effort");
    const limitations = (manifest.products[product].limitations ?? []).join(" ");
    assert.match(limitations, /Adapter.*定位.*要求 Agent 读取/);
    assert.doesNotMatch(limitations, /Adapter (?:会|直接|按真实路径)读取/);
  }
});

test("public compatibility summaries separate repository implementation from current-session proof", () => {
  const english = readFileSync(path.join(REPOSITORY_ROOT, "README.md"), "utf8");
  const chinese = readFileSync(path.join(REPOSITORY_ROOT, "README.zh-CN.md"), "utf8");
  assert.match(english, /configuration presence, static checks, and actual host operation separately/i);
  assert.match(chinese, /配置已经写入.*静态检查已通过.*实际运行过/);
});

test("public compatibility docs expose the OpenCode Stop Gate gap", () => {
  const english = readFileSync(path.join(REPOSITORY_ROOT, "docs", "adapter-compatibility.md"), "utf8");
  const chinese = readFileSync(path.join(REPOSITORY_ROOT, "docs", "adapter-compatibility.zh-CN.md"), "utf8");
  assert.match(english, /OpenCode[\s\S]*no equivalent (?:pre-stop gate|Stop Gate)/i);
  assert.match(english, /session\.idle[\s\S]*after the Agent has already become idle/i);
  assert.match(chinese, /OpenCode[\s\S]*没有对等的停止前门禁/);
  assert.match(chinese, /session\.idle[\s\S]*已经进入空闲状态以后/);
});

test("dynamic Skill catalog discovers arbitrary project Skills and limits prompt output", async () => {
  const { discoverSharedSkills, getSharedSkill, searchSharedSkills, buildSharedSkillCatalog } = await import("../core/skill-catalog.ts");
  const root = tempHarness();
  try {
    writeSkill(root, "security-audit", "Audit authentication, authorization, and permission boundaries");
    writeSkill(root, "lumine-run", "Run an approved Exec Plan and capture validation evidence");
    writeSkill(root, "database-migration", "Plan and verify safe database migrations");

    assert.deepEqual(discoverSharedSkills(root).map((skill) => skill.name), ["database-migration", "lumine-run", "security-audit"]);
    assert.equal(getSharedSkill(root, "$security-audit")?.relativeSource, ".agents/skills/security-audit/SKILL.md");
    assert.equal(searchSharedSkills(root, "authorization", { limit: 2 })[0]?.name, "security-audit");
    assert.equal(searchSharedSkills(root, "approved Exec Plan", { limit: 1 })[0]?.name, "lumine-run");
    const catalog = buildSharedSkillCatalog(root, { query: "audit run database", limit: 2 });
    assert.equal((catalog.match(/^-/gm) ?? []).length, 2);
    assert.ok(catalog.length <= 1200, `catalog exceeded prompt budget: ${catalog.length}`);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("canonical Skill reads accept relative and symlinked paths without accepting unrelated files", async () => {
  const { sharedSkillReadFromTool } = await import("../core/skill-catalog.ts");
  const root = tempHarness();
  try {
    const canonical = writeSkill(root, "security-audit", "Audit authentication and authorization");
    const link = path.join(root, "security-audit-skill.md");
    symlinkSync(canonical, link);
    assert.equal(lstatSync(link).isSymbolicLink(), true);
    assert.equal(sharedSkillReadFromTool(root, { tool_name: "Read", tool_input: { file_path: ".agents/skills/security-audit/SKILL.md" }, cwd: root })?.name, "security-audit");
    assert.equal(sharedSkillReadFromTool(root, { tool_name: "Read", tool_input: { file_path: link }, cwd: root })?.name, "security-audit");
    assert.equal(sharedSkillReadFromTool(root, { tool_name: "Read", tool_input: { file_path: path.join(root, "README.md") }, cwd: root }), null);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("parallel sessions keep independent state and reset expected skill read on resume or compact", async () => {
  const {
    initializeSessionState,
    readSessionState,
    writeSessionState
  } = await import("../core/work-status.ts");
  const { evaluateStopPolicy } = await import("../core/stop-policy.ts");
  const root = tempHarness();
  try {
    const alpha: HarnessSessionInput = { product: "qoder", sessionId: "alpha", cwd: root };
    const beta: HarnessSessionInput = { product: "qoder", sessionId: "beta", cwd: root };
    initializeSessionState(root, alpha);
    initializeSessionState(root, beta);
    writeSessionState(root, alpha.product, alpha.sessionId, {
      expectedSkills: [{ name: "security-audit", path: ".agents/skills/security-audit/SKILL.md", reason: null, read: true }]
    });

    assert.equal(evaluateStopPolicy(alpha, { root }).action, "allow");
    assert.equal(evaluateStopPolicy(beta, { root }).action, "allow");
    const betaState = readSessionState(root, beta.product, beta.sessionId);
    assert.ok(betaState);
    assert.deepEqual(betaState.expectedSkills, []);

    initializeSessionState(root, { ...alpha, sessionMode: "resume" });
    const resumedState = readSessionState(root, alpha.product, alpha.sessionId);
    assert.ok(resumedState?.expectedSkills?.[0]);
    assert.equal(resumedState.expectedSkills[0].read, false);
    initializeSessionState(root, { ...alpha, sessionMode: "compact" });
    const compactedState = readSessionState(root, alpha.product, alpha.sessionId);
    assert.ok(compactedState?.expectedSkills?.[0]);
    assert.equal(compactedState.expectedSkills[0].read, false);
    assert.throws(() => initializeSessionState(root, { product: "qoder", sessionId: "unknown", cwd: root }), /explicit product and sessionId/i);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("passive host observations redact local identity and report evidence per capability", async () => {
  const { appendVerificationEvent, observationFilePath, verifyRuntimeEvidence } = await import("../core/verification.ts");
  const root = tempHarness();
  const skill: SharedSkill = {
    name: "security-audit",
    description: "Audit authentication and authorization",
    file: path.join(root, ".agents", "skills", "security-audit", "SKILL.md"),
    relativeSource: ".agents/skills/security-audit/SKILL.md",
    hash: "a".repeat(64)
  };
  try {
    assert.equal(verifyRuntimeEvidence(root, "qoder").status, "not_tested");

    const verified: HarnessSessionInput = { product: "qoder", sessionId: "verified", cwd: root };
    appendVerificationEvent(root, { ...verified, event: "session_start" }, { observations: ["project_instructions"] });
    appendVerificationEvent(root, { ...verified, event: "prompt_submit" });
    appendVerificationEvent(root, { ...verified, event: "tool_before" }, { observations: ["pre_mutation_gate"] });
    appendVerificationEvent(root, { ...verified, event: "tool_after" }, { skill });
    appendVerificationEvent(root, { ...verified, event: "stop" }, {
      decision: { action: "continue", disposition: "request_continuation", shouldDeliver: true }
    });
    const result = verifyRuntimeEvidence(root, "qoder");
    assert.equal(result.status, "runtime_observed");
    assert.ok(result.capabilities);
    assert.equal(result.capabilities.project_instructions.result, "passed");
    assert.equal(result.capabilities.skill_read.evidenceLevel, "runtime_observed");
    assert.equal(result.capabilities.stop_gate.result, "passed");
    assert.equal(JSON.stringify(result).includes("host_verified"), false);
    assert.equal(JSON.stringify(result).includes("behavior_verified"), false);
    const eventsFile = observationFilePath(root, "qoder");
    const eventsSource = readFileSync(eventsFile, "utf8");
    assert.equal(eventsSource.includes(path.resolve(root)), false);
    const parsed = JSON.parse(eventsSource) as { events: VerificationEventFixture[] };
    assert.ok(parsed.events.every((event) => !("sessionId" in event)));
    const stopEvent = parsed.events.find((event) => event.event === "stop");
    assert.ok(stopEvent?.decision);
    assert.ok(stopEvent.sessionIdHash);
    assert.match(stopEvent.sessionIdHash, /^[a-f0-9]{64}$/);
    assert.equal(stopEvent.cwd, ".");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("runtime verification rejects evidence outside the Harness root", async () => {
  const { appendVerificationEvent, verifyRuntimeEvidence } = await import("../core/verification.ts");
  const root = tempHarness();
  const outside = mkdtempSync(path.join(os.tmpdir(), "lumine-evidence-outside-"));
  try {
    appendVerificationEvent(root, { product: "qoder", sessionId: "outside-root", cwd: outside, event: "session_start" });
    assert.equal(verifyRuntimeEvidence(root, "qoder").status, "failed");
  } finally {
    rmSync(root, { recursive: true, force: true });
    rmSync(outside, { recursive: true, force: true });
  }
});

test("passive events prove neither automatic continuation nor session isolation", async () => {
  const { appendVerificationEvent, verifyRuntimeEvidence } = await import("../core/verification.ts");
  const root = tempHarness();
  try {
    for (const sessionId of ["session-a", "session-b"]) {
      const input: HarnessSessionInput = { product: "qoder", sessionId, cwd: root };
      appendVerificationEvent(root, { ...input, event: "session_start" });
      appendVerificationEvent(root, { ...input, event: "stop" }, {
        decision: { action: "block", disposition: "reject_completion", shouldDeliver: true },
        observations: ["session_isolation", "automatic_continuation"],
      });
      appendVerificationEvent(root, { ...input, event: "prompt_submit" });
    }
    const result = verifyRuntimeEvidence(root, "qoder");
    assert.equal(result.status, "runtime_observed");
    assert.ok(result.capabilities);
    assert.equal(result.capabilities.stop_gate.evidenceLevel, "runtime_observed");
    for (const name of ["session_isolation", "automatic_continuation"] as const) {
      assert.equal(result.capabilities[name].result, "not_tested");
      assert.equal(result.capabilities[name].evidenceLevel, "official_declared");
      assert.equal(result.capabilities[name].evidence, null);
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("only command-position Skill invocations select a Skill", async () => {
  const { explicitlySelectedSkillNames: select, routeHarnessPhase } = await import("../core/phase-router.ts");
  for (const text of [
    "请解释 `$lumine-design` 是什么，先不要使用它。", "$lumine-design 是什么意思？",
    "What is $lumine-design?", "Do not use $lumine-run", "Compare $lumine-run and $lumine-plan",
    "$lumine-design 是什么意思", "使用 $lumine-run 是什么意思", "$lumine-design 和 $lumine-plan 的区别", "请解释以下句子：「请考虑，使用 $lumine-run 再发布」。",
    "[$lumine-design](/foo/SKILL.md) 的含义", "「使用 $lumine-run」", "> 使用 $lumine-design", "```\n$lumine-design\n```"
  ]) assert.deepEqual(select(text), [], text);
  assert.deepEqual(select("使用 $lumine-run 和 $lumine-plan"), ["lumine-run", "lumine-plan"]);
  assert.deepEqual(select("使用 $lumine-run 和 $lumine-plan 是什么意思"), []);
  assert.deepEqual(select("使用 $security-audit 并授权 lumine-run 进入实施"), ["security-audit", "lumine-run"]);
  assert.deepEqual(select("$lumine-run $security-audit fix bug"), ["lumine-run", "security-audit"]);
  assert.deepEqual(select("[$lumine-design](/foo/SKILL.md) 请设计用户主页"), ["lumine-design"]);
  assert.equal(routeHarnessPhase("Please use lumine-design")?.id, "design");
  assert.equal(routeHarnessPhase("$lumine-plan")?.id, "plan");
});
