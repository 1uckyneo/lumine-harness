import test from "node:test";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs, { cpSync } from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { resolveWikiReaderDir } from "../wiki/files.ts";
import { canonicalSkillsRoot, projectRuntimeRoot, resolveHarnessRoot } from "../core/root-resolver.ts";
import { resolveSkillPackageRoot } from "../core/runtime-layout.ts";
import assert from "node:assert/strict";
import {
  mkdtempSync,
  writeFileSync,
  readFileSync,
  mkdirSync,
  existsSync,
  rmSync,
  symlinkSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { appendVerificationEvent, observationFilePath } from "../core/verification.ts";
import { getSessionStatePath } from "../core/work-status.ts";
import { discoverSharedSkills } from "../core/skill-catalog.ts";
import { loadProjectConfig, resolveDesignConfig } from "../core/project-config.ts";
import { runChecks } from "../check.ts";
import {
  inspectTarget,
  createProposal,
  applyProposal,
  rollbackProposal,
  finalizeProposal,
  pruneMigrations,
} from "../../scripts/harness-manager.ts";
function fixture() {
  const root = mkdtempSync(path.join(os.tmpdir(), "lumine-adoption-"));
  const save = (p: unknown) => {
    const f = path.join(root, "proposal.json");
    writeFileSync(f, JSON.stringify(p));
    return f;
  };
  return {
    root,
    save,
    clean: () => rmSync(root, { recursive: true, force: true }),
  };
}
function checkWritingGuides(root: string, locale: "zh-CN" | "en") {
  const source = path.join(resolveSkillPackageRoot(import.meta.url)!, locale === "en" ? "assets/locales/en" : "assets");
  for (const cwd of [root, path.join(root, "docs/plans")]) {
    const resolved = resolveHarnessRoot({ cwd });
    assert.equal(resolved, root);
    for (const file of ["writing.md", "ui-copy.md"]) {
      const guide = path.join(projectRuntimeRoot(resolved!), "writing-guides", file);
      assert.deepEqual(readFileSync(guide), readFileSync(path.join(source, "harness/writing-guides", file)));
    }
    for (const name of ["plan", "run", "design", "knowledge"]) {
      const entry = readFileSync(path.join(canonicalSkillsRoot(resolved!), "lumine-" + name, "SKILL.md"), "utf8");
      assert.ok(entry.includes("writing-guides/"), name);
      assert.ok(entry.includes("runtime"), name);
    }
  }
}

test("3.9.1 upgrade installs localized writing guidance and protects edited guides and Wiki content", () => {
  for (const locale of ["zh-CN", "en"] as const) {
    const f = fixture();
    try {
      applyProposal(f.save(createProposal(f.root, { locale })));
      const runtime = path.join(f.root, ".lumine");
      const markerFile = path.join(runtime, "root.json");
      const managedFile = path.join(runtime, "managed.json");
      const managed = JSON.parse(readFileSync(managedFile, "utf8"));
      const marker = JSON.parse(readFileSync(markerFile, "utf8"));
      marker.distributionVersion = "3.9.1";
      writeFileSync(markerFile, JSON.stringify(marker));
      managed.files[".lumine/root.json"].hash = createHash("sha256").update(readFileSync(markerFile)).digest("hex");
      rmSync(path.join(runtime, "writing-guides"), { recursive: true });
      for (const rel of Object.keys(managed.files)) {
        if (rel.startsWith(".lumine/writing-guides/")) delete managed.files[rel];
      }
      writeFileSync(managedFile, JSON.stringify(managed));
      const wiki = path.join(f.root, "docs/repowiki/guides");
      mkdirSync(wiki, { recursive: true });
      const page = path.join(wiki, "guide.md");
      writeFileSync(page, "Team notes");
      const upgrade = createProposal(f.root, { mode: "upgrade" });
      assert.equal(upgrade.locale, locale);
      applyProposal(f.save(upgrade));
      checkWritingGuides(f.root, locale);
      assert.equal(readFileSync(page, "utf8"), "Team notes");
      const rel = ".lumine/writing-guides/ui-copy.md";
      const guide = path.join(f.root, rel);
      const installed = JSON.parse(readFileSync(managedFile, "utf8"));
      assert.equal(installed.files[rel].hash, createHash("sha256").update(readFileSync(guide)).digest("hex"));
      writeFileSync(guide, "Local wording");
      const conflict = createProposal(f.root, { mode: "upgrade" });
      assert.ok(conflict.operations.some(o => o.path === rel && o.action === "conflict"));
      assert.throws(() => applyProposal(f.save(conflict)), /conflicts/);
      assert.equal(readFileSync(guide, "utf8"), "Local wording");
    } finally { f.clean(); }
  }
});

test("locale is pinned before proposal content; clean installation has four new Skills", () => {
  for (const locale of ["zh-CN", "en"] as const) {
    const f = fixture();
    try {
      const p = createProposal(f.root, { locale });
      const file = f.save(p);
      applyProposal(file);
      const cfg = JSON.parse(
        readFileSync(path.join(f.root, ".lumine/project.json"), "utf8"),
      );
      assert.equal(cfg.locale, locale);
      checkWritingGuides(f.root, locale);
      assert.equal(cfg.design.openArtifactDir, "docs/plans");
      const marker = JSON.parse(readFileSync(path.join(f.root, ".lumine/root.json"), "utf8"));
      const distribution = JSON.parse(readFileSync(path.join(resolveSkillPackageRoot(import.meta.url)!, "assets/harness/root.json"), "utf8"));
      assert.equal(marker.distributionVersion, distribution.distributionVersion);
      const instructions = readFileSync(path.join(f.root, "AGENTS.md"), "utf8");
      const [title] = instructions.split("\n");
      assert.equal(title, locale === "zh-CN" ? "# 项目协作约定" : "# Project Collaboration Rules");
      for (const rootDoc of ["AGENTS.md", "docs/README.md", "docs/plans/README.md"])
        assert.doesNotMatch(
          readFileSync(path.join(f.root, rootDoc), "utf8"),
          /\{\{[a-z_]+\}\}/,
        );
      for (const name of ["plan", "run", "knowledge", "design"])
        assert.ok(
          existsSync(
            path.join(f.root, ".agents/skills/lumine-" + name + "/SKILL.md"),
          ),
        );
      assert.equal(existsSync(path.join(f.root, "ARCHITECTURE.md")), false);
      assert.ok(instructions.includes("](docs/README.md)"));
      assert.ok(readFileSync(path.join(f.root, "docs/README.md"), "utf8").includes("](./plans/README.md)"));
      const plans = readFileSync(path.join(f.root, "docs/plans/README.md"), "utf8");
      assert.ok(plans.split("\n").includes(locale === "zh-CN" ? "## 方案目录" : "## Plan Index"));
      assert.doesNotMatch(plans, /\]\(.*specs\/README\.md\)/);
      for (const rel of ["docs/index.md", "docs/references", "docs/plans/archive"])
        assert.equal(existsSync(path.join(f.root, rel)), false);
      assert.equal(existsSync(path.join(f.root, "docs/workflow-artifacts.md")), false);
      assert.equal(existsSync(path.join(f.root, "docs/FRONTEND.md")), false);
      assert.deepEqual(discoverSharedSkills(f.root).map((skill) => skill.name), ["lumine-design", "lumine-knowledge", "lumine-plan", "lumine-run"]);
      const vendor = path.join(f.root, ".agents/skills/lumine-plan/vendor");
      const sourceVendor = path.join(resolveSkillPackageRoot(import.meta.url)!, "assets/skills/lumine-plan/vendor");
      for (const rel of ["LICENSE", "SOURCE.md", "grilling/INSTRUCTIONS.md", "domain-modeling/INSTRUCTIONS.md"]) {
        assert.deepEqual(readFileSync(path.join(vendor, rel)), readFileSync(path.join(sourceVendor, rel)));
      }
      assert.equal(runChecks(f.root, "health").ok, true);
      assert.equal(existsSync(path.join(f.root, ".harness")), false);
      assert.equal(
        existsSync(path.join(f.root, ".agents/skills/lumine-harness-plan")),
        false,
      );
    } finally {
      f.clean();
    }
  }
});
test("adoption, upgrade and rollback preserve the selected design parent and native project sources", () => {
  const f = fixture();
  try {
    const dir = "团队资料/设计产物";
    const canvas = path.join(f.root, dir, "Example", "project", "canvas.json");
    mkdirSync(path.dirname(canvas), { recursive: true });
    const contents = '{"boards":{},"notes":{}}';
    writeFileSync(canvas, contents);
    const editor = path.join(f.root, ".agents/open-artifact/settings.json");
    mkdirSync(path.dirname(editor), { recursive: true });
    writeFileSync(editor, '{"artifactsDir":"other-artifacts"}');
    const config = { schemaVersion: 2, locale: "en", workflowVersion: 2, design: { exportFormat: "svg" }, displayName: "Example" };
    const overrides = { ".lumine/project.json": Buffer.from(JSON.stringify(config)).toString("base64") };
    const first = createProposal(f.root, { overrides, openArtifactDir: "./" + dir + "/" });
    assert.equal(first.project.design.openArtifactDir, dir);
    applyProposal(f.save(first));
    assert.deepEqual(loadProjectConfig(f.root).design, { exportFormat: "svg", openArtifactDir: dir });
    const next = createProposal(f.root, { mode: "upgrade" });
    assert.equal(next.project.design.openArtifactDir, dir);
    const replacement = createProposal(f.root, { mode: "upgrade", openArtifactDir: "team/canvases" });
    const file = f.save(replacement);
    applyProposal(file);
    assert.equal(loadProjectConfig(f.root).design.openArtifactDir, "team/canvases");
    assert.equal(loadProjectConfig(f.root).displayName, "Example");
    assert.equal(existsSync(path.join(f.root, "team/canvases")), false);
    assert.deepEqual(rollbackProposal(file).conflicts, []);
    assert.equal(loadProjectConfig(f.root).design.openArtifactDir, dir);
    assert.equal(readFileSync(canvas, "utf8"), contents);
    assert.equal(readFileSync(editor, "utf8"), '{"artifactsDir":"other-artifacts"}');
  } finally { f.clean(); }
});

