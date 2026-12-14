import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildSessionStartOutput } from "../adapters/codex/hooks/lib/session-start-context.ts";
import { suggestHarnessPhases } from "../core/phase-router.ts";

function tempHarness() {
  const root = mkdtempSync(path.join(os.tmpdir(), "harness-session-test-"));
  mkdirSync(path.join(root, ".lumine"), { recursive: true });
  writeFileSync(path.join(root, ".lumine", "root.json"), '{"schemaVersion":2,"kind":"lumine-root"}\n');
  return root;
}

test("SessionStart uses the public AGENTS and Skill sources", () => {
  const root = tempHarness();
  try {
    const output = buildSessionStartOutput({ cwd: root });
    assert.equal(output.hookSpecificOutput.hookEventName, "SessionStart");
    assert.match(output.hookSpecificOutput.additionalContext, /root AGENTS\.md/);
    assert.match(output.hookSpecificOutput.additionalContext, /\.agents\/skills/);
    assert.match(output.hookSpecificOutput.additionalContext, /cli verify/);
    assert.match(output.hookSpecificOutput.additionalContext, /docs\/plans\//);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("phase-router requires brand-namespaced terms for Lumine Reader and ignores generic business knowledge-base phrases", () => {
  // Generic education / KB business terms must NOT trigger lumine-knowledge
  for (const prompt of [
    "帮我开发知识库阅读器功能",
    "打开知识库首页并展示知识卡片",
    "我想给教育平台加一个知识库检索模块",
    "open knowledge base reader page"
  ]) {
    const phases = suggestHarnessPhases(prompt).map((p) => p.skill);
    assert.equal(phases.includes("lumine-knowledge"), false, `Unexpected trigger for: ${prompt}`);
  }

  // Brand-namespaced Lumine Reader & RepoWiki terms MUST trigger lumine-knowledge
  for (const prompt of [
    "启动 Lumine 阅读器",
    "重启卢米安阅读器",
    "停止 Lumine 项目阅读器",
    "打开 Lumine 项目知识阅读器",
    "查看 RepoWiki 阅读器状态",
    "导出离线版 lumine 阅读器",
    "导出离线版 RepoWiki 阅读器",
    "start Lumine Reader",
    "用 wiki lens 同步 docs/repowiki"
  ]) {
    const phases = suggestHarnessPhases(prompt).map((p) => p.skill);
    assert.equal(phases.includes("lumine-knowledge"), true, `Expected lumine-knowledge for: ${prompt}`);
  }
});

test("phase-router suggests natural everyday prompts without requiring folder or Skill names", () => {
  for (const [prompt, expected] of [
    ["我想给订单页加一个按部门导出功能，规则大概是主管导出本部门", "lumine-plan"],
    ["帮我加一个审计日志，直接写一份完整方案讨论细节", "lumine-plan"],
    ["参考我写的这份初稿文档聊聊产品做成什么样", "lumine-plan"],
    ["先画个页面原型对比一下交互", "lumine-design"],
    ["先用项目组件搭个假数据页面给我点一点", "lumine-design"],
    ["方案没问题，开工吧", "lumine-run"],
    ["我测过了没问题，把文档同步并归档吧", "lumine-run"]
  ] as const) {
    const phases = suggestHarnessPhases(prompt).map((p) => p.skill);
    assert.equal(phases.includes(expected), true, `Expected ${expected} for: ${prompt}`);
  }
});
