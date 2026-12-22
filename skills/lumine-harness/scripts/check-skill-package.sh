#!/usr/bin/env bash
set -euo pipefail
skill_root="$(cd "$(dirname "$0")/.." && pwd)"
node --input-type=module - "$skill_root" <<'JS'
import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';
const root=process.argv[2];
const repoRoot=path.resolve(root,'../..');
const required=['SKILL.md','assets/root/AGENTS.md','assets/harness/cli','assets/harness/root.json','assets/harness/project.json','assets/harness/check.mjs','assets/harness/wiki.mjs','assets/harness/core/workflow-cli.mjs','assets/harness/core/plans-manager.mjs','assets/harness/wiki/reader-daemon.mjs','assets/harness/adapter-capabilities.json','assets/wiki-reader/index.html','assets/wiki-reader/reader.js','assets/wiki-reader/reader-offline.js','assets/wiki-reader/manifest.json','scripts/harness-manager.mjs','migration/legacy.mjs','references/dev-servers-recipe.md','references/en/dev-servers-recipe.md'];
for(const f of required)assert.ok(fs.existsSync(path.join(root,f)),'Missing '+f);
const names=['lumine-design','lumine-knowledge','lumine-plan','lumine-run'];
assert.deepEqual(fs.readdirSync(path.join(root,'assets/skills')).filter(n=>!n.startsWith('.')).sort(),names);
function files(dir){return fs.existsSync(dir)?fs.readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?files(path.join(dir,e.name)):e.isFile()?[path.join(dir,e.name)]:[]):[];}
const shared=path.join(root,'assets/skills');
// Hosts may recursively discover entries inside an installed Skill.
const entries = fs.readdirSync(root, { recursive: true, withFileTypes: true })
  .filter(entry => entry.name.toLowerCase() === 'skill.md')
  .map(entry => path.relative(root, path.join(entry.parentPath, entry.name)));