test("design parents reject unsafe paths and changed ancestors before installation", () => {
  const f = fixture();
  try {
    for (const dir of ["/outside", "../outside", ".", "a/../b", ".GiT/objects", ".lumine/local", "C:/canvases", "C:\\canvases", "//share/path", "con/design"]) {
      assert.throws(() => resolveDesignConfig(f.root, { openArtifactDir: dir }), /openArtifactDir/, dir);
    }
    writeFileSync(path.join(f.root, "regular-file"), "preserve");
    assert.throws(() => createProposal(f.root, { openArtifactDir: "regular-file/canvases" }), /openArtifactDir/);
    const proposal = f.save(createProposal(f.root, { openArtifactDir: "boards/canvases" }));
    symlinkSync(path.join(f.root, "missing-target"), path.join(f.root, "boards"), "dir");
    assert.throws(() => applyProposal(proposal), /openArtifactDir/);
    assert.equal(existsSync(path.join(f.root, ".lumine/project.json")), false);
  } finally { f.clean(); }
});

test("adoption and upgrade preserve unreviewed document rules and a human-maintained docs index", () => {
  for (const mode of ["adopt", "upgrade"]) {
    const f = fixture();
    try {
      if (mode === "upgrade") applyProposal(f.save(createProposal(f.root, { locale: "en" })));
      mkdirSync(path.join(f.root, "docs"), { recursive: true });
      const bodies = {
        "AGENTS.md": "# Team working agreement\n\n## Required standards\n[Project documentation](docs/index.md)\n",
        "docs/index.md": "# Project documentation\nKeep this human-maintained entry.\n",
        "docs/workflow-artifacts.md": "# Project approval rules\nKeep the unique product approval boundary.\n",
        "docs/FRONTEND.md": "# Project interface rules\nPreserve keyboard focus during dialogs.\n",
      };
      for (const [relative, body] of Object.entries(bodies)) writeFileSync(path.join(f.root, relative), body);
      const proposal = createProposal(f.root, { locale: "en", mode });
      for (const relative of Object.keys(bodies)) assert.equal(proposal.operations.find((operation) => operation.path === relative)?.action, "preserve");
      for (const relative of ["docs/index.md", "docs/workflow-artifacts.md", "docs/FRONTEND.md"]) assert.ok(proposal.warnings.some((warning) => warning.includes(relative)));
      applyProposal(f.save(proposal));
      for (const [relative, body] of Object.entries(bodies)) assert.equal(readFileSync(path.join(f.root, relative), "utf8"), body);
    } finally { f.clean(); }
  }
});
test("upgrading a legacy docs entry adds missing indexes once and preserves subsequent edits", () => {
  const f = fixture();
  try {
    const legacy = path.join(f.root, "docs/index.md");
    const original = "# 站点首页\n保留已有站点入口。\n";
    mkdirSync(path.dirname(legacy));
    writeFileSync(legacy, original);
    const proposal = createProposal(f.root, { locale: "zh-CN", mode: "upgrade" });
    assert.equal(proposal.operations.find(op => op.path === "docs/index.md")?.action, "preserve");
    assert.equal(existsSync(path.join(f.root, "docs/README.md")), false);
    applyProposal(f.save(proposal));
    const edited = {
      "docs/README.md": "# 项目资料\n[站点首页](./index.md)\n",
      "docs/plans/README.md": "# 方案与计划\n\n## 方案目录\n\n- [上线方案](./上线方案/specs/README.md)\n",
    };
    for (const [relative, body] of Object.entries(edited)) {
      assert.ok(existsSync(path.join(f.root, relative)));
      writeFileSync(path.join(f.root, relative), body);
    }
    for (const locale of ["zh-CN", "en"] as const) {
      const next = createProposal(f.root, { locale, mode: "upgrade" });
      applyProposal(f.save(next));
      for (const [relative, body] of Object.entries(edited)) {
        assert.equal(next.operations.find(op => op.path === relative)?.action, "preserve");
        assert.equal(readFileSync(path.join(f.root, relative), "utf8"), body);
      }
      assert.equal(readFileSync(legacy, "utf8"), original);
    }
  } finally { f.clean(); }
});
test("reviewed document retirement is explicit for old managed defaults and restores exact originals on rollback", () => {
  const f = fixture();
  try {
    applyProposal(f.save(createProposal(f.root, { locale: "en" })));
    const oldDefaults = {
      "docs/index.md": "# Previous documentation\nPreserve the release checklist.\n",
      "docs/workflow-artifacts.md": "# Work artifact responsibilities\nKeep one product proposal and one execution record.\n",
      "docs/FRONTEND.md": "# Interface implementation conventions\nProvide accessible state feedback.\n",
    };
    const managedFile = path.join(f.root, ".lumine/managed.json");
    const managed = JSON.parse(readFileSync(managedFile, "utf8"));
    for (const [relative, body] of Object.entries(oldDefaults)) {
      writeFileSync(path.join(f.root, relative), body);
      managed.files[relative] = { hash: createHash("sha256").update(body).digest("hex"), source: "lumine-harness" };
    }
    writeFileSync(managedFile, JSON.stringify(managed));
    const unreviewed = createProposal(f.root, { locale: "en", mode: "upgrade" });
    for (const relative of Object.keys(oldDefaults)) assert.equal(unreviewed.operations.find((operation) => operation.path === relative)?.action, "preserve");
    const previousIndex = readFileSync(path.join(f.root, "docs/README.md"), "utf8");
    const reconciledIndex = previousIndex + "\nPreserve the release checklist. Applicable artifact rules are linked here. Interface rules are in the authorized engineering standard.\n";
    const proposal = createProposal(f.root, { locale: "en", mode: "upgrade", reviewedRetirements: Object.keys(oldDefaults), overrides: { "docs/README.md": Buffer.from(reconciledIndex).toString("base64") } });
    for (const relative of Object.keys(oldDefaults)) assert.equal(proposal.operations.find((operation) => operation.path === relative)?.action, "delete");
    const proposalFile = f.save(proposal);
    applyProposal(proposalFile);
    for (const relative of Object.keys(oldDefaults)) assert.equal(existsSync(path.join(f.root, relative)), false);
    assert.equal(readFileSync(path.join(f.root, "docs/README.md"), "utf8"), reconciledIndex);
    const repeat = createProposal(f.root, { mode: "upgrade" });
    assert.equal(repeat.operations.some(op => op.path === "docs/index.md"), false);
    assert.equal(repeat.operations.find(op => op.path === "docs/README.md")?.action, "preserve");
    assert.deepEqual(rollbackProposal(proposalFile).conflicts, []);
    for (const [relative, body] of Object.entries(oldDefaults)) assert.equal(readFileSync(path.join(f.root, relative), "utf8"), body);
    assert.equal(readFileSync(path.join(f.root, "docs/README.md"), "utf8"), previousIndex);
  } finally { f.clean(); }
});
test("reviewed retirement rejects later document edits before applying the proposal", () => {
  const f = fixture();
  try {
    applyProposal(f.save(createProposal(f.root, { locale: "en" })));
    const relative = "docs/workflow-artifacts.md";
    writeFileSync(path.join(f.root, relative), "# Reconciled old rules\nOriginal reviewed content.\n");
    const proposal = createProposal(f.root, { locale: "en", mode: "upgrade", reviewedRetirements: [relative] });
    const revised = "# Concurrent project rule\nPreserve this change made after review.\n";
    writeFileSync(path.join(f.root, relative), revised);
    const projectConfig = readFileSync(path.join(f.root, ".lumine/project.json"), "utf8");
    assert.throws(() => applyProposal(f.save(proposal)), /Target changed: docs\/workflow-artifacts\.md/);
    assert.equal(readFileSync(path.join(f.root, relative), "utf8"), revised);
    assert.equal(readFileSync(path.join(f.root, ".lumine/project.json"), "utf8"), projectConfig);
  } finally { f.clean(); }
});
test("root instructions use the configured Wiki and declare only existing standards without duplicate repository maps", () => {
  for (const locale of ["zh-CN", "en"] as const) {
    const f = fixture();
    try {
      const config = { schemaVersion: 2, workflowVersion: 2, locale, repositories: [{ id: "child-repo", path: "child" }], wiki: { root: "knowledge" } };
      const options = { locale, overrides: { ".lumine/project.json": Buffer.from(JSON.stringify(config)).toString("base64") } };
      const pending = createProposal(f.root, options);
      const document = (proposal: typeof pending, relative: string) => Buffer.from(proposal.operations.find((operation) => operation.path === relative)!.content!, "base64").toString();
      const instructions = (proposal: typeof pending) => document(proposal, "AGENTS.md");
      const initial = instructions(pending);
      assert.ok(initial.includes("](<knowledge>)"));
      assert.ok(!initial.includes("knowledge/README.md"));
      assert.ok(!initial.includes("docs/repo-wiki/README.md"));
      assert.equal(initial.split("- child-repo: `child`").length - 1, 1);
      assert.doesNotMatch(initial, /\]\((?:<)?AGENTS\.md(?:>)?\)/);
      assert.ok(!initial.includes("knowledge/engineering/README.md"));
      assert.equal(existsSync(path.join(f.root, "knowledge/engineering/README.md")), false);
      const initialIndex = document(pending, "docs/README.md");
      assert.ok(initialIndex.includes("](<../knowledge>)"));
      assert.ok(!initialIndex.includes("repo-wiki/README.md"));
      mkdirSync(path.join(f.root, "knowledge/engineering"), { recursive: true });
      writeFileSync(path.join(f.root, "knowledge/engineering/README.md"), "# Standards\nUse applicable project rules.\n");
      writeFileSync(path.join(f.root, "knowledge/README.md"), "# Project Wiki\nCurrent navigation.\n");
      const readyProposal = createProposal(f.root, options);
      const ready = instructions(readyProposal);
      assert.ok(ready.includes("knowledge/engineering/README.md"));
      assert.ok(ready.includes("](<knowledge/README.md>)"));
      assert.ok(document(readyProposal, "docs/README.md").includes("](<../knowledge/README.md>)"));
    } finally { f.clean(); }
  }
});
test("a Wiki rooted at docs owns its README and cannot be replaced by a navigation template", () => {
  const f = fixture();
  try {
    mkdirSync(path.join(f.root, "docs"));
    const wiki = path.join(f.root, "docs/README.md");
    const body = "# Project Wiki\nTeam-maintained overview.\n";
    writeFileSync(wiki, body);
    const config = { schemaVersion: 2, locale: "en", wiki: { root: "docs" } };
    const proposal = createProposal(f.root, { overrides: { ".lumine/project.json": Buffer.from(JSON.stringify(config)).toString("base64") } });
    assert.ok(!proposal.operations.some(op => op.path === "docs/README.md"));
    applyProposal(f.save(proposal));
    assert.equal(readFileSync(wiki, "utf8"), body);
    const instructions = readFileSync(path.join(f.root, "AGENTS.md"), "utf8");
    assert.equal(instructions.match(/docs\/README\.md/g)?.length, 1);
    assert.ok(!instructions.includes("docs/plans/README.md"));
  } finally { f.clean(); }
});
test("health checks declared standards routes while allowing pending Wiki content", () => {
  const f = fixture();
  try {
    applyProposal(f.save(createProposal(f.root, { locale: "en" })));
    assert.equal(runChecks(f.root, "health").ok, true);
    writeFileSync(path.join(f.root, "AGENTS.md"), "# Project\n## Required standards\n[Missing policy](docs/missing-policy.md#rules)\n");
    assert.ok(runChecks(f.root, "health").issues.some((issue) => issue.code === "INSTRUCTIONS_LINK_MISSING"));
  } finally { f.clean(); }
});
test("upgrade preserves human-edited bundled methods and existing root architecture without claiming integrity", () => {
  const f = fixture();
  try {
    applyProposal(f.save(createProposal(f.root, { locale: "zh-CN" })));
    const relative = ".agents/skills/lumine-plan/vendor/grilling/INSTRUCTIONS.md";
    const edited = readFileSync(path.join(f.root, relative), "utf8") + "\nHuman customization; preserve this change.\n";
    writeFileSync(path.join(f.root, relative), edited);
    const architecture = "# Existing project architecture\nPreserve the independently maintained map.\n";
    writeFileSync(path.join(f.root, "ARCHITECTURE.md"), architecture);
    const proposal = createProposal(f.root, { locale: "en", mode: "upgrade" });
    assert.equal(proposal.operations.find((operation) => operation.path === relative)?.action, "preserve");
    assert.equal(proposal.operations.some((operation) => operation.path === "ARCHITECTURE.md"), false);
    applyProposal(f.save(proposal));
    assert.equal(readFileSync(path.join(f.root, relative), "utf8"), edited);
    assert.equal(readFileSync(path.join(f.root, "ARCHITECTURE.md"), "utf8"), architecture);
    assert.equal(runChecks(f.root, "health").ok, true);
  } finally { f.clean(); }
});
test("proposal integrity rejects locale tampering", () => {
  const f = fixture();
  try {
    const p = createProposal(f.root, { locale: "en" });
    p.locale = "zh-CN";
    assert.throws(() => applyProposal(f.save(p)), /integrity/);
  } finally {
    f.clean();
  }
});
test("reader upgrade deletes obsolete managed chunks, keeps rollback reversible, and omits unchanged file content", () => {
  const f = fixture();
  try {
    // A clean checkout carries the entire reader without a local pointer.
    const defaultProposal = createProposal(f.root, { locale: "en" });
    assert.equal(defaultProposal.operations.some((op) => op.path.startsWith(".lumine/wiki-reader/")), true);
    assert.equal(defaultProposal.operations.some((op) => op.path.startsWith("docs/templates/")), false);
    applyProposal(f.save(defaultProposal));
    assert.equal(existsSync(path.join(f.root, ".lumine/local/reader-source.json")), false);

    // Old flags remain accepted. Omitting the flag on the next upgrade keeps the bundle.
    applyProposal(f.save(createProposal(f.root, { locale: "en", mode: "upgrade", bundleReader: true })));
    const oldChunk = ".lumine/wiki-reader/chunks/reader-older-only.js";
    const oldContent = "export const olderReaderChunk = true;\n";
    const oldNotice = oldChunk + ".LEGAL.txt";
    const oldNoticeContent = "Older chunk legal notice.\n";
    mkdirSync(path.dirname(path.join(f.root, oldChunk)), { recursive: true });
    writeFileSync(path.join(f.root, oldChunk), oldContent);
    writeFileSync(path.join(f.root, oldNotice), oldNoticeContent);
    const managedPath = path.join(f.root, ".lumine/managed.json");
    const managed = JSON.parse(readFileSync(managedPath, "utf8"));
    const oldHash = createHash("sha256").update(oldContent).digest("hex");
    managed.files[oldChunk] = { hash: oldHash, source: "lumine-harness" };
    const noticeHash = createHash("sha256").update(oldNoticeContent).digest("hex");
    managed.files[oldNotice] = { hash: noticeHash, source: "lumine-harness" };
    writeFileSync(managedPath, JSON.stringify(managed));

    const proposal = createProposal(f.root, { locale: "en", mode: "upgrade" });
    assert.equal(proposal.operations.find((op) => op.path === oldChunk)?.action, "delete");
    assert.equal(proposal.operations.find((op) => op.path === oldNotice)?.action, "delete");
    // Unchanged files omit base64 content payload to keep proposals compact.
    const unchangedStyles = proposal.operations.find((op) => op.path === ".lumine/wiki-reader/styles.css");
    assert.equal(unchangedStyles?.before, unchangedStyles?.after);
    assert.equal(unchangedStyles?.content, undefined);
    const paths = proposal.operations.map((op) => op.path);
    const entry = paths.indexOf(".lumine/wiki-reader/reader.js");
    assert.ok(entry > paths.indexOf(".lumine/wiki-reader/styles.css"));
    const upgradeFile = f.save(proposal);
    applyProposal(upgradeFile);
    assert.equal(existsSync(path.join(f.root, oldChunk)), false);
    assert.equal(existsSync(path.join(f.root, oldNotice)), false);
    const upgraded = JSON.parse(readFileSync(managedPath, "utf8"));
    assert.equal(upgraded.files[oldChunk], undefined);
    assert.equal(upgraded.files[oldNotice], undefined);
    assert.deepEqual(rollbackProposal(upgradeFile).conflicts, []);
    assert.equal(readFileSync(path.join(f.root, oldChunk), "utf8"), oldContent);
    assert.equal(readFileSync(path.join(f.root, oldNotice), "utf8"), oldNoticeContent);
  } finally { f.clean(); }
});

