import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { resolveHarnessRuntimeRoot } from "../core/runtime-layout.ts";

function fixture(locale: "zh-CN" | "en") {
  const dir = mkdtempSync(path.join(tmpdir(), "lumine-version-"));
  const root = path.join(dir, "project");
  const home = path.join(dir, "home");
  const put = (file: string, value: unknown) => {
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, typeof value === "string" ? value : JSON.stringify(value));
  };
  const manifest = (distributionVersion?: unknown) => ({ schemaVersion: 2, kind: "lumine-root", distributionVersion });
  put(path.join(root, ".lumine/root.json"), manifest("3.1.0"));
  put(path.join(root, ".lumine/project.json"), { locale });
  mkdirSync(path.join(home, ".agents/skills"), { recursive: true });
  const cli = import.meta.url.endsWith(".ts")
    ? [process.execPath, "--import", import.meta.resolve("tsx"), fileURLToPath(new URL("../core/workflow-cli.ts", import.meta.url))]
    : [path.join(resolveHarnessRuntimeRoot(import.meta.url), "cli")];
  const run = (...args: string[]) => execFileSync(cli[0], [...cli.slice(1), ...args], {
    cwd: root, env: { ...process.env, HOME: home, USERPROFILE: home }, encoding: "utf8"
  });
  return { root, home, put, manifest, run, clean: () => rmSync(dir, { recursive: true, force: true }) };
}

test("version distinguishes the project manifest from a symlinked global Skill and stays read-only", (t) => {
  const { root, home, put, manifest, run, clean } = fixture("zh-CN");
  t.after(clean);
  const skill = path.join(root, "skills/lumine-harness");
  put(path.join(skill, "assets/harness/root.json"), manifest("4.0.0"));
  assert.deepEqual(JSON.parse(run("version", "--json")), { projectVersion: "3.1.0", globalVersion: null });
  symlinkSync(skill, path.join(home, ".agents/skills/lumine-harness"), "dir");
  assert.deepEqual(JSON.parse(run("--version", "--json")), { projectVersion: "3.1.0", globalVersion: "4.0.0" });
  assert.match(run("version"), /项目版本\s+3\.1\.0\n全局 Skill 版本\s+4\.0\.0/);
  assert.deepEqual(readdirSync(path.join(root, ".lumine")).sort(), ["project.json", "root.json"]);
});

test("version uses the fallback global location and reports missing or invalid metadata as unknown", (t) => {
  const { root, home, put, manifest, run, clean } = fixture("en");
  t.after(clean);
  const file = path.join(home, ".codex/skills/lumine-harness/assets/harness/root.json");
  put(file, manifest("3.9.0"));
  assert.match(run("--version"), /Project version\s+3\.1\.0\nGlobal Skill version\s+3\.9\.0/);
  for (const broken of ["{", manifest("invalid"), {kind: "other", distributionVersion: "1.2.3"}]) {
    put(path.join(home, ".agents/skills/lumine-harness/assets/harness/root.json"), broken);
    assert.equal(JSON.parse(run("version", "--json")).globalVersion, "3.9.0");
  }
  put(file, "{");
  assert.match(run("version"), /Project version\s+3\.1\.0\nGlobal Skill version\s+unknown/);
  put(file, manifest("not-a-version"));
  put(path.join(root, ".lumine/root.json"), manifest());
  assert.deepEqual(JSON.parse(run("version", "--json")), { projectVersion: null, globalVersion: null });
});
