import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { computeWorkspaceState, hasValidVerifyReceipt, runVerify } from '../core/verify-runner.ts';
import { evaluateWorkspaceStopGate, recordSessionBaseline } from '../core/workspace-gate.ts';
import { contentHash } from '../core/documents.ts';
import { runChecks } from '../check-main.ts';
import { readLatestVerifySummary } from '../core/plans-manager.ts';
import { runWorkflowCommand } from '../core/workflow-cli-main.ts';
import { syncWiki } from '../wiki/engine.ts';

function createGitProject() {
  const root = mkdtempSync(path.join(os.tmpdir(), 'lumine-gate-verify-'));
  const put = (rel: string, content: string) => {
    const file = path.join(root, rel);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, content, 'utf8');
  };
  const git = (...args: string[]) => execFileSync('git', args, { cwd: root, stdio: 'pipe' });
  git('init');
  git('config', 'user.email', 'test@example.com');
  git('config', 'user.name', 'Test');

  put('.lumine/root.json', JSON.stringify({ schemaVersion: 2, kind: 'lumine-root', skills: '.agents/skills' }));
  put('.lumine/project.json', JSON.stringify({
    schemaVersion: 4, workflowVersion: 3, locale: 'en',
    repositories: [{ id: 'project', path: '.' }],
    wiki: { root: 'docs/repo-wiki', watchScopes: [{ repoId: 'project', path: 'src' }] },
    selectedAdapters: [],
  }));
  put('AGENTS.md', '# Project rules\n');
  for (const name of ['lumine-plan', 'lumine-run', 'lumine-knowledge', 'lumine-design']) {
    put(`.agents/skills/${name}/SKILL.md`, `---\nname: ${name}\ndescription: ${name}\n---\n`);
  }
  const modFiles = ['grilling/INSTRUCTIONS.md', 'domain-modeling/INSTRUCTIONS.md', 'domain-modeling/GLOSSARY-FORMAT.md', 'domain-modeling/ADR-FORMAT.md', 'LICENSE'];
  const entries = modFiles.map((file) => {
    const body = `module ${file}\n`;
    put(`.agents/skills/lumine-plan/vendor/${file}`, body);
    return { path: file, upstreamPath: file, sha256: contentHash(body), upstreamSha256: '1'.repeat(64) };
  });
  put('.agents/skills/lumine-plan/vendor/manifest.json', JSON.stringify({
    schemaVersion: 1, upstream: { repository: 'https://example.invalid', commit: 'a'.repeat(40) },
    entrypoints: modFiles.slice(0, 2), files: entries, adaptation: 'fixture',
  }));
  for (const f of ['cli', 'check.mjs', 'core/workflow-cli.mjs', 'core/session-context.mjs']) put(`.lumine/${f}`, 'ok\n');
  put('src/app.ts', 'export const version = 1;\n');
  put('docs/repo-wiki/README.md', '---\ntitle: Demo\nsummary: Demo\ntype: overview\n---\n# Demo\n\nSee [app](source://src/app.ts).\n');
  syncWiki(root, [], { all: true });
  git('add', '-A');
  git('commit', '-m', 'init');
  const configure = (values: Record<string, unknown>) => {
    const config = JSON.parse(readFileSync(path.join(root, '.lumine/project.json'), 'utf8'));
    put('.lumine/project.json', JSON.stringify({ ...config, ...values }));
  };
  return { root, put, git, configure, clean: () => rmSync(root, { recursive: true, force: true }) };
}

test('stateless stop gate allows clean/unchanged turns silently, reminds once on unverified code edits, and allows after runVerify', () => {
  const f = createGitProject();
  try {
    const input = { product: 'antigravity' as const, sessionId: 'sess-1', cwd: f.root };
    recordSessionBaseline(f.root, input.product, input.sessionId);

    // 1. Pure Q&A with zero edits -> silent allow without WORK_STATUS
    const qaDecision = evaluateWorkspaceStopGate(input, { root: f.root });
    assert.equal(qaDecision.action, 'allow');

    // 2. Modify code without running verify -> 1-shot reject_completion reminder
    f.put('src/app.ts', 'export const version = 2;\n');
    const firstBlock = evaluateWorkspaceStopGate(input, { root: f.root });
    assert.equal(firstBlock.disposition, 'reject_completion');
    assert.match(firstBlock.message ?? '', /cli verify/);

    // 3. Same unverified workspace fingerprint stops again -> 1-shot circuit breaker pauses cleanly
    const secondStop = evaluateWorkspaceStopGate(input, { root: f.root });
    assert.equal(secondStop.disposition, 'pause_for_human');
    assert.equal(secondStop.shouldDeliver, false);

    // 4. Run objective verification -> receipt matches current workspace fingerprint -> silent allow!
    const receipt = runVerify(f.root);
    assert.equal(receipt.ok, true, JSON.stringify(receipt.checks));
    assert.equal(existsSync(path.join(f.root, '.lumine/local/verify-receipt.json')), true);
    assert.equal(hasValidVerifyReceipt(f.root, computeWorkspaceState(f.root).fingerprint), true);

    const afterVerify = evaluateWorkspaceStopGate(input, { root: f.root });
    assert.equal(afterVerify.action, 'allow');
  } finally {
    f.clean();
  }
});