test("routine upgrade with unchanged adapters finalizes smoothly and pruneMigrations cleans older backups safely", () => {
  const f = fixture();
  try {
    // 1. Initial adopt with codex requires host verification
    const adoptProposal = createProposal(f.root, { locale: "en", adapters: "codex" });
    assert.equal(adoptProposal.requiresHostVerification, true);
    const adoptFile = f.save(adoptProposal);
    assert.equal(applyProposal(adoptFile).status, "awaiting_host_verification");
    assert.throws(() => finalizeProposal(adoptFile), /Real host evidence is required/);
    assert.equal(createProposal(f.root, { mode: "upgrade" }).requiresHostVerification, true);
    const sessionId = "fixture-only";
    const event = appendVerificationEvent(f.root, { product: "codex", sessionId, cwd: f.root, event: "session_start" });
    const receipt = path.join(f.root, "fixture-receipt.json");
    const artifact = path.relative(f.root, observationFilePath(f.root, "codex")).split(path.sep).join("/");
    writeFileSync(receipt, JSON.stringify({ codex: { sessionId, observedAt: event.at, artifact } }));
    assert.equal(finalizeProposal(adoptFile, receipt).status, "complete");
    // 2. Routine upgrade without adapter changes allows smooth finalize without new host evidence
    const upgradeProposal = createProposal(f.root, { locale: "en", adapters: "codex", mode: "upgrade" });
    assert.equal(upgradeProposal.requiresHostVerification, false);
    const upgradeFile = f.save(upgradeProposal);
    assert.equal(applyProposal(upgradeFile).status, "applied");
    assert.equal(finalizeProposal(upgradeFile).status, "complete");
    // 3. pruneMigrations keeps the active migration and cleans older superseded dirs beyond keep=0
    const dry = pruneMigrations(f.root, { keep: 0, dryRun: true });
    assert.ok(dry.protected.includes(upgradeProposal.proposalId));
    assert.ok(dry.pruned.includes(adoptProposal.proposalId));
    const pruned = pruneMigrations(f.root, { keep: 0, dryRun: false });
    assert.ok(pruned.pruned.includes(adoptProposal.proposalId));
    assert.equal(existsSync(path.join(f.root, ".lumine-migrations", adoptProposal.proposalId)), false);
    assert.equal(existsSync(path.join(f.root, ".lumine-migrations", upgradeProposal.proposalId)), true);
  } finally { f.clean(); }
});
test("interrupted migration resumes and rollback preserves edits after application", () => {
  const f = fixture();
  try {
    writeFileSync(path.join(f.root, "AGENTS.md"), "custom rules\n");
    const p = createProposal(f.root, { locale: "en" });
    const file = f.save(p);
    assert.throws(() => applyProposal(file, { failAfter: 3 }), /interruption/);
    applyProposal(file);
    assert.equal(
      readFileSync(path.join(f.root, "AGENTS.md"), "utf8"),
      "custom rules\n",
    );
    const chosen = p.operations.find(
      (o) => o.action === "write" && o.path.endsWith("SKILL.md"),
    )!;
    writeFileSync(path.join(f.root, chosen.path), "user edit");
    const result = rollbackProposal(file);
    assert.ok(result.conflicts.includes(chosen.path));
    assert.equal(
      readFileSync(path.join(f.root, chosen.path), "utf8"),
      "user edit",
    );
  } finally {
    f.clean();
  }
});
test("pre-application drift fails before any runtime mutation", () => {
  const f = fixture();
  try {
    const p = createProposal(f.root);
    const file = f.save(p);
    mkdirSync(path.join(f.root, ".lumine"), { recursive: true });
    writeFileSync(path.join(f.root, ".lumine/project.json"), "{}");
    assert.throws(() => applyProposal(file), /Target changed/);
    assert.equal(
      existsSync(path.join(f.root, ".agents/skills/lumine-plan")),
      false,
    );
  } finally {
    f.clean();
  }
});
test("old sessions preserve progress but reset retired Skill gate; legacy code stays in migration", () => {
  const f = fixture();
  try {
    mkdirSync(path.join(f.root, ".harness/runtime/sessions"), {
      recursive: true,
    });
    writeFileSync(
      path.join(f.root, ".harness/project.json"),
      JSON.stringify({
        schemaVersion: 1,
        selectedAdapters: [],
        autonomy: { maxContinuationChain: 7 },
        extensions: { custom: "kept" },
      }),
    );
    writeFileSync(
      path.join(f.root, ".harness/runtime/sessions/test.json"),
      JSON.stringify({
        product: "codex",
        sessionId: "test",
        taskId: "task",
        expectedSkill: "lumine-harness-check",
        expectedSkillRead: true,
      }),
    );
    const p = createProposal(f.root, { locale: "zh-CN" });
    applyProposal(f.save(p));
    const s = JSON.parse(
      readFileSync(getSessionStatePath(f.root, "codex", "test"), "utf8"),
    );
    assert.equal(s.taskId, "task");
    assert.deepEqual(s.expectedSkills, []);
    assert.equal(s.expectedSkill, undefined);
    assert.equal(p.project.autonomy.maxContinuationChain, 7);
  } finally {
    f.clean();
  }
});
test("runtime upgrade refuses unknown wiki lock schema without changing the original", () => {
  const f = fixture();
  try {
    applyProposal(f.save(createProposal(f.root, { locale: "en" })));
    writeFileSync(path.join(f.root, ".lumine/wiki.lock.json"), JSON.stringify({ schemaVersion: 99, documents: {} }));
    assert.throws(() => createProposal(f.root, { locale: "en" }), /Unknown wiki\.lock\.json schemaVersion/);
    assert.equal(JSON.parse(readFileSync(path.join(f.root, ".lumine/wiki.lock.json"), "utf8")).schemaVersion, 99);
  } finally {
    f.clean();
  }
});