assert.deepEqual(entries, ['SKILL.md'], 'Only the package root may expose SKILL.md');
assert.ok(!fs.existsSync(path.join(root,'assets/locales/en/skills/lumine-plan/vendor')),'English assets must reuse the single common method bundle');
assert.ok(fs.existsSync(path.join(shared,'lumine-plan/vendor/LICENSE')),'MIT license must remain in vendor directory');
const knowledgeRefs=fs.readdirSync(path.join(shared,'lumine-knowledge/references')).filter(n=>!n.startsWith('.')).sort();
assert.deepEqual(knowledgeRefs,['delivery.md','maintenance.md','建库与构图规范.md','阅读表达.md'],'lumine-knowledge references must stay consolidated to 4 orthogonal files');
const enKnowledgeRefs=fs.readdirSync(path.join(root,'assets/locales/en/skills/lumine-knowledge/references')).filter(n=>!n.startsWith('.')).sort();
assert.deepEqual(enKnowledgeRefs,['authoring-and-diagrams.md','delivery.md','maintenance.md','presentation.md'],'English lumine-knowledge references must stay consolidated to 4 orthogonal files');
const retiredTerms=/\.harness[\/`]|lumine-harness-(?:draft|plan|run|generated|navigate|design|check)|docs\/drafts|docs\/generated|docs\/repo-wiki|docs\/specs|docs\/design-docs|wiki-state|coverage\.json|assets\/registry\.json|\.lumine\/tasks|cli spec|\bplan\.md\b|\btask\.md\b|四维|\b4D\b|lumine-wiki-metadata|wiki classify|wiki update|wiki storage|task doc-archive|WORK_STATUS:|三核工作台|三核可视化工作台|三核 HTML|3-core visual workbench|3-Core Visual Workbench|open-artifacts?:\/\/|Product Spec|Exec Plan|Open Artifact 画布|project\/canvas\.json|--single\b|轻量单文件方案|single-file plan/i;
for (const en of [false, true]) {
  const assets = path.join(root, en ? 'assets/locales/en' : 'assets');
  const skills = path.join(assets, 'skills');
  const templates = files(skills).filter(f => path.basename(f).toLowerCase() === 'skill.md.template');
  assert.deepEqual(templates.sort(), names.map(name => path.join(skills, name, 'SKILL.md.template')));
  const refs = path.join(root, en ? 'references/en' : 'references');
  const dir = path.join(assets, 'harness/writing-guides');
  const guides = ['ui-copy.md', 'writing.md'];
  assert.deepEqual(files(dir).map(f => path.relative(dir, f)).sort(), guides);
  for (const guide of [...guides.map(f => path.join(dir, f)), path.join(refs, 'collaboration-guide.md')]) {
    const body = fs.readFileSync(guide, 'utf8');
    assert.match(body, /^# .+/);
    assert.doesNotMatch(body, /\/(?:Users|home)\/[^/\s]+\//, 'Private path in ' + guide);
  }
  const locale = en ? 'en' : 'zh-CN';
  const adoption = fs.readFileSync(path.join(refs, 'adoption.md'), 'utf8');
  assert.ok(adoption.includes('](collaboration-guide.md)'));
  const delivery = path.join(assets, 'skills/lumine-knowledge/references/delivery.md');
  for (const section of ['LH-ADOPT-01', 'LH-ADOPT-04']) {
    const body = adoption.split(`<!-- ${section} -->`)[1]?.split('<!-- LH-ADOPT-')[0] ?? '';
    const links = [...body.matchAll(/\]\(([^)\n]*delivery\.md)\)/g)];
    assert.ok(links.length && links.every(([, href]) => path.resolve(refs, href) === delivery),
      `${locale} adoption.md ${section}: missing or wrong-language link to delivery.md`);
  }
  for (const skill of names) {
    const base = path.join(skills, skill);
    const text = fs.readFileSync(path.join(base, 'SKILL.md.template'), 'utf8');
    assert.ok(text.includes('name: ' + skill));
    assert.match(text, /description:/);
    for (const f of files(base)) {
      const body = fs.readFileSync(f, 'utf8');
      if (f.includes(path.sep + 'vendor' + path.sep)) {
        if (f.endsWith('.md')) assert.doesNotMatch(body, /Product Spec|Exec Plan/i, 'Retired terminology in ' + f);
        continue;
      }
      assert.doesNotMatch(body, retiredTerms, 'Retired terminology in ' + f);
      assert.doesNotMatch(body, /\/(?:Users|home)\/[^/\s]+\//, 'Private path in ' + f);
    }
    const expected = ['lumine-run', 'lumine-design'].includes(skill) ? guides : ['writing.md'];
    for (const file of expected) assert.ok(text.includes('`writing-guides/' + file + '`'), `${locale} ${skill}: missing link to ${file}`);
  }
}
const sessionCtx=fs.readFileSync(path.join(root,'src/harness/core/session-context.ts'),'utf8');
assert.doesNotMatch(sessionCtx,/三核|3-core/i,'Stale 3-core term in session-context.ts');
for(const f of files(path.join(root,'src/browser')).filter(f=>/\.(?:tsx?|html)$/.test(f))){const body=fs.readFileSync(f,'utf8');assert.doesNotMatch(body,/ · /,'Mechanical middle-dot separator in browser UI: '+path.relative(root,f));}
const seeds=[];
for(const [base, heading] of [['assets/docs-seed','方案目录'],['assets/locales/en/docs-seed','Plan Index']]){
  const dir=path.join(root,base);
  assert.deepEqual(files(dir).map(file=>path.relative(dir,file).split(path.sep).join('/')).sort(),['README.md','plans/README.md'],'Unexpected documentation templates in '+base);
  assert.ok(fs.readFileSync(path.join(dir,'plans/README.md'),'utf8').split(/\r?\n/).includes('## '+heading),'Missing plan index heading in '+base);
  seeds.push(base+'/README.md',base+'/plans/README.md');
}
for(const rel of ['SKILL.md','assets/root/AGENTS.md','assets/locales/en/root/AGENTS.md',...seeds,...files(path.join(root,'references')).map(f=>path.relative(root,f))]){const f=path.join(root,rel);const body=fs.readFileSync(f,'utf8');assert.doesNotMatch(body,retiredTerms,'Retired terminology in '+rel);assert.doesNotMatch(body,/\/(?:Users|home)\/[^/\s]+\//,'Private path in '+rel);}
for(const rel of ['README.md','README.zh-CN.md']){const f=path.join(repoRoot,rel);if(fs.existsSync(f)){const body=fs.readFileSync(f,'utf8');assert.doesNotMatch(body,retiredTerms,'Retired terminology in '+rel);}}
const repowikiDir=path.join(repoRoot,'docs/repowiki');
if(fs.existsSync(repowikiDir)){for(const f of files(repowikiDir)){assert.ok(f.endsWith('.md'),'docs/repowiki must stay 100% pure Markdown: '+path.relative(repoRoot,f));if(path.basename(f)==='架构演进与反膨胀宪章.md')continue;const body=fs.readFileSync(f,'utf8');assert.doesNotMatch(body,retiredTerms,'Retired terminology in '+path.relative(repoRoot,f));}}
for(const f of files(path.join(root,'assets/harness')).filter(f=>f.endsWith('.mjs'))){const text=fs.readFileSync(f,'utf8');assert.ok(text.includes('@generated by pnpm runtime:build'),'Non-generated runtime '+f);assert.doesNotMatch(text,/(?:from\s*|import\()["'][^"']+\.ts["']/,'TS import in distribution '+f);}
for(const relative of ['assets/codex/hooks.json','assets/antigravity/hooks.json','assets/trae/hooks.json','assets/qoder/settings.json','assets/harness/adapters/deepseek-harness/hooks.json']){const f=path.join(root,relative);assert.ok(fs.existsSync(f),'Missing '+relative);assert.doesNotMatch(fs.readFileSync(f,'utf8'),/\.harness\//);}
const manifest=JSON.parse(fs.readFileSync(path.join(root,'assets/harness/adapter-capabilities.json'),'utf8'));assert.equal(manifest.schemaVersion,4);assert.equal(manifest.skillSource,'.agents/skills');
assert.deepEqual(Object.keys(manifest.products).sort(),['antigravity','codex','deepseek-harness','opencode','qoder','trae']);
for(const dir of ['assets/qoder/skills','assets/trae/skills','assets/antigravity/skills','assets/cursor','assets/codebuddy'])assert.ok(!fs.existsSync(path.join(root,dir)),'Forbidden product directory exists: '+dir);
console.log('Four bilingual Skills, localized references, terminology guards, pure-Markdown repowiki, runtime, offline reader, migration boundary and adapters verified.');
JS