test('only code edits trigger the reminder over an already dirty baseline, while receipts cover the workspace', () => {
  const f = createGitProject();
  try {
    const input = { product: 'antigravity' as const, sessionId: 'dirty', cwd: f.root };
    const stop = () => evaluateWorkspaceStopGate(input, { root: f.root }).disposition;
    const file = 'src/原 路径 -> 字面值.ts';
    f.put(file, 'export const n = 1;');
    const baseline = recordSessionBaseline(f.root, input.product, input.sessionId);
    f.put('docs/references/check.md', 'review notes');
    const docs = computeWorkspaceState(f.root);
    assert.equal(docs.changedCodeFiles.length, 1);
    assert.equal(docs.changedCodeFiles[0].path, file);
    assert.equal(docs.codeFingerprint, baseline.baselineCodeFingerprint);
    assert.notEqual(docs.fingerprint, baseline.baselineFingerprint);
    assert.equal(stop(), 'finish');

    f.put(file, 'export const n = 2;');
    assert.notEqual(computeWorkspaceState(f.root).codeFingerprint, baseline.baselineCodeFingerprint);
    assert.equal(stop(), 'reject_completion');
    assert.equal(stop(), 'pause_for_human');
    const result = runVerify(f.root);
    assert.equal(result.commandStatus, 'not-configured');
    assert.equal(stop(), 'finish');
    f.put('docs/references/check.md', 'revised notes');
    assert.equal(hasValidVerifyReceipt(f.root, computeWorkspaceState(f.root).fingerprint), false);
    f.put(file, 'export const n = 3;');
    assert.equal(stop(), 'reject_completion');
  } finally { f.clean(); }
});

test('receipts distinguish executable modes, index contents and committed trees behind the same dirty file', () => {
  const f = createGitProject();
  try {
    const input = { product: 'antigravity' as const, sessionId: 'snapshot', cwd: f.root };
    const script = path.join(f.root, 'check.sh');
    f.configure({ verify: { commands: ['node -e "process.exit(0)"'] } });
    f.put('check.sh', '#!/bin/sh\nexit 0\n');
    chmodSync(script, 0o755);
    f.git('add', 'check.sh', '.lumine/project.json');
    f.git('commit', '-m', 'prepare');
    recordSessionBaseline(f.root, input.product, input.sessionId);
    const dirtyBody = '#!/bin/sh\n# work in progress\nexit 0\n';
    f.put('check.sh', dirtyBody);
    const verify = () => assert.equal(runVerify(f.root).commandStatus, 'passed');
    const assertStale = () => {
      const state = computeWorkspaceState(f.root);
      assert.deepEqual(state.changedCodeFiles.map((file) => file.path), ['check.sh']);
      assert.equal(hasValidVerifyReceipt(f.root, state.fingerprint), false);
      assert.equal(evaluateWorkspaceStopGate(input, { root: f.root }).disposition, 'reject_completion');
    };
    if (process.platform !== 'win32') {
      verify();
      chmodSync(script, 0o644);
      assertStale();
    }
    verify();
    f.put('check.sh', '#!/bin/sh\nexit 1\n');
    f.git('add', 'check.sh');
    f.put('check.sh', dirtyBody);
    assertStale();
    verify();
    f.put('src/added.ts', 'export const added = 1;');
    f.git('add', 'src/added.ts');
    f.git('commit', '-m', 'other change', '--', 'src/added.ts');
    assertStale();
    verify();
    recordSessionBaseline(f.root, input.product, input.sessionId);
    f.put('docs/notes.md', 'Notes only');
    f.git('add', 'docs/notes.md');
    f.git('commit', '-m', 'docs', '--', 'docs/notes.md');
    assert.equal(hasValidVerifyReceipt(f.root, computeWorkspaceState(f.root).fingerprint), false);
    assert.equal(evaluateWorkspaceStopGate(input, { root: f.root }).disposition, 'finish');
  } finally { f.clean(); }
});