test("write-before-journal crash can roll back without resume", () => {
  const f = fixture();
  try {
    writeFileSync(path.join(f.root, ".gitignore"), "original\n");
    const p = createProposal(f.root, { locale: "en" });
    const file = f.save(p);
    assert.throws(
      () => applyProposal(file, { failAfterWrite: 2 }),
      /target write/,
    );
    const result = rollbackProposal(file);
    assert.deepEqual(result.conflicts, []);
    assert.equal(existsSync(path.join(f.root, ".lumine/managed.json")), false);
    for (const op of p.operations.filter(
      (o) => o.before === null && o.path !== ".gitignore",
    ))
      assert.equal(existsSync(path.join(f.root, op.path)), false, op.path);
  } finally {
    f.clean();
  }
});
test("first ignore write has a persistent original backup", () => {
  const f = fixture();
  try {
    writeFileSync(path.join(f.root, ".gitignore"), "original\n");
    const file = f.save(createProposal(f.root));
    assert.throws(
      () => applyProposal(file, { failAfterIgnore: true }),
      /ignore write/,
    );
    applyProposal(file);
    rollbackProposal(file);
    assert.equal(
      readFileSync(path.join(f.root, ".gitignore"), "utf8"),
      "original\n\n.lumine-migrations/\n",
    );
  } finally {
    f.clean();
  }
});
test("finalization is idempotent and rollback includes managed metadata", () => {
  const f = fixture();
  try {
    const file = f.save(createProposal(f.root, { locale: "en" }));
    applyProposal(file);
    assert.equal(finalizeProposal(file).status, "complete");
    assert.equal(finalizeProposal(file).status, "complete");
    assert.deepEqual(rollbackProposal(file).conflicts, []);
    assert.equal(existsSync(path.join(f.root, ".lumine/managed.json")), false);
    assert.equal(existsSync(path.join(f.root, ".lumine/root.json")), false);
  } finally {
    f.clean();
  }
});

test('installed Hook command resolves a non-Git parent from a child checkout',()=>{const f=fixture();try{const p=createProposal(f.root,{locale:'en',adapters:'codex'});applyProposal(f.save(p));const child=path.join(f.root,'app');mkdirSync(path.join(child,'.git'),{recursive:true});const config=JSON.parse(readFileSync(path.join(f.root,'.codex/hooks.json'),'utf8'));const command=config.hooks.SessionStart[0].hooks[0].command;const result=spawnSync(command,{cwd:child,shell:true,input:JSON.stringify({cwd:child,session_id:'nested-install-test'}),encoding:'utf8'});assert.equal(result.status,0,result.stderr);assert.ok(result.stdout.includes('Lumine')||result.stdout.includes('Harness'));}finally{f.clean();}});

test("source self-use keeps the built Runtime and resolves the same project entries as the host", () => {
  const f = fixture();
  try {
    const pkg = resolveSkillPackageRoot(import.meta.url)!;
    cpSync(path.join(pkg, "assets/harness"), path.join(f.root, "skills/lumine-harness/assets/harness"), { recursive: true });
    // A source checkout already contains the project entries generated by runtime:build.
    const entries = path.join(f.root, ".agents/skills");
    for (const name of ["lumine-plan", "lumine-design", "lumine-run", "lumine-knowledge"]) {
      mkdirSync(path.join(entries, name), { recursive: true });
      fs.copyFileSync(path.join(pkg, "assets/skills", name, "SKILL.md.template"), path.join(entries, name, "SKILL.md"));
    }
    const proposal = createProposal(f.root, { locale: "zh-CN", sourceSelfUse: true });
    applyProposal(f.save(proposal));
    assert.equal(projectRuntimeRoot(f.root), path.join(f.root, "skills/lumine-harness/assets/harness"));
    assert.equal(canonicalSkillsRoot(f.root), entries);
    assert.equal(existsSync(path.join(f.root, ".lumine/core")), false);
    const result = spawnSync(path.join(f.root, ".lumine/cli"), ["check", "health"], { cwd: f.root, encoding: "utf8" });
    assert.equal(result.status, 0, result.stdout + result.stderr);
  } finally { f.clean(); }
});

