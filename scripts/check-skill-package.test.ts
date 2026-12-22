import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

test("package checks reject nested Skill entries, missing writing guides and mixed-language adoption links", () => {
  const temp = mkdtempSync(path.join(os.tmpdir(), "lumine-package-check-"));
  const root = path.join(temp, "skills/lumine-harness");
  const check = () => spawnSync("bash", [path.join(root, "scripts/check-skill-package.sh")], { encoding: "utf8" });
  function rejects(file: string, before: string, after: string, message: string) {
    const target = path.join(root, file);
    const original = readFileSync(target, "utf8");
    assert.ok(original.includes(before), `Missing fixture link ${before} in ${file}`);
    try {
      writeFileSync(target, original.replace(before, after));
      const result = check();
      assert.equal(result.status, 1, result.stdout);
      assert.ok(result.stderr.includes(message), result.stderr);
    } finally {
      writeFileSync(target, original);
    }
  }

  try {
    cpSync(path.resolve(import.meta.dirname, "../skills/lumine-harness"), root, { recursive: true });
    const baseline = check();
    assert.equal(baseline.status, 0, baseline.stderr);
    for (const file of ["assets/skills/lumine-design/SKILL.md", "references/en/Skill.MD"]) {
      const nested = path.join(root, file);
      writeFileSync(nested, readFileSync(path.join(root, "SKILL.md")), { flag: "wx" });
      try {
        const result = check();
        assert.equal(result.status, 1, result.stdout);
        assert.match(result.stderr, /Only the package root may expose SKILL\.md/);
      } finally {
        rmSync(nested);
      }
    }
    for (const locale of ["zh-CN", "en"]) {
      const en = locale === "en";
      const entry = path.join(en ? "assets/locales/en" : "assets", "skills/lumine-design/SKILL.md.template");
      for (const guide of ["ui-copy.md", "writing.md"]) {
        rejects(entry, "writing-guides/" + guide, "removed", `${locale} lumine-design: missing link to ${guide}`);
      }
      const adoption = en ? "references/en/adoption.md" : "references/adoption.md";
      const base = en ? "../../assets/locales/en/" : "../assets/";
      rejects(adoption, base + "skills/lumine-knowledge/references/delivery.md", "removed",
        `${locale} adoption.md LH-ADOPT-01: missing or wrong-language link to delivery.md`);
    }
    rejects("references/en/adoption.md", "../../assets/locales/en/skills/lumine-knowledge/references/delivery.md",
      "../../assets/skills/lumine-knowledge/references/delivery.md",
      "en adoption.md LH-ADOPT-01: missing or wrong-language link to delivery.md");
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
});