test('renames preserve both sides, including Unicode, whitespace and literal arrow characters', () => {
  const f = createGitProject();
  try {
    const oldName = 'src/ 原目录\t-> 中文.ts';
    const newName = 'docs/references/中文 文件.pdf';
    f.put(oldName, 'export const n = 1;');
    f.git('add', oldName);
    f.git('commit', '-m', 'Unicode fixture');
    mkdirSync(path.join(f.root, 'docs/references'), { recursive: true });
    f.git('mv', oldName, newName);
    f.put('src/其他.ts', 'export const n = 2;');
    const state = computeWorkspaceState(f.root);
    assert.ok(state.changedFiles.some((file) => file.path === newName && file.status === 'added'));
    assert.ok(state.changedCodeFiles.some((file) => file.path === oldName && file.status === 'deleted'));
    assert.ok(state.changedCodeFiles.some((file) => file.path === 'src/其他.ts' && file.status === 'added'));
    assert.equal(state.changedCodeFiles.length, 2);
  } finally { f.clean(); }
});

test('reference attachments are documents, while scripts and assets outside references are code changes', () => {
  const f = createGitProject();
  try {
    for (const ext of ['pdf', 'DOCX', 'png']) f.put(`docs/references/附件.${ext}`, 'data');
    assert.equal(computeWorkspaceState(f.root).changedCodeFiles.length, 0);
    f.put('docs/references/work.sh', 'echo example');
    f.put('src/image.png', 'data');
    assert.deepEqual(computeWorkspaceState(f.root).changedCodeFiles.map((x) => x.path).sort(), ['docs/references/work.sh', 'src/image.png']);
  } finally { f.clean(); }
});

test('verify reports missing Git scope without disabling other checks', () => {
  const f = createGitProject();
  try {
    renameSync(path.join(f.root, '.git'), path.join(f.root, '.git-disabled'));
    const result = runVerify(f.root);
    assert.equal(result.ok, true, JSON.stringify(result.checks));
    assert.notEqual(result.workspaceFingerprint, 'clean');
    const warning = result.checks.find((c) => c.name === 'git');
    assert.equal(warning?.level, 'warning');
    assert.match(warning?.summary ?? '', /unavailable for project/);
    assert.equal(result.checks.find((c) => c.name === 'taste')?.coverage?.scanned, 0);
    assert.ok(result.checks.some((c) => c.name === 'health'));
  } finally { f.clean(); }
});

test('skipped commands are partial evidence in CLI, public summary and Stop, even after an actual failure', () => {
  const f = createGitProject();
  try {
    const input = { product: 'antigravity' as const, sessionId: 'skip', cwd: f.root };
    f.configure({ verify: { commands: ['node -e "process.exit(1)"'] } });
    recordSessionBaseline(f.root, input.product, input.sessionId);
    f.put('src/view.jsx', '<p>待开发</p>');
    assert.equal(runChecks(f.root, 'taste', 'src/view.jsx').ok, true);
    const failed = runVerify(f.root);
    assert.equal(failed.commandStatus, 'failed');
    assert.equal(failed.ok, false);
    assert.equal(readLatestVerifySummary(f.root)?.commandStatus, 'failed');
    assert.doesNotMatch(JSON.stringify(readLatestVerifySummary(f.root)), /process.exit/);
    const skipped = runWorkflowCommand(['verify', '--root', f.root, '--skip-commands']) as typeof failed;
    assert.equal(skipped.ok, true);
    assert.equal(skipped.commandStatus, 'skipped');
    assert.equal(skipped.workspaceFingerprint, failed.workspaceFingerprint);
    assert.equal(readLatestVerifySummary(f.root)?.commandStatus, 'skipped');
    assert.equal(readLatestVerifySummary(f.root)?.checks.find((c) => c.name === 'commands')?.level, 'info');
    assert.equal(hasValidVerifyReceipt(f.root, skipped.workspaceFingerprint), false);
    assert.equal(evaluateWorkspaceStopGate(input, { root: f.root }).disposition, 'reject_completion');
    assert.equal(evaluateWorkspaceStopGate(input, { root: f.root }).disposition, 'pause_for_human');

    f.configure({ verify: { commands: ['node -e "process.exit(0)"'] } });
    const passed = runVerify(f.root);
    assert.equal(passed.commandStatus, 'passed');
    assert.equal(evaluateWorkspaceStopGate(input, { root: f.root }).disposition, 'finish');
    assert.equal(hasValidVerifyReceipt(f.root, runVerify(f.root, { skipCommands: true }).workspaceFingerprint), false);
    f.put('.lumine/local/verify-receipt.json', JSON.stringify({ ...passed, commandStatus: undefined }));
    assert.equal(readLatestVerifySummary(f.root)?.commandStatus, 'unknown');
    assert.equal(hasValidVerifyReceipt(f.root, passed.workspaceFingerprint), false);
  } finally { f.clean(); }
});