test("rollback restores finalized migration bridges without a false conflict", () => {
  const f = fixture();
  try {
    mkdirSync(path.join(f.root, ".harness"));
    const original = "#!/bin/sh\necho previous-runtime\n";
    writeFileSync(path.join(f.root, ".harness/cli"), original);
    writeFileSync(path.join(f.root, ".harness/project.json"), JSON.stringify({schemaVersion: 1, selectedAdapters: []}));
    const proposal = createProposal(f.root, {locale: "en", reviewedLegacyFiles: [".harness/cli"]});
    const file = f.save(proposal);
    applyProposal(file);
    assert.equal(finalizeProposal(file).status, "complete");
    assert.equal(existsSync(path.join(f.root, ".harness/cli")), false);
    assert.equal(rollbackProposal(file).status, "rolled_back");
    assert.equal(readFileSync(path.join(f.root, ".harness/cli"), "utf8"), original);
  } finally { f.clean(); }
});

test("migration finalization rejects stale host receipts from before the current application", () => {
  const f = fixture();
  try {
    const proposal = createProposal(f.root, {locale: "en", adapters: "codex"});
    const file = f.save(proposal);
    applyProposal(file);
    writeFileSync(path.join(f.root, "host.json"), JSON.stringify({schemaVersion: 2, product: "codex", sessionId: "fixture", harnessRoot: f.root}));
    const receipt = path.join(f.root, "receipt.json");
    writeFileSync(receipt, JSON.stringify({codex: {sessionId: "fixture", observedAt: "2000-01-01T00:00:00Z", artifact: "host.json"}}));
    assert.throws(() => finalizeProposal(file, receipt), /after this proposal/);
  } finally { f.clean(); }
});


const ROOT_ADAPTER_FIXTURES = {
  codex: ".codex/hooks.json",
  antigravity: ".agents/hooks.json",
  trae: ".trae/hooks.json",
  qoder: ".qoder/settings.json",
  opencode: ".opencode/plugins/harness.js",
};

test("deselecting managed adapters removes only unchanged installer-owned entry files and is reversible", () => {
  const f = fixture();
  try {
    applyProposal(f.save(createProposal(f.root, { locale: "en", adapters: Object.keys(ROOT_ADAPTER_FIXTURES).join(",") })));
    assert.ok(existsSync(path.join(f.root, ".lumine/adapters/trae/hooks/session-start.mjs")));
    assert.ok(existsSync(path.join(f.root, ".lumine/adapters/opencode/plugin-main.mjs")));
    assert.equal(existsSync(path.join(f.root, ".opencode/plugins/harness.main.mjs")), false);
    const originals = Object.fromEntries(Object.values(ROOT_ADAPTER_FIXTURES).map((file) => [file, readFileSync(path.join(f.root, file), "utf8")]));
    const userFiles = [".trae/settings.json", ".qoder/user.json", ".opencode/plugins/user.mjs"];
    for (const file of userFiles) writeFileSync(path.join(f.root, file), "user-owned sibling");
    const p = createProposal(f.root, { locale: "en", adapters: "codex" });
    for (const [adapter, file] of Object.entries(ROOT_ADAPTER_FIXTURES)) {
      assert.equal(p.operations.find((op) => op.path === file)?.action, adapter === "codex" ? "write" : "delete", file);
    }
    assert.equal(p.operations.some((op) => op.action === "conflict"), false);
    const proposalFile = f.save(p);
    applyProposal(proposalFile);
    for (const [adapter, file] of Object.entries(ROOT_ADAPTER_FIXTURES)) {
      assert.equal(existsSync(path.join(f.root, file)), adapter === "codex", file);
    }
    assert.equal(existsSync(path.join(f.root, ".lumine/adapters/trae/hooks/session-start.mjs")), false);
    assert.equal(existsSync(path.join(f.root, ".lumine/adapters/opencode/plugin-main.mjs")), false);
    for (const file of userFiles) assert.equal(readFileSync(path.join(f.root, file), "utf8"), "user-owned sibling");
    assert.deepEqual(rollbackProposal(proposalFile).conflicts, []);
    for (const [file, original] of Object.entries(originals)) assert.equal(readFileSync(path.join(f.root, file), "utf8"), original);
  } finally { f.clean(); }
});

test("source self-use deselection removes host entry while preserving canonical community adapters", () => {
  const f = fixture();
  try {
    const pkg = resolveSkillPackageRoot(import.meta.url)!;
    const canonical = "skills/lumine-harness/assets/harness";
    cpSync(path.join(pkg, "assets/harness"), path.join(f.root, canonical), { recursive: true });
    applyProposal(f.save(createProposal(f.root, { locale: "zh-CN", adapters: "codex,trae", sourceSelfUse: true })));
    const manifest = readFileSync(path.join(f.root, canonical, "adapter-capabilities.json"), "utf8");
    const adapterFiles = ["trae/hooks/session-start.mjs", "trae/hooks/stop.mjs"];
    for (const file of adapterFiles) assert.ok(existsSync(path.join(f.root, canonical, "adapters", file)), file);
    const p = createProposal(f.root, { locale: "zh-CN", adapters: "codex", sourceSelfUse: true });
    assert.equal(p.operations.find((op) => op.path === ".trae/hooks.json")?.action, "delete");
    assert.equal(p.operations.some((op) => op.path.startsWith(canonical)), false);
    applyProposal(f.save(p));
    assert.equal(existsSync(path.join(f.root, ".trae/hooks.json")), false);
    assert.equal(existsSync(path.join(f.root, ".codex/hooks.json")), true);
    assert.equal(readFileSync(path.join(f.root, canonical, "adapter-capabilities.json"), "utf8"), manifest);
    for (const file of adapterFiles) assert.ok(existsSync(path.join(f.root, canonical, "adapters", file)), file);
  } finally { f.clean(); }
});

test("modified shared adapter settings require a reviewed override and retain unrelated configuration", () => {
  const f = fixture();
  try {
    const selected = Object.keys(ROOT_ADAPTER_FIXTURES).join(",");
    applyProposal(f.save(createProposal(f.root, { locale: "en", adapters: selected })));
    const changed = Object.values(ROOT_ADAPTER_FIXTURES).filter((file) => file !== ".codex/hooks.json");
    const originals: Record<string, string> = {};
    const overrides: Record<string, string> = {};
    for (const file of changed) {
      const installed = readFileSync(path.join(f.root, file), "utf8");
      const userValue = file.endsWith(".json")
        ? JSON.stringify({ ...JSON.parse(installed), userPreference: "keep me" })
        : installed + "\n// User-maintained integration\n";
      writeFileSync(path.join(f.root, file), userValue);
      originals[file] = userValue;
      overrides[file] = Buffer.from(file.endsWith(".json") ? '{"userPreference":"keep me"}\n' : "export default { userIntegration: true };\n").toString("base64");
    }
    const p = createProposal(f.root, { locale: "en", adapters: "codex" });
    for (const file of changed) {
      assert.equal(p.operations.find((op) => op.path === file)?.action, "conflict");
      assert.ok(p.warnings.some((warning) => warning.includes(file) && warning.includes("preserves")));
    }
    assert.throws(() => applyProposal(f.save(p)), /conflicts/);
    for (const file of changed) assert.equal(readFileSync(path.join(f.root, file), "utf8"), originals[file]);
    assert.deepEqual(JSON.parse(readFileSync(path.join(f.root, ".lumine/project.json"), "utf8")).selectedAdapters, selected.split(","));
    const reviewed = createProposal(f.root, { locale: "en", adapters: "codex", overrides });
    assert.equal(reviewed.operations.some((op) => op.action === "conflict"), false);
    applyProposal(f.save(reviewed));
    const managed = JSON.parse(readFileSync(path.join(f.root, ".lumine/managed.json"), "utf8")).files;
    for (const file of changed) {
      assert.equal(readFileSync(path.join(f.root, file), "utf8"), Buffer.from(overrides[file], "base64").toString());
      assert.equal(managed[file], undefined, "reviewed user content must not become installer-owned");
    }
    const next = createProposal(f.root, { locale: "en", adapters: "codex" });
    for (const file of changed) assert.equal(next.operations.some((op) => op.path === file), false);
  } finally { f.clean(); }
});

