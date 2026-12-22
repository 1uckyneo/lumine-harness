#!/usr/bin/env bash
set -euo pipefail

repo_root="$(cd "$(dirname "$0")/.." && pwd)"
canonical="$repo_root/skills/lumine-harness"

if [ ! -f "$canonical/SKILL.md" ]; then
  echo "Canonical Skill entry is missing at $canonical/SKILL.md." >&2
  exit 1
fi

if grep -n -E "卢米安的[^[:space:]]*[[:space:]]*Harness|Lumine(['’]s).*Harness" \
  "$repo_root/README.md" \
  "$repo_root/README.zh-CN.md" \
  "$canonical/SKILL.md"; then
  echo "Lumine Harness must not be described as personal ownership." >&2
  exit 1
fi

lumine_chinese_link='Lumine 中文写作“[卢米安](https://www.zhihu.com/people/thrulife2gether)”'
if ! grep -Fq "$lumine_chinese_link" "$repo_root/README.zh-CN.md" || ! grep -Fq "$lumine_chinese_link" "$canonical/SKILL.md"; then
  echo "Chinese public materials must link 卢米安 to the configured Zhihu profile." >&2
  exit 1
fi

if grep -n 'Lumine Harness（卢米安）' "$repo_root/README.zh-CN.md" "$canonical/SKILL.md"; then
  echo "卢米安 corresponds to Lumine, not the complete Lumine Harness name." >&2
  exit 1
fi

node --input-type=module - "$repo_root" <<'JS'
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

const root = fs.realpathSync(process.argv[2]);
const managerSrc = fs.readFileSync(path.join(root, 'skills/lumine-harness/src/scripts/harness-manager-main.ts'), 'utf8');
const match = /distributionVersion:\s*"([0-9]+\.[0-9]+\.[0-9]+)"/.exec(managerSrc);
assert.ok(match, 'Could not find distributionVersion in harness-manager-main.ts');
const ver = match[1];

const assetRoot = JSON.parse(fs.readFileSync(path.join(root, 'skills/lumine-harness/assets/harness/root.json'), 'utf8'));
assert.equal(assetRoot.distributionVersion, ver, `assets/harness/root.json version (${assetRoot.distributionVersion}) != ${ver}`);

const marker = '.lumine/root.json';
const markerBytes = fs.readFileSync(path.join(root, marker));
const ownRoot = JSON.parse(markerBytes.toString('utf8'));
assert.equal(ownRoot.distributionVersion, ver, `.lumine/root.json version (${ownRoot.distributionVersion}) != ${ver}`);

const managed = JSON.parse(fs.readFileSync(path.join(root, '.lumine/managed.json'), 'utf8'));
const expectedHash = createHash('sha256').update(markerBytes).digest('hex');
if (managed.files?.[marker]?.hash !== expectedHash) {
  console.error(`Missing or stale SHA-256 for ${marker}. Review the changes, then set .lumine/managed.json files["${marker}"].hash to ${expectedHash}.`);
  process.exit(1);
}

assert.equal(ownRoot.skills, '.agents/skills');
for (const name of ['lumine-plan', 'lumine-design', 'lumine-run', 'lumine-knowledge']) {
  const source = path.join(root, 'skills/lumine-harness/assets/skills', name);
  const project = path.join(root, ownRoot.skills, name);
  const entry = path.join(project, 'SKILL.md');
  const stat = fs.lstatSync(entry);
  assert.ok(stat.isFile() && stat.nlink === 1 && fs.realpathSync(entry) === entry, name + ' needs a regular project entry');
  assert.ok(fs.readFileSync(entry).equals(fs.readFileSync(path.join(source, 'SKILL.md.template'))), name + ' drifted. Run pnpm runtime:build.');
  for (const dir of ['references', 'vendor']) {
    const target = path.join(source, dir);
    if (fs.existsSync(target) && fs.readdirSync(target).some(file => !file.startsWith('.'))) {
      const link = path.join(project, dir);
      assert.ok(!path.isAbsolute(fs.readlinkSync(link)), name + '/' + dir + ' must be a relative link');
      assert.equal(fs.realpathSync(link), target, name + '/' + dir + ' must point to the canonical directory');
    }
  }
}

const canonical = fs.readFileSync(path.join(root, 'skills/lumine-harness/references/collaboration-guide.md'), 'utf8');
const wikiGuide = fs.readFileSync(path.join(root, 'docs/repowiki/guides/Lumine协作开发指南.md'), 'utf8');
assert.ok(wikiGuide.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n+/, '').trim() === canonical.trim(),
  'Update the source Wiki collaboration guide from references/collaboration-guide.md, keeping its frontmatter.');
for (const file of ['writing.md', 'ui-copy.md']) {
  assert.ok(fs.existsSync(path.join(root, ownRoot.runtime, 'writing-guides', file)), 'Missing source guide: ' + file);
}

for (const readme of ['README.md', 'README.zh-CN.md']) {
  const head = fs.readFileSync(path.join(root, readme), 'utf8').split(/\r?\n/).slice(0, 12).join('\n');
  assert.ok(head.includes(`v${ver}`), `${readme} top header must display current version v${ver}`);
}
console.log(`Version parity verified across source, assets, .lumine/root.json and READMEs: v${ver}`);
JS

echo "Canonical Skill, naming conventions, version metadata and .lumine/root.json SHA-256 are in sync."