test('duplicate plan links warn through health and verify, missing contracts still fail', () => {
  const f = createGitProject();
  try {
    f.put('docs/plans/archive/demo/specs/README.md', '# Demo');
    f.put('docs/plans/archive/README.md', '## Plan Index\n- [A](./demo/)\n- [A](./demo/specs/README.md)');
    const health = runChecks(f.root, 'health');
    assert.ok(health.issues.some((i) => i.code === 'PLAN_INDEX_DUPLICATE' && i.severity === 'warning'));
    assert.equal(health.ok, true);
    assert.equal(runVerify(f.root).ok, true);
    f.put('AGENTS.md', '');
    assert.equal(runChecks(f.root, 'health').ok, false);
    assert.equal(runVerify(f.root).ok, false);
  } finally { f.clean(); }
});

test('taste hints never block, preserve path, line and reason, and disclose the automatic cap', () => {
  const f = createGitProject();
  try {
    f.put('src/00-page.HTML', '<p>\n待开发</p>');
    f.put('src/01.jsx', '<p>{placeholder}</p>\n<p>{/* TODO */}</p>');
    for (let i = 2; i < 21; i++) f.put(`src/${String(i).padStart(2, '0')}.tsx`, i === 20 ? '<p>测试文案</p>' : '<p>Save</p>');
    const direct = runChecks(f.root, 'taste', 'src');
    assert.equal(direct.ok, true);
    assert.deepEqual(direct.coverage, { candidates: 21, scanned: 21, unscanned: [], failed: [] });
    assert.equal(direct.issues.length, 4);
    assert.ok(direct.issues.every((i) => i.severity === 'warning'));
    assert.ok(direct.issues.some((i) => i.line === 2 && i.path === 'src/00-page.HTML' && i.message.includes('待开发')));
    assert.equal(runChecks(f.root, 'taste', 'src/missing.tsx').ok, false);
    assert.equal(runChecks(f.root, 'taste', '../outside').ok, false);
    const result = runVerify(f.root);
    assert.equal(result.ok, true);
    const taste = result.checks.find((c) => c.name === 'taste');
    assert.deepEqual(taste?.coverage, { candidates: 21, scanned: 20, unscanned: ['src/20.tsx'], failed: [] });
    assert.equal(taste?.level, 'warning');
    assert.ok(taste?.details?.some((line) => line.includes('00-page.HTML:2') && line.includes('待开发')));
    assert.ok(taste?.details?.some((line) => line.includes('src/20.tsx') && line.includes('limit')));
  } finally { f.clean(); }
});

test('CLI exits distinguish advisory UI findings, bad inputs and project-defined failures', () => {
  const f = createGitProject();
  const source = import.meta.url.endsWith('.ts');
  const cli = (entry: string, ...args: string[]) => {
    const file = fileURLToPath(new URL(`../${entry}.${source ? 'ts' : 'mjs'}`, import.meta.url));
    return spawnSync(process.execPath, [...(source ? ['--import', 'tsx'] : []), file, ...args, '--root', f.root], { encoding: 'utf8' });
  };
  try {
    f.put('src/Test.HTML', '<p>待开发</p>');
    const direct = cli('check', 'taste', 'src/Test.HTML', '--json');
    assert.equal(direct.status, 0, direct.stderr);
    assert.equal(JSON.parse(direct.stdout).issues[0].severity, 'warning');
    assert.equal(cli('check', 'taste', 'src/no-file.html').status, 1);
    assert.equal(cli('core/workflow-cli', 'verify').status, 0);
    f.configure({ verify: { commands: ['node -e "process.exit(1)"'] } });
    assert.equal(cli('check', 'taste', 'src/Test.HTML').status, 0);
    const failed = cli('core/workflow-cli', 'verify', '--json');
    assert.equal(failed.status, 1, failed.stderr);
    assert.equal(JSON.parse(failed.stdout).commandStatus, 'failed');
    const skipped = cli('core/workflow-cli', 'verify', '--skip-commands');
    assert.equal(skipped.status, 0, skipped.stderr);
    assert.match(skipped.stdout, /partial.*skipped/);
  } finally { f.clean(); }
});
