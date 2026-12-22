import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import test from "node:test";

const repo = resolve(import.meta.dirname, "..");
const daily = ["lumine-design", "lumine-knowledge", "lumine-plan", "lumine-run"];
const github = "1uckyneo/lumine-harness";
const gitee = "https://gitee.com/thrulife2gether/lumine-harness.git";

for (const [locale, source] of [
  ["zh-CN", github], ["zh-CN", gitee], ["en", github], ["en", gitee],
]) {
  const readme = locale === "en" ? "README.md" : "README.zh-CN.md";
  test(`${locale} ${source}: one global entry and four project Skills`, (t) => {
    const root = mkdtempSync(join(tmpdir(), "lumine-install-"));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    const home = join(root, "home");
    const project = join(root, "project");
    mkdirSync(home);
    mkdirSync(project);
    const env = {
      PATH: process.env.PATH, HOME: home, CODEX_HOME: join(home, ".codex"),
      XDG_CONFIG_HOME: join(home, ".config"), TMPDIR: root,
      DO_NOT_TRACK: "1", DISABLE_TELEMETRY: "1",
    };
    const run = (program: string, args: string[]) =>
      execFileSync(program, args, { cwd: project, env, encoding: "utf8" });

    // Keep the documented selector. Use the local checkout instead of either remote.
    const commands = readFileSync(join(repo, readme), "utf8").split(/\r?\n/)
      .filter(line => line.startsWith(`npx skills add ${source} `));
    assert.equal(commands.length, source === gitee ? 2 : 1);
    const globalDir = join(home, ".agents/skills");
    const installed = join(globalDir, "lumine-harness");
    const checkGlobal = (step: string) => {
      assert.deepEqual(readdirSync(globalDir), ["lumine-harness"], step);
      const entries = readdirSync(installed, { recursive: true, encoding: "utf8" })
        .filter(file => basename(file).toLowerCase() === "skill.md");
      assert.deepEqual(entries, ["SKILL.md"], step);
    };
    for (const command of commands) {
      const flags = command.split(/\s+/).slice(4);
      if (!flags.includes("-y")) flags.push("-y");
      run("skills", ["add", repo, ...flags, "--agent", "codex"]);
      assert.deepEqual(readdirSync(project), [], command);
      checkGlobal(command);
    }

    const guide = locale === "en" ? "references/en/collaboration-guide.md" : "references/collaboration-guide.md";
    assert.deepEqual(readFileSync(join(installed, guide)), readFileSync(join(repo, "skills/lumine-harness", guide)));
    const manager = join(installed, "scripts/harness-manager.mjs");
    const proposal = join(root, "proposal.json");
    run(process.execPath, [manager, "inspect", project]);
    run(process.execPath, [manager, "proposal", project, "--locale", locale, "--adapters", "none", "--output", proposal]);
    assert.deepEqual(readdirSync(project), []);
    run(process.execPath, [manager, "adopt", "--proposal", proposal]);
    const localDir = join(project, ".agents/skills");
    assert.ok(lstatSync(join(project, ".agents")).isDirectory());
    assert.ok(lstatSync(localDir).isDirectory());
    assert.deepEqual(readdirSync(localDir).sort(), daily);
    const assets = join(repo, "skills/lumine-harness/assets");
    const localized = locale === "en" ? join(assets, "locales/en") : assets;
    for (const name of daily) {
      assert.ok(lstatSync(join(localDir, name)).isDirectory());
      const entry = join(localDir, name, "SKILL.md");
      assert.ok(lstatSync(entry).isFile());
      assert.deepEqual(readFileSync(entry), readFileSync(join(localized, "skills", name, "SKILL.md.template")));
    }
    // Both locales use the same method module. The surrounding instructions are localized.
    for (const ref of ["lumine-plan/references/grill.md", "lumine-plan/references/spec-and-tasks.md",
      "lumine-plan/references/stage-handoff.md", "lumine-design/references/open-artifact.md",
      "lumine-knowledge/references/delivery.md", "lumine-plan/vendor/grilling/INSTRUCTIONS.md"]) {
      const base = ref.includes("/vendor/") ? assets : localized;
      assert.deepEqual(readFileSync(join(localDir, ref)), readFileSync(join(base, "skills", ref)), ref);
    }
    for (const file of ["writing.md", "ui-copy.md"]) {
      const ref = join("writing-guides", file);
      assert.deepEqual(readFileSync(join(project, ".lumine", ref)), readFileSync(join(localized, "harness", ref)), ref);
    }
    checkGlobal("after adoption");
  });
}