test("deselection requires ownership metadata and does not touch unrelated unselected host files", () => {
  const f = fixture();
  try {
    applyProposal(f.save(createProposal(f.root, { locale: "zh-CN", adapters: "codex,trae" })));
    const managedFile = path.join(f.root, ".lumine/managed.json");
    const managed = JSON.parse(readFileSync(managedFile, "utf8"));
    managed.files[".trae/hooks.json"].source = "user";
    writeFileSync(managedFile, JSON.stringify(managed));
    mkdirSync(path.join(f.root, ".qoder"));
    writeFileSync(path.join(f.root, ".qoder/settings.json"), '{"userOnly":true}');
    const p = createProposal(f.root, { locale: "zh-CN", adapters: "codex" });
    assert.equal(p.operations.find((op) => op.path === ".trae/hooks.json")?.action, "conflict");
    assert.ok(p.warnings.some((warning) => warning.includes(".trae/hooks.json") && warning.includes("所有权")));
    assert.equal(p.operations.some((op) => op.path === ".qoder/settings.json"), false);
    assert.throws(() => applyProposal(f.save(p)), /conflicts/);
    assert.ok(existsSync(path.join(f.root, ".trae/hooks.json")));
    assert.equal(readFileSync(path.join(f.root, ".qoder/settings.json"), "utf8"), '{"userOnly":true}');
  } finally { f.clean(); }
});

test("inspectTarget identifies workspace scripts without inferring app roles and upgrades preserve .lumine/wiki-navigation.json", () => {
  const f = fixture();
  try {
    writeFileSync(path.join(f.root, "pnpm-workspace.yaml"), "packages:\n  - apps/*\n  - packages/*\n");
    writeFileSync(path.join(f.root, "package.json"), JSON.stringify({
      name: "demo-monorepo",
      scripts: { typecheck: "tsc --noEmit", test: "vitest run", dev: "turbo dev" }
    }));
    mkdirSync(path.join(f.root, "apps/web"), { recursive: true });
    mkdirSync(path.join(f.root, "apps/api"), { recursive: true });
    writeFileSync(path.join(f.root, "apps/web/package.json"), JSON.stringify({ name: "@demo/web", scripts: { dev: "vite --port 5173" }, dependencies: { vite: "^6.0.0", react: "^19.0.0" } }));
    writeFileSync(path.join(f.root, "apps/api/package.json"), JSON.stringify({ name: "@demo/api", scripts: { dev: "nest start --watch" }, dependencies: { "@nestjs/core": "^11.0.0" } }));

    const inspected = inspectTarget(f.root);
    assert.equal(inspected.topology, "monorepo");
    assert.ok(inspected.candidateDevServices.every((entry) => entry.kind === "script"));
    assert.ok(inspected.candidateVerifyCommands.some((c) => c.includes("typecheck")));
    assert.ok(inspected.candidateVerifyCommands.some((c) => c.includes("test")));
    assert.ok(inspected.candidateDevServices.some((s) => s.name === "web"));
    assert.ok(inspected.candidateDevServices.some((s) => s.name === "api"));
    assert.ok(inspected.missingGitignorePatterns.includes(".lumine/local/"));

    const p = createProposal(f.root, { locale: "zh-CN" });
    applyProposal(f.save(p));
    const navContent = JSON.stringify({ schemaVersion: 1, overview: "demo", groups: [] }, null, 2) + "\n";
    writeFileSync(path.join(f.root, ".lumine/wiki-navigation.json"), navContent);
    const up = createProposal(f.root, { locale: "zh-CN", mode: "upgrade" });
    assert.equal(up.operations.some((op) => op.path === ".lumine/wiki-navigation.json" && op.action === "delete"), false);
    applyProposal(f.save(up));
    assert.equal(readFileSync(path.join(f.root, ".lumine/wiki-navigation.json"), "utf8"), navContent);
  } finally { f.clean(); }
});

test("inspect keeps subproject scripts, manifests and infrastructure separate from service and verification decisions", () => {
  const f = fixture();
  try {
    for (const dir of ["server", "web", "custom-tool/.git"]) mkdirSync(path.join(f.root, dir), { recursive: true });
    writeFileSync(path.join(f.root, "go.mod"), "module example.org/lib\n");
    writeFileSync(path.join(f.root, "server/go.mod"), "module example.org/lib2\n");
    writeFileSync(path.join(f.root, "custom-tool/pyproject.toml"), "[project]\nname='tool'\n");
    writeFileSync(path.join(f.root, "web/package.json"), JSON.stringify({ scripts: { test: "custom tests", "ci:check": "configured validation" } }));
    writeFileSync(path.join(f.root, "compose.yml"), "services: {}\n");
    writeFileSync(path.join(f.root, "pnpm-workspace.yaml"), "packages: []\n");
    const inspected = inspectTarget(f.root);
    assert.equal(inspected.signals.monorepo, false);
    assert.equal(inspected.signals.backend, false);
    assert.equal(inspected.signals.database, false);
    assert.equal(inspected.signals.dockerCompose, true);
    assert.deepEqual(inspected.infrastructure, ["compose.yml"]);
    assert.deepEqual(inspected.candidateDevServices, []);
    assert.deepEqual(inspected.candidateVerifyCommands, []);
    assert.deepEqual(inspected.manifests.find((item) => item.path === "web/package.json")?.scriptKeys, ["ci:check", "test"]);
    for (const file of ["server/go.mod", "custom-tool/pyproject.toml", "go.mod"]) assert.ok(inspected.manifests.some((item) => item.path === file));
    assert.deepEqual(inspected.childRepositories, ["custom-tool"]);
    const proposal = createProposal(f.root);
    assert.deepEqual(proposal.project.repositories, [{ id: "project", path: "." }]);
    assert.deepEqual(proposal.project.wiki.watchScopes, [{ repoId: "project", path: "." }]);
    assert.ok(proposal.warnings.some((line) => line.includes("custom-tool")));
    assert.equal(proposal.project.verify, undefined);
  } finally { f.clean(); }
});

test("inspection identifies inaccessible subdirectories without losing other facts or masking root errors", (t) => {
  const f = fixture();
  const root = fs.realpathSync(f.root);
  mkdirSync(path.join(root, "pgdata/.git"), { recursive: true });
  writeFileSync(path.join(root, ".gitignore"), "pgdata/\n");
  writeFileSync(path.join(root, "go.mod"), "module example.org/lib\n");
  const read = fs.readdirSync;
  let denied = path.join(root, "pgdata");
  const fault = t.mock.method(fs, "readdirSync", (dir: string, options: { withFileTypes: true }) => {
    if (dir === denied) throw Object.assign(new Error("Cannot inspect directory"), { code: "EACCES" });
    return read(dir, options);
  });
  syncBuiltinESMExports();
  try {
    const p = createProposal(root);
    assert.deepEqual(p.inspect.skippedDirectories, ["pgdata"]);
    assert.ok(p.warnings.some((line) => line.includes("pgdata")));
    assert.deepEqual(p.inspect.manifests, [{ path: "go.mod" }]);
    assert.deepEqual(p.inspect.childRepositories, []);
    denied = root;
    assert.throws(() => inspectTarget(root), /Cannot inspect directory/);
  } finally {
    fault.mock.restore();
    syncBuiltinESMExports();
    f.clean();
  }
});

test("declared navigation norms precede legacy indexes without making every guide mandatory", () => {
  for (const locale of ["zh-CN", "en"] as const) {
    const f = fixture();
    try {
      mkdirSync(path.join(f.root, ".lumine"));
      mkdirSync(path.join(f.root, "docs/repowiki/engineering"), { recursive: true });
      mkdirSync(path.join(f.root, "docs/repowiki/guides"));
      writeFileSync(path.join(f.root, "docs/repowiki/engineering/README.md"), "# Legacy\n");
      writeFileSync(path.join(f.root, "docs/repowiki/README.md"), "---\nid: home\ntype: overview\n---\n# Overview\n");
      writeFileSync(path.join(f.root, "docs/repowiki/guides/ui.md"), "---\nid: ui\ntype: guide\n---\n# Interface conventions\n");
      writeFileSync(path.join(f.root, "docs/repowiki/guides/other.md"), "# Optional reading\n");
      writeFileSync(path.join(f.root, ".lumine/wiki-navigation.json"), JSON.stringify({
        schemaVersion: 1, overview: "home", unlisted: [], norms: [{ id: "ui", scope: "When editing UI" }],
        groups: [
          { id: "understand", sections: [] }, { id: "reference", sections: [] },
          { id: "operate", sections: [{ id: "standards", title: "Standards", documents: ["ui"] }] },
        ],
      }));
      const p = createProposal(f.root, { locale });
      const body = Buffer.from(p.operations.find((entry) => entry.path === "AGENTS.md")!.content!, "base64").toString();
      assert.match(body, /\.lumine\/wiki-navigation\.json/);
      assert.match(body, /norms/);
      assert.doesNotMatch(body, /engineering\/README|guides\/other/);
      assert.ok(p.warnings.some((line) => line.includes("guides")));
    } finally { f.clean(); }
  }
});

test("unknown project schema cannot be downgraded, while unversioned projects remain upgradeable", () => {
  const f = fixture();
  try {
    mkdirSync(path.join(f.root, ".lumine"));
    const config = path.join(f.root, ".lumine/project.json");
    writeFileSync(config, "{}");
    assert.equal(createProposal(f.root, { mode: "upgrade" }).project.schemaVersion, 2);
    for (const version of [999, "4", null]) {
      const body = JSON.stringify({ schemaVersion: version, custom: "preserve" });
      writeFileSync(config, body);
      assert.throws(() => createProposal(f.root, { mode: "upgrade" }), /Unsupported project schemaVersion/);
      assert.equal(readFileSync(config, "utf8"), body);
      assert.equal(existsSync(path.join(f.root, ".lumine-migrations")), false);
    }
  } finally { f.clean(); }
});

