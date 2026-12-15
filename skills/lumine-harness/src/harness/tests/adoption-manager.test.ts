import test from "node:test";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync } from "node:fs";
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
    // Default adopt omits .lumine/wiki-reader and records shared reader source in .lumine/local/reader-source.json
    const defaultProposal = createProposal(f.root, { locale: "en" });
    assert.equal(defaultProposal.operations.some((op) => op.path.startsWith(".lumine/wiki-reader/")), false);
    assert.equal(defaultProposal.operations.some((op) => op.path.startsWith("docs/templates/")), false);
    applyProposal(f.save(defaultProposal));
    assert.equal(existsSync(path.join(f.root, ".lumine/local/reader-source.json")), true);

    // Explicit --bundle-reader installs .lumine/wiki-reader assets in safe order and supports rollback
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

    const proposal = createProposal(f.root, { locale: "en", mode: "upgrade", bundleReader: true });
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

test('source self-use points to canonical built Runtime and Skills without another implementation copy',()=>{const f=fixture();try{const pkg=resolveSkillPackageRoot(import.meta.url)!;for(const folder of ['harness','skills'])cpSync(path.join(pkg,'assets',folder),path.join(f.root,'skills/lumine-harness/assets',folder),{recursive:true});const p=createProposal(f.root,{locale:'zh-CN',sourceSelfUse:true});applyProposal(f.save(p));const marker=JSON.parse(readFileSync(path.join(f.root,'.lumine/root.json'),'utf8'));assert.equal(marker.runtime,'skills/lumine-harness/assets/harness');assert.equal(marker.skills,'skills/lumine-harness/assets/skills');assert.equal(existsSync(path.join(f.root,'.lumine/core')),false);const result=spawnSync(path.join(f.root,'.lumine/cli'),['check','health'],{cwd:f.root,encoding:'utf8'});assert.equal(result.status,0,result.stdout+result.stderr);}finally{f.clean();}});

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
  opencode: ".opencode/plugins/harness.mjs",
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

test("inspectTarget detects monorepo-fullstack workspace, verify commands, dev services, missing gitignore, and upgrades preserve .lumine/wiki-navigation.json", () => {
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
    assert.equal(inspected.topology, "monorepo-fullstack");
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