test("proposal and apply reject unknown manifest versions and incompatible workflow overrides before writing", () => {
  const f = fixture();
  try {
    const original = f.save(createProposal(f.root));
    mkdirSync(path.join(f.root, ".lumine"));
    for (const [name, key] of [["project", "workflowVersion"], ["root", "schemaVersion"], ["managed", "schemaVersion"]]) {
      const file = path.join(f.root, ".lumine", name + ".json");
      const body = JSON.stringify({ schemaVersion: 2, [key]: 888 });
      writeFileSync(file, body);
      const expected = new RegExp("Unsupported " + name + " " + key);
      assert.throws(() => createProposal(f.root, { mode: "upgrade" }), expected);
      assert.throws(() => applyProposal(original), expected);
      assert.equal(readFileSync(file, "utf8"), body);
      rmSync(file);
      const overrides = { [".lumine/" + name + ".json"]: Buffer.from(body).toString("base64") };
      assert.throws(() => createProposal(f.root, { mode: "upgrade", overrides }), /Unsupported .*Version/);
    }
    writeFileSync(path.join(f.root, ".lumine/project.json"), '{"schemaVersion":2,"workflowVersion":3}');
    for (const patch of [{ workflowVersion: 888 }, { workflowVersion: 2 }, { schemaVersion: 888 }]) {
      const overrides = { ".lumine/project.json": Buffer.from(JSON.stringify(patch)).toString("base64") };
      assert.throws(() => createProposal(f.root, { mode: "upgrade", overrides }), /version/i);
    }
    assert.equal(existsSync(path.join(f.root, ".lumine-migrations")), false);
  } finally { f.clean(); }
});

test("partial config overrides preserve nested choices, replace lists and reject stale scope references", () => {
  const f = fixture();
  try {
    const config = path.join(f.root, ".lumine/project.json");
    mkdirSync(path.dirname(config));
    const old = {
      schemaVersion: 2, workflowVersion: 2, locale: "en", repositories: [{ id: "project", path: "." }],
      wiki: { root: "docs/old", maxCards: 2, watchScopes: [{ repoId: "project", path: "src" }], custom: true },
      verify: { commands: ["old", "other"], custom: 1 }, extensions: { team: { color: "red", size: 1 } },
    };
    writeFileSync(config, JSON.stringify(old));
    const plan = (patch: object) => createProposal(f.root, { mode: "upgrade", overrides: {
      ".lumine/project.json": Buffer.from(JSON.stringify(patch)).toString("base64"),
    } });
    assert.throws(() => plan({ repositories: [{ id: "lib", path: "." }] }), /registered repoId/);
    assert.throws(() => plan({ wiki: { watchScopes: [{ repoId: "project", path: "../outside" }] } }), /escapes/);
    assert.equal(existsSync(path.join(f.root, ".lumine-migrations")), false);
    const file = f.save(plan({
      wiki: { root: "docs/knowledge" }, verify: { commands: ["new"] }, extensions: { team: { size: 2 } },
    }));
    applyProposal(file);
    assert.equal(finalizeProposal(file).status, "complete");
    const actual = JSON.parse(readFileSync(config, "utf8"));
    assert.deepEqual(actual.wiki, { ...old.wiki, root: "docs/knowledge" });
    assert.deepEqual(actual.verify, { commands: ["new"], custom: 1 });
    assert.deepEqual(actual.extensions.team, { color: "red", size: 2 });
    assert.deepEqual(loadProjectConfig(f.root).wiki.watchScopes, old.wiki.watchScopes);
    assert.deepEqual(rollbackProposal(file).conflicts, []);
    assert.equal(readFileSync(config, "utf8"), JSON.stringify(old));
  } finally { f.clean(); }
});

test("finalization requires both ignore protections while allowing unrelated edits", () => {
  const f = fixture();
  try {
    const ignore = path.join(f.root, ".gitignore");
    const proposal = f.save(createProposal(f.root));
    applyProposal(proposal);
    const rules = readFileSync(ignore, "utf8");
    for (const line of [".lumine/local/", ".lumine-migrations/"]) {
      writeFileSync(ignore, rules + "!" + line + "\n");
      assert.throws(() => finalizeProposal(proposal), /Restore \.gitignore protection/);
      assert.equal(JSON.parse(readFileSync(path.join(f.root, ".lumine/root.json"), "utf8")).migrationStatus, "applied");
    }
    writeFileSync(ignore, "other/\n/.lumine/local/\n/.lumine-migrations/\n");
    assert.equal(finalizeProposal(proposal).status, "complete");
  } finally { f.clean(); }
});

test("one reviewed ignore operation and explicit project choices survive interruption, resume and rollback", () => {
  for (const resume of [true, false]) {
    const f = fixture();
    try {
      const config = path.join(f.root, ".lumine/project.json");
      const ignore = path.join(f.root, ".gitignore");
      const original = {
        schemaVersion: 3, topology: "library-or-cli", locale: "zh-CN", modules: ["cli"],
        verify: { commands: ["make ci"] }, extensions: { team: true }, repositories: [{ id: "lib", path: "." }],
      };
      mkdirSync(path.dirname(config));
      writeFileSync(config, JSON.stringify(original));
      writeFileSync(path.join(f.root, "go.mod"), "module example.org/lib\n");
      writeFileSync(ignore, "previous/\r\n.lumine-migrations/\r\n");
      const p = createProposal(f.root, { mode: "upgrade", overrides: {
        ".gitignore": Buffer.from("custom-docs/\r\n.lumine/local/\r\n").toString("base64"),
      } });
      assert.equal(p.operations.filter((op) => op.path === ".gitignore").length, 1);
      assert.ok(p.warnings.some((msg) => msg.includes(original.topology) && msg.includes(p.inspect.topology)));
      const file = f.save(p);
      assert.throws(() => applyProposal(file, { failAfterIgnore: true }), /ignore write/);
      const expected = "custom-docs/\r\n.lumine/local/\r\n.lumine-migrations/\r\n";
      assert.equal(readFileSync(ignore, "utf8"), expected);
      if (resume) {
        assert.equal(applyProposal(file).status, "applied");
        assert.equal(readFileSync(ignore, "utf8"), expected);
        const actual = JSON.parse(readFileSync(config, "utf8"));
        for (const [key, value] of Object.entries(original)) assert.deepEqual(actual[key], value);
        assert.equal(finalizeProposal(file).status, "complete");
      }
      assert.deepEqual(rollbackProposal(file).conflicts, []);
      assert.equal(readFileSync(ignore, "utf8"), "previous/\r\n.lumine-migrations/\r\n");
      assert.equal(readFileSync(config, "utf8"), JSON.stringify(original));
    } finally { f.clean(); }
  }
});

test("runtime-only previews and application both reject retiring files under a custom Wiki root", () => {
  const f = fixture();
  try {
    const config = { schemaVersion: 2, locale: "en", wiki: { root: "./docs/" } };
    applyProposal(f.save(createProposal(f.root, { overrides: { ".lumine/project.json": Buffer.from(JSON.stringify(config)).toString("base64") } })));
    const rel = "docs/index.md";
    mkdirSync(path.join(f.root, "docs"), { recursive: true });
    writeFileSync(path.join(f.root, rel), "# Project content\n");
    const p = createProposal(f.root, { mode: "upgrade", reviewedRetirements: [rel] });
    assert.equal(p.knowledgeMode, "preserve");
    assert.equal(p.operations.find((op) => op.path === rel)?.action, "conflict");
    assert.ok(p.warnings.some((msg) => msg.includes("KNOWLEDGE_PRESERVE_CONFLICT") && msg.includes(rel)));
    assert.throws(() => applyProposal(f.save(p)), /conflicts/);
    assert.equal(readFileSync(path.join(f.root, rel), "utf8"), "# Project content\n");
    const safe = createProposal(f.root, { mode: "upgrade" });
    assert.equal(safe.operations.find((op) => op.path === rel)?.action, "preserve");
    assert.equal(applyProposal(f.save(safe)).status, "applied");
  } finally { f.clean(); }
});

test("interrupted delivery resumes, keeps old hints private and rolls back without losing subsequent edits", () => {
  const f = fixture();
  try {
    const pointer = path.join(f.root, ".lumine/local/reader-source.json");
    mkdirSync(path.dirname(pointer), { recursive: true });
    writeFileSync(pointer, "local pointer");
    const proposal = createProposal(f.root);
    const file = f.save(proposal);
    const manifest = ".lumine/wiki-reader/manifest.json";
    const n = proposal.operations.findIndex(op => op.path === manifest);
    assert.ok(n > proposal.operations.findIndex(op => op.path === ".lumine/wiki-reader/index.html"));
    assert.throws(() => applyProposal(file, { failAfterWrite: n }), /Injected/);
    assert.equal(existsSync(path.join(f.root, manifest)), false);
    assert.throws(() => finalizeProposal(file), /incomplete/);
    assert.equal(applyProposal(file).status, "applied");
    assert.equal(resolveWikiReaderDir(f.root), path.join(f.root, ".lumine/wiki-reader"));
    assert.equal(finalizeProposal(file).status, "complete");
    const edited = ".lumine/wiki-reader/styles.css";
    writeFileSync(path.join(f.root, edited), "user edit");
    assert.ok(rollbackProposal(file).conflicts.includes(edited));
    assert.equal(readFileSync(path.join(f.root, edited), "utf8"), "user edit");
    assert.equal(readFileSync(pointer, "utf8"), "local pointer");
  } finally { f.clean(); }
});

test("a reviewed first-adoption config supplies explicit scope and commands without promoting sibling repositories", () => {
  const f = fixture();
  try {
    for (const dir of ["core/.git", "other/.git"]) mkdirSync(path.join(f.root, dir), { recursive: true });
    const selected = {
      schemaVersion: 2, locale: "zh-CN", topology: "library-or-cli", selectedAdapters: ["codex"],
      repositories: [{ id: "library", path: "core" }], verify: { commands: ["make check"] },
    };
    const p = createProposal(f.root, { overrides: { ".lumine/project.json": Buffer.from(JSON.stringify(selected)).toString("base64") } });
    const file = f.save(p);
    assert.equal(applyProposal(file).status, "awaiting_host_verification");
    const config = JSON.parse(readFileSync(path.join(f.root, ".lumine/project.json"), "utf8"));
    for (const [key, value] of Object.entries(selected)) assert.deepEqual(config[key], value);
    assert.deepEqual(config.wiki.watchScopes, [{ repoId: "library", path: "." }]);
    assert.ok(existsSync(path.join(f.root, ".codex/hooks.json")));
    assert.deepEqual(rollbackProposal(file).conflicts, []);
  } finally { f.clean(); }
});

test("a later negation cannot expose the migration journal after a reviewed ignore override", () => {
  const f = fixture();
  try {
    const body = ".lumine/local/\n.lumine-migrations/\n!.lumine-migrations/\n";
    const p = createProposal(f.root, { overrides: { ".gitignore": Buffer.from(body).toString("base64") } });
    const action = p.operations.find((op) => op.path === ".gitignore")!;
    assert.equal(Buffer.from(action.content!, "base64").toString(), body + ".lumine-migrations/\n");
    applyProposal(f.save(p));
    assert.ok(!inspectTarget(f.root).missingGitignorePatterns.includes(".lumine-migrations/"));
  } finally { f.clean(); }
});

test("upgrade checks project entries and accepts only matching observations for a subset of hosts", () => {
  const f = fixture();
  try {
    const base = f.save(createProposal(f.root, { adapters: "none" }));
    applyProposal(base);
    finalizeProposal(base);
    const p = createProposal(f.root, { mode: "upgrade", adapters: "qoder,opencode" });
    assert.equal(p.requiresHostVerification, false);
    const file = f.save(p);
    assert.equal(applyProposal(file).status, "applied");
    const root = p.targetRoot;
    const entry = path.join(root, ".qoder/settings.json");
    const actual = readFileSync(entry);
    writeFileSync(entry, "{}");
    assert.throws(() => finalizeProposal(file), /Incomplete selected adapter entry: qoder/);
    writeFileSync(entry, actual);
    const sessionId = "fixture-session";
    const event = appendVerificationEvent(root, { product: "qoder", sessionId, cwd: root, event: "session_start" });
    const e = { sessionId, observedAt: event.at, artifact: ".lumine/local/runtime/observations/qoder.json" };
    const receipt = path.join(root, "fixture-receipt.json");
    for (const bad of [{ codex: e }, { qoder: { ...e, sessionId: "other" } }, { opencode: e },
      { qoder: { ...e, observedAt: new Date(Date.parse(e.observedAt) + 1000).toISOString() } }]) {
      writeFileSync(receipt, JSON.stringify(bad));
      assert.throws(() => finalizeProposal(file, receipt), /selected adapter|observation/);
    }
    writeFileSync(receipt, JSON.stringify({ qoder: e }));
    assert.equal(finalizeProposal(file, receipt).status, "complete");
  } finally { f.clean(); }
});

test("merging settings preserves command arguments in order and cannot replace an adapter implementation", () => {
  const f = fixture();
  try {
    const base = f.save(createProposal(f.root, { adapters: "none" }));
    applyProposal(base);
    finalizeProposal(base);
    const plan = (rel: string, body: string) => createProposal(f.root, { mode: "upgrade", adapters: "qoder",
      overrides: { [rel]: Buffer.from(body).toString("base64") } });
    assert.throws(() => plan(".lumine/adapters/qoder/hooks/stop.mjs", ""), /runtime intact/);
    const rel = ".qoder/settings.json";
    const config = JSON.parse(readFileSync(path.join(resolveSkillPackageRoot(import.meta.url)!, "assets/qoder/settings.json"), "utf8"));
    const merged = JSON.stringify({ ...config, projectPreference: "keep" });
    config.hooks.Stop[0].hooks[0].args.reverse();
    const broken = f.save(plan(rel, JSON.stringify(config)));
    applyProposal(broken);
    assert.throws(() => finalizeProposal(broken), /Incomplete selected adapter/);
    rollbackProposal(broken);
    const ok = f.save(plan(rel, merged));
    applyProposal(ok);
    assert.equal(finalizeProposal(ok).status, "complete");
    assert.equal(readFileSync(path.join(f.root, rel), "utf8"), merged);
  } finally { f.clean(); }
});

test("OpenCode migration only retires an unchanged owned plugin and rollback restores it", () => {
  const f = fixture();
  try {
    const initial = f.save(createProposal(f.root, { adapters: "none" }));
    applyProposal(initial);
    finalizeProposal(initial);
    const rel = ".opencode/plugins/harness.mjs";
    const old = path.join(f.root, rel);
    mkdirSync(path.dirname(old), { recursive: true });
    const managedPath = path.join(f.root, ".lumine/managed.json");
    const managed = JSON.parse(readFileSync(managedPath, "utf8"));
    managed.files[rel] = { hash: createHash("sha256").update("original").digest("hex"), source: "lumine-harness" };
    writeFileSync(managedPath, JSON.stringify(managed));
    const plan = () => createProposal(f.root, { mode: "upgrade", adapters: "opencode" });
    writeFileSync(old, "custom");
    assert.equal(plan().operations.find(o => o.path === rel)?.action, "conflict");
    writeFileSync(old, "original");
    const file = f.save(plan());
    applyProposal(file);
    assert.equal(existsSync(old), false);
    assert.equal(existsSync(old.replace(/\.mjs$/, ".js")), true);
    assert.equal(rollbackProposal(file).status, "rolled_back");
    assert.equal(readFileSync(old, "utf8"), "original");
    assert.equal(existsSync(old.replace(/\.mjs$/, ".js")), false);
  } finally { f.clean(); }
});

test("only installer-owned text can match across checkouts; unrelated user files survive", t => {
  const f = fixture();
  t.after(f.clean);
  const base = f.save(createProposal(f.root, { adapters: "none" }));
  applyProposal(base);
  finalizeProposal(base);
  const metaFile = path.join(f.root, ".lumine/managed.json");
  const meta = JSON.parse(readFileSync(metaFile, "utf8"));
  const text = ".agents/skills/lumine-plan/SKILL.md";
  const file = path.join(f.root, text);
  writeFileSync(file, readFileSync(file, "utf8").replace(/\r?\n/g, "\r\n"));
  const custom = [".lumine/wiki-reader/styles.css", ".qoder/settings.json", ".lumine/adapters/trae/hooks/stop.main.mjs"];
  for (const rel of custom) {
    mkdirSync(path.dirname(path.join(f.root, rel)), {recursive:true});
    writeFileSync(path.join(f.root, rel), "custom");
    meta.files[rel] = {source:"user",hash:createHash("sha256").update("custom").digest("hex")};
  }
  writeFileSync(metaFile,JSON.stringify(meta));
  const p = createProposal(f.root,{mode:"upgrade",adapters:"qoder"});
  const action = (rel: string) => p.operations.find(op => op.path === rel)?.action;
  assert.equal(action(text),"write");
  assert.deepEqual(custom.map(action),["conflict","conflict",undefined]);
});

test("Qoder local settings stay protected if a broad project ignore is removed", t => {
  const f = fixture();
  t.after(f.clean);
  const base = f.save(createProposal(f.root,{adapters:"none"}));
  applyProposal(base);
  finalizeProposal(base);
  const ignore = path.join(f.root,".gitignore");
  fs.appendFileSync(ignore,"/.qoder/\n");
  const file = f.save(createProposal(f.root,{mode:"upgrade",adapters:"qoder"}));
  applyProposal(file);
  const body = readFileSync(ignore,"utf8").replace("/.qoder/\n","");
  assert.ok(body.includes("/.qoder/settings.local.json"));
  writeFileSync(ignore,body.replace("/.qoder/settings.local.json",""));
  assert.throws(() => finalizeProposal(file), /settings.local.json/);
  writeFileSync(ignore,body);
  assert.equal(finalizeProposal(file).status,"complete");
});
